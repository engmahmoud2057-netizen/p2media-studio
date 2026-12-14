// Only authenticated runner mutations. Unknown outcomes stay claimed until reconciled.
export async function checkpointArena(db, op, payload, run) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
  const digest = Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
  await db.prepare(`CREATE TABLE IF NOT EXISTS arena_action_journal
    (op TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
  const claim = await db.prepare('INSERT OR IGNORE INTO arena_action_journal(op,digest) VALUES(?,?)')
    .bind(op,digest).run();
  if (claim.meta?.changes !== 1) {
    const prior = await db.prepare('SELECT digest,result FROM arena_action_journal WHERE op=?').bind(op).first();
    if (prior?.digest !== digest) return Response.json({ok:false,code:'CHECKPOINT_INPUT_CHANGED'},{status:409});
    if (!prior.result) return Response.json({ok:false,code:'CHECKPOINT_PENDING'},{status:503});
    return new Response(prior.result,{headers:{'content-type':'application/json','cache-control':'no-store'}});
  }
  const response = await run();
  const text = await response.clone().text();
  const result = JSON.parse(text);
  if (response.ok && result.ok === true) {
    const saved = await db.prepare('UPDATE arena_action_journal SET result=? WHERE op=? AND digest=?')
      .bind(text,op,digest).run();
    if (saved.meta?.changes !== 1) throw new Error('ARENA_CHECKPOINT_NOT_SAVED');
  } else {
    const detail = String(result.detail || result.code || '').toUpperCase();
    const uncertain = !detail || /UNCERTAIN|UNVERIFIED|TIMEOUT|524|PENDING/.test(detail);
    if (result.detail === 'ARENA_RESERVED_FOR_PRODUCTION' || (!uncertain && result.ok === false)) {
      await db.prepare('DELETE FROM arena_action_journal WHERE op=? AND digest=? AND result IS NULL').bind(op,digest).run();
    }
  }
  return response;
}
