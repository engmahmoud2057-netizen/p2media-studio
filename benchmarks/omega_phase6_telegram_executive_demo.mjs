#!/usr/bin/env node
/**
 * P2Media OMEGA — Phase 6 Telegram Executive Intelligence Real Execution Demonstration (Offline, 0 LLM calls, $0.00)
 *
 * Demonstrates all 5 required natural Egyptian Arabic founder conversations, real tracked task execution,
 * proactive reporting, casual-conversation production quota protection, compact founder feed (zero IQ scores),
 * and emergency kill-switch behavior against persisted records.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  handleOmegaTelegramExecutiveMessage,
  completeTrackedTaskWithEvidence,
  authorizeSensitiveTelegramAction,
  dispatchProactiveExecutiveDigest,
  buildCompactFounderIntelligenceFeed,
} from '../functions/_omega-telegram-executive.js';

function createPhase6DemoDb() {
  const store = {
    controlState: { kill_switch_active: 0, kill_epoch: 0 },
    updates: new Map(),
    conversations: [],
    outbox: new Map(),
    approvals: new Map(),
    tasks: new Map(),
    audit: [],
    agentMemories: [
      { id: 'MEM-1', channel_id: 'tamanina_space', agent_id: 'AGT-03', title_ar: 'احتفاظ 28 يوم', lesson_ar: 'معدل الاحتفاظ الحالي 51.1% على 10,467 مشاهدة في طمأنينة', created_at: '2026-12-10T07:00:00Z' },
      { id: 'MEM-ZOZO', channel_id: 'zozo_crew', agent_id: 'AGT-03', title_ar: 'سر زوزو المعزول', lesson_ar: 'زوزو متوقفة حالياً auto_pilot=0 وممنوع خلط بياناتها بطمأنينة', created_at: '2026-12-10T07:00:00Z' },
    ],
    knowledge: [
      { id: 'KN-1', channel_id: 'tamanina_space', knowledge_class: 'VALIDATED_LESSON', status: 'ACTIVE', title_ar: 'توثيق الآية والسورة', content_ar: 'إبراز اسم السورة ورقم الآية يرفع الثقة ويحفظ الدستور الديني', confidence: 0.92, updated_at: '2026-12-10T07:30:00Z' },
    ],
    strategies: [
      { id: 'OMG-STRAT-2', channel_id: 'tamanina_space', agent_id: 'AGT-04', domain: 'writing', version: 2, status: 'PENDING_FOUNDER_AUTH', strategy_spec_json: '{}' },
    ],
    skills: [
      { id: 'OMG-SKILL-1', channel_id: 'tamanina_space', category: 'creative_workflow', name: 'arabic_hook_pacing_spec', execution_mode: 'NON_EXECUTABLE_SPEC_ONLY', status: 'PROPOSED_SHADOW', created_at: '2026-12-10T07:45:00Z' },
    ],
    evidence: [
      { id: 'OMG-EVD-P5', channel_id: 'tamanina_space', source_type: 'champion_vs_challenger_eval', metric_name: 'held_out_delta_pp_writing', metric_value: 32.6667, sample_size: 3, measured_at: '2026-12-10T08:04:00Z', created_at: '2026-12-10T08:04:00Z' },
    ],
    experiments: [
      { id: 'OMG-SCI-1', channel_id: 'tamanina_space', question_ar: 'هل فيديو النسيج الكوني وحده يكفي للاستنتاج السببي؟', verdict: 'INCONCLUSIVE', stage: 'CONCLUDED', limitations_ar: 'عينة فيديو واحد فقط (n=1 < 3)', updated_at: '2026-12-10T07:55:00Z' },
    ],
    champRuns: [
      { id: 'OMG-CC-1', channel_id: 'tamanina_space', domain: 'writing', held_out_champion_score: 61.3333, held_out_challenger_score: 94.0, held_out_delta_pp: 32.6667, verdict: 'PENDING_FOUNDER_AUTH', created_at: '2026-12-10T08:04:00Z' },
    ],
    discoveries: [
      { id: 'OMG-DISC-1', channel_id: 'tamanina_space', discovery_type: 'unanswered_audience_question', observation_ar: 'تساؤل متكرر من الجمهور حول السكينة وقت القلق من المستقبل', prediction_ar: 'سلسلة شورتس قصيرة بآيات التوكل قد تحسّن التحويل للمشتركين (توقع غير مؤكد)', evidence_id: 'OMG-EVD-P5', created_at: '2026-12-10T07:50:00Z' },
    ],
  };

  return {
    store,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.controlState };
          if (q.includes('FROM omega_telegram_updates WHERE update_id = ?')) return store.updates.get(a[0]) || null;
          if (q.includes('MAX(update_id) AS max_id')) {
            let maxId = null;
            for (const u of store.updates.values()) {
              if (u.chat_id === a[0] && u.status === 'PROCESSED') maxId = maxId === null ? u.update_id : Math.max(maxId, u.update_id);
            }
            return { max_id: maxId, max_ts: 0 };
          }
          if (q.includes('FROM omega_telegram_conversations WHERE chat_id = ? ORDER BY created_at DESC LIMIT 1')) {
            const list = store.conversations.filter((c) => c.chat_id === a[0]);
            return list[list.length - 1] || null;
          }
          if (q.includes('FROM omega_tasks WHERE id = ?')) return store.tasks.get(a[0]) || null;
          if (q.includes('FROM omega_telegram_action_approvals WHERE approval_token = ?')) return store.approvals.get(a[0]) || null;
          if (q.includes('COUNT(*) AS cnt FROM omega_telegram_proactive_outbox')) {
            const cnt = [...store.outbox.values()].filter((o) => o.channel_id === a[0] && o.status === 'SENT').length;
            return { cnt };
          }
          if (q.includes('FROM omega_telegram_proactive_outbox WHERE dedupe_hash = ?')) return store.outbox.get(a[0]) || null;
          return null;
        },
        async all() {
          if (q.includes('FROM agent_memories')) return { results: store.agentMemories.filter((m) => m.channel_id === a[0] && (m.agent_id === a[1] || m.agent_id === 'FOUNDER')) };
          if (q.includes('FROM omega_knowledge')) return { results: store.knowledge.filter((k) => k.channel_id === a[0] && k.status === 'ACTIVE') };
          if (q.includes('FROM omega_strategy_genomes')) return { results: store.strategies.filter((s) => s.channel_id === a[0]) };
          if (q.includes('FROM omega_proposed_skills')) return { results: store.skills.filter((s) => s.channel_id === a[0]) };
          if (q.includes('FROM omega_evidence_ledger')) return { results: store.evidence.filter((e) => e.channel_id === a[0]) };
          if (q.includes('FROM omega_tasks')) return { results: [...store.tasks.values()].filter((t) => t.channel_id === a[0]) };
          if (q.includes('FROM omega_scientific_experiments')) return { results: store.experiments.filter((e) => e.channel_id === a[0]) };
          if (q.includes('FROM omega_champion_challenger_runs')) return { results: store.champRuns.filter((r) => r.channel_id === a[0]) };
          if (q.includes('FROM omega_curiosity_discoveries')) return { results: store.discoveries.filter((d) => d.channel_id === a[0]) };
          if (q.includes('FROM omega_telegram_conversations')) return { results: store.conversations.filter((c) => c.chat_id === a[0] && c.channel_id === a[1]).slice(-4) };
          if (q.includes('FROM omega_telegram_action_approvals')) return { results: [...store.approvals.values()].filter((ap) => ap.channel_id === a[0] && ap.status === 'PENDING_AUTH') };
          return { results: [] };
        },
        async run() {
          if (q.startsWith('INSERT INTO omega_telegram_updates') || q.startsWith('INSERT OR IGNORE INTO omega_telegram_updates')) {
            if (!store.updates.has(a[0])) {
              store.updates.set(a[0], { update_id: a[0], chat_id: a[1], message_ts: a[2], status: q.includes('UNAUTHORIZED_BLOCKED') ? 'UNAUTHORIZED_BLOCKED' : (q.includes('OUT_OF_ORDER_IGNORED') ? 'OUT_OF_ORDER_IGNORED' : 'PROCESSED') });
            }
          } else if (q.startsWith('INSERT INTO omega_telegram_conversations')) {
            store.conversations.push({ id: a[0], chat_id: a[1], channel_id: a[2], employee_id: a[3], sender_role: q.includes("'founder'") ? 'founder' : 'employee', message_text: a[4] });
          } else if (q.startsWith('INSERT INTO omega_tasks')) {
            store.tasks.set(a[0], { id: a[0], experiment_id: a[1], channel_id: a[2], task_type: a[3], status: 'PENDING', depth: a[4], retry_count: 0, max_retries: a[5], correlation_id: a[6] });
          } else if (q.startsWith('UPDATE omega_tasks SET status = ?')) {
            const t = store.tasks.get(a[a.length - 1]);
            if (t) t.status = a[0];
          } else if (q.startsWith('INSERT INTO omega_telegram_action_approvals')) {
            store.approvals.set(a[0], { approval_token: a[0], task_id: a[1], channel_id: a[2], action_type: a[3], requested_by_chat_id: a[4], status: 'PENDING_AUTH', expires_at: a[5], correlation_id: a[6] });
          } else if (q.startsWith('UPDATE omega_telegram_action_approvals SET status = \'AUTHORIZED\'')) {
            const ap = store.approvals.get(a[1]);
            if (ap) ap.status = 'AUTHORIZED';
          } else if (q.startsWith('INSERT INTO omega_telegram_proactive_outbox')) {
            store.outbox.set(a[4], { id: a[0], channel_id: a[1], category: a[2], priority: a[3], dedupe_hash: a[4], status: a[8] || 'SENT' });
          } else if (q.startsWith('INSERT INTO omega_audit_log')) {
            store.audit.push({ id: a[0], action: a[2], outcome: a[5] });
          }
          return { success: true, meta: { changes: 1 } };
        },
      });
      return { ...makeRunner([]), bind: (...a) => makeRunner(a) };
    },
  };
}

const SHADOW_ENV = {
  P2MEDIA_FF_OMEGA_ENABLED: 'true',
  P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true',
  CREATOR_TELEGRAM_CHAT_ID: 'FOUNDER_CHAT_999',
  CREATOR_TELEGRAM_WEBHOOK_SECRET: 'DEMO_SECRET_TOKEN',
};

const db = createPhase6DemoDb();
const prompts = [
  'يا كريم، جمع الموظفين المناسبين وفكروا في فرصة محدش شايفها.',
  'يا خالد، اعترض على طريقة تفكير الشركة.',
  'يا سلمى، إيه الدليل إن الاستراتيجية الجديدة أفضل؟',
  'يا نور، ابتكري صيغة محتوى جديدة.',
  'إيه الحاجة اللي اكتشفتوها من غير ما أطلبها؟',
];

const conversations = [];
let upd = 1001;
for (const text of prompts) {
  const res = await handleOmegaTelegramExecutiveMessage(db, SHADOW_ENV, {
    chatId: 'FOUNDER_CHAT_999',
    userText: text,
    updateId: upd++,
    messageTs: 1796886000 + upd,
    webhookSecretHeader: 'DEMO_SECRET_TOKEN',
    defaultChannelId: 'tamanina_space',
  });
  conversations.push({
    prompt_ar: text,
    employee_id: res.employee_id,
    intent_type: res.intent_type,
    participants: res.participants,
    collaboration_rounds: res.collaboration_rounds,
    tracked_task_id: res.tracked_task?.task_id || null,
    tracked_task_status: res.tracked_task?.status || null,
    production_quota_consumed: res.production_quota_consumed,
    reply_ar: res.reply_ar,
  });
}

// Complete Karim's tracked task ONLY with real execution evidence
const firstTaskId = conversations[0].tracked_task_id;
const prematureBlock = await completeTrackedTaskWithEvidence(db, { taskId: firstTaskId, executionEvidenceId: '' });
const realComplete = await completeTrackedTaskWithEvidence(db, { taskId: firstTaskId, executionEvidenceId: 'OMG-EVD-P5' });

// Sensitive action requires explicit authorization
const sensitiveReq = await handleOmegaTelegramExecutiveMessage(db, SHADOW_ENV, {
  chatId: 'FOUNDER_CHAT_999',
  userText: 'يا كريم انشر الفيديو ده على يوتيوب دلوقتي',
  updateId: upd++,
  webhookSecretHeader: 'DEMO_SECRET_TOKEN',
  defaultChannelId: 'tamanina_space',
});
const authApproval = await authorizeSensitiveTelegramAction(db, {
  approvalToken: sensitiveReq.tracked_task.approval_token,
  founderChatId: 'FOUNDER_CHAT_999',
});

// Proactive intelligence digest (prioritized + deduplicated + empty suppressed)
const emptyProactive = await dispatchProactiveExecutiveDigest(db, SHADOW_ENV, { channelId: 'tamanina_space', items: [] });
const proactive = await dispatchProactiveExecutiveDigest(db, SHADOW_ENV, {
  channelId: 'tamanina_space',
  items: [
    { category: 'improved_strategy', priority: 'HIGH', title_ar: 'استراتيجية كتابة جديدة جاهزة للمراجعة', body_ar: 'تفوّق +32.67pp على مهام محجوبة (وضع الظل)', evidence_ids: ['OMG-EVD-P5'] },
    { category: 'production_incident', priority: 'CRITICAL', title_ar: 'تنبيه: حارس الإيقاف منع كرون قديم', body_ar: 'تم حماية زوزو بدون استهلاك كوتا', evidence_ids: ['OMG-EVD-P5'] },
  ],
});

// Compact founder dashboard feed (ZERO fictional IQ scores)
const dashboardFeed = await buildCompactFounderIntelligenceFeed(db, SHADOW_ENV, { channelId: 'tamanina_space' });

// Kill switch immediately halts OMEGA executive intelligence while allowing baseline bot fallback
db.store.controlState.kill_switch_active = 1;
const afterKill = await handleOmegaTelegramExecutiveMessage(db, SHADOW_ENV, {
  chatId: 'FOUNDER_CHAT_999',
  userText: 'يا سلمى إيه الدليل؟',
  updateId: upd++,
  webhookSecretHeader: 'DEMO_SECRET_TOKEN',
});

const report = {
  generated_at: new Date().toISOString(),
  mode: 'OFFLINE_SHADOW_DEMO_ZERO_LLM_CALLS',
  additional_spend_usd: 0,
  total_production_quota_consumed: conversations.reduce((s, c) => s + c.production_quota_consumed, 0),
  conversations,
  tracked_task_lifecycle: {
    task_id: firstTaskId,
    premature_completion_blocked: prematureBlock.code,
    completed_with_evidence_status: realComplete.status,
  },
  sensitive_action_auth: {
    task_id: sensitiveReq.tracked_task.task_id,
    initial_status: sensitiveReq.tracked_task.status,
    authorized_status: authApproval.status,
  },
  proactive_intelligence: {
    empty_suppressed: emptyProactive.nothing_meaningful_suppressed,
    sent_count: proactive.sent_count,
    first_dispatched_priority: proactive.dispatched[0]?.priority,
  },
  dashboard_compact_feed: {
    fictional_iq_scores_present: dashboardFeed.fictional_iq_scores_present,
    discoveries_count: dashboardFeed.discoveries.length,
    experiments_count: dashboardFeed.experiments.length,
    evidence_count: dashboardFeed.evidence.length,
    validated_lessons_count: dashboardFeed.validated_lessons.length,
    pending_decisions_count: dashboardFeed.pending_decisions.length,
  },
  kill_switch_fallback: {
    handled_by_omega: afterKill.handled,
    fallback_to_baseline: afterKill.fallback_to_baseline,
    reason: afterKill.reason,
  },
};

const outPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'omega_phase6_telegram_executive_demo_results.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf-8');
console.log(JSON.stringify(report, null, 2));
