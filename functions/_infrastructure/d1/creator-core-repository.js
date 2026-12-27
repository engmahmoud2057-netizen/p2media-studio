/**
 * P2Media Clean Architecture — CreatorOS Auth, D1 Tables, Agent Memory & OAuth Vault Repository
 * ==============================================================================================
 */

import { dashboardAuthorized } from "../../_dashboard-session.js";
import {
  CREATOR_AGENTS_10,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
  DEFAULT_CHANNELS,
  cairoNow,
  uid,
  constantTimeEq,
  detectCrossChannelContamination,
  tokenizeArabicBm25,
  resolveYouTubeOAuthCredentials,
} from "../../_domain/media/creator-core-policies.js";

export async function isAuthorizedRequest(request, env) {
  const fHdr = request.headers.get('x-creator-token') || request.headers.get('x-founder-token') || '';
  if (env?.CREATOR_AUTH_TOKEN && await constantTimeEq(fHdr, env.CREATOR_AUTH_TOKEN)) return true;
  if (env?.FOUNDER_AUTH_TOKEN && await constantTimeEq(fHdr, env.FOUNDER_AUTH_TOKEN)) return true;
  const auth = request.headers.get('authorization') || '';
  if (env?.STUDIO_BRIDGE_KEY && await constantTimeEq(auth, `Bearer ${env.STUDIO_BRIDGE_KEY}`)) return true;
  if (request.headers.get('x-p2media-dashboard')) return dashboardAuthorized(request, env);
  // Open local preview mode ONLY when no auth secret is set at all (dev sandbox)
  if (!env?.CREATOR_AUTH_TOKEN && !env?.FOUNDER_AUTH_TOKEN && !env?.STUDIO_BRIDGE_KEY) return true;
  return false;
}

/**
 * Strict Fail-Closed Founder Auth (NEVER fails open even if env secrets are unset!).
 * Mandatory for credential management, Channel Factory, and multi-channel control endpoints.
 */
export async function isStrictFounderAuthorized(request, env) {
  const hasAnySecret = Boolean(env?.CREATOR_AUTH_TOKEN || env?.FOUNDER_AUTH_TOKEN || env?.STUDIO_BRIDGE_KEY);
  if (!hasAnySecret) return false;
  return isAuthorizedRequest(request, env);
}

