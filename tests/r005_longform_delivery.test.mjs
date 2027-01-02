/**
 * R005 — Long-form delivery: nothing approved or written is lost between requests, days, rejections or renders.
 * Reproduces 2027-01-01: an approved 7-chapter idea failed 25 writing attempts inside one shared 104s clock and was
 * dropped at midnight. Isolated SQLite D1 + fake transport only ($0.00, zero live egress).
 */
import { buildUnifiedVisualVoiceContractDirective } from '../functions/_domain/media/episode-pure-policies.js';
import { readLongformRunState, remakeDailyLongform } from '../functions/_application/media/longform-daily-runs.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import cronDispatcher, { OMEGA_HEARTBEAT_CRON } from '../cron_dispatcher/src/index.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { applyFounderLiveRiskDecision, ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { measuredRequest } from '../functions/_studio-transport.js';
import { releaseDailyLongformEpisode } from '../functions/_application/media/release-longform-episode-use-case.js';
import { reviewStudioDraft } from '../functions/_application/media/creative-polish-use-cases.js';
import { maybeDispatchLateStudioRender } from '../functions/_application/institution/heartbeat-and-lifecycle-recovery-use-cases.js';
import { reapStaleIdempotencyLocks } from '../functions/_infrastructure/d1/institution-health-and-alerts-repository.js';
import {
  applyTargetedRevision,
  carryOverLongformProgress,
  dropSpokenSubtitleCopies,
  nextRevisionBase,
  shouldYieldLongformStep,
} from '../functions/_domain/media/longform-progress-policy.js';
import { REPO_ROOT, installNoLiveEgressGuard } from './helpers/r003_isolated_harness.mjs';
import { isShotListPrompt, makeChapterText, shotListReply } from './helpers/longform_chapters.mjs';
import { MAX_HELD_WORDS, applyShotReply, chaptersWithoutShots, episodeForReview, resolveShots } from '../functions/_domain/media/shot-list-policy.js';
import { recallSoundDesign } from '../functions/_domain/media/sound-design-policy.js';
import { computeEpisodeMaterialDigest } from '../functions/_domain/media/episode-pure-policies.js';
import { detectReligiousModestyViolation } from '../functions/_domain/media/creator-core-policies.js';

const CHANNEL = 'tamanina_space';
const MODEL = 'deepseek/deepseek-v4.1-flash:free';
const TITLE = 'الهروب اللي غيّر شروط صلح الحديبية';
const TOPIC = 'قصة أبي بصير وثبات الوفاء بالعهد في صلح الحديبية';
const SHOTS = ['shots', 'shots', 'shots', 'shots']; // seven chapters, two per request
const dayOffset = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const scene = (n) => ({
  scene_role: `chapter_${n}`, chapter_title_ar: `الفصل ${n}`, visual_source: 'athar_cinema',
  voice_name: 'Charon', locked_voice: 'Charon', on_screen_title_ar: `الفصل ${n}`,
  flux_prompt_en: `cinematic 16:9 Arabian desert documentary plate number ${n}, dawn light, no humans, no text`,
  on_screen_subtitle_ar: makeChapterText(n), voiceover: makeChapterText(n),
});

const REPLIES = {
  pitch: () => ({ pitches: [
    { title_ar: TITLE, topic_ar: TOPIC, hook_ar: 'شرط واحد في المعاهدة كان شكله خسارة… وطلع مفتاح النصر.',
      why_longform_not_stretched_short_ar: 'قصة متعددة الفصول والمواقف.', recommended_engine: 'engine_athar_cinema',
      chapter_outline_ar: ['الشرط الصعب', 'قرار العودة', 'الطريق للساحل', 'نقطة التحول', 'موقف قريش', 'إلغاء الشرط', 'الدرس الباقي'] },
    { title_ar: 'حكاية طريق الهجرة المنسي بين جبال الحجاز', topic_ar: 'التخطيط الدقيق في رحلة الهجرة النبوية',
      hook_ar: 'ليه الطريق مشي جنوباً بدل الشمال؟', why_longform_not_stretched_short_ar: 'خرائط ومراحل متعددة.',
      recommended_engine: 'engine_athar_cinema', chapter_outline_ar: ['البداية', 'الغار', 'الدليل', 'الساحل', 'الوصول', 'العبرة'] },
  ] }),
  khalid: () => ({ verdict: 'SELECT', winning_index: 0, winning_score: 88, summary_ar: 'قوس سردي متماسك.',
    required_structural_fixes_ar: [], vetoed_reasons_ar: [],
    pitch_audits: [{ pitch_index: 0, score: 88, decision: 'SELECT', is_stretched_short: false, is_preachy_or_boring: false }] }),
  act1: () => ({
    format: 'long', dialect: 'fusha', topic_ar: TOPIC, release_decision: 'APPROVE', title_ar: TITLE,
    hook_ar: 'شرط واحد في المعاهدة كان شكله خسارة… وطلع مفتاح النصر.',
    description_ar: 'رحلة وثائقية هادئة تروي قصة أبي بصير وثبات الوفاء بالعهد في صلح الحديبية، وكيف تتحول الشدائد بالتخطيط الصادق والتوكل إلى فتح عظيم يغيّر مسار التاريخ. #السيرة_النبوية #صلح_الحديبية #مساحة_طمأنينة',
    pinned_comment_ar: 'إيه أكتر موقف أثر فيك في القصة؟ وصلِّ على النبي ﷺ 🤍',
    seo: { youtube_tags: ['صلح الحديبية', 'السيرة النبوية', 'أبو بصير', 'الوفاء بالعهد', 'مساحة طمأنينة', 'وثائقي إسلامي'], youtube_hashtags: ['#السيرة_النبوية', '#صلح_الحديبية', '#مساحة_طمأنينة'] },
    sharia_review: { passed: true, notes_ar: 'سليمة.' },
    script: { production_engine: 'engine_athar_cinema', dialect: 'fusha', voice_name: 'Charon', font_family: 'Amiri',
      palette: { bg: '#0E1726', accent: '#E2B06B', text: '#F5F2EA' }, thumbnail_hook_ar: 'الشرط اللي انقلب',
      thumbnail_flux_prompt_en: '16:9 twilight desert mountain pass, no humans, no text',
      recommended_publish_time_cairo: '21:30', verse_mode: 'REFLECTION_ONLY', surah_ayah_ref: null,
      music_allowed: false, illustrations_allowed: false, scenes: [1, 2, 3, 4].map(scene) },
  }),
  act2: () => ({ scenes: [5, 6, 7].map(scene) }),
  revision: () => ({ chapters: [{ chapter: 7, voiceover: `${makeChapterText(7)} وهكذا تبقى القصة شاهداً هادئاً على أثر الوفاء.` }] }),
  shots: (_n, prompt) => shotListReply(prompt),
  hajar: () => ({ decision: 'APPROVE', revision_items: [], notes_ar: 'وثائقي رصين وموثق.' }),
};
const STAGES = [
  ['hajar', 'راجعي JSON الحلقة الحالية فقط'], ['khalid', 'pitch_audits'], ['pitch', 'المجلس المصغّر للتخطيط'],
  ['act1', 'الموجة الأولى 2A'], ['act2', 'الموجة الثانية والأخيرة (2B)'], ['revision', 'الحلقة المرفوضة'],
];

/** The live database refuses a LIKE or GLOB pattern over 50 bytes; plain SQLite does not, which hid a broken remake on 2027-01-02. */
function limitPatternsLikeD1(sql) {
  const matcher = (any, one, flags) => (pattern, value) => {
    if (Buffer.byteLength(String(pattern)) > 50) throw new Error('LIKE or GLOB pattern too complex');
    if (pattern === null || value === null) return null;
    const source = String(pattern).replace(/[.+^${}()|\\]/g, '\\$&').replaceAll(any, '[\\s\\S]*').replaceAll(one, '[\\s\\S]');
    return Number(new RegExp(`^${source}$`, flags).test(String(value)));
  };
  sql.function('like', { deterministic: true }, matcher('%', '_', 'i'));
  sql.function('glob', { deterministic: true }, matcher('*', '?', ''));
}

async function setup(t, { callMs = 0, replies = {} } = {}) {
  const sql = new DatabaseSync(':memory:');
  limitPatternsLikeD1(sql);
  const DB = {
    prepare: (query) => ({
      _p: [],
      bind(...p) { this._p = p; return this; },
      async first() { return sql.prepare(query).get(...this._p) ?? null; },
      async all() { return { results: sql.prepare(query).all(...this._p) }; },
      async run() { return { success: true, meta: { changes: Number(sql.prepare(query).run(...this._p).changes || 0) } }; },
    }),
    async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; },
    async exec(q) { sql.exec(q); return { success: true }; },
  };
  const realNow = Date.now.bind(Date);
  let skew = 0;
  t.mock.method(Date, 'now', () => realNow() + skew);
  const calls = [];
  const prompts = {};
  const guard = installNoLiveEgressGuard(async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/v1/models')) return Response.json({ data: [{ id: MODEL, context_length: 1048576 }] });
    if (u.endsWith(`/v1/models/${MODEL}`)) return Response.json({ id: MODEL, name: MODEL, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    if (u.includes('/v1/account/history')) return Response.json({ items: [{ id: new URL(u).searchParams.get('request_id'), model: MODEL, status: 'completed', user_cost: 0 }] });
    if (!u.includes('/v1/chat/completions')) return Response.json({ items: [] });
    const prompt = JSON.parse(init.body).messages.map((m) => m.content).join('\n');
    const stage = isShotListPrompt(prompt) ? 'shots' : STAGES.find(([, mark]) => prompt.includes(mark))?.[0];
    assert.ok(stage, `unknown prompt: ${prompt.slice(0, 200)}`);
    calls.push(stage);
    prompts[stage] = prompt;
    skew += callMs;
    const reply = (replies[stage] || REPLIES[stage])(calls.filter((c) => c === stage).length, prompt);
    if (reply instanceof Response) return reply;
    return Response.json({ id: `sb-${calls.length}`, model: MODEL, choices: [{ message: { content: JSON.stringify(reply) } }],
      usage: { prompt_tokens: 300, completion_tokens: 300, total_tokens: 600, cost: 0, cost_usd: 0 } });
  });
  t.after(() => { guard.restore(); sql.close(); });

  sql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations/0026_studio_integrity.sql'), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  await ensureCreatorTables(DB);
  await ensureOmegaTables(DB);
  await ensureLiveActivationTables(DB);
  sql.exec("UPDATE omega_control_state SET kill_switch_active = 0, omega_enabled = 1 WHERE id = 'global'");
  sql.exec("INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, datetime('now'))");
  sql.prepare('UPDATE creator_channels SET auto_pilot_enabled = 1, character_bible_json = ? WHERE id = ?')
    .run(JSON.stringify({ longform_daily: { enabled: true, chapters_min: 6, chapters_max: 9, target_minutes_min: 5, target_minutes_max: 10 } }), CHANNEL);
  const env = {
    DB, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active', P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase', P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429', P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true', P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    SANDBASE_API_KEY: 'fixture-sb-longform', GEMINI_API_KEY: 'fixture-gem-longform', P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true', CF_PAGES_COMMIT_SHA: 'a'.repeat(40),
  };
  await applyFounderLiveRiskDecision(DB, env, { commitSha: env.CF_PAGES_COMMIT_SHA, correlationId: 'OMG-GR-LF' });
  const today = new Date().toISOString().slice(0, 10);
  const addEpisode = (id, day, { format = 'short', status = 'youtube_upload_scheduled', video = `VID-${id}`, script = {}, title = `شورت ${id}` } = {}) => sql.prepare(
    `INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', '', ?, '{}', '{}', ?, ?, ?, ?)`,
  ).run(id, CHANNEL, format, title, JSON.stringify(script), status, video, `${day}T06:00:00Z`, `${day}T06:00:00Z`);
  const key = (day) => `studio-longform-release:${CHANNEL}:${day}:daily`;
  const saved = (day) => {
    const row = sql.prepare('SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?').get(key(day));
    return row && { status: row.status, ...JSON.parse(row.response_json) };
  };
  const clearBackoff = (day) => {
    const { status, ...state } = saved(day);
    sql.prepare('UPDATE omega_idempotency_keys SET response_json = ? WHERE idempotency_key = ?').run(JSON.stringify({ ...state, retryAt: 0 }), key(day));
  };
  const release = (day) => measuredRequest(env, () => releaseDailyLongformEpisode(env, { channelId: CHANNEL, workdayDate: day }));
  const scriptOf = (id) => JSON.parse(sql.prepare('SELECT script_json FROM creator_episodes WHERE id = ?').get(id).script_json);
  return { sql, DB, env, today, calls, prompts, addEpisode, key, saved, clearBackoff, release, scriptOf };
}

test('Slow providers: each request saves its step and hands over, and no finished call is ever repeated', async (t) => {
  const h = await setup(t, { callMs: 30000 });
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  const statuses = [];
  let last;
  for (let i = 0; i < 9; i += 1) {
    last = await h.release(h.today);
    statuses.push(last.status || 'RELEASED');
    if (!last.continue_now) break;
  }
  assert.equal(last.ok, true, JSON.stringify(last));
  assert.ok(last.episode_id);
  assert.ok(statuses.slice(0, -1).every((s) => s === 'LONGFORM_STEP_SAVED') && statuses.length > 1, statuses.join());
  assert.deepEqual(h.calls, ['pitch', 'khalid', 'act1', 'act2', ...SHOTS, 'hajar']);
  assert.equal(last.attempts, 1, 'a planned pause is not a failed attempt');
});

test('Midnight: an approved idea and its written half continue the next day', async (t) => {
  const h = await setup(t, { replies: { act2: (n) => (n === 1 ? new Response('busy', { status: 503 }) : REPLIES.act2()) } });
  const yesterday = dayOffset(h.today, -1);
  for (const [id, day] of [['Y1', yesterday], ['Y2', yesterday], ['S1', h.today], ['S2', h.today]]) h.addEpisode(id, day);
  const first = await h.release(yesterday);
  assert.equal(first.status, 'LLM_CALL_FAILED_STAGE_2B');
  const act2Before = h.calls.filter((c) => c === 'act2').length;

  const next = await h.release(h.today);
  assert.equal(next.ok, true, JSON.stringify(next));
  assert.equal(next.title_ar, TITLE);
  assert.deepEqual(h.calls.slice(h.calls.indexOf('act2') + act2Before), ['act2', ...SHOTS, 'hajar'], 'idea, critic and first half are not paid for twice');
  assert.equal(h.scriptOf(next.episode_id).workday_provenance.carried_from, yesterday);
});

test('Midnight: a saved draft that now collides with today’s Short is dropped, not released', async (t) => {
  const h = await setup(t, { replies: { hajar: () => new Response('busy', { status: 503 }) } });
  const yesterday = dayOffset(h.today, -1);
  h.addEpisode('Y1', yesterday);
  h.addEpisode('Y2', yesterday);
  assert.equal((await h.release(yesterday)).status, 'REVIEW_DEFERRED');
  assert.ok(h.saved(yesterday).draft_checkpoint);
  h.addEpisode('S1', h.today, { title: TITLE, script: { topic_ar: TOPIC } });
  h.addEpisode('S2', h.today);
  const res = await h.release(h.today);
  assert.equal(res.status, 'ANTI_REPETITION_BLOCKED');
  assert.ok(!h.saved(h.today).draft_checkpoint);
});

test('Hajar rejection: the writer fixes the named chapter, other chapters stay word for word, and Hajar reviews again', async (t) => {
  const reason = 'الفصل السابع محتاج خاتمة أوضح';
  const h = await setup(t, { replies: { hajar: (n) => (n === 1 ? { decision: 'REVISE', revision_items: [reason], notes_ar: 'تعديل واحد.' } : REPLIES.hajar()) } });
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  const rejected = await h.release(h.today);
  assert.equal(rejected.status, 'AGT07_REVISION_REQUIRED');
  assert.equal(h.sql.prepare("SELECT COUNT(*) AS c FROM creator_episodes WHERE format = 'long'").get().c, 0, 'the rejected version never reaches the Studio');
  assert.equal(h.saved(h.today).draft_checkpoint, null);

  h.clearBackoff(h.today);
  const fixed = await h.release(h.today);
  assert.equal(fixed.ok, true, JSON.stringify(fixed));
  assert.deepEqual(h.calls, ['pitch', 'khalid', 'act1', 'act2', ...SHOTS, 'hajar', 'revision', 'hajar'], 'shots that still fit the words are not paid for again');
  assert.ok(h.prompts.revision.includes(reason), 'the rejection reason reaches the writer verbatim');
  const script = h.scriptOf(fixed.episode_id);
  for (let n = 1; n <= 6; n += 1) assert.equal(script.scenes[n - 1].voiceover, makeChapterText(n));
  assert.match(script.scenes[6].voiceover, /شاهداً هادئاً/);
  assert.equal(script.workday_provenance.targeted_revisions, 1);
});

test('Formal narration under an Egyptian choice goes back to the writer once, then is released in Egyptian', async (t) => {
  const spoken = (n) => `في الفصل ${n} المدينة سكتت فجأة ومحدش كان فاهم ليه. الراجل اللي وصل من مكة ده كان شايل سر، والناس بقت مش عارفة تعمل إيه. ${makeChapterText(n).split(' ').slice(0, 70).join(' ')} وكده الحكاية لسه مخلصتش، وده اللي هنعرفه دلوقتي.`;
  const h = await setup(t, { replies: {
    act1: () => { const a = REPLIES.act1(); a.dialect = a.script.dialect = 'egyptian'; return a; },
    revision: () => ({ chapters: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ chapter: n, voiceover: spoken(n) })) }),
  } });
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  assert.equal((await h.release(h.today)).status, 'SPOKEN_DIALECT_MISMATCH');
  assert.ok(h.prompts.act1.includes('لغة القناة المنطوقة: المصري المحكي') && h.prompts.pitch.includes('dialect_reason_ar'));
  h.clearBackoff(h.today);
  const second = await h.release(h.today);
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.match(h.scriptOf(second.episode_id).scenes[0].voiceover, /محدش كان فاهم ليه/);
});

