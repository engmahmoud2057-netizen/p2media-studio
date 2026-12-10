import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest } from '../functions/api/omega-control.js';

test('FRACTAL maintenance changes only old validated, nonhistorical skills in an active channel', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    for (const name of ['0010_omega_phase1_foundation', '0019_omega_phase11_fractal']) {
      sql.exec(readFileSync(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8'));
    }
    sql.exec(`CREATE TABLE creator_channels(id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER NOT NULL);
      INSERT INTO creator_channels VALUES ('active',1),('other',1),('paused',0),('zozo_crew',1);
      INSERT INTO omega_control_state(id,omega_enabled,updated_at) VALUES ('global',1,'2025-01-01T00:00:00Z');`);
    const insert = sql.prepare(`INSERT INTO omega_fractal_skill_nodes
      (id,skill_key,title_ar,domain,owner_agent_id,channel_scope,supporting_evidence_ids_json,status,last_used_at,created_at,updated_at)
      VALUES (?,?,'fixture','fixture','AGT-05',?,'[]',?,?,?,?)`);
    const ancient = '2010-01-01T00:00:00Z', recent = new Date().toISOString();
    for (const [id, ch, status, last] of [
      ['stale','active','VALIDATED',null], ['recent','active','VALIDATED',recent],
      ['FRC-HIST-legacy','active','VALIDATED',null], ['candidate','active','CANDIDATE',null],
      ['paused-old','paused','VALIDATED',null], ['other-old','other','VALIDATED',null],
    ]) insert.run(id,id,ch,status,last,ancient,ancient);
    let killOnWrite = false;
    const DB = { prepare(query) {
      const stmt = sql.prepare(query);
      const bound = (...args) => ({
        run: async () => ({ success:true, meta:stmt.run(...args) }),
        first: async () => stmt.get(...args) ?? null,
        all: async () => {
          if (killOnWrite && /UPDATE omega_fractal_skill_nodes/.test(query)) {
            sql.exec('UPDATE omega_control_state SET kill_switch_active=1, kill_epoch=kill_epoch+1');
          }
          return { success:true, results:stmt.all(...args) };
        },
      });
      return { ...bound(), bind:bound };
    }, batch:async (statements) => Promise.all(statements.map((stmt) => stmt.run())) };
    const env = { DB, FOUNDER_AUTH_TOKEN:'fixture-founder', P2MEDIA_FF_OMEGA_ENABLED:'true', P2MEDIA_FF_OMEGA_FRACTAL:'true' };
    const send = (channel_id, params = {}, token = 'fixture-founder', overrides = {}) => onRequest({
      request: new Request('https://fixture.invalid/api/omega-control', { method:'POST', headers:{ 'x-founder-token':token },
        body:JSON.stringify({ action:'quarantine_stale_fractal_skills', channel_id, ...params }) }), env:{ ...env, ...overrides },
    });
    assert.equal((await send('active', {}, 'invalid')).status, 401);
    assert.equal((await send('active', { max_age_days:1 })).status, 422);
    assert.equal((await send('active', {}, undefined, { P2MEDIA_FF_OMEGA_FRACTAL:'false' })).status, 403);
    assert.equal((await send('paused')).status, 409);
    assert.equal((await send('zozo_crew')).status, 409);
    assert.equal((await send('missing')).status, 404);
    const done = await (await send('active')).json();
    assert.deepEqual(done.stale_skill_ids, ['stale']);
    assert.equal(done.learning_executed, false);
    assert.deepEqual((await (await send('active')).json()).stale_skill_ids, []);
    killOnWrite = true;
    assert.deepEqual((await (await send('other')).json()).stale_skill_ids, []);
    assert.equal((await send('other')).status, 403);
    assert.deepEqual(sql.prepare('SELECT id,status FROM omega_fractal_skill_nodes ORDER BY id').all().map((o) => [o.id,o.status]), [
      ['FRC-HIST-legacy','VALIDATED'], ['candidate','CANDIDATE'], ['other-old','VALIDATED'],
      ['paused-old','VALIDATED'], ['recent','VALIDATED'], ['stale','STALE'],
    ]);
    sql.exec('UPDATE omega_control_state SET kill_switch_active=0; DROP TABLE omega_fractal_skill_nodes;');
    assert.equal((await send('active')).status, 503);
  } finally { sql.close(); }
});
