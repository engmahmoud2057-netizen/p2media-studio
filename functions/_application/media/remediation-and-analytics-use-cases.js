/**
 * P2Media Clean Architecture — CTR Rescue, QA Remediation, Clipping & Analytics Learning Use Cases
 * ================================================================================================
 */

import { finishDraft } from '../../_short-closing.js';
import {
  CREATIVE_WRITER_MODELS,
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  ensureCreatorTables,
  extractJsonSafe,
  formatHelperPodBrief,
  loadAgentMemoryContext,
  recordAgentMemory,
  researchLiveTagsAndHashtags,
  runYppMonetizationAudit,
  uid,
} from '../../_creator-core.js';
import { recordEmployeeDecision, recordIndividualEmployeeMemory } from '../../_autonomous-company.js';
import { runEpisodeLifecycleIntelligenceHook } from '../../_omega-live-orchestrator.js';
import { deliverInstitutionalTelegramReport } from '../../_omega-telegram-executive.js';
import {
  truncateOnWordBoundary,
  sanitizeSpeakerSelfAttribution,
  hasPassingStudioAvQa,
  classifyAndBuildQaRejectionPayload,
} from '../../_domain/media/episode-pure-policies.js';
import {
  isProduction,
  productionChannelPaused,
  enforceTamaninaReligiousModestyGate,
} from './episode-metadata-and-guards.js';
import { ALLOWED_MOTION_REFS } from './creative-polish-use-cases.js';

export async function rescueSingleEpisodeCtr(env, row, { allowPaused = false, dryRun = false } = {}) {
  const now = cairoNow().iso;
  const targetChannelId = String(row.channel_id || '').trim();
  if (!targetChannelId) {
    return { ok: false, rejected: true, code: 'MISSING_CHANNEL_ID', execution_state: 'FAILED' };
  }
  const ch = await env?.DB?.prepare(
    'SELECT id, name, niche_ar, auto_pilot_enabled FROM creator_channels WHERE id = ?'
  ).bind(targetChannelId).first().catch(() => null);

  if (ch && Number(ch.auto_pilot_enabled) === 0 && !allowPaused) {
    return {
      ok: false,
      rejected: true,
      code: 'PAUSED_CHANNEL_MUTATION_BLOCKED',
      channel_id: targetChannelId,
      execution_state: 'FAILED',
      recommended_title_ar: row.title_ar,
      reason_ar: `القناة «${ch.name}» متوقفة حالياً (auto_pilot_enabled=0) — ممنوع تعديل عناوينها تلقائياً.`,
    };
  }

  const isZozo = targetChannelId === 'zozo_crew';
  const parsedScript = (() => {
    try { return JSON.parse(row.script_json || '{}'); } catch { return {}; }
  })();
  const dialoguePreview = (parsedScript.scenes || []).map((s) => `${s.character || 'الراوي'}: ${s.voiceover}`).join(' | ').slice(0, 320);

  let rescue = isZozo
    ? {
        recommended_title_ar: `${truncateOnWordBoundary(row.title_ar, 48)} 😱 (شوف النهاية!)`,
        alt_titles_ar: [
          `مستحيل اللي حصل في ${truncateOnWordBoundary(row.title_ar, 34)} 😂`,
          `كاميرا البيت فضحتهم كلهم في ثانية! 🐱🔥`,
        ],
        thumbnail_hook_ar: 'الخيانة في الآخر! 😱',
        reason_ar: 'فرضية رفع فضول العنوان الكوميدي (تحتاج اختباراً فعلياً على عينة انطباعات كافية).',
      }
    : {
        recommended_title_ar: row.title_ar,
        alt_titles_ar: [truncateOnWordBoundary(row.hook_ar || row.title_ar, 62)],
        thumbnail_hook_ar: truncateOnWordBoundary(row.title_ar, 26),
        reason_ar: `الحفاظ على هوية قناة «${ch?.name || targetChannelId}» ووقارها — لا تغيير دون مقترح متوافق مع دستور القناة.`,
      };

  if (env?.GEMINI_API_KEY) {
    const prompt = isZozo
      ? `أنت سلمى (AGT-03 محللة البيانات) وهاجر (AGT-07 حارسة YPP) لقناة «${ch?.name || 'عائلة زوزو'}» (${ch?.niche_ar || 'كوميديا قطط ناطقة'}).
تفاصيل الحلقة الفعلية:
- العنوان الحالي: «${row.title_ar}» (Thumbnail Impression CTR: ${row.ctr_percent || 'غير متوفر'}%)
- الهوك: «${row.hook_ar || ''}»
- ملخص حوار القطط داخل الحلقة: ${dialoguePreview || row.title_ar}

قواعد إلزامية:
1. اكتب عنوان يوتيوب كوميدي ${row.dialect === 'gulf' ? 'باللهجة الخليجية الخفيفة' : 'بالعامية المصرية الكوميدية'} يذكر شخصيات القناة (زوزو، سمبو، بندق، توتة) ويكشف الطرفة بدون حرق النهاية.
2. الحد الأقصى 65 حرفاً وصالح 100% لـ YPP بدون Clickbait كاذب.
أرجع JSON فقط: {"recommended_title_ar":"...","alt_titles_ar":["...","..."],"thumbnail_hook_ar":"2-4 كلمات","reason_ar":"سبب قصير كفرضية قابلة للاختبار"}`
      : `أنت سلمى (AGT-03 محللة البيانات) وهاجر (AGT-07 حارسة السياسات والضوابط) لقناة «${ch?.name || targetChannelId}» (${ch?.niche_ar || 'محتوى متخصص'}).
تفاصيل الحلقة الفعلية:
- العنوان الحالي: «${row.title_ar}»
- الهوك: «${row.hook_ar || ''}»
- ملخص نص الحلقة: ${dialoguePreview || row.title_ar}

قواعد صارمة وغير قابلة للتجاوز (Channel Identity Lock):
1. التزم 100% بهوية قناة «${ch?.name || targetChannelId}» ومجالها ووقارها الإنساني/الديني/التخصصي.
2. **ممنوع منعاً باتاً** ذكر أي شخصيات أو قطط أو أسماء قنوات أخرى (ممنوع زوزو/بندق/سمبو/توتة) وممنوع السخرية أو إيموجي الضحك أو الكوميديا المبتذلة!
3. اكتب عنواناً صادقاً دافئاً يثير فضولاً إنسانياً محترماً (حد أقصى 65 حرفاً) كفرضية تحتاج لاختبار حقيقي على الجمهور.
أرجع JSON فقط: {"recommended_title_ar":"...","alt_titles_ar":["...","..."],"thumbnail_hook_ar":"2-4 كلمات محترمة","reason_ar":"سبب قصير كفرضية قابلة للاختبار"}`;

    const g = await callGeminiCreator(env, prompt, { maxTokens: 1024, temperature: 0.55, jsonMode: true, channelId: targetChannelId });
    const p = extractJsonSafe(g?.text);
    if (p?.recommended_title_ar) rescue = p;
  }

  // Hard Post-LLM Cross-Channel Anti-Contamination Gate (NEVER write foreign DNA to D1!)
  const contaminationCheck = detectCrossChannelContamination(
    targetChannelId,
    `${rescue.recommended_title_ar || ''} ${rescue.thumbnail_hook_ar || ''} ${rescue.reason_ar || ''}`
  );
  if (contaminationCheck.contaminated) {
    return {
      ok: false,
      rejected: true,
      code: 'CONTAMINATED_TITLE_REJECTED',
      channel_id: targetChannelId,
      foreign_channel: contaminationCheck.foreign_channel,
      matched_markers: contaminationCheck.matched_markers,
      execution_state: 'FAILED',
      recommended_title_ar: row.title_ar,
      reason_ar: `تم رفض العنوان المقترح تلقائياً لاحتوائه على تلوث عابر للقنوات (${contaminationCheck.matched_markers.join('، ')}) — بقي العنوان الأصلي سليماً.`,
    };
  }

  if (dryRun || !rescue.recommended_title_ar || rescue.recommended_title_ar === row.title_ar) {
    return { ...rescue, ok: true, mutated: false, execution_state: dryRun ? 'PROPOSED' : 'VERIFIED' };
  }

  await env.DB.prepare('UPDATE creator_episodes SET title_ar = ?, ctr_rescue_count = ctr_rescue_count + 1, updated_at = ? WHERE id = ? AND channel_id = ?')
    .bind(rescue.recommended_title_ar, now, row.id, targetChannelId).run();
  await recordAgentMemory(env.DB, {
    channelId: targetChannelId,
    agentId: 'AGT-03',
    memoryType: 'ctr_title_hypothesis',
    titleAr: `فرضية تحسين عنوان (${row.id}) — قيد الاختبار`,
    lessonAr: `تعديل مقترح من «${String(row.title_ar || '').slice(0, 40)}» إلى «${rescue.recommended_title_ar}» — ${rescue.reason_ar || 'فرضية تحسين وضوح العنوان'} (غير مثبتة سببياً قبل اكتمال عينة انطباعات رسمية).`,
    importance: 5,
    sourceEpisodeId: row.id,
  });
  return { ...rescue, ok: true, mutated: true, execution_state: 'EXECUTED' };
}