test('Hajar hold is never patched: the held draft and its revision base are both dropped', async (t) => {
  const h = await setup(t, { replies: { hajar: () => ({ decision: 'HOLD_FOR_PRODUCTION_RELEASE', revision_items: [], notes_ar: 'إيقاف ملزم.' }) } });
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  assert.equal((await h.release(h.today)).status, 'HARD_HOLD');
  const state = h.saved(h.today);
  assert.ok(!state.draft_checkpoint && !state.revision_base);
});

test('Words first, then pictures: the writers write the narration and the shot list films it', async (t) => {
  const h = await setup(t);
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  const res = await h.release(h.today);
  assert.equal(res.ok, true, JSON.stringify(res));
  for (const stage of ['act1', 'act2']) {
    for (const field of ['"flux_prompt_en"', '"stock_query_en"', '"ambient_sound"', '"on_screen_subtitle_ar": "مطابق']) assert.ok(!h.prompts[stage].includes(field), `${stage} ${field}`);
  }
  const { scenes } = h.scriptOf(res.episode_id);
  const words = (x) => x.trim().split(/\s+/u).length;
  const shots = scenes.flatMap((s) => s.shots);
  assert.ok(shots.length >= 25, `a long film, not ${shots.length} slides`);
  assert.equal(new Set(shots.map((s) => s.flux_prompt_en)).size, shots.length, 'no picture twice');
  for (const s of scenes) {
    assert.ok(s.voiceover && !('on_screen_subtitle_ar' in s));
    s.shots.forEach((shot, i) => assert.ok((s.shots[i + 1]?.from_word ?? words(s.voiceover)) - shot.from_word <= MAX_HELD_WORDS));
  }
  assert.ok(h.prompts.hajar.includes('view 7-1') && !h.prompts.hajar.includes('low_hz'), 'Hajar reads every picture and not the engine’s numbers');
  assert.equal(res.shots_count ?? shots.length, shots.length);
});

