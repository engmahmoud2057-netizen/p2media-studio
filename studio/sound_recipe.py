"""Performs the sounds Fares (AGT-06) writes as layers: moving air, scattered grains, struck bodies and short calls.

Nothing is added to what was written. A layer that cannot be performed is left out and named with its reason, and the reason
goes back to the writer. Music is refused by how it is built: clean low notes, a drum pattern, or a sustained tone.
"""
from __future__ import annotations

import math
from typing import Any

import numpy as np

KINDS = ("noise", "grains", "hit", "call")
MAX_LAYERS = 48  # a whole chapter with the sounds of all its shots
MAX_STRIKES = 400
LOUDEST_DB, QUIETEST_DB = -6.0, -44.0
CLEAN_NOTE_HZ = 1800.0  # below this a smooth tone is heard as a note; birds and insects call above it
REFERENCE = 0.35  # a layer at 0 dB has this average level


class SoundError(ValueError):
    pass


def _num(layer: dict[str, Any], key: str, default: float | None, low: float, high: float) -> float:
    value = layer.get(key, default)
    if value is None:
        raise SoundError(f"{key} is missing")
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise SoundError(f"{key} must be a number, got {value!r}")
    return float(min(high, max(low, value)))


def _band(rng: np.random.Generator, n: int, sr: int, low: float, high: float) -> np.ndarray:
    """Noise between two frequencies with soft edges, at an average level of 1."""
    low, high = min(low, high * .9), min(high, sr * .48)
    size = max(64, n)
    spectrum = np.fft.rfft(rng.standard_normal(size))
    freq = np.maximum(np.fft.rfftfreq(size, 1 / sr), 1e-3)
    shape = 1 / np.sqrt(1 + (low / freq) ** 6) / np.sqrt(1 + (freq / high) ** 6)
    out = np.fft.irfft(spectrum * shape, size)[:n]
    return out / (np.sqrt(np.mean(out * out)) + 1e-12)


def _slow(rng: np.random.Generator, n: int, sr: int, every: float) -> np.ndarray:
    """A wandering curve from 0 to 1 that turns about once in `every` seconds, never exactly on time."""
    seconds = n / sr
    knots, at = [0.0], 0.0
    while at < seconds:
        at += every / 2 * rng.uniform(.6, 1.5)
        knots.append(at)
    level = np.where(np.arange(len(knots)) % 2 == 0, rng.uniform(0, .35, len(knots)), rng.uniform(.65, 1, len(knots)))
    position = np.interp(np.arange(n) / sr, knots, np.arange(len(knots)))
    k = np.minimum(position.astype(int), len(knots) - 2)
    t = position - k
    return level[k] + (level[k + 1] - level[k]) * (3 * t * t - 2 * t * t * t)


def _convolve(signal: np.ndarray, kernel: np.ndarray) -> np.ndarray:
    size = 1 << (len(signal) + len(kernel)).bit_length()
    return np.fft.irfft(np.fft.rfft(signal, size) * np.fft.rfft(kernel, size), size)[:len(signal)]


def _times(layer: dict[str, Any], rng: np.random.Generator, seconds: float) -> list[float]:
    at, every = layer.get("at_sec"), layer.get("every_sec")
    if every is None:
        given = at if isinstance(at, list) else [0.0 if at is None else at]
        if not given or any(isinstance(t, bool) or not isinstance(t, (int, float)) for t in given):
            raise SoundError("at_sec must be a number or a list of numbers")
        return [float(t) for t in given[:MAX_STRIKES] if 0 <= t < seconds]
    step = _num(layer, "every_sec", None, .05, 600)
    jitter = _num(layer, "jitter", .12, 0, .9)
    clock = float(at) if isinstance(at, (int, float)) and not isinstance(at, bool) else 0.0
    end = min(seconds, clock + _num(layer, "seconds", seconds, .05, 3600))
    times = []
    while clock < end and len(times) < MAX_STRIKES:
        times.append(max(0.0, clock + rng.uniform(-.5, .5) * jitter * step))
        clock += step
    return times


