"""Motion Director: renders a scene an employee described as data, frame by frame, on CPU ($0.00).

The engine has no looks of its own. Every colour, word, shape and movement comes from the employee's `motion_scene`; a
missing field is an error for the author to fix, not a gap for the engine to fill. Times can follow the voice: "w5" is the
moment the fifth spoken word starts, "p0.5" half of the scene, "end-0.4" just before the cut.
"""
from __future__ import annotations

import base64
import json
import math
import re
import shutil
import subprocess
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Callable, Iterator

LAYER_TYPES = frozenset({"text", "counter", "rect", "ellipse", "path", "particles", "group"})
NUMERIC = frozenset({
    "x", "y", "w", "h", "r", "scale", "scale_x", "scale_y", "rotate", "rotate_x", "rotate_y", "opacity", "blur", "trim",
    "stroke_width", "glow_size", "value",
})
STATIC_NUMERIC = frozenset({"depth", "size", "weight", "line_height", "max_w", "stagger", "reveal_dur", "count", "spread_w",
                            "spread_h", "seed", "decimals"})
EASES = frozenset({"linear", "in", "out", "inOut", "sine", "expo", "back", "spring", "hold"})
BLENDS = frozenset({"screen", "multiply", "overlay", "soft-light", "plus-lighter", "color-dodge"})
CHOICES = {"align": {"right", "center", "left"}, "reveal": {"none", "word", "line", "voice"}, "digits": {"arabic", "latin"},
           "cap": {"round", "butt", "square"}}
MAX_LAYERS, MAX_KEYS = 160, 40
MAX_SECONDS_PER_EPISODE = 60  # about 0.3 s of CPU a frame; the Studio job also has to render, review and upload
_HEX = re.compile(r"^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$")
_PATH = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9eE,.\s+-]{2,6000}$")
_TIME = re.compile(r"^(?:w(\d{1,3})|p(\d*\.?\d+)|(end))?\s*([+-]\s*\d*\.?\d+)?$")
RUNTIME = Path(__file__).with_name("motion_runtime.html")


class MotionSpecError(ValueError):
    """Carries every problem at once so the author can repair the scene in one pass."""

    def __init__(self, problems: list[str]):
        self.problems = problems
        super().__init__("INVALID_MOTION_SCENE: " + "; ".join(problems[:12]))


