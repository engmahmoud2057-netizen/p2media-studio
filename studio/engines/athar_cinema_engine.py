#!/usr/bin/env python3
"""
P2Media OMEGA 12 — Athar C++17 Multi-Aspect Software Cinema Engine (`athar_cinema`)
===================================================================================
Generalized plug-and-play wrapper around `studio/engines/athar_cpp/film.cpp`:
  - Supports BOTH 9:16 Shorts (`1080x1920`) and 16:9 Long-Form Documentaries (`1920x1080`)
  - 2.5D triangulated depth-mesh parallax on ANY FLUX/stock image plate (zero GPU, $0.00)
  - Selectable procedural FX presets (`god_rays`, `lantern_city`, `starry_horizon`,
    `sanctuary_glow`, `sea_caustics`, `celestial_night`, `relief_map`, `clean_parallax`)
  - Dynamic 3D topographic relief cartography with employee-defined `map_waypoints`
  - Dynamic Yara (`AGT-05`) hex palette (`bg_hex`, `accent_hex`)
  - Multi-shot Chapter rendering (`sub_shots`) over a SINGLE chapter narration WAV so
    5-10 minute Long-Form films require only 6-9 free Gemini TTS calls ($0.00)!
"""
from __future__ import annotations

import json
import os
import re
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFilter, ImageFont, features

ENGINE_DIR = Path(__file__).resolve().parent
CPP_DIR = ENGINE_DIR / "athar_cpp"
CACHE_DIR = CPP_DIR / ".cache"
FILM_BIN = CACHE_DIR / "film"

ATHAR_FX_TO_SCENE_ID: dict[str, int] = {
    "lantern_city": 0,
    "lantern_glow": 0,
    "god_rays": 1,
    "volumetric_rays": 1,
    "starry_horizon": 2,
    "sanctuary_glow": 3,
    "ayah_radiance": 4,
    "sea_caustics": 5,
    "ocean_caustics": 5,
    "warm_city": 6,
    "desert_dust": 7,
    "celestial_night": 8,
    "starry_night": 8,
    "clean_parallax": 9,
    "relief_map": 10,
    "relief_map_north": 10,
    "relief_map_turn": 11,
    "relief_map_route": 12,
    "relief_map_coast": 13,
}


def _hex_to_rgb_csv(hex_str: str, fallback: str) -> str:
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", str(hex_str or "").strip())
    if not m:
        return fallback
    h = m.group(1)
    return f"{int(h[0:2], 16)},{int(h[2:4], 16)},{int(h[4:6], 16)}"


def resolve_arabic_font_path() -> str:
    candidates = [
        ENGINE_DIR.parent / "fonts" / "Cairo-Bold.ttf",
        ENGINE_DIR.parent / "fonts" / "Tajawal-Bold.ttf",
        Path("/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf"),
        Path("/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf"),
        Path("/usr/share/fonts/opentype/hosny-amiri/Amiri-Bold.ttf"),
        Path("/System/Library/Fonts/Supplemental/Geeza Pro Bold.ttf"),
        Path("/System/Library/Fonts/GeezaPro.ttc"),
        Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ]
    for p in candidates:
        if p.exists():
            return str(p)
    raise RuntimeError("ATHAR_ARABIC_FONT_MISSING")


