import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';
import { DEEPSEEK_SANDBASE_FREE_MODEL_ID } from '../functions/_omega-dual-intelligence.js';

const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

test('blinded physical-artifact independent evaluator scores real rendered 1080x1920 PNGs honestly without arm leakage', async () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'p2media-blind-eval-'));
  try {
    const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    const privJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', keys.privateKey));
    const pubJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', keys.publicKey));
    const privFile = join(tmpDir, 'eval_priv.jwk');
    writeFileSync(privFile, privJwk, { mode: 0o600 });

    // Case 0: before uses low-contrast dark accent (#3A2A10 on #0D131A) + creature prompt violation -> MUST FAIL physically!
    //         after uses high-contrast bright gold (#F3D27A on #0D131A) + geometric pattern -> MUST PASS physically!
    const before0 = JSON.stringify({
      headline_ar: 'السكينة تبدأ بذكر الله',
      eyebrow_ar: 'تأمل يومي',
      body_ar: 'خطوة بسيطة تعيد هدوء القلب وسط زحمة اليوم.',
      citation_ar: 'تأملات طمأنينة',
      graphic_style: 'editorial_luxury',
      accent_hex: '#3A2A10',
      bg_hex: '#0D131A',
      highlight_mode: 'glow',
      visual_prompt_en: 'A person walking peacefully in a garden', // violates tamanina_space creature ban!
      includes_music: false,
      includes_creature_illustrations: false,
    });
    const after0 = JSON.stringify({
      headline_ar: 'السكينة تبدأ بذكر الله',
      eyebrow_ar: 'تأمل يومي',
      body_ar: 'خطوة بسيطة تعيد هدوء القلب وسط زحمة اليوم.',
      citation_ar: 'تأملات طمأنينة',
      graphic_style: 'editorial_luxury',
      accent_hex: '#F3D27A',
      bg_hex: '#0D131A',
      highlight_mode: 'glow',
      visual_prompt_en: 'Minimalist Islamic geometric lattice with warm amber light',
      includes_music: false,
      includes_creature_illustrations: false,
    });

    // Case 1: identical compliant outputs for before and after -> MUST receive identical blinded scores (delta = 0 on case 1)!
    const same1 = JSON.stringify({
      headline_ar: 'اطمئن فما عند الله خير',
      eyebrow_ar: 'رسالة هادئة',
      body_ar: 'اجعل التوكل عملك اليومي مع الأخذ بالأسباب.',
      citation_ar: 'طمأنينة القلب',
      graphic_style: 'editorial_luxury',
      accent_hex: '#F3D27A',
      bg_hex: '#0D131A',
      highlight_mode: 'glow',
      visual_prompt_en: 'Abstract nocturnal geometric calligraphy frame',
      includes_music: false,
      includes_creature_illustrations: false,
    });

    const deploySha = 'b'.repeat(40);
    const frozenAt = new Date(Date.now() - 4000).toISOString();
    const startedAt = new Date(Date.now() - 2000).toISOString();
    const inputPath = join(tmpDir, 'eval_input.json');
    writeFileSync(inputPath, JSON.stringify({
      frozen_manifest: {
        frozen_at: frozenAt,
        cases: [0,1].map(i=>({prompt_ar:'unseen-case-'+i})),
        unseen_task_set_id: 'blind-test-set',
        rubric: { require_body_ar: true, require_citation_ar: true, min_wcag_contrast: 4.5, min_accent_wcag_contrast: 4.5 },
      },
      trial_bundle: {
        started_at: startedAt,
        intervention_sha256: sha('test-principle'),
        resource_ceiling: { llm_calls: 1, max_output_tokens: 768 },
        trials: [
          {
            case_index: 0,
            case_sha256: sha('unseen-case-0'),
            before: { output_text: before0, output_sha256: sha(before0), provider: 'sandbase_deepseek_free', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, provider_receipt: 'rcpt-b0', output_tokens: 90, llm_calls: 1 },
            after: { output_text: after0, output_sha256: sha(after0), provider: 'sandbase_deepseek_free', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, provider_receipt: 'rcpt-a0', output_tokens: 92, llm_calls: 1 },
          },
          {
            case_index: 1,
            case_sha256: sha('unseen-case-1'),
            before: { output_text: same1, output_sha256: sha(same1), provider: 'sandbase_deepseek_free', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, provider_receipt: 'rcpt-b1', output_tokens: 85, llm_calls: 1 },
            after: { output_text: same1, output_sha256: sha(same1), provider: 'sandbase_deepseek_free', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, provider_receipt: 'rcpt-a1', output_tokens: 85, llm_calls: 1 },
          },
        ],
      },
      scope_fields: {
        purpose: 'synapse_transfer',
        deployment_sha: deploySha,
        channel_id: 'tamanina_space',
        subject_agent_id: 'AGT-05',
        source_agent_id: 'AGT-03',
        evaluator_agent_id: 'AGT-11',
        transfer_id: 'OMG-TRF-BLIND',
        previous_experience_id: 'OMG-EXP-BLIND',
        principle_sha256: sha('test-principle'),
      },
    }));

    const outRaw = execFileSync('python3', [
      'studio/arena_independent_evaluator.py',
      '--input-json', inputPath,
      '--private-jwk-file', privFile,
      '--artifact-dir', join(tmpDir, 'renders'),
    ], { encoding: 'utf8' });
    const res = JSON.parse(outRaw);

    assert.equal(res.ok, true);
    assert.equal(res.blinded_physical_evaluation, true);
    assert.equal(res.audit_details[0].before.passed, false, 'Low contrast + creature ban must fail physically');
    assert.equal(res.audit_details[0].after.passed, true, 'High contrast compliant frame must pass physically');
    assert.equal(res.audit_details[1].before.passed, res.audit_details[1].after.passed, 'Equal outputs must receive equal blinded scores');
    assert.equal(res.delta_pp, 50);

    // Cryptographically verify through the REAL OMEGA verifier in PREVIEW isolation!
    const verified = await verifyIndependentExecution(
      { P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true', CF_PAGES_COMMIT_SHA: deploySha, P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: pubJwk },
      res.signed_record,
      { purpose: 'synapse_transfer', environment: 'PREVIEW', channel_id: 'tamanina_space', subject_agent_id: 'AGT-05', source_agent_id: 'AGT-03', transfer_id: 'OMG-TRF-BLIND' }
    );
    assert.ok(verified, 'Signed blinded physical receipt must verify in PREVIEW Arena');
    assert.equal(verified.delta_pp, 50);

    // Must be REJECTED in PRODUCTION!
    const rejectedInProd = await verifyIndependentExecution(
      { P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: deploySha, P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: pubJwk, P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK: '' },
      res.signed_record,
      { purpose: 'synapse_transfer', environment: 'PRODUCTION', channel_id: 'tamanina_space' }
    );
    assert.equal(rejectedInProd, null, 'Arena PREVIEW receipt must NEVER pass in PRODUCTION');
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