const _ensuredCreatorDbs = new WeakSet();
export async function ensureCreatorTables(db) {
  if (!db) return;
  if (_ensuredCreatorDbs.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name_ar TEXT NOT NULL,
      role_ar TEXT NOT NULL,
      role_en TEXT NOT NULL,
      focus TEXT NOT NULL,
      routing_tier TEXT NOT NULL DEFAULT 'deepseek_first',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_channels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      youtube_channel_id TEXT NOT NULL,
      tiktok_handle TEXT DEFAULT '',
      niche_ar TEXT NOT NULL,
      default_dialect TEXT NOT NULL DEFAULT 'egyptian',
      audience_mode TEXT NOT NULL DEFAULT 'NOT_MADE_FOR_KIDS',
      country_code TEXT NOT NULL DEFAULT 'EG',
      subscribers INTEGER NOT NULL DEFAULT 0,
      views_28d INTEGER NOT NULL DEFAULT 0,
      watch_hours_28d REAL NOT NULL DEFAULT 0,
      ctr_percent REAL NOT NULL DEFAULT 0,
      avg_pct_viewed REAL NOT NULL DEFAULT 0,
      ypp_status TEXT NOT NULL DEFAULT 'growing_to_1000',
      auto_pilot_enabled INTEGER NOT NULL DEFAULT 1,
      character_bible_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_meetings (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      meeting_date TEXT NOT NULL,
      meeting_slot TEXT NOT NULL,
      chair_agent_id TEXT NOT NULL DEFAULT 'AGT-01',
      live_stats_json TEXT NOT NULL,
      outliers_json TEXT NOT NULL,
      decision_json TEXT NOT NULL,
      model_used TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      meeting_id TEXT DEFAULT '',
      format TEXT NOT NULL DEFAULT 'short',
      dialect TEXT NOT NULL DEFAULT 'egyptian',
      title_ar TEXT NOT NULL,
      hook_ar TEXT NOT NULL,
      description_ar TEXT NOT NULL,
      script_json TEXT NOT NULL,
      seo_json TEXT NOT NULL,
      ypp_score INTEGER NOT NULL DEFAULT 0,
      ypp_verdict TEXT NOT NULL DEFAULT 'PENDING',
      ypp_report_json TEXT NOT NULL,
      publish_status TEXT NOT NULL DEFAULT 'planned',
      youtube_video_id TEXT DEFAULT '',
      youtube_url TEXT DEFAULT '',
      tiktok_publish_id TEXT DEFAULT '',
      views_count INTEGER NOT NULL DEFAULT 0,
      ctr_percent REAL NOT NULL DEFAULT 0,
      avg_pct_viewed REAL NOT NULL DEFAULT 0,
      ctr_rescue_count INTEGER NOT NULL DEFAULT 0,
      qa_report_json TEXT DEFAULT '',
      remediation_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_analytics_snapshots (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      snapshot_date TEXT NOT NULL,
      subscribers INTEGER NOT NULL,
      views_28d INTEGER NOT NULL,
      watch_hours_28d REAL NOT NULL,
      ctr_percent REAL NOT NULL,
      avg_pct_viewed REAL NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_telegram_chat (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      message_text TEXT NOT NULL,
      action_taken TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_agent_memory (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      agent_id TEXT NOT NULL DEFAULT 'AGT-01',
      memory_type TEXT NOT NULL DEFAULT 'directing_lesson',
      title_ar TEXT NOT NULL,
      lesson_ar TEXT NOT NULL,
      importance INTEGER NOT NULL DEFAULT 7,
      times_applied INTEGER NOT NULL DEFAULT 0,
      source_episode_id TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_learning_windows (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      youtube_video_id TEXT NOT NULL,
      window_hours INTEGER NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      avg_pct_viewed REAL NOT NULL DEFAULT 0,
      avg_view_duration_sec REAL NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      subs_gained INTEGER NOT NULL DEFAULT 0,
      verdict_ar TEXT NOT NULL DEFAULT '',
      evaluated_at TEXT NOT NULL,
      UNIQUE(episode_id, window_hours)
    )`),
  ]);

  // Seed default channels (idempotent — never overwrites user edits!)
  const now = cairoNow().iso;
  for (const ch of DEFAULT_CHANNELS) {
    await db.prepare(
      `INSERT OR IGNORE INTO creator_channels (
        id, name, handle, youtube_channel_id, tiktok_handle, niche_ar, default_dialect,
        audience_mode, country_code, subscribers, views_28d, watch_hours_28d,
        ctr_percent, avg_pct_viewed, ypp_status, auto_pilot_enabled, character_bible_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      ch.id, ch.name, ch.handle, ch.youtube_channel_id, ch.tiktok_handle, ch.niche_ar,
      ch.default_dialect, ch.audience_mode, ch.country_code, ch.subscribers, ch.views_28d,
      ch.watch_hours_28d, ch.ctr_percent, ch.avg_pct_viewed, ch.ypp_status,
      ch.auto_pilot_enabled, JSON.stringify(ch.character_bible), now
    ).run().catch(() => {});
  }
  // Auto-upgrade legacy mixed dialect/niche & sync latest canonical Zozo Character Bible into D1
  await db.prepare("UPDATE creator_channels SET default_dialect = 'egyptian', niche_ar = ?, character_bible_json = ? WHERE id = 'zozo_crew'")
    .bind('كوميديا ودبلجة قطط ناطقة بشخصيات ثابتة (عامية مصرية كوميدية يفهمها كل العرب)', JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE)).run().catch(() => {});
  // Safe idempotent schema migrations for closed-loop QA feedback & auto-remediation
  await db.prepare("ALTER TABLE creator_episodes ADD COLUMN qa_report_json TEXT DEFAULT ''").run().catch(() => {});
  await db.prepare("ALTER TABLE creator_episodes ADD COLUMN remediation_count INTEGER NOT NULL DEFAULT 0").run().catch(() => {});

  // Seed permanent Founder core memories for Zozo Crew (idempotent — never overwrites learned updates)
  const coreMemories = [
    {
      id: 'MEM-ZOZO-EGYPT',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'هوية القناة مصرية 100%',
      lesson_ar: 'كل فيديوهات وعناوين وحوارات عائلة زوزو بالعامية المصرية الكوميدية 100% — ممنوع تماماً عناوين الفصحى الرسمية (مثل كيف تتجنب/تدير) وممنوع الخليجي.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-FREEDIRECT',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'حرية إخراج كاملة بدون قوالب ثابتة للـ Shorts',
      lesson_ar: 'في الـ Shorts للموظفين مطلق الحرية الإخراجية حسب الفكرة (فيلم قصير، تحقيق، محكمة، وثائقي طبخ، رياضة، كاميرا ليلية، نشرة أخبار، فلوج) — ممنوع تكرار نفس أسلوب الإخراج يومين ورا بعض.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-LONGPODCAST',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'أساس الفيديوهات الطويلة هو البودكاست مع ابتكار في النص',
      lesson_ar: 'في الفيديوهات الطويلة (format=long): «بودكاست عائلة زوزو» (podcast_lip_sync + use_lip_sync=true) هو الفكرة والأسلوب الأساسي لبناء ساعات المشاهدة (4,000 ساعة YPP)، وفي النص كل كام حلقة طويلة يبتكر الفريق فكرة وأسلوب إخراج طويل جديد عشان يكسر الروتين — بدون أي إجبار مبرمج.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-PERSONALITIES',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'شخصيات ولزمات القطط الأربعة الثابتة (دستور الشخصيات)',
      lesson_ar: 'العالم الأساسي: القطط الأربعة عايشين مع صاحب البيت وكل الكوارث والبودكاست والمقالب دي بيعملوها من وراه! | سمبو: جبان بس تخين ومتختخ على الفاضي ولزمته الثابتة «أنا متختخ آه بس قلبي ضعيف» | توتة: القطة الشيك الراقية بتاعة البرستيج | بندق: شخصيته قوية وجامد بس قدام أي موقف ضعيف بيقلب فجأة لشخصية ضعيفة ومضحكة | زوزو: كاليكو بتتعصب بسرعة وشرسة بس بتداري دلعها وحنيتها.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-VOICE38',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'الصوت دائماً من gemini-3.8-flash-tts فقط',
      lesson_ar: 'أصوات القطط الأربعة (Aoede/Puck/Charon/Leda) تُولَّد دائماً وبشكل حصري من gemini-3.8-flash-tts بأسلوب التمثيل المصري الطبيعي (Interactions API speech_metadata) وممنوع تماماً النزول لصوت edge-tts الآلي أو 2.5-flash.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-LIPSYNC',
      channel_id: 'zozo_crew',
      agent_id: 'AGT-11',
      memory_type: 'qa_feedback',
      title_ar: 'قاعدة ليلى لتحريك الشفايف والكادر',
      lesson_ar: 'تفعيل use_lip_sync=true فقط للبودكاست أو المواجهة المباشرة في كادر 9:16 كامل غير مقصوص، أما المشاهد الحركية والقصصية فالأفضل real_video_broll أو cinematic_ai_scenes بدون شفايف 2D مصطنعة.',
      importance: 9,
    },
    {
      id: 'MEM-ZOZO-ADULTS',
      channel_id: 'zozo_crew',
      agent_id: 'AGT-07',
      memory_type: 'audience_preference',
      title_ar: 'جمهور القناة كبار 25-44 سنة (YPP)',
      lesson_ar: '95.2% من الجمهور كبار 25-44 سنة (Not Made for Kids) — ممنوع كلمات الأطفال أو الألفاظ غير المناسبة للمعلنين أو تسمية فيديو 16 ثانية بـ long.',
      importance: 9,
    },
    {
      id: 'MEM-TAMANINA-FREEDOM',
      channel_id: 'tamanina_space',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'حرية إبداعية كاملة لشكل الفيديو في مساحة طمأنينة',
      lesson_ar: 'للموظفين (AGT-01..AGT-15) حرية إبداعية كاملة في اختيار شكل الفيديو وأسلوبه البصري لكل حلقة (موشن جرافيك، تايبوجرافي عربي حركي، إنفوجرافيك، تايم لاين، زخارف إسلامية هندسية، أو لقطات طبيعة مرخصة هادئة) بدون قوالب ثابتة — مع الحفاظ على أصالة YPP.',
      importance: 10,
    },
    {
      id: 'MEM-TAMANINA-SACRED',
      channel_id: 'tamanina_space',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'ضوابط النص القرآني والتلاوة في مساحة طمأنينة',
      lesson_ar: 'الالتزام التام بالنص العثماني الموثّق للقرآن من api.alquran.cloud + تلاوة قارئ بشري معتمد فقط (ممنوع TTS للقرآن نهائياً) + صفر موسيقى + الالتزام بالحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD: يُسمح بالمشاهد السينمائية الطبيعية بما فيها الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء غير المحجبات/كاشفات الشعر) + لغة مصرية دافئة وهادئة تبدأ بسؤال من حياتنا اليومية.',
      importance: 10,
    },
  ];
  const seedStmts = [
    ...coreMemories.map((m) => db.prepare(
      `INSERT OR IGNORE INTO creator_agent_memory (
        id, channel_id, agent_id, memory_type, title_ar, lesson_ar, importance, times_applied, source_episode_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?)`
    ).bind(m.id, m.channel_id, m.agent_id, m.memory_type, m.title_ar, m.lesson_ar, m.importance, now, now)),
    ...CREATOR_AGENTS_10.map((ag) => {
      const tier = ag.routing_tier || ((ag.id === 'AGT-05' || ag.id === 'AGT-11') ? 'gemini_reserved' : 'deepseek_first');
      return db.prepare(
        `INSERT OR IGNORE INTO agents (id, name_ar, role_ar, role_en, focus, routing_tier, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
      ).bind(ag.id, ag.name_ar, ag.role_ar, ag.role_en, ag.focus, tier, now);
    }),
  ];
  await db.batch(seedStmts).catch(async () => {
    for (const s of seedStmts) await s.run().catch(() => {});
  });
  _ensuredCreatorDbs.add(db);
}

// Persistent Long-Term Agent Memory: Write / Upsert high-signal lessons into D1
export async function recordAgentMemory(db, {
  channelId = 'zozo_crew',
  agentId = 'AGT-01',
  memoryType = 'directing_lesson',
  titleAr = '',
  lessonAr = '',
  importance = 7,
  sourceEpisodeId = '',
} = {}) {
  if (!db || !String(lessonAr || '').trim()) return null;
  await ensureCreatorTables(db);
  const now = cairoNow().iso;
  // C09: Preserve full distinct titles (up to 240 chars) & full authorized lessons (up to 4096 chars)
  // so distinct same-prefix titles never collide and D1 write failures never falsely report success.
  const cleanTitle = String(titleAr || lessonAr).trim().slice(0, 240);
  const cleanLesson = String(lessonAr).trim().slice(0, 4096);
  const imp = Math.max(1, Math.min(10, Number(importance) || 7));

  const existing = await db.prepare(
    'SELECT id, importance FROM creator_agent_memory WHERE channel_id = ? AND title_ar = ? LIMIT 1'
  ).bind(channelId, cleanTitle).first().catch(() => null);

  if (existing?.id) {
    const upd = await db.prepare(
      'UPDATE creator_agent_memory SET lesson_ar = ?, importance = ?, agent_id = ?, memory_type = ?, source_episode_id = ?, updated_at = ? WHERE id = ?'
    ).bind(cleanLesson, Math.max(Number(existing.importance || 1), imp), agentId, memoryType, sourceEpisodeId || '', now, existing.id).run().catch(() => null);
    if (!upd?.success) return { ok: false, id: existing.id, updated: false, title_ar: cleanTitle, error_code: 'MEMORY_WRITE_FAILED' };
    return { ok: true, id: existing.id, updated: true, title_ar: cleanTitle };
  }
  const id = uid('MEM');
  const ins = await db.prepare(
    `INSERT INTO creator_agent_memory (
      id, channel_id, agent_id, memory_type, title_ar, lesson_ar, importance, times_applied, source_episode_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).bind(id, channelId, agentId, memoryType, cleanTitle, cleanLesson, imp, sourceEpisodeId || '', now, now).run().catch(() => null);
  if (!ins?.success) return { ok: false, id: null, updated: false, title_ar: cleanTitle, error_code: 'MEMORY_WRITE_FAILED' };
  return { ok: true, id, updated: false, title_ar: cleanTitle };
}


export async function loadAgentMemoryContext(db, { channelId = 'zozo_crew', limit = 14, queryAr = '' } = {}) {
  if (!db) return { items: [], direction_layer: [], episodic_ledger: [], formatted_ar: '' };
  await ensureCreatorTables(db);
  const rawRows = (await db.prepare(
    `SELECT id, agent_id, memory_type, title_ar, lesson_ar, importance, times_applied, source_episode_id, updated_at
     FROM creator_agent_memory
     WHERE channel_id = ? AND COALESCE(importance, 0) > 0 AND COALESCE(memory_type, '') NOT LIKE 'quarantined%'
     ORDER BY importance DESC, updated_at DESC
     LIMIT ?`
  ).bind(channelId, Math.max(25, Math.min(60, limit * 3))).all().catch(() => ({ results: [] }))).results || [];

  // Defense-in-depth runtime cross-channel contamination filter (never feed foreign channel DNA into prompts!)
  const allRows = rawRows.filter((r) => {
    if (Number(r.importance || 0) <= 0 || String(r.memory_type || '').startsWith('quarantined')) return false;
    return !detectCrossChannelContamination(channelId, `${r.title_ar || ''} ${r.lesson_ar || ''}`).contaminated;
  });

  const directionLayer = allRows.filter(
    (r) => Number(r.importance || 0) >= 9 || r.memory_type === 'founder_directive' || r.memory_type === 'character_rule'
  ).slice(0, Math.min(6, limit));
  const dirIds = new Set(directionLayer.map((r) => r.id));
  const episodicPool = allRows.filter((r) => !dirIds.has(r.id));

  // BM25 ranking over Episodic Ledger when queryAr is provided
  const qTokens = tokenizeArabicBm25(queryAr);
  let episodicSelected = episodicPool;
  if (qTokens.length && episodicPool.length > 1) {
    const docs = episodicPool.map((r) => tokenizeArabicBm25(`${r.title_ar} ${r.lesson_ar} ${r.memory_type}`));
    const avgdl = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, docs.length);
    const df = {};
    for (const qt of new Set(qTokens)) {
      df[qt] = docs.filter((d) => d.includes(qt)).length;
    }
    const N = docs.length;
    const k1 = 1.5;
    const b = 0.75;
    episodicSelected = episodicPool
      .map((r, idx) => {
        const dTokens = docs[idx];
        const dl = dTokens.length || 1;
        let bm25 = 0;
        for (const qt of qTokens) {
          const tf = dTokens.filter((t) => t === qt).length;
          if (!tf) continue;
          const idf = Math.log(1 + (N - (df[qt] || 0) + 0.5) / ((df[qt] || 0) + 0.5));
          bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / Math.max(1, avgdl)))));
        }
        const score = bm25 * 3.0 + Number(r.importance || 5) * 0.45;
        return { ...r, _bm25: Number(bm25.toFixed(3)), _rank: score };
      })
      .sort((a, b) => b._rank - a._rank);
  }
  const remaining = Math.max(0, limit - directionLayer.length);
  const episodicLedger = episodicSelected.slice(0, remaining);
  const rows = [...directionLayer, ...episodicLedger];

  const dirTxt = directionLayer.length
    ? '【طبقة التوجيهات الثابتة — Direction Layer】\n' + directionLayer.map((r) =>
        `- [${r.agent_id} | ${r.memory_type} | أهمية ${r.importance}/10] ${r.title_ar}: ${r.lesson_ar}`
      ).join('\n')
    : '';
  const epTxt = episodicLedger.length
    ? '【سجل الدروس والتجارب الحية — Episodic Ledger (BM25)】\n' + episodicLedger.map((r) =>
        `- [${r.agent_id} | ${r.memory_type} | أهمية ${r.importance}/10] ${r.title_ar}: ${r.lesson_ar}`
      ).join('\n')
    : '';
  const formatted = [dirTxt, epTxt].filter(Boolean).join('\n\n');

  // Retrieval is exposure only. Do not credit it as application.
  return { items: rows, direction_layer: directionLayer, episodic_ledger: episodicLedger, formatted_ar: formatted };
}

export async function resolveChannelGeminiApiKeyAsync(env, channelId = '') {
  const ch = String(channelId || '').trim();
  const db = env?.DB;
  if (db && ch) {
    try {
      const rows = (await db.prepare(
        `SELECT encrypted_credentials, assigned_channels_json, assignment_mode FROM studio_resources
         WHERE provider = 'gemini' AND enabled = 1 ORDER BY updated_at DESC`,
      ).all().catch(() => ({ results: [] }))).results || [];
      for (const row of rows) {
        let assigned = [];
        try { assigned = JSON.parse(row.assigned_channels_json || '[]'); } catch (_) {}
        if (!Array.isArray(assigned) || !assigned.includes(ch)) continue;
        const { decryptCredentialsServerSide } = await import("../../_resource-manager.js");
        const creds = await decryptCredentialsServerSide(env, row.encrypted_credentials || '');
        const key = String(creds?.api_key || '').trim();
        if (key) return key;
      }
    } catch (_) {}
  }
  return String(env?.GEMINI_API_KEY || '').trim();
}


export async function resolveYouTubeOAuthCredentialsAsync(env, channelId = 'zozo_crew') {
  const ch = String(channelId || 'zozo_crew').trim();
  const db = env?.DB;
  if (db) {
    try {
      const rows = (await db.prepare(
        `SELECT encrypted_credentials, assigned_channels_json FROM studio_resources
         WHERE provider = 'youtube_oauth' AND enabled = 1 ORDER BY updated_at DESC`,
      ).all().catch(() => ({ results: [] }))).results || [];
      for (const row of rows) {
        let assigned = [];
        try { assigned = JSON.parse(row.assigned_channels_json || '[]'); } catch (_) {}
        if (!Array.isArray(assigned) || !assigned.includes(ch)) continue;
        const { decryptCredentialsServerSide } = await import("../../_resource-manager.js");
        const creds = await decryptCredentialsServerSide(env, row.encrypted_credentials || '');
        const rtok = String(creds?.refresh_token || '').trim();
        const cid = String(creds?.client_id || env?.TAMANINA_YOUTUBE_CLIENT_ID || env?.YOUTUBE_CLIENT_ID || '').trim();
        const csec = String(creds?.client_secret || env?.TAMANINA_YOUTUBE_CLIENT_SECRET || env?.YOUTUBE_CLIENT_SECRET || '').trim();
        if (cid && csec && rtok) {
          return {
            clientId: cid,
            clientSecret: csec,
            refreshToken: rtok,
            expectedYtChannelId: String(creds?.youtube_channel_id || '').trim(),
            source: 'd1_encrypted_vault',
          };
        }
      }
    } catch (_) {}
  }

  const fallback = resolveYouTubeOAuthCredentials(env, ch);
  if (!fallback.expectedYtChannelId && db) {
    try {
      const row = await db.prepare('SELECT character_bible_json FROM creator_channels WHERE id = ?').bind(ch).first();
      if (row?.character_bible_json) {
        const bible = JSON.parse(row.character_bible_json);
        if (bible?.youtube_channel_id) fallback.expectedYtChannelId = String(bible.youtube_channel_id).trim();
      }
    } catch (_) {}
  }
  return fallback;
}

