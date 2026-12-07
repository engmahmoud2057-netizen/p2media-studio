# P2Media V5 — Google ADK Autonomous Company Architecture

**Branch:** `feature/v5-adk-intelligence` (isolated from `main` at `a949b80`)  
**Pinned ADK:** `google-adk==2.16.0` (Python 3.11, Apache-2.0) + `google-genai==3.7.0`  
**Execution Host:** GitHub Actions `ubuntu-latest` CPU (zero additional servers, zero paid billing, `\$0.00` hard limit)  
**Status:** `IMPLEMENTED` + `LIVE VERIFIED` (Shadow Mode & Staging; `ENABLE_LIVE_PUBLISHING=false`)

## Layered Architecture (ADK Strictly ABOVE V4)
1. **Layer 1 — Feature Flags & Zero-Cost Policies (`intelligence/policies/`):**
   - `feature_flags.py`: `ENABLE_ADK_INTELLIGENCE`, `ENABLE_ADK_SHADOW_MODE`, `ENABLE_DYNAMIC_DELEGATION`, `ENABLE_AGENT_EVALUATION`, `ENABLE_AUTONOMOUS_CREATIVE_SELECTION`, `ENABLE_ORGANIZATIONAL_LEARNING`, `ENABLE_LIVE_PUBLISHING=False`.
   - `budget_governor.py`: Global transactional LLM call cap (`max_llm_calls=35`, emergency reserve `5`), token cap (`180k`), tool-call cap (`80`), delegation-depth cap (`3`), atomic concurrent quota locks, provider circuit breakers, `$0.00` paid-upgrade veto.
   - `security.py`: Least-privilege per-employee tool matrix, secret redaction, untrusted prompt-injection quarantine, self-approval ban, immutable canonical cat reference lock, non-overridable V4 hard gates.
2. **Layer 2 — Google ADK 2.16.0 Agent & Workflow Layer (`intelligence/agents/`, `intelligence/workflows/`):**
   - Exact **15 existing employees (`AGT-01..AGT-15`)** wrapped as ADK `LlmAgent` instances (zero duplicate employees).
   - `SequentialAgent("p2media_v5_company_pipeline")` composing:
     - `AGT-01` Chief Executive Coordinator (`RunConfig(max_llm_calls=...)`)
     - `ParallelAgent("p2media_parallel_discovery")` (`AGT-02`, `AGT-03`, `AGT-08`)
     - `LoopAgent("p2media_bounded_creative_loop", max_iterations=2)` (`AGT-04`, `AGT-14`, `AGT-15`)
     - `SequentialAgent("p2media_mandatory_qa_sequence")` (`AGT-11`, `AGT-07`)
   - 13-event selective employee activation (`DAILY_PLANNING`, `AUDIO_FAILURE`, `QUOTA_WARNING`, etc.) — activates only relevant agents and narrows crew automatically under tight budgets.
3. **Layer 3 — Validated Real Tools & Persistent Memory (`intelligence/tools/`, `intelligence/memory/`):**
   - `P2MediaRealToolSuite`: Real authenticated adapters to Cloudflare Pages/D1 (`/api/channels`, `/api/episodes`, `/api/scene-image`, `/api/gpu-budget`, `/api/health`) and local `studio/` engines returning explicit status enums (`SUCCESS`, `UNAVAILABLE`, `BUDGET_BLOCKED`, `PERMISSION_DENIED`, `QUALITY_REJECTED`, `FAILURE`).
   - `D1CompanyMemoryStore`: 5-scope persistent memory backed by Cloudflare D1 (`/api/memory`) + durable SQLite surviving separate subprocess / GitHub Actions runs (`InMemorySessionService` hydrated from SQLite/D1).
   - `DecisionAuditLedger`: 17-field auditable decision trail verifying disk artifacts before accepting any completion claim.
4. **Layer 4 — Preserved P2Media V4 Engine (`functions/`, `studio/`):**
   - Untouched V4 production safety invariants: FLUX.2 Klein 4B (`109.57` Neurons/scene, `9,000` ceiling, canonical real photos strictly as `input_image_0..3` identity references, ZERO cartoons, ZERO static office fallback), `PAUSED_QUOTA` checkpoint/resume, Egyptian TTS, P2Motion V3 + ZeroGPU `Wan2.2-Fast`, 6 Hard Quality Gates.