def _strike(shapes: list[np.ndarray], times: list[float], rng: np.random.Generator, n: int, sr: int) -> np.ndarray:
    """No two strikes are equal: each takes another variant and another strength."""
    out = np.zeros(n)
    for t in times:
        shape = shapes[int(rng.integers(len(shapes)))] * rng.uniform(.75, 1.0)
        start = int(t * sr)
        count = min(len(shape), n - start)
        if count > 0:
            out[start:start + count] += shape[:count]
    return out


def _noise(layer: dict[str, Any], rng: np.random.Generator, n: int, sr: int) -> np.ndarray:
    low, high = _num(layer, "low_hz", None, 15, 18000), _num(layer, "high_hz", None, 30, 20000)
    if high < low * 1.25:
        raise SoundError("high_hz must be well above low_hz; a thin band is a note")
    low2, high2 = _num(layer, "to_low_hz", low, 15, 18000), _num(layer, "to_high_hz", high, 30, 20000)
    if high2 < low2 * 1.25:
        raise SoundError("to_high_hz must be well above to_low_hz; a thin band is a note")
    if (low2, high2) == (low, high):
        body = _band(rng, n, sr, low, high)
    else:
        steps = 6
        place = np.linspace(0, steps, n)
        body = np.zeros(n)
        for i in range(steps + 1):
            part = i / steps
            weight = np.clip(1 - np.abs(place - i), 0, 1)
            body += _band(rng, n, sr, low * (low2 / low) ** part, high * (high2 / high) ** part) * np.sqrt(weight)
    depth = _num(layer, "gust_depth", 0, 0, 1)
    if depth:
        body = body * (1 - depth * (1 - _slow(rng, n, sr, _num(layer, "gust_every_sec", 6, .15, 120))))
    return body


