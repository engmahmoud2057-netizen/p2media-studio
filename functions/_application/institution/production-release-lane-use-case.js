/**
 * P2Media Clean Architecture — Production release lanes (Application)
 * ===================================================================
 * The 15-minute scheduler opens one request per lane, so the Studio writer and the long-form writer each start with a
 * full 104s clock instead of whatever the shared heartbeat sweep left over. Leases, backoff and checkpoints are
 * unchanged: a lane that runs out of time resumes from its saved step on the next tick.
 */

import { cairoNow } from "../../_creator-core.js";
import { hydrateEnvConfig } from "../../_omega-env-config.js";
import { createCorrelationId, getOmegaControlState, writeOmegaAuditLog } from "../../_omega-foundation.js";
import { releaseDailyLongformEpisode } from "../media/release-longform-episode-use-case.js";
import {
  maybeDispatchLateStudioRender,
  maybeRunAfternoonZeroOutputFastTrack,
  readWorkdayReleaseState,
  recoverAutonomousDailyProductionLifecycle,
} from "./heartbeat-and-lifecycle-recovery-use-cases.js";

const failed = (status) => (err) => ({ ok: false, status, error: String(err?.message || err).slice(0, 140) });

async function runWorkdayLane(env, state, { channelId, cairo, releaseWorkdayFn, conveneMeetingFn, fastTrackRescueFn, fetchImpl, nowMs }) {
  const lifecycle = state.workdayFinished
    ? await recoverAutonomousDailyProductionLifecycle(env, {
      channelId, triggerSlot: 'cloudflare_heartbeat', releaseWorkdayFn, conveneMeetingFn, fetchImpl,
    }).catch(failed('WORKDAY_RELEASE_ERROR'))
    : null;
  // Runs after the normal release in the same request: it must see whether that release already produced today's episode.
  const fastTrack = await maybeRunAfternoonZeroOutputFastTrack(env, {
    channelId, cairo, wdRow: state.wdRow, fastTrackRescueFn, fetchImpl, nowMs,
  }).catch(failed('FAST_TRACK_SWEEP_ERROR'));
  const produced = Boolean(fastTrack?.episode_id || lifecycle?.studio_release?.released?.some((r) => r?.episode_id));
  return { status: lifecycle?.studio_release?.status || lifecycle?.status || 'NO_WORKDAY_RELEASE_DUE', produced, lifecycle, fast_track_zero_output: fastTrack };
}

async function runLongformLane(env, state, { channelId, cairo, fetchImpl }) {
  if (state.waitingForStudio) return { status: 'SHORTS_RELEASE_FIRST', produced: false };
  const release = await releaseDailyLongformEpisode(env, { channelId, workdayDate: cairo.date, fetchImpl })
    .catch(failed('LONGFORM_SWEEP_ERROR'));
  return {
    reason: release?.shorts_gate?.reason || release?.error || null,
    status: release?.status || (release?.episode_id ? 'RELEASED' : null),
    produced: Boolean(release?.episode_id),
    continue_now: release?.continue_now === true,
    daily_longform_release: release,
  };
}

const LANES = Object.freeze({ workday: runWorkdayLane, longform: runLongformLane });

export async function runProductionReleaseLane(rawEnv, {
  lane = '',
  channelId = 'tamanina_space',
  releaseWorkdayFn = null,
  conveneMeetingFn = null,
  fastTrackRescueFn = null,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!Object.hasOwn(LANES, lane)) return { ok: false, status: 'UNKNOWN_RELEASE_LANE' };
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production') {
    return { ok: false, skipped: true, status: 'PRODUCTION_ONLY' };
  }
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  if (ctrl?.kill_switch_active) return { ok: false, skipped: true, status: 'OMEGA_KILL_SWITCH_ACTIVE' };

  const cairo = cairoNow();
  const state = await readWorkdayReleaseState(db, env, { channelId, date: cairo.date, releaseWorkdayFn });
  const outcome = await LANES[lane](env, state, {
    channelId, cairo, releaseWorkdayFn, conveneMeetingFn, fastTrackRescueFn, fetchImpl, nowMs,
  });
  const render = outcome.produced
    ? await maybeDispatchLateStudioRender(env, { channelId, cairo, fetchImpl, nowMs })
      .catch((err) => ({ dispatched: false, reason: 'CATCHUP_ERROR', error: String(err?.message || err).slice(0, 120) }))
    : null;

  await writeOmegaAuditLog(db, {
    actor: 'cloudflare_heartbeat',
    action: 'PRODUCTION_RELEASE_LANE',
    channelId,
    correlationId: createCorrelationId('OMG-LANE'),
    outcome: 'OK',
    detail: { lane, status: outcome.status, reason: outcome.reason || null, produced: outcome.produced, studio_dispatch: render?.reason || null },
  }).catch(() => {});
  return { ok: true, channel_id: channelId, lane, ...outcome, studio_catchup_dispatch: render };
}