test('Shot list: a busy model keeps the finished chapters, and a wrong list is corrected by name', async (t) => {
  const h = await setup(t, { replies: { shots: (n, prompt) => {
    if (n === 2) { const r = shotListReply(prompt); r.chapters[0].shots = r.chapters[0].shots.slice(0, 1); return r; }
    return n === 4 ? new Response('busy', { status: 503 }) : shotListReply(prompt);
  } } });
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  const first = await h.release(h.today);
  assert.equal(first.status, 'LLM_CALL_FAILED_SHOT_LIST');
  const kept = h.saved(h.today);
  assert.equal(kept.revision_attempts, 0, 'a busy model is not a rejected episode');
  assert.ok(chaptersWithoutShots(kept.script_checkpoint.draft.script.scenes).length < 7);
  assert.ok(h.prompts.shots.length);
  h.clearBackoff(h.today);
  const second = await h.release(h.today);
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.equal(h.calls.filter((c) => c === 'act1' || c === 'act2').length, 2, 'the narration is never written twice');
  assert.deepEqual(chaptersWithoutShots(h.scriptOf(second.episode_id).scenes), []);
});

test('Shot list: a model that never gets one chapter right does not hold the episode for ever, and the record says so', async (t) => {
  const h = await setup(t, { replies: { shots: (_n, prompt) => {
    const r = shotListReply(prompt);
    for (const c of r.chapters) if (c.chapter === 3) c.shots = c.shots.slice(0, 1);
    return r;
  } } });
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  const res = await h.release(h.today);
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.ok(h.scriptOf(res.episode_id).chapters_on_one_picture.includes(3));
});

