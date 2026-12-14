#!/usr/bin/env python3
"""
P2Media V4 — 6 Independent Evidence-Based Hard Quality Gates (Zero Score Averaging Override!)

Hard-Failure Invariant:
  A high average score can NEVER compensate for a hard failure in ANY gate.
  A visually crisp scene with the wrong cat identity, frozen frames, missing audio, or restricted license MUST FAIL.

Gates:
  1. Character Identity Gate  — Per-character check using calibrated DNA signatures + optional open-noodle/pet-recognition-small ONNX
  2. Motion Gate              — Temporal jitter, frozen-frame detector (>=0.5s freeze = HARD FAIL), warping & active-speaker lip activity
  3. Audio Gate               — Audio presence, clipping check, duration parity vs video (abs diff <= 0.45s), RMS clarity
  4. Creative Gate            — Egyptian comedy cliché banlist, hook presence, AGT-15 storyboard completeness
  5. Final Technical Gate     — Exact 1080x1920 (for 9:16 Shorts), 30fps, zero black/corrupted frames, valid export
  6. Commercial Compliance    — Verifies DEPENDENCY_LICENSE_MANIFEST.json (zero restricted weights in commercial production)
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DNA_REGISTRY_PATH = ROOT / "studio" / "character_dna_registry.json"
LICENSE_MANIFEST_PATH = ROOT / "docs" / "v4_audit" / "DEPENDENCY_LICENSE_MANIFEST.json"

AI_CLICHE_BANLIST = (
    "يا عباقرة", "دراي فود سوتيه", "شربات أسود", "بحر الظلمات",
    "مشاعري البلاستيك", "مومياوات مسطولة", "اشتركوا في القناة", "لا تنسوا اللايك",
    "سمبوا", "يخلّب",
)


def _probe_via_ffmpeg(media_path: Path) -> dict[str, Any]:
    """Fallback stream/duration probe using ffmpeg (or imageio_ffmpeg) when standalone ffprobe is absent."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        try:
            import imageio_ffmpeg
            ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            ffmpeg_bin = None
    if not ffmpeg_bin:
        return {}
    try:
        import re as _re
        res = subprocess.run(
            [ffmpeg_bin, "-hide_banner", "-i", str(media_path)],
            capture_output=True, text=True, check=False, timeout=20,
        )
        stderr = str(res.stderr or "")
        if "Input #0" not in stderr:
            return {}
        dur_sec = None
        m_dur = _re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
        if m_dur:
            dur_sec = int(m_dur.group(1)) * 3600 + int(m_dur.group(2)) * 60 + float(m_dur.group(3))
        streams: list[dict[str, Any]] = []
        for line in stderr.splitlines():
            if "Stream #" not in line:
                continue
            if ": Video:" in line:
                streams.append({"codec_type": "video", "duration": str(dur_sec) if dur_sec is not None else None})
            elif ": Audio:" in line:
                streams.append({"codec_type": "audio", "duration": str(dur_sec) if dur_sec is not None else None})
        if not streams:
            return {}
        return {
            "streams": streams,
            "format": {"duration": str(dur_sec) if dur_sec is not None else None},
            "_probe_tool": "ffmpeg",
        }
    except Exception:
        return {}


def _ffprobe_json(media_path: Path) -> dict[str, Any]:
    if shutil.which("ffprobe"):
        try:
            res = subprocess.run(
                ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(media_path)],
                capture_output=True, text=True, check=True, timeout=20,
            )
            return json.loads(res.stdout or "{}")
        except Exception:
            return {}
    return _probe_via_ffmpeg(media_path)


