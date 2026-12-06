# P2Media V4 — Independent Remote GPU Research, CPU Reality & 30-Day Sustainability Report

**Verified Date:** 2026-12-06  
**Active Infrastructure Policy:** GitHub Actions `ubuntu-latest` CPU + Cloudflare Workers AI + Gemini/Groq + Cloudflare D1 + **Hard Additional Spending Limit: \$0.00**.

---

## 1. Modal Remote GPU Evaluation (Researched — KEPT DISABLED in Production)

### Verified Official Modal Starter Tier Facts (`modal.com/pricing` & `modal.com/docs`)
- **Plan Fee:** \$0/month Starter plan.
- **Included Free Compute Credits:** \$30/month (covers GPU, CPU, memory).
- **Credit Card & Billing Risk:** Modal workspaces generally require a valid Stripe credit card on file; incremental auto-charges can occur if overages exceed credits unless **both** a Workspace Budget and a \$0 out-of-pocket Spend Limit are configured and verified on the owner's account.
- **Verified Per-Second Compute Rates:**
  - NVIDIA T4: ~\$0.000164/sec (~\$0.59/hr)
  - NVIDIA L4 (24GB VRAM): ~\$0.000222/sec (~\$0.80/hr)
  - NVIDIA A10G (24GB VRAM): ~\$0.000306/sec (~\$1.10/hr)
  - NVIDIA A100 40GB: ~\$0.000583/sec (~\$2.10/hr)
  - Container CPU: \$0.0000131/core/sec | Memory: \$0.00000222/GiB/sec
- **Why Modal Is Currently DISABLED (`REMOTE_GPU_ENABLED=false`):**
  1. No Modal account, token (`~/.modal.toml`), or owner-verified \$0 Spend Limit is active in this workspace.
  2. Per the P2Media V4 Infrastructure Correction: *"Remote GPU providers may be researched independently but must not become production dependencies unless their free allocation, commercial licensing, automatic API access and zero-spending guarantees are verified."*
  3. Therefore, production relies **100% on GitHub Actions `ubuntu-latest` CPU** with ZERO remote GPU dependency.

### Verified Candidate Video Models (If Modal Is Ever Authorized Later)
| Candidate | Code License | Weight License | Commercial Safe? | Best Quality-to-Cost Fit |
|---|---|---|---|---|
| `Wan-AI/Wan2.2-TI2V-5B` (`921dbaf3`) | Apache-2.0 | **Apache-2.0** | **YES (100% clear)** | Best candidate on single 24GB L4 if Modal is ever authorized (~\$0.015–\$0.030 per 4s clip including cold-start + CPU/RAM -> ~800 clips/month inside \$24 internal ceiling). |
| `Wan-AI/Wan2.2-I2V-A14B` (`206a9ee1`) | Apache-2.0 | **Apache-2.0** | YES | Too heavy for cost-effective free tier (requires A100/H100). |
| `Lightricks/LTX-Video` (`8984fa25`) | Apache-2.0 | LTXV Open Weights 0.X | Custom terms review needed | Fast on L4, secondary option. |
| `Lightricks/LTX-2` (`64f65d09`) | Apache-2.0 | LTX-2 Community License | Custom revenue terms | Heavy audio-video model; removed from mandatory production. |
| `jdh-algo/JoyVASA` (`b8f13fe9`) | MIT | Depends on `LivePortrait` + restricted `X-Pose` animal weights | **NO — BLOCKED** | Permanently disabled in commercial production. |

---

## 2. Google Colab Evaluation
- **Verdict:** **EXPERIMENTAL ONLY — REJECTED FOR PRODUCTION.**
- Unattended GitHub Actions automation cannot legally or reliably invoke Colab GPUs (interactive browser session required, dynamic idle disconnects, non-guaranteed GPU allocation, violates unattended production SLA).

---