export async function runAutonomousCtrSweep(env, { channelId = 'zozo_crew', thresholdCtr = 4.5, maxRescues = 2, limit = 1 } = {}) {
  const db = env?.DB;
  await ensureCreatorTables(db);
  const ch = await db.prepare('SELECT ctr_percent FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  const channelCtrLow = Number(ch?.ctr_percent ?? 0) < thresholdCtr;
  const rows = (await db.prepare(
    `SELECT * FROM creator_episodes
     WHERE channel_id = ? AND ctr_rescue_count < ? AND (ctr_percent < ? OR (? = 1 AND ctr_percent = 0))
     ORDER BY created_at DESC LIMIT ?`
  ).bind(channelId, maxRescues, thresholdCtr, channelCtrLow ? 1 : 0, Math.max(1, Math.min(3, limit))).all().catch(() => ({ results: [] }))).results || [];

  const rescued = await Promise.all(rows.map(async (row) => {
    const res = await rescueSingleEpisodeCtr(env, row);
    return { episode_id: row.id, old_title: row.title_ar, new_title: res.recommended_title_ar, reason: res.reason_ar };
  }));
  return { channel_id: channelId, threshold_ctr: thresholdCtr, rescued_count: rescued.length, rescued };
}

// AGT-11 (ليلى) + AGT-05 (يارا) + AGT-04 (نور) + AGT-08 (آدم): Closed-Loop Autonomous QA Remediation!
// Supports bounded QA-recheck-only (max 3, zero re-render) for technical QA failures, and bounded max-2
// substantive repair cycles with structured defect routing, revision checksums, rejected-artifact tracking,
// and zero-progress guard escalating cleanly to `qa_exhausted_escalated` so the queue never stalls.
export async function remediateBlockedEpisodes(env, { channelId = 'zozo_crew', episodeId = '', maxRemediations = 2, maxSubstantiveCycles = 2 } = {}) {
  const db = env?.DB;
  await ensureCreatorTables(db);
  const now = cairoNow().iso;
  const cycleCap = Math.max(1, Math.min(3, Number(maxSubstantiveCycles || 2)));

  const rows = episodeId
    ? ((await db.prepare('SELECT * FROM creator_episodes WHERE id = ? LIMIT 1').bind(episodeId).all().catch(() => ({ results: [] }))).results || [])
    : ((await db.prepare(
        `SELECT * FROM creator_episodes
         WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix'
         ORDER BY updated_at DESC LIMIT ?`
      ).bind(channelId, Math.max(1, Math.min(4, maxRemediations))).all().catch(() => ({ results: [] }))).results || []);

  const sha256Hex = async (text) => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text || '')));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  };

  const remediated = [];
  for (const row of rows) {
    const script = (() => { try { return JSON.parse(row.script_json || '{}'); } catch { return {}; } })();
    const qa = (() => { try { return JSON.parse(row.qa_report_json || '{}'); } catch { return {}; } })();
    if (qa.requires_format_review === true) continue; // Keep full artifact for editorial decision.
    const issues = Array.isArray(qa.issues) ? qa.issues : [];
    const issueBlob = `${issues.join(' | ')} ${qa.summary_ar || ''}`;
    const scenes = Array.isArray(script.scenes) ? script.scenes : [];
    const actionsTaken = [];
    const prevCount = Number(row.remediation_count || 0);
    const structured = classifyAndBuildQaRejectionPayload(qa, { artifactSha256: qa.artifact_sha256 || null });

    // (A) Technical QA failure -> NEVER re-render! Transition to `qa_recheck_pending` (max 3 bounded rechecks).
    if (structured.is_technical_qa_failure) {
      const recheckRetries = Number(qa?.qa_recheck?.retries || 0);
      if (recheckRetries >= 3) {
        const escalatedQa = {
          ...qa,
          structured_rejection: structured,
          escalation_reason: 'TECHNICAL_QA_RECHECK_EXHAUSTED_3',
          escalated_at: now,
        };
        await db.prepare(
          `UPDATE creator_episodes SET publish_status = 'qa_exhausted_escalated', qa_report_json = ?, updated_at = ? WHERE id = ?`
        ).bind(JSON.stringify(escalatedQa), now, row.id).run();
        remediated.push({
          episode_id: row.id,
          title_ar: row.title_ar,
          new_status: 'qa_exhausted_escalated',
          escalation_reason: 'TECHNICAL_QA_RECHECK_EXHAUSTED_3',
          re_render_triggered: false,
        });
        continue;
      }
      const nextQa = {
        ...qa,
        structured_rejection: structured,
        qa_recheck: {
          artifact_sha256: structured.artifact_sha256,
          artifact_pointer: qa?.artifact_pointer || null,
          retries: recheckRetries,
          max_retries: 3,
          queued_at: now,
        },
      };
      await db.prepare(
        `UPDATE creator_episodes SET publish_status = 'qa_recheck_pending', qa_report_json = ?, updated_at = ? WHERE id = ?`
      ).bind(JSON.stringify(nextQa), now, row.id).run();
      remediated.push({
        episode_id: row.id,
        title_ar: row.title_ar,
        defect_category: structured.defect_category,
        artifact_sha256: structured.artifact_sha256,
        new_status: 'qa_recheck_pending',
        re_render_triggered: false,
      });
      continue;
    }

    // (B) Zero-progress guard & max-2 substantive cycle cap -> escalate cleanly to `qa_exhausted_escalated`
    const prevHistory = Array.isArray(script.remediation_history) ? script.remediation_history : [];
    const lastFailedChecks = prevHistory.length ? prevHistory[prevHistory.length - 1]?.failed_checks : null;
    const needsClosingPrayer = issues.some((x) => /SHORT_CLOSING_REVIEW_REQUIRED/i.test(String(x || '')))
      || (structured.failed_checks || []).some((x) => /SHORT_CLOSING_REVIEW_REQUIRED/i.test(String(x || '')));
    if (needsClosingPrayer && script?.workday_provenance?.agt07_review?.reviewed_episode_sha256) {
      structured.unresolvable_policy = true;
    }
    const identicalRepeat = Boolean(
      Array.isArray(lastFailedChecks)
      && lastFailedChecks.length > 0
      && JSON.stringify(lastFailedChecks) === JSON.stringify(structured.failed_checks)
    );
    const shouldEscalate = Boolean(
      structured.unresolvable_policy
      || prevCount >= cycleCap
      || (prevCount >= 1 && identicalRepeat)
    );
    if (shouldEscalate) {
      const escReason = structured.unresolvable_policy
        ? 'UNRESOLVABLE_POLICY_COMPLIANCE'
        : (identicalRepeat ? 'ZERO_PROGRESS_IDENTICAL_FAILED_CHECKS' : `MAX_SUBSTANTIVE_CYCLES_EXHAUSTED_${cycleCap}`);
      const escalatedQa = {
        ...qa,
        structured_rejection: structured,
        escalation_reason: escReason,
        escalated_at: now,
      };
      await db.prepare(
        `UPDATE creator_episodes SET publish_status = 'qa_exhausted_escalated', qa_report_json = ?, updated_at = ? WHERE id = ?`
      ).bind(JSON.stringify(escalatedQa), now, row.id).run();
      if (isProduction(env)) {
        const { deliverInstitutionalTelegramReport } = await import('../../_omega-telegram-executive.js').catch(() => ({}));
        if (typeof deliverInstitutionalTelegramReport === 'function') {
          await deliverInstitutionalTelegramReport(env.DB, env, {
            channelId: row.channel_id || channelId,
            category: 'qa_exhausted_escalated',
            reportKey: `qa_exhausted:${row.id}:${escReason}`,
            titleAr: `تصعيد وأرشفة حلقة بعد استنفاد تصليح الجودة (${row.id})`,
            bodyAr: `تم إيقاف وأرشفة الحلقة «${row.title_ar || row.id}» بدون نشر (${escReason}). الفئة: ${structured.defect_category}. العيوب: ${(structured.failed_checks || []).join(', ')}.`,
            evidenceIds: [row.id, structured.artifact_sha256].filter(Boolean),
            priority: 'NORMAL',
            actorEmployeeId: 'AGT-11',
          }).catch(() => {});
        }
      }
      remediated.push({
        episode_id: row.id,
        title_ar: row.title_ar,
        defect_category: structured.defect_category,
        failed_checks: structured.failed_checks,
        escalation_reason: escReason,
        new_status: 'qa_exhausted_escalated',
        archived: true,
        published: false,
      });
      continue;
    }

    // Record rejected artifact hash so rejected artifacts are NEVER reused
    const rejectedArtifacts = Array.isArray(script.rejected_artifact_sha256s) ? [...script.rejected_artifact_sha256s] : [];
    if (structured.artifact_sha256 && !rejectedArtifacts.includes(structured.artifact_sha256)) {
      rejectedArtifacts.push(structured.artifact_sha256);
    }
    script.rejected_artifact_sha256s = rejectedArtifacts;

    // 1. Clean any speaker prefixes & mild profanity
    for (const sc of scenes) {
      const cleaned = String(sc.voiceover || '')
        .replace(/^\s*(?:زوزو|بندق|سمبو|توتة|توتا)\s*[:：]\s*/gi, '')
        .replace(/عيال الكلب|ابن الكلب|ولاد الكلب|يا كلب/gi, 'يا شلة')
        .trim();
      if (cleaned !== sc.voiceover) {
        sc.voiceover = cleaned;
        actionsTaken.push('إزالة بادئة اسم الشخصية أو لفظ غير مناسب من السكريبت');
      }
    }
    const selfAttrFix = sanitizeSpeakerSelfAttribution(scenes);
    if (selfAttrFix.fixes_count > 0) {
      script.scenes = selfAttrFix.scenes;
      actionsTaken.push(`إصلاح إسناد المتكلم الذاتي (${selfAttrFix.fixes_count} مشهد)`);
    }

    const newFormat = row.format || 'short';
    if (needsClosingPrayer && newFormat === 'short' && Array.isArray(script.scenes) && script.scenes.length) {
      if (finishDraft(script, 'short')) {
        actionsTaken.push('إضافة خاتمة الصلاة على النبي ﷺ المعتمدة للحلقة القصيرة عبر finishDraft');
      }
    }
    let updatedTitleAr = String(row.title_ar || '');

    // 2.5 Route structured defects cleanly for tamanina_space & general channels
    const isTamanina = (row.channel_id || channelId) === 'tamanina_space';
    if (isTamanina) {
      script.qa_repair_directives = {
        cycle: prevCount + 1,
        defect_category: structured.defect_category,
        owner_route: structured.owner_route,
        actionable_fix_instructions: structured.actionable_fix_instructions,
        failed_checks: structured.failed_checks,
        requires_agt11_signoff: structured.defect_category === 'policy_compliance',
        applied_at: now,
      };
      if (structured.defect_category === 'visual_render' || structured.defect_category === 'audio_timing') {
        script.studio_repair_applied = true;
        actionsTaken.push(`توجيه إصلاح استوديو (${structured.defect_category}): ${structured.actionable_fix_instructions.slice(0, 140)}`);
      } else if (structured.defect_category === 'script_editorial' || structured.defect_category === 'title_metadata') {
        const ownerAgent = structured.defect_category === 'title_metadata' ? 'AGT-08' : 'AGT-04';
        if (env?.SANDBASE_API_KEY) {
          const reworkPrompt = `أنت ${ownerAgent} في قناة مساحة طمأنينة. أصلح العيب المرفوض من AGT-11 فقط بدون تغيير الهوية الشرعية:
الفئة: ${structured.defect_category}
التعليمات: ${structured.actionable_fix_instructions}
العنوان الحالي: ${updatedTitleAr}
أرجع JSON فقط: {"title_ar": "...", "editorial_fix_note_ar": "..."}`;
          const gFix = await callGeminiCreator(env, reworkPrompt, {
            db, channelId: 'tamanina_space', employeeId: ownerAgent, capability: 'qa_substantive_remediation',
            temperature: 0.35, jsonMode: true, thinkingLevel: 'low', forbidGroq: true,
          }).catch(() => null);
          const pFix = extractJsonSafe(gFix?.text);
          if (structured.defect_category === 'title_metadata' && pFix?.title_ar && String(pFix.title_ar).trim().length >= 6) {
            updatedTitleAr = String(pFix.title_ar).trim().slice(0, 72);
          }
          actionsTaken.push(`إصلاح ${ownerAgent} (${gFix?.model || 'structured'}): ${pFix?.editorial_fix_note_ar || structured.actionable_fix_instructions.slice(0, 120)}`);
        } else {
          actionsTaken.push(`توجيه إصلاح تحريري إلى ${ownerAgent}: ${structured.actionable_fix_instructions.slice(0, 140)}`);
        }
      } else if (structured.defect_category === 'policy_compliance') {
        script.requires_agt11_signoff = true;
        actionsTaken.push(`إصلاح ضوابط شرعية إلزامي بتوقيع AGT-11: ${structured.actionable_fix_instructions.slice(0, 140)}`);
      }
    }

    // 3. Agent-Driven Directing Remediation for zozo_crew (preserving existing behavior!)
    const allowedEngines = new Set(['real_video_broll', 'cinematic_ai_scenes', 'hybrid_per_scene', 'podcast_lip_sync']);
    const allowedSources = new Set(['pixabay_video', 'ai_scene', 'podcast_studio']);
    let aiDirectedFix = isTamanina;

    if (!isTamanina && (env?.GEMINI_API_KEY || env?.SANDBASE_API_KEY)) {
      const remMemory = await loadAgentMemoryContext(db, { channelId: row.channel_id || channelId, limit: 8 });
      const remPrompt = `أنتِ «يارا» (AGT-05 المخرجة البصرية) مع «ليلى» (AGT-11 مراجعة الجودة) في P2Media لقناة «عائلة زوزو» المصرية.
${formatHelperPodBrief('qa_remediation')}
الحلقة دي اترفضت بعد الريندر وتقرير ليلى يقول:
- الدرجة: ${qa.score ?? 'غير معروف'}/100
- العيوب: ${issues.join(' | ') || 'جودة بصرية غير كافية'}
- عنوان الحلقة: «${row.title_ar}» | الفورمات الحالي: ${newFormat}
- الإخراج السابق: visual_engine=${script.visual_engine || 'auto'}, use_lip_sync=${Boolean(script.use_lip_sync)}, scene_theme=${script.scene_theme || 'custom'}
${remMemory.formatted_ar ? `\nذاكرة الفريق طويلة المدى:\n${remMemory.formatted_ar.slice(0, 800)}\n` : ''}
لكِ مطلق الحرية الإخراجية لتصليح الحلقة بالطريقة الأنسب لفكرتها (ممنوع قوالب ثابتة — اختاري بين real_video_broll أو cinematic_ai_scenes أو hybrid_per_scene أو podcast_lip_sync فقط لو القصة بودكاست فعلاً!).
أرجعي JSON فقط:
{
  "visual_engine": "real_video_broll | cinematic_ai_scenes | hybrid_per_scene | podcast_lip_sync",
  "use_lip_sync": false,
  "directing_style_ar": "أسلوب الإخراج الجديد المختار بحرية",
  "hud_badge_ar": "شارة مناسبة أو فارغ لسينما صافية",
  "motion_reference_style": "comedy_punch_zoom | handheld_vlog_sway | dramatic_court_tilt | news_breaking_push | cctv_night_scan | podcast_hard_cut",
  "scene_sources": ["pixabay_video|ai_scene|podcast_studio", "...", "...", "..."],
  "fix_summary_ar": "سبب اختيار يارا وليلى لأسلوب الإخراج الجديد"
}`;
      const g = await callGeminiCreator(env, remPrompt, { maxTokens: 3072, temperature: 0.55, jsonMode: true, thinkingLevel: 'medium' });
      const plan = extractJsonSafe(g?.text);
      if (plan && allowedEngines.has(String(plan.visual_engine || ''))) {
        script.visual_engine = plan.visual_engine;
        script.use_lip_sync = typeof plan.use_lip_sync === 'boolean' ? plan.use_lip_sync : (plan.visual_engine === 'podcast_lip_sync');
        if (typeof plan.directing_style_ar === 'string' && plan.directing_style_ar.trim()) {
          script.directing_style_ar = plan.directing_style_ar.trim();
        }
        if (typeof plan.hud_badge_ar === 'string') {
          script.hud_badge_ar = plan.hud_badge_ar.trim();
        }
        if (ALLOWED_MOTION_REFS.has(String(plan.motion_reference_style || ''))) {
          script.motion_reference_style = plan.motion_reference_style;
        }
        const sources = Array.isArray(plan.scene_sources) ? plan.scene_sources : [];
        for (let i = 0; i < scenes.length; i++) {
          const picked = allowedSources.has(String(sources[i] || ''))
            ? sources[i]
            : (script.visual_engine === 'real_video_broll' ? 'pixabay_video' : (script.visual_engine === 'podcast_lip_sync' ? 'podcast_studio' : 'ai_scene'));
          scenes[i].visual_source = picked;
          scenes[i].use_lip_sync = picked === 'podcast_studio' ? Boolean(script.use_lip_sync) : false;
        }
        actionsTaken.push(`قرار يارا وليلى الحر (${g?.model || 'gemini'}): ${plan.fix_summary_ar || `${script.visual_engine} (lip_sync=${script.use_lip_sync})`}`);
        aiDirectedFix = true;
      }
    }

    // Offline fallback ONLY when Gemini API is unavailable (e.g. local unit tests without API key)
    if (!aiDirectedFix) {
      const lipIssue = /فم|شفاه|رقمي|جمود|حواف|مركب|رمش|lip/i.test(issueBlob) || !issues.length;
      const isPodcast = /podcast/i.test(String(script.scene_theme || '')) || script.visual_engine === 'podcast_lip_sync';
      if (lipIssue) {
        if (!isPodcast) {
          script.visual_engine = 'real_video_broll';
          script.use_lip_sync = false;
          for (const sc of scenes) {
            sc.visual_source = 'pixabay_video';
            sc.use_lip_sync = false;
          }
          actionsTaken.push('إيقاف الشفايف 2D للحلقة غير البودكاست والتحويل إلى لقطات فيديو 4K حقيقية (real_video_broll)');
        } else {
          script.visual_engine = 'podcast_lip_sync';
          script.use_lip_sync = true;
          script.motion_reference_style = 'comedy_punch_zoom';
          for (const sc of scenes) {
            sc.visual_source = 'podcast_studio';
            sc.use_lip_sync = true;
          }
          actionsTaken.push('الحفاظ على كادر البودكاست مع ترقية حركة الكاميرا إلى comedy_punch_zoom');
        }
      }
    }

    const nextRevision = Math.max(Number(script.revision_number || 1), prevCount + 1) + 1;
    script.revision_number = nextRevision;
    script.remediation_history = [
      ...prevHistory,
      {
        attempt: prevCount + 1,
        revision_number: nextRevision,
        at: now,
        defect_category: structured.defect_category,
        failed_checks: structured.failed_checks,
        rejected_artifact_sha256: structured.artifact_sha256,
        laila_score_before: qa.score ?? null,
        laila_issues: issues,
        fixes_applied: actionsTaken,
      },
    ];
    script.revision_checksum = await sha256Hex(JSON.stringify({
      episode_id: row.id,
      revision_number: nextRevision,
      title_ar: updatedTitleAr,
      scenes: script.scenes,
      qa_repair_directives: script.qa_repair_directives || null,
    }));
    const updatedQa = {
      ...qa,
      structured_rejection: structured,
    };

    await db.prepare(
      `UPDATE creator_episodes
       SET title_ar = ?, format = ?, script_json = ?, qa_report_json = ?, remediation_count = COALESCE(remediation_count, 0) + 1,
           publish_status = 'remediated_ready_to_rerender', updated_at = ?
       WHERE id = ?`
    ).bind(updatedTitleAr, newFormat, JSON.stringify(script), JSON.stringify(updatedQa), now, row.id).run();

    remediated.push({
      episode_id: row.id,
      title_ar: updatedTitleAr,
      attempt: prevCount + 1,
      revision_number: nextRevision,
      revision_checksum: script.revision_checksum,
      defect_category: structured.defect_category,
      failed_checks: structured.failed_checks,
      old_format: row.format,
      new_format: newFormat,
      new_visual_engine: script.visual_engine,
      new_use_lip_sync: script.use_lip_sync,
      laila_score_before: qa.score ?? null,
      fixes_applied: actionsTaken,
      new_status: 'remediated_ready_to_rerender',
    });
  }

  return { channel_id: channelId, remediated_count: remediated.length, remediated };
}

