// CreatorOS 24/7 Autonomous Cron Worker (0 EGP Free Tier)
// 09:00 Cairo: Daily 10-Agent Executive Meeting + YPP-Audited Episode Plan + Tarek's Morning Telegram Plan
// 21:00 Cairo: Live YouTube Stats Sync + Nightly Human Growth Report by Tarek (AGT-10)

function getCairoNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { date: `${m.year}-${m.month}-${m.day}`, hour: Number(m.hour), minute: Number(m.minute) };
}

async function callPagesApi(env, path, body) {
  const base = (env?.CREATOR_OS_BASE_URL || '').replace(/\/+$/, '');
  if (!base) return { skipped: 'CREATOR_OS_BASE_URL not set' };
  const headers = { 'content-type': 'application/json', 'user-agent': 'CreatorOS-Cron/1.0' };
  if (env?.STUDIO_BRIDGE_KEY) headers.authorization = `Bearer ${env.STUDIO_BRIDGE_KEY}`;
  const r = await fetch(`${base}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
  return r.json().catch(() => ({ status: r.status }));
}

async function syncYouTubeChannelStats(env, channelId, ytChannelId) {
  if (!env?.YOUTUBE_API_KEY || !ytChannelId || !ytChannelId.startsWith('UC')) return null;
  const u = `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${encodeURIComponent(ytChannelId)}&key=${encodeURIComponent(env.YOUTUBE_API_KEY)}`;
  const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  const d = await r.json();
  const st = d?.items?.[0]?.statistics;
  if (!st) return null;
  await callPagesApi(env, '/api/channels', {
    action: 'update_stats',
    channel_id: channelId,
    subscribers: Number(st.subscriberCount || 0),
    views_28d: Number(st.viewCount || 0),
  });
  return { subscribers: Number(st.subscriberCount || 0), views: Number(st.viewCount || 0) };
}

export async function runCreatorTick(env) {
  const c = getCairoNow();
  const results = { cairo: c, mode: 'FULL_EXECUTIVE_AUTONOMY', actions: [] };

  // 09:00 Cairo -> Autonomous 10-Agent Council decides format/dialect/theme -> generates BOTH primary & secondary YPP-healed episodes + CTR sweep!
  if (c.hour === 9 && c.minute < 30) {
    const rem = await callPagesApi(env, '/api/episodes', {
      action: 'remediate_blocked',
      channel_id: 'zozo_crew',
      max_remediations: 2,
    });
    const mtg = await callPagesApi(env, '/api/meeting', {
      channel_id: 'zozo_crew',
      meeting_slot: '09:00_autonomous_council',
      notify_telegram: true,
    });
    const ep1 = await callPagesApi(env, '/api/episodes', {
      action: 'generate',
      channel_id: 'zozo_crew',
      slot: 'primary',
      dialect: 'egyptian',
      meeting_id: mtg?.id || '',
    });
    const ep2 = await callPagesApi(env, '/api/episodes', {
      action: 'generate',
      channel_id: 'zozo_crew',
      slot: 'secondary',
      dialect: 'egyptian',
      meeting_id: mtg?.id || '',
    });
    const ctrSweep = await callPagesApi(env, '/api/episodes', {
      action: 'auto_optimize_ctr',
      channel_id: 'zozo_crew',
    });
    results.actions.push({
      slot: '09:00_morning_autonomous',
      remediated_blocked: rem?.remediated_count ?? 0,
      meeting_id: mtg?.id,
      episode_1_id: ep1?.episode?.id,
      episode_2_id: ep2?.episode?.id,
      ctr_rescued: ctrSweep?.rescued_count ?? 0,
    });
  }

  // 21:00 Cairo -> Live YouTube Stats Sync + Autonomous CTR Rescue Sweep + Tarek Executive Nightly Report (Zero Approval Needed)
  if (c.hour === 21 && c.minute < 30) {
    const synced = await syncYouTubeChannelStats(env, 'zozo_crew', 'UCVoin1SjeWKxNMf4RGuq7PA');
    const ctrSweep = await callPagesApi(env, '/api/episodes', {
      action: 'auto_optimize_ctr',
      channel_id: 'zozo_crew',
    });
    const nightly = await callPagesApi(env, '/api/telegram', {
      channel_id: 'zozo_crew',
      message: 'ابعت التقرير التنفيذي الليلي بالأرقام الحقيقية وقرارات الفريق المستقلة اللي اتنفذت النهاردة وهتتنفذ بكرة بدون انتظار موافقات',
      send_telegram: true,
    });
    results.actions.push({
      slot: '21:00_nightly_autonomous',
      synced,
      ctr_rescued: ctrSweep?.rescued_count ?? 0,
      tarek_replied: Boolean(nightly?.reply_ar),
    });
  }

  return results;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runCreatorTick(env));
  },
  async fetch(_request, env) {
    return Response.json({ service: 'creator-os-cron', cairo: getCairoNow(), configured: Boolean(env?.CREATOR_OS_BASE_URL) });
  },
};
