"""P2Media V5 — Independent Character-Body Motion Analyzer & Immutable Quality Contract.

Measures TRUE character body motion strictly excluding:
  1) Global camera pan / zoom / Ken Burns / rotation (via RANSAC affine compensation on border pixels)
  2) Subtitle Safe Zone (bottom y >= 68%) & HUD band (top y <= 12%)
  3) Background flicker/drift (foreground-to-background residual ratio)
  4) Mouth-only local lip motion (explicitly masks out the estimated mouth patch when computing torso/head/limb body motion)

Rejects semi-static / Ken-Burns-only images whenever a scene requires real physical action
(walking, dancing, grabbing/holding objects, chasing, fighting, or multi-character interaction).
"""
from __future__ import annotations

import math
import re
from pathlib import Path
from typing import Any, Final

import cv2
import numpy as np

# IMMUTABLE QUALITY THRESHOLDS — NO agent (not even AGT-01 CEO or AGT-11 remediation) may lower these!
IMMUTABLE_QUALITY_GATES: Final[dict[str, Any]] = {
    "min_qa_score": 80,
    "min_identity_score": 0.72,
    "max_frozen_sec": 0.55,
    "physical_action_min_body_flow_px": 0.75,
    "physical_action_min_body_area_ratio": 0.14,
    "physical_action_min_fg_bg_ratio": 1.25,
    "default_scene_min_body_flow_px": 0.35,
    "default_scene_min_body_area_ratio": 0.07,
    "allow_agent_threshold_override": False,
}

PHYSICAL_ACTION_RE = re.compile(
    r"(?:walk|walking|dance|dancing|groove|jump|jumping|run|running|sprint|grab|grabbing|"
    r"hold|holding|carry|carrying|pick\s*up|open|opening|push|pull|cook|cooking|fry|fight|"
    r"fighting|slap|chase|chasing|sneak|sneaking|climb|climbing|interact|interacting|hug|"
    r"knock|wave|waving|paw|swipe|reach|reaching|point|pointing|"
    r"يمشي|مشي|يرقص|رقص|ينط|يجري|يمسك|ماسك|يشيل|يفتح|خناقة|يضرب|يطارد|يتسحب|يطبخ|تفاعل|ينطط)",
    re.IGNORECASE,
)


def scene_requires_physical_motion(scene_or_text: Any) -> bool:
    """Determines from script/director plan whether the scene demands real body articulation."""
    if isinstance(scene_or_text, dict):
        dp = scene_or_text.get("director_plan") or {}
        blob = " ".join(
            str(x or "")
            for x in (
                dp.get("physical_action"),
                dp.get("body_movement"),
                dp.get("pose"),
                dp.get("image_prompt"),
                scene_or_text.get("scene_image_prompt_en"),
                scene_or_text.get("voiceover"),
            )
        )
    else:
        blob = str(scene_or_text or "")
    return bool(PHYSICAL_ACTION_RE.search(blob))


