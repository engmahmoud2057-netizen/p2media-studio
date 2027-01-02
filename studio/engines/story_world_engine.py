"""Story World: films a place an employee described, on the CPU, at $0.00. Off unless STORY_WORLD_ENABLED=1."""
from __future__ import annotations

import hashlib
import html
import io
import os
import platform
import re
import shutil
import struct
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np

try:
    from studio.story_world.scene import compile_story_world
except ImportError:
    from story_world.scene import compile_story_world

NATIVE = Path(__file__).resolve().parents[1] / "story_world" / "native"
RENDER_SECONDS_PER_SECOND = 150  # one second of film may cost this much machine time before the scene gives up
SHARES = (2 / 3, 1 / 2, 2 / 5)  # parts of the delivery size a shot may be traced at, best first
PASSES = 5  # a single frame is traced this many times, a frame inside a shot once


def build_renderer() -> Path:
    """Compiled once per source version and CPU; the vectors need clang."""
    sources = sorted(NATIVE.glob("*.*"))
    cpu = "-mcpu=native" if platform.machine() in ("arm64", "aarch64") else "-march=native"
    digest = hashlib.sha256(b"".join(p.read_bytes() for p in sources) + cpu.encode()).hexdigest()[:16]
    target = Path(os.environ.get("STORY_WORLD_CACHE") or Path(tempfile.gettempdir()) / "story_world") / f"renderer-{digest}"
    if target.exists():
        return target
    compiler = shutil.which("clang++")
    if not compiler:
        raise RuntimeError("STORY_WORLD_NEEDS_CLANG")
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(f".{os.getpid()}")
    subprocess.run([compiler, "-std=c++17", "-O3", "-ffast-math", cpu, "-Wno-everything", "-pthread", str(NATIVE / "renderer.cpp"), "-o", str(partial)],
                   check=True, capture_output=True, text=True, timeout=300)
    partial.replace(target)
    return target


def _pixel_seconds(said: str, width: int, height: int) -> float:
    """What one pixel of one frame costs inside a shot, from the time the renderer gave for separate frames."""
    count, spent = re.findall(r"frames (\d+) ([\d.]+)s", said)[-1]
    return float(spent) / (int(count) * PASSES * width * height)


