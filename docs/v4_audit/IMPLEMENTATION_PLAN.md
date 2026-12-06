# P2Media V4 — Implementation Plan

1. **Phase 0 (Completed):** Audit existing repo, create rollback branch `backup/pre-v4-studio` at `7cce370`, verify official docs & licenses (`flux-2-klein-4b`, `pet-recognition-small`, `rhubarb`, `faster-whisper`, `ffmpeg`, `opencv`), generate all 5 audit docs + `DEPENDENCY_LICENSE_MANIFEST.json`.
2. **Phase 1 — Character DNA & Licensing Governance:** Create immutable `studio/character_dna_registry.json` with canonical reference separation, per-character motion/voice/appearance profiles, and multi-angle registry slots.
3. **Phase 2 — Transactional Budget Controller & State Machine (`functions/_budget-controller.js` + D1):**
   - D1 tables: `creator_budget_ledger` (atomic reserve/reconcile/release, hard 90% = 9,000 neurons/day ceiling, `$0` default budget) and `creator_production_state` (full 10-stage lifecycle + `BUDGET_BLOCKED`, `LICENSE_BLOCKED`, `QUALITY_REJECTED`, `RETRY_PENDING`, `CANCELLED`).
4. **Phase 3 — Provider-Agnostic Dynamic Visual Engine (`functions/api/scene-image.js`):**
   - Primary: `@cf/black-forest-labs/flux-2-klein-4b` (`multipart/form-data`, fixed 4-step distilled, up to 4 `input_image_0..3` character references, `576×1024`, exact tile-based neuron accounting `5.37 * input_tiles + 26.05 * output_tiles`).
   - Optional fallback: `@cf/black-forest-labs/flux-2-dev` ONLY when explicitly enabled and budget permits.
   - Zero GrabCut sticker compositing; single integrated full-bleed scene photographs.
5. **Phase 4 — Upgraded `AGT-15 مالك` Dynamic Director (`functions/api/episodes.js`):**
   - Emit full 21-field structured V4 scene direction object (`scene_id`, `narrative_purpose`, `duration`, `character_ids`, `speaker_timeline`, `dialogue`, `emotion`, `location`, `camera_angle`, `shot_type`, `pose`, `physical_action`, `reaction_beats`, `image_prompt`, `reference_selection`, `animation_tier`, `motion_intensity`, `transition`, `sound_effects`, `quality_requirements`, `fallback_strategy`), honoring strict `podcast_locked` continuity and available provider tiers (Tier C disabled on CPU).
6. **Phase 5 — `P2Motion Engine V2` (`studio/p2motion_v2.py`) & 6 Independent Hard Quality Gates (`studio/quality_gates.py`):**
   - Tier A: OpenCV Delaunay triangulation local mesh warping (feline jaw/cheeks/ears/eyes, zero black-hole distortion, zero whisker tearing), Rhubarb phonetic timing, natural blinks, subtle head & breathing curves, attention tracking toward speaker.
   - Tier B: Reusable 11-emotion procedural acting controller with per-character independent motion profiles.
   - Tier D: Multi-character speaker-timeline mask ensuring only active speaker moves lips while listeners show silent reactions.
   - Quality Gates: 6 independent evidence-based hard-fail gates (`Identity`, `Motion`, `Audio`, `Creative`, `Final Technical`, `Commercial Compliance`).
7. **Phase 6 — Automated Tests, Isolated Smoke Tests & Live Verification:**
   - Expand `tests/creator_os.test.mjs` to cover Budget Controller 90% cap, State Machine transitions, `AGT-15` 21-field schema, `flux-2-klein-4b` tile cost math, and License Gate.
   - Run real Python visual smoke tests on `p2motion_v2.py` (inspect Delaunay + ear/eye acting frames via `read_file`!) and `quality_gates.py` (run against real rendered `Run #31` MP4!).
   - Deploy to Cloudflare Pages (`origin main`) and verify live endpoints (`/api/resources`, `/api/scene-image`, `/api/episodes`).
