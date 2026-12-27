/**
 * P2Media Clean Architecture — OMEGA Control Telegram Live & Concurrency Verification Router (Application)
 * =====================================================================
 */

import {
  outbound as fetch,
} from '../../_studio-transport.js';
import {
  getCanonicalEmployee,
  jsonResponse,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  sendPrivateFounderAcceptanceReport,
} from '../../_omega-telegram-acceptance-report.js';
import {
  buildDailyFounderIntelligenceBriefAr,
} from '../../_omega-founder-daily-brief.js';
import {
  handleHumanDirectorMessage,
} from '../telegram/handle-human-director-message-use-case.js';
import {
  evaluateTelegramCognitiveVerification,
} from '../../_domain/telegram/telegram-policies.js';
import {
  clearProviderCooldown,
  getProviderHealth,
} from '../../_omega-dual-intelligence.js';
import {
  getOmegaActivationState,
} from '../../_omega-live-orchestrator.js';

export async function handleOmegaControlTelegramVerificationAction({ env, body, action }) {
  if (action === 'verify_telegram_live') {
    const scenario = String(body?.scenario || 'tg_gemini_live').trim().toLowerCase();
    const corr = createCorrelationId('OMG-TG-E2E');
    const startedAt = Date.now();
    const botToken = String(env.CREATOR_TELEGRAM_BOT_TOKEN || '').trim();
    const sha = String(env.CF_PAGES_COMMIT_SHA || '').trim();
    const allowedTgModels = String(env.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS || env.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL || '')
      .split(',').map((m) => m.trim()).filter(Boolean);
    const reqGemModel = String(body?.preferred_gemini_model || '').trim();
    const effectiveEnv = (reqGemModel && allowedTgModels.includes(reqGemModel))
      ? { ...env, P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: reqGemModel }
      : env;

    const runScenarioTurn = async ({
      scenarioName,
      userText,
      expectedProvider,
      requireFailover = false,
      allowFailover = false,
      injectGeminiFaultStatus = null,
      injectSandbaseFaultStatus = null,
    }) => {
      const s0 = Date.now();
      const sCorr = `${corr}-${scenarioName.toUpperCase()}`;
      const priorHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
      const customFetch = (injectGeminiFaultStatus || injectSandbaseFaultStatus)
        ? async (url, opts) => {
            const urlStr = String(url || '');
            if (injectGeminiFaultStatus && urlStr.includes('generativelanguage.googleapis.com')) {
              return new Response(
                JSON.stringify({ error: { code: injectGeminiFaultStatus, message: `Controlled verification fault HTTP ${injectGeminiFaultStatus}` } }),
                { status: injectGeminiFaultStatus, headers: { 'content-type': 'application/json', 'retry-after': '120' } }
              );
            }
            if (injectSandbaseFaultStatus && urlStr.includes('sandbase.ai')) {
              return new Response(
                JSON.stringify({ error: { code: injectSandbaseFaultStatus, message: `Controlled verification fault HTTP ${injectSandbaseFaultStatus}` } }),
                { status: injectSandbaseFaultStatus, headers: { 'content-type': 'application/json' } }
              );
            }
            return fetch(url, opts);
          }
        : null;

      let directorRes;
      let cooldownObserved = null;
      try {
        directorRes = await handleHumanDirectorMessage(effectiveEnv, {
          channelId: 'tamanina_space',
          userText,
          telegramChatId: null,
          lockedEmployeeId: 'AGT-10',
          trustedOperator: true,
          founderExecutiveAuthorized: true,
          fetchImpl: customFetch,
          telegramExecutive: {
            update_id: Date.now(),
            hosted: true,
            correlation_id: sCorr,
          },
        }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));

        if (injectGeminiFaultStatus) {
          const afterHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
          cooldownObserved = Boolean(afterHealth?.cooldown_active && afterHealth?.last_error_code === `GEMINI_HTTP_${injectGeminiFaultStatus}`);
        }
      } finally {
        // Restore simulated fault cooldown so production traffic is never poisoned by controlled fault injection.
        if (injectGeminiFaultStatus && !priorHealth?.cooldown_active) {
          await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
        }
        if (injectSandbaseFaultStatus) {
          await clearProviderCooldown(env.DB, 'sandbase').catch(() => {});
          await clearProviderCooldown(env.DB, 'deepseek_free').catch(() => {});
        }
      }

      const latencyMs = Date.now() - s0;
      const traceRow = directorRes?.trace_id
        ? await env.DB.prepare(
            `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                    final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
               FROM omega_execution_traces
              WHERE execution_id = ? LIMIT 1`
          ).bind(directorRes.trace_id).first().catch(() => null)
        : null;

      const verdict = evaluateTelegramCognitiveVerification(directorRes, traceRow, {
        expectedProvider,
        expectedEmployeeId: 'AGT-10',
        expectedEmployeeNameAr: 'طارق',
        requireFailover,
        allowFailover,
        requireKnowledgeRetrieval: true,
        requireZeroCost: true,
      });

      const scenarioResult = {
        ok: verdict.ok && (injectGeminiFaultStatus ? cooldownObserved === true : true),
        scenario: scenarioName,
        correlation_id: sCorr,
        deployed_commit_sha: sha,
        verified_at: new Date().toISOString(),
        latency_ms: latencyMs,
        cooldown_verified: cooldownObserved,
        failures: [
          ...verdict.failures,
          ...(injectGeminiFaultStatus && cooldownObserved !== true ? ['SIMULATED_GEMINI_COOLDOWN_NOT_OBSERVED'] : []),
        ],
        ...verdict.verified_summary,
        reply_preview_ar: String(directorRes?.reply_ar || directorRes?.reply || '').slice(0, 360),
      };

      const auditSaved = await writeOmegaAuditLog(env.DB, {
        actor: 'omega_telegram_verifier',
        action: 'TELEGRAM_E2E_SCENARIO',
        channelId: 'tamanina_space',
        correlationId: sCorr,
        outcome: scenarioResult.ok ? 'PASS' : 'FAIL',
        detail: scenarioResult,
      }).catch(() => null);
      scenarioResult.audit_id = auditSaved?.id || null;
      return scenarioResult;
    };

    if (scenario === 'tg_gemini_live') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_gemini_live',
        userText: 'اعطيني ملخص تنفيذي سريع من سطرين لحالة قناة طمأنينة وضوابط النص القرآني فيها بناءً على البيانات والذاكرة المحملة أمامك مباشرة بدون استدعاء أدوات إضافية.',
        expectedProvider: 'google_gemini',
        requireFailover: false,
        allowFailover: false,
      });
      return jsonResponse(200, res);
    }

    if (scenario === 'tg_deepseek_live') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_deepseek_live',
        userText: 'اعطيني ملخص تنفيذي سريع من سطرين لأهم ضوابط قناة طمأنينة الإبداعية والدينية بناءً على الذاكرة والبيانات المحملة أمامك مباشرة بدون استدعاء أدوات إضافية.',
        expectedProvider: 'sandbase_deepseek_free',
        requireFailover: true,
        allowFailover: true,
        injectGeminiFaultStatus: 429,
      });
      return jsonResponse(200, res);
    }

    if (scenario === 'tg_fallback_gem_to_ds') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_fallback_gem_to_ds',
        userText: 'اذكر في سطرين فقط أولويتنا الحالية في قناة طمأنينة بناءً على الذاكرة المحملة أمامك مباشرة بدون استدعاء أدوات إضافية.',
        expectedProvider: 'sandbase_deepseek_free',
        requireFailover: true,
        allowFailover: true,
        injectGeminiFaultStatus: 503,
      });
      return jsonResponse(200, res);
    }

    if (scenario === 'tg_recovery_ds_to_gem') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_recovery_ds_to_gem',
        userText: 'أكد في سطرين أن المسار الأساسي عاد للعمل على قناة طمأنينة واذكر قاعدة واحدة من ذاكرة القناة المحملة أمامك بدون استدعاء أدوات إضافية.',
        expectedProvider: 'google_gemini',
        requireFailover: false,
        allowFailover: false,
        injectSandbaseFaultStatus: 503,
      });
      return jsonResponse(200, res);
    }

    // Final aggregation & Telegram report delivery (`scenario === 'finalize_report'`)
    const tgApi = async (method) => {
      if (!botToken) return { ok: false, error: 'BOT_TOKEN_MISSING' };
      try {
        const r = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
          method: 'GET',
          signal: AbortSignal.timeout(10000),
        });
        const j = await r.json().catch(() => null);
        return { ok: Boolean(r.ok && j?.ok), status: r.status, result: j?.result || null, description: j?.description || null };
      } catch (err) {
        return { ok: false, error: String(err?.message || err).slice(0, 120) };
      }
    };

    const [meRes, whRes, actState, briefRes, existingQuarantine] = await Promise.all([
      tgApi('getMe'),
      tgApi('getWebhookInfo'),
      getOmegaActivationState(env.DB, env, { readOnly: true }).catch(() => null),
      buildDailyFounderIntelligenceBriefAr(env, { channelId: 'tamanina_space' }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
      env.DB.prepare("SELECT id FROM omega_audit_log WHERE action = 'TELEGRAM_E2E_FALSE_POSITIVE_QUARANTINE' LIMIT 1").first().catch(() => null),
    ]);

    // Formally quarantine historical false-positive OMG-AUD-9A9AAB70 (OMG-TRC-95088AAF BLOCKED) once in D1.
    if (!existingQuarantine?.id) {
      await writeOmegaAuditLog(env.DB, {
        actor: 'omega_telegram_verifier',
        action: 'TELEGRAM_E2E_FALSE_POSITIVE_QUARANTINE',
        channelId: 'tamanina_space',
        correlationId: corr,
        outcome: 'QUARANTINED',
        detail: {
          quarantined_audit_id: 'OMG-AUD-9A9AAB70',
          quarantined_telegram_message_id: 754,
          failed_trace_id: 'OMG-TRC-95088AAF',
          failed_trace_status: 'BLOCKED',
          failed_trace_reason: 'GEMINI_QUOTA_CHECKPOINT_UNVERIFIED',
          root_cause: 'Legacy verify_telegram_live checked reply length > 15 without verifying execution_kind, model_verified, provider, response_id, or absence of BLOCKED/system failure text.',
          remediation_commit_sha: sha,
        },
      }).catch(() => {});
    }

    const requiredScenarios = ['tg_gemini_live', 'tg_deepseek_live', 'tg_fallback_gem_to_ds', 'tg_recovery_ds_to_gem'];
    const suppliedIds = body?.scenario_audit_ids && typeof body.scenario_audit_ids === 'object' ? body.scenario_audit_ids : {};
    const scenarioResults = {};
    for (const name of requiredScenarios) {
      const aid = String(suppliedIds[name] || '').trim();
      let row = null;
      if (aid) {
        row = await env.DB.prepare(
          `SELECT id, outcome, detail_json, created_at FROM omega_audit_log WHERE id = ? AND action = 'TELEGRAM_E2E_SCENARIO' LIMIT 1`
        ).bind(aid).first().catch(() => null);
      }
      if (!row) {
        scenarioResults[name] = { ok: false, scenario: name, failures: ['SCENARIO_AUDIT_MISSING'] };
      } else {
        let parsed = {};
        try { parsed = JSON.parse(row.detail_json || '{}'); } catch {}
        const traceRow = parsed?.trace_id
          ? await env.DB.prepare(
              `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                      final_decision_json, observed_outcome, fallback_reason
                 FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
            ).bind(parsed.trace_id).first().catch(() => null)
          : null;
        const recheck = evaluateTelegramCognitiveVerification(
          {
            reply_ar: parsed.reply_preview_ar || '',
            trace_id: parsed.trace_id,
            employee_id: parsed.employee_id,
            execution_kind: parsed.execution_kind,
            observed_outcome: parsed.observed_outcome,
            provider: parsed.provider,
            model: parsed.model,
            response_id: parsed.response_id,
            failover_triggered: parsed.failover_triggered,
            failover_reason: parsed.failover_reason,
            cost_usd: parsed.cost_usd,
            retrieved_knowledge_ids: parsed.retrieved_knowledge_ids,
            model_verified: parsed.ok === true && Boolean(parsed.response_id && parsed.model && parsed.provider),
            generated_reply_accepted: parsed.ok === true,
          },
          traceRow,
          {
            expectedProvider: (name === 'tg_gemini_live' || name === 'tg_recovery_ds_to_gem') ? 'google_gemini' : 'sandbase_deepseek_free',
            expectedEmployeeId: 'AGT-10',
            expectedEmployeeNameAr: 'طارق',
            requireFailover: (name === 'tg_deepseek_live' || name === 'tg_fallback_gem_to_ds'),
            allowFailover: (name === 'tg_deepseek_live' || name === 'tg_fallback_gem_to_ds'),
            requireKnowledgeRetrieval: true,
            requireZeroCost: true,
          }
        );
        scenarioResults[name] = {
          ...parsed,
          audit_id: row.id,
          ok: Boolean(row.outcome === 'PASS' && parsed.ok === true && recheck.ok),
          failures: [...new Set([...(parsed.failures || []), ...recheck.failures])],
        };
      }
    }

    const webhookUrl = String(whRes?.result?.url || '');
    const webhookPointsProd = webhookUrl === 'https://p2media-studio.pages.dev/api/telegram';
    const allScenariosPassed = requiredScenarios.every((k) => scenarioResults[k]?.ok === true);
    const failedScenarios = requiredScenarios.filter((k) => scenarioResults[k]?.ok !== true);
    const allPassed = Boolean(
      meRes.ok
      && webhookPointsProd
      && Boolean(env.CREATOR_TELEGRAM_WEBHOOK_SECRET)
      && actState?.operating_mode === 'LIVE_ADAPTIVE'
      && briefRes?.ok
      && allScenariosPassed
    );

    const fmtSc = (label, r) => [
      `• ${label}: ${r?.ok ? 'PASS ✅' : 'FAIL ❌'}`,
      `  المزود/النموذج: ${r?.provider || 'none'} / ${r?.model || 'none'} (${r?.execution_kind || 'BLOCKED'})`,
      `  إيصال التنفيذ: ${r?.trace_id || '-'} | إيصال المزود: ${r?.response_id || '-'}`,
      `  الذاكرة المسترجعة: ${(r?.retrieved_knowledge_ids || []).slice(0, 3).join(', ') || 'none'} | الزمن: ${r?.latency_ms ?? '-'}ms | التكلفة: $${Number(r?.cost_usd ?? 0).toFixed(2)}`,
      !r?.ok && r?.failures?.length ? `  سبب الرفض: ${r.failures.join(', ')}` : '',
    ].filter(Boolean).join('\n');

    const tgReportLines = [
      `${allPassed ? '✅' : '⚠️'} تقرير التحقق المعرفي الصارم لتليجرام (@${meRes?.result?.username || 'P2mediabot'})`,
      `• الإصدار الحي: \`${sha.slice(0, 10) || 'unknown'}\` | الوضع: ${actState?.operating_mode || 'UNKNOWN'} (${actState?.activation_basis || 'N/A'})`,
      `• البوت والـWebhook: ${meRes.ok ? 'متصل ✅' : 'خطأ ❌'} | ${webhookPointsProd ? 'الإنتاج ✅' : 'مختلف ⚠️'} | معلق: ${whRes?.result?.pending_update_count ?? '?'}`,
      `• حجر الإيجابية الكاذبة السابقة: OMG-AUD-9A9AAB70 / OMG-TRC-95088AAF (BLOCKED) -> QUARANTINED`,
      fmtSc('1) محادثة حية Gemini (طارق AGT-10)', scenarioResults.tg_gemini_live),
      fmtSc('2) محادثة حية DeepSeek عبر مسار تليجرام (429->SandBase)', scenarioResults.tg_deepseek_live),
      fmtSc('3) التحويل الثنائي Gemini->DeepSeek (503->SandBase)', scenarioResults.tg_fallback_gem_to_ds),
      fmtSc('4) الاسترداد الثنائي DeepSeek->Gemini (Live Recovery)', scenarioResults.tg_recovery_ds_to_gem),
      `• الموجز اليومي الذكي: ${briefRes?.ok ? 'جاهز ✅' : 'فشل ❌'} (${String(briefRes?.report_ar || '').length} حرفاً)`,
      `• النتيجة الصارمة (Fail-Closed): ${allPassed ? '🟢 4/4 اختبارات معرفية حية نجحت بإيصالات موثّقة وتكلفة $0.00' : `🔴 فشل/غير مكتمل (${failedScenarios.join(', ')}) — ممنوع إعلان 100%`}`,
    ];

    const delivery = await sendPrivateFounderAcceptanceReport(env, tgReportLines.join('\n').slice(0, 3900)).catch((e) => ({
      ok: false, error: String(e?.message || e).slice(0, 120),
    }));

    const summary = {
      ok: Boolean(allPassed && delivery?.ok),
      strict_fail_closed: true,
      correlation_id: corr,
      verified_at: new Date().toISOString(),
      deployed_commit_sha: sha,
      total_latency_ms: Date.now() - startedAt,
      bot: { ok: meRes.ok, username: meRes?.result?.username || null, id: meRes?.result?.id || null },
      webhook: {
        ok: webhookPointsProd,
        url: webhookUrl,
        secret_configured: Boolean(env.CREATOR_TELEGRAM_WEBHOOK_SECRET),
        founder_chat_configured: Boolean(env.CREATOR_TELEGRAM_CHAT_ID || env.TELEGRAM_FOUNDER_CHAT_ID),
        pending_update_count: whRes?.result?.pending_update_count ?? null,
        last_error_date: whRes?.result?.last_error_date ?? null,
        last_error_message: whRes?.result?.last_error_message || null,
      },
      activation: {
        operating_mode: actState?.operating_mode || null,
        activation_basis: actState?.activation_basis || null,
        standing_authorization_active: Boolean(actState?.standing_authorization_active),
        last_known_good_commit_sha: actState?.last_known_good_commit_sha || null,
      },
      scenarios: scenarioResults,
      failed_scenarios: failedScenarios,
      daily_brief_test: { ok: Boolean(briefRes?.ok), report_chars: String(briefRes?.report_ar || '').length },
      telegram_delivery: {
        ok: Boolean(delivery?.ok),
        status: delivery?.status || null,
        message_id: delivery?.message_id || null,
        chat_id_verified: Boolean(delivery?.ok),
      },
      total_cost_usd: 0,
    };

    const finalAudit = await writeOmegaAuditLog(env.DB, {
      actor: 'omega_telegram_verifier',
      action: 'TELEGRAM_LIVE_E2E_VERIFICATION',
      channelId: 'tamanina_space',
      correlationId: corr,
      outcome: summary.ok ? 'PASS' : 'FAIL',
      detail: summary,
    }).catch(() => null);
    summary.audit_id = finalAudit?.id || null;

    return jsonResponse(200, summary);
  }
  if (action === 'stress_test_telegram_20') {
    const runId = String(body?.run_id || createCorrelationId('OMG-TG-S20')).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    const batchParam = body?.batch_index;
    const sha = String(env.CF_PAGES_COMMIT_SHA || '').trim();

    const STRESS_BATCHES = [
      // Batch 0: 5 consecutive deterministic live operational queries (0 LLM calls, < 2s, live D1 ground truth)
      [
        { idx: 1, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'يا طارق، عايز تحديث مباشر عن حالة المؤسسة دلوقتي وإيه المهام المكتملة والمعلقة وليه؟' },
        { idx: 2, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'إيه آخر حالة الوردية النهارده والمجلس والتفويض القائم؟' },
        { idx: 3, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'قولي تفاصيل المهام المعلقة والعقبات التقنية الحالية في المؤسسة' },
        { idx: 4, kind: 'deterministic', emp: 'AGT-01', nameAr: 'كريم', hosted: false, text: 'إيه وضع الإنتاج وجدول الوردية الحالية لقناة طمأنينة؟' },
        { idx: 5, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'ملخص حالة الموظفين والمهام اللي اتنفذت واللي لسه شغالة دلوقتي' },
      ],
      // Batch 1: 5 consecutive live multi-employee cognitive turns (natural live routing: Gemini -> Production Workers AI -> SandBase)
      [
        { idx: 6, kind: 'cognitive_live', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'اقترح زاوية افتتاحية قوية لمدة 3 ثوانٍ لحلقة شورت جديدة عن السكينة عند الشدة بدون استدعاء أدوات إضافية.' },
        { idx: 7, kind: 'cognitive_live', emp: 'AGT-01', nameAr: 'كريم', hosted: false, text: 'ما أولويتك التحريرية الأولى لرفع احتفاظ الجمهور في قناة طمأنينة الأسبوع القادم بناءً على ذاكرتك بدون أدوات؟' },
        { idx: 8, kind: 'cognitive_live', emp: 'AGT-03', nameAr: 'سلمى', hosted: false, text: 'اقترحي فكرة هوك بصري هادئ لآخر 3 ثوانٍ في شورت تأملي ليلي بناءً على خبراتك بدون أدوات.' },
        { idx: 9, kind: 'cognitive_live', emp: 'AGT-04', nameAr: 'عمر', hosted: false, text: 'ما أهم قاعدة في إيقاع المونتاج والصوتيات تحافظ على روح طمأنينة بدون ملل؟ أجب من خبرتك مباشرة.' },
        { idx: 10, kind: 'cognitive_live', emp: 'AGT-11', nameAr: 'ليلى', hosted: false, text: 'اذكري أهم شرطين في مراجعة الجودة والأصالة الدينية قبل نشر أي حلقة لطمأنينة من خبرتك مباشرة.' },
      ],
      // Batch 2: 5 consecutive controlled Gemini HTTP 429 interactive failovers -> Dedicated Production Workers AI ($0.00)
      [
        { idx: 11, kind: 'failover_workers_ai', emp: 'AGT-10', nameAr: 'طارق', hosted: false, injectGemini: 429, text: 'كيف نوازن بين سرعة التنفيذ وجودة المحتوى في طمأنينة في سطرين فقط بدون أدوات؟' },
        { idx: 12, kind: 'failover_workers_ai', emp: 'AGT-02', nameAr: 'مروان', hosted: false, injectGemini: 429, text: 'ما نوع المواضيع الروحية التي تناسب وقت المساء للمشاهد العربي في سطرين بدون أدوات؟' },
        { idx: 13, kind: 'failover_workers_ai', emp: 'AGT-05', nameAr: 'يارا', hosted: false, injectGemini: 429, text: 'ما أهم قاعدة تصميمية لوضوح نص الغلاف المصغر على الموبايل في سطرين بدون أدوات؟' },
        { idx: 14, kind: 'failover_workers_ai', emp: 'AGT-06', nameAr: 'نور', hosted: false, injectGemini: 429, text: 'اقترحي جملة ختامية دافئة تشجع التعليق الصادق في طمأنينة في سطرين بدون أدوات.' },
        { idx: 15, kind: 'failover_workers_ai', emp: 'AGT-08', nameAr: 'آدم', hosted: false, injectGemini: 429, text: 'ما أفضل لوحة ألوان هادئة تعبر عن الطمأنينة الليلية في سطرين بدون أدوات؟' },
      ],
      // Batch 3: 3 consecutive hosted failovers (Gemini 503 -> SandBase DeepSeek free)
      [
        { idx: 16, kind: 'failover_hosted', emp: 'AGT-10', hosted: true, injectGemini: 503, text: 'ما الفرق بين التحقق الدقيق والرد السريع في إدارة القناة في سطرين بدون أدوات؟' },
        { idx: 17, kind: 'failover_hosted', emp: 'AGT-07', hosted: true, injectGemini: 503, text: 'ما دور الإيقاع الصوتي الهادئ في ثبات الانتباه خلال أول 5 ثوانٍ في سطرين بدون أدوات؟' },
        { idx: 18, kind: 'failover_hosted', emp: 'AGT-09', hosted: true, injectGemini: 503, text: 'ما أهم مؤشر أداء نتابعه بعد أول ساعتين من نشر شورت جديد في سطرين بدون أدوات؟' },
      ],
      // Batch 4: 2 consecutive double-fault hosted failovers (Gemini 429 + SandBase 503 -> Production Workers AI safety net)
      [
        { idx: 19, kind: 'failover_double_fault', emp: 'AGT-12', hosted: true, injectGemini: 429, injectSandbase: 503, text: 'كيف نضمن ثبات التشغيل السحابي المستقل بدون اعتماد على أجهزة محلية في سطرين بدون أدوات؟' },
        { idx: 20, kind: 'failover_double_fault', emp: 'AGT-13', hosted: true, injectGemini: 429, injectSandbase: 503, text: 'ما أهم مبدأ في حفظ الدروس المستفادة للموظفين بدون تكرار الأخطاء في سطرين بدون أدوات؟' },
      ],
    ];

    if (String(batchParam) === 'finalize') {
      const rows = (await env.DB.prepare(
        `SELECT id, correlation_id, outcome, detail_json, created_at
           FROM omega_audit_log
          WHERE action = 'TELEGRAM_STRESS20_BATCH' AND correlation_id LIKE ?
          ORDER BY created_at ASC LIMIT 10`
      ).bind(`${runId}-B%`).all().catch(() => ({ results: [] })))?.results || [];

      const byIdx = new Map();
      for (const r of rows) {
        let d = null;
        try { d = JSON.parse(r.detail_json || '{}'); } catch {}
        for (const item of (d?.messages || [])) {
          if (Number.isInteger(item?.idx)) byIdx.set(item.idx, item);
        }
      }
      const allMsgs = [...byIdx.values()].sort((a, b) => a.idx - b.idx);
      const latencies = allMsgs.map((m) => Number(m.latency_ms || 0)).filter(Number.isFinite).sort((a, b) => a - b);
      const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor((arr.length - 1) * p))] : null);
      const passedCount = allMsgs.filter((m) => m.ok === true).length;
      const factualPassed = allMsgs.filter((m) => m.factual_ok === true).length;
      const failoverAttempted = allMsgs.filter((m) => m.failover_expected || m.failover_triggered).length;
      const failoverSucceeded = allMsgs.filter((m) => (m.failover_expected || m.failover_triggered) && m.ok === true && m.failover_triggered === true).length;
      const providerBreakdown = {};
      for (const m of allMsgs) {
        const key = m.provider || 'none';
        providerBreakdown[key] = (providerBreakdown[key] || 0) + 1;
      }
      const totalCost = allMsgs.reduce((s, m) => s + Number(m.cost_usd || 0), 0);
      const duplicateTools = allMsgs.reduce((s, m) => s + Number(m.duplicate_tool_count || 0), 0);

      // Snapshot concurrent Production & Arena activity from live D1
      const [activeTasks, arenaAudits, paidTraces] = await Promise.all([
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_tasks WHERE channel_id='tamanina_space'`).first().catch(() => ({ cnt: 0 })),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_audit_log WHERE created_at >= datetime('now','-24 hours')`).first().catch(() => ({ cnt: 0 })),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_execution_traces WHERE CAST(COALESCE(json_extract(actual_model_and_provider_json,'$.cost_usd'),0) AS REAL) > 0`).first().catch(() => ({ cnt: 0 })),
      ]);

      const report = {
        ok: allMsgs.length === 20 && passedCount === 20 && totalCost === 0 && Number(paidTraces?.cnt || 0) === 0,
        run_id: runId,
        deployed_commit_sha: sha,
        verified_at: new Date().toISOString(),
        total_messages: allMsgs.length,
        passed_count: passedCount,
        failed_count: allMsgs.length - passedCount,
        success_rate_pct: allMsgs.length ? Number(((passedCount / allMsgs.length) * 100).toFixed(1)) : 0,
        factual_accuracy_pct: allMsgs.length ? Number(((factualPassed / allMsgs.length) * 100).toFixed(1)) : 0,
        latency_ms: {
          min: latencies[0] ?? null,
          p50: pct(latencies, 0.5),
          p95: pct(latencies, 0.95),
          max: latencies[latencies.length - 1] ?? null,
          avg: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
        },
        provider_breakdown: providerBreakdown,
        failover: {
          attempted: failoverAttempted,
          succeeded: failoverSucceeded,
          rate_pct: failoverAttempted ? Number(((failoverSucceeded / failoverAttempted) * 100).toFixed(1)) : 100,
        },
        duplicate_tool_count: duplicateTools,
        total_cost_usd: Number(totalCost.toFixed(6)),
        paid_traces_global: Number(paidTraces?.cnt || 0),
        concurrent_context: {
          tamanina_tasks_total: Number(activeTasks?.cnt || 0),
          audit_events_24h: Number(arenaAudits?.cnt || 0),
        },
        messages: allMsgs,
      };
      const saved = await writeOmegaAuditLog(env.DB, {
        actor: 'omega_telegram_stress20',
        action: 'TELEGRAM_20MSG_STRESS_TEST',
        channelId: 'tamanina_space',
        correlationId: runId,
        outcome: report.ok ? 'PASS' : 'FAIL',
        detail: report,
      }).catch(() => null);
      report.audit_id = saved?.id || null;
      return jsonResponse(200, report);
    }

    const bIdx = Number(batchParam);
    if (!Number.isInteger(bIdx) || bIdx < 0 || bIdx >= STRESS_BATCHES.length) {
      return jsonResponse(400, { ok: false, error: `batch_index must be 0..${STRESS_BATCHES.length - 1} or "finalize"` });
    }
    const batch = STRESS_BATCHES[bIdx];
    const priorGemHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
    const results = [];
    for (const item of batch) {
      const canonicalEmp = getCanonicalEmployee(item.emp);
      const empNameAr = canonicalEmp.name_ar;
      const mStart = Date.now();
      const mCorr = `${runId}-M${String(item.idx).padStart(2, '0')}`;
      const customFetch = (item.injectGemini || item.injectSandbase)
        ? async (url, opts) => {
            const urlStr = String(url || '');
            if (item.injectGemini && urlStr.includes('generativelanguage.googleapis.com')) {
              return new Response(
                JSON.stringify({ error: { code: item.injectGemini, message: `Stress20 simulated Gemini HTTP ${item.injectGemini}` } }),
                { status: item.injectGemini, headers: { 'content-type': 'application/json', 'retry-after': '60' } }
              );
            }
            if (item.injectSandbase && urlStr.includes('sandbase.ai')) {
              return new Response(
                JSON.stringify({ error: { code: item.injectSandbase, message: `Stress20 simulated SandBase HTTP ${item.injectSandbase}` } }),
                { status: item.injectSandbase, headers: { 'content-type': 'application/json' } }
              );
            }
            return fetch(url, opts);
          }
        : null;

      let dirRes = null;
      try {
        dirRes = await handleHumanDirectorMessage(env, {
          channelId: 'tamanina_space',
          userText: item.text,
          telegramChatId: null,
          lockedEmployeeId: item.emp,
          trustedOperator: false,
          founderExecutiveAuthorized: true,
          fetchImpl: customFetch,
          telegramExecutive: {
            update_id: Date.now() + item.idx,
            hosted: Boolean(item.hosted),
            correlation_id: mCorr,
          },
        }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));
      } finally {
        if (item.injectGemini && !priorGemHealth?.cooldown_active) {
          await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
        }
        if (item.injectSandbase) {
          await clearProviderCooldown(env.DB, 'sandbase').catch(() => {});
          await clearProviderCooldown(env.DB, 'deepseek_free').catch(() => {});
        }
      }

      const latencyMs = Date.now() - mStart;
      const traceRow = dirRes?.trace_id
        ? await env.DB.prepare(
            `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                    final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
               FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
          ).bind(dirRes.trace_id).first().catch(() => null)
        : null;

      const replyText = String(dirRes?.reply_ar || '');
      const toolsExecuted = Array.isArray(dirRes?.executed_tools) ? dirRes.executed_tools : [];
      const toolNames = toolsExecuted.map((t) => t.tool);
      const dupTools = toolNames.length - new Set(toolNames).size;

      let ok = false;
      let factualOk = false;
      let failures = [];

      if (item.kind === 'deterministic') {
        const isDet = dirRes?.execution_kind === 'DETERMINISTIC_EXECUTION';
        const taggedHonest = /بيانات حية حتمية من D1/.test(replyText) && /0 استدعاء نموذج/.test(replyText);
        const hasIdentity = replyText.includes(item.emp) && replyText.includes(empNameAr);
        const hasLiveShiftFacts = /التفويض|مكتمل|معلّق|الوردية/.test(replyText);
        const zeroCost = Number(dirRes?.cost_usd ?? 0) === 0;
        factualOk = Boolean(isDet && taggedHonest && hasIdentity && hasLiveShiftFacts);
        ok = Boolean(factualOk && zeroCost && dirRes?.trace_id && latencyMs < 5000);
        if (!isDet) failures.push('NOT_DETERMINISTIC');
        if (!taggedHonest) failures.push('MISSING_HONEST_DETERMINISTIC_LABEL');
        if (!hasIdentity) failures.push('EMPLOYEE_IDENTITY_MISMATCH');
        if (!hasLiveShiftFacts) failures.push('MISSING_LIVE_SHIFT_FACTS');
        if (!dirRes?.trace_id) failures.push('MISSING_TRACE_ID');
      } else {
        const expectedProvider = item.kind === 'failover_workers_ai' || item.kind === 'failover_double_fault'
          ? 'cloudflare_workers_ai'
          : null;
        const requireFailover = item.kind !== 'cognitive_live';
        const verdict = evaluateTelegramCognitiveVerification(dirRes, traceRow, {
          expectedProvider,
          expectedEmployeeId: item.emp,
          expectedEmployeeNameAr: empNameAr,
          requireFailover,
          allowFailover: true,
          requireKnowledgeRetrieval: false,
          requireZeroCost: true,
        });
        factualOk = Boolean(verdict.ok && replyText.includes(item.emp) && replyText.includes(empNameAr) && dupTools === 0);
        ok = Boolean(verdict.ok && factualOk);
        failures = [...verdict.failures, ...(dupTools > 0 ? ['DUPLICATE_TOOL_EXECUTION'] : [])];
      }

      results.push({
        idx: item.idx,
        kind: item.kind,
        employee_id: item.emp,
        employee_name_ar: empNameAr,
        hosted: Boolean(item.hosted),
        ok,
        factual_ok: factualOk,
        latency_ms: latencyMs,
        execution_kind: dirRes?.execution_kind || 'UNKNOWN',
        provider: dirRes?.provider || 'none',
        model: dirRes?.model || 'none',
        trace_id: dirRes?.trace_id || null,
        response_id: dirRes?.response_id || null,
        failover_expected: item.kind !== 'deterministic' && item.kind !== 'cognitive_live',
        failover_triggered: Boolean(dirRes?.failover_triggered),
        failover_reason: dirRes?.failover_reason || null,
        retrieved_knowledge_count: Array.isArray(dirRes?.retrieved_knowledge_ids) ? dirRes.retrieved_knowledge_ids.length : 0,
        duplicate_tool_count: dupTools,
        cost_usd: Number(dirRes?.cost_usd ?? 0),
        failures,
        reply_preview_ar: replyText.slice(0, 180),
      });
    }

    const batchOk = results.every((r) => r.ok === true);
    const batchSummary = {
      ok: batchOk,
      run_id: runId,
      batch_index: bIdx,
      deployed_commit_sha: sha,
      passed: results.filter((r) => r.ok).length,
      total: results.length,
      messages: results,
    };
    await writeOmegaAuditLog(env.DB, {
      actor: 'omega_telegram_stress20',
      action: 'TELEGRAM_STRESS20_BATCH',
      channelId: 'tamanina_space',
      correlationId: `${runId}-B${bIdx}`,
      outcome: batchOk ? 'PASS' : 'FAIL',
      detail: batchSummary,
    }).catch(() => null);

    return jsonResponse(200, batchSummary);
  }
  if (action === 'verify_concurrent_patient_architecture') {
    const runId = String(body?.run_id || createCorrelationId('OMG-PAT-CONC')).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    const sha = String(env.CF_PAGES_COMMIT_SHA || '').trim();
    const startedAt = Date.now();
    const priorGemHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);

    const tasks = [
      {
        label: 'emp_deterministic_shift',
        kind: 'deterministic',
        emp: 'AGT-10',
        hosted: false,
        injectGemini: null,
        text: 'يا طارق، عايز تحديث مباشر عن حالة الوردية والمهام المكتملة والمعلقة دلوقتي',
      },
      {
        label: 'emp_live_gemini_or_deepseek',
        kind: 'cognitive_live',
        emp: 'AGT-01',
        hosted: true,
        injectGemini: null,
        text: 'ما أولويتك التحريرية الأولى لرفع احتفاظ الجمهور في مساحة طمأنينة في سطرين فقط بدون استدعاء أدوات؟',
      },
      {
        label: 'emp_patient_deepseek_floor',
        kind: 'failover_deepseek_floor',
        emp: 'AGT-03',
        hosted: true,
        injectGemini: 429,
        text: 'اقترحي هوك افتتاحي هادئ لمدة 3 ثوانٍ لشورت عن الطمأنينة الليلية في سطرين فقط بدون استدعاء أدوات.',
      },
    ];

    let results = [];
    try {
      results = await Promise.all(tasks.map(async (item, i) => {
        const t0 = Date.now();
        const empNameAr = getCanonicalEmployee(item.emp).name_ar;
        const mCorr = `${runId}-C${i + 1}`;
        const customFetch = item.injectGemini
          ? async (url, opts) => {
              if (String(url || '').includes('generativelanguage.googleapis.com')) {
                return new Response(
                  JSON.stringify({ error: { code: item.injectGemini, message: `ConcurrentVerify simulated Gemini HTTP ${item.injectGemini}` } }),
                  { status: item.injectGemini, headers: { 'content-type': 'application/json', 'retry-after': '60' } }
                );
              }
              return fetch(url, opts);
            }
          : null;

        const dirRes = await handleHumanDirectorMessage(env, {
          channelId: 'tamanina_space',
          userText: item.text,
          telegramChatId: null,
          lockedEmployeeId: item.emp,
          trustedOperator: false,
          founderExecutiveAuthorized: true,
          fetchImpl: customFetch,
          telegramExecutive: {
            update_id: Date.now() + i + 1,
            hosted: Boolean(item.hosted),
            correlation_id: mCorr,
          },
        }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));

        const latencyMs = Date.now() - t0;
        const traceRow = dirRes?.trace_id
          ? await env.DB.prepare(
              `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                      final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
                 FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
            ).bind(dirRes.trace_id).first().catch(() => null)
          : null;

        const replyText = String(dirRes?.reply_ar || '');
        const tools = Array.isArray(dirRes?.executed_tools) ? dirRes.executed_tools : [];
        const dupTools = tools.length - new Set(tools.map((t) => t.tool)).size;
        const noGptOss = !/gpt-oss|cloudflare_workers_ai/i.test(`${dirRes?.provider || ''}:${dirRes?.model || ''}`);

        let ok = false;
        let failures = [];
        if (item.kind === 'deterministic') {
          ok = Boolean(
            dirRes?.execution_kind === 'DETERMINISTIC_EXECUTION'
            && /بيانات حية حتمية من D1/.test(replyText)
            && replyText.includes(item.emp)
            && Number(dirRes?.cost_usd ?? 0) === 0
            && dirRes?.trace_id
            && latencyMs < 5000
          );
          if (!ok) failures.push('DETERMINISTIC_CHECK_FAILED');
        } else {
          const verdict = evaluateTelegramCognitiveVerification(dirRes, traceRow, {
            expectedProvider: item.kind === 'failover_deepseek_floor' ? 'sandbase_deepseek_free' : null,
            expectedEmployeeId: item.emp,
            expectedEmployeeNameAr: empNameAr,
            requireFailover: item.kind === 'failover_deepseek_floor',
            allowFailover: true,
            requireKnowledgeRetrieval: false,
            requireZeroCost: true,
          });
          ok = Boolean(verdict.ok && noGptOss && dupTools === 0);
          failures = [
            ...verdict.failures,
            ...(!noGptOss ? ['BELOW_DEEPSEEK_FLOOR_DOWNGRADE'] : []),
            ...(dupTools > 0 ? ['DUPLICATE_TOOL_EXECUTION'] : []),
          ];
        }

        return {
          label: item.label,
          employee_id: item.emp,
          employee_name_ar: empNameAr,
          ok,
          latency_ms: latencyMs,
          execution_kind: dirRes?.execution_kind || 'UNKNOWN',
          provider: dirRes?.provider || 'none',
          model: dirRes?.model || 'none',
          trace_id: dirRes?.trace_id || null,
          response_id: dirRes?.response_id || null,
          failover_triggered: Boolean(dirRes?.failover_triggered),
          no_gpt_oss_downgrade: noGptOss,
          duplicate_tool_count: dupTools,
          cost_usd: Number(dirRes?.cost_usd ?? 0),
          failures,
        };
      }));
    } finally {
      if (!priorGemHealth?.cooldown_active) {
        await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
      }
    }

    const [orphans, staleRunning, paidTraces] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_resource_reservations WHERE status='RESERVED' AND datetime(created_at) < datetime('now','-25 minutes')`).first().catch(() => ({ cnt: -1 })),
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_reasoning_checkpoints WHERE status='TG_RUNNING' AND datetime(updated_at) < datetime('now','-25 minutes')`).first().catch(() => ({ cnt: -1 })),
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_execution_traces WHERE CAST(COALESCE(json_extract(actual_model_and_provider_json,'$.cost_usd'),0) AS REAL) > 0`).first().catch(() => ({ cnt: -1 })),
    ]);

    const summary = {
      ok: results.every((r) => r.ok === true) && Number(orphans?.cnt) === 0 && Number(staleRunning?.cnt) === 0 && Number(paidTraces?.cnt) === 0,
      run_id: runId,
      deployed_commit_sha: sha,
      verified_at: new Date().toISOString(),
      concurrent_wall_ms: Date.now() - startedAt,
      passed: results.filter((r) => r.ok).length,
      total: results.length,
      orphan_reservations_gt25m: Number(orphans?.cnt ?? -1),
      stale_tg_running_gt25m: Number(staleRunning?.cnt ?? -1),
      paid_traces_global: Number(paidTraces?.cnt ?? -1),
      total_cost_usd: 0,
      results,
    };
    const saved = await writeOmegaAuditLog(env.DB, {
      actor: 'omega_patient_arch_verifier',
      action: 'OMEGA_PATIENT_ARCH_FINAL_VERIFICATION',
      channelId: 'tamanina_space',
      correlationId: runId,
      outcome: summary.ok ? 'PASS' : 'FAIL',
      detail: summary,
    }).catch(() => null);
    summary.audit_id = saved?.id || null;
    return jsonResponse(200, summary);
  }
  return null;
}
