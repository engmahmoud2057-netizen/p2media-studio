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
    ? `<div class="sub-block"><h3>أسباب استبعاد الأفكار</h3>${c.rejected.map((r) =>
        `<p class="meta">• <b>${e(r.topic)}</b>${r.reason ? ' — ' + e(r.reason) : ''}</p>`
      ).join('')}</div>`
    : '';

  const dissent = !compact && c.dissent
    ? `<div class="sub-block"><h3>اعتراضات وملاحظات الفريق</h3><p class="meta">${e(c.dissent)}</p></div>`
    : '';

  return `<section class="council">
    <div class="between">
      <h2>${icon('sun', 22)}مجلس الفجر</h2>
      <small>${e(c.meeting_date || '')}${c.meeting_time_cairo ? ' · ' + e(c.meeting_time_cairo) + ' القاهرة' : ''}</small>
    </div>
    ${stepper}
    ${c.summary ? `<p class="council-summary">${e(c.summary)}</p>` : ''}
    ${!compact&& (slotsHtml||chips.length||rejected||dissent)?`<button class="more" data-expand aria-expanded="false">تفاصيل القرار ${icon('down',16)}</button><div class="decision" hidden>`:''}
    ${slotsHtml ? `<div class="slots-grid">${slotsHtml}</div>` : ''}
    ${chips.length ? `<div class="chips" aria-label="الأدلة المستخدمة في القرار">${chips.map((txt) => `<span class="chip">${txt}</span>`).join('')}</div>` : ''}
    ${rejected}${dissent}
    ${!compact&&(slotsHtml||chips.length||rejected||dissent)?'</div>':''}
  </section>`;
}

export function competitorsPanel(m, e, icon) {
  const list = Array.isArray(m?.competitors) ? m.competitors : [];
  if (!list.length) {
    return `<section><div class="between"><h2>${icon('eye', 22)}رصد المنافسين والاتجاهات</h2></div>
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
    ${item.angle ? `<p class="why"><b>الاستفادة للقناة:</b> ${e(item.angle)}</p>` : ''}
    ${yt ? `<div><a class="ep-link" href="${e(yt)}" target="_blank" rel="noopener noreferrer">مشاهدة الفيديو</a></div>` : ''}
  </div>`;
  }).join('');
  return `<section>
    <div class="between"><h2>${icon('eye', 22)}رصد المنافسين والاتجاهات</h2><small>${list.length} إشارات موثّقة</small></div>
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
    <div class="between"><h2>${icon('learn', 22)}دفتر التجارب والاكتشافات</h2><small>دروس وتجارب قيد القياس</small></div>
    ${badges.length ? `<div class="chips">${badges.map((b) => `<span class="chip">${b}</span>`).join('')}</div>` : ''}
    ${rows || '<p class="empty">لا توجد دروس مسجّلة بعد لهذه القناة.</p>'}
    <p class="empty">تسجيل الدرس لا يثبت تأثيره على أداء القناة.</p>
  </section>`;
}

