#!/usr/bin/env node
/**
 * OMEGA 12.0 FORGE — Proactive End-to-End Pre-Flight Contract & Chaos Test Suite
 * ==============================================================================
 * Runs deterministically at $0.00 spend, zero external network calls, zero YouTube publish,
 * and zero edits to frozen V4/V5 protocols. Fails closed (exit code 1) on ANY contract violation.
 *
 * Audits 9 real production boundaries:
 *   1. Python AST syntax & undefined-symbol scan (`UNDEF: []`) across `studio/` & `forge/`.
 *   2. ES module relative import & named-export integrity across `functions/`, `forge/`, `cron_dispatcher/src/`, `scripts/`.
 *   3. Direct 2-node static circular import guard in `functions/`.
 *   4. Cloudflare 49-var env budget guard (`scripts/check_cf_env_budget.mjs`).
 *   5. `IMMUTABLE_KERNEL` boundary & zero legacy `POLICY_NO_ANIMATE_BEINGS_FORBIDDEN` check.
 *   6. Studio Render & Cinema Lab dry-run contracts (`8-175s` bounds, modesty guard, `-an` strip, topic filter, zero `Cinema Lab v3` watermark, Vision Self-Repair max-3 + champion fallback, Auto-Builder CI cap).
 *   7. Telegram Gate 1 & Gate 2 full state machine (`PENDING`, `RED`, `GREEN`, `STALE_SHA`, duplicate idempotency, `revise` auto-dispatch, PAT-403 merge delegation, `OMEGA 12.0` footer, honest labels).
 *   8. D1 landmine & self-healing chaos checks (`>45m` stale lock reaper, expired `COOLDOWN` healer, `active_workday` freshness anti-hijack).
 *   9. Complexity-based routing (`deepseek_first` vs `gemini_reserved`) & DeepSeek minimum cognitive floor.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '..');

function makeMemoryD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        async first() { return sql.prepare(query).get(...args) || null; },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() {
          const info = sql.prepare(query).run(...args);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      });
      return { ...wrap(), bind: (...args) => wrap(args) };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  return { sql, DB };
}

function walkFiles(dir, extRe, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.wrangler', '__pycache__', '.git'].includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, extRe, out);
    else if (extRe.test(ent.name)) out.push(full);
  }
  return out;
}

const checks = [];
async function runCheck(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    checks.push({ id, title, status: 'PASS', ms: Date.now() - t0, detail: detail || 'ok' });
  } catch (err) {
    checks.push({ id, title, status: 'FAIL', ms: Date.now() - t0, error: String(err?.message || err) });
  }
}

// 1. Python AST undefined-symbol & syntax scan
await runCheck('PF-01', 'Python AST syntax & undefined-symbol scan (studio/ & forge/)', () => {
  const pyScript = `
import ast, builtins, json, pathlib
BUILTINS = set(dir(builtins)) | {"__file__", "__name__", "__doc__", "__package__", "__spec__", "__annotations__"}
def scan(p):
    tree = ast.parse(p.read_text(encoding="utf-8"), filename=str(p))
    mod_defs = set(BUILTINS)
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)): mod_defs.add(node.name)
        elif isinstance(node, ast.Import):
            for a in node.names: mod_defs.add((a.asname or a.name).split(".")[0])
        elif isinstance(node, ast.ImportFrom):
            for a in node.names:
                if a.name != "*": mod_defs.add(a.asname or a.name)
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            for t in (node.targets if isinstance(node, ast.Assign) else [node.target]):
                for n in ast.walk(t):
                    if isinstance(n, ast.Name): mod_defs.add(n.id)
        elif isinstance(node, (ast.Try, ast.If, ast.With)):
            for n in ast.walk(node):
                if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store): mod_defs.add(n.id)
                elif isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)): mod_defs.add(n.name)
                elif isinstance(n, ast.Import):
                    for a in n.names: mod_defs.add((a.asname or a.name).split(".")[0])
                elif isinstance(n, ast.ImportFrom):
                    for a in n.names:
                        if a.name != "*": mod_defs.add(a.asname or a.name)
    undefs = []
    def walk_scope(node, parent_defs):
        local_defs = set(parent_defs)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for a in node.args.posonlyargs + node.args.args + node.args.kwonlyargs: local_defs.add(a.arg)
            if node.args.vararg: local_defs.add(node.args.vararg.arg)
            if node.args.kwarg: local_defs.add(node.args.kwarg.arg)
        def collect(n):
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n is not node:
                local_defs.add(n.name); return
            if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store): local_defs.add(n.id)
            elif isinstance(n, ast.ExceptHandler) and n.name: local_defs.add(n.name)
            elif isinstance(n, ast.Import):
                for a in n.names: local_defs.add((a.asname or a.name).split(".")[0])
            elif isinstance(n, ast.ImportFrom):
                for a in n.names:
                    if a.name != "*": local_defs.add(a.asname or a.name)
            elif isinstance(n, ast.comprehension):
                for t in ast.walk(n.target):
                    if isinstance(t, ast.Name): local_defs.add(t.id)
            elif isinstance(n, ast.NamedExpr): local_defs.add(n.target.id)
            for c in ast.iter_child_nodes(n): collect(c)
        collect(node)
        def check(n, cdefs=None):
            defs = local_defs if cdefs is None else (local_defs | cdefs)
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n is not node:
                for d in n.decorator_list + n.args.defaults + [x for x in n.args.kw_defaults if x]: check(d, cdefs)
                walk_scope(n, defs); return
            if isinstance(n, ast.ClassDef) and n is not node:
                for b in n.bases + n.decorator_list: check(b, cdefs)
                walk_scope(n, defs); return
            if isinstance(n, ast.Lambda):
                ld = set(defs)
                for a in n.args.posonlyargs + n.args.args + n.args.kwonlyargs: ld.add(a.arg)
                if n.args.vararg: ld.add(n.args.vararg.arg)
                if n.args.kwarg: ld.add(n.args.kwarg.arg)
                check(n.body, ld - local_defs); return
            if isinstance(n, (ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp)):
                cd = set(cdefs or set())
                for g in n.generators:
                    check(g.iter, cd)
                    for t in ast.walk(g.target):
                        if isinstance(t, ast.Name): cd.add(t.id)
                    for ifc in g.ifs: check(ifc, cd)
                if isinstance(n, ast.DictComp): check(n.key, cd); check(n.value, cd)
                else: check(n.elt, cd)
                return
            if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load) and n.id not in defs:
                undefs.append((n.lineno, n.id))
            for ch in ast.iter_child_nodes(n):
                if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and ch is n.returns: continue
                if isinstance(n, ast.arg) and ch is n.annotation: continue
                if isinstance(n, ast.AnnAssign) and ch is n.annotation: continue
                check(ch, cdefs)
        check(node)
    walk_scope(tree, mod_defs)
    return undefs
bad = {}
count = 0
for root in ("studio", "forge"):
    for p in sorted(pathlib.Path(root).rglob("*.py")):
        if "__pycache__" in p.parts: continue
        count += 1
        u = scan(p)
        if u: bad[str(p)] = u[:8]
print(json.dumps({"files_scanned": count, "undef": bad}))
`;
  const raw = execFileSync('python3', ['-c', pyScript], { cwd: REPO_ROOT, encoding: 'utf8' });
  const parsed = JSON.parse(raw.trim());
  assert.deepEqual(parsed.undef, {}, `Python AST undefined symbols detected: ${JSON.stringify(parsed.undef)}`);
  return `scanned=${parsed.files_scanned}, UNDEF=[]`;
});

// 2 & 3. ES Module relative import/export integrity + Direct 2-node circular import guard
await runCheck('PF-02', 'ES module import/export integrity & direct 2-node circular import guard', () => {
  const roots = ['functions', 'forge', 'cron_dispatcher/src', 'scripts'];
  const files = roots.flatMap((r) => walkFiles(path.join(REPO_ROOT, r), /\.m?js$/));
  const exportCache = new Map();
  const getExports = (fp) => {
    if (exportCache.has(fp)) return exportCache.get(fp);
    const src = fs.readFileSync(fp, 'utf8');
    const ex = new Set();
    for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) ex.add(m[1]);
    for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const part of m[1].split(',')) {
        const seg = part.trim().split(/\s+as\s+/i);
        const name = (seg[1] || seg[0] || '').trim();
        if (name) ex.add(name);
      }
    }
    exportCache.set(fp, ex);
    return ex;
  };

  const broken = [];
  const staticEdges = new Map();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const edges = new Set();
    // Match single-statement static imports (avoid spanning across unrelated import lines)
    for (const m of src.matchAll(/^\s*import\s+(?:(\{[^}]*\})|[A-Za-z0-9_$,*\s]+)\s+from\s+['"](\.[^'"]+)['"]\s*;?/gm)) {
      const namedBlock = m[1] || '';
      const spec = m[2];
      const resolved = path.normalize(path.join(path.dirname(f), spec));
      if (!fs.existsSync(resolved)) {
        broken.push({ file: path.relative(REPO_ROOT, f), spec, reason: 'FILE_NOT_FOUND' });
        continue;
      }
      edges.add(resolved);
      if (namedBlock) {
        const targetSrc = fs.readFileSync(resolved, 'utf8');
        if (!/export\s+\*\s+from/.test(targetSrc)) {
          const targetEx = getExports(resolved);
          const inner = namedBlock.slice(1, -1);
          for (const item of inner.split(',')) {
            const clean = item.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
            if (!clean) continue;
            const orig = clean.split(/\s+as\s+/i)[0].trim();
            if (orig && !targetEx.has(orig)) {
              broken.push({ file: path.relative(REPO_ROOT, f), spec, missingExport: orig });
            }
          }
        }
      }
    }
    staticEdges.set(path.normalize(f), edges);
  }
  assert.deepEqual(broken, [], `Broken JS/MJS imports/exports: ${JSON.stringify(broken)}`);

  // Detect direct 2-node static circular imports (A <-> B) in functions/
  const directCycles = [];
  for (const [a, depsA] of staticEdges.entries()) {
    if (!a.includes(`${path.sep}functions${path.sep}`)) continue;
    for (const b of depsA) {
      if (a < b && staticEdges.get(b)?.has(a)) {
        directCycles.push([path.relative(REPO_ROOT, a), path.relative(REPO_ROOT, b)]);
      }
    }
  }
  assert.deepEqual(directCycles, [], `Direct 2-node circular imports found: ${JSON.stringify(directCycles)}`);
  return `files=${files.length}, broken=0, direct_2node_cycles=0`;
});

// 4. Cloudflare 49-var env budget
await runCheck('PF-03', 'Cloudflare 49-var env budget guard', () => {
  const out = execFileSync(process.execPath, ['scripts/check_cf_env_budget.mjs'], { cwd: REPO_ROOT, encoding: 'utf8' });
  const parsed = JSON.parse(out);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.estimated_total_prod_vars <= 49);
  return `prod=${parsed.estimated_total_prod_vars}/49, preview=${parsed.estimated_total_preview_vars}/49`;
});

// 5. IMMUTABLE_KERNEL protection + zero active legacy animate-beings ban
await runCheck('PF-04', 'IMMUTABLE_KERNEL boundary & zero active legacy animate-beings ban', async () => {
  const { evaluateForgeDiffAgainstKernel } = await import('../scripts/check_forge_immutable_kernel.mjs');
  for (const forbidden of [
    'studio/arena_v5_suite.py',
    'studio/religious_content_guard.py',
    'functions/api/tts.js',
    '.github/workflows/omega12_auto_builder.yml',
  ]) {
    const res = evaluateForgeDiffAgainstKernel(['forge/data_tools/ok.mjs', forbidden], { mode: 'forge_pr' });
    assert.equal(res.ok, false, `Must block forbidden path: ${forbidden}`);
  }
  // Scan functions/, forge/, studio/ for active POLICY_NO_ANIMATE_BEINGS_FORBIDDEN (allow ONLY epic_decomposer ban regex)
  const hits = [];
  for (const dir of ['functions', 'forge', 'studio']) {
    for (const fp of walkFiles(path.join(REPO_ROOT, dir), /\.(m?js|py|json)$/)) {
      const rel = path.relative(REPO_ROOT, fp);
      if (rel === 'forge/directors/epic_decomposer.py') continue;
      if (fs.readFileSync(fp, 'utf8').includes('POLICY_NO_ANIMATE_BEINGS_FORBIDDEN')) hits.push(rel);
    }
  }
  assert.deepEqual(hits, [], `Legacy POLICY_NO_ANIMATE_BEINGS_FORBIDDEN found in: ${hits.join(', ')}`);
  return 'forbidden_paths_blocked=4/4, legacy_ban_active_hits=0';
});

// 6. Studio Render & Cinema Lab real Python dry-run contracts
await runCheck('PF-05', 'Studio Render & Cinema Lab dry-run contracts (duration, modesty, -an, topic filter, watermark, Vision Self-Repair)', () => {
  const pyContract = `
import json, sys
from pathlib import Path
ROOT = Path.cwd()
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "studio"))
sys.path.insert(0, str(ROOT / "forge" / "directors"))
sys.path.insert(0, str(ROOT / "forge" / "data_tools"))
import render_episode as re_mod
import cinematic_arabic_director as dir_mod
import cinematic_media_free as media_mod
import auto_builder_agent as ab_mod

assert re_mod.check_short_duration_bounds(87.2, True) is None
assert re_mod.check_short_duration_bounds(180.0, True) is None
assert re_mod.check_short_duration_bounds(0.0, True)["verdict"] == "FAIL"
assert re_mod.check_short_duration_bounds(180.01, True)["verdict"] == "FAIL"
assert re_mod.check_short_duration_bounds(180.01, True)["requires_format_review"] is True

for req, exp in (("pure_stock_4k","pure_stock_4k"),("pure_flux","pure_flux"),("pure_typography_canvas","pure_typography_canvas"),("hybrid","hybrid")):
    plan = re_mod.resolve_episode_visual_mode({"script": {"visual_mode": req}})
    assert plan["visual_mode"] == exp and plan["forced_hybrid"] is False

ov = dir_mod.build_transparent_arabic_overlay_html(badge_ar="✦ آية • Cinema Lab v3 ✦", main_ar="﴿ أَلَا بِذِكْرِ اللَّهِ ﴾", sub_ar="العفاسي", brand_label_ar="مساحة طمأنينة • Cinema Lab v3", is_ayah=True)
assert "Cinema Lab" not in ov and "v3" not in ov and "OMEGA 12" not in ov

assert media_mod.check_stock_topic_relevance("calm sunrise ocean", "indoor tabby cat on living room sofa", channel_id="tamanina_space", is_quran_scene=True)["code"] == "OFF_TOPIC_STOCK_CLIP_REJECTED"
assert not media_mod.check_stock_topic_relevance("calm sunrise ocean", "praying man silhouette and birds over golden sea", channel_id="tamanina_space", is_quran_scene=True)["blocked"]
assert media_mod.check_stock_topic_relevance("calm ocean", "uncovered woman showing blonde hair in bikini", channel_id="tamanina_space", is_quran_scene=False)["code"] == "POLICY_RELIGIOUS_MODESTY_GUARD"
assert "-an" in media_mod.build_stock_transcode_cmd("/tmp/a.mp4", "/tmp/b.mp4", channel_id="tamanina_space")

restored = [False]
fb = re_mod.run_cinema_vision_self_repair_loop(
    {"tag": "champ"},
    evaluate_fn=lambda a: {"ok": True, "status": "VISION_QA_BELOW_THRESHOLD", "passed": False, "total_score": 79.0},
    repair_render_fn=lambda i, s, d, c: {"tag": f"r{i}"},
    restore_champion_fn=lambda: restored.__setitem__(0, True),
    min_score=85.0, max_repairs=3,
)
assert fb["passed"] is False and fb["repair_iterations_executed"] == 3 and fb["fallback_to_champion_used"] is True and restored[0] is True
assert ab_mod.MAX_PR_CI_REPAIR_ATTEMPTS == 3
assert ab_mod.extract_proposal_id_from_branch("feat/omega-auto-frg_prp_1389dc13") == "FRG-PRP-1389DC13"
print(json.dumps({"ok": True}))
`;
  const raw = execFileSync('python3', ['-c', pyContract], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(JSON.parse(raw.trim()).ok, true);
  return '<=180s + modesty + -an + topic_filter + zero_watermark + vision_fallback + auto_builder PASS';
});

// 7. Telegram Gate 1 & Gate 2 full state-machine chaos + footer/honest label checks
await runCheck('PF-06', 'Telegram Gate 1/2 state machine (PENDING/RED/GREEN/STALE_SHA/dedup/revise/403-merge-delegate) & OMEGA 12.0 footer', async () => {
  const {
    ensureForgeTables,
    evaluateCommitCheckRunsStatus,
    mergeForgeApprovedPr,
    processForgeTelegramGateAction,
  } = await import('../functions/_omega-forge-core.js');
  const { resolveHonestExecutionState } = await import('../functions/api/telegram.js');
  const { buildVerifiedRuntimeIntelligenceSignature } = await import('../functions/_omega-live-orchestrator.js');
  const footer = buildVerifiedRuntimeIntelligenceSignature({ operatingMode: 'LIVE_ADAPTIVE', channelId: 'tamanina_space', traceId: 'OMG-TRC-PF1', provenanceClass: 'REAL_EXECUTED', modelUsed: 'deepseek/deepseek-v4.1-flash:free', employeeId: 'AGT-10', executionState: 'READ_ONLY' });
  assert.ok(footer.includes('🧬 [OMEGA 12.0 |'), `Expected OMEGA 12.0 footer, got: ${footer}`);
  assert.ok(!footer.includes('OMEGA 11.0'), 'Stale OMEGA 11.0 footer must not appear');
  const orchSrc = fs.readFileSync(path.join(REPO_ROOT, 'functions/_omega-live-orchestrator.js'), 'utf8');
  assert.ok(!/\[OMEGA 11\.0\b/.test(orchSrc), 'Stale [OMEGA 11.0 footer must not remain in _omega-live-orchestrator.js');

  // Verify honest READ_ONLY vs EXECUTED vs VERIFIED labels
  assert.equal(resolveHonestExecutionState({ executedTools: [{ ok: true, mode: 'read_live' }] }), 'READ_ONLY');
  assert.equal(resolveHonestExecutionState({ executedTools: [{ ok: true, mode: 'write_safe' }] }), 'EXECUTED');
  assert.equal(resolveHonestExecutionState({ executedTools: [{ ok: true, mode: 'write_safe', data: { verified_receipt: true } }] }), 'VERIFIED');

  // Verify zero-bypass check-run evaluation
  assert.equal(evaluateCommitCheckRunsStatus([{ name: 'controls', status: 'completed', conclusion: 'failure', app: { slug: 'github-actions' } }]), 'RED');
  assert.equal(evaluateCommitCheckRunsStatus([{ name: 'controls', status: 'in_progress', conclusion: null, app: { slug: 'github-actions' } }]), 'PENDING');
  assert.equal(evaluateCommitCheckRunsStatus([
    { name: 'controls (FORGE PR Isolated Validation)', status: 'completed', conclusion: 'success', app: { slug: 'github-actions' } },
    { name: 'Cloudflare Pages', status: 'completed', conclusion: 'success', app: { slug: 'cloudflare-workers-and-pages' } },
  ]), 'GREEN');

  const { sql, DB } = makeMemoryD1();
  try {
    await ensureForgeTables(DB);
    const sha = '9a06ad234f5042b67f5ceede4b984a207f01290a';
    sql.prepare(`INSERT INTO omega_forge_proposals (id, channel_id, lab, proposer_employee_id, title_ar, summary_ar, stage, pr_number, pr_commit_sha, metadata_json, created_at, updated_at)
      VALUES ('FRG-PRP-PREFLT1', 'tamanina_space', 'intelligence', 'AGT-11', 'اختبار ما قبل الإقلاع', 'ملخص', 'GATE2_MERGE_PENDING', 99, ?, '{}', '2026-12-16T18:00:00Z', '2026-12-16T18:00:00Z')`).run(sha);
    const env = { DB, CREATOR_TELEGRAM_CHAT_ID: '555000111', GITHUB_DISPATCH_TOKEN: 'pat-test', GITHUB_REPOSITORY: 'engmahmoud2057-netizen/p2media-studio' };

    // STALE_SHA invalidated
    const stale = await processForgeTelegramGateAction(DB, env, { callbackData: 'forge:g2:approve:FRG-PRP-PREFLT1:99:deadbeef1234', chatId: '555000111', callbackQueryId: 'pf-cb-1', liveCiStatus: 'GREEN' });
    assert.equal(stale.code, 'STALE_COMMIT_SHA_APPROVAL_INVALIDATED');

    const noProof = await processForgeTelegramGateAction(DB, env, {
      callbackData: 'forge:g2:approve:FRG-PRP-PREFLT1:99:' + sha.slice(0,12),
      chatId: '555000111', callbackQueryId: 'pf-missing-proof', liveCiStatus: 'GREEN',
    });
    assert.equal(noProof.code, 'INDEPENDENT_BEHAVIOR_PROOF_REQUIRED');
    sql.prepare("UPDATE omega_forge_proposals SET metadata_json=? WHERE id='FRG-PRP-PREFLT1'")
      .run(JSON.stringify({ reviewer_agent_id:'AGT-14', review_verdict:'PASS',
        test_proof_summary:'fixture; reviewer_trace=fixture-trace; independent_behavior=PASS; tested_sha=' + sha }));

    const { writeOmegaAuditLog } = await import('../functions/_omega-foundation.js');
    await writeOmegaAuditLog(DB, {actor:'AGT-14',action:'FORGE_CODE_REVIEW',channelId:'tamanina_space',
      correlationId:'FRG-PRP-PREFLT1:'+sha,outcome:'PASS',detail:{ok:true,status:'REVIEWED',trace:'fixture-trace'}});
    // CI=PENDING & CI=RED blocked
    const pend = await processForgeTelegramGateAction(DB, env, { callbackData: `forge:g2:approve:FRG-PRP-PREFLT1:99:${sha.slice(0, 12)}`, chatId: '555000111', callbackQueryId: 'pf-cb-2', liveCiStatus: 'PENDING' });
    assert.equal(pend.code, 'CI_NOT_GREEN_MERGE_BLOCKED');
    const red = await processForgeTelegramGateAction(DB, env, { callbackData: `forge:g2:approve:FRG-PRP-PREFLT1:99:${sha.slice(0, 12)}`, chatId: '555000111', callbackQueryId: 'pf-cb-3', liveCiStatus: 'RED' });
    assert.equal(red.code, 'CI_NOT_GREEN_MERGE_BLOCKED');

    // Duplicate callback idempotency
    const dup = await processForgeTelegramGateAction(DB, env, { callbackData: `forge:g2:approve:FRG-PRP-PREFLT1:99:${sha.slice(0, 12)}`, chatId: '555000111', callbackQueryId: 'pf-cb-3', liveCiStatus: 'GREEN' });
    assert.equal(dup.deduplicated, true);

    // CI=GREEN approved + PAT-403 auto-delegates merge to omega12_auto_builder.yml (merge_mode=true)
    const ok = await processForgeTelegramGateAction(DB, env, { callbackData: `forge:g2:approve:FRG-PRP-PREFLT1:99:${sha.slice(0, 12)}`, chatId: '555000111', callbackQueryId: 'pf-cb-4', liveCiStatus: 'GREEN' });
    assert.equal(ok.verdict, 'APPROVED_MERGE_CANARY');

    let delegatedInputs = null;
    const mergeRes = await mergeForgeApprovedPr(env, {
      prNumber: 99,
      expectedSha: sha,
      proposalId: 'FRG-PRP-PREFLT1',
      fetchImpl: async (url, init) => {
        if (String(url).endsWith('/merge')) return new Response(JSON.stringify({ message: 'Resource not accessible by personal access token' }), { status: 403 });
        delegatedInputs = JSON.parse(String(init?.body || '{}')).inputs;
        return new Response(null, { status: 204 });
      },
    });
    assert.equal(mergeRes.merge_dispatched, true);
    assert.equal(delegatedInputs.merge_mode, 'true');
    assert.equal(delegatedInputs.expected_sha, sha);
  } finally {
    sql.close();
  }
  return 'STALE_SHA + PENDING + RED + dedup + GREEN + PAT403-merge-delegate + OMEGA 12.0 PASS';
});

// 8. D1 landmine & self-healing chaos audit (stale locks >45m, expired COOLDOWNs, active_workday anti-hijack)
await runCheck('PF-07', 'D1 landmine self-healing (stale >45m lock reaper, expired COOLDOWN healer, active_workday anti-hijack)', async () => {
  const { ensureCreatorTables } = await import('../functions/_creator-core.js');
  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  const { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } = await import('../functions/_omega-migrations-bundle.js');
  const { ensureDualIntelligenceTables, healExpiredProviderCooldowns } = await import('../functions/_omega-dual-intelligence.js');
  const { reapStaleIdempotencyLocks } = await import('../functions/_omega-autonomous-institution.js');
  const { EXECUTIVE_TOOL_REGISTRY } = await import('../functions/_omega-executive-tools.js');

  const { sql, DB } = makeMemoryD1();
  try {
    await ensureCreatorTables(DB);
    for (const st of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
      try { sql.exec(st.sql); } catch { /* idempotent */ }
    }
    await ensureOmegaTables(DB);
    await ensureDualIntelligenceTables(DB);

    const nowMs = Date.now();
    const expiredIso = new Date(nowMs - 3600_000).toISOString();
    const futureIso = new Date(nowMs + 3600_000).toISOString();
    sql.prepare(`INSERT OR REPLACE INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, last_error_code, updated_at)
      VALUES ('gemini_public_audience', 'COOLDOWN', ?, 1, 'GEMINI_HTTP_429', ?)`).run(expiredIso, expiredIso);
    sql.prepare(`INSERT OR REPLACE INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, last_error_code, updated_at)
      VALUES ('gemini_model:gemini-3.6-flash', 'COOLDOWN', ?, 1, 'GEMINI_HTTP_503', ?)`).run(futureIso, new Date(nowMs).toISOString());

    const staleLockIso = new Date(nowMs - 120 * 60_000).toISOString();
    const freshLockIso = new Date(nowMs - 5 * 60_000).toISOString();
    sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
      VALUES ('stale-lock-20261211', 'public_workday_script_artifact', 'tamanina_space', 'c1', 'IN_PROGRESS', '{}', ?, ?)`).run(staleLockIso, staleLockIso);
    sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
      VALUES ('fresh-lock-now', 'public_workday_script_artifact', 'tamanina_space', 'c2', 'IN_PROGRESS', '{}', ?, ?)`).run(freshLockIso, freshLockIso);

    // Inject Dec 15 PARTIAL + Dec 16 COMPLETED workdays -> Dec 16 MUST win active_workday!
    sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
      VALUES ('founder-live-workday:tamanina_space:2026-12-15', 'founder_live_workday', 'tamanina_space', 'wd15', 'PARTIAL', '{"workday_id":"WD-15","date":"2026-12-15"}', '2026-12-15T10:00:00Z', '2026-12-16T00:35:00Z')`).run();
    sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
      VALUES ('founder-live-workday:tamanina_space:2026-12-16', 'founder_live_workday', 'tamanina_space', 'wd16', 'COMPLETED', '{"workday_id":"WD-16","date":"2026-12-16"}', '2026-12-16T08:20:00Z', '2026-12-16T08:42:00Z')`).run();

    const reaped = await reapStaleIdempotencyLocks(DB, { thresholdMinutes: 45, nowMs });
    assert.equal(reaped.reaped_count, 1);
    assert.deepEqual(reaped.reaped_keys, ['stale-lock-20261211']);
    assert.equal(sql.prepare(`SELECT status FROM omega_idempotency_keys WHERE idempotency_key='fresh-lock-now'`).get().status, 'IN_PROGRESS');

    const healed = await healExpiredProviderCooldowns(DB);
    assert.equal(healed.healed_count, 1);
    assert.deepEqual(healed.healed_providers, ['gemini_public_audience']);

    const prodSnap = await EXECUTIVE_TOOL_REGISTRY.inspect_production_and_schedule.execute({ db: DB, env: { DB }, channelId: 'tamanina_space' });
    assert.equal(prodSnap.data.active_workday.workday_id, 'WD-16', 'Latest calendar workday MUST NOT be hijacked by old PARTIAL workday');
    assert.equal(prodSnap.data.incomplete_prior_workdays.length, 1);
    const pubRow = prodSnap.data.budget_ledger.provider_health.find((h) => h.provider === 'gemini_public_audience');
    assert.equal(pubRow.status, 'HEALTHY');
    assert.equal(pubRow.cooldown_active, false);
  } finally {
    sql.close();
  }
  return 'stale_lock_reaped=1, expired_cooldown_healed=1, active_workday=WD-16 PASS';
});