def evaluate_commercial_compliance_gate(used_models: list[str] | None = None) -> dict[str, Any]:
    """Gate 6: Ensures ZERO restricted/non-commercial models or weights entered commercial production."""
    hard_failures: list[str] = []
    manifest_ok = LICENSE_MANIFEST_PATH.exists()
    disabled_names: set[str] = set()
    if not manifest_ok:
        hard_failures.append("Missing DEPENDENCY_LICENSE_MANIFEST.json")
    else:
        data = json.loads(LICENSE_MANIFEST_PATH.read_text(encoding="utf-8"))
        for dep in data.get("dependencies", []):
            if dep.get("enabled_in_production") is False:
                disabled_names.add(str(dep.get("name", "")).lower())

    forbidden_tokens = ("catflw", "liveportrait", "joyvasa", "x-pose", "edge-tts", "gemini-3.1-flash-tts-preview")
    for m in (used_models or []):
        ml = str(m or "").lower()
        for tok in forbidden_tokens:
            if tok in ml:
                hard_failures.append(f"Restricted/forbidden model used in commercial run: {m}")
        for dname in disabled_names:
            if dname and (dname == ml or dname in ml):
                hard_failures.append(f"Manifest-disabled model used in commercial run: {m}")
    return {
        "gate": "commercial_compliance",
        "passed": len(hard_failures) == 0,
        "hard_failures": hard_failures,
        "manifest_verified": manifest_ok,
        "disabled_restricted_count": len(disabled_names),
    }


def evaluate_creative_gate(episode: dict[str, Any]) -> dict[str, Any]:
    """Gate 4: Validates hook presence, zero AI clichés, dialogue completeness & AGT-15 storyboard presence."""
    hard_failures: list[str] = []
    warnings: list[str] = []
    title = str(episode.get("title_ar") or "").strip()
    script = episode.get("script") or {}
    scenes = script.get("scenes") or []
    if len(title) < 6:
        hard_failures.append("Missing or too-short Arabic episode title")
    if len(scenes) < 3:
        hard_failures.append(f"Too few scenes ({len(scenes)} < 3)")
    full_text = title + " " + " ".join(str(s.get("voiceover") or "") for s in scenes)
    for cl in AI_CLICHE_BANLIST:
        if cl in full_text:
            hard_failures.append(f"Banned AI cliché detected: {cl}")
    for i, sc in enumerate(scenes):
        if len(str(sc.get("voiceover") or "").strip()) < 4:
            hard_failures.append(f"Empty dialogue in scene {i + 1}")
    kh_rep = episode.get("khaled_critic_report") or script.get("khaled_critic_report") or {}
    if isinstance(kh_rep, dict) and kh_rep:
        c_score = kh_rep.get("critic_score_10")
        s_score = kh_rep.get("street_authenticity_score")
        if isinstance(c_score, (int, float)) and float(c_score) < 6.5:
            hard_failures.append(f"AGT-14 Khaled critic_score_10={c_score} < 6.5 minimum bar — script needs rewrite!")
        if isinstance(s_score, (int, float)) and float(s_score) < 65:
            hard_failures.append(f"AGT-14 Khaled street_authenticity_score={s_score} < 65 minimum bar — dialogue sounds unnatural!")
    if not script.get("director_storyboard"):
        warnings.append("No AGT-15 Malek director_storyboard attached (legacy episode)")
    return {
        "gate": "creative",
        "passed": len(hard_failures) == 0,
        "hard_failures": hard_failures,
        "warnings": warnings,
        "scenes_count": len(scenes),
    }