export function recentEpisodesPanel(m, e, icon) {
  const eps = Array.isArray(m?.episodes) ? m.episodes : [];
  if (!eps.length) return '<section><h2>سجل الحلقات</h2><p class="empty">لا توجد حلقات معروضة لهذه القناة.</p></section>';
  const rows = eps.map((ep) => {
    const yt = safeYtLink(ep.youtube_url);
    return `<div class="row ep-row"><i class="avatar">${icon('production',20)}</i>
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
    <div class="between"><h2>${icon('production', 22)}سجل الحلقات</h2><small>${eps.length} في السجل</small></div>
    ${rows}
  </section>`;
}

export function providerHealthPanel(m, e, icon) {
  const h = m?.health;
  if (!h) return '';
  const spendText = Number.isFinite(h.emergency_spent_usd)
    ? '$'+h.emergency_spent_usd.toFixed(3)+(Number.isFinite(h.emergency_cap_usd)?' / $'+h.emergency_cap_usd.toFixed(2):'')
    : 'غير مسجّل';
  const provider=(label,data)=>`<div class="provider"><b dir="ltr">${label}</b><span class="tag ${e(data?.tone||'')}">${e(data?.label||'غير معروف')}</span></div>`;
  return `<section class="providers"><h2>${icon('resources',21)}حالة المزوّدين</h2>
    ${h.grok?provider('Grok',h.grok):''}${provider('Gemini',h.gemini)}${provider('SandBase',h.sandbase)}
    <div class="provider"><small>إنفاق الطوارئ اليوم</small><bdi dir="ltr">${e(spendText)}</bdi></div>
  </section>`;
}

function renderMeterBar(label, pct, subtext, tone, e) {
  const value=Number.isFinite(pct)?Math.max(0,Math.min(100,Math.round(pct))):null;
  return `<div class="intel-meter">
    <div class="between"><b>${e(label)}</b><strong dir="ltr">${value===null?'—':value+'%'}</strong></div>
    ${value===null?'':`<progress class="${e(tone)}" value="${value}" max="100" aria-label="${e(label)}"></progress>`}
    ${subtext ? `<small>${e(subtext)}</small>` : ''}
  </div>`;
}

export function intelligencePanel(m, e, icon, { compact = false } = {}) {
  const intel = m?.intelligence;
  if (!intel) return '';
  const mt = intel.metrics || {};
  const or = intel.or_readiness || {};
  const layers = intel.layers_summary || {};
  const lessons = Array.isArray(intel.top_lessons) ? intel.top_lessons : [];

  const sensorsSub = `${mt.pure_human_comments ?? '—'} تعليق بشري صافي${mt.self_comments_filtered ? ` (عزل ${mt.self_comments_filtered} ذاتي)` : ''}`;
  const viralitySub = mt.avg_stayed_to_watch_pct != null || mt.avg_completion_pct != null
    ? `البقاء ${mt.avg_stayed_to_watch_pct ?? '—'}% (هدف 70%) · الإكمال ${mt.avg_completion_pct ?? '—'}% (هدف 85%)`
    : 'بانتظار قياس Shorts Feed من يوتيوب';
  const learningSub = `${mt.validated_experiences ?? '—'} مثبتة · ${mt.candidate_experiences ?? '—'} قيد التجربة · ${mt.active_memories ?? '—'} درس ذاكرة`;

  const metersHtml = `<div class="intel-grid">
    ${renderMeterBar('جاهزية البيانات', intel.sensors_pct, sensorsSub, intel.sensors_pct >= 75 ? 'green' : 'blue', e)}
    ${renderMeterBar('مؤشر الانتشار', intel.virality_pct, viralitySub, (intel.virality_pct ?? 0) >= 70 ? 'green' : 'blue', e)}
    ${renderMeterBar('تحويل التجارب إلى خبرات', intel.learning_pct, learningSub, intel.learning_pct >= 50 ? 'green' : 'blue', e)}
  </div>`;

  const orHtml = intel.or_readiness?`<div class="or-box">
    ${renderMeterBar('جاهزية بحوث العمليات',or.progress_pct,or.status_ar,or.ready?'green':'blue',e)}
    ${!compact && or.next_unlock_ar ? `<small>${e(or.next_unlock_ar)}</small>` : ''}
  </div>`:'';

  const quotesHtml = !compact && (intel.khalid_quote_ar || intel.salma_quote_ar)
    ? `<div class="slots-grid">
        ${intel.khalid_quote_ar ? `<div class="slot-card"><small class="slot-label">عين خالد الناقدة (AGT-14)</small><p class="meta">${e(intel.khalid_quote_ar)}</p></div>` : ''}
        ${intel.salma_quote_ar ? `<div class="slot-card"><small class="slot-label">بوصلة سلمى الرقمية (AGT-03)</small><p class="meta">${e(intel.salma_quote_ar)}</p></div>` : ''}
      </div>`
    : '';

  const lessonsHtml = !compact && lessons.length
    ? `<div class="sub-block">
        <h3>أهم الدروس المستفادة ببساطة</h3>
        ${lessons.map((l) => `<div class="row intel-lesson">
          <span class="text"><b>${e(l.title)}</b><small>${e(l.owner || 'الفريق')}${l.times_applied ? ' · طُبّق ' + e(l.times_applied) + '×' : ''}</small></span>
          <small class="tag ${e(l.tone || 'blue')}">${e(l.status_label)}</small>
        </div>`).join('')}
      </div>`
    : '';

  const maturity=Number.isFinite(intel.maturity_pct)?Math.min(100,Math.max(0,Math.round(intel.maturity_pct))):null;
  return `<section class="intel-panel">
    <div class="between"><h2>${icon('star',22)}تطور الذكاء المؤسسي</h2>
    ${compact?`<button data-page="learn">التفاصيل ${icon('left',15)}</button>`:''}</div>
    <div class="maturity">
      <div class="dial"><svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="43"/>${maturity===null?'':`<circle class="fill" cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${maturity} 100"/>`}</svg><strong dir="ltr">${maturity===null?'—':maturity+'%'}</strong></div>
      <div><b>النضج الإجمالي</b><p>${e(layers.label_ar||'لا تتوفر تفاصيل الطبقات.')}</p></div>
    </div>
    ${metersHtml}
    ${orHtml}
    ${quotesHtml}${lessonsHtml}
  </section>`;
}
