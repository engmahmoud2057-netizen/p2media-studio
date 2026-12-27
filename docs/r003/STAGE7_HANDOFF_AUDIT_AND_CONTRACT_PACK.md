# P2Media R003 — Stage 7 Production Handoff Audit & Astra Contract Package

## 1. Verified Baseline & Integration Coordinates

| Item | Verified Value |
|---|---|
| **Original Main Checkout (untouched)** | `/Users/mac/Documents/Codex/P2Media` (`main` = `dad65aa966dc19066776e6395e4a7b4e03dc3d12`, `origin/main` = `dad65aa966dc19066776e6395e4a7b4e03dc3d12`) |
| **Original Neon Worktree (untouched)** | `/Users/mac/Documents/Codex/P2Media-r003-neon` (`r003/neon-stage0-stage1` = `a2db450de3a521b620640fee8bfc0d75963d1e71`; prior candidate `86f3a48b23cee660056c4bee1775a823bc4bce1e` preserved as `a2db450~1`) |
| **Isolated Stage 7 Integration Worktree** | `/Users/mac/Documents/Codex/P2Media-r003-stage7` |
| **Integration Branch** | `r003/neon-stage7-integration` |
| **Integration Base (with `dad65aa` 45s window merged)** | `ddc5f93685b48d94110e773f3a37e3652056c3e8` |
| **Exact Merge-Base with `main`** | `dad65aa966dc19066776e6395e4a7b4e03dc3d12` (preserves 45s Studio Paid `thinking=none` + `singleAttempt` + `gemini-3.8-flash` 45s window AND R003 lease fence & fail-closed guards) |
| **Deployed Production SHA** | `UNVERIFIED` (offline integration only; must be verified via authorized read prior to rollout) |
| **Read Contract File** | `contracts/r003-read-contract.v2.json` (`p2media.r003.read_api`, `2.0.0-draft.1`) |
| **Contract Raw File Digest (`SHA-256`)** | `3a950bc29c2f7f9df9d40aad138c1be957f7c8af4db260eac6e3533e7fdaaa66` |
| **Contract Canonical Sorted-JSON Digest (`SHA-256`)** | `74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051` |
| **Semantic Contract Delta vs Reported Baseline** | **NONE** — `contracts/r003-read-contract.v2.json` bytes are byte-for-byte identical to candidate `86f3a48`. Both raw-file and canonical-JSON SHA-256 digests are published above to remove ambiguity for Astra. |
| **Sanitized Astra Fixtures** | `contracts/fixtures/r003-astra-read-v2-sanitized.json` (10 states: `complete`, `partial`, `stale`, `denied`, `missing_scope`, `mismatch`, `hold`, `newer_approved_revision`, `unknown_effect`, `confirmed_result`) |
| **All R003 Feature Flags Default** | `false` (strictly off by default; zero new top-level `wrangler.toml` vars: `prod=38/49`, `preview=37/49`) |

---

## 2. Real Caller Entrypoints Verified Across Modes

| Trigger Mode | Real Entrypoint | Downstream Chain |
|---|---|---|
| **Scheduled Cron (Heartbeat `*/15` & Daily Slots)** | `cron_dispatcher/src/index.js` -> `POST /api/cron-dispatch` (`functions/api/cron-dispatch.js`) & `POST /api/company-ops` (`functions/api/company-ops.js`) | `runCloudflareHeartbeatSweep()` (`functions/_omega-autonomous-institution.js:4108`) -> `advancePublicWorkday()` (`functions/_omega-public-workday.js`) -> `releaseEpisodesFromCompletedWorkday()` (`functions/api/episodes.js:2872`) -> `remediateBlockedEpisodes()` |
| **Manual / Founder Trigger** | `POST /api/episodes` (`functions/api/episodes.js:4298-4306`), `POST /api/meeting` (`functions/api/meeting.js`), Telegram executive tool (`functions/_omega-executive-tools.js:855,895`) | `releaseEpisodesFromCompletedWorkday()` or explicit `generateEpisodeWithAgents()` |
| **Retry / Revision Loop** | `releaseEpisodesFromCompletedWorkday()` internal `queue.push(slot)` & subsequent heartbeat reclaim via `eligibleStudioRevision()` (`functions/_studio-remediation.js:84`) | Reclaims `RETRYABLE_TIMEOUT`, `RETRYABLE_ERROR`, `FAILED_RETRYABLE`, `ABANDONED_STALE_LOCK`, `COMPLETED_REJECTED` (when `revisionCode` allows, bounded by `MAX_REVISIONS=3` or `PERSISTENT_TRANSIENT_MAX_ATTEMPTS=24`) |
| **Recovery / Reconciliation** | `recoverAutonomousDailyProductionLifecycle()` (`_omega-autonomous-institution.js`), `claimStudioEpisode()` (`_studio-atomic-claim.js:34`), `reconcileStudioYouTubePublications()` (`_studio-atomic-claim.js:306`) | Verifies GitHub Actions run failure before evicting pre-upload claim; reads public YouTube Data API v3 before confirming `published_youtube_verified` |
| **Dashboard Read API (V1 + Gated V2)** | V1: `GET /api/{channels,company-ops,audience-intelligence,memory,resources,resource-manager,channel-factory,omega-control}`; V2 (flag-gated): `GET /api/r003-read` (`functions/api/r003-read.js`) | V1 preserved when `R003_READ_CONTRACT_V2=false`; V2 enforces strict server-derived `[tenant, business]` scope, zero DDL on GET, explicit availability/run/task/effect/receipt |

