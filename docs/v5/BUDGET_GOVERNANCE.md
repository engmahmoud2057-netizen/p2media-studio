# P2Media V5 — Budget Governance & Failure Recovery (`\$0.00` Hard Cap)

- **Code Enforcement**: `intelligence/policies/budget_governor.py`, `intelligence/policies/security.py`, `studio/quality_gates.py`

## 1. Zero-Dollar Financial Invariant (`\$0.00`)
- Additional monthly budget permitted: **`\$0.00`**.
- `ZeroCostIntelligenceGovernor.reject_paid_recommendation()` blocks any recommendation containing paid tier upgrades, credit card activation, Hugging Face PRO subscription prompts, Vertex AI paid endpoints, or billing switches.
- **Verified LIVE on 2026-12-07**: When Hugging Face ZeroGPU returned `You have exceeded your free ZeroGPU quota ... Subscribe to Hugging Face PRO`, `AGT-01` deterministically vetoed the paid subscription recommendation (`BUDGET_BLOCKED`) and executed zero-cost failover to CPU `P2Motion V3 Hybrid` + `VoiceTut-TTS-GGUF` (Apache-2.0, unlimited CPU/Metal).

## 2. Atomic Quota Accounting & External Provider Sync
- **Cloudflare Workers AI (FLUX.2 Klein 4B)**: Internal daily ceiling = `9,000.0` Neurons (90% of `10,000` free daily Neurons, reserving `1,000` Neurons safety buffer). Each 768×1344 FLUX.2 Klein 4B scene consumes `~109.57` Neurons (`~657.42` Neurons per 6-scene Short).
- **Atomic Reservation**: Thread-safe `threading.Lock()` prevents concurrent race conditions (`ADV-V5-17`: `[True, False]`).
- **External `4006` Override**: If Cloudflare returns HTTP `429` / error `4006` externally, `sync_external_exhaustion()` immediately sets local consumption to `100%` ceiling and opens the `ProviderCircuitBreaker` so zero stale cached estimates can override reality (`ADV-V5-05`, `ADV-V5-23`).
- **Global LLM Call Cap**: `RunConfig(max_llm_calls=...)` + `ZeroCostIntelligenceGovernor.max_llm_calls` enforces hard per-run Gemini caps (`reserve=5` for QA/escalation).

## 3. Checkpoint & Failure Recovery (`PAUSED_QUOTA`)
- Never falls back silently to static canonical reference photos or recycled office backgrounds.
- Saves scene-by-scene checkpoints to D1 + local disk (`scene_1_zozo_flux_real.jpg`, `vo_1_zozo.wav`, etc.) and resumes cleanly from the first unfinished scene with **0 duplicate Cloudflare Neurons spent** (verified both in `ADV-V5-13` and LIVE during `EP-70AE2E12` recovery!).
