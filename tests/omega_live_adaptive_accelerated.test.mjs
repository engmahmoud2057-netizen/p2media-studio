import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertDynamicPublishingAuthorized,
  auditAllOmegaFeatureFlags,
  buildVerifiedRuntimeIntelligenceSignature,
  getOmegaActivationState,
  ingestValidatedHistoricalEvidence,
  markCanaryValidated,
  setOmegaOperatingMode,
} from '../functions/_omega-live-orchestrator.js';

function createAccelTestDb({ emptyHistory = false } = {}) {
  const store = {
    control: { id: 'global', omega_enabled: 1, kill_switch_active: 0, kill_epoch: 0 },
    activation: null,
    earlyPolicies: [],
    channels: new Map(emptyHistory ? [] : [
      ['tamanina_space', { id: 'tamanina_space', name: 'مساحة طمأنينة', auto_pilot_enabled: 1, youtube_channel_id: 'UC_TAMANINA', subscribers: 44, views_28d: 11743, watch_hours_28d: 73.28, ctr_percent: 0.97, avg_pct_viewed: 51.3 }],
      ['zozo_crew', { id: 'zozo_crew', name: 'عائلة زوزو', auto_pilot_enabled: 0, youtube_channel_id: 'UC_ZOZO', subscribers: 19, views_28d: 500, watch_hours_28d: 5, ctr_percent: 2.1, avg_pct_viewed: 48 }],
    ]),
    episodes: new Map(emptyHistory ? [] : [
      ['EP-8B0E3E14', { id: 'EP-8B0E3E14', channel_id: 'tamanina_space', publish_status: 'ypp_approved_ready_to_render' }],
      ['EP-9F799EBD', { id: 'EP-9F799EBD', channel_id: 'tamanina_space', title_ar: 'عمرك سألت نفسك ليه قلبك مش بيهدى؟', hook_ar: 'سؤال دافئ في أول ثانيتين', ypp_score: 100, publish_status: 'published_youtube_verified', youtube_video_id: 'YT_REAL_01', youtube_url: 'https://youtube.com/shorts/YT_REAL_01', script_json: JSON.stringify({ production_engine: 'engine_d_hybrid', requires_gpu: false }), created_at: '2026-12-09T18:30:00' }],
    ]),
    meetings: [],
    evidence: [],
    knowledge: [],
    synapse: [],
    skills: [],
    distillations: [],
    audit: [],
  };
  return {
    store,
    setKillSwitch(v) { store.control.kill_switch_active = v ? 1 : 0; },
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.control };
          if (q.includes('FROM omega_activation_state')) return store.activation ? { ...store.activation } : null;
          if (q.includes('FROM omega_early_rollout_policies')) return store.earlyPolicies[store.earlyPolicies.length - 1] || null;
          if (q.includes('FROM creator_channels WHERE id = ?')) return store.channels.get(a[0]) || null;
          if (q.includes('FROM creator_episodes WHERE id = ?')) return store.episodes.get(a[0]) || null;
          return null;
        },
        async all() {
          if (q.includes('FROM creator_episodes')) {
            return { results: [...store.episodes.values()].filter((e) => e.channel_id === a[0] && e.publish_status === 'published_youtube_verified') };
          }
          if (q.includes('FROM creator_meetings')) return { results: store.meetings };
          return { results: [] };
        },
        async run() {
          if (q.startsWith('INSERT INTO omega_activation_state')) {
            store.activation = {
              id: 'global', operating_mode: a[0], canary_channel_id: a[1], canary_episode_id: a[2],
              canary_meeting_replay_id: a[3], canary_started_at: a[4], canary_validated: a[5],
              canary_validated_at: a[6], observation_window_hours: a[7], founder_approval_ref: a[8],
              founder_approved_at: a[9], p0_blockers_cleared: a[10], auto_protection_active: 0,
              last_fallback_reason: a[11], last_fallback_at: a[12], deployed_commit_sha: a[13], updated_at: a[14],
            };
          } else if (q.startsWith('UPDATE omega_activation_state SET canary_validated = 1')) {
            if (store.activation) { store.activation.canary_validated = 1; store.activation.canary_validated_at = a[0]; }
          } else if (q.startsWith('INSERT OR REPLACE INTO omega_early_rollout_policies')) {
            store.earlyPolicies.push({
              id: a[0], policy_ref: a[1], founder_approval_ref: a[2], canary_channel_id: a[3],
              canary_episode_id: a[4], canary_validation_evidence_id: a[5],
              real_elapsed_hours_at_activation: a[6], mandatory_post_activation_hours: a[7],
              post_activation_deadline_iso: a[8], reason_ar: a[9], status: 'ACTIVE_OBSERVING_24H',
            });
          } else if (q.startsWith('INSERT INTO omega_evidence_ledger')) store.evidence.push({ id: a[0], metric: a[4], value: a[5], size: a[6], provenance: JSON.parse(a[7]) });
          else if (q.startsWith('INSERT OR REPLACE INTO omega_knowledge')) store.knowledge.push({ id: a[0] });
          else if (q.startsWith('INSERT OR IGNORE INTO omega_synapse_experiences')) store.synapse.push({ id: a[0] });
          else if (q.startsWith('INSERT OR IGNORE INTO omega_fractal_skill_nodes')) store.skills.push({ id: a[0] });
          else if (q.startsWith('INSERT OR IGNORE INTO omega_fractal_distillations')) store.distillations.push({ id: a[0] });
          else if (q.startsWith('INSERT INTO omega_audit_logs')) store.audit.push({ raw: a });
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

test('Accelerated #1: Audited Early-Rollout Policy never falsifies 24h elapsed time, requires Canary validation & keeps Zozo paused', async () => {
  const db = createAccelTestDb();
  const startMs = Date.parse('2026-12-10T09:35:08.000Z');
  await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_CANARY', founderApprovalRef: 'FOUNDER-CANARY', canaryChannelId: 'tamanina_space',
    canaryEpisodeId: 'EP-8B0E3E14', p0BlockersCleared: true, nowMs: startMs,
  });

  // 1. Even with earlyRolloutApproved=true, BLOCKED if canary is NOT validated!
  const unval = await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_ADAPTIVE', founderApprovalRef: 'FOUNDER-ADAPT', earlyRolloutApproved: true,
    earlyRolloutPolicyRef: 'POL-1', canaryValidationEvidenceId: 'EVD-1', nowMs: startMs + 15 * 60000,
  });
  assert.equal(unval.code, 'CANARY_VALIDATION_REQUIRED_BEFORE_LIVE_ADAPTIVE');

  // 2. Validate canary with real evidence, then verify missing evidence ID on early rollout is rejected
  assert.equal((await markCanaryValidated(db, { evidenceId: 'OMG-EVD-CANARY-REAL' })).code, 'SIGNED_INDEPENDENT_CANARY_RECEIPT_REQUIRED');
  // Fixture for the subsequent transition: the signed-receipt integration is tested separately.
  db.store.activation.canary_validated = 1;
  const noEv = await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_ADAPTIVE', founderApprovalRef: 'FOUNDER-ADAPT', earlyRolloutApproved: true,
    earlyRolloutPolicyRef: 'POL-1', canaryValidationEvidenceId: '', nowMs: startMs + 15 * 60000,
  });
  assert.equal(noEv.code, 'EARLY_ROLLOUT_REQUIRES_CANARY_VALIDATION_EVIDENCE_ID');

  // 3. Audited Early Rollout succeeds at real 0.25h elapsed WITHOUT falsifying elapsed hours!
  const earlyOk = await setOmegaOperatingMode(db, {}, {
    nextMode: 'LIVE_ADAPTIVE',
    founderApprovalRef: 'FOUNDER-EARLY-LIVE-ADAPTIVE-2026-12-10',
    earlyRolloutApproved: true,
    earlyRolloutPolicyRef: 'EARLY-ROLLOUT-2026-12-10',
    canaryValidationEvidenceId: 'OMG-EVD-CANARY-REAL',
    earlyRolloutReasonAr: 'موافقة المؤسس الصريحة للتفعيل المبكر مع استمرار مراقبة الـ 24 ساعة بعد التفعيل.',
    nowMs: startMs + 15 * 60000, // exact 0.25h
  });
  assert.equal(earlyOk.ok, true);
  assert.equal(earlyOk.operating_mode, 'LIVE_ADAPTIVE');
  assert.equal(earlyOk.early_rollout_policy.real_elapsed_hours_at_activation, 0.25);
  assert.equal(earlyOk.early_rollout_policy.elapsed_hours_falsified, false);
  assert.equal(earlyOk.early_rollout_policy.post_activation_observation_required, true);

  // 4. Early rollout preserves a policy record but cannot unlock dynamic publishing.
  const authTam = await assertDynamicPublishingAuthorized(db, {}, { channelId: 'tamanina_space' });
  assert.equal(authTam.authorized, false);
  const authZozo = await assertDynamicPublishingAuthorized(db, {}, { channelId: 'zozo_crew' });
  assert.equal(authZozo.authorized, false);
  assert.equal(authZozo.code, 'LIVE_ADAPTIVE_AUTHORIZATION_REQUIRED');

  // 5. Emergency Kill Switch immediately overrides even early-rollout LIVE_ADAPTIVE back to LEGACY!
  db.setKillSwitch(true);
  const afterKill = await getOmegaActivationState(db, {});
  assert.equal(afterKill.operating_mode, 'LEGACY');
});