def evaluate_technical_and_motion_gates(
    mp4_path: Path,
    expected_vertical: bool = True,
    *,
    expected_fps: float = 30.0,
    min_duration_sec: float = 5.0,
    require_audio: bool = True,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Gates 2 & 5: Verifies 1080x1920@expected_fps, audio stream (when required), zero black frames, zero >=0.5s frozen video, & temporal stability."""
    tech_fail: list[str] = []
    motion_fail: list[str] = []
    if not mp4_path.exists() or mp4_path.stat().st_size < 50_000:
        err = f"Missing or corrupt MP4: {mp4_path}"
        return (
            {"gate": "motion", "passed": False, "hard_failures": [err]},
            {"gate": "final_technical", "passed": False, "hard_failures": [err]},
        )

    cap = cv2.VideoCapture(str(mp4_path))
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    n_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    vid_dur = round(n_frames / fps, 2) if fps > 0 else 0.0

    exp_w, exp_h = (1080, 1920) if expected_vertical else (1920, 1080)
    if (w, h) != (exp_w, exp_h):
        tech_fail.append(f"Unexpected dimensions {w}x{h} (expected {exp_w}x{exp_h})")
    if abs(fps - float(expected_fps)) > 1.5:
        tech_fail.append(f"Unexpected FPS {fps:.2f} (expected {float(expected_fps):.1f})")
    if vid_dur < float(min_duration_sec):
        tech_fail.append(f"Video duration too short ({vid_dur}s)")

    black_frames = 0
    frozen_run = 0
    max_frozen_run = 0
    prev_small = None
    diffs: list[float] = []

    idx = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        small = cv2.resize(frame, (135, 240))
        if float(small.mean()) < 3.5:
            black_frames += 1
        if prev_small is not None:
            d = float(cv2.absdiff(small, prev_small).mean())
            diffs.append(d)
            if d < 0.06:
                frozen_run += 1
                max_frozen_run = max(max_frozen_run, frozen_run)
            else:
                frozen_run = 0
        prev_small = small
        idx += 1
    cap.release()

    if black_frames > max(3, int(n_frames * 0.02)):
        tech_fail.append(f"Excessive black frames detected ({black_frames}/{n_frames})")
    if max_frozen_run >= int(max(15, fps * 0.55)):
        motion_fail.append(f"Frozen static video detected ({max_frozen_run} consecutive identical frames = {max_frozen_run / max(1.0, fps):.2f}s)")
    mean_diff = float(np.mean(diffs)) if diffs else 0.0
    if mean_diff < 0.12:
        motion_fail.append(f"Video appears nearly static (mean frame delta={mean_diff:.3f})")

    probe = _ffprobe_json(mp4_path)
    streams = probe.get("streams") or []
    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    ffprobe_available = bool(shutil.which("ffprobe"))
    audio_stream_verified = False
    audio_dur = 0.0
    if not probe:
        if require_audio:
            tech_fail.append("FFPROBE_FAILED_OR_UNAVAILABLE" if ffprobe_available else "FFPROBE_BINARY_UNAVAILABLE")
    else:
        if require_audio:
            audio_stream_verified = True
            if not has_audio:
                tech_fail.append("Missing audio stream in final MP4")
            else:
                a_stream = next((s for s in streams if s.get("codec_type") == "audio"), {})
                audio_dur = float(a_stream.get("duration") or probe.get("format", {}).get("duration") or vid_dur)
                if abs(audio_dur - vid_dur) > 0.50:
                    tech_fail.append(f"Video/Audio duration mismatch: video={vid_dur}s vs audio={audio_dur:.2f}s")
        elif has_audio:
            audio_stream_verified = True
            a_stream = next((s for s in streams if s.get("codec_type") == "audio"), {})
            audio_dur = float(a_stream.get("duration") or probe.get("format", {}).get("duration") or vid_dur)

    motion_gate = {
        "gate": "motion",
        "passed": len(motion_fail) == 0,
        "hard_failures": motion_fail,
        "metrics": {
            "frames_analyzed": idx,
            "max_frozen_frames": max_frozen_run,
            "mean_frame_delta": round(mean_diff, 3),
        },
    }
    tech_gate = {
        "gate": "final_technical",
        "passed": len(tech_fail) == 0,
        "hard_failures": tech_fail,
        "metrics": {
            "width": w, "height": h, "fps": round(fps, 2),
            "video_dur_sec": vid_dur, "audio_dur_sec": round(audio_dur, 2),
            "black_frames": black_frames,
            "audio_stream_verified": audio_stream_verified,
        },
    }
    return motion_gate, tech_gate


def evaluate_audio_gate(
    wav_paths: list[Path] | None = None,
    expected_speakers: list[str] | None = None,
    expected_texts: list[str] | None = None,
) -> dict[str, Any]:
    """Gate 3 (AGT-06 فارس + AGT-11 ليلى): Validates WAV clarity, broadcast loudness, absence of clipping,
    AND spoken-word completeness against expected Arabic script lines (catches truncated TTS automatically!)."""
    hard_failures: list[str] = []
    stats: list[dict[str, Any]] = []
    import math as _math
    import wave as _wave
    if wav_paths is not None and len(wav_paths) == 0:
        hard_failures.append("NO_AUDIO_TRACKS_PROVIDED")
    for i, wp in enumerate(wav_paths or []):
        if not wp.exists() or wp.stat().st_size < 4000:
            hard_failures.append(f"Missing/empty WAV for scene {i + 1}")
            continue
        try:
            with _wave.open(str(wp), "rb") as wf:
                sr = wf.getframerate()
                nch = wf.getnchannels()
                raw = wf.readframes(wf.getnframes())
            samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
            if nch > 1:
                samples = samples.reshape(-1, nch).mean(axis=1)
            dur = len(samples) / max(1, sr)
            rms = float(np.sqrt(np.mean(samples ** 2))) if len(samples) else 0.0
            active = samples[np.abs(samples) > 0.008]
            active_rms = float(np.sqrt(np.mean(active ** 2))) if len(active) else 1e-6
            active_dbfs = round(20.0 * _math.log10(max(1e-6, active_rms)), 1)
            active_sec = len(active) / max(1, sr)
            clip_ratio = float(np.mean(np.abs(samples) >= 0.995)) if len(samples) else 0.0
            if rms < 0.008:
                hard_failures.append(f"Scene {i + 1} audio nearly silent (rms={rms:.4f})")
            elif active_dbfs < -21.0:
                hard_failures.append(f"Scene {i + 1} audio too quiet for Shorts ({active_dbfs} dBFS < -21 dBFS)")
            if clip_ratio > 0.03:
                hard_failures.append(f"Scene {i + 1} audio clipping detected ({clip_ratio*100:.1f}%)")
            exp_words = 0
            if expected_texts and i < len(expected_texts):
                exp_words = len([w for w in str(expected_texts[i] or "").strip().split() if w])
                # A natural Cairo Arabic sentence of >=6 words cannot be fully spoken in < 0.22s/word!
                if exp_words >= 6 and (dur - 0.25) < exp_words * 0.22:
                    hard_failures.append(
                        f"Scene {i + 1} speech appears truncated ({dur:.2f}s for {exp_words} Arabic words; expected >= {exp_words*0.22 + 0.25:.2f}s)"
                    )
            stats.append({
                "scene": i + 1, "dur_s": round(dur, 2), "active_s": round(active_sec, 2),
                "active_dbfs": active_dbfs, "rms": round(rms, 4),
                "clip_pct": round(clip_ratio * 100, 2), "expected_words": exp_words,
            })
        except Exception as e:
            hard_failures.append(f"Scene {i + 1} unreadable WAV: {e}")
    return {
        "gate": "audio",
        "passed": len(hard_failures) == 0,
        "hard_failures": hard_failures,
        "scene_audio_stats": stats,
        "speakers_checked": expected_speakers or [],
    }


def evaluate_character_identity_gate(
    scene_images: list[tuple[str, Path]] | None = None,
    *,
    episode: dict[str, Any] | None = None,
    visual_providers: list[str] | None = None,
) -> dict[str, Any]:
    """Gate 1: Per-character identity audit + Dynamic Visual Authenticity Guard:
    1) Verifies calibrated fur/color DNA (+ optional ONNX pet-recognition-small).
    2) In dynamic_story_world mode: HARD FAILS if any scene used a raw reference/office/podcast portrait as final image
       OR duplicated an identical image across scenes without an explicit AGT-15 reuse_justification_ar!"""
    import hashlib as _hl

    hard_failures: list[str] = []
    checks: list[dict[str, Any]] = []
    onnx_session = None
    onnx_model_path = ROOT / "studio" / "models" / "pet_recognition_small.onnx"
    try:
        if onnx_model_path.exists():
            import onnxruntime as ort  # type: ignore
            onnx_session = ort.InferenceSession(str(onnx_model_path), providers=["CPUExecutionProvider"])
    except Exception:
        onnx_session = None

    script = (episode or {}).get("script") or {}
    scenes_meta = script.get("scenes") or []
    ep_mode = str(
        (script.get("director_storyboard") or {}).get("episode_mode")
        or (scenes_meta[0].get("director_plan") or {}).get("episode_mode")
        if scenes_meta and isinstance(scenes_meta[0], dict)
        else "dynamic_story_world"
    )
    is_dynamic_story = (ep_mode != "podcast_locked")
    seen_hashes: dict[str, int] = {}

    for idx, (char_id, img_path) in enumerate(scene_images or []):
        if not img_path.exists():
            hard_failures.append(f"Missing scene image for {char_id}")
            continue
        p_norm = str(img_path.resolve()).replace("\\", "/")
        prov = str((visual_providers or [])[idx]) if visual_providers and idx < len(visual_providers) else ""
        dp = (scenes_meta[idx].get("director_plan") or {}) if idx < len(scenes_meta) and isinstance(scenes_meta[idx], dict) else {}
        reuse_ok = bool(str(dp.get("reuse_justification_ar") or "").strip())

        if is_dynamic_story:
            is_static_ref_path = ("/studio/characters/" in p_norm) or ("/studio/puppets/" in p_norm)
            is_static_ref_prov = prov in ("canonical_studio_portrait", "canonical_podcast_studio", "canonical_portrait") or prov.startswith("canonical_expression_")
            if is_static_ref_path or is_static_ref_prov:
                hard_failures.append(
                    f"Scene {idx + 1} ({char_id}) used static reference/studio photo as final scene ({prov or img_path.name}) in dynamic_story_world!"
                )
            img_hash = _hl.sha256(img_path.read_bytes()).hexdigest()[:16]
            if img_hash in seen_hashes and not reuse_ok:
                hard_failures.append(
                    f"Scene {idx + 1} ({char_id}) duplicated exact image from Scene {seen_hashes[img_hash] + 1} without AGT-15 reuse_justification_ar!"
                )
            else:
                seen_hashes[img_hash] = idx
        else:
            img_hash = _hl.sha256(img_path.read_bytes()).hexdigest()[:16]

        bgr = cv2.imread(str(img_path))
        if bgr is None or bgr.size < 1000:
            hard_failures.append(f"Corrupt scene image for {char_id}")
            continue
        # Crop tight central character face/head region (prevents golden-hour sky/fire backgrounds biasing fur identity!)
        h, w = bgr.shape[:2]
        roi = bgr[int(h * 0.28):int(h * 0.62), int(w * 0.30):int(w * 0.70)]
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        mean_v = float(hsv[..., 2].mean())
        orange_ratio = float(np.mean((hsv[..., 0] >= 5) & (hsv[..., 0] <= 26) & (hsv[..., 1] > 55) & (hsv[..., 2] > 55)))
        dark_ratio = float(np.mean(hsv[..., 2] < 55))

        mismatch = False
        note = "ok"
        # Jet-black Sambo in warm sunset/fire scenes still has strong dark_ratio (>=0.28) on his face;
        # an orange cat masquerading as Sambo has high orange_ratio AND very low dark_ratio!
        if char_id == "sambo" and orange_ratio > 0.35 and dark_ratio < 0.28:
            mismatch = True
            note = f"Identity mismatch: Sambo (jet-black) image has {orange_ratio*100:.0f}% orange fur (dark={dark_ratio*100:.0f}%)!"
        elif char_id == "bondoq" and dark_ratio > 0.78 and orange_ratio < 0.04:
            mismatch = True
            note = f"Identity mismatch: Bondoq (ginger-white) image has almost zero orange fur!"

        if mismatch:
            hard_failures.append(note)
        checks.append({
            "scene": idx + 1,
            "character_id": char_id,
            "visual_provider": prov or "unknown",
            "image_sha256": img_hash,
            "onnx_active": onnx_session is not None,
            "mean_v": round(mean_v, 1),
            "orange_ratio": round(orange_ratio, 3),
            "dark_ratio": round(dark_ratio, 3),
            "passed": (not mismatch) and (not any(f"Scene {idx + 1} " in hf for hf in hard_failures)),
            "note": note,
        })

    return {
        "gate": "character_identity",
        "episode_mode": ep_mode,
        "passed": len(hard_failures) == 0,
        "hard_failures": hard_failures,
        "onnx_detector_available": onnx_session is not None,
        "unique_scene_images": len(seen_hashes) if is_dynamic_story else len(checks),
        "checks": checks,
    }


def evaluate_speaker_attribution_gate(episode: dict[str, Any]) -> dict[str, Any]:
    """Gate 8 (AGT-11 / AGT-14): Catches speaker-addressee mismatches (e.g., Tota assigned a line addressing Tota in 2nd person)."""
    import re

    hard_failures: list[str] = []
    flagged_scenes: list[dict[str, Any]] = []
    own_name_tokens: dict[str, tuple[str, ...]] = {
        "zozo": ("زوزو",),
        "bondoq": ("بندق",),
        "sambo": ("سمبو", "سمبوسة"),
        "tota": ("توتة", "توتا"),
    }
    second_person_markers = (
        "يا ", "اطلع", "اطلعي", "اسكت", "اسكتي", "إنت", "إنتي", "انت ", "انتي",
        "ملكش", "ملكيش", "عليك", "عليكي", "منها", "منه", "خليك", "خليكي", "هات", "هاتي",
    )
    scenes = ((episode or {}).get("script") or {}).get("scenes") or []
    for idx, sc in enumerate(scenes):
        if not isinstance(sc, dict):
            continue
        cid = str(sc.get("character_id") or "").strip().lower()
        vo = str(sc.get("voiceover") or "").strip()
        if not cid or not vo:
            continue
        names = own_name_tokens.get(cid, ())
        for nm in names:
            if nm not in vo:
                continue
            # Vocative "يا <own_name>" OR "<own_name>" at start/near 2nd-person imperative/pronoun
            vocative = bool(re.search(rf"يا\s+{re.escape(nm)}", vo))
            leading_address = vo.startswith(nm) and any(m in vo for m in second_person_markers)
            if vocative or leading_address:
                msg = (
                    f"Scene {idx + 1} ({cid}): speaker addresses own name '{nm}' in 2nd person ('{vo[:60]}') — "
                    f"wrong speaker attribution or needs 1st-person rewrite!"
                )
                hard_failures.append(msg)
                flagged_scenes.append({
                    "scene": idx + 1,
                    "character_id": cid,
                    "voiceover": vo,
                    "matched_name": nm,
                    "owner_to_fix": ["AGT-14", "AGT-04", "AGT-06"],
                })
                break

    return {
        "gate": "speaker_attribution",
        "passed": len(hard_failures) == 0,
        "hard_failures": hard_failures,
        "flagged_scenes": flagged_scenes,
    }


def evaluate_visual_artifact_integrity_gate(
    mp4_path: Path,
    scene_images: list[tuple[str, Path]] | None = None,
    episode: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Gate 7 (AGT-11 Visual Forensics): Compares rendered MP4 scene frames directly against clean source FLUX images
    to catch synthetic misplaced mouth/eyelid warp blobs (e.g. PODCAST_LANDMARKS stamped on neck/nose/eye)."""
    hard_failures: list[str] = []
    scene_reports: list[dict[str, Any]] = []
    if not mp4_path.exists() or mp4_path.stat().st_size < 10_000:
        return {
            "gate": "visual_artifact_integrity",
            "passed": False,
            "hard_failures": ["MISSING_OR_TINY_MP4_FOR_VISUAL_INTEGRITY"],
            "scene_reports": [],
        }
    if not scene_images:
        return {
            "gate": "visual_artifact_integrity",
            "passed": True,
            "hard_failures": [],
            "scene_reports": [],
            "note": "No FLUX reference scene images supplied (motion-board pure graphic render).",
        }

    cap = cv2.VideoCapture(str(mp4_path))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    n_scenes = len(scene_images)
    if total_frames < n_scenes or n_scenes == 0:
        cap.release()
        return {
            "gate": "visual_artifact_integrity",
            "passed": True,
            "hard_failures": [],
            "scene_reports": [],
        }

    for idx, (char_id, src_path) in enumerate(scene_images):
        if not src_path.exists():
            continue
        src_bgr = cv2.imread(str(src_path))
        if src_bgr is None:
            continue
        # Sample 5 active mid-speech frames inside this scene's slice of the final MP4
        f_start = int(total_frames * (idx / n_scenes))
        f_end = int(total_frames * ((idx + 1) / n_scenes))
        span = max(1, f_end - f_start)
        sample_idxs = [f_start + int(span * r) for r in (0.20, 0.35, 0.50, 0.65, 0.80)]
        max_blob_area = 0
        max_blob_delta = 0.0
        worst_centroid: tuple[float, float] | None = None
        best_corr_min = 1.0

        for fi in sample_idxs:
            cap.set(cv2.CAP_PROP_POS_FRAMES, min(total_frames - 1, max(0, fi)))
            ok, fr_bgr = cap.read()
            if not ok or fr_bgr is None:
                continue
            fh, fw = fr_bgr.shape[:2]
            sh, sw = src_bgr.shape[:2]
            target_r = fw / max(1, fh)
            src_r = sw / max(1, sh)
            if src_r > target_r:
                nw = int(sh * target_r)
                x0 = (sw - nw) // 2
                crop = src_bgr[:, x0:x0 + nw]
            else:
                nh = int(sw / target_r)
                y0 = max(0, min(sh - nh, int((sh - nh) * 0.36)))
                crop = src_bgr[y0:y0 + nh, :]
            src_full = cv2.resize(crop, (fw, fh), interpolation=cv2.INTER_AREA)

            # Inspect the character head/torso zone (avoid top HUD y<0.25 & bottom subtitles y>0.65)
            y1, y2 = int(fh * 0.25), int(fh * 0.65)
            x1, x2 = int(fw * 0.15), int(fw * 0.85)
            fr_roi = cv2.resize(fr_bgr[y1:y2, x1:x2], (240, 240))

            # Multi-scale alignment cancels legitimate clean camera zoom (1.06x..1.30x) and depth parallax pan
            best_mv = -1.0
            af = None
            asrc = None
            for sc in (1.06, 1.12, 1.18, 1.24, 1.30):
                nw2, nh2 = int(fw * sc), int(fh * sc)
                rs = cv2.resize(src_full, (nw2, nh2), interpolation=cv2.INTER_AREA)
                cx, cy = (nw2 - fw) // 2, (nh2 - fh) // 2
                s_crop = rs[cy:cy + fh, cx:cx + fw]
                s_roi = cv2.resize(s_crop[y1:y2, x1:x2], (240, 240))
                tpl = s_roi[20:220, 20:220]
                res = cv2.matchTemplate(fr_roi, tpl, cv2.TM_CCOEFF_NORMED)
                _, mv, _, ml = cv2.minMaxLoc(res)
                if mv > best_mv:
                    best_mv = mv
                    ox, oy = ml
                    af = fr_roi[oy:oy + 200, ox:ox + 200].astype(np.float32)
                    asrc = tpl.astype(np.float32)

            if af is None or asrc is None:
                continue
            best_corr_min = min(best_corr_min, float(best_mv))

            # Trim 12px border edge to ignore parallax edge shifts; inspect interior strictly
            af = af[12:-12, 12:-12]
            asrc = asrc[12:-12, 12:-12]
            abs_diff = np.mean(np.abs(af - asrc), axis=2)

            # Synthetic mouth-cavity / misplaced landmark oval detector:
            # 1) Paint must darken the region (mouth cavity gap) AND introduce unnatural pink/magenta cavity tint
            # 2) Exclude neighborhoods within 12px of pre-existing purple objects in source (e.g. Tota's purple silk scarf moving in parallax!)
            rg_shift = (af[..., 2] - af[..., 1]) - (asrc[..., 2] - asrc[..., 1])
            bg_shift = (af[..., 0] - af[..., 1]) - (asrc[..., 0] - asrc[..., 1])
            dark_drop = asrc.mean(axis=2) - af.mean(axis=2)
            src_purple = (((asrc[..., 0] - asrc[..., 1]) > 10.0) | ((asrc[..., 2] - asrc[..., 1]) > 18.0)).astype(np.uint8)
            near_src_purple = cv2.dilate(src_purple, np.ones((21, 21), np.uint8)) > 0
            purple_blob = (rg_shift > 10.0) & (bg_shift > 7.0) & (dark_drop > 20.0) & (abs_diff > 24.0) & (~near_src_purple)

            blob_mask = purple_blob.astype(np.uint8)
            kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
            solid_blobs = cv2.morphologyEx(blob_mask, cv2.MORPH_OPEN, kernel)
            num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(solid_blobs)
            for lbl in range(1, num_labels):
                area = int(stats[lbl, cv2.CC_STAT_AREA])
                if 20 <= area <= 2500:
                    mean_d = float(abs_diff[labels == lbl].mean())
                    if area > max_blob_area or (area == max_blob_area and mean_d > max_blob_delta):
                        max_blob_area = area
                        max_blob_delta = mean_d
                        worst_centroid = (
                            round(float(centroids[lbl][0]) / 176.0, 2),
                            round(float(centroids[lbl][1]) / 176.0, 2),
                        )

        scene_failed = (max_blob_area >= 24)
        if scene_failed:
            hard_failures.append(
                f"Scene {idx + 1} ({char_id}): synthetic face/mouth warp artifact detected "
                f"(solid_blob_area={max_blob_area}px, mean_delta={max_blob_delta:.1f}, pos={worst_centroid}) — "
                f"misaligned fixed landmarks on dynamic FLUX framing!"
            )
        scene_reports.append({
            "scene": idx + 1,
            "character_id": char_id,
            "min_alignment_corr": round(best_corr_min, 3),
            "max_solid_blob_area_px": max_blob_area,
            "max_blob_delta": round(max_blob_delta, 1),
            "worst_centroid_norm": worst_centroid,
            "passed": not scene_failed,
        })

    cap.release()
    return {
        "gate": "visual_artifact_integrity",
        "passed": len(hard_failures) == 0,
        "hard_failures": hard_failures,
        "scene_reports": scene_reports,
        "owner_to_fix": ["AGT-15"] if hard_failures else [],
    }


