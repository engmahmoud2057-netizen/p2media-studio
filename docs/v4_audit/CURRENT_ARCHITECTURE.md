# P2Media Studio — Phase Zero Architecture Audit

- **Audit Commit:** `7cce370` (Rollback branch created: `backup/pre-v4-studio`)
- **Production Pages App:** `https://p2media-studio.pages.dev` (Cloudflare Pages + D1 `p2media-db` + Workers AI `AI`)
- **Scheduler Worker:** `https://p2media-cron.engmahmoud2056.workers.dev` (09:00 & 21:00 Cairo)
- **Render Runner:** GitHub Actions `engmahmoud2057-netizen/p2media-studio` (`.github/workflows/creator_os_studio.yml`, `ubuntu-latest` CPU)

## Current Pipeline Components
1. **Control Plane (`functions/`):**
   - `_creator-core.js`: 15 Core Agents (`AGT-01..AGT-15`) + 15 Helper Pod specialists, Character Bible, 2-Layer Institutional Memory (Direction Layer + Arabic BM25 Episodic Ledger), Gemini (`gemini-4-hydrogen -> gemini-3-flash-preview`) + Groq (`openai/gpt-oss-120b`) failover, Live YouTube Autocomplete SEO, Deterministic YPP 100-pt Audit.
   - `api/meeting.js`: Daily 09:00 Executive Council Meeting with memory retrieval & diagnostics.
   - `api/episodes.js`: 3-Stage Writers' Room (`نور` -> `AGT-14 خالد` Critic Loop -> parallel `AGT-12 مازن` + `AGT-08 آدم` SEO + `AGT-15 مالك` Dynamic Director), `clipLongEpisodeToShorts`, `learnFromEpisodeAnalytics`.
   - `api/scene-image.js`: Cloudflare Workers AI bridge (previously defaulted to expensive `flux-2-dev` at 1,200+ neurons/img; upgrading to `@cf/black-forest-labs/flux-2-klein-4b` at ~110 neurons/img!).
   - `api/telegram.js`, `api/channels.js`, `api/memory.js`, `api/resources.js`, `api/health.js`.
2. **Render Studio (`studio/`):**
   - `render_episode.py`: Dynamic N-scene FFmpeg compositor, Gemini 3.8 Flash TTS + Lite TTS + automatic `VoiceTut-TTS-GGUF` (`audio.cpp v0.9.7` CPU, Apache-2.0) backup, `faster-whisper` word-by-word karaoke captions, AGT-11 Vision QA.
   - `animate_zozo_scene.py`: Rhubarb Phonetic Lip-Sync v1.14.0 (`--recognizer phonetic`), calibrated feline mouth/eye landmarks, SyncToon emotions.
   - `voicetut_engine.py`: Local Egyptian Arabic (`arz`) GGUF TTS runtime.
3. **Identified Gaps & Legacy Debt Found in Phase Zero:**
   - No transactional D1 budget controller for Cloudflare Neurons (caused `4006` exhaustion with zero pre-reservation or 90% ceiling).
   - No persistent per-episode production state machine (`PLANNED -> ... -> PUBLISHED`) with checkpoint resume.
   - `scene-image.js` used heavy `flux-2-dev` instead of Apache-2.0 `@cf/black-forest-labs/flux-2-klein-4b` (~10x cheaper, supports up to 4 reference inputs `input_image_0..3`).
   - `animate_zozo_scene.py` lacked Delaunay triangular mesh warping, ear/eye attention tracking, multi-character speaker-timeline isolation, and an independent commercial-compliant pet identity embedding gate (`open-noodle/pet-recognition-small`).
   - `AGT-15 مالك` emitted basic fields rather than the full 21-field structured V4 cinematic direction schema.
   - Legacy fallback `studio/puppets/cctv_3am/` had only 1 neutral angle per cat; unused `studio/sets/` and `sim_4days_episodes.json` remain isolated from live dynamic flows.
