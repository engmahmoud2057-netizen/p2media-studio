const state = {
  channelId: localStorage.getItem('creator_os_channel') || 'zozo_crew',
  data: null,
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 5500);
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const token = localStorage.getItem('creator_os_token');
  if (token) headers['X-Creator-Token'] = token;
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data;
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function yppBadgeClass(verdict) {
  if (verdict === 'MONETIZATION_SAFE') return 'green';
  if (verdict === 'NEEDS_AUTO_FIX') return 'yellow';
  return 'red';
}

function renderAll(d) {
  state.data = d;
  const sel = $('channelSelect');
  sel.innerHTML = (d.channels || []).map((c) =>
    `<option value="${escapeHtml(c.id)}" ${c.id === d.active_channel?.id ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.handle)})</option>`
  ).join('');

  const ch = d.active_channel;
  if (!ch) return;
  state.channelId = ch.id;
  localStorage.setItem('creator_os_channel', ch.id);

  // Auto-pilot button
  const ap = $('btnAutopilot');
  const on = Boolean(ch.auto_pilot_enabled);
  ap.textContent = on ? '⚡ التشغيل التلقائي 24/7: مفعّل' : '⏸ التشغيل التلقائي: متوقف';
  ap.className = `btn pill ${on ? 'on' : 'off'}`;

  // KPIs — NEVER show missing CTR as 0% (show PENDING_DATA honestly until Reporting API CSV arrives!)
  $('kpiSubs').textContent = Number(ch.subscribers || 0).toLocaleString('ar-EG');
  $('kpiSubsTarget').textContent = `التقدم نحو 1,000 مشترك: ${ch.ypp_progress?.tier2_full_ad_revenue?.subs_pct || 0}%`;
  $('kpiViews').textContent = Number(ch.views_28d || 0).toLocaleString('ar-EG');
  $('kpiHours').textContent = `ساعات المشاهدة: ${ch.watch_hours_28d || 0} ساعة`;
  const aiCtr = state.audienceIntel?.impression_weighted_ctr?.impression_weighted_ctr_pct;
  $('kpiCtr').textContent = aiCtr !== null && aiCtr !== undefined
    ? `CTR ${aiCtr}% (رسمي)`
    : 'CTR: PENDING_DATA';
  $('kpiAvp').textContent = `متوسط الاحتفاظ (AVP): ${ch.avg_pct_viewed ?? '—'}%`;

  const yppPct = Math.max(ch.ypp_progress?.tier2_full_ad_revenue?.subs_pct || 0, 2);
  $('yppFill').style.width = `${Math.min(100, yppPct)}%`;
  $('kpiYpp').textContent = ch.ypp_status === 'country_pending_then_grow_to_1000' ? 'ضبط الدولة مطلوب' : `${yppPct}% للربح`;
  $('kpiYppHint').textContent = ch.ypp_status === 'country_pending_then_grow_to_1000'
    ? 'اضبط Country = Egypt في YouTube Studio لتفعيل عداد الأرباح'
    : 'كل الحلقات تُفحص تلقائياً بحارس الأرباح هاجر (AGT-07)';

  // Character Bible with REAL extracted canonical portraits!
  const bible = ch.character_bible || {};
  $('bibleStyle').textContent = bible.master_style_ar || '';
  $('charactersList').innerHTML = (bible.characters || []).map((c) => `
    <div class="char-item">
      <div class="char-row">
        ${c.reference_image_url ? `<img class="char-avatar" src="${escapeHtml(c.reference_image_url)}" alt="${escapeHtml(c.name_ar)}" />` : ''}
        <div class="char-body">
          <div class="char-head">
            <strong>${escapeHtml(c.name_ar)}</strong>
            <span class="tag blue">🎙 ${escapeHtml(c.locked_voice)} (ثابت)</span>
          </div>
          <div class="char-desc">${escapeHtml(c.role_ar)}</div>
          <div class="char-desc">🎨 مرجع الصورة مقفول: ${escapeHtml(c.locked_appearance_en.slice(0, 95))}</div>
        </div>
      </div>
    </div>
  `).join('');

  // Latest Meeting & Outliers
  const mtg = d.latest_meeting;
  if (mtg?.decision) {
    $('meetingBadge').textContent = `${mtg.id} • ${mtg.meeting_date}`;
    $('meetingSummary').textContent = mtg.decision.meeting_summary_ar || '';
    $('outliersList').innerHTML = (mtg.decision.outlier_ideas || []).map((o) => `
      <div class="outlier-item">
        <div class="ep-top">
          <strong>${escapeHtml(o.title_ar)}</strong>
          <span class="tag yellow">${escapeHtml(o.format)} • ${escapeHtml(o.dialect)}</span>
        </div>
        <div class="muted">${escapeHtml(o.why_viral_ar || '')}</div>
      </div>
    `).join('');
  } else {
    $('meetingBadge').textContent = 'لم ينعقد بعد';
    $('meetingSummary').textContent = 'اضغط «1. اجتماع الفريق وخطة النمو» ليبدأ الـ 13 خبيراً التحليل.';
    $('outliersList').innerHTML = '';
  }

  // Episodes Queue
  const eps = d.episodes || [];
  if (!eps.length) {
    $('episodesList').innerHTML = `<p class="muted">لا توجد حلقات في الاستوديو بعد — اضغط «2. إنتاج Short + فحص YPP + تاجات» لإنشاء أول حلقة فوراً!</p>`;
  } else {
    $('episodesList').innerHTML = eps.map((ep) => {
      const seo = ep.seo || {};
      const sc = ep.script || {};
      const com = sc.comedy_report || ep.comedy_report;
      const algo = sc.algorithm_fit || ep.algorithm_fit;
      const ytTags = (seo.youtube_tags || []).slice(0, 6);
      const tkTags = (seo.tiktok_hashtags || []).slice(0, 5);
      return `
        <div class="ep-item">
          <div class="ep-top">
            <span class="ep-title">${escapeHtml(ep.title_ar)}</span>
            <span class="tag ${yppBadgeClass(ep.ypp_verdict)}">💰 YPP ${ep.ypp_score}/100 • ${escapeHtml(ep.ypp_verdict)}</span>
          </div>
          <div class="ep-meta">
            <span>النوع: ${ep.format === 'short' ? 'Short / TikTok' : 'فيديو طويل'}</span>
            <span>• اللهجة: ${ep.dialect === 'gulf' ? 'خليجي' : 'مصري'}</span>
            ${sc.scene_theme ? `<span>• المشهد: ${escapeHtml(sc.scene_theme)}</span>` : ''}
            ${com ? `<span>• 😂 مازن: ${escapeHtml(com.comedy_score)}/100</span>` : ''}
            ${algo ? `<span>• 🧭 نادية: ${escapeHtml(algo.verdict)}</span>` : ''}
            <span>• الحالة: ${escapeHtml(ep.publish_status)}</span>
            ${ep.youtube_url ? `• <a href="${escapeHtml(ep.youtube_url)}" target="_blank" style="color:#38bdf8">رابط يوتيوب ↗</a>` : ''}
          </div>
          <div class="muted">🎯 الهوك: «${escapeHtml(ep.hook_ar)}»</div>
          <div class="tags-box">
            ${ytTags.map((t) => `<span>🏷 ${escapeHtml(t)}</span>`).join('')}
            ${tkTags.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}
          </div>
          <div class="ep-actions">
            <button class="btn" data-audit="${escapeHtml(ep.id)}">💰 إعادة فحص YPP</button>
            <button class="btn" data-rescue="${escapeHtml(ep.id)}">⚡ إنقاذ الـ CTR (تبديل العنوان)</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Chat with Tarek (Human Channel GM)
  const chat = d.recent_telegram_chat || [];
  $('chatLog').innerHTML = chat.length
    ? chat.map((m) => `<div class="bubble ${escapeHtml(m.sender_role)}">${escapeHtml(m.message_text)}</div>`).join('')
    : `<div class="bubble agent_gm">أهلاً يا محمود! 👋 أنا طارق مدير قناة «${escapeHtml(ch.name)}». اسألني عن الإحصائيات أو اطلب مني أي حلقة جديدة وهنفذها مع الفريق فوراً!</div>`;
  $('chatLog').scrollTop = $('chatLog').scrollHeight;

  // Agents chips
  $('agentsList').innerHTML = (d.agents || []).map((a) =>
    `<span class="agent-chip">${escapeHtml(a.id)} ${escapeHtml(a.name_ar)} — ${escapeHtml(a.role_ar.split('(')[0].trim())}</span>`
  ).join('');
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
    badge.className = 'tag red';
    sum.textContent = 'تعذر تحميل بيانات Audience Intelligence.';
    return;
  }
  const status = ai.ctr_ingestion_status || 'PENDING_DATA';
  badge.textContent = status;
  badge.className = `tag ${status === 'INGESTED_LIVE' ? 'green' : 'yellow'}`;
  const jobs = (ai.reporting_jobs || []).map((j) => `${j.report_type_id} (${String(j.job_id || '').slice(0, 8)}…)`).join(' • ') || 'لم تُنشأ مهام بعد';
  const wCtr = ai.impression_weighted_ctr?.impression_weighted_ctr_pct;
  const wImp = ai.impression_weighted_ctr?.total_impressions;
  sum.innerHTML = `
    <div><strong>المهام الرسمية:</strong> ${escapeHtml(jobs)}</div>
    <div><strong>الـ CTR المرجّح بالانطباعات:</strong> ${wCtr !== null && wCtr !== undefined ? `${escapeHtml(wCtr)}% (${escapeHtml(wImp)} انطباع)` : '<code>PENDING_DATA</code> (بانتظار أول ملف CSV من Google — ممنوع عرضه كـ 0%)'}</div>
    <div><strong>Shorts UI Metrics (Stayed to Watch / Shown in Feed / Swiped Away):</strong> غير متاحة في Official API (يدعم استيراد YouTube Studio CSV بدون اختلاق أرقام بديلة).</div>
  `;
  const p = ai.portfolio_allocation || { proven_pct: 60, variation_pct: 30, experimental_pct: 10 };
  if (portBox) {
    portBox.innerHTML = `<span class="tag blue">🎯 محفظة المحتوى التكيفية: ${escapeHtml(p.proven_pct)}% ناجح مثبت • ${escapeHtml(p.variation_pct)}% تنويعات • ${escapeHtml(p.experimental_pct)}% تجارب</span>`;
  }
  if (salmaBox) {
    const finds = ai.salma_agent_feedback || [];
    salmaBox.innerHTML = finds.length
      ? finds.map((f) => `<div style="font-size:12px;margin-top:6px;padding:6px 8px;background:rgba(255,255,255,.04);border-radius:8px;"><strong>${escapeHtml(f.target_agent_id)}</strong> (${escapeHtml(f.confidence_level)} | n=${escapeHtml(f.sample_size)}): ${escapeHtml(f.actionable_recommendation_ar)}</div>`).join('')
      : '<div class="muted">سلمى (AGT-03) بانتظار أول دورة تحليل.</div>';
  }
}

async function refresh() {
  const [d, ai] = await Promise.all([
    api(`/api/channels?channel_id=${encodeURIComponent(state.channelId)}`),
    api(`/api/audience-intelligence?channel_id=${encodeURIComponent(state.channelId)}`).catch(() => null),
  ]);
  state.audienceIntel = ai;
  renderAll(d);
  renderAudienceIntel(ai);
}

async function withBusy(btn, label, fn) {
  const prev = btn.innerHTML;
  btn.disabled = true;
  showToast(label);
  try {
    await fn();
    await refresh();
  } catch (e) {
    showToast(`⚠️ ${e.message}`);
  } finally {
    btn.disabled = false;
    btn.innerHTML = prev;
  }
}

$('channelSelect').addEventListener('change', (e) => {
  state.channelId = e.target.value;
  refresh();
});

$('btnAutopilot').addEventListener('click', () => withBusy($('btnAutopilot'), 'جاري تحديث وضع التشغيل التلقائي...', async () => {
  const cur = Boolean(state.data?.active_channel?.auto_pilot_enabled);
  await api('/api/channels', { method: 'POST', body: JSON.stringify({ action: 'toggle_autopilot', channel_id: state.channelId, enabled: !cur }) });
  showToast(!cur ? '✅ تم تفعيل التشغيل الأوتوماتيك 24/7!' : '⏸ تم إيقاف التشغيل التلقائي مؤقتاً.');
}));

$('btnMeeting').addEventListener('click', () => withBusy($('btnMeeting'), '🧠 الـ 13 خبيراً مجتمعين الآن لتحليل القناة وصيد الترندات والـ Outliers...', async () => {
  const r = await api('/api/meeting', { method: 'POST', body: JSON.stringify({ channel_id: state.channelId, notify_telegram: true }) });
  showToast(`✅ انتهى الاجتماع (${r.id}) وطارق بعتلك الملخص على تليجرام!`);
}));

$('btnGenerateShort').addEventListener('click', () => withBusy($('btnGenerateShort'), '🎬 جاري كتابة Short بأصوات الشخصيات الثابتة + بحث التاجات الحي + فحص YPP...', async () => {
  const r = await api('/api/episodes', {
    method: 'POST',
    body: JSON.stringify({
      action: 'generate',
      channel_id: state.channelId,
      format: 'short',
      dialect: $('dialectSelect').value,
      topic: $('customTopic').value.trim(),
    }),
  });
  $('customTopic').value = '';
  showToast(`✅ الحلقة جاهزة (${r.episode.id}) — تقييم أرباح YPP: ${r.episode.ypp_score}/100!`);
}));

$('btnGenerateLong').addEventListener('click', () => withBusy($('btnGenerateLong'), '🎙️ جاري تجهيز حلقة طويلة 16:9 + Thumbnail عالي الـ CTR + فحص YPP...', async () => {
  const r = await api('/api/episodes', {
    method: 'POST',
    body: JSON.stringify({
      action: 'generate',
      channel_id: state.channelId,
      format: 'long',
      dialect: $('dialectSelect').value,
      topic: $('customTopic').value.trim(),
    }),
  });
  $('customTopic').value = '';
  showToast(`✅ الحلقة الطويلة جاهزة (${r.episode.id}) — YPP ${r.episode.ypp_score}/100!`);
}));

$('btnDailyBriefing').addEventListener('click', () => withBusy($('btnDailyBriefing'), '✈️ طارق بيبعتلك خطة اليوم والإحصائيات على تليجرام...', async () => {
  await api('/api/telegram', { method: 'POST', body: JSON.stringify({ action: 'daily_briefing', channel_id: state.channelId }) });
  showToast('✅ طارق بعتلك خطة اليوم والإحصائيات على تليجرام!');
}));

$('episodesList').addEventListener('click', async (e) => {
  const auditId = e.target.getAttribute('data-audit');
  const rescueId = e.target.getAttribute('data-rescue');
  if (auditId) {
    showToast('💰 هاجر بتعيد فحص الأرباح (YPP)...');
    const r = await api('/api/episodes', { method: 'POST', body: JSON.stringify({ action: 'audit_ypp', episode_id: auditId }) });
    showToast(`💰 نتيجة الفحص: ${r.ypp_report.score}/100 — ${r.ypp_report.badge_ar}`);
    refresh();
  } else if (rescueId) {
    showToast('⚡ سلمى بتجهّز عنوان بديل لرفع الـ CTR...');
    const r = await api('/api/episodes', { method: 'POST', body: JSON.stringify({ action: 'ctr_rescue', episode_id: rescueId }) });
    showToast(`⚡ تم تحديث العنوان: ${r.rescue.recommended_title_ar}`);
    refresh();
  }
});

$('chatForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text) return;
  $('chatInput').value = '';
  showToast('💬 طارق بيرد عليك...');
  try {
    await api('/api/telegram', { method: 'POST', body: JSON.stringify({ channel_id: state.channelId, message: text, send_telegram: true }) });
    await refresh();
  } catch (err) {
    showToast(`⚠️ ${err.message}`);
  }
});

$('btnAddChannel').addEventListener('click', () => $('addChannelModal').showModal());
$('btnCancelModal').addEventListener('click', () => $('addChannelModal').close());
$('addChannelForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = Object.fromEntries(fd.entries());
  payload.action = 'add_channel';
  const r = await api('/api/channels', { method: 'POST', body: JSON.stringify(payload) });
  state.channelId = r.channel.id;
  $('addChannelModal').close();
  e.target.reset();
  showToast(`✅ تمت إضافة قناة «${r.channel.name}» بنجاح!`);
  refresh();
});

refresh().catch((e) => showToast(`⚠️ ${e.message}`));