---

## 3. Production Pipeline Edge-by-Edge Handoff Audit Table

| Edge | Producer | Consumer | Scope & Revision Binding | Required Fields | Lossy Transforms & Classification | Fallback Behavior | Rejection / Hold Handling | Idempotency Key | Audit Evidence | Real-Caller Test |
|---|---|---|---|---|---|---|---|---|---|---|
| **E1: Council -> Plan** | `functions/api/meeting.js` (`POST /api/meeting`) | `creator_meetings` (`decision_json`), `advancePublicWorkday()` | `(channel_id, meeting_date, id=CMTG-PUB:<ch>:<date>)` | `today_primary_slot`, `today_secondary_slot`, `sovereign_episode_count`, `provenance.response_id`, `model_generated` | `validateCouncilField` (Stage 3 soft editorial target; no 15-word clipping); trend preview `slice(0, 320)` (**prompt selection**, non-authoritative) | Paid/Backup Gemini only via `_omega-dual-intelligence.js`; zero curated repeat fallback on 503 | 14d/30d repetition gate blocks repeated verse/topic; missing `surah_ayah_ref` fails closed | `CMTG-PUB:<ch>:<date>` / `CMTG-TG:<ch>:<date>` | `creator_meetings`, `omega_execution_traces`, `studio_transport_receipts` | `tests/omega_canonical_council_public.test.mjs`, `tests/r003_stage3_validation_contracts.test.mjs` |
| **E2: Plan -> Workday Tasks `1..N`** | `functions/_omega-public-workday.js` (`advancePublicWorkday`) | `omega_tasks` (`COUNCIL_ASSIGNMENT`) + `omega_idempotency_keys` (`founder_live_workday`) | `(channel_id, correlation_id, workday_id, lease_id, lease_epoch, ordinal)` | `owner_role_id`, `task_ar` (`<=320` **task-definition storage contract**, separate from result length `<=16384`), `depends_on`, `artifact.text_ar`, `artifact.receipt` | `sanitizeWorkdayArtifactText` (`<=16384` **storage constraint**); `workdayPeerContext` (`28,000` char **prompt selection** budget — hardened via `compactWorkdayPeerIfCritical` so critical warnings/decisions compact boilerplate rather than `OMITTED_CONTEXT_LIMIT`) | Deferred retry (`busy_round < 5`) with bounded `retryCheckpoint`; transient circuit breaker | Invalid draft quarantined in `studio_rejected_drafts`; stale `lease_id` fenced by SQL CAS | `founder-live-workday:<ch>:<date>` + `omega_tasks.id` | `omega_tasks.checkpoint_json`, `sha256`, `omega_execution_traces` | `tests/omega12_production_unblocker.test.mjs`, `tests/r003_handoff_edge_cases.test.mjs` |
| **E3: Tasks `1..N` -> Slot Selection & Verdict** | `omega_tasks` (`LIMIT 64`) + `wdJson.history` | `planVerdicts()` (`_studio-remediation.js`), `evaluateAutonomousWorkdayReleaseDecision()` (`_omega-autonomous-institution.js`), `releasePolicy()` (`_studio-reserve.js`) | `(channel_id, workday_id, slot, ordinal, revision)` | `owner_role_id` (`AGT-01/07/11`), `artifact.text_ar`, `slot_decisions`, `ordinal`, `review` flag, structured `resolves_revision` / `resolves_ordinal` | **ZERO lossy slicing before verdict** (full `text_ar` parsed); `reason_ar.slice(0, 220)` only on **display summary** | **Fail-closed:** D1 read failure returns `STUDIO_DECISION_READ_FAILED`; malformed/unknown/contradictory/stale approval treated as `REVIEW_REQUIRED` (never bare keyword approval) | `HOLD_DAY` holds day; scoped `HARD_HOLD` / `REJECT / HOLD` holds ONLY that slot with visible `reason_ar`, `decided_by`, `blocking_ordinal`, while eligible sibling slot proceeds | `natural-workday-sovereign:<ch>:<date>:<wdId>` | `omega_dynamic_publish_decisions`, `omega_employee_decisions`, `released[]` hold metadata | `tests/r003_stage7_handoff_e2e.test.mjs`, `tests/r003_handoff_edge_cases.test.mjs`, `tests/omega12_zero_downtime_broadcast.test.mjs` |
| **E4: Slot Verdict + Workday -> Writer (`AGT-04`)** | `releaseEpisodesFromCompletedWorkday()` (`functions/api/episodes.js`) | `compileWorkdayStudioHandoff()` (`_r003-handoff-bridge.js`) -> `compileScopedPromptContext` (`_r003-context-compiler.js`) -> `callGeminiCreator` -> Fake/Live Transport | `(tenant='p2media', business=channel_id, workday_id, slot, revision)` | `effTopic` (workday `#9` override/rejection beats stale morning slot), `specialist_brief_ar`, `exposure_manifest`, `salmaBriefAr`, `memBriefAr` | **Previously LOSSY BUG (`completedTasks.slice(0,6)` + `.slice(0,320)`): RETIRED.** Now priority-budgeted: binding instructions/warnings NEVER silently dropped; if binding instructions alone exceed provider limit (`maxBindingChars`), operation **HOLDS visibly** (`BINDING_CONTEXT_EXCEEDS_PROVIDER_LIMIT`) with remediation! | Shared provider route policy (`_r003-provider-policy.js` + `_omega-dual-intelligence.js`): Free 503 -> Capped Paid (45s window, `thinking=none`, `singleAttempt`, pre-dispatch lease fence) -> `$0` Gemini Backup (`gemini-3.8-flash` 45s window) -> exhausted | Held/blocked slot makes **0 writer calls**, **0 fallback calls**; `REJECT_IDEA` triggers bounded replacement pass; stale morning `approved_title_ar` cleared on workday override | `studio-workday-release:<ch>:<date>:<slot>` | `workday_provenance.handoff_exposure_manifest`, `studio_transport_receipts`, `omega_execution_traces` | `tests/r003_stage7_handoff_e2e.test.mjs` (Pairs 1 & 2 + Negative Control), `tests/r003_stage7_review_render_receipt.test.mjs` |
| **E5: Writer Output -> Post-Draft Reviewer (`AGT-07` Hajar)** | `releaseEpisodesFromCompletedWorkday()` (`finalEpData`, `slotReviewNotes`) | `reviewStudioDraft()` (`functions/api/episodes.js:1119`) | `(channel_id, releaseKey, corr, episode_sha256)` | `finalEpData` JSON, `slotReviewNotes` (`literalReviews` + `#2/#5/#9/#14` handoff directives), `episode_sha256` digest | Notes bounded safely `<35,000` chars (**provider transport limit**; never silently skips `reviewPrompt.length <= 36000`); `draftTextAr.slice(0,6000)` only in first-draft telemetry | `REVIEW_DEFERRED` if `<45s` remaining (`resumeCount < 2`); `savedStep.review` reused **ONLY when `reviewed_episode_sha256 === currentEpisodeSha256`** (revoked immediately on any material change!) | Adverse `AGT-07` verdict (`REJECT`/`REVISE`/`HOLD_FOR_PRODUCTION_RELEASE`/`REJECT / HOLD`) prevents `creator_episodes` commit, render, and publish | `studio-workday-release:<ch>:<date>:<slot>` (`savedStep.review` bound to `episode_sha256`) | `workday_provenance.agt07_review`, `omega_idempotency_keys` checkpoint | `tests/r003_stage7_review_render_receipt.test.mjs` |
| **E6: Approved Script -> Render Admission (`creator_episodes` -> Studio)** | `releaseEpisodesFromCompletedWorkday()` -> `creator_episodes` | `checkBeforeStudio()` (`_studio-reserve.js`), `claimStudioEpisode()` (`_studio-atomic-claim.js`) | `(channel_id, episode_id, script_sha256, run_id, run_attempt, deploy_sha, kill_epoch)` | `publish_status IN eligible`, `agt07_review.decision === 'APPROVE'`, `scenes.length >= 2`, `script_json` exact match | None (exact `script_json` + SHA-256 hash match) | Pre-upload failure evicted ONLY with verified GitHub Actions `completed + failure/cancelled` proof; lease expiry alone NEVER evicts `UPLOAD_ARMED` | Missing `AGT-07` approval, `HARD_HOLD`, kill switch, paused channel, or mismatched `script_sha256` fails closed (`STUDIO_EPISODE_NOT_ADMISSIBLE` / `AGT07_HOLD`) | `studio-active:<ch>:<episodeId>` | `omega_idempotency_keys` (`studio_atomic_claim`), `script_sha256`, `kill_epoch` | `tests/r003_stage7_review_render_receipt.test.mjs`, `tests/omega12_production_unblocker.test.mjs` |
| **E7: Render -> Publication Arm & External Receipt Reconciliation** | `authorizeStudioUpload()`, `completeStudioReceipt()`, `reconcileStudioYouTubePublications()` (`_studio-atomic-claim.js`) + `r003_effect_intents` (`_r003-operation-repo.js`) | YouTube upload bridge + `creator_episodes` + `creator_production_state` | `(tenant_id, channel_id, episode_id, claim_id, script_sha256, run_id, run_attempt, kill_epoch)` | `status === 'UPLOAD_ARMED'` before external ID settlement; exact 11-char YouTube ID & matching URL; YouTube Data API v3 `youtube_channel_id` ownership readback | None | Post-dispatch crash stays `UPLOAD_ARMED` / `DISPATCHED_UNKNOWN` (`OUTCOME_UNVERIFIED`); lease expiry alone NEVER authorizes repeat upload | Wrong-tenant receipt, wrong-`script_sha256` prior-revision receipt, un-armed claim, or mismatched `youtube_channel_id` rejected (`STUDIO_RECEIPT_RECONCILIATION_REQUIRED`) | `studio-active:<ch>:<episodeId>` + `r003_effect_intents.effect_key` | `creator_production_state.checkpoints_json.publication_readback`, `omega_idempotency_keys`, `r003_effect_intents` | `tests/r003_stage7_review_render_receipt.test.mjs`, `tests/r003_stage4_state_recovery.test.mjs` |
| **E8: Dashboard Read API (V1 + Gated V2)** | `functions/api/{channels,company-ops,memory,resources,omega-control,audience-intelligence}.js` & `functions/api/r003-read.js` | Dashboard UI (`public/app.js` / Astra V2 shell) | V2: server-derived `[tenant, business]` + `request_generation` + `contract_digest` | `availability`, `as_of`, `time_zone`, `snapshot.{scope,profile,paused,run,task,effect,receipt,metric,capabilities}`, `command_preconditions` | V1 pagination limits (`LIMIT 10..50`, **pagination**); zero DDL on GET in V2 | `R003_READ_CONTRACT_V2=false` keeps V1 intact and returns `404 R003_READ_V2_DISABLED` on `/api/r003-read`; V2 UI falls back to V1 read-only | Unauthenticated -> `401`; cross-tenant/foreign -> `403 denied`; missing scope -> `400 missing_scope`; unknown business -> `404` | Read-only (`request_generation` monotonic token); commands require explicit `idempotency_key` + matching `revision` | `validateReadEnvelope`, `exposure_manifest`, `r003_operation_ledger` | `tests/r003_stage7_read_api_and_rollback.test.mjs`, `tests/r003_stage1_safety_foundation.test.mjs` |

