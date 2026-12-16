// Only authenticated runner mutations. Unknown outcomes stay claimed until reconciled,
// except stale locks (>45m with result IS NULL and no active runner) which auto-recover cleanly.
const STALE_LOCK_RECOVERY_MINUTES = 45;

export async function checkpointArena(db, op, payload, run, { activeRunnerAlive = false, staleMinutes = STALE_LOCK_RECOVERY_MINUTES } = {}) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
  const digest = Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
  await db.prepare(`CREATE TABLE IF NOT EXISTS arena_action_journal
    (op TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
  let staleRecovered = false;
  let claim = await db.prepare('INSERT OR IGNORE INTO arena_action_journal(op,digest) VALUES(?,?)')
    .bind(op,digest).run();
  if (claim.meta?.changes !== 1) {
    const prior = await db.prepare('SELECT digest,result,created_at FROM arena_action_journal WHERE op=?').bind(op).first();
    if (prior?.digest !== digest) return Response.json({ok:false,code:'CHECKPOINT_INPUT_CHANGED'},{status:409});
    if (!prior.result) {
      const createdMs = Date.parse(String(prior.created_at || '').includes('T') ? prior.created_at : `${String(prior.created_at || '').replace(' ', 'T')}Z`);
      const ageMin = Number.isFinite(createdMs) ? (Date.now() - createdMs) / 60000 : 0;
      if (!activeRunnerAlive && ageMin >= staleMinutes) {
        await db.prepare('DELETE FROM arena_action_journal WHERE op=? AND digest=? AND result IS NULL').bind(op, digest).run();
        claim = await db.prepare('INSERT OR IGNORE INTO arena_action_journal(op,digest) VALUES(?,?)').bind(op, digest).run();
        if (claim.meta?.changes !== 1) return Response.json({ok:false,code:'CHECKPOINT_PENDING'},{status:503});
        staleRecovered = true;
      } else {
        return Response.json({ok:false,code:'CHECKPOINT_PENDING'},{status:503});
      }
    } else {
      return new Response(prior.result,{headers:{'content-type':'application/json','cache-control':'no-store','x-arena-journal-replay':'1'}});
    }
  }
  const response = await run();
  const text = await response.clone().text();
  const result = JSON.parse(text);
  if (response.ok && result.ok === true) {
    const saved = await db.prepare('UPDATE arena_action_journal SET result=? WHERE op=? AND digest=?')
      .bind(text,op,digest).run();
    if (saved.meta?.changes !== 1) throw new Error('ARENA_CHECKPOINT_NOT_SAVED');
    if (staleRecovered) {
      return new Response(text, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-arena-stale-lock-recovered': 'STALE_LOCK_RECOVERED' } });
    }
  } else {
    const detail = String(result.detail || result.code || '').toUpperCase();
    // Invalid output can follow paid-in-quota inference. Only a definitive
    // preflight refusal or confirmed provider rejection is safe to release.
    const retryable = ['ARENA_RESERVED_FOR_PRODUCTION','WORKERS_AI_RESERVED_FOR_PRODUCTION',
      'WORKERS_AI_NEURON_RESERVATION_REJECTED','WORKERS_AI_BUDGET_EXCEEDED',
      'WORKERS_AI_DAILY_QUOTA_EXCEEDED','WORKERS_AI_RATE_LIMITED',
      'SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED','DUAL_PROVIDERS_UNAVAILABLE',
      'SANDBASE_HTTP_429','HTTP_429'];
    const zeroCalls = result.llm_calls === undefined || result.llm_calls === null || Number(result.llm_calls) === 0;
    if (result.ok === false && retryable.includes(detail) && (zeroCalls || detail.includes('429') || detail === 'DUAL_PROVIDERS_UNAVAILABLE')) {
      await db.prepare('DELETE FROM arena_action_journal WHERE op=? AND digest=? AND result IS NULL').bind(op,digest).run();
    }
  }
  return response;
}

// One statement for the entire private set. A collision rejects the whole
// allocation. No answers, assignments or raw prompts enter this registry.
export async function claimArenaHoldouts(db, release, {hashes, manifest_sha256, release: requested}) {
  const valid = h => typeof h === 'string' && /^[a-f0-9]{64}$/.test(h);
  if (!release || requested !== release || !valid(manifest_sha256) || !Array.isArray(hashes)
      || hashes.length < 16 || hashes.length > 64 || !hashes.every(valid) || new Set(hashes).size !== hashes.length)
    return {ok:false,code:'INVALID_HOLDOUT_MANIFEST'};
  await db.prepare(`CREATE TABLE IF NOT EXISTS arena_holdout_claims
    (digest TEXT PRIMARY KEY, manifest TEXT NOT NULL, revision TEXT NOT NULL, claimed_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
  const saved = await db.prepare(`INSERT INTO arena_holdout_claims(digest,manifest,revision)
    SELECT value,?,? FROM json_each(?)
    WHERE NOT EXISTS (SELECT 1 FROM arena_action_journal
      WHERE json_extract(result,'$.case_sha256') IN (SELECT value FROM json_each(?)))`)
    .bind(manifest_sha256,release,JSON.stringify(hashes),JSON.stringify(hashes)).run().catch(()=>null);
  return saved?.meta?.changes === hashes.length ? {ok:true,claimed:hashes.length} : {ok:false,code:'HOLDOUT_NOT_FRESH_OR_UNAVAILABLE'};
}
