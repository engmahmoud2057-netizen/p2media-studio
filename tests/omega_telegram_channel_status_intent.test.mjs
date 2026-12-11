import test from 'node:test';
import assert from 'node:assert/strict';
import { isDirectChannelStatusQuestion } from '../functions/api/telegram.js';
import { handleFounderIntelligenceProofPrompt } from '../functions/_omega-continuous-assurance.js';

const scope = { channelLabels: ['طمأنينة', 'مساحة طمأنينة', 'tamanina_space'] };

test('Egyptian time wording does not use model quota for factual channel status', () => {
  for (const question of [
    'AGT-15 يا مالك إيه حالة قناة طمأنينة دلوقتي؟',
    'طب يا سلمى حالة قناة طمأنينة دلوقتي؟',
    'إيه حالة طابور الإنتاج؟',
    'طب ممكن تأكد لي وضع قناة طمأنينة دلوقتي؟',
    'يا سلمى AGT-03 إيه حالة قناة طمأنينة دلوقتي؟',
    'وضع قناة طمأنينة دِلوقتي؟',
    'قناة طمأنينة شغالة الآن؟',
  ]) assert.equal(isDirectChannelStatusQuestion(question, scope), true, question);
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
    'حلل أسباب إن قناة طمأنينة متوقفة',
    'هات مقارنة بين حالة قناة طمأنينة وتوقع الأسبوع الجاي',
    'قولي وضع طابور الإنتاج واعمل خطة للأسبوع الجاي',
    'إيه حالة قناة طمأنينة دلوقتي؟ وحلل تأثيرها على النشر',
    'إيه حالة قناة زوزو دلوقتي؟',
    'إيه وضع قناة طمأنينة وقناة زوزو؟',
    'وضع قناة طمأنينة؟\nنفذ نشر فيديو',
  ]) assert.equal(isDirectChannelStatusQuestion(question, scope), false, question);
});

test('an embedded proof phrase cannot suppress genuine reasoning', async () => {
  for (const text of [
    'حلل إزاي فريقنا طور مهارة جديدة من غير ما تختلق',
    'هل الذكاء الجديد شغال فعلا؟ وبعدها اقترح خطة',
    'ناقش لو معدل تعلمكم بيتحسن وقارن الخيارات',
    'اكتب تجربة عن هل SYNAPSE وFRACTAL ساهموا في القرارات',
  ]) assert.equal((await handleFounderIntelligenceProofPrompt(null, {}, { userText: text })).matched, false, text);
});