def spoken_words(phrases: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Word timings inside the phrase windows the Studio already aligned to the voice."""
    words: list[dict[str, Any]] = []
    for phrase in phrases or []:
        tokens = str(phrase.get("text") or "").split()
        start, end = float(phrase.get("start") or 0.0), float(phrase.get("end") or 0.0)
        weights = [len(re.sub(r"[\u064B-\u0652\W]", "", t)) + 1.5 for t in tokens]
        cursor, total = start, sum(weights) or 1.0
        for token, weight in zip(tokens, weights):
            span = (end - start) * weight / total
            words.append({"text": token, "start": round(cursor, 3), "end": round(cursor + span, 3)})
            cursor += span
    return words


def _normal(text: Any) -> str:
    plain = re.sub(r"[\u064B-\u0652\u0640]", "", str(text or ""))
    plain = plain.translate(str.maketrans("أإآىة٠١٢٣٤٥٦٧٨٩", "ااايه0123456789"))
    return " ".join(re.findall(r"[^\W_]+", plain.lower()))


class _Compiler:
    def __init__(self, words: list[dict[str, Any]], duration: float, approved_text: str | None):
        self.words, self.duration = words, duration
        self.approved = None if approved_text is None else f" {_normal(approved_text)} "
        self.problems: list[str] = []
        self.layers = 0
        self.texts: list[str] = []

    def fail(self, where: str, why: str) -> None:
        self.problems.append(f"{where}: {why}")

    def time(self, raw: Any, where: str) -> float:
        if isinstance(raw, (int, float)) and not isinstance(raw, bool) and math.isfinite(raw):
            return max(0.0, min(self.duration, float(raw)))
        match = _TIME.match(str(raw or "").strip())
        if not match or not str(raw).strip():
            self.fail(where, f"unknown time {raw!r}")
            return 0.0
        word, portion, end, offset = match.groups()
        base = 0.0
        if word:
            index = int(word)
            if not 1 <= index <= len(self.words):
                self.fail(where, f"word {index} does not exist, the scene has {len(self.words)} words")
            else:
                base = self.words[index - 1]["start"]
        elif portion:
            base = float(portion) * self.duration
        elif end:
            base = self.duration
        return round(max(0.0, min(self.duration, base + float((offset or "0").replace(" ", "")))), 3)

    def number(self, raw: Any, where: str) -> float:
        if isinstance(raw, bool) or not isinstance(raw, (int, float)) or not math.isfinite(raw) or abs(raw) > 1e6:
            self.fail(where, f"expected a number, got {raw!r}")
            return 0.0
        return float(raw)

    def paint(self, raw: Any, where: str) -> Any:
        if isinstance(raw, str) and _HEX.match(raw):
            return raw
        if isinstance(raw, dict) and raw.get("type") in ("linear", "radial") and isinstance(raw.get("stops"), list):
            stops = [s for s in raw["stops"] if isinstance(s, (list, tuple)) and len(s) == 2
                     and isinstance(s[0], (int, float)) and _HEX.match(str(s[1]))]
            if 2 <= len(stops) == len(raw["stops"]) <= 8:
                extra = {k: self.number(raw[k], f"{where}.{k}") for k in ("angle", "cx", "cy", "r") if k in raw}
                return {"type": raw["type"], "stops": [[float(a), b] for a, b in stops], **extra}
        self.fail(where, "expected #RRGGBB, #RRGGBBAA or a gradient with 2 to 8 [offset, colour] stops")
        return "#00000000"

    def props(self, raw: dict[str, Any], where: str) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for key, value in raw.items():
            if key in NUMERIC:
                out[key] = self.number(value, f"{where}.{key}")
            elif key in ("fill", "stroke"):
                out[key] = self.paint(value, f"{where}.{key}")
            elif key == "d":
                if isinstance(value, str) and _PATH.match(value):
                    out[key] = value
                else:
                    self.fail(f"{where}.d", "not a plain SVG path")
        return out

    def keys(self, raw: Any, where: str) -> list[dict[str, Any]]:
        if raw is None:
            return []
        if not isinstance(raw, list) or len(raw) > MAX_KEYS:
            self.fail(f"{where}.keys", f"expected a list of at most {MAX_KEYS}")
            return []
        out = []
        for i, item in enumerate(raw):
            spot = f"{where}.keys[{i}]"
            if not isinstance(item, dict) or "t" not in item:
                self.fail(spot, "needs t")
                continue
            ease = item.get("ease", "inOut")
            if ease not in EASES:
                self.fail(spot, f"unknown ease {ease!r}")
            out.append({"t": self.time(item["t"], spot), "ease": ease, **self.props(item, spot)})
        return sorted(out, key=lambda k: k["t"])

    def shown(self, text: str, where: str) -> str:
        """Only words the team already approved may appear: this step runs after the religious and editorial review."""
        words = _normal(text)
        if self.approved is not None and words and f" {words} " not in self.approved:
            self.fail(where, f"«{text}» is not in the approved script")
        self.texts.append(text)
        return text

    def layer(self, raw: Any, where: str, depth: int = 0) -> dict[str, Any] | None:
        self.layers += 1
        if not isinstance(raw, dict) or raw.get("type") not in LAYER_TYPES:
            self.fail(where, f"type must be one of {sorted(LAYER_TYPES)}")
            return None
        where = f"{where}({raw.get('id') or raw['type']})"
        out: dict[str, Any] = {"type": raw["type"], **self.props(raw, where)}
        for key in STATIC_NUMERIC & raw.keys():
            out[key] = self.number(raw[key], f"{where}.{key}")
        for key, allowed in CHOICES.items():
            if key in raw:
                if raw[key] in allowed:
                    out[key] = raw[key]
                else:
                    self.fail(f"{where}.{key}", f"must be one of {sorted(allowed)}")
        if "blend" in raw:
            if raw["blend"] in BLENDS:
                out["blend"] = raw["blend"]
            else:
                self.fail(f"{where}.blend", f"must be one of {sorted(BLENDS)}")
        for key in ("in", "out"):
            if key in raw:
                out[key] = self.time(raw[key], f"{where}.{key}")
        if isinstance(raw.get("glow"), dict):
            out["glow"] = {"color": self.paint(raw["glow"].get("color"), f"{where}.glow.color"),
                           "size": self.number(raw["glow"].get("size"), f"{where}.glow.size")}
        for key in ("size_range", "drift"):
            if key in raw:
                pair = raw[key]
                if isinstance(pair, list) and len(pair) == 2:
                    out[key] = [self.number(v, f"{where}.{key}") for v in pair]
                else:
                    self.fail(f"{where}.{key}", "needs two numbers")
        if "clip" in raw:
            if isinstance(raw["clip"], str) and _PATH.match(raw["clip"]):
                out["clip"] = raw["clip"]
            else:
                self.fail(f"{where}.clip", "not a plain SVG path")
        if raw.get("twinkle"):
            out["twinkle"] = True
        waves = raw.get("wave") or []
        out["wave"] = []
        for i, wave in enumerate(waves if isinstance(waves, list) else [waves]):
            if not isinstance(wave, dict) or wave.get("prop") not in NUMERIC or not wave.get("period"):
                self.fail(f"{where}.wave[{i}]", "needs prop, amp and period")
                continue
            out["wave"].append({"prop": wave["prop"], "amp": self.number(wave.get("amp"), where),
                                "period": max(0.05, self.number(wave["period"], where)),
                                "phase": self.number(wave.get("phase", 0), where)})
        out["keys"] = self.keys(raw.get("keys"), where)

        kind = raw["type"]
        if kind == "text":
            out["text"] = self.shown(str(raw.get("text") or ""), where)
            if not out["text"].strip():
                self.fail(where, "text is empty")
            if out.get("reveal") == "voice":
                out["reveal"], out["reveal_times"] = "word", self.voice_times(out["text"], where)
        elif kind == "counter":
            final = out["keys"][-1].get("value") if out["keys"] else out.get("value")
            if final is None:
                self.fail(where, "counter needs value keys")
            else:
                self.shown(f"{final:g}", where)
            for key in ("prefix", "suffix"):
                if raw.get(key):
                    out[key] = self.shown(str(raw[key]), where)
        elif kind == "particles":
            out["count"] = int(max(1, min(260, out.get("count", 40))))
        elif kind == "group":
            if depth >= 4:
                self.fail(where, "groups nest at most 4 deep")
            else:
                out["children"] = [c for i, item in enumerate(raw.get("children") or [])
                                   if (c := self.layer(item, f"{where}.children[{i}]", depth + 1))]
        elif kind == "path" and "d" not in out:
            self.fail(where, "path needs d")
        if kind != "group" and "fill" not in out and "stroke" not in out:
            self.fail(where, "needs fill or stroke")
        return out

    def voice_times(self, text: str, where: str) -> list[float]:
        wanted = [_normal(w) for w in text.split()]
        spoken = [_normal(w["text"]) for w in self.words]
        for start in range(len(spoken) - len(wanted) + 1):
            if spoken[start:start + len(wanted)] == wanted:
                return [self.words[start + i]["start"] for i in range(len(wanted))]
        self.fail(where, f"reveal voice: «{text}» is not spoken in this scene")
        return [0.0]


def compile_motion_scene(
    scene: Any,
    *,
    phrases: list[dict[str, Any]],
    duration: float,
    height: int,
    approved_text: str | None = None,
) -> dict[str, Any]:
    """Validates the employee's scene and resolves every time to seconds. Raises MotionSpecError listing all problems."""
    if not isinstance(scene, dict):
        raise MotionSpecError(["motion_scene must be an object"])
    words = spoken_words(phrases)
    compiler = _Compiler(words, duration, approved_text)
    background = scene.get("background")
    if not isinstance(background, dict) or "fill" not in background:
        compiler.fail("background", "needs fill")
        background = {"fill": "#000000"}
    spec: dict[str, Any] = {
        "background": {**compiler.props(background, "background"), "keys": compiler.keys(background.get("keys"), "background")},
        "camera": {"keys": compiler.keys(scene.get("camera"), "camera")},
        "layers": [c for i, item in enumerate(scene.get("layers") or []) if (c := compiler.layer(item, f"layers[{i}]"))],
        "grain": max(0.0, min(0.3, compiler.number(scene.get("grain", 0), "grain"))),
        "vignette": max(0.0, min(1.0, compiler.number(scene.get("vignette", 0), "vignette"))),
    }
    if not spec["layers"]:
        compiler.fail("layers", "the scene is empty")
    if compiler.layers > MAX_LAYERS:
        compiler.fail("layers", f"{compiler.layers} layers, at most {MAX_LAYERS}")
    captions = scene.get("captions")
    if isinstance(captions, dict):
        spec["captions"] = {
            "y": min(height * 0.86, compiler.number(captions.get("y"), "captions.y")),
            "size": compiler.number(captions.get("size"), "captions.size"),
            "color": compiler.paint(captions.get("color"), "captions.color"),
            "active": compiler.paint(captions.get("active_color"), "captions.active_color"),
        }
        timed = iter(words)
        spec["phrases"] = [{"start": p["start"], "end": p["end"], "words": [next(timed) for _ in str(p["text"]).split()]} for p in phrases]
    if compiler.problems:
        raise MotionSpecError(compiler.problems)
    spec["texts"] = [*compiler.texts, *(w["text"] for w in words)] or ["ا"]
    return spec


def _page_html(spec: dict[str, Any], width: int, height: int, font_family: str) -> str:
    try:
        from studio.engine_c_motion_board import resolve_modern_arabic_font
    except ImportError:
        from engine_c_motion_board import resolve_modern_arabic_font
    _, links, stack = resolve_modern_arabic_font(font_family)
    # "<" is escaped so no employee text can close the script element.
    data = json.dumps(spec, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    page = RUNTIME.read_text(encoding="utf-8")
    for token, value in (("__FONT_LINKS__", links), ("__FONT_STACK__", stack.replace('"', "'")), ("__W__", str(width)),
                         ("__H__", str(height)), ("__SPEC__", data)):
        page = page.replace(token, value)
    return page


@contextmanager
def _open_scene(spec: dict[str, Any], *, width: int, height: int, font_family: str) -> Iterator[tuple[Any, Callable[[float], bytes]]]:
    from playwright.sync_api import sync_playwright  # type: ignore
    try:
        from studio.engine_c_motion_board import resolve_chromium_executable
    except ImportError:
        from engine_c_motion_board import resolve_chromium_executable
    with sync_playwright() as p:
        exe = resolve_chromium_executable()
        browser = p.chromium.launch(headless=True, **({"executable_path": exe} if exe else {}))
        try:
            page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
            page.set_content(_page_html(spec, width, height, font_family), wait_until="load")
            page.evaluate("() => Promise.race([window.ready, new Promise(r => setTimeout(r, 6000))])")
            session = page.context.new_cdp_session(page)

            def shoot(t: float) -> bytes:
                page.evaluate("t => { seek(t); }", float(t))
                shot = session.send("Page.captureScreenshot", {"format": "jpeg", "quality": 94, "optimizeForSpeed": True})
                return base64.b64decode(shot["data"])

            yield page, shoot
        finally:
            browser.close()


def capture_frames(spec: dict[str, Any], times: list[float], *, width: int, height: int, font_family: str) -> Iterator[bytes]:
    with _open_scene(spec, width=width, height=height, font_family=font_family) as (_, shoot):
        for t in times:
            yield shoot(t)


def preview_motion_scene(spec: dict[str, Any], times: list[float], *, width: int, height: int, font_family: str) -> tuple[list[bytes], list[str]]:
    """Real frames plus the faults a machine can measure, so the author corrects what was rendered, not what was meant."""
    frames: list[bytes] = []
    faults: list[str] = []
    with _open_scene(spec, width=width, height=height, font_family=font_family) as (page, shoot):
        for t in times:
            frames.append(shoot(t))
            faults += [f"{t:.1f}s {fault}" for fault in page.evaluate("() => textFaults()")]
    if len(set(frames)) == 1:
        faults.append("nothing moves between the preview moments")
    return frames, faults


def encode_frames(frames: Iterator[bytes], output: Path, *, width: int, height: int, fps: int, audio: Path | None) -> int:
    """Streams frames to FFmpeg; a Mac without it writes a silent H.264 preview through OpenCV."""
    count = 0
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        sound = ["-i", str(audio), "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"] if audio else [
            "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000", "-c:a", "aac"]
        command = [ffmpeg, "-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(fps), "-i", "-", *sound, "-shortest",
                   "-vf", "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-movflags", "+faststart", str(output)]
        with tempfile.TemporaryFile() as log:
            process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=log)
            try:
                for frame in frames:
                    process.stdin.write(frame)
                    count += 1
            except BrokenPipeError:
                pass
            finally:
                process.stdin.close()
                code = process.wait()
            if code:
                log.seek(0)
                raise RuntimeError(f"FFMPEG_ENCODE_FAILED:{log.read()[-300:].decode('utf-8', 'ignore')}")
        return count
    import cv2  # type: ignore
    import numpy as np
    writer = cv2.VideoWriter(str(output), cv2.VideoWriter_fourcc(*"avc1"), float(fps), (width, height))
    for frame in frames:
        writer.write(cv2.imdecode(np.frombuffer(frame, np.uint8), cv2.IMREAD_COLOR))
        count += 1
    writer.release()
    return count


def run_motion_director_plugin(scene: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
    """Registry entry point: `scene["motion_scene"]` in, one finished scene file out."""
    started = time.perf_counter()
    width, height, fps = int(ctx.get("width") or 1080), int(ctx.get("height") or 1920), int(ctx.get("fps") or 24)
    duration = float(ctx["duration_sec"])
    spec = compile_motion_scene(
        scene.get("motion_scene"), phrases=scene.get("caption_phrases") or [], duration=duration, height=height,
        approved_text=ctx.get("approved_text"),
    )
    output = Path(ctx["output_mp4_path"])
    total = max(1, int(round(duration * fps)))
    limit = 15 * duration + 30  # a scene too heavy for this machine gives its time back to the rest of the episode

    def timed_frames() -> Iterator[bytes]:
        for frame in capture_frames(spec, [i / fps for i in range(total)], width=width, height=height,
                                    font_family=str(ctx.get("font_name") or scene.get("font_family") or "")):
            if time.perf_counter() - started > limit:
                raise TimeoutError(f"MOTION_SCENE_TOO_HEAVY: over {limit:.0f}s")
            yield frame

    audio = Path(ctx["audio_path"]) if ctx.get("audio_path") and Path(ctx["audio_path"]).exists() else None
    count = encode_frames(timed_frames(), output, width=width, height=height, fps=fps, audio=audio)
    return {"ok": count == total, "video_path": str(output), "frames": count, "fps": fps, "error": None if count == total else "FRAMES_MISSING",
            "render_sec": round(time.perf_counter() - started, 1)}