def write_arabic_sprite_rgba(
    dest: Path,
    text: str,
    *,
    size: int = 68,
    max_width: int = 840,
    metal: bool = False,
    muted: bool = False,
    accent_rgb: tuple[int, int, int] = (255, 214, 138),
) -> None:
    clean = re.sub(r"\s+", " ", str(text or "")).strip()
    fpath = resolve_arabic_font_path()
    if "ﷺ" in clean and "Noto" not in fpath and "Amiri" not in fpath:
        clean = clean.replace("ﷺ", "صلى الله عليه وسلم")
    if not clean:
        dest.write_bytes(struct.pack("<ii", 0, 0))
        return
    if len(clean) > 84:
        words = clean.split(" ")
        acc: list[str] = []
        for w in words:
            if len(" ".join(acc + [w])) > 80:
                break
            acc.append(w)
        clean = " ".join(acc) if acc else clean[:80]

    has_raqm = bool(features.check("raqm"))
    style: dict[str, Any] = {"direction": "rtl", "language": "ar"} if has_raqm else {}
    shaped = clean
    if not has_raqm:
        try:
            from arabic_reshaper import ArabicReshaper
            from bidi.algorithm import get_display

            shaped = get_display(
                ArabicReshaper(configuration={"delete_harakat": False, "shift_harakat_position": True}).reshape(clean)
            )
        except Exception:
            shaped = clean

    def _measure(pt: int) -> tuple[Any, int, int, int, int]:
        font_obj = ImageFont.truetype(fpath, max(18, pt))
        bx, by, br, bb = font_obj.getbbox(shaped, **style)
        return font_obj, bx, by, max(1, br - bx), max(1, bb - by)

    font_obj, bx, by, tw, th = _measure(size)
    if tw > max_width:
        scaled_pt = max(22, int(size * max_width / max(1, tw)))
        font_obj, bx, by, tw, th = _measure(scaled_pt)

    pad = 28
    mask = Image.new("L", (tw + 2 * pad, th + 2 * pad), 0)
    ImageDraw.Draw(mask).text((pad - bx, pad - by), shaped, fill=255, font=font_obj, **style)
    card = Image.new("RGBA", mask.size, (0, 0, 0, 0))
    for blur_r, dy, alpha_mul in ((12, 6, 0.85), (4, 3, 0.92)):
        sh_img = Image.new("RGBA", mask.size, (2, 8, 14, 0))
        sh_img.putalpha(mask.filter(ImageFilter.GaussianBlur(blur_r)).point(lambda a: round(alpha_mul * a)))
        card.alpha_composite(sh_img, (0, dy))

    base_col = (247, 243, 228, 255) if not muted else (accent_rgb[0], accent_rgb[1], accent_rgb[2], 245)
    color_layer = Image.new("RGBA", mask.size, base_col)
    if metal:
        grad = ImageDraw.Draw(color_layer)
        ar, ag, ab = accent_rgb
        for j in range(mask.height):
            f_ratio = max(0.0, min(1.0, (j - pad) / max(th, 1)))
            r_c = min(255, int(255 * (1 - 0.12 * f_ratio) + ar * 0.12 * f_ratio))
            g_c = min(255, int(246 * (1 - 0.30 * f_ratio) + ag * 0.24 * f_ratio))
            b_c = min(255, int(205 * (1 - 0.52 * f_ratio) + ab * 0.28 * f_ratio))
            grad.line((0, j, color_layer.width, j), fill=(r_c, g_c, b_c, 255))
    color_layer.putalpha(mask)
    card.alpha_composite(color_layer)
    dest.write_bytes(struct.pack("<ii", *card.size) + card.tobytes())


def resolve_athar_ffmpeg_binary() -> str:
    for cand in [
        shutil.which("ffmpeg"),
        shutil.which("ffmpeg", path="/opt/homebrew/bin:/usr/local/bin:" + os.environ.get("PATH", "")),
    ]:
        if cand:
            return cand
    try:
        import imageio_ffmpeg  # type: ignore

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).exists():
            return str(exe)
    except Exception:
        pass
    for rec_dir in (
        Path.home() / ".p2media-recovery" / "deps312" / "imageio_ffmpeg" / "binaries",
        Path.home() / ".p2media-recovery" / "python-deps" / "imageio_ffmpeg" / "binaries",
    ):
        if rec_dir.is_dir():
            for fp in sorted(rec_dir.glob("ffmpeg*")):
                if fp.is_file() and os.access(fp, os.X_OK):
                    return str(fp)
    raise RuntimeError("ATHAR_MISSING_TOOL:ffmpeg")


def ensure_athar_binary_compiled() -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    resolve_athar_ffmpeg_binary()
    compiler = shutil.which("c++") or shutil.which("g++") or shutil.which("clang++")
    if not compiler:
        raise RuntimeError("ATHAR_CPP17_COMPILER_MISSING")
    src = CPP_DIR / "film.cpp"
    if not FILM_BIN.exists() or FILM_BIN.stat().st_mtime < src.stat().st_mtime:
        subprocess.run(
            [compiler, "-std=c++17", "-pthread", "-O3", "-ffast-math", str(src), "-o", str(FILM_BIN)],
            check=True,
        )
    for key, label in {
        "makkah": "البداية",
        "madina": "الوجهة",
        "thawr": "المحطة",
        "north": "شمال",
        "south": "جنوب",
    }.items():
        sp = CACHE_DIR / f"{key}.rgba"
        if not sp.exists():
            is_cardinal = key in ("north", "south")
            write_arabic_sprite_rgba(sp, label, size=42 if is_cardinal else 54, max_width=220, muted=is_cardinal)
    return FILM_BIN