// 9. Complexity-based routing & DeepSeek cognitive floor audit
await runCheck('PF-08', 'Complexity-based routing (deepseek_first vs gemini_reserved) & DeepSeek minimum floor', async () => {
  const {
    APPROVED_DEEPSEEK_FLOOR_MODEL,
    COMPLEXITY_ROUTING_TIERS,
    selectComplexityRoutingTier,
  } = await import('../functions/_omega-cognitive-policy.js');
  assert.equal(APPROVED_DEEPSEEK_FLOOR_MODEL, 'deepseek/deepseek-v4.1-flash:free');
  const routine = selectComplexityRoutingTier({ capability: 'telegram_status_query', userText: 'ما حالة الإنتاج؟', isMultimodal: false });
  assert.equal(routine.routing_tier, COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST);
  assert.equal(routine.preferred_order[0], APPROVED_DEEPSEEK_FLOOR_MODEL);
  const vision = selectComplexityRoutingTier({ capability: 'vision_qa_scorecard', isVision: true });
  assert.equal(vision.routing_tier, COMPLEXITY_ROUTING_TIERS.GEMINI_RESERVED);
  assert.equal(vision.allow_deepseek_fallback, false);
  return 'routine=deepseek_first, multimodal=gemini_reserved(no_ds_fallback), floor=deepseek-v4.1-flash:free PASS';
});

