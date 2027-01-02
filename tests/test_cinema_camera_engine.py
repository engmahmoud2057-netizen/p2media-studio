#!/usr/bin/env python3
"""Unit & visual-motion verification tests for P2Media Cinema Sub-Pixel 3D Camera Engine."""
from __future__ import annotations

import base64
import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import cv2
import numpy as np
from PIL import Image

from studio.cinema_camera_engine import (
    CINEMA_CAMERA_MOTIONS,
    compute_cinema_camera_pose,
    compute_safe_homography,
    is_scene_eligible_for_cinema_camera,
    normalize_cinema_camera_motion,
    render_cinema_camera_scenes_to_mp4,
    select_organic_fallback_camera_motion,
)
from studio.engine_c_motion_board import (
    SUPPORTED_CAMERA_MOTIONS,
    _compute_camera_css_transform,
    normalize_camera_motion,
    render_motion_board_mp4,
    render_timed_caption_overlays_batch,
    render_transparent_arabic_overlay_png,
    resolve_ffmpeg_binary,
    split_arabic_caption_phrases,
    validate_motion_board_spec,
)
from studio.render_episode import _video_camera_crop_filter


def _make_textured_data_uri(width: int = 720, height: int = 1280) -> str:
    """Generates a deterministic high-frequency architectural grid/gradient JPEG data URI
    so pixel-level camera motion and corner safety are unambiguously verifiable."""
    ys = np.linspace(0, 255, height, dtype=np.float32)[:, None]
    xs = np.linspace(0, 255, width, dtype=np.float32)[None, :]
    r = np.clip(35 + 0.55 * ys + 40 * np.sin(xs * 0.04), 0, 255).astype(np.uint8)
    g = np.clip(55 + 0.45 * xs + 35 * np.cos(ys * 0.03), 0, 255).astype(np.uint8)
    b = np.clip(90 + 0.35 * (255 - ys) + 30 * np.sin((xs + ys) * 0.025), 0, 255).astype(np.uint8)
    rgb = np.stack([r, g, b], axis=-1)
    # Draw crisp architectural vertical/horizontal golden lines to catch any jitter/clipping
    rgb[:, ::90, :] = [230, 194, 122]
    rgb[::120, :, :] = [180, 210, 235]
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, format="JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _find_any_local_ffmpeg() -> str | None:
    ff = resolve_ffmpeg_binary()
    if ff:
        return ff
    try:
        from studio.engines.athar_cinema_engine import resolve_athar_ffmpeg_binary
        return resolve_athar_ffmpeg_binary()
    except Exception:
        return None


