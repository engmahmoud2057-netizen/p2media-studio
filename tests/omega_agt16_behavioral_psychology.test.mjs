import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import {
  CREATOR_AGENTS_10,
  CANONICAL_AGENT_BY_ID,
  ensureCreatorTables,
  getCanonicalEmployee,
  getExplicitlyAddressedEmployeeIds,
} from '../functions/_creator-core.js';
import { assertOmegaContractInvariants, ensureOmegaTables, OMEGA_CONTRACT_POLICY } from '../functions/_omega-foundation.js';
import { COMPLEXITY_ROUTING_TIERS, selectComplexityRoutingTier } from '../functions/_omega-cognitive-policy.js';
import { ensureAudienceIntelligenceTables } from '../functions/_audience-intelligence.js';
import {
  AGT16_ID,
  AGT16_NAME_AR,
  HOOK_ARCHETYPES,
  SOCIAL_TENSIONS,
  analyzeAudiencePsychologyFromD1,
  auditBehavioralPsychologyGuards,
  evaluateAndEnrichEpisodePsychology,
  persistPsychologyHookTag,
  summarizePsychologyBriefForPrompt,
} from '../functions/_omega-behavioral-psychology.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const norm = (v) => (v === undefined ? null : v);
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => {
        const clean = args.map(norm);
        return {
          async first() { return raw.prepare(sql).get(...clean) ?? null; },
          async all() { return { results: raw.prepare(sql).all(...clean) }; },
          async run() {
            const info = raw.prepare(sql).run(...clean);
            return { success: true, meta: { changes: Number(info?.changes || 0) } };
          },
        };
      };
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

test('AGT-16 is registered canonically (16 employees), passes contract invariants, and seeds D1 agents table', async () => {
  assert.equal(CREATOR_AGENTS_10.length, 16);
  assert.equal(OMEGA_CONTRACT_POLICY.expected_employee_count, 16);
  const agt16 = CANONICAL_AGENT_BY_ID['AGT-16'];
  assert.ok(agt16);
  assert.equal(agt16.id, AGT16_ID);
  assert.equal(agt16.name_ar, AGT16_NAME_AR);
  assert.match(agt16.role_en, /Behavioral Psychology & Sociology/i);
  assert.equal(agt16.routing_tier, 'deepseek_first');
  assert.equal(getCanonicalEmployee('AGT-16').id, 'AGT-16');
  assert.equal(getCanonicalEmployee(AGT16_NAME_AR).id, 'AGT-16');
  assert.deepEqual(getExplicitlyAddressedEmployeeIds('AGT-16 رأيك في الهوك ده؟'), ['AGT-16']);
  assert.deepEqual(getExplicitlyAddressedEmployeeIds(`يا ${AGT16_NAME_AR} حلل التعليقات`), ['AGT-16']);

  const verdict = assertOmegaContractInvariants({ agents: CREATOR_AGENTS_10 });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.employees_verified, 16);

  const db = createSqliteD1();
  await ensureCreatorTables(db);
  const row = db.raw.prepare("SELECT COUNT(*) AS cnt FROM agents").get();
  assert.equal(row.cnt, 16);
  const d1Agt16 = db.raw.prepare("SELECT id, name_ar, routing_tier, status FROM agents WHERE id = 'AGT-16'").get();
  assert.equal(d1Agt16.id, 'AGT-16');
  assert.equal(d1Agt16.routing_tier, 'deepseek_first');
  assert.equal(d1Agt16.status, 'ACTIVE');
});

test('AGT-16 routes through Complexity Router deepseek_first ($0.00)', () => {
  const plan = selectComplexityRoutingTier({
    capability: 'behavioral_psychology_hook_enrichment',
    userText: 'لماذا يرهقك التعلّق بالبشر؟',
  });
  assert.equal(plan.routing_tier, COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST);
  assert.match(plan.preferred_order[0], /deepseek/i);
  assert.equal(plan.allow_deepseek_fallback, true);
});