test('Shot rules: words are found as written, pictures stay guarded, old approvals keep their fingerprint', async () => {
  const said = 'أَوَّلُ الحكايةِ كانت في المدينة، وبعدها الطريق طال على القافلة حتى وصلت إلى البحر آخر الليل';
  const ok = resolveShots(said, [
    { from_ar: 'أي كلام', flux_prompt_en: 'a' }, { from_ar: 'وبعدها الطريق', stock_query_en: 'caravan road' }, { from_ar: 'الي البحر', motion_brief_ar: 'موج' },
  ]);
  assert.deepEqual([ok.ok, ok.shots.map((s) => s.from_word)], [true, [0, 5, 12]], 'the first shot opens the chapter; marks and letter forms do not matter');
  const bad = resolveShots(said, [{ from_ar: 'أول', flux_prompt_en: 'a' }, { from_ar: 'كلمة مش موجودة', flux_prompt_en: 'b' }, { from_ar: 'حتى وصلت' }]);
  assert.equal(bad.problems.length, 2);
  assert.match(resolveShots('كلمة '.repeat(60), [{ flux_prompt_en: 'a' }]).problems[0], /60 كلمة/);
  assert.deepEqual(chaptersWithoutShots([{ is_quran_recitation: true, voiceover: '' }, { voiceover: said }]), [1], 'a recitation is never cut');
  const { scenes } = applyShotReply([{ voiceover: said, chapter_title_ar: 'أ' }], { chapters: [{ chapter: 1, shots: ok.shots }] }, [0]);
  assert.equal(scenes[0].flux_prompt_en, 'a');

  const scene7 = { voiceover: said, shots: [{ flux_prompt_en: 'woman in bikini on a beach' }] };
  assert.equal(detectReligiousModestyViolation({ script: { scenes: [scene7] } }, { channelId: CHANNEL }).blocked, true, 'a picture inside a shot is guarded like any other');
  const ep = (s) => ({ format: 'long', title_ar: 'أ', script: { scenes: [s] } });
  const before = await computeEpisodeMaterialDigest(ep({ voiceover: said }));
  assert.equal(before, await computeEpisodeMaterialDigest(ep({ voiceover: said, shots: undefined })));
  assert.notEqual(before, await computeEpisodeMaterialDigest(ep(scene7)), 'changing a picture after approval revokes it');
  const plainEpisode = ep({ voiceover: said });
  assert.equal(episodeForReview(plainEpisode), plainEpisode);
});