/**
 * Heartbeat-invoked Closed-Loop QA Auto-Remediation Sweep ($0.00):
 *  1) `qa_recheck_pending` (technical QA failure): keeps rendered artifact (NO re-render),
 *     dispatches QA-recheck-only up to max 3 bounded retries once Gemini Vision cooldown clears,
 *     or transitions cleanly to `qa_exhausted_escalated` at 3 retries.
 *  2) `qa_blocked_needs_fix` (substantive QA rejection): runs `remediateBlockedEpisodes`
 *     (max 2 bounded cycles + zero-progress guard -> `qa_exhausted_escalated`).
 */
/**
 * Senior Self-Healing Revival for Purely Technical QA Escalations ($0.00, Zero Re-Render):
 * Revives episodes stranded in `qa_exhausted_escalated` ONLY because of transient external
 * QA provider outages (e.g. Gemini 503/429 during `TECHNICAL_QA_RECHECK_EXHAUSTED_*`),
 * never substantive visual/religious/policy rejections. Reuses the verified rendered MP4
 * artifact pointer and enforces a hard cap of `maxTechnicalRevivalsPerEpisode` (default 2)
 * plus a >=60m cooldown window & live Gemini provider health check.
 */
export async function reviveTechnicalQaExhaustedEpisodes(env, {
  channelId = 'tamanina_space',
  maxRevivals = 2,
  minEscalationAgeMinutes = 60,
  maxTechnicalRevivalsPerEpisode = 2,
} = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, channel_id: channelId, revived_count: 0, revived: [] };
  await ensureCreatorTables(db);
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  // Do not revive while Gemini / Vision QA provider is actively in cooldown
  let geminiInCooldown = false;
  try {
    const cdRow = await db.prepare(
      `SELECT provider, cooldown_until FROM omega_provider_health
        WHERE provider IN ('gemini', 'gemini_vision_qa', 'gemini_free')
          AND cooldown_until IS NOT NULL AND cooldown_until > ?
        LIMIT 1`
    ).bind(now).first();
    if (cdRow?.cooldown_until) geminiInCooldown = true;
  } catch {
    geminiInCooldown = false;
  }
  if (geminiInCooldown) {
    return { ok: true, channel_id: channelId, revived_count: 0, skipped_reason: 'GEMINI_PROVIDER_COOLDOWN_ACTIVE', revived: [] };
  }

  const escRows = (await db.prepare(
    `SELECT id, title_ar, qa_report_json, remediation_count, created_at, updated_at
       FROM creator_episodes
      WHERE channel_id = ? AND publish_status = 'qa_exhausted_escalated'
        AND NULLIF(TRIM(youtube_video_id), '') IS NULL
        AND COALESCE(remediation_count, 0) = 0
        AND created_at >= datetime('now', '-48 hours')
      ORDER BY updated_at ASC LIMIT ?`
  ).bind(channelId, Math.max(1, Math.min(4, Number(maxRevivals || 2)))).all().catch(() => ({ results: [] }))).results || [];

  const revived = [];
  for (const row of escRows) {
    const qa = (() => { try { return JSON.parse(row.qa_report_json || '{}'); } catch { return {}; } })();
    const escReason = String(qa?.escalation_reason || '').trim();
    if (!escReason.startsWith('TECHNICAL_QA_RECHECK_EXHAUSTED')) continue;

    const isTechKind = qa?.qa_failure_kind === 'technical_provider_unavailable'
      || qa?.is_technical_qa_failure === true
      || String(qa?.verdict || '').toUpperCase() === 'QA_UNVERIFIED';
    if (!isTechKind) continue;
    if (qa?.unresolvable_policy === true || qa?.defect_category === 'policy_compliance') continue;

    const prevRevivals = Number(qa?.technical_revivals || 0);
    if (prevRevivals >= Math.max(1, Number(maxTechnicalRevivalsPerEpisode || 2))) continue;

    const hasArtifact = Boolean(
      qa?.qa_recheck?.artifact_pointer
      || qa?.artifact_pointer
      || qa?.qa_recheck?.artifact_sha256
      || qa?.artifact_sha256
    );
    if (!hasArtifact) continue;

    const escTs = Date.parse(String(qa?.escalated_at || row.updated_at || ''));
    const ageMin = Number.isFinite(escTs) ? ((nowMs - escTs) / 60000) : 0;
    if (ageMin < Math.max(0, Number(minEscalationAgeMinutes ?? 60))) continue;

    const nextQa = {
      ...qa,
      previous_escalation_reason: escReason,
      escalation_reason: null,
      technical_revivals: prevRevivals + 1,
      last_technical_revival_at: now,
      qa_recheck: {
        ...(qa?.qa_recheck || {}),
        artifact_sha256: qa?.qa_recheck?.artifact_sha256 || qa?.artifact_sha256 || null,
        artifact_pointer: qa?.qa_recheck?.artifact_pointer || qa?.artifact_pointer || null,
        retries: 0,
        max_retries: 3,
        last_dispatched_at: null,
        revived_from_technical_exhaustion: true,
      },
    };
    const upd = await db.prepare(
      `UPDATE creator_episodes
          SET publish_status = 'qa_recheck_pending', qa_report_json = ?, updated_at = ?
        WHERE id = ? AND publish_status = 'qa_exhausted_escalated'`
    ).bind(JSON.stringify(nextQa), now, row.id).run().catch(() => null);
    if (upd?.success && Number(upd?.meta?.changes || 0) === 1) {
      revived.push({
        episode_id: row.id,
        title_ar: row.title_ar,
        revival_cycle: prevRevivals + 1,
        reused_artifact_sha256: nextQa.qa_recheck.artifact_sha256,
      });
    }
  }

  return { ok: true, channel_id: channelId, revived_count: revived.length, revived };
}

