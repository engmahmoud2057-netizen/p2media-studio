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
    if (data?.username !== 'founder' || typeof data.password !== 'string' ||
        !await constantTimeEq(data.password, env.DASHBOARD_PASSWORD)) return reply(401);
  }
  try {
    headers.set('Set-Cookie',await changeSession(request,env,login));
    return reply(204);
  } catch { return reply(503); }
}
