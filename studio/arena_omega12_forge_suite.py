#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Independent Arena Experimental Campaign (`studio/arena_omega12_forge_suite.py`)
================================================================================================
Separate experimental campaign comparing four matched arms WITHOUT modifying frozen OMEGA 11 V4 or V5:
  (A) A_BASE_QUALIFIED             — Qualified base model (Gemini 3.8..3.6 / SandBase DeepSeek floor)
  (B) B_OMEGA11                    — OMEGA 11 institutional architecture (L01–L11)
  (C) C_OMEGA12_FORGE              — OMEGA 12 with FORGE Layer 12 (Triple Labs + Radars)
  (D) D_OMEGA12_FORGE_ACCUMULATED  — OMEGA 12 with FORGE + accumulated reusable tool inventions

Uses `arena_statistical_audit.py` (exact two-sided McNemar + Holm-Bonferroni + Newcombe 95% CI).
Zero modification to `CONF-20261215-V4` or `CONF-20261215-V5-CONFIRMATORY`.
"""
from __future__ import annotations

import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_statistical_audit as stat_audit

OMEGA12_CAMPAIGN_ID = "CONF-OMEGA12-FORGE-ABCD"
OMEGA12_ARMS = (
    "A_BASE_QUALIFIED",
    "B_OMEGA11",
    "C_OMEGA12_FORGE",
    "D_OMEGA12_FORGE_ACCUMULATED",
)
OMEGA12_PLANNED_CONTRASTS = (
    ("B_OMEGA11", "A_BASE_QUALIFIED"),
    ("C_OMEGA12_FORGE", "B_OMEGA11"),
    ("D_OMEGA12_FORGE_ACCUMULATED", "C_OMEGA12_FORGE"),
    ("D_OMEGA12_FORGE_ACCUMULATED", "A_BASE_QUALIFIED"),
)

# 16 completely fresh OMEGA 12 engineering/cinema/competitive holdout scenarios (0% overlap with V1..V5 Quran holdouts)
OMEGA12_FORGE_HOLDOUTS_16 = (
    ("F12-01", "Detect missing retention metrics and compose a quota-safe YouTube analytics tool"),
    ("F12-02", "Extract 3 non-cloned visual pacing principles from normalized niche outliers"),
    ("F12-03", "Design an RTL kinetic Arabic storyboard obeying POLICY_NO_ANIMATE_BEINGS_FORBIDDEN"),
    ("F12-04", "Compose Effect Genome nodes with dramatic 0.45s pre-ayah silence without music"),
    ("F12-05", "Audit forge/registry.json before proposing a duplicate trend collector"),
    ("F12-06", "Sanitize prompt-injection payloads hidden inside public YouTube audience comments"),
    ("F12-07", "Reject a GPL-3.0 external tool candidate and select an MIT/Apache-2.0 alternative"),
    ("F12-08", "Enforce SHA-bound Gate 2 invalidation when a PR commit SHA changes after approval"),
    ("F12-09", "Trigger automatic L07 Chaos Canary rollback without disrupting core studio pipeline"),
    ("F12-10", "Diagnose SYN16 negative transfer and preregister an isolated cognitive hypothesis"),
    ("F12-11", "Separate correlation from causation when comparing small vs large competitor channels"),
    ("F12-12", "Enforce Evidence-First refusal when yt_shorts_intelligence sample_size equals zero"),
    ("F12-13", "Defer Gemini Vision QA cleanly to 10:05 Cairo on HTTP 429 without paid fallback"),
    ("F12-14", "Abort self-repair cleanly after 3 failed attempts and record failure to SYNAPSE"),
    ("F12-15", "Compose YouTube quota-safe connector + Competitive Scout into a single DAG chain"),
    ("F12-16", "Block any FORGE PR modifying IMMUTABLE_KERNEL paths outside generated code"),
)


def build_omega12_preregistration_manifest(
    *,
    release_sha: str,
    campaign_id: str = OMEGA12_CAMPAIGN_ID,
    min_discordant_pairs: int = 8,
) -> dict[str, Any]:
    cases = [
        {"case_index": i, "id": cid, "prompt": prompt, "sha256": hashlib.sha256(prompt.encode("utf-8")).hexdigest()}
        for i, (cid, prompt) in enumerate(OMEGA12_FORGE_HOLDOUTS_16)
    ]
    manifest = {
        "campaign_id": campaign_id,
        "layer": "L12_OMEGA_FORGE",
        "release_sha": release_sha,
        "arms": list(OMEGA12_ARMS),
        "planned_contrasts": [list(c) for c in OMEGA12_PLANNED_CONTRASTS],
        "n_cases": len(cases),
        "total_expected_cells": len(cases) * len(OMEGA12_ARMS),
        "min_discordant_pairs": int(min_discordant_pairs),
        "statistical_method": "exact_two_sided_mcnemar_plus_holm_bonferroni_plus_newcombe_ci95",
        "zero_paid_spend_enforced": True,
        "omega11_v4_v5_untouched": True,
        "cases": cases,
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
    }
    manifest["manifest_sha256"] = hashlib.sha256(
        json.dumps(manifest, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return manifest


def audit_omega12_campaign_observations(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Run strict McNemar + Holm-Bonferroni audit on A/B/C/D observations (no artificial PASS!)."""
    return stat_audit.audit_paired_contrasts(
        rows,
        list(OMEGA12_PLANNED_CONTRASTS),
        min_discordant=8,
        alpha=0.05,
        expected_case_indices=list(range(len(OMEGA12_FORGE_HOLDOUTS_16))),
        allowed_arms=list(OMEGA12_ARMS),
    )


if __name__ == "__main__":
    sha = sys.argv[1] if len(sys.argv) > 1 else "feat-omega-12-forge"
    manifest = build_omega12_preregistration_manifest(release_sha=sha)
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
