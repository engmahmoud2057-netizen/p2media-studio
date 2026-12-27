# P2Media R003 — Stage 0 Architecture, Module & Policy Owner Map

- **Authoritative Plan:** `P2Media_Engineering_Master_Plan_R003.md`
- **Audited Reference Commit:** `2dc63c6`
- **Reconciled Base Commit (HEAD on `main`):** `f8a5b1ca048272306d886b4aafb59f945ffdfb86`
- **Isolated Worktree Branch:** `r003/neon-stage0-stage1` (worktree `/Users/mac/Documents/Codex/P2Media-r003-neon`)
- **Deployed Production SHA:** `UNVERIFIED` (read-only/offline Stage 0; no unauthorized live Cloudflare/production queries executed)
- **Permanent Constraints Preserved:** `OMEGA_CONTRACT.md` (OMEGA-INV-01..11), `forge/IMMUTABLE_KERNEL.json` (`OMEGA-12-IMMUTABLE-KERNEL`), Cloudflare Pages 49-var budget (`wrangler.toml`: prod 38/49, preview 37/49), paused channels (`zozo_crew`, `p2tech_yt`), frozen initiatives (`GENESIS`, `CONF-20261215-V4`, `CONF-20261215-V5-CONFIRMATORY`).

---

## 1. Reconciliation of Work Committed Since Audit (`2dc63c6..f8a5b1c`)

The 5-file in-flight work noted in the R003 handoff was already committed and pushed to `origin/main` in two commits before Stage 0 started. All changes are preserved intact:

1. **`8277217`** (`2026-12-27 15:15 +02:00`) — `fix(studio-failover-siblings)` across 5 files (`functions/_omega-autonomous-institution.js`, `functions/_omega-dual-intelligence.js`, `functions/_omega-paid-emergency.js`, `functions/api/episodes.js`, `tests/omega12_zero_downtime_broadcast.test.mjs`):
   - Added `computePaidProbeTimeoutMs()` to reserve `>=24–26s` for Google Gemini Backup behind Paid SandBase across Studio, Council, Workday, and Telegram.
   - Added `reapStaleEmergencyReservations()` (`>5m` `RESERVED` rows -> `RECONCILED_STALE_RESERVED`, still counted against daily cap).
   - Added `studioReleaseThresholdMinutes = 8` on heartbeat `reapStaleIdempotencyLocks()` so dead Worker `studio_workday_release` claims clear in 8m (preserving 25m default elsewhere and 45m on `studio_atomic_claim`).
   - Peeked today's workday early in `runCloudflareHeartbeatSweep()` to defer non-essential pre-release sweeps when a completed workday is waiting for Studio release, and bounded `researchLiveTagsAndHashtags()` with a `3.5s` timeout race.
2. **`f8a5b1c`** (`2026-12-27 15:21 +02:00`) — `fix(gemini-backup-fast-flash)` across 3 files (`functions/_omega-dual-intelligence.js`, `functions/api/episodes.js`, `tests/omega12_zero_downtime_broadcast.test.mjs`):
   - Reordered `callBackupGeminiEmergency()` to lead with `gemini-3.8-flash` when `<40s` Worker headroom remains, added `18s` per-model cap when sibling models remain, and capped Studio transient retry backoff to 12m (`720000ms`).

**Main checkout untracked inventory (preserved untouched):** 24 untracked `OMEGA_*.md` audit/handoff reports (Dec 14–16), `.wrangler/`, and `cron_dispatcher/.wrangler/`. Zero tracked dirty diffs on `main`.

---

## 2. Target Capability Module Map (Modular Monolith + Clean Dependency Direction)

Dependencies MUST point inward (`Entry/IO Adapters -> Application Use Cases -> Pure Domain Rules & Narrow Ports`). New code must obey these boundaries; legacy violations are tracked explicitly in Section 4.

