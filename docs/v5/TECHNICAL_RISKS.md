# P2Media V5 — Technical Risks & Mitigations

| # | Risk | Severity | Mitigation Enforced in V5 |
|---|---|---|---|
| 1 | **Python 3.11 requirement for `google-adk==2.16.0` vs macOS `/usr/bin/python3` (3.9.6)** | High | Use isolated `.venv_adk` (Python 3.11 via `uv`) locally and `actions/setup-python@v5` (`3.11`) on GitHub Actions `ubuntu-latest`. Keep existing `studio/*.py` compatible with both 3.9 and 3.11. |
| 2 | **Multi-agent LLM call explosion exhausting Gemini Free-Tier RPD** | Critical | `ZeroCostIntelligenceGovernor` enforces global `max_llm_calls` (35/Short ceiling), event-driven selective activation (never waking all 15 agents), deterministic code for math/policy/gates, and graceful degradation to single-agent or V4 fallback. |
| 3 | **ADK overriding V4 safety/budget/identity/QA gates** | Critical | Hard architectural separation: ADK agents can PROPOSE and REQUEST REVISION, never approve or bypass `quality_gates.py`, `_budget-controller.js`, `_gpu-budget-controller.js`, or `ENABLE_LIVE_PUBLISHING=false`. |
| 4 | **Prompt injection via untrusted YouTube comments, trends, or API responses** | High | `security.sanitize_untrusted_text()` strips/quarantines imperative injection patterns and wraps external data in strict data-only delimiters before any agent sees it. |
| 5 | **Infinite delegation / revision loops between Writer, Critic & Director** | High | Bounded `LoopAgent(max_iterations=2)`, global `max_delegation_depth=3`, task deduplication hashes, and deterministic escalation to CEO/V4 fallback. |
| 6 | **Character identity drift / cartoon replacement of canonical Zozo** | Critical | Canonical real photos (`studio/characters/*.jpg`) remain immutable (`auto_promote_generated_frames=false`), `reference_role="identity_conditioning_only"`, and Gate 1 blocks both static reference reuse AND cartoon/fur identity mismatch. |
| 7 | **Cloudflare Workers incompatibility with `@google/adk`** | Medium | ADK runs exclusively in Python inside GitHub Actions CPU (`creator_os/intelligence/`); Cloudflare Pages/Workers JS functions stay lean and serve authenticated REST tools + D1 persistence. |
| 8 | **In-memory session loss between GitHub Actions runs** | High | `D1CompanySessionService` persists decisions, concepts, hypotheses, and checkpoints to Cloudflare D1 (`/api/memory`) plus durable local SQLite/JSON fallback; verified across separate process runs. |
