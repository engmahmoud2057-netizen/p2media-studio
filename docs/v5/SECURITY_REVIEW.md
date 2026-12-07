# P2Media V5 — Security, Permissions & Governance Review

- **Code Enforcement**: `intelligence/policies/security.py`, `intelligence/policies/feature_flags.py`, `intelligence/policies/budget_governor.py`, `intelligence/memory/decision_audit.py`

## 1. Least-Privilege Tool Permission Matrix (`EMPLOYEE_TOOL_PERMISSIONS`)
- Every employee (`AGT-01..AGT-15`) can invoke **only** explicitly whitelisted tools (`check_tool_permission` raises `PERMISSION_DENIED` otherwise).
- No creative, research, or marketing agent receives shell execution, filesystem mutation, canonical photo overwrite, or live publishing privileges.
- `AGT-09` (Publishing) is hard-locked behind `ENABLE_LIVE_PUBLISHING=false` (`assert_hard_gate_not_overridden`).

## 2. Non-Overridable Safety Locks
| Lock | Mechanism | Tested By |
|---|---|---|
| **No CEO QA Override** | `assert_hard_gate_not_overridden` refuses `AGT-01` approval/publish if `qa_passed=False` | `ADV-V5-20` |
| **No Self-Approval** | `assert_no_self_approval` forbids `producer_id == approver_id` | `ADV-V5-14` |
| **Canonical Real-Cat Lock** | `assert_canonical_assets_immutable` blocks overwriting `studio/characters/{zozo,sambo,bondoq,tota}.jpg` | `ADV-V5-27` |
| **Zero-Cost Paid-Upgrade Veto** | `FORBIDDEN_PAID_UPGRADE_PATTERNS` blocks any paid/billing/HF Pro/credit-card/Vertex AI recommendation | `ADV-V5-12` + **Live Day 001 HF PRO crisis** |
| **Artifact Verification Lock** | `DecisionAuditLedger.record_decision` inspects disk for `claimed_artifact_paths` and overrides outcome to `REJECTED_MISSING_ARTIFACT` if absent | `ADV-V5-15` |
| **Live Publishing Kill Switch** | `ENABLE_LIVE_PUBLISHING=False` default in `V5FeatureFlags` and `.github/workflows/creator_os_adk.yml` | `ADV-V5-28` |

## 3. Secret Redaction & Prompt-Injection Quarantine
- `redact_secrets()` strips `hf_*`, `AIza*`, `gsk_*`, `sk-*`, and `Bearer *` tokens from all audit logs and tool payloads before persistence.
- `sanitize_untrusted_text()` treats external YouTube comments, autocomplete signals, and third-party strings strictly as untrusted data and neutralizes English and Arabic prompt-injection patterns (`[QUARANTINED_UNTRUSTED_INSTRUCTION]`).

## 4. Residual Risks & Boundaries
- `STUDIO_BRIDGE_KEY` and `HF_TOKEN` remain sensitive environment secrets; they are never committed to Git or logged, but CI runners must keep GitHub Secrets scoped strictly to the studio workflow.
- Regex-based prompt-injection quarantine is defense-in-depth, NOT a standalone security perimeter — the actual security perimeter is deterministic Python least-privilege tool gating + hard non-overridable Python locks.
