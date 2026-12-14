import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { inspectPreviewIsolation } from '../functions/_omega-foundation.js';
import { onRequest } from '../functions/api/omega-control.js';
import { runTelegramReasoning } from '../functions/api/telegram.js';

test('wrangler.toml strictly isolates preview D1 and omits shared Workers AI binding', () => {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const prodMatch = toml.match(/\[\[env\.production\.d1_databases\]\][\s\S]*?database_id\s*=\s*"([^"]+)"/);
  const prevMatch = toml.match(/\[\[env\.preview\.d1_databases\]\][\s\S]*?database_id\s*=\s*"([^"]+)"/);
  assert.ok(prodMatch?.[1], 'production D1 database_id must be explicit');
  assert.ok(prevMatch?.[1], 'preview D1 database_id must be explicit');
  assert.notEqual(prevMatch[1], prodMatch[1], 'preview D1 must never share production D1 database_id');
  assert.match(toml, /\[env\.production\.ai\]/);
  assert.equal(/\[env\.preview\.ai\]/.test(toml), false, 'preview must not bind shared production AI');
  const section = toml.split('[env.preview.vars]')[1].split('[[env.preview.')[0];
  const config = JSON.parse(section.match(/P2MEDIA_RUNTIME_CONFIG_JSON\s*=\s*'([^']+)'/)[1]);
  assert.equal(config.P2MEDIA_PREVIEW_ISOLATED, 'true');
  assert.equal(config.P2MEDIA_RUNTIME_ENV, 'preview');
  assert.equal(config.P2MEDIA_ALLOW_PREVIEW_AI, 'false');
});

test('runtime preview isolation guard blocks unsafe shared preview writes and preview Workers AI usage', async () => {
  const shared = inspectPreviewIsolation({ CF_PAGES_BRANCH: 'preview-branch' });
  assert.equal(shared.is_preview, true);
  assert.equal(shared.unsafe_shared_preview, true);
  assert.equal(shared.workers_ai_allowed, false);

  const isolated = inspectPreviewIsolation({
    CF_PAGES_BRANCH: 'preview-branch',
    P2MEDIA_PREVIEW_ISOLATED: 'true',
    P2MEDIA_ALLOW_PREVIEW_AI: 'false',
  });
  assert.equal(isolated.is_preview, true);
  assert.equal(isolated.unsafe_shared_preview, false);
  assert.equal(isolated.workers_ai_allowed, false);

  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async all() { return { results: sql.prepare(statement).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
      });
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  try {
    const res = await onRequest({
      env: { DB, FOUNDER_AUTH_TOKEN: 'sec', CF_PAGES_BRANCH: 'preview-unsafe' },
      request: new Request('https://preview.test/api/omega-control', {
        method: 'POST',
        headers: { 'x-founder-token': 'sec' },
        body: JSON.stringify({ action: 'emergency_kill_switch' }),
      }),
    });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, 'UNSAFE_SHARED_PREVIEW_BLOCKED');

    const tgBlocked = await runTelegramReasoning(
      { DB, CF_PAGES_BRANCH: 'preview-unsafe' },
      'test',
      { channelId: 'tamanina_space', correlationId: 'CORR-1' },
    );
    assert.equal(tgBlocked.reason, 'UNSAFE_SHARED_PREVIEW_BLOCKED');
  } finally {
    sql.close();
  }
});
