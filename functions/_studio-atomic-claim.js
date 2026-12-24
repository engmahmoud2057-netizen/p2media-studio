import {outbound as fetch} from './_studio-transport.js';
import { createCorrelationId } from './_omega-foundation.js';
import { readPublicYouTubeVideos } from './_audience-intelligence.js';

const APPROVED_FINAL_QA_MODELS = [
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'google/gemini-3.8-flash',
  'deepseek/deepseek-v4.1-flash:free',
  'deepseek/deepseek-v4.1-flash',
];
const FINAL_QA_MODEL = APPROVED_FINAL_QA_MODELS[0];
const NON_PUBLISHING_SETTLE_STATUSES = [
  'rendered_artifact_ready',
  'blocked_by_religious_guard',
  'qa_blocked_needs_fix',
  'qa_recheck_pending',
  'failed',
];
const ELIGIBLE_STUDIO_CLAIM_STATUSES_SQL = "('remediated_ready_to_rerender','ypp_approved_ready_to_render','qa_recheck_pending','rendered_artifact_ready')";
const PRIOR_QA_WAS_SKIPPED = 'Full audiovisual Vision QA did not run on the final artifact.';

async function qualifiedStudioQaModel(env, { channelId, runId, runAttempt, deploySha, keyProof }) {
  const key = String(env.GEMINI_API_KEY || '').trim();
  if (env.P2MEDIA_GEMINI_CONFIRMED_FREE_TIER !== 'true' || !key || !/^[a-f0-9]{64}$/.test(keyProof || '')) return null;
  const encoder = new TextEncoder();
  const payload = encoder.encode(`studio-final-qa:${channelId}:${runId}:${runAttempt}:${deploySha}`);
  const signature = Uint8Array.from(keyProof.match(/../g), byte => parseInt(byte, 16));
  const hmac = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return await crypto.subtle.verify('HMAC', hmac, signature, payload) ? FINAL_QA_MODEL : null;
}

