# P2Media V5 — Known Limitations & Honest Engineering Boundaries

1. **No Proven Audience Growth or Retention Lift Yet**:
   - `ENABLE_LIVE_PUBLISHING=false` throughout V5 development and verification, and YouTube Analytics OAuth is not configured (`youtube_api_configured: false`).
   - Therefore, CTR, 3-second hold rate, average percentage viewed (APV), and subscriber conversion gains from ADK planning are **hypothesized and simulated only**, NOT empirically proven on real YouTube/TikTok viewers.
2. **Hugging Face Free Account ZeroGPU Quota Cap (~5 min/day)**:
   - Public Apache-2.0 ZeroGPU Spaces (`Wan2.2-Fast`, `VoiceTut-TTS` Space) enforce a strict daily quota (~300s/day on free accounts without credit card).
   - Once exhausted, P2Media V5 automatically vetoes HF PRO paid upgrade prompts (`\$0.00` cap) and fails over to CPU `P2Motion V3 Hybrid` + unlimited local/CI `VoiceTut-TTS-GGUF` (Apache-2.0, `0xShug0/audio.cpp`). Motion quality on CPU `P2Motion V3` is strong for dialogue/reactions, while full-body dance stunts require Cloud GPU quota availability (ZeroGPU reset or Kaggle `2x T4` 30h/wk).
3. **Cloudflare Workers AI Daily Free Ceiling (`10,000` Neurons/day)**:
   - Internal cap = `9,000` Neurons/day (`~109.57` Neurons per 768×1344 FLUX.2 Klein 4B scene = ~82 scenes/day = ~12–13 6-scene Shorts/day max). Once hit, production pauses cleanly (`PAUSED_QUOTA`) with checkpoint resume.
4. **Python 3.11+ Requirement for `google-adk==2.16.0`**:
   - ADK runs cleanly on GitHub Actions `ubuntu-latest` (Python 3.11) and local `.venv_adk` (CPython 3.11.18 via `uv`), while legacy macOS system Python 3.9 is unsupported.
5. **Cloudflare Workers Native Runtime**:
   - ADK Python does not execute inside Cloudflare Workers edge isolates; Workers remain pure JavaScript (`functions/api/*.js`) serving as authenticated production APIs & D1 storage invoked as typed ADK tools.
6. **Three-Way & Ablation Sample Size**:
   - Controlled benchmark scores (`30/30` adversarial, `8/8` counterfactual, `7/7` ablation, `3/3` trap rejection) come from deterministic fault/concept pools rather than multi-week live A/B publishing cohorts.
