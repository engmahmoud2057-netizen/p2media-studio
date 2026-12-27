/**
 * P2Media R003 Stage 1 — Isolated Safety Test Harness
 * ===================================================
 * Guarantees:
 *   1. Real in-memory SQLite (`node:sqlite`) with D1 `prepare/bind/first/all/run/batch/exec` semantics.
 *   2. Injectable SQL fault hooks (for deterministic P02/P08/C24 DB-outage & persistence-failure testing).
 *   3. Strict No-Live-Egress `globalThis.fetch` guard (G05): fails immediately on any unrouted network call.
 *   4. Secret-redacting outbound request recorder so tests never leak mock tokens in logs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

const SECRET_HEADER_RE = /^(authorization|x-goog-api-key|x-api-key|cookie|set-cookie)$/i;

export function redactHeaders(headersInput = {}) {
  const out = {};
  if (!headersInput) return out;
  const entries = headersInput instanceof Headers
    ? [...headersInput.entries()]
    : Object.entries(headersInput);
  for (const [k, v] of entries) {
    out[k] = SECRET_HEADER_RE.test(k) ? '[REDACTED]' : String(v);
  }
  return out;
}

/**
 * Creates a real in-memory SQLite database wrapped in a Cloudflare D1-compatible interface.
 * Supports injectable `faultHooks` (`Array<{ match: RegExp | ((sql, op) => boolean), error: Error | string, once?: boolean }>`)
 * to deterministically simulate D1 read/write outages without mocking away SQL constraints.
 */
export function createIsolatedD1({
  preambleSql = '',
  migrations = [],
  faultHooks = [],
} = {}) {
  const sql = new DatabaseSync(':memory:');
  if (preambleSql) sql.exec(preambleSql);
  const activeHooks = faultHooks.map((h) => ({ ...h, fired: 0 }));
  const queryLog = [];

  const checkFault = (query, op) => {
    for (const h of activeHooks) {
      if (h.once && h.fired > 0) continue;
      const matched = typeof h.match === 'function'
        ? h.match(query, op)
        : (h.match instanceof RegExp ? h.match.test(query) : false);
      if (matched) {
        h.fired += 1;
        throw (h.error instanceof Error ? h.error : new Error(String(h.error || 'INJECTED_D1_FAULT')));
      }
    }
  };

  const wrap = (query, args = []) => ({
    async first() {
      queryLog.push({ op: 'first', query });
      checkFault(query, 'first');
      return sql.prepare(query).get(...args) || null;
    },
    async all() {
      queryLog.push({ op: 'all', query });
      checkFault(query, 'all');
      return { results: sql.prepare(query).all(...args) };
    },
    async run() {
      queryLog.push({ op: 'run', query });
      checkFault(query, 'run');
      const info = sql.prepare(query).run(...args);
      return { success: true, meta: { changes: Number(info.changes || 0) } };
    },
  });

  const db = {
    prepare(query) {
      return { ...wrap(query), bind: (...args) => wrap(query, args) };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    async exec(rawSql) {
      sql.exec(rawSql);
    },
  };

  const applyMigrationFile = (filename, { stripOrphanBackfill = false } = {}) => {
    const fullPath = path.join(REPO_ROOT, 'migrations', filename);
    let content = fs.readFileSync(fullPath, 'utf8');
    if (stripOrphanBackfill && content.includes('INSERT OR IGNORE INTO omega_orphan_refs')) {
      const idx = content.indexOf('INSERT OR IGNORE INTO omega_orphan_refs');
      const trigIdx = content.indexOf('CREATE TRIGGER IF NOT EXISTS studio_council_ayah_0');
      content = content.slice(0, idx) + (trigIdx > idx ? content.slice(trigIdx) : '');
    }
    sql.exec(content);
  };

  for (const m of migrations) {
    if (typeof m === 'string') applyMigrationFile(m);
    else applyMigrationFile(m.file, m);
  }

  return {
    sql,
    db,
    queryLog,
    applyMigrationFile,
    addFaultHook(hook) {
      activeHooks.push({ ...hook, fired: 0 });
    },
    clearFaultHooks() {
      activeHooks.length = 0;
    },
    close() {
      sql.close();
    },
  };
}

/**
 * Installs a strict No-Live-Egress guard over `globalThis.fetch` (G05).
 * Any fetch call NOT explicitly handled by `fixtureRouter` throws `R003_LIVE_EGRESS_BLOCKED`.
 * Always call `guard.restore()` in a `finally` block.
 */
export function installNoLiveEgressGuard(fixtureRouter = null) {
  const originalFetch = globalThis.fetch;
  const recordedCalls = [];

  const guardedFetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : String(input?.url || input);
    const method = String(init?.method || input?.method || 'GET').toUpperCase();
    let parsedModel = null;
    try {
      const u = new URL(url);
      parsedModel = u.pathname.match(/models\/([^:]+):/)?.[1] || null;
      if (!parsedModel && typeof init?.body === 'string') {
        parsedModel = JSON.parse(init.body)?.model || null;
      }
    } catch {}

    const entry = {
      index: recordedCalls.length + 1,
      url,
      method,
      model: parsedModel,
      headers: redactHeaders(init?.headers),
      timestamp_ms: Date.now(),
      handled: false,
    };
    recordedCalls.push(entry);

    if (typeof fixtureRouter === 'function') {
      const result = await fixtureRouter(url, init, entry);
      if (result !== undefined) {
        entry.handled = true;
        return result;
      }
    }
    const err = new Error(`R003_LIVE_EGRESS_BLOCKED: unmocked outbound ${method} ${url}`);
    err.code = 'R003_LIVE_EGRESS_BLOCKED';
    throw err;
  };

  globalThis.fetch = guardedFetch;

  return {
    fetch: guardedFetch,
    calls: recordedCalls,
    restore() {
      globalThis.fetch = originalFetch;
    },
  };
}

/**
 * Deterministic synthetic clock helper for lease/backoff testing.
 */
export function createDeterministicClock(startIso = '2026-12-27T13:00:00.000Z') {
  let currentMs = Date.parse(startIso);
  return {
    nowMs: () => currentMs,
    nowIso: () => new Date(currentMs).toISOString(),
    advanceMs: (deltaMs) => {
      currentMs += Number(deltaMs || 0);
      return currentMs;
    },
    advanceMinutes: (mins) => {
      currentMs += Number(mins || 0) * 60 * 1000;
      return currentMs;
    },
  };
}