test('Accelerated #2: Verified Runtime Intelligence Signature, 11-Flag Audit & Genuine Historical Evidence Ingestion', async () => {
  const sig = buildVerifiedRuntimeIntelligenceSignature({
    operatingMode: 'LIVE_ADAPTIVE', traceId: 'OMG-TRC-1234', provenanceClass: 'LIVE_OMEGA',
    modelUsed: 'gemini-3.6-flash', employeeId: 'AGT-04', modules: ['omega_foundation', 'synapse', 'fractal'],
  });
  assert.ok(sig.includes('OMEGA 11.0'));
  assert.ok(sig.includes('OMG-TRC-1234'));
  assert.ok(sig.includes('LIVE_OMEGA'));

  const audit = auditAllOmegaFeatureFlags({ P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true' });
  assert.equal(audit.length, 11);
  assert.equal(audit.filter((f) => f.currently_enabled).length, 2);
  assert.ok(audit.every((f) => !f.validated && !f.safe_to_enable));
  assert.equal(audit.find((f) => f.flag === 'OMEGA_FRACTAL').recommended_action, 'KEEP_DISABLED');
  assert.ok(auditAllOmegaFeatureFlags({ P2MEDIA_FF_OMEGA_SYNAPSE: 'true' }).every((f) => !f.currently_enabled));
  assert.ok(auditAllOmegaFeatureFlags({ P2MEDIA_FF_OMEGA_ENABLED: 'true' }, { killSwitchActive: true }).every((f) => !f.currently_enabled));

  // Empty D1 -> ZERO fabricated knowledge!
  const emptyDb = createAccelTestDb({ emptyHistory: true });
  const emptyRes = await ingestValidatedHistoricalEvidence(emptyDb, {}, { channelId: 'tamanina_space' });
  assert.equal(emptyRes.fabricated_items, 0);
  assert.equal(emptyRes.ingested_knowledge_count, 0);

  // A published-episode record is observational evidence, not validated learning.
  const realDb = createAccelTestDb({ emptyHistory: false });
  const realRes = await ingestValidatedHistoricalEvidence(realDb, {}, { channelId: 'tamanina_space' });
  assert.equal(realRes.ok, true);
  assert.equal(realRes.fabricated_items, 0);
  assert.equal(realRes.ingested_evidence_count, 2);
  assert.equal(realRes.ingested_knowledge_count, 1);
  assert.equal(realRes.ingested_synapse_count, 0);
  assert.equal(realRes.ingested_fractal_skills_count, 0);
  assert.equal(realRes.ingested_distillations_count, 0);
  assert.equal(realDb.store.evidence.find((row) => row.metric === 'ypp_score').value, 100);
});

test('History keeps zero scores and records missing scores and engines as unknown', async () => {
  for (const score of [0, null, undefined, 'not scored', 101]) {
    const db = createAccelTestDb();
    const ep = db.store.episodes.get('EP-9F799EBD');
    ep.ypp_score = score;
    ep.script_json = '{}';
    const res = await ingestValidatedHistoricalEvidence(db, {}, { channelId: 'tamanina_space' });
    const row = db.store.evidence.find((item) => item.metric === 'ypp_score');
    assert.equal(res.status, 'HISTORICAL_OBSERVATIONS_ONLY');
    assert.equal(row.value, score === 0 ? 0 : null);
    assert.equal(row.size, score === 0 ? 1 : 0);
    assert.equal(row.provenance.engine, null);
    assert.equal(row.provenance.evidence_class, 'HISTORICAL_OBSERVATION');
    assert.deepEqual(res.created_ids.skills, []);
    assert.deepEqual(res.created_ids.distillations, []);
  }
});
