/**
 * P2Media Clean Architecture — Executive Tools Registry: Analytics, Production & Governance
 * ==========================================================================================
 */

import {
  cairoNow,
  CANONICAL_AGENT_BY_ID,
  extractJsonSafe,
  fetchLiveArabicTrends,
  researchLiveTagsAndHashtags,
} from '../../_creator-core.js';
import {
  createOmegaTask,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  runAutonomousCuriosityScan,
} from '../../_omega-collective-brain.js';
import {
  scanFutureRadarSignals,
} from '../../_omega-creative-evolution.js';
import {
  preregisterScientificExperiment,
} from '../../_omega-artificial-scientist.js';
import {
  buildEmployeeIntelligenceProfiles,
  truthfulOmegaStatus,
} from '../../_omega-continuous-assurance.js';
import {
  healExpiredProviderCooldowns,
} from '../../_omega-dual-intelligence.js';
import {
  computeOptimalPublishSchedule,
  runSalmaAudienceLearningEngine,
  syncYouTubeReportingJobsAndReports,
} from '../../_audience-intelligence.js';
import {
  getDailyBudgetSummary,
} from '../../_budget-controller.js';
import {
  buildCompactArchitectureDigest,
  computeUtcCairoTimeContract,
} from '../../_omega-architecture-registry.js';
import {
  syncLiveYouTubeChannelStats,
} from '../../_infrastructure/youtube/channel-stats-sync.js';
import {
  conveneChannelExecutiveMeeting,
} from '../workday/convene-executive-meeting-use-case.js';
import {
  generateEpisodeWithAgents,
} from '../media/generate-episode-use-case.js';
import {
  releaseEpisodesFromCompletedWorkday,
} from '../media/release-workday-episodes.js';
import {
  probeLiveCapabilities,
} from '../../_infrastructure/providers/live-capabilities-probe.js';
import {
  loadEmployeeKnowledgeProfile,
} from '../../_omega-founder-daily-brief.js';
import {
  compactJson,
  computeStalenessHours,
} from "../../_domain/tools/executive-tool-policies.js";
import {
  fetchRecentGitHubRunsCompact,
  readAutonomyTablesSummary,
  authorizeDurableExecutiveTaskCreation,
} from "../../_infrastructure/tools/autonomy-tables-and-github-reader.js";

