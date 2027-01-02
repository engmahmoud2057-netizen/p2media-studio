/** R005 — The channel's spoken language reaches the writer, and the narration matches the dialect the team chose ($0.00, pure). */
import assert from 'node:assert/strict';
import test from 'node:test';

import { buildChannelVoiceDirective, pickChannelVoiceSamples, readSpokenRegister, spokenDialectMismatchNote } from '../functions/_domain/media/spoken-dialect-policy.js';
import { rotateEngineChoices } from '../functions/_domain/media/studio-engine-catalog.js';
import { resolveChannelLongformPolicy } from '../functions/_domain/channel/mission-contract-policies.js';
import { makeChapterText } from './helpers/longform_chapters.mjs';

const EGYPTIAN = 'المدينة سكتت فجأة، ومحدش كان فاهم ليه. الطاعون اللي دخل ده كان هيغير كل حاجة. الأبواب اللي عمرها ما اتقفلت اتقفلت، والناس بقت مش عارفة تعمل إيه دلوقتي.';
const draft = (dialect, text) => ({ dialect, script: { dialect, scenes: [{ voiceover: text }, { is_quran_recitation: true, voiceover: 'الذي الذين لم لن هذا هذه ذلك تلك' }] } });

test('Formal narration under an Egyptian choice is sent back with its own evidence', () => {
  const formal = [1, 2, 3].map(makeChapterText).join(' ');
  assert.equal(readSpokenRegister(formal).register, 'fusha');
  assert.match(spokenDialectMismatchNote(draft('egyptian', formal)), /الفصحى/);
  assert.equal(spokenDialectMismatchNote(draft('fusha', formal)), null, 'a team that chose formal Arabic keeps it');
  assert.equal(spokenDialectMismatchNote(draft('egyptian', EGYPTIAN)), null, 'recited verses never count as narration');
});

test('Too little text is never judged', () => assert.equal(readSpokenRegister('هذه ليلة هادئة').register, null));

test('The writer hears the channel from its own Egyptian episodes, not from an invented example', () => {
  const samples = pickChannelVoiceSamples([draft('egyptian', makeChapterText(1)), draft('egyptian', EGYPTIAN)]);
  assert.deepEqual(samples, [EGYPTIAN]);
  const directive = buildChannelVoiceDirective('egyptian', samples);
  assert.ok(directive.includes(EGYPTIAN) && directive.includes('dialect_reason_ar'));
  assert.equal(buildChannelVoiceDirective('english', samples), '');
});

test('No engine is preset for a channel, and none is always first', () => {
  assert.equal(resolveChannelLongformPolicy('tamanina_space', { longform_daily: { enabled: true } }).preferred_engine, '');
  const days = Array.from({ length: 7 }, (_, i) => rotateEngineChoices(`2027-01-0${i + 1}`).engines);
  assert.equal(new Set(days.map((list) => list[0])).size, 7);
  for (const list of days) assert.ok(list.includes('engine_athar_cinema') && new Set(list).size === 7);
});
