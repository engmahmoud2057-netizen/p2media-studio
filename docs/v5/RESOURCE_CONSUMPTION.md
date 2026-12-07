# P2Media V5 — Measured Resource & Quota Consumption Report

## 1. Financial Spend Summary
- **Additional Paid Spend (Dev + Suite + Shadow + Live Day 001)**: **`\$0.00`**
- **Paid Upgrades Blocked Live**: `1` (Hugging Face PRO subscription prompt vetoed deterministically by `AGT-01`)
- **Cloud Credit Cards Added**: `0`

## 2. Measured Quota & Compute Consumption
| Workload | Mode | Cloudflare FLUX Neurons | HF ZeroGPU Seconds | Local/CI CPU & Audio | Paid USD |
|---|---|---:|---:|---|---:|
| Full ADK Verification Suite (`test_adk_suite.py`: 5 unit + 30 adv + 8 cf + 7 abl + 3-way) | `SIMULATED_ONLY` | `0.00` | `0s` | `9.58s` CPU (Python 3.11.18) | `\$0.00` |
| Live Shadow Mode (`runner.py --mode shadow`) | `LIVE READ-ONLY` | `0.00` | `0s` | `~2.1s` CPU + `/api/health` + YT Suggest | `\$0.00` |
| Live Unscripted Day 001 (`EP-70AE2E12`, 6 scenes) | `LIVE PRODUCTION` | `657.42` (`7.3%` of `9,000` internal cap; `8,342.58` remaining) | Quota hit (`32s` left -> failed over cleanly) | `4` scenes `VoiceTut-TTS-GGUF` (`~25s`/scene on Metal; unlimited CPU on GHA) + `6` scenes CPU `P2Motion V3 Hybrid` + `27.32s` final overlay/mux/QA | `\$0.00` |

## 3. Sustainable Daily Free Capacity (CPU-Only GitHub Actions + Cloudflare Free Tier)
- **FLUX.2 Klein 4B Bottleneck**: `9,000` internal Neurons/day ÷ `657.42` Neurons per 6-scene Short = **up to ~13 unique 6-scene Shorts/day at `\$0.00`**.
- **VoiceTut-TTS-GGUF (Apache-2.0)**: **Unlimited** (`\$0.00`, zero external quota).
- **CPU P2Motion V3 Hybrid**: **Unlimited** within GitHub Actions `ubuntu-latest` free minutes (`~2–3 min` per Short).
- **ADK Planning Overhead**: `+7` Gemini calls/Short over V4 (`28` vs `21`), reducible to `+3` (`24`–`26` calls) using the ablated lean 5-agent crew (`AGT-01, 04, 15, 14, 07`).
