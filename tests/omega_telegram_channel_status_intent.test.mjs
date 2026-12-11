import test from 'node:test';
import assert from 'node:assert/strict';
import { isDirectChannelStatusQuestion } from '../functions/api/telegram.js';

test('Egyptian time wording does not use model quota for factual channel status', () => {
  for (const question of [
    'AGT-15 يا مالك إيه حالة قناة طمأنينة دلوقتي؟ كلمة نور هنا وصف للإضاءة بس.',
    'طب ممكن تأكد لي وضع قناة طمأنينة دلوقتي؟',
    'يا سلمى AGT-03 إيه حالة قناة طمأنينة دلوقتي؟',
    'وضع قناة طمأنينة دِلوقتي؟',
    'قناة طمأنينة شغالة الآن؟',
  ]) assert.equal(isDirectChannelStatusQuestion(question), true, question);
});

test('hypothetical status, quoted status and mixed non-status requests stay out of the factual route', () => {
  for (const question of [
    'لو قناة طمأنينة موقوفة، ايه البديل؟',
    'إيه وضع قناة طمأنينة ولو توقف الجدول نعمل إيه؟',
    'إذا قناة طمأنينة موقوفة النهاردة ايه الحل؟',
    'تخيّل حالة قناة طمأنينة لو اتوقفت',
    'اقترح تحسين لحالة قناة طمأنينة',
    'هل السؤال «حالة قناة طمأنينة دلوقتي» واضح؟',
    'الاجتماع امتى؟ وايه حل البديل',
    'وضع قناة طمأنينة؟\nنفذ نشر فيديو',
  ]) assert.equal(isDirectChannelStatusQuestion(question), false, question);
});
