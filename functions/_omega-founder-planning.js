import { cairoNow, constantTimeEq } from './_creator-core.js';

const CHANNEL = 'tamanina_space';
import { executePublicCouncilQaChallenge, DEEPSEEK_SANDBASE_FREE_MODEL_ID } from './_omega-dual-intelligence.js';
import { fetchPublicAudienceCountsDetailed } from './_omega-telegram-public-report.js';
import { containsCredentialPattern } from './_omega-collective-brain.js';

const SCOPE = 'PUBLIC_COUNCIL_QA_CHALLENGE';
const ACTOR = 'founder_authenticated';
const fail = code => ({ ok: false, code });
const runtime = env => {
  const sha = env?.CF_PAGES_COMMIT_SHA;
  const id = env?.CF_VERSION_METADATA?.id || env?.CF_PAGES_DEPLOYMENT_ID || null;
  return env?.P2MEDIA_RUNTIME_ENV === 'production' && /^[a-f0-9]{40}$/.test(sha || '')
    && (id === null || /^[\w-]{1,128}$/.test(id)) ? { sha, id } : null;
};

/** Independent public-numeric Council QA only. No Council text, assets, media authority or global mode effects. */
export async function runFounderCouncilQaPolicy(db, env, request, body, correlationId) {
  // Explicit founder header only: bridge and creator-key roles cannot grant, revoke or execute.
  if (!await constantTimeEq(request.headers.get('x-founder-token'), env?.FOUNDER_AUTH_TOKEN)) {
    return fail('EXACT_FOUNDER_AUTH_REQUIRED');
  }
  return applyVerifiedFounderCouncilQaDecision(db, env, body, correlationId);
}

