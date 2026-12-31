# P2Media Engineering Constitution & Agent Rules (`AGENTS.md`)

This repository is an autonomous, multi-business AI media & operations company built on **Clean Architecture**, **SOLID principles**, **Zero-Regression Safety**, and **Employee Creative Sovereignty**.
Every AI coding agent (Neon, Astra, Codex, Antigravity, Claude, Cursor) and every human engineer MUST obey these laws before reading, editing, testing, or deploying any code.

---

## 1. Before Changing Any Code

- Verify actual branch, `HEAD`, dirty files, and local instructions. Never overwrite uncommitted work, force-reset, or mutate production/remote D1 without explicit Founder authorization.
- Read the module map (`docs/r003/MODULE_OWNER_MAP.md`), the relevant contract (`contracts/r003-read-contract.v2.json`), and impacted tests first. Follow imports/callers only as needed to save tokens and context.
- One concrete objective per change. Reproduce the defect first, identify the single authoritative owner of the invariant, and ship the smallest clean fix. Never duplicate logic or invent parallel engines/frameworks without demonstrated need.
- **Role Ownership:** Astra owns `public/` UI and browser/visual/a11y tests; Neon owns backend (`functions/`, `studio/`, `migrations/`, `cron_dispatcher/`) and shared contracts (with Astra contract review). Never silently modify the other agent's isolated worktree.

---

## 2. Clean Architecture & SOLID Laws (Enforced by `Fitness #1..#7`)

- **Modular Monolith with Strict Inward Dependencies (Onion Rule):**
  - `functions/_domain/**`: **100% pure zero-I/O** rules, state machines, policies, and contracts. NEVER import DB, `fetch`, `api/*`, `_application/*`, or `_infrastructure/*`.
  - `functions/_application/**`: orchestration use cases depending on `_domain/**` and narrow ports. NEVER export `onRequest*` HTTP handlers, NEVER import `functions/api/*`, and NEVER execute inline `CREATE TABLE` DDL.
  - `functions/_infrastructure/**`: D1 repositories, provider gateways, YouTube/Telegram adapters. NEVER export `onRequest*`.
  - `functions/api/*` & root facades: thin controllers/facades ONLY (strict `<= 850` line ceiling; zero new God Files).
- **Zero Circular Imports & Zero Broken Relative Imports:** Verified permanently by `PF-02` and `Fitness #4`.
- **One Authoritative Owner:** One owner per policy, state machine, schema, provider budget, and external effect. No alternate writers, copied rules, or silent bypasses.

---

## 3. Employee Creative Sovereignty Law (The "Yara Principle") — NON-NEGOTIABLE

P2Media's 16 autonomous employees (Kareem `AGT-01`, Marwan `AGT-02`, Salma `AGT-03`, Nour `AGT-04`, Yara `AGT-05`, Fares `AGT-06`, Hajar `AGT-07`, Adam `AGT-08`, Jana `AGT-09`, Tarek `AGT-10`, Layla `AGT-11`, etc.) are **genuine autonomous specialists**, NOT puppets wrapped in hidden templates.

- **NEVER silently strip, truncate, or overwrite employee decisions:**
  - NEVER truncate workday deliverables (`slice(0, 6)` or `slice(0, 320)` before decisions) or drop post-deliberation overrides (e.g. Salma `#2`, Kareem `#9`, Yara `#13`, Layla `#14`). Use `_r003-handoff-bridge.js` (`compileWorkdayStudioHandoff`) and preserve auditable exposure manifests.
  - NEVER impose artificial editorial ceilings (no forced 5-scene cut, no forced 85-word `long -> short` downgrade, no forced 58s scene cap, no hardcoded topic/hook strings).
  - NEVER hardcode a fixed narrator voice (e.g. overriding all voices to `"Charon"`). Employees own voice selection across all 30 official Gemini TTS voices, emotional acting direction (`voice_acting_style_en`), and episode dialect (`egyptian`, `fusha`, `gulf`, `levantine`, `english`) — with pronunciation anchoring matched ONLY to the chosen channel/episode dialect to prevent unwanted drift.
  - **NEVER silently replace an employee's creative prompt (like Yara's `thumbnail_flux_prompt_en`) with a small set of hidden hardcoded templates behind their back:**
    1. Always communicate real technical/policy tool boundaries transparently to the employee (e.g. FLUX/Wan2.2 = architecture, nature, light & symbolic compositions without AI living beings; real-camera stock for modest human moments; Quran = verified human reciter from `api.alquran.cloud` only; Shorts `<= 180.0s` with `requires_format_review` hold).
    2. At any external safety boundary, **preserve the employee's exact creative intent first** (e.g. reroute to licensed real-camera stock matching their exact subject) and record an auditable route event (`visual_routes`) — keep symbolic fallback strictly as a last-resort safety net when stock lookup fails.
- **Data-Driven Guidance Only:** Channel identity is a *values compass, not an idea cage*. Only real measured audience outcomes (Salma `AGT-03`, Marwan `AGT-02`, verified `0028` learning events) steer creative evolution — never hardcoded taste opinions from engineers.

---

