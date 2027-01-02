/**
 * Pure item-level budgeting for the briefs employees hand to the next Council (AGENTS.md §3.5):
 * whole lines are kept by priority, never cut mid-sentence, and emitted in their original order.
 */
export const COUNCIL_BRIEF_BUDGET = Object.freeze({ salmaSelfAudit: 1400, khalidRetro: 1200 });

/** `entries`: `[{ text, priority }]`, lowest priority number first in line. The first entry is the header. */
export function selectWholeLines(entries, maxChars) {
  const [header, ...rest] = entries.filter((entry) => entry?.text);
  if (!header) return '';
  const kept = new Set([header]);
  let used = header.text.length;
  for (const entry of [...rest].sort((a, b) => a.priority - b.priority)) {
    if (used + 1 + entry.text.length > maxChars) continue;
    kept.add(entry);
    used += 1 + entry.text.length;
  }
  return [header, ...rest].filter((entry) => kept.has(entry)).map((entry) => entry.text).join('\n').slice(0, maxChars);
}