test('Sound memory: the writer hears what was used, how long people stayed and what the engine refused', () => {
  const row = (title_ar, scene, extra = {}) => ({ title_ar, script_json: JSON.stringify({ scenes: [scene] }), ...extra });
  const said = recallSoundDesign([
    row('البحر', { shots: [{ sound_layers: [{ name: 'موج بعيد' }] }] }, { avg_pct_viewed: 61.4, qa_report_json: JSON.stringify({ sound_design: [{ refused: ['«جرس»: نغمة'] }] }) }),
    row('الليل', { ambient_sound: 'night_crickets' }), row('صامت', { ambient_sound: 'none' }), { script_json: '{' },
  ]);
  assert.match(said, /موج بعيد — الناس كمّلت 61٪/);
  assert.match(said, /night_crickets — لسه متقاسش/);
  assert.match(said, /«جرس»: نغمة/);
  assert.equal(recallSoundDesign([]), '');
  const short = buildUnifiedVisualVoiceContractDirective({ format: 'short', recentStyleRows: [row('ليلة هادية', { sound_layers: [{ name: 'موج بعيد' }] })] }).directive_ar;
  assert.match(short, /sound_layers/);
  assert.match(short, /موج بعيد/, 'Shorts remember their sounds too');
});

test('Review room: a full long episode reaches Hajar whole, a Short keeps its limit', async (t) => {
  const h = await setup(t);
  const ep = (format) => ({ format, title_ar: TITLE, script: { scenes: Array.from({ length: 9 }, (_, i) => ({ ...scene((i % 7) + 1), custom_scene_html: 'x'.repeat(3000) })) } });
  const long = await reviewStudioDraft(h.env, h.DB, CHANNEL, ep('long'));
  assert.equal(long.receipt?.decision, 'APPROVE', JSON.stringify(long).slice(0, 300));
  assert.ok(h.prompts.hajar.includes(JSON.stringify(ep('long'))));
  assert.equal((await reviewStudioDraft(h.env, h.DB, CHANNEL, ep('short'))).error, 'HARD_HOLD');
});

