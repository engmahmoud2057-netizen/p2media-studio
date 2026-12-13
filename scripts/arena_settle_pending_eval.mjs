#!/usr/bin/env node
/**
 * P2Media OMEGA — Local External Independent Evaluator & Cryptographic Settler
 * ============================================================================
 * Reads pending unseen paired-trial bundles from `p2media-rebirth-preview` (ARENA_DB),
 * cross-checks every provider_receipt against `omega_execution_traces` (cost_usd=0),
 * invokes `studio/arena_independent_evaluator.py` (true blinded 1080x1920 PNG render
 * + WCAG/accent WCAG/safe-zone/religious/creative hard-gate scoring, zero arm leakage),
 * verifies the signed Ed25519 receipt with `verifyIndependentExecution` against
 * `P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK`, and settles ONLY verified outcomes into ARENA_DB.
 *
 * Zero fabrication: if `delta_pp <= 0`, settles honestly as NEGATIVE_TRANSFER_REJECTED
 * or REJECTED_NO_MEASURABLE_VALUE.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashEvidenceText, verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';

const WRANGLER = '/Users/mac/.npm/_npx/32026684e21afda6/node_modules/.bin/wrangler';
const NODE_DIR = '/Users/mac/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin';
const ENV_PATH = `${NODE_DIR}:/Users/mac/.npm/_npx/32026684e21afda6/node_modules/.bin:${process.env.PATH}`;

function d1Query(sql) {
  const out = execFileSync(WRANGLER, ['d1', 'execute', 'p2media-rebirth-preview', '--remote', '--json', '--command', sql], {
    encoding: 'utf8',
    env: { ...process.env, PATH: ENV_PATH },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(out);
  return parsed[0]?.results || [];
}

function sqlStr(v) {
  return `'${String(v).replaceAll("'", "''")}'`;
}

async function main() {
  const pubJwk = readFileSync(join(homedir(), '.config/p2media/arena_evaluator_public.jwk'), 'utf8').trim();
  const privFile = join(homedir(), '.config/p2media/arena_evaluator_private.jwk');

  const pendingRows = d1Query(`SELECT id, actor, action, correlation_id, detail_json, created_at
    FROM omega_audit_log
    WHERE action IN ('ARENA_PENDING_SYNAPSE_INDEPENDENT_EVAL', 'ARENA_PENDING_FRACTAL_INDEPENDENT_EVAL')
    ORDER BY created_at DESC LIMIT 5`);
  if (!pendingRows.length) {
    console.log(JSON.stringify({ ok: true, pending_found: 0 }));
    return;
  }

  for (const row of pendingRows) {
    const detail = JSON.parse(row.detail_json || '{}');
    const { frozen_manifest, trial_bundle, scope_fields } = detail;
    if (!frozen_manifest || !trial_bundle || !scope_fields) continue;

    // 1. Cross-check every single provider_receipt against ARENA_DB omega_execution_traces (cost_usd = 0)
    const receipts = trial_bundle.trials.flatMap(t => [t.before.provider_receipt, t.after.provider_receipt]);
    const traceRows = d1Query(`SELECT execution_id, employee_id,
      json_extract(actual_model_and_provider_json,'$.response_id') AS response_id,
      json_extract(actual_model_and_provider_json,'$.provider') AS provider,
      json_extract(actual_model_and_provider_json,'$.model') AS model,
      json_extract(resource_consumption_json,'$.cost_usd') AS cost_usd
      FROM omega_execution_traces
      WHERE json_extract(actual_model_and_provider_json,'$.response_id') IN (${receipts.map(sqlStr).join(',')})`);
    const byReceipt = new Map(traceRows.map(r => [r.response_id, r]));
    const missing = receipts.filter(id => !byReceipt.has(id) || Number(byReceipt.get(id).cost_usd) !== 0);
    if (missing.length) {
      console.error(JSON.stringify({ ok: false, audit_id: row.id, error: 'UNVERIFIED_OR_NONZERO_COST_RECEIPTS', missing }));
      continue;
    }

    // 2. Run true blinded physical-artifact evaluator and PRESERVE rendered PNGs permanently for Founder inspection
    const archiveDir = join(homedir(), '.config/p2media/arena_eval_artifacts', row.id);
    const rendersDir = join(archiveDir, 'renders');
    mkdirSync(rendersDir, { recursive: true });
    const inPath = join(archiveDir, 'eval_input.json');
    writeFileSync(inPath, JSON.stringify({ frozen_manifest, trial_bundle, scope_fields }, null, 2));
    const raw = execFileSync('python3', [
      'studio/arena_independent_evaluator.py',
      '--input-json', inPath,
      '--private-jwk-file', privFile,
      '--artifact-dir', rendersDir,
    ], { encoding: 'utf8' });
    const evalOut = JSON.parse(raw);
    writeFileSync(join(archiveDir, 'eval_output.json'), JSON.stringify(evalOut, null, 2));

    // 3. Cryptographically verify through exact OMEGA verifier
    const verifyEnv = {
      P2MEDIA_RUNTIME_ENV: 'preview',
      P2MEDIA_PREVIEW_ISOLATED: 'true',
      CF_PAGES_COMMIT_SHA: scope_fields.deployment_sha,
      P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: pubJwk,
    };
    const verified = await verifyIndependentExecution(verifyEnv, evalOut.signed_record, {
      purpose: scope_fields.purpose,
      environment: 'PREVIEW',
      channel_id: scope_fields.channel_id,
      subject_agent_id: scope_fields.subject_agent_id,
    });
    if (!verified) {
      console.error(JSON.stringify({ ok: false, audit_id: row.id, error: 'CRYPTO_VERIFICATION_FAILED' }));
      continue;
    }

    // 4. Settle SYNAPSE transfer honestly into ARENA_DB (VALIDATED_TRANSFER only if delta_pp > 0)
    if (scope_fields.purpose === 'synapse_transfer') {
      const transferId = scope_fields.transfer_id;
      const existing = d1Query(`SELECT status FROM omega_synapse_transfers WHERE id = ${sqlStr(transferId)}`);
      if (!existing.length || existing[0].status !== 'PENDING_INDEPENDENT_EVAL') {
        console.log(JSON.stringify({ ok: true, skipped: true, transfer_id: transferId, current_status: existing[0]?.status }));
        continue;
      }
      const verdict = verified.delta_pp > 0 ? 'VALIDATED_TRANSFER' : 'NEGATIVE_TRANSFER_REJECTED';
      const evidenceId = 'SYN-EVAL-' + transferId;
      const provStr = JSON.stringify(evalOut.signed_record);
      const provHash = await hashEvidenceText(provStr);
      const now = new Date().toISOString();
      d1Query(`UPDATE omega_synapse_transfers
        SET status=${sqlStr(verdict)}, evaluator_agent_id=${sqlStr(verified.doc.evaluator_agent_id)},
            baseline_score=${verified.before}, transferred_score=${verified.after},
            transfer_delta=${verified.delta_pp}, updated_at=${sqlStr(now)}
        WHERE id=${sqlStr(transferId)} AND status='PENDING_INDEPENDENT_EVAL'`);
      d1Query(`INSERT OR IGNORE INTO omega_evidence_ledger
        (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
        VALUES (${sqlStr(evidenceId)}, 'tamanina_space', ${sqlStr(row.correlation_id)}, 'omega_independent_synapse_comparison',
          'paired_delta_pp', ${verified.delta_pp}, ${verified.doc.cases.length}, ${sqlStr(provStr)}, ${sqlStr(provHash)},
          ${sqlStr(verified.doc.evaluated_at)}, ${sqlStr(now)})`);

      let promotedKnowledgeId = null;
      if (verdict === 'VALIDATED_TRANSFER') {
        const expRow = d1Query(`SELECT supporting_evidence_ids_json, limitations_counterexamples_json, confidence FROM omega_synapse_experiences WHERE id = ${sqlStr(scope_fields.previous_experience_id)}`)[0];
        const trfRow = d1Query(`SELECT transferred_principle_ar FROM omega_synapse_transfers WHERE id = ${sqlStr(transferId)}`)[0];
        const evIds = JSON.parse(expRow?.supporting_evidence_ids_json || '[]');
        const primaryEvId = evIds[0] || evidenceId;
        const principle = String(trfRow?.transferred_principle_ar || '').trim();
        promotedKnowledgeId = 'OMG-KNW-' + transferId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
        const cHash = await hashEvidenceText(`tamanina_space|${scope_fields.subject_agent_id}|${principle}`);
        const kProv = JSON.stringify({
          experience_id: scope_fields.previous_experience_id,
          transfer_id: transferId,
          eval_evidence_id: evidenceId,
          source_agent_id: scope_fields.source_agent_id,
          target_agent_id: scope_fields.subject_agent_id,
          evaluator_agent_id: verified.doc.evaluator_agent_id,
          delta_pp: verified.delta_pp,
          environment: 'PREVIEW',
        });
        d1Query(`INSERT OR IGNORE INTO omega_knowledge
          (id, scope_type, scope_id, channel_id, knowledge_class, topic_key, title_ar, content_ar, content_hash,
           provenance_json, confidence, limitations_ar, source_ref_id, quarantined, embedding_version, vector_json,
           observed_at, created_at, updated_at)
          VALUES (${sqlStr(promotedKnowledgeId)}, 'EMPLOYEE', ${sqlStr(scope_fields.subject_agent_id)}, 'tamanina_space',
            'VALIDATED_LESSON', ${sqlStr('synapse_transfer:' + transferId)}, ${sqlStr(principle.slice(0, 120))},
            ${sqlStr(principle)}, ${sqlStr(cHash)}, ${sqlStr(kProv)}, ${Number(expRow?.confidence || 0.75)},
            'Pre-publication physical gates only', ${sqlStr(primaryEvId)}, 0, 'char_ngram_v1', '{}',
            ${sqlStr(verified.doc.evaluated_at)}, ${sqlStr(now)}, ${sqlStr(now)})`);
      }
      console.log(JSON.stringify({
        ok: true,
        settled: 'synapse_transfer',
        transfer_id: transferId,
        verdict,
        evidence_id: evidenceId,
        promoted_knowledge_id: promotedKnowledgeId,
        before_pass_rate: evalOut.before_pass_rate,
        after_pass_rate: evalOut.after_pass_rate,
        delta_pp: verified.delta_pp,
        audit_details: evalOut.audit_details,
      }, null, 2));
    }

    if (scope_fields.purpose === 'fractal_composition') {
      const compId = detail.composition_id || ('FRC-CMP-' + row.id.slice(-8));
      const existing = d1Query(`SELECT id FROM omega_fractal_compositions WHERE id = ${sqlStr(compId)}`);
      if (existing.length) continue;
      const evidenceId = 'FRC-EVAL-' + compId;
      const provStr = JSON.stringify(evalOut.signed_record);
      const provHash = await hashEvidenceText(provStr);
      const now = new Date().toISOString();
      const sortedCompIds = detail.component_skill_ids || [];
      const accepted = verified.delta_pp > 0;
      const composedSkillId = accepted ? ('FRC-CSK-' + compId.slice(-8)) : null;
      d1Query(`INSERT OR IGNORE INTO omega_evidence_ledger
        (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
        VALUES (${sqlStr(evidenceId)}, 'tamanina_space', ${sqlStr(row.correlation_id)}, 'omega_independent_fractal_comparison',
          'paired_delta_pp', ${verified.delta_pp}, ${verified.doc.cases.length}, ${sqlStr(provStr)}, ${sqlStr(provHash)},
          ${sqlStr(verified.doc.evaluated_at)}, ${sqlStr(now)})`);
      if (accepted) {
        d1Query(`INSERT OR IGNORE INTO omega_fractal_skill_nodes
          (id, version, skill_key, title_ar, domain, owner_agent_id, channel_scope, is_generalizable,
           node_kind, supporting_evidence_ids_json, linked_experience_ids_json, linked_strategy_ids_json,
           linked_experiment_ids_json, prerequisite_skill_ids_json, applicable_conditions_json,
           resource_requirements_json, successful_outcomes_json, known_limitations_json,
           compatible_skill_ids_json, incompatible_skill_ids_json, rollback_parent_id, status,
           last_used_at, created_at, updated_at)
          VALUES (${sqlStr(composedSkillId)}, 1, ${sqlStr(scope_fields.composition_key)}, ${sqlStr(String(detail.capability_summary_ar || detail.hypothesis_ar || '').slice(0, 200))},
            'production_optimization', ${sqlStr(scope_fields.subject_agent_id)}, 'tamanina_space', 0, 'COMPOSED_SKILL',
            ${sqlStr(JSON.stringify([evidenceId]))}, '[]', '[]', '[]', ${sqlStr(JSON.stringify(sortedCompIds))}, '[]', '{}',
            ${sqlStr(JSON.stringify([`delta_pp=${verified.delta_pp}`]))}, ${sqlStr(JSON.stringify(detail.known_limitations || []))},
            '[]', '[]', NULL, 'VALIDATED', ${sqlStr(now)}, ${sqlStr(now)}, ${sqlStr(now)})`);
      }
      d1Query(`INSERT OR IGNORE INTO omega_fractal_compositions
        (id, channel_scope, proposer_agent_id, evaluator_agent_id, composed_skill_id, component_skill_ids_json,
         hypothesis_ar, capability_summary_ar, unseen_task_set_id, baseline_score, composed_score,
         delta_score, resource_delta_units, compounding_depth, status, rejection_reason, evidence_id, correlation_id, created_at)
        VALUES (${sqlStr(compId)}, 'tamanina_space', ${sqlStr(scope_fields.subject_agent_id)}, ${sqlStr(verified.doc.evaluator_agent_id)},
          ${composedSkillId ? sqlStr(composedSkillId) : 'NULL'}, ${sqlStr(JSON.stringify(sortedCompIds))},
          ${sqlStr(String(detail.hypothesis_ar || ''))}, ${sqlStr(String(detail.capability_summary_ar || ''))},
          ${sqlStr(scope_fields.unseen_task_set_id)}, ${verified.before}, ${verified.after},
          ${Math.round((verified.after - verified.before) * 10000) / 10000}, 0, 1,
          ${sqlStr(accepted ? 'VALIDATED_COMPOSITION' : 'REJECTED_NO_MEASURABLE_VALUE')},
          ${accepted ? 'NULL' : "'NO_MEASURED_IMPROVEMENT'"}, ${sqlStr(evidenceId)}, ${sqlStr(row.correlation_id)}, ${sqlStr(now)})`);
      console.log(JSON.stringify({
        ok: true,
        settled: 'fractal_composition',
        composition_id: compId,
        composed_skill_id: composedSkillId,
        status: accepted ? 'VALIDATED_COMPOSITION' : 'REJECTED_NO_MEASURABLE_VALUE',
        evidence_id: evidenceId,
        delta_pp: verified.delta_pp,
        audit_details: evalOut.audit_details,
      }, null, 2));
    }
  }
}

main().catch(err => { console.error(err); process.exit(1); });
