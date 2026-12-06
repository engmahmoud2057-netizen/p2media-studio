# P2MEDIA V4 — BRUTALLY HONEST ENGINEERING AUDIT REPORT (FOR EXTERNAL AI / CHATGPT REVIEW)

**Repository:** `engmahmoud2057-netizen/p2media-studio` (`creator_os/`, live deploy: `https://p2media-studio.pages.dev`)  
**Channel:** `@ZozoAndCrew` (4 recurring cat characters: Zozo, Sambo, Bondoq, Tota — 100% Egyptian Cairo Arabic)  
**Date:** 2026-12-06 | **Active Budget Spent:** `\$0.00` | **Primary Infrastructure:** GitHub Actions `ubuntu-latest` CPU + Cloudflare Pages/D1/Workers AI + Gemini/Groq Free Tiers

---

## 1. WHAT IS ACTUALLY BUILT, VERIFIED & WORKING TODAY (REAL EVIDENCE ONLY)

1. **Multi-Agent Employee Organization (15 Agents `AGT-01..AGT-15`, Zero Duplication):**
   - Full token headroom upgraded across every employee (`2048–8192` output tokens; eliminated mid-word thinking-token starvation).
   - Persistent 2-layer D1 institutional memory (BM25 Arabic retrieval + pinned directives).
   - Live Executive Council (`CMTG-6C701E08`) autonomously decides daily Shorts + weekly Podcast schedule (decided: **2 Shorts/day** + **Weekly Podcast every Saturday 20:00 Cairo time**).
   - Live Shorts episode (`EP-C431EE1F` — *«فضيحة شواية فيصل السرية»*) & live Long-Form Podcast (`EP-1E1B8539`, 150 words, `khaled_score: 9.5/10`, `ypp_score: 100/100`, `podcast_locked: true`, 0 image neurons spent).
   - `AGT-15 مالك` outputs a 21-field structured V4 scene direction contract per beat (`scene_id`, `emotion`, `character_ids`, `speaker_timeline`, `camera_angle`, `shot_type`, `pose`, `physical_action`, `reaction_beats`, `image_prompt`, `reference_selection`, `animation_tier`, `motion_provider`, `motion_intensity`, `transition`, `sound_effects`, `quality_requirements`, `fallback_strategy`, etc.).

2. **Visual Generation Architecture (`@cf/black-forest-labs/flux-2-klein-4b` + D1 Budget Controller):**
   - Verified official Cloudflare Workers AI Apache-2.0 model: fixed 4-step distilled (no `steps` parameter), up to 4 multi-reference `input_image_0..3`, `576×1024` default.
   - Exact verified neuron cost: `5.37` input + `26.05` output per `512×512` tile = **`109.57` Neurons/scene** with 1 ref cat (~13 complete 6-scene Shorts/day inside the 9,000-Neuron 90% ceiling!).
   - Atomic D1 reservation/reconciliation/release (`functions/_budget-controller.js`) + Persistent Production State Machine (`PLANNED -> ... -> PUBLISHED` with idempotent publish lock).
   - **Verified Live Today:** Live probe hit Cloudflare `4006` (prior quota exhausted under older `flux-2-dev` earlier today) -> returned `BUDGET_BLOCKED` cleanly and released `reserved_neurons` back to `0` (`used_neurons: 0`, `remaining_neurons: 9000`, `budget_usd_limit: 0`) with zero paid fallback.

3. **P2Motion Engine V2 (CPU-Compatible, 100% Apache-2.0/MIT/BSD):**
   - **Tier A (Active):** 28-point OpenCV `Subdiv2D` Delaunay facial mesh warping (jaw/lips/cheeks/ears/brows/chest breathing) + warm rose feline interior (zero black-hole distortion, zero stretched whiskers) + Rhubarb phonetic visemes + **SciPy Savitzky-Golay temporal motion curve smoothing** (`smooth_motion_trajectory`) + eye gaze tracking + sampled-fur blinking.
   - **Tier B (Active):** 11-emotion procedural acting controller (`suspicion`, `surprise`, `anger`, `embarrassment`, `curiosity`, `fear`, `happiness`, `boredom`, `sarcasm`, `listening`, `comedic_anticipation`) + per-character DNA motion profiles (`studio/character_dna_registry.json`, `auto_promote_generated_frames: false`).
   - **Tier D (Active):** Multi-character active-speaker isolation (`is_active_speaker` verified: silent cats keep mouths closed while blinking/breathing).
   - **Measured Local CPU Speed:** `33.9 ms/frame` (~29.5 FPS) on 540×960 portrait mesh; full 6-scene `1080×1920 @ 30fps` (`25.13s`, 754 frames, Cairo RTL karaoke subtitles, Stereo `-12.0 dBFS` mastered audio) rendered locally in `168.23s` -> **`EP-C431EE1F_faisal_fish_grill_v4_playable.mp4` (`5.16 MB`)**.