| Capability Module | Owner | Current Runtime Anchors | Public Contract / Ports | Primary D1 Tables | Allowed Dependencies | Verification Suites |
|---|---|---|---|---|---|---|
| **Execution** | Neon | `functions/_omega-foundation.js`, `functions/_omega-public-workday.js`, `functions/_omega-autonomous-institution.js`, `functions/_studio-flight.js`, `functions/_studio-atomic-claim.js`, `cron_dispatcher/src/index.js`, `cron_worker/worker.js` | Run/task/attempt FSM, scoped CAS/lease fence, durable effect intent, heartbeat/scheduler admission | `omega_tasks`, `omega_execution_leases`, `omega_idempotency_keys`, `omega_events`, `omega_control_state`, `omega_activation_state`, `r003_operation_ledger`, `r003_effect_intents` | Access, Provider Access (via port), Business Use Cases (via port) | `tests/omega_phase1_foundation.test.mjs`, `tests/omega12_zero_downtime_broadcast.test.mjs`, `tests/r003_stage1_safety_foundation.test.mjs`, `tests/r003_p0_studio_provider_lease_reproducer.test.mjs` |
| **Access** | Neon | `functions/_dashboard-session.js`, `functions/_middleware.js`, `functions/api/session.js`, auth guards in `functions/_creator-core.js`, `functions/_r003-feature-flags.js` | Verified `[tenantId, businessId]` scope, capability grants, session lifecycle, kill-switch & flag gating | `dashboard_sessions`, `dashboard_login_limits`, `omega_control_state`, `r003_rollout_flags` | Pure crypto/time utilities only | `tests/dashboard_login.test.mjs`, `tests/phase1_protection.test.mjs`, `tests/r003_stage1_safety_foundation.test.mjs` |
| **Provider Access** | Neon | `functions/_studio-transport.js`, `functions/_omega-dual-intelligence.js`, `functions/_omega-paid-emergency.js`, `functions/_omega-cognitive-policy.js`, `functions/_omega-free-providers.js`, `functions/_omega-workers-ai.js`, `functions/_budget-controller.js`, `functions/_gpu-budget-controller.js`, `functions/_resource-manager.js`, `functions/_omega-env-config.js` | Versioned provider catalog, capability eligibility, dispatch permit, budget reservation/settlement, transport receipt | `studio_transport_receipts`, `omega_resource_reservations`, `omega_emergency_spend_ledger`, `omega_provider_health`, `omega_execution_traces`, `creator_budget_daily`, `creator_budget_ledger`, `studio_resources`, `r003_provider_attempts` | Access (scope/kill-switch port), Storage port | `tests/omega12_paid_emergency.test.mjs`, `tests/omega_env_config.test.mjs`, `tests/r003_p0_studio_provider_lease_reproducer.test.mjs`, `scripts/check_cf_env_budget.mjs` |
| **Knowledge** | Neon | `functions/_omega-collective-brain.js`, `functions/_omega-synapse-layer.js`, `functions/_omega-fractal-engine.js`, `functions/_omega-learning-verifier.js`, `functions/_omega-independent-evidence.js`, `functions/_omega-architecture-registry.js`, `intelligence/memory/d1_session_service.py` | Versioned memory/skill CRUD, scoped retrieval, context compiler manifest, verified application events | `creator_agent_memory`, `employee_individual_memory`, `omega_knowledge`, `omega_evidence_ledger`, `omega_synapse_*`, `omega_orphan_refs` | Access, pure schema/ranking rules | `tests/omega_learning_chain_acceptance.test.mjs`, `tests/omega_synapse_signed_transfer.test.mjs`, `tests/omega_unified_evidence.test.mjs` |
| **Business Modules (Media v1)** | Neon | `functions/_r003-handoff-bridge.js`, `functions/api/episodes.js`, `functions/api/meeting.js`, `functions/_studio-remediation.js`, `functions/_studio-reserve.js`, `functions/_studio-proof.js`, `functions/_studio-integrity.js`, `functions/_audience-intelligence.js`, `functions/_omega-behavioral-psychology.js`, `functions/_omega-creative-evolution.js`, `functions/_channel-factory.js`, `studio/*.py`, `forge/**` | Media profile (`media.youtube.v1`), workday-to-studio priority handoff bridge (`exposure_manifest`), script/episode schemas, sharia/YPP/AV quality gates, YouTube connector | `creator_channels`, `creator_meetings`, `creator_episodes`, `creator_production_state`, `studio_rejected_drafts`, `yt_*` | Execution, Access, Provider Access, Knowledge (via public APIs) | `tests/omega12_studio_hardening.test.mjs`, `tests/omega_canonical_council_public.test.mjs`, `tests/r003_handoff_edge_cases.test.mjs`, `tests/test_omega12_forge_python.py`, `scripts/run_omega12_preflight_audit.mjs` |
| **Read API & Public UI** | Neon (API/Contracts) + Astra (Public UI/Visual) | API: `functions/_r003-read-contract.js`, `contracts/r003-read-contract.v2.json`, `functions/api/{channels,company-ops,memory,resources,resource-manager,channel-factory,omega-control,audience-intelligence,health}.js`; UI: `public/{index.html,app.js,styles.css}` | Versioned read snapshots (`r003.read.v2`), V1 compatibility adapters, explicit command gates | Read-only views over authoritative tables (no DDL on GET in V2) | Access, Execution/Business read ports (NO business rules in UI) | `tests/phase2_ui_glass.test.mjs`, `tests/dashboard_login.test.mjs`, `tests/r003_stage1_safety_foundation.test.mjs` |

