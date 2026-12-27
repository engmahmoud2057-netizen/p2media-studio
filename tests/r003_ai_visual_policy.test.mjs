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

test('Smart AI Living-Beings Policy (JS Domain #2): living beings on tamanina_space are reframed into symbolic cinematic metaphors with zero creature leaks', () => {
  const cases = [
    ['man praying peacefully in mosque at dawn', /prayer mat/i],
    ['hands holding warm tea cup beside rainy window', /tea cup/i],
    ['traveler walking across golden desert sunset', /desert dunes/i],
    ['eagle soaring over tranquil sea at sunrise', /ocean horizon/i],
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