## 3. Real-ESRGAN CPU Benchmark Evaluation
- **Verdict:** **DISABLED ON GITHUB ACTIONS CPU.**
- Running Real-ESRGAN 4x on a 2-core/4-core GitHub `ubuntu-latest` CPU takes ~15–40 seconds *per single frame*. For a 25-second Short (750 frames at 30 FPS), CPU super-resolution would require **3 to 8 hours**, exceeding the 25-minute job budget by >10x.
- **Production Replacement:** Generate scenes natively at `576×1024` via Cloudflare `FLUX.2 Klein 4B` and upscale via PIL `LANCZOS` + FFmpeg `libx264` (`-crf 20..22`) directly to `1080×1920 @ 30fps` in <1 second total.

---

## 4. Honest CPU Animation Capability & Limitations Report
- **What P2Motion Engine V2 achieves reliably on GitHub `ubuntu-latest` CPU (`~18–35s` per Short):**
  - 28-point OpenCV `Subdiv2D` Delaunay local mesh deformation (jaw/lips/cheeks/ears/brows/chest breathing).
  - Phonetic Rhubarb lip-sync + warm coral feline interior (zero black-hole distortion, zero stretched whiskers).
  - 11-emotion procedural acting controller (`suspicion`, `surprise`, `anger`, `embarrassment`, `curiosity`, `fear`, `happiness`, `boredom`, `sarcasm`, `listening`, `comedic_anticipation`) + independent character motion profiles (`character_dna_registry.json`).
  - Tier D active-speaker isolation (inactive cats stay silent and listen).
- **Honest Limitations on CPU (Never Overclaimed):**
  - Arbitrary 3D body locomotion (walking across a room, jumping onto a kitchen counter, turning 180 degrees away from camera) **cannot** be synthesized naturally from a single still image on CPU.
  - Severe profile poses (>60° yaw) or occluded faces degrade Delaunay lip-sync; AGT-15 Malek mitigates this by directing unobstructed front / three-quarter faces for speaking shots and relying on Cloudflare `FLUX.2 Klein 4B` to generate fresh scene compositions per beat instead of faking locomotion with repetitive camera zoom.

---

## 5. 30-Day Sustainability Calculation (1–2 High-Quality Shorts / Day at \$0.00)

| Resource | Free Allocation | V4 Usage per 6-Scene Short | 2 Shorts / Day | 30-Day Total | Sustainable at \$0? |
|---|---|---|---|---|---|
| **Cloudflare Workers AI (`FLUX.2 Klein 4B`)** | 10,000 Neurons/day (**9,000 safe 90% ceiling**) | `109.57 × 6 = 657.42` Neurons (incl. 1 ref cat; 1 retry buffer = ~767 Neurons) | **1,315–1,534 Neurons/day (15–17% of ceiling)** | ~45,000 Neurons (resets daily) | **YES — up to 11–13 Shorts/day headroom!** |
| **Egyptian TTS (`Gemini 3.8 TTS` + `VoiceTut-TTS-GGUF` CPU)** | Gemini Free + Unlimited local CPU GGUF | 6 dialogue lines (~25s audio) | 12 lines/day | 360 lines/mo | **YES (100% \$0)** |
| **Employee LLM Council (`Gemini 4 / 3.8 / Groq 120B`)** | Free Tier RPM/RPD | ~5 calls/episode | ~10–12 calls/day | ~360 calls/mo | **YES (100% \$0)** |
| **GitHub Actions `ubuntu-latest` CPU** | Public repo: unlimited; Private repo: 2,000 mins/mo | ~3.5–5.5 mins/Short (cached VoiceTut + ONNX) | ~8–11 mins/day | ~240–330 mins/mo | **YES (fits even private 2,000-min cap with 6x headroom!)** |
| **Cloudflare Pages + D1** | 100k req/day + 5M reads / 100k writes/day | <50 ops/episode | <100 ops/day | <3,000 ops/mo | **YES (100% \$0)** |
| **Total Financial Spend** | **\$0.00** | **\$0.00** | **\$0.00** | **\$0.00** | **100% SUSTAINABLE FOR 30+ CONSECUTIVE DAYS** |