---

## 3. Authoritative Owner per Critical Concern (R003 §4)

| Concern | Authoritative Owner | Current Reality & Legacy Bypass Exceptions to Retire |
|---|---|---|
| **Scope & Grants** | Access (`_dashboard-session.js`, `_creator-core.js`, future scoped repo wrapper) | **Exceptions (Retire Stage 2/7):** `GET /api/memory` lacks auth check (`functions/api/memory.js:12`); `GET /api/channels`, `/api/company-ops`, `/api/audience-intelligence`, `/api/memory` silently default `channel_id` to `zozo_crew`; `GET /api/channels` falls back to `channels[0]` on unknown scope; `GET /api/resources` returns global `db_queue`; `_omega-foundation.js` `claimIdempotencyKey` lacks `channel_id` scoping (`C22`); `_omega-autonomous-institution.js` `buildRoleSpecificEmployeeContext` trusts `shared_raw` (`C12/C23`). |
| **Provider Routing & Spend** | Provider Access (`_studio-transport.js` + `_omega-dual-intelligence.js` + `_omega-paid-emergency.js` -> unified policy in Stage 2) | **Exceptions (Retire Stage 2):** `studioFallback` strips `fetchImpl.__isStudioFreeTransport` and calls `globalThis.fetch` directly — zero `studio_transport_receipts` for Paid/Backup Gemini; `callEmergencyPaidSandBase` & `callBackupGeminiEmergency` fail-open on D1 error reading `omega_control_state`; Paid timeout resets reservation to `FAILED/$0`; `callEmergencyPaidSandBase` swallows D1 settlement errors; `studioCall` collapses `DUAL_TRACE_PERSISTENCE_REQUIRED` to `PROVIDER_HTTP_503`. |
| **Work State & Leases** | Execution (`_omega-foundation.js` + `_studio-flight.js` + `r003_operation_ledger`) | **Exceptions (Retire Stage 2/4):** Stale Worker A dispatches Paid fallback before checking lease fence; `completeIdempotencyKey` has no `channel_id` or `correlation_id` fence; 131 direct SQL status updates across 30 files bypass `OMEGA_TASK_TRANSITIONS` (`C26`); `reconciliation` treats DB errors as `null` (`C24`). |
| **Artifact Validity** | Business Modules (shared `TaskContract` & artifact validator in Stage 3) | **Exceptions (Retire Stage 3):** Planner allows 320-char task while executor rejects >240 (`C02`); Council 16-word/220-char hard gate rejects whole output (`C01`); backup normalizer clips words (`C03`); JSON context clipping corrupts JSON (`C05`). |
| **Knowledge & Application Counts** | Knowledge (`_omega-learning-verifier.js` + `omega_evidence_ledger`) | **Exceptions (Retire Stage 5):** `recordAgentMemory` clips title@90/lesson@420 with prefix dedup (`C09`); Python memory bridge uses independent 120/140/420 limits (`C10`); legacy counters remain labeled legacy until verified application events land. |
| **Published Effects** | Execution (`r003_effect_intents`) + Media connector (`_studio-atomic-claim.js`) | **Invariant:** Task completion (`run=completed`, `task=completed`) NEVER implies `publish_confirmed`; verified matching scoped publish receipt is mandatory (`G04`). |
| **Platform Settings & Flags** | Access (`_omega-env-config.js`, `_feature-flags.js`, `_r003-feature-flags.js`) | **Invariant:** All R003 backend and UI flags are independent, fail-closed, and `false` by default. `wrangler.toml` stays `<50` estimated total vars (`38/49` prod, `37/49` preview). |
| **UI State & Compatibility** | Astra (`public/*`) + Neon (`contracts/r003-read-contract.v2.json`) | **Exceptions (Retire Stage 7):** `public/app.js:711-734` fires 9 concurrent requests without generation cancellation (`G01`); `renderAll` uses Zozo fallback art for non-Zozo channels; V1 GET routes run `ensure*Tables` DDL on GET. |

