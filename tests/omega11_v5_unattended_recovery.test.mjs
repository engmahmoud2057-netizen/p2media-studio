import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { maybeDispatchUnattendedArenaRecovery } from '../functions/_omega-arena-recovery.js';

function makeDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE IF NOT EXISTS arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT);
    CREATE TABLE IF NOT EXISTS omega_audit_log (
      id TEXT PRIMARY KEY,
      actor TEXT,
      action TEXT,
      channel_id TEXT,
      correlation_id TEXT,
      outcome TEXT,
      detail_json TEXT,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_resource_reservations (
      id TEXT PRIMARY KEY,
      day_key TEXT,
      call_category TEXT,
      status TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_provider_health (
      provider TEXT PRIMARY KEY,
      status TEXT,
      cooldown_until TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_budget_daily (
      day_utc TEXT PRIMARY KEY,
      provider TEXT,
      used_neurons REAL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS creator_budget_ledger (
      id TEXT PRIMARY KEY,
      day_utc TEXT,
      provider TEXT,
      note TEXT,
      created_at TEXT
    );
  `);
  return {
    raw,
    prepare(sql) {
      return {
        _params: [],
        bind(...params) { this._params = params.map((p) => (p === undefined ? null : p)); return this; },
        async first() { return raw.prepare(sql).get(...this._params) || null; },
        async all() { return { success: true, results: raw.prepare(sql).all(...this._params) }; },
        async run() {
          const info = raw.prepare(sql).run(...this._params);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
    },
  };
}

test('V5 Unattended Recovery: prioritizes active CONF-20261215-V5-CONFIRMATORY (c9b9ce0a) over legacy V4 (c1eff095) after main advances, without touching V4', async () => {
  const prodDb = makeDb();
  const arenaDb = makeDb();
  arenaDb.raw.prepare(`INSERT INTO arena_isolation (id, purpose) VALUES (1, 'p2media-public-arena')`).run();

  const v4Sha = 'c1eff095affbb18c48f8ceab9da94d5de7b10897';
  const v5Sha = 'c9b9ce0a2cca9d8bf124c37cfb3186e008d5ab5c';
  const newerMainSha = 'b1333bfcea19aa345ed31424035e84b6b5f0e3cb';

  // Seed BOTH V4 (more recent timestamp!) and V5 in Arena D1
  arenaDb.raw.prepare(
    `INSERT INTO omega_audit_log VALUES ('AUD-V4','arena_runner','ARENA_CONF_PAUSED_FRACTAL_PROCEDURAL_N16','tamanina_space','CONF-20261215-V4-FRA16','OK',?,'2026-12-16T22:52:47Z')`
  ).run(JSON.stringify({ suite: 'fractal_procedural_n16', base_batch_id: 'CONF-20261215-V4', release: v4Sha, provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free' }));

  arenaDb.raw.prepare(
    `INSERT INTO omega_audit_log VALUES ('AUD-V5','arena_runner','ARENA_CONF_PREREG_SYNAPSE_CAUSAL_N16','tamanina_space','CONF-20261215-V5-CONFIRMATORY-SYN16','RECORDED',?,'2026-12-16T01:07:49Z')`
  ).run(JSON.stringify({ protocol: { suite: 'synapse_causal_n16', base_batch_id: 'CONF-20261215-V5-CONFIRMATORY', release: v5Sha, provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free' } }));

  const dispatched = [];
  const res = await maybeDispatchUnattendedArenaRecovery(
    { DB: prodDb, ARENA_DB: arenaDb, GITHUB_DISPATCH_TOKEN: 'ghs_test', CF_PAGES_COMMIT_SHA: newerMainSha },
    {
      triggerSource: 'cloudflare_cron_relay',
      slot: 'v5_priority_test',
      nowMs: Date.parse('2026-12-16T12:00:00Z'),
      fetchImpl: async (url, init) => {
        if (String(url).includes('/runs?')) return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
        dispatched.push(JSON.parse(init.body));
        return new Response(null, { status: 204 });
      },
    },
  );

  assert.equal(res.dispatched, true);
  assert.equal(res.base_batch_id, 'CONF-20261215-V5-CONFIRMATORY');
  assert.equal(res.cohort_release, v5Sha);
  assert.equal(res.suite, 'synapse_causal_n16');
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].inputs.batch_id, 'CONF-20261215-V5-CONFIRMATORY');
  assert.equal(dispatched[0].inputs.suites, 'synapse_causal_n16');

  // Verify V4 record remained 100% untouched
  const v4Row = arenaDb.raw.prepare(`SELECT id, correlation_id FROM omega_audit_log WHERE id = 'AUD-V4'`).get();
  assert.equal(v4Row?.correlation_id, 'CONF-20261215-V4-FRA16');
});

test('V5 Unattended Recovery: protects tamanina_space Gemini Vision QA reserve and falls through cleanly to SandBase V5 suite', async () => {
  const prodDb = makeDb();
  const arenaDb = makeDb();
  arenaDb.raw.prepare(`INSERT INTO arena_isolation (id, purpose) VALUES (1, 'p2media-public-arena')`).run();
  const v5Sha = 'c9b9ce0a2cca9d8bf124c37cfb3186e008d5ab5c';

  // Simulate Arena Gemini daily cap (120) already consumed today
  const ins = arenaDb.raw.prepare(`INSERT INTO omega_resource_reservations (id, day_key, call_category, status) VALUES (?, date('now'), 'arena:pinned_gemini:gemini-3.6-flash', 'RECONCILED')`);
  for (let i = 0; i < 120; i += 1) ins.run(`R-${i}`);

  arenaDb.raw.prepare(
    `INSERT INTO omega_audit_log VALUES ('AUD-V5-PORT','arena_runner','ARENA_CONF_PAUSED_PORTABILITY_META_N16','tamanina_space','CONF-20261215-V5-CONFIRMATORY-PORT16','RECORDED',?,'2026-12-16T02:00:00Z')`
  ).run(JSON.stringify({ suite: 'portability_meta_n16', base_batch_id: 'CONF-20261215-V5-CONFIRMATORY', release: v5Sha, provider: 'google_gemini', model: 'gemini-3.6-flash' }));
  arenaDb.raw.prepare(
    `INSERT INTO omega_audit_log VALUES ('AUD-V5-SYN','arena_runner','ARENA_CONF_PREREG_SYNAPSE_CAUSAL_N16','tamanina_space','CONF-20261215-V5-CONFIRMATORY-SYN16','RECORDED',?,'2026-12-16T01:07:49Z')`
  ).run(JSON.stringify({ suite: 'synapse_causal_n16', base_batch_id: 'CONF-20261215-V5-CONFIRMATORY', release: v5Sha, provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free' }));

  const dispatched = [];
  const res = await maybeDispatchUnattendedArenaRecovery(
    { DB: prodDb, ARENA_DB: arenaDb, GITHUB_DISPATCH_TOKEN: 'ghs_test', CF_PAGES_COMMIT_SHA: 'b1333bfcea19aa345ed31424035e84b6b5f0e3cb' },
    {
      triggerSource: 'cloudflare_cron_relay',
      slot: 'v5_gemini_guard_test',
      nowMs: Date.parse('2026-12-16T12:00:00Z'),
      fetchImpl: async (url, init) => {
        if (String(url).includes('/runs?')) return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
        dispatched.push(JSON.parse(init.body));
        return new Response(null, { status: 204 });
      },
    },
  );

  assert.equal(res.dispatched, true);
  assert.equal(res.suite, 'synapse_causal_n16');
  assert.equal(res.skipped_count, 1, 'Gemini V5 suite must be skipped to protect tamanina_space Gemini Vision QA');
  assert.equal(dispatched[0].inputs.suites, 'synapse_causal_n16');
});

test('V5 Harness Crash Guard: studio/arena_v5_suite.py safely catches TRIAL_PAUSED/ without crashing at line 2117 & strips volatile observed_at from replayed tool_obs', () => {
  const src = fs.readFileSync(new URL('../studio/arena_v5_suite.py', import.meta.url), 'utf8');
  assert.match(src, /except RuntimeError as exc:/);
  assert.match(src, /err_txt\.startswith\("TRIAL_PAUSED\/"\)/);
  assert.match(src, /"CHECKPOINT_PENDING"/);
  const diagSrc = fs.readFileSync(new URL('../studio/arena_causal_diagnostic.py', import.meta.url), 'utf8');
  assert.match(diagSrc, /k != "observed_at"/);
  const wfSrc = fs.readFileSync(new URL('../.github/workflows/omega11_reality.yml', import.meta.url), 'utf8');
  assert.match(wfSrc, /ZERO_PROGRESS_GUARD/);
  assert.match(wfSrc, /PREV_COMPLETED_CELLS/);
});

test('V5 Unattended Recovery: skips V5 past frozen V5_DEADLINE_UTC (prevents 429 audit spam)', async () => {
  const prodDb = makeDb();
  const arenaDb = makeDb();
  arenaDb.raw.prepare(`INSERT INTO arena_isolation (id, purpose) VALUES (1, 'p2media-public-arena')`).run();
  const v5Sha = 'c9b9ce0a2cca9d8bf124c37cfb3186e008d5ab5c';
  arenaDb.raw.prepare(
    `INSERT INTO omega_audit_log VALUES ('AUD-V5-PORT','arena_runner','ARENA_CONF_PAUSED_PORTABILITY_META_N16','tamanina_space','CONF-20261215-V5-CONFIRMATORY-PORT16','RECORDED',?,'2026-12-16T02:00:00Z')`
  ).run(JSON.stringify({ suite: 'portability_meta_n16', base_batch_id: 'CONF-20261215-V5-CONFIRMATORY', release: v5Sha, provider: 'google_gemini', model: 'gemini-3.6-flash' }));
  let fetched = false;
  const res = await maybeDispatchUnattendedArenaRecovery(
    { DB: prodDb, ARENA_DB: arenaDb, GITHUB_DISPATCH_TOKEN: 'ghs_test', CF_PAGES_COMMIT_SHA: '252996ee890a4441dd198c88debd182fad935f56' },
    {
      triggerSource: 'cloudflare_heartbeat',
      slot: 'v5_expired_guard_test',
      nowMs: Date.parse('2026-12-20T12:00:00Z'),
      fetchImpl: async () => { fetched = true; return new Response(null, { status: 204 }); },
    },
  );
  assert.equal(res, null);
  assert.equal(fetched, false);
});