export async function runQaAutoRemediationSweep(env, {
  channelId = 'tamanina_space',
  fetchImpl = fetch,
  maxRechecks = 2,
  maxSubstantive = 2,
  respectBackoff = null,
} = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, rechecks_dispatched: 0, rechecks_escalated: 0, technical_revivals: 0, substantive: null };
  await ensureCreatorTables(db);
  const now = new Date().toISOString();
  const isProdEnv = String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production';
  const applyBackoff = respectBackoff !== null ? Boolean(respectBackoff) : isProdEnv;

  // Step 0: Self-heal any purely technical QA exhaustion (>60m old, 0 substantive defects, healthy Gemini)
  const revivalRes = await reviveTechnicalQaExhaustedEpisodes(env, {
    channelId,
    maxRevivals: maxRechecks,
  }).catch(() => ({ ok: false, revived_count: 0, revived: [] }));

  const recheckRows = (await db.prepare(
    `SELECT id, title_ar, qa_report_json, updated_at
       FROM creator_episodes
      WHERE channel_id = ? AND publish_status = 'qa_recheck_pending'
        AND NULLIF(TRIM(youtube_video_id), '') IS NULL
      ORDER BY updated_at ASC LIMIT ?`
  ).bind(channelId, Math.max(1, Math.min(4, Number(maxRechecks || 2)))).all().catch(() => ({ results: [] }))).results || [];

  let rechecksDispatched = 0;
  let rechecksEscalated = 0;
  const recheckDetails = [];
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();

  for (const row of recheckRows) {
    const qa = (() => { try { return JSON.parse(row.qa_report_json || '{}'); } catch { return {}; } })();
    const recheck = qa?.qa_recheck || {};
    const retries = Number(recheck.retries || 0);
    const maxRetries = Math.min(3, Math.max(1, Number(recheck.max_retries || 3)));
    const lastDispMs = recheck.last_dispatched_at ? Date.parse(String(recheck.last_dispatched_at)) : NaN;
    const minsSinceLastDispatch = Number.isFinite(lastDispMs) ? ((Date.now() - lastDispMs) / 60000) : Infinity;

    if (retries >= maxRetries) {
      // In production, give the final retry run at least 20 minutes to finish on GitHub Actions before declaring exhaustion
      if (applyBackoff && Number.isFinite(lastDispMs) && minsSinceLastDispatch < 20) {
        recheckDetails.push({ episode_id: row.id, action: 'WAITING_FINAL_RETRY_COMPLETION', retries });
        continue;
      }
      const escQa = {
        ...qa,
        escalation_reason: `TECHNICAL_QA_RECHECK_EXHAUSTED_${maxRetries}`,
        escalated_at: now,
      };
      await db.prepare(
        `UPDATE creator_episodes SET publish_status = 'qa_exhausted_escalated', qa_report_json = ?, updated_at = ?
          WHERE id = ? AND publish_status = 'qa_recheck_pending'`
      ).bind(JSON.stringify(escQa), now, row.id).run().catch(() => {});
      rechecksEscalated += 1;
      recheckDetails.push({ episode_id: row.id, action: 'ESCALATED_QA_EXHAUSTED', retries });
      continue;
    }

    // Production progressive backoff (15m -> 30m -> 60m) so one 45m provider outage never burns all 3 retries!
    if (applyBackoff && retries > 0 && Number.isFinite(lastDispMs)) {
      const cooldownMin = retries === 1 ? 15 : (retries === 2 ? 30 : 60);
      if (minsSinceLastDispatch < cooldownMin) {
        recheckDetails.push({
          episode_id: row.id,
          action: 'DEFERRED_TECHNICAL_BACKOFF',
          retries,
          cooldown_minutes: cooldownMin,
        });
        continue;
      }
    }

    // Increment bounded retry count & dispatch QA-recheck-only (zero re-render!) if GitHub dispatch token is present
    const nextQa = {
      ...qa,
      qa_recheck: {
        ...recheck,
        artifact_sha256: recheck.artifact_sha256 || qa.artifact_sha256 || null,
        artifact_pointer: recheck.artifact_pointer || qa.artifact_pointer || null,
        retries: retries + 1,
        max_retries: maxRetries,
        last_dispatched_at: now,
      },
    };
    let dispatched = false;
    let skipActiveRun = false;
    if (ghToken && isProdEnv) {
      // Fail-closed active GitHub run check so heartbeats never stack overlapping QA_RECHECK_ONLY runs.
      try {
        const runsResp = await fetchImpl(
          'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/runs?per_page=5',
          {
            headers: {
              Authorization: `Bearer ${ghToken}`,
              Accept: 'application/vnd.github+json',
              'User-Agent': 'P2Media-QA-Recheck-Heartbeat/1.0',
            },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (runsResp?.ok) {
          const runsData = await runsResp.json().catch(() => null);
          const activeRun = (runsData?.workflow_runs || []).find((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r?.status));
          if (activeRun) skipActiveRun = true;
        }
      } catch {
        skipActiveRun = false;
      }
    }
    if (ghToken && !skipActiveRun) {
      let publishOnRecheck = 'false';
      if (isProdEnv) {
        const liveRow = await db.prepare(
          `SELECT 1 AS live FROM creator_channels c
             JOIN omega_activation_state a ON a.id='global'
             JOIN omega_control_state o ON o.id='global'
            WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
              AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1`
        ).bind(channelId).first().catch(() => null);
        if (liveRow?.live) publishOnRecheck = 'true';
      }
      try {
        const resp = await fetchImpl(
          'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/dispatches',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ghToken}`,
              Accept: 'application/vnd.github+json',
              'Content-Type': 'application/json',
              'User-Agent': 'P2Media-QA-Recheck-Heartbeat/1.0',
            },
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
              ref: 'main',
              inputs: {
                channel_id: channelId,
                episode_id: row.id,
                publish_youtube: publishOnRecheck,
                qa_recheck_only: 'true',
              },
            }),
          },
        );
        dispatched = resp?.status === 204 || resp?.ok === true;
      } catch {
        dispatched = false;
      }
    }
    if (dispatched) {
      await db.prepare(
        `UPDATE creator_episodes SET qa_report_json = ?, updated_at = ? WHERE id = ? AND publish_status = 'qa_recheck_pending'`
      ).bind(JSON.stringify(nextQa), now, row.id).run().catch(() => {});
      rechecksDispatched += 1;
      recheckDetails.push({ episode_id: row.id, action: 'DISPATCHED_QA_RECHECK_ONLY', retry: retries + 1, artifact_sha256: nextQa.qa_recheck.artifact_sha256 });
    } else {
      recheckDetails.push({ episode_id: row.id, action: 'DEFERRED_PENDING_DISPATCH', retries });
    }
  }

  const substantive = Number(maxSubstantive) > 0
    ? await remediateBlockedEpisodes(env, {
        channelId,
        maxRemediations: maxSubstantive,
        maxSubstantiveCycles: 2,
      }).catch((err) => ({ ok: false, remediated_count: 0, error: String(err?.message || err).slice(0, 140) }))
    : { ok: true, channel_id: channelId, remediated_count: 0, remediated: [] };

  return {
    ok: true,
    channel_id: channelId,
    technical_revivals: revivalRes.revived_count || 0,
    technical_revival_details: revivalRes.revived || [],
    rechecks_checked: recheckRows.length,
    rechecks_dispatched: rechecksDispatched,
    rechecks_escalated: rechecksEscalated,
    recheck_details: recheckDetails,
    substantive_remediation: substantive,
  };
}

// Long-Form Podcast -> Auto-Clip up to 3 Viral 9:16 Shorts (inspired by darkzOGx/youtube-automation-agent)
export async function clipLongEpisodeToShorts(env, { channelId = 'zozo_crew', episodeId = '', maxClips = 3 } = {}) {
  const db = env?.DB;
  if (!db) throw new Error('DB required');
  await ensureCreatorTables(db);
  const cairo = cairoNow();

  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!chRow) throw new Error(`Channel ${channelId} not found`);

  const longRow = episodeId
    ? await db.prepare('SELECT * FROM creator_episodes WHERE id = ? LIMIT 1').bind(episodeId).first()
    : await db.prepare(
        `SELECT * FROM creator_episodes WHERE channel_id = ? AND format = 'long' ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId).first();
  if (!longRow) return { channel_id: channelId, source_episode_id: episodeId || null, clipped_count: 0, shorts: [] };
  if (String(longRow.publish_status || '') === 'quota_wait_retry') {
    return {
      channel_id: channelId,
      source_episode_id: longRow.id,
      clipped_count: 0,
      skipped_reason: 'source_episode_quota_wait_retry',
      shorts: [],
    };
  }

  const longScript = JSON.parse(longRow.script_json || '{}');
  const scenes = Array.isArray(longScript.scenes) ? longScript.scenes : [];
  if (scenes.length < 3) return { channel_id: channelId, source_episode_id: longRow.id, clipped_count: 0, shorts: [] };

  const isZozoChannel = channelId === 'zozo_crew';
  const clipCount = Math.max(1, Math.min(3, Number(maxClips) || (isZozoChannel ? 3 : 1)));
  const windows = [];
  for (let c = 0; c < clipCount; c++) {
    const startIdx = Math.min(Math.max(0, scenes.length - 3), c * Math.max(1, Math.floor((scenes.length - 2) / clipCount)));
    const slice = scenes.slice(startIdx, startIdx + (isZozoChannel ? 3 : 2)).map((s) => (
      isZozoChannel
        ? { ...s, use_lip_sync: true }
        : {
            ...s,
            use_lip_sync: false,
            visual_source: s.visual_source || 'athar_cinema',
            custom_engine_id: s.custom_engine_id || 'athar_cinema',
            sub_shots: Array.isArray(s.sub_shots) ? s.sub_shots.slice(0, 2) : undefined,
          }
    ));
    if (slice.length >= 2) windows.push({ clip_no: c + 1, startIdx, slice });
  }

  const createdShorts = [];
  for (const win of windows) {
    const firstLine = String(win.slice[0]?.voiceover || '').trim();
    const shortTitle = isZozoChannel
      ? `${truncateOnWordBoundary(longRow.title_ar, 44)} (مقطع ${win.clip_no}) 🎙️😹`
      : `${truncateOnWordBoundary(longRow.title_ar, 52)} — القصة التي لم تسمعها`;
    const longWatchLink = longRow.youtube_video_id ? `\n🎬 الحلقة الوثائقية الكاملة هنا: https://youtu.be/${longRow.youtube_video_id}` : '';
    const shortScript = isZozoChannel
      ? {
          ...longScript,
          directing_style_ar: `مقطع فيروسي سريع من بودكاست «${longRow.title_ar}»`,
          visual_engine: longScript.visual_engine === 'podcast_lip_sync' ? 'podcast_lip_sync' : 'cinematic_ai_scenes',
          use_lip_sync: true,
          clipped_from_episode_id: longRow.id,
          scenes: win.slice,
        }
      : {
          ...longScript,
          production_engine: 'engine_athar_cinema',
          visual_engine: 'engine_athar_cinema',
          directing_style_ar: `شورت ترويجي سينمائي 9:16 بمحرك أثر يفتح الفضول للحلقة الوثائقية «${longRow.title_ar}»`,
          use_lip_sync: false,
          requires_gpu: false,
          music_allowed: false,
          illustrations_allowed: false,
          clipped_from_episode_id: longRow.id,
          pinned_comment_ar: `إيه رأيك في البداية دي؟${longWatchLink} وصلِّ على النبي ﷺ 🤍`,
          scenes: win.slice,
        };
    const seo = await researchLiveTagsAndHashtags(env, {
      topicAr: longRow.title_ar,
      titleAr: shortTitle,
      directingStyleAr: shortScript.directing_style_ar,
      channel: chRow,
      dialect: 'egyptian',
      format: 'short',
      skipAiSeo: true,
    });
    finishDraft(shortScript, 'short');
    const shortDesc = `${shortTitle}${longWatchLink}\n\n${seo.youtube_hashtags.join(' ')}`;
    const ypp = runYppMonetizationAudit({
      channel: chRow,
      episode: { title_ar: shortTitle, hook_ar: firstLine, description_ar: shortDesc, format: 'short', seo, script: shortScript },
      recentTitles: [],
    });
    const shortId = uid('EP');
    const pubStatus = ypp.can_auto_publish ? 'ypp_approved_ready_to_render' : 'needs_ypp_fix';
    if (isZozoChannel) {
      await db.prepare(
        `INSERT INTO creator_episodes (
          id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
          script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'egyptian', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        shortId, channelId, longRow.meeting_id || '', shortTitle, firstLine,
        shortDesc,
        JSON.stringify(shortScript), JSON.stringify(seo), ypp.score, ypp.verdict,
        JSON.stringify(ypp), pubStatus, cairo.iso, cairo.iso
      ).run();
    } else {
      await db.prepare(
        `INSERT INTO creator_episodes (
          id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
          script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
          created_at, updated_at
        ) VALUES (?, ?, ?, 'short', 'egyptian', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        shortId, channelId, longRow.meeting_id || '', shortTitle, firstLine,
        shortDesc,
        JSON.stringify(shortScript), JSON.stringify(seo), ypp.score, ypp.verdict,
        JSON.stringify(ypp), pubStatus, cairo.iso, cairo.iso
      ).run();
    }
    createdShorts.push({ id: shortId, title_ar: shortTitle, scenes_count: win.slice.length, ypp_score: ypp.score, publish_status: pubStatus });
  }

  await recordAgentMemory(db, {
    channelId,
    agentId: 'AGT-09',
    memoryType: 'winning_pattern',
    titleAr: `قص بودكاست ${longRow.id} إلى ${createdShorts.length} Shorts`,
    lessonAr: `تم تحويل الحلقة الطويلة «${longRow.title_ar}» تلقائياً إلى ${createdShorts.length} Shorts لمضاعفة المشتركين وساعات المشاهدة معاً.`,
    importance: 7,
    sourceEpisodeId: longRow.id,
  });

  return { channel_id: channelId, source_episode_id: longRow.id, clipped_count: createdShorts.length, shorts: createdShorts };
}

// 24h & 7-Day YouTube Analytics Retention Learning Loop (inspired by darkzOGx/youtube-automation-agent)
export async function learnFromEpisodeAnalytics(env, {
  channelId = 'zozo_crew',
  episodeId = '',
  windowLabel = '24h',
  views = 0,
  ctrPercent = 0,
  avgPctViewed = 0,
  dropOffSceneIdx = 0,
  topCommentAr = '',
} = {}) {
  // This compatibility function accepts numeric claims from its caller. In
  // production it cannot certify their source or promote them into memory.
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    return { ok: false, status: 'ANALYTICS_SOURCE_EVIDENCE_REQUIRED',
      channel_id: channelId, episode_id: episodeId || null, memory_saved: false };
  }
  const db = env?.DB;
  if (!db) throw new Error('DB required');
  await ensureCreatorTables(db);
  const cairo = cairoNow();

  const epRow = episodeId
    ? await db.prepare('SELECT * FROM creator_episodes WHERE id = ? LIMIT 1').bind(episodeId).first().catch(() => null)
    : null;
  const title = epRow?.title_ar || episodeId || 'حلقة القناة';
  const sc = (() => { try { return JSON.parse(epRow?.script_json || '{}'); } catch { return {}; } })();
  const dropScene = dropOffSceneIdx >= 1 && Array.isArray(sc.scenes) ? sc.scenes[dropOffSceneIdx - 1] : null;

  const isWinner = Number(ctrPercent) >= 5.0 && Number(avgPctViewed) >= 75;
  const memoryType = isWinner ? 'winning_pattern' : 'analytics_lesson';
  const importance = isWinner ? 9 : 8;

  const diagnosisParts = [];
  if (Number(ctrPercent) < 3.5) {
    diagnosisParts.push(`CTR منخفض (${ctrPercent}%) -> العنوان والصورة المصغرة محتاجين صدمة وفضول مصري أقوى.`);
  } else if (Number(ctrPercent) >= 5.5) {
    diagnosisParts.push(`CTR قوي (${ctrPercent}%) -> كرروا نفس نمط العنوان الفضولي ده!`);
  }
  if (Number(avgPctViewed) < 60 && dropOffSceneIdx >= 1) {
    diagnosisParts.push(`تسرب جمهور عند المشهد #${dropOffSceneIdx}${dropScene ? ` (${dropScene.character}: «${String(dropScene.voiceover || '').slice(0, 40)}»)` : ''} -> سرّعوا المقاطعة والإفيه في المشهد ده!`);
  } else if (Number(avgPctViewed) >= 75) {
    diagnosisParts.push(`احتفاظ ممتاز (${avgPctViewed}%) بأسلوب «${sc.directing_style_ar || sc.visual_engine || 'السيت كوم'}» -> اعتمدوه كنموذج ناجح.`);
  }
  if (topCommentAr) {
    diagnosisParts.push(`طلب الجمهور الأعلى في التعليقات: «${String(topCommentAr).slice(0, 110)}».`);
  }
  const lessonAr = `[فحص ${windowLabel} | ${views} مشاهدة | CTR ${ctrPercent}% | احتفاظ ${avgPctViewed}%] ${diagnosisParts.join(' ')}`;

  const savedMem = await recordAgentMemory(db, {
    channelId,
    agentId: 'AGT-03',
    memoryType,
    titleAr: `تحليل ${windowLabel}: ${String(title).slice(0, 52)}`,
    lessonAr,
    importance,
    sourceEpisodeId: episodeId || '',
  });
  await recordIndividualEmployeeMemory(db, {
    channelId,
    employeeId: 'AGT-03',
    lessonAr,
    evidenceSource: `${episodeId || 'channel'}:${windowLabel}`,
  }).catch(() => {});

  // Update channel's rolling CTR/AVP snapshot so the next council meeting reacts immediately!
  if (Number(ctrPercent) > 0 || Number(avgPctViewed) > 0) {
    await db.prepare(
      `UPDATE creator_channels SET ctr_percent = CASE WHEN ? > 0 THEN ? ELSE ctr_percent END,
       avg_pct_viewed = CASE WHEN ? > 0 THEN ? ELSE avg_pct_viewed END, updated_at = ? WHERE id = ?`
    ).bind(Number(ctrPercent), Number(ctrPercent), Number(avgPctViewed), Number(avgPctViewed), cairo.iso, channelId).run().catch(() => {});
  }

  await runEpisodeLifecycleIntelligenceHook(db, env, {
    stage: 'post_analytics_learning',
    channelId,
    episodeId: episodeId || null,
    officialAnalytics: (Number(views) > 0 || Number(ctrPercent) > 0 || Number(avgPctViewed) > 0)
      ? { views: Number(views || 0), ctr_percent: Number(ctrPercent || 0), avg_pct_viewed: Number(avgPctViewed || 0) }
      : null,
  }).catch(() => {});

  return {
    ok: true,
    channel_id: channelId,
    episode_id: episodeId || null,
    window: windowLabel,
    verdict: isWinner ? 'WINNING_PATTERN_LOCKED' : 'RETENTION_FIX_LEARNED',
    memory_saved: savedMem,
    lesson_ar: lessonAr,
  };
}

/**
 * Controlled Production Beta Workday-to-Studio Release Bridge ($0.00, Zero Bypass, Idempotent):
 * Releases Studio episodes (`ypp_approved_ready_to_render`) ONLY when:
 *   1) `P2MEDIA_RUNTIME_ENV === 'production'` and `channelId === 'tamanina_space'` (`auto_pilot_enabled === 1`, `zozo_crew` blocked),
 *   2) `getOmegaActivationState(db, env).operating_mode === 'LIVE_ADAPTIVE'` (`kill_switch_active === false`),
 *   3) A verified `founder_live_workday` row in `omega_idempotency_keys` (`status IN ('COMPLETED', 'PARTIAL')`)
 *      exists with a $0.00 CEO Council receipt AND >= 1 COMPLETED specialist `omega_tasks` deliverable with a $0.00 receipt.
 *   4) Idempotently claimed per `(channelId, workdayDate, slot)` in `omega_idempotency_keys` so repeated calls
 *      make 0 duplicate LLM requests and create 0 duplicate episodes.
 */
