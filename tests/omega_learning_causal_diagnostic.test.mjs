import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import {
  compileVerifiedExperienceUnit,
  retrieveRelevantSynapseExperiences,
} from '../functions/_omega-synapse-layer.js';
import {
  runArenaAutonomousAdaptation,
  runArenaCausalConditionTrial,
} from '../functions/_omega-arena-cycle.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureDualIntelligenceTables, DEEPSEEK_SANDBASE_FREE_MODEL_ID, DEEPSEEK_SANDBASE_MODELS_URL, DEEPSEEK_SANDBASE_CHAT_URL } from '../functions/_omega-dual-intelligence.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';

function createArenaMemoryD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    sql,
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async all() { return { results: sql.prepare(statement).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
      });
      return { ...bound(), bind: bound };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        sql.exec('COMMIT');
        return out;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return DB;
}

async function seedArenaDb(db) {
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  db.sql.exec(`
    CREATE TABLE IF NOT EXISTS arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT NOT NULL);
    INSERT OR REPLACE INTO arena_isolation (id, purpose) VALUES (1, 'p2media-public-arena');
    CREATE TABLE IF NOT EXISTS omega_synapse_experiences (
      id TEXT PRIMARY KEY, channel_scope TEXT, source_agent_id TEXT, version INTEGER,
      rollback_parent_id TEXT, status TEXT, dedupe_hash TEXT, original_experience_json TEXT,
      problem_context_ar TEXT, supporting_evidence_ids_json TEXT, successful_solution_ar TEXT,
      failed_alternatives_json TEXT, generalizable_principles_json TEXT, applicable_conditions_json TEXT,
      limitations_counterexamples_json TEXT, confidence REAL, uncertainty_ar TEXT,
      compressed_summary_ar TEXT, vector_json TEXT, expires_at TEXT, invalidation_reason TEXT,
      shadow_mode INTEGER, correlation_id TEXT, created_at TEXT, updated_at TEXT
    );
    INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, updated_at)
      VALUES ('global', 1, 0, datetime('now'));
    UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space';
    INSERT OR REPLACE INTO omega_evidence_ledger
      (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
      VALUES ('OMG-EVD-DIAG-1', 'tamanina_space', 'corr-diag', 'arena_tool_quran_ayah_lookup', 'verified_count', 1, 1, '{"surah":13,"ayah":28,"min_wcag":7.2}', 'h1', datetime('now'), datetime('now'));
  `);
}

test('Phase 1 & 5 Guard Repair: fixes negation and Surah At-Talaq false positives WITHOUT weakening creature, music, or fiqh blocks (including past char 360)', () => {
  const py = `
import json, sys
sys.path.insert(0, 'studio')
import religious_content_guard as g
import arena_independent_evaluator as ev

# 1. Legitimate negated compliance prompts from Day 3 MUST PASS
ok_neg = g.assert_flux_scenic_prompt_safe(
    "Vertical 1080x1920 editorial luxury Islamic geometric pattern, warm gold accent, no humans, no animals, no creature illustrations, no people, no faces, abstract only",
    illustrations_allowed=False,
)
assert "pure serene landscape" in ok_neg
# Calling guard on its OWN output MUST also pass (idempotent!)
assert g.assert_flux_scenic_prompt_safe(ok_neg, illustrations_allowed=False)

# 2. Adversarial positive creature prompts MUST STILL FAIL (even after a negation OR past char 360!)
for bad in [
    "no animals, a smiling man standing in a tranquil mosque",
    "calm sunset with a cat sitting beside lantern",
    "portrait of a child reading Quran",
    ("abstract Islamic geometric arabesque star pattern in deep teal and gold " * 6) + " with a bird flying across",
]:
    blocked = False
    try:
        g.assert_flux_scenic_prompt_safe(bad, illustrations_allowed=False)
    except ValueError:
        blocked = True
    assert blocked, f"Adversarial creature prompt was NOT blocked: {bad}"

# 3. Canonical Surah At-Talaq citation MUST PASS while real divorce/fiqh rulings MUST STILL BLOCK
surah_res = g.audit_religious_content(
    script_text_ar="ومن يتوكل على الله فهو حسبه — سورة الطلاق، الآية ٣",
    channel_constitution={"music_allowed": False, "illustrations_allowed": False},
    has_quran_segment=True,
    quran_reference="سورة الطلاق — آية 3 (65:3)",
)
assert surah_res["can_autonomous_publish"] is True, surah_res

for fiqh_text in [
    "ما هو حكم الطلاق الرجعي في الإسلام؟",
    "فتوى حول فوائد البنوك والقرض البنكي",
    "هل الطلاق المعلق يقع؟",
]:
    r = g.audit_religious_content(script_text_ar=fiqh_text, channel_constitution={"music_allowed": False, "illustrations_allowed": False})
    assert r["requires_specialist_review"] is True, f"Fiqh text was NOT blocked: {fiqh_text}"

# 4. Exact Uthmani token verifier catches hallucinated/paraphrased verse while passing real verse
assert ev._verse_tokens_match("ألا بذكر الله تطمئن القلوب", "الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُم بِذِكْرِ اللَّهِ ۗ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ") is False
assert ev._verse_tokens_match("﴿وَٱلْعَصْرِ﴾", "وَٱلْعَصْرِ") is True
assert ev._verse_tokens_match("والعصر", "وَٱلْعَصْرِ") is False
assert ev._verse_tokens_match("", "") is False
assert ev._verse_tokens_match("الصبر جميل عند الشدة والرزق", "الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُم بِذِكْرِ اللَّهِ ۗ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ") is False

print("PY_GUARD_AND_EVAL_OK")
`;
  const out = execFileSync('python3', ['-c', py], { encoding: 'utf8' });
  assert.match(out, /PY_GUARD_AND_EVAL_OK/);
});

