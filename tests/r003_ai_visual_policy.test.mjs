import test from 'node:test';
import assert from 'node:assert/strict';

import {
  channelForbidsAiLivingBeings,
  detectPositiveLivingBeingsInPrompt,
  sanitizeAiVisualPromptForChannel,
} from '../functions/_domain/media/ai-visual-policy.js';

test('Smart AI Living-Beings Policy (JS Domain #1): tamanina_space allows pure scenic with hard lock and ignores negated clauses', () => {
  assert.equal(channelForbidsAiLivingBeings('tamanina_space'), true);
  const res = sanitizeAiVisualPromptForChannel(
    'quiet sunlit mosque courtyard at dawn, strictly no humans, without animals or birds',
    { channelId: 'tamanina_space', isScenicOnly: true },
  );
  assert.equal(res.enforced, true);
  assert.equal(res.reframed, false);
  assert.match(res.prompt_en, /strictly NO humans/);
});

test('Smart AI Living-Beings Policy (JS Domain #2): headed living beings on tamanina_space are removed from the designed scene with zero creature leaks and zero templates', () => {
  const cases = [
    ['man praying peacefully in mosque at dawn', /in mosque at dawn/i],
    ['elderly person drinking warm tea cup beside rainy window', /tea cup beside rainy window/i],
    ['traveler walking across golden desert sunset', /golden desert sunset/i],
    ['eagle soaring over tranquil sea at sunrise', /tranquil sea at sunrise/i],
  ];
  for (const [prompt, cue] of cases) {
    const res = sanitizeAiVisualPromptForChannel(prompt, { channelId: 'tamanina_space', isScenicOnly: true });
    assert.equal(res.enforced, true);
    assert.equal(res.reframed, true);
    assert.ok(res.matched_terms.length > 0);
    assert.match(res.prompt_en, cue);
    const post = detectPositiveLivingBeingsInPrompt(res.prompt_en);
    assert.equal(post.has_living_beings, false, `Reframed prompt leaked creature: ${JSON.stringify(post)}`);
  }
});

test('Smart AI Living-Beings Policy (JS Domain #3): zozo_crew stays 100% unrestricted', () => {
  assert.equal(channelForbidsAiLivingBeings('zozo_crew'), false);
  const res = sanitizeAiVisualPromptForChannel('calico cat sitting on cozy Cairo kitchen counter', {
    channelId: 'zozo_crew',
    isScenicOnly: false,
  });
  assert.equal(res.enforced, false);
  assert.equal(res.reframed, false);
  assert.equal(res.prompt_en, 'calico cat sitting on cozy Cairo kitchen counter');
});

test('Smart AI Living-Beings Policy (JS Domain #4): Option B permits modest disembodied hands without faces/heads and never hijacks carpentry window to tea cup', () => {
  const resHands = sanitizeAiVisualPromptForChannel(
    "Cinematic close-up inside a warm Egyptian carpentry workshop: a carpenter's weathered hands guiding a wooden plank through a circular saw near a sunlit window",
    { channelId: 'tamanina_space', isScenicOnly: true },
  );
  assert.equal(resHands.enforced, true);
  assert.equal(resHands.reframed, false);
  assert.equal(resHands.modest_hands_permitted, true);
  assert.match(resHands.prompt_en, /carpenter's weathered hands/i);
  assert.match(resHands.prompt_en, /strictly NO faces, NO heads/);
  assert.doesNotMatch(resHands.prompt_en, /NO hands/);
  assert.doesNotMatch(resHands.prompt_en, /tea cup/i);

  const resHeaded = sanitizeAiVisualPromptForChannel(
    "Close-up of a man's face beside a wooden plank on a carpentry bench near a sunlit window",
    { channelId: 'tamanina_space', isScenicOnly: true },
  );
  assert.equal(resHeaded.enforced, true);
  assert.equal(resHeaded.reframed, true);
  assert.doesNotMatch(resHeaded.prompt_en, /tea cup/i);
  assert.equal(detectPositiveLivingBeingsInPrompt(resHeaded.prompt_en).has_living_beings, false);
});

test('Smart AI Living-Beings Policy (JS Domain #5): incident prompts pass, and the AGT-15 verdict beats the word scan', () => {
  const opts = { channelId: 'tamanina_space', isScenicOnly: true };
  for (const prompt of [
    'Close-up of a hand opening a window curtain at dawn in a quiet Cairo apartment, no face, no full person',
    'pre-dawn Cairo apartment window, a single open palm, no faces, no full human figures',
  ]) {
    const res = sanitizeAiVisualPromptForChannel(prompt, opts);
    assert.equal(res.reframed, false, prompt);
    assert.ok(res.prompt_en.startsWith(prompt));
  }
  const bus = 'Close-up of a hand holding a bus handle in a crowded Cairo morning bus, no clear faces, calm and human';
  const judged = sanitizeAiVisualPromptForChannel(bus, { ...opts, visualVerdict: 'modest_hands' });
  assert.equal(judged.decided_by, 'AGT-15');
  assert.ok(judged.prompt_en.startsWith(bus));
  assert.match(judged.prompt_en, /strictly NO faces/);
  // Only the two safe verdicts exist here; anything else is scanned
  const forged = sanitizeAiVisualPromptForChannel('a smiling man', { ...opts, visualVerdict: 'living_being' });
  assert.equal(forged.prompt_en, '');
});
