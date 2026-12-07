# P2Media V5 — Creative Investment Committee & Video Selection Intelligence

- **Implementation**: `intelligence/workflows/creative_committee.py` (`CreativeConcept`, `CreativeInvestmentCommittee`)
- **Rubric Weights (Non-Negotiable 100% Sum)**:
  - `opening_hook`: `20%`
  - `comedic_potential`: `20%`
  - `audience_relevance`: `15%`
  - `originality`: `15%`
  - `character_personality_consistency`: `10%`
  - `production_feasibility`: `10%`
  - `replay_and_ending_potential`: `10%`

## Independent Multi-Role Veto & Challenge Flow
1. **AGT-07 (Hager — YPP & Policy)**: Hard-blocks any Made-for-Kids, copyrighted, unsafe, or non-monetizable concept before scoring.
2. **AGT-01 (Karim — CEO & Budget)**: Computes exact Cloudflare Neuron cost (`scene_count × 109.57`) against live remaining ceiling and blocks over-budget concepts (`QUOTA_INSUFFICIENT`).
3. **AGT-15 (Malek — Director)**: Rejects concepts requiring physical stunts/parkour/explosions when Cloud GPU is unavailable (`ANIMATION_INFEASIBLE_CPU`).
4. **AGT-14 (Khaled — Independent Critic)**: Rejects near-duplicates (`historical_similarity >= 0.62` -> `DUPLICATE_CONCEPT`), challenges unsupported viral claims from `AGT-02`, and flags weak opening hooks.
5. **AGT-08 (Adam — Growth/SEO)**: Validates title-hook alignment and flags clickbait mismatches.

## Live & Shadow Mode Evidence
- **Live Shadow Mode (`adk_shadow_report.json`, `CIC-5FB83337`)**:
  - Compared `CON-SHADOW-01` (*سمبو وبندق حاولوا يصلحوا الغسالة الأوتوماتيك*, `8.55/10`, `657.42` Neurons, `HIGH` CPU feasibility) vs `CON-SHADOW-02` (*زوزو عملت قفزة شقلبة في مطاردة عربيات*, rejected `ANIMATION_INFEASIBLE_CPU`).
- **Live Unscripted Day 001 (`P2MEDIA_V5_AUTONOMOUS_DAY_001`)**:
  - Evaluated 3 competing concepts grounded in live Cloudflare Morning Council `CMTG-9DD26E79` (`12` D1 memory items + `5` live Egypt YouTube autocomplete signals). Selected **`CON-LIVE-SHORT-1` (`اختفاء مفاجئ للأكل من الثلاجة`, `8.55/10`)** while rejecting the CPU-infeasible stunt trap, producing live episode **`EP-70AE2E12` («جريمة في التلاجة.. البصمة كشفت الحرامي!»)**.