// The caller must authenticate the Studio bridge and select an exact eligible
// episode. The database repeats the admission checks atomically before returning it.
export async function claimStudioEpisode(db, env, {
  channelId, episodeId, runId, runAttempt, deploySha, expectedScriptJson, keyProof, explicitEpisode = false,
} = {}) {
  const denied = status => ({ ok: false, status });
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production'
      || channelId !== 'tamanina_space' || !/^EP-[A-Za-z0-9_-]{1,64}$/.test(episodeId || '')
      || !/^[1-9]\d{0,19}$/.test(String(runId || '')) || !Number.isSafeInteger(runAttempt) || runAttempt < 1
      || !/^[a-f0-9]{40}$/.test(deploySha || '') || deploySha !== env.CF_PAGES_COMMIT_SHA
      || typeof expectedScriptJson !== 'string' || !expectedScriptJson.trim()) {
    return denied('STUDIO_CLAIM_SCOPE_UNVERIFIED');
  }
  try {
    const deploymentRaw = env.CF_VERSION_METADATA?.id || env.CF_PAGES_DEPLOYMENT_ID;
    const deployment = /^[A-Za-z0-9_-]{1,128}$/.test(deploymentRaw || '') ? deploymentRaw : null;
    const scriptHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(expectedScriptJson)))]
      .map(byte => byte.toString(16).padStart(2, '0')).join('');
    const claimId = `studio-active:${channelId}:${episodeId}`;
    const correlation = createCorrelationId('STUDIO');
    const now = new Date().toISOString();
    const finalQaModel = await qualifiedStudioQaModel(env, { channelId, runId, runAttempt, deploySha, keyProof });
    const base = JSON.stringify({ run_id: String(runId), run_attempt: runAttempt, deploy_sha: deploySha,
      deployment_id: deployment, script_sha256: scriptHash, final_qa_model: finalQaModel });
    const result = await db.prepare(
      `INSERT OR IGNORE INTO omega_idempotency_keys
         (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
       SELECT ?, 'studio_atomic_claim', e.channel_id, ?, 'IN_PROGRESS',
         json_set(?, '$.kill_epoch', o.kill_epoch), ?, ?
       FROM creator_episodes e JOIN creator_channels c ON c.id = e.channel_id
       JOIN omega_control_state o ON o.id = 'global'
       WHERE e.id = ? AND e.channel_id = ? AND e.script_json = ?
         AND e.publish_status IN ('remediated_ready_to_rerender','ypp_approved_ready_to_render','qa_recheck_pending','rendered_artifact_ready')
         AND c.auto_pilot_enabled = 1 AND o.kill_switch_active = 0 AND o.kill_epoch >= 0
         AND NULLIF(TRIM(e.youtube_video_id),'') IS NULL
         AND NULLIF(TRIM(e.tiktok_publish_id),'') IS NULL
         AND NOT EXISTS (SELECT 1 FROM creator_production_state p
          WHERE p.episode_id = e.id AND p.channel_id = e.channel_id
           AND (p.state = 'CANCELLED' OR NULLIF(TRIM(p.published_external_id),'') IS NOT NULL))`
    ).bind(claimId, correlation, base, now, now, episodeId, channelId, expectedScriptJson).run();
    if (result?.success !== true || ![0,1].includes(Number(result.meta?.changes))) {
      return denied('STUDIO_CLAIM_OUTCOME_UNVERIFIED');
    }
    if (!Number(result.meta.changes)) {
      const existing = await db.prepare(`SELECT status,response_json,correlation_id FROM omega_idempotency_keys
        WHERE idempotency_key=? AND scope='studio_atomic_claim' AND channel_id=?`).bind(claimId,channelId).first();
      if (!existing) return denied('STUDIO_EPISODE_NOT_ADMISSIBLE');
      const old = JSON.parse(existing.response_json || 'null');
      if (existing.status === 'COMPLETED' && explicitEpisode && finalQaModel && old?.outcome === 'qa_blocked_needs_fix'
          && old.external_id === null && old.script_sha256 === scriptHash && old.deploy_sha !== deploySha && !old.qa_recovery) {
        const replacement = JSON.stringify({ ...JSON.parse(base), kill_epoch: old.kill_epoch,
          qa_recovery: { prior_run_id: old.run_id, prior_run_attempt: old.run_attempt, prior_deploy_sha: old.deploy_sha } });
        const changes = await db.batch([
          db.prepare(`UPDATE omega_idempotency_keys SET status='IN_PROGRESS',response_json=?,correlation_id=?,updated_at=?
            WHERE idempotency_key=? AND status='COMPLETED' AND response_json=? AND correlation_id=?
            AND EXISTS (SELECT 1 FROM creator_episodes e JOIN creator_channels c ON c.id=e.channel_id
              JOIN omega_control_state o ON o.id='global'
              WHERE e.id=? AND e.channel_id=? AND e.script_json=? AND c.auto_pilot_enabled=1
              AND o.kill_switch_active=0 AND o.kill_epoch=? AND e.publish_status='qa_blocked_needs_fix'
              AND json_valid(e.qa_report_json) AND json_extract(e.qa_report_json,'$.verdict')='QA_UNVERIFIED'
              AND EXISTS (SELECT 1 FROM json_each(e.qa_report_json,'$.issues') WHERE value=?)
              AND NULLIF(TRIM(e.youtube_video_id),'') IS NULL AND NULLIF(TRIM(e.tiktok_publish_id),'') IS NULL
              AND NOT EXISTS (SELECT 1 FROM creator_production_state p WHERE p.episode_id=e.id AND p.channel_id=e.channel_id
                AND (p.state='CANCELLED' OR NULLIF(TRIM(p.published_external_id),'') IS NOT NULL)))`)
            .bind(replacement,correlation,now,claimId,existing.response_json,existing.correlation_id,
              episodeId,channelId,expectedScriptJson,old.kill_epoch,PRIOR_QA_WAS_SKIPPED),
          db.prepare(`UPDATE creator_episodes SET publish_status='remediated_ready_to_rerender',updated_at=?
            WHERE id=? AND channel_id=? AND publish_status='qa_blocked_needs_fix'
            AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status='IN_PROGRESS'
              AND correlation_id=? AND response_json=?)`).bind(now,episodeId,channelId,claimId,correlation,replacement),
        ]);
        if (!changes.every(change => change?.success === true && change.meta?.changes === 1)) {
          return denied('STUDIO_QA_RECOVERY_NOT_ELIGIBLE');
        }
      } else if (existing.status === 'COMPLETED'
          && ['qa_blocked_needs_fix', 'qa_recheck_pending', 'rendered_artifact_ready'].includes(old?.outcome)
          && old.external_id === null
          && (old.outcome === 'qa_recheck_pending'
            || (old.outcome === 'rendered_artifact_ready' && old.script_sha256 === scriptHash)
            || old.script_sha256 !== scriptHash)
          && (() => {
            const priorRecheck = Number(
              old.qa_recovery?.recheck_cycles
              ?? (old.qa_recovery?.mode === 'qa_recheck_only' ? (old.qa_recovery?.cycle || 1) : 0)
            );
            const priorRemediation = Number(
              old.qa_recovery?.remediation_cycles
              ?? (old.qa_recovery && old.qa_recovery?.mode !== 'qa_recheck_only' ? (old.qa_recovery?.cycle || 1) : 0)
            );
            return old.outcome === 'qa_recheck_pending' ? priorRecheck < 3 : priorRemediation < 2;
          })()) {
        const priorRecheck = Number(
          old.qa_recovery?.recheck_cycles
          ?? (old.qa_recovery?.mode === 'qa_recheck_only' ? (old.qa_recovery?.cycle || 1) : 0)
        );
        const priorRemediation = Number(
          old.qa_recovery?.remediation_cycles
          ?? (old.qa_recovery && old.qa_recovery?.mode !== 'qa_recheck_only' ? (old.qa_recovery?.cycle || 1) : 0)
        );
        const isRecheckNext = old.outcome === 'qa_recheck_pending';
        const nextRecheckCycles = isRecheckNext ? priorRecheck + 1 : priorRecheck;
        const nextRemediationCycles = isRecheckNext ? priorRemediation : priorRemediation + 1;
        const nextCycle = isRecheckNext ? nextRecheckCycles : nextRemediationCycles;
        const replacement = JSON.stringify({ ...JSON.parse(base), kill_epoch: old.kill_epoch,
          qa_recovery: {
            mode: isRecheckNext
              ? 'qa_recheck_only'
              : (old.outcome === 'rendered_artifact_ready' ? 'publish_verified_artifact' : 'autonomous_remediation'),
            cycle: nextCycle,
            recheck_cycles: nextRecheckCycles,
            remediation_cycles: nextRemediationCycles,
            prior_run_id: old.run_id,
            prior_script_sha256: old.script_sha256,
          } });
        const movedRem = await db.prepare(`UPDATE omega_idempotency_keys SET status='IN_PROGRESS',response_json=?,correlation_id=?,updated_at=?
          WHERE idempotency_key=? AND status='COMPLETED' AND response_json=? AND correlation_id=?
          AND EXISTS (SELECT 1 FROM creator_episodes e JOIN creator_channels c ON c.id=e.channel_id
            JOIN omega_control_state o ON o.id='global'
            WHERE e.id=? AND e.channel_id=? AND e.script_json=? AND c.auto_pilot_enabled=1
            AND o.kill_switch_active=0 AND o.kill_epoch=?
            AND e.publish_status IN ('remediated_ready_to_rerender','qa_recheck_pending','rendered_artifact_ready')
            AND NULLIF(TRIM(e.youtube_video_id),'') IS NULL AND NULLIF(TRIM(e.tiktok_publish_id),'') IS NULL
            AND NOT EXISTS (SELECT 1 FROM creator_production_state p WHERE p.episode_id=e.id AND p.channel_id=e.channel_id
              AND (p.state='CANCELLED' OR NULLIF(TRIM(p.published_external_id),'') IS NOT NULL)))`)
          .bind(replacement, correlation, now, claimId, existing.response_json, existing.correlation_id,
            episodeId, channelId, expectedScriptJson, old.kill_epoch).run();
        if (movedRem?.success !== true || movedRem?.meta?.changes !== 1) {
          return denied('STUDIO_REMEDIATED_CLAIM_NOT_ELIGIBLE');
        }
      } else {
        // Allow reconciling a verified pre-upload failed/cancelled IN_PROGRESS (or >45m reaped ABANDONED_STALE_LOCK)
        // attempt across a deploy SHA advance (never UPLOAD_ARMED, never active runs; verifyFailedStudioAttemptBeforeUpload validates the predecessor's own head_sha).
        if (!['IN_PROGRESS', 'ABANDONED_STALE_LOCK'].includes(existing.status) || !old
            || old.script_sha256 !== scriptHash || (old.run_id === String(runId) && old.run_attempt === runAttempt)) {
          return denied('STUDIO_EPISODE_ALREADY_CLAIMED');
        }
        const verified = await verifyFailedStudioAttemptBeforeUpload(env, old);
        if (!verified) return denied('STUDIO_EPISODE_ALREADY_CLAIMED');
        const previous = [...(Array.isArray(old.reconciled_predecessors) ? old.reconciled_predecessors : []),
          { run_id: old.run_id, run_attempt: old.run_attempt, conclusion: verified, correlation_id: existing.correlation_id }];
        const replacement = JSON.stringify({ ...JSON.parse(base), reconciled_predecessors: previous, kill_epoch: old.kill_epoch });
        const moved = await db.prepare(`UPDATE omega_idempotency_keys SET status='IN_PROGRESS', response_json=?, correlation_id=?, updated_at=?
          WHERE idempotency_key=? AND status=? AND response_json=? AND correlation_id=?
          AND EXISTS (SELECT 1 FROM creator_episodes e JOIN creator_channels c ON c.id=e.channel_id
            JOIN omega_control_state o ON o.id='global'
            WHERE e.id=? AND e.channel_id=? AND e.script_json=? AND c.auto_pilot_enabled=1
            AND o.kill_switch_active=0 AND o.kill_epoch=?
            AND e.publish_status IN ('remediated_ready_to_rerender','ypp_approved_ready_to_render','qa_recheck_pending','rendered_artifact_ready')
            AND NULLIF(TRIM(e.youtube_video_id),'') IS NULL AND NULLIF(TRIM(e.tiktok_publish_id),'') IS NULL
            AND NOT EXISTS (SELECT 1 FROM creator_production_state p WHERE p.episode_id=e.id AND p.channel_id=e.channel_id
              AND (p.state='CANCELLED' OR NULLIF(TRIM(p.published_external_id),'') IS NOT NULL)))`)
          .bind(replacement,correlation,now,claimId,existing.status,existing.response_json,existing.correlation_id,
            episodeId,channelId,expectedScriptJson,old.kill_epoch).run();
        if (moved?.success !== true || moved?.meta?.changes !== 1) return denied('STUDIO_CLAIM_OUTCOME_UNVERIFIED');
      }
    }
    const saved = await db.prepare(`SELECT response_json FROM omega_idempotency_keys
      WHERE idempotency_key = ? AND correlation_id = ? AND status = 'IN_PROGRESS'`).bind(claimId, correlation).first();
    const evidence = JSON.parse(saved?.response_json || 'null');
    if (!evidence || !Number.isSafeInteger(evidence.kill_epoch)) return denied('STUDIO_CLAIM_OUTCOME_UNVERIFIED');
    return { ok: true, status: 'STUDIO_EPISODE_CLAIMED', studio_claim: { claim_id: claimId, ...evidence } };
  } catch {
    return denied('STUDIO_CLAIM_OUTCOME_UNVERIFIED');
  }
}