---

## 4. Reconciled C01–C40 Backlog Register (Status after Neon Stages 0–6)

| Range / IDs | Priority | Status on `r003/neon-stage0-stage1` | Completed Stage | Notes / Verified Evidence |
|---|---|---|---|---|
| **P0-Studio-Route/Lease** (R003 §4.1, P01–P10) | P0 | **RESOLVED & VERIFIED** | Stage 2 | `functions/_r003-provider-policy.js` + targeted runtime fixes in `_studio-transport.js`, `_studio-flight.js`, `_omega-paid-emergency.js`, `_omega-dual-intelligence.js`. All 6 P0 defects fixed and permanently guarded in `tests/r003_p0_studio_provider_lease_reproducer.test.mjs` (`P01–P10`). |
| **C22, C24, C25, C26, C27, C28** | P0/P1 | **RESOLVED FOR SCOPED R003 KERNEL + HARDENED IN V1** | Stage 2 & 4 | Composite `(tenant_id, business_id)` operation/effect ledger (`0027`, `_r003-workflow-state.js`, `_r003-operation-repo.js`), DB-outage-safe reconciliation (`C24`), fenced `claimIdempotencyKey`/`completeIdempotencyKey` (`C22`), `GET /api/memory` auth, CAS `transitionOmegaTask` (`C26`), verified in `tests/r003_stage4_state_recovery.test.mjs` (`G09`/`G14`). |
| **C01, C02, C03, C04, C05, C06, C07, C08, C21, C39** | P0/P1 | **RESOLVED & VERIFIED** | Stage 3 | `functions/_r003-validation-contracts.js` + wired `TaskContract` (320 chars across planner & executor), soft editorial targets in `parsePublicCouncilDecision` & `normalizeBackupCouncilJson`, non-destructive `sanitizeWorkdayArtifactText`, structure-preserving JSON pruning & shadda-safe provenance filter. Verified in `tests/r003_stage3_validation_contracts.test.mjs` (`G10`). |
| **C09, C10, C11, C12, C13, C14, C15–C19** | P0/P1 | **RESOLVED FOR R003 KNOWLEDGE LAYER + HARDENED IN V1** | Stage 5 | Additive migration `0028`, `functions/_r003-knowledge-repo.js`, `functions/_r003-context-compiler.js`, and non-truncating `recordAgentMemory` (`240/4096` + explicit D1 write error). Verified in `tests/r003_stage5_knowledge_learning_metrics.test.mjs` (`G11`, `G12`). Python memory bridge (`C10`) shares the same versioned schema contract for Stage 7/8 cross-runtime alignment. |
| **C29–C38, C40** | P1/P2 | **RESOLVED FOR GENERIC KERNEL, PROFILES & CRON DISPATCHER** | Stage 6 | `functions/_r003-business-kernel.js` (zero domain literals/imports), `functions/_r003-business-profiles.js` (`media.youtube.v1`, `travel.aviation.v1`, `commerce.store.v1`), and fail-closed >5-business discovery in `cron_dispatcher/src/index.js`. Verified in `tests/r003_stage6_business_profiles_kernel.test.mjs` (`G13`). Legacy reverse imports (`C38`) remain tracked for incremental V1 route retirement in Stage 7. |
| **UI Read Path & V2 Commands** | P1 | **READY FOR ASTRA COORDINATION** | Stage 7 & 8 | Read Contract v2 (`74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051`) ready for Astra review; `public/*` untouched. |

