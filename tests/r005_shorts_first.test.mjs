/**
 * R005 — A long episode is never public before the day's first Short (Founder order 2027-01-02). Pure rules, $0.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveCollisionFreePublishSchedule } from '../functions/_application/media/episode-metadata-and-guards.js';
import { firstShortPublicAtMs } from '../functions/_domain/media/shorts-first-policy.js';

const at = (iso) => Date.parse(iso);
const short = (planned, over = {}) => ({ publish_status: 'youtube_upload_scheduled', scheduled_publish_at: planned, updated_at: '2027-01-02T10:00:00Z', ...over });

test('The first Short of the day is the earliest one viewers can open', () => {
  assert.equal(firstShortPublicAtMs([short('2027-01-02T19:30:00Z'), short('2027-01-02T16:30:00Z')]), at('2027-01-02T16:30:00Z'));
  assert.equal(firstShortPublicAtMs([short('2027-01-02T19:30:00Z'), short('2027-01-02T04:15:00Z', { publish_status: 'published_youtube_verified' })]), 0);
  assert.equal(firstShortPublicAtMs([short('2027-01-02T16:30:00Z', { updated_at: '2027-01-02T17:00:00Z' })]), at('2027-01-03T16:30:00Z'), 'uploaded after its hour: the Studio moved it to the next day');
  assert.equal(firstShortPublicAtMs([short('2027-01-02T16:30:00Z', { updated_at: '2027-01-02T17:00:00Z', recommended_time: '21:00' })]), at('2027-01-02T19:00:00Z'));
  assert.equal(firstShortPublicAtMs([]), 0);
});

test('Whatever hour the writers choose, the long episode opens after that Short', (t) => {
  t.mock.method(Date, 'now', () => at('2027-01-02T08:00:00Z'));
  for (const first of ['2027-01-02T16:30:00Z', '2027-01-02T21:45:00Z', '2027-01-03T16:30:00Z']) {
    for (const preferredHhmm of ['05:30', '12:00', '18:30', '18:35', '21:00', '23:59']) {
      const plan = resolveCollisionFreePublishSchedule({ preferredHhmm, baseDateCairo: '2027-01-02', slot: 'secondary', notBeforeMs: at(first) });
      assert.ok(at(plan.scheduled_publish_at_utc) > at(first), `${preferredHhmm} after ${first}: ${plan.scheduled_publish_at_utc}`);
    }
  }
  const free = resolveCollisionFreePublishSchedule({ preferredHhmm: '12:00', baseDateCairo: '2027-01-02' });
  assert.equal(free.scheduled_publish_at_utc, '2027-01-02T10:00:00Z', 'with a Short already public the chosen hour is kept');
});
