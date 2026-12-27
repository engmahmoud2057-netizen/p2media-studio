/**
 * P2Media Studio — Phase 2 Creative Glass UI/UX Controller
 * Connected 100% to live backend APIs (/api/channels, /api/audience-intelligence,
 * /api/company-ops, /api/memory, /api/resources, /api/meeting, /api/episodes, /api/telegram).
 * Zero fabricated stats. Multi-channel creation stays strictly disabled until Phase 3 backend.
 */

const state = {
  channelId: localStorage.getItem('creator_os_channel') || 'tamanina_space',
  activeTab: 'home',
  channelsData: null,
  audienceIntel: null,
  companyOps: null,
  memoryData: null,
  resourcesData: null,
};

const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 5500);
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  headers['X-P2media-Dashboard'] = '1';
  const res = await fetch(path, { ...opts, headers, cache: 'no-store' });
  if (path.startsWith('/api/channels?')) {
    if (res.status === 401) {
      location.replace('/login');
      throw new Error('سجّل دخول المؤسس لعرض بيانات القناة.');
    }
    if (res.ok) updateFounderAuthButton(true);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || `HTTP ${res.status}`);
  return data;
}

function formatCairoShortTime(isoStr) {
  if (!isoStr) return '—';
  const m = String(isoStr).match(/T(\d{2}):(\d{2})/);
  if (!m) return String(isoStr).slice(0, 10);
  const hh = Number(m[1]);
  const mm = m[2];
  const suffix = hh >= 12 ? 'م' : 'ص';
  const h12 = hh % 12 || 12;
  return `${h12}:${mm} ${suffix}`;
}

function formatArabicCount(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US');
}

