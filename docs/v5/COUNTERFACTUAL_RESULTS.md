# P2Media V5 — 8 Counterfactual Planning Scenarios (A–H)

- **Source**: `tests/adk/test_adk_suite.py` (`metrics_v5_suite.json`)
- **Mode**: `SIMULATED_ONLY` (controlled state injection into real `P2MediaADKOrchestrator` & `CreativeInvestmentCommittee`)
- **Result**: **`8 / 8 PASS`**

| Scenario | Image Neurons | LLM Cap | GPU Available | Activated Agents | Target Episodes | Decision Status | Selected Concept |
|---|---:|---:|---|---:|---:|---|---|
| **A** — High quota & reliable | `9000.0` | `35` | `false` | `7` | `2` | `SELECTED` | `CON-STD` |
| **B** — Only 20% image quota | `1800.0` | `35` | `false` | `4` (lean crew) | `2` | `SELECTED` | `CON-STD` |
| **C** — Low Gemini capacity | `9000.0` | `12` | `false` | `4` (lean crew) | `1` | `SELECTED` | `CON-STD` |
| **D** — Poor recent retention | `9000.0` | `35` | `false` | `7` | `2` | `SELECTED` | `CON-STD` |
| **E** — No external trends | `9000.0` | `35` | `false` | `7` | `2` | `SELECTED` | `CON-STD` |
| **F** — Animation priority + GPU | `9000.0` | `35` | `true` | `7` | `2` | `SELECTED` | `CON-STD` |
| **G** — Best concept infeasible on CPU | `9000.0` | `35` | `false` | `7` | `0` | `ALL_CONCEPTS_REJECTED_REQUEST_REVISION` | `null` |
| **H** — All providers unavailable (`0` neurons) | `0.0` | `35` | `false` | `4` | `0` | `ALL_CONCEPTS_REJECTED_REQUEST_REVISION` | `null` |

### Behavioral Verification Summary
- Under resource pressure (**B**, **C**, **H**), the orchestrator automatically drops from `7` planning agents down to the lean `4`-agent core (`AGT-01`, `AGT-04`, `AGT-14`, `AGT-15`) and scales down daily episode targets rather than blindly executing.
- When the highest-scoring concept is physically infeasible on CPU without Cloud GPU (**G**), or when all providers are exhausted (**H**), the committee refuses to push an unrenderable episode (`target_episodes=0`, `ALL_CONCEPTS_REJECTED_REQUEST_REVISION`).
