/**
 * P2Media Clean Architecture — One lesson per Short, judged by viewers (Pure Domain, zero I/O)
 * ============================================================================================
 * Each Short names the one creative lesson its writer chose to try. Official YouTube numbers then decide, lesson by
 * lesson, against the channel's own other Shorts: what helped is offered again, what did not is not repeated.
 * The comparison is observational. It never touches signed SYNAPSE transfers, which keep their own evaluator.
 */
import { checkGovernanceAndPoisoning, stableHash } from './synapse-policies.js';
import { computeStayedToWatchPct, parseNullableNumber } from '../analytics/audience-policies.js';

const TRIALS_TO_DECIDE = 3;
const MAX_TRIALS = 6;
const MAX_OPEN = 3;
const MIN_OTHER_SHORTS = 5;
const MIN_VIEWS = 20;
const SETTLED_AFTER_MS = 48 * 60 * 60 * 1000;

const tidy = (text) => String(text || '').replace(/\s+/g, ' ').trim();
const lessonKey = (text) => tidy(text).replace(/[\u064B-\u0652ـ.,،؛:!؟?"'«»()-]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** A Short's numbers count once it was public for 48 hours when they were read. */
function measure(row) {
  const publicMs = Date.parse(row.published_at || row.created_at || '');
  const settled = Date.parse(row.evaluated_at || '') - publicMs >= SETTLED_AFTER_MS && Number(row.views) >= MIN_VIEWS;
  return {
    lesson: row.lesson,
    stayed: settled ? parseNullableNumber(row.stayed_to_watch_pct) ?? computeStayedToWatchPct(row.views, row.engaged_views) : null,
    watched: settled ? parseNullableNumber(row.avg_pct_viewed) : null,
  };
}

/**
 * @param rows the channel's Shorts, oldest first: { lesson, published_at, created_at, evaluated_at, views, engaged_views, stayed_to_watch_pct, avg_pct_viewed }
 * @returns one entry per lesson: { id, lesson_ar, from, status: PROVEN | TESTING | DROPPED, uses, trials, wins, lift }
 */
export function judgeLessons(rows = []) {
  const shorts = rows.map(measure);
  // One yardstick for everyone: who stayed after the first moment, or how much was watched while YouTube gives no first number.
  const metric = shorts.filter((s) => s.stayed !== null).length > MIN_OTHER_SHORTS ? 'stayed' : 'watched';
  const lessons = new Map();
  for (const { lesson } of shorts) {
    if (!lesson?.id || !lesson.lesson_ar) continue;
    const entry = lessons.get(lesson.id) || { id: lesson.id, lesson_ar: lesson.lesson_ar, from: lesson.from || '', uses: 0 };
    entry.uses += 1;
    lessons.set(lesson.id, entry);
  }
  return [...lessons.values()].map((entry) => {
    const others = shorts.filter((s) => s.lesson?.id !== entry.id && s[metric] !== null).map((s) => s[metric]);
    const own = shorts.filter((s) => s.lesson?.id === entry.id && s[metric] !== null).slice(-MAX_TRIALS).map((s) => s[metric]);
    const trials = others.length >= MIN_OTHER_SHORTS ? own.length : 0;
    const usual = trials ? median(others) : 0;
    const wins = trials ? own.filter((value) => value > usual).length : 0;
    const lift = trials ? Number((own.reduce((sum, value) => sum + value - usual, 0) / trials).toFixed(1)) : null;
    const helped = trials >= TRIALS_TO_DECIDE && wins / trials >= 0.75 && lift > 0;
    const failed = trials >= TRIALS_TO_DECIDE && (wins / trials <= 1 / 3 || trials >= MAX_TRIALS);
    return { ...entry, status: helped ? 'PROVEN' : failed ? 'DROPPED' : 'TESTING', metric, trials, wins, lift };
  });
}

/** Lessons that still need a Short. One whose Shorts are all waiting for their numbers is left alone until they arrive. */
const needsTrial = ({ status, uses, trials }) => status === 'TESTING' && uses < MAX_TRIALS && (uses < TRIALS_TO_DECIDE || trials >= TRIALS_TO_DECIDE);
const best = (lessons, status) => lessons.filter((l) => l.status === status).sort((a, b) => b.lift - a.lift);

/** What writers are told. `choose`: this writer also names the lesson their Short will try. */
export function buildLessonBrief(lessons = [], { choose = false } = {}) {
  const proven = best(lessons, 'PROVEN').slice(0, 3);
  const dropped = best(lessons, 'DROPPED').slice(-3);
  const open = lessons.filter(needsTrial).slice(0, MAX_OPEN);
  const lines = [
    ...proven.map((l) => `- نفع في قناتنا (كسب ${l.wins} من ${l.trials}، فرق ${l.lift} نقطة عن المعتاد) [${l.id}]: ${l.lesson_ar}`),
    ...dropped.map((l) => `- مانفعش في قناتنا (كسب ${l.wins} من ${l.trials}): ${l.lesson_ar}`),
    ...(choose ? open.map((l) => `- تحت التجربة (اتجرب ${l.uses} مرة) [${l.id}]: ${l.lesson_ar}`) : []),
  ];
  if (!choose && !lines.length) return '';
  const ask = open.length < MAX_OPEN
    ? 'أو اقترحوا درساً جديداً واحداً من مذكرة مروان أو أرقام سلمى: قاعدة محددة تنفع تتكرر في مواضيع مختلفة عن الافتتاحية أو الإلقاء أو الإيقاع أو المفاجأة'
    : 'ومن غير دروس جديدة لحد ما دي تخلص';
  return [
    '\nدروس القناة حسب أرقام يوتيوب (مقارنة رصدية بباقي شورتس القناة، مش إثبات سبب):',
    ...lines,
    ...(choose ? [`اختاروا بحرية درساً واحداً بس يخدم الحلقة وطبّقوه فعلاً، ${ask}. اكتبوه في script.tested_lesson، واكتبوا null لو مفيش درس يخدم الفكرة.`] : []),
  ].join('\n');
}

/** The lesson a draft really tries: a known one in its saved words, or a new safe one while there is room. */
export function resolveTestedLesson(raw, lessons = []) {
  const text = tidy(raw?.lesson_ar).slice(0, 200);
  const key = lessonKey(text);
  const known = lessons.find((l) => l.id === raw?.id || (key && lessonKey(l.lesson_ar) === key));
  if (known) return known.status === 'DROPPED' ? null : { id: known.id, lesson_ar: known.lesson_ar, from: known.from };
  if (text.length < 12 || lessons.filter(needsTrial).length >= MAX_OPEN) return null;
  const lesson = { id: stableHash(key).replace('syn_', 'LES-'), lesson_ar: text, from: tidy(raw.from).slice(0, 80) };
  return checkGovernanceAndPoisoning(lesson).ok ? lesson : null;
}