4. **Egyptian Voice Pipeline (Preserved & Hardened):**
   - Primary: `gemini-3.8-flash-tts` -> automatic failover `gemini-3.8-flash-lite-tts` (`/v1beta/interactions`, `speech_metadata.style`, `<gasp>/<sigh>/<short pause>`, 4 locked character voices `Aoede/Puck/Charon/Leda`).
   - Backup: Unlimited `\$0` `VoiceTut-TTS-GGUF` (Apache-2.0, `audio.cpp v0.9.7` CPU cached on GitHub Actions, verified `92/100 PASS` in Run #28).
   - **Real Bugs Found & Fixed During Live Local Render Today:**
     - Bug 1: `prepare_egyptian_tts_text` had `maxOutputTokens: 400`, which caused Gemini thinking tokens to truncate Arabic sentences mid-word before TTS. Fixed permanently (`maxOutputTokens: 1600`, `finishReason != MAX_TOKENS`, exact stripped-diacritic word count & >=90% length validation).
     - Bug 2: Gate 3 (`evaluate_audio_gate`) only checked silence/clipping, missing truncated speech and quiet raw audio (`-17.5 dBFS`). Fixed permanently: Gate 3 now enforces `active_dbfs >= -21 dBFS` AND spoken duration vs Arabic word count (`>= 0.22s/word` for >=6-word lines).
     - Bug 3: `stripForbidden` in `episodes.js` lacked word boundaries, stripping `دم` inside `دماغكم`. Fixed with strict word boundaries.
     - Bug 4: Gate 1 (`evaluate_character_identity_gate`) initially flagged jet-black Sambo in golden-hour sunset/fire scenes as "orange fur" because the ROI included sky/fire background. Fixed by tightening face ROI (`[0.28:0.62, 0.30:0.70]`) and requiring `dark_ratio < 0.28` alongside `orange_ratio > 0.35` (verified: real Sambo sunset PASSES; orange Bondoq masquerading as Sambo STILL HARD-FAILS with `77% orange, dark=7%`).

5. **6 Independent Hard Quality Gates + 36 Automated Tests:**
   - **36/36 Node tests PASS** (16 core + 20 adversarial tests + full production-day simulation with 502 retry, remote GPU outage CPU fallback, concurrency ceiling, duplicate publish idempotency, license block).
   - **6/6 Hard Gates PASS (`QA_APPROVED`)** on the real rendered `25.13s` `EP-C431EE1F` MP4 (`character_identity`, `motion`, `audio`, `creative`, `final_technical`, `commercial_compliance`).
   - **3 Negative Hard-Fail Proofs Verified:** Wrong cat -> `QUALITY_REJECTED`; Restricted `LivePortrait`/`CatFLW` -> `LICENSE_BLOCKED`; 2.0s frozen video -> `QUALITY_REJECTED`.

---

## 2. BRUTALLY HONEST LIMITATIONS & WHAT IS *NOT* POSSIBLE / DISABLED TODAY

1. **No Arbitrary 3D Full-Body Locomotion on CPU (Honest Tier C Ceiling):**
   - `P2Motion Engine V2` delivers clean, believable **2.5D facial acting & talking** (Delaunay jaw/lips/ears/brows/eyes/breathing + camera framing), NOT full-body generative video (cats walking across rooms, jumping onto counters, or turning 180°).
   - **Why Tier C Generative Video Is Strictly Disabled:**
     - `LivePortrait` & `JoyVASA`: Restricted/non-commercial `X-Pose` animal weights + requires NVIDIA CUDA GPU (**LICENSE_BLOCKED & HARDWARE_BLOCKED**).
     - `CatFLW`: Academic non-commercial dataset restriction (**LICENSE_BLOCKED**).
     - `LTX-2`, `MLX-Video`, `MFLUX`: Require 24GB+ NVIDIA GPU or Apple Silicon unified memory — absent on GitHub `ubuntu-latest` CPU (**HARDWARE_BLOCKED**).
     - `Real-ESRGAN`: Takes ~15–40s per frame on 2-core GitHub CPU (>3 hours per 25s Short -> exceeds 25-min timeout -> **CPU_BENCHMARK_REJECTED**).
     - **Modal Remote GPU (`Wan2.2-TI2V-5B`, Apache-2.0):** Technically the best quality-to-cost remote GPU option (`\$30/mo` Starter credits, `L4` at `\$0.000222/s`), **but strictly KEPT DISABLED** because Modal Starter requires a Stripe credit card on file and no owner-verified `\$0` Spend Limit / Modal token exists yet.
     - **Google Colab:** Rejected for unattended production (interactive session limits, disconnects).

2. **Current Unverified / Pending Live Production Steps:**
   - **Live Cloudflare `FLUX.2 Klein 4B` visual output not yet inspected on production** because Cloudflare's free daily 10,000 neurons were already exhausted earlier today (`4006`) under old `flux-2-dev`; resets automatically at **00:00 UTC (02:00 AM Cairo)**. (The local test MP4 `EP-C431EE1F` used locally generated 9:16 scenes matching AGT-15's exact prompts while waiting for the 02:00 AM reset.)
   - **First live GitHub Actions `ubuntu-latest` V4 run** (testing `open-noodle/pet-recognition-small` ONNX 89MB + `FLUX.2 Klein 4B` + `P2Motion V2` + `SciPy` + `Rhubarb` + `faster-whisper` together on the actual runner) must be triggered right after the 02:00 AM Cairo Cloudflare neuron reset.
   - **External Account Wiring Still Pending Owner Action:**
     - GitHub Secret `GEMINI_API_KEY` update paused on GitHub's "Verify via email" sudo modal.
     - YouTube Data API v3 OAuth (`YOUTUBE_CLIENT_ID/SECRET/REFRESH_TOKEN`) & Telegram bot tokens not yet connected for hands-off auto-publishing.
   - **Multi-Character Same-Frame Lip-Sync (`Tier D`):** Speaker-isolation logic is built and unit/visually verified per face, but current `animate_zozo_scene.py` Vision landmark detection tracks **1 primary speaking cat per shot**; multi-cat same-frame tracking (detecting 2–4 cat faces simultaneously in one shot) is NOT yet wired for automated multi-face bounding boxes.
   - **LLM Fallback Quality Gap:** When Gemini Free Tier hits RPM limits and falls back to Groq (`openai/gpt-oss-120b`), Egyptian dialect naturalness is strong (`9.5/10` on Podcast example) but occasionally produces minor spelling quirks (`دري عليا` / `حصلين`) or calls out `45-minute` podcasts in strategy text when our current 6-chapter TTS pipeline actually produces ~1.5–3 minute mini-podcasts (we should align strategy expectations with real renderable 2–4 minute podcast episodes!).

---

## 3. REALISTIC NEXT QUESTIONS FOR ARCHITECTURAL REVIEW (CHATGPT)
1. Once Cloudflare resets at 02:00 AM Cairo, we will benchmark real `FLUX.2 Klein 4B` multi-reference cat identity consistency (`input_image_0..3`) across 6 dynamic Cairo scenes using `open-noodle/pet-recognition-small` ONNX cosine similarity.
2. For true multi-cat shots (2+ cats talking in the same frame), should we add a lightweight Apache-2.0 cat-head detector ONNX before `P2Motion V2` Tier D, or keep fast single-speaker shot/reverse-shot editing (which matches real sitcom/YouTube Shorts retention)?
3. Should the weekly Saturday 20:00 Cairo Podcast target **2–4 minute tight comedic mini-podcasts** (8–12 chapters, 100% feasible on GitHub CPU + Gemini/VoiceTut TTS at `\$0`) rather than unrealistic 45-minute videos?