def affordable_size(pixel_seconds: float, width: int, height: int, fps: int) -> tuple[int, int] | None:
    """The largest size this machine can film within its time, or None when even the smallest would be stopped half way."""
    for share in SHARES:
        size = (int(width * share) // 2 * 2, int(height * share) // 2 * 2)
        if pixel_seconds * size[0] * size[1] * fps <= .8 * RENDER_SECONDS_PER_SECOND:
            return size
    return None


def write_page(book: dict[str, Any] | None, folder: Path) -> str:
    """Two paper pages with the approved words on the right one, shaped by a real browser."""
    if not book or not (book["title"] or book["lines"]):
        return "-"
    from PIL import Image
    from playwright.sync_api import sync_playwright
    try:
        from studio.engine_c_motion_board import resolve_chromium_executable
    except ImportError:
        from engine_c_motion_board import resolve_chromium_executable
    width, height = 2800, 1990
    lines = "<br>".join(html.escape(x) for x in book["lines"])
    page_html = (f'<body style="margin:0;width:{width}px;height:{height}px;background:#dcc59b"><div style="position:absolute;left:1500px;top:150px;width:1200px;'
                 f'text-align:center;direction:rtl;color:#24160d;font:112px/1.9 \'Amiri\',\'Noto Naskh Arabic\',\'Geeza Pro\',serif">'
                 f'<div style="color:#8c2a1a;font-size:140px">{html.escape(book["title"])}</div>{lines}</div></body>')
    with sync_playwright() as p:
        exe = resolve_chromium_executable()
        browser = p.chromium.launch(headless=True, **({"executable_path": exe} if exe else {}))
        try:
            page = browser.new_page(viewport={"width": width, "height": height})
            page.set_content(page_html)
            shot = page.screenshot()
        finally:
            browser.close()
    pixels = np.asarray(Image.open(io.BytesIO(shot)).convert("RGB"), float)
    rng = np.random.default_rng(3)
    stain = np.zeros((height, width))
    for cells, weight in ((5, .5), (14, .3), (60, .2)):  # large stains, then smaller wear
        grain = Image.fromarray((rng.random((cells, cells)) * 255).astype(np.uint8))
        stain += np.asarray(grain.resize((width, height), Image.BICUBIC), float) / 255 * weight
    target = folder / "page.tex"
    target.write_bytes(struct.pack("<ii", width, height) + np.clip(pixels * (1.04 - .22 * stain)[..., None], 0, 255).astype(np.uint8).tobytes())
    return str(target)


def _command(compiled: dict[str, Any], folder: Path, seconds: float, width: int, height: int, samples: int, fps: int, out: str, only: list[int]) -> list[str]:
    scene = folder / "scene.txt"
    scene.write_text(compiled["text"], encoding="utf-8")
    return [str(build_renderer()), str(scene), write_page(compiled["book"], folder), f"{seconds:.4f}", str(width), str(height), str(samples), str(fps), out, *map(str, only)]


def _empty_share(light: np.ndarray) -> float:
    """Share of the picture's small squares in which nothing has an edge. A still, dark or quiet place keeps far more edges than a bare wall."""
    cell = max(2, min(light.shape) // 18)
    height, width = (n // cell * cell for n in light.shape)
    cells = light[:height, :width].reshape(height // cell, cell, width // cell, cell).swapaxes(1, 2).reshape(-1, cell, cell)
    across, down = np.abs(np.diff(cells, axis=2)).max(axis=(1, 2)), np.abs(np.diff(cells, axis=1)).max(axis=(1, 2))
    return float((np.maximum(across, down) < 9).mean())


def _measured_faults(frames: np.ndarray) -> list[str]:
    faults = []
    for i, frame in enumerate(frames):
        light = frame.mean(axis=2)
        if np.percentile(light, 97) < 34:
            faults.append(f"moment {i + 1}: almost everything is black (mean brightness {light.mean():.0f} of 255)")
        elif (light > 250).mean() > .30:
            faults.append(f"moment {i + 1}: {(light > 250).mean():.0%} of the picture is burnt to white")
        elif light.std() < 6:
            faults.append(f"moment {i + 1}: the picture is one flat tone; the camera may be inside or against something")
        elif (empty := _empty_share(light)) > .90:
            faults.append(f"moment {i + 1}: {empty:.0%} of the picture has nothing to read in it; a bare surface fills it or it is out of focus")
    if len(frames) > 1 and np.abs(frames[0].astype(int) - frames[-1].astype(int)).mean() < 1.5:
        faults.append("nothing changes between the first and last moment")
    return faults


def preview_story_world(compiled: dict[str, Any], moments: list[float], *, seconds: float, width: int = 360, height: int = 640, timeout: int = 420) -> tuple[np.ndarray, list[str]]:
    """Real small frames plus the faults a machine can measure, so the author corrects what was rendered."""
    fps = 24
    frames = [min(int(seconds * fps) - 1, int(m * seconds * fps)) for m in moments]
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        raw = folder / "preview.raw"
        said = subprocess.run(_command(compiled, folder, seconds, width, height, 4, fps, str(raw), frames), check=True, capture_output=True, text=True, timeout=timeout).stderr
        pictures = np.frombuffer(raw.read_bytes(), np.uint8).reshape(len(frames), height, width, 3)
    faults = _measured_faults(pictures)
    if affordable_size(_pixel_seconds(said, width, height), *((1920, 1080) if width > height else (1080, 1920)), fps) is None:
        faults.append("this place takes longer to film than a shot may have; use fewer copies, fewer leaves on each, or less mist")
    return pictures, faults


def render_story_world(compiled: dict[str, Any], output: Path, *, seconds: float, fps: int = 24, width: int = 1080, height: int = 1920, audio: Path | None = None) -> dict[str, Any]:
    """Traced at the largest size this machine has time for, then enlarged, straight into the encoder."""
    started = time.perf_counter()
    total = int(round(seconds * fps))
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        trial = (width // 6 * 2, height // 6 * 2)
        said = subprocess.run(_command(compiled, folder, seconds, *trial, 4, fps, str(folder / "trial.raw"), [total // 2]), capture_output=True, text=True, timeout=420)
        if said.returncode:
            return {"ok": False, "error": f"STORY_WORLD_RENDER_FAILED: renderer {said.returncode} {said.stderr[-300:]}", "render_sec": round(time.perf_counter() - started, 1)}
        small = affordable_size(_pixel_seconds(said.stderr, *trial), width, height, fps)
        if small is None:
            return {"ok": False, "error": "STORY_WORLD_TOO_SLOW_FOR_THIS_MACHINE", "render_sec": round(time.perf_counter() - started, 1)}
        command = _command(compiled, folder, seconds, *small, 4, fps, "-", [])
        sound = ["-i", str(audio), "-c:a", "aac", "-b:a", "192k"] if audio else []
        encoder = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{small[0]}x{small[1]}", "-r", str(fps), "-i", "-", *sound[:2],
                   "-vf", f"scale={width}:{height}:flags=lanczos,unsharp=5:5:0.45,noise=alls=3:allf=t", "-c:v", "libx264", "-preset", "medium", "-crf", "17",
                   "-pix_fmt", "yuv420p", "-movflags", "+faststart", *sound[2:], "-frames:v", str(total), str(output)]
        with open(folder / "renderer.log", "w+", encoding="utf-8") as log:
            renderer = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=log)
            stop = threading.Timer(RENDER_SECONDS_PER_SECOND * seconds, renderer.kill)
            stop.start()
            try:
                encoded = subprocess.run(encoder, stdin=renderer.stdout, capture_output=True, text=True)
                if encoded.returncode:
                    renderer.kill()
            finally:
                renderer.stdout.close()
                code = renderer.wait()
                stop.cancel()
            log.seek(0)
            said = log.read()[-300:]
    spent = round(time.perf_counter() - started, 1)
    if code or encoded.returncode:
        return {"ok": False, "error": f"STORY_WORLD_RENDER_FAILED: renderer {code} {said} encoder {encoded.stderr[-300:]}", "render_sec": spent}
    return {"ok": True, "video_path": str(output), "frames": total, "fps": fps, "traced_at": list(small), "render_sec": spent, "sec_per_frame": round(spent / total, 2)}


def run_story_world_plugin(scene: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
    """Registry entry point: `scene["story_world"]` in, one finished scene file out."""
    compiled = compile_story_world(scene.get("story_world"), approved_text=ctx.get("approved_text"))
    audio = Path(ctx["audio_path"]) if ctx.get("audio_path") and Path(ctx["audio_path"]).exists() else None
    return render_story_world(compiled, Path(ctx["output_mp4_path"]), seconds=float(ctx["duration_sec"]), fps=int(ctx.get("fps") or 24),
                              width=int(ctx.get("width") or 1080), height=int(ctx.get("height") or 1920), audio=audio)
