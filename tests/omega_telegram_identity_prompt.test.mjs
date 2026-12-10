import test from 'node:test';
import assert from 'node:assert/strict';
import { CREATOR_AGENTS_10 } from '../functions/_creator-core.js';
import { buildGroundedTelegramSystemPrompt, routeQuestionToResponsibleEmployee } from '../functions/api/telegram.js';

test('offline Telegram routing and prompt preserve the 15 canonical identities and follow-ups', () => {
  assert.equal(CREATOR_AGENTS_10.length, 15);
  for (const employee of CREATOR_AGENTS_10) {
    const userText = `يا ${employee.name_ar} عندي سؤال يخص دورك`;
    const specialist = routeQuestionToResponsibleEmployee(userText);
    assert.equal(specialist.id, employee.id, userText);
    assert.equal(routeQuestionToResponsibleEmployee('طب وضحلي أكتر', { recentEmployeeId: employee.id }).id, employee.id);
    const prompt = buildGroundedTelegramSystemPrompt({
      ch: { id: 'p2tech_yt', name: 'P2Tech', handle: '@p2tech', auto_pilot_enabled: 1, ctr_percent: 0, watch_hours_28d: null },
      cairo: { date: '2026-12-10', hhmm: '15:48' }, agentMemory: {}, userText, specialist,
    });
    assert.ok(prompt.includes(`أنت «${employee.name_ar}» (${employee.id}`));
    assert.match(prompt, /EXECUTED_TOOL_PROOF: NONE/);
    assert.match(prompt, /ساعات المشاهدة غير متاح/);
    assert.match(prompt, /ليس Shorts Feed\): 0%/);
    assert.doesNotMatch(prompt, /206s|10:00 صباحاً|ممنوع منعاً باتاً.*رسوم ذوات أرواح/);
  }
});
