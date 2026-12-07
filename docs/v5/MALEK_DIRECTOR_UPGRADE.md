# P2Media V5 — AGT-15 Malek Director Upgrade (Photorealistic Real-Cat Lock)

- **Implementation**: `intelligence/workflows/creative_committee.py` (`malek_direct_adk_storyboard`) + V4 visual enforcement (`functions/api/scene-image.js`, `studio/quality_gates.py`)

## Key Director Upgrades Over V4
1. **21-Field Structured Storyboard Contract**: Every scene outputs explicit `location_name_ar`, `location_prompt_en`, `wardrobe_and_props`, `pose`, `physical_action`, `expression`, `gaze_direction`, `camera_angle`, `shot_type`, `lighting_tint`, `motion_capability_required`, `motion_engine_assigned`, `continuity_anchors`, `reference_role`, `photorealism_lock`, `image_prompt`, `voice_acting_direction`, `subtitle_hook_words`, `estimated_duration_sec`, `character_id`, and `scene_index`.
2. **Founder Non-Negotiable Visual Lock**:
   - Canonical real cat photos (`studio/characters/{zozo,sambo,bondoq,tota}.jpg`) are passed **strictly** as `reference_role: "identity_conditioning_only"` (`input_image_0..3` in FLUX.2 Klein 4B).
   - Every prompt enforces `"100% real-life candid 35mm DSLR photograph (STRICTLY REAL PHOTOREALISTIC LIVE CAT, ZERO cartoon, ZERO Pixar, ZERO 3D render)"` so Zozo's exact calico coat, Bondoq's ginger-white coat, Sambo's jet-black coat, and Tota's Siamese features remain untouched across brand-new dynamic Cairo locations.
   - Zero static podcast/office reference fallbacks permitted; Gate 1 hard-fails any scene duplicating a static reference image (`174816f` + V5 lock).
3. **Physics-Aware Motion Routing**:
   - Dialogue, kitchen comedy, and expressive reactions route to **CPU `P2Motion V3 Hybrid`** (`Depth-Anything-V2-Small` ONNX + 40-pt full-body cage + audio-driven lip-sync + eyelid blink) at `\$0.00`.
   - Full-body stunts/dance require verified Cloud GPU quota (`Wan2.2-Fast` ZeroGPU or Kaggle `2x T4`); if unavailable, Malek either vetoes the stunt before FLUX spend or fails over cleanly without silent quality degradation.
