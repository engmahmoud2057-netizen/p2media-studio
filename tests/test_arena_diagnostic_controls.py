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
        trials = [p for action,p in calls if action == "arena_causal_condition_trial"]
        self.assertEqual(len(trials),28)
        self.assertTrue(all(p["allow_tool_request"] and p["max_output_tokens"]==2048 for p in trials))
        self.assertFalse({p["prompt_ar"] for p in trials[:2]} & {p["prompt_ar"] for p in trials[2:]})
        self.assertEqual({p["condition"] for p in trials[2:]}, set(diag.SYN+diag.FRA))
        self.assertEqual(calls[-1][1]["detail"]["phase2_causal_synapse"][diag.SYN[0]]["passed"],0)
        for action, payload in calls:
            if action == "arena_autonomous_adapt":
                self.assertNotIn("condition", payload["prior_failures"][0])

    def test_failure_before_registration_never_calls_model(self):
        with patch.object(diag, "BRIDGE_KEY", "test"), patch.object(diag, "_api", return_value={"ok":False}) as api:
            with self.assertRaises(RuntimeError):
                diag.main()
            self.assertEqual(api.call_count,1)


if __name__ == "__main__":
    unittest.main()
