# P2Media V4 — Technical Risks & Mitigations

1. **Cloudflare Workers AI Free Neuron Exhaustion (`Error 4006`):**
   - *Risk:* Unbudgeted calls or using `flux-2-dev` (~1,200 neurons/img) exhausts 10,000 daily free neurons in <9 images.
   - *Mitigation:* Switch primary to Apache-2.0 `@cf/black-forest-labs/flux-2-klein-4b` (~109.57 neurons per 576×1024 image with 1 input reference = ~82 scenes/day!) + atomic D1 transactional budget reservation capped strictly at 9,000 neurons/day (90% ceiling, 1,000 reserve).
2. **Commercial Licensing Risk on Research/Tier-C Models:**
   - *Risk:* `LivePortrait` (`NOASSERTION`/non-commercial animal weights), `CatFLW` (research dataset), `X-Pose`, and `JoyVASA` (depends on LivePortrait) carry non-commercial restrictions or require NVIDIA CUDA GPUs absent on GitHub-hosted CPU runners.
   - *Mitigation:* Hard-disable Tier C and CatFLW in `DEPENDENCY_LICENSE_MANIFEST.json` and enforce `Commercial Compliance Gate` (`LICENSE_BLOCKED`). Use 100% Apache-2.0 / MIT / BSD Tier A (`OpenCV` Delaunay warping + `Rhubarb` + calibrated anatomical anchors) + Tier B procedural acting.
3. **Identity Drift in Multi-Generation Episodes:**
   - *Risk:* Reusing AI-generated frames as input references for subsequent scenes causes rapid fur/eye drift.
   - *Mitigation:* Immutable `character_dna_registry.json` storing canonical references strictly separate from episode artifacts; generated frames are NEVER promoted to canonical references automatically.
4. **Whole-Image Embedding False Positives in Multi-Character Scenes:**
   - *Risk:* Whole-frame similarity fails when 2+ cats appear or when background dominates pixels.
   - *Mitigation:* Per-character face/region crop verification in `Character Identity Gate` using calibrated positive/negative thresholds (`open-noodle/pet-recognition-small` ONNX when installed + calibrated fur/eye regional signature checks), distinguishing detector failure from identity mismatch.
5. **GitHub Actions Ephemeral Runner Interruptions & Duplicate Publishing:**
   - *Risk:* Mid-render timeouts or retries could regenerate assets or double-upload to YouTube.
   - *Mitigation:* Persistent D1 episode state machine (`PLANNED -> ... -> PUBLISHED`), disk asset caching (`tts_cache`, `visual_cache`), and idempotent publish keys.
6. **External Research Prompt Injection:**
   - *Risk:* Untrusted Google Trends / YouTube Autocomplete strings injected directly into LLM prompts.
   - *Mitigation:* Strict sanitization & XML-style data fencing treating external strings as inert untrusted data.
