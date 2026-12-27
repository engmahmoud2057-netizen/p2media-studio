// The model chooses the work. A specialist's prose can never attest a studio action.
const owners={AUDIO_MASTER:'AGT-06',VIDEO_RENDER:'AGT-05',AV_QA:'AGT-11',PUBLICATION:'AGT-09',FINAL_REVIEW:'AGT-01'};
export const deliveryInstructions='Classify every assignment and follow-up with deliverable TEXT, AUDIO_MASTER (AGT-06), VIDEO_RENDER (AGT-05), AV_QA (AGT-11), FINAL_REVIEW (AGT-01) or PUBLICATION (AGT-09). AGT-08 researches SEO only. Use slot primary or secondary when working on a specific episode. Plans, scripts and metadata are TEXT. Studio work requires actual files and receipts. Do not claim delivery based on text. Use day_decision HOLD_DAY only for a full-day pause.';

export function routeAssignment(item) {
  const task=String(item.task_ar||'').normalize('NFKC').replace(/[\u064b-\u065f\u0640]/g,'').replace(/\s+/g,' ').trim();
  // Strip explicit negation clauses (e.g., "بدون أي إنتاج فيديو", "لا يشمل مونتاج", "without video render")
  // BEFORE classifying studio deliverables so text-only research/script tasks are NEVER hijacked to WAITING_FOR_STUDIO!
  const positiveTask=task
    .replace(/(?:بدون|دون|بلا|غير\s+مطلوب|لا\s+يوجد|عدم|ممنوع|لا\s+تنتج|لا\s+ينتج|لا\s+يشمل|مع\s+تأجيل)\s+(?:أي\s+|اي\s+)?(?:إنتاج|انتاج|تصدير|تسليم|رفع|رندر|تصيير|تسجيل|مونتاج|تنفيذ|ملف(?:ات)?)\s+(?:ال)?(?:فيديو|صوت|دبلجة|دوبلاج|مونتاج|ماستر|نهائي)/giu,' ')
    .replace(/\b(?:without|no|not|never|excluding)\s+(?:any\s+)?(?:video|audio|media)\s+(?:render(?:ing)?|production|export|upload|file|recording|master)\b/gi,' ')
    .replace(/\s+/g,' ').trim();
  const explicitTextOnly=/(?:\(\s*نص\s+فقط\b|نص\s+فقط\s*[،,.)]|توثيق\s+نصي|خامة\s+سكربت|\btext\s+only\b)/iu.test(task);
  const file=/(?:ينتج|تنتج|يسجل|تسجل|يرفع|ترفع|تسجيل|تسليم|انتاج|إنتاج|تنفيذ|رفع|تصدير|إنشاء|انشاء|تحضير|إخراج|اعمل|أنشئ|جهز|سجل|ارفع|render|upload|deliver|record|produce|export|generate)/i;
  const audio=/تسجيل الدبلجة|الماستر الصوتي|ملف (?:ال)?صوت|ملف (?:ال)?(?:دبلجة|دوبلاج)|التعليق الصوتي|المسار الصوتي|الدوبلاج|audio (?:file|master|track)|voice.?over|\b(?:wav|flac|mp3)\b/i;
  const video=/ملف (?:ال)?مونتاج|(?:الفيديو|فيديو|المونتاج) النهائي|(?:إنتاج|تصدير|تسليم|رفع) (?:ال)?فيديو|رندر|تصيير|ملف (?:ال)?فيديو|video (?:file|render)|\b(?:mp4|mov)\b/i;
  let kind=Object.hasOwn(owners,item.deliverable)?item.deliverable:'TEXT';
  // Compatibility with old assignments and mislabeled TEXT. Never infer that
  // a brief, upload package, research task, or negated text-only brief is itself a studio render.
  if (!item.review && !explicitTextOnly && !/^(?:كتابة|اقتراح|خطة|صياغة|تصور|إعداد خطة|تحضير حزمة النشر|بحث |ابحث |draft |plan )/i.test(task)) {
    if (/مراجعة (?:ال)?تنفيذية.*(?:فيديو|منتج النهائي|QA)|إقرار النشر بعد/i.test(positiveTask)) kind='FINAL_REVIEW';
    else if (/(?:يعمل|ينفذ|تعمل|تنفذ) (?:ال)?QA|فحص (?:ال)?(?:جودة|صوت|فيديو|QA)|مراجعة جودة (?:الصوت|الفيديو)|(?:run|perform) .{0,15}(?:qa|quality check)|lip.sync.*pass/i.test(positiveTask)) kind='AV_QA';
    else if (/(?:ينشر|تنشر|نشر) (?:ال)?فيديو على (?:ال)?منصات|(?:نشر|رفع) (?:ال)?(?:فيديو|حلقة).{0,25}(?:يوتيوب|youtube)|(?:publish|upload).{0,28}youtube/i.test(positiveTask)) kind='PUBLICATION';
    else if(file.test(positiveTask) && audio.test(positiveTask)) kind='AUDIO_MASTER';
    else if(file.test(positiveTask) && video.test(positiveTask)) kind='VIDEO_RENDER';
  }
  const owner=owners[kind] || item.owner_role_id;
  return {...item,owner_role_id:owner,deliverable:kind,
    ...(owner!==item.owner_role_id?{requested_owner_role_id:item.owner_role_id}:{}),
    slot:['primary','secondary'].includes(item.slot)?item.slot:undefined};
}