export const PRODUCTION_AND_ANALYTICS_TOOLS = {
  sync_channel_analytics_live: {
    name: 'sync_channel_analytics_live',
    domain: 'analytics',
    layer: 'L1+L4+L9',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Sync fresh live YouTube Data v3 + YouTube Analytics v2 (28d views, watch hours, retention, subs, recent comments) and persist updated timestamp in D1. Optional args: {"include_reporting_csv":false}.',
    async execute({ db, env, channelId }, args = {}) {
      const sync = await syncLiveYouTubeChannelStats(env, channelId);
      let reporting = null;
      if (args.include_reporting_csv === true) {
        reporting = await syncYouTubeReportingJobsAndReports(env, { channelId, maxDownloadsPerRun: 1 }).catch((e) => ({
          ok: false, error: String(e?.message || e).slice(0, 120),
        }));
      }
      const freshChannel = db
        ? await db.prepare('SELECT id, name, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null)
        : null;
      const ok = Boolean(sync?.synced || sync?.ok);
      return {
        ok,
        data: {
          synced: Boolean(sync?.synced),
          analytics_v2_synced: Boolean(sync?.analytics_v2_synced),
          synced_at_cairo: sync?.synced_at_cairo || cairoNow().iso,
          subscribers: sync?.subscribers ?? freshChannel?.subscribers ?? null,
          total_views: sync?.total_views ?? null,
          video_count: sync?.video_count ?? null,
          analytics_28d: sync?.analytics_28d || null,
          recent_comments_count: sync?.recent_comments_count ?? 0,
          recent_comments: (sync?.recent_comments || []).slice(0, 3).map((c) => String(c?.text || '').slice(0, 90)),
          analytics_note: sync?.analytics_note || sync?.reason || null,
          db_updated_at: freshChannel?.updated_at || null,
          reporting_csv: reporting ? {
            ok: Boolean(reporting.ok),
            impression_weighted_ctr_pct: reporting?.impression_weighted_summary?.impression_weighted_ctr_pct ?? null,
            total_impressions: reporting?.impression_weighted_summary?.total_impressions ?? null,
          } : undefined,
        },
        summary_ar: ok
          ? `تمت المزامنة الحية بنجاح بتاريخ ${sync.synced_at_cairo || cairoNow().iso}: ${sync.subscribers} مشترك، ${sync.total_views} إجمالي مشاهدات، ${sync.video_count} فيديو.`
          : `تعذرت المزامنة الحية (${sync?.reason || 'sync_failed'}).`,
      };
    },
  },

  inspect_channel_telemetry_and_freshness: {
    name: 'inspect_channel_telemetry_and_freshness',
    domain: 'analytics',
    layer: 'L1+L9',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Read current D1 channel telemetry, exact updated_at staleness in hours vs Cairo now, latest episodes, and recent shorts intelligence. Args: {}.',
    async execute({ db, channelId }) {
      const cairo = cairoNow();
      const [ch, eps, shortsCount] = await Promise.all([
        db.prepare('SELECT id, name, handle, auto_pilot_enabled, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
        db.prepare('SELECT id, title_ar, publish_status, youtube_video_id, views_count, ctr_percent, created_at FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 5').bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare("SELECT COUNT(*) AS c FROM yt_shorts_intelligence WHERE channel_id = ?").bind(channelId).first().catch(() => ({ c: 0 })),
      ]);
      const stalenessHours = computeStalenessHours(ch?.updated_at);
      return {
        ok: Boolean(ch),
        data: {
          cairo_now: cairo,
          channel: ch || null,
          staleness_hours: stalenessHours,
          is_stale_over_6h: stalenessHours !== null ? stalenessHours > 6 : true,
          shorts_intelligence_rows: Number(shortsCount?.c || 0),
          recent_episodes: eps?.results || [],
        },
        summary_ar: ch
          ? `آخر تحديث مخزن للقناة ${ch.updated_at || 'غير مسجل'} (عمر البيانات: ${stalenessHours ?? 'غير معروف'} ساعة؛ الوقت الآن ${cairo.date} ${cairo.hhmm}).`
          : 'تعذر قراءة بيانات القناة.',
      };
    },
  },

  run_audience_learning_analysis: {
    name: 'run_audience_learning_analysis',
    domain: 'analytics',
    layer: 'L4+L5',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Run Salma audience learning engine and optimal publish schedule calculation on real channel data. Args: {}.',
    async execute({ db, channelId }) {
      const [learning, schedule] = await Promise.all([
        runSalmaAudienceLearningEngine(db, { channelId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
        computeOptimalPublishSchedule(db, { channelId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
      ]);
      return {
        ok: Boolean(learning || schedule),
        data: { learning, publish_schedule: schedule },
        summary_ar: 'تم تشغيل محرك تحليل الجمهور وجدولة النشر المثلى على البيانات المتاحة.',
      };
    },
  },

  fetch_live_egypt_trends: {
    name: 'fetch_live_egypt_trends',
    domain: 'research',
    layer: 'L2+L3',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Fetch live Google Trends Egypt and YouTube Trending Egypt signals now. Args: {}.',
    async execute({ env, channelId }) {
      const radar = await fetchLiveArabicTrends(env, { channelId });
      const ok = Number(radar?.count || 0) > 0 || (radar?.youtube_trending_eg || []).length > 0;
      return {
        ok,
        data: {
          fetched_at_cairo: cairoNow().iso,
          count: Number(radar?.count || 0),
          google_trends_eg: (radar?.trends || []).slice(0, 8).map((t) => t.topic || t),
          youtube_trending_eg: (radar?.youtube_trending_eg || []).slice(0, 6).map((v) => ({
            title: v.title, views: v.views,
          })),
        },
        summary_ar: ok
          ? `تم سحب ${Number(radar?.count || 0)} ترند حي من مصر الآن.`
          : 'تعذر سحب ترندات مصر الحية حالياً.',
      };
    },
  },

  scan_curiosity_and_future_radar: {
    name: 'scan_curiosity_and_future_radar',
    domain: 'research',
    layer: 'L2+L3',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Run OMEGA autonomous curiosity scan and future radar signal check for this channel. Args: {}.',
    async execute({ db, channelId, employeeId, correlationId }) {
      const [curiosity, radar, recent] = await Promise.all([
        runAutonomousCuriosityScan(db, { channelId, actorEmployeeId: employeeId, correlationId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
        scanFutureRadarSignals(db, { channelId, correlationId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
        db.prepare('SELECT id, discovery_type, observation_ar, created_at FROM omega_curiosity_discoveries WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4').bind(channelId).all().catch(() => ({ results: [] })),
      ]);
      return {
        ok: true,
        data: {
          curiosity_discoveries_count: Array.isArray(curiosity?.discoveries) ? curiosity.discoveries.length : 0,
          future_radar: radar,
          recent_discoveries: recent?.results || [],
        },
        summary_ar: 'تم فحص رادار الفضول والاكتشافات المستقبلية للقناة.',
      };
    },
  },

  research_seo_tags: {
    name: 'research_seo_tags',
    domain: 'research',
    layer: 'L3',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Research live Arabic SEO tags and hashtags for a topic on this channel. Args: {"topic_ar":"...","title_ar":"..."}.',
    async execute({ db, env, channelId }, args = {}) {
      const topicAr = String(args.topic_ar || args.title_ar || '').trim();
      if (!topicAr) return { ok: false, error: 'TOPIC_REQUIRED', summary_ar: 'مطلوب topic_ar للبحث.' };
      const ch = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => ({ id: channelId }));
      const res = await researchLiveTagsAndHashtags(env, {
        topicAr,
        titleAr: String(args.title_ar || topicAr),
        channel: ch,
        dialect: 'egyptian',
      });
      return {
        ok: Boolean(res),
        data: res,
        summary_ar: `تم فحص كلمات البحث والهاشتاجات لموضوع «${topicAr.slice(0, 60)}».`,
      };
    },
  },

  inspect_production_and_schedule: {
    name: 'inspect_production_and_schedule',
    domain: 'production',
    layer: 'L1+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect latest Council meeting, recent episodes queue, live GitHub Actions Studio workflow runs, provider budget ledger, workday task counts, and read-only autonomy tables summary (dynamic publish decisions, collab events, collab proposals, proposed skills). Args: {}.',
    async execute({ db, env, channelId }) {
      // Auto-heal expired provider COOLDOWN rows before reporting live health so stale incidents never mislead Tarek (AGT-10)
      await healExpiredProviderCooldowns(db).catch(() => null);
      const [meeting, episodes, gh, activeWorkday, incompletePriorWorkdays, studioReleases, provHealth, dsDaily, cfBudget, autonomySummary] = await Promise.all([
        db.prepare('SELECT id, meeting_date, meeting_slot, model_used, decision_json, created_at FROM creator_meetings WHERE channel_id = ? ORDER BY meeting_date DESC, created_at DESC LIMIT 2').bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT id, title_ar, hook_ar, format, publish_status, ypp_score, youtube_video_id, views_count, json_extract(script_json,\'$.verse_mode\') AS verse_mode, json_extract(script_json,\'$.surah_ayah_ref\') AS surah_ayah_ref, json_extract(script_json,\'$.scheduled_publish_at\') AS scheduled_publish_at, created_at FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 5').bind(channelId).all().catch(() => ({ results: [] })),
        fetchRecentGitHubRunsCompact(env),
        // Always prioritize the MOST RECENT calendar workday date so an old PARTIAL workday never hijacks today's COMPLETED workday!
        db.prepare(`SELECT idempotency_key, status, correlation_id, updated_at,
            json_extract(response_json,'$.workday_id') AS workday_id,
            json_extract(response_json,'$.date') AS workday_date
          FROM omega_idempotency_keys
          WHERE scope='founder_live_workday' AND channel_id=?
          ORDER BY COALESCE(json_extract(response_json,'$.date'), substr(updated_at,1,10)) DESC, updated_at DESC LIMIT 1`).bind(channelId).first().catch(() => null),
        db.prepare(`SELECT idempotency_key, status, correlation_id, updated_at,
            json_extract(response_json,'$.workday_id') AS workday_id,
            json_extract(response_json,'$.date') AS workday_date
          FROM omega_idempotency_keys
          WHERE scope='founder_live_workday' AND channel_id=? AND status NOT IN ('COMPLETED')
          ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare("SELECT idempotency_key, status, updated_at, substr(response_json,1,160) AS summary FROM omega_idempotency_keys WHERE scope='studio_workday_release' AND channel_id=? ORDER BY updated_at DESC LIMIT 4").bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT provider, status, last_error_code, cooldown_until, last_success_at, updated_at FROM omega_provider_health ORDER BY provider').all().catch(() => ({ results: [] })),
        db.prepare('SELECT usage_key, requests_count, error_429_count, total_tokens FROM omega_deepseek_quota_daily ORDER BY rowid DESC LIMIT 2').all().catch(() => ({ results: [] })),
        db.prepare("SELECT day_utc, ceiling_neurons, used_neurons, reserved_neurons FROM creator_budget_daily WHERE provider='cloudflare_workers_ai' ORDER BY rowid DESC LIMIT 2").all().catch(() => ({ results: [] })),
        readAutonomyTablesSummary(db, channelId, { limit: 3 }),
      ]);
      const wdTaskCountsRes = activeWorkday?.correlation_id
        ? await db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_tasks WHERE channel_id = ? AND correlation_id = ? GROUP BY status')
            .bind(channelId, activeWorkday.correlation_id).all().catch(() => ({ results: [] }))
        : await db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_tasks WHERE channel_id = ? GROUP BY status')
            .bind(channelId).all().catch(() => ({ results: [] }));
      const workdayTaskCounts = { COMPLETED: 0, PENDING: 0, RUNNING: 0, OUTCOME_UNVERIFIED: 0, FAILED: 0 };
      for (const r of (wdTaskCountsRes?.results || [])) {
        workdayTaskCounts[String(r.status || 'UNKNOWN')] = Number(r.cnt || 0);
      }
      const nowMs = Date.now();
      const healthRows = (provHealth?.results || []).map((h) => {
        const cdMs = h.cooldown_until ? Date.parse(String(h.cooldown_until)) : NaN;
        const activeCooldown = h.status === 'COOLDOWN' && Number.isFinite(cdMs) && cdMs > nowMs;
        return {
          ...h,
          status: activeCooldown ? 'COOLDOWN' : (h.status === 'COOLDOWN' ? 'HEALTHY' : h.status),
          cooldown_active: activeCooldown,
        };
      });
      const hasHealthyModel = healthRows.some((h) => h.status === 'HEALTHY');
      const hasPublicCooldown = healthRows.some((h) => h.provider === 'gemini_public_audience' && h.cooldown_active);
      const parsedMeetings = (meeting?.results || []).map((m) => {
        const dec = extractJsonSafe(m.decision_json) || {};
        return {
          id: m.id,
          meeting_date: m.meeting_date,
          meeting_slot: m.meeting_slot,
          studio_state: dec.studio_state || null,
          production_plan_approved: dec.production_plan_approved ?? null,
          primary_topic: dec.today_primary_slot?.topic_ar || null,
          primary_why_chosen_ar: dec.today_primary_slot?.why_chosen_ar || null,
          secondary_topic: dec.today_secondary_slot?.topic_ar || null,
          secondary_why_chosen_ar: dec.today_secondary_slot?.why_chosen_ar || null,
        };
      });
      const deployedSha = String(env?.CF_PAGES_COMMIT_SHA || '').trim() || null;
      return {
        ok: true,
        data: {
          deployed_sha: deployedSha,
          health_metadata: {
            status: 'healthy',
            deployed_commit_sha: deployedSha,
            runtime_env: String(env?.P2MEDIA_RUNTIME_ENV || 'unknown'),
            cairo_now: cairoNow(),
          },
          standing_release_auth_active: String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true',
          active_workday: activeWorkday || null,
          incomplete_prior_workdays: (incompletePriorWorkdays?.results || []).filter((w) => w.idempotency_key !== activeWorkday?.idempotency_key),
          workday_task_counts: workdayTaskCounts,
          studio_releases: studioReleases?.results || [],
          budget_ledger: {
            cooldown_isolation_verified: !hasPublicCooldown || hasHealthyModel,
            provider_health: healthRows,
            sandbase_silver_daily: dsDaily?.results || [],
            workers_ai_neurons: cfBudget?.results || [],
          },
          recent_meetings: parsedMeetings,
          recent_episodes: episodes?.results || [],
          autonomy_tables_summary: autonomySummary,
          github_actions_runs: gh,
        },
        summary_ar: `تم فحص الإنتاج والمحاضر (${parsedMeetings.length}) والحلقات (${(episodes?.results || []).length}) وسجل GitHub Actions وملخص جداول الاستقلالية (قرارات النشر=${autonomySummary.omega_dynamic_publish_decisions.total}، أحداث التعاون=${autonomySummary.omega_collab_events.total}، مقترحات التعاون=${autonomySummary.omega_collab_proposals.total}، المهارات المقترحة=${autonomySummary.omega_proposed_skills.total}).`,
      };
    },
  },

  convene_executive_council: {
    name: 'convene_executive_council',
    domain: 'production',
    layer: 'L1+L2+L3',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Convene the channel executive Council meeting (respects hold/release governance; blocked on paused channels). Args: {}.',
    async execute({ env, channelId }) {
      const mtg = await conveneChannelExecutiveMeeting(env, {
        channelId,
        meetingSlot: 'telegram_founder_request',
        notifyTelegram: false,
      });
      const ok = Boolean(mtg && (mtg.id || mtg.meeting_id || mtg.status === 'HOLD_FOR_PRODUCTION_RELEASE' || mtg.status === 'COUNCIL_ALREADY_SAVED'));
      return {
        ok,
        data: {
          meeting_id: mtg?.id || mtg?.meeting_id || null,
          status: mtg?.status || null,
          model_used: mtg?.model_used || null,
          primary_topic: mtg?.decision?.today_primary_slot?.topic_ar || null,
          secondary_topic: mtg?.decision?.today_secondary_slot?.topic_ar || null,
          held_for_production_release: Boolean(mtg?.held_for_production_release || mtg?.status === 'HOLD_FOR_PRODUCTION_RELEASE'),
        },
        summary_ar: ok
          ? `نتيجة المجلس: ${mtg?.status || 'SAVED'} (${mtg?.id || mtg?.meeting_id || 'N/A'}).`
          : `تعذر عقد المجلس (${mtg?.status || 'COUNCIL_UNAVAILABLE'}).`,
      };
    },
  },

  prepare_episode_draft: {
    name: 'prepare_episode_draft',
    domain: 'production',
    layer: 'L3',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Prepare a new Short script draft via the agent pipeline or release verified completed workday episodes (never publishes directly to YouTube; blocked on paused channels). Args: {"slot":"primary|secondary","topic_ar":"optional explicit topic"}.',
    async execute({ env, channelId }, args = {}) {
      const slot = args.slot === 'secondary' ? 'secondary' : 'primary';
      const explicitTopic = String(args.topic_ar || '').trim();
      const isProd = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
      if (isProd && !explicitTopic) {
        const rel = await releaseEpisodesFromCompletedWorkday(env, { channelId, slots: [slot] });
        const item = (rel?.released || [])[0] || null;
        return {
          ok: Boolean(item?.episode_id),
          data: rel,
          summary_ar: item?.episode_id
            ? `تم تحرير مسودة الحلقة من وردية الفريق المعتمدة (${item.episode_id}): «${item.title_ar}» (حالة: ${item.publish_status}).`
            : `تعذر تحرير مسودة من الوردية (${rel?.status || 'WORKDAY_RELEASE_BLOCKED'}).`,
        };
      }
      const ep = await generateEpisodeWithAgents(env, {
        channelId,
        slot,
        topic: explicitTopic,
        fastOnDemand: !isProd,
      });
      return {
        ok: Boolean(ep?.id),
        data: {
          episode_id: ep?.id || null,
          title_ar: ep?.title_ar || null,
          publish_status: ep?.publish_status || null,
          ypp_score: ep?.ypp_score ?? null,
          status: ep?.status || null,
        },
        summary_ar: ep?.id
          ? `تم تجهيز مسودة الحلقة (${ep.id}): «${ep.title_ar}» (حالة: ${ep.publish_status}).`
          : `تعذر تجهيز مسودة الحلقة (${ep?.status || 'GENERATION_BLOCKED'}).`,
      };
    },
  },

  release_verified_workday_episodes: {
    name: 'release_verified_workday_episodes',
    domain: 'production',
    layer: 'L1+L3+L8',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Idempotently release primary/secondary Short episodes from today’s verified completed LIVE_ADAPTIVE workday into the Studio render queue (tamanina_space only, $0.00). Args: {"workday_id":"optional WD-..."}.',
    async execute({ env, channelId }, args = {}) {
      const res = await releaseEpisodesFromCompletedWorkday(env, {
        channelId,
        workdayId: String(args.workday_id || '').trim(),
      });
      const ready = (res?.released || []).filter((r) => r.episode_id);
      return {
        ok: Boolean(res?.ok && ready.length > 0),
        data: res,
        summary_ar: ready.length > 0
          ? `تم تأكيد ${ready.length} حلقة في طابور الاستوديو: ${ready.map((r) => `${r.episode_id} (${r.publish_status})`).join('، ')}.`
          : `لم يتم تحرير حلقات جديدة (${res?.status || 'NOT_RELEASED'}).`,
      };
    },
  },

  inspect_employee_knowledge_profile: {
    name: 'inspect_employee_knowledge_profile',
    domain: 'learning',
    layer: 'L2+L5+L10+L11',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect any employee’s (AGT-01..AGT-16) real completed work, active plans and reasons, acquired individual memories, discoveries (truthful if none), validated/rejected hypotheses, skills/tools, and SYNAPSE transfers. Args: {"employee_id":"AGT-01..AGT-16"}.',
    async execute({ db, channelId, employeeId }, args = {}) {
      const targetId = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(args.employee_id || '').trim())
        ? String(args.employee_id).trim()
        : employeeId;
      const profile = await loadEmployeeKnowledgeProfile(db, { channelId, employeeId: targetId });
      return {
        ok: Boolean(profile?.available),
        data: profile,
        summary_ar: profile?.available
          ? `ملف ${profile.name_ar} (${profile.employee_id}): أعمال مكتملة=${profile.completed_work.length}، خطط حالية=${profile.current_plans_and_reasons.length}، دروس فردية=${profile.acquired_lessons.length}، اكتشافات=${profile.discoveries.length} (${profile.no_discovery_truth_ar || 'موجودة'})، تجارب مؤكدة=${profile.validated_hypotheses.length}/مرفوضة=${profile.rejected_hypotheses.length}.`
          : 'تعذر تحميل ملف المعرفة للموظف.',
      };
    },
  },

  inspect_experiments_and_evidence: {
    name: 'inspect_experiments_and_evidence',
    domain: 'experiments',
    layer: 'L4+L5',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect preregistered scientific experiments and measured evidence ledger entries for this channel. Args: {}.',
    async execute({ db, channelId }) {
      const [exps, evds] = await Promise.all([
        db.prepare('SELECT id, proposer_agent_id, question_ar, hypothesis_ar, stage, verdict, evidence_mode, updated_at FROM omega_scientific_experiments WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 6').bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT id, source_type, metric_name, metric_value, sample_size, measured_at FROM omega_evidence_ledger WHERE channel_id = ? ORDER BY created_at DESC LIMIT 8').bind(channelId).all().catch(() => ({ results: [] })),
      ]);
      return {
        ok: true,
        data: { experiments: exps?.results || [], evidence: evds?.results || [] },
        summary_ar: `تم فحص ${(exps?.results || []).length} تجربة علمية و${(evds?.results || []).length} سجل دليل مقاس.`,
      };
    },
  },

  preregister_scientific_experiment: {
    name: 'preregister_scientific_experiment',
    domain: 'experiments',
    layer: 'L4',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Preregister a falsifiable shadow/offline scientific experiment in D1 ($0 spend). Args: {"question_ar":"...","hypothesis_ar":"...","metric_name":"...","baseline_desc":"...","challenger_desc":"..."}.',
    async execute({ db, env, channelId, employeeId, correlationId }, args = {}) {
      const questionAr = String(args.question_ar || '').trim();
      const hypothesisAr = String(args.hypothesis_ar || '').trim();
      const metricName = String(args.metric_name || 'retention_or_ctr').trim();
      if (!questionAr || !hypothesisAr) {
        return { ok: false, error: 'EXPERIMENT_SPEC_INCOMPLETE', summary_ar: 'مطلوب question_ar و hypothesis_ar لتسجيل تجربة علمية.' };
      }
      const expEnv = {
        ...env,
        P2MEDIA_FF_OMEGA_ENABLED: 'true',
        P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
      };
      const exp = await preregisterScientificExperiment(db, {
        env: expEnv,
        channelId,
        proposerAgentId: employeeId,
        evidenceMode: 'OFFLINE_VALIDATION',
        founderApprovedLive: false,
        questionAr,
        hypothesisAr,
        baselineSpec: { description: String(args.baseline_desc || 'current_baseline') },
        challengerSpec: { description: String(args.challenger_desc || 'proposed_challenger') },
        successCriteria: { metric: metricName, min_improvement_pp: Number(args.min_improvement_pp || 2) },
        correlationId,
      });
      const expId = exp?.experiment_id || exp?.id || null;
      return {
        ok: Boolean(exp?.ok && expId),
        experiment_id: expId,
        data: {
          experiment_id: expId,
          stage: exp?.stage || 'PREREGISTERED',
          evidence_mode: 'OFFLINE_VALIDATION',
          preregistration_hash: exp?.preregistration_hash || null,
          status: exp?.status || null,
        },
        summary_ar: expId
          ? `تم تسجيل التجربة العلمية مسبقاً برقم ${expId} (وضع OFFLINE_VALIDATION بتكلفة $0).`
          : `تعذر تسجيل التجربة العلمية (${exp?.status || 'PREREGISTER_FAILED'}).`,
      };
    },
  },

  inspect_governance_budget_and_team: {
    name: 'inspect_governance_budget_and_team',
    domain: 'management',
    layer: 'L6+L7+L9',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect truthful OMEGA governance status, active providers, local budget ledger, and 15-employee intelligence profiles. Args: {}.',
    async execute({ db, env, channelId }) {
      const [status, budget, probes, profiles, providerHealthRows, dailyProviderRows] = await Promise.all([
        truthfulOmegaStatus(db, env).catch(() => null),
        getDailyBudgetSummary(db, { provider: 'cloudflare_workers_ai' }).catch(() => null),
        probeLiveCapabilities(env).catch(() => null),
        buildEmployeeIntelligenceProfiles(db, { channelId, env }).catch(() => null),
        db.prepare(`SELECT provider, status, last_error_code, cooldown_until, updated_at FROM omega_provider_health ORDER BY provider`).all().then((r) => r.results).catch(() => []),
        db.prepare(`SELECT provider, usage_date_utc, requests_count, total_tokens, error_429_count, updated_at FROM omega_deepseek_quota_daily WHERE usage_date_utc = date('now')`).all().then((r) => r.results).catch(() => []),
      ]);
      const timeContract = computeUtcCairoTimeContract();
      const archDigest = buildCompactArchitectureDigest(env);
      const gemHealth = (providerHealthRows || []).find((h) => h.provider === 'gemini_public_audience') || null;
      const sbHealth = (providerHealthRows || []).find((h) => h.provider === 'sandbase') || null;
      const dsQuota = (dailyProviderRows || []).find((d) => String(d.provider || '').includes('sandbase') || String(d.provider || '').includes('deepseek')) || null;
      return {
        ok: true,
        data: {
          omega_status: status ? {
            operating_mode: status.operating_mode,
            omega_enabled: status.omega_enabled,
            kill_switch_active: status.kill_switch_active,
          } : null,
          timezone_contract: timeContract,
          provider_resource_pools: {
            cloudflare_workers_runtime: {
              uses_workers_ai_neurons: false,
              status: 'ACTIVE_INDEPENDENT',
              note: 'Executes JS Workers, D1 SQL, and outbound HTTPS fetch() to Gemini/DeepSeek with zero Workers AI neuron consumption.',
            },
            google_gemini_api: {
              uses_workers_ai_neurons: false,
              health_status: gemHealth?.status || 'UNKNOWN',
              last_error_code: gemHealth?.last_error_code || null,
              cooldown_until: gemHealth?.cooldown_until || null,
              role: 'Primary external LLM + Gemini TTS + Vision QA',
            },
            sandbase_deepseek_silver_api: {
              uses_workers_ai_neurons: false,
              health_status: sbHealth?.status || 'UNKNOWN',
              last_error_code: sbHealth?.last_error_code || null,
              daily_free_cap: 2000,
              requests_today_utc: Number(dsQuota?.requests_count || 0),
              total_tokens_today_utc: Number(dsQuota?.total_tokens || 0),
              role: 'Minimum qualified free LLM fallback floor (deepseek/deepseek-v4.1-flash:free)',
            },
            cloudflare_workers_ai_neurons: {
              scope: 'cloudflare_workers_ai_only_flux_images_in_prod',
              does_not_block_external_gemini_or_deepseek: true,
              used_neurons: budget?.used_neurons ?? null,
              ceiling_neurons: budget?.ceiling_neurons ?? 9000,
              remaining_neurons: budget?.remaining_neurons ?? null,
              utc_reset_in_cairo: timeContract.utc_midnight_in_cairo,
              hours_until_utc_reset: timeContract.hours_until_utc_reset,
            },
          },
          // Legacy keys preserved for backward compatibility, explicitly scoped to Workers AI only:
          budget_summary: budget ? { ...budget, scope: 'cloudflare_workers_ai_only_not_gemini_or_deepseek' } : null,
          flux_local_ledger: probes?.probes?.cloudflare_flux_images?.budget || null,
          architecture_provenance: archDigest,
          observed_at_utc: timeContract.utc_iso,
          employees_tracked: profiles?.profiles?.length ?? null,
          employees_with_live_receipts: profiles?.profiles?.filter((p) => p.verified_live_traces > 0).length ?? null,
          daily_provider_usage: dailyProviderRows,
        },
        summary_ar: profiles?.profiles ? `تمت قراءة ${profiles.profiles.length} ملفًا وموارد كل مزوّد بشكل مستقل (نيرونات Workers AI تخص صور FLUX فقط ولا تمنع Gemini أو DeepSeek).` : 'تعذرت قراءة ملفات الموظفين.',
      };
    },
  },

  create_durable_executive_task: {
    name: 'create_durable_executive_task',
    domain: 'management',
    layer: 'L1+L6+L8',
    mode: 'task_create',
    allowed_on_paused: true,
    description: 'Create a real durable executable task in omega_tasks assigned to any canonical employee (AGT-01..AGT-16) for allowlisted pre-authorized internal task types (INTERNAL_INVESTIGATION, QUALITY_AUDIT, SEO_TITLE_AUDIT, CREATIVE_REFINEMENT, TELEMETRY_DIAGNOSTIC, REMEDIATION_PLAN, RESEARCH_ANALYSIS, FOLLOWUP_REVIEW, COMMENT_ANALYSIS). Args: {"owner_employee_id":"AGT-..","task_type":"...","objective_ar":"...","acceptance_criteria_ar":"..."}.',
    async execute({ db, channelId, employeeId, correlationId, founderAuthorized = false, isChannelPaused = false, runtime }, args = {}) {
      const serverFounderAuth = founderAuthorized === true || runtime?.founderAuthorized === true;
      const ownerId = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(args.owner_employee_id || '').trim())
        ? String(args.owner_employee_id).trim()
        : employeeId;
      const objectiveAr = String(args.objective_ar || '').trim();
      if (!objectiveAr) {
        return { ok: false, error: 'OBJECTIVE_REQUIRED', summary_ar: 'مطلوب objective_ar لإنشاء مهمة تنفيذية.' };
      }
      const cleanType = String(args.task_type || 'FOUNDER_EXECUTIVE_TASK')
        .trim().toUpperCase().replace(/[ -]+/g, '_') || 'FOUNDER_EXECUTIVE_TASK';

      const authz = await authorizeDurableExecutiveTaskCreation(db, {
        channelId,
        employeeId,
        ownerId,
        taskType: cleanType,
        objectiveAr,
        correlationId,
        founderAuthorized: serverFounderAuth,
        isChannelPaused: Boolean(isChannelPaused || runtime?.isChannelPaused === true),
      });
      if (!authz.allowed || !authz.auth_receipt_id || !authz.authorized_correlation_id) {
        return {
          ok: false,
          blocked_by_safety_gate: Boolean(authz.blocked_by_safety_gate),
          non_retryable: Boolean(authz.non_retryable),
          created_task_id: null,
          error: authz.code,
          summary_ar: authz.summary_ar,
        };
      }

      const idemKey = String(args.idempotency_key || `exec-task:${channelId}:${ownerId}:${cleanType}:${objectiveAr.slice(0, 64)}:${cairoNow().date}`).trim();
      const existingTask = await db.prepare(
        `SELECT response_json FROM omega_idempotency_keys WHERE idempotency_key = ? AND scope = 'executive_task_create' AND status = 'COMPLETED' LIMIT 1`
      ).bind(idemKey).first().catch(() => null);
      if (existingTask?.response_json) {
        const prev = extractJsonSafe(existingTask.response_json);
        if (prev?.task_id) {
          return {
            ok: true,
            deduplicated: true,
            created_task_id: prev.task_id,
            idempotency_key: idemKey,
            data: prev,
            summary_ar: `المهمة موجودة وموثّقة مسبقاً برقم ${prev.task_id} (بدون تكرار، مفتاح عدم التكرار: ${idemKey}).`,
          };
        }
      }
      const effectiveCorrelationId = authz.authorized_correlation_id;
      let created;
      try {
        created = await createOmegaTask(db, {
          channelId,
          taskType: cleanType,
          depth: 0,
          correlationId: effectiveCorrelationId,
        });
      } catch (err) {
        const msg = String(err?.message || err);
        if (/P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED|P0_TELEGRAM_TEMPLATE_TASK_BLOCKED/i.test(msg)) {
          return {
            ok: false,
            blocked_by_safety_gate: true,
            non_retryable: true,
            created_task_id: null,
            error: 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED',
            summary_ar: 'إنشاء مهام عامة مباشرة في omega_tasks من المحادثة النصية محظور أمنياً ببوابة P0. استخدم نوع مهمة داخلي مصرّح به (مثل INTERNAL_INVESTIGATION أو RESEARCH_ANALYSIS) أو أداة delegate_specialist_subtask.',
          };
        }
        throw err;
      }
      const checkpoint = {
        source: 'preauthorized_internal_executive_task',
        requested_by: 'founder',
        created_by_employee_id: employeeId,
        owner_employee_id: ownerId,
        owner_name_ar: CANONICAL_AGENT_BY_ID[ownerId]?.name_ar || ownerId,
        objective_ar: objectiveAr,
        acceptance_criteria_ar: String(args.acceptance_criteria_ar || '').trim(),
        idempotency_key: idemKey,
        auth_receipt_id: authz.auth_receipt_id || null,
        authorization_policy: authz.policy || null,
        source_correlation_id: correlationId,
        created_at_cairo: cairoNow().iso,
      };
      await db.prepare(
        `UPDATE omega_tasks SET checkpoint_json = ?, updated_at = ? WHERE id = ?`
      ).bind(JSON.stringify(checkpoint), cairoNow().iso, created.id).run();
      const persistedRow = await db.prepare('SELECT id, status FROM omega_tasks WHERE id = ? AND channel_id = ? LIMIT 1')
        .bind(created.id, channelId).first().catch(() => null);
      if (!persistedRow?.id) {
        return {
          ok: false,
          status: 'BLOCKED',
          created_task_id: null,
          error: 'TASK_PERSISTENCE_UNVERIFIED',
          summary_ar: 'تعذّر التحقق من حفظ المهمة في قاعدة البيانات — لم يُسجّل تنفيذ.',
        };
      }
      const receiptPayload = {
        task_id: created.id,
        status: created.status,
        task_type: cleanType,
        owner_employee_id: ownerId,
        owner_name_ar: checkpoint.owner_name_ar,
        objective_ar: objectiveAr,
        idempotency_key: idemKey,
        auth_receipt_id: authz.auth_receipt_id || null,
        authorization_policy: authz.policy || null,
      };
      await db.prepare(
        `INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'executive_task_create', ?, ?, 'COMPLETED', ?, ?, ?)`
      ).bind(idemKey, channelId, effectiveCorrelationId, JSON.stringify(receiptPayload), cairoNow().iso, cairoNow().iso).run().catch(() => {});
      await writeOmegaAuditLog(db, {
        actor: employeeId,
        action: 'EXECUTIVE_TASK_CREATED',
        channelId,
        correlationId: effectiveCorrelationId,
        outcome: 'OK',
        detail: {
          task_id: created.id,
          owner_employee_id: ownerId,
          task_type: cleanType,
          idempotency_key: idemKey,
          auth_receipt_id: authz.auth_receipt_id || null,
          source_correlation_id: correlationId,
          objective_ar: objectiveAr.slice(0, 180),
        },
      }).catch(() => {});
      return {
        ok: true,
        created_task_id: created.id,
        idempotency_key: idemKey,
        data: receiptPayload,
        summary_ar: `تم إنشاء مهمة دائمة موثّقة برقم ${created.id} مسندة إلى ${checkpoint.owner_name_ar} (${ownerId}) بمفتاح عدم تكرار ${idemKey}.`,
      };
    },
  },

  list_executive_tasks: {
    name: 'list_executive_tasks',
    domain: 'management',
    layer: 'L1+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'List ALL open, unverified, failed, and recent durable omega_tasks for this channel with full counts_by_status (never omits PENDING or OUTCOME_UNVERIFIED). Optional args: {"status":"PENDING|RUNNING|COMPLETED|OUTCOME_UNVERIFIED|FAILED","limit":25}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(40, Math.max(1, Number(args.limit || 25)));
      const statusFilter = String(args.status || '').trim().toUpperCase();
      const [rows, statusCountsRes] = await Promise.all([
        statusFilter && ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'OUTCOME_UNVERIFIED'].includes(statusFilter)
          ? db.prepare('SELECT id, task_type, status, error_msg, checkpoint_json, created_at, updated_at FROM omega_tasks WHERE channel_id = ? AND status = ? ORDER BY updated_at DESC LIMIT ?').bind(channelId, statusFilter, limit).all().catch(() => ({ results: [] }))
          : db.prepare(`SELECT id, task_type, status, error_msg, checkpoint_json, created_at, updated_at FROM omega_tasks WHERE channel_id = ?
              ORDER BY CASE status WHEN 'RUNNING' THEN 0 WHEN 'PENDING' THEN 1 WHEN 'OUTCOME_UNVERIFIED' THEN 2 WHEN 'FAILED' THEN 3 ELSE 4 END, updated_at DESC LIMIT ?`).bind(channelId, limit).all().catch(() => ({ results: [] })),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_tasks WHERE channel_id = ? GROUP BY status').bind(channelId).all().catch(() => ({ results: [] })),
      ]);
      const countsByStatus = { COMPLETED: 0, PENDING: 0, RUNNING: 0, OUTCOME_UNVERIFIED: 0, FAILED: 0 };
      for (const sc of (statusCountsRes?.results || [])) {
        countsByStatus[String(sc.status || 'UNKNOWN')] = Number(sc.cnt || 0);
      }
      const rawTasks = rows?.results || [];
      const needTraces = rawTasks.some((r) => ['OUTCOME_UNVERIFIED', 'FAILED'].includes(String(r.status || '')));
      const recentFailTraces = needTraces
        ? (await db.prepare(
            `SELECT execution_id, employee_id, observed_outcome, fallback_reason, actual_model_and_provider_json, created_at
               FROM omega_execution_traces
              WHERE channel_id = ? AND fallback_reason IS NOT NULL
              ORDER BY created_at DESC LIMIT 12`
          ).bind(channelId).all().catch(() => ({ results: [] })))?.results || []
        : [];
      const tasks = rawTasks.map((r) => {
        const cp = extractJsonSafe(r.checkpoint_json) || {};
        const owner = cp.owner_employee_id || cp.owner_role_id || null;
        let traceEvidence = null;
        if (['OUTCOME_UNVERIFIED', 'FAILED'].includes(String(r.status || '')) && owner) {
          const match = recentFailTraces.find((t) => {
            if (t.employee_id !== owner) return false;
            const dt = Math.abs(Date.parse(t.created_at || '') - Date.parse(r.updated_at || ''));
            return Number.isFinite(dt) && dt <= 180000;
          });
          if (match) {
            const meta = extractJsonSafe(match.actual_model_and_provider_json) || {};
            traceEvidence = {
              trace_id: match.execution_id,
              observed_outcome: match.observed_outcome,
              fallback_reason: match.fallback_reason,
              suppressed_fallbacks: meta.suppressed_fallbacks || null,
            };
          }
        }
        return {
          id: r.id,
          task_type: r.task_type,
          status: r.status,
          owner,
          objective_ar: cp.objective_ar || cp.task_ar || null,
          error_msg: r.error_msg || null,
          verified_trace_cause: traceEvidence,
          updated_at: r.updated_at,
        };
      });
      return {
        ok: true,
        data: { count: tasks.length, counts_by_status: countsByStatus, tasks },
        summary_ar: `تم قراءة ${tasks.length} مهمة من سجل omega_tasks (إجمالي القناة: COMPLETED=${countsByStatus.COMPLETED}, PENDING=${countsByStatus.PENDING}, RUNNING=${countsByStatus.RUNNING}, OUTCOME_UNVERIFIED=${countsByStatus.OUTCOME_UNVERIFIED}, FAILED=${countsByStatus.FAILED}) مع إرفاق سبب الفشل الفعلي من آثار التنفيذ لأي مهمة غير مكتملة.`,
      };
    },
  },

  inspect_autonomy_decisions_and_collaboration: {
    name: 'inspect_autonomy_decisions_and_collaboration',
    domain: 'governance',
    layer: 'L2+L6+L8+L11',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Read-only live D1 summary of the 4 autonomy tables for this channel: omega_dynamic_publish_decisions (sovereign publish/episode count decisions), omega_collab_events (multi-agent collaboration rounds), omega_collab_proposals (proposals, dissent & consensus), and omega_proposed_skills (proposed institutional skills). Optional args: {"limit":10}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(25, Math.max(1, Number(args.limit || 10)));
      const summary = await readAutonomyTablesSummary(db, channelId, { limit });
      return {
        ok: true,
        data: summary,
        summary_ar: `ملخص جداول الاستقلالية للقناة (${channelId}): قرارات النشر السيادية=${summary.omega_dynamic_publish_decisions.total}، جولات التعاون=${summary.omega_collab_events.total}، مقترحات التعاون=${summary.omega_collab_proposals.total}، المهارات المقترحة=${summary.omega_proposed_skills.total}.`,
      };
    },
  },

};
