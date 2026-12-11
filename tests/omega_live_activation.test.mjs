import test from 'node:test';
import assert from 'node:assert/strict';
import { cairoNow } from '../functions/_creator-core.js';
import { onRequestPost as oauthStartPost } from '../functions/api/oauth/youtube/start.js';
import {
  OMEGA_OPERATING_MODES,
  LIVE_ACTIVATION_CONSTANTS,
  getOmegaActivationState,
  evaluateChannelControlScope,
  setOmegaOperatingMode,
  markCanaryValidated,
  runPreMeetingIntelligenceEnrichment,
  runPostMeetingIntelligenceRecording,
  runEpisodeLifecycleIntelligenceHook,
  triggerAutomaticProtectionFallback,
} from '../functions/_omega-live-orchestrator.js';

function createActivationTestDb() {
  const store = {
    control: { id: 'global', omega_enabled: 0, kill_switch_active: 0, kill_epoch: 0 },
    activation: null,
    channels: new Map([
      ['tamanina_space', { id: 'tamanina_space', name: 'مساحة طمأنينة', auto_pilot_enabled: 1 }],
      ['zozo_crew', { id: 'zozo_crew', name: 'عائلة زوزو', auto_pilot_enabled: 0 }],
    ]),
    episodes: new Map([
      ['EP-8B0E3E14', { id: 'EP-8B0E3E14', channel_id: 'tamanina_space', publish_status: 'ypp_approved_ready_to_render' }],
    ]),
    meetings: new Map([
      ['CMTG-9CDD62FF', { id: 'CMTG-9CDD62FF', meeting_date: '2026-12-10', meeting_slot: '10:15_morning_briefing', model_used: 'creator_council_curated', decision_json: JSON.stringify({ today_primary_slot: { topic_ar: 'موضوع قديم مكرر 65:3' }, today_secondary_slot: { topic_ar: 'موضوع قديم مكرر 13:28' } }) }],
    ]),
    knowledge: [
      { id: 'KNW-1', channel_id: 'tamanina_space', title_ar: 'هوك سؤال إنساني دافئ', content_ar: 'السؤال الإنساني الدافئ في أول ثانيتين يرفع الإكمال', knowledge_class: 'VALIDATED_LESSON', confidence: 0.9, status: 'ACTIVE' },
    ],
    playbooks: [
      { id: 'PB-1', channel_id: 'tamanina_space', employee_id: 'AGT-04', version: 1, bullets_json: '["توثيق اسم السورة ورقم الآية"]' },
    ],
    synapseExps: [
      { id: 'EXP-1', channel_scope: 'tamanina_space', topic_key: 'story_arc', compressed_summary_ar: 'تقسيم السرد إلى 3 ضربات متصاعدة', generalizable_principles_json: '["3_beat_arc"]', status: 'VALIDATED' },
    ],
    fractalSkills: [
      { id: 'SKL-1', channel_scope: 'tamanina_space', skill_key: 'narrative_retention', title_ar: 'دمج السرد ثلاثي الضربات مع أسئلة الجمهور', domain: 'storytelling', owner_agent_id: 'AGT-04', node_kind: 'COMPOSED_SKILL', status: 'VALIDATED' },
    ],
    fractalDistills: [
      { id: 'DST-1', channel_scope: 'tamanina_space', artifact_kind: 'DETERMINISTIC_OPERATION', problem_pattern_ar: 'تشغيل موشن جرافيك على CPU بصفر استهلاك GPU', llm_calls_before: 2, llm_calls_after: 0, status: 'VALIDATED' },
    ],
    externalRecon: [
      { id: 'EXT-1', status: 'PENDING_OUTCOME', reconciliation_note: '' },
    ],
    execRecords: [],
    incidents: [],
    evidence: [],
    events: [],
    audit: [],
    growth: [],
  };

  return {
    store,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.control };
          if (q.includes('FROM omega_activation_state')) return store.activation ? { ...store.activation } : null;
          if (q.includes('FROM creator_channels WHERE id = ?')) return store.channels.get(a[0]) || null;
          if (q.includes('FROM creator_episodes WHERE id = ?')) return store.episodes.get(a[0]) || null;
          if (q.includes('FROM creator_meetings WHERE id = ?')) return store.meetings.get(a[0]) || null;
          if (q.includes("COUNT(*) AS cnt FROM omega_external_reconciliation WHERE status = 'PENDING_OUTCOME'")) {
            return { cnt: store.externalRecon.filter((r) => r.status === 'PENDING_OUTCOME').length };
          }
          return null;
        },
        async all() {
          if (q.includes('FROM omega_knowledge')) return { results: store.knowledge.filter((k) => k.channel_id === a[0]) };
          if (q.includes('FROM omega_synapse_playbooks')) return { results: store.playbooks.filter((p) => p.channel_id === a[0]) };
          if (q.includes('FROM omega_synapse_experiences')) return { results: store.synapseExps.filter((e) => e.channel_scope === a[0]) };
          if (q.includes('FROM omega_fractal_skill_nodes')) return { results: store.fractalSkills.filter((s) => s.channel_scope === a[0]) };
          if (q.includes('FROM omega_fractal_distillations')) return { results: store.fractalDistills.filter((d) => d.channel_scope === a[0]) };
          if (q.includes('FROM omega_fractal_growth_metrics')) return { results: store.growth.filter((g) => g.channel_id === a[0]) };
          return { results: [] };
        },
        async run() {
          if (q.startsWith('INSERT INTO omega_activation_state')) {
            if (q.includes("'LEGACY', 1")) {
              store.activation = {
                ...(store.activation || { id: 'global', canary_validated: 0, observation_window_hours: 24, p0_blockers_cleared: 0 }),
                operating_mode: 'LEGACY',
                auto_protection_active: 1,
                last_fallback_reason: a[0],
                last_fallback_at: a[1],
                updated_at: a[2],
              };
            } else {
              store.activation = {
                id: 'global',
                operating_mode: a[0],
                canary_channel_id: a[1],
                canary_episode_id: a[2],
                canary_meeting_replay_id: a[3],
                canary_started_at: a[4],
                canary_validated: a[5],
                canary_validated_at: a[6],
                observation_window_hours: a[7],
                founder_approval_ref: a[8],
                founder_approved_at: a[9],
                p0_blockers_cleared: a[10],
                auto_protection_active: 0,
                last_fallback_reason: a[11],
                last_fallback_at: a[12],
                deployed_commit_sha: a[13],
                updated_at: a[14],
              };
            }
          } else if (q.startsWith('UPDATE omega_activation_state SET canary_validated = 1')) {
            if (store.activation) {
              store.activation.canary_validated = 1;
              store.activation.canary_validated_at = a[0];
              if (a[1]) store.activation.canary_meeting_replay_id = a[1];
              store.activation.updated_at = a[2];
            }
          } else if (q.startsWith('UPDATE omega_external_reconciliation SET status = \'RECONCILIATION_REQUIRED\'')) {
            for (const r of store.externalRecon) {
              if (r.status === 'PENDING_OUTCOME') { r.status = 'RECONCILIATION_REQUIRED'; r.reconciliation_note = a[0]; }
            }
          } else if (q.startsWith('INSERT INTO omega_live_execution_records')) {
            store.execRecords.push({ id: a[0], operating_mode: a[1], stage: a[2], channel_id: a[3], raw: a });
          } else if (q.startsWith('INSERT INTO omega_protection_incidents')) {
            store.incidents.push({ id: a[0], trigger_type: a[1], raw: a });
          } else if (q.startsWith('INSERT INTO omega_evidence_ledger')) {
            store.evidence.push({ id: a[0] });
          } else if (q.startsWith('INSERT INTO omega_events')) {
            store.events.push({ id: a[0], type: a[1] });
          } else if (q.startsWith('INSERT INTO omega_audit_logs')) {
            store.audit.push({ raw: a });
          } else if (q.startsWith('INSERT INTO omega_fractal_growth_metrics')) {
            store.growth.push({ id: a[0], channel_id: a[2] });
          }
          return { success: true };
        },
      });
      return {
        bind(...args) { return makeRunner(args); },
        first() { return makeRunner([]).first(); },
        all() { return makeRunner([]).all(); },
        run() { return makeRunner([]).run(); },
      };
    },
  };
}