export function routeStudio(job) {
  if(!job || job.review) return null;
  const routed=routeAssignment(job);
  return routed.deliverable==='TEXT'?null:routed;
}

const digest=s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
export function validMediaReceipt(qa) {
  const m=qa?.media_receipt;
  return !!m && m.video_sha256===qa.artifact_sha256 && digest(m.video_sha256) &&
    digest(m.audio_sha256) && m.video_sha256!==m.audio_sha256 && Number.isSafeInteger(m.video_bytes) &&
    m.video_bytes>0 && Number.isFinite(m.mean_db) && m.mean_db>=-60 && m.mean_db<=0 && Number.isSafeInteger(m.audio_bytes) && m.audio_bytes>44 &&
    Number.isFinite(m.audio_seconds) && m.audio_seconds>0 && m.sample_rate===48000 && Math.abs(m.audio_bytes-96000*m.audio_seconds)<4096;
}

// Called only after the authenticated studio has committed the episode receipt.
// Do not turn a scheduled upload, a preview, or a different slot into success.
export async function reconcileStudioAssignments(db,channel,episode,verifiedPublic=false) {
  const row=await db.prepare(`SELECT script_json,publish_status,qa_report_json,youtube_video_id
    FROM creator_episodes WHERE channel_id=? AND id=?`).bind(channel,episode).first();
  const origin=JSON.parse(row?.script_json||'{}').workday_provenance;
  const qa=JSON.parse(row?.qa_report_json||'{}');
  if(qa?.verdict!=='PASS'||qa.can_export_publish!==true||!qa.response_id||qa.evidence_scope!=='FULL_AUDIOVISUAL_MODEL_REVIEW') return;
  if(!origin?.workday_id || !['primary','secondary'].includes(origin.slot) ||
      !validMediaReceipt(qa) || origin.agt07_review?.decision!=='APPROVE' ||
      !['rendered_artifact_ready','youtube_upload_scheduled','youtube_upload_not_public_verified','published_youtube_verified'].includes(row.publish_status)) return;
  const kinds=['VIDEO_RENDER','AUDIO_MASTER','AV_QA'];
  if(verifiedPublic && row.publish_status==='published_youtube_verified' && row.youtube_video_id) kinds.push('PUBLICATION');
  const receipt=JSON.stringify({episode_id:episode,slot:origin.slot,media:qa.media_receipt,
    qa_response_id:qa.response_id,qa_model:qa.model,verdict:qa.verdict,youtube_video_id:row.youtube_video_id||null});
  await db.prepare(`UPDATE omega_tasks AS t SET status='COMPLETED',error_msg='',updated_at=?,
      checkpoint_json=json_set(json_remove(checkpoint_json,'$.studio_pending'),'$.studio_receipt',json(?))
    WHERE t.channel_id=? AND t.task_type='COUNCIL_ASSIGNMENT' AND t.status='WAITING_FOR_STUDIO'
      AND json_extract(t.checkpoint_json,'$.deliverable') IN (SELECT value FROM json_each(?))
      AND EXISTS(SELECT 1 FROM omega_idempotency_keys w WHERE w.scope='founder_live_workday'
        AND w.channel_id=t.channel_id AND w.correlation_id=t.correlation_id AND w.status IN ('PARTIAL','COMPLETED')
        AND json_extract(w.response_json,'$.workday_id')=?
        AND (json_extract(t.checkpoint_json,'$.slot')=? OR
          (json_extract(t.checkpoint_json,'$.slot') IS NULL AND json_array_length(w.response_json,'$.agenda')=1 AND ?='primary')))`)
    .bind(new Date().toISOString(),receipt,channel,JSON.stringify(kinds),origin.workday_id,origin.slot,origin.slot).run();
}