/** Internal: callers must verify exact founder authentication and replay protection first. */
export async function applyVerifiedFounderCouncilQaDecision(db, env, body, correlationId) {
  const release = runtime(env);
  if (!release || body.channel_id !== CHANNEL || body.commit_sha !== release.sha) {
    return fail('FOUNDER_POLICY_RELEASE_OR_SCOPE_MISMATCH');
  }
  const key = `founder-risk:${SCOPE}:${CHANNEL}:${release.sha}:${release.id || 'commit-only'}`;
  const now = new Date().toISOString();
  try {
    if (body.action === 'accept_founder_council_qa_risk') {
      const insertion = await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
        SELECT ?, ?, c.id, ?, 'FOUNDER_RISK_ACCEPTED', json_set(?, '$.kill_epoch', o.kill_epoch), ?, ?
        FROM creator_channels c JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
        WHERE c.id=? AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND o.kill_epoch>=0 AND a.auto_protection_active=0`)
        .bind(key, SCOPE, correlationId, JSON.stringify({ actor: ACTOR, commit_sha: release.sha, deployment_id: release.id,
          scope: SCOPE, external_effects: 'PUBLIC_SCALAR_INFERENCE_ONLY', canary_evidence: false }), now, now, CHANNEL).run();
      return insertion?.success === true && Number(insertion.meta?.changes) === 1
        ? { ok:true, policy: 'FOUNDER_RISK_ACCEPTED', scope:SCOPE, canary_validated_by_policy:false }
        : fail('FOUNDER_POLICY_NOT_ACQUIRED');
    }
    if (body.action === 'revoke_founder_council_qa_risk') {
      const revoked = await db.prepare(`UPDATE omega_idempotency_keys
        SET status='REVOKED', response_json=json_set(response_json,'$.revoked_by',?), updated_at=?
        WHERE idempotency_key=? AND scope=? AND status='FOUNDER_RISK_ACCEPTED'`).bind(ACTOR, now, key, SCOPE).run();
      return revoked?.success === true && Number(revoked.meta?.changes) === 1
        ? { ok:true, policy:'REVOKED', scope:SCOPE } : fail('FOUNDER_POLICY_NOT_REVOKED');
    }
    if (body.action !== 'run_founder_council_qa_challenge') return fail('FOUNDER_POLICY_SCOPE_UNSUPPORTED');
    const date = cairoNow().date;
    const loadTarget = () => db.prepare(`SELECT c.youtube_channel_id, m.id AS council_id, o.kill_epoch
        FROM omega_idempotency_keys k JOIN creator_channels c ON c.id=k.channel_id
        JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
        JOIN creator_meetings m ON m.channel_id=c.id AND m.meeting_date=?
        WHERE k.idempotency_key=? AND k.channel_id=? AND k.scope=? AND k.status='FOUNDER_RISK_ACCEPTED'
          AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND a.auto_protection_active=0
          AND json_extract(k.response_json,'$.kill_epoch')=o.kill_epoch
          AND m.id=? AND json_extract(m.decision_json,'$.studio_state')='HOLD_FOR_PRODUCTION_RELEASE'
          AND json_extract(m.decision_json,'$.scope')='PUBLIC_YOUTUBE_AGGREGATES_ONLY'
          AND json_extract(m.decision_json,'$.model_generated')=1`)
      .bind(date,key,CHANNEL,SCOPE,`CMTG-PUB:${CHANNEL}:${date}`).first();
    const target=await loadTarget();
    if (!target) return fail('FOUNDER_POLICY_OR_SAVED_COUNCIL_NOT_ELIGIBLE');
    const source=await fetchPublicAudienceCountsDetailed(env,CHANNEL,target.youtube_channel_id);
    const current=await loadTarget();
    if (!source.counts || current?.council_id!==target.council_id || current?.kill_epoch!==target.kill_epoch
        || current.youtube_channel_id!==target.youtube_channel_id || date!==cairoNow().date) return fail('FOUNDER_COUNCIL_CHALLENGE_SCOPE_UNVERIFIED');
    const result=await executePublicCouncilQaChallenge(db,env,{ councilDate: date,...source.counts });
    const receipt=result?.provider_response;
    const text=String(result?.text || '').trim();
    const verified=result?.ok && receipt?.provider_returned===true && receipt.usage?.cost_usd===0
      && receipt.provider===result.provider && receipt.model===result.model
      && ((receipt.provider==='sandbase_deepseek_free' && receipt.model===DEEPSEEK_SANDBASE_FREE_MODEL_ID)
        || (receipt.provider==='google_gemini' && receipt.model===env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL))
      && /^[A-Za-z0-9_.:-]{1,128}$/.test(receipt.response_id || '') && !containsCredentialPattern(receipt.response_id)
      && receipt.response_id!==env.SANDBASE_API_KEY && receipt.response_id!==env.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY
      && result.trace_id && text && text.length<=1400 && !containsCredentialPattern(text) && !/https?:\/\//i.test(text);
    if (!verified) return fail(result?.status || 'FOUNDER_COUNCIL_CHALLENGE_RECEIPT_UNVERIFIED');
    const evidence={actor:ACTOR,employee_id:'AGT-11',council_id:target.council_id,policy:'FOUNDER_RISK_ACCEPTED',
      commit_sha:release.sha,kill_epoch:target.kill_epoch,response_id:receipt.response_id,trace_id:result.trace_id,
      provider:receipt.provider,model:receipt.model,cost_usd:0,challenge_ar:text,canary_validated_by_policy:false};
    const saved=await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
      SELECT ?,?,?,?,'COMPLETED',?,?,? FROM omega_control_state o JOIN omega_activation_state a ON a.id='global'
       WHERE o.id='global' AND o.kill_switch_active=0 AND o.kill_epoch=? AND a.auto_protection_active=0
         AND EXISTS (SELECT 1 FROM omega_idempotency_keys k JOIN creator_channels c ON c.id=k.channel_id
           WHERE k.idempotency_key=? AND k.scope=? AND k.status='FOUNDER_RISK_ACCEPTED'
             AND k.channel_id=? AND c.auto_pilot_enabled=1 AND c.youtube_channel_id=?
             AND json_extract(k.response_json,'$.kill_epoch')=o.kill_epoch)`)
      .bind(`founder-qa-evidence:${CHANNEL}:${date}`,SCOPE,CHANNEL,correlationId,JSON.stringify(evidence),now,now,target.kill_epoch,key,SCOPE,CHANNEL,target.youtube_channel_id).run();
    if (saved?.success!==true || Number(saved.meta?.changes)!==1) return fail('FOUNDER_COUNCIL_CHALLENGE_EVIDENCE_UNVERIFIED');
    return {ok:true,executed:true,scope:SCOPE,evidence,production_plan_approved:false,external_media_actions:0};
  } catch {
    return fail('FOUNDER_POLICY_STORAGE_UNVERIFIED');
  }
}
