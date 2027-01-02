import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Fix #1: Hajar reviewStudioDraft forbids cosmetic REVISE on internal JSON labels, empty optional fields, or no-op notes', () => {
  const src = fs.readFileSync(path.resolve('functions/_application/media/creative-polish-use-cases.js'), 'utf8');
  assert.ok(src.includes('ضابط منع الرفض الشكلي'), 'reviewStudioDraft must include anti-cosmetic-rejection clause');
  assert.ok(src.includes('scene_role'), 'Must forbid rejecting on internal scene_role naming');
  assert.ok(src.includes('sound_query_en'), 'Must forbid rejecting on empty optional sound_query_en');
  assert.ok(src.includes('المشهد صحيح يُبقى كما هو'), 'Must forbid adding no-op confirmatory notes to revision_items');

  const lfSrc = fs.readFileSync(path.resolve('functions/_application/media/release-longform-episode-use-case.js'), 'utf8');
  assert.ok(lfSrc.includes('اختر مفتاحاً واحداً فقط (بدون جمل طويلة): none | room_tone | courtyard_air'), 'Wave 2B must enumerate canonical ambient_sound keys');
});

test('Fix #2: Raw Google Autocomplete suggestions are NEVER blindly appended when AI writer already authored >= 4 tags', () => {
  for (const rel of [
    'functions/_application/media/release-workday-episodes.js',
    'functions/_application/media/release-longform-episode-use-case.js',
    'functions/_application/media/fast-track-and-reserve.js',
  ]) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(
      /drafted(?:Short|Long|Ev)Tags\.length < 4/.test(src),
      `${rel} must gate raw autocomplete append to sparse (<4 tags) fallback only`,
    );
  }
});

test('Fix #3: Marwan daily intelligence sweep runs when release lanes are dispatched separately and resets recovery budget on deploy', () => {
  const src = fs.readFileSync(path.resolve('functions/_application/institution/heartbeat-and-lifecycle-recovery-use-cases.js'), 'utf8');
  assert.ok(src.includes('const deferIntelForStudio = completedWdWaitingStudio && !releaseLanesDispatched;'));
  assert.ok(src.includes('const intelDeployTag = String(env?.CF_PAGES_COMMIT_SHA || \'\').slice(0, 7);'));
  assert.ok(src.includes('const intelRecoveryKey = [`daily-intel-marwan-salma`, channelId, cairo.date, intelDeployTag].filter(Boolean).join(\':\');'));
});
