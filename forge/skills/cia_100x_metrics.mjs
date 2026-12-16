/**
 * OMEGA 12 FORGE — CIA-100X Honest Telemetry Instrumentation (`forge/skills/cia_100x_metrics.mjs`)
 * ================================================================================================
 * Measures verified institutional learning velocity without ever fabricating or claiming 100X:
 *  - Verified skill acquisition per day
 *  - Verified skills per million tokens
 *  - Cross-employee / cross-model transfer rate
 *  - Retention rate across unseen follow-up cases
 *  - Novel problem-solving pass rate
 */

export function computeCia100xSnapshot({
  verifiedSkillsCount = 0,
  elapsedDays = 1,
  totalTokens = 0,
  transferAttempts = 0,
  transferSuccesses = 0,
  retentionEvaluated = 0,
  retentionPassed = 0,
  novelCasesEvaluated = 0,
  novelCasesPassed = 0,
  baselineSkillsPerDay = null,
} = {}) {
  const days = Math.max(0.01, Number(elapsedDays || 1));
  const skills = Math.max(0, Number(verifiedSkillsCount || 0));
  const tokens = Math.max(0, Number(totalTokens || 0));

  const skillsPerDay = Number((skills / days).toFixed(4));
  const skillsPerMillionTokens = tokens > 0
    ? Number(((skills / tokens) * 1_000_000).toFixed(4))
    : 0;
  const transferRatePct = transferAttempts > 0
    ? Number(((transferSuccesses / transferAttempts) * 100).toFixed(2))
    : null;
  const retentionRatePct = retentionEvaluated > 0
    ? Number(((retentionPassed / retentionEvaluated) * 100).toFixed(2))
    : null;
  const novelSolveRatePct = novelCasesEvaluated > 0
    ? Number(((novelCasesPassed / novelCasesEvaluated) * 100).toFixed(2))
    : null;

  const measuredMultiplier = (baselineSkillsPerDay && Number(baselineSkillsPerDay) > 0 && skills > 0)
    ? Number((skillsPerDay / Number(baselineSkillsPerDay)).toFixed(2))
    : null;

  // Strict honesty: NEVER claim 100X without verified >= 100x measured multiplier on sufficient evidence!
  const claims100x = Boolean(
    measuredMultiplier !== null
    && measuredMultiplier >= 100
    && skills >= 20
    && retentionRatePct !== null && retentionRatePct >= 80
    && novelCasesEvaluated >= 16 && novelSolveRatePct !== null && novelSolveRatePct >= 75,
  );

  return {
    ok: true,
    instrumentation_version: 'CIA-100X-TELEMETRY-v1',
    verified_skills_count: skills,
    elapsed_days: days,
    total_tokens: tokens,
    skills_per_day: skillsPerDay,
    skills_per_million_tokens: skillsPerMillionTokens,
    transfer_rate_pct: transferRatePct,
    retention_rate_pct: retentionRatePct,
    novel_problem_solving_rate_pct: novelSolveRatePct,
    measured_velocity_multiplier: measuredMultiplier,
    claims_100x: claims100x,
    honesty_verdict: claims100x ? 'VERIFIED_100X_EVIDENCE' : 'INSTRUMENTED_UNPROVEN_NO_100X_CLAIM',
  };
}
