#!/usr/bin/env node
/**
 * OMEGA 12 FORGE — External Immutable Security Boundary CI Guard
 * ==============================================================
 * Enforces `forge/IMMUTABLE_KERNEL.json` OUTSIDE generated code permissions.
 * Auto-rejects (exit code 1) any FORGE-generated PR or diff that touches
 * protected financial, auth, workflow, religious, channel-isolation, kill-switch,
 * or frozen V4/V5 paths.
 *
 * Usage:
 *   node scripts/check_forge_immutable_kernel.mjs --base main --head HEAD --mode forge_pr
 *   node scripts/check_forge_immutable_kernel.mjs --files "forge/video_fx/foo.py,functions/api/tts.js" --mode forge_pr
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const KERNEL_PATH = path.join(REPO_ROOT, 'forge', 'IMMUTABLE_KERNEL.json');

export function loadImmutableKernel(kernelPath = KERNEL_PATH) {
  const raw = fs.readFileSync(kernelPath, 'utf8');
  return JSON.parse(raw);
}

export function normalizeRepoPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

export function evaluateForgeDiffAgainstKernel(changedFiles = [], {
  kernel = loadImmutableKernel(),
  mode = 'forge_pr',
} = {}) {
  const files = [...new Set((changedFiles || []).map(normalizeRepoPath).filter(Boolean))];
  const protectedPrefixes = Array.isArray(kernel?.protected_path_prefixes) ? kernel.protected_path_prefixes : [];
  const allowedPrefixes = Array.isArray(kernel?.allowed_forge_invention_prefixes) ? kernel.allowed_forge_invention_prefixes : [];

  const violations = [];
  const outOfScope = [];

  for (const file of files) {
    const matchedProtected = protectedPrefixes.find((prefix) => {
      const norm = normalizeRepoPath(prefix);
      return norm.endsWith('/') ? file.startsWith(norm) : file === norm;
    });
    if (matchedProtected) {
      violations.push({
        file,
        matched_rule: matchedProtected,
        code: 'FORGE_IMMUTABLE_KERNEL_VIOLATION',
      });
      continue;
    }
    if (mode === 'forge_pr' && allowedPrefixes.length > 0) {
      const allowed = allowedPrefixes.some((prefix) => {
        const norm = normalizeRepoPath(prefix);
        return norm.endsWith('/') ? file.startsWith(norm) : (file === norm || file.startsWith(norm));
      });
      if (!allowed) {
        outOfScope.push({
          file,
          code: 'FORGE_PR_OUTSIDE_ALLOWED_SCOPE',
        });
      }
    }
  }

  const ok = violations.length === 0 && (mode !== 'forge_pr' || outOfScope.length === 0);
  return {
    ok,
    mode,
    kernel_id: kernel?.kernel_id || 'OMEGA-12-IMMUTABLE-KERNEL',
    kernel_version: kernel?.version || 'unknown',
    checked_files_count: files.length,
    violations,
    out_of_scope: outOfScope,
    verdict: ok ? 'KERNEL_BOUNDARY_PASS' : 'FORGE_IMMUTABLE_KERNEL_VIOLATION',
  };
}

function parseCliArgs(argv) {
  const opts = { mode: 'forge_pr', base: '', head: 'HEAD', files: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) { opts.mode = argv[++i]; }
    else if (arg === '--base' && argv[i + 1]) { opts.base = argv[++i]; }
    else if (arg === '--head' && argv[i + 1]) { opts.head = argv[++i]; }
    else if (arg === '--files' && argv[i + 1]) { opts.files = argv[++i]; }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseCliArgs(process.argv.slice(2));
  let files = [];
  if (opts.files) {
    files = opts.files.split(',').map((s) => s.trim()).filter(Boolean);
  } else if (opts.base) {
    const diffOut = execFileSync('git', ['diff', '--name-only', `${opts.base}...${opts.head}`], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    files = diffOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } else {
    const diffOut = execFileSync('git', ['diff', '--name-only'], { cwd: REPO_ROOT, encoding: 'utf8' });
    files = diffOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  const result = evaluateForgeDiffAgainstKernel(files, { mode: opts.mode });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
}