test('Render after midnight: a finished long episode waits for its own day’s Shorts, never for tomorrow’s', async (t) => {
  const h = await setup(t);
  const yesterday = dayOffset(h.today, -1);
  h.addEpisode('Y1', yesterday);
  h.addEpisode('Y2', yesterday);
  h.addEpisode('LONG', yesterday, { format: 'long', status: 'ypp_approved_ready_to_render', video: '', script: { workday_provenance: { workday_date: yesterday } } });
  const sent = [];
  const gh = async (url, init) => {
    if (String(url).includes('/runs?')) return Response.json({ workflow_runs: [] });
    sent.push(JSON.parse(init.body).inputs);
    return new Response(null, { status: 204 });
  };
  const run = () => maybeDispatchLateStudioRender({ ...h.env, GITHUB_DISPATCH_TOKEN: 'gh', GEMINI_API_KEY_BACKUP: 'bak' },
    { channelId: CHANNEL, cairo: { date: h.today, hhmm: '00:20' }, fetchImpl: gh });
  h.addEpisode('PENDING', h.today, { status: 'qa_recheck_pending', video: '' });
  assert.equal((await run()).reason, 'WAITING_FOR_DAILY_SHORTS_TO_FINISH', 'a Short still in the queue goes first');
  h.sql.exec("DELETE FROM creator_episodes WHERE id = 'PENDING'");
  const res = await run();
  assert.equal(res.dispatched, true, JSON.stringify(res));
  assert.deepEqual([res.episode_id, sent[0].format], ['LONG', 'long']);
});

test('A film waiting for Google’s voice is still tried after the night, when the quota comes back at 10:00 Cairo', async (t) => {
  const h = await setup(t);
  h.addEpisode('NIGHT', h.today, { status: 'ypp_approved_ready_to_render', video: '' });
  const sent = [];
  const gh = async (url) => {
    if (String(url).includes('/runs?')) return Response.json({ workflow_runs: [] });
    return new Response(null, { status: 204 });
  };
  // Every 15 minutes from midnight in Cairo, each film stopping at the voice.
  const midnight = Date.parse('2027-01-02T22:00:00Z');
  for (let tick = 0; tick < 96; tick += 1) {
    const nowMs = midnight + tick * 900000;
    const hhmm = new Date(nowMs + 7200000).toISOString().slice(11, 16);
    const res = await maybeDispatchLateStudioRender({ ...h.env, GITHUB_DISPATCH_TOKEN: 'gh', GEMINI_API_KEY_BACKUP: 'bak' },
      { channelId: CHANNEL, cairo: { date: h.today, hhmm }, fetchImpl: gh, nowMs });
    if (res.dispatched) sent.push(hhmm);
  }
  assert.ok(sent.some((at) => at >= '10:00' && at <= '11:00'), `tried again as soon as the quota is back: ${sent}`);
  assert.ok(sent.at(-1) >= '18:00', `and still tried in the evening: ${sent}`);
  assert.ok(sent.length <= 18, 'never an endless loop');
});

test('A long render keeps its lock for its whole 90-minute job; a Short still frees it after 45', async (t) => {
  const h = await setup(t);
  h.addEpisode('LONG', h.today, { format: 'long', video: '' });
  h.addEpisode('SHORT', h.today, { video: '' });
  const at = (min) => new Date(Date.now() - min * 60000).toISOString();
  const lock = (id, min) => h.sql.prepare(`INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'studio_atomic_claim', ?, 'STUDIO', 'IN_PROGRESS', '{}', ?, ?)`).run(`studio-active:${CHANNEL}:${id}`, CHANNEL, at(min), at(min));
  lock('LONG', 70);
  lock('SHORT', 70);
  assert.deepEqual((await reapStaleIdempotencyLocks(h.DB)).reaped_keys, [`studio-active:${CHANNEL}:SHORT`]);
  lock('LONG', 95);
  assert.deepEqual((await reapStaleIdempotencyLocks(h.DB)).reaped_keys, [`studio-active:${CHANNEL}:LONG`]);
  const workflow = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/creator_os_studio.yml'), 'utf8');
  assert.match(workflow, /timeout-minutes: \$\{\{ github\.event\.inputs\.format == 'long' && 90 \|\| 45 \}\}/);
});

