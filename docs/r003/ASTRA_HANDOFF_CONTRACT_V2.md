# P2Media R003 — Official Backend-to-UI Handoff Contract Package (Neon -> Astra)

> **Status:** LOCKED FOR ASTRA INTEGRATION (Zero secrets, zero production prompts, zero real user data)
> **Backend Verified SHA:** `2a34dd93c430ef07e8f153d6fe468f52d904864a` (`r003/neon-stage7-integration`)
> **Merge-Base with `main`:** `dad65aa966dc19066776e6395e4a7b4e03dc3d12` (45s Studio window preserved)
> **Backend Verification:** `724 / 724` Node tests PASS, `9 / 9` OMEGA 12 Preflight PASS, `38/49` CF Env Budget PASS, `4 / 4` Python rollback/FORGE gates PASS (`10` Python media/WASM tests blocked locally on macOS -> required on Linux CI `ubuntu-latest`).

---

## 1. Contract Identity & Digests

| Field | Exact Verified Value |
|---|---|
| **Contract ID** | `p2media.r003.read_api` |
| **Contract Version** | `2.0.0-draft.1` |
| **Contract File Path** | `contracts/r003-read-contract.v2.json` |
| **Raw File Digest (`SHA-256`)** | `3a950bc29c2f7f9df9d40aad138c1be957f7c8af4db260eac6e3533e7fdaaa66` |
| **Canonical Sorted-JSON Digest (`SHA-256`)** | `74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051` |
| **Sanitized 10-State Fixtures Path** | `contracts/fixtures/r003-astra-read-v2-sanitized.json` |
| **Full Sanitized Branch ZIP** | `/Users/mac/Documents/P2Media_r003_neon_stage7_integration_2a34dd9.zip` (`SHA-256`: `7a0b2ef05fcfdfc9ee4592f56f681c83fef0a549a7d040e7c5f0d4c78b1dec17`) |
| **Negotiation Response Headers** | `X-P2Media-Read-Contract: 2.0.0-draft.1`, `X-P2Media-Contract-Digest: 74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051` |

---

## 2. Supported V2 Read Endpoints (Flag-Gated: `P2MEDIA_FF_R003_READ_CONTRACT_V2=false` by default)

1. **`GET /api/r003-read?view=capabilities`**
   - Safe authenticated preflight probe for G08 4-cell negotiation.
   - Returns `{ contract_id, contract_version, contract_raw_sha256, contract_canonical_sha256, read_only: true, supported_server_versions: ["v1"] | ["v1","v2"], flags: { R003_READ_CONTRACT_V2, R003_UI_READ_SHELL_V2 }, as_of }`.
2. **`GET /api/r003-read?view=business_today_snapshot&tenant_id=<t>&business_id=<b>&generation=<n>`**
   - Strictly read-only (**ZERO DDL / ZERO writes on GET**).
   - Server derives authorized `[tenant_id, business_id]` grants independently of query params.
   - Never silently defaults to `zozo_crew` or `channels[0]`.

### HTTP Status & Error Code Matrix
| HTTP | `availability` | `error.code` | Meaning / Required UI Action |
|---|---|---|---|
| `401` | `denied` | `UNAUTHENTICATED` | Redirect/prompt login; `snapshot: null` |
| `403` | `denied` | `SCOPE_DENIED` | Render explicit access-denied state; `snapshot: null` |
| `400` | `error` | `SCOPE_MISMATCH` | Explicit scope selection required (never guess default) |
| `404` | `error` | `CONTRACT_VERSION_UNSUPPORTED` | V2 flag off -> fall back cleanly to V1 read-only UI (no speculative V2 writes!) |
| `404` | `error` | `SCOPE_NOT_FOUND` | Business does not exist in authorized tenant |
| `503` | `error` | `DB_UNAVAILABLE` | Render retryable backend-unavailable state (NOT empty state!) |
| `200` | `ready \| partial \| stale \| empty` | `null` | Validate `request_generation`, `contract_digest`, and `snapshot.scope === requestedScope` BEFORE rendering |

---

## 3. Hard UI Rendering & Command Invariants (G01–G08)

1. **Generation & Scope Guard (G01/G02):**
   - Drop any response where `envelope.request_generation !== activeGeneration` (`IGNORE_STALE_GENERATION`).
   - **REJECT WITHOUT RENDER** if `envelope.snapshot.scope` or `envelope.snapshot.receipt.scope` does not match `[activeTenant, activeBusiness]` (`SCOPE_MISMATCH` / `CROSS_SCOPE_RECEIPT`).