---

## 4. Direct Audit of `_r003-context-compiler.js` & `_r003-validation-contracts.js` Wiring

| Module | Real Runtime Callers (Synchronized Stage 7 Tree) | Status |
|---|---|---|
| `functions/_r003-validation-contracts.js` | `functions/_omega-public-workday.js` (`WORKDAY_TASK_CONTRACT`, `sanitizeArtifactR003`), `functions/_omega-dual-intelligence.js` (`WORKDAY_TASK_CONTRACT`, `validateCouncilField`), `functions/api/meeting.js` (`validateCouncilField`) | **WIRED IN PRODUCTION PATHS** |
| `functions/_r003-context-compiler.js` | `functions/_r003-handoff-bridge.js` (`compileScopedPromptContext` / `tokenizeArabicAndLatin` invoked when compiling scoped memory & workday handoff context for `releaseEpisodesFromCompletedWorkday`), `tests/r003_stage5_knowledge_learning_metrics.test.mjs`, `tests/r003_stage7_handoff_e2e.test.mjs` | **WIRED IN STAGE 7** (was previously unit-test-only before Stage 7; now actively invoked by the real workday-to-writer handoff seam!) |
| `functions/_r003-handoff-bridge.js` | `functions/api/episodes.js`, `functions/_studio-remediation.js`, `functions/_omega-autonomous-institution.js`, `functions/_omega-public-workday.js` | **WIRED ACROSS SEAMS 1–3** |

