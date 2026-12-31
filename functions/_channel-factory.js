/**
 * P2Media Studio — Phase 3 Channel Factory & Official YouTube Onboarding Engine
 *
 * Uses the existing 15 employees (AGT-01..AGT-15) — ZERO new employees added.
 * Supports:
 *   1. Create a new channel project (from Founder idea alone)
 *   2. Connect an existing YouTube channel (Founder idea + YouTube URL + authorized OAuth)
 *
 * Hard Safety & Governance Invariants:
 * - Official user-assisted YouTube creation + Google OAuth ONLY (zero fake account automation).
 * - Channel identity MUST be verified before activation.
 * - Explicit Founder approval required before autonomous public publishing.
 * - New channels stay INACTIVE (`auto_pilot_enabled = 0`) until Phase 4 production adapters are validated.
 * - Channels that do not need GPU (stock_voiceover, motion_graphics) strictly set `requires_gpu = false`.
 * - Preserves @ZozoAndCrew 100% untouched.
 */

import {
  cairoNow,
  callGeminiCreator,
  ensureCreatorTables,
  extractJsonSafe,
  uid,
} from './_creator-core.js';
import {
  ensureResourceManagerTables,
  redactSecretsFromObject,
  testStudioResource,
} from './_resource-manager.js';
import { PROTECTED_CHANNELS } from './_feature-flags.js';

export const YOUTUBE_OFFICIAL_CREATE_URL = 'https://www.youtube.com/create_channel';
export const YOUTUBE_OAUTH_SCOPES = Object.freeze([
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
]);

export function classifyProductionModeFromIdea(ideaAr = '') {
  const txt = String(ideaAr || '').toLowerCase();
  if (/قطط|كرتون|أنيميشن|شخصيات|تمثيل|سينما|خيال|animation|character|cinema|story/.test(txt)) {
    return {
      production_mode: 'ai_cinema',
      requires_gpu: true,
      required_providers: ['gemini', 'cloudflare', 'huggingface', 'youtube_oauth'],
      rationale_ar: 'فكرة تعتمد على شخصيات متكررة وتحريك بصري — تتطلب AI Cinema مع GPU مجاني.',
    };
  }
  if (/إيمان|دين|قرآن|تفسير|حديث|إنفوجرافيك|موشن|إحصائيات|تاريخ|معلومات|اقتصاد|motion|infographic|faith|history|explainer/.test(txt)) {
    return {
      production_mode: 'motion_graphics',
      requires_gpu: false,
      required_providers: ['gemini', 'youtube_oauth'],
      rationale_ar: 'قناة تعليمية/إيمانية/معلوماتية تعمل بـ Motion Graphics + تعليق صوتي — لا تحتاج GPU نهائياً ($0.00).',
    };
  }
  return {
    production_mode: 'stock_voiceover',
    requires_gpu: false,
    required_providers: ['gemini', 'pexels', 'pixabay', 'youtube_oauth'],
    rationale_ar: 'قناة تعتمد على لقطات مرخصة (Pexels/Pixabay) + تعليق صوتي احترافي — لا تحتاج GPU نهائياً ($0.00).',
  };
}

export function buildOfficialGoogleOAuthConsentUrl(env = {}, { stateToken = '', redirectUri = '' } = {}) {
  const clientId = String(env?.YOUTUBE_CLIENT_ID || '').trim();
  const safeRedirect = redirectUri || 'https://p2media-studio.pages.dev/api/channel-factory?oauth_callback=1';
  if (!clientId) {
    return {
      configured: false,
      create_channel_url: YOUTUBE_OFFICIAL_CREATE_URL,
      oauth_consent_url: null,
      scopes: [...YOUTUBE_OAUTH_SCOPES],
      note_ar: 'أضف YOUTUBE_CLIENT_ID في موارد YouTube OAuth لتوليد رابط موافقة Google OAuth الرسمي.',
    };
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: safeRedirect,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: YOUTUBE_OAUTH_SCOPES.join(' '),
    ...(stateToken ? { state: stateToken } : {}),
  });
  return {
    configured: true,
    create_channel_url: YOUTUBE_OFFICIAL_CREATE_URL,
    oauth_consent_url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    scopes: [...YOUTUBE_OAUTH_SCOPES],
    note_ar: 'افتح رابط Google OAuth الرسمي لتفويض القناة بشكل قانوني ومباشر دون مشاركة كلمة المرور.',
  };
}

