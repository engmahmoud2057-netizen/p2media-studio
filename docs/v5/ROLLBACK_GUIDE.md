# P2Media V5 — Known Limitations & Safe Rollback Guide

## Known Limitations (Brutally Honest)
1. **Unproven Real Audience Retention Lift:** `@ZozoAndCrew` does not yet have live YouTube Analytics OAuth bound (`youtube_api_configured: false`), so ADK cannot prove improved real-world viewer retention or CTR until published videos accumulate 24h/7d live data.
2. **Local macOS Python 3.9 vs GitHub Actions Python 3.11:** `google-adk==2.16.0` requires Python >= 3.11 (handled cleanly via `.venv_adk` locally and `actions/setup-python@v5` `3.11` in GitHub Actions).
3. **Free Daily Provider Ceilings:** Cloudflare Workers AI caps at `10,000` free Neurons/day (our `90%` ceiling = `9,000` = ~13 six-scene Shorts/day); HF ZeroGPU caps at `300s/day` free (`270s` ceiling = ~2.5 GPU Shorts/day). Not unlimited — when exhausted, V5 halts cleanly in `PAUSED_QUOTA`.
4. **Live Publishing Disabled:** `ENABLE_LIVE_PUBLISHING=false` by default until Founder approves visual quality and enables controlled rollout.

## Instant Zero-Risk Rollback Guide
- **Option 1 (Runtime Flag — 0 Code Changes):** Set `ENABLE_ADK_INTELLIGENCE=false` (or `ENABLE_ADK_SHADOW_MODE=true`) -> orchestrator returns `FALLBACK_V4` immediately and existing V4 on Cloudflare + GitHub Actions runs unchanged.
- **Option 2 (Git Branch Isolation):** `feature/v5-adk-intelligence` is NOT merged into `main`. Switching back to `main` (`a949b80`) or `backup/pre-v4-studio` (`7cce370`) restores pure V4 / pre-V4 instantaneously:
  ```bash
  git checkout main
  # Or emergency pre-V4 rollback:
  git checkout backup/pre-v4-studio
  ```