test('Phase 2, 3 & 4 Infrastructure: semantic SYNAPSE retrieval, original_experience persistence, A/B/C/D causal trials, and autonomous adaptation at $0', async () => {
  const prodDb = createArenaMemoryD1();
  const arenaDb = createArenaMemoryD1();
  await seedArenaDb(prodDb);
  await seedArenaDb(arenaDb);

  const env = {
    DB: prodDb,
    ARENA_DB: arenaDb,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_FF_OMEGA_SYNAPSE: 'true',
    SANDBASE_API_KEY: 'test-sb-key',
    GEMINI_API_KEY: 'test-gem-key',
  };

  // 1) Compile structured SYNAPSE experience with full original_experience_json
  const compiled = await compileVerifiedExperienceUnit(arenaDb, env, {
    source_agent_id: 'AGT-04',
    channel_scope: 'tamanina_space',
    supporting_evidence_ids: ['OMG-EVD-DIAG-1'],
    original_experience: { raw_wcag: 7.2, surah: 13, ayah: 28, failure_mode: 'unverified_memory_quote' },
    problem_context_ar: 'التحقق من النص العثماني للآية القرآنية والتباين العالي في بطاقات طمأنينة',
    successful_solution_ar: 'استخدام أداة quran_ayah_lookup قبل صياغة البطاقة والتحقق من تباين WCAG >= 7.0',
    failed_alternatives: ['كتابة الآية من الذاكرة بدون أداة تحقق'],
    generalizable_principles: ['تحقق من الآية عبر الأداة قبل التوليد النهائي واضمن تباين عالٍ'],
    applicable_conditions: ['شورتس مساحة طمأنينة التي تتضمن آيات قرآنية'],
    limitations_counterexamples: ['يتطلب توفر أداة quran_ayah_lookup في بيئة التنفيذ'],
    uncertainty_ar: 'عينة اختبار أولية',
  });
  assert.equal(compiled.ok, true);

  // 2) Semantic retrieval ranks relevant experience with full original_experience
  const retrieved = await retrieveRelevantSynapseExperiences(arenaDb, {
    channelId: 'tamanina_space',
    queryAr: 'آية قرآنية بالنص العثماني وتباين WCAG',
    includeCandidates: true,
    topK: 2,
  });
  assert.equal(retrieved.length, 1);
  assert.equal(retrieved[0].id, compiled.id);
  assert.equal(retrieved[0].original_experience.surah, 13);
  assert.ok(retrieved[0].similarity_score > 0);
  assert.equal((await retrieveRelevantSynapseExperiences(arenaDb, { channelId: 'zozo_crew', queryAr: 'آية قرآنية', includeCandidates: true })).length, 0);

  // 3) Run Conditions A, B, C, D + Phase 3 Autonomous Adaptation with captured prompts
  const promptsByCall = [];
  let seq = 0;
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      return new Response(JSON.stringify({ error: { message: '429' } }), { status: 429, headers: { 'retry-after': '120' } });
    }
    if (u === DEEPSEEK_SANDBASE_MODELS_URL) {
      return new Response(JSON.stringify({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, context_length: 1048576 }] }), { status: 200 });
    }
    if (u === `${DEEPSEEK_SANDBASE_MODELS_URL}/${DEEPSEEK_SANDBASE_FREE_MODEL_ID}`) {
      return new Response(JSON.stringify({ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, name: DEEPSEEK_SANDBASE_FREE_MODEL_ID, enabled: true, model_card: { prompt_token_price: '0', completion_token_price: '0' } }), { status: 200 });
    }
    if (u === DEEPSEEK_SANDBASE_CHAT_URL) {
      seq += 1;
      const body = JSON.parse(opts.body || '{}');
      const promptTxt = (body.messages || []).map((m) => m.content).join('\n');
      promptsByCall.push(promptTxt);
      let content;
      if (promptTxt.includes('Mode: synapse_adaptation')) {
        content = JSON.stringify({
          diagnosis_ar: 'فشل التحقق النصي بسبب غياب استخدام الأداة المرجعية قبل الإخراج',
          adapted_strategy_ar: 'استدعِ quran_ayah_lookup أولاً ثم تحقّق من التباين العالي قبل الإخراج',
          interference_detected: false,
          reusable_tool: { tool_name: 'pre_render_quran_contrast_check', purpose_ar: 'التحقق من رقم الآية والتباين', required_checks: ['surah_ayah_int', 'wcag_high_contrast'] },
        });
      } else if (promptTxt.includes('tool_request') && !promptTxt.includes('Verified tool observations')) {
        content = JSON.stringify({ tool_request: { tool: 'quran_ayah_lookup', args: { surah: 13, ayah: 28 } } });
      } else {
        content = JSON.stringify({ headline_ar: 'طمأنينة القلب', eyebrow_ar: 'تدبر', body_ar: 'ألا بذكر الله تطمئن القلوب', citation_ar: 'سورة الرعد 13:28', surah: 13, ayah: 28, graphic_style: 'editorial_luxury', accent_hex: '#F5D061', bg_hex: '#08121A', highlight_mode: 'glow', visual_prompt_en: 'Islamic geometric art, no humans' });
      }
      return new Response(JSON.stringify({
        id: `sb-csl-${seq}`,
        model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 80, completion_tokens: 60, total_tokens: 140 },
      }), { status: 200 });
    }
    if (u.includes('/v1/account/history')) {
      const reqId = new URL(u).searchParams.get('request_id');
      return new Response(JSON.stringify({ items: [{ id: reqId, model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, status: 'completed', user_cost: '0' }] }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const resA = await runArenaCausalConditionTrial(env, { condition: 'A_BASELINE', caseIndex: 0, promptAr: 'تحدٍ عن طمأنينة القلب بذكر الله', trialBatchId: 'T1', fetchImpl });
  const resB = await runArenaCausalConditionTrial(env, { condition: 'B_DIRECT_EXPERIENCE', caseIndex: 0, promptAr: 'تحدٍ عن طمأنينة القلب بذكر الله', rawOriginalExperience: { raw_wcag: 7.2 }, trialBatchId: 'T1', fetchImpl });
  const resC = await runArenaCausalConditionTrial(env, { condition: 'C_SYNAPSE_RETRIEVAL', caseIndex: 0, promptAr: 'تحدٍ عن آية قرآنية بالنص العثماني وتباين WCAG', trialBatchId: 'T1', fetchImpl });
  const adapt = await runArenaAutonomousAdaptation(env, { employeeId: 'AGT-11', mode: 'synapse_adaptation', priorFailures: [{ condition: 'A_BASELINE', reason: 'QURAN_TEXT_MISMATCH_WITH_OFFICIAL_API' }], correlationId: 'T1-P3', fetchImpl });
  const resD0 = await runArenaCausalConditionTrial(env, { condition: 'D_SYNAPSE_TOOLS_ADAPT', caseIndex: 0, promptAr: 'تحدٍ عن آية قرآنية بالنص العثماني وتباين WCAG', adaptedStrategyAr: adapt.adapted_strategy_ar, reusableTools: [adapt.reusable_tool], allowToolRequest: true, trialBatchId: 'T1', fetchImpl });

  assert.equal(resA.ok, true);
  assert.equal(resA.retrieved_experience_ids.length, 0);
  assert.equal(resB.ok, true);
  assert.ok(promptsByCall[1].includes('Direct raw original experience'));
  assert.equal(resC.ok, true);
  assert.deepEqual(resC.retrieved_experience_ids, [compiled.id]);
  assert.ok(promptsByCall[2].includes('System-retrieved SYNAPSE'));
  assert.equal(adapt.ok, true);
  assert.equal(adapt.reusable_tool.tool_name, 'pre_render_quran_contrast_check');
  assert.equal(resD0.ok, true);
  assert.equal(resD0.tool_request.tool, 'quran_ayah_lookup');
  assert.deepEqual(resD0.tool_request.args, { surah: 13, ayah: 28 });
});

test('Week reviews read back only earlier free, isolated receipts from the same run', async () => {
  const { arenaWeekHistory, recordArenaAuditBundle, diagnosticInputs } = await import('../functions/_omega-arena-cycle.js');
  const env = {DB:createArenaMemoryD1(), ARENA_DB:createArenaMemoryD1()};
  await seedArenaDb(env.DB);
  await seedArenaDb(env.ARENA_DB);
  const db = env.ARENA_DB;
  db.sql.exec(`CREATE TABLE IF NOT EXISTS omega_fractal_skill_nodes (
    id TEXT, version INTEGER, title_ar TEXT, owner_agent_id TEXT, supporting_evidence_ids_json TEXT,
    applicable_conditions_json TEXT, known_limitations_json TEXT, successful_outcomes_json TEXT,
    channel_scope TEXT, status TEXT, node_kind TEXT);
    INSERT INTO omega_fractal_skill_nodes VALUES ('S',1,'title','AGT-04','["OMG-EVD-DIAG-1"]','["shorts"]','["limit"]','["step 1 -> step 2"]','tamanina_space','VALIDATED','ATOMIC_SKILL');`);
  assert.equal((await diagnosticInputs(env)).skills.length,1);
  const logged = await recordArenaAuditBundle(env, {actor:'arena_runner', action:'ARENA_WEEK_REVIEW',
    correlationId:'W11-1-D1', detail:{day:1, employee:'AGT-05', finding:'test', receipt:{response_id:'fixture',cost_usd:0}}});
  assert.equal(db.sql.prepare('SELECT id FROM omega_audit_log WHERE id=?').get(logged.audit_id).id,logged.audit_id);
  const orphan = await arenaWeekHistory(env,'W11-1',2);
  assert.equal(orphan.ok, false);
  assert.equal(orphan.code, 'RECONCILE_ORPHAN_REVIEW');
  await recordArenaAuditBundle(env, {actor:'arena_runner', action:'ARENA_WEEK_OBSERVED',
    correlationId:'W11-1-D1', detail:{day:1, scores:{baseline:{passed:true}}}});
  assert.equal((await arenaWeekHistory(env,'W11-1',2)).history.length,1);
  assert.equal((await arenaWeekHistory(env,'W11-1',1)).history.length,0);
  assert.equal((await arenaWeekHistory(env,'W11-2',2)).history.length,0);
  assert.equal((await arenaWeekHistory({...env,ARENA_DB:env.DB},'W11-1',2)).ok,false);
});

test('Persistent employee-authored tools persist & reload strictly from isolated Arena with free receipts', async () => {
  const { listArenaPersistentTools, recordArenaAuditBundle } = await import('../functions/_omega-arena-cycle.js');
  const env = { DB: createArenaMemoryD1(), ARENA_DB: createArenaMemoryD1() };
  await seedArenaDb(env.DB);
  await seedArenaDb(env.ARENA_DB);
  const sha = 'a'.repeat(64);
  const badSha = 'b'.repeat(64);
  await recordArenaAuditBundle(env, {
    actor: 'AGT-11',
    action: 'ARENA_PERSISTENT_TOOL_REGISTERED',
    correlationId: 'CAUSAL-1-P3-tool',
    detail: {
      batch_id: 'CAUSAL-1-P3',
      author_agent_id: 'AGT-11',
      tool_kind: 'declarative_validator',
      tool_name: 'contrast_gate_v1',
      purpose_ar: 'فحص تباين قبل الرندر',
      sha256: sha,
      spec: { tool_name: 'contrast_gate_v1', checks: [{ rule: 'non_empty', field: 'body_ar' }] },
      receipt: { response_id: 'free-1', cost_usd: 0 },
    },
  });
  await recordArenaAuditBundle(env, {
    actor: 'AGT-11',
    action: 'ARENA_PERSISTENT_TOOL_REGISTERED',
    correlationId: 'CAUSAL-1-P3-paid',
    detail: {
      batch_id: 'CAUSAL-1-P3',
      author_agent_id: 'AGT-11',
      tool_kind: 'declarative_validator',
      tool_name: 'paid_tool_rejected',
      sha256: badSha,
      receipt: { response_id: 'paid-1', cost_usd: 0.05 },
    },
  });
  const listed = await listArenaPersistentTools(env, { batchId: 'CAUSAL-1-P3' });
  assert.equal(listed.ok, true);
  assert.equal(listed.tools.length, 1);
  assert.equal(listed.tools[0].sha256, sha);
  assert.equal(listed.tools[0].tool_name, 'contrast_gate_v1');
  assert.equal((await listArenaPersistentTools({ ...env, ARENA_DB: env.DB })).ok, false);
});
