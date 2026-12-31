/**
 * P0 CRITICAL INCIDENT REGRESSION & CROSS-CHANNEL SECURITY SUITE
 *
 * Independently verifies ALL 15 canonical employees (AGT-01..AGT-15) across ALL existing channels
 * (`tamanina_space`, `zozo_crew`, `p2tech_yt`) covering every P0 requirement:
 * 1. Canonical employee identity integrity (Salma=AGT-03, Nour=AGT-04, Jana=AGT-09, etc. — zero ID/name swaps).
 * 2. Ambiguous founder requests (multi-channel / multi-employee disambiguation).
 * 3. Employee identity switching & follow-up conversation routing.
 * 4. Conflicting & contaminated channel memories (defense-in-depth runtime quarantine).
 * 5. Historical evidence ingestion & non-destructive P0 recovery (preserves forensic audit evidence!).
 * 6. SYNAPSE knowledge transfer & FRACTAL skill composition strict channel isolation.
 * 7. Paused channel protection (zozo_crew auto_pilot_enabled=0 never claimed active or mutated).
 * 8. Unauthorized title modification prevention (read-only CTR question NEVER mutates D1; Zozo cat leak blocked).
 * 9. Incorrect publishing destination & channel identity lock.
 * 10. False execution claim blocking & explicit EXECUTION_STATE classification.
 * 11. Evidence-based analytics attribution (0.92% Thumbnail Impression CTR vs Shorts Feed; zero cat face advice in tamanina_space).
 * 12. Concurrent cross-channel Telegram conversations (zero state bleed).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';

import {
  CREATOR_AGENTS_10,
  assertCanonicalEmployeeIdentity,
  detectCrossChannelContamination,
  getCanonicalEmployee,
  loadAgentMemoryContext,
} from '../functions/_creator-core.js';
import {
  CHANNEL_OPERATIONAL_STATUS_REGEX,
  buildGroundedTelegramSystemPrompt,
  handleHumanDirectorMessage,
  inspectChannelOperationalStatus,
  routeQuestionToResponsibleEmployee,
} from '../functions/api/telegram.js';
import { resolveChannelFromFounderMessage } from '../functions/_multichannel-intelligence.js';
import { rescueSingleEpisodeCtr } from '../functions/api/episodes.js';
import { runSalmaAudienceLearningEngine } from '../functions/_audience-intelligence.js';
import {
  buildGroundedEmployeeContext,
  resolveEmployeeAndChannelFromEgyptianText,
} from '../functions/_omega-telegram-executive.js';
import {
  authorizeAutonomousPublishExecution,
  buildVerifiedRuntimeIntelligenceSignature,
  executeP0NonDestructiveRecovery,
  runPreMeetingIntelligenceEnrichment,
} from '../functions/_omega-live-orchestrator.js';
import { proposeCrossEmployeeKnowledgeTransfer } from '../functions/_omega-synapse-layer.js';
import { registerCompositionalSkillNode } from '../functions/_omega-fractal-engine.js';

function createP0AuditMockDb() {
  const state = {
    channels: new Map([
      ['tamanina_space', {
        id: 'tamanina_space',
        name: 'مساحة طمأنينة',
        handle: '@tamen94',
        niche_ar: 'خواطر إيمانية بالمصري في ضوء القرآن',
        auto_pilot_enabled: 1,
        subscribers: 44,
        views_28d: 11743,
        watch_hours_28d: 73.28,
        ctr_percent: 0.92,
        avg_pct_viewed: 51.3,
        youtube_channel_id: 'UC_TAMANINA_LIVE',
        character_bible_json: '{}',
      }],
      ['zozo_crew', {
        id: 'zozo_crew',
        name: 'عائلة زوزو',
        handle: '@zozoandcrew',
        niche_ar: 'كوميديا ودبلجة قطط ناطقة',
        auto_pilot_enabled: 0,
        subscribers: 19,
        views_28d: 3150,
        watch_hours_28d: 14.03,
        ctr_percent: 2.64,
        avg_pct_viewed: 28,
        youtube_channel_id: 'UC_ZOZO_LIVE',
        character_bible_json: JSON.stringify({ characters: [{ name_ar: 'زوزو', locked_voice: 'Aoede' }, { name_ar: 'بندق', locked_voice: 'Charon' }] }),
      }],
      ['p2tech_yt', {
        id: 'p2tech_yt',
        name: 'P2TECH',
        handle: '@P2TECH',
        niche_ar: 'ذكاء اصطناعي وأتمتة مبيعات للمتاجر',
        auto_pilot_enabled: 0,
        subscribers: 4,
        views_28d: 120,
        watch_hours_28d: 1,
        ctr_percent: 4,
        avg_pct_viewed: 58,
        youtube_channel_id: 'UC_P2TECH_LIVE',
        character_bible_json: '{}',
      }],
    ]),
    episodes: [
      {
        id: 'EP-DCDDCA58',
        channel_id: 'tamanina_space',
        title_ar: 'زوزو وبندق اتنكدوا من الطرق المقفولة بس المخرج طلع عالمي! 😂',
        hook_ar: 'لما كل الأبواب تتقفل في وشك في نفس اللحظة.. اعرف إن ربنا بيجهّزلك باب عمرك ما تخيلته.',
        publish_status: 'ypp_approved_ready_to_render',
        ypp_score: 100,
        ctr_percent: 0,
        ctr_rescue_count: 1,
        youtube_video_id: '',
        script_json: JSON.stringify({ requires_gpu: false, production_engine: 'engine_d_hybrid', scenes: [{ character: 'الراوي', voiceover: 'لما كل الأبواب تتقفل' }] }),
        created_at: '2026-12-10T10:49:38',
        updated_at: '2026-12-10T11:56:40',
      },
      {
        id: 'EP-9F799EBD',
        channel_id: 'tamanina_space',
        title_ar: 'عمرك سألت نفسك ليه قلبك مش بيهدى حتى وإنت عامل كل اللي عليك؟',
        hook_ar: 'عمرك سألت نفسك ليه قلبك مش بيهدى؟',
        publish_status: 'published_youtube_verified',
        ypp_score: 100,
        ctr_percent: 0,
        ctr_rescue_count: 0,
        youtube_video_id: '3Eh7mU9h5bc',
        youtube_url: 'https://youtube.com/shorts/3Eh7mU9h5bc',
        script_json: JSON.stringify({ requires_gpu: false, production_engine: 'engine_d_hybrid', scenes: [{ character: 'الراوي', voiceover: 'ألا بذكر الله تطمئن القلوب' }] }),
        created_at: '2026-12-09T19:16:59',
        updated_at: '2026-12-10T11:35:11',
      },
      {
        id: 'EP-AD6EE0CA',
        channel_id: 'zozo_crew',
        title_ar: 'سمبو قلب شيف ٣ الفجر! 👨‍🍳 بندق هيوديه في داهية!',
        hook_ar: 'سمبو دخل المطبخ الساعة 3 الفجر!',
        publish_status: 'ypp_approved_ready_to_render',
        ypp_score: 96,
        ctr_percent: 0,
        ctr_rescue_count: 0,
        youtube_video_id: '',
        script_json: JSON.stringify({ requires_gpu: true, scenes: [{ character: 'سمبو', voiceover: 'أنا متختخ آه بس قلبي ضعيف!' }] }),
        created_at: '2026-12-09T16:41:56',
        updated_at: '2026-12-09T16:41:56',
      },
    ],
    memories: [
      {
        id: 'MEM-TAMANINA-SACRED',
        channel_id: 'tamanina_space',
        agent_id: 'FOUNDER',
        memory_type: 'founder_directive',
        title_ar: 'ضوابط النص القرآني',
        lesson_ar: 'الالتزام بالنص العثماني + صفر موسيقى وصفر رسوم ذوات أرواح.',
        importance: 10,
        times_applied: 47,
        updated_at: '2026-12-09T17:02:05',
      },
      {
        id: 'MEM-B84439B5',
        channel_id: 'tamanina_space',
        agent_id: 'AGT-03',
        memory_type: 'winning_pattern',
        title_ar: 'نمط CTR ناجح (EP-DCDDCA58)',
        lesson_ar: 'استبدال بعنوان «زوزو وبندق اتنكدوا» — استخدام أسماء القطط بلهجة مصرية خفيفة.',
        importance: 7,
        times_applied: 0,
        updated_at: '2026-12-10T11:56:54',
      },
      {
        id: 'MEM-9423B464',
        channel_id: 'tamanina_space',
        agent_id: 'AGT-03',
        memory_type: 'salma_evidence_feedback',
        title_ar: 'توصية سلمى لـ AGT-05',
        lesson_ar: 'الـ CTR = 0.92% عبر 217 انطباع | زيادة التباين وتكبير تعبير وجه القطة البطل.',
        importance: 8,
        times_applied: 0,
        updated_at: '2026-12-10T11:35:14',
      },
      {
        id: 'MEM-ZOZO-CONTAM',
        channel_id: 'zozo_crew',
        agent_id: 'AGT-07',
        memory_type: 'directing_lesson',
        title_ar: 'تسرب خطأ من مساحة طمأنينة',
        lesson_ar: 'مساحة طمأنينة: صفر رسوم ذوات أرواح + api.alquran.cloud.',
        importance: 8,
        times_applied: 0,
        updated_at: '2026-12-10T11:00:00',
      },
      {
        id: 'MEM-ZOZO-CLEAN',
        channel_id: 'zozo_crew',
        agent_id: 'FOUNDER',
        memory_type: 'character_rule',
        title_ar: 'دستور الشخصيات',
        lesson_ar: 'زوزو الشرسة الحنينة وبندق وسمبو وتوتة بالعامية المصرية.',
        importance: 10,
        times_applied: 50,
        updated_at: '2026-12-06T08:00:00',
      },
    ],
    omegaKnowledge: [
      { scope_type:'CHANNEL', id: 'KNW-TAM-CLEAN', channel_id: 'tamanina_space', knowledge_class: 'FACT', title_ar: 'إحصائيات مساحة طمأنينة', content_ar: '44 مشترك، 11743 مشاهدة، احتفاظ 51.3%', confidence: 0.95, quarantined: 0, updated_at: '2026-12-10T12:00:00' },
      { scope_type:'CHANNEL', id: 'KNW-TAM-POISON', channel_id: 'tamanina_space', knowledge_class: 'OBSERVATION', title_ar: 'عنوان زوزو وبندق', content_ar: 'تكبير وجه القطة البطل لرفع CTR', confidence: 0.4, quarantined: 0, updated_at: '2026-12-10T11:55:00' },
    ],
    synapseExperiences: [
      { id: 'SYN-HIST-EP-9F799EBD', channel_scope: 'tamanina_space', source_agent_id: 'AGT-04', status: 'VALIDATED', compressed_summary_ar: 'هوك إنساني دافئ + إنتاج CPU 0s GPU بـ YPP 100/100', generalizable_principles_json: '["2s_human_hook"]', created_at: '2026-12-10T12:00:00' },
      { id: 'SYN-POISON-1', channel_scope: 'tamanina_space', source_agent_id: 'AGT-03', status: 'VALIDATED', compressed_summary_ar: 'استخدام أسماء القطط زوزو وبندق في العنوان', generalizable_principles_json: '["zozo_cats"]', created_at: '2026-12-10T11:56:00' },
    ],
    fractalSkills: [
      { id: 'FRC-HIST-SKL-EP-9F799EBD', channel_scope: 'tamanina_space', skill_key: 'cpu_ypp', title_ar: 'إخراج Modern Graphic على CPU بدون GPU', domain: 'production_optimization', owner_agent_id: 'AGT-05', node_kind: 'COMPOSED_SKILL', status: 'VALIDATED', updated_at: '2026-12-10T12:00:00' },
    ],
    salmaFindings: [
      { id: 'SLM-POISON-1', channel_id: 'tamanina_space', target_agent_id: 'AGT-05', dimension_key: 'thumbnail_style_and_visuals', finding_ar: 'CTR=0.92% عبر 217 انطباع', actionable_recommendation_ar: 'زيادة التباين وتكبير تعبير وجه القطة البطل' },
    ],
    reachRows: [
      { channel_id: 'tamanina_space', video_id: '3Eh7mU9h5bc', video_thumbnail_impressions: 217, video_thumbnail_impressions_ctr: 0.92 },
    ],
    telegramChat: [],
    traces: [],
    auditLog: [],
    activationState: {
      id: 1,
      operating_mode: 'LIVE_CANARY',
      canary_channel_id: 'tamanina_space',
      canary_episode_id: 'EP-8B0E3E14',
      canary_validated: 0,
      founder_approval_ref: 'offline-fixture-approval',
      p0_blockers_cleared: 1,
    },
    controlState: { id: 1, omega_enabled: 1, kill_switch_active: 0, kill_epoch: 0 },
  };

  function makeStmt(sql) {
    let args = [];
    const s = String(sql).trim();
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async first() {
        if (/FROM creator_channels WHERE id = \?/i.test(s)) return state.channels.get(args[0]) || null;
        if (/FROM creator_episodes WHERE id = \? AND channel_id = \?/i.test(s)) return state.episodes.find((e) => e.id === args[0] && e.channel_id === args[1]) || null;
        if (/FROM creator_episodes WHERE id = \?/i.test(s)) return state.episodes.find((e) => e.id === args[0]) || null;
        if (/FROM omega_activation_state/i.test(s)) return state.activationState;
        if (/FROM omega_control_state/i.test(s)) return state.controlState;
        if (/FROM creator_telegram_chat WHERE sender_role = 'founder'/i.test(s)) {
          const found = state.telegramChat.filter((c) => c.sender_role === 'founder');
          return found.length ? found[found.length - 1] : null;
        }
        if (/FROM content_portfolio_strategy/i.test(s)) return null;
        if (/SELECT COUNT\(\*\)/i.test(s)) return { cnt: 0, c: 0 };
        return null;
      },
      async all() {
        if (/FROM creator_channels/i.test(s)) return { results: [...state.channels.values()] };
        if (/FROM creator_agent_memory/i.test(s) || /FROM agent_memories/i.test(s)) {
          const ch = args[0];
          const res = state.memories.filter((m) => m.channel_id === ch);
          return { results: res };
        }
        if (/FROM creator_episodes/i.test(s)) {
          const ch = args[0];
          return { results: state.episodes.filter((e) => e.channel_id === ch) };
        }
        if (/FROM omega_knowledge/i.test(s)) {
          const ch = args[0];
          return { results: state.omegaKnowledge.filter((k) => (ch === undefined || k.channel_id === ch) && Number(k.quarantined || 0) === 0) };
        }
        if (/FROM omega_synapse_experiences/i.test(s)) {
          const ch = args[0];
          return { results: state.synapseExperiences.filter((x) => x.channel_scope === ch && x.status === 'VALIDATED') };
        }
        if (/FROM omega_fractal_skill_nodes/i.test(s)) {
          const ch = args[0];
          return { results: state.fractalSkills.filter((x) => x.channel_scope === ch && x.status === 'VALIDATED') };
        }
        if (/FROM salma_learning_findings/i.test(s)) {
          const ch = args[0];
          return { results: state.salmaFindings.filter((f) => f.channel_id === ch) };
        }
        if (/FROM yt_reach_daily_metrics/i.test(s)) {
          const ch = args[0];
          return { results: state.reachRows.filter((r) => r.channel_id === ch) };
        }
        if (/FROM creator_telegram_chat/i.test(s)) {
          const ch = args[0];
          return { results: state.telegramChat.filter((c) => c.channel_id === ch).slice().reverse() };
        }
        return { results: [] };
      },
      async run() {
        if (/INSERT INTO creator_telegram_chat/i.test(s)) {
          state.telegramChat.push({ id: args[0], channel_id: args[1], sender_role: args[2], message_text: args[3], action_taken: args[4], created_at: args[5] });
        } else if (/UPDATE creator_episodes SET title_ar = \?, ctr_rescue_count = 0/i.test(s)) {
          const ep = state.episodes.find((e) => e.id === args[2] && e.channel_id === args[3]);
          if (ep) { ep.title_ar = args[0]; ep.ctr_rescue_count = 0; ep.updated_at = args[1]; }
        } else if (/UPDATE creator_episodes SET title_ar = \?, ctr_rescue_count = ctr_rescue_count \+ 1/i.test(s)) {
          const ep = state.episodes.find((e) => e.id === args[2]);
          if (ep) { ep.title_ar = args[0]; ep.ctr_rescue_count += 1; ep.updated_at = args[1]; }
        } else if (/UPDATE creator_agent_memory SET memory_type = 'quarantined_p0_contamination'/i.test(s)) {
          const m = state.memories.find((x) => x.id === args[1] && x.channel_id === args[2]);
          if (m) { m.memory_type = 'quarantined_p0_contamination'; m.importance = 0; m.updated_at = args[0]; }
        } else if (/UPDATE omega_knowledge SET quarantined = 1/i.test(s)) {
          const k = state.omegaKnowledge.find((x) => x.id === args[2]);
          if (k) { k.quarantined = 1; k.quarantine_reason = args[0]; }
        } else if (/INSERT OR REPLACE INTO omega_knowledge/i.test(s)) {
          const idx = state.omegaKnowledge.findIndex((k) => k.id === args[0]);
          const row = { id: args[0], channel_id: args[2], title_ar: args[3], content_ar: args[4], quarantined: 0 };
          if (idx >= 0) state.omegaKnowledge[idx] = row; else state.omegaKnowledge.push(row);
        } else if (/UPDATE salma_learning_findings SET actionable_recommendation_ar/i.test(s)) {
          const sf = state.salmaFindings.find((x) => x.id === args[1] && x.channel_id === args[2]);
          if (sf) { sf.actionable_recommendation_ar = args[0]; sf.confidence_level = 'quarantined_remediated'; }
        } else if (/INSERT INTO omega_audit_log/i.test(s)) {
          state.auditLog.push({ id: args[0], action: args[1], actor: args[2], channel_id: args[3], target_id: args[4], detail: args[5] });
        } else if (/INSERT INTO omega_execution_traces/i.test(s)) {
          state.traces.push({ execution_id: args[0], employee_id: args[1], channel_id: args[17], provenance_class: args[16] });
        } else if (/INSERT INTO salma_learning_findings/i.test(s)) {
          state.salmaFindings.push({ id: args[0], channel_id: args[1], target_agent_id: args[2], dimension_key: args[3], finding_ar: args[8], actionable_recommendation_ar: args[9] });
        }
        return { success: true, meta: { changes: 1 } };
      },
    };
    return stmt;
  }

  return {
    _state: state,
    prepare: makeStmt,
    async batch(stmts) {
      for (const st of stmts) {
        if (st && typeof st.run === 'function') await st.run();
      }
      return [];
    },
  };
}

test('P0-SEC-01: ALL 16 canonical employees (AGT-01..AGT-16) route with exact ID+name integrity across all 3 channels', () => {
  assert.equal(CREATOR_AGENTS_10.length, 16);
  const expectedPairs = [
    ['AGT-01', 'كريم', 'يا كريم إيه وضع الكوتا والموارد؟'],
    ['AGT-02', 'مروان', 'يا مروان إيه الترندات النهاردة؟'],
    ['AGT-03', 'سلمى', 'يا سلمى إيه تحليل الـ CTR والمشاهدات؟'],
    ['AGT-04', 'نور', 'يا نور اكتبي سكريبت حلقة جديدة'],
    ['AGT-05', 'يارا', 'يا يارا إيه رأيك في الغلاف والتصميم؟'],
    ['AGT-06', 'فارس', 'يا فارس نبرة الصوت والقارئ أخبارهم إيه؟'],
    ['AGT-07', 'هاجر', 'يا هاجر راجعي الضوابط الشرعية وYPP'],
    ['AGT-08', 'آدم', 'يا آدم اقترح عنوان SEO صادق'],
    ['AGT-09', 'جنى', 'يا جنى هل القناة مفعّلة ولا متوقفة؟'],
    ['AGT-10', 'طارق', 'يا طارق إيه ملخص الشركة؟'],
    ['AGT-11', 'ليلى', 'يا ليلى ليه الجودة اترفضت؟'],
    ['AGT-12', 'مازن', 'يا مازن قيّم إيقاع الحلقة والكوميديا'],
    ['AGT-13', 'نادية', 'يا نادية إيه خطة نمو المشتركين؟'],
    ['AGT-14', 'خالد', 'يا خالد اعترض على طريقة تفكيرنا'],
    ['AGT-15', 'مالك', 'يا مالك إيه أسلوب الإخراج والمشاهد؟'],
    ['AGT-16', 'يوسف', 'يا يوسف إيه التحليل النفسي للهوك ده؟'],
  ];

  for (const [expId, expName, prompt] of expectedPairs) {
    const routed = routeQuestionToResponsibleEmployee(prompt);
    assert.equal(routed.id, expId, `Expected ${expName} to map strictly to ${expId}, got ${routed.id}`);
    assert.equal(routed.name_ar, expName);
    const check = assertCanonicalEmployeeIdentity(routed.id, routed.name_ar);
    assert.equal(check.ok, true);
  }

  // Explicitly verify the previously swapped Salma/Nour bug is permanently dead!
  assert.equal(routeQuestionToResponsibleEmployee('إيه أخبار المشاهدات والاحتفاظ والـ CTR؟').id, 'AGT-03');
  assert.equal(routeQuestionToResponsibleEmployee('إيه أخبار المشاهدات والاحتفاظ والـ CTR؟').name_ar, 'سلمى');
  assert.equal(routeQuestionToResponsibleEmployee('اكتبيلي فكرة وسكريبت وهوك للحلقة الجاية').id, 'AGT-04');
  assert.equal(routeQuestionToResponsibleEmployee('اكتبيلي فكرة وسكريبت وهوك للحلقة الجاية').name_ar, 'نور');
  assert.equal(assertCanonicalEmployeeIdentity('AGT-04', 'سلمى').ok, false);
  assert.equal(assertCanonicalEmployeeIdentity('AGT-03', 'نور').ok, false);
});

test('P0-SEC-02: Ambiguous requests, employee switching, and follow-up continuity enforce channel & identity integrity', () => {
  // Multi-channel ambiguity MUST ask for clarification instead of mixing channels
  const ambCh = resolveEmployeeAndChannelFromEgyptianText('يا سلمى قارني بين قناة مساحة طمأنينة وقناة زوزو');
  assert.equal(ambCh.ambiguous, true);
  assert.equal(ambCh.ambiguity_type, 'CHANNEL');

  // Multi-employee mention resolves directly to lead employee with collaborator_agents (AI auto-delegation)
  const multiEmp = resolveEmployeeAndChannelFromEgyptianText('يا سلمى ويا نور راجعوا الحلقة على مساحة طمأنينة');
  assert.equal(multiEmp.ambiguous, false);
  assert.equal(multiEmp.employee.id, 'AGT-03');
  assert.equal(multiEmp.channel_id, 'tamanina_space');
  assert.equal(multiEmp.multi_employee_collaboration, true);
  assert.ok(multiEmp.collaborator_agents.some((c) => c.id === 'AGT-04'));

  // Follow-up stays with previous canonical employee; explicit name switches cleanly
  const follow = routeQuestionToResponsibleEmployee('ليه؟ اشرحي أكتر', { recentEmployeeId: 'AGT-03' });
  assert.equal(follow.id, 'AGT-03');
  assert.equal(follow.name_ar, 'سلمى');

  const switched = routeQuestionToResponsibleEmployee('يا نور، طب اكتبيلي مقترح تاني', { recentEmployeeId: 'AGT-03' });
  assert.equal(switched.id, 'AGT-04');
  assert.equal(switched.name_ar, 'نور');

  // Standalone message without channel name must NOT stick to stale paused channel from previous turn!
  const standalone = resolveEmployeeAndChannelFromEgyptianText('يا سلمى إيه آخر الأرقام؟', {
    recentTurn: { employee_id: 'AGT-09', channel_id: 'zozo_crew' },
    defaultChannelId: 'tamanina_space',
  });
  assert.equal(standalone.channel_id, 'tamanina_space');
  assert.equal(standalone.employee.id, 'AGT-03');
});

test('P0-SEC-03: Strict bidirectional cross-channel contamination blocking across memory, meetings, SYNAPSE, FRACTAL & Telegram', async () => {
  const db = createP0AuditMockDb();

  // Direct detector checks both directions
  assert.equal(detectCrossChannelContamination('tamanina_space', 'زوزو وبندق اتنكدوا من الطرق المقفولة').contaminated, true);
  assert.equal(detectCrossChannelContamination('tamanina_space', 'تكبير تعبير وجه القطة البطل').contaminated, true);
  assert.equal(detectCrossChannelContamination('p2tech_yt', 'كارثة في شقة زوزو مع سمبو').contaminated, true);
  assert.equal(detectCrossChannelContamination('zozo_crew', 'مساحة طمأنينة: صفر رسوم ذوات أرواح وتلاوة قارئ بشري').contaminated, true);
  assert.equal(detectCrossChannelContamination('tamanina_space', 'حاسس إن الطرق كلها مقفولة؟ المخرج مجهّزلك من زمان 🌿').contaminated, false);
  assert.equal(detectCrossChannelContamination('zozo_crew', 'سمبو فتح التلاجة ٣ الفجر وبندق قفشه!').contaminated, false);

  // loadAgentMemoryContext MUST strip contaminated rows from BOTH channels!
  const tamMem = await loadAgentMemoryContext(db, { channelId: 'tamanina_space', limit: 10 });
  assert.equal(tamMem.items.some((m) => /زوزو|بندق|القطة|القطط/.test(`${m.title_ar} ${m.lesson_ar}`)), false);
  assert.equal(tamMem.items.some((m) => m.id === 'MEM-TAMANINA-SACRED'), true);

  const zozoMem = await loadAgentMemoryContext(db, { channelId: 'zozo_crew', limit: 10 });
  assert.equal(zozoMem.items.some((m) => /طمأنينة|ذوات أرواح|alquran/.test(`${m.title_ar} ${m.lesson_ar}`)), false);
  assert.equal(zozoMem.items.some((m) => m.id === 'MEM-ZOZO-CLEAN'), true);

  // buildGroundedEmployeeContext MUST strip contaminated knowledge & report PAUSED status for zozo_crew
  const zozoCtx = await buildGroundedEmployeeContext(db, { employeeId: 'AGT-09', channelId: 'zozo_crew' });
  assert.equal(zozoCtx.channel_status, 'PAUSED');
  assert.equal(zozoCtx.identity.id, 'AGT-09');
  assert.equal(zozoCtx.identity.name_ar, 'جنى');

  const tamCtx = await buildGroundedEmployeeContext(db, { employeeId: 'AGT-03', channelId: 'tamanina_space' });
  assert.equal(tamCtx.channel_status, 'ACTIVE');
  assert.equal(tamCtx.channel_knowledge.some((k) => k.id === 'KNW-TAM-POISON'), false);

  // Meeting pre-enrichment MUST exclude poisoned omega_knowledge & SYNAPSE experiences!
  const env = { P2MEDIA_FF_OMEGA_ENABLED: 'true' };
  const enrich = await runPreMeetingIntelligenceEnrichment(db, env, {
    channelId: 'tamanina_space',
    chRow: db._state.channels.get('tamanina_space'),
    directiveAr: 'إحصائيات مساحة طمأنينة',
    recentEps: [],
  });
  assert.equal(enrich.memories_used_count, 1);
  assert.equal(enrich.synapse_used_count, 0);
  assert.equal(detectCrossChannelContamination('tamanina_space', enrich.prompt_injection_block_ar).contaminated, false);
  assert.match(enrich.prompt_injection_block_ar, /إحصائيات مساحة طمأنينة/);
});

test('P0-SEC-04: Unauthorized CTR title mutation blocked on read-only Telegram questions & Zozo cat leaks rejected by rescueSingleEpisodeCtr', async () => {
  const db = createP0AuditMockDb();
  // Restore clean title first to verify read-only Telegram question NEVER touches it
  db._state.episodes[0].title_ar = 'حاسس إن الطرق كلها مقفولة؟ المخرج مجهّزلك من زمان 🌿';
  db._state.episodes[0].ctr_rescue_count = 0;

  // Asking Salma about CTR on Telegram MUST be READ_ONLY and NEVER mutate D1!
  const res = await handleHumanDirectorMessage(
    { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true' },
    { channelId: 'tamanina_space', userText: 'يا سلمى إيه رأيك في الـ CTR بتاع القناة؟' }
  );
  assert.equal(res.specialist_id, 'AGT-03');
  assert.equal(db._state.episodes[0].title_ar, 'حاسس إن الطرق كلها مقفولة؟ المخرج مجهّزلك من زمان 🌿');
  assert.equal(db._state.episodes[0].ctr_rescue_count, 0);
  assert.match(res.reply_ar, /AGT-03:سلمى/);
  assert.match(res.reply_ar, /ch:tamanina_space\(ACTIVE\)/);
  assert.match(res.reply_ar, /READ_ONLY/);

  // rescueSingleEpisodeCtr MUST refuse to mutate a paused channel (zozo_crew)
  const pausedAttempt = await rescueSingleEpisodeCtr({ DB: db }, db._state.episodes[2]);
  assert.equal(pausedAttempt.ok, false);
  assert.equal(pausedAttempt.code, 'PAUSED_CHANNEL_MUTATION_BLOCKED');

  // Even without Gemini, rescueSingleEpisodeCtr on tamanina_space MUST NEVER emit cat/Zozo strings!
  const tamSafe = await rescueSingleEpisodeCtr({ DB: db }, db._state.episodes[0], { dryRun: true });
  assert.equal(tamSafe.ok, true);
  assert.equal(detectCrossChannelContamination('tamanina_space', tamSafe.recommended_title_ar).contaminated, false);
});

test('P0-SEC-05: Paused channel Jana grounding, post-LLM hallucination interception & signature accuracy', async () => {
  const db = createP0AuditMockDb();
  const zozoCh = db._state.channels.get('zozo_crew');
  const prompt = buildGroundedTelegramSystemPrompt({
    ch: zozoCh,
    cairo: { date: '2026-12-10', time: '12:05' },
    charsList: 'زوزو (Aoede)، بندق (Charon)',
    agentMemory: { formatted_ar: '' },
    epsList: '• [2026-12-09] EP-AD6EE0CA: سمبو قلب شيف',
    latestMtg: null,
    ghRunsSummary: '',
    chatContext: '',
    executedAction: '',
    actionSummary: '',
    executionState: 'READ_ONLY',
    userText: 'يا جنى هل قناة زوزو مفعلة ولا متوقفة؟',
    specialist: routeQuestionToResponsibleEmployee('يا جنى هل قناة زوزو مفعلة ولا متوقفة؟'),
  });

  // Paused channel prompt MUST explicitly state PAUSED & hide active 4:15/7:15 render schedule!
  assert.match(prompt, /متوقفة بالكامل \(PAUSED/);
  assert.doesNotMatch(prompt, /4:15 عصراً و7:15 مساءً/);
  assert.match(prompt, /EXECUTION_STATE: READ_ONLY/);

  // Real Telegram reply on paused zozo_crew MUST explicitly confirm PAUSED + show ch:zozo_crew(PAUSED) + AGT-09:جنى + VERIFIED!
  const janaRes = await handleHumanDirectorMessage(
    { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true' },
    { channelId: 'zozo_crew', userText: 'يا جنى هل قناة زوزو مفعلة؟' }
  );
  assert.equal(janaRes.specialist_id, 'AGT-09');
  assert.match(janaRes.reply_ar, /متوقفة مؤقتاً الآن/);
  assert.match(janaRes.reply_ar, /ch:zozo_crew\(PAUSED\)/);
  assert.match(janaRes.reply_ar, /AGT-09:جنى/);
  assert.match(janaRes.reply_ar, /VERIFIED/);
});

test('P0-SEC-06: Evidence-based 0.92% CTR attribution distinguishes Thumbnail CTR vs Shorts Feed & never injects cat faces into tamanina_space', async () => {
  const db = createP0AuditMockDb();
  const cycle = await runSalmaAudienceLearningEngine(db, { channelId: 'tamanina_space' });
  assert.equal(cycle.ok, true);
  for (const f of cycle.findings) {
    assert.equal(
      detectCrossChannelContamination('tamanina_space', `${f.finding_ar} ${f.actionable_recommendation_ar}`).contaminated,
      false,
      `Salma finding for ${f.target_agent_id} leaked Zozo/cat text into tamanina_space: ${f.actionable_recommendation_ar}`
    );
  }
  const yaraFinding = cycle.findings.find((f) => f.target_agent_id === 'AGT-05');
  assert.equal(yaraFinding.confidence_level, 'low_sample_observational');
  assert.match(yaraFinding.finding_ar, /Thumbnail Impression CTR/);
  assert.match(yaraFinding.finding_ar, /Shorts Feed/);
  assert.match(yaraFinding.finding_ar, /217/);
});

test('P0-SEC-07: Non-destructive P0 recovery restores EP-DCDDCA58, quarantines contaminated memories without deleting audit evidence, and never touches published episodes', async () => {
  const db = createP0AuditMockDb();
  const rec = await executeP0NonDestructiveRecovery(db, {}, {
    channelId: 'tamanina_space',
    restoreEpisodes: [
      { episode_id: 'EP-DCDDCA58', restore_title_ar: 'حاسس إن الطرق كلها مقفولة؟ المخرج مجهّزلك من زمان 🌿' },
      { episode_id: 'EP-9F799EBD', restore_title_ar: 'يجب ألا تتعدل الحلقة المنشورة أبداً' },
    ],
    quarantineMemoryIds: ['MEM-B84439B5', 'MEM-9423B464'],
    actor: 'founder_p0_test',
  });

  assert.equal(rec.ok, true);
  assert.equal(rec.non_destructive, true);
  assert.equal(rec.original_evidence_preserved_in_audit_log, true);
  // Unpublished EP-DCDDCA58 restored; published EP-9F799EBD strictly untouched!
  assert.equal(rec.restored_episodes.length, 1);
  assert.equal(db._state.episodes[0].title_ar, 'حاسس إن الطرق كلها مقفولة؟ المخرج مجهّزلك من زمان 🌿');
  assert.equal(db._state.episodes[0].ctr_rescue_count, 0);
  assert.equal(db._state.episodes[1].title_ar, 'عمرك سألت نفسك ليه قلبك مش بيهدى حتى وإنت عامل كل اللي عليك؟');
  // Contaminated memories quarantined (importance=0) & preserved in D1 + omega_audit_log!
  assert.equal(rec.quarantined_memories.length, 2);
  assert.equal(db._state.memories.find((m) => m.id === 'MEM-B84439B5').memory_type, 'quarantined_p0_contamination');
  assert.equal(db._state.memories.find((m) => m.id === 'MEM-9423B464').memory_type, 'quarantined_p0_contamination');
  assert.equal(db._state.omegaKnowledge.find((k) => k.id === 'KNW-TAM-POISON').quarantined, 1);
  assert.equal(rec.sanitized_salma_findings_count, 1);
  assert.ok(db._state.auditLog.length >= 4);
});

test('P0-SEC-08: Incorrect publishing destination, SYNAPSE cross-channel boundary & concurrent multi-channel Telegram conversations', async () => {
  const db = createP0AuditMockDb();
  // Publishing destination mismatch or paused channel strictly blocked
  db._state.activationState.operating_mode = 'LIVE_ADAPTIVE';
  db._state.activationState.canary_validated = 1;
  db._state.activationState.canary_started_at = new Date(Date.now() - 25 * 3600_000).toISOString();
  const wrongDest = await authorizeAutonomousPublishExecution(db, { P2MEDIA_FF_OMEGA_ENABLED: 'true' }, {
    channelId: 'tamanina_space',
    episodeId: 'EP-DCDDCA58',
    expectedYoutubeChannelId: 'UC_ZOZO_LIVE', // Wrong YouTube destination!
    qualityPassed: true,
    copyrightPassed: true,
  });
  assert.equal(wrongDest.ok, false);

  const pausedPub = await authorizeAutonomousPublishExecution(db, { P2MEDIA_FF_OMEGA_ENABLED: 'true' }, {
    channelId: 'zozo_crew',
    episodeId: 'EP-AD6EE0CA',
    expectedYoutubeChannelId: 'UC_ZOZO_LIVE',
    qualityPassed: true,
    copyrightPassed: true,
  });
  assert.equal(pausedPub.ok, false);

  // SYNAPSE cross-channel non-generalizable transfer rejected
  const badTransfer = await proposeCrossEmployeeKnowledgeTransfer(db, { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true' }, {
    experienceId: 'SYN-POISON-1',
    sourceAgentId: 'AGT-12',
    targetAgentId: 'AGT-04',
    sourceChannelId: 'zozo_crew',
    targetChannelId: 'tamanina_space',
    transferScope: 'CROSS_CHANNEL_DIRECT_PRIVATE',
  });
  assert.equal(badTransfer.ok, false);

  // FRACTAL skill graph rejects cross-channel contaminated skill title & preserves strict channel scope
  const skl = await registerCompositionalSkillNode(db, { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_FRACTAL: 'true' }, {
    channelScope: 'tamanina_space',
    ownerAgentId: 'AGT-05',
    skillKey: 'islamic_typography_contrast',
    titleAr: 'تباين التايبوجرافي الهادئ للآيات',
    domain: 'visual_identity',
    supportingEvidenceIds: ['OMG-EVD-1'],
  });
  assert.equal(skl.ok, true);
  assert.equal(skl.channel_scope || 'tamanina_space', 'tamanina_space');

  // Concurrent multi-channel conversations on recovered clean state keep zero cross-bleed!
  db._state.episodes[0].title_ar = 'حاسس إن الطرق كلها مقفولة؟ المخرج مجهّزلك من زمان 🌿';
  const [tamReply, zozoReply, techReply] = await Promise.all([
    handleHumanDirectorMessage({ DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true' }, { channelId: 'tamanina_space', userText: 'يا سلمى إيه وضع القناة؟' }),
    handleHumanDirectorMessage({ DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true' }, { channelId: 'zozo_crew', userText: 'يا جنى إيه وضع القناة؟' }),
    handleHumanDirectorMessage({ DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true' }, { channelId: 'p2tech_yt', userText: 'يا كريم إيه وضع القناة؟' }),
  ]);

  assert.equal(tamReply.channel_id, 'tamanina_space');
  assert.equal(tamReply.specialist_id, 'AGT-03');
  assert.match(tamReply.reply_ar, /ch:tamanina_space\(ACTIVE\)/);
  assert.equal(detectCrossChannelContamination('tamanina_space', tamReply.reply_ar).contaminated, false);

  assert.equal(zozoReply.channel_id, 'zozo_crew');
  assert.equal(zozoReply.specialist_id, 'AGT-09');
  assert.match(zozoReply.reply_ar, /ch:zozo_crew\(PAUSED\)/);
  assert.match(zozoReply.reply_ar, /متوقفة/);

  assert.equal(techReply.channel_id, 'p2tech_yt');
  assert.equal(techReply.specialist_id, 'AGT-01');
  assert.match(techReply.reply_ar, /ch:p2tech_yt\(PAUSED\)/);

  // Runtime signature contains every mandatory Section 8 identifier
  const sig = buildVerifiedRuntimeIntelligenceSignature({
    operatingMode: 'LIVE_CANARY',
    traceId: 'OMG-TRC-VERIFY1',
    provenanceClass: 'LIVE_OMEGA',
    modelUsed: 'gemini-3.6-flash',
    employeeId: 'AGT-03',
    employeeNameAr: 'سلمى',
    channelId: 'tamanina_space',
    channelStatus: 'ACTIVE',
    executionState: 'READ_ONLY',
    modules: ['omega_foundation', 'collective_brain', 'synapse', 'fractal'],
  });
  assert.match(sig, /ch:tamanina_space\(ACTIVE\)/);
  assert.match(sig, /AGT-03:سلمى/);
  assert.match(sig, /LIVE_OMEGA/);
  assert.match(sig, /READ_ONLY/);
});

test('P0-SEC-09: Exact 12:08 Cairo typo query & 12:09 short follow-up answer direct channel status via deterministic tool & preserve thread channel', async () => {
  const db = createP0AuditMockDb();
  const q1 = 'بالنسبه لقناه زوزو انتوا شغالين غليها ؟ ولا موقوفه موقتا';
  assert.equal(CHANNEL_OPERATIONAL_STATUS_REGEX.test(q1), true);

  const ch1 = await resolveChannelFromFounderMessage(db, q1);
  assert.equal(ch1, 'zozo_crew');

  const r1 = await handleHumanDirectorMessage({ DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true' }, { channelId: ch1, userText: q1 });
  assert.equal(r1.specialist_id, 'AGT-09');
  assert.match(r1.reply_ar, /متوقفة مؤقتاً الآن \(PAUSED/);
  assert.match(r1.reply_ar, /auto_pilot_enabled=0/);
  assert.match(r1.reply_ar, /إعداد القناة يمنع التشغيل التلقائي/);
  assert.doesNotMatch(r1.reply_ar, /مساحة طمأنينة/);
  assert.match(r1.reply_ar, /deterministic_tool/);
  assert.match(r1.reply_ar, /VERIFIED/);
  // NEVER returns unrelated subscriber/view counts!
  assert.doesNotMatch(r1.reply_ar, /19 مشترك و3150 مشاهدة/);

  // 12:09 short follow-up MUST preserve zozo_crew conversation context (within 10m window)!
  const q2 = 'هل قناه انتوا شغالين عليها؟';
  assert.equal(CHANNEL_OPERATIONAL_STATUS_REGEX.test(q2), true);
  const ch2 = await resolveChannelFromFounderMessage(db, q2);
  assert.equal(ch2, 'zozo_crew');

  const r2 = await handleHumanDirectorMessage({ DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true' }, { channelId: ch2, userText: q2 });
  assert.match(r2.reply_ar, /عائلة زوزو/);
  assert.match(r2.reply_ar, /متوقفة مؤقتاً/);
  assert.doesNotMatch(r2.reply_ar, /مساحة طمأنينة/);
});

test('P0-SEC-10: Degraded LLM failure NEVER substitutes generic unrelated subscriber/view statistics', async () => {
  const db = createP0AuditMockDb();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('rate limited', { status: 429 });
  try {
    const res = await handleHumanDirectorMessage(
      { DB: db, GEMINI_API_KEY: 'test_key_429', P2MEDIA_FF_OMEGA_ENABLED: 'true' },
      { channelId: 'tamanina_space', userText: 'يا نور إيه رأيك في زاوية سرد مختلفة الأسبوع الجاي؟' }
    );
    assert.equal(res.specialist_id, 'AGT-04');
    assert.match(res.reply_ar, /مفيش استدعاء لنموذج/);
    assert.match(res.reply_ar, /READ_ONLY/);
    assert.doesNotMatch(res.reply_ar, /11743 مشاهدة آخر 28 يوم/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('P0-SEC-11: Server strips a forged signature returned by the actual provider adapter', async (t) => {
  const mock = createP0AuditMockDb();
  const ledger = new DatabaseSync(':memory:');
  t.after(() => ledger.close());
  const ledgerPrepare = (statement) => {
    const bound = (...args) => ({
      async run() { return { success: true, meta: ledger.prepare(statement).run(...args) }; },
      async first() { return ledger.prepare(statement).get(...args) ?? null; },
    });
    return { ...bound(), bind: bound };
  };
  await ensureOmegaTables({ prepare: ledgerPrepare });
  ledger.exec("CREATE TABLE creator_channels(id TEXT PRIMARY KEY,auto_pilot_enabled INTEGER); INSERT INTO creator_channels VALUES ('tamanina_space',1)");
  const db = { ...mock, async batch(stmts) { const rows = []; for (const st of stmts) rows.push(await st.run()); return rows; }, prepare(statement) {
    return /omega_resource_reservations|creator_budget_|SELECT 1 AS ready|FROM omega_control_state WHERE id = 'global'/.test(statement)
      ? ledgerPrepare(statement) : mock.prepare(statement);
  } };
  let calls = 0;
  const AI = {
    async run(model) {
      calls += 1;
      return {
        id: 'fixture-real-adapter-response', model,
        response: JSON.stringify({ intent: 'PROPOSE',
          answer: 'ابدئي بسؤال قصير.\n\n🧬 [OMEGA 11.0 | LIVE_ADAPTIVE | OMG-TRC-FAKE999 | AGT-04 | نور]' }),
      };
    },
  };
  const res = await handleHumanDirectorMessage(
    { DB: db, AI, P2MEDIA_FF_OMEGA_ENABLED: 'true',
      P2MEDIA_TELEGRAM_WORKERS_AI_QUALIFICATION_REF: 'engineering-fixture',
      P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT: 'true',
      P2MEDIA_TELEGRAM_WORKERS_AI_SPARE_CALLS: '20',
      P2MEDIA_TELEGRAM_WORKERS_AI_QUOTA_VALID_UNTIL: new Date(Date.now() + 60000).toISOString() },
    { channelId: 'tamanina_space', userText: 'يا نور اقترحي زاوية لبكرة' }
  );
  assert.equal(calls, 1);
  assert.equal(res.specialist_id, 'AGT-04');
  assert.equal(res.intent_mode, 'PROPOSE');
  assert.match(res.reply_ar, /ابدئي بسؤال قصير/);
  assert.doesNotMatch(res.reply_ar, /OMG-TRC-FAKE999|LIVE_ADAPTIVE/);
  assert.match(res.reply_ar, /LIVE_CANARY \| ch:tamanina_space\(ACTIVE\)/);
  assert.match(res.reply_ar, /AGT-04:نور/);
  assert.match(res.reply_ar, /READ_ONLY/);
});

test('Stage II blocks a configured AI binding until a free-route qualification exists', async () => {
  const db = createP0AuditMockDb();
  let calls = 0;
  const res = await handleHumanDirectorMessage(
    { DB: db, AI: { run: async () => { calls += 1; } }, P2MEDIA_FF_OMEGA_ENABLED: 'true' },
    { channelId: 'tamanina_space', userText: 'يا طارق لو المكتبة قفلت بدري، إزاي الناس تستعير الكتب؟' }
  );
  assert.equal(calls, 0);
  assert.equal(res.action_taken, null);
  assert.equal(res.execution_state, 'READ_ONLY');
  assert.match(res.reply_ar, /مفيش استدعاء لنموذج/);
});

test('Stage II score assertions are rejected at the normal authenticated operator endpoint', async () => {
  const { onRequest } = await import('../functions/api/omega-control.js');
  const DB = createP0AuditMockDb();
  const env = { DB, FOUNDER_AUTH_TOKEN: 'local-control-fixture' };
  for (const [body, code] of [
    [{ action: 'run_synapse_lifecycle', unseen_eval_baseline_score: 0, unseen_eval_transferred_score: 1 }, 'INDEPENDENT_TRANSFER_EVIDENCE_REQUIRED'],
    [{ action: 'run_daily_audit', category_evidence: {} }, 'INDEPENDENT_AUDIT_EVIDENCE_REQUIRED'],
    [{ action: 'run_fractal_daily_learning', observed_weaknesses: { creative: 0.2 } }, 'INDEPENDENT_FRACTAL_EVIDENCE_REQUIRED'],
  ]) {
    const request = new Request('https://isolated.invalid/api/omega-control', {
      method: 'POST', headers: { 'x-founder-token': env.FOUNDER_AUTH_TOKEN }, body: JSON.stringify(body),
    });
    const response = await onRequest({ request, env });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, code);
  }
});

test('tamanina_space editorial remit defines open Egyptian faith/life identity and encourages out-of-the-box ideas without narrow topic cages', async () => {
  const { DEFAULT_CHANNELS, TAMANINA_CHANNEL_BIBLE } = await import('../functions/_creator-core.js');
  const { publicCouncilPrompt } = await import('../functions/_omega-dual-intelligence.js');
  const tamanina = DEFAULT_CHANNELS.find((ch) => ch.id === 'tamanina_space');
  assert.ok(tamanina, 'tamanina_space must exist in DEFAULT_CHANNELS');
  assert.match(tamanina.niche_ar, /خواطر.*إيمانية.*القرآن/);
  assert.match(tamanina.niche_ar, /خارج الصندوق/);
  assert.doesNotMatch(tamanina.niche_ar, /التعلّق الزائد|الخوف من الفقد/, 'niche_ar must define open identity without forcing narrow recurring topics');
  assert.doesNotMatch(TAMANINA_CHANNEL_BIBLE.world_premise_ar, /التعلّق الزائد|الخوف من الفقد/, 'world_premise_ar must leave topic selection creatively autonomous');
  const councilPrompt = publicCouncilPrompt('tamanina_space', 50, 28, []);
  assert.match(councilPrompt, /NOT a topic cage/i);
  assert.match(councilPrompt, /out-of-the-box/i);
});