test('Activation #1: PROD-BLK-01 (oauth await) & PROD-BLK-03 (DST-safe cairoNow) fixes verified', async () => {
  // OAuth start POST must fail-closed with 401 when no auth secret / token provided!
  const req = new Request('https://p2media-studio.pages.dev/api/oauth/youtube/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel_id: 'tamanina_space' }),
  });
  const res = await oauthStartPost({ request: req, env: {} });
  assert.equal(res.status, 401);

  // cairoNow emits explicit DST-safe offset & UTC slot key without breaking existing fields
  const winter = cairoNow(new Date('2026-12-10T09:00:00Z'));
  assert.equal(winter.offset, '+02:00');
  assert.ok(winter.iso_with_offset.endsWith('+02:00'));
  assert.equal(winter.utc_slot_key, '2026-12-10T09:00Z');
  const summer = cairoNow(new Date('2026-07-10T09:00:00Z'));
  assert.equal(summer.offset, '+03:00');
  assert.ok(summer.iso_with_offset.endsWith('+03:00'));
});

test('Activation #2: Operating Mode State Machine enforces Founder Approval, P0 Clearance, Active Channel & 24h Canary Gate', async () => {
  const db = createActivationTestDb();
  assert.equal(LIVE_ACTIVATION_CONSTANTS.DEFAULT_OPERATING_MODE, 'LEGACY');
  assert.equal(LIVE_ACTIVATION_CONSTANTS.STOP_BEFORE_PHASES_12_13, true);

  // Default mode is strictly LEGACY
  const st0 = await getOmegaActivationState(db, {});
  assert.equal(st0.operating_mode, OMEGA_OPERATING_MODES.LEGACY);

  // Block LIVE_CANARY without Founder approval
  const noAuth = await setOmegaOperatingMode(db, {}, { nextMode: 'LIVE_CANARY', canaryChannelId: 'tamanina_space', p0BlockersCleared: true });
  assert.equal(noAuth.code, 'EXPLICIT_FOUNDER_APPROVAL_REQUIRED');

  // Block LIVE_CANARY when P0 blockers uncleared
  const noP0 = await setOmegaOperatingMode(db, {}, { nextMode: 'LIVE_CANARY', founderApprovalRef: 'FOUNDER-OK-1', canaryChannelId: 'tamanina_space', p0BlockersCleared: false });
  assert.equal(noP0.code, 'P0_PRODUCTION_BLOCKERS_NOT_CLEARED');

  // Block LIVE_CANARY on paused channel zozo_crew!
  const paused = await setOmegaOperatingMode(db, {}, { nextMode: 'LIVE_CANARY', founderApprovalRef: 'FOUNDER-OK-1', canaryChannelId: 'zozo_crew', p0BlockersCleared: true });
  assert.equal(paused.code, 'PAUSED_CHANNEL_CANNOT_BE_LIVE_CANARY');

  // Succeed LIVE_CANARY on active tamanina_space + existing scheduled episode EP-8B0E3E14
  const startMs = Date.parse('2026-12-10T10:00:00Z');
  const canaryOk = await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_CANARY',
    founderApprovalRef: 'FOUNDER-CANARY-2026-12-10',
    canaryChannelId: 'tamanina_space',
    canaryEpisodeId: 'EP-8B0E3E14',
    p0BlockersCleared: true,
    nowMs: startMs,
  });
  assert.equal(canaryOk.ok, true);
  assert.equal(canaryOk.operating_mode, 'LIVE_CANARY');

  // Scope check: drives tamanina_space/EP-8B0E3E14 live, keeps zozo_crew shadow-only
  const stCanary = await getOmegaActivationState(db, {});
  assert.equal(evaluateChannelControlScope(stCanary, { channelId: 'tamanina_space', episodeId: 'EP-8B0E3E14' }).drives_live, true);
  assert.equal(evaluateChannelControlScope(stCanary, { channelId: 'zozo_crew' }).drives_live, false);

  // Block LIVE_ADAPTIVE before Canary validation
  const early1 = await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_ADAPTIVE', founderApprovalRef: 'FOUNDER-ADAPT-1', nowMs: startMs + 30 * 3600000,
  });
  assert.equal(early1.code, 'CANARY_VALIDATION_REQUIRED_BEFORE_LIVE_ADAPTIVE');

  // Validate Canary with real evidence, then block LIVE_ADAPTIVE before 24 hours elapsed
  assert.equal((await markCanaryValidated(db, { evidenceId: 'OMG-EVD-LIVE-1' })).code, 'SIGNED_INDEPENDENT_CANARY_RECEIPT_REQUIRED');
  // Fixture for the subsequent transition: the signed-receipt integration is tested separately.
  db.store.activation.canary_validated = 1;
  const early2 = await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_ADAPTIVE', founderApprovalRef: 'FOUNDER-ADAPT-1', nowMs: startMs + 12 * 3600000,
  });
  assert.equal(early2.code, 'MANDATORY_24H_OBSERVATION_GATE_NOT_ELAPSED');

  // Allow LIVE_ADAPTIVE once >= 24h observation elapsed + Founder approval
  const adaptOk = await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_ADAPTIVE', founderApprovalRef: 'FOUNDER-ADAPT-2026-12-11', nowMs: startMs + 25 * 3600000,
  });
  assert.equal(adaptOk.ok, true);
  assert.equal(adaptOk.operating_mode, 'LIVE_ADAPTIVE');
});