def decode_image_to_rgb_plate(image_path: Path, folder: Path, slot_name: str = "plate") -> str:
    img = Image.open(image_path).convert("RGB")
    w, h = img.size
    if max(w, h) > 2200:
        scale = 2200.0 / max(w, h)
        w, h = max(64, int(w * scale)), max(64, int(h * scale))
        img = img.resize((w, h), Image.Resampling.LANCZOS)
    raw_path = folder / f"{slot_name}.rgb"
    size_path = folder / f"{slot_name}.size"
    raw_path.write_bytes(img.tobytes())
    size_path.write_text(f"{w} {h}", encoding="utf-8")
    return slot_name


def create_fallback_gradient_plate(folder: Path, *, width: int, height: int, bg_hex: str, accent_hex: str) -> str:
    pw, ph = (960, 540) if width > height else (540, 960)
    bg_vals = [int(x) for x in _hex_to_rgb_csv(bg_hex, "11,22,34").split(",")]
    ac_vals = [int(x) for x in _hex_to_rgb_csv(accent_hex, "212,163,115").split(",")]
    img = Image.new("RGB", (pw, ph))
    draw = ImageDraw.Draw(img)
    for y in range(ph):
        r_f = y / max(1, ph - 1)
        col = (
            min(255, int(bg_vals[0] * (1 - 0.25 * r_f) + ac_vals[0] * 0.22 * (1 - r_f))),
            min(255, int(bg_vals[1] * (1 - 0.20 * r_f) + ac_vals[1] * 0.18 * (1 - r_f))),
            min(255, int(bg_vals[2] * (1 - 0.15 * r_f) + ac_vals[2] * 0.14 * (1 - r_f))),
        )
        draw.line((0, y, pw, y), fill=col)
    raw_path = folder / "plate.rgb"
    size_path = folder / "plate.size"
    raw_path.write_bytes(img.tobytes())
    size_path.write_text(f"{pw} {ph}", encoding="utf-8")
    return "plate"


def resolve_athar_fx_scene_id(fx_name: str, *, has_plate: bool) -> int:
    key = str(fx_name or "").strip().lower()
    if key in ATHAR_FX_TO_SCENE_ID:
        sid = ATHAR_FX_TO_SCENE_ID[key]
        if sid not in (8, 10, 11, 12, 13) and not has_plate:
            return 8
        return sid
    return 1 if has_plate else 8


