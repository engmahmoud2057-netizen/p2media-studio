/**
 * P2Media Clean Architecture — Automated Tech-Lead Architecture Fitness & State Management Gate
 * =============================================================================================
 * Mechanically enforces Clean Architecture, SOLID (DIP/SRP), Cloudflare Pages routing safety,
 * and Canonical State Machine invariants across ALL modules under:
 *   - functions/_domain/**
 *   - functions/_application/**
 *   - functions/_infrastructure/**
 *
 * Any violation (e.g., SQL/HTTP inside _domain, _application importing api/, accidental onRequest*
 * exports inside internal layers, or illegal state transition) fails CI immediately.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  EPISODE_PUBLISH_STATES,
  isValidEpisodeTransition,
  assertValidEpisodeTransition,
  classifyEpisodeEffectState,
} from '../functions/_domain/media/episode-state-machine.js';
import {
  WORKDAY_STATES,
  isValidWorkdayTransition,
  assertValidWorkdayTransition,
} from '../functions/_domain/workday/workday-state-machine.js';
import {
  transitionEpisodePublishStatus,
  getEpisodeScoped,
} from '../functions/_infrastructure/d1/episode-state-repository.js';
import { transitionWorkdayRecordStatus } from '../functions/_infrastructure/d1/workday-state-repository.js';
import { createIsolatedD1, REPO_ROOT } from './helpers/r003_isolated_harness.mjs';

function walkJs(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJs(full));
    else if (ent.isFile() && /\.m?js$/.test(ent.name)) out.push(full);
  }
  return out.sort();
}

function extractImports(src) {
  const specs = [];
  for (const m of src.matchAll(/^\s*import\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]/gm)) {
    specs.push(m[1]);
  }
  for (const m of src.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    specs.push(m[1]);
  }
  return specs;
}

test('Architecture Fitness #1: ZERO onRequest* Cloudflare Pages handlers inside _domain/, _application/, or _infrastructure/', () => {
  const internalRoots = [
    path.join(REPO_ROOT, 'functions', '_domain'),
    path.join(REPO_ROOT, 'functions', '_application'),
    path.join(REPO_ROOT, 'functions', '_infrastructure'),
  ];
  const files = internalRoots.flatMap(walkJs);
  assert.ok(files.length >= 4, 'Clean Architecture internal layer files must exist');

  for (const fp of files) {
    const src = fs.readFileSync(fp, 'utf8');
    const rel = path.relative(REPO_ROOT, fp);
    assert.equal(
      /\bexport\s+(?:async\s+)?(?:function|const|let|var)\s+onRequest/m.test(src),
      false,
      `Internal Clean Architecture file ${rel} MUST NOT export Cloudflare Pages onRequest* handlers`,
    );
  }
});

test('Architecture Fitness #2 (Strict DIP — Onion Rule): _domain/** is 100% pure zero-I/O (zero DB, zero fetch, zero _application/_infrastructure/api imports)', () => {
  const domainDir = path.join(REPO_ROOT, 'functions', '_domain');
  const domainFiles = walkJs(domainDir);
  assert.ok(domainFiles.length >= 2);

  for (const fp of domainFiles) {
    const src = fs.readFileSync(fp, 'utf8');
    const rel = path.relative(REPO_ROOT, fp);
    const imports = extractImports(src);

    for (const spec of imports) {
      const resolved = spec.startsWith('.') ? path.normalize(path.join(path.dirname(fp), spec)) : spec;
      const isInsideDomain = resolved.startsWith(domainDir + path.sep);
      const isPureR003Domain = path.dirname(resolved) === path.join(REPO_ROOT, 'functions')
        && /^_r003-(?!operation-repo|knowledge-repo)[a-z0-9-]+\.js$/.test(path.basename(resolved));
      assert.ok(
        isInsideDomain || isPureR003Domain,
        `Domain purity violation in ${rel}: illegal import "${spec}" -> "${path.relative(REPO_ROOT, resolved)}"`,
      );
    }

    assert.equal(/\bdb\.prepare\s*\(/m.test(src), false, `Domain file ${rel} must not call db.prepare()`);
    assert.equal(/\bglobalThis\.fetch\s*\(/m.test(src), false, `Domain file ${rel} must not invoke globalThis.fetch()`);
    assert.equal(/\bCREATE\s+TABLE\b|\bINSERT\s+INTO\b|\bDELETE\s+FROM\b/i.test(src), false, `Domain file ${rel} must not contain raw SQL`);
  }
});

test('Architecture Fitness #3 (Application Layer Boundary): _application/** NEVER imports api/* controllers and NEVER executes DDL', () => {
  const appDir = path.join(REPO_ROOT, 'functions', '_application');
  const apiDir = path.join(REPO_ROOT, 'functions', 'api');
  const appFiles = walkJs(appDir);

  for (const fp of appFiles) {
    const src = fs.readFileSync(fp, 'utf8');
    const rel = path.relative(REPO_ROOT, fp);
    for (const spec of extractImports(src)) {
      if (!spec.startsWith('.')) continue;
      const resolved = path.normalize(path.join(path.dirname(fp), spec));
      assert.equal(
        resolved.startsWith(apiDir + path.sep),
        false,
        `Application use case ${rel} MUST NOT depend upward on HTTP controller "${spec}"`,
      );
    }
    assert.equal(/\bCREATE\s+TABLE\b/i.test(src), false, `Application use case ${rel} must not embed DDL`);
  }
});

test('Architecture Fitness #4 (Relative Import Integrity): every static and dynamic relative import in _domain/_application/_infrastructure resolves to an existing file', () => {
  const roots = [
    path.join(REPO_ROOT, 'functions', '_domain'),
    path.join(REPO_ROOT, 'functions', '_application'),
    path.join(REPO_ROOT, 'functions', '_infrastructure'),
  ];
  const files = roots.flatMap(walkJs);
  assert.ok(files.length >= 20, `Expected >=20 layered Clean Architecture modules, got ${files.length}`);

  for (const fp of files) {
    const src = fs.readFileSync(fp, 'utf8');
    const rel = path.relative(REPO_ROOT, fp);
    for (const spec of extractImports(src)) {
      if (!spec.startsWith('.')) continue;
      const resolved = path.normalize(path.join(path.dirname(fp), spec));
      assert.equal(
        fs.existsSync(resolved),
        true,
        `Broken relative import in ${rel}: "${spec}" -> ${path.relative(REPO_ROOT, resolved)} does not exist`,
      );
    }
  }
});

test('Architecture Fitness #5 (Anti-Monolith Ceiling Gate): ALL 24 decomposed controllers & facades stay strictly thin and never regress into God Files', () => {
  const ceilings = [
    ['functions/api/episodes.js', 850],
    ['functions/api/channels.js', 450],
    ['functions/api/meeting.js', 180],
    ['functions/api/resources.js', 60],
    ['functions/api/telegram.js', 100],
    ['functions/api/omega-control.js', 120],
    ['functions/_omega-public-workday.js', 100],
    ['functions/_omega-dual-intelligence.js', 160],
    ['functions/_omega-autonomous-institution.js', 100],
    ['functions/_omega-telegram-executive.js', 60],
    ['functions/_omega-live-orchestrator.js', 100],
    ['functions/_omega-executive-tools.js', 60],
    ['functions/_creator-core.js', 100],
    ['functions/_audience-intelligence.js', 80],
    ['functions/_omega-foundation.js', 80],
    ['functions/_omega-collective-brain.js', 80],
    ['functions/_omega-forge-core.js', 100],
    ['functions/_omega-arena-cycle.js', 80],
    ['functions/_omega-fractal-engine.js', 80],
    ['functions/_omega-synapse-layer.js', 80],
    ['functions/_omega-continuous-assurance.js', 80],
    ['functions/_omega-artificial-scientist.js', 80],
    ['functions/_omega-bounded-recursive.js', 80],
    ['functions/_omega-competitor-scout.js', 60],
    ['functions/_omega-final-stress-test.js', 40],
    ['functions/_omega-creative-evolution.js', 60],
    ['functions/_omega-telegram-studio-control.js', 60],
  ];
  for (const [relPath, maxLines] of ceilings) {
    const abs = path.join(REPO_ROOT, relPath);
    const count = fs.readFileSync(abs, 'utf8').split('\n').length;
    assert.ok(
      count <= maxLines,
      `Monolith regression in ${relPath}: ${count} lines exceeds Clean Architecture ceiling of ${maxLines} lines`,
    );
  }
});

test('Architecture Fitness #6 (Repo-Wide Zero-God-File Ceiling): ZERO HTTP routes in functions/api/* and ZERO legacy root functions/*.js exceed 850 lines (excluding pure zero-I/O _r003-handoff-bridge.js <=1000L)', () => {
  const apiDir = path.join(REPO_ROOT, 'functions', 'api');
  for (const fp of walkJs(apiDir)) {
    const rel = path.relative(REPO_ROOT, fp);
    const count = fs.readFileSync(fp, 'utf8').split('\n').length;
    assert.ok(count <= 850, `API controller ${rel} has ${count} lines (> 850L ceiling)`);
  }
  const rootFnDir = path.join(REPO_ROOT, 'functions');
  for (const ent of fs.readdirSync(rootFnDir, { withFileTypes: true })) {
    if (!ent.isFile() || !/\.m?js$/.test(ent.name)) continue;
    const fp = path.join(rootFnDir, ent.name);
    const count = fs.readFileSync(fp, 'utf8').split('\n').length;
    const maxL = ent.name === '_r003-handoff-bridge.js' ? 1000 : 850;
    assert.ok(count <= maxL, `Root module functions/${ent.name} has ${count} lines (> ${maxL}L ceiling)`);
  }
});

test('State Management #1 (Episode State Machine + Scoped D1 CAS Repository): enforces legal transitions, blocks illegal jumps, and distinguishes NOT_FOUND vs CAS_CONFLICT vs DB_UNAVAILABLE', async () => {
  assert.ok(EPISODE_PUBLISH_STATES.includes('published_youtube_verified'));
  assert.equal(isValidEpisodeTransition('ypp_approved_ready_to_render', 'rendered_artifact_ready'), true);
  assert.equal(isValidEpisodeTransition('draft', 'published_youtube_verified'), false, 'Draft must NEVER jump straight to published');
  assert.equal(isValidEpisodeTransition('blocked_by_religious_guard', 'published_youtube_verified'), false, 'Religiously blocked episode must NEVER jump to published');
  assert.equal(isValidEpisodeTransition('published_youtube_verified', 'draft'), false, 'Published terminal state must NEVER regress');
  assert.equal(assertValidEpisodeTransition('draft', 'published_youtube_verified').code, 'INVALID_EPISODE_STATE_TRANSITION');

  assert.equal(classifyEpisodeEffectState({ publishStatus: 'published_youtube_verified', hasVerifiedPublishReceipt: false }), 'publish_unknown');
  assert.equal(classifyEpisodeEffectState({ publishStatus: 'published_youtube_verified', hasVerifiedPublishReceipt: true }), 'publish_confirmed');
  assert.equal(classifyEpisodeEffectState({ publishStatus: 'ypp_approved_ready_to_render', claimStatus: 'UPLOAD_ARMED' }), 'publish_unknown');

  const d1 = createIsolatedD1({
    preambleSql: `
      CREATE TABLE creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, publish_status TEXT NOT NULL,
        qa_report_json TEXT, youtube_video_id TEXT, youtube_url TEXT, updated_at TEXT
      );
      INSERT INTO creator_episodes VALUES ('EP-SM-1', 'tamanina_space', 'ypp_approved_ready_to_render', NULL, NULL, NULL, '2026-12-27T12:00:00Z');
    `,
  });
  try {
    // Foreign tenant cannot read or transition
    assert.equal((await getEpisodeScoped(d1.db, { channelId: 'zozo_crew', episodeId: 'EP-SM-1' })).code, 'EPISODE_NOT_FOUND_IN_SCOPE');
    const foreignMut = await transitionEpisodePublishStatus(d1.db, { channelId: 'zozo_crew', episodeId: 'EP-SM-1', nextStatus: 'rendered_artifact_ready' });
    assert.equal(foreignMut.ok, false);
    assert.equal(foreignMut.code, 'EPISODE_NOT_FOUND_IN_SCOPE');

    // Legal scoped CAS transition succeeds
    const ok1 = await transitionEpisodePublishStatus(d1.db, {
      channelId: 'tamanina_space', episodeId: 'EP-SM-1', expectedStatus: 'ypp_approved_ready_to_render', nextStatus: 'rendered_artifact_ready',
    });
    assert.equal(ok1.ok, true);
    assert.equal(ok1.status, 'rendered_artifact_ready');

    // Stale expectedStatus CAS fails cleanly
    const staleCas = await transitionEpisodePublishStatus(d1.db, {
      channelId: 'tamanina_space', episodeId: 'EP-SM-1', expectedStatus: 'ypp_approved_ready_to_render', nextStatus: 'failed',
    });
    assert.equal(staleCas.ok, false);
    assert.equal(staleCas.code, 'EPISODE_STATE_CAS_CONFLICT');

    // Transition to published -> terminal -> further regression blocked
    assert.equal((await transitionEpisodePublishStatus(d1.db, { channelId: 'tamanina_space', episodeId: 'EP-SM-1', nextStatus: 'published_youtube_verified', youtubeVideoId: 'Vid12345678' })).ok, true);
    const illegalRegress = await transitionEpisodePublishStatus(d1.db, { channelId: 'tamanina_space', episodeId: 'EP-SM-1', nextStatus: 'draft' });
    assert.equal(illegalRegress.ok, false);
    assert.equal(illegalRegress.code, 'INVALID_EPISODE_STATE_TRANSITION');

    // DB outage returns DB_UNAVAILABLE (not NOT_FOUND!)
    d1.addFaultHook({ match: /creator_episodes/i, error: new Error('D1_IO_ERROR') });
    assert.equal((await getEpisodeScoped(d1.db, { channelId: 'tamanina_space', episodeId: 'EP-SM-1' })).code, 'DB_UNAVAILABLE');
  } finally {
    d1.close();
  }
});

test('State Management #2 (Workday State Machine + Scoped D1 CAS Repository): enforces canonical workday transitions and blocks COMPLETED regression', async () => {
  assert.ok(WORKDAY_STATES.includes('COMPLETED'));
  assert.equal(isValidWorkdayTransition('INITIATED', 'COUNCIL_READY'), true);
  assert.equal(isValidWorkdayTransition('INITIATED', 'COMPLETED'), false);
  assert.equal(isValidWorkdayTransition('COMPLETED', 'JOB_ASSIGNED'), false);
  assert.equal(assertValidWorkdayTransition('COMPLETED', 'FAILED').code, 'INVALID_WORKDAY_STATE_TRANSITION');

  const d1 = createIsolatedD1({
    preambleSql: `
      CREATE TABLE omega_idempotency_keys (
        idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, status TEXT, response_json TEXT, updated_at TEXT
      );
      INSERT INTO omega_idempotency_keys VALUES ('founder-live-workday:tamanina_space:2026-12-27', 'founder_live_workday', 'tamanina_space', 'JOB_ASSIGNED', '{"step":1}', '2026-12-27T12:00:00Z');
    `,
  });
  try {
    const ok1 = await transitionWorkdayRecordStatus(d1.db, {
      channelId: 'tamanina_space',
      idempotencyKey: 'founder-live-workday:tamanina_space:2026-12-27',
      expectedStatus: 'JOB_ASSIGNED',
      expectedResponseJson: '{"step":1}',
      nextStatus: 'COMPLETED',
      nextResponseJson: '{"step":2,"done":true}',
    });
    assert.equal(ok1.ok, true);
    assert.equal(ok1.status, 'COMPLETED');

    // Regression after COMPLETED is strictly blocked
    const illegal = await transitionWorkdayRecordStatus(d1.db, {
      channelId: 'tamanina_space',
      idempotencyKey: 'founder-live-workday:tamanina_space:2026-12-27',
      nextStatus: 'JOB_ASSIGNED',
    });
    assert.equal(illegal.ok, false);
    assert.equal(illegal.code, 'INVALID_WORKDAY_STATE_TRANSITION');
  } finally {
    d1.close();
  }
});

test('Architecture Fitness #7 (Institutional Governance & Employee Creative Sovereignty Rules): AGENTS.md and .cursor/rules/*.mdc exist and codify Clean Architecture, Yara Principle, and Safety invariants', () => {
  const agentsPath = path.join(REPO_ROOT, 'AGENTS.md');
  assert.ok(fs.existsSync(agentsPath), 'Root AGENTS.md governance constitution is required');
  const agentsSrc = fs.readFileSync(agentsPath, 'utf8');
  assert.match(agentsSrc, /Clean Architecture/i);
  assert.match(agentsSrc, /Employee Creative Sovereignty/i);
  assert.match(agentsSrc, /Yara Principle/i);
  assert.match(agentsSrc, /POLICY_QURAN_TTS_FORBIDDEN/);
  assert.match(agentsSrc, /Hold-Remediation/i);

  const requiredRules = [
    ['.cursor/rules/01-clean-architecture-and-solid.mdc', /Onion Rule/i],
    ['.cursor/rules/02-employee-creative-sovereignty.mdc', /Yara/i],
    ['.cursor/rules/03-safety-isolation-and-delivery.mdc', /POLICY_QURAN_TTS_FORBIDDEN/],
    ['.cursor/rules/04-context-engineering-and-agent-contracts.mdc', /responseSchema|Context Engineering/i],
  ];
  for (const [rel, pattern] of requiredRules) {
    const abs = path.join(REPO_ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing institutional rule file: ${rel}`);
    const src = fs.readFileSync(abs, 'utf8');
    assert.match(src, /^---\n[\s\S]*alwaysApply:\s*true[\s\S]*---/, `${rel} must declare alwaysApply: true frontmatter`);
    assert.match(src, pattern, `${rel} missing mandatory institutional law pattern`);
  }
});
