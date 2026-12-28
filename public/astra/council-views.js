/**
 * P2Media Astra Stage 9 — Modular Apple Glass Renderers for Dawn Council, Competitors, Study & Episodes
 * ======================================================================================================
 * Pure HTML builders (zero fetch, zero storage, 100% XSS-escaped via caller-provided `e()`).
 */

const STEP_TONES = { done: 'green', active: 'blue', warn: 'warn', hold: 'warn', waiting: '' };

function safeYtLink(url) {
  return typeof url === 'string' && /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(url) ? url : null;
}

function renderSlotCard(label, slot, e) {
  if (!slot || !slot.topic) return '';
  return `<div class="slot-card">
    <div class="between"><small class="slot-label">${e(label)}</small><small class="tag">${e(slot.owner || 'الفريق')}</small></div>
    <h3>${e(slot.topic)}</h3>
    ${slot.why ? `<p class="why"><b>ليه اختاروها؟</b> ${e(slot.why)}</p>` : ''}
    ${slot.next_action ? `<p class="meta"><b>خطة التنفيذ:</b> ${e(slot.next_action)}</p>` : ''}
    ${slot.acceptance ? `<p class="meta"><b>معيار النجاح:</b> ${e(slot.acceptance)}</p>` : ''}
    ${slot.surah_ref ? `<p class="meta"><b>الآية:</b> <bdi>${e(slot.surah_ref)}</bdi></p>` : ''}
  </div>`;
}

export function councilPanel(m, e, icon, { compact = false } = {}) {
  const c = m?.council;
  if (!c) return '';
  const stages = Array.isArray(c.stages) ? c.stages : [];
  const stepper = stages.length
    ? `<ol class="stepper" aria-label="مراحل مجلس الفجر والإنتاج">${stages.map((st, idx) =>
        `<li class="step ${STEP_TONES[st.state] || ''}">
          <span class="step-num">${idx + 1}</span>
          <span class="step-body"><b>${e(st.label)}</b><small>${e(st.detail)}</small></span>
        </li>`
      ).join('')}</ol>`
    : '';

  const slotsHtml = [
    renderSlotCard('الحلقة الأساسية', c.primary, e),
    renderSlotCard('الحلقة الثانوية', c.secondary, e),
  ].filter(Boolean).join('');

  const ev = c.evidence || {};
  const chips = [
    ev.subscribers != null ? `المشتركون: ${e(ev.subscribers)}` : '',
    ev.avg_pct_viewed != null ? `الاحتفاظ: ${e(ev.avg_pct_viewed)}%` : '',
    ev.ctr_percent != null ? `CTR: ${e(ev.ctr_percent)}%` : '',
    ev.comments != null ? `التعليقات: ${e(ev.comments)}` : '',
    ev.memories_reviewed > 0 ? `ذاكرة منع التكرار: ${e(ev.memories_reviewed)}${ev.memories_pool ? '/' + e(ev.memories_pool) : ''}` : '',
    ev.youtube_trends_count > 0 ? `ترند يوتيوب: ${e(ev.youtube_trends_count)} فيديوهات` : '',
  ].filter(Boolean);

  const rejected = !compact && Array.isArray(c.rejected) && c.rejected.length
    ? `<div class="sub-block"><h3>أفكار اترفضت وليه</h3>${c.rejected.map((r) =>
        `<p class="meta">• <b>${e(r.topic)}</b>${r.reason ? ' — ' + e(r.reason) : ''}</p>`
      ).join('')}</div>`
    : '';

  const dissent = !compact && c.dissent
    ? `<div class="sub-block"><h3>اعتراضات وملاحظات الفريق</h3><p class="meta">${e(c.dissent)}</p></div>`
    : '';

  return `<section class="council">
    <div class="between">
      <h2>${icon('sun', 22)}متابعة مجلس الفجر وقرار اليوم</h2>
      <small>${e(c.meeting_date || '')}${c.meeting_time_cairo ? ' · ' + e(c.meeting_time_cairo) + ' القاهرة' : ''}</small>
    </div>
    ${stepper}
    ${c.summary ? `<p class="council-summary">${e(c.summary)}</p>` : ''}
    ${slotsHtml ? `<div class="slots-grid">${slotsHtml}</div>` : ''}
    ${chips.length ? `<div class="chips" aria-label="الأدلة المستخدمة في القرار">${chips.map((txt) => `<span class="chip">${txt}</span>`).join('')}</div>` : ''}
    ${rejected}${dissent}
  </section>`;
}