test('Scheduler: a lane that saved a step continues at once, within a fixed number of requests', async () => {
  const run = async (continues) => {
    let longform = 0;
    const guard = installNoLiveEgressGuard(async (url, init) => {
      if (url !== 'https://fixture.local/api/company-ops') return new Response('', { status: 503 });
      if (JSON.parse(init.body).lane !== 'longform') return Response.json({ ok: true });
      longform += 1;
      return Response.json({ ok: true, continue_now: longform <= continues });
    });
    try {
      await cronDispatcher.scheduled({ cron: OMEGA_HEARTBEAT_CRON, scheduledTime: Date.UTC(2027, 0, 2, 10, 30) },
        { CREATOR_OS_BASE_URL: 'https://fixture.local', STUDIO_BRIDGE_KEY: 'test-bridge' });
    } finally { guard.restore(); }
    return longform;
  };
  assert.equal(await run(0), 1);
  assert.equal(await run(2), 3);
  assert.equal(await run(99), 5);
});

test('The Founder asks for today’s long episode again: a new run from the council, filmed too, and the first one stays', async (t) => {
  const h = await setup(t);
  h.addEpisode('S1', h.today);
  h.addEpisode('S2', h.today);
  const remake = () => remakeDailyLongform(h.DB, { channelId: CHANNEL, day: h.today });
  const keys = () => h.sql.prepare("SELECT idempotency_key FROM omega_idempotency_keys WHERE scope = 'studio_longform_release' ORDER BY 1").all().map((r) => r.idempotency_key);
  const state = (id) => h.sql.prepare('SELECT publish_status, youtube_video_id FROM creator_episodes WHERE id = ?').get(id);
  assert.equal((await remake()).status, 'NO_LONG_EPISODE_TODAY');

  const first = await h.release(h.today);
  assert.ok(first.episode_id);
  h.sql.prepare("INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, created_at, updated_at) VALUES ('c1', 'studio_atomic_claim', ?, 'c', 'IN_PROGRESS', '1', '1')").run(CHANNEL);
  assert.equal((await remake()).status, 'STUDIO_ACTIVE', 'an episode being filmed is not pulled away');
  h.sql.exec("DELETE FROM omega_idempotency_keys WHERE idempotency_key = 'c1'");

  const opened = await remake();
  assert.deepEqual([opened.ok, opened.run, opened.previous_episode_id, opened.previous_on_youtube], [true, 2, first.episode_id, false]);
  assert.equal(state(first.episode_id).publish_status, 'cancelled', 'two films of one day are not both made by surprise');
  assert.equal((await remake()).status, 'LONG_EPISODE_STILL_BEING_WRITTEN');
  assert.deepEqual(keys(), [h.key(h.today), `${h.key(h.today)}:r1`]);
  assert.equal(h.saved(h.today).episode_id, first.episode_id, 'the first run keeps its receipt');

  h.sql.prepare("INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at) VALUES ('A1', 'cloudflare_heartbeat', 'PRODUCTION_RELEASE_LANE', ?, 'c', 'OK', ?, '2027-01-02T15:45:00Z')")
    .run(CHANNEL, JSON.stringify({ lane: 'longform', status: 'WAITING_FOR_DAILY_SHORTS_TO_FINISH', reason: 'ACTIVE_STUDIO_LOCK_FOR_SHORTS' }));
  const waiting = await readLongformRunState(h.DB, { channelId: CHANNEL, day: h.today });
  assert.deepEqual([waiting.run, waiting.status, waiting.code, waiting.scheduler.status, waiting.scheduler.reason, waiting.read_error],
    [2, 'RETRYABLE_ERROR', 'FOUNDER_REMAKE', 'WAITING_FOR_DAILY_SHORTS_TO_FINISH', 'ACTIVE_STUDIO_LOCK_FOR_SHORTS', null]);

  const before = h.calls.length;
  const second = await h.release(h.today);
  assert.equal(h.calls[before], 'pitch', 'it starts from the council, not from the saved script');
  if (second.episode_id) assert.notEqual(second.episode_id, first.episode_id);
  else assert.ok(second.status, JSON.stringify(second));

  h.sql.prepare("UPDATE omega_idempotency_keys SET response_json = ? WHERE idempotency_key = ?").run(JSON.stringify({ notes: ['قديم', 'الأفكار قريبة من حلقة أمس'] }), `${h.key(h.today)}:r1`);
  assert.equal((await readLongformRunState(h.DB, { channelId: CHANNEL, day: h.today })).last_note, 'الأفكار قريبة من حلقة أمس', 'the reason of the last rejection is readable');

  // An episode already on YouTube is left exactly as it is.
  h.sql.prepare("UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ? WHERE idempotency_key = ?").run(JSON.stringify({ episode_id: 'L1' }), `${h.key(h.today)}:r1`);
  h.addEpisode('L1', h.today, { format: 'long' });
  const third = await remake();
  assert.deepEqual([third.ok, third.previous_on_youtube], [true, true]);
  assert.deepEqual({ ...state('L1') }, { publish_status: 'youtube_upload_scheduled', youtube_video_id: 'VID-L1' });
  for (const n of [2, 3]) h.sql.prepare("UPDATE omega_idempotency_keys SET status = 'COMPLETED_REJECTED' WHERE idempotency_key = ?").run(`${h.key(h.today)}:r${n}`) && (n === 2 && await remake());
  assert.equal((await remake()).status, 'REMAKE_LIMIT_REACHED');
});

