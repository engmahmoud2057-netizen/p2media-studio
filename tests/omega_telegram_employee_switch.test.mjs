import test from 'node:test';
import assert from 'node:assert/strict';
import { CREATOR_AGENTS_10 } from '../functions/_creator-core.js';
import { routeQuestionToResponsibleEmployee } from '../functions/api/telegram.js';
import { resolveEmployeeAndChannelFromEgyptianText } from '../functions/_omega-telegram-executive.js';

test('explicit employee IDs beat incidental employee names on both Telegram paths', () => {
  for (const e of CREATOR_AGENTS_10) {
    const incidental = e.id === 'AGT-04' ? 'كريم' : 'نور';
    const text = `${e.id.toLowerCase()} اقترح حل عملي لعبارة فيها كلمة ${incidental} خافتة`;
    assert.equal(routeQuestionToResponsibleEmployee(text).id, e.id, text);
    const full = resolveEmployeeAndChannelFromEgyptianText(text);
    assert.equal(full.ambiguous, false, text);
    assert.equal(full.employee.id, e.id, text);
  }
});

test('direct Egyptian Arabic address switches employee and bare name does not interrupt follow-up', () => {
  const old = { employee_id: 'AGT-03', channel_id: 'tamanina_space' };
  const direct = 'طب يا مالك، وضح تأثير نور خافت على الكادر';
  const followup = 'طب وضح لي تأثير نور خافت على الكادر';
  for (const [text, expected] of [[direct, 'AGT-15'], [followup, 'AGT-03']]) {
    assert.equal(routeQuestionToResponsibleEmployee(text, { recentEmployeeId: old.employee_id }).id, expected);
    const e = resolveEmployeeAndChannelFromEgyptianText(text, { recentTurn: old });
    assert.equal(e.ambiguous, false);
    assert.equal(e.employee.id, expected);
    assert.equal(e.channel_id, old.channel_id);
  }
  const multi = resolveEmployeeAndChannelFromEgyptianText('AGT-03 و AGT-15: مين يبدأ؟');
  assert.equal(multi.ambiguous, false);
  assert.equal(multi.employee.id, 'AGT-03');
  assert.equal(multi.multi_employee_collaboration, true);
  assert.ok(multi.collaborator_agents.some((c) => c.id === 'AGT-15'));
});

test('multi-employee consultation phrases route directly to AGT-10 orchestrator without hanging on disambiguation', () => {
  for (const text of [
    'إيه أكبر 3 أسباب إن الحلقات موصلتش للنشر، شاور آدم وسلمى وهاجر قبل ما ترد.',
    'استشير نور وهاجر وقولي الخلاصة',
    'يا طارق اسأل مالك ويارا في تحسين الغلاف',
  ]) {
    const res = resolveEmployeeAndChannelFromEgyptianText(text);
    assert.equal(res.ambiguous, false, text);
    assert.equal(res.employee.id, 'AGT-10', text);
  }
  // Single named collective keeps the addressed employee (no regression)
  const singleCollective = resolveEmployeeAndChannelFromEgyptianText('يا كريم، جمع الموظفين المناسبين وفكروا في فرصة محدش شايفها.');
  assert.equal(singleCollective.ambiguous, false);
  assert.equal(singleCollective.employee.id, 'AGT-01');
});
