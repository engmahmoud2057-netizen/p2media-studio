# P2Media V5 — Memory, Security, Budget Governance & Failure Recovery

## 1. Persistent 5-Scope Company Memory (`intelligence/memory/d1_session_service.py`)
1. `short_term_context`: Ephemeral per-run state compacted to 20 entries.
2. `episode_memory`: Concepts (approved/rejected/shadow), storyboards, QA failures, `PAUSED_QUOTA` checkpoints.
3. `employee_operational_memory`: Per-employee lessons & provider reliability (synced to Cloudflare D1 `/api/memory`).
4. `company_strategy_memory`: Window-normalized hypotheses & strategic directives (synced to Cloudflare D1 `/api/memory`).
5. `canonical_character_identity`: **READ-ONLY IMMUTABLE** (`auto_promote_generated_frames: false`, `photorealistic_only_no_cartoon: true`, `reference_role: "identity_conditioning_only"`). Any write attempt returns `PERMISSION_DENIED`.

**Cross-Run Persistence Proof (`LIVE VERIFIED`):** Subprocess A wrote `SESS-CROSS-RUN-1` + strategy memory to SQLite; independent Subprocess B restored exact session state and relevance-ranked memory (`tests/adk/test_adk_suite.py`, `cross_process_memory_persistence: PASS`).

## 2. Security & Hard-Gate Locks (`intelligence/policies/security.py`)
- **Least-Privilege Permissions:** Verified in `ADV-V5-28` (`AGT-02` denied `validate_final_video`).
- **Prompt Injection Quarantine:** External YouTube autocomplete/comments run through `sanitize_untrusted_text()`, replacing imperative injection patterns with `[QUARANTINED_UNTRUSTED_INSTRUCTION]` (`ADV-V5-16: PASS`).
- **Secret Redaction:** `hf_*`, `AIza*`, `gsk_*`, `sk-*`, `Bearer *` redacted automatically before memory or audit logging.
- **Separation of Authority:** `reject_self_approval()` blocks any employee from approving its own output (`ADV-V5-14: PASS`).
- **Non-Overridable Hard Gates:** `enforce_non_override_hard_gates()` prevents even `AGT-01` (CEO) from approving/publishing when QA gates fail, artifacts are missing, or `ENABLE_LIVE_PUBLISHING=false` (`ADV-V5-15, ADV-V5-20: PASS`).

## 3. Global Zero-Cost Budget Governor (`intelligence/policies/budget_governor.py`)
- Hard additional spend ceiling: **`\$0.00`**.
- Paid-upgrade recommendations strictly rejected (`ADV-V5-12: PASS`).
- Global LLM cap (`max_llm_calls=35`, emergency reserve `5`), token cap (`180,000`), tool-call cap (`80`), delegation depth cap (`3`), atomic thread-safe concurrent quota locks (`ADV-V5-17: PASS`).
- External provider exhaustion (`Cloudflare 4006`) immediately synchronizes internal budget & opens circuit breaker (`ADV-V5-05: PASS`).
- On ADK failure or flag disable (`ENABLE_ADK_INTELLIGENCE=false`), execution falls back deterministically to V4 (`ADV-V5-30: PASS`).
