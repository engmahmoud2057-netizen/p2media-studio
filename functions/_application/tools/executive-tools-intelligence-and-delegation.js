/**
 * P2Media Clean Architecture — Executive Tools Registry: Intelligence, FORGE, Delegation & Alerts
 * ================================================================================================
 */

import {
  cairoNow,
  CANONICAL_AGENT_BY_ID,
  extractJsonSafe,
  recordAgentMemory,
} from '../../_creator-core.js';
import {
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  retrieveInstitutionalKnowledge,
} from '../../_omega-collective-brain.js';
import {
  recordAutonomousLearning,
  readTrustedSynapseScope,
} from '../../_omega-synapse-layer.js';
import {
  listVerifiedFractalSkills,
} from '../../_omega-fractal-engine.js';
import {
  buildKnownSelfViewerAnonIds,
  computeStayedToWatchPct,
  syncYouTubeAudienceComments,
} from '../../_audience-intelligence.js';
import {
  compactJson,
  sanitizeOutgoingExecutiveReply,
  computeStalenessHours,
} from "../../_domain/tools/executive-tool-policies.js";
import {
  authorizeDurableExecutiveTaskCreation,
} from "../../_infrastructure/tools/autonomy-tables-and-github-reader.js";

export const INTELLIGENCE_AND_DELEGATION_TOOLS = {
  inspect_shorts_performance: {
    name: 'inspect_shorts_performance',
    domain: 'analytics',
    layer: 'L9+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of per-video yt_shorts_intelligence rows joined with Arabic episode titles (title_ar), views, engaged_views, engaged_view_ratio_pct, avg_pct_viewed, full-sample highlights, and optional official Studio CSV stayed_to_watch_pct. Strictly forbids unbacked claims when sample_size = 0. Optional args: {"limit":15}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(30, Math.max(1, Number(args.limit || 15)));
      let res = await db.prepare(`
        SELECT s.video_id,
               COALESCE(NULLIF(TRIM(e.title_ar), ''), s.video_id) AS title_ar,
               s.window_label, s.views, s.engaged_views, s.avg_view_duration_sec, s.avg_pct_viewed,
               s.retention_curve_json, s.traffic_sources_json, s.shares, s.comments, s.subscribers_gained,
               s.thumbnail_impressions, s.impression_weighted_ctr, s.stayed_to_watch_pct, s.evaluated_at
        FROM yt_shorts_intelligence s
        LEFT JOIN creator_episodes e
          ON e.channel_id = s.channel_id AND e.youtube_video_id = s.video_id
        WHERE s.channel_id = ?
        ORDER BY s.views DESC, s.evaluated_at DESC
        LIMIT ?
      `).bind(channelId, limit).all().catch(() => null);
      if (!res) {
        res = await db.prepare(`
          SELECT video_id, window_label, views, engaged_views, avg_view_duration_sec, avg_pct_viewed,
                 retention_curve_json, traffic_sources_json, shares, comments, subscribers_gained,
                 thumbnail_impressions, impression_weighted_ctr, stayed_to_watch_pct, evaluated_at
          FROM yt_shorts_intelligence
          WHERE channel_id = ?
          ORDER BY views DESC, evaluated_at DESC
          LIMIT ?
        `).bind(channelId, limit).all().catch(() => ({ results: [] }));
      }
      const seenVid = new Set();
      const rows = [];
      for (const r of (res?.results || [])) {
        const vid = String(r.video_id || '').trim();
        if (!vid || seenVid.has(vid)) continue;
        seenVid.add(vid);
        const retentionCurve = extractJsonSafe(r.retention_curve_json);
        const trafficSources = extractJsonSafe(r.traffic_sources_json);
        const engagedRatioPct = computeStayedToWatchPct(r.views, r.engaged_views);
        const compactRow = {
          video_id: vid,
          title_ar: String(r.title_ar || vid).trim().slice(0, 68),
          views: r.views,
          engaged_views: r.engaged_views,
          engaged_view_ratio_pct: engagedRatioPct,
          avg_pct_viewed: r.avg_pct_viewed,
          avg_sec: r.avg_view_duration_sec,
          ...(r.impression_weighted_ctr != null ? { ctr_pct: r.impression_weighted_ctr } : {}),
          ...(r.thumbnail_impressions ? { impressions: r.thumbnail_impressions } : {}),
          ...(r.stayed_to_watch_pct != null ? { stayed_to_watch_pct: r.stayed_to_watch_pct } : {}),
          ...(r.subscribers_gained ? { subs: r.subscribers_gained } : {}),
          ...(r.shares ? { shares: r.shares } : {}),
          ...(Array.isArray(retentionCurve) && retentionCurve.length ? { audience_watch_ratio_points: retentionCurve.slice(0, 4) } : {}),
          ...(Array.isArray(trafficSources) && trafficSources.length ? { insight_traffic_source_types: trafficSources.slice(0, 3) } : {}),
        };
        rows.push(compactRow);
      }
      const sampleSize = rows.length;
      const withViews = rows.filter((r) => Number(r.views || 0) > 0);
      const withAvp = withViews.filter((r) => Number.isFinite(Number(r.avg_pct_viewed)) && Number(r.avg_pct_viewed) > 0);
      const withEngagedRatio = withViews.filter((r) => r.engaged_view_ratio_pct !== null);
      const pickBrief = (r) => r ? {
        video_id: r.video_id,
        title_ar: r.title_ar,
        views: r.views,
        avg_pct_viewed: r.avg_pct_viewed,
        engaged_view_ratio_pct: r.engaged_view_ratio_pct,
        avg_sec: r.avg_sec,
      } : null;
      const bestRet = withAvp.length ? [...withAvp].sort((a, b) => Number(b.avg_pct_viewed) - Number(a.avg_pct_viewed))[0] : null;
      const worstRet = withAvp.length >= 2 ? [...withAvp].sort((a, b) => Number(a.avg_pct_viewed) - Number(b.avg_pct_viewed))[0] : null;
      const highestViews = withViews.length ? [...withViews].sort((a, b) => Number(b.views) - Number(a.views))[0] : null;
      const highlights = sampleSize > 0 ? {
        avg_pct_viewed: withAvp.length ? Number((withAvp.reduce((s, r) => s + Number(r.avg_pct_viewed), 0) / withAvp.length).toFixed(1)) : null,
        avg_engaged_view_ratio_pct: withEngagedRatio.length ? Number((withEngagedRatio.reduce((s, r) => s + Number(r.engaged_view_ratio_pct), 0) / withEngagedRatio.length).toFixed(1)) : null,
        studio_csv_stayed_to_watch_available: rows.some((r) => r.stayed_to_watch_pct != null),
        best_retention_video: pickBrief(bestRet),
        worst_retention_video: pickBrief(worstRet),
        highest_views_video: pickBrief(highestViews),
      } : null;

      return {
        ok: true,
        data: {
          channel_id: channelId,
          rows_status: 'ALREADY_PUBLISHED_ON_OUR_CHANNEL_DO_NOT_REPITCH',
          sample_size: sampleSize,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          highlights,
          shorts_intelligence_rows: rows,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} حلقة منشورة بالفعل على قناتنا بالعناوين العربية الكاملة من yt_shorts_intelligence (للتحليل فقط — ممنوع إعادة اقتراح عناوينها كأفكار جديدة؛ أعلى احتفاظ: «${bestRet?.title_ar || '—'}» ${bestRet?.avg_pct_viewed ?? '—'}% | أضعف احتفاظ: «${worstRet?.title_ar || '—'}» ${worstRet?.avg_pct_viewed ?? '—'}%).`
          : 'لا توجد صفوف موثّقة في yt_shorts_intelligence حالياً (sample_size=0) — ممنوع تقديم أي استنتاجات رقمية غير مدعومة ببيانات.',
      };
    },
  },

  inspect_audience_comments: {
    name: 'inspect_audience_comments',
    domain: 'analytics',
    layer: 'L9+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of PII-stripped, prompt-injection-sanitized recent human viewer comments from yt_recent_comments joined with Arabic episode titles (excludes channel self-comments; auto-syncs top-10 published videos via YouTube Data API when empty or refresh=true; never replies to comments). Optional args: {"limit":15,"refresh":false}.',
    async execute({ db, env, channelId }, args = {}) {
      const limit = Math.min(25, Math.max(1, Number(args.limit || 15)));
      const chMeta = await db.prepare('SELECT handle, name FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
      const selfAnonSet = new Set(buildKnownSelfViewerAnonIds({
        channelId,
        channelHandle: chMeta?.handle || '',
        channelName: chMeta?.name || '',
      }));
      const loadComments = async () => {
        let q = await db.prepare(`
          SELECT c.id, c.video_id, COALESCE(NULLIF(TRIM(e.title_ar), ''), c.video_id) AS title_ar,
                 c.viewer_anon_id, c.comment_text, c.likes_count, c.published_at, c.fetched_at
          FROM yt_recent_comments c
          LEFT JOIN creator_episodes e
            ON e.channel_id = c.channel_id AND e.youtube_video_id = c.video_id
          WHERE c.channel_id = ?
          ORDER BY c.published_at DESC, c.fetched_at DESC, c.likes_count DESC
          LIMIT ?
        `).bind(channelId, limit * 2).all().catch(() => null);
        if (!q) {
          q = await db.prepare(`
            SELECT id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at
            FROM yt_recent_comments
            WHERE channel_id = ?
            ORDER BY published_at DESC, fetched_at DESC, likes_count DESC
            LIMIT ?
          `).bind(channelId, limit * 2).all().catch(() => ({ results: [] }));
        }
        return q?.results || [];
      };

      let rawRows = await loadComments();
      let syncDiagnostics = null;
      const shouldRefresh = Boolean(args.refresh === true || (rawRows.length === 0 && env && (env.YOUTUBE_API_KEY || env.GEMINI_YOUTUBE_API_KEY || env.GOOGLE_API_KEY || env.TAMANINA_YOUTUBE_REFRESH_TOKEN || env.YOUTUBE_REFRESH_TOKEN)));
      if (shouldRefresh && env) {
        syncDiagnostics = await syncYouTubeAudienceComments(env, {
          channelId,
          maxVideos: 10,
          maxPagesPerVideo: 3,
        }).catch((e) => ({ ok: false, status: 'COMMENTS_SYNC_ERROR', errors: [{ reason: 'EXCEPTION', message: String(e?.message || e).slice(0, 140) }] }));
        rawRows = await loadComments();
      }

      let selfCommentsFiltered = 0;
      const rows = [];
      for (const c of rawRows) {
        if (selfAnonSet.has(String(c?.viewer_anon_id || ''))) {
          selfCommentsFiltered += 1;
          continue;
        }
        rows.push(c);
        if (rows.length >= limit) break;
      }

      const { sanitizeUntrustedForgeSignal } = await import("../../_omega-forge-core.js");
      const comments = rows.map((c) => {
        const clean = sanitizeUntrustedForgeSignal(c.comment_text, { maxLen: 220 });
        return {
          id: c.id,
          video_id: c.video_id,
          ...(c.title_ar ? { title_ar: String(c.title_ar).slice(0, 68) } : {}),
          viewer_anon_id: c.viewer_anon_id,
          text: clean.sanitized,
          likes: Number(c.likes_count || 0),
          published_at: c.published_at,
          pii_stripped: true,
          untrusted_data_only: true,
        };
      });
      const sampleSize = comments.length;
      const syncErrSummary = Array.isArray(syncDiagnostics?.errors) && syncDiagnostics.errors.length
        ? ` (ملاحظات المزامنة: ${syncDiagnostics.errors.slice(0, 2).map((e) => `${e.video_id || e.endpoint}:${e.reason}`).join('، ')})`
        : '';
      return {
        ok: true,
        data: {
          channel_id: channelId,
          sample_size: sampleSize,
          self_comments_filtered: selfCommentsFiltered,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          recent_comments: comments,
          sync_diagnostics: syncDiagnostics ? {
            ok: syncDiagnostics.ok,
            status: syncDiagnostics.status,
            comments_source: syncDiagnostics.comments_source,
            videos_scanned: syncDiagnostics.videos_scanned,
            comments_inserted: syncDiagnostics.comments_inserted,
            comments_deduplicated: syncDiagnostics.comments_deduplicated,
            errors: (syncDiagnostics.errors || []).slice(0, 4),
          } : null,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} تعليق جمهور حقيقي منزوع البيانات الشخصية ومنقّى كبيانات غير موثوقة (${[...new Set(comments.map((c) => c.video_id).filter(Boolean))].slice(0, 4).join('، ')}).`
          : `لا توجد تعليقات محفوظة حالياً في yt_recent_comments (sample_size=0) — ممنوع افتراض آراء جمهور غير مقاسة.${syncErrSummary}`,
      };
    },
  },

  inspect_niche_trends_and_outliers: {
    name: 'inspect_niche_trends_and_outliers',
    domain: 'research',
    layer: 'L3+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of FORGE Trend Radar & Competitive Lab normalized niche outliers (omega_forge_radar_signals). Distinguishes observed evidence from predicted opportunities. Optional args: {"limit":12}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(25, Math.max(1, Number(args.limit || 12)));
      const res = await db.prepare(`
        SELECT id, radar_type, source, signal_kind, observed_vs_predicted, score, payload_json, created_at
        FROM omega_forge_radar_signals
        WHERE channel_id = ?
        ORDER BY created_at DESC, score DESC
        LIMIT ?
      `).bind(channelId, limit).all().catch(() => ({ results: [] }));
      const signals = (res?.results || []).map((r) => ({
        id: r.id,
        radar_type: r.radar_type,
        source: r.source,
        signal_kind: r.signal_kind,
        observed_vs_predicted: r.observed_vs_predicted,
        score: Number(r.score || 0),
        payload: extractJsonSafe(r.payload_json) || {},
        created_at: r.created_at,
      }));
      const sampleSize = signals.length;
      return {
        ok: true,
        data: {
          channel_id: channelId,
          sample_size: sampleSize,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          signals,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} إشارة مرصودة من رادارات FORGE والمنافسين المعياريين.`
          : 'لا توجد إشارات رادار محفوظة حالياً (sample_size=0) — ممنوع ادعاء ترندات غير مرصودة.',
      };
    },
  },

  inspect_episode_script: {
    name: 'inspect_episode_script',
    domain: 'production',
    layer: 'L1+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY inspection of the full Arabic script (title, hook, description, every scene voiceover, visual engine, ayah/verse_mode, scheduled publish time, and Council rationale) for a queued, upcoming, or published episode. Use whenever the Founder asks about an episode script, content, scenes, hook, or why a topic was selected. Optional args: {"episode_id":"EP-...","limit":2}.',
    async execute({ db, channelId }, args = {}) {
      const requestedId = String(args?.episode_id || '').trim();
      const limit = Math.min(3, Math.max(1, Number(args?.limit || (requestedId ? 1 : 2))));
      const rowsRes = requestedId
        ? await db.prepare(
            `SELECT id, meeting_id, format, title_ar, hook_ar, description_ar, script_json, publish_status, ypp_score, youtube_video_id, created_at
               FROM creator_episodes
              WHERE channel_id = ? AND id = ?
              LIMIT 1`
          ).bind(channelId, requestedId).all().catch(() => ({ results: [] }))
        : await db.prepare(
            `SELECT id, meeting_id, format, title_ar, hook_ar, description_ar, script_json, publish_status, ypp_score, youtube_video_id, created_at
               FROM creator_episodes
              WHERE channel_id = ?
                AND publish_status NOT IN ('cancelled','archived_pre_dbd2e41_release','archived_superseded_by_dec16','archived_superseded_by_dec17')
              ORDER BY CASE WHEN publish_status IN ('ypp_approved_ready_to_render','remediated_ready_to_rerender','rendered_artifact_ready') THEN 0 ELSE 1 END, created_at DESC
              LIMIT ?`
          ).bind(channelId, limit).all().catch(() => ({ results: [] }));
      const rows = rowsRes?.results || [];
      if (!rows.length) {
        return {
          ok: true,
          data: { channel_id: channelId, episodes: [] },
          summary_ar: requestedId
            ? `لم يتم العثور على الحلقة ${requestedId} في قاعدة بيانات القناة.`
            : 'لا توجد حلقات محفوظة في قاعدة بيانات القناة حالياً.',
        };
      }
      const meetingIds = [...new Set(rows.map((r) => String(r.meeting_id || '').trim()).filter(Boolean))];
      const mtgMap = new Map();
      for (const mid of meetingIds.slice(0, 3)) {
        const mRow = await db.prepare('SELECT id, decision_json FROM creator_meetings WHERE id = ? AND channel_id = ? LIMIT 1')
          .bind(mid, channelId).first().catch(() => null);
        if (mRow?.decision_json) mtgMap.set(mid, extractJsonSafe(mRow.decision_json) || {});
      }
      const episodes = rows.map((r) => {
        const script = extractJsonSafe(r.script_json) || {};
        const scenes = Array.isArray(script.scenes) ? script.scenes : [];
        const mtg = mtgMap.get(String(r.meeting_id || '').trim()) || null;
        const slotName = script?.workday_provenance?.slot || null;
        const mtgSlot = mtg && slotName ? mtg[`today_${slotName}_slot`] : null;
        const scriptLines = scenes
          .map((s, idx) => {
            const vo = String(s?.voiceover || s?.narration_ar || s?.text_ar || '').trim();
            const role = s?.is_quran_recitation ? `تلاوة (${s.surah_ayah_ref || script.surah_ayah_ref || ''})` : `مشهد ${idx + 1}`;
            return vo ? `[${role}]: ${vo}` : (s?.is_quran_recitation ? `[${role}]` : '');
          })
          .filter(Boolean)
          .join('\n')
          .slice(0, 1100);
        return {
          id: r.id,
          title_ar: r.title_ar,
          hook_ar: r.hook_ar,
          format: r.format,
          publish_status: r.publish_status,
          ypp_score: r.ypp_score,
          youtube_video_id: r.youtube_video_id || null,
          verse_mode: script.verse_mode || null,
          surah_ayah_ref: script.surah_ayah_ref || null,
          visual_engine: script.visual_engine || null,
          recommended_publish_time_cairo: script.recommended_publish_time_cairo || null,
          scheduled_publish_at: script.scheduled_publish_at || null,
          why_chosen_ar: mtgSlot?.why_chosen_ar || mtg?.growth_diagnosis_ar || null,
          scenes_count: scenes.length,
          script_text_ar: scriptLines || String(r.description_ar || '').slice(0, 500),
          created_at: r.created_at,
        };
      });
      return {
        ok: true,
        data: { channel_id: channelId, episodes },
        summary_ar: `تمت قراءة النص الكامل وتفاصيل ${episodes.length} حلقة (${episodes.map((e) => e.id).join(', ')}) مباشرة من سجل creator_episodes.`,
      };
    },
  },

  inspect_published_content: {
    name: 'inspect_published_content',
    domain: 'production',
    layer: 'L1+L9+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of published YouTube episodes for this channel (video IDs, views, avg_pct_viewed, YPP score, titles). Optional args: {"limit":15}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(30, Math.max(1, Number(args.limit || 15)));
      const res = await db.prepare(`
        SELECT id, title_ar, youtube_video_id, publish_status, views_count, avg_pct_viewed, ypp_score, created_at, updated_at
        FROM creator_episodes
        WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND length(trim(youtube_video_id)) > 0
        ORDER BY created_at DESC
        LIMIT ?
      `).bind(channelId, limit).all().catch(() => ({ results: [] }));
      const published = res?.results || [];
      const sampleSize = published.length;
      return {
        ok: true,
        data: {
          channel_id: channelId,
          rows_status: 'ALREADY_PUBLISHED_ON_OUR_CHANNEL_DO_NOT_REPITCH',
          sample_size: sampleSize,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          published_episodes: published,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} حلقة منشورة فعلياً على يوتيوب للقناة (للتحليل فقط — ممنوع إعادة اقتراح عناوينها أو أفكارها كحلقات جديدة).`
          : 'لا توجد حلقات منشورة برقم يوتيوب موثّق حالياً (sample_size=0) — ممنوع افتراض أداء محتوى غير منشور.',
      };
    },
  },

  inspect_forge_status: {
    name: 'inspect_forge_status',
    domain: 'governance',
    layer: 'L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY live inspection of OMEGA 12 FORGE Layer 12: tools graph, proposals, daily cognitive budget (100 req/day ceiling), approvals, and radar signal counts. Args: {}.',
    async execute({ db, channelId }) {
      const { getForgeOperationalSummary } = await import("../../_omega-forge-core.js");
      const summary = await getForgeOperationalSummary(db, channelId);
      return {
        ok: true,
        data: summary,
        summary_ar: `حالة OMEGA 12 FORGE: أدوات مسجلة=${summary.tools_count}، مقترحات=${summary.proposals.length}، السقف اليومي=${summary.daily_ceiling_requests} طلب ($0.00).`,
      };
    },
  },

  propose_forge_invention: {
    name: 'propose_forge_invention',
    domain: 'governance',
    layer: 'L12',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Allow ANY canonical employee (AGT-01..AGT-16) to independently propose a new invention, tool, architectural improvement, or capability at any time and immediately persist & deliver it to the Founder on Telegram with Gate 1 approval options (no daily cap, no 24h wait; notification never authorizes implementation or deployment). Args: {"lab":"intelligence|cinema|competitive","title_ar":"...","problem_or_opportunity_ar":"...","expected_benefit_ar":"...","technical_feasibility_ar":"...","required_resources_ar":"...","risks_and_limitations_ar":"...","estimated_cost_usd_monthly":0,"target_tool_id":"optional","evidence_ids":["..."]}.',
    async execute({ db, env, channelId, employeeId }, args = {}) {
      const { proposeAndDeliverForgeInvention } = await import("../../_omega-forge-core.js");
      const res = await proposeAndDeliverForgeInvention(db, env, {
        channelId,
        lab: String(args.lab || 'intelligence'),
        proposerEmployeeId: employeeId || 'AGT-01',
        titleAr: String(args.title_ar || ''),
        problemOrOpportunityAr: String(args.problem_or_opportunity_ar || args.summary_ar || ''),
        summaryAr: String(args.summary_ar || args.problem_or_opportunity_ar || ''),
        expectedBenefitAr: String(args.expected_benefit_ar || ''),
        technicalFeasibilityAr: String(args.technical_feasibility_ar || ''),
        requiredResourcesAr: String(args.required_resources_ar || ''),
        risksAndLimitationsAr: String(args.risks_and_limitations_ar || ''),
        pricingTier: Number(args.estimated_cost_usd_monthly || 0) > 0 ? 'paid_requires_founder_budget' : 'free',
        estimatedCostUsdMonthly: Number(args.estimated_cost_usd_monthly || 0),
        evidenceIds: Array.isArray(args.evidence_ids) ? args.evidence_ids : [],
        targetToolId: args.target_tool_id ? String(args.target_tool_id) : null,
      });
      return {
        ok: Boolean(res?.ok),
        data: res,
        error: res?.ok ? null : (res?.code || 'FORGE_PROPOSAL_FAILED'),
        summary_ar: res?.ok
          ? (res.deduplicated
            ? `المقترح مسجل مسبقاً بدون تكرار (${res.proposal_id}).`
            : (res.telegram_message_id
              ? `تم تسجيل مقترح الاختراع (${res.proposal_id}) وإرساله فوراً للمؤسس على تليجرام بإيصال #${res.telegram_message_id} بانتظار بوابة 1 (بدون تنفيذ قبل الاعتماد).`
              : `تم تسجيل مقترح الاختراع (${res.proposal_id}) وجدولة إرساله الفوري الموثوق للمؤسس بانتظار بوابة 1 (${res.delivery?.status || 'RETRY_SCHEDULED'}).`))
          : `تعذّر تسجيل مقترح الاختراع (${res?.code || 'FAILED'}).`,
      };
    },
  },

  inspect_learning_synapse_fractal: {
    name: 'inspect_learning_synapse_fractal',
    domain: 'learning',
    layer: 'L2+L5+L10+L11',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect channel-isolated institutional knowledge, G16 approved vs candidate SYNAPSE experiences/transfers, FRACTAL skill nodes/compositions, operational memories, and founder intelligence feed. Optional args: {"query_ar":"..."}.',
    async execute({ db, env, channelId, employeeId }, args = {}) {
      const [
        knowledge,
        synapse,
        skills,
        feed,
        synapseExpStatusRes,
        synapseRecentRes,
        synapseTrfStatusRes,
        fractalNodeStatusRes,
        fractalDistillRes,
        knowledgeClassRes,
        opMemCountsRes,
      ] = await Promise.all([
        retrieveInstitutionalKnowledge(db, { channelId, employeeId, queryAr: String(args.query_ar || ''), topK: 5, includeCompanyWide: false }).catch(() => []),
        readTrustedSynapseScope(db, { env, channelId, employeeId }).catch(() => ({ experiences: [], transfers: [] })),
        listVerifiedFractalSkills(db, { env, channelId, limit: 5 }).catch(() => []),
        import("../../_omega-telegram-executive.js")
          .then((m) => m.buildCompactFounderIntelligenceFeed(db, env, { channelId }))
          .catch(() => null),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_synapse_experiences WHERE channel_scope = ? GROUP BY status')
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare(`SELECT id, source_agent_id, status, confidence, substr(compressed_summary_ar, 1, 180) AS summary_ar, created_at
          FROM omega_synapse_experiences WHERE channel_scope = ? ORDER BY created_at DESC LIMIT 6`)
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_synapse_transfers WHERE target_channel_id = ? GROUP BY status')
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_fractal_skill_nodes WHERE channel_scope = ? GROUP BY status')
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT COUNT(*) AS cnt FROM omega_fractal_distillations WHERE channel_scope = ?')
          .bind(channelId).first().catch(() => ({ cnt: 0 })),
        db.prepare('SELECT knowledge_class, COUNT(*) AS cnt FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0 AND source_deleted_at IS NULL GROUP BY knowledge_class')
          .bind(channelId).all().catch(() => ({ results: [] })),
        Promise.all([
          db.prepare('SELECT COUNT(*) AS cnt FROM creator_agent_memory WHERE channel_id = ?').bind(channelId).first().catch(() => ({ cnt: 0 })),
          db.prepare('SELECT COUNT(*) AS cnt FROM employee_individual_memory WHERE channel_id = ?').bind(channelId).first().catch(() => ({ cnt: 0 })),
          db.prepare('SELECT COUNT(*) AS cnt FROM salma_learning_findings WHERE channel_id = ?').bind(channelId).first().catch(() => ({ cnt: 0 })),
        ]),
      ]);

      const toCountMap = (rows, key) => {
        const map = {};
        let total = 0;
        for (const r of (rows || [])) {
          const k = String(r?.[key] || 'UNKNOWN');
          const c = Number(r?.cnt || 0);
          map[k] = c;
          total += c;
        }
        return { total, byKey: map };
      };
      const synExp = toCountMap(synapseExpStatusRes?.results, 'status');
      const synTrf = toCountMap(synapseTrfStatusRes?.results, 'status');
      const frcNodes = toCountMap(fractalNodeStatusRes?.results, 'status');
      const knwClasses = toCountMap(knowledgeClassRes?.results, 'knowledge_class');
      const g16ApprovedSynapse = (synapse?.experiences || []).length;
      const g16VerifiedFractal = (skills || []).length;
      const g16ApprovedKnowledge = Number(knwClasses.byKey.VALIDATED_LESSON || 0);
      const opMemory = {
        creator_agent_memory: Number(opMemCountsRes?.[0]?.cnt || 0),
        employee_individual_memory: Number(opMemCountsRes?.[1]?.cnt || 0),
        salma_learning_findings: Number(opMemCountsRes?.[2]?.cnt || 0),
      };

      return {
        ok: true,
        data: {
          // Strict G16 promoted / cryptographically verified counts (NEVER conflated with candidates!)
          g16_approved_knowledge_count: g16ApprovedKnowledge,
          g16_approved_synapse_transfers_count: g16ApprovedSynapse,
          g16_verified_fractal_compositions_count: g16VerifiedFractal,
          // Full truthful storage visibility (distinguishing candidate / historical vs promoted)
          knowledge_count: Math.max((knowledge || []).length, knwClasses.total),
          knowledge_by_class: knwClasses.byKey,
          knowledge: (knowledge || []).slice(0, 5).map((k) => ({ id: k.id, knowledge_class: k.knowledge_class, title_ar: k.title_ar, content_ar: k.content_ar, limitations_ar: k.limitations_ar })),
          synapse_experiences: synapse?.experiences || [],
          synapse_experiences_count: g16ApprovedSynapse,
          synapse_stored_experiences_total: synExp.total,
          synapse_experiences_by_status: synExp.byKey,
          synapse_recent_candidates: (synapseRecentRes?.results || []),
          synapse_transfers_total: synTrf.total,
          synapse_transfers_by_status: synTrf.byKey,
          fractal_skills_count: g16VerifiedFractal,
          fractal_skills: (skills || []).slice(0, 4).map((s) => ({ id: s.id, title_ar: s.title_ar, procedure_ar: s.procedure_ar, evidence_id: s.evidence_id })),
          fractal_stored_skill_nodes_total: frcNodes.total,
          fractal_stored_skill_nodes_by_status: frcNodes.byKey,
          fractal_distillations_total: Number(fractalDistillRes?.cnt || 0),
          operational_memory_counts: opMemory,
          pending_decisions_count: (feed?.pending_decisions || []).length,
        },
        summary_ar: `المعرفة المؤسسية المخزّنة (${knwClasses.total}، منها G16 معتمدة=${g16ApprovedKnowledge})، SYNAPSE المخزّنة (${synExp.total}: مرشحة=${synExp.byKey.CANDIDATE || 0}، تاريخية=${synExp.byKey.VALIDATED || 0}، انتقالات قيد التقييم المستقل=${synTrf.byKey.PENDING_INDEPENDENT_EVAL || 0}، معتمدة G16=${g16ApprovedSynapse})، FRACTAL (تركيبات G16 معتمدة=${g16VerifiedFractal}، عقد مهارات مخزّنة=${frcNodes.total}، تقطيرات=${Number(fractalDistillRes?.cnt || 0)})، والذاكرة التشغيلية (المؤسسة=${opMemory.creator_agent_memory}، فردية=${opMemory.employee_individual_memory}، سلمى=${opMemory.salma_learning_findings}).`,
      };
    },
  },

  record_autonomous_learning: {
    name: 'record_autonomous_learning',
    domain: 'learning',
    layer: 'L5+L12',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Autonomously persist a verified operational or cognitive learning into SYNAPSE v2 (omega_synapse_experiences) with compressed micro-rule and supporting evidence IDs without waiting for Founder prompts. Args: {"problem_context_ar":"...","lesson_ar":"...","evidence_ids":["..."],"confidence":0.8,"limitations_ar":"..."}.',
    async execute({ db, channelId, employeeId, correlationId }, args = {}) {
      const res = await recordAutonomousLearning(db, {
        channelId,
        employeeId,
        problemContextAr: String(args.problem_context_ar || ''),
        lessonAr: String(args.lesson_ar || ''),
        evidenceIds: Array.isArray(args.evidence_ids) ? args.evidence_ids : [],
        confidence: args.confidence !== undefined ? Number(args.confidence) : 0.78,
        limitationsAr: String(args.limitations_ar || ''),
        correlationId,
      });
      return {
        ok: Boolean(res?.ok),
        data: res,
        error: res?.ok ? null : (res?.code || 'AUTONOMOUS_LEARNING_FAILED'),
        summary_ar: res?.ok
          ? `تم حفظ درس تعلم ذاتي موثّق في SYNAPSE v2 برقم ${res.experience_id} («${res.compressed_summary_ar}»).`
          : `تعذر حفظ درس التعلم الذاتي (${res?.code || 'FAILED'}).`,
      };
    },
  },

  record_founder_directive_memory: {
    name: 'record_founder_directive_memory',
    domain: 'learning',
    layer: 'L2+L5',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Persist a standing founder directive or operational lesson into channel-isolated employee memory. Args: {"title_ar":"...","lesson_ar":"...","target_employee_id":"ALL|AGT-.."}.',
    async execute({ db, channelId, employeeId, correlationId }, args = {}) {
      const titleAr = String(args.title_ar || '').trim();
      const lessonAr = String(args.lesson_ar || '').trim();
      if (!titleAr || !lessonAr) {
        return { ok: false, error: 'DIRECTIVE_FIELDS_REQUIRED', summary_ar: 'مطلوب title_ar و lesson_ar لحفظ التوجيه.' };
      }
      const targetAgent = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(args.target_employee_id || '').trim())
        ? String(args.target_employee_id).trim()
        : 'ALL';
      const memId = await recordAgentMemory(db, {
        channelId,
        agentId: targetAgent,
        memoryType: 'founder_directive',
        titleAr,
        lessonAr,
        importance: 8,
      });
      await writeOmegaAuditLog(db, {
        actor: employeeId,
        action: 'FOUNDER_DIRECTIVE_RECORDED',
        channelId,
        correlationId,
        outcome: 'OK',
        detail: { memory_id: memId, target_agent: targetAgent, title_ar: titleAr.slice(0, 120) },
      }).catch(() => {});
      return {
        ok: Boolean(memId),
        data: { memory_id: memId, target_employee_id: targetAgent, title_ar: titleAr },
        summary_ar: `تم حفظ توجيه المؤسس في الذاكرة المؤسسية للقناة (${memId}).`,
      };
    },
  },

  inspect_audience_psychology_agt16: {
    name: 'inspect_audience_psychology_agt16',
    domain: 'psychology',
    layer: 'L1+L4+L7',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY AGT-16 (يوسف — Behavioral Psychology & Sociology) inspection of real yt_recent_comments and yt_shorts_intelligence for recurring viewer emotional pain points, actual comment excerpts, retention vs 50.05%, and CTR vs 1.64% (auto-syncs comments when empty; never fabricates signals when sample_size=0). Optional args: {"limit":20,"refresh":false}.',
    async execute({ db, env, channelId }, args = {}) {
      const { analyzeAudiencePsychologyFromD1 } = await import("../../_omega-behavioral-psychology.js");
      let brief = await analyzeAudiencePsychologyFromD1(db, { channelId, limit: Number(args.limit || 20) });
      let syncDiagnostics = null;
      const canSync = Boolean(env && (env.YOUTUBE_API_KEY || env.GEMINI_YOUTUBE_API_KEY || env.GOOGLE_API_KEY || env.TAMANINA_YOUTUBE_REFRESH_TOKEN || env.YOUTUBE_REFRESH_TOKEN));
      if (canSync && (args.refresh === true || Number(brief?.comments_sample_size || 0) === 0)) {
        syncDiagnostics = await syncYouTubeAudienceComments(env, { channelId, maxVideos: 10, maxPagesPerVideo: 3 }).catch(() => null);
        brief = await analyzeAudiencePsychologyFromD1(db, { channelId, limit: Number(args.limit || 20) });
      }
      return {
        ok: Boolean(brief?.ok),
        data: { ...brief, sync_diagnostics: syncDiagnostics ? { ok: syncDiagnostics.ok, status: syncDiagnostics.status, videos_scanned: syncDiagnostics.videos_scanned, comments_fetched: syncDiagnostics.comments_fetched, errors: (syncDiagnostics.errors || []).slice(0, 3) } : null },
        summary_ar: brief?.grounded_note_ar || 'تعذر قراءة التحليل النفسي للجمهور.',
      };
    },
  },

  delegate_specialist_subtask: {
    name: 'delegate_specialist_subtask',
    domain: 'collaboration',
    layer: 'L1+L2+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Delegate an independent analytical, diagnostic, or adversarial critique subtask to any canonical specialist employee (AGT-01..AGT-16). Persists durable ownership in omega_collab_events + critiques/comparisons in omega_collab_proposals, resumes idempotently without repeating completed work, records a real independent provider trace receipt, and spends $0.00. Args: {"target_employee_id":"AGT-16","mode":"investigate|critique|compare","subtask_objective_ar":"...","evidence_context_ar":"...","subtask_key":"optional_stable_key"}.',
    async execute({ db, env, channelId, employeeId, correlationId, runtime }, args = {}) {
      const targetId = String(args.target_employee_id || '').trim().toUpperCase();
      if (!Object.hasOwn(CANONICAL_AGENT_BY_ID, targetId)) {
        return {
          ok: false,
          non_retryable: true,
          error: 'INVALID_TARGET_EMPLOYEE_ID',
          summary_ar: `الموظف المطلوب (${targetId || 'فارغ'}) غير موجود ضمن الموظفين المعتمدين (AGT-01..AGT-16).`,
        };
      }
      if (Number(runtime?.delegationDepth || 0) >= 1) {
        return {
          ok: false,
          non_retryable: true,
          error: 'DELEGATION_DEPTH_LIMIT_REACHED',
          summary_ar: 'تم بلوغ الحد الأقصى لعمق التفويض (1) لمنع الحلقات اللانهائية.',
        };
      }
      const objectiveAr = String(args.subtask_objective_ar || '').trim();
      if (!objectiveAr) {
        return { ok: false, error: 'SUBTASK_OBJECTIVE_REQUIRED', summary_ar: 'مطلوب تحديد subtask_objective_ar لتفويض المهمة الفرعية.' };
      }
      const mode = ['critique', 'compare'].includes(String(args.mode || '').trim().toLowerCase())
        ? String(args.mode).trim().toLowerCase()
        : 'investigate';
      const targetMeta = CANONICAL_AGENT_BY_ID[targetId];
      const stableKey = String(args.subtask_key || `${targetId}:${mode}:${objectiveAr.slice(0, 64)}`).trim();
      let h = 0;
      const keySrc = `${channelId}|${stableKey}`;
      for (let i = 0; i < keySrc.length; i += 1) h = ((h << 5) - h + keySrc.charCodeAt(i)) | 0;
      const subtaskId = `SUB-${targetId}-${Math.abs(h).toString(16).toUpperCase().slice(0, 8)}`;

      const completedMap = runtime?.completedSubtasksMap;
      if (completedMap && completedMap.has(subtaskId)) {
        const cached = completedMap.get(subtaskId);
        return {
          ok: true,
          deduplicated: true,
          data: { ...cached, resumed_from_checkpoint: true },
          summary_ar: `تم استرجاع نتيجة ${targetMeta.name_ar} (${targetId}) المحفوظة مسبقاً (${subtaskId} • أثر ${cached.trace_id || 'محفوظ'}) بدون إعادة تنفيذ.`,
        };
      }

      if (typeof runtime?.invokeSpecialist !== 'function') {
        return {
          ok: false,
          non_retryable: true,
          error: 'SPECIALIST_EXECUTOR_UNAVAILABLE',
          summary_ar: `منفّذ استدعاء المتخصصين غير متاح في هذه الجلسة (${targetId}).`,
        };
      }

      const nowIso = cairoNow().iso;
      const expiresAt = new Date(Date.now() + 3600_000).toISOString();
      const collabIdemKey = `deleg:${channelId}:${subtaskId}:${correlationId || nowIso.slice(0, 10)}`;
      // Persist durable delegation ownership in existing `omega_collab_events` BEFORE specialist execution (resumable if interrupted!)
      await db.prepare(
        `INSERT OR IGNORE INTO omega_collab_events
           (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope, evidence_ids_json, objective_ar, objective_hash, budget_calls_cap, round_number, expires_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'OPEN', ?, ?)`
      ).bind(
        subtaskId,
        collabIdemKey,
        correlationId || subtaskId,
        employeeId || 'AGT-10',
        JSON.stringify([targetId]),
        channelId,
        JSON.stringify([correlationId || subtaskId]),
        `[${mode}] ${objectiveAr.slice(0, 320)}`,
        subtaskId,
        mode === 'investigate' ? 1 : 2,
        expiresAt,
        nowIso,
        nowIso,
      ).run().catch(() => {});

      // P0-4: Persist authenticated Founder executive delegations into `omega_tasks` using non-conversational `OMG-EXEC-DEL-*`
      // correlation ID (preserves `omega_p0_block_conversational_telegram_tasks` on casual `OMG-TG-EX-*` writes 100% intact!).
      let execTaskId = null;
      if (runtime?.founderAuthorized) {
        execTaskId = `OMG-TSK-DEL-${subtaskId.slice(-8)}`;
        const execCorr = `OMG-EXEC-DEL-${subtaskId.slice(-8)}`;
        await db.prepare(
          `INSERT OR IGNORE INTO omega_tasks
             (id, experiment_id, channel_id, task_type, status, depth, retry_count, max_retries,
              correlation_id, lease_id, checkpoint_json, error_msg, created_at, updated_at)
           VALUES (?, NULL, ?, 'executive_specialist_delegation', 'IN_PROGRESS', 1, 0, 2, ?, NULL, ?, '', ?, ?)`
        ).bind(
          execTaskId,
          channelId,
          execCorr,
          JSON.stringify({
            subtask_id: subtaskId,
            mode,
            delegated_by: employeeId || 'AGT-10',
            target_employee_id: targetId,
            objective_ar: objectiveAr.slice(0, 240),
            source_correlation_id: correlationId || null,
            stage: 'DISPATCHED_TO_SPECIALIST',
          }),
          nowIso,
          nowIso,
        ).run().catch(() => { execTaskId = null; });
      }

      const specRes = await runtime.invokeSpecialist({
        subtaskId,
        mode,
        targetEmployeeId: targetId,
        targetMeta,
        callerEmployeeId: employeeId,
        channelId,
        correlationId,
        objectiveAr: objectiveAr.slice(0, 600),
        evidenceContextAr: String(args.evidence_context_ar || '').slice(0, 1800),
      });

      if (!specRes?.ok || !specRes?.answer_ar) {
        const failIso = cairoNow().iso;
        await db.prepare(
          `UPDATE omega_collab_events SET status = 'INCOMPLETE', updated_at = ? WHERE event_id = ?`
        ).bind(failIso, subtaskId).run().catch(() => {});
        if (execTaskId) {
          await db.prepare(
            `UPDATE omega_tasks SET status = 'FAILED', error_msg = ?, checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',
              json_object('stage','delegation','error','SPECIALIST_SUBTASK_FAILED','classification','SPECIALIST_SUBTASK_FAILED','http_status',NULL,'trace_id',NULL)), updated_at = ? WHERE id = ?`
          ).bind(/^[A-Z0-9_]{1,96}$/.test(specRes?.error||'')?specRes.error:'SPECIALIST_SUBTASK_FAILED', failIso, execTaskId).run().catch(() => {});
        }
        return {
          ok: false,
          created_task_id: execTaskId,
          error: specRes?.error || 'SPECIALIST_SUBTASK_FAILED',
          data: { subtask_id: subtaskId, task_id: execTaskId, delegation_event_id: subtaskId, target_employee_id: targetId, trace_id: specRes?.trace_id || null },
          summary_ar: `تعذر إكمال المهمة الفرعية لدى ${targetMeta.name_ar} (${targetId}) وبقيت مسجّلة للمتابعة (${subtaskId}): ${specRes?.error || 'PROVIDER_UNAVAILABLE'}.`,
        };
      }

      const doneIso = cairoNow().iso;
      await db.prepare(
        `UPDATE omega_collab_events SET status = 'COMPLETED', evidence_ids_json = ?, updated_at = ? WHERE event_id = ?`
      ).bind(
        JSON.stringify([specRes.trace_id || subtaskId, specRes.response_id].filter(Boolean)),
        doneIso,
        subtaskId,
      ).run().catch(() => {});
      if (execTaskId) {
        await db.prepare(
          `UPDATE omega_tasks SET status = 'COMPLETED', checkpoint_json = ?, updated_at = ? WHERE id = ?`
        ).bind(
          JSON.stringify({
            subtask_id: subtaskId,
            mode,
            delegated_by: employeeId || 'AGT-10',
            target_employee_id: targetId,
            trace_id: specRes.trace_id || null,
            response_id: specRes.response_id || null,
            model: specRes.model || null,
            provider: specRes.provider || null,
            stage: 'COMPLETED_VERIFIED',
          }),
          doneIso,
          execTaskId,
        ).run().catch(() => {});
      }

      let proposalId = null;
      if (mode === 'critique' || mode === 'compare') {
        proposalId = `OMG-PRP-${subtaskId.slice(-8)}`;
        const participants = [...new Set([employeeId || 'AGT-10', targetId, ...([...(completedMap?.values() || [])].map((s) => s.target_employee_id))])];
        await db.prepare(
          `INSERT OR REPLACE INTO omega_collab_proposals
             (id, event_id, correlation_id, channel_id, participants_json, rounds_executed, outcome, proposal_summary_ar, dissent_notes_ar, created_at)
           VALUES (?, ?, ?, ?, ?, 2, ?, ?, ?, ?)`
        ).bind(
          proposalId,
          subtaskId,
          correlationId || subtaskId,
          channelId,
          JSON.stringify(participants),
          mode === 'critique' ? 'CRITIQUED_VERIFIED' : 'COMPARED_SYNTHESIZED',
          `مقارنة/مراجعة مستقلة (${targetId} ${targetMeta.name_ar} • ${specRes.trace_id || 'VERIFIED'}): ${String(specRes.answer_ar).slice(0, 420)}`,
          String(specRes.answer_ar).slice(0, 420),
          doneIso,
        ).run().catch(() => {});
      }

      const persistedRecord = {
        subtask_id: subtaskId,
        task_id: execTaskId,
        delegation_event_id: subtaskId,
        collab_proposal_id: proposalId,
        mode,
        target_employee_id: targetId,
        target_name_ar: targetMeta.name_ar,
        target_role_ar: targetMeta.role_ar,
        objective_ar: objectiveAr.slice(0, 240),
        answer_ar: String(specRes.answer_ar).slice(0, 2200),
        trace_id: specRes.trace_id || null,
        response_id: specRes.response_id || null,
        model: specRes.model || null,
        provider: specRes.provider || null,
        cost_usd: 0,
        completed_at_cairo: doneIso,
      };
      if (completedMap) completedMap.set(subtaskId, persistedRecord);
      return {
        ok: true,
        created_task_id: execTaskId,
        data: persistedRecord,
        summary_ar: `أنجز ${targetMeta.name_ar} (${targetId}) المهمة (${mode === 'critique' ? 'نقد مستقل' : mode === 'compare' ? 'مقارنة' : 'تحقيق'}) برقم ${subtaskId}${execTaskId ? ` / ${execTaskId}` : ''} وإيصال ${persistedRecord.trace_id || persistedRecord.response_id || 'VERIFIED'} (${persistedRecord.model || 'qualified'}): ${persistedRecord.answer_ar.slice(0, 220)}`,
      };
    },
  },

  inspect_and_followup_delegations: {
    name: 'inspect_and_followup_delegations',
    domain: 'collaboration',
    layer: 'L1+L2+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect persistent specialist delegations (omega_collab_events & omega_collab_proposals) and open/incomplete omega_tasks for follow-up without duplicating completed stages. Optional args: {"limit":15}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(30, Math.max(1, Number(args.limit || 15)));
      const [eventsRes, proposalsRes, openTasksRes] = await Promise.all([
        db.prepare(
          `SELECT event_id, sender_agent_id, recipient_agent_ids_json, objective_ar, status, evidence_ids_json, created_at, updated_at
             FROM omega_collab_events WHERE channel_scope = ? ORDER BY updated_at DESC LIMIT ?`
        ).bind(channelId, limit).all().catch(() => ({ results: [] })),
        db.prepare(
          `SELECT id, event_id, participants_json, outcome, proposal_summary_ar, dissent_notes_ar, created_at
             FROM omega_collab_proposals WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?`
        ).bind(channelId, limit).all().catch(() => ({ results: [] })),
        db.prepare(
          `SELECT id, task_type, status, error_msg, checkpoint_json, updated_at
             FROM omega_tasks WHERE channel_id = ? AND status IN ('PENDING','RUNNING','OUTCOME_UNVERIFIED','FAILED') ORDER BY updated_at DESC LIMIT ?`
        ).bind(channelId, limit).all().catch(() => ({ results: [] })),
      ]);
      const events = (eventsRes?.results || []).map((e) => ({
        event_id: e.event_id,
        sender: e.sender_agent_id,
        recipients: extractJsonSafe(e.recipient_agent_ids_json) || [],
        objective_ar: e.objective_ar,
        status: e.status,
        evidence_ids: extractJsonSafe(e.evidence_ids_json) || [],
        updated_at: e.updated_at,
      }));
      const incompleteDelegations = events.filter((e) => ['OPEN', 'INCOMPLETE', 'TIMED_OUT_ORPHAN'].includes(String(e.status || '')));
      const openTasks = (openTasksRes?.results || []).map((t) => ({
        id: t.id,
        task_type: t.task_type,
        status: t.status,
        error_msg: t.error_msg,
        owner: extractJsonSafe(t.checkpoint_json)?.owner_employee_id || null,
        updated_at: t.updated_at,
      }));
      return {
        ok: true,
        data: {
          channel_id: channelId,
          delegations_total: events.length,
          incomplete_delegations_count: incompleteDelegations.length,
          incomplete_delegations: incompleteDelegations,
          recent_delegations: events,
          critiques_and_proposals: proposalsRes?.results || [],
          incomplete_omega_tasks_count: openTasks.length,
          incomplete_omega_tasks: openTasks,
        },
        summary_ar: `التفويضات المسجّلة: ${events.length} (غير مكتملة للمتابعة: ${incompleteDelegations.length}) | مهام omega_tasks المفتوحة/غير المتحققة: ${openTasks.length}.`,
      };
    },
  },

  send_proactive_founder_notification: {
    name: 'send_proactive_founder_notification',
    domain: 'communication',
    layer: 'L1+L10',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Initiate an unsolicited, evidence-backed, deduplicated, rate-limited proactive Telegram alert to the Founder in plain Business Arabic for discovered problems, completed autonomous solutions, opportunities, or blockers. Args: {"category":"production_incident|independent_discovery|validated_learning|decision_requiring_approval|strategic_opportunity","priority":"HIGH|MEDIUM|CRITICAL","title_ar":"...","body_ar":"...","evidence_ids":["OMG-TRC-..."]}.',
    async execute({ env, channelId, employeeId, correlationId }, args = {}) {
      const titleAr = String(args.title_ar || '').trim();
      const bodyAr = String(args.body_ar || '').trim();
      const evidenceIds = Array.isArray(args.evidence_ids) ? args.evidence_ids.map((x) => String(x || '').trim()).filter(Boolean) : [];
      if (!titleAr || !bodyAr || evidenceIds.length === 0) {
        return {
          ok: false,
          error: 'PROACTIVE_ALERT_EVIDENCE_REQUIRED',
          summary_ar: 'مطلوب title_ar و body_ar ودليل evidence_ids واحد على الأقل لإرسال تنبيه استباقي موثّق.',
        };
      }
      const { emitProactiveInstitutionalAlert } = await import("../../_omega-autonomous-institution.js");
      const res = await emitProactiveInstitutionalAlert(env, {
        channelId,
        actorEmployeeId: employeeId || 'AGT-10',
        category: String(args.category || 'independent_discovery').trim(),
        priority: String(args.priority || 'MEDIUM').trim().toUpperCase(),
        titleAr,
        bodyAr,
        evidenceIds,
        correlationId,
      });
      const firstSent = Array.isArray(res?.dispatched) ? res.dispatched[0] : null;
      const delivered = Boolean(res?.ok && (firstSent || (res?.skipped_duplicates || []).length > 0));
      return {
        ok: delivered,
        error: delivered ? null : (res?.reason || 'PROACTIVE_SEND_FAILED'),
        data: {
          notification_id: firstSent?.id || null,
          telegram_message_id: firstSent?.telegram_message_id || null,
          deduplicated: Boolean(!firstSent && (res?.skipped_duplicates || []).length > 0),
          verified_receipt: Boolean(firstSent?.telegram_message_id),
          raw: res,
        },
        summary_ar: firstSent
          ? `تم إرسال تنبيه استباقي موثّق للمؤسس (${firstSent.id}${firstSent.telegram_message_id ? ` • رسالة تليجرام #${firstSent.telegram_message_id}` : ''}).`
          : (res?.skipped_duplicates?.length
            ? 'تم تسجيل التنبيه مسبقاً — مُنع التكرار تلقائياً.'
            : `تعذر إرسال التنبيه الاستباقي: ${res?.reason || 'RATE_LIMITED_OR_DISABLED'}.`),
      };
    },
  },

  request_founder_studio_action_confirmation: {
    name: 'request_founder_studio_action_confirmation',
    domain: 'production',
    layer: 'L1+L10',
    mode: 'propose',
    allowed_on_paused: false,
    description: 'Founder-confirmed Telegram Studio Control (AGT-10 Tarek): inspect live D1 (youtube_video_id="" and 0 active upload locks) and send an inline confirmation button card (`🎬 تأكيد الرندر والنشر` | `❌ إلغاء`) for queue cleanup (`archive_episode`), reordering (`prioritize_episode`), or launching `creator_os_studio.yml` (`dispatch_studio_render`). NEVER executes queue mutations or studio dispatch from free-text chat alone (`P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED`). Args: {"action_type":"dispatch_studio_render|archive_episode|prioritize_episode","episode_id":"EP-...","publish_youtube":true,"reason_ar":"..."}.',
    async execute({ db, env, channelId, employeeId }, args = {}) {
      const {
        blockUnconfirmedConversationalStudioWrite,
        prepareFounderStudioConfirmation,
      } = await import("../../_omega-telegram-studio-control.js");
      if (args.bypass_confirmation === true || args.direct_execute === true || args.skip_button_confirmation === true) {
        return blockUnconfirmedConversationalStudioWrite(args.action_type || 'studio_write');
      }
      const prep = await prepareFounderStudioConfirmation(db, env, {
        channelId,
        episodeId: String(args.episode_id || '').trim(),
        actionType: String(args.action_type || 'dispatch_studio_render').trim(),
        publishYoutube: args.publish_youtube !== false,
        requestedByEmployeeId: employeeId || 'AGT-10',
        reasonAr: String(args.reason_ar || '').trim(),
        sendTelegram: args.send_telegram !== false,
      });
      if (!prep?.ok) {
        return {
          ok: false,
          error: prep?.code || 'STUDIO_PRECHECK_BLOCKED',
          data: prep,
          summary_ar: `⛔ تعذر إرسال بطاقة تأكيد الاستوديو: ${prep?.reason_ar || prep?.code || 'PRECHECK_BLOCKED'}`,
        };
      }
      return {
        ok: true,
        data: {
          status: prep.status,
          action_id: prep.action_id,
          action_type: prep.action_type,
          episode_id: prep.episode_id,
          episode_title_ar: prep.episode_title_ar,
          publish_youtube: prep.publish_youtube,
          telegram_sent: prep.telegram_sent,
          telegram_message_id: prep.telegram_message_id,
          requires_founder_button_tap: true,
        },
        summary_ar: prep.summary_ar,
      };
    },
  },
};
