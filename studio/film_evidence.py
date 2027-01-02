"""What a reviewer that cannot play the film needs to judge how it came out: sharp pictures with their times, the words that were
really spoken, and measurements of the sound and the picture. Used only when every Google reviewer is down.
"""
from __future__ import annotations

import base64
import difflib
import io
import json
import math
import re
import subprocess
import urllib.request
from pathlib import Path
from typing import Any, Callable

from PIL import Image

MAX_SHEETS = 8
FRAMES_ON_SHEET = 4
SECONDS_PER_FRAME = 5
# A film of many shots is reviewed in parts, so every planned picture is really looked at.
SCENES_IN_PART = 24
# Below this share of the written words, the narration was cut, unclear or belongs to another text. No reviewer may pass it.
# Transcription itself misses a few words, mostly names and dialect, so this is not a target for a good reading.
LEAST_WORDS_HEARD = .85
EVIDENCE_SOURCE = "frames_transcript_and_measurements"
REVIEWER = re.compile(r"grok-\d+(?:\.\d+)?(?:-beta)?")
RECEIPT = re.compile(r"[A-Za-z0-9_.:-]{1,128}")
LONGEST_BLACK_SEC = 2.0
LONGEST_SILENCE_SEC = 6.0
_MARKS = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u0640]")
_SAME = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي"})


def plain_words(text: str) -> list[str]:
    """Words as they sound, so spelling habits of the transcript are not counted as reading mistakes."""
    return re.findall(r"[^\W_]+", _MARKS.sub("", text).translate(_SAME).lower())


def compare_reading(written: str, heard: list[dict[str, Any]]) -> dict[str, Any]:
    """Which written words were heard, in order, and where the two differ."""
    script = plain_words(written)
    said = [(word, w["start"]) for w in heard for word in plain_words(w["text"])]
    match = difflib.SequenceMatcher(None, script, [word for word, _ in said], autojunk=False)
    found = sum(block.size for block in match.get_matching_blocks())
    differences = [
        {"written": " ".join(script[a:b]), "heard": " ".join(w for w, _ in said[c:d]), "at_sec": round(said[min(c, len(said) - 1)][1], 1)}
        for kind, a, b, c, d in match.get_opcodes() if kind in ("replace", "delete") and said
    ]
    return {"share_heard": round(found / len(script), 3) if script else 1.0, "differences": differences}


