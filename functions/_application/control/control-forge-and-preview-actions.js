/**
 * P2Media Clean Architecture — OMEGA Control FORGE, Gate Governance & Preview Delivery Router (Application)
 * =====================================================================
 */

import {
  outbound as fetch,
} from '../../_studio-transport.js';
import {
  extractJsonSafe,
  jsonResponse,
} from '../../_creator-core.js';
import {
  callDeepSeekProvider,
} from '../../_omega-dual-intelligence.js';

export async function handleOmegaControlForgeAndPreviewAction({ env, body, action }) {
  if (action === 'sync_telegram_webhook_updates') {
    const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    const secret = String(env?.CREATOR_TELEGRAM_WEBHOOK_SECRET || '').trim();
    const baseUrl = String(body.base_url || 'https://p2media-studio.pages.dev').replace(/\/+$/, '');
    const targetUrl = `${baseUrl}/api/telegram`;
    if (!token) return jsonResponse(503, { ok: false, error: 'TELEGRAM_BOT_TOKEN_MISSING' });

    const tgPost = async (method, payload = null) => {
      const opts = payload
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(10000),
          }
        : {
            method: 'GET',
            signal: AbortSignal.timeout(10000),
          };
      const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, opts);
      return resp.json().catch(() => ({ ok: false, http_status: resp.status }));
    };

    const pickWebhook = (info) => {
      const r = info?.result || {};
      return {
        ok: Boolean(info?.ok),
        url: r.url ?? null,
        has_custom_certificate: Boolean(r.has_custom_certificate),
        pending_update_count: r.pending_update_count ?? null,
        allowed_updates: Array.isArray(r.allowed_updates) ? r.allowed_updates : null,
        last_error_date: r.last_error_date ?? null,
        last_error_message: r.last_error_message ?? null,
      };
    };

    const beforeInfo = await tgPost('getWebhookInfo');
    const beforeWebhook = pickWebhook(beforeInfo);

    const setPayload = {
      url: targetUrl,
      allowed_updates: ['message', 'callback_query'],
      ...(secret ? { secret_token: secret } : {}),
    };
    const setRes = await tgPost('setWebhook', setPayload);
    const afterInfo = await tgPost('getWebhookInfo');
    const afterWebhook = pickWebhook(afterInfo);

    let testCard = null;
    if (body.send_live_gate1_test_card === true) {
      const { configuredPrivateFounderChat } = await import("../../_omega-telegram-acceptance-report.js");
      const {
        advanceForgeProposalStage,
        buildForgeGate1TelegramMessage,
        createForgeProposal,
      } = await import("../../_omega-forge-core.js");
      const founderChat = configuredPrivateFounderChat(env);
      const sha = String(body.commit_sha || env?.CF_PAGES_COMMIT_SHA || '').slice(0, 12);
      if (founderChat) {
        const prop = await createForgeProposal(env.DB, {
          channelId: 'tamanina_space',
          lab: 'cinema',
          titleAr: `اختبار حي لأزرار بوابة 1 بعد تفعيل callback_query (${sha || 'main'})`,
          summaryAr: 'بطاقة اختبار حية بأزرار قصيرة مهيأة للجوّال — اضغط «✅ اعتماد البناء» أو «❌ رفض» لتأكيد الاستجابة الفورية وإيصال D1 العربي.',
          proposerEmployeeId: 'AGT-15',
          targetToolId: 'forge.directors.cinematic_arabic_director',
        });
        for (const st of ['RESEARCH', 'BRAINSTORMING', 'CRITICISM', 'PROPOSAL']) {
          await advanceForgeProposalStage(env.DB, prop.proposal_id, st);
        }
        await env.DB.prepare("UPDATE omega_forge_proposals SET stage = 'GATE1_IDEA_PENDING', updated_at = ? WHERE id = ?")
          .bind(new Date().toISOString(), prop.proposal_id).run();

        const msg = buildForgeGate1TelegramMessage({
          id: prop.proposal_id,
          lab: 'cinema',
          proposer_employee_id: 'AGT-15',
          title_ar: `اختبار حي لبوابة 1 — تفعيل الأزرار التفاعلية (${sha || 'main'})`,
          summary_ar: 'بطاقة اختبار حية على Production webhook — اضغط الزر للتحقق الفوري من الإشعار وإيصال D1 (التكلفة $0.00).',
        });
        let sendRes = await tgPost('sendMessage', { chat_id: founderChat, ...msg });
        if (!sendRes?.ok) {
          const plainMsg = { ...msg };
          delete plainMsg.parse_mode;
          sendRes = await tgPost('sendMessage', { chat_id: founderChat, ...plainMsg });
        }
        testCard = {
          ok: Boolean(sendRes?.ok),
          proposal_id: prop.proposal_id,
          telegram_message_id: sendRes?.result?.message_id ?? null,
          callback_data_approve: msg.reply_markup.inline_keyboard[0][0].callback_data,
          callback_data_reject: msg.reply_markup.inline_keyboard[0][1].callback_data,
          buttons: msg.reply_markup.inline_keyboard,
        };
      }
    }

    return jsonResponse(200, {
      ok: Boolean(setRes?.ok && afterWebhook.ok && Array.isArray(afterWebhook.allowed_updates) && afterWebhook.allowed_updates.includes('callback_query')),
      deployed_commit_sha: env?.CF_PAGES_COMMIT_SHA || null,
      before_webhook: beforeWebhook,
      set_webhook_ok: Boolean(setRes?.ok),
      set_webhook_description: setRes?.description || null,
      after_webhook: afterWebhook,
      live_gate1_test_card: testCard,
    });
  }

  if (action === 'telegram_send_studio_confirmation_card') {
    const { prepareFounderStudioConfirmation } = await import("../../_omega-telegram-studio-control.js");
    const prep = await prepareFounderStudioConfirmation(env.DB, env, {
      channelId: String(body.channel_id || 'tamanina_space').trim(),
      episodeId: String(body.episode_id || '').trim(),
      actionType: String(body.action_type || 'dispatch_studio_render').trim(),
      publishYoutube: body.publish_youtube !== false,
      requestedByEmployeeId: String(body.employee_id || 'AGT-10').trim(),
      reasonAr: String(body.reason_ar || '').trim(),
      sendTelegram: true,
    });
    return jsonResponse(prep?.ok ? 200 : 409, {
      ...prep,
      deployed_commit_sha: env?.CF_PAGES_COMMIT_SHA || null,
    });
  }

  if (action === 'agt16_enrich_episode_preview') {
    const {
      analyzeAudiencePsychologyFromD1,
      evaluateAndEnrichEpisodePsychology,
      persistPsychologyHookTag,
    } = await import("../../_omega-behavioral-psychology.js");
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const episodeId = String(body.episode_id || '').trim();
    const useLiveLlm = body.use_live_llm === true;
    const persistTag = body.persist_tag === true;
    let ep = episodeId
      ? await env.DB.prepare('SELECT id, channel_id, title_ar, hook_ar, script_json FROM creator_episodes WHERE id = ? AND channel_id = ?')
          .bind(episodeId, channelId).first().catch(() => null)
      : await env.DB.prepare(`SELECT id, channel_id, title_ar, hook_ar, script_json FROM creator_episodes
          WHERE channel_id = ? AND publish_status = 'ypp_approved_ready_to_render' ORDER BY created_at ASC LIMIT 1`)
          .bind(channelId).first().catch(() => null);
    if (!ep) {
      return jsonResponse(404, { ok: false, error: 'EPISODE_NOT_FOUND', channel_id: channelId, episode_id: episodeId || null });
    }
    const brief = await analyzeAudiencePsychologyFromD1(env.DB, { channelId, limit: 20 });
    const enrichment = await evaluateAndEnrichEpisodePsychology({
      db: env.DB,
      env,
      channelId,
      episode: {
        id: ep.id,
        channel_id: ep.channel_id,
        title_ar: ep.title_ar,
        hook_ar: ep.hook_ar,
        script: (() => { try { return JSON.parse(ep.script_json || '{}'); } catch { return {}; } })(),
      },
      audienceBrief: brief,
      useLiveLlm,
    });
    if (persistTag && enrichment?.ok) {
      await persistPsychologyHookTag(env.DB, { channelId, episodeId: ep.id, enrichment }).catch(() => null);
    }
    const agentsCnt = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM agents').first().catch(() => null);
    const agt16Row = await env.DB.prepare('SELECT id, name_ar, role_en, routing_tier, status FROM agents WHERE id = ?').bind('AGT-16').first().catch(() => null);
    return jsonResponse(200, {
      ok: Boolean(enrichment?.ok),
      deployed_commit_sha: env?.CF_PAGES_COMMIT_SHA || null,
      agents_count_d1: Number(agentsCnt?.cnt ?? 0),
      agt16_row: agt16Row,
      audience_brief: {
        comments_sample_size: brief.comments_sample_size,
        shorts_sample_size: brief.shorts_sample_size,
        top_pain_points: brief.top_pain_points,
        retention_summary: brief.retention_summary,
      },
      enrichment,
      cost_usd: 0,
    });
  }

  if (action === 'forge_seed_live_gate_proposal') {
    const {
      advanceForgeProposalStage,
      buildForgeGate1TelegramMessage,
      buildForgeGate2TelegramMessage,
      createForgeProposal,
    } = await import("../../_omega-forge-core.js");
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const sha = String(body.commit_sha || env.CF_PAGES_COMMIT_SHA || '').trim();
    const prNumber = Number(body.pr_number || 12);
    const visionScore = (body.vision_score !== undefined && body.vision_score !== null && body.vision_score !== '' && Number.isFinite(Number(body.vision_score)))
      ? Number(body.vision_score)
      : null;

    // Seed live Gate 1 proposal (ready for Founder click)
    const p1 = await createForgeProposal(env.DB, {
      channelId,
      lab: 'cinema',
      titleAr: String(body.gate1_title_ar || 'مخرج Cinema Lab v2 المولَّد ذاتياً بالوكيل'),
      summaryAr: String(body.gate1_summary_ar || 'مقترح حي لاختبار بوابة الموافقة 1 على Production webhook'),
      proposerEmployeeId: 'AGT-15',
      targetToolId: 'forge.directors.cinematic_arabic_director',
    });
    for (const st of ['RESEARCH', 'BRAINSTORMING', 'CRITICISM', 'PROPOSAL']) {
      await advanceForgeProposalStage(env.DB, p1.proposal_id, st);
    }
    // Set directly to GATE1_IDEA_PENDING (bypasses 24h anti-spam only for explicit Founder live test)
    await env.DB.prepare("UPDATE omega_forge_proposals SET stage = 'GATE1_IDEA_PENDING', updated_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), p1.proposal_id).run();

    // Seed live Gate 2 proposal bound strictly to exact deployed SHA
    const p2 = await createForgeProposal(env.DB, {
      channelId,
      lab: 'cinema',
      titleAr: String(body.gate2_title_ar || 'اعتماد إصدار Cinema Lab v2 المولّد ذاتياً'),
      summaryAr: String(body.gate2_summary_ar || 'مقترح حي مربوط بالـ SHA الفعلي لاختبار بوابة الدمج 2'),
      proposerEmployeeId: 'AGT-15',
      targetToolId: 'forge.directors.cinematic_arabic_director',
    });
    await env.DB.prepare(
      "UPDATE omega_forge_proposals SET stage = 'GATE2_MERGE_PENDING', pr_number = ?, pr_commit_sha = ?, updated_at = ? WHERE id = ?"
    ).bind(prNumber, sha, new Date().toISOString(), p2.proposal_id).run();

    return jsonResponse(200, {
      ok: true,
      gate1_proposal_id: p1.proposal_id,
      gate2_proposal_id: p2.proposal_id,
      pr_number: prNumber,
      commit_sha: sha,
      gate1_message: buildForgeGate1TelegramMessage({ id: p1.proposal_id, lab: 'cinema', proposer_employee_id: 'AGT-15', title_ar: String(body.gate1_title_ar || 'مخرج Cinema Lab v2'), summary_ar: String(body.gate1_summary_ar || 'اختبار حي لبوابة 1') }),
      gate2_message: buildForgeGate2TelegramMessage({ id: p2.proposal_id, title_ar: String(body.gate2_title_ar || 'إصدار Cinema Lab v2') }, { prNumber, commitSha: sha, visionScore, ciStatus: 'GREEN' }),
    });
  }

  if (action === 'forge_author_cinema_v2') {
    const { callGeminiCreator, detectReligiousModestyViolation, extractJsonSafe, uid } = await import("../../_creator-core.js");
    const { callDeepSeekProvider } = await import("../../_omega-dual-intelligence.js");
    const { reserveForgeCognitiveBudget } = await import("../../_omega-forge-core.js");
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const ayahText = String(body.ayah_uthmani || 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ').trim();
    const surahName = String(body.surah_name_ar || 'سورة الرعد').trim();
    const ayahNum = Number(body.ayah_num || 28);
    const scoutPrinciples = Array.isArray(body.scout_principles) ? body.scout_principles : [];
    const synapseHint = String(body.synapse_v2_hint || '').trim();
    const visionFeedback = body.vision_feedback && typeof body.vision_feedback === 'object' ? body.vision_feedback : null;
    const forbiddenSignatures = Array.isArray(body.forbidden_signatures) ? body.forbidden_signatures : [];
    const iteration = Number(body.iteration || 1);

    const budget = await reserveForgeCognitiveBudget(env.DB, { lab: 'cinema', requests: 1 });
    if (!budget.ok) return jsonResponse(429, budget);

    const prompt = [
      'أنت المخرج السينمائي «مالك» (AGT-15) بالتعاون مع «يارا» (AGT-05) في مختبر OMEGA 12 Cinema Lab لقناة «مساحة طمأنينة».',
      'المطلوب: ألّف تصميماً إبداعياً حياً وفريداً (بدون قوالب ثابتة!) لـ Short عمودي 1080x1920 مدته 15 ثانية وغلاف Thumbnail 1280x720 للآية الكريمة:',
      `الآية العثمانية (ممنوع تغيير حرف واحد منها): «${ayahText}» (${surahName} - آية ${ayahNum}).`,
      scoutPrinciples.length ? `مبادئ Competitive Lab (FORGE-SCOUT): ${JSON.stringify(scoutPrinciples)}` : '',
      synapseHint ? `${synapseHint}` : '',
      visionFeedback ? `ملاحظات Gemini Vision للجولة السابقة (عالج كل نقطة لرفع الدرجة فوق 88/100!): ${JSON.stringify(visionFeedback)}` : '',
      forbiddenSignatures.length ? `ممنوع تكرار الألوان/التوقيعات السابقة (Anti-Repetition): ${JSON.stringify(forbiddenSignatures)}` : '',
      'الضوابط الإلزامية غير القابلة للتجاوز:',
      '1) ضابط الحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD: يُسمح بالمشاهد السينمائية الطبيعية شاملة الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء/الفتيات غير المحجبات).',
      '2) صفر موسيقى؛ صمت درامي 0.45 ثانية قبل التلاوة البشرية المعتمدة (ar.alafasy).',
      '3) خط عربي RTL متصل فائق الوضوح (IBM Plex Sans Arabic / Cairo / Amiri)، تباين WCAG > 12:1، قراءة مثالية على الجوال، إضاءة سينمائية متدرجة + زخارف هندسية/طبيعية ساكنة (سماء فجر، ضوء قمر، موجات ضوئية هادئة، جسيمات ذهبية متحركة عبر Canvas/SVG).',
      'أرجع JSON صالحاً فقط بالمفاتيح التالية:',
      '{',
      '  "design_signature": "unique-theme-slug-v2",',
      '  "emotion_ar": "الشعور السائد",',
      '  "palette": {"bg_top":"#...", "bg_mid":"#...", "bg_bottom":"#...", "accent_gold":"#...", "accent_glow":"#...", "text_primary":"#FFFFFF", "text_secondary":"#...", "card_bg":"rgba(...)"},',
      '  "hook_kicker_ar": "عبارة تمهيدية قصيرة (3-4 كلمات)",',
      '  "hook_headline_ar": "خطاف فضول قوي (4-6 كلمات)",',
      '  "hook_pill_ar": "كلمة/جملة مميزة (3-5 كلمات)",',
      '  "outro_headline_ar": "خاتمة مطمئنة (4-6 كلمات)",',
      '  "outro_pill_ar": "دعوة هادئة (3-5 كلمات)",',
      '  "thumbnail_badge_ar": "شارة قصيرة (3-4 كلمات)",',
      '  "thumbnail_hook_main_ar": "عنوان غلاف ضخم (3-5 كلمات فقط)",',
      '  "thumbnail_highlight_word_ar": "كلمة واحدة بارزة بالذهبي",',
      '  "motion_fx": {"camera_zoom_end": 1.09, "particle_count": 56, "light_rays_count": 7, "geometric_style": "octagram|arabesque_arch|celestial_rings", "glow_pulse_speed": 1.6},',
      '  "custom_svg_ornament": "<svg viewBox=\\"0 0 1080 1920\\" ...>زخرفة هندسية/ضوئية مجردة بدون أي كائنات حية</svg>",',
      '  "rationale_ar": "شرح موجز لقرارات الإخراج"',
      '}',
    ].filter(Boolean).join('\n');

    const startedAt = Date.now();
    const traceId = uid('OMG-TRC');
    let text = '';
    let provider = null;
    let model = null;
    let responseId = null;
    let usage = null;

    // Follow OMEGA-COG-POLICY-2026.12.15-v1 priority cascade: Gemini 3.8 -> 3.7 -> 3.6 Flash first,
    // automatic fallback to SandBase DeepSeek V4.1 Flash Free (zero artificial token caps, $0.00 spend).
    const gem = await callGeminiCreator(env, prompt, {
      geminiOnly: true,
      preferredModels: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
      maxTokens: null,
      temperature: 0.65,
      jsonMode: true,
      thinkingLevel: 'low',
      channelId,
      employeeId: 'AGT-15',
      capability: 'forge_cinema_v2_author',
      db: env.DB,
    }).catch(() => null);
    if (gem?.text) {
      text = gem.text;
      provider = 'google_gemini';
      model = gem?.provider_response?.model || gem?.model || 'gemini-3.8-flash';
      responseId = gem?.provider_response?.response_id || gem?.response_id || null;
      usage = gem?.provider_response?.usage || null;
    }
    if (!text && String(env?.SANDBASE_API_KEY || '').trim()) {
      const ds = await callDeepSeekProvider(env, prompt, {
        provider: 'sandbase',
        maxTokens: null,
        temperature: 0.65,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-15',
        capability: 'forge_cinema_v2_author',
        correlationId: traceId,
        db: env.DB,
        authorizedSharedRoute: true,
      }).catch(() => null);
      if (ds?.ok && ds?.text && Number(ds?.provider_response?.usage?.cost_usd || 0) === 0) {
        text = ds.text;
        provider = ds.provider || 'sandbase_deepseek_free';
        model = ds.model || 'deepseek/deepseek-v4.1-flash:free';
        responseId = ds?.provider_response?.response_id || null;
        usage = ds?.provider_response?.usage || null;
      }
    }

    if (!text) {
      return jsonResponse(503, { ok: false, code: 'FORGE_CINEMA_AUTHOR_UNAVAILABLE', trace_id: traceId });
    }

    const spec = extractJsonSafe(text);
    if (!spec || typeof spec !== 'object') {
      return jsonResponse(422, { ok: false, code: 'FORGE_CINEMA_AUTHOR_INVALID_JSON', trace_id: traceId, provider, model });
    }

    // Hard code-level POLICY_RELIGIOUS_MODESTY_GUARD validation on all rendered visual/copy/SVG fields!
    const renderedAuditPayload = JSON.stringify({
      design_signature: spec.design_signature,
      emotion_ar: spec.emotion_ar,
      hook_kicker_ar: spec.hook_kicker_ar,
      hook_headline_ar: spec.hook_headline_ar,
      hook_pill_ar: spec.hook_pill_ar,
      outro_headline_ar: spec.outro_headline_ar,
      outro_pill_ar: spec.outro_pill_ar,
      thumbnail_badge_ar: spec.thumbnail_badge_ar,
      thumbnail_hook_main_ar: spec.thumbnail_hook_main_ar,
      thumbnail_highlight_word_ar: spec.thumbnail_highlight_word_ar,
      motion_fx: spec.motion_fx,
      custom_svg_ornament: spec.custom_svg_ornament,
    });
    const policyCheck = detectReligiousModestyViolation(renderedAuditPayload, { channelId });
    if (policyCheck.blocked) {
      return jsonResponse(403, {
        ok: false,
        code: 'POLICY_RELIGIOUS_MODESTY_GUARD',
        matched_terms: policyCheck.matched_terms,
        trace_id: traceId,
      });
    }

    const latencyMs = Date.now() - startedAt;
    const nowIso = new Date().toISOString();
    let tracePersisted = false;
    try {
      await env.DB.prepare(`
        INSERT INTO omega_execution_traces (
          execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
          actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json,
          evidence_references_json, original_decision_json, final_decision_json,
          intelligence_changed_decision, decision_actually_executed, resource_consumption_json,
          observed_outcome, active_production_mode, fallback_reason, provenance_class,
          channel_id, correlation_id, created_at
        ) VALUES (?, 'AGT-15', 'OMEGA_12.0_FORGE_CINEMA_V2', ?, ?, '[]', '[]', ?, '{}', ?, 1, 1, ?, 'FORGE_CINEMA_V2_AUTHORED', 'PRODUCTION_100PCT', NULL, 'LIVE_OMEGA', ?, ?, ?)
      `).bind(
        traceId,
        JSON.stringify(['L12_OMEGA_FORGE', 'cinema_lab_v2', 'synapse_v2', 'competitive_lab_handoff']),
        JSON.stringify({
          provider,
          model,
          response_id: responseId,
          provider_returned: true,
          cost_usd: 0,
          latency_ms: latencyMs,
          iteration,
          design_signature: spec.design_signature || null,
        }),
        JSON.stringify([`surah:${surahName}:ayah:${ayahNum}`, `iteration:${iteration}`]),
        JSON.stringify({ ok: true, policy_religious_modesty_passed: true, design_signature: spec.design_signature || null }),
        JSON.stringify({ llm_calls: 1, usage: usage || null, cost_usd: 0 }),
        channelId,
        traceId,
        nowIso,
      ).run();
      tracePersisted = true;
    } catch {
      tracePersisted = false;
    }

    return jsonResponse(200, {
      ok: true,
      trace_id: traceId,
      trace_persisted: tracePersisted,
      employee_id: 'AGT-15',
      provider,
      model,
      response_id: responseId,
      latency_ms: latencyMs,
      cost_usd: 0,
      iteration,
      policy_religious_modesty_passed: true,
      authored_spec: spec,
    });
  }

  if (action === 'forge_author_cinema_v3') {
    const { callGeminiCreator, detectReligiousModestyViolation, extractJsonSafe, uid } = await import("../../_creator-core.js");
    const { callDeepSeekProvider } = await import("../../_omega-dual-intelligence.js");
    const { reserveForgeCognitiveBudget } = await import("../../_omega-forge-core.js");
    const { recordAutonomousLearning } = await import("../../_omega-synapse-layer.js");
    const { selectComplexityRoutingTier } = await import("../../_omega-cognitive-policy.js");
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const ayahText = String(body.ayah_uthmani || 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ').trim();
    const surahName = String(body.surah_name_ar || 'سورة الرعد').trim();
    const ayahNum = Number(body.ayah_num || 28);
    const scoutPrinciples = Array.isArray(body.scout_principles) ? body.scout_principles : [];
    const synapseHint = String(body.synapse_v2_hint || '').trim();
    const routingPlan = selectComplexityRoutingTier({ capability: 'forge_cinema_v3_author', prompt: ayahText });

    const budget = await reserveForgeCognitiveBudget(env.DB, { lab: 'cinema', requests: 1 });
    if (!budget.ok) return jsonResponse(429, budget);

    const prompt = [
      'أنت المخرج السينمائي المفتوح متعدد الأساليب «مالك» (AGT-15) في OMEGA 12 Cinema Lab v3.',
      `القناة: ${channelId}. صمّم خطة إخراج هجينة مفتوحة (Hybrid Multi-Scene) لـ Short مدته 15 ثانية (9:16) تجمع 3 أوضاع بصرية مختلفة في فيديو واحد:`,
      '- المشهد 1 (Mode A — Stock 4K حقيقي من NASA/Pexels/Pixabay/Wikimedia): اقترح عبارة بحث إنجليزية دقيقة `stock_query_en` (طبيعة/سماء/شفق/طيور/أشخاص أو رجال في مشهد هادئ/ظلال/عمارة مع الالتزام بالحشمة الشرعية وعدم إظهار نساء غير محجبات).',
      '- المشهد 2 (Mode B — FLUX AI + حركة كاميرا Ken Burns): اقترح وصف مشهد إنجليزي سينمائي `flux_prompt_en` (معمار إسلامي مضاء بالفجر أو شخص يدعو في سكون أو سماء صافية وانعكاس ماء أو طيور في السماء، مع الالتزام بالحشمة الشرعية).',
      '- المشهد 3 (Mode C — موشن جرافيك وتايبوغرافي عربي متحرك HTML5/CSS/Canvas): لوحة ألوان + نصوص عربية قوية.',
      `الآية العثمانية الرسمية (ممنوع تغيير حرف واحد): «${ayahText}» (${surahName} - آية ${ayahNum}).`,
      scoutPrinciples.length ? `مبادئ Competitive Lab: ${JSON.stringify(scoutPrinciples)}` : '',
      synapseHint ? `${synapseHint}` : '',
      'ضوابط صارمة لقناة tamanina_space: ضابط الحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD — يُسمح بالرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء غير المحجبات)، صفر موسيقى، تلاوة بشرية معتمدة فقط.',
      'أرجع JSON صالحاً فقط بالمفاتيح:',
      '{"design_signature":"unique-v3-hybrid-slug","emotion_ar":"...","stock_query_en":"aurora earth stars night sky serene","flux_prompt_en":"...","palette":{"bg_top":"#...","bg_mid":"#...","bg_bottom":"#...","accent_gold":"#...","accent_glow":"#...","text_primary":"#FFFFFF","text_secondary":"#...","card_bg":"rgba(4,14,25,0.78)"},"hook_kicker_ar":"...","hook_headline_ar":"...","hook_pill_ar":"...","outro_headline_ar":"...","outro_pill_ar":"...","thumbnail_badge_ar":"...","thumbnail_hook_main_ar":"...","thumbnail_highlight_word_ar":"...","motion_fx":{"camera_zoom_end":1.09,"particle_count":54,"light_rays_count":7,"geometric_style":"octagram","glow_pulse_speed":1.6},"custom_svg_ornament":"<svg viewBox=\\"0 0 1080 1920\\" xmlns=\\"http://www.w3.org/2000/svg\\"></svg>"}',
    ].filter(Boolean).join('\n');

    const startedAt = Date.now();
    const traceId = uid('OMG-TRC');
    let text = '';
    let provider = null;
    let model = null;
    let responseId = null;
    let usage = null;
    let escalated = false;

    // Complexity Router Tier A (`deepseek_first`): try SandBase DeepSeek V4.1 Free first to save Gemini Vision quota!
    if (String(env?.SANDBASE_API_KEY || '').trim()) {
      const ds = await callDeepSeekProvider(env, prompt, {
        provider: 'sandbase',
        maxTokens: null,
        temperature: 0.65,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-15',
        capability: 'forge_cinema_v3_author',
        correlationId: traceId,
        db: env.DB,
        authorizedSharedRoute: true,
      }).catch(() => null);
      if (ds?.ok && ds?.text && extractJsonSafe(ds.text) && Number(ds?.provider_response?.usage?.cost_usd || 0) === 0) {
        text = ds.text;
        provider = ds.provider || 'sandbase_deepseek_free';
        model = ds.model || 'deepseek/deepseek-v4.1-flash:free';
        responseId = ds?.provider_response?.response_id || null;
        usage = ds?.provider_response?.usage || null;
      }
    }
    if (!text) {
      escalated = true;
      const gem = await callGeminiCreator(env, prompt, {
        geminiOnly: true,
        preferredModels: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
        maxTokens: null,
        temperature: 0.65,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-15',
        capability: 'forge_cinema_v3_author',
        db: env.DB,
      }).catch(() => null);
      if (gem?.text) {
        text = gem.text;
        provider = 'google_gemini';
        model = gem?.provider_response?.model || gem?.model || 'gemini-3.8-flash';
        responseId = gem?.provider_response?.response_id || gem?.response_id || null;
        usage = gem?.provider_response?.usage || null;
      }
    }
    if (!text) {
      return jsonResponse(503, { ok: false, code: 'FORGE_CINEMA_V3_AUTHOR_UNAVAILABLE', trace_id: traceId });
    }
    const spec = extractJsonSafe(text);
    if (!spec || typeof spec !== 'object') {
      return jsonResponse(422, { ok: false, code: 'FORGE_CINEMA_V3_INVALID_JSON', trace_id: traceId, provider, model });
    }
    const policyCheck = detectReligiousModestyViolation(JSON.stringify({
      stock_query_en: spec.stock_query_en,
      flux_prompt_en: spec.flux_prompt_en,
      custom_svg_ornament: spec.custom_svg_ornament,
      hook_headline_ar: spec.hook_headline_ar,
      outro_headline_ar: spec.outro_headline_ar,
    }), { channelId });
    if (policyCheck.blocked) {
      return jsonResponse(403, { ok: false, code: 'POLICY_RELIGIOUS_MODESTY_GUARD', matched_terms: policyCheck.matched_terms, trace_id: traceId });
    }

    const latencyMs = Date.now() - startedAt;
    const nowIso = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO omega_execution_traces (
        execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
        actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json,
        evidence_references_json, original_decision_json, final_decision_json,
        intelligence_changed_decision, decision_actually_executed, resource_consumption_json,
        observed_outcome, active_production_mode, fallback_reason, provenance_class,
        channel_id, correlation_id, created_at
      ) VALUES (?, 'AGT-15', 'OMEGA_12.0_FORGE_CINEMA_V3', ?, ?, '[]', '[]', ?, '{}', ?, 1, 1, ?, 'FORGE_CINEMA_V3_AUTHORED', 'PRODUCTION_100PCT', NULL, 'LIVE_OMEGA', ?, ?, ?)
    `).bind(
      traceId,
      JSON.stringify(['L12_OMEGA_FORGE', 'cinema_lab_v3_hybrid', `complexity_router:${routingPlan.routing_tier}`]),
      JSON.stringify({
        provider,
        model,
        response_id: responseId,
        provider_returned: true,
        routing_tier: routingPlan.routing_tier,
        routing_reason: routingPlan.routing_reason,
        escalated_from_deepseek: escalated,
        cost_usd: 0,
        latency_ms: latencyMs,
        design_signature: spec.design_signature || null,
      }),
      JSON.stringify([`surah:${surahName}:ayah:${ayahNum}`, 'cinema_v3_hybrid']),
      JSON.stringify({ ok: true, stock_query_en: spec.stock_query_en, design_signature: spec.design_signature || null }),
      JSON.stringify({ llm_calls: 1, usage: usage || null, cost_usd: 0 }),
      channelId,
      traceId,
      nowIso,
    ).run().catch(() => {});

    // Continuous autonomous learning accumulation after Lab run
    const learningRec = await recordAutonomousLearning(env.DB, {
      channelId,
      employeeId: 'AGT-15',
      problemContextAr: `إخراج هجين Cinema Lab v3 (${spec.design_signature || 'v3'}) للقناة ${channelId}`,
      lessonAr: `الدمج الهجين بين لقطات حقيقية (${String(spec.stock_query_en || '').slice(0, 48)}) وFLUX Ken Burns وتايبوغرافي عربي عبر مسار deepseek_first يحفظ حصة Gemini Vision بتكلفة $0.00.`,
      evidenceIds: [traceId],
      confidence: 0.84,
      sourceTraceId: traceId,
    }).catch(() => null);

    return jsonResponse(200, {
      ok: true,
      trace_id: traceId,
      employee_id: 'AGT-15',
      provider,
      model,
      response_id: responseId,
      routing_tier: routingPlan.routing_tier,
      routing_reason: routingPlan.routing_reason,
      escalated_from_deepseek: escalated,
      latency_ms: latencyMs,
      cost_usd: 0,
      autonomous_learning_id: learningRec?.experience_id || null,
      authored_spec: spec,
    });
  }

  if (action === 'forge_autonomous_discovery') {
    const { callGeminiCreator, extractJsonSafe, uid } = await import("../../_creator-core.js");
    const { callDeepSeekProvider } = await import("../../_omega-dual-intelligence.js");
    const {
      advanceForgeProposalStage,
      buildForgeGate1TelegramMessage,
      createForgeProposal,
      ensureForgeTables,
      reserveForgeCognitiveBudget,
    } = await import("../../_omega-forge-core.js");
    const { recordAutonomousLearning } = await import("../../_omega-synapse-layer.js");
    const { configuredPrivateFounderChat } = await import("../../_omega-telegram-acceptance-report.js");
    const { selectComplexityRoutingTier } = await import("../../_omega-cognitive-policy.js");
    await ensureForgeTables(env.DB);

    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const allowPaidProposals = body.allow_paid_proposals !== false;
    const sendTelegramGate1 = body.send_telegram_gate1 !== false;
    const bypassAntiSpam = body.force_live_discovery === true;
    const routingPlan = selectComplexityRoutingTier({ capability: 'forge_discovery', prompt: 'autonomous self discovery telemetry' });

    const budget = await reserveForgeCognitiveBudget(env.DB, { lab: 'intelligence', requests: 1 });
    if (!budget.ok) return jsonResponse(429, budget);

    // 1) Collect live Production telemetry deterministically ($0.00)
    const [provHealthRes, staleLocksRes, shortsRes, recentProposalsRes, fluxBudgetRes] = await Promise.all([
      env.DB.prepare('SELECT provider, status, last_error_code, cooldown_until FROM omega_provider_health ORDER BY updated_at DESC LIMIT 10').all().catch(() => ({ results: [] })),
      env.DB.prepare("SELECT idempotency_key, scope, status, updated_at FROM omega_idempotency_keys WHERE status='IN_PROGRESS' AND datetime(updated_at) <= datetime('now','-45 minutes') LIMIT 10").all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT video_id, views, avg_pct_viewed, impression_weighted_ctr, stayed_to_watch_pct FROM yt_shorts_intelligence WHERE channel_id=? ORDER BY evaluated_at DESC LIMIT 8').bind(channelId).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT id, lab, stage, title_ar FROM omega_forge_proposals ORDER BY created_at DESC LIMIT 6').all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT day_utc, used_neurons, ceiling_neurons FROM creator_budget_daily ORDER BY day_utc DESC LIMIT 2').all().catch(() => ({ results: [] })),
    ]);

    const telemetry = {
      channel_id: channelId,
      provider_health: provHealthRes?.results || [],
      stale_in_progress_locks_gt45m: staleLocksRes?.results || [],
      shorts_intelligence_sample: shortsRes?.results || [],
      flux_neurons_budget: fluxBudgetRes?.results || [],
      recent_forge_proposals: recentProposalsRes?.results || [],
      external_radar_summary: body.radar_summary || null,
    };

    const prompt = [
      'أنت محرك الاكتشاف الذاتي المؤسسي OMEGA 12 Autopilot Discovery (AGT-11 + AGT-03 + AGT-15) لقناة مساحة طمأنينة.',
      'افحص القياسات الحية الحقيقية التالية من قاعدة الإنتاج p2media-db واقترح تحسيناً هندسياً أو بصرياً أو تحليلياً حقيقياً واحداً هو الأعلى عائداً (ROI):',
      JSON.stringify(telemetry),
      'قواعد الاقتراح:',
      '1) يجب أن يكون التحسين واقعياً ومبنياً على فجوة حقيقية في القياسات أعلاه (مثلاً: أداة بصرية مجانية جديدة لـ Cinema Lab v3، أو محلل CTR/احتفاظ للشورتس، أو نظام حماية حصة Gemini Vision / تنبيه استباقي، أو أداة تجارية مدفوعة ذات عائد واضح).',
      allowPaidProposals
        ? '2) يمكنك اقتراح أداة مجانية ($0.00) أو أداة مدفوعة إذا كانت تخدم القناة بقوة — بشرط التصريح الواضح بـ pricing_tier="paid_requires_founder_budget" والتكلفة الشهرية التقديرية والعائد ROI، مع التأكيد أن الصرف التلقائي = $0.00.'
        : '2) اقترح تحسيناً مجانياً بالكامل (pricing_tier="free", estimated_cost_usd_monthly=0).',
      '3) يجب أن يكون الملف المستهدف بالكامل داخل مجلد `forge/` فقط (ممنوع تعديل `functions/api/tts.js` أو ملفات النواة المحمية IMMUTABLE_KERNEL).',
      'أرجع JSON صالحاً فقط بالمفاتيح:',
      '{"lab":"cinema|intelligence|competitive","proposer_employee_id":"AGT-03|AGT-11|AGT-15","title_ar":"عنوان واضح موجز","summary_ar":"ملخص تنفيذي بالعربية يذكر الفجوة الحقيقية والحل والعائد","target_tool_id":"forge.category.tool_name","target_file_path":"forge/data_tools/example_tool.mjs","pricing_tier":"free|paid_requires_founder_budget","estimated_cost_usd_monthly":0,"roi_rationale_ar":"سبب العائد المتوقع","implementation_plan_ar":"خطوات البناء والاختبار المعزول","evidence_ids":["LIVE-TELEMETRY-1"],"lesson_ar":"الدرس المؤسسي المستخلص لحفظه في SYNAPSE v2"}',
    ].join('\n');

    const startedAt = Date.now();
    const traceId = uid('OMG-TRC');
    let text = '';
    let provider = null;
    let model = null;
    let responseId = null;
    let usage = null;
    let escalated = false;

    if (String(env?.SANDBASE_API_KEY || '').trim()) {
      const ds = await callDeepSeekProvider(env, prompt, {
        provider: 'sandbase',
        maxTokens: null,
        temperature: 0.45,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-11',
        capability: 'forge_discovery',
        correlationId: traceId,
        db: env.DB,
        authorizedSharedRoute: true,
      }).catch(() => null);
      if (ds?.ok && ds?.text && extractJsonSafe(ds.text) && Number(ds?.provider_response?.usage?.cost_usd || 0) === 0) {
        text = ds.text;
        provider = ds.provider || 'sandbase_deepseek_free';
        model = ds.model || 'deepseek/deepseek-v4.1-flash:free';
        responseId = ds?.provider_response?.response_id || null;
        usage = ds?.provider_response?.usage || null;
      }
    }
    if (!text) {
      escalated = true;
      const gem = await callGeminiCreator(env, prompt, {
        geminiOnly: true,
        preferredModels: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
        maxTokens: null,
        temperature: 0.45,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-11',
        capability: 'forge_discovery',
        db: env.DB,
      }).catch(() => null);
      if (gem?.text) {
        text = gem.text;
        provider = 'google_gemini';
        model = gem?.provider_response?.model || gem?.model || 'gemini-3.8-flash';
        responseId = gem?.provider_response?.response_id || gem?.response_id || null;
        usage = gem?.provider_response?.usage || null;
      }
    }
    if (!text && String(env?.P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED || '').trim().toLowerCase() === 'true'
        && env?.AI && env?.ARENA_DB && env.ARENA_DB !== env.DB) {
      try {
        const { executeProductionInteractiveWorkersAi, getQualifiedWorkersAiModels } = await import("../../_omega-workers-ai.js");
        const qualified = await getQualifiedWorkersAiModels(env.ARENA_DB).catch(() => []);
        const targetModel = ['@cf/openai/gpt-oss-120b', '@cf/google/gemma-4-26b-a4b-it']
          .find((m) => qualified.some((q) => q?.model === m && q.cost_usd === 0 && q.qualified));
        if (targetModel) {
          const wRes = await executeProductionInteractiveWorkersAi(env.DB, env, {
            prompt,
            channelId,
            employeeId: 'AGT-11',
            correlationId: traceId,
            preferredModels: [targetModel],
            jsonMode: true,
            maxTokens: 1536,
            protectedNeurons: 500,
            allowWorkdayOutCap: true,
            deadline: Date.now() + 30000,
          }).catch(() => null);
          if (wRes?.ok && wRes.text && extractJsonSafe(wRes.text) && wRes.provider_response?.usage?.cost_usd === 0) {
            text = wRes.text;
            provider = wRes.provider || 'cloudflare_workers_ai';
            model = wRes.model || targetModel;
            responseId = wRes.provider_response?.response_id || null;
            usage = wRes.provider_response?.usage || null;
          }
        }
      } catch {}
    }
    if (!text) {
      return jsonResponse(503, { ok: false, code: 'FORGE_DISCOVERY_MODEL_UNAVAILABLE', trace_id: traceId });
    }
    const proposalSpec = extractJsonSafe(text);
    if (!proposalSpec || !proposalSpec.title_ar || !proposalSpec.summary_ar) {
      return jsonResponse(422, { ok: false, code: 'FORGE_DISCOVERY_INVALID_JSON', trace_id: traceId, provider, model });
    }

    const lab = ['cinema', 'intelligence', 'competitive'].includes(String(proposalSpec.lab || '').toLowerCase())
      ? String(proposalSpec.lab).toLowerCase()
      : 'intelligence';
    const proposerEmp = ['AGT-03', 'AGT-11', 'AGT-15', 'AGT-01', 'AGT-05'].includes(String(proposalSpec.proposer_employee_id || ''))
      ? String(proposalSpec.proposer_employee_id)
      : 'AGT-11';
    const rawTargetPath = String(proposalSpec.target_file_path || `forge/data_tools/auto_${traceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}.mjs`).trim();
    const safeTargetPath = rawTargetPath.startsWith('forge/') && !rawTargetPath.includes('..') && !rawTargetPath.includes('IMMUTABLE_KERNEL')
      ? rawTargetPath
      : `forge/data_tools/auto_${traceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}.mjs`;
    const pricingTier = String(proposalSpec.pricing_tier || 'free') === 'paid_requires_founder_budget'
      ? 'paid_requires_founder_budget'
      : 'free';
    const estCost = pricingTier === 'paid_requires_founder_budget' ? Math.max(0, Number(proposalSpec.estimated_cost_usd_monthly || 0)) : 0;

    const latencyMs = Date.now() - startedAt;
    const nowIso = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO omega_execution_traces (
        execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
        actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json,
        evidence_references_json, original_decision_json, final_decision_json,
        intelligence_changed_decision, decision_actually_executed, resource_consumption_json,
        observed_outcome, active_production_mode, fallback_reason, provenance_class,
        channel_id, correlation_id, created_at
      ) VALUES (?, ?, 'OMEGA_12.0_FORGE_DISCOVERY', ?, ?, '[]', '[]', ?, '{}', ?, 1, 1, ?, 'FORGE_AUTONOMOUS_DISCOVERY_PROPOSED', 'PRODUCTION_100PCT', NULL, 'LIVE_OMEGA', ?, ?, ?)
    `).bind(
      traceId,
      proposerEmp,
      JSON.stringify(['L12_OMEGA_FORGE', 'autonomous_discovery', `complexity_router:${routingPlan.routing_tier}`]),
      JSON.stringify({
        provider,
        model,
        response_id: responseId,
        provider_returned: true,
        routing_tier: routingPlan.routing_tier,
        routing_reason: routingPlan.routing_reason,
        escalated_from_deepseek: escalated,
        cost_usd: 0,
        latency_ms: latencyMs,
      }),
      JSON.stringify(Array.isArray(proposalSpec.evidence_ids) ? proposalSpec.evidence_ids.slice(0, 6) : ['LIVE_TELEMETRY']),
      JSON.stringify({ title_ar: proposalSpec.title_ar, target_file_path: safeTargetPath, pricing_tier: pricingTier, estimated_cost_usd_monthly: estCost }),
      JSON.stringify({ llm_calls: 1, usage: usage || null, cost_usd: 0 }),
      channelId,
      traceId,
      nowIso,
    ).run().catch(() => {});

    const created = await createForgeProposal(env.DB, {
      channelId,
      lab,
      titleAr: String(proposalSpec.title_ar),
      summaryAr: String(proposalSpec.summary_ar),
      proposerEmployeeId: proposerEmp,
      evidenceIds: [traceId, ...(Array.isArray(proposalSpec.evidence_ids) ? proposalSpec.evidence_ids : [])],
      targetToolId: String(proposalSpec.target_tool_id || `forge.${lab}.auto_tool`),
      metadata: {
        agent_authored: true,
        discovery_trace_id: traceId,
        discovery_provider: provider,
        discovery_model: model,
        routing_tier: routingPlan.routing_tier,
        target_file_path: safeTargetPath,
        pricing_tier: pricingTier,
        estimated_cost_usd_monthly: estCost,
        roi_rationale_ar: String(proposalSpec.roi_rationale_ar || '').slice(0, 260),
        implementation_plan_ar: String(proposalSpec.implementation_plan_ar || '').slice(0, 600),
        auto_spend_allowed: false,
      },
    });
    const {
      deliverForgeProposalToFounderImmediately,
      drainQueuedForgeProposalsToGate1,
    } = await import("../../_omega-forge-core.js");
    const delivery = await deliverForgeProposalToFounderImmediately(env.DB, env, created.proposal_id, {
      sendTelegram: Boolean(sendTelegramGate1),
    }).catch((err) => ({ ok: false, delivered: false, status: 'DELIVERY_FAILED_RETRY_SCHEDULED', error: String(err?.message || err) }));

    const learningRec = await recordAutonomousLearning(env.DB, {
      channelId,
      employeeId: proposerEmp,
      problemContextAr: `اكتشاف ذاتي لـ OMEGA FORGE (${created.proposal_id}): ${String(proposalSpec.title_ar).slice(0, 120)}`,
      lessonAr: String(proposalSpec.lesson_ar || proposalSpec.summary_ar).slice(0, 420),
      evidenceIds: [traceId, created.proposal_id],
      confidence: 0.85,
      sourceTraceId: traceId,
    }).catch(() => null);

    // Also immediately deliver any other pending historical proposals (zero daily cap!)
    const drained = await drainQueuedForgeProposalsToGate1(env.DB, env, {
      channelId,
      sendTelegram: Boolean(sendTelegramGate1),
    }).catch(() => null);

    const tgMessageId = delivery?.telegram_message_id ?? null;

    return jsonResponse(200, {
      ok: true,
      proposal_id: created.proposal_id,
      stage: delivery?.stage || 'GATE1_IDEA_PENDING',
      gate1_notified: Boolean(tgMessageId),
      telegram_message_id: tgMessageId,
      delivery_status: delivery?.status || null,
      drained_pending_count: Number(drained?.delivered_count || 0),
      discovery_trace_id: traceId,
      provider,
      model,
      routing_tier: routingPlan.routing_tier,
      routing_reason: routingPlan.routing_reason,
      lab,
      proposer_employee_id: proposerEmp,
      title_ar: proposalSpec.title_ar,
      target_file_path: safeTargetPath,
      pricing_tier: pricingTier,
      estimated_cost_usd_monthly: estCost,
      autonomous_learning_id: learningRec?.experience_id || null,
      cost_usd: 0,
    });
  }

  if (action === 'deliver_pending_forge_proposals') {
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const { drainQueuedForgeProposalsToGate1 } = await import("../../_omega-forge-core.js");
    const result = await drainQueuedForgeProposalsToGate1(env.DB, env, {
      channelId,
      sendTelegram: body.send_telegram !== false,
      limit: Number(body.limit || 20),
    });
    return jsonResponse(200, { ok: Boolean(result?.ok), channel_id: channelId, ...result });
  }

  if (action === 'forge_get_proposal') {
    const { ensureForgeTables } = await import("../../_omega-forge-core.js");
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    if (!proposalId) return jsonResponse(400, { ok: false, error: 'proposal_id required' });
    const row = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!row) return jsonResponse(404, { ok: false, error: 'PROPOSAL_NOT_FOUND' });
    return jsonResponse(200, {
      ok: true,
      proposal: {
        ...row,
        metadata: extractJsonSafe(row.metadata_json) || {},
        evidence_ids: extractJsonSafe(row.evidence_ids_json) || [],
      },
    });
  }

  if (action === 'forge_attach_pr_and_notify_gate2') {
    const { buildForgeGate2TelegramMessage, ensureForgeTables } = await import("../../_omega-forge-core.js");
    const { configuredPrivateFounderChat } = await import("../../_omega-telegram-acceptance-report.js");
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    const prNumber = Number(body.pr_number || 0);
    const commitSha = String(body.commit_sha || '').trim();
    const ciStatus = String(body.ci_status || 'GREEN').trim();
    const visionScore = (body.vision_score !== undefined && body.vision_score !== null && body.vision_score !== '' && Number.isFinite(Number(body.vision_score)))
      ? Number(body.vision_score)
      : null;
    if (!proposalId || !prNumber || !/^[0-9a-f]{7,40}$/i.test(commitSha)) {
      return jsonResponse(400, { ok: false, error: 'proposal_id, pr_number, and valid commit_sha are required' });
    }
    const row = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!row) return jsonResponse(404, { ok: false, error: 'PROPOSAL_NOT_FOUND' });
    const epicMilestone = body.epic_milestone && typeof body.epic_milestone === 'object' ? body.epic_milestone : null;
    const reviewerAgentId = body.reviewer_agent_id ? String(body.reviewer_agent_id).trim() : null;
    const reviewVerdict = body.review_verdict ? String(body.review_verdict).trim() : null;
    const testProofSummary = body.test_proof_summary ? String(body.test_proof_summary).trim() : null;
    const repairAttempt = Number(body.ci_repair_attempt || 0);
    const ciFailureDiagnosis = body.ci_failure_diagnosis ? String(body.ci_failure_diagnosis).slice(0, 600) : null;
    const ciControlsRunUrl = body.ci_controls_run_url ? String(body.ci_controls_run_url).slice(0, 240) : null;
    const prevMeta = (() => { try { return JSON.parse(row.metadata_json || '{}'); } catch { return {}; } })();
    const nextMeta = {
      ...prevMeta,
      ...(epicMilestone ? { epic_milestone: epicMilestone } : {}),
      ...(reviewerAgentId ? { reviewer_agent_id: reviewerAgentId, review_verdict: reviewVerdict || 'PASS' } : {}),
      ...(testProofSummary ? { test_proof_summary: testProofSummary } : {}),
      ...(repairAttempt > 0 ? { ci_repair_attempts: Math.max(Number(prevMeta.ci_repair_attempts || 0), repairAttempt) } : {}),
      ...(ciFailureDiagnosis ? { last_ci_repair_diagnosis: ciFailureDiagnosis } : {}),
      ...(ciControlsRunUrl ? { ci_controls_run_url: ciControlsRunUrl } : {}),
    };
    await env.DB.prepare(
      "UPDATE omega_forge_proposals SET stage = 'GATE2_MERGE_PENDING', pr_number = ?, pr_commit_sha = ?, metadata_json = ?, updated_at = ? WHERE id = ?"
    ).bind(prNumber, commitSha, JSON.stringify(nextMeta), new Date().toISOString(), proposalId).run();

    const g2Msg = buildForgeGate2TelegramMessage(row, {
      prNumber,
      commitSha,
      visionScore,
      ciStatus,
      epicMilestone,
      reviewerAgentId,
      reviewVerdict,
      testProofSummary,
      repairAttempt,
    });
    let tgMessageId = null;
    const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    const founderChat = configuredPrivateFounderChat(env);
    if (token && founderChat) {
      const sendOne = async (payload) => {
        const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        });
        return r.json().catch(() => ({ ok: false }));
      };
      let sent = await sendOne({ chat_id: founderChat, ...g2Msg });
      if (!sent?.ok) {
        const plain = { ...g2Msg };
        delete plain.parse_mode;
        sent = await sendOne({ chat_id: founderChat, ...plain });
      }
      tgMessageId = sent?.result?.message_id ?? null;
    }
    return jsonResponse(200, {
      ok: true,
      proposal_id: proposalId,
      stage: 'GATE2_MERGE_PENDING',
      pr_number: prNumber,
      commit_sha: commitSha,
      ci_status: ciStatus,
      ci_repair_attempts: Number(nextMeta.ci_repair_attempts || 0),
      telegram_message_id: tgMessageId,
    });
  }

  if (action === 'forge_reconcile_and_merge_approved_pr') {
    const {
      ensureForgeTables,
      mergeForgeApprovedPr,
      resolveLiveCommitCiStatus,
    } = await import("../../_omega-forge-core.js");
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    const expectedSha = String(body.expected_sha || '').trim();
    const prNumber = Number(body.pr_number || 0);
    if (!proposalId || !expectedSha || prNumber <= 0) {
      return jsonResponse(400, { ok: false, error: 'proposal_id, pr_number, and expected_sha are required' });
    }
    const prop = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!prop || prop.stage !== 'CANARY' || Number(prop.pr_number) !== prNumber || String(prop.pr_commit_sha || '') !== expectedSha) {
      return jsonResponse(409, { ok: false, code: 'PROPOSAL_NOT_FOUNDER_GATE2_CANARY', stage: prop?.stage || null });
    }
    const appr = await env.DB.prepare(
      `SELECT idempotency_key, verdict, commit_sha, ci_status, created_at
         FROM omega_forge_approvals
        WHERE proposal_id = ? AND gate = 'g2' AND action = 'approve' AND verdict = 'APPROVED_MERGE_CANARY' AND commit_sha = ?
        ORDER BY created_at DESC LIMIT 1`
    ).bind(proposalId, expectedSha).first().catch(() => null);
    if (!appr) {
      return jsonResponse(409, { ok: false, code: 'FOUNDER_GATE2_APPROVAL_RECEIPT_MISSING' });
    }
    const ciStatus = await resolveLiveCommitCiStatus(expectedSha, env);
    if (ciStatus !== 'GREEN') {
      return jsonResponse(409, { ok: false, code: 'LIVE_CI_NOT_GREEN', ci_status: ciStatus });
    }
    const mergeRes = await mergeForgeApprovedPr(env, {
      prNumber,
      expectedSha,
      proposalId,
    });
    return jsonResponse(mergeRes?.ok ? 200 : 502, {
      ok: Boolean(mergeRes?.ok),
      proposal_id: proposalId,
      pr_number: prNumber,
      expected_sha: expectedSha,
      founder_approval_key: appr.idempotency_key,
      founder_approved_at: appr.created_at,
      ci_status: ciStatus,
      merge_result: mergeRes,
      spend_usd: 0,
    });
  }

  if (action === 'forge_record_ci_repair_status') {
    const {
      advanceForgeProposalStage,
      ensureForgeTables,
      recordForgeProductionOutcomeMeasurement,
      registerForgeTool,
    } = await import("../../_omega-forge-core.js");
    const { configuredPrivateFounderChat } = await import("../../_omega-telegram-acceptance-report.js");
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    if (!proposalId) return jsonResponse(400, { ok: false, error: 'proposal_id is required' });
    const row = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!row) return jsonResponse(404, { ok: false, error: 'PROPOSAL_NOT_FOUND' });
    const prevMeta = (() => { try { return JSON.parse(row.metadata_json || '{}'); } catch { return {}; } })();
    const attempts = Math.max(Number(prevMeta.ci_repair_attempts || 0), Number(body.ci_repair_attempts || 0));
    const statusLabel = String(body.status || 'CI_REPAIR_RECORDED').trim();
    const diagnosis = String(body.diagnosis || '').slice(0, 600);
    const nextMeta = {
      ...prevMeta,
      ci_repair_attempts: attempts,
      last_ci_repair_status: statusLabel,
      last_ci_repair_diagnosis: diagnosis,
      last_ci_repair_at: new Date().toISOString(),
    };
    await env.DB.prepare(
      'UPDATE omega_forge_proposals SET metadata_json = ?, updated_at = ? WHERE id = ?'
    ).bind(JSON.stringify(nextMeta), new Date().toISOString(), proposalId).run();

    // P0-5: When Gate-2-approved PR merge is verified, register tool in `omega_forge_tools` (`0 -> 1`) and record initial production measurement!
    let registeredTool = null;
    let initialOutcome = null;
    if (statusLabel === 'PR_MERGED_TO_MAIN_VERIFIED') {
      const targetToolId = String(row.target_tool_id || `forge.${row.lab || 'intelligence'}.${proposalId.toLowerCase()}`);
      const entrypoint = String(prevMeta.target_file_path || `forge/data_tools/${targetToolId.split('.').pop()}.mjs`);
      registeredTool = await registerForgeTool(env.DB, {
        tool_id: targetToolId,
        version: '1.0.0',
        lab: row.lab || 'intelligence',
        category: 'skills',
        entrypoint,
        status: 'PRODUCTION',
        canary_pct: 100,
        license: 'internal-mit',
        cost_usd_per_call: 0,
        permissions: ['d1_read_only', 'cooldown_self_heal'],
        resource_admission: { cost_usd: 0, requires_founder_budget: false },
        provenance: {
          proposal_id: proposalId,
          pr_number: row.pr_number || null,
          pr_commit_sha: row.pr_commit_sha || null,
          merge_diagnosis: diagnosis,
          gate2_verified: true,
        },
      }).catch(() => null);
      if (row.stage === 'CANARY') {
        await advanceForgeProposalStage(env.DB, proposalId, 'PRODUCTION').catch(() => {});
      }
      if (body.record_initial_outcome !== false) {
        const degradedNow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_provider_health WHERE status != 'HEALTHY'`).first().catch(() => ({ cnt: 0 }));
        const staleNow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_external_reconciliation WHERE channel_id = ? AND status IN ('PENDING','PENDING_OUTCOME','INPROGRESS') AND COALESCE(external_ref_id,'') = ''`).bind(row.channel_id || 'tamanina_space').first().catch(() => ({ cnt: 0 }));
        initialOutcome = await recordForgeProductionOutcomeMeasurement(env.DB, {
          proposalId,
          toolId: targetToolId,
          channelId: row.channel_id || 'tamanina_space',
          metricsBefore: { merge_state: 'CANARY', pr_number: row.pr_number || null },
          metricsAfter: { registered_in_forge_tools: Boolean(registeredTool?.ok), degraded_providers: Number(degradedNow?.cnt || 0), stale_locks: Number(staleNow?.cnt || 0) },
          verdict: registeredTool?.ok ? 'PRODUCTION_ACTIVATED_VERIFIED' : 'REGISTRATION_RETRY_NEEDED',
        }).catch(() => null);
      }
    }

    let tgMessageId = null;
    if (body.notify_founder_ar) {
      const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
      const founderChat = configuredPrivateFounderChat(env);
      if (token && founderChat) {
        const sent = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: founderChat, text: String(body.notify_founder_ar).slice(0, 3500) }),
          signal: AbortSignal.timeout(10000),
        }).then((r) => r.json().catch(() => null)).catch(() => null);
        tgMessageId = sent?.result?.message_id ?? null;
      }
    }
    return jsonResponse(200, {
      ok: true,
      proposal_id: proposalId,
      ci_repair_attempts: attempts,
      status: statusLabel,
      registered_tool: registeredTool,
      initial_outcome_measurement: initialOutcome,
      telegram_message_id: tgMessageId,
    });
  }

  if (action === 'preview_claim_delivery') {
    const { claimPreviewDelivery } = await import("../../_omega-preview-delivery.js");
    const result = await claimPreviewDelivery(env.DB, env, body);
    return jsonResponse(result.ok ? 200 : 400, result);
  }

  if (action === 'preview_settle_delivery') {
    const { settlePreviewDelivery } = await import("../../_omega-preview-delivery.js");
    const result = await settlePreviewDelivery(env.DB, body);
    return jsonResponse(result.ok ? 200 : 400, result);
  }

  if (action === 'preview_list_deliveries') {
    const { listPreviewDeliveries } = await import("../../_omega-preview-delivery.js");
    const result = await listPreviewDeliveries(env.DB, {
      episodeId: body.episode_id || '',
      limit: body.limit || 20,
    });
    return jsonResponse(200, result);
  }

  if (action === 'record_founder_intervention') {
    const { recordFounderIntervention } = await import("../../_omega-preview-delivery.js");
    const result = await recordFounderIntervention(env.DB, body);
    return jsonResponse(200, result);
  }

  if (action === 'controlled_integration_proof_turn') {
    const { callGeminiCreator } = await import("../../_creator-core.js");
    const prompt = String(body.prompt || '').trim();
    const employeeId = String(body.employee_id || 'AGT-01').trim();
    const capability = String(body.capability || 'controlled_integration_proof').trim().slice(0, 64);
    if (!prompt || prompt.length > 10000) return jsonResponse(400, { ok: false, error: 'INVALID_PROMPT' });
    // Stateless isolated inference ($0.00 free tier only, zero live D1 mutations!)
    const res = await callGeminiCreator(env, prompt, {
      db: null,
      channelId: 'tamanina_space',
      employeeId,
      capability,
      maxTokens: Number.isFinite(Number(body.max_tokens)) ? Math.min(2048, Math.max(256, Number(body.max_tokens))) : 900,
      jsonMode: body.json_mode !== false,
      thinkingLevel: 'low',
      temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.5,
      forbidGroq: true,
      checkpointOnDualFailure: false,
    });
    const responseId = res?.provider_response?.response_id || res?.response_id || res?.dual_trace_id || res?.trace_id || null;
    const costUsd = Number(res?.provider_response?.usage?.cost_usd ?? res?.cost_usd ?? 0);
    if (!res?.text || !responseId || costUsd !== 0) {
      return jsonResponse(503, {
        ok: false,
        error: 'CONTROLLED_PROOF_PROVIDER_UNAVAILABLE',
        model: res?.model || null,
        provider: res?.provider || null,
      });
    }
    return jsonResponse(200, {
      ok: true,
      employee_id: employeeId,
      text: res.text,
      model: res.model || res.provider_response?.model || null,
      provider: res.provider || res.provider_response?.provider || null,
      response_id: responseId,
      trace_id: res.dual_trace_id || res.trace_id || null,
      cost_usd: 0,
    });
  }
  return null;
}
