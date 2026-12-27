"""OMEGA 12 — Comprehensive 10-Class Edge-Case Regression Tests (EC-01..EC-06, EC-10)."""

from __future__ import annotations

import base64
import importlib
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "studio") not in sys.path:
    sys.path.insert(0, str(ROOT / "studio"))
if str(ROOT / "forge" / "data_tools") not in sys.path:
    sys.path.insert(0, str(ROOT / "forge" / "data_tools"))
if str(ROOT / "forge" / "directors") not in sys.path:
    sys.path.insert(0, str(ROOT / "forge" / "directors"))

# Stub heavy optional media modules when importing render_episode
_animate = types.ModuleType("animate_zozo_scene")
_animate.QuotaExhaustedPauseError = type("QuotaExhaustedPauseError", (Exception,), {})
_animate.SceneGenerationRequiredError = type("SceneGenerationRequiredError", (Exception,), {})
_animate.render_animated_zozo_scene = lambda *a, **k: None
_quality = types.ModuleType("quality_gates")
_quality.run_all_six_hard_gates = lambda *a, **k: None
_pil = types.ModuleType("PIL")
_pil.Image = types.SimpleNamespace()
_pil.ImageDraw = types.SimpleNamespace()
with patch.dict(sys.modules, {"animate_zozo_scene": _animate, "quality_gates": _quality, "PIL": _pil}):
    renderer = importlib.import_module("studio.render_episode")

import religious_content_guard as rcg
import cinematic_media_free as cmf
import cinematic_arabic_director as cad