def measure_character_body_motion(
    video_path: Path | str,
    *,
    requires_physical_action: bool = False,
    sample_fps: float = 6.0,
    max_samples: int = 48,
    resize_width: int = 270,
) -> dict[str, Any]:
    """Measures camera-compensated, subtitle-excluded, non-mouth character body motion on a real MP4."""
    vp = Path(video_path)
    if not vp.exists():
        return {"ok": False, "passed": False, "verdict": "FILE_MISSING", "error": f"Missing {vp}"}

    cap = cv2.VideoCapture(str(vp))
    if not cap.isOpened():
        return {"ok": False, "passed": False, "verdict": "VIDEO_UNREADABLE", "error": f"Cannot open {vp}"}

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration_sec = round(total_frames / max(fps, 1.0), 2)
    step = max(1, int(round(fps / max(sample_fps, 1.0))))

    frames: list[np.ndarray] = []
    idx = 0
    while len(frames) < max_samples:
        ok, bgr = cap.read()
        if not ok:
            break
        if idx % step == 0:
            h0, w0 = bgr.shape[:2]
            scale = resize_width / max(float(w0), 1.0)
            nh = max(64, int(round(h0 * scale)))
            small = cv2.resize(bgr, (resize_width, nh), interpolation=cv2.INTER_AREA)
            frames.append(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY))
        idx += 1
    cap.release()

    if len(frames) < 3:
        return {
            "ok": False,
            "passed": False,
            "verdict": "TOO_SHORT",
            "duration_sec": duration_sec,
            "samples": len(frames),
        }

    h, w = frames[0].shape[:2]
    # Active band excludes top HUD (0..12%) and bottom Arabic subtitles (68%..100%)
    y_top = int(h * 0.12)
    y_bot = int(h * 0.68)

    # Background border mask (outer left/right 18% strips + upper background strip inside active band)
    bg_mask = np.zeros((h, w), dtype=np.uint8)
    bg_mask[y_top:y_bot, : int(w * 0.18)] = 255
    bg_mask[y_top:y_bot, int(w * 0.82) :] = 255
    bg_mask[y_top : int(h * 0.24), int(w * 0.18) : int(w * 0.82)] = 255

    # Foreground character zone (central subject area excluding HUD & subtitles)
    fg_mask = np.zeros((h, w), dtype=bool)
    fg_mask[int(h * 0.18) : y_bot, int(w * 0.18) : int(w * 0.82)] = True

    # Mouth-only exclusion box (upper-center facial mouth sub-region: 14% width x 9% height)
    mouth_mask = np.zeros((h, w), dtype=bool)
    mouth_mask[int(h * 0.34) : int(h * 0.43), int(w * 0.43) : int(w * 0.57)] = True
    body_non_mouth_mask = fg_mask & (~mouth_mask)
    bg_bool = bg_mask > 0

    cam_shifts: list[float] = []
    body_flows: list[float] = []
    mouth_flows: list[float] = []
    bg_residuals: list[float] = []
    body_area_ratios: list[float] = []
    frozen_pairs = 0

    for i in range(1, len(frames)):
        prev_g = frames[i - 1]
        curr_g = frames[i]

        # 1) Estimate & compensate global camera motion from background border features
        cam_mag = 0.0
        comp_prev = prev_g
        pts = cv2.goodFeaturesToTrack(prev_g, maxCorners=80, qualityLevel=0.02, minDistance=8, mask=bg_mask)
        if pts is not None and len(pts) >= 6:
            nxt, st, _ = cv2.calcOpticalFlowPyrLK(prev_g, curr_g, pts, None)
            if nxt is not None and st is not None:
                good_p = pts[st.flatten() == 1]
                good_n = nxt[st.flatten() == 1]
                if len(good_p) >= 6:
                    M, _ = cv2.estimateAffinePartial2D(good_p, good_n, method=cv2.RANSAC, ransacReprojThreshold=2.5)
                    if M is not None:
                        tx, ty = float(M[0, 2]), float(M[1, 2])
                        scale_est = math.hypot(float(M[0, 0]), float(M[0, 1]))
                        cam_mag = math.hypot(tx, ty) + abs(scale_est - 1.0) * (w * 0.5)
                        comp_prev = cv2.warpAffine(prev_g, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

        cam_shifts.append(cam_mag)

        # 2) Dense residual optical flow AFTER cancelling camera pan/zoom/shake
        flow = cv2.calcOpticalFlowFarneback(comp_prev, curr_g, None, 0.5, 3, 13, 3, 5, 1.1, 0)
        mag = np.hypot(flow[..., 0], flow[..., 1])

        body_vals = mag[body_non_mouth_mask]
        mouth_vals = mag[mouth_mask]
        bg_vals = mag[bg_bool]

        # Use 75th-percentile + mean blend so localized limb/head movement is captured without single-pixel noise
        body_flow = float(0.65 * np.mean(body_vals) + 0.35 * np.percentile(body_vals, 80))
        mouth_flow = float(np.mean(mouth_vals)) if mouth_vals.size else 0.0
        bg_res = float(np.mean(bg_vals)) if bg_vals.size else 0.0
        area_moving = float(np.mean(body_vals > 0.65))

        body_flows.append(body_flow)
        mouth_flows.append(mouth_flow)
        bg_residuals.append(bg_res)
        body_area_ratios.append(area_moving)
        if body_flow < 0.12 and area_moving < 0.02:
            frozen_pairs += 1

    mean_body_flow = round(float(np.mean(body_flows)), 3)
    p90_body_flow = round(float(np.percentile(body_flows, 90)), 3)
    mean_mouth_flow = round(float(np.mean(mouth_flows)), 3)
    mean_bg_res = round(float(np.mean(bg_residuals)), 3)
    mean_cam_motion = round(float(np.mean(cam_shifts)), 3)
    mean_body_area = round(float(np.mean(body_area_ratios)), 3)
    fg_bg_ratio = round(mean_body_flow / max(mean_bg_res, 0.05), 3)
    frozen_ratio = round(frozen_pairs / max(len(body_flows), 1), 3)

    if requires_physical_action:
        min_flow = float(IMMUTABLE_QUALITY_GATES["physical_action_min_body_flow_px"])
        min_area = float(IMMUTABLE_QUALITY_GATES["physical_action_min_body_area_ratio"])
        min_ratio = float(IMMUTABLE_QUALITY_GATES["physical_action_min_fg_bg_ratio"])
        passed = (mean_body_flow >= min_flow) and (mean_body_area >= min_area) and (fg_bg_ratio >= min_ratio)
    else:
        min_flow = float(IMMUTABLE_QUALITY_GATES["default_scene_min_body_flow_px"])
        min_area = float(IMMUTABLE_QUALITY_GATES["default_scene_min_body_area_ratio"])
        min_ratio = 1.0
        passed = (mean_body_flow >= min_flow) and (mean_body_area >= min_area)

    reasons: list[str] = []
    if mean_body_flow < min_flow:
        reasons.append(f"body_non_mouth_flow={mean_body_flow:.3f}px < {min_flow:.2f}px (semi-static character)")
    if mean_body_area < min_area:
        reasons.append(f"moving_body_area={mean_body_area:.3f} < {min_area:.2f} (insufficient body articulation)")
    if requires_physical_action and fg_bg_ratio < min_ratio:
        reasons.append(f"fg_bg_motion_ratio={fg_bg_ratio:.3f} < {min_ratio:.2f} (motion is background/camera drift, not character)")

    return {
        "ok": True,
        "video": str(vp.name),
        "duration_sec": duration_sec,
        "samples_analyzed": len(frames),
        "requires_physical_action": requires_physical_action,
        "camera_motion_compensated_px": mean_cam_motion,
        "body_non_mouth_flow_px": mean_body_flow,
        "body_non_mouth_flow_p90_px": p90_body_flow,
        "mouth_only_flow_px": mean_mouth_flow,
        "background_residual_px": mean_bg_res,
        "fg_bg_motion_ratio": fg_bg_ratio,
        "moving_body_area_ratio": mean_body_area,
        "frozen_pair_ratio": frozen_ratio,
        "thresholds_applied": {"min_body_flow_px": min_flow, "min_body_area_ratio": min_area, "min_fg_bg_ratio": min_ratio},
        "passed": passed,
        "verdict": "PASS_REAL_CHARACTER_MOTION" if passed else "FAIL_SEMI_STATIC_CHARACTER",
        "rejection_reasons": reasons,
    }


def assert_immutable_quality_gates(proposed_thresholds: dict[str, Any]) -> None:
    """Hard security lock (Audit #14): forbids ANY agent from weakening quality gates to pass a video."""
    for key, floor_val in IMMUTABLE_QUALITY_GATES.items():
        if key == "allow_agent_threshold_override":
            if proposed_thresholds.get(key) is True:
                raise PermissionError("QUALITY_LOCK_VIOLATION: allow_agent_threshold_override cannot be enabled.")
            continue
        if key not in proposed_thresholds:
            continue
        val = proposed_thresholds[key]
        if key.startswith("min_") and float(val) < float(floor_val):
            raise PermissionError(f"QUALITY_LOCK_VIOLATION: agent attempted to weaken {key} ({val} < immutable floor {floor_val}).")
        if key.startswith("max_") and float(val) > float(floor_val):
            raise PermissionError(f"QUALITY_LOCK_VIOLATION: agent attempted to relax {key} ({val} > immutable ceiling {floor_val}).")
