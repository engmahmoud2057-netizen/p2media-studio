#!/usr/bin/env node
/**
 * Deployment Preflight Check — Cloudflare Pages Free Environment Variable Budget
 * Enforces:
 *   1. Every consolidated JSON var in wrangler.toml is valid JSON, < 5,000 bytes, and contains ZERO secrets.
 *   2. Total [env.production.vars] <= 12 so (plain vars + ~36 Dashboard Secrets) stays strictly < 50 (< 64 CF Free limit).
 */
import { readFileSync } from 'node:fs';
import { MAX_CONSOLIDATED_VAR_BYTES, parseValidatedConfigJson } from '../functions/_omega-env-config.js';

const CF_FREE_MAX_VARS = 64;
const TARGET_MAX_TOTAL_VARS = 49;
const ESTIMATED_DASHBOARD_SECRETS = 36;
const MAX_WRANGLER_PROD_VARS = TARGET_MAX_TOTAL_VARS - ESTIMATED_DASHBOARD_SECRETS; // 13

const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');

function extractSectionVars(content, sectionHeader) {
  const lines = content.split(/\r?\n/);
  let inSection = false;
  const vars = {};
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[')) {
      inSection = line === sectionHeader;
      continue;
    }
    if (!inSection) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

const prodVars = extractSectionVars(toml, '[env.production.vars]');
const previewVars = extractSectionVars(toml, '[env.preview.vars]');
const prodCount = Object.keys(prodVars).length;
const previewCount = Object.keys(previewVars).length;

const errors = [];
if (prodCount === 0) errors.push('NO_PRODUCTION_VARS_FOUND');
if (prodCount > MAX_WRANGLER_PROD_VARS) {
  errors.push(`PROD_VARS_EXCEED_BUDGET:${prodCount}>${MAX_WRANGLER_PROD_VARS}`);
}
if (previewCount > MAX_WRANGLER_PROD_VARS) {
  errors.push(`PREVIEW_VARS_EXCEED_BUDGET:${previewCount}>${MAX_WRANGLER_PROD_VARS}`);
}
if (prodCount + ESTIMATED_DASHBOARD_SECRETS >= CF_FREE_MAX_VARS) {
  errors.push(`TOTAL_ESTIMATED_VARS_EXCEED_CF_64:${prodCount + ESTIMATED_DASHBOARD_SECRETS}`);
}
if (previewCount + ESTIMATED_DASHBOARD_SECRETS >= CF_FREE_MAX_VARS) {
  errors.push(`TOTAL_ESTIMATED_PREVIEW_VARS_EXCEED_CF_64:${previewCount + ESTIMATED_DASHBOARD_SECRETS}`);
}

const summary = {
  wrangler_prod_vars: prodCount,
  wrangler_preview_vars: previewCount,
  estimated_dashboard_secrets: ESTIMATED_DASHBOARD_SECRETS,
  estimated_total_prod_vars: prodCount + ESTIMATED_DASHBOARD_SECRETS,
  estimated_total_preview_vars: previewCount + ESTIMATED_DASHBOARD_SECRETS,
  cf_free_limit: CF_FREE_MAX_VARS,
  target_limit: TARGET_MAX_TOTAL_VARS,
  bundles: {},
  preview_bundles: {},
};

function validateSectionVars(sectionVars, sectionTag, targetMap) {
  for (const [k, v] of Object.entries(sectionVars)) {
    const bytes = Buffer.byteLength(v, 'utf8');
    if (bytes >= MAX_CONSOLIDATED_VAR_BYTES) {
      errors.push(`VAR_EXCEEDS_5KB:${sectionTag}:${k}:${bytes}`);
    }
    if (k.endsWith('_JSON')) {
      let rawObj = null;
      try { rawObj = JSON.parse(v); } catch { errors.push(`INVALID_JSON:${sectionTag}:${k}`); }
      const validated = parseValidatedConfigJson(v);
      if (!rawObj || Object.keys(validated).length !== Object.keys(rawObj).length) {
        errors.push(`FORBIDDEN_OR_INVALID_KEYS_IN_JSON:${sectionTag}:${k}`);
      }
      targetMap[k] = { bytes, keys_count: Object.keys(validated).length };
    }
  }
}

validateSectionVars(prodVars, 'production', summary.bundles);
validateSectionVars(previewVars, 'preview', summary.preview_bundles);

console.log(JSON.stringify({ ok: errors.length === 0, errors, ...summary }, null, 2));
if (errors.length > 0) {
  process.exit(1);
}