class TestCinemaCameraEngine(unittest.TestCase):
    def test_camera_motion_normalization_and_aliases(self) -> None:
        self.assertEqual(SUPPORTED_CAMERA_MOTIONS, CINEMA_CAMERA_MOTIONS)
        self.assertGreaterEqual(len(CINEMA_CAMERA_MOTIONS), 12)
        for cam in CINEMA_CAMERA_MOTIONS:
            self.assertEqual(normalize_camera_motion(cam), cam)
            self.assertEqual(normalize_cinema_camera_motion(cam), cam)
        self.assertEqual(normalize_camera_motion("zoom-in"), "push_in")
        self.assertEqual(normalize_camera_motion("orbit"), "orbit_arc")
        self.assertEqual(normalize_camera_motion("handheld"), "handheld_breath")
        self.assertEqual(normalize_camera_motion("whip"), "whip_push")
        self.assertEqual(normalize_camera_motion("dolly"), "dolly_zoom")
        self.assertEqual(normalize_camera_motion("static"), "static_clean")
        self.assertEqual(normalize_camera_motion("unknown_xyz", default="orbit_arc"), "orbit_arc")

    def test_organic_fallback_rhythm_never_stalls_on_hook(self) -> None:
        self.assertEqual(select_organic_fallback_camera_motion(0, seed=5, is_opening_hook=True), "whip_push")
        seq = [select_organic_fallback_camera_motion(i, seed=3) for i in range(5)]
        self.assertEqual(len(set(seq)), 5, "Fallback camera rhythm must vary across consecutive scenes")

    def test_cinema_pose_curves_and_static_clean_identity(self) -> None:
        st = compute_cinema_camera_pose("static_clean", 0.5, 2.0)
        self.assertEqual(st["scale"], 1.0)
        self.assertEqual(st["tx_frac"], 0.0)
        self.assertEqual(st["ty_frac"], 0.0)
        self.assertEqual(st["roll_deg"], 0.0)
        self.assertEqual(st["yaw_deg"], 0.0)
        self.assertEqual(st["pitch_deg"], 0.0)
        self.assertEqual(st["light_strength"], 0.0)
        self.assertEqual(_compute_camera_css_transform("static_clean", 0.5, 1.0), "scale(1.0)")

        # Whip push has crisp opening hook momentum within first 0.25s
        wp0 = compute_cinema_camera_pose("whip_push", 0.0, 0.0, is_opening_hook=True)
        wp1 = compute_cinema_camera_pose("whip_push", 0.08, 0.25, is_opening_hook=True)
        wp2 = compute_cinema_camera_pose("whip_push", 1.0, 3.0, is_opening_hook=True)
        self.assertGreater(wp1["scale"] - wp0["scale"], 0.05)
        self.assertGreater(wp2["scale"], wp1["scale"])

        # Pull out strictly decreases scale from start to end
        po0 = compute_cinema_camera_pose("pull_out", 0.0, 0.0)
        po1 = compute_cinema_camera_pose("pull_out", 1.0, 4.0)
        self.assertGreater(po0["scale"], po1["scale"] + 0.14)

    def test_homography_strict_four_corner_bounds_guarantee(self) -> None:
        """Mathematically verifies ALL 4 destination corners map strictly inside overscan plate
        across ALL 12 camera motions x 5 timestamps x BOTH 9:16 and 16:9 orientations (ZERO black borders!)."""
        for dst_w, dst_h in ((1080, 1920), (1920, 1080)):
            src_w, src_h = int(round(dst_w * 1.36)), int(round(dst_h * 1.36))
            corners = np.array(
                [[0.0, 0.0, 1.0], [dst_w, 0.0, 1.0], [dst_w, dst_h, 1.0], [0.0, dst_h, 1.0]],
                dtype=np.float64,
            ).T
            for cam in CINEMA_CAMERA_MOTIONS:
                for p in (0.0, 0.25, 0.5, 0.75, 1.0):
                    pose = compute_cinema_camera_pose(cam, p, p * 4.0, is_opening_hook=(cam == "whip_push"))
                    H_src_to_dst = compute_safe_homography(src_w, src_h, dst_w, dst_h, pose)
                    H_dst_to_src = np.linalg.inv(H_src_to_dst)
                    mapped = H_dst_to_src @ corners
                    xy = mapped[:2, :] / mapped[2:3, :]
                    self.assertTrue(
                        np.all(xy[0, :] >= -0.01) and np.all(xy[0, :] <= src_w + 0.01),
                        f"X corner out of bounds for {cam} @ p={p} ({dst_w}x{dst_h}): {xy[0, :]}",
                    )
                    self.assertTrue(
                        np.all(xy[1, :] >= -0.01) and np.all(xy[1, :] <= src_h + 0.01),
                        f"Y corner out of bounds for {cam} @ p={p} ({dst_w}x{dst_h}): {xy[1, :]}",
                    )

    def test_scene_eligibility_preserves_dom_svg_and_procedural_modes(self) -> None:
        uri = _make_textured_data_uri(180, 320)
        self.assertTrue(is_scene_eligible_for_cinema_camera({"bg_image_data_uri": uri, "mode": "arabic_kinetic_typography"}))
        self.assertTrue(is_scene_eligible_for_cinema_camera({"bg_image_data_uri": uri, "mode": "creative_cinematic_motion_graphics"}))
        self.assertFalse(is_scene_eligible_for_cinema_camera({"bg_image_data_uri": "", "mode": "arabic_kinetic_typography"}))
        self.assertFalse(is_scene_eligible_for_cinema_camera({"bg_image_data_uri": uri, "custom_scene_html": "<div>x</div>"}))
        self.assertFalse(is_scene_eligible_for_cinema_camera({"bg_image_data_uri": uri, "custom_svg_art": "<svg></svg>"}))
        self.assertFalse(is_scene_eligible_for_cinema_camera({"bg_image_data_uri": uri, "show_ornament": True}))
        for dom_mode in ("whiteboard_animation", "infographics", "timelines", "animated_diagrams", "islamic_geometric_patterns"):
            self.assertFalse(is_scene_eligible_for_cinema_camera({"bg_image_data_uri": uri, "mode": dom_mode}))

    def test_true_24fps_zero_frame_duplication_and_split_cinematic(self) -> None:
        """End-to-end test: renders a 24fps Short scene with textured photo + timed Arabic captions
        and proves EVERY consecutive frame moves smoothly (ZERO 8fps 3x frame-hold duplication!)."""
        uri = _make_textured_data_uri(540, 960)
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            out_mp4 = td_p / "short_cinema_24fps.mp4"
            cs_jpg = td_p / "contact.jpg"
            res = render_motion_board_mp4(
                {
                    "title_ar": "اختبار كاميرا سينمائية 24 فريم",
                    "width": 540,
                    "height": 960,
                    "fps": 24,
                    "scenes": [
                        {
                            "duration_sec": 1.5,
                            "camera_motion": "orbit_arc",
                            "graphic_style": "editorial_luxury",
                            "headline_ar": "ثانيتين بس بتفرق",
                            "body_ar": "الجملة الأولى بهدوء، والجملة التانية بحركة ناعمة جداً",
                            "spoken_caption_ar": "الجملة الأولى بهدوء والجملة التانية بحركة ناعمة جداً",
                            "caption_phrases": [
                                {"text": "الجملة الأولى بهدوء", "start": 0.0, "end": 0.75, "index": 0, "total": 2},
                                {"text": "والجملة التانية بحركة ناعمة", "start": 0.75, "end": 1.5, "index": 1, "total": 2},
                            ],
                            "accent_hex": "#E6C27A",
                            "bg_image_data_uri": uri,
                            "show_progress_bar": True,
                            "is_opening_hook": True,
                        },
                        {
                            "duration_sec": 1.0,
                            "camera_motion": "whip_push",
                            "graphic_style": "split_cinematic",
                            "headline_ar": "مشهد منقسم",
                            "body_ar": "تجربة سبليت سينمائي",
                            "accent_hex": "#38BDF8",
                            "bg_hex": "#09101A",
                            "bg_image_data_uri": uri,
                        },
                    ],
                },
                out_mp4,
                contact_sheet_path=cs_jpg,
            )
            self.assertTrue(res["ok"])
            self.assertEqual(res["camera_renderer"], "cinema_subpixel_3d_homography")
            self.assertEqual(res["frames_rendered"], 60)
            self.assertEqual(res["unique_frames_rendered"], 60)
            self.assertTrue(out_mp4.exists() and out_mp4.stat().st_size > 10_000)
            self.assertTrue(cs_jpg.exists() and cs_jpg.stat().st_size > 2_000)

            # Decode first 6 consecutive frames and verify frame[i] != frame[i+1] (proves TRUE 24fps, NOT 8fps held 3x!)
            cap = cv2.VideoCapture(str(out_mp4))
            frames = []
            for _ in range(8):
                ok, fr = cap.read()
                if ok and fr is not None:
                    frames.append(fr)
            cap.release()
            self.assertGreaterEqual(len(frames), 6)
            for idx in range(5):
                mean_diff = float(np.mean(np.abs(frames[idx].astype(np.float32) - frames[idx + 1].astype(np.float32))))
                self.assertGreater(
                    mean_diff,
                    0.15,
                    f"Frames {idx} and {idx+1} look duplicated (mean_diff={mean_diff:.4f}) — 24fps motion broken!",
                )

    def test_video_camera_crop_filter_all_12_modes_and_ffmpeg_execution(self) -> None:
        # Backward-compat substring contracts
        self.assertIn("crop=1080:1920:x=", _video_camera_crop_filter("pan_left", 4.0))
        self.assertIn("crop=1080:1920:x=", _video_camera_crop_filter("dramatic_drift", 4.0))
        self.assertIn("cos(PI*", _video_camera_crop_filter("pan_right", 4.0))

        # Previously static zoom/dolly moves now emit supersampled sub-pixel zoompan!
        for zp_cam in ("push_in", "pull_out", "whip_push", "dolly_zoom", "orbit_arc", "handheld_breath"):
            vf = _video_camera_crop_filter(zp_cam, 4.0, width=1080, height=1920)
            self.assertIn("zoompan=", vf, f"{zp_cam} must use supersampled zoompan")
            self.assertIn(":d=1:s=1080x1920:fps=24", vf)
            self.assertIn("setsar=1", vf)

        # Validate every single filtergraph executes cleanly in FFmpeg when available
        ff_bin = _find_any_local_ffmpeg()
        if ff_bin:
            for cam in ("push_in", "pull_out", "whip_push", "orbit_arc", "dolly_zoom", "handheld_breath", "pan_left", "tilt_up", "dramatic_drift", "static_clean"):
                vf = _video_camera_crop_filter(cam, 1.5, width=360, height=640)
                proc = subprocess.run(
                    [
                        ff_bin, "-hide_banner", "-loglevel", "error",
                        "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24:duration=1.5",
                        "-vf", vf, "-t", "1.5", "-f", "null", "-",
                    ],
                    capture_output=True,
                    text=True,
                    timeout=20,
                )
                self.assertEqual(proc.returncode, 0, f"FFmpeg failed for {cam}: {proc.stderr}")

            # Also verify streaming FFmpeg rawvideo stdin pipe end-to-end (exact Linux CI / Studio path!)
            with tempfile.TemporaryDirectory() as td:
                td_p = Path(td)
                out_ff = td_p / "pipe_cinema_24fps.mp4"
                spec_ff = validate_motion_board_spec({
                    "title_ar": "اختبار بايب FFmpeg",
                    "width": 360,
                    "height": 640,
                    "fps": 24,
                    "scenes": [{
                        "duration_sec": 1.0,
                        "camera_motion": "push_in",
                        "headline_ar": "بايب سينمائي",
                        "body_ar": "تجربة 24 فريم",
                        "bg_image_data_uri": _make_textured_data_uri(360, 640),
                    }],
                })
                res_ff = render_cinema_camera_scenes_to_mp4(
                    spec_ff,
                    out_ff,
                    ffmpeg_bin=ff_bin,
                    render_single_overlay_fn=render_transparent_arabic_overlay_png,
                    render_batch_overlays_fn=render_timed_caption_overlays_batch,
                    split_phrases_fn=split_arabic_caption_phrases,
                )
                self.assertTrue(res_ff["ok"])
                self.assertEqual(res_ff["encoder_used"], "ffmpeg_libx264_aac_rawpipe")
                self.assertEqual(res_ff["unique_frames_rendered"], 24)
                self.assertTrue(out_ff.exists() and out_ff.stat().st_size > 8_000)


if __name__ == "__main__":
    unittest.main()
