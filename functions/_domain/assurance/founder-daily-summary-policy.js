/**
 * P2Media Clean Architecture — Simple Plain-Arabic Founder Daily Summary Policy (Domain)
 * ======================================================================================
 * 100% pure zero-I/O formatter translating verified daily D1 records into a clear, human-readable
 * executive summary for the Founder (zero LLM calls, $0.00, zero fabricated claims):
 *   1. Why the team chose today's episodes (simple human reason)
 *   2. What the team actually learned today (verified memories/discoveries/stats)
 *   3. Today's episodes and their plain-Arabic status
 *   4. Today's team tasks — what succeeded vs what needs attention
 */

const EPISODE_STATUS_AR = Object.freeze({
  published_youtube_verified: '✅ منشورة وموثّقة على يوتيوب',
  youtube_upload_scheduled: '🗓️ مجدولة للنشر على يوتيوب',
  ypp_approved_ready_to_render: '🎬 جاهزة للرندر',
  remediated_ready_to_rerender: '🔄 تم تصحيحها وجاهزة لإعادة الرندر',
  rendering: '⚙️ جاري الرندر حالياً',
  qa_blocked_needs_fix: '⏸️ موقوفة للمراجعة وتحتاج تعديل',
  paused_quota_resume_pending: '⏳ في انتظار تجديد الحصة',
  draft: '📝 مسودة قيد الكتابة',
  cancelled: '❌ ملغاة',
});

const FAILURE_REASON_AR = Object.freeze({
  WORKDAY_PROTECTED_BACKUP_UNVERIFIED: 'انقطاع مؤقت في المزوّد أثناء توثيق المخرج',
  PUBLIC_WORKDAY_TASK_UNVERIFIED: 'لم يكتمل توثيق إيصال المهمة وتحتاج إعادة',
  SANDBASE_HTTP_503: 'ضغط مؤقت على مزوّد النصوص (503)',
  DEEPSEEK_TEXT_POOL_UNAVAILABLE: 'انقطاع مؤقت في مزوّد النصوص',
});

