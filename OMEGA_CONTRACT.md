# P2Media OMEGA — Permanent Engineering Contract

**Status:** ACTIVE (Binding across ALL OMEGA phases — Phase 1 through final production cutover)  
**Baseline Commit:** `e43fe3cff28422e1b00af81acf1550236464afb1` (`main`)  
**Backup Tag:** `backup/pre-omega-phase1-2026-12-10`  
**Enforcement:** Programmatically enforced by `functions/_omega-foundation.js`, `functions/api/omega-control.js`, `functions/_feature-flags.js`, and `tests/omega_phase1_foundation.test.mjs` — NEVER natural-language instructions alone.

---

## Immutable System Invariants

| ID | Invariant | Automated Enforcement Mechanism |
|---|---|---|
| **OMEGA-INV-01** | **Preserve all 15 existing employees (`AGT-01`..`AGT-15`) and their identities.** | Verified by `assertOmegaContractInvariants()` and `tests/omega_phase1_foundation.test.mjs` against `CREATOR_AGENTS_10` (15 canonical IDs & Arabic/English roles). |
| **OMEGA-INV-02** | **Preserve all channels, activation states, constitutions, characters, voices, memories, analytics, production engines, schedules, OAuth connections, Telegram functionality, and dashboard design.** | Protected channel guards (`PROTECTED_CHANNELS`, `assertZozoProtectionInvariant`), additive-only D1 schema (`omega_*` tables strictly separated from `creator_*` tables), and baseline parity test suite (`90/90` existing Node + `9/9` Python tests). |
| **OMEGA-INV-03** | **Additional out-of-pocket spending: `\$0.00`.** | Hard `$0.00` ceiling in `OMEGA_BUDGET_POLICY` (`additional_spend_usd_max: 0`, `billing_activation_allowed: false`); any positive cost mutation throws `OMEGA_CONTRACT_VIOLATION`. |
| **OMEGA-INV-04** | **No unauthorized external actions.** | Strict fail-closed authentication (`isStrictFounderAuthorized`) on `/api/omega-control`; fencing-token lease check (`assertOmegaLeaseActive`) required before any external experimental action. |
| **OMEGA-INV-05** | **No destructive migrations.** | Additive-only SQL migrations (`migrations/0010_omega_phase1_foundation.sql` uses exclusively `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS` on `omega_*` namespace; zero `DROP`, `TRUNCATE`, or `ALTER TABLE ... DROP` on existing `creator_*` tables). |
| **OMEGA-INV-06** | **No uncontrolled recursive execution.** | Bounded task depth (`MAX_TASK_DEPTH = 3`), bounded task retry limit (`MAX_TASK_RETRIES = 2`), strict state-machine transition table (`OMEGA_TASK_TRANSITIONS`), and hard execution budgets. |
| **OMEGA-INV-07** | **No autonomous production code modification.** | `autonomous_code_modification_allowed: false` in `OMEGA_CONTRACT_POLICY`; OMEGA agents may only propose strategies/experiments into D1 registries, NEVER edit/deploy source code. |
| **OMEGA-INV-08** | **No fabricated results.** | Every strategy/experiment decision requires recorded entries in `omega_evidence_ledger` with verifiable provenance (`source_type`, `evidence_hash`, `measured_at`). Missing data stays `null`, never proxied or invented. |
| **OMEGA-INV-09** | **Production always takes priority.** | Production endpoints & schedules run untouched when OMEGA is disabled or killed; experimental quota reservations fail-closed whenever `verified_spare_quota` is false or below safety reserve (`reserve_for_production_calls`). |
| **OMEGA-INV-10** | **Experimental features remain disabled by default.** | Every `OMEGA_*` flag in `OMEGA_DEFAULT_FEATURE_FLAGS` defaults strictly to `false` (fail-closed). Unknown flags always return `false`. |
| **OMEGA-INV-11** | **No live activation without explicit Founder authorization.** | Global master switch `OMEGA_ENABLED = false` by default + authenticated Emergency Kill Switch (`POST /api/omega-control` `action: "emergency_kill_switch"`) immediately overrides all flags and revokes all active leases. |

---

## Experimental Budget Ceiling (Phase 1 Hard Limits)

- **Per-Channel Ceiling:** Maximum **`5` additional LLM calls per active channel per UTC/Cairo day** (`OMEGA_MAX_LLM_CALLS_PER_CHANNEL_DAY = 5`).
- **Global Ceiling:** Shared global daily ceiling enforced separately (`OMEGA_MAX_GLOBAL_LLM_CALLS_DAY = 10` across all active channels combined; configurable downward only, never above verified spare quota).
- **Comprehensive Accounting:** EVERY experimental call counts against BOTH per-channel and global ceilings — including:
  - `primary_llm`
  - `retry`
  - `evaluator`
  - `tool_mediated`
  - `optimizer`
- **Spare Quota Gate:** **ZERO optional research** is permitted unless `verified_spare_quota === true` AND `remaining_free_quota >= required_production_reserve + requested_units`.
- **Zero GPU for Intelligence Research:** `OMEGA_RESEARCH_GPU_SECONDS_MAX = 0` — any attempt to reserve GPU seconds for intelligence/research tasks is rejected with `OMEGA_GPU_FORBIDDEN_FOR_RESEARCH`.
- **Zero Billing Activation & Zero Quota Circumvention:** Strictly prohibits enabling paid billing, rotating accounts/keys to bypass provider rate limits, or splitting calls across fake channel IDs.

---

## Rollback Guarantee

Rolling back OMEGA Phase 1 MUST NEVER lose or mutate any production data created BEFORE or AFTER OMEGA installation:
1. All OMEGA tables live exclusively in the isolated `omega_*` namespace with ZERO foreign-key cascades touching `creator_*` tables.
2. Dropping `omega_*` tables (or reverting branch `feat/omega-phase1-foundation` to tag `backup/pre-omega-phase1-2026-12-10`) leaves 100% of `creator_channels`, `creator_meetings`, `creator_episodes`, `creator_memories`, `creator_telegram_chat`, `studio_resources`, and newer production rows completely intact.