---

## 5. V1 Read API Inventory & Consumer Contract Delta (For Astra)

Every endpoint currently called by `public/app.js:711-734`:

| V1 Endpoint | Auth Today | Mutates on GET? | Silent Scope Default? | V2 Migration Note |
|---|---|---|---|---|
| `GET /api/channels?channel_id=<cid>` | `isAuthorizedRequest` | **Yes** (`ensureCreatorTables`) | **Yes** (`zozo_crew` + `channels[0]` fallback) | V2 returns explicit `403`/`denied` or `404` on unknown/foreign scope; no DDL on GET; separate `active_business` from list. |
| `GET /api/audience-intelligence?channel_id=<cid>` | `isAuthorizedRequest` | **Yes** (`ensureAudienceIntelligenceTables`) | **Yes** (`zozo_crew`) | Lazy-loaded secondary panel in V2; null metrics carry explicit `reason`. |
| `GET /api/company-ops?channel_id=<cid>` | Prod: strict; non-prod: standard | **Yes** (`ensureAutonomousCompanyTables`) | **Yes** (`zozo_crew`) | Lazy-loaded detail panel; scope-checked. |
| `GET /api/memory?channel_id=<cid>` | **NONE (GAP!)** | **Yes** (`ensureCreatorTables`) | **Yes** (`zozo_crew`) | Must require strict authenticated scope in Stage 2/7. |
| `GET /api/resources` | `isAuthorizedRequest` | No | **Global unscoped `db_queue`** | Separate global provider config status from scoped business queue counts. |
| `GET /api/resource-manager` | `isStrictFounderAuthorized` | **Yes** (`ensureResourceManagerTables`) | Global | Preserve masked credentials; no secret echo. |
| `GET /api/channel-factory` | `isStrictFounderAuthorized` | **Yes** (`ensureChannelFactoryTables`) | Global | Generalize under Business onboarding profile in Stage 6/7. |
| `GET /api/omega-control?view=founder_feed` | `isStrictFounderAuthorized` | Calls `ensureOmegaTables` | Optional `channel_id` | Keep strict founder auth; expose structured `availability`, `run`, `task`, `effect`, `receipt`. |
| `GET /api/omega-control?view=evolution_dashboard` | `isStrictFounderAuthorized` | Calls `ensureOmegaTables` | Optional `channel_id` | Preserve `INSUFFICIENT_EVIDENCE` honesty; add explicit `unit`, `window`, `sample_size`. |

---

## 6. Verified Local Engineering Commands

Run with Node 24 (`node:sqlite` required, matching CI `node-version: 24`) and Python 3.11 (matching CI `python-version: '3.11'`):