---

## 5. Audit of Direct V1 Changes Outside Feature Flags (Honest Disclosure)

Per R003 Stage 7 exit criteria, every direct change to V1 runtime code (active even when `R003_*` flags are `false`) is audited explicitly:

1. **Stage 2 P0 Safety/Auth/Lease Fixes (unavoidable security & financial integrity fixes — must NOT sit behind off-by-default flags):**
   - `functions/api/memory.js`: added `isAuthorizedRequest` on `GET /api/memory` (closes unauthenticated memory read).
   - `functions/_omega-paid-emergency.js` & `functions/_omega-dual-intelligence.js`: fail-closed D1 kill-switch check, pre-dispatch `leaseFence` check, conservative `UNKNOWN_OUTCOME` accounting on post-dispatch Paid timeout, explicit settlement write failure reporting, `operatingMode: ctrl.operating_mode || 'LEGACY'` fix, and authorized transport receipt recording.
   - `functions/_studio-flight.js`: attaches `__studioLeaseFence` and stops collapsing `DUAL_TRACE_PERSISTENCE_REQUIRED` / `REVISION_FENCE_LOST` / `EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED` into `PROVIDER_HTTP_503`.
   - `functions/_omega-foundation.js`: composite channel isolation in `claimIdempotencyKey`/`completeIdempotencyKey` and enum-verified SQL CAS in `transitionOmegaTask`.