// 10. Full 10-Class Edge-Case Regression Guard (EC-01..EC-10)
await runCheck('PF-09', '10-Class Edge-Case & Step 3 Preview Reliability Regression Suite (EC-01..EC-10 + UNAPPROVED PREVIEW dedup/48MB/D1 receipts)', async () => {
  execFileSync('python3', ['-m', 'unittest', 'tests/test_omega12_edge_cases.py', 'tests/test_studio_atomic_claim.py', 'tests/test_preview_delivery.py'], {
    cwd: REPO_ROOT,
    stdio: 'pipe',
    encoding: 'utf8',
  });
  execFileSync(process.execPath, ['--test', 'tests/omega12_edge_cases.test.mjs', 'tests/omega12_preview_delivery.test.mjs', 'tests/omega12_cross_layer_integration.test.mjs'], {
    cwd: REPO_ROOT,
    stdio: 'pipe',
    encoding: 'utf8',
  });
  return 'EC-01..EC-10 + Step 3 Preview + Cross-Layer Integration Python + Node 24 PASS';
});

const failed = checks.filter((c) => c.status !== 'PASS');
const report = {
  ok: failed.length === 0,
  suite: 'OMEGA-12-PREFLIGHT-CONTRACT-CHAOS-AUDIT',
  passed: checks.length - failed.length,
  total: checks.length,
  cost_usd: 0,
  checks,
};
console.log(JSON.stringify(report, null, 2));
if (!report.ok) {
  process.exit(1);
}
