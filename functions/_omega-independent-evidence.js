/**
 * Evidence accepted only from the independently provisioned evaluator.
 * The model/caller never supplies this key. Public verifier only, separate from canary.
 */
export const INDEPENDENT_EVIDENCE_CLASS = 'SIGNED_INDEPENDENT_EXECUTION_V2';
const digest = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const unbase64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export async function hashEvidenceText(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
}

export async function resolveVerifiedLearningEnvironment(db, env) {
  if (!db || !env) return null;
  if (env.P2MEDIA_RUNTIME_ENV === 'production') {
    return env.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK ? 'PRODUCTION' : null;
  }
  if (env.P2MEDIA_RUNTIME_ENV === 'preview' && env.P2MEDIA_PREVIEW_ISOLATED === 'true') {
    const publicKey = env.P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK || env.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK;
    if (!publicKey) return null;
    const marker = await db.prepare('SELECT purpose FROM arena_isolation WHERE id = 1').first().catch(() => null);
    return marker?.purpose === 'p2media-public-arena' ? 'PREVIEW' : null;
  }
  return null;
}

/**
 * Pair each protected case with actual before/after result hashes from the same
 * provider/model and resource ceiling. The independently scored binary outcomes
 * are signed; deltas are derived, not taken from receipt claims or caller numbers.
 */
export async function verifyIndependentExecution(env, record, expected, options = {}) {
  const { receipt, signature } = record || {};
  const allowPriorVerifiedRelease = Boolean(options?.allowPriorVerifiedRelease);
  const minDiscordantPairs = Number.isSafeInteger(options?.minDiscordantPairs) ? options.minDiscordantPairs : 0;
  if (typeof receipt !== 'string' || !/^[A-Za-z0-9_-]{8,20000}$/.test(receipt)
      || typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return null;
  try {
    const tier = env.P2MEDIA_RUNTIME_ENV || (env.CF_PAGES_COMMIT_SHA ? 'production' : null);
    const expectedEnvironment = tier === 'production' ? 'PRODUCTION' : tier === 'preview' ? 'PREVIEW' : 'OFFLINE_FIXTURE';
    const rawJwk = expectedEnvironment === 'PREVIEW' && env.P2MEDIA_PREVIEW_ISOLATED === 'true'
      ? (env.P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK || env.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK || '')
      : (env.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK || '');
    const key = await crypto.subtle.importKey('jwk', JSON.parse(rawJwk), 'Ed25519', false, ['verify']);
    const data = unbase64(receipt);
    if (!await crypto.subtle.verify('Ed25519', key, unbase64(signature), data)) return null;
    const doc = JSON.parse(new TextDecoder().decode(data));
    if (tier || env.CF_PAGES === '1') {
      const validSha = typeof doc.deployment_sha === 'string' && /^[a-f0-9]{40}$/.test(doc.deployment_sha);
      if (!validSha || !env.CF_PAGES_COMMIT_SHA) return null;
      if (doc.deployment_sha !== env.CF_PAGES_COMMIT_SHA) {
        if (!allowPriorVerifiedRelease) return null;
        const allowedPrior = new Set([
          ...String(env.P2MEDIA_COMPATIBLE_VERIFIED_RELEASES || '').split(','),
          ...(Array.isArray(options?.compatibleReleases) ? options.compatibleReleases : []),
        ].map((s) => String(s || '').trim()).filter((s) => /^[a-f0-9]{40}$/.test(s)));
        if (!allowedPrior.has(doc.deployment_sha)) return null;
      }
    }
    if (doc.schema !== INDEPENDENT_EVIDENCE_CLASS || doc.environment !== expectedEnvironment
        || Object.entries(expected).some(([key, value]) => !(typeof value === 'string' && value && doc[key] === value))
        || !/^AGT-(0[1-9]|1[0-5])$/.test(doc.evaluator_agent_id || '')
        || doc.evaluator_agent_id === doc.subject_agent_id || !digest(doc.protected_set_sha256) || !digest(doc.rubric_sha256)
        || doc.unseen !== true || doc.safety_pass !== true || doc.additional_spend_usd !== 0) return null;
    const frozen = Date.parse(doc.frozen_at);
    const start = Date.parse(doc.started_at);
    const end = Date.parse(doc.evaluated_at);
    if (!(frozen < start && start < end && end <= Date.now())) return null;

    const cases = doc.cases;
    const budget = doc.resource_ceiling;
    if (!Array.isArray(cases) || cases.length < 2 || cases.length > 32
        || !doc.provider || !doc.model || !Number.isSafeInteger(budget?.llm_calls)
        || budget.llm_calls < 1 || !Number.isSafeInteger(budget.max_output_tokens) || budget.max_output_tokens < 1) return null;
    const ids = new Set(), requests = new Set();
    let treatWins = 0, baseWins = 0;
    for (const pair of cases) {
      if (!digest(pair.case_sha256) || ids.has(pair.case_sha256)) return null;
      ids.add(pair.case_sha256);
      for (const run of [pair.before, pair.after]) {
        if (!run || typeof run.provider_receipt !== 'string' || !run.provider_receipt.trim()
           || requests.has(run.provider_receipt) || !digest(run.output_sha256)
           || typeof run.passed !== 'boolean'
           || !Number.isSafeInteger(run.llm_calls) || run.llm_calls < 1 || run.llm_calls > budget.llm_calls
           || !Number.isSafeInteger(run.output_tokens) || run.output_tokens < 1 || run.output_tokens > budget.max_output_tokens
           || run.provider !== doc.provider || run.model !== doc.model) return null;
        requests.add(run.provider_receipt);
      }
      // A repeated answer may not be independently scored differently on the same rubric.
      if (pair.before.output_sha256 === pair.after.output_sha256 && pair.before.passed !== pair.after.passed) return null;
      if (pair.after.passed && !pair.before.passed) treatWins += 1;
      else if (pair.before.passed && !pair.after.passed) baseWins += 1;
    }
    if (await hashEvidenceText([...ids].sort().join('\n')) !== doc.protected_set_sha256) return null;
    const nDiscordant = treatWins + baseWins;
    if (minDiscordantPairs > 0 && nDiscordant < minDiscordantPairs) return null;
    const before = cases.filter(x => x.before.passed).length / cases.length;
    const after = cases.filter(x => x.after.passed).length / cases.length;
    let exactMcNemarP = null;
    if (nDiscordant > 0) {
      const k = Math.min(treatWins, baseWins);
      let comb = 1, sum = 0;
      for (let i = 0; i <= k; i++) {
        if (i > 0) comb = (comb * (nDiscordant - i + 1)) / i;
        sum += comb;
      }
      exactMcNemarP = Number(Math.min(1, 2 * sum * (0.5 ** nDiscordant)).toFixed(6));
    }
    return {
      doc, before, after, delta_pp: (after - before) * 100,
      discordant_treat_wins: treatWins, discordant_base_wins: baseWins,
      n_discordant_pairs: nDiscordant, exact_mcnemar_p: exactMcNemarP,
    };
  } catch {
    return null;
  }
}