// Completed failed/cancelled runner attempt plus a never-armed D1 claim is
// positive proof of a pre-upload interruption. Missing proof never evicts.
async function verifyFailedStudioAttemptBeforeUpload(env, previous) {
  const key = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  const repo = 'engmahmoud2057-netizen/p2media-studio';
  if (!key || !/^[1-9]\d{0,19}$/.test(previous.run_id || '')
      || !Number.isSafeInteger(previous.run_attempt) || previous.run_attempt < 1) return null;
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/actions/runs/${previous.run_id}/attempts/${previous.run_attempt}`, {
      method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(7000), headers: {
        authorization: `Bearer ${key}`, accept: 'application/vnd.github+json', 'user-agent': 'P2Media-Studio-Reconciliation',
      },
    });
    if (!response.ok || response.redirected) return null;
    const run = await response.json();
    if (String(run?.id) !== previous.run_id || run?.run_attempt !== previous.run_attempt
        || run?.workflow_id !== 441625852 || run?.repository?.full_name !== repo
        || run?.head_sha !== previous.deploy_sha || run?.status !== 'completed'
        || !['failure','cancelled'].includes(run?.conclusion)) return null;
    return run.conclusion;
  } catch { return null; }
}

const claimCheckFailed = () => ({ ok: false, status: 'STUDIO_CLAIM_CONTEXT_UNVERIFIED' });

async function loadActiveClaim(db, env, options, allowUploadArmed, { allowDeployShaDrift = false } = {}) {
  const { claimId, channelId, episodeId, runId, runAttempt, deploySha } = options || {};
  if (channelId !== 'tamanina_space' || !/^EP-[A-Za-z0-9_-]{1,64}$/.test(episodeId || '')
      || claimId !== `studio-active:${channelId}:${episodeId}`
      || !/^[1-9]\d{0,19}$/.test(String(runId || '')) || !Number.isSafeInteger(runAttempt) || runAttempt < 1
      || !/^[a-f0-9]{40}$/.test(deploySha || '')
      || (!allowDeployShaDrift && deploySha !== env?.CF_PAGES_COMMIT_SHA)
      || String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production') return null;
  const row = await db.prepare(`SELECT k.status,k.response_json,k.correlation_id,e.script_json,o.kill_epoch
    FROM omega_idempotency_keys k JOIN creator_episodes e ON e.id = ? AND e.channel_id = k.channel_id
    JOIN creator_channels c ON c.id = e.channel_id JOIN omega_control_state o ON o.id='global'
    WHERE k.idempotency_key = ? AND k.scope = 'studio_atomic_claim' AND k.channel_id = ?
      AND (k.status = 'IN_PROGRESS' OR (? = 1 AND k.status = 'UPLOAD_ARMED'))
      AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0
      AND NULLIF(TRIM(e.youtube_video_id),'') IS NULL AND NULLIF(TRIM(e.tiktok_publish_id),'') IS NULL
      AND e.publish_status IN ${ELIGIBLE_STUDIO_CLAIM_STATUSES_SQL}
      AND NOT EXISTS (SELECT 1 FROM creator_production_state p WHERE p.episode_id=e.id AND p.channel_id=e.channel_id
       AND (p.state='CANCELLED' OR NULLIF(TRIM(p.published_external_id),'') IS NOT NULL))`)
    .bind(episodeId, claimId, channelId, Number(allowUploadArmed)).first();
  if (!row) return null;
  const evidence = JSON.parse(row.response_json);
  const deploymentRaw = env.CF_VERSION_METADATA?.id || env.CF_PAGES_DEPLOYMENT_ID;
  const deployment = /^[A-Za-z0-9_-]{1,128}$/.test(deploymentRaw || '') ? deploymentRaw : null;
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(row.script_json)))]
    .map(byte => byte.toString(16).padStart(2,'0')).join('');
  if (evidence?.run_id !== String(runId) || evidence.run_attempt !== runAttempt || evidence.deploy_sha !== deploySha
      || (!allowDeployShaDrift && evidence.deployment_id !== deployment)
      || evidence.kill_epoch !== row.kill_epoch || evidence.script_sha256 !== digest) return null;
  return { row, evidence };
}

export async function checkStudioClaim(db, env, options, { allowUploadArmed = false } = {}) {
  try {
    const loaded = await loadActiveClaim(db, env, options, allowUploadArmed);
    return loaded ? { ok: true, status: loaded.row.status, studio_claim: { claim_id: options.claimId, ...loaded.evidence } }
      : claimCheckFailed();
  } catch { return claimCheckFailed(); }
}

// This does not authorize policy or validate QA: the caller must have passed
// its existing publication/account gates. An unknown arm outcome never grants
// permission to send or repeat an upload.
export async function authorizeStudioUpload(db, env, options) {
  try {
    const loaded = await loadActiveClaim(db, env, options, false);
    if (!loaded) return claimCheckFailed();
    const { row, evidence } = loaded;
    const changed = await db.prepare(`UPDATE omega_idempotency_keys SET status='UPLOAD_ARMED', updated_at=?
      WHERE idempotency_key=? AND scope='studio_atomic_claim' AND correlation_id=? AND status='IN_PROGRESS' AND response_json=?
      AND EXISTS (SELECT 1 FROM creator_episodes e JOIN creator_channels c ON c.id=e.channel_id
        JOIN omega_control_state o ON o.id='global'
        WHERE e.id=? AND e.channel_id=? AND e.script_json=? AND c.auto_pilot_enabled=1
         AND e.publish_status IN ('remediated_ready_to_rerender','ypp_approved_ready_to_render','qa_recheck_pending','rendered_artifact_ready')
         AND o.kill_switch_active=0 AND o.kill_epoch=?
         AND NULLIF(TRIM(e.youtube_video_id),'') IS NULL AND NULLIF(TRIM(e.tiktok_publish_id),'') IS NULL
         AND NOT EXISTS (SELECT 1 FROM creator_production_state p WHERE p.episode_id=e.id AND p.channel_id=e.channel_id
          AND (p.state='CANCELLED' OR NULLIF(TRIM(p.published_external_id),'') IS NOT NULL)))`)
      .bind(new Date().toISOString(), options.claimId, row.correlation_id, row.response_json,
        options.episodeId, options.channelId, row.script_json, evidence.kill_epoch).run();
    if (changed?.success !== true || Number(changed.meta?.changes) !== 1) return claimCheckFailed();
    return { ok: true, status: 'STUDIO_UPLOAD_ARMED' };
  } catch { return claimCheckFailed(); }
}

export async function completeStudioReceipt(db, env, options, {
  status, externalId = null, youtubeUrl = null, qaJson = null, verifiedPublic = false,
} = {}) {
  const failed = () => ({ ok: false, status: 'STUDIO_RECEIPT_RECONCILIATION_REQUIRED' });
  if (typeof db?.batch !== 'function' || typeof qaJson !== 'string') return failed();
  const external = typeof externalId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(externalId);
  if (externalId !== null && !external) return failed();
  if (external ? (verifiedPublic ? status !== 'published_youtube_verified'
    : !['youtube_upload_scheduled','youtube_upload_not_public_verified'].includes(status))
    : (verifiedPublic || youtubeUrl !== null || !NON_PUBLISHING_SETTLE_STATUSES.includes(status))) return failed();
  if (external && youtubeUrl !== 'https://www.youtube.com/watch?v=' + externalId
      && youtubeUrl !== 'https://youtu.be/' + externalId && youtubeUrl !== 'https://youtube.com/shorts/' + externalId) return failed();
  try {
    const allowDeployShaDrift = !external && ['qa_blocked_needs_fix', 'qa_recheck_pending', 'rendered_artifact_ready', 'failed'].includes(status);
    const loaded = await loadActiveClaim(db, env, options, external, { allowDeployShaDrift });
    if (!loaded || loaded.row.status !== (external ? 'UPLOAD_ARMED' : 'IN_PROGRESS')) return failed();
    const { evidence, row } = loaded;
    const nonce = createCorrelationId('STUDIO-DONE');
    const now = new Date().toISOString();
    const terminalObj = {
      ...evidence,
      render_deploy_sha: evidence.deploy_sha,
      settlement_deploy_sha: env?.CF_PAGES_COMMIT_SHA || null,
      deploy_sha_drifted: Boolean(env?.CF_PAGES_COMMIT_SHA && evidence.deploy_sha !== env.CF_PAGES_COMMIT_SHA),
      completion_nonce: nonce,
      outcome: status,
      external_id: externalId,
    };
    const terminal = JSON.stringify(terminalObj);
    const { episodeId, channelId, claimId } = options;
    const results = await db.batch([
      db.prepare(`UPDATE omega_idempotency_keys SET status='COMPLETED',response_json=?,updated_at=?
        WHERE idempotency_key=? AND status=? AND correlation_id=? AND response_json=?
        AND EXISTS (SELECT 1 FROM creator_episodes e JOIN creator_channels c ON c.id=e.channel_id
         JOIN omega_control_state o ON o.id='global'
         WHERE e.id=? AND e.channel_id=? AND e.script_json=? AND c.auto_pilot_enabled=1
          AND e.publish_status IN ${ELIGIBLE_STUDIO_CLAIM_STATUSES_SQL}
          AND o.kill_switch_active=0 AND o.kill_epoch=?
          AND NULLIF(TRIM(e.youtube_video_id),'') IS NULL AND NULLIF(TRIM(e.tiktok_publish_id),'') IS NULL
          AND NOT EXISTS (SELECT 1 FROM creator_production_state p WHERE p.episode_id=e.id AND p.channel_id=e.channel_id
           AND (p.state='CANCELLED' OR NULLIF(TRIM(p.published_external_id),'') IS NOT NULL)))`)
        .bind(terminal, now, claimId, row.status, row.correlation_id, row.response_json, episodeId, channelId, row.script_json, evidence.kill_epoch),
      db.prepare(`UPDATE creator_episodes SET publish_status=?,youtube_video_id=COALESCE(?,youtube_video_id),
        youtube_url=COALESCE(?,youtube_url),qa_report_json=?,updated_at=? WHERE id=? AND channel_id=?
        AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status='COMPLETED' AND response_json=?)`)
        .bind(status, externalId, youtubeUrl, qaJson, now, episodeId, channelId, claimId, terminal),
      ...(verifiedPublic ? [db.prepare(`INSERT INTO creator_production_state
        (episode_id,channel_id,state,prev_state,publish_idempotency_key,published_external_id,checkpoints_json,last_error,updated_at)
        SELECT ?,?,'PUBLISHED',NULL,?,?,'{}',NULL,? WHERE EXISTS (SELECT 1 FROM omega_idempotency_keys
          WHERE idempotency_key=? AND status='COMPLETED' AND response_json=?)
        ON CONFLICT(episode_id) DO UPDATE SET state='PUBLISHED', published_external_id=excluded.published_external_id,
          publish_idempotency_key=excluded.publish_idempotency_key, updated_at=excluded.updated_at`)
        .bind(episodeId, channelId, claimId, externalId, now, claimId, terminal)] : []),
    ]);
    if (!Array.isArray(results) || results.length !== (verifiedPublic ? 3 : 2)
      || !results.every(result => result?.success === true && Number(result.meta?.changes) === 1)) return failed();
    return {
      ok: true,
      status: 'STUDIO_RECEIPT_COMMITTED',
      outcome: status,
      render_deploy_sha: evidence.deploy_sha,
      settlement_deploy_sha: env?.CF_PAGES_COMMIT_SHA || null,
      deploy_sha_drifted: terminalObj.deploy_sha_drifted,
    };
  } catch { return failed(); }
}

/** Read back uploads that the Studio already committed. Never upload or change a video on YouTube. */
export async function reconcileStudioYouTubePublications(env, { channelId, episodeId = null } = {}) {
  const db = env.DB;
  const stop = status => ({ ok: false, status, verified: [] });
  if (env.P2MEDIA_RUNTIME_ENV !== 'production' || channelId !== 'tamanina_space'
      || (episodeId !== null && !/^EP-[A-Za-z0-9_-]{1,64}$/.test(episodeId))) {
    return stop('STUDIO_RECONCILIATION_SCOPE_UNVERIFIED');
  }
  try {
    const matchingUpload = `
      e.channel_id=? AND (? IS NULL OR e.id=?)
      AND e.publish_status IN ('youtube_upload_scheduled','youtube_upload_not_public_verified')
      AND json_valid(k.response_json)
      AND json_extract(k.response_json,'$.external_id')=e.youtube_video_id
      AND json_extract(k.response_json,'$.outcome')=e.publish_status
      AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0`;
    const source = `FROM creator_episodes e JOIN creator_channels c ON c.id=e.channel_id
      JOIN omega_control_state o ON o.id='global'
      JOIN omega_idempotency_keys k ON k.idempotency_key='studio-active:' || e.channel_id || ':' || e.id
        AND k.scope='studio_atomic_claim' AND k.status='COMPLETED' AND k.channel_id=e.channel_id`;
    const selected = await db.prepare(`SELECT e.id,e.youtube_video_id,c.youtube_channel_id,k.idempotency_key,o.kill_epoch
      ${source} WHERE ${matchingUpload} ORDER BY e.updated_at DESC LIMIT 50`)
      .bind(channelId, episodeId, episodeId).all();
    const candidates = selected.results.filter(row => /^[A-Za-z0-9_-]{11}$/.test(row.youtube_video_id));
    if (!candidates.length) return { ok: true, status: 'NO_MATCHING_STUDIO_UPLOADS', verified: [] };
    const youtubeChannelId=candidates[0].youtube_channel_id;
    const readback=await readPublicYouTubeVideos(env,{channelId,youtubeChannelId,ids:candidates.map(row=>row.youtube_video_id)});
    if (!readback) return stop('STUDIO_YOUTUBE_READ_UNAVAILABLE');
    const verified = [];
    for (const candidate of candidates) {
      const video = readback.videos.find(item => item.id === candidate.youtube_video_id);
      if (!video || candidate.youtube_channel_id!==youtubeChannelId) continue;
      const now = readback.observedAt;
      const evidence = { source: 'youtube_data_api_v3', video_id: video.id, channel_id: youtubeChannelId,
        published_at: video.publishedAt, verified_at: now };
      const results = await db.batch([
        db.prepare(`INSERT INTO creator_production_state
          (episode_id,channel_id,state,publish_idempotency_key,published_external_id,checkpoints_json,updated_at)
          SELECT e.id,e.channel_id,'PUBLISHED',k.idempotency_key,e.youtube_video_id,json_object('publication_readback',json(?)),?
          ${source} WHERE ${matchingUpload} AND e.youtube_video_id=? AND c.youtube_channel_id=? AND o.kill_epoch=?
          AND NOT EXISTS (SELECT 1 FROM creator_episodes other WHERE other.id<>e.id AND other.youtube_video_id=e.youtube_video_id)
          ON CONFLICT(episode_id) DO UPDATE SET prev_state=creator_production_state.state,state='PUBLISHED',
            publish_idempotency_key=excluded.publish_idempotency_key,published_external_id=excluded.published_external_id,
            checkpoints_json=json_set(creator_production_state.checkpoints_json,'$.publication_readback',json(?)),
            updated_at=excluded.updated_at
          WHERE creator_production_state.channel_id=excluded.channel_id AND creator_production_state.state<>'CANCELLED'
            AND (NULLIF(creator_production_state.published_external_id,'') IS NULL
              OR creator_production_state.published_external_id=excluded.published_external_id)`)
          .bind(JSON.stringify(evidence), now, channelId, candidate.id, candidate.id, video.id,
            youtubeChannelId, candidate.kill_epoch, JSON.stringify(evidence)),
        db.prepare(`UPDATE creator_episodes SET publish_status='published_youtube_verified',updated_at=?
          WHERE id=? AND channel_id=? AND youtube_video_id=? AND changes()=1`)
          .bind(now, candidate.id, channelId, video.id),
      ]);
      if (results.every(result => result.success && result.meta?.changes === 1)) {
        verified.push({ episode_id: candidate.id, ...evidence });
      }
    }
    return { ok: true, status: 'STUDIO_YOUTUBE_READBACK_COMPLETE', verified, pending: candidates.length - verified.length };
  } catch {
    return stop('STUDIO_YOUTUBE_RECONCILIATION_UNVERIFIED');
  }
}