def parts_of(duration: float, scenes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The film cut between scenes into pieces one review can look at closely."""
    groups = [scenes[i:i + SCENES_IN_PART] for i in range(0, len(scenes), SCENES_IN_PART)] or [[]]
    starts = [0.0, *(float(group[0]["start"]) for group in groups[1:])]
    return [{"scenes": group, "start": start, "end": end} for group, start, end in zip(groups, starts, [*starts[1:], duration])]


def frame_times(part: dict[str, Any]) -> list[float]:
    """One moment inside every planned scene; what room is left goes to the longest gaps."""
    start, end = part["start"], part["end"]
    room = min(MAX_SHEETS * FRAMES_ON_SHEET, max(8, math.ceil((end - start) / SECONDS_PER_FRAME)))
    middles = sorted((float(s["start"]) + float(s["end"])) / 2 for s in part["scenes"])
    times = [t for t in middles if start < t < end]
    while len(times) < room:
        edges = [start, *times, end]
        gap = max(range(len(edges) - 1), key=lambda i: edges[i + 1] - edges[i])
        times.insert(gap, (edges[gap] + edges[gap + 1]) / 2)
    return [round(t, 2) for t in times]


def picture_sheets(film: Path, times: list[float], work: Path) -> list[str]:
    """Every frame, four to a sheet, as JPEG in base64. A frame that cannot be read fails the whole evidence."""
    frames = []
    for i, at in enumerate(times):
        target = work / f"evidence_{i}.jpg"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{at:.2f}", "-i", str(film), "-frames:v", "1", "-q:v", "3", str(target)],
                       check=True, timeout=30)
        with Image.open(target) as picture:
            upright = picture.height > picture.width
            frames.append(picture.convert("RGB").resize((360, 640) if upright else (640, 360)))
    columns = 4 if upright else 2
    sheets = []
    for start in range(0, len(frames), FRAMES_ON_SHEET):
        group = frames[start:start + FRAMES_ON_SHEET]
        w, h = group[0].size
        sheet = Image.new("RGB", (w * columns, h * math.ceil(len(group) / columns)))
        for i, frame in enumerate(group):
            sheet.paste(frame, ((i % columns) * w, (i // columns) * h))
        out = io.BytesIO()
        sheet.save(out, format="JPEG", quality=85)
        sheets.append(base64.b64encode(out.getvalue()).decode("ascii"))
    return sheets


def measure(film: Path, duration: float) -> dict[str, Any]:
    """Loudness, the longest silence and the longest black picture, read by ffmpeg from the whole film."""
    log = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(film), "-vf", "blackdetect=d=0.5:pix_th=0.06,freezedetect=n=-60dB:d=5",
         "-af", "silencedetect=n=-50dB:d=1,volumedetect", "-f", "null", "-"],
        check=True, capture_output=True, text=True, timeout=600,
    ).stderr
    level = {name: float(value) for name, value in re.findall(r"(mean_volume|max_volume): (-?[\d.]+) dB", log)}
    black = [float(v) for v in re.findall(r"black_duration:([\d.]+)", log)]
    frozen = [float(v) for v in re.findall(r"freeze_duration: ([\d.]+)", log)]
    silent = [float(v) for v in re.findall(r"silence_duration: ([\d.]+)", log)]
    return {"mean_volume_db": level["mean_volume"], "max_volume_db": level["max_volume"],
            "longest_black_sec": max(black, default=0.0), "longest_silence_sec": max(silent, default=0.0),
            "longest_still_picture_sec": max(frozen, default=0.0), "seconds": round(duration, 1)}


def proven_faults(reading: dict[str, Any], measured: dict[str, Any]) -> list[str]:
    """Faults that are measured, not judged. Any of them keeps the film held whatever the reviewer says."""
    faults = []
    if reading["share_heard"] < LEAST_WORDS_HEARD:
        faults.append(f"المسموع {round(reading['share_heard'] * 100)}% بس من كلام النص؛ القراءة ناقصة أو مش واضحة")
    if measured["longest_black_sec"] > LONGEST_BLACK_SEC:
        faults.append(f"شاشة سودة {measured['longest_black_sec']:.1f} ثانية")
    if measured["longest_silence_sec"] > LONGEST_SILENCE_SEC:
        faults.append(f"سكوت كامل {measured['longest_silence_sec']:.1f} ثانية")
    if measured["mean_volume_db"] < -40:
        faults.append(f"الصوت واطي جدًا ({measured['mean_volume_db']:.0f} dB)")
    return faults


def evidence_prompt(part: dict[str, Any], of_parts: int, times: list[float], heard: list[dict[str, Any]], reading: dict[str, Any],
                    measured: dict[str, Any]) -> str:
    def around(at: float) -> str:
        return " ".join(w["text"] for w in heard if at - 2 <= w["start"] <= at + 2)

    moments = "\n".join(f"Sheet {i // FRAMES_ON_SHEET + 1}, frame {i % FRAMES_ON_SHEET + 1}: {at}s, spoken around it: «{around(at)}»" for i, at in enumerate(times))
    differences = [d for d in reading["differences"] if part["start"] <= d["at_sec"] < part["end"]]
    piece = f"This is the part from {part['start']:.1f}s to {part['end']:.1f}s of a film reviewed in {of_parts} parts. " if of_parts > 1 else ""
    return (
        "You cannot play this film. You judge it from complete evidence instead, and that evidence satisfies the rule about seeing and hearing "
        f"the whole film. {piece}The attached sheets hold {len(times)} frames in order (left to right, then down):\n{moments}\n"
        f"A machine transcript of the whole narration was compared with the script: {reading['share_heard']:.0%} of the written words were heard. "
        "Differences in this part (a transcript also makes spelling mistakes of its own; only a changed, missing or misread word counts): "
        f"{json.dumps(differences, ensure_ascii=False)}\n"
        f"Measured over the whole film: {json.dumps(measured)}\n"
        "pronunciation_ok: the words are read as written. captions_ok: the captions in the frames are readable, unclipped, spelled right and "
        "match what is spoken around that moment. lip_sync_ok is true when nobody visibly speaks. Judge only how the film came out; its "
        "text was approved by others. If the evidence leaves a real doubt, say so in issues_ar and do not give PASS.\n\n"
    )


def _joined(verdicts: list[dict[str, Any]]) -> dict[str, Any]:
    """The film is as good as its weakest part."""
    return {
        "score": min(v["score"] for v in verdicts),
        "verdict": next((v for v in ("FAIL", "NEEDS_POLISH") if any(one["verdict"] == v for one in verdicts)), "PASS"),
        **{gate: all(v[gate] for v in verdicts) for gate in ("lip_sync_ok", "pronunciation_ok", "captions_ok")},
        "issues_ar": [issue for v in verdicts for issue in v["issues_ar"]],
        "scene_fidelity": [scene for v in verdicts for scene in v.get("scene_fidelity") or []],
        "summary_ar": " ".join(str(v.get("summary_ar") or "") for v in verdicts).strip(),
    }


def _usable(verdict: Any) -> bool:
    return (isinstance(verdict, dict) and type(verdict.get("score")) in (int, float) and 0 <= verdict["score"] <= 100
            and verdict.get("verdict") in ("PASS", "NEEDS_POLISH", "FAIL") and isinstance(verdict.get("issues_ar"), list)
            and all(type(verdict.get(gate)) is bool for gate in ("lip_sync_ok", "pronunciation_ok", "captions_ok")))


def review_film(film: Path, duration: float, *, work: Path, written: str, language: str, channel_id: str, base_prompt: str,
                contract: dict[str, Any] | None, plan_prompt: Callable[[dict[str, Any]], str], ask: Callable[[dict[str, Any]], dict[str, Any]]) -> dict[str, Any]:
    """The verdict with its receipt and what it was based on. Raises when the evidence or the reviewer is not good enough to judge."""
    track = work / "evidence.mp3"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(film), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", str(track)], check=True, timeout=180)
    measured = measure(film, duration)
    heard = ask({"step": "transcript", "channel_id": channel_id, "language": language, "seconds": duration,
                 "audio_mp3_base64": base64.b64encode(track.read_bytes()).decode("ascii")})["words"]
    reading = compare_reading(written, heard)
    faults = proven_faults(reading, measured)
    if faults:
        raise RuntimeError("EVIDENCE_NOT_CLEAN: " + "؛ ".join(faults))
    parts = parts_of(duration, (contract or {}).get("scenes") or [])
    answers, frames = [], 0
    for part in parts:
        times = frame_times(part)
        frames += len(times)
        prompt = evidence_prompt(part, len(parts), times, heard, reading, measured) + base_prompt + plan_prompt({**(contract or {}), "scenes": part["scenes"]})
        answer = ask({"step": "review", "channel_id": channel_id, "prompt": prompt, "pictures": picture_sheets(film, times, work)})
        if not _usable(answer.get("verdict")) or not REVIEWER.fullmatch(str(answer.get("model"))) or not RECEIPT.fullmatch(str(answer.get("response_id"))):
            raise RuntimeError("REVIEW_UNUSABLE")
        answers.append(answer)
    return {
        "verdict": _joined([a["verdict"] for a in answers]), "model": answers[-1]["model"], "response_id": answers[-1]["response_id"],
        "usage": [a.get("usage") for a in answers],
        "coverage": {"source": EVIDENCE_SOURCE, "frames": frames, "parts": len(parts), "audio_seconds": round(duration, 1), "video_seconds": round(duration, 1),
                     "words_heard": reading["share_heard"], "measured": measured, "response_ids": [a["response_id"] for a in answers]},
    }


def ask_site(url: str, key: str, agent: str, payload: dict[str, Any], *, opener: Any = None) -> dict[str, Any]:
    request = urllib.request.Request(
        f"{url}/api/film-check", data=json.dumps(payload, ensure_ascii=False).encode("utf-8"), method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}", "User-Agent": agent},
    )
    with (opener or urllib.request.urlopen)(request, timeout=100) as response:
        answer = json.loads(response.read().decode("utf-8"))
    if answer.get("ok") is not True:
        raise RuntimeError(str(answer.get("error") or "REFUSED"))
    return answer
