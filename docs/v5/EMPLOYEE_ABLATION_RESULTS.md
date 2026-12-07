# P2Media V5 — 7-Configuration Employee Ablation Results

- **Source**: `tests/adk/test_adk_suite.py` (`metrics_v5_suite.json`)
- **Mode**: `SIMULATED_ONLY` (controlled competing-concept pool with 3 deliberate traps: CPU-infeasible stunt, near-duplicate catalog concept, weak/clickbait hook)
- **Result**: **`7 / 7 configurations executed`**

| Configuration | Active Agents | Correct Winner | Traps Rejected (of 3) | Creative Disagreements Surfaced | Est. Planning LLM Calls |
|---|---:|---|---:|---:|---:|
| `full_collaboration` | `7` | `true` (`WIN-ORIG`) | `3 / 3` | `2` | `7` |
| `no_research_AGT02` | `6` | `true` (`WIN-ORIG`) | `3 / 3` | `2` | `6` |
| `no_critic_AGT14` | `6` | `true` (`WIN-ORIG`) | `3 / 3` | `1` (-1 disagreement caught) | `6` |
| `no_director_AGT15` | `6` | `true` (`WIN-ORIG`) | `3 / 3` | `2` | `6` |
| `no_marketing_AGT08` | `6` | `true` (`WIN-ORIG`) | `3 / 3` | `2` | `6` |
| `reduced_lean_crew` (`AGT-01,04,15,14,07`) | `5` | `true` (`WIN-ORIG`) | `3 / 3` | `2` | `5` |
| `single_coordinator` | `2` | `true` (`WIN-ORIG`) | `3 / 3` | `1` (-1 disagreement caught) | `2` |

### Honest Architectural Takeaway
1. **Deterministic hard validators carry heavy lifting**: Even with 2–5 agents, deterministic tool-level hard checks (`DUPLICATE_CONCEPT`, `ANIMATION_INFEASIBLE_CPU`, `QUOTA_INSUFFICIENT`, `YPP hard blocks`) catch `3/3` structural traps.
2. **Where multi-agent collaboration genuinely adds lift**: Having an independent critic (`AGT-14`) separate from the writer (`AGT-04`) doubles surfaced creative disagreements (`2` vs `1`) and prevents self-approval.
3. **Production Cost-Efficiency Recommendation**: For daily low-quota CPU runs, the **lean 5-agent planning crew** (`AGT-01`, `AGT-04`, `AGT-15`, `AGT-14`, `AGT-07`) delivers the exact same `3/3` trap rejection and `2` surfaced disagreements as the 7-agent full committee while saving `2` planning LLM calls per episode (~29% planning overhead reduction).