function cleanText(raw, maxLen = 180) {
  const s = String(raw || '')
    .replace(/[\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen - 1).trim()}…` : s;
}

function humanEpisodeStatus(status) {
  const key = String(status || '').trim();
  return EPISODE_STATUS_AR[key] || '📌 قيد المتابعة';
}

function humanFailureNote(errorMsg) {
  const key = String(errorMsg || '').trim();
  if (!key) return 'تحتاج متابعة أو إعادة تنفيذ';
  return FAILURE_REASON_AR[key] || 'تعثّرت مؤقتاً وتحتاج متابعة';
}

function formatSlotChoice(labelAr, slot) {
  if (!slot || typeof slot !== 'object') return null;
  const topic = cleanText(slot.topic_ar, 140);
  if (!topic) return null;
  const why = cleanText(slot.why_chosen_ar, 200);
  return why
    ? `• ${labelAr}: «${topic}»\n  ← السبب ببساطة: ${why}`
    : `• ${labelAr}: «${topic}»`;
}

export function buildSimpleFounderDailySummaryAr({
  channelNameAr = 'مساحة طمأنينة',
  cairoDate = '',
  councilDecision = null,
  lessons = [],
  stats = {},
  episodes = [],
  tasks = [],
  employeeNames = {},
} = {}) {
  const nameAr = cleanText(channelNameAr, 60) || 'مساحة طمأنينة';
  const dateLabel = cleanText(cairoDate, 20) || 'اليوم';
  const out = [`📌 ملخص اليوم ببساطة — ${nameAr} (${dateLabel})`];

  // 1) Why did the team choose today's episodes?
  out.push('');
  out.push('1) 🎯 ليه الفريق اختار حلقات النهاردة؟');
  const d = councilDecision && typeof councilDecision === 'object' ? councilDecision : null;
  const primaryLine = formatSlotChoice('الحلقة الأساسية', d?.today_primary_slot);
  const secondaryLine = formatSlotChoice('الحلقة الثانوية', d?.today_secondary_slot);
  const summaryNote = cleanText(d?.meeting_summary_ar, 180);
  if (primaryLine || secondaryLine) {
    if (summaryNote) out.push(`• الرؤية العامة: ${summaryNote}`);
    if (primaryLine) out.push(primaryLine);
    if (secondaryLine) out.push(secondaryLine);
  } else {
    out.push('• لم ينعقد مجلس اليوم بعد — ستظهر أسباب اختيار الحلقات فور اكتمال مجلس الفجر (02:15 القاهرة).');
  }

  // 2) What did the team actually learn?
  out.push('');
  out.push('2) 🧠 إيه اللي الفريق اتعلّمه فعلياً؟');
  const cleanLessons = (Array.isArray(lessons) ? lessons : [])
    .map((item) => ({
      source: cleanText(item?.source, 40),
      text: cleanText(item?.text_ar || item?.lesson_ar || item?.observation_ar || item?.content_ar, 160),
    }))
    .filter((item) => item.text.length >= 8)
    .slice(0, 3);
  if (cleanLessons.length > 0) {
    for (const l of cleanLessons) {
      out.push(l.source ? `• (${l.source}): ${l.text}` : `• ${l.text}`);
    }
  } else {
    out.push('• لا توجد دروس جديدة موثّقة اليوم بعد — الفريق ينتظر نضج بيانات الحلقات الجديدة (24–72 ساعة) قبل استخلاص حكم.');
  }
  const statBits = [];
  if (Number.isFinite(Number(stats?.subscribers)) && Number(stats.subscribers) > 0) {
    statBits.push(`${Number(stats.subscribers)} مشترك`);
  }
  if (Number.isFinite(Number(stats?.avg_pct_viewed)) && Number(stats.avg_pct_viewed) > 0) {
    statBits.push(`متوسط الاحتفاظ ${Number(stats.avg_pct_viewed)}%`);
  }
  if (Number.isFinite(Number(stats?.synapse_count)) && Number(stats.synapse_count) > 0) {
    statBits.push(`${Number(stats.synapse_count)} خبرة محفوظة`);
  }
  if (Number.isFinite(Number(stats?.discoveries_count)) && Number(stats.discoveries_count) > 0) {
    statBits.push(`${Number(stats.discoveries_count)} اكتشافات`);
  }
  if (Number.isFinite(Number(stats?.memories_count)) && Number(stats.memories_count) > 0) {
    statBits.push(`${Number(stats.memories_count)} درس فردي`);
  }
  if (statBits.length > 0) {
    out.push(`• رصيد القناة والتعلّم: ${statBits.join(' · ')}.`);
  }

  // 3) Today's episodes in simple Arabic
  out.push('');
  out.push('3) 🎬 حلقات النهاردة — إيه اللي حصل فيها؟');
  const epList = Array.isArray(episodes) ? episodes.filter((e) => e && typeof e === 'object') : [];
  if (epList.length > 0) {
    for (const ep of epList.slice(0, 6)) {
      const title = cleanText(ep.title_ar, 95) || 'حلقة بدون عنوان';
      out.push(`• ${humanEpisodeStatus(ep.publish_status)}: «${title}»`);
    }
  } else {
    out.push('• لا توجد حلقات جديدة خلال آخر 24 ساعة حتى الآن.');
  }

  // 4) Team tasks — what was completed vs pending/failed
  out.push('');
  out.push('4) 📋 مهام الفريق النهاردة — إيه اللي تم وإيه اللي فاضل؟');
  const taskList = Array.isArray(tasks) ? tasks.filter((t) => t && typeof t === 'object') : [];
  if (taskList.length === 0) {
    out.push('• لم تُفتح مهام وردية جديدة خلال آخر 24 ساعة حتى الآن.');
  } else {
    const completed = taskList.filter((t) => t.status === 'COMPLETED');
    const pending = taskList.filter((t) => ['PENDING', 'RUNNING'].includes(t.status));
    const incomplete = taskList.filter((t) => !['COMPLETED', 'PENDING', 'RUNNING'].includes(t.status));
    const empLabel = (ownerId) => {
      const id = String(ownerId || '').trim();
      return employeeNames?.[id] ? employeeNames[id] : (id || 'موظف');
    };

    out.push(`• الملخص: تم إنجاز ${completed.length} من أصل ${taskList.length} مهمة بنجاح ✅${pending.length ? ` · ${pending.length} قيد التنفيذ ⏳` : ''}${incomplete.length ? ` · ${incomplete.length} محتاجين متابعة ⚠️` : ''}.`);
    if (completed.length > 0) {
      out.push('• أبرز اللي تم إنجازه:');
      for (const t of completed.slice(0, 6)) {
        const desc = cleanText(t.task_ar, 95) || 'مهمة وردية مكتملة';
        out.push(`  - ${empLabel(t.owner)}: ${desc}`);
      }
      if (completed.length > 6) {
        const moreNames = [...new Set(completed.slice(6).map((t) => empLabel(t.owner)))].join('، ');
        out.push(`  - وإنجازات إضافية مكتملة بواسطة: ${moreNames} (+${completed.length - 6} مهام).`);
      }
    }
    if (pending.length > 0) {
      out.push(`• قيد التنفيذ الآن (${pending.length}): ${pending.slice(0, 4).map((t) => `${empLabel(t.owner)} (${cleanText(t.task_ar, 55) || 'جاري العمل'})`).join(' · ')}`);
    }
    if (incomplete.length > 0) {
      out.push(`• اللي تعثّر أو محتاج متابعة (${incomplete.length}):`);
      for (const t of incomplete.slice(0, 4)) {
        const desc = cleanText(t.task_ar, 75) || 'مهمة غير مكتملة';
        out.push(`  - ${empLabel(t.owner)}: ${desc} (${humanFailureNote(t.error_msg)})`);
      }
    }
  }

  return out.join('\n').trim();
}
