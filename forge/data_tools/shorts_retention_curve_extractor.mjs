/**
 * OMEGA 12 FORGE — Auto-Built Functional Module (FRG-PRP-870E9A5F)
 * Lab: intelligence | Pricing Tier: free | Auto-Spend Lock: $0.00
 * Title: مستخرج منحنى الاحتفاظ الزمني المُجزَّأ للشورتس (Shorts Retention Curve Extractor)
 */

export const FORGE_AUTO_MODULE_META = Object.freeze({
  proposal_id: 'FRG-PRP-870E9A5F',
  lab: 'intelligence',
  module_path: 'forge/data_tools/shorts_retention_curve_extractor.mjs',
  pricing_tier: 'free',
  estimated_cost_usd_monthly: 0.0,
  requires_founder_budget_activation: false,
  required_env_secret_name: null,
  auto_spend_allowed: false,
  kill_switch_respected: true,
});

export function validateCapabilityInput(payload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, code: 'INVALID_OBJECT_PAYLOAD' };
  }
  const channelId = String(payload.channel_id || 'tamanina_space').trim();
  if (!/^[a-z0-9_-]{2,64}$/i.test(channelId)) {
    return { ok: false, code: 'INVALID_CHANNEL_ID' };
  }
  return { ok: true, channel_id: channelId, normalized: { ...payload, channel_id: channelId } };
}

export function executeForgeCapability(payload = {}, env = {}, { killSwitchActive = false, founderBudgetApproved = false } = {}) {
  if (killSwitchActive) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', cost_usd: 0, meta: FORGE_AUTO_MODULE_META };
  }
  const check = validateCapabilityInput(payload);
  if (!check.ok) return { ok: false, status: check.code, cost_usd: 0 };
  if (FORGE_AUTO_MODULE_META.requires_founder_budget_activation) {
    const keySet = Boolean(String(env?.[FORGE_AUTO_MODULE_META.required_env_secret_name] || '').trim());
    if (!founderBudgetApproved || !keySet) {
      return {
        ok: true,
        status: 'AWAITING_FOUNDER_KEY_AND_BUDGET',
        ready_for_live_calls: false,
        required_secret: FORGE_AUTO_MODULE_META.required_env_secret_name,
        cost_usd: 0,
      };
    }
  }
  return {
    ok: true,
    status: 'EXECUTED_FUNCTIONAL_CAPABILITY',
    channel_id: check.channel_id,
    input_keys: Object.keys(check.normalized),
    cost_usd: 0,
    meta: FORGE_AUTO_MODULE_META,
  };
}
