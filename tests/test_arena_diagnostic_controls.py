import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'studio'))
import arena_causal_diagnostic as diag
import arena_tool_executor as executor
import cv2
import numpy as np


class Controls(unittest.TestCase):
    def test_still_preview_is_not_publishable_video(self):
        with tempfile.TemporaryDirectory() as directory:
            video = Path(directory) / "still.mp4"
            frame = np.full((1920, 1080, 3), 40, dtype=np.uint8)
            cv2.putText(frame, "ARENA", (150, 900), cv2.FONT_HERSHEY_SIMPLEX, 6, (240, 240, 240), 6)
            writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*"mp4v"), 30, (1080, 1920))
            self.assertTrue(writer.isOpened())
            for _ in range(60):
                writer.write(frame)
            writer.release()
            motion, final = executor.quality_gates.evaluate_technical_and_motion_gates(video)
            self.assertFalse(motion["passed"])
            self.assertFalse(final["passed"])
            self.assertTrue(executor.measure_still_preview(video, frame)["passed"])
            self.assertFalse(executor.measure_still_preview(video, 255-frame)["passed"])
            self.assertFalse(executor.measure_still_preview(None, frame)["passed"])

    def test_protocol_is_registered_and_matched(self):
        calls = []
        def api(action, payload):
            calls.append((action, payload))
            if action == "arena_diagnostic_inputs":
                return {"ok": True, "skills": [{"id": i, "title_ar": str(i), "supporting_evidence_ids_json": '["source"]'} for i in range(2)],
                        "evidence": [{"id":"source","source_type":"arena_real_artifact_ab_experiment"}]}
            if action == "arena_cycle_record_audit":
                return {"ok": True, "audit_id": "test"}
            if action == "arena_autonomous_adapt":
                return {"ok": True, "adapted_strategy_ar": "test"}
            return {"ok": True, "provider": "test", "model":"test", "provider_receipt":str(len(calls)),
                    "output_text":"{}", "retrieved_experience_ids":["test"] if payload["condition"] in diag.SYN[2:] else []}
        with tempfile.TemporaryDirectory() as directory, patch.object(diag, "ARTIFACT_DIR", Path(directory)), \
             patch.object(diag, "BRIDGE_KEY", "test"), patch.object(diag, "_api", api), \
             patch.object(diag, "_tg_notify"), patch.object(diag.artifact_delivery, "write_manifest_and_gallery", return_value={"artifact_count":0}), \
             patch.object(diag.artifact_delivery, "deliver_artifacts_to_founder_telegram", return_value={"sent":0}), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(diag.main(), 0)
        self.assertEqual(calls[1][1]["audit_action"], "ARENA_CAUSAL_PREREGISTRATION")
        trials = [p for action, p in calls if action == "arena_causal_condition_trial"]
        self.assertEqual(len(trials), 33)
        self.assertTrue(all(p["allow_tool_request"] and p["max_output_tokens"] == 2048 for p in trials))
        self.assertTrue(all(p["query_ar"] == p["prompt_ar"] for p in trials))
        self.assertFalse({p["prompt_ar"] for p in trials[:2]} & {p["prompt_ar"] for p in trials[2:]})
        self.assertEqual({p["condition"] for p in trials[2:]}, set(diag.SYN + diag.FRA))
        final_report = calls[-1][1]["detail"]
        self.assertEqual(final_report["phase2_causal_synapse"][diag.SYN[0]]["passed"], 0)
        cc = final_report["causal_contrasts"]
        self.assertTrue(cc["matched_tool_access"])
        for key in (
            "phase2_tools_only_pass_rate_pct",
            "phase2_tools_plus_synapse_vs_tools_only_pp",
            "phase2_tools_plus_adapt_vs_tools_only_pp",
            "phase2_tools_plus_adapt_vs_tools_synapse_pp",
            "phase4_strongest_single_skill_pass_rate_pct",
            "phase4_fractal_composed_vs_strongest_single_pp",
            "phase4_fractal_adapted_vs_strongest_single_pp",
            "phase4_incremental_value_beyond_strongest_single",
        ):
            self.assertIn(key, cc)
        for action, payload in calls:
            if action == "arena_autonomous_adapt":
                self.assertNotIn("condition", payload["prior_failures"][0])

    def test_persistent_employee_validator_tool_registration_reload_and_execution(self):
        stored_tools = []
        def api(action, payload):
            if action == "arena_cycle_record_audit" and payload.get("audit_action") == "ARENA_PERSISTENT_TOOL_REGISTERED":
                stored_tools.append(payload["detail"])
                return {"ok": True, "audit_id": "OMG-AUD-TOOL-1"}
            if action == "arena_list_persistent_tools":
                return {"ok": True, "tools": stored_tools}
            return {"ok": True}

        adapt_out = {
            "ok": True,
            "receipt": {"response_id": "rcpt-1", "cost_usd": 0},
            "reusable_tool": {
                "tool_kind": "declarative_validator",
                "tool_name": "tamanina_contrast_and_ref_check",
                "purpose_ar": "فحص تباين الألوان والمرجع القرآني قبل الرندر",
                "checks": [
                    {"rule": "wcag_contrast_min", "fg_hex": "#FFFFFF", "bg_field": "bg_hex", "min_ratio": 7.0},
                    {"rule": "wcag_contrast_min", "fg_field": "accent_hex", "bg_field": "bg_hex", "min_ratio": 5.5},
                    {"rule": "int_range", "field": "surah", "min": 1, "max": 114},
                ],
            },
        }
        with tempfile.TemporaryDirectory() as directory, patch.object(diag, "_api", api):
            store = Path(directory) / "reloaded"
            reg = diag._register_and_reload_persistent_tool(adapt_out, batch_id="B1", employee_id="AGT-11", tool_store=store)
            self.assertTrue(reg["registered"])
            self.assertEqual(len(reg["reloaded_tools"]), 1)
            sha = reg["sha256"]
            good = executor.tool_run_employee_validator_tool({
                "sha256": sha,
                "candidate_spec": {"bg_hex": "#0D131A", "accent_hex": "#F5D061", "surah": 13},
            }, store)
            self.assertTrue(good["ok"] and good["all_checks_passed"], good)
            bad = executor.tool_run_employee_validator_tool({
                "sha256": sha,
                "candidate_spec": {"bg_hex": "#EEEEEE", "accent_hex": "#CCCCCC", "surah": 999},
            }, store)
            self.assertTrue(bad["ok"] and not bad["all_checks_passed"], bad)
            self.assertEqual(len(bad["failures"]), 3)

    def test_failure_before_registration_never_calls_model(self):
        with patch.object(diag, "BRIDGE_KEY", "test"), patch.object(diag, "_api", return_value={"ok":False}) as api:
            with self.assertRaises(RuntimeError):
                diag.main()
            self.assertEqual(api.call_count,1)


if __name__ == "__main__":
    unittest.main()