test('auditBehavioralPsychologyGuards rejects clickbait lies, immodesty, Quran TTS, and music while allowing respectful scenes', () => {
  // Clickbait deception blocked
  const cb = auditBehavioralPsychologyGuards({
    channelId: 'tamanina_space',
    titleAr: 'شاهد قبل الحذف: سيتغير رزقك في 3 ثوانٍ!',
    hookAr: 'لا تتجاهل وإلا سيصيبك هم كبير',
  });
  assert.equal(cb.ok, false);
  assert.equal(cb.clickbait_clean, false);
  assert.ok(cb.violations.some((v) => v.code === 'POLICY_CLICKBAIT_DECEPTION_FORBIDDEN'));

  // Modesty violation blocked on tamanina_space
  const mod = auditBehavioralPsychologyGuards({
    channelId: 'tamanina_space',
    titleAr: 'قصة هادئة',
    hookAr: 'مشهد امرأة غير محجبة بملابس كاشفة',
  });
  assert.equal(mod.ok, false);
  assert.equal(mod.modesty_guard_clean, false);
  assert.ok(mod.violations.some((v) => v.code === 'POLICY_RELIGIOUS_MODESTY_GUARD'));

  // Sacred Quran TTS & music blocked on tamanina_space
  const qtts = auditBehavioralPsychologyGuards({
    channelId: 'tamanina_space',
    titleAr: 'آية اليوم',
    hookAr: 'توليد تلاوة بالذكاء الاصطناعي مع موسيقى حزينة',
  });
  assert.equal(qtts.ok, false);
  assert.equal(qtts.sacred_quran_clean, false);
  assert.ok(qtts.violations.some((v) => v.code === 'POLICY_QURAN_TTS_FORBIDDEN'));
  assert.ok(qtts.violations.some((v) => v.code === 'POLICY_NO_MUSIC_FORBIDDEN'));

  // Respectful scene mentioning men/birds/nature/modesty compliance MUST pass (no legacy animate-beings ban!)
  const ok = auditBehavioralPsychologyGuards({
    channelId: 'tamanina_space',
    titleAr: 'لماذا يرهقك التعلّق بالبشر؟ وكيف يستريح قلبك؟',
    hookAr: 'مشهد رجل يسير بهدوء وقت الفجر مع طيور في السماء وبدون موسيقى وبدون نساء غير محجبات',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.clickbait_clean, true);
  assert.equal(ok.modesty_guard_clean, true);
  assert.equal(ok.sacred_quran_clean, true);
});

test('analyzeAudiencePsychologyFromD1 stays truthful at sample_size=0 and extracts pain points when populated', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureAudienceIntelligenceTables(db);
  db.raw.exec(`
    CREATE TABLE IF NOT EXISTS yt_recent_comments (
      id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, video_id TEXT NOT NULL,
      viewer_anon_id TEXT NOT NULL, comment_text TEXT NOT NULL,
      likes_count INTEGER DEFAULT 0, published_at TEXT, fetched_at TEXT NOT NULL
    );
  `);

  const empty = await analyzeAudiencePsychologyFromD1(db, { channelId: 'tamanina_space' });
  assert.equal(empty.ok, true);
  assert.equal(empty.comments_sample_size, 0);
  assert.equal(empty.shorts_sample_size, 0);
  assert.deepEqual(empty.top_pain_points, []);
  assert.match(summarizePsychologyBriefForPrompt(empty), /sample_size=0/);

  // Populate channel-isolated comments (plus another channel to prove isolation!)
  db.raw.exec(`
    INSERT INTO yt_recent_comments (id, channel_id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at)
    VALUES
      ('c1', 'tamanina_space', 'ZB1835Dyh_0', 'v1', 'عندي تفكير زائد وأرق بالليل ومش عارف أنام', 12, '2026-12-15', '2026-12-16'),
      ('c2', 'tamanina_space', 'ZB1835Dyh_0', 'v2', 'دماغي مرهقة من التفكير في بكرة والقلق', 8, '2026-12-15', '2026-12-16'),
      ('c3', 'zozo_crew',      'ZOZO_VID',    'v3', 'تعلّق وفقد وحزن على التونة', 99, '2026-12-15', '2026-12-16');
    INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, window_label, views, avg_pct_viewed, source, evaluated_at)
    VALUES
      ('s1', 'tamanina_space', 'ZB1835Dyh_0', 'rolling_28d', 1100, 54.2, 'test', '2026-12-16'),
      ('s2', 'tamanina_space', 'r0Z_zW8ubws', 'rolling_28d', 230,  38.0, 'test', '2026-12-16');
  `);

  const full = await analyzeAudiencePsychologyFromD1(db, { channelId: 'tamanina_space' });
  assert.equal(full.ok, true);
  assert.equal(full.comments_sample_size, 2);
  assert.equal(full.shorts_sample_size, 2);
  assert.equal(full.top_pain_points[0].social_tension, 'overthinking_exhaustion');
  assert.equal(full.top_pain_points[0].mentions, 2);
  assert.equal(full.retention_summary.above_target_count, 1);
  assert.equal(full.retention_summary.below_target_count, 1);
  assert.equal(full.retention_summary.ctr_target_pct, 1.64);
  assert.equal(full.retention_summary.retention_target_pct, 50.05);
});

test('evaluateAndEnrichEpisodePsychology enriches valid episode, persists SYNAPSE v2 tag, and rejects clickbait input', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);

  const enriched = await evaluateAndEnrichEpisodePsychology({
    db,
    env: {},
    channelId: 'tamanina_space',
    episode: {
      id: 'EP-6788B6FC',
      title_ar: 'لماذا يرهقك التعلّق بالبشر؟ وكيف يستريح قلبك؟',
      hook_ar: 'التعلق بالناس بيتعب',
      script: { scenes: [{ voiceover: 'كل ما بتتعلق ببني آدم قلبك بيتعب' }] },
    },
    useLiveLlm: false,
  });
  assert.equal(enriched.ok, true);
  assert.equal(enriched.verdict, 'APPROVED_ENRICHED');
  assert.equal(enriched.employee_id, 'AGT-16');
  assert.equal(enriched.routing_tier, 'deepseek_first');
  assert.equal(enriched.cost_usd, 0);
  assert.ok(HOOK_ARCHETYPES.includes(enriched.hook_archetype));
  assert.ok(SOCIAL_TENSIONS.some((t) => t.id === enriched.social_tension));
  assert.equal(enriched.synapse_metadata.target_ctr_pct, 1.64);
  assert.equal(enriched.synapse_metadata.target_retention_pct, 50.05);

  const persisted = await persistPsychologyHookTag(db, {
    channelId: 'tamanina_space',
    episodeId: 'EP-6788B6FC',
    enrichment: enriched,
  });
  assert.equal(persisted.ok, true);
  const tagRow = db.raw.prepare("SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?").get(persisted.tag_key);
  assert.equal(tagRow.status, 'TAGGED');
  const parsedTag = JSON.parse(tagRow.response_json);
  assert.equal(parsedTag.hook_archetype, enriched.hook_archetype);
  assert.equal(parsedTag.social_tension, enriched.social_tension);

  const rejected = await evaluateAndEnrichEpisodePsychology({
    db,
    env: {},
    channelId: 'tamanina_space',
    episode: { id: 'EP-BAD', title_ar: 'شاهد قبل الحذف: السر الذي يخفونه عنك!', hook_ar: 'لن تصدق ما حدث' },
    useLiveLlm: false,
  });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.verdict, 'REJECTED_GUARD_VIOLATION');
});