2. **Stage 3 & 4 Validation & Fail-Closed Reconciliation Fixes:**
   - `functions/_omega-dual-intelligence.js`, `functions/api/meeting.js`, `functions/_omega-public-workday.js`: unified 320-char `WORKDAY_TASK_CONTRACT`, non-clipping soft editorial validation, and fail-closed `RECONCILIATION_DB_UNAVAILABLE` on D1 read failure.
3. **Stage 5 & 6 Reliability Fixes:**
   - `functions/_creator-core.js`: non-truncating `recordAgentMemory` (`240/4096` + explicit `MEMORY_WRITE_FAILED`).
   - `cron_dispatcher/src/index.js`: sends `Authorization: Bearer ${STUDIO_BRIDGE_KEY}`, fails closed on non-200 channel discovery, dispatches 0 on 0 active channels, batch limit 25 (**Deployment Prerequisite:** verify `STUDIO_BRIDGE_KEY` exists on `p2media-cron-dispatcher` Worker before deploying `cron_dispatcher`!).
4. **Stage 7 Handoff & Review Integrity Fixes:**
   - `functions/api/episodes.js`, `functions/_studio-remediation.js`, `functions/_omega-autonomous-institution.js`, `functions/_omega-public-workday.js`, `functions/_studio-reserve.js`: replaces silent `completedTasks.slice(0, 6)` + `.slice(0, 320)`, binds `savedStep.review` to `episode_sha256` (revokes stale approval on material change), captures explicit `REJECT / HOLD` with visible per-slot hold reason, holds visibly when binding instructions exceed provider budget, and aligns `scenes.length >= 2` across writer and `checkBeforeStudio`.