export function normalizeYouTubeUrl(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  if (!s) return { valid: true, url: '', handle: '', channel_id: '' };
  let parsed;
  try {
    parsed = new URL(s.startsWith('http') ? s : `https://${s}`);
  } catch {
    throw new Error('INVALID_YOUTUBE_URL: رابط قناة يوتيوب غير صالح.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    throw new Error('INVALID_YOUTUBE_URL: يُسمح فقط بروابط youtube.com الرسمية.');
  }
  const handleMatch = parsed.pathname.match(/\/(@[A-Za-z0-9._-]+)/);
  const idMatch = parsed.pathname.match(/\/channel\/(UC[A-Za-z0-9_-]{10,})/);
  return {
    valid: true,
    url: parsed.toString(),
    handle: handleMatch ? handleMatch[1] : '',
    channel_id: idMatch ? idMatch[1] : '',
  };
}

export async function ensureChannelFactoryTables(db) {
  if (!db) return;
  await ensureCreatorTables(db);
  await ensureResourceManagerTables(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS channel_onboarding_projects (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL UNIQUE,
      onboarding_mode TEXT NOT NULL,
      founder_idea_ar TEXT NOT NULL,
      youtube_url TEXT DEFAULT '',
      recommended_production_mode TEXT NOT NULL,
      requires_gpu INTEGER NOT NULL DEFAULT 0,
      blueprint_json TEXT NOT NULL,
      youtube_verification_json TEXT NOT NULL DEFAULT '{}',
      founder_approved_autonomous_publish INTEGER NOT NULL DEFAULT 0,
      founder_approved_at TEXT DEFAULT '',
      adapter_validated INTEGER NOT NULL DEFAULT 0,
      activation_status TEXT NOT NULL DEFAULT 'PENDING_YOUTUBE_VERIFICATION',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
  ]);
}

function buildDeterministicBlueprint({ ideaAr, youtubeParsed, modeInfo }) {
  const shortTitle = String(ideaAr || 'قناة محتوى إبداعي').trim().slice(0, 42);
  const slugBase = String(youtubeParsed?.handle || '')
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || `ch_${uid('ID').slice(-6).toLowerCase()}`;
  const handle = youtubeParsed?.handle || `@${slugBase.replace(/_/g, '')}`;

  return {
    prepared_by_employees: ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-11', 'AGT-12', 'AGT-13', 'AGT-15'],
    market_research: {
      owner: 'AGT-02 مروان',
      niche_summary_ar: `تحليل سوق عربي ومصري لفكرة: «${shortTitle}» مع تركيز على Shorts عالية الاحتفاظ (20–35 ثانية) ومحتوى أصلي يلتزم بسياسات يوتيوب.`,
      competition_gap_ar: 'ضعف السرد البصري السريع والإيقاع الخاطف في أول 2 ثانية لدى القنوات المنافسة في نفس المجال.',
      monetization_fit_ar: 'محتوى عام مناسب للمعلنين (Not Made for Kids) قابل للنمو نحو شروط YPP دون تكرار قوالب آلية.',
    },
    channel_name_and_handle: {
      owner: 'AGT-08 آدم',
      name_ar: shortTitle,
      handle,
      channel_slug: slugBase,
    },
    logo_and_banner: {
      owner: 'AGT-05 يارا',
      logo_prompt_en: `Minimalist luxury studio emblem representing "${shortTitle}", obsidian dark background, subtle violet and blue studio rim light, ultra-clean vector silhouette, zero text`,
      banner_prompt_en: `Cinematic 16:9 dark studio YouTube channel banner inspired by "${shortTitle}", atmospheric lighting, refined depth of field, zero baked text`,
      palette: ['#090912', '#8b5cf6', '#60a5fa', '#f8fafc'],
    },
    description_ar: `قناة «${shortTitle}» — محتوى عربي مركز وعالي الجودة بإيقاع سريع ومعلومات وحكايات أصلية كل أسبوع.`,
    target_audience: {
      owner: 'AGT-13 نادية',
      primary_region: 'مصر والعالم العربي (EG / SA / AE)',
      age_range: '18-44 سنة',
      audience_mode: 'NOT_MADE_FOR_KIDS',
      dialect_ar: 'عربية مبسطة / عامية مصرية راقية حسب طبيعة المحتوى',
    },
    channel_constitution: {
      owner: 'AGT-01 كريم + AGT-07 هاجر + AGT-11 ليلى',
      budget_lock_usd: 0,
      quality_gates_immutable: true,
      rules_ar: [
        'الالتزام الكامل بميزانية $0.00 دون صرف غير معتمد.',
        'أصالة 100% ومنع النسخ أو الكليك بيت المضلل.',
        'لا يجوز لأي موظف تخفيف معايير الجودة لتمرير فيديو.',
        'لا يُفعّل النشر التلقائي العام قبل التحقق الرسمي من هوية القناة وموافقة المؤسس الصريحة.',
      ],
    },
    visual_identity: {
      owner: 'AGT-05 يارا + AGT-15 مالك',
      production_mode: modeInfo.production_mode,
      aspect_ratio_primary: '9:16',
      visual_style_ar: modeInfo.production_mode === 'stock_voiceover'
        ? 'لقطات سينمائية مرخصة (Pexels/Pixabay) مع مونتاج سريع وترجمة عربية واضحة في منطقة الأمان.'
        : (modeInfo.production_mode === 'motion_graphics'
          ? 'موشن جرافيك داكن أنيق بطبقات زجاجية وتايبوجرافي عربي واضح بدون GPU.'
          : 'مشاهد سينمائية متسقة بهوية بصرية مقفولة.'),
    },
    voice_style: {
      owner: 'AGT-06 فارس',
      engine: 'gemini-3.8-flash-tts',
      locked_voice: modeInfo.production_mode === 'motion_graphics' ? 'Charon' : 'Puck',
      delivery_style_ar: 'أداء صوتي طبيعي واضح بإيقاع مشوّق وخالٍ من النبرة الآلية.',
    },
    content_strategy: {
      owner: 'AGT-01 كريم + AGT-03 سلمى',
      portfolio_split: { proven_pct: 60, variation_pct: 30, experimental_pct: 10 },
      learning_windows: ['24h', '72h', '7d', '30d'],
    },
    publishing_plan: {
      owner: 'AGT-13 نادية',
      cadence_ar: '1 إلى 2 Short يومياً بعد تفعيل مُحوّل الإنتاج وموافقة المؤسس.',
      recommended_slots_cairo: ['19:00', '22:00'],
      publish_mechanism: 'YouTube Data API v3 native publishAt',
    },
    initial_video_ideas: [
      { no: 1, title_ar: `أغرب حقيقة محدش بيقولها عن ${shortTitle.slice(0, 26)}`, hook_ar: 'المعلومة دي هتغيّر نظرتك في 20 ثانية!', format: 'short' },
      { no: 2, title_ar: `3 أخطاء قاتلة في ${shortTitle.slice(0, 26)}`, hook_ar: 'أغلب الناس بتقع في الغلطة التانية بالذات!', format: 'short' },
      { no: 3, title_ar: `قصة في 25 ثانية: البداية اللي غيرت كل حاجة`, hook_ar: 'تخيل إن كل ده بدأ بقرار واحد بس!', format: 'short' },
      { no: 4, title_ar: `مقارنة سريعة: الأفضل vs الأشهر في ${shortTitle.slice(0, 24)}`, hook_ar: 'النتيجة في الآخر مش زي ما تتوقع!', format: 'short' },
      { no: 5, title_ar: `سر بسيط يفرق معاك 10 أضعاف في ${shortTitle.slice(0, 22)}`, hook_ar: 'جرّب الخطوة الأولى دي وشوف الفرق بنفسك.', format: 'short' },
    ],
    required_resources: {
      owner: 'AGT-01 كريم',
      production_mode: modeInfo.production_mode,
      requires_gpu: modeInfo.requires_gpu,
      providers: modeInfo.required_providers,
      gpu_exemption_note_ar: modeInfo.requires_gpu
        ? 'يتطلب مزود GPU مجاني (Hugging Face ZeroGPU) أو مخصص بدون المساس بحصة قناة زوزو.'
        : 'هذه القناة لا تحتاج GPU نهائياً — تعمل بمزودات مجانية بدون استهلاك حصة ZeroGPU الخاصة بزوزو.',
    },
  };
}

export async function createChannelOnboardingProject(env, {
  onboardingMode = 'new_channel_project',
  ideaAr = '',
  coreGoalAr = '',
  language = '',
  region = '',
  dialect = '',
  versePolicy: requestedVersePolicy = '',
  scheduleHourCairo = null,
  youtubeUrl = '',
  skipLlm = false,
} = {}) {
  const db = env?.DB;
  if (!db) throw new Error('D1 database required');
  await ensureChannelFactoryTables(db);

  const cleanIdea = String(ideaAr || coreGoalAr || '').trim();
  const cleanGoal = String(coreGoalAr || ideaAr || '').trim();
  if (cleanIdea.length < 4) {
    throw new Error('IDEA_REQUIRED: اكتب فكرة القناة أولاً (4 أحرف على الأقل).');
  }
  const mode = onboardingMode === 'connect_existing_youtube' ? 'connect_existing_youtube' : 'new_channel_project';
  const ytParsed = normalizeYouTubeUrl(youtubeUrl);
  if (mode === 'connect_existing_youtube' && !ytParsed.url) {
    throw new Error('YOUTUBE_URL_REQUIRED: مطلوب رابط قناة يوتيوب القائمة عند اختيار ربط قناة قائمة.');
  }

  const inferredLang = String(language || '').trim().toLowerCase()
    || ((cleanGoal.match(/[A-Za-z]/g) || []).length >= 12 && (cleanGoal.match(/[\u0600-\u06FF]/g) || []).length < 4 ? 'en' : 'ar');
  const inferredRegion = String(region || '').trim().toUpperCase() || (inferredLang.startsWith('en') ? 'US' : 'EG');
  const inferredDialect = String(dialect || '').trim().toLowerCase() || (inferredLang.startsWith('en') ? 'english' : 'egyptian');
  const normalizedVersePolicy = ['OPTIONAL', 'DISABLED'].includes(String(requestedVersePolicy || '').trim().toUpperCase())
    ? String(requestedVersePolicy).trim().toUpperCase()
    : (/قرآن|آية|إيمان|حسنات|ديني|إسلامي|quran|islamic/i.test(cleanGoal) ? 'OPTIONAL' : 'DISABLED');

  const modeInfo = classifyProductionModeFromIdea(cleanIdea);
  let blueprint = buildDeterministicBlueprint({ ideaAr: cleanIdea, youtubeParsed: ytParsed, modeInfo });
  blueprint.mission_contract = {
    core_goal_ar: cleanGoal.slice(0, 420),
    language: inferredLang,
    region: inferredRegion,
    dialect: inferredDialect,
    verse_policy: normalizedVersePolicy,
    strict_creed_guard: normalizedVersePolicy === 'OPTIONAL',
    open_exploration_pillars: [],
    scout_seed_queries: [],
    schedule_hour_cairo: Number.isInteger(Number(scheduleHourCairo)) ? Number(scheduleHourCairo) : null,
  };

  // Optional live AI enrichment by existing 15 employees (never leaks secrets, strictly falls back deterministically!)
  if (!skipLlm && (env?.GEMINI_API_KEY || env?.GROQ_API_KEY)) {
    const prompt = `أنت مجلس P2Media المكوّن من الـ 15 موظفاً الحاليين (AGT-01..AGT-15).
قدّم المؤسس فكرة قناة جديدة: «${cleanIdea}»${ytParsed.url ? ` (رابط القناة: ${ytParsed.url})` : ''}.
نمط الإنتاج المناسب: ${modeInfo.production_mode} (requires_gpu=${modeInfo.requires_gpu}).
جهّز مسودة مختصرة واحترافية بالعربية تتضمن: اسم قناة جذاب، Handle، وصف قناة، بحث سوق قصير، هوية بصرية، و5 أفكار فيديوهات أولية مع هوك قوي.
أرجع JSON صالح فقط:
{"name_ar":"...","handle":"@...","description_ar":"...","niche_summary_ar":"...","competition_gap_ar":"...","initial_video_ideas":[{"no":1,"title_ar":"...","hook_ar":"...","format":"short"}]}`;
    const g = await callGeminiCreator(env, prompt, { temperature: 0.5, jsonMode: true, thinkingLevel: 'adaptive', capability: 'strategic_channel_blueprint', forbidGroq: String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production' }).catch(() => null);
    const parsed = extractJsonSafe(g?.text);
    if (parsed?.name_ar) {
      blueprint.channel_name_and_handle.name_ar = String(parsed.name_ar).slice(0, 70);
      if (parsed.handle && /^@[A-Za-z0-9._-]{3,30}$/.test(String(parsed.handle))) {
        blueprint.channel_name_and_handle.handle = ytParsed.handle || String(parsed.handle);
      }
      if (parsed.description_ar) blueprint.description_ar = String(parsed.description_ar).slice(0, 420);
      if (parsed.niche_summary_ar) blueprint.market_research.niche_summary_ar = String(parsed.niche_summary_ar).slice(0, 260);
      if (parsed.competition_gap_ar) blueprint.market_research.competition_gap_ar = String(parsed.competition_gap_ar).slice(0, 260);
      if (Array.isArray(parsed.initial_video_ideas) && parsed.initial_video_ideas.length >= 3) {
        blueprint.initial_video_ideas = parsed.initial_video_ideas.slice(0, 5);
      }
    }
  }

  const cairo = cairoNow();
  const projectId = uid('CHPRJ');
  let channelId = blueprint.channel_name_and_handle.channel_slug;
  if (!channelId || PROTECTED_CHANNELS.includes(channelId)) {
    channelId = `ch_${projectId.slice(-8).toLowerCase()}`;
  }
  const existingCh = await db.prepare('SELECT id FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (existingCh) {
    channelId = `${channelId}_${projectId.slice(-4).toLowerCase()}`;
  }

  // Insert channel strictly INACTIVE (`auto_pilot_enabled = 0`) until verified, approved, and adapter-validated!
  await db.prepare(
    `INSERT INTO creator_channels (
      id, name, handle, youtube_channel_id, niche_ar, country_code, default_dialect, audience_mode,
      ypp_status, auto_pilot_enabled, character_bible_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'NOT_MADE_FOR_KIDS', 'inactive_onboarding', 0, ?, ?)`
  ).bind(
    channelId,
    blueprint.channel_name_and_handle.name_ar,
    blueprint.channel_name_and_handle.handle,
    ytParsed.channel_id || '',
    cleanGoal.slice(0, 260) || blueprint.market_research.niche_summary_ar.slice(0, 180),
    inferredRegion,
    inferredDialect,
    JSON.stringify({
      channel_slug: channelId,
      world_premise_ar: cleanGoal.slice(0, 420),
      mission_contract: blueprint.mission_contract,
      production_mode: modeInfo.production_mode,
      master_style_ar: blueprint.visual_identity.visual_style_ar,
      ...(normalizedVersePolicy === 'OPTIONAL'
        ? { religious_policy: { verified_quran_api_only: true, quran_tts_forbidden: true, verified_reciters: ['ar.alafasy', 'ar.husary', 'ar.minshawi'], music_allowed: false, illustrations_allowed: false, specialist_review_on_disputed_fiqh: true } }
        : {}),
      characters: [
        {
          id: 'narrator',
          name_ar: inferredLang.startsWith('en') ? 'Lead Narrator' : 'الراوي الرئيسي',
          role_ar: blueprint.voice_style.delivery_style_ar,
          locked_voice: null,
          locked_appearance_en: blueprint.logo_and_banner.logo_prompt_en,
        },
      ],
    }),
    cairo.iso,
  ).run();

  const oauthFlow = buildOfficialGoogleOAuthConsentUrl(env, { stateToken: projectId });
  const initialVerification = {
    verified: false,
    youtube_channel_id: ytParsed.channel_id || null,
    expected_handle: ytParsed.handle || null,
    official_create_channel_url: YOUTUBE_OFFICIAL_CREATE_URL,
    oauth_consent_url: oauthFlow.oauth_consent_url,
    oauth_scopes: oauthFlow.scopes,
  };

  await db.prepare(
    `INSERT INTO channel_onboarding_projects (
      id, channel_id, onboarding_mode, founder_idea_ar, youtube_url,
      recommended_production_mode, requires_gpu, blueprint_json,
      youtube_verification_json, founder_approved_autonomous_publish,
      adapter_validated, activation_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'PENDING_YOUTUBE_VERIFICATION', ?, ?)`
  ).bind(
    projectId,
    channelId,
    mode,
    cleanIdea.slice(0, 500),
    ytParsed.url || '',
    modeInfo.production_mode,
    modeInfo.requires_gpu ? 1 : 0,
    JSON.stringify(blueprint),
    JSON.stringify(initialVerification),
    cairo.iso,
    cairo.iso,
  ).run();

  return {
    id: projectId,
    channel_id: channelId,
    onboarding_mode: mode,
    recommended_production_mode: modeInfo.production_mode,
    requires_gpu: modeInfo.requires_gpu,
    activation_status: 'PENDING_YOUTUBE_VERIFICATION',
    auto_pilot_enabled: false,
    founder_approved_autonomous_publish: false,
    adapter_validated: false,
    official_youtube_flow: oauthFlow,
    blueprint,
    created_at: cairo.iso,
  };
}

/**
 * Verifies real YouTube channel identity using an authorized `youtube_oauth` resource
 * before allowing Founder activation approval.
 */
export async function verifyOnboardingYouTubeIdentity(env, { projectId, youtubeOauthResourceId, fetchImpl = fetch } = {}) {
  const db = env?.DB;
  if (!db) throw new Error('D1 database required');
  await ensureChannelFactoryTables(db);

  const proj = await db.prepare('SELECT * FROM channel_onboarding_projects WHERE id = ?').bind(projectId).first();
  if (!proj) throw new Error('PROJECT_NOT_FOUND');

  const testRes = await testStudioResource(env, youtubeOauthResourceId, { fetchImpl });
  if (testRes.health_status !== 'HEALTHY' || !testRes.verified_channel?.youtube_channel_id) {
    throw new Error(`YOUTUBE_VERIFICATION_FAILED: ${testRes.detail_ar || 'تعذر التحقق من هوية القناة عبر OAuth.'}`);
  }

  const verified = testRes.verified_channel;
  const ytExpected = normalizeYouTubeUrl(proj.youtube_url || '');
  if (ytExpected.channel_id && ytExpected.channel_id !== verified.youtube_channel_id) {
    throw new Error(`CHANNEL_IDENTITY_MISMATCH: القناة المصرح بها (${verified.youtube_channel_id}) لا تطابق الرابط المطلوب (${ytExpected.channel_id}).`);
  }
  if (ytExpected.handle && verified.custom_url && ytExpected.handle.toLowerCase() !== verified.custom_url.toLowerCase()) {
    throw new Error(`CHANNEL_IDENTITY_MISMATCH: المعرّف المصرح به (${verified.custom_url}) لا يطابق الرابط (${ytExpected.handle}).`);
  }

  const cairo = cairoNow();
  const verificationRecord = {
    verified: true,
    verified_at: cairo.iso,
    resource_id: youtubeOauthResourceId,
    youtube_channel_id: verified.youtube_channel_id,
    title: verified.title,
    custom_url: verified.custom_url,
    subscribers: verified.subscribers,
  };
  const nextStatus = Number(proj.adapter_validated) === 1
    ? 'VERIFIED_AWAITING_FOUNDER_APPROVAL'
    : 'VERIFIED_INACTIVE_AWAITING_ADAPTER';

  await db.batch([
    db.prepare(
      `UPDATE channel_onboarding_projects
       SET youtube_verification_json = ?, activation_status = ?, updated_at = ?
       WHERE id = ?`
    ).bind(JSON.stringify(verificationRecord), nextStatus, cairo.iso, projectId),
    db.prepare(
      `UPDATE creator_channels
       SET youtube_channel_id = ?, handle = COALESCE(NULLIF(?, ''), handle), subscribers = ?, updated_at = ?
       WHERE id = ?`
    ).bind(verified.youtube_channel_id, verified.custom_url || '', verified.subscribers || 0, cairo.iso, proj.channel_id),
  ]);

  return {
    project_id: projectId,
    channel_id: proj.channel_id,
    activation_status: nextStatus,
    auto_pilot_enabled: false,
    verification: verificationRecord,
  };
}

/**
 * Explicit Founder Approval Gate for Autonomous Public Publishing.
 * Enforces:
 * 1. Channel identity MUST be verified first.
 * 2. Explicit founder_confirmed === true required.
 * 3. Channel stays INACTIVE (`auto_pilot_enabled = 0`) until Phase 4 production adapters are validated!
 */
export async function approveChannelAutonomousPublishing(db, { projectId, founderConfirmed = false } = {}) {
  await ensureChannelFactoryTables(db);
  if (founderConfirmed !== true) {
    throw new Error('FOUNDER_APPROVAL_REQUIRED: يجب تأكيد موافقة المؤسس صراحةً قبل السماح بالنشر التلقائي.');
  }
  const proj = await db.prepare('SELECT * FROM channel_onboarding_projects WHERE id = ?').bind(projectId).first();
  if (!proj) throw new Error('PROJECT_NOT_FOUND');

  const ver = (() => { try { return JSON.parse(proj.youtube_verification_json || '{}'); } catch { return {}; } })();
  if (ver.verified !== true) {
    throw new Error('YOUTUBE_IDENTITY_UNVERIFIED: ممنوع اعتماد النشر قبل التحقق الرسمي من هوية قناة يوتيوب.');
  }

  const cairo = cairoNow();
  const adapterReady = Number(proj.adapter_validated) === 1;
  const nextStatus = adapterReady ? 'ACTIVE_FOUNDER_APPROVED' : 'VERIFIED_INACTIVE_AWAITING_ADAPTER';

  await db.prepare(
    `UPDATE channel_onboarding_projects
     SET founder_approved_autonomous_publish = 1, founder_approved_at = ?, activation_status = ?, updated_at = ?
     WHERE id = ?`
  ).bind(cairo.iso, nextStatus, cairo.iso, projectId).run();

  if (adapterReady) {
    await db.prepare('UPDATE creator_channels SET auto_pilot_enabled = 1, updated_at = ? WHERE id = ?')
      .bind(cairo.iso, proj.channel_id).run();
  }

  return {
    project_id: projectId,
    channel_id: proj.channel_id,
    founder_approved_autonomous_publish: true,
    adapter_validated: adapterReady,
    auto_pilot_enabled: adapterReady,
    activation_status: nextStatus,
    note_ar: adapterReady
      ? 'تمت موافقة المؤسس وتفعيل القناة.'
      : 'تم تسجيل موافقة المؤسس، وتبقى القناة غير مفعّلة (INACTIVE) لحين اعتماد مُحوّلات الإنتاج في المرحلة 4.',
  };
}

export async function listOnboardingProjects(db) {
  await ensureChannelFactoryTables(db);
  const rows = (await db.prepare('SELECT * FROM channel_onboarding_projects ORDER BY created_at DESC LIMIT 25').all().catch(() => ({ results: [] }))).results || [];
  return rows.map((r) => redactSecretsFromObject({
    id: r.id,
    channel_id: r.channel_id,
    onboarding_mode: r.onboarding_mode,
    founder_idea_ar: r.founder_idea_ar,
    youtube_url: r.youtube_url,
    recommended_production_mode: r.recommended_production_mode,
    requires_gpu: Boolean(r.requires_gpu),
    blueprint: (() => { try { return JSON.parse(r.blueprint_json || '{}'); } catch { return {}; } })(),
    youtube_verification: (() => { try { return JSON.parse(r.youtube_verification_json || '{}'); } catch { return {}; } })(),
    founder_approved_autonomous_publish: Boolean(r.founder_approved_autonomous_publish),
    founder_approved_at: r.founder_approved_at || null,
    adapter_validated: Boolean(r.adapter_validated),
    activation_status: r.activation_status,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
}
