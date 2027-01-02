/**
 * P2Media Clean Architecture — Saved paid receipts (Pure Domain, zero I/O)
 * ========================================================================
 * Single owner of which saved provider receipts count as approved spending. A receipt is free, or it comes from one of
 * the two paid routes of the daily ledger and stays under that route's price of one call.
 */

import { PAID_GROK_MAX_CALL_USD, PAID_GROK_PROVIDER } from './paid-grok-policy.js';

export const PAID_ROUTE_MAX_CALL_USD = Object.freeze({
  sandbase_deepseek_paid_emergency: 0.05,
  [PAID_GROK_PROVIDER]: PAID_GROK_MAX_CALL_USD,
});

export function isApprovedReceiptCost(receipt) {
  const cost = receipt?.cost_usd;
  if (cost === 0) return true;
  const limit = Object.hasOwn(PAID_ROUTE_MAX_CALL_USD, receipt?.provider || '') ? PAID_ROUTE_MAX_CALL_USD[receipt.provider] : -1;
  return typeof cost === 'number' && cost >= 0 && cost <= limit;
}

/** The same rule inside SQLite. `column` and `path` are code constants, never user input. */
export function approvedReceiptCostSql(column, path) {
  const cost = `json_extract(${column},'${path}.cost_usd')`;
  const paid = Object.entries(PAID_ROUTE_MAX_CALL_USD)
    .map(([provider, limit]) => `(json_extract(${column},'${path}.provider')='${provider}' AND ${cost}>=0 AND ${cost}<=${limit})`);
  return `(${[`${cost}=0`, ...paid].join(' OR ')})`;
}