## 3.5 Context Engineering, Typed Agent Contracts & Anti-Truncation Laws (`.cursor/rules/04-context-engineering-and-agent-contracts.mdc`)

- **Always Prefer Modern Context Engineering Over Blind `.slice(0, N)`:** Never slice serialized JSON (`JSON.stringify(...).slice(...)`), merge two slots' directives into one flat string, or cut agent memory/critique mid-sentence. Hard length caps apply ONLY at external transport/API ceilings (Telegram, FLUX, DB error previews); inside agent prompts, use **item-level budgeted selection** (top-K whole items by relevance + recency) or structured compaction.
- **Typed Per-Slot Blackboard + Scoped Projection:** Persist multi-slot deliberation and checkpoints (`primary`, `secondary`, `claimed_world`, `style_lock`, `banned_motifs[]`) in typed per-slot JSON state and project ONLY the relevant slot slice to each downstream agent.
- **Free Thinking + Constrained Structured Output (`responseSchema`):** Keep reasoning/creativity unboxed in the thinking channel, and enforce structured agent-to-agent handoffs via native `responseSchema` / `json_schema` (with graceful fallback to `responseMimeType: 'application/json'` + validator).
- **Neural Semantic Memory & Dedup (`$0.00`):** Upgrade semantic matching beyond `char_ngram_v1` using multilingual neural embeddings (`env.AI` `@cf/baai/bge-m3`, backup `gemini-embedding-001`, offline deterministic fallback `char_ngram_v1`) to catch paraphrased duplicates and scale retrieval cleanly across 500+ episodes.
- **Artifact-by-Reference & Prompt Cache Hygiene:** Pass compact typed pointers (`id`, `key_facts[]`, `banned_motifs[]`) instead of raw bulky dumps, and keep **static prefixes first / dynamic run state last** to preserve prefix caching and avoid Context Rot.

---

## 4. Safety, Isolation, State Integrity & Zero-Spend Laws

- **Hard Red Lines (Immutable):**
  - Quran recitations MUST use official `api.alquran.cloud` Uthmani text + verified human reciters ONLY (`POLICY_QURAN_TTS_FORBIDDEN`). Never synthesize Quran via TTS.
  - Shorts prayer upon the Prophet ﷺ (`اللهم صلِّ وسلِّم على نبينا محمد.`) via `functions/_short-closing.js` before review: honors organic employee weaving anywhere in non-recitation scenes without duplicating, or appends the closing prayer as a safety net without touching recitation scenes.
  - `studio/religious_content_guard.py`, `functions/api/tts.js` Quran guard, and `IMMUTABLE_KERNEL` protections must never be weakened.
- **Bounded Autonomous Hold-Remediation (Never Bypass Holds, Never Stall Production):**
  - A rejected/held revision (`R1`) by Layla (`#14`) or Hajar (`AGT-07`) MUST remain permanently HELD (`0` writer/render/upload for `R1`).
  - Autonomous recovery MUST launch a NEW distinct scoped revision (`R1-rem-1`, max 2 rounds, zero-progress stop guard, CAS lock) carrying verbatim rejection reasons and requiring fresh structured approval.
  - Any material change after Hajar (`AGT-07`) approval MUST revoke prior approval (`reviewed_episode_sha256` mismatch -> fail-closed).
- **Scoped Authority, CAS & Receipts:**
  - Derive authorized `(tenant_id, business_id)` server-side on every read, write, memory, cache, and command. Untrusted text never grants authority.
  - Use compare-and-set (`CAS`) leases, idempotency keys, and `OUTCOME_UNVERIFIED` reconciliation before retrying any irreversible external effect.
  - Never display `published` / `confirmed` in UI without a matching verified server/external receipt; drop stale `A -> B -> A` responses; preserve `null` vs `0` honestly.
- **Budget & Provider Governance:**
  - Respect free-only defaults (`$0.00`), D1 spend caps, 45-second Studio failover window, and Cloudflare's `49-var` environment budget (`scripts/check_cf_env_budget.mjs`). Never trigger unauthorized paid routes.

---

## 5. Verification, Migrations & Delivery Rules

- Write a reproducer test first (fails before fix, passes after). Never disable, weaken, or skip existing tests to claim green.
- Never hit live production, remote D1, paid providers, or live YouTube uploads from tests. Use isolated SQLite D1 harnesses and fake network transports (`$0.00`).
- All D1 schema migrations MUST be strictly additive (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`). Never drop `0027`, `0028`, receipts, or learning history during rollback.
- Run ALL required gates on the exact candidate SHA before merging to `main`:
  1. `node scripts/check_cf_env_budget.mjs`
  2. `node scripts/run_omega12_preflight_audit.mjs` (`PF-01..PF-09`)
  3. `node --test --test-concurrency=4 tests/*.test.mjs` (including `r003_clean_architecture_fitness.test.mjs`)
  4. `python3 -m unittest discover -s tests -p 'test_*.py'` (including Linux CI `ubuntu-latest` for Playwright/Chromium, OpenCV/Pillow/ffmpeg, and Wasmtime)
- Always report exact base/candidate SHA, contract SHA-256, what passed vs what was blocked locally, cost (`$0.00`), residual risks, and verified rollback instructions.