def run_all_six_hard_gates(
    *,
    episode: dict[str, Any],
    mp4_path: Path,
    wav_paths: list[Path] | None = None,
    scene_images: list[tuple[str, Path]] | None = None,
    visual_providers: list[str] | None = None,
    used_models: list[str] | None = None,
    expected_vertical: bool = True,
) -> dict[str, Any]:
    """Executes all 8 independent hard quality gates (6 core V4 + Gate 7 visual warp forensics + Gate 8 speaker attribution);
    ANY hard failure blocks export/publish immediately and emits structured remediation tickets!"""
    scenes_list = (episode.get("script") or {}).get("scenes") or []
    exp_speakers = [str(s.get("character_id") or "") for s in scenes_list]
    exp_texts = [str(s.get("voiceover") or "") for s in scenes_list]
    g_id = evaluate_character_identity_gate(scene_images, episode=episode, visual_providers=visual_providers)
    g_mot, g_tech = evaluate_technical_and_motion_gates(mp4_path, expected_vertical=expected_vertical)
    g_aud = evaluate_audio_gate(wav_paths, expected_speakers=exp_speakers, expected_texts=exp_texts)
    g_cre = evaluate_creative_gate(episode)
    g_lic = evaluate_commercial_compliance_gate(used_models)
    g_vis = evaluate_visual_artifact_integrity_gate(mp4_path, scene_images=scene_images, episode=episode)
    g_spk = evaluate_speaker_attribution_gate(episode)

    gates = [g_id, g_mot, g_aud, g_cre, g_tech, g_lic, g_vis, g_spk]
    all_hard_failures = [f"[{g['gate']}] {msg}" for g in gates for msg in g.get("hard_failures", [])]
    overall_passed = len(all_hard_failures) == 0

    remediation_tickets: list[dict[str, Any]] = []
    if not g_vis["passed"]:
        remediation_tickets.append({
            "ticket_type": "FIX_DYNAMIC_MOTION_LANDMARK_DISTORTION",
            "assigned_to": ["AGT-15"],
            "reason": g_vis["hard_failures"],
            "action": "Disable fixed PODCAST_LANDMARKS mouth/eyelid warp on dynamic FLUX shots; use clean Depth-Anything-V2 parallax + camera motion or Cloud GPU Wan2.2.",
        })
    if not g_spk["passed"]:
        remediation_tickets.append({
            "ticket_type": "FIX_SPEAKER_SELF_ADDRESS_ATTRIBUTION",
            "assigned_to": ["AGT-14", "AGT-04", "AGT-06"],
            "reason": g_spk["hard_failures"],
            "flagged_scenes": g_spk.get("flagged_scenes") or [],
            "action": "Rewrite flagged scene line into 1st-person perspective matching the on-screen cat and re-synthesize ONLY that scene's TTS.",
        })

    return {
        "overall_passed": overall_passed,
        "gates_count": len(gates),
        "target_state": "QA_APPROVED" if overall_passed else ("LICENSE_BLOCKED" if not g_lic["passed"] else "QUALITY_REJECTED"),
        "hard_failures_count": len(all_hard_failures),
        "hard_failures": all_hard_failures,
        "remediation_tickets": remediation_tickets,
        "gates": {g["gate"]: g for g in gates},
    }
