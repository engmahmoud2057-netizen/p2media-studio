# P2Media V5 — Google ADK Implementation Plan

1. **Branch Isolation:** All work executes on `feature/v5-adk-intelligence` (branched from `a949b80`). `main` and `backup/pre-v4-studio` remain untouched; `ENABLE_LIVE_PUBLISHING=false` by default.
2. **Pinned Runtime:** `google-adk==2.16.0` (Apache-2.0) + `google-genai==3.7.0` on Python 3.11 (`requirements-adk.txt`).
3. **Core Package (`creator_os/intelligence/`):**
   - `policies/`: `feature_flags.py`, `budget_governor.py`, `security.py`.
   - `agents/`: `registry.py` (all 15 employees `AGT-01..AGT-15` mapped to ADK `LlmAgent` definitions with real tool permissions, output schemas, escalation & memory scopes).
   - `tools/`: `production_tools.py` (23 validated ADK `FunctionTool` adapters calling real Cloudflare Pages/D1 APIs & `studio/` modules with strict status enums).
   - `memory/`: `d1_session_service.py` (persistent cross-run D1 + SQLite adapter + 5-tier memory separation + compaction) & `decision_audit.py` (17-field auditable decision trail + artifact verification).
   - `workflows/`: `orchestrator.py` (ADK Chief Executive Coordinator, 13-event selective router, `SequentialAgent`/`ParallelAgent`/`LoopAgent`, shadow mode, deterministic fallback) & `creative_committee.py` (autonomous opportunity discovery, competing concepts, weighted Investment Committee, Malek ADK director).
   - `evaluation/`: `learning_and_scorecards.py` (window-normalized analytics, hypothesis tracking, per-role scorecards, 3-way benchmark harness, counterfactual & ablation evaluators).
   - `runner.py`: Unified CLI entrypoint for Shadow Mode, `P2MEDIA_V5_AUTONOMOUS_DAY_001`, and Live Acceptance Run.
4. **Verification & Evidence:**
   - Unit + Integration + 30 Adversarial Scenarios + 8 Counterfactual Scenarios + 7-Config Employee Ablation + 3-Way Benchmark (Team A V4 vs Team B Single-Agent vs Team C ADK Multi-Agent).
   - Real Live End-to-End Production Test using today's fresh `2026-12-07` Cloudflare FLUX.2 Klein 4B (multi-reference real canonical cats — ZERO cartoons!) + Gemini Egyptian TTS + P2Motion/ZeroGPU + 6 Hard Gates + Playable MP4 & SHA-256 Checksum.
   - Dashboard read-only ADK operational telemetry (`functions/api/adk-status.js`) + GitHub Actions workflow `.github/workflows/creator_os_adk.yml`.
   - Complete 16+ documentation deliverables in `docs/v5/` + 20-question Final Adversarial Grill & Honest Readiness Verdict.
