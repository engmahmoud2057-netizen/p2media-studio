"""Films a long chapter as its list of shots: one voice for the whole chapter, cut on the words where each shot begins.

The voice is spoken once, so a chapter keeps one breath and costs one request. Every cut falls on a film frame, and the sound
track is joined from exact samples, so fifty cuts do not move the words away from the picture.
"""
from __future__ import annotations

import math
import re
import subprocess
import wave
from pathlib import Path
from typing import Any

import numpy as np

FPS = 24
RATE = 48000
FRAME = RATE // FPS  # samples in one film frame
SHORTEST_SHOT = 1.0
LONGEST_BREATH = 4.0
# A shot brings its own picture and sound. It never inherits these from its chapter.
_OF_THE_SHOT = ("shots", "sub_shots", "visual_source", "custom_engine_id", "flux_prompt_en", "stock_query_en", "motion_prompt_en", "motion_brief_ar", "motion_scene",
                "story_world_brief_ar", "story_world", "camera_motion", "motion_mode", "shot_type", "athar_type", "athar_fx", "fx", "cam", "force_ratio", "map", "map_duel",
                "map_waypoints", "symbols", "metrics", "steps", "nodes", "custom_svg_art", "custom_scene_html", "ambient_sound", "foley_cue", "foley_cues", "transition_sfx",
                "sfx", "sound_query_en", "sound_layers", "on_screen_subtitle_ar")


def expand_shots(scenes: list[Any]) -> list[dict[str, Any]]:
    """The film's scenes in order. A chapter without shots, or a recitation, stays exactly as it was."""
    out: list[dict[str, Any]] = []
    for chapter_index, scene in enumerate(scenes):
        shots = scene.get("shots") if isinstance(scene, dict) else None
        words = str(scene.get("voiceover") or "").split() if isinstance(scene, dict) else []
        starts: list[int] = []
        kept: list[dict[str, Any]] = []
        for shot in shots if isinstance(shots, list) and words and not scene.get("is_quran_recitation") else []:
            at = shot.get("from_word") if isinstance(shot, dict) else None
            if isinstance(at, bool) or not isinstance(at, int) or at >= len(words) or (starts and at <= starts[-1]):
                continue
            starts.append(0 if not starts else at)
            kept.append(shot)
        if not kept:
            out.append({**scene, "_chapter": chapter_index} if isinstance(scene, dict) else {})
            continue
        shared = {k: v for k, v in scene.items() if k not in _OF_THE_SHOT}
        for k, shot in enumerate(kept):
            end = starts[k + 1] if k + 1 < len(kept) else len(words)
            out.append({**shared, **{key: v for key, v in shot.items() if key not in ("from_ar", "from_word")},
                        "voiceover": " ".join(words[starts[k]:end]),
                        **({"on_screen_title_ar": "", "eyebrow_ar": ""} if k else {}),
                        "_chapter": chapter_index, "_shot": k, "_words": (starts[k], end), "_spoken_by": scene, "_shots": kept})
    return out


def word_times(words: list[str], spans: list[tuple[float, float]] | None, speech: tuple[float, float]) -> list[tuple[float, float]]:
    """When each word is said. Without an alignment, words share the speech by their length."""
    if spans and len(spans) == len(words):
        return [(float(a), float(b)) for a, b in spans]
    weight = np.array([max(2, len(re.sub(r"[^\u0621-\u064Aa-zA-Z0-9]", "", w))) for w in words], float)
    edges = speech[0] + np.concatenate([[0], np.cumsum(weight) / weight.sum()]) * (speech[1] - speech[0])
    return [(float(a), float(b)) for a, b in zip(edges[:-1], edges[1:])]


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as f:
        if f.getframerate() != RATE or f.getnchannels() != 2 or f.getsampwidth() != 2:
            raise ValueError(f"{path.name}: expected 48 kHz stereo 16-bit")
        return np.frombuffer(f.readframes(f.getnframes()), np.int16).reshape(-1, 2).copy()


