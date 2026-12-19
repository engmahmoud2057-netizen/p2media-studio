import { constantTimeEq } from '../_creator-core.js';
import { fromDashboard, changeSession } from '../_dashboard-session.js';

export async function onRequest({request, env}) {
  const headers = new Headers({'Cache-Control':'no-store'});
  const reply = status => new Response(null,{status,headers});
  if (!fromDashboard(request)) return reply(403);
  if (!env.DASHBOARD_PASSWORD || !env.DB) return reply(503);
  const login = request.method === 'POST';
  if (!login && request.method !== 'DELETE') return reply(405);
  if (login) {
    if (!request.headers.get('content-type')?.startsWith('application/json')) return reply(415);
    const data = await request.json().catch(()=>null);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(
      request.headers.get('CF-Connecting-IP') || 'unknown'));
    const ip=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
    const now=Date.now();
    try {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS dashboard_login_limits(ip TEXT PRIMARY KEY,n INTEGER,until_ms INTEGER)').run();
      const blocked=await env.DB.prepare('SELECT 1 FROM dashboard_login_limits WHERE ip=? AND n>=5 AND until_ms>?').bind(ip,now).first();
      if (blocked) return reply(429);
      if (data?.username !== 'founder' || typeof data.password !== 'string' ||
        !await constantTimeEq(data.password, env.DASHBOARD_PASSWORD)) {
        await env.DB.prepare('DELETE FROM dashboard_login_limits WHERE until_ms<=?').bind(now).run();
        const row=await env.DB.prepare('INSERT INTO dashboard_login_limits VALUES (?,1,?) ON CONFLICT(ip) DO UPDATE SET n=n+1 RETURNING n').bind(ip,now+300000).first();
        return reply(row.n>5?429:401);
      }
      await env.DB.prepare('DELETE FROM dashboard_login_limits WHERE ip=?').bind(ip).run();
    } catch { return reply(503); }
  }
  try {
    headers.set('Set-Cookie',await changeSession(request,env,login));
    return reply(204);
  } catch { return reply(503); }
}