```bash
# 1. Cloudflare Pages 49-var budget check
node scripts/check_cf_env_budget.mjs

# 2. FORGE IMMUTABLE_KERNEL boundary check
node scripts/check_forge_immutable_kernel.mjs --files "<comma-separated-files>" --mode forge_pr

# 3. OMEGA 12 Pre-Flight Contract & Chaos Audit (9 checks)
node scripts/run_omega12_preflight_audit.mjs

# 4. Stage 1 Safety, Compatibility, Flags, Rollback & Architecture Fitness Suite
node --test tests/r003_stage1_safety_foundation.test.mjs

# 5. Executable P0 Studio Provider Routing & Stale Lease Reproducer
node --test tests/r003_p0_studio_provider_lease_reproducer.test.mjs

# 6. Full Offline Node Regression Suite
node --test --test-concurrency=4 tests/*.test.mjs

# 7. Full Offline Python Regression Suite (requires PIL, cv2, numpy, wasmtime, playwright/chromium)
python3 -m unittest discover -s tests -p 'test_*.py'
```

---

## 7. Repo-Wide Clean Architecture, SOLID & Canonical State Management (`r003/neon-clean-architecture`)

ALL **27** backend monoliths & oversized controllers (`53,551` combined lines) across `functions/` have been decomposed into **100** strict inward-pointing modules (`28` pure zero-I/O `_domain/**` avg `219L`, `26` `_infrastructure/**` avg `501L`, `46` `_application/**` avg `854L`) plus thin backward-compatible facades & HTTP controllers. Enforced mechanically by `tests/r003_clean_architecture_fitness.test.mjs` (`Fitness #1..#6` + `State Management #1..#2`):

| Decomposed Module / HTTP Controller | Before (Lines) | After (Facade / Thin Controller) | Layer Ownership |
|---|---:|---:|---|
| `functions/_omega-dual-intelligence.js` | `6,722` | `122` | `_domain/provider/*` + `_infrastructure/{d1,providers}/*` + `_application/provider/*` |
| `functions/api/episodes.js` | `5,498` | `774` | `_domain/media/*` + `_infrastructure/d1/*` + `_application/media/*` |
| `functions/_omega-autonomous-institution.js` | `4,545` | `55` | `_domain/institution/*` + `_infrastructure/{d1,youtube}/*` + `_application/institution/*` |
| `functions/api/omega-control.js` | `4,039` | `72` | `_application/control/*` (6 cohesive GET/POST routers) |
| `functions/api/telegram.js` | `3,526` | `48` | `_domain/telegram/*` + `_infrastructure/telegram/*` + `_application/telegram/*` |
| `functions/_omega-live-orchestrator.js` | `3,028` | `50` | `_domain/orchestration/*` + `_infrastructure/d1/live-*` + `_application/orchestration/*` |
| `functions/_omega-executive-tools.js` | `2,747` | `23` | `_domain/tools/*` + `_infrastructure/tools/*` + `_application/tools/*` |
| `functions/_omega-public-workday.js` | `2,657` | `44` | `_domain/{security,workday}/*` + `_infrastructure/d1/workday-*` + `_application/workday/*` |
| `functions/_omega-forge-core.js` | `2,240` | `59` | `_domain/forge/*` + `_infrastructure/d1/forge-*` + `_application/forge/*` |
| `functions/_omega-arena-cycle.js` | `1,981` | `40` | `_domain/arena/*` + `_infrastructure/arena/*` + `_application/arena/*` |
| `functions/_creator-core.js` | `1,954` | `56` | `_domain/media/creator-core-policies.js` + `_infrastructure/{d1,providers}/*` |
| `functions/_audience-intelligence.js` | `1,742` | `37` | `_domain/analytics/*` + `_infrastructure/youtube/*` + `_application/analytics/*` |
| `functions/_omega-fractal-engine.js` | `1,552` | `35` | `_domain/learning/fractal-*` + `_infrastructure/d1/fractal-*` + `_application/learning/fractal-*` |
| `functions/_omega-synapse-layer.js` | `1,498` | `42` | `_domain/learning/synapse-*` + `_infrastructure/d1/synapse-*` + `_application/learning/synapse-*` |
| `functions/api/meeting.js` | `1,446` | `124` | `_domain/workday/council-policies.js` + `_application/workday/{council-decision-parser,convene-executive-meeting-use-case}.js` |
| `functions/_omega-collective-brain.js` | `1,381` | `36` | `_domain/knowledge/*` + `_infrastructure/d1/collective-brain-*` + `_application/knowledge/*` |
| `functions/_omega-foundation.js` | `1,266` | `41` | `_domain/governance/*` + `_infrastructure/d1/omega-foundation-*` |
| `functions/_omega-continuous-assurance.js` | `1,224` | `36` | `_domain/assurance/*` + `_application/assurance/*` |
| `functions/_omega-artificial-scientist.js` | `1,182` | `36` | `_domain/science/*` + `_infrastructure/d1/artificial-scientist-*` + `_application/science/*` |
| `functions/_omega-bounded-recursive.js` | `1,136` | `29` | `_domain/learning/bounded-recursive-*` + `_application/learning/bounded-recursive-*` |
| `functions/_omega-telegram-executive.js` | `1,112` | `27` | `_domain/telegram/telegram-executive-*` + `_application/telegram/telegram-executive-*` |
| `functions/_omega-competitor-scout.js` | `1,069` | `24` | `_domain/analytics/competitor-scout-*` + `_application/analytics/competitor-scout-*` |
| `functions/_omega-final-stress-test.js` | `946` | `8` | `_domain/assurance/final-stress-test-*` + `_application/assurance/run-final-stress-test-*` |
| `functions/api/channels.js` | `839` | `365` | `_infrastructure/youtube/channel-stats-sync.js` |
| `functions/_omega-creative-evolution.js` | `813` | `30` | `_domain/creative/*` + `_infrastructure/d1/creative-evolution-*` + `_application/creative/*` |
| `functions/_omega-telegram-studio-control.js` | `801` | `21` | `_domain/telegram/studio-control-*` + `_application/telegram/studio-control-*` |
| `functions/api/resources.js` | `64` | `20` | `_infrastructure/providers/live-capabilities-probe.js` |