test('Progress rules: what may continue, pause, be patched or be dropped', () => {
  const row = (over = {}, state = {}) => ({ idempotency_key: 'studio-longform-release:tamanina_space:2027-01-01:daily', status: 'RETRYABLE_ERROR',
    updated_at: '2027-01-01T20:00:00Z', response_json: JSON.stringify({ mini_council: { approved: true }, attempts: 25, retryAt: 9e15, ...state }), ...over });
  const at = { today: '2027-01-02', nowMs: Date.parse('2027-01-02T09:00:00Z') };
  assert.equal(carryOverLongformProgress(row({ idempotency_key: 'studio-longform-release:tamanina_space:2027-01-01:daily:r1' }), at).carried_from, '2027-01-01');
  const kept = carryOverLongformProgress(row(), at);
  assert.deepEqual(kept, { mini_council: { approved: true }, carried_from: '2027-01-01' }, 'old attempts and backoff do not follow');
  for (const status of ['COMPLETED', 'COMPLETED_REJECTED', 'OUTCOME_UNVERIFIED']) assert.equal(carryOverLongformProgress(row({ status }), at), null);
  assert.equal(carryOverLongformProgress(row({}, { code: 'HARD_HOLD' }), at), null);
  assert.equal(carryOverLongformProgress(row({}, { mini_council: null }), at), null);
  assert.equal(carryOverLongformProgress(row(), { ...at, today: '2027-01-05' }), null, 'older than three days');
  assert.equal(carryOverLongformProgress(row({ status: 'IN_PROGRESS', updated_at: '2027-01-02T08:59:00Z' }), at), null, 'still running');
  assert.equal(carryOverLongformProgress(row({ response_json: '{' }), at), null);

  assert.equal(shouldYieldLongformStep({ remainingMs: 1000, stepsDone: 0 }), false);
  assert.equal(shouldYieldLongformStep({ remainingMs: 59000, stepsDone: 1 }), true);
  assert.equal(shouldYieldLongformStep({ remainingMs: 90000, callsLeft: 5, stepsDone: 1 }), true);
  assert.equal(shouldYieldLongformStep({ stepsDone: 3 }), false);

  const draft = { title_ar: 'أ', script: { scenes: [1, 2, 3, 4, 5].map((n) => ({ voiceover: `نص ${n}` })) } };
  const base = nextRevisionBase(draft, ['سبب'], 0);
  assert.equal(base.round, 1);
  assert.equal(nextRevisionBase(draft, ['سبب'], 2), null, 'two targeted rounds, then a full rewrite');
  assert.equal(nextRevisionBase(draft, [], 0), null);
  assert.equal(applyTargetedRevision(base, { chapters: [{ chapter: 2, voiceover: 'نص 2' }, { chapter: 9, voiceover: 'زيادة' }] }).ok, false);
  const out = applyTargetedRevision(base, { title_ar: '', chapters: [{ chapter: 2, voiceover: 'جديد' }, { chapter: 3, voiceover: '' }] });
  assert.deepEqual(out.changed, ['2.voiceover']);
  assert.equal(out.draft.script.scenes[2].voiceover, 'نص 3');
  assert.equal(draft.script.scenes[1].voiceover, 'نص 2', 'the rejected draft itself is not altered');

  const [copy, own] = dropSpokenSubtitleCopies([{ voiceover: 'أ  ب', on_screen_subtitle_ar: 'أ ب' }, { voiceover: 'أ', on_screen_subtitle_ar: 'ملخص' }]);
  assert.ok(!('on_screen_subtitle_ar' in copy));
  assert.equal(own.on_screen_subtitle_ar, 'ملخص');
});

test('The long episode is scheduled after the first Short of the day, whatever hour its writers chose', async (t) => {
  const h = await setup(t);
  const first = new Date(Date.now() + 20 * 3600000).toISOString();
  h.addEpisode('S1', h.today, { script: { scheduled_publish_at: first } });
  h.addEpisode('S2', h.today, { script: { scheduled_publish_at: new Date(Date.now() + 23 * 3600000).toISOString() } });
  const done = await h.release(h.today);
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.ok(Date.parse(h.scriptOf(done.episode_id).scheduled_publish_at) > Date.parse(first));
});