def render_athar_shots_to_mp4(
    shots: list[dict[str, Any]],
    out_mp4: Path,
    *,
    width: int = 1080,
    height: int = 1920,
    fps: int = 24,
    audio_path: Path | None = None,
    brand_ar: str = "",
    bg_hex: str = "#07141A",
    accent_hex: str = "#E6C27A",
    clean: bool = False,
    jobs: int | None = None,
) -> dict[str, Any]:
    """Renders 1 or N sequential Athar 2.5D shots into a single H.264 BT.709 MP4 muxed with `audio_path`."""
    if not shots:
        raise ValueError("ATHAR_EMPTY_SHOTS")
    bin_path = ensure_athar_binary_compiled()
    ffmpeg_bin = resolve_athar_ffmpeg_binary()
    out_mp4 = Path(out_mp4).resolve()
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    worker_count = jobs or max(1, min(4, (os.cpu_count() or 4)))
    is_landscape = width > height
    text_max_w = 1320 if is_landscape else 830
    default_y = 690 if is_landscape else 1240
    ac_tuple = tuple(int(x) for x in _hex_to_rgb_csv(accent_hex, "230,194,122").split(","))

    total_sec = round(sum(max(0.8, float(sh.get("seconds") or 4.0)) for sh in shots) * fps) / fps
    cmd: list[str] = [
        ffmpeg_bin, "-nostdin", "-v", "error", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-video_size", f"{width}x{height}",
        "-framerate", str(fps),
        "-i", "pipe:0",
    ]
    if audio_path and Path(audio_path).exists():
        cmd += [
            "-i", str(Path(audio_path).resolve()),
            "-filter_complex", f"[1:a]aresample=48000,apad,atrim=0:{total_sec:.3f},afade=t=out:st={max(0.05, total_sec - 0.25):.3f}:d=0.25[a]",
            "-map", "0:v", "-map", "[a]",
            "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "160k",
        ]
    else:
        cmd += [
            "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
            "-map", "0:v", "-map", "1:a",
            "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
        ]
    cmd += [
        "-t", f"{total_sec:.3f}",
        "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-c:v", "libx264", "-threads", str(worker_count), "-preset", "veryfast",
        "-crf", "19" if width >= 1080 else "21",
        "-g", str(fps * 2), "-movflags", "+faststart",
    ]

    run_env = {
        **os.environ,
        "ATHAR_ACCENT_RGB": _hex_to_rgb_csv(accent_hex, "255,191,92"),
        "ATHAR_BG_RGB": _hex_to_rgb_csv(bg_hex, "4,10,16"),
    }

    with tempfile.TemporaryDirectory(dir=CACHE_DIR) as tmp_str:
        tmp_dir = Path(tmp_str)
        dest_tmp = tmp_dir / "athar_segment.mp4"
        clock = 0.0
        with subprocess.Popen(cmd + [str(dest_tmp)], stdin=subprocess.PIPE) as ff_proc:
            try:
                for idx, sh in enumerate(shots):
                    dur_s = max(0.8, float(sh.get("seconds") or 4.0))
                    f_start = round(clock * fps)
                    clock += dur_s
                    f_end = round(clock * fps)
                    frame_count = max(1, f_end - f_start)
                    shot_dir = tmp_dir / f"s_{idx:03d}"
                    shot_dir.mkdir(parents=True, exist_ok=True)

                    img_raw = sh.get("image_path")
                    img_p = Path(img_raw) if img_raw and Path(str(img_raw)).exists() else None
                    scene_id = resolve_athar_fx_scene_id(str(sh.get("athar_fx") or ""), has_plate=img_p is not None)
                    plate_slot = "plate"
                    if scene_id not in (8, 10, 11, 12, 13):
                        if img_p is not None:
                            plate_slot = decode_image_to_rgb_plate(img_p, shot_dir, "plate")
                        else:
                            plate_slot = create_fallback_gradient_plate(
                                shot_dir, width=width, height=height, bg_hex=bg_hex, accent_hex=accent_hex
                            )

                    if not clean:
                        write_arabic_sprite_rgba(shot_dir / "brand.rgba", brand_ar, size=26 if is_landscape else 29, max_width=320, muted=True, accent_rgb=ac_tuple)
                        write_arabic_sprite_rgba(shot_dir / "a.rgba", str(sh.get("line") or ""), size=48 if is_landscape else 64, max_width=text_max_w, accent_rgb=ac_tuple)
                        write_arabic_sprite_rgba(shot_dir / "h.rgba", str(sh.get("hero") or ""), size=int(sh.get("size") or (88 if is_landscape else 128)), max_width=text_max_w, metal=True, accent_rgb=ac_tuple)
                        write_arabic_sprite_rgba(shot_dir / "b.rgba", str(sh.get("note") or ""), size=36 if is_landscape else 42, max_width=text_max_w - 60, accent_rgb=ac_tuple)
                        write_arabic_sprite_rgba(shot_dir / "s.rgba", str(sh.get("source") or ""), size=28 if is_landscape else 33, max_width=text_max_w - 80, muted=True, accent_rgb=ac_tuple)

                    waypoints = sh.get("map_waypoints") if isinstance(sh.get("map_waypoints"), list) else []
                    for w_idx in range(min(3, len(waypoints))):
                        wp_txt = str(waypoints[w_idx] or "").strip()[:28]
                        if wp_txt:
                            write_arabic_sprite_rgba(shot_dir / f"wp{w_idx}.rgba", wp_txt, size=48, max_width=240, accent_rgb=ac_tuple)

                    film_cmd = [
                        str(bin_path),
                        str(width),
                        str(height),
                        str(scene_id),
                        f"{f_start / fps:.4f}",
                        f"{frame_count / fps:.4f}",
                        str(sh.get("y") or default_y),
                        str(sh.get("motion") if sh.get("motion") is not None else 1.0),
                        "1" if clean else "0",
                        "0",
                        str(frame_count),
                        str(fps),
                        str(worker_count),
                        str(shot_dir),
                        str(CACHE_DIR),
                        plate_slot,
                    ]
                    subprocess.run(film_cmd, stdout=ff_proc.stdin, env=run_env, check=True)
            finally:
                if ff_proc.stdin:
                    ff_proc.stdin.close()
            if ff_proc.wait() != 0:
                raise RuntimeError("ATHAR_FFMPEG_PIPE_FAILED")
        if not dest_tmp.exists() or dest_tmp.stat().st_size < 1024:
            raise RuntimeError("ATHAR_EMPTY_VIDEO_OUTPUT")
        v_stream: dict[str, Any] = {}
        ffprobe_bin = shutil.which("ffprobe") or shutil.which("ffprobe", path="/opt/homebrew/bin:/usr/local/bin:" + os.environ.get("PATH", ""))
        if ffprobe_bin:
            probe = json.loads(
                subprocess.check_output(
                    [ffprobe_bin, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,nb_frames", "-of", "json", str(dest_tmp)]
                ).decode("utf-8")
            )
            v_stream = (probe.get("streams") or [{}])[0]
        shutil.move(str(dest_tmp), str(out_mp4))
    return {
        "ok": True,
        "video_path": str(out_mp4),
        "width": int(v_stream.get("width") or width),
        "height": int(v_stream.get("height") or height),
        "nb_frames": int(v_stream.get("nb_frames") or round(total_sec * fps)),
        "duration_sec": total_sec,
    }


def run_athar_scene_plugin(scene: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
    """Plug-and-play `studio/engines/registry.py` entrypoint for `athar_cinema`."""
    out_mp4_raw = ctx.get("output_mp4_path") or scene.get("output_mp4_path")
    if not out_mp4_raw:
        out_dir = Path(ctx.get("work_dir") or tempfile.gettempdir())
        out_mp4 = out_dir / f"athar_plugin_{int(os.getpid())}_{abs(hash(str(scene.get('title_ar') or ''))) % 99999}.mp4"
    else:
        out_mp4 = Path(str(out_mp4_raw))
    width = int(ctx.get("width") or scene.get("width") or 1080)
    height = int(ctx.get("height") or scene.get("height") or 1920)
    fps = int(ctx.get("fps") or 24)
    dur_s = max(1.0, float(ctx.get("duration_sec") or scene.get("duration_sec") or 4.0))
    audio_raw = ctx.get("audio_path") or scene.get("audio_path")
    audio_p = Path(str(audio_raw)) if audio_raw and Path(str(audio_raw)).exists() else None
    bg_hex = str(scene.get("bg_hex") or ctx.get("bg_hex") or "#07141A")
    accent_hex = str(scene.get("accent_hex") or ctx.get("accent_hex") or "#E6C27A")
    brand_ar = str(ctx.get("brand_ar") or scene.get("brand_ar") or "")

    sub_shots = scene.get("sub_shots") if isinstance(scene.get("sub_shots"), list) and scene.get("sub_shots") else None
    if sub_shots:
        per_shot = dur_s / len(sub_shots)
        norm_shots = []
        for idx, sub in enumerate(sub_shots):
            s_dict = sub if isinstance(sub, dict) else {}
            norm_shots.append({
                "seconds": float(s_dict.get("seconds") or per_shot),
                "image_path": s_dict.get("image_path") or scene.get("image_path"),
                "athar_fx": s_dict.get("athar_fx") or scene.get("athar_fx") or "god_rays",
                "line": s_dict.get("line_ar") or s_dict.get("line") or (scene.get("subtitle_ar", "")[:68] if idx > 0 else ""),
                "hero": s_dict.get("hero_ar") or s_dict.get("hero") or (scene.get("title_ar") or ""),
                "note": s_dict.get("note_ar") or s_dict.get("note") or (scene.get("citation_ar") or ""),
                "source": s_dict.get("source_ar") or s_dict.get("source") or "",
                "map_waypoints": s_dict.get("map_waypoints") or scene.get("map_waypoints") or [],
                "motion": s_dict.get("motion", 1.0),
            })
        # Re-normalize exact total duration to match chapter narration WAV
        raw_sum = sum(max(0.8, x["seconds"]) for x in norm_shots)
        for x in norm_shots:
            x["seconds"] = max(0.8, x["seconds"] * (dur_s / max(0.8, raw_sum)))
    else:
        full_sub = str(scene.get("subtitle_ar") or scene.get("on_screen_subtitle_ar") or "").strip()
        short_line = " ".join(full_sub.split()[:10]) if full_sub else ""
        norm_shots = [{
            "seconds": dur_s,
            "image_path": scene.get("image_path") or ctx.get("image_path"),
            "athar_fx": scene.get("athar_fx") or ctx.get("athar_fx") or "god_rays",
            "line": str(scene.get("athar_line_ar") or short_line)[:72],
            "hero": str(scene.get("title_ar") or scene.get("on_screen_title_ar") or "")[:64],
            "note": str(scene.get("citation_ar") or scene.get("athar_note_ar") or "")[:64],
            "source": str(scene.get("athar_source_ar") or "")[:64],
            "map_waypoints": scene.get("map_waypoints") if isinstance(scene.get("map_waypoints"), list) else [],
            "motion": 1.0,
        }]

    return render_athar_shots_to_mp4(
        norm_shots,
        out_mp4,
        width=width,
        height=height,
        fps=fps,
        audio_path=audio_p,
        brand_ar=brand_ar,
        bg_hex=bg_hex,
        accent_hex=accent_hex,
    )