### Automated Architecture Fitness Invariants (`tests/r003_clean_architecture_fitness.test.mjs`)
1. **Cloudflare Pages Routing Safety (`Fitness #1`):** ZERO `onRequest*` exports anywhere under `_domain/**`, `_application/**`, `_infrastructure/**`.
2. **Strict DIP Onion Rule (`Fitness #2`):** `_domain/**` (all `28` files) is 100% pure zero-I/O (zero `db.prepare`, zero `fetch`, zero raw SQL, zero imports outside `_domain/**` or pure zero-I/O `_r003-*` domain rules).
3. **Application Boundary (`Fitness #3`):** `_application/**` (all `46` files) NEVER imports upward into `api/*` controllers and NEVER embeds DDL (`CREATE TABLE`).
4. **Static + Dynamic Relative Import Integrity (`Fitness #4`):** Every relative `import` / `import()` across all `100` internal layered modules resolves to an existing file on disk.
5. **Anti-Monolith Ceiling Gate (`Fitness #5`):** Permanent per-file line ceilings across all `27` refactored controllers & facades.
6. **Repo-Wide Zero-God-File Ceiling (`Fitness #6`):** ZERO HTTP controllers in `functions/api/*` and ZERO root modules in `functions/*.js` may exceed `850` lines (with only pure zero-I/O `_r003-handoff-bridge.js` allowed `<=1,000L`).
7. **Canonical State Machines & Scoped D1 CAS (`State Management #1 & #2`):** `episode-state-machine.js` + `episode-state-repository.js` and `workday-state-machine.js` + `workday-state-repository.js` enforce legal transitions, prevent terminal regression, enforce tenant/channel scoping, and explicitly distinguish `NOT_FOUND` vs `CAS_CONFLICT` vs `DB_UNAVAILABLE`.

