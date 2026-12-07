# P2Media V5 — Phase Zero Audit: Existing Agent Architecture

**Audit Date:** 2026-12-07  
**Verified Repository HEAD (at branch point):** `a949b80` (`main` / `origin/main`) — 10 commits ahead of referenced `76827e0`.  
**Rollback Branch:** `backup/pre-v4-studio` (`7cce370`)  
**Isolated V5 Branch:** `feature/v5-adk-intelligence`  
**Hard Additional Spend Limit:** `\$0.00`  

---

## 1. Verified Live Infrastructure (Preserved 100%)
- **Cloudflare Pages + Workers AI + D1 (`https://p2media-studio.pages.dev`):**
  - `functions/_creator-core.js`: 15 registered employees (`AGT-01..AGT-15`) + 15 helper personas (`TASK_HELPER_PODS`), Canonical Character Bible (`ZOZO_CANONICAL_CHARACTER_BIBLE` — real photorealistic cats Zozo, Sambo, Bondoq, Tota; ZERO cartoons), YPP 100-pt Monetization Audit, Live YouTube Egypt Autocomplete SEO, 2-Layer D1 Memory (`Direction Layer` + BM25 `Episodic Ledger`).
  - `functions/_budget-controller.js`: Atomic D1 `90%` daily ceiling (`9,000 / 10,000` Neurons/day for `@cf/black-forest-labs/flux-2-klein-4b`, `109.57` Neurons per `576×1024` multi-ref scene), dynamic per-employee token allocator (`allocateDynamicTokenBudget`), persistent production state machine (`PLANNED -> ... -> PAUSED_QUOTA -> PUBLISHED` with idempotent publish lock).
  - `functions/_gpu-budget-controller.js` + `functions/api/gpu-budget.js`: Fail-closed `$0` Cloud GPU resource manager (HF ZeroGPU `270s/day`, Kaggle `30h/wk`, Modal `$25/mo` ceiling strictly blocked unless `$0` Spend Limit verified).
  - `functions/api/scene-image.js`: Multi-reference (`input_image_0..3`) FLUX.2 Klein 4B generator enforcing `reference_role: "identity_conditioning_only"`, rejecting missing `AGT-15` director prompts (`HTTP 400 MISSING_DIRECTOR_PROMPT`), returning `prompt_sha256`.
  - `functions/api/episodes.js` & `functions/api/meeting.js`: Daily executive council + Stage 1 (Nour/Yara/Fares) -> Stage 2 (Khaled iterative critic loop) -> Stage 3 parallel (Mazen comedy + Adam SEO + Malek 21-field storyboard) -> Hager YPP self-healing + `PAUSED_QUOTA` checkpoint/resume.
- **GitHub Actions `ubuntu-latest` CPU Studio (`studio/`):**
  - `studio/render_episode.py`: End-to-end TTS (`gemini-3.8-flash-tts` -> `gemini-3.8-flash-lite-tts` -> `VoiceTut-TTS-GGUF`), Rhubarb phonetic lip-sync, `faster-whisper` word karaoke, Playwright Cairo overlays, FFmpeg 1080×1920 @ 30fps, 6 Hard Quality Gates, `PAUSED_QUOTA` halt/resume, `decision_trace_{EP}.json`.
  - `studio/animate_zozo_scene.py`, `p2motion_v2.py`, `p2motion_v3.py`: Fail-closed dynamic scene generator (zero silent static-reference fallbacks!), 40-pt feline Delaunay cage + spring physics + `Depth-Anything-V2-Small` ONNX neural 2.5D parallax + Farneback optical-flow interpolation + `cloud_gpu_client.py` (HF ZeroGPU Wan2.2-Fast / Kaggle T4×2).
  - `studio/quality_gates.py`: 6 Independent Hard Quality Gates (Identity + Anti-Static-Reference/Duplicate Guard, Motion/Frozen-Frame, Audio Completeness/Loudness, Creative Banlist, Final Technical, Commercial Compliance).

---

## 2. Existing 15 Registered Employees (`AGT-01..AGT-15`)
| ID | Name | Role | Current V4 Execution Mechanism |
|---|---|---|---|
| `AGT-01` | كريم | Channel CEO & Resource Orchestrator | `meeting.js` council prompt + `_budget-controller.js` + `_gpu-budget-controller.js` |
| `AGT-02` | مروان | Outlier & Trend Radar | Prompted inside `meeting.js` + YouTube autocomplete hints (no standalone tool loop) |
| `AGT-03` | سلمى | Analytics & CTR Scientist | `rescueSingleEpisodeCtr` + `learnFromEpisodeAnalytics` (deterministic + single Gemini call) |
| `AGT-04` | نور | Viral Comedy Scriptwriter | Stage 1 script generation in `episodes.js` |
| `AGT-05` | يارا | Character Visual & Identity Director | `scene-image.js` multi-ref lock + `yara_vision_cast_character_clip` + Gate 1 |
| `AGT-06` | فارس | Multi-Voice & Acting Director | `prepare_egyptian_tts_text` + `build_acting_performance` + `synthesize_character_voice` |
| `AGT-07` | هاجر | YPP Monetization & Policy Gatekeeper | `runYppMonetizationAudit` (deterministic 100-pt) + `selfHealEpisodeForYpp` |
| `AGT-08` | آدم | Live SEO & Tags Researcher | `researchLiveTagsAndHashtags` (YouTube Egypt Suggest + Gemini) |
| `AGT-09` | جنى | Multi-Platform Publisher & Community | `upload_to_youtube_resumable` + `upload_to_tiktok_v2` (disabled in experiments) |
| `AGT-10` | طارق | Human Telegram Channel GM | `functions/api/telegram.js` + `notify_tarek_telegram` |
| `AGT-11` | ليلى | Multimodal Video & Lip-Sync QA Lead | `audit_rendered_video_qa` + `run_all_six_hard_gates` |
| `AGT-12` | مازن | Comedy & Punchline Director | Stage 3 `evaluateAndSharpenComedy` |
| `AGT-13` | نادية | Algorithm & Dialect Strategist | `evaluateAlgorithmAudienceFit` (deterministic dialect lock < 1,000 subs) |
| `AGT-14` | خالد | Hostile Street Comedy Critic | Stage 2 `roastAndSelectWithKhaled` (2-round critic loop) |
| `AGT-15` | مالك | Dynamic Film & Motion Director | Stage 3 `directEpisodeVisualStoryboard` (21-field contract + motion_selection + GPU/CPU router) |

---

## 3. Verified Model & Quota Stack
- **Primary LLM Models (`_creator-core.js`):** `gemini-4-hydrogen` -> `gemini-4-neon` -> `gemini-4-carbon` -> `gemini-3.6-flash` -> `gemini-3.8-flash` -> `gemini-3-flash-preview` (fallback: Groq `openai/gpt-oss-120b`).
- **Google ADK Recommendation:** **`google-adk==2.16.0` (Python, Apache-2.0, requires Python >= 3.11)** running in GitHub Actions `ubuntu-latest` CPU (Python 3.11) and calling existing authenticated Cloudflare Workers/D1 APIs as validated `FunctionTool` adapters. TypeScript `@google/adk` (`2.5.0`) is NOT deployed into Cloudflare Workers to avoid Node.js runtime incompatibilities and bundle bloat.