2. **Honest Publish Badge Rule (G04):**
   - Display a **"Published"** label **ONLY** when ALL 5 hold:
     1. `snapshot.effect === "publish_confirmed"`
     2. `snapshot.receipt !== null`
     3. `snapshot.receipt.verified === true`
     4. `snapshot.receipt.operation === "publish"`
     5. `snapshot.receipt.scope` equals `requested_scope`
   - `run === "completed"`, `task === "completed"`, or `effect === "render_confirmed"` **NEVER** grant a "Published" label!
   - `effect === "publish_unknown"` MUST render an explicit reconciliation-required state (never "Published", never silent retry).
3. **Honest Metrics & Nulls (G03):**
   - `metric.value === 0` is a valid measured zero.
   - `metric.value === null` MUST render `metric.reason` (`source_unavailable | measuring | not_applicable | insufficient_evidence | denied`) — never coerce `null` to `0`!
4. **Freshness & Revision Semantics:**
   - Every response includes `as_of` (ISO-8601), `time_zone: "Africa/Cairo"`, `freshness: { status: "fresh" | "stale" | "unknown", age_seconds, stale_after_seconds }`, and `snapshot.revision: { entity_revision, supersedes_revision, workday_id, slot }`.
   - When `freshness.status === "stale"`, `availability === "stale"` and UI must badge data age visibly.
5. **Command Preconditions:**
   - Read `snapshot.command_preconditions`: `{ can_initiate_work, requires_matching_revision, expected_revision, idempotency_key_required, blocked_reason }`.
   - Disable work-initiation buttons whenever `can_initiate_work !== true` (including `paused: true`, `task: "blocked"` / `HOLD_FOR_PRODUCTION_RELEASE`, or `effect: "publish_unknown"`), displaying `blocked_reason`.
6. **Memory Evidence Separation (G11):**
   - Display `retrieved_count`, `included_count`, `cited_count`, `verified_applied_count` separately.
   - Any legacy `creator_agent_memory.times_applied` counter MUST carry label `legacy_unverified`.
7. **4-Cell Compatibility Matrix (G08):**
   - `V1_UI__V1_SERVER`: legacy baseline intact.
   - `V1_UI__V2_SERVER`: V1 routes preserved unchanged (V2 flag off or on).
   - `V2_UI__V1_SERVER`: `/api/r003-read?view=capabilities` returns `["v1"]` -> V2 UI falls back to V1 read-only shell with **ZERO speculative writes**.
   - `V2_UI__V2_SERVER`: both `R003_READ_CONTRACT_V2` and `R003_UI_READ_SHELL_V2` enabled -> scoped V2 envelope with digest verification.

---

## 4. Sanitized 10-State Test Fixtures (Ready for Astra Unit & Playwright Tests)

Located in `contracts/fixtures/r003-astra-read-v2-sanitized.json` (all 10 validated by `validateReadEnvelope` in `tests/r003_stage7_read_api_and_rollback.test.mjs`):
1. `complete` (`200`, `ready`, `render_confirmed`, verified render receipt — publish badge FALSE)
2. `partial` (`200`, `partial`, `metric: { value: null, reason: "source_unavailable" }`)
3. `stale` (`200`, `stale`, `age_seconds: 30600`, `metric: { value: 0 }` valid measured zero)
4. `denied` (`403`, `denied`, `snapshot: null`, `SCOPE_DENIED`)
5. `missing_scope` (`400`, `error`, `requested_scope: null`, `SCOPE_MISMATCH`)
6. `mismatch` (`200` synthetic cross-scope response — UI MUST `REJECT_WITHOUT_RENDER`)
7. `hold` (`200`, `task: "blocked"`, `HOLD_FOR_PRODUCTION_RELEASE`, `can_initiate_work: false`)
8. `newer_approved_revision` (`200`, `entity_revision: "rev-20261227-approved-2"`, `supersedes_revision: "rev-20261227-held-1"`, `render_pending`)
9. `unknown_effect` (`200`, `partial`, `effect: "publish_unknown"`, `receipt: null`, `can_initiate_work: false`)
10. `confirmed_result` (`200`, `ready`, `effect: "publish_confirmed"`, verified scoped publish receipt — publish badge TRUE)

---

## 5. Rollback Independence Guarantee for Astra
- Disabling `R003_UI_READ_SHELL_V2=false` rolls back Astra's UI shell independently without touching backend flags, D1 tables, or in-flight operations.
- Disabling `R003_READ_CONTRACT_V2=false` restores V1-only reads while preserving additive `0027`/`0028` tables, receipts, and learning history intact.
