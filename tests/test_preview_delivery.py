"""OMEGA 12 — STEP 3: Permanent Preview Reliability Python Regression Tests."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "studio") not in sys.path:
    sys.path.insert(0, str(ROOT / "studio"))

import preview_delivery as pd


def _write_fake_mp4(path: Path, size_bytes: int = 30_000) -> Path:
    header = b"\x00\x00\x00\x20ftypisom\x00\x00\x02\x00"
    path.write_bytes(header + (b"\x11" * max(0, size_bytes - len(header))))
    return path


def _write_fake_jpg(path: Path, size_bytes: int = 4096) -> Path:
    header = b"\xff\xd8\xff\xe0"
    path.write_bytes(header + (b"\x22" * max(0, size_bytes - len(header))))
    return path


class Step3PreviewReliabilityTests(unittest.TestCase):
    def test_artifact_reuse_ignores_corrupt_and_compressed_siblings(self):
        with tempfile.TemporaryDirectory() as d:
            td = Path(d)
            # Corrupt 0-byte & compressed sibling must be ignored
            (td / "EP-6788B6FC_corrupt.mp4").write_bytes(b"")
            _write_fake_mp4(td / "EP-6788B6FC_tamanina_1080p_tg_preview_48mb.mp4", 25_000)
            orig = _write_fake_mp4(td / "EP-6788B6FC_tamanina_1080p.mp4", 40_000)
            thumb = _write_fake_jpg(td / "EP-6788B6FC_viral_cover.jpg", 3000)

            found_mp4, found_thumb = pd.find_reusable_rendered_artifact("EP-6788B6FC", [td])
            self.assertEqual(found_mp4, orig)
            self.assertEqual(found_thumb, thumb)

    def test_distinguish_quota_vs_visual_vs_religious_rejection(self):
        r_rel, _ = pd.classify_rejection_reason(
            studio_status="blocked_by_religious_guard",
            qa_report={"verdict": "RELIGIOUS_REVIEW_REQUIRED", "issues": ["POLICY_RELIGIOUS_MODESTY_GUARD violation"]},
        )
        self.assertEqual(r_rel, "RELIGIOUS_POLICY_REJECTION")

        r_q, _ = pd.classify_rejection_reason(
            studio_status="qa_blocked_needs_fix",
            qa_report={"verdict": "QA_UNVERIFIED", "issues": ["Gemini 429 quota exhausted"]},
        )
        self.assertEqual(r_q, "PROVIDER_QUOTA_EXHAUSTED")

        r_vis, _ = pd.classify_rejection_reason(
            studio_status="qa_blocked_needs_fix",
            qa_report={"verdict": "FAIL", "score": 68, "can_export_publish": False, "issues": ["Low contrast on scene 2"]},
        )
        self.assertEqual(r_vis, "VISUAL_QUALITY_FAILURE")

        r_diag, _ = pd.classify_rejection_reason(
            studio_status="",
            qa_report={"verdict": "QA_UNVERIFIED", "cinema_vision_self_repair": {"status": "VISION_SELF_REPAIR_PASS", "total_score": 97}},
            diagnostic_mode=True,
        )
        self.assertEqual(r_diag, "DIAGNOSTIC_UNAPPROVED_PREVIEW")

    def test_deterministic_48mb_compression_preserves_original_unmodified(self):
        with tempfile.TemporaryDirectory() as d:
            td = Path(d)
            orig = _write_fake_mp4(td / "EP-BIG_tamanina_1080p.mp4", 60_000)
            orig_hash_before = pd.sha256_file(orig)
            captured_cmds: list[list[str]] = []

            def _fake_run(cmd, **kwargs):
                captured_cmds.append(cmd)
                out_p = Path(cmd[-1])
                _write_fake_mp4(out_p, 32_000)
                return None

            with patch.object(pd.subprocess, "run", side_effect=_fake_run):
                res = pd.prepare_telegram_preview_video(orig, max_bytes=50_000, duration_sec=45.0)

            self.assertTrue(res["compressed"])
            self.assertNotEqual(res["path"], orig)
            self.assertTrue(res["path"].name.endswith("_tg_preview_48mb.mp4"))
            self.assertEqual(res["original_size_bytes"], 60_000)
            self.assertEqual(res["delivered_size_bytes"], 32_000)
            self.assertEqual(pd.sha256_file(orig), orig_hash_before)  # Original NEVER modified
            self.assertIn("-threads", captured_cmds[0])
            self.assertIn("1", captured_cmds[0])
            self.assertIn("+faststart", captured_cmds[0])

    def test_telegram_outcome_classification_and_no_blind_retry_on_ambiguous(self):
        self.assertEqual(
            pd.classify_telegram_http_result(0, '{"ok":true,"result":{"message_id":777}}\n200')["outcome"],
            "DELIVERED",
        )
        self.assertEqual(
            pd.classify_telegram_http_result(0, '{"ok":false,"error_code":400,"description":"Bad Request"}\n400')["outcome"],
            "FAILED_DEFINITIVE",
        )
        self.assertEqual(
            pd.classify_telegram_http_result(28, "", "Operation timed out")["outcome"],
            "AMBIGUOUS_OUTCOME",
        )
        self.assertEqual(
            pd.classify_telegram_http_result(0, "<html>502 Bad Gateway</html>\n502")["outcome"],
            "AMBIGUOUS_OUTCOME",
        )

    def test_end_to_end_delivery_dedup_private_chat_and_ambiguous_guard(self):
        with tempfile.TemporaryDirectory() as d:
            td = Path(d)
            mp4 = _write_fake_mp4(td / "EP-6788B6FC_tamanina_1080p.mp4", 40_000)
            thumb = _write_fake_jpg(td / "EP-6788B6FC_viral.jpg", 3000)

            # Reject negative group chat ID
            bad_chat = pd.deliver_unapproved_preview_to_founder(
                mp4_path=mp4,
                thumbnail_path=thumb,
                episode_id="EP-6788B6FC",
                rejection_reason="PROVIDER_QUOTA_EXHAUSTED",
                bot_token="fake-token",
                founder_chat_id="-100999888777",
                bridge_fn=lambda p: {"ok": True},
            )
            self.assertFalse(bad_chat["ok"])
            self.assertEqual(bad_chat["error"], "FOUNDER_PRIVATE_CHAT_REQUIRED")

            # Simulated D1 bridge + Telegram upload
            store: dict[str, dict] = {}
            tg_calls: list[tuple[str, str]] = []

            def _bridge(payload: dict) -> dict:
                act = payload["action"]
                if act == "preview_claim_delivery":
                    k = f"{payload['episode_id']}::{payload['artifact_hash']}::{payload['rejection_reason']}"
                    ex = store.get(k)
                    if ex:
                        if ex["delivery_status"] == "DELIVERED":
                            return {"ok": True, "allow_send": False, "deduplicated": True, "reason": "ALREADY_DELIVERED", "receipt": ex}
                        if ex["delivery_status"] in ("IN_PROGRESS", "AMBIGUOUS_OUTCOME"):
                            return {"ok": True, "allow_send": False, "blocked_ambiguous": True, "reason": "AMBIGUOUS_OUTCOME_NO_BLIND_RETRY", "receipt": ex}
                    rec = {"id": f"PRV-{len(store)+1}", "dedup_key": k, "delivery_status": "IN_PROGRESS"}
                    store[k] = rec
                    return {"ok": True, "allow_send": True, "receipt_id": rec["id"], "dedup_key": k}
                if act == "preview_settle_delivery":
                    for rec in store.values():
                        if rec["id"] == payload["receipt_id"]:
                            rec.update(payload)
                            return {"ok": True, "receipt": rec}
                return {"ok": False}

            def _tg_ok(method, token, chat_id, field, fpath, caption, extra):
                self.assertIn("UNAPPROVED PREVIEW", caption)
                tg_calls.append((method, str(fpath.name)))
                return {"outcome": "DELIVERED", "message_id": "2001" if method == "sendPhoto" else "2002"}

            r1 = pd.deliver_unapproved_preview_to_founder(
                mp4_path=mp4,
                thumbnail_path=thumb,
                episode_id="EP-6788B6FC",
                title_ar="لماذا يرهقك التعلّق",
                duration_sec=50.6,
                rejection_reason="PROVIDER_QUOTA_EXHAUSTED",
                rejection_detail="Gemini 429",
                reused_existing_artifact=True,
                intervention_type="FOUNDER_INTERVENTION",
                bot_token="fake-token",
                founder_chat_id="6065493331",
                bridge_fn=_bridge,
                telegram_upload_fn=_tg_ok,
            )
            self.assertTrue(r1["ok"])
            self.assertTrue(r1["sent"])
            self.assertEqual(r1["telegram_thumbnail_message_id"], "2001")
            self.assertEqual(r1["telegram_message_id"], "2002")
            self.assertFalse(r1["qa_bypassed"])
            self.assertFalse(r1["youtube_publish_authorized"])
            self.assertEqual(len(tg_calls), 2)

            # Second identical call MUST deduplicate (zero additional Telegram sends)
            r2 = pd.deliver_unapproved_preview_to_founder(
                mp4_path=mp4,
                thumbnail_path=thumb,
                episode_id="EP-6788B6FC",
                rejection_reason="PROVIDER_QUOTA_EXHAUSTED",
                bot_token="fake-token",
                founder_chat_id="6065493331",
                bridge_fn=_bridge,
                telegram_upload_fn=_tg_ok,
            )
            self.assertTrue(r2["ok"])
            self.assertFalse(r2["sent"])
            self.assertTrue(r2["deduplicated"])
            self.assertEqual(len(tg_calls), 2)

            # Ambiguous delivery outcome -> blocked on next attempt (no blind retry)
            def _tg_amb(method, token, chat_id, field, fpath, caption, extra):
                return {"outcome": "AMBIGUOUS_OUTCOME", "message_id": None, "error": "curl_exit_28"}

            r_amb1 = pd.deliver_unapproved_preview_to_founder(
                mp4_path=mp4,
                thumbnail_path=None,
                episode_id="EP-6788B6FC",
                rejection_reason="VISUAL_QUALITY_FAILURE",
                bot_token="fake-token",
                founder_chat_id="6065493331",
                bridge_fn=_bridge,
                telegram_upload_fn=_tg_amb,
            )
            self.assertFalse(r_amb1["ok"])
            self.assertEqual(r_amb1["delivery_status"], "AMBIGUOUS_OUTCOME")

            r_amb2 = pd.deliver_unapproved_preview_to_founder(
                mp4_path=mp4,
                thumbnail_path=None,
                episode_id="EP-6788B6FC",
                rejection_reason="VISUAL_QUALITY_FAILURE",
                bot_token="fake-token",
                founder_chat_id="6065493331",
                bridge_fn=_bridge,
                telegram_upload_fn=_tg_ok,
            )
            self.assertFalse(r_amb2["sent"])
            self.assertTrue(r_amb2["blocked_ambiguous"])


if __name__ == "__main__":
    unittest.main()