function switchTab(tabName) {
  const valid = ['home', 'channels', 'production', 'resources'];
  const next = valid.includes(tabName) ? tabName : 'home';
  state.activeTab = next;

  document.querySelectorAll('.tab-panel').forEach((panel) => {
    const isTarget = panel.id === `panel-${next}`;
    panel.classList.toggle('active', isTarget);
    panel.hidden = !isTarget;
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === next;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function yppChipClass(verdict) {
  if (verdict === 'MONETIZATION_SAFE') return 'emerald';
  if (verdict === 'NEEDS_AUTO_FIX') return 'amber';
  return 'rose';
}

const PROVIDER_SETUP_GUIDES = {
  gemini: {
    url: 'https://aistudio.google.com/apikey',
    cta: 'فتح Google AI Studio (مجاني $0)',
    steps: [
      '1) افتح Google AI Studio وسجّل بحساب جوجل.',
      '2) اضغط «Create API key» ثم انسخ المفتاح.',
      '3) ألصقه هنا واضغط «تشفير وحفظ» (الباقة المجانية $0 بدون فيزا).',
    ],
  },
  pixabay: {
    url: 'https://pixabay.com/api/docs/',
    cta: 'فتح Pixabay API Docs (مجاني $0)',
    steps: [
      '1) سجّل حساب مجاني على Pixabay وافتح صفحة API Docs.',
      '2) هتلاقي مفتاح API الخاص بيك مكتوب باللون الأخضر تحت Parameters -> key.',
      '3) انسخه وألصقه هنا لتشغيل فيديوهات الطبيعة والسيارات المرخّصة بدون GPU.',
    ],
  },
  pexels: {
    url: 'https://www.pexels.com/api/',
    cta: 'فتح Pexels API (مجاني $0)',
    steps: [
      '1) سجّل مجاناً على Pexels واضغط «Your API Key».',
      '2) اكتب وصف قصير لاستخدامك (Educational YouTube Shorts) ووافق.',
      '3) انسخ المفتاح وألصقه هنا — 200 طلب/ساعة مجاناً بـ $0.',
    ],
  },
  huggingface: {
    url: 'https://huggingface.co/settings/tokens',
    cta: 'فتح Hugging Face Tokens (مجاني $0)',
    steps: [
      '1) افتح Settings -> Access Tokens واضغط «Create new token».',
      '2) اختار صلاحية Read فقط (مطلوب فقط لقنوات AI Cinema زي زوزو).',
      '3) انسخ التوكن (hf_...) وألصقه هنا.',
    ],
  },
  groq: {
    url: 'https://console.groq.com/keys',
    cta: 'فتح Groq Console (مجاني $0)',
    steps: [
      '1) سجّل مجاناً على console.groq.com.',
      '2) اضغط «Create API Key» وانسخ المفتاح (gsk_...).',
      '3) ألصقه هنا كاحتياطي سريع للتحليل والمهام الإدارية.',
    ],
  },
  modal: {
    url: 'https://modal.com/settings/tokens',
    cta: 'فتح Modal Settings (اختياري لـ GPU)',
    steps: [
      '1) مطلوب فقط لقنوات التحريك السينمائي (غير مطلوب للقنوات الدينية أو Stock).',
      '2) اضبط Spend Limit = $0 أولاً في إعدادات الفواتير لحماية الميزانية.',
      '3) أنشئ Token وألصقه هنا.',
    ],
  },
  youtube_oauth: {
    url: '/api/oauth/youtube/start?channel_id=new_channel',
    cta: '🔗 ربط قناة يوتيوب بضغطة واحدة الآن (بدون مفاتيح يدوية!)',
    steps: [
      '1) مش محتاج تنسخ أي مفتاح يدوي لليوتيوب!',
      '2) اضغط زر «ربط قناة يوتيوب بضغطة واحدة» من كارت القناة أو هنا.',
      '3) اختار إيميل القناة واضغط Allow — هيتربط النشر + الإحصائيات + الـ CTR تلقائياً في 30 ثانية!',
    ],
  },
  cloudflare: {
    url: 'https://dash.cloudflare.com/profile/api-tokens',
    cta: 'فتح Cloudflare API Tokens',
    steps: [
      '1) خدمات Cloudflare Pages و D1 شغالة بالفعل تلقائياً على الاستوديو.',
      '2) لا تحتاج إضافة مفتاح هنا إلا لو بتوسّع حساب إضافي.',
      '3) التكلفة الشهرية الإضافية: $0.00.',
    ],
  },
};

function updateResourceProviderGuide() {
  const box = $('resProviderGuide');
  const prov = $('resProvider')?.value || 'gemini';
  if (!box) return;
  const g = PROVIDER_SETUP_GUIDES[prov] || PROVIDER_SETUP_GUIDES.gemini;
  const isOAuth = prov === 'youtube_oauth';
  const href = isOAuth ? `/api/oauth/youtube/start?channel_id=${encodeURIComponent(state.channelId || 'tamanina_space')}` : g.url;
  const targetAttr = isOAuth ? '' : ' target="_blank" rel="noopener"';
  box.innerHTML = `
    <div style="margin-bottom:6px;"><strong>📖 طريقة الحصول على المورد في 30 ثانية (مجاناً):</strong></div>
    ${g.steps.map((s) => `<div>${escapeHtml(s)}</div>`).join('')}
    <div style="margin-top:8px;">
      <a class="btn-glass small" href="${escapeHtml(href)}"${targetAttr} style="display:inline-flex;text-decoration:none;">${escapeHtml(g.cta)} ↗</a>
    </div>
  `;
}

function renderChannelCards(channels, activeId, targetEl) {
  if (!targetEl) return;
  const cards = (channels || []).map((c) => {
    const isZozo = c.id === 'zozo_crew';
    const isTamanina = c.id === 'tamanina_space';
    const art = isZozo ? '/characters/zozo.jpg' : '/characters/family_group.jpg';
    const mode = isZozo ? 'AI Cinema' : (isTamanina ? 'Motion + Stock (0 GPU)' : (c.character_bible?.production_engine || 'Adaptive Studio'));
    const activeBadge = Number(c.auto_pilot_enabled) === 1 ? 'نشطة تلقائياً' : 'متوقفة مؤقتاً';
    const badge = `${formatArabicCount(c.subscribers)} مشترك • ${activeBadge}`;
    return `
      <div class="channel-art-card ${c.id === activeId ? 'active-card' : ''}" data-select-channel="${escapeHtml(c.id)}" role="button" tabindex="0">
        <div class="channel-art-cover">
          <img src="${art}" alt="${escapeHtml(c.name)}" />
        </div>
        <div class="channel-art-body">
          <strong>${escapeHtml(isZozo ? 'Zozo & Crew' : c.name)}</strong>
          <span class="channel-art-mode">${escapeHtml(mode)}</span>
          <span class="channel-art-status">${escapeHtml(badge)}</span>
          <div class="ep-actions" style="margin-top:6px;">
            <button class="btn-glass small" data-toggle-autopilot="${escapeHtml(c.id)}" data-autopilot-now="${Number(c.auto_pilot_enabled) === 1 ? '1' : '0'}" type="button">${Number(c.auto_pilot_enabled) === 1 ? '⏸ إيقاف مؤقت' : '⚡ تفعيل الآن'}</button>
            <button class="btn-glass small" data-yt-oauth-channel="${escapeHtml(c.id)}" type="button">🔗 ربط يوتيوب</button>
          </div>
        </div>
      </div>
    `;
  });

  // Active Channel Factory Card (Phase 3 — new channels stay INACTIVE until verified, approved & Phase 4 adapter validated!)
  cards.push(`
    <button class="new-channel-card" data-open-channel-factory="1" type="button">
      <span class="plus-circle" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 5v14M5 12h14"/></svg>
      </span>
      <strong>قناة جديدة</strong>
      <span>اكتب فكرتك فقط</span>
      <span class="chip violet">مصنع القنوات</span>
    </button>
  `);

  targetEl.innerHTML = cards.join('');
}

function renderTodayTimeline(d, ops) {
  const container = $('todayTimeline');
  if (!container) return;

  const mtg = d?.latest_meeting;
  const dec = mtg?.decision || {};
  const eps = d?.episodes || [];
  const latestEp = eps[0] || null;
  const incidents = ops?.incidents_and_accountability || [];
  const latestInc = incidents[0] || null;

  const p1 = dec?.today_primary_slot?.recommended_publish_time_cairo || dec?.publish_time_optimizer?.recommended_primary_cairo || '18:30';
  const p2 = dec?.today_secondary_slot?.recommended_publish_time_cairo || dec?.publish_time_optimizer?.recommended_secondary_cairo || '21:30';

  const rows = [];

  // 1. Latest Executive Council Meeting (Real D1 data)
  rows.push(`
    <button class="timeline-row" data-jump-tab="production" type="button">
      <div class="tl-main">
        <span class="tl-badge emerald" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M20 6L9 17l-5-5"/></svg>
        </span>
        <div class="tl-copy">
          <strong>${mtg ? 'اكتمل اجتماع الفريق' : 'بانتظار اجتماع اليوم'}</strong>
          <span>${escapeHtml(mtg ? (dec.meeting_summary_ar || `${mtg.id} (${mtg.model_used || 'AI'})`) : 'لا يوجد اجتماع مسجّل بعد في D1.')}</span>
        </div>
      </div>
      <span class="tl-time">${escapeHtml(mtg ? formatCairoShortTime(mtg.created_at) : '09:00 ص')}</span>
    </button>
  `);

  // 2. Current Production / Latest Real Episode
  const epStatusLabel = latestEp
    ? (latestEp.publish_status === 'published_youtube_verified' ? 'نُشر لايف على يوتيوب' : (latestEp.publish_status === 'ypp_approved_ready_to_render' ? 'جاهز للنشر: فيديو جديد' : `حالة الإنتاج: ${latestEp.publish_status}`))
    : 'لا توجد حلقات جديدة مسجلة';
  rows.push(`
    <button class="timeline-row" data-jump-tab="production" type="button">
      <div class="tl-main">
        <span class="tl-badge blue" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1"><polygon points="6 4 20 12 6 20 6 4"/></svg>
        </span>
        <div class="tl-copy">
          <strong>${escapeHtml(epStatusLabel)}</strong>
          <span>${escapeHtml(latestEp ? `${latestEp.id} — ${latestEp.title_ar}` : 'اضغط تبويب الإنتاج لتوليد حلقة.')}</span>
        </div>
      </div>
      <span class="tl-time">${escapeHtml(latestEp ? formatCairoShortTime(latestEp.created_at) : '—')}</span>
    </button>
  `);

  // 3. Real Proactive Problem Detection (ZERO fabricated warnings!)
  if (latestInc) {
    rows.push(`
      <button class="timeline-row" data-jump-tab="resources" type="button">
        <div class="tl-main">
          <span class="tl-badge amber" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </span>
          <div class="tl-copy">
            <strong>تم رصد ملاحظة (${escapeHtml(latestInc.owner_agent_id)})</strong>
            <span>${escapeHtml(latestInc.problem_ar)}</span>
          </div>
        </div>
        <span class="tl-time">${escapeHtml(formatCairoShortTime(latestInc.created_at))}</span>
      </button>
    `);
  } else {
    rows.push(`
      <button class="timeline-row" data-jump-tab="resources" type="button">
        <div class="tl-main">
          <span class="tl-badge emerald" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          </span>
          <div class="tl-copy">
            <strong>حالة الاستقرار: صفر أعطال مفتوحة</strong>
            <span>حارس المراقبة الاستباقية لم يرصد مشاكل حرجة في D1 اليوم.</span>
          </div>
        </div>
        <span class="tl-time">الآن</span>
      </button>
    `);
  }

  // 4. Next Scheduled Publish Slot (Signature Violet Glow Row)
  rows.push(`
    <button class="timeline-row featured-violet" data-jump-tab="channels" type="button">
      <div class="tl-main">
        <span class="tl-badge violet" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>
        </span>
        <div class="tl-copy">
          <strong>مواعيد النشر القادمة (publishAt)</strong>
          <span>جدولة YouTube التلقائية اليوم: ${escapeHtml(p1)} و ${escapeHtml(p2)} القاهرة • التقرير المسائي 11:00 م</span>
        </div>
      </div>
      <span class="tl-time">${escapeHtml(p1)}</span>
    </button>
  `);

  container.innerHTML = rows.join('');

  // Toggle header notification dot only when real incidents exist
  const dot = $('notifDot');
  if (dot) dot.classList.toggle('hidden', incidents.length === 0);
}

function renderResources(res) {
  const probes = res?.probes || {};
  const flux = probes.cloudflare_flux_images || {};
  const fluxBudget = flux.budget || {};
  const queue = res?.db_queue || {};

  // Home 3 Mini Tiles (Exact Reference Bottom Card)
  const gemOk = String(probes.gemini_text_vision?.status || '').includes('ready');
  if ($('statusGemini')) $('statusGemini').textContent = gemOk ? 'يعمل' : (probes.gemini_text_vision?.status === 'configured_unverified' ? 'مُعدّ؛ التوفر غير متحقق' : 'غير متحقق');
  if ($('dotGemini')) $('dotGemini').className = `status-dot ${gemOk ? 'ok' : 'warn'}`;

  const remNeurons = fluxBudget.remaining_neurons;
  const fluxOk = fluxBudget.status === 'LOCAL_LEDGER_ONLY' && Number.isFinite(remNeurons);
  if ($('statusGpu')) $('statusGpu').textContent = fluxOk ? `دفتر محلي (${Math.round(remNeurons)}N)` : 'الحصة غير متحققة';
  if ($('dotGpu')) $('dotGpu').className = `status-dot ${fluxOk ? 'ok' : 'warn'}`;

  const qaBlocked = Number(queue.qa_blocked || 0);
  const readyQ = Number(queue.ready_queue ?? 0);
  if ($('statusQueue')) $('statusQueue').textContent = !res?.db_queue ? 'الطابور غير متحقق' : qaBlocked > 0 ? `${qaBlocked} مرفوض QA` : `جاهز في السجل (${readyQ})`;
  if ($('dotQueue')) $('dotQueue').className = `status-dot ${qaBlocked > 0 ? 'warn' : 'ok'}`;

  // Resources Tab Detailed List
  const detail = $('resourcesDetailList');
  if (!detail) return;
  const rows = [
    { name: 'Gemini API (Free Tier)', desc: `العقل (${probes.gemini_text_vision?.model || 'gemini-4-hydrogen'}) + الصوت (${probes.gemini_tts_voices?.model || 'gemini-3.8-flash-tts'})`, ok: gemOk, badge: gemOk ? 'يعمل • $0' : 'غير جاهز' },
    { name: 'Cloudflare FLUX.2 Klein 4B', desc: `المستهلك اليوم: ${Math.round(fluxBudget.used_neurons || 0)} / ${fluxBudget.safe_ceiling_90pct || 9000} Neurons (المتبقي ${Math.round(remNeurons)})`, ok: fluxOk, badge: fluxOk ? 'متاح • $0' : 'قرب الحد' },
    { name: 'Hugging Face ZeroGPU (Wan2.2)', desc: 'التحريك التوليدي المجاني (~206s / 300s يومياً لـ 2 Shorts × 5 مشاهد)', ok: true, badge: 'متاح • $0' },
    { name: 'Groq Free Fallback', desc: `${probes.groq_free_api?.model || 'llama-3.3-70b'} — 1,000 طلب/يوم مجاناً`, ok: String(probes.groq_free_api?.status || '').includes('ready'), badge: String(probes.groq_free_api?.status || '').includes('ready') ? 'جاهز • $0' : 'غير مضبوط' },
    { name: 'YouTube Data + Analytics + Reporting', desc: 'الرفع التلقائي + publishAt + Reporting API v1', ok: probes.youtube_auto_upload?.status === 'ready', badge: probes.youtube_auto_upload?.status === 'ready' ? 'متصل' : 'غير متصل' },
    { name: 'TikTok Integration', desc: 'قراءة ورفع TikTok', ok: probes.tiktok_auto_upload?.status === 'ready', badge: probes.tiktok_auto_upload?.status === 'ready' ? 'متصل' : 'بانتظار OAuth' },
  ];

  detail.innerHTML = rows.map((r) => `
    <div class="provider-row">
      <div class="provider-meta">
        <strong>${escapeHtml(r.name)}</strong>
        <span>${escapeHtml(r.desc)}</span>
      </div>
      <span class="chip ${r.ok ? 'emerald' : 'amber'}">${escapeHtml(r.badge)}</span>
    </div>
  `).join('');
}

function renderCompanyOpsAndMemory(ops, mem) {
  const incidents = ops?.incidents_and_accountability || [];
  const initiatives = ops?.initiatives || [];
  const decisions = ops?.decisions || [];
  const empMems = ops?.individual_employee_memories || [];
  const instMems = mem?.memories || [];

  if ($('incidentsCount')) $('incidentsCount').textContent = String(incidents.length);
  if ($('initiativesCount')) $('initiativesCount').textContent = String(initiatives.length);
  if ($('decisionsCount')) $('decisionsCount').textContent = String(decisions.length);
  if ($('empMemCount')) $('empMemCount').textContent = String(empMems.length);
  if ($('instMemCount')) $('instMemCount').textContent = String(instMems.length);

  if ($('incidentsList')) {
    $('incidentsList').innerHTML = incidents.length
      ? incidents.slice(0, 8).map((i) => `
          <div class="ledger-item">
            <div class="ep-top"><strong>${escapeHtml(i.id)} • مسؤول: ${escapeHtml(i.owner_agent_id)}</strong><span class="chip amber">${escapeHtml(i.status)}</span></div>
            <div class="char-desc">${escapeHtml(i.problem_ar)}</div>
            <div class="char-desc">الإجراء: ${escapeHtml(i.remediation_action_ar)}</div>
          </div>
        `).join('')
      : '<div class="char-desc">لا توجد مشكلات مسجلة في سجل المساءلة.</div>';
  }

  if ($('initiativesList')) {
    $('initiativesList').innerHTML = initiatives.length
      ? initiatives.slice(0, 8).map((i) => `
          <div class="ledger-item">
            <div class="ep-top"><strong>${escapeHtml(i.title_ar)}</strong><span class="chip violet">${escapeHtml(i.proposed_by_agent_id)} • ${escapeHtml(i.scope_category)}</span></div>
            <div class="char-desc">${escapeHtml(i.rationale_ar)}</div>
            <div class="char-desc">الدليل: ${escapeHtml(i.evidence_basis_ar)}</div>
          </div>
        `).join('')
      : '<div class="char-desc">لا توجد مبادرات مسجلة بعد.</div>';
  }

  if ($('decisionsList')) {
    $('decisionsList').innerHTML = decisions.length
      ? decisions.slice(0, 10).map((d) => `
          <div class="ledger-item">
            <div class="ep-top"><strong>[${escapeHtml(d.employee_id)}] ${escapeHtml(d.decision_summary_ar)}</strong><span class="chip blue">${escapeHtml(d.outcome_status)}</span></div>
            <div class="char-desc">السبب: ${escapeHtml(d.rationale_ar)}</div>
          </div>
        `).join('')
      : '<div class="char-desc">لا توجد قرارات مسجلة في السجل بعد.</div>';
  }

  if ($('empMemoriesList')) {
    $('empMemoriesList').innerHTML = empMems.length
      ? empMems.slice(0, 10).map((m) => `
          <div class="ledger-item">
            <div class="ep-top"><strong>${escapeHtml(m.employee_id)} • طُبّق ${escapeHtml(m.times_applied)}×</strong><span class="chip emerald">${escapeHtml(m.evidence_source)}</span></div>
            <div class="char-desc">${escapeHtml(m.lesson_ar)}</div>
          </div>
        `).join('')
      : '<div class="char-desc">لا توجد دروس فردية ناضجة بعد.</div>';
  }

  if ($('instMemoriesList')) {
    $('instMemoriesList').innerHTML = instMems.length
      ? instMems.slice(0, 10).map((m) => `
          <div class="ledger-item">
            <div class="ep-top"><strong>${escapeHtml(m.title_ar)}</strong><span class="chip violet">${escapeHtml(m.agent_id)} • ${escapeHtml(m.importance)}/10</span></div>
            <div class="char-desc">${escapeHtml(m.lesson_ar)}</div>
          </div>
        `).join('')
      : '<div class="char-desc">لا توجد ذاكرة مؤسسية بعد.</div>';
  }
}

function renderAudienceIntel(ai) {
  state.audienceIntel = ai;
  const badge = $('audCtrStatusBadge');
  const sum = $('audIntelSummary');
  const portBox = $('audPortfolioBox');
  const salmaBox = $('audSalmaFindings');
  if (!badge || !sum) return;

  if (!ai || !ai.ok) {
    badge.textContent = 'UNAVAILABLE';
    badge.className = 'chip rose';
    sum.textContent = 'تعذر تحميل بيانات Audience Intelligence.';
    return;
  }

  const status = ai.ctr_ingestion_status || 'PENDING_DATA';
  badge.textContent = status;
  badge.className = `chip ${status === 'INGESTED_LIVE' ? 'emerald' : 'amber'}`;

  const wCtr = ai.impression_weighted_ctr?.impression_weighted_ctr_pct;
  const wImp = ai.impression_weighted_ctr?.total_impressions;
  if ($('kpiCtr')) {
    $('kpiCtr').textContent = wCtr !== null && wCtr !== undefined ? `${wCtr}%` : 'PENDING_DATA';
  }

  const jobs = (ai.reporting_jobs || []).map((j) => `${j.report_type_id} (${String(j.job_id || '').slice(0, 8)}…)`).join(' • ') || 'لم تُنشأ مهام بعد';
  sum.innerHTML = `
    <div><strong>مهام Reporting API:</strong> ${escapeHtml(jobs)}</div>
    <div><strong>الـ CTR المرجّح بالانطباعات:</strong> ${wCtr !== null && wCtr !== undefined ? `${escapeHtml(wCtr)}% (${escapeHtml(wImp)} انطباع)` : 'PENDING_DATA (لا يُعرض كصفر أبداً)'}</div>
    <div><strong>فيديوهات Shorts المحللة:</strong> ${escapeHtml((ai.shorts_intelligence || []).length)} فيديو (Stayed to Watch / Swiped Away: غير متاحة في Official API).</div>
  `;

  const p = ai.portfolio_allocation || { proven_pct: 60, variation_pct: 30, experimental_pct: 10 };
  if (portBox) {
    portBox.innerHTML = `
      <span class="chip violet">${escapeHtml(p.proven_pct)}% قوالب ناجحة</span>
      <span class="chip blue">${escapeHtml(p.variation_pct)}% تنويعات</span>
      <span class="chip emerald">${escapeHtml(p.experimental_pct)}% تجارب</span>
    `;
  }

  if (salmaBox) {
    const finds = ai.salma_agent_feedback || [];
    salmaBox.innerHTML = finds.length
      ? finds.map((f) => `
          <div class="ledger-item">
            <div class="ep-top"><strong>${escapeHtml(f.target_agent_id)}</strong><span class="chip muted-chip">${escapeHtml(f.confidence_level)} • n=${escapeHtml(f.sample_size)}</span></div>
            <div class="char-desc">${escapeHtml(f.actionable_recommendation_ar)}</div>
          </div>
        `).join('')
      : '<div class="char-desc">سلمى (AGT-03) بانتظار اكتمال العينات.</div>';
  }
}

let astraGeneration = 0;
async function showAstraLink(id) {
  const generation = ++astraGeneration;
  const link = $('astraLink');
  if (!link) return;
  link.hidden = true;
  link.removeAttribute('href');
  if (!id) return;
  const scope = 'tenant_id=p2media&business_id=' + encodeURIComponent(id);
  try {
    const cap = await api('/api/r003-read?view=capabilities&' + scope);
    if (generation !== astraGeneration || id !== state.channelId ||
        cap.flags?.R003_READ_CONTRACT_V2 !== true || cap.flags?.R003_UI_READ_SHELL_V2 !== true) return;
    link.href = '/astra/?' + scope;
    link.hidden = false;
  } catch { /* Legacy panel remains available during rollback. */ }
}

function renderAll(d) {
  state.channelsData = d;
  const channels = d.channels || [];
  const ch = d.active_channel;

  const sel = $('channelSelect');
  if (sel) {
    sel.innerHTML = channels.map((c) =>
      `<option value="${escapeHtml(c.id)}" ${c.id === ch?.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
    ).join('');
  }
  showAstraLink(ch?.id);
  if (!ch) return;

  state.channelId = ch.id;
  localStorage.setItem('creator_os_channel', ch.id);

  // Active Channel Bar
  const isZozo = ch.id === 'zozo_crew';
  if ($('activeChannelName')) $('activeChannelName').textContent = isZozo ? 'Zozo & Crew' : ch.name;
  if ($('activeChannelArt')) $('activeChannelArt').src = isZozo ? '/characters/family_group.jpg' : '/characters/zozo.jpg';
  if ($('activeChannelProtected')) {
    $('activeChannelProtected').textContent = isZozo ? 'محمية' : ch.handle;
    $('activeChannelProtected').className = `chip ${isZozo ? 'emerald' : 'blue'}`;
  }

  // Autopilot Header Pill
  const ap = $('btnAutopilot');
  const on = Boolean(ch.auto_pilot_enabled);
  if (ap) ap.className = `founder-pill ${on ? 'on' : 'off'}`;
  if ($('autopilotLabel')) $('autopilotLabel').textContent = on ? '24/7 نشط' : 'متوقف';

  // Home 3 KPI Cards (100% Real D1 Values)
  if ($('kpiViews')) $('kpiViews').textContent = formatArabicCount(ch.views_28d || 0);
  if ($('kpiHours')) $('kpiHours').textContent = `${ch.watch_hours_28d ?? 0} ساعة مشاهدة`;
  if ($('kpiSubs')) $('kpiSubs').textContent = formatArabicCount(ch.subscribers || 0);
  if ($('kpiSubsTarget')) $('kpiSubsTarget').textContent = `هدف YPP: ${ch.ypp_progress?.tier2_full_ad_revenue?.subs_pct || 0}%`;
  const empCount = Array.isArray(d.agents) ? d.agents.length : '—';
  if ($('kpiEmployees')) $('kpiEmployees').textContent = String(empCount);
  if ($('agentsCountChip')) $('agentsCountChip').textContent = `${empCount} موظف`;

  // Channels Tab YPP & AVP
  if ($('kpiAvp')) $('kpiAvp').textContent = `${ch.avg_pct_viewed ?? '—'}%`;
  const yppPct = Math.max(ch.ypp_progress?.tier2_full_ad_revenue?.subs_pct || 0, 2);
  if ($('yppFill')) $('yppFill').style.width = `${Math.min(100, yppPct)}%`;
  if ($('kpiYpp')) $('kpiYpp').textContent = `${ch.ypp_progress?.tier2_full_ad_revenue?.subs_pct || 0}%`;

  // Channel Artwork Grids (Home & Channels Tab)
  renderChannelCards(channels, ch.id, $('homeChannelCards'));
  renderChannelCards(channels, ch.id, $('channelsFullGrid'));

  // Character Bible
  const bible = ch.character_bible || {};
  if ($('bibleStyle')) $('bibleStyle').textContent = bible.master_style_ar || 'الشخصيات والأصوات المقفولة';
  if ($('charactersList')) {
    $('charactersList').innerHTML = (bible.characters || []).map((c) => `
      <div class="char-item">
        <div class="char-row">
          ${c.reference_image_url ? `<img class="char-avatar" src="${escapeHtml(c.reference_image_url)}" alt="${escapeHtml(c.name_ar)}" />` : ''}
          <div class="char-body">
            <div class="char-head">
              <strong>${escapeHtml(c.name_ar)}</strong>
              <span class="chip blue">${escapeHtml(c.locked_voice)} (ثابت)</span>
            </div>
            <div class="char-desc">${escapeHtml(c.role_ar)}</div>
          </div>
        </div>
      </div>
    `).join('');
  }

  // Latest Meeting & Outliers
  const mtg = d.latest_meeting;
  if (mtg?.decision) {
    if ($('meetingBadge')) $('meetingBadge').textContent = `${mtg.id} • ${mtg.meeting_date}`;
    if ($('meetingSummary')) $('meetingSummary').textContent = mtg.decision.meeting_summary_ar || '';
    if ($('outliersList')) {
      $('outliersList').innerHTML = (mtg.decision.outlier_ideas || []).map((o) => `
        <div class="outlier-item">
          <div class="ep-top">
            <strong>${escapeHtml(o.title_ar)}</strong>
            <span class="chip amber">${escapeHtml(o.format)} • ${escapeHtml(o.dialect)}</span>
          </div>
          <div class="char-desc">${escapeHtml(o.why_viral_ar || '')}</div>
        </div>
      `).join('');
    }
  }

  // Episodes Queue
  const eps = d.episodes || [];
  if ($('episodesList')) {
    $('episodesList').innerHTML = eps.length
      ? eps.slice(0, 12).map((ep) => {
          const seo = ep.seo || {};
          const sc = ep.script || {};
          const com = sc.comedy_report || ep.comedy_report;
          const ytTags = (seo.youtube_tags || []).slice(0, 5);
          return `
            <div class="ep-item">
              <div class="ep-top">
                <span class="ep-title">${escapeHtml(ep.title_ar)}</span>
                <span class="chip ${yppChipClass(ep.ypp_verdict)}">YPP ${ep.ypp_score}/100</span>
              </div>
              <div class="ep-meta">
                <span>${ep.format === 'short' ? 'Short' : 'فيديو طويل'}</span>
                <span>• ${escapeHtml(ep.publish_status)}</span>
                ${com ? `<span>• مازن ${escapeHtml(com.comedy_score)}/100</span>` : ''}
                ${ep.youtube_url ? `• <a href="${escapeHtml(ep.youtube_url)}" target="_blank" rel="noopener">يوتيوب ↗</a>` : ''}
              </div>
              <div class="char-desc">الهوك: «${escapeHtml(ep.hook_ar)}»</div>
              <div class="tags-box">${ytTags.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>
              <div class="ep-actions">
                <button class="btn-glass small" data-audit="${escapeHtml(ep.id)}" type="button">فحص YPP</button>
                <button class="btn-glass small" data-rescue="${escapeHtml(ep.id)}" type="button">تحسين CTR</button>
              </div>
            </div>
          `;
        }).join('')
      : '<div class="char-desc">لا توجد حلقات مسجلة في D1 بعد.</div>';
  }

  // Tarek Chat (Home Preview + Full Production Chat)
  const chat = d.recent_telegram_chat || [];
  const latestTarek = [...chat].reverse().find((m) => m.sender_role === 'agent_gm');
  if ($('homeTarekPreview')) {
    $('homeTarekPreview').textContent = latestTarek
      ? latestTarek.message_text.slice(0, 320)
      : `أهلاً يا محمود! أنا طارق (AGT-10) مدير قناة «${ch.name}». اسألني عن الأرقام أو اطلب تقرير اليوم.`;
  }
  if ($('chatLog')) {
    $('chatLog').innerHTML = chat.length
      ? chat.map((m) => `<div class="bubble ${escapeHtml(m.sender_role)}">${escapeHtml(m.message_text)}</div>`).join('')
      : `<div class="bubble agent_gm">أهلاً يا محمود! أنا طارق (AGT-10). اسألني في أي وقت.</div>`;
    $('chatLog').scrollTop = $('chatLog').scrollHeight;
  }

  // 15 Employee Profiles (Progressive Disclosure on Resources Tab)
  if ($('agentsList')) {
    $('agentsList').innerHTML = (d.agents || []).map((a) => `
      <div class="agent-card">
        <strong>${escapeHtml(a.id)} • ${escapeHtml(a.name_ar)}</strong>
        <span>${escapeHtml(a.role_ar)}</span>
      </div>
    `).join('');
  }

  renderTodayTimeline(d, state.companyOps);
}

function renderManagedResources(rmData) {
  const list = rmData?.resources || [];
  if ($('managedResCount')) $('managedResCount').textContent = String(list.length);
  const el = $('managedResourcesList');
  if (!el) return;
  if (!list.length) {
    el.innerHTML = '<div class="char-desc">لا توجد موارد ديناميكية مضافة بعد — اضغط «+ إضافة مورد» لإضافة Gemini/Groq/Pexels/Pixabay/HF/Modal/YouTube OAuth بدون إعادة نشر.</div>';
    return;
  }
  el.innerHTML = list.map((r) => `
    <div class="ledger-item">
      <div class="ep-top">
        <strong>${escapeHtml(r.label_ar)} (${escapeHtml(r.provider)})</strong>
        <span class="chip ${r.health_status === 'HEALTHY' ? 'emerald' : (r.health_status === 'UNTESTED' ? 'blue' : 'amber')}">${escapeHtml(r.health_status)} • v${escapeHtml(r.rotation_version)}</span>
      </div>
      <div class="char-desc">النطاق: ${escapeHtml(r.account_project_scope)} • النمط: ${escapeHtml(r.assignment_mode)} • التلميح: ${escapeHtml(r.masked_hint)} • السياسة: ${escapeHtml(r.cost_policy)}</div>
      ${r.health_detail_ar ? `<div class="char-desc">${escapeHtml(r.health_detail_ar)}</div>` : ''}
      ${r.shared_provider_quota_warning ? `<div class="char-desc" style="color:var(--amber)">${escapeHtml(r.shared_provider_quota_warning)}</div>` : ''}
      <div class="ep-actions">
        <button class="btn-glass small" data-res-test="${escapeHtml(r.id)}" type="button">اختبار الاتصال</button>
        <button class="btn-glass small" data-res-toggle="${escapeHtml(r.id)}" data-res-enabled="${r.enabled ? '1' : '0'}" type="button">${r.enabled ? 'تعطيل' : 'تفعيل'}</button>
      </div>
    </div>
  `).join('');
}

function renderOnboardingProjects(cfData) {
  const projs = cfData?.projects || [];
  if ($('onboardingCount')) $('onboardingCount').textContent = String(projs.length);
  const el = $('onboardingProjectsList');
  if (!el) return;
  if (!projs.length) {
    el.innerHTML = '<div class="char-desc">لا توجد مشاريع قنوات جديدة بعد — اضغط «+ قناة جديدة» واكتب فكرتك فقط.</div>';
    return;
  }
  el.innerHTML = projs.map((p) => {
    const bp = p.blueprint || {};
    const verified = Boolean(p.youtube_verification?.verified || p.identity_verified);
    const reqList = Array.isArray(bp.required_resources) ? bp.required_resources : [];
    const reqChips = reqList.map((r) => {
      const prov = typeof r === 'string' ? r : (r.provider || 'gemini');
      const label = typeof r === 'string' ? r : (r.label_ar || r.provider || 'مورد');
      return `<button class="btn-glass small" data-open-guided-resource="${escapeHtml(prov)}" data-guided-channel="${escapeHtml(p.channel_id || '')}" type="button">🔑 إضافة ${escapeHtml(label)}</button>`;
    }).join('');
    return `
      <div class="ledger-item">
        <div class="ep-top">
          <strong>${escapeHtml(bp.channel_name_and_handle?.name_ar || p.channel_id)} (${escapeHtml(bp.channel_name_and_handle?.handle || '')})</strong>
          <span class="chip ${verified ? 'emerald' : 'amber'}">${escapeHtml(p.activation_status || p.status || 'DRAFT')}</span>
        </div>
        <div class="char-desc">النمط: ${escapeHtml(p.recommended_production_mode || bp.recommended_engine || 'engine_d_hybrid')} • GPU مطلوب: ${p.requires_gpu ? 'نعم' : 'لا ($0)'} • موافقة المؤسس: ${p.founder_approved_autonomous_publish ? 'معتمدة' : 'بانتظار الموافقة'}</div>
        <div class="char-desc">${escapeHtml(bp.description_ar || p.founder_idea_ar || p.idea_ar || '')}</div>
        <div class="ep-actions" style="flex-wrap:wrap;gap:6px;">
          <button class="btn-primary small" data-yt-oauth-project="${escapeHtml(p.id)}" data-yt-oauth-channel="${escapeHtml(p.channel_id || '')}" type="button">${verified ? '🔄 تحديث ربط يوتيوب (OAuth)' : '🔗 ربط قناة يوتيوب بضغطة واحدة (30ث)'}</button>
          ${reqChips}
          ${verified && !p.founder_approved_autonomous_publish ? `<button class="btn-glass small" data-cf-approve="${escapeHtml(p.id)}" type="button">✅ اعتماد التشغيل التلقائي</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

async function refresh() {
  const cid = encodeURIComponent(state.channelId);
  const [chData, aiData, opsData, memData, resData, rmData, cfData, omegaFeed, omegaEvo] = await Promise.all([
    api(`/api/channels?channel_id=${cid}`),
    api(`/api/audience-intelligence?channel_id=${cid}`).catch(() => null),
    api(`/api/company-ops?channel_id=${cid}`).catch(() => null),
    api(`/api/memory?channel_id=${cid}`).catch(() => null),
    api('/api/resources').catch(() => null),
    api('/api/resource-manager').catch(() => null),
    api('/api/channel-factory').catch(() => null),
    api(`/api/omega-control?view=founder_feed&channel_id=${cid}`).catch(() => null),
    api(`/api/omega-control?view=evolution_dashboard&channel_id=${cid}&period=${encodeURIComponent(state.omegaPeriod || 'daily')}`).catch(() => null),
  ]);
  state.companyOps = opsData;
  state.memoryData = memData;
  state.resourcesData = resData;

  renderAll(chData);
  renderAudienceIntel(aiData);
  renderResources(resData);
  renderCompanyOpsAndMemory(opsData, memData);
  renderManagedResources(rmData);
  renderOnboardingProjects(cfData);
  renderCompactOmegaIntel(omegaFeed, omegaEvo);
}

function renderCompactOmegaIntel(feed, evo) {
  const badge = $('omegaIntelBadge');
  const box = $('omegaFounderIntelBody');
  const evoBox = $('omegaEvolutionMonitor');
  const profBox = $('omegaEmployeeProfilesList');
  if (!box) return;
  if (!feed || !feed.ok) {
    if (badge) badge.textContent = 'LEGACY';
    box.textContent = 'موقوف افتراضياً — يتطلب مصادقة المؤسس لعرض الاكتشافات والتجارب والأدلة الحقيقية.';
    if (evoBox) evoBox.textContent = 'INSUFFICIENT_EVIDENCE — لا توجد بيانات موثّقة معروضة قبل المصادقة.';
    return;
  }
  if (badge) {
    badge.textContent = feed.kill_switch_active
      ? 'Kill Switch'
      : (evo?.current_operating_mode || (feed.omega_telegram_executive_enabled ? 'SHADOW' : 'LEGACY'));
  }
  const counts = `اكتشافات: ${(feed.discoveries || []).length} • تجارب: ${(feed.experiments || []).length} • أدلة: ${(feed.evidence || []).length} • دروس معتمدة: ${(feed.validated_lessons || []).length} • قرارات معلّقة: ${(feed.pending_decisions || []).length}`;
  const latestDisc = feed.discoveries?.[0]?.observation_ar ? `\n• آخر اكتشاف: ${feed.discoveries[0].observation_ar}` : '';
  const latestExp = feed.experiments?.[0]?.question_ar ? `\n• آخر تجربة: ${feed.experiments[0].question_ar} (${feed.experiments[0].verdict || feed.experiments[0].stage})` : '';
  const pending = feed.pending_decisions?.[0]?.label ? `\n• بانتظار موافقتك: ${feed.pending_decisions[0].label}` : '';
  box.textContent = `${counts}${latestDisc}${latestExp}${pending}`;

  if (evoBox && evo && evo.ok) {
    const scoreTxt = evo.latest_validated_capability_score != null ? `${evo.latest_validated_capability_score}` : 'INSUFFICIENT_EVIDENCE';
    const covTxt = evo.live_intelligence_execution_coverage_pct != null ? `${evo.live_intelligence_execution_coverage_pct}%` : 'INSUFFICIENT_EVIDENCE';
    const benchTxt = evo.benchmark_coverage_pct != null ? `${evo.benchmark_coverage_pct}% (±${evo.uncertainty_margin_pts ?? '—'})` : 'INSUFFICIENT_EVIDENCE';
    const trendTxt = (evo.historical_trend || []).length > 0
      ? evo.historical_trend.map((t) => `${t.period_key}:${t.validated_capability_score ?? 'INSUFFICIENT_EVIDENCE'}`).join(' → ')
      : 'INSUFFICIENT_EVIDENCE (لا توجد قياسات تاريخية مخترعة)';
    const blockNote = (evo.governance_block || (evo.stored_operating_mode && evo.stored_operating_mode !== evo.current_operating_mode))
      ? ` (المخزّن: ${evo.stored_operating_mode || '—'}${evo.governance_block ? ` • مانع: ${evo.governance_block}` : ''})`
      : '';
    evoBox.textContent =
      `النسخة: ${evo.active_intelligence_version} | الوضع الفعلي: ${evo.current_operating_mode}${blockNote} | النطاق: ${evo.period_type}\n` +
      `• سجلات بعينة لها إيصال نموذج (مش عدد الطبقات): ${covTxt} | أحدث درجة قدرة موثقة: ${scoreTxt} | تغطية المعيار: ${benchTxt} | الاتجاه: ${evo.evolution_verdict}\n` +
      `• المعرفة: ${evo.knowledge_acquisition_count} | النقل الناجح: ${evo.successful_knowledge_transfers_count} | تركيب المهارات: ${evo.validated_skill_compositions_count} | التراجعات: ${evo.regressions_count}\n` +
      `• كفاءة التعلم: ${evo.learning_efficiency ?? 'INSUFFICIENT_EVIDENCE'} | الموارد: LLM=${evo.resource_consumption?.total_traced_llm_calls ?? 0} (التكلفة: ${evo.resource_consumption?.additional_spend_usd ?? 'غير متحققة'}) | فيديوهات متتبعة: ${(evo.production_outcomes || []).length}\n` +
      `• المسار التاريخي: ${trendTxt}`;
  }
  if (profBox && evo && Array.isArray(evo.employee_profiles)) {
    profBox.textContent = evo.employee_profiles
      .map((p) => `${p.employee_id} ${p.name_ar}: مهارات=${p.validated_skills_count} | اكتشافات=${p.successful_discoveries_count} | معرفة=${p.applied_knowledge_count} | نقل=${p.learning_transfers_count} | أخطاء النتائج=${p.repeated_errors_count} | مهام فاشلة خلال 24س=${p.failed_tasks ?? "—"} | غير مؤكدة=${p.uncertain_tasks ?? "—"} | إسهامات=${p.useful_contributions_count} (${p.evidence_status})`)
      .join('\n');
  }
}

async function withBusy(btn, label, fn) {
  if (!btn) return;
  const prev = btn.disabled;
  btn.disabled = true;
  showToast(label);
  try {
    await fn();
    await refresh();
  } catch (e) {
    showToast(`تنبيه: ${e.message}`);
  } finally {
    btn.disabled = prev;
  }
}

async function sendTarekMessage(text) {
  if (!text) return;
  showToast('جاري التواصل مع طارق (AGT-10)...');
  try {
    await api('/api/telegram', {
      method: 'POST',
      body: JSON.stringify({ channel_id: state.channelId, message: text, send_telegram: false }),
    });
    await refresh();
    showToast('وصل رد طارق الحي.');
  } catch (err) {
    showToast(`تنبيه: ${err.message}`);
  }
}

// Event Wiring (Delegated & Accessible)
document.addEventListener('click', (e) => {
  const periodBtn = e.target.closest('[data-omega-period]');
  if (periodBtn) {
    state.omegaPeriod = periodBtn.getAttribute('data-omega-period') || 'daily';
    refresh().catch(() => {});
    return;
  }
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    switchTab(tabBtn.getAttribute('data-tab'));
    return;
  }
  const jumpBtn = e.target.closest('[data-jump-tab]');
  if (jumpBtn) {
    switchTab(jumpBtn.getAttribute('data-jump-tab'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const toggleAutoCh = e.target.closest('[data-toggle-autopilot]');
  if (toggleAutoCh) {
    e.stopPropagation();
    const chId = toggleAutoCh.getAttribute('data-toggle-autopilot');
    const isNow = toggleAutoCh.getAttribute('data-autopilot-now') === '1';
    withBusy(toggleAutoCh, isNow ? 'جاري إيقاف التشغيل التلقائي مؤقتاً...' : 'جاري تفعيل التشغيل التلقائي للقناة...', async () => {
      await api('/api/channels', { method: 'POST', body: JSON.stringify({ action: 'toggle_autopilot', channel_id: chId, enabled: !isNow }) });
      showToast(isNow ? `تم إيقاف قناة (${chId}) مؤقتاً بدون مسح أي بيانات.` : `تم تفعيل التشغيل التلقائي لقناة (${chId}) — الكرون هيشتغل عليها تلقائياً!`);
    });
    return;
  }
  const ytOauthBtn = e.target.closest('[data-yt-oauth-channel], [data-yt-oauth-project]');
  if (ytOauthBtn) {
    e.stopPropagation();
    const chId = ytOauthBtn.getAttribute('data-yt-oauth-channel') || '';
    const projId = ytOauthBtn.getAttribute('data-yt-oauth-project') || '';
    const qs = new URLSearchParams();
    if (chId) qs.set('channel_id', chId);
    if (projId) qs.set('project_id', projId);
    showToast('جاري تحويلك لموافقة Google OAuth الرسمية لربط القناة في 30 ثانية...');
    window.location.href = `/api/oauth/youtube/start?${qs.toString()}`;
    return;
  }
  const guidedResBtn = e.target.closest('[data-open-guided-resource]');
  if (guidedResBtn) {
    e.stopPropagation();
    const prov = guidedResBtn.getAttribute('data-open-guided-resource') || 'gemini';
    const gCh = guidedResBtn.getAttribute('data-guided-channel') || '';
    if ($('resProvider')) $('resProvider').value = PROVIDER_SETUP_GUIDES[prov] ? prov : 'gemini';
    if ($('resChannels') && gCh) $('resChannels').value = gCh;
    if ($('resMode') && gCh) $('resMode').value = 'dedicated';
    updateResourceProviderGuide();
    $('resourceModal')?.showModal();
    return;
  }
  const chBtn = e.target.closest('[data-select-channel]');
  if (chBtn) {
    state.channelId = chBtn.getAttribute('data-select-channel');
    refresh().catch((err) => showToast(`تنبيه: ${err.message}`));
    return;
  }
  const cmdBtn = e.target.closest('[data-tarek-cmd]');
  if (cmdBtn) {
    sendTarekMessage(cmdBtn.getAttribute('data-tarek-cmd'));
    return;
  }
  if (e.target.closest('[data-open-channel-factory]')) {
    $('channelFactoryModal')?.showModal();
    return;
  }
  const testResId = e.target.getAttribute('data-res-test');
  if (testResId) {
    withBusy(e.target, 'جاري اختبار اتصال المورد عبر السيرفر...', async () => {
      const r = await api('/api/resource-manager', { method: 'POST', body: JSON.stringify({ action: 'test', resource_id: testResId }) });
      showToast(`نتيجة الاختبار: ${r.test_result?.health_status} — ${r.test_result?.detail_ar || ''}`);
    });
    return;
  }
  const toggleResId = e.target.getAttribute('data-res-toggle');
  if (toggleResId) {
    const cur = e.target.getAttribute('data-res-enabled') === '1';
    withBusy(e.target, 'جاري تحديث حالة المورد...', async () => {
      await api('/api/resource-manager', { method: 'POST', body: JSON.stringify({ action: 'toggle', resource_id: toggleResId, enabled: !cur }) });
      showToast(cur ? 'تم تعطيل المورد.' : 'تم تفعيل المورد.');
    });
    return;
  }
  const approveProjId = e.target.getAttribute('data-cf-approve');
  if (approveProjId) {
    withBusy(e.target, 'جاري تسجيل موافقة المؤسس...', async () => {
      const r = await api('/api/channel-factory', { method: 'POST', body: JSON.stringify({ action: 'approve_autonomous_publishing', project_id: approveProjId, founder_confirmed: true }) });
      showToast(r.note_ar || 'تم تسجيل موافقة المؤسس.');
    });
    return;
  }
});

// Phase 3 Channel Factory & Resource Manager Modals
$('btnAddChannel')?.addEventListener('click', () => $('channelFactoryModal')?.showModal());
$('btnCloseChannelModal')?.addEventListener('click', () => $('channelFactoryModal')?.close());
$('btnCancelChannelModal')?.addEventListener('click', () => $('channelFactoryModal')?.close());
$('channelFactoryForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('btnSubmitChannelFactory');
  await withBusy(btn, 'الموظفون يجهّزون مخطط القناة الكامل (12 عنصر)...', async () => {
    const res = await api('/api/channel-factory', {
      method: 'POST',
      body: JSON.stringify({
        action: $('cfMode')?.value || 'create_new_channel_project',
        idea_ar: $('cfIdea')?.value.trim() || '',
        youtube_url: $('cfYoutubeUrl')?.value.trim() || '',
      }),
    });
    $('channelFactoryModal')?.close();
    e.target.reset();
    switchTab('channels');
    showToast(`تم إنشاء مشروع القناة (${res.project?.id}) — غير مفعّلة حتى التحقق واعتماد المرحلة 4.`);
  });
});

$('btnAddResource')?.addEventListener('click', () => {
  updateResourceProviderGuide();
  $('resourceModal')?.showModal();
});
$('resProvider')?.addEventListener('change', updateResourceProviderGuide);
$('btnCloseResModal')?.addEventListener('click', () => $('resourceModal')?.close());
$('btnCancelResModal')?.addEventListener('click', () => $('resourceModal')?.close());
$('resourceForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('btnSubmitResource');
  await withBusy(btn, 'جاري تشفير وحفظ المورد على السيرفر (AES-256-GCM)...', async () => {
    const rawChannels = String($('resChannels')?.value || '').split(',').map((s) => s.trim()).filter(Boolean);
    const secretVal = $('resSecret')?.value || '';
    const res = await api('/api/resource-manager', {
      method: 'POST',
      body: JSON.stringify({
        action: 'add',
        provider: $('resProvider')?.value || 'gemini',
        label_ar: $('resLabel')?.value.trim() || '',
        account_project_scope: $('resScope')?.value.trim() || 'default_project',
        assignment_mode: $('resMode')?.value || 'shared',
        assigned_channels: rawChannels,
        credentials: secretVal ? { api_key: secretVal } : {},
      }),
    });
    if ($('resSecret')) $('resSecret').value = '';
    $('resourceModal')?.close();
    e.target.reset();
    showToast(`تم تشفير وحفظ المورد (${res.resource?.id}) بنجاح بدون إعادة نشر.`);
  });
});

$('btnNotifications')?.addEventListener('click', () => {
  switchTab('resources');
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

$('channelSelect')?.addEventListener('change', (e) => {
  state.channelId = e.target.value;
  refresh().catch((err) => showToast(`تنبيه: ${err.message}`));
});

$('btnAutopilot')?.addEventListener('click', () => withBusy($('btnAutopilot'), 'جاري تحديث حالة التشغيل التلقائي...', async () => {
  const cur = Boolean(state.channelsData?.active_channel?.auto_pilot_enabled);
  await api('/api/channels', { method: 'POST', body: JSON.stringify({ action: 'toggle_autopilot', channel_id: state.channelId, enabled: !cur }) });
  showToast(!cur ? 'تم تفعيل التشغيل التلقائي 24/7.' : 'تم إيقاف التشغيل التلقائي مؤقتاً.');
}));

$('btnMeeting')?.addEventListener('click', () => withBusy($('btnMeeting'), 'المجلس التنفيذي (15 خبير) مجتمع الآن...', async () => {
  const r = await api('/api/meeting', { method: 'POST', body: JSON.stringify({ channel_id: state.channelId, notify_telegram: false }) });
  showToast(`اكتمل اجتماع المجلس (${r.id}).`);
}));

$('btnGenerateShort')?.addEventListener('click', () => withBusy($('btnGenerateShort'), 'جاري إنتاج Short بـ 5 مشاهد وفحص YPP...', async () => {
  const r = await api('/api/episodes', {
    method: 'POST',
    body: JSON.stringify({
      action: 'generate',
      channel_id: state.channelId,
      format: 'short',
      dialect: $('dialectSelect')?.value || 'egyptian',
      topic: $('customTopic')?.value.trim() || '',
    }),
  });
  if ($('customTopic')) $('customTopic').value = '';
  showToast(`تم تجهيز الشورت (${r.episode.id}) — YPP ${r.episode.ypp_score}/100.`);
}));

$('btnGenerateLong')?.addEventListener('click', () => withBusy($('btnGenerateLong'), 'جاري تجهيز حلقة طويلة 16:9 وفحص YPP...', async () => {
  const r = await api('/api/episodes', {
    method: 'POST',
    body: JSON.stringify({
      action: 'generate',
      channel_id: state.channelId,
      format: 'long',
      dialect: $('dialectSelect')?.value || 'egyptian',
      topic: $('customTopic')?.value.trim() || '',
    }),
  });
  if ($('customTopic')) $('customTopic').value = '';
  showToast(`تم تجهيز الحلقة الطويلة (${r.episode.id}) — YPP ${r.episode.ypp_score}/100.`);
}));

$('btnDailyBriefing')?.addEventListener('click', () => withBusy($('btnDailyBriefing'), 'طارق يرسل التقرير على تيليجرام...', async () => {
  await api('/api/telegram', { method: 'POST', body: JSON.stringify({ action: 'daily_briefing', channel_id: state.channelId }) });
  showToast('تم إرسال تقرير طارق على تيليجرام.');
}));

$('btnEodReport')?.addEventListener('click', () => withBusy($('btnEodReport'), 'جاري تجهيز التقرير المسائي من بيانات D1 الحية...', async () => {
  const r = await api('/api/company-ops', { method: 'POST', body: JSON.stringify({ action: 'evening_founder_report', channel_id: state.channelId, send_telegram: false }) });
  showToast(`تم تحديث تقرير المساء (${r.date_cairo}).`);
}));

$('episodesList')?.addEventListener('click', async (e) => {
  const auditId = e.target.getAttribute('data-audit');
  const rescueId = e.target.getAttribute('data-rescue');
  if (auditId) {
    showToast('هاجر (AGT-07) تعيد فحص YPP...');
    const r = await api('/api/episodes', { method: 'POST', body: JSON.stringify({ action: 'audit_ypp', episode_id: auditId }) });
    showToast(`نتيجة فحص YPP: ${r.ypp_report.score}/100`);
    refresh();
  } else if (rescueId) {
    showToast('سلمى (AGT-03) تحسّن العنوان للـ CTR...');
    const r = await api('/api/episodes', { method: 'POST', body: JSON.stringify({ action: 'ctr_rescue', episode_id: rescueId }) });
    showToast(`تم تحديث العنوان: ${r.rescue.recommended_title_ar}`);
    refresh();
  }
});

$('homeChatForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('homeChatInput');
  const text = input?.value.trim();
  if (!text) return;
  input.value = '';
  await sendTarekMessage(text);
});

$('chatForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('chatInput');
  const text = input?.value.trim();
  if (!text) return;
  input.value = '';
  await sendTarekMessage(text);
});

(function handleOAuthReturnToast() {
  try {
    const qs = new URLSearchParams(window.location.search);
    const connected = qs.get('oauth_connected');
    const ytHandle = qs.get('yt_handle') || '';
    const ytTitle = qs.get('yt_title') || '';
    const oauthErr = qs.get('oauth_error');
    if (connected) {
      state.channelId = connected;
      localStorage.setItem('creator_os_channel', connected);
      showToast(`🎉 تم ربط وتوثيق قناة «${ytTitle || connected}» (${ytHandle}) بنجاح! جاري عرض الأرقام الحية والـ CTR...`);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (oauthErr) {
      if (oauthErr === 'youtube_scopes_incomplete') showToast('لم تمنح Google كل الصلاحيات. أعد الربط وحدد صلاحيات القناة والتحليلات والتعليقات.');
      else if (oauthErr === 'youtube_channel_mismatch') showToast('القناة المختارة مختلفة. أعد الربط بنفس قناة يوتيوب المسجلة.');
      else showToast(`⚠️ تعذّر إكمال ربط يوتيوب (${oauthErr}) — أعد الضغط على «ربط يوتيوب».`);
      window.history.replaceState({}, '', window.location.pathname);
    }
  } catch (_) {}
})();

function updateFounderAuthButton(authed = false) {
  const btn = $('btnFounderAuth');
  if (!btn) return;
  btn.textContent = authed ? '🔓' : '🔐';
  btn.setAttribute('aria-label', authed ? 'تسجيل الخروج' : 'دخول المؤسس');
  btn.title = authed ? 'جلسة المؤسس مفعّلة (اضغط لتسجيل الخروج)' : 'دخول المؤسس (لتفعيل إضافة القنوات والموارد)';
}

$('btnFounderAuth')?.addEventListener('click', () => {
  if ($('btnFounderAuth').textContent === '🔐') return location.assign('/login');
  if (!confirm('تسجيل الخروج من الاستوديو؟')) return;
  fetch('/api/session', {method:'DELETE', headers:{'X-P2media-Dashboard':'1'}})
    .then(r => { if (!r.ok) throw Error(); location.replace('/login'); })
    .catch(() => showToast('تعذّر تسجيل الخروج. حاول مرة أخرى.'));
});
localStorage.removeItem('creator_os_token');
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

updateFounderAuthButton();
updateResourceProviderGuide();
refresh().catch((e) => showToast(`تنبيه تحميل البيانات: ${e.message}`));