5. **Strictly Flag-Gated (`false` by default — zero V1 impact when off):**
   - `functions/api/r003-read.js` (`R003_READ_CONTRACT_V2`), `migrations/0027_*` & `0028_*` (`r003_*` additive tables only), `_r003-operation-repo.js`, `_r003-knowledge-repo.js`, `_r003-business-kernel.js`, `_r003-business-profiles.js`.

---

## 6. Astra Handoff Specification (Read API v2)

* **Supported Read Endpoints (Flag-Gated via `R003_READ_CONTRACT_V2`):**
  * `GET /api/r003-read?view=business_today_snapshot&tenant_id=<t>&business_id=<b>&generation=<n>`
  * `GET /api/r003-read?view=business_memory_detail&tenant_id=<t>&business_id=<b>&generation=<n>`
  * `GET /api/r003-read?view=platform_resources_summary&tenant_id=<t>&business_id=<b>&generation=<n>`
  * `GET /api/r003-read?view=capabilities` (returns supported versions `["v1", "v2"]`, contract version, raw & canonical SHA-256 digests, and flag status for G08 4-cell negotiation).
* **Permission Rules:**
  * Authenticated dashboard session (`__Host-p2media` cookie) or valid `STUDIO_BRIDGE_KEY` / Founder auth required; missing auth -> `401 UNAUTHENTICATED`.
  * Server derives authorized `(tenant_id, business_id)` grants independently of query params. Query params only select WITHIN authorized grants; foreign/unauthorized business -> `403 SCOPE_DENIED` (`availability: "denied"`, `snapshot: null`); missing scope -> `400 SCOPE_MISMATCH` (`availability: "error"`, `snapshot: null`); unknown business -> `404 SCOPE_NOT_FOUND`.
  * Zero silent defaulting to `zozo_crew` or `channels[0]`; zero DDL (`CREATE TABLE`) on GET.
* **Freshness & Version Semantics:**
  * Every response carries `contract_version`, `contract_digest` (canonical SHA-256), `request_generation`, `as_of` (ISO-8601), `freshness` (`{ status: 'fresh' | 'stale' | 'unknown', age_seconds, stale_after_seconds }`), and `revision` (`{ entity_revision, supersedes_revision, workday_id, slot }`).
  * Client MUST drop any response where `request_generation !== activeGeneration` or `snapshot.scope !== requestedScope`.
* **Receipt Provenance:**
  * `published` UI badge is legally permitted **ONLY** when `effect === "publish_confirmed"` AND `receipt !== null` AND `receipt.verified === true` AND `receipt.operation === "publish"` AND `receipt.scope` matches `requested_scope` AND `receipt.revision` matches current episode revision.
  * `effect === "publish_unknown"` renders explicit reconciliation-pending state (never "published" and never silent retry).
* **Command Preconditions:**
  * `snapshot.command_preconditions` explicitly declares `{ can_initiate_work, requires_matching_revision, expected_revision, idempotency_key_required, blocked_reason }`. Paused businesses (`paused: true`) and held slots (`task: "blocked"`) return `can_initiate_work: false` with explicit `blocked_reason`.

---

## 7. Rollback & Backup-Restore Drill Specification

1. **Stop new admissions** to the affected path (flip `R003_READ_CONTRACT_V2=false` and/or kill-switch/admission flag).
2. **Disable new UI independently** (`R003_UI_READ_SHELL_V2=false`, zero backend rollback required).
3. **Drain or reconcile in-flight work** using its owning version (never evict `UPLOAD_ARMED` / `DISPATCHED_UNKNOWN` without receipt reconciliation).
4. **Restore compatible routes & prior verified app version** (V1 routes remain intact on flags-off).
5. **Retain additive tables `0027` (`r003_operation_ledger`, `r003_provider_attempts`, `r003_effect_intents`, `r003_rollout_flags`) and `0028` (`r003_memory_versions`, `r003_memory_application_events`)** once they contain data — NEVER drop receipts or learning history during routine rollback!
6. Verified offline on disposable SQLite backup-restore in `tests/r003_stage7_read_api_and_rollback.test.mjs`.
