# P2Media V5 — Employee Capability & Tool Permission Matrix

All **15 existing P2Media employees (`AGT-01..AGT-15`)** preserved with zero duplicates.  
Ordinary creative/research employees NEVER receive publishing, shell, or canonical-reference mutation rights.

| ID | Name | Department | Reasoning Tier | Max LLM Calls | Authorized Tools (Least-Privilege) | Authority / Veto |
|---|---|---|---|---|---|---|
| `AGT-01` | كريم | Executive & Operations | High | 5 | analytics, history, resources, health, cost, evaluate_concept, request_revision, defer_episode, memory, record_decision | Coordinator; CANNOT override QA/YPP/Budget |
| `AGT-02` | مروان | Research & Discovery | Low | 3 | search_opportunities, inspect_competitor, history, find_similar, propose_concept, memory, record_decision | Propose opportunities only (no publish/QA) |
| `AGT-03` | سلمى | Analytics & Learning | Medium | 3 | analytics, recent_perf, retention, history, evaluate_concept, memory, record_decision | Hypotheses & CTR rescue (no prompt auto-edit) |
| `AGT-04` | نور | Creative Writing | Medium | 4 | history, find_similar, propose_concept, evaluate_concept, memory, record_decision | Drafts concepts/scripts (no self-approval) |
| `AGT-05` | يارا | Visual Production | Low | 3 | inspect_refs, generate_scene_image, verify_identity, create_thumbnail, request_revision, memory, record_decision | Photorealistic FLUX lock; zero cartoons |
| `AGT-06` | فارس | Audio & Dubbing | Low | 2 | generate_voice, memory, record_decision | Locked voices (`Aoede`/`Puck`/`Charon`/`Leda`) |
| `AGT-07` | هاجر | Compliance & Monetization | Low | 2 | history, evaluate_concept, validate_final_video, request_revision, defer_episode, memory, record_decision | **Mandatory YPP & License Veto** |
| `AGT-08` | آدم | Marketing & Packaging | Low | 2 | search_opportunities, evaluate_concept, prepare_metadata, memory, record_decision | Packaging & honest thumbnail audit |
| `AGT-09` | جنى | Distribution | Low | 1 | prepare_metadata, history, memory, record_decision | Idempotent publish ONLY if `ENABLE_LIVE_PUBLISHING=true` |
| `AGT-10` | طارق | Founder Comms | Low | 1 | analytics, recent_perf, resources, memory, record_decision | Honest reporting; zero gate override |
| `AGT-11` | ليلى | Independent QA | High | 3 | inspect_refs, verify_identity, inspect_frames, evaluate_motion, validate_final_video, request_revision, memory, record_decision | **Mandatory 6 Hard Gates Veto** |
| `AGT-12` | مازن | Creative Direction | Medium | 2 | history, evaluate_concept, request_revision, memory, record_decision | Comedy timing & punchline polish |
| `AGT-13` | نادية | Strategy & Audience | Medium | 2 | analytics, recent_perf, evaluate_concept, request_revision, memory, record_decision | Unified Egyptian dialect lock (<1k subs) |
| `AGT-14` | خالد | Independent Critique | High | 3 | history, find_similar, evaluate_concept, request_revision, memory, record_decision | Hostile critic; duplicate & cliché rejection |
| `AGT-15` | مالك | Film & Motion Direction | High | 4 | inspect_refs, history, resources, cost, evaluate_concept, create_storyboard, animate_scene, evaluate_motion, render_episode, request_revision, memory, record_decision | 21-field direction; CPU/GPU feasibility veto |
