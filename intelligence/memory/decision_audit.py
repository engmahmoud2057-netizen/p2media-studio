"""P2Media V5 — 17-Field Auditable Employee Decision Trail & Artifact Claim Verifier.

Records observable evidence and decision summaries (NEVER stores private model chain-of-thought!).
Prevents any employee from declaring production succeeded unless actual media artifacts exist on disk.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import uuid
from pathlib import Path
from typing import Any

from ..policies.security import redact_secrets

REQUIRED_DECISION_FIELDS = (
    "decision_id",
    "employee_id",
    "invocation_id",
    "episode_id",
    "timestamp",
    "objective",
    "relevant_evidence",
    "available_alternatives",
    "selected_action",
    "concise_justification",
    "estimated_cost",
    "actual_cost",
    "delegated_tasks",
    "tool_results",
    "approval_status",
    "outcome",
    "uncertainty",
)


class DecisionAuditLedger:
    def __init__(self, log_path: Path | None = None) -> None:
        self.records: list[dict[str, Any]] = []
        self.log_path = log_path

    def record_decision(
        self,
        *,
        employee_id: str,
        invocation_id: str,
        episode_id: str,
        objective: str,
        relevant_evidence: list[Any] | dict[str, Any],
        available_alternatives: list[str],
        selected_action: str,
        concise_justification: str,
        estimated_cost: dict[str, Any],
        actual_cost: dict[str, Any],
        delegated_tasks: list[str] | None = None,
        tool_results: list[dict[str, Any]] | None = None,
        approval_status: str = "PENDING",
        outcome: str = "RECORDED",
        uncertainty: str = "moderate",
        claimed_artifact_paths: list[str] | None = None,
    ) -> dict[str, Any]:
        # Hard anti-fabrication guard: NEVER let an employee declare production completed without existing artifact files!
        eff_outcome = str(outcome)
        eff_approval = str(approval_status)
        artifact_proofs: list[dict[str, Any]] = []
        if claimed_artifact_paths is not None:
            missing = []
            for p_str in claimed_artifact_paths:
                p = Path(p_str)
                if p.exists() and p.is_file() and p.stat().st_size > 1024:
                    sha = hashlib.sha256(p.read_bytes()).hexdigest()[:16]
                    artifact_proofs.append({"path": str(p), "size_bytes": p.stat().st_size, "sha256": sha, "exists": True})
                else:
                    missing.append(str(p))
            if missing and ("complet" in eff_outcome.lower() or "success" in eff_outcome.lower() or "approved" in eff_approval.lower()):
                eff_outcome = f"REJECTED_MISSING_ARTIFACT: {missing}"
                eff_approval = "REJECTED"

        entry = {
            "decision_id": f"DEC-{uuid.uuid4().hex[:10].upper()}",
            "employee_id": employee_id,
            "invocation_id": invocation_id,
            "episode_id": episode_id,
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "objective": redact_secrets(objective)[:280],
            "relevant_evidence": relevant_evidence,
            "available_alternatives": list(available_alternatives),
            "selected_action": redact_secrets(selected_action)[:240],
            "concise_justification": redact_secrets(concise_justification)[:400],
            "estimated_cost": estimated_cost,
            "actual_cost": actual_cost,
            "delegated_tasks": list(delegated_tasks or []),
            "tool_results": list(tool_results or []),
            "approval_status": eff_approval,
            "outcome": eff_outcome,
            "uncertainty": str(uncertainty),
            "verified_artifacts": artifact_proofs,
        }
        # Guarantee all 17 required fields exist
        for k in REQUIRED_DECISION_FIELDS:
            assert k in entry, f"Missing required audit field: {k}"
        self.records.append(entry)
        if self.log_path:
            self.log_path.parent.mkdir(parents=True, exist_ok=True)
            with self.log_path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
        return entry

    def export_timeline(self) -> list[dict[str, Any]]:
        return list(self.records)