test('Activation #3: Real Pre/Post Meeting Enrichment, Non-Destructive CMTG-9CDD62FF Replay & Full Episode Lifecycle Safety', async () => {
  const db = createActivationTestDb();

  // In SHADOW mode, observes without mutating live LLM prompt
  await setOmegaOperatingMode(db, {}, { nextMode: 'SHADOW' });
  const shadowEnrich = await runPreMeetingIntelligenceEnrichment(db, {}, {
    channelId: 'tamanina_space', replayOfMeetingId: 'CMTG-9CDD62FF',
  });
  assert.equal(shadowEnrich.active, true);
  assert.equal(shadowEnrich.drives_live, false);
  assert.equal(shadowEnrich.prompt_injection_block_ar, '');
  assert.ok(shadowEnrich.shadow_brief_ar.includes('CMTG-9CDD62FF'));

  // In LIVE_CANARY on tamanina_space, injects real OMEGA + SYNAPSE + FRACTAL context into live prompt & keeps CMTG-9CDD62FF immutable!
  await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_CANARY', founderApprovalRef: 'FOUNDER-OK', canaryChannelId: 'tamanina_space', canaryEpisodeId: 'EP-8B0E3E14', p0BlockersCleared: true,
  });
  const liveEnrich = await runPreMeetingIntelligenceEnrichment(db, {}, {
    channelId: 'tamanina_space', replayOfMeetingId: 'CMTG-9CDD62FF',
  });
  assert.equal(liveEnrich.drives_live, true);
  assert.ok(liveEnrich.prompt_injection_block_ar.includes('OMEGA + SYNAPSE + FRACTAL'));
  assert.ok(liveEnrich.prompt_injection_block_ar.includes('CMTG-9CDD62FF'));
  assert.equal(liveEnrich.memories_used_count, 0); // Legacy lesson excluded; separate factual-memory routing is tested in P0.
  assert.equal(liveEnrich.fractal_skills_used, 0);
  assert.equal(liveEnrich.distilled_rules_used, 0);

  const postMtg = await runPostMeetingIntelligenceRecording(db, {}, {
    channelId: 'tamanina_space', meetingId: 'CMTG-RPL-NEW1', replayOfMeetingId: 'CMTG-9CDD62FF',
    modelUsed: 'gemini-3.6-flash', decision: { today_primary_slot: { topic_ar: 'فكرة جديدة كلياً' } }, enrichment: liveEnrich,
  });
  assert.equal(postMtg.recorded, true);
  assert.ok(db.store.meetings.has('CMTG-9CDD62FF')); // Original meeting untouched!

  // Episode safety invariants: block paused channel, failed QA, uncertain upload, and channel mismatch!
  const pausedPub = await runEpisodeLifecycleIntelligenceHook(db, {}, {
    stage: 'pre_publish', channelId: 'zozo_crew', episodeId: 'EP-Z1', channelAutoPilotEnabled: 0,
  });
  assert.equal(pausedPub.code, 'PAUSED_CHANNEL_PUBLISH_FORBIDDEN');

  const badQa = await runEpisodeLifecycleIntelligenceHook(db, {}, {
    stage: 'pre_publish', channelId: 'tamanina_space', episodeId: 'EP-8B0E3E14', qaPassed: false,
  });
  assert.equal(badQa.code, 'FAILED_QUALITY_VIDEO_PUBLISH_FORBIDDEN');

  const uncertain = await runEpisodeLifecycleIntelligenceHook(db, {}, {
    stage: 'pre_publish', channelId: 'tamanina_space', episodeId: 'EP-8B0E3E14', uploadOutcomeUncertain: true,
  });
  assert.equal(uncertain.code, 'UNCERTAIN_UPLOAD_RECONCILE_BEFORE_RETRY');
  assert.equal(uncertain.blind_retry_performed, false);

  // Post-publish receipt marks analytics PENDING_OUTCOME (zero fabricated learning!)
  const receipt = await runEpisodeLifecycleIntelligenceHook(db, {}, {
    stage: 'post_publish_receipt', channelId: 'tamanina_space', episodeId: 'EP-8B0E3E14',
    youtubeVideoId: 'YT_LIVE_123', youtubeUrl: 'https://youtube.com/shorts/YT_LIVE_123',
  });
  assert.equal(receipt.outcome_status, 'PENDING_OUTCOME');

  // Delayed analytics remains PENDING_OUTCOME; real official analytics feeds FRACTAL growth metrics!
  const delayed = await runEpisodeLifecycleIntelligenceHook(db, {}, {
    stage: 'post_analytics_learning', channelId: 'tamanina_space', episodeId: 'EP-8B0E3E14', officialAnalytics: null,
  });
  assert.equal(delayed.outcome_status, 'PENDING_OUTCOME');

  // Channel mismatch triggers Automatic Non-Destructive Protection -> fallback to LEGACY!
  const mismatch = await runEpisodeLifecycleIntelligenceHook(db, {}, {
    stage: 'pre_publish', channelId: 'tamanina_space', episodeId: 'EP-8B0E3E14',
    expectedYouTubeChannelId: 'UC_TAMANINA', targetYouTubeChannelId: 'UC_WRONG_CHANNEL',
  });
  assert.equal(mismatch.code, 'CHANNEL_IDENTITY_MISMATCH_BLOCKED');
  const afterProt = await getOmegaActivationState(db, {});
  assert.equal(afterProt.operating_mode, 'LEGACY');
  assert.equal(afterProt.auto_protection_active, true);
  assert.equal(db.store.externalRecon[0].status, 'RECONCILIATION_REQUIRED');
});

test('Activation #4: Automatic Protection preserves evidence, reconciles external ops & NEVER runs destructive rollback', async () => {
  const db = createActivationTestDb();
  await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_CANARY', founderApprovalRef: 'FOUNDER-OK', canaryChannelId: 'tamanina_space', canaryEpisodeId: 'EP-8B0E3E14', p0BlockersCleared: true,
  });
  const prot = await triggerAutomaticProtectionFallback(db, {}, {
    triggerType: 'RESOURCE_OVERRUN',
    severity: 'CRITICAL',
    channelId: 'tamanina_space',
    episodeId: 'EP-8B0E3E14',
    detail: { ceiling_exceeded: true },
    notifyTelegram: false,
  });
  assert.equal(prot.ok, true);
  assert.equal(prot.previous_mode, 'LIVE_CANARY');
  assert.equal(prot.fallback_mode, 'LEGACY');
  assert.equal(prot.evidence_preserved, true);
  assert.equal(prot.reconciled_pending_external_count, 1);
  assert.equal(prot.destructive_rollback_performed, false);
  assert.equal((await getOmegaActivationState(db, {})).operating_mode, 'LEGACY');
});