def write_wav(path: Path, samples: np.ndarray) -> None:
    with wave.open(str(path), "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(samples.astype(np.int16).tobytes())


def screen_seconds(frames: int) -> float:
    """A length that every renderer turns into exactly this many frames, whether it rounds or cuts."""
    return math.floor((frames / FPS - .005) * 100) / 100


def cut_chapter(voice: np.ndarray, words: list[tuple[float, float]], shots: list[dict[str, Any]]) -> tuple[np.ndarray, list[int], list[tuple[float, float]]]:
    """`voice` is the whole chapter and `shots` its expanded shots. Returns the chapter with its silences, the frame where each
    shot begins (one more for the end), and when each word is said now."""
    first_words = [s["_words"][0] for s in shots]
    cuts = [0]
    for at in first_words[1:]:
        gap = (words[at - 1][1] + words[at][0]) / 2 if words[at][0] > words[at - 1][1] else words[at][0]
        cuts.append(max(cuts[-1] + int(SHORTEST_SHOT * FPS), round(gap * FPS)))
    total = max(math.ceil(len(voice) / FRAME), cuts[-1] + int(SHORTEST_SHOT * FPS))
    voice = np.concatenate([voice, np.zeros((total * FRAME - len(voice), 2), np.int16)])
    cuts.append(total)
    pieces, begins, moved, clock = [], [], [], 0
    for k, shot in enumerate(shots):
        piece = voice[cuts[k] * FRAME:cuts[k + 1] * FRAME]
        breath = shot.get("breath_sec")
        quiet = round(min(LONGEST_BREATH, max(0.0, float(breath))) * FPS) if isinstance(breath, (int, float)) and not isinstance(breath, bool) else 0
        begins.append(clock)
        moved += [(a + (clock - cuts[k]) / FPS, b + (clock - cuts[k]) / FPS) for a, b in words[shot["_words"][0]:shot["_words"][1]]]
        if quiet:  # the voice leaves and comes back without a click
            piece = piece.copy()
            fade = np.linspace(1, 0, 480)[:, None]
            piece[-480:] = piece[-480:] * fade
            piece = np.concatenate([piece, np.zeros((quiet * FRAME, 2), np.int16)])
        pieces.append(piece)
        clock += len(piece) // FRAME
    return np.concatenate(pieces), begins + [clock], moved


def chapter_sounds(scene: dict[str, Any], shots: list[dict[str, Any]], begins: list[int]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Everything the chapter should sound like: its own place, then each shot's layers and ready cues at the moment it appears."""
    def shifted(layer: dict[str, Any], start: float, length: float) -> dict[str, Any]:
        at = layer.get("at_sec")
        moved = [start + t for t in at if isinstance(t, (int, float))] if isinstance(at, list) else start + (at if isinstance(at, (int, float)) else 0)
        # A sound may ring a little into the next picture; it does not stay for the rest of the chapter.
        return {**layer, "at_sec": moved, **({} if isinstance(layer.get("seconds"), (int, float)) else {"seconds": length + .5})}

    layers = [x for x in scene.get("sound_layers") or [] if isinstance(x, dict)] if isinstance(scene.get("sound_layers"), list) else []
    cues = []
    for k, shot in enumerate(shots):
        start, length = begins[k] / FPS, (begins[k + 1] - begins[k]) / FPS
        for layer in shot.get("sound_layers") if isinstance(shot.get("sound_layers"), list) else []:
            if isinstance(layer, dict):
                layers.append(shifted(layer, start, length))
        cue = shot.get("foley_cue") or shot.get("transition_sfx")
        if cue:
            cues.append({"cue": cue, "at_sec": start + .02, "gain_db": shot.get("sfx_volume_db")})
    return layers, cues


def exact_track(wavs: list[Path], target: Path) -> list[int]:
    """Joins the scenes' sound sample by sample. Returns how many film frames each scene lasts."""
    parts, frames = [], []
    for path in wavs:
        samples = read_wav(path)
        count = math.ceil(len(samples) / FRAME - 1e-6)
        parts.append(np.concatenate([samples, np.zeros((count * FRAME - len(samples), 2), np.int16)]))
        frames.append(count)
    write_wav(target, np.concatenate(parts))
    return frames


def fit_frames(segment: Path, frames: int, folder: Path) -> Path:
    """The same picture at exactly `frames` frames, without its sound: the last one holds, or the extra ones go."""
    target = folder / f"{segment.stem}_exact.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(segment), "-an", "-vf", f"fps={FPS},tpad=stop_mode=clone:stop_duration=2", "-frames:v", str(frames),
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-video_track_timescale", "12288", str(target)], check=True, capture_output=True, timeout=600)
    return target


def records_at(records: list[dict[str, Any]], shares: tuple[float, ...]) -> list[dict[str, Any]]:
    """The scenes on screen at these parts of the film."""
    ends = np.cumsum([float(r["dur_s"]) for r in records])
    return [records[min(len(records) - 1, int(np.searchsorted(ends, share * ends[-1])))] for share in shares]
