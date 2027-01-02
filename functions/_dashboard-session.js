const cookie = '__Host-p2media';
const ttl = 8 * 3600;
const origin = 'https://p2media-studio.pages.dev';
const allowed = /^\/api\/(r003-read|channels|audience-intelligence|forge-review|company-ops|memory|resources|resource-manager|channel-factory|omega-control|meeting|episodes|telegram|oauth\/youtube\/start)$/;

const hex = bytes => Array.from(bytes, x => x.toString(16).padStart(2,'0')).join('');
const hash = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
function sessionId(request) {
  return request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-p2media=([a-f0-9]{64})(?:;|$)/)?.[1];
}
export function fromDashboard(request) {
  const url = new URL(request.url);
  return url.origin === origin && request.headers.get('x-p2media-dashboard') === '1'
    && (request.method === 'GET' || request.headers.get('origin') === origin)
    && ['same-origin', null].includes(request.headers.get('sec-fetch-site'));
}
export async function dashboardAuthorized(request, env) {
  const id = sessionId(request);
  if (!id || !env?.DASHBOARD_PASSWORD || !env.DB || !fromDashboard(request)
      || !allowed.test(new URL(request.url).pathname)) return false;
  try {
    return Boolean(await env.DB.prepare('SELECT 1 FROM dashboard_sessions WHERE digest=? AND expires>unixepoch()')
      .bind(await hash(id + env.DASHBOARD_PASSWORD)).first());
  } catch { return false; }
}
// A top-level navigation (the "connect YouTube" link) carries the session cookie but no custom header.
export async function sessionNavigationAuthorized(request, env) {
  const id = sessionId(request);
  if (!id || !env?.DASHBOARD_PASSWORD || !env.DB || new URL(request.url).origin !== origin
      || !['same-origin', null].includes(request.headers.get('sec-fetch-site'))) return false;
  try {
    return Boolean(await env.DB.prepare('SELECT 1 FROM dashboard_sessions WHERE digest=? AND expires>unixepoch()')
      .bind(await hash(id + env.DASHBOARD_PASSWORD)).first());
  } catch { return false; }
}
export async function changeSession(request, env, login) {
  const previous = sessionId(request);
  if (previous) await env.DB.prepare('DELETE FROM dashboard_sessions WHERE digest=?')
    .bind(await hash(previous + env.DASHBOARD_PASSWORD)).run();
  const id = login ? hex(crypto.getRandomValues(new Uint8Array(32))) : '';
  if (login) {
    await env.DB.prepare('DELETE FROM dashboard_sessions WHERE expires<=unixepoch()').run();
    await env.DB.prepare('INSERT INTO dashboard_sessions(digest,expires) VALUES (?,unixepoch()+?)')
      .bind(await hash(id + env.DASHBOARD_PASSWORD),ttl).run();
  }
  return cookie + '=' + id + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + (login ? ttl : 0);
}