export function competitorsPanel(m, e, icon) {
  const list = Array.isArray(m?.competitors) ? m.competitors : [];
  if (!list.length) {
    return `<section><div class="between"><h2>${icon('eye', 22)}المنافسون والترند — استفدنا منهم في إيه؟</h2></div>
      <p class="empty">لا توجد إشارات منافسين أو ترند مسجّلة لهذه القناة حالياً.</p></section>`;
  }
  const cards = list.map((item) => {
    const yt = safeYtLink(item.youtube_url);
    return `<div class="insight-card">
    <div class="between">
      <span class="tag blue">${e(item.kind || 'رصد')}</span>
      <small>${e(item.owner || 'الفريق')}${item.metric ? ' · ' + e(item.metric) : ''}</small>
    </div>
    <h3>${e(item.title)}</h3>
    ${item.channel ? `<small class="slot-label">قناة: ${e(item.channel)}</small>` : ''}
    <p class="meta">${e(item.takeaway)}</p>
    ${item.hook ? `<p class="meta"><b>الهوك:</b> ${e(item.hook)}</p>` : ''}
    ${item.voice ? `<p class="meta"><b>الصوت والإيقاع:</b> ${e(item.voice)}</p>` : ''}
    ${item.visual ? `<p class="meta"><b>البصريات:</b> ${e(item.visual)}</p>` : ''}
    ${item.seo ? `<p class="meta"><b>الـ SEO والكلمات:</b> ${e(item.seo)}</p>` : ''}
    ${item.angle ? `<p class="why"><b>الاستفادة لطمأنينة:</b> ${e(item.angle)}</p>` : ''}
    ${yt ? `<div><a class="ep-link" href="${e(yt)}" target="_blank" rel="noopener noreferrer">مشاهدة الفيديو</a></div>` : ''}
  </div>`;
  }).join('');
  return `<section>
    <div class="between"><h2>${icon('eye', 22)}المنافسون والترند — استفدنا منهم في إيه؟</h2><small>${list.length} إشارات موثّقة</small></div>
    <div class="insights-grid">${cards}</div>
  </section>`;
}

export function studyNotesPanel(m, e, icon) {
  const st = m?.study;
  const items = Array.isArray(st?.items) ? st.items : [];
  const counts = st?.counts || {};
  const badges = [
    counts.memories ? `${e(counts.memories)} درس فردي` : '',
    counts.synapse ? `${e(counts.synapse)} خبرة SYNAPSE` : '',
    counts.discoveries ? `${e(counts.discoveries)} اكتشافات` : '',
    counts.experiments ? `${e(counts.experiments)} تجارب علمية` : '',
  ].filter(Boolean);

  if (!items.length && !badges.length) return '';

  const rows = items.map((item, i) => `<button class="row" data-study="${i}">
    <i class="avatar">${icon('learn', 18)}</i>
    <span class="text"><b>${e(item.kind)} · ${e(item.owner)}</b><span>${e(item.title)}</span></span>
    <small class="tag">${e(item.status)}</small>${icon('left', 15)}
  </button>`).join('');

  return `<section>
    <div class="between"><h2>${icon('learn', 22)}ما درسه الفريق واكتشفه</h2><small>دروس وتجارب قيد القياس</small></div>
    ${badges.length ? `<div class="chips">${badges.map((b) => `<span class="chip">${b}</span>`).join('')}</div>` : ''}
    ${rows || '<p class="empty">لا توجد دروس مسجّلة بعد لهذه القناة.</p>'}
    <p class="empty">الدروس والاكتشافات هنا منفصلة بصدق عن التطبيقات المُقاسة بالأثر (0028) حتى لا يُخلط الحفظ بالإثبات السببي.</p>
  </section>`;
}

export function recentEpisodesPanel(m, e, icon) {
  const eps = Array.isArray(m?.episodes) ? m.episodes : [];
  if (!eps.length) return '';
  const rows = eps.map((ep) => {
    const yt = safeYtLink(ep.youtube_url);
    return `<div class="row ep-row">
      <span class="text">
        <b>${e(ep.title)}</b>
        <span>${e(ep.format)}${ep.ypp_score != null ? ' · YPP ' + e(ep.ypp_score) : ''}${ep.created_at ? ' · ' + e(String(ep.created_at).slice(0, 10)) : ''}</span>
      </span>
      <span class="ep-actions">
        <small class="tag ${e(ep.tone || '')}">${e(ep.status_label)}</small>
        ${yt ? `<a class="ep-link" href="${e(yt)}" target="_blank" rel="noopener noreferrer">مشاهدة</a>` : ''}
      </span>
    </div>`;
  }).join('');
  return `<section>
    <div class="between"><h2>${icon('production', 22)}سجل آخر الحلقات</h2><small>${eps.length} حلقات</small></div>
    ${rows}
  </section>`;
}

export function providerHealthPanel(m, e, icon) {
  const h = m?.health;
  if (!h) return '';
  const spendText = h.emergency_spent_usd != null
    ? `$${Number(h.emergency_spent_usd).toFixed(3)} / $${Number(h.emergency_cap_usd || 0.2).toFixed(2)}`
    : 'غير مسجّل';
  return `<section>
    <div class="between"><h2>${icon('resources', 22)}صحة المحرك والمزوّدين</h2><small>تحديث حي بدون أسرار</small></div>
    <div class="chips">
      <span class="chip ${e(h.gemini?.tone || '')}">Gemini: ${e(h.gemini?.label || 'غير معروف')}</span>
      <span class="chip ${e(h.sandbase?.tone || '')}">SandBase: ${e(h.sandbase?.label || 'غير معروف')}</span>
      <span class="chip">طوارئ اليوم: <bdi dir="ltr">${e(spendText)}</bdi></span>
    </div>
  </section>`;
}