def _grains(layer: dict[str, Any], rng: np.random.Generator, n: int, sr: int) -> np.ndarray:
    low, high = _num(layer, "low_hz", None, 30, 18000), _num(layer, "high_hz", None, 60, 20000)
    if high <= low:
        raise SoundError("high_hz must be above low_hz")
    length = _num(layer, "grain_ms", 12, 1, 400) / 1000
    count = int(rng.poisson(_num(layer, "per_sec", None, .05, 600) * n / sr))
    size = max(32, int(length * 4 * sr))
    decay = np.exp(-np.arange(size) / (length * sr))
    out = np.zeros(n)
    for _ in range(6):  # six different grains, scattered with strong and weak ones
        train = np.zeros(n)
        np.add.at(train, rng.integers(0, n, max(1, count // 6)), rng.exponential(.5, max(1, count // 6)))
        out += _convolve(train, _band(rng, size, sr, low, high) * decay)
    depth = _num(layer, "gust_depth", 0, 0, 1)
    return out * (1 - depth * (1 - _slow(rng, n, sr, _num(layer, "gust_every_sec", 6, .15, 120)))) if depth else out


def _hit(layer: dict[str, Any], rng: np.random.Generator, n: int, sr: int, times: list[float]) -> np.ndarray:
    modes = layer.get("modes_hz")
    modes = [modes] if isinstance(modes, (int, float)) and not isinstance(modes, bool) else modes
    if not isinstance(modes, list) or not modes or any(isinstance(m, bool) or not isinstance(m, (int, float)) or not 20 <= m <= 16000 for m in modes):
        raise SoundError("modes_hz must be a list of frequencies from 20 to 16000")
    ring = _num(layer, "ring_ms", 90, 2, 1500) / 1000
    click = _num(layer, "click", .5, 0, 1)
    size = int(min(ring * 6, 4) * sr) + 64
    t = np.arange(size) / sr
    shapes = []
    for _ in range(4):
        body = np.zeros(size)
        for k, mode in enumerate(modes[:8]):
            body += np.sin(2 * np.pi * mode * rng.uniform(.985, 1.015) * t + rng.uniform(0, 6.28)) * np.exp(-t / (ring / (1 + .6 * k))) / (1 + .5 * k)
        body /= np.abs(body).max() + 1e-9
        snap = _band(rng, size, sr, max(60, min(modes)), min(16000, max(modes) * 4)) * np.exp(-t / .006)
        shape = body * (1 - .6 * click) + snap / (np.abs(snap).max() + 1e-9) * click
        shapes.append(shape * np.minimum(1, np.arange(size) / (sr * .0008)))
    return _strike(shapes, times, rng, n, sr)


def _call(layer: dict[str, Any], rng: np.random.Generator, n: int, sr: int, times: list[float]) -> np.ndarray:
    first = _num(layer, "from_hz", None, 40, 14000)
    last = _num(layer, "to_hz", first, 40, 14000)
    length = _num(layer, "ms", 160, 15, 2500) / 1000
    rough = _num(layer, "rough", 0, 0, 1)
    if min(first, last) < CLEAN_NOTE_HZ and rough < .4:
        raise SoundError(f"a smooth tone below {CLEAN_NOTE_HZ:.0f} Hz is a note; make it rough (0.4 or more) or use a hit")
    size = max(64, int(length * sr))
    part = np.linspace(0, 1, size)
    shapes = []
    for _ in range(4):
        bend = rng.uniform(.96, 1.04)
        pitch = first * bend * (last / first) ** part
        if rough:  # wood or rope slipping and catching
            pitch = pitch * (1 + rough * .35 * np.interp(part, np.linspace(0, 1, 24), rng.standard_normal(24)))
        tone = np.sin(2 * np.pi * np.cumsum(pitch) / sr)
        if rough:
            scrape = _band(rng, size, sr, min(first, last) * .7, max(first, last) * 5)
            tone = tone * (1 - .75 * rough) + .5 * rough * scrape * (.4 + .6 * np.abs(np.interp(part, np.linspace(0, 1, 40), rng.standard_normal(40))))
        shapes.append(tone * np.sin(np.pi * part) ** .6)
    return _strike(shapes, times, rng, n, sr)


def _place(layer: dict[str, Any], dry: np.ndarray, rng: np.random.Generator, sr: int) -> np.ndarray:
    """Distance takes the high sounds and adds the air of the place; pan moves the sound across the picture."""
    n = len(dry)
    far, room = _num(layer, "distance", 0, 0, 1), _num(layer, "room", 0, 0, 1)
    if far:
        freq = np.fft.rfftfreq(n, 1 / sr)
        dry = np.fft.irfft(np.fft.rfft(dry) / np.sqrt(1 + (freq / (700 + 15000 * (1 - far) ** 2)) ** 2), n)
    start, end = _num(layer, "pan", 0, -1, 1), _num(layer, "pan_to", _num(layer, "pan", 0, -1, 1), -1, 1)
    angle = (np.linspace(start, end, n) + 1) * np.pi / 4
    out = np.stack([dry * np.cos(angle), dry * np.sin(angle)], axis=1) * math.sqrt(2)
    wet = min(1.0, room + far * .35)
    if wet:
        size = int(_num(layer, "room_sec", .4 + 1.4 * room, .05, 6) * sr)
        fall = np.exp(-6.9 * np.arange(size) / size)
        for side in (0, 1):
            tail = _convolve(dry, _band(rng, size, sr, 120, 5200 - 3000 * far) * fall / math.sqrt(size / 6.9))
            out[:, side] = out[:, side] * (1 - .6 * wet) + tail * wet * .8
    return out


def _envelope(layer: dict[str, Any], n: int, sr: int, default_fade: float) -> np.ndarray:
    fade_in = int(min(n / 2, _num(layer, "fade_in", default_fade, 0, 60) * sr))
    fade_out = int(min(n / 2, _num(layer, "fade_out", default_fade, 0, 60) * sr))
    shape = np.ones(n)
    if fade_in:
        shape[:fade_in] = np.sin(np.linspace(0, np.pi / 2, fade_in)) ** 2
    if fade_out:
        shape[n - fade_out:] *= np.cos(np.linspace(0, np.pi / 2, fade_out)) ** 2
    return shape


def _name(layer: Any, position: int) -> str:
    return str((layer.get("name") or layer.get("kind")) if isinstance(layer, dict) else "").strip()[:60] or f"layer {position + 1}"


def _is_pattern(layer: dict[str, Any], times: list[float]) -> bool:
    """Struck often and evenly, as a drum is. Steps alone are also even, so one such layer is allowed."""
    if len(times) < 6:
        return False
    gaps = np.diff(sorted(times))
    return float(np.median(gaps)) < 1.1 and float(np.std(gaps) / (np.mean(gaps) + 1e-9)) < .18


def _together(span: tuple[float, float], others: list[tuple[float, float]]) -> int:
    return sum(1 for a, b in others if a < span[1] and span[0] < b)


def perform_layers(layers: Any, seconds: float, *, sample_rate: int = 48000, seed: int = 42, forbidden=None, is_clean=None) -> dict[str, Any]:
    """`bed` (air, water, fire) and `moments` (strikes and calls) as stereo arrays, with what was `heard` and what was `refused`.

    `forbidden(text)` and `is_clean(samples, rate)` are the Studio's music guards; a layer either of them stops is not performed.
    """
    n = max(1, int(round(seconds * sample_rate)))
    bed, moments = np.zeros((n, 2)), np.zeros((n, 2))
    heard: list[str] = []
    refused: list[str] = []
    beats: list[tuple[float, float]] = []
    ringing: list[tuple[float, float]] = []
    for position, layer in enumerate(layers if isinstance(layers, list) else []):
        name = _name(layer, position)
        rng = np.random.default_rng(seed * 7919 + position)
        try:
            if position >= MAX_LAYERS:
                raise SoundError(f"only {MAX_LAYERS} layers can play together")
            if not isinstance(layer, dict) or layer.get("kind") not in KINDS:
                raise SoundError(f"kind must be one of {', '.join(KINDS)}")
            if forbidden and forbidden(f"{layer.get('name') or ''}"):
                raise SoundError("music is not allowed")
            kind, struck = layer["kind"], layer["kind"] in ("hit", "call")
            gain = 10 ** (_num(layer, "gain_db", -22, QUIETEST_DB, LOUDEST_DB) / 20)
            if struck:
                times = _times(layer, rng, seconds)
                if not times:
                    continue
                span = (min(times), max(times) + 1)
                if kind == "hit" and _is_pattern(layer, times):
                    if _together(span, beats):
                        raise SoundError("a second even beat at the same time makes a drum pattern; give it other times")
                    beats.append(span)
                if kind == "hit" and _num(layer, "ring_ms", 90, 2, 1500) > 200:
                    if _together(span, ringing) > 1:
                        raise SoundError("more than two bodies ringing together make a tune; shorten ring_ms")
                    ringing.append(span)
                dry = (_hit if kind == "hit" else _call)(layer, rng, n, sample_rate, times)
                out = _place(layer, dry * 2 * REFERENCE, rng, sample_rate)
                moments += out * gain
            else:
                start = int(_num(layer, "at_sec", 0, 0, 36000) * sample_rate)
                count = min(n - start, int(_num(layer, "seconds", seconds, .03, 36000) * sample_rate))
                if count < sample_rate * .03:
                    continue
                dry = (_noise if kind == "noise" else _grains)(layer, rng, count, sample_rate)
                dry = dry / (np.sqrt(np.mean(dry * dry)) + 1e-9) if kind == "grains" else dry
                out = _place(layer, dry * REFERENCE, rng, sample_rate)
                if is_clean and count >= sample_rate * .5 and not is_clean(out.astype(np.float32), sample_rate)[0]:
                    raise SoundError("it holds a steady tone, like an instrument")
                bed[start:start + count] += out * (gain * _envelope(layer, count, sample_rate, min(.6, count / sample_rate / 3)))[:, None]
            heard.append(name)
        except SoundError as problem:
            refused.append(f"«{name}»: {problem}")
    return {"bed": bed.astype(np.float32), "moments": moments.astype(np.float32), "heard": heard, "refused": refused}