class Omega12EdgeCases(unittest.TestCase):
    def test_ec01_duration_boundaries_and_quran_reciter_guard(self):
        for valid_dur in (5.0, 8.0, 64.9, 87.2, 175.0, 179.99, 180.0):
            self.assertIsNone(renderer.check_short_duration_bounds(valid_dur, True), f"Should allow {valid_dur}s")
        for invalid_dur in (0, -5, 180.01, 240.0, None, "abc", float("nan"), float("inf")):
            res = renderer.check_short_duration_bounds(invalid_dur, True)
            self.assertIsInstance(res, dict, f"Should reject {invalid_dur}")
            self.assertEqual(res["verdict"], "FAIL")
            self.assertFalse(res["can_export_publish"])
            if isinstance(invalid_dur, (int, float)) and invalid_dur > 180.0 and invalid_dur != float("inf"):
                self.assertTrue(res.get("requires_format_review"))
        # Non-short allows >180s (finite)
        self.assertIsNone(renderer.check_short_duration_bounds(240.0, False))

        src = (ROOT / "studio" / "render_episode.py").read_text(encoding="utf-8")
        self.assertIn("POLICY_QURAN_TTS_FORBIDDEN: verified human reciter audio missing or empty", src)
        helper_body = src.split("def _composite_stock_with_timed_captions(", 1)[1].split("\ndef ", 1)[0]
        self.assertEqual(helper_body.count('"-an", "-stream_loop", "-1", "-i", str(stock_path)'), 2)
        self.assertIn("_composite_stock_with_timed_captions(\n                            dl_path,", src)
        self.assertIn("_composite_stock_with_timed_captions(\n                            cinema_raw,", src)

    def test_ec02_stock_media_corrupt_and_off_topic_rejection(self):
        with tempfile.TemporaryDirectory() as d:
            td = Path(d)
            zero = td / "zero.mp4"
            zero.write_bytes(b"")
            self.assertFalse(renderer.is_valid_video_file(zero))

            small = td / "small.mp4"
            small.write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 500)
            self.assertFalse(renderer.is_valid_video_file(small))

            html_err = td / "err.mp4"
            html_err.write_bytes(b"<!DOCTYPE html><html>403 Forbidden</html>" + b" " * 25_000)
            self.assertFalse(renderer.is_valid_video_file(html_err))

            json_err = td / "err2.mp4"
            json_err.write_bytes(b'{"error":"rate_limit"}' + b" " * 25_000)
            self.assertFalse(renderer.is_valid_video_file(json_err))

            garbage = td / "garbage.mp4"
            garbage.write_bytes(b"\xde\xad\xbe\xef" * 10_000)
            self.assertFalse(renderer.is_valid_video_file(garbage))

            valid_mp4 = td / "valid.mp4"
            valid_mp4.write_bytes(b"\x00\x00\x00\x20ftypisom\x00\x00\x02\x00" + b"\x00" * 25_000)
            self.assertTrue(renderer.is_valid_video_file(valid_mp4))

        # Off-topic indoor cat rejected on Quran/tranquility verse query
        rel = cmf.check_stock_topic_relevance(
            "golden sunrise over calm sea",
            "funny indoor cat playing with toy ball on sofa",
            is_quran_scene=True,
        )
        self.assertFalse(rel.get("relevant"))

    def test_ec03_flux_corrupt_image_base64_rejection(self):
        self.assertFalse(renderer.is_valid_image_base64(""))
        self.assertFalse(renderer.is_valid_image_base64("not!!valid!!base64"))
        self.assertFalse(renderer.is_valid_image_base64(base64.b64encode(b"tiny").decode()))
        self.assertFalse(renderer.is_valid_image_base64(base64.b64encode(b"<html>502</html>" * 200).decode()))
        self.assertFalse(renderer.is_valid_image_base64(base64.b64encode(b"\x00" * 4096).decode()))

        valid_png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 2048).decode()
        valid_jpg = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\x00" * 2048).decode()
        valid_webp = base64.b64encode(b"RIFF\x00\x00\x00\x00WEBP" + b"\x00" * 2048).decode()
        self.assertTrue(renderer.is_valid_image_base64(valid_png))
        self.assertTrue(renderer.is_valid_image_base64(valid_jpg))
        self.assertTrue(renderer.is_valid_image_base64(valid_webp))

    def test_ec04_arabic_rtl_escaping_and_zero_debug_watermark(self):
        tricky = "لِمَاذَا يُرْهِقُكَ «التعلّق»؟ 100%: C:\\path 'quote'\nسطر ثاني 🌙"
        esc = renderer.escape_ffmpeg_drawtext(tricky)
        self.assertNotIn("\n", esc)
        self.assertIn("\\:", esc)
        self.assertIn("\\%", esc)
        self.assertIn("\\'", esc)
        self.assertIn("\\\\", esc)
        self.assertIn("لِمَاذَا", esc)

        cleaned = cad.strip_internal_debug_brand_text("Cinema Lab v3 — OMEGA 12 طمأنينة", fallback="مساحة طمأنينة")
        self.assertNotIn("Cinema Lab v3", cleaned)
        self.assertNotIn("OMEGA 12", cleaned)

        src = (ROOT / "studio" / "render_episode.py").read_text(encoding="utf-8")
        self.assertIn("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=24", src)
        self.assertNotIn("zoompan=", src)

    def test_ec05_vision_qa_null_and_self_repair_cap_and_cascade(self):
        # Null score on 429 MUST stay None (never coerced to 0)
        res_429 = renderer.run_cinema_vision_self_repair_loop(
            {"mp4": "champ.mp4"},
            evaluate_fn=lambda _: {"status": "DEFERRED_GEMINI_429", "total_score": None, "passed": False},
            repair_render_fn=lambda i, s, *_: {"mp4": f"r{i}.mp4"},
            max_repairs=3,
        )
        self.assertIsNone(res_429["total_score"])
        self.assertEqual(res_429["repair_iterations_executed"], 0)
        self.assertFalse(res_429["passed"])

        # Score < 85 retries at most 3 times and restores champion honestly
        scores = iter([70, 72, 68, 74, 99])
        restored = {"called": False}

        def _restore():
            restored["called"] = True

        res_low = renderer.run_cinema_vision_self_repair_loop(
            {"mp4": "champ.mp4"},
            evaluate_fn=lambda _: {"status": "VISION_QA_BELOW_THRESHOLD", "total_score": next(scores), "passed": False},
            repair_render_fn=lambda i, s, *_: {"mp4": f"r{i}.mp4"},
            restore_champion_fn=_restore,
            min_score=85.0,
            max_repairs=5,  # must still cap at 3!
        )
        self.assertLessEqual(res_low["repair_iterations_executed"], 3)
        self.assertTrue(res_low["fallback_to_champion_used"])
        self.assertFalse(res_low["passed"])

        src = (ROOT / "studio" / "render_episode.py").read_text(encoding="utf-8")
        self.assertIn('["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-3.7-flash", "gemini-3.6-flash"]', src)

    def test_ec06_religious_modesty_guard(self):
        for allowed in (
            "man walking calmly at sunrise by the sea",
            "people silhouettes watching golden sky",
            "white birds soaring over quiet mountains",
            "deer drinking from serene forest stream",
            "modestly covered hijabi woman reading a book by window",
            "serene rain drops on mosque window at dusk",
        ):
            out = rcg.assert_tamanina_modesty_prompt_safe(allowed, channel_id="tamanina_space")
            self.assertIn("respectful modest", out)

        for blocked in (
            "woman without hijab smiling at camera",
            "blonde hair woman in revealing dress",
            "girl in bikini on beach",
            "امرأة غير محجبة بملابس كاشفة",
        ):
            with self.assertRaises(ValueError):
                rcg.assert_tamanina_modesty_prompt_safe(blocked, channel_id="tamanina_space")

    def test_ec10_actionable_studio_run_status_and_workflow(self):
        with tempfile.TemporaryDirectory() as d, patch.object(renderer, "OUT_DIR", Path(d)):
            renderer._write_studio_run_status(
                status="qa_blocked_needs_fix",
                upload_state="UPLOAD_NOT_STARTED",
                failing_step="audit_rendered_video_qa",
                root_cause_code="QA_UNVERIFIED",
                root_cause_ar="تعذر التحقق البصري (429)",
                episode_id="EP-6788B6FC",
                channel_id="tamanina_space",
                qa_verdict="QA_UNVERIFIED",
                vision_score=None,
                duration_sec=50.5,
            )
            data = json.loads((Path(d) / "studio_run_status.json").read_text(encoding="utf-8"))
            self.assertEqual(data["upload_state"], "UPLOAD_NOT_STARTED")
            self.assertEqual(data["failing_step"], "audit_rendered_video_qa")
            self.assertIsNone(data["vision_score"])
            self.assertEqual(data["episode_id"], "EP-6788B6FC")

        wf = (ROOT / ".github" / "workflows" / "creator_os_studio.yml").read_text(encoding="utf-8")
        self.assertIn("if: always()", wf)
        self.assertIn("studio/out/studio_run_status.json", wf)
        self.assertIn("UPLOAD_NOT_STARTED", wf)
        self.assertIn("UPLOAD_UNCERTAIN", wf)
        self.assertIn('"parse_mode": "HTML"', wf)


if __name__ == "__main__":
    unittest.main()
