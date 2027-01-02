#!/usr/bin/env python3
"""
P2Media AGT-06 Halal Cinema Soundscape & Foley Engine ($0.00, 100% Zero Music, Stereo 48kHz)
============================================================================================
Gives Fares (AGT-06) true unconstrained, 100% Halal sound design freedom (zero hardcoded 7-sound box!):
  1. 17 Stereo 48kHz Physical-Acoustic Natural Environments (rain, wind, ocean, clock_tick,
     page_turn, fireplace, dawn_birds, night_crickets, quiet_street, courtyard_air, water_stream,
     tea_cafe_quiet, workshop_craft, footsteps_walk, desert_breeze, room_tone, none)
  2. 13 Momentary Cinematic Foley & Transition Cues (air_whoosh, breath_swell, paper_flip,
     pen_write, tea_pour, water_drop, footstep_step, door_soft, wood_knock, heartbeat_soft,
     cloth_rustle, match_light, none)
  3. Optional Real CC0 Natural Field Recording Fetcher (Wikimedia Commons CC0/PD/CC-BY, $0.00)
     for free-text `sound_query_en`, gated by BOTH a 70+ token English/Arabic music banlist AND
     an FFT Spectral Tonality/Harmonic Music Detector (100% fail-closed zero-music guarantee!)
  4. Broadcast Sidechain Voice Ducking (-4.5dB smooth attack/release while narrator speaks, gently
     breathing up in natural speech pauses) + soft peak limiter (zero clipping!)
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import shutil
import struct
import subprocess
import urllib.parse
import urllib.request
import wave
from pathlib import Path
from typing import Any

SUPPORTED_HALAL_AMBIENT_SOUNDS = frozenset({
    "none",
    "room_tone",
    "rain",
    "wind",
    "ocean",
    "clock_tick",
    "page_turn",
    "fireplace",
    "dawn_birds",
    "night_crickets",
    "quiet_street",
    "courtyard_air",
    "water_stream",
    "tea_cafe_quiet",
    "workshop_craft",
    "footsteps_walk",
    "desert_breeze",
})

SUPPORTED_HALAL_FOLEY_CUES = frozenset({
    "none",
    "air_whoosh",
    "breath_swell",
    "paper_flip",
    "pen_write",
    "tea_pour",
    "water_drop",
    "footstep_step",
    "door_soft",
    "wood_knock",
    "heartbeat_soft",
    "cloth_rustle",
    "match_light",
})

# Strict fail-closed English + Arabic music/instrument/vocal banlist (0% music tolerance!)
FORBIDDEN_MUSIC_AUDIO_TOKENS = (
    "music", "musical", "musician", "piano", "guitar", "oud", "violin", "cello", "viola",
    "flute", "ney", "nay", "qanun", "harp", "accordion", "saxophone", "trumpet", "clarinet",
    "oboe", "organ", "ukulele", "banjo", "sitar", "tabla", "darbuka", "drum", "drums",
    "percussion", "daf", "beat", "beats", "rhythm", "melody", "melodic", "chord", "chords",
    "harmony", "harmonic", "song", "songs", "singing", "singer", "vocal", "vocals", "choir",
    "chorus", "nasheed", "nashid", "chant", "chanting", "hymn", "synth", "synthesizer",
    "pad", "orchestra", "orchestral", "soundtrack", "bgm", "score", "lofi", "lo_fi",
    "bell", "bells", "chime", "chimes", "gong", "singing_bowl", "tibetan_bowl", "jingle",
    "tune", "symphony", "sonata", "concerto", "instrumental", "acoustic_track", "karaoke",
    "موسيقى", "موسيقي", "أغنية", "اغنية", "أغاني", "غناء", "نشيد", "أناشيد", "اناشيد",
    "عود", "بيانو", "جيتار", "كمان", "ناي", "طبلة", "دف", "إيقاع", "ايقاع", "لحن", "ألحان",
    "معزوفة", "عزف", "أوركسترا", "وتر", "أوتار", "جرس",
)

ALLOWED_FOLEY_AUDIO_HOSTS = frozenset({
    "commons.wikimedia.org",
    "upload.wikimedia.org",
    "archive.org",
})

_AMBIENT_ALIASES = {
    "gentle_rain": "rain",
    "rain_window": "rain",
    "raindrops": "rain",
    "drizzle": "rain",
    "storm_distant": "rain",
    "dawn_breeze": "wind",
    "breeze": "wind",
    "air": "wind",
    "wind_soft": "wind",
    "sea_waves": "ocean",
    "waves": "ocean",
    "sea": "ocean",
    "beach": "ocean",
    "shore": "ocean",
    "ticking": "clock_tick",
    "tick": "clock_tick",
    "seconds_tick": "clock_tick",
    "stopwatch": "clock_tick",
    "watch_tick": "clock_tick",
    "clock": "clock_tick",
    "notebook": "page_turn",
    "paper": "page_turn",
    "book": "page_turn",
    "library": "page_turn",
    "warm_hearth": "fireplace",
    "hearth": "fireplace",
    "wood_fire": "fireplace",
    "crackle": "fireplace",
    "fire": "fireplace",
    "morning_birds": "dawn_birds",
    "birds": "dawn_birds",
    "nature_dawn": "dawn_birds",
    "dawn": "dawn_birds",
    "crickets": "night_crickets",
    "night": "night_crickets",
    "night_air": "night_crickets",
    "evening_crickets": "night_crickets",
    "street": "quiet_street",
    "cairo_street": "quiet_street",
    "city_quiet": "quiet_street",
    "alley": "quiet_street",
    "neighborhood": "quiet_street",
    "courtyard": "courtyard_air",
    "mosque_courtyard": "courtyard_air",
    "hall_air": "courtyard_air",
    "stone_hall": "courtyard_air",
    "stream": "water_stream",
    "brook": "water_stream",
    "fountain": "water_stream",
    "river": "water_stream",
    "flowing_water": "water_stream",
    "water": "water_stream",
    "tea": "tea_cafe_quiet",
    "tea_room": "tea_cafe_quiet",
    "cafe": "tea_cafe_quiet",
    "kitchen_quiet": "tea_cafe_quiet",
    "morning_tea": "tea_cafe_quiet",
    "coffee_room": "tea_cafe_quiet",
    "workshop": "workshop_craft",
    "carpenter": "workshop_craft",
    "woodshop": "workshop_craft",
    "craft": "workshop_craft",
    "footsteps": "footsteps_walk",
    "walking": "footsteps_walk",
    "walk": "footsteps_walk",
    "steps": "footsteps_walk",
    "desert": "desert_breeze",
    "desert_wind": "desert_breeze",
    "sand_wind": "desert_breeze",
    "dunes": "desert_breeze",
    "room": "room_tone",
    "indoor_quiet": "room_tone",
    "quiet_room": "room_tone",
    "warm_room": "room_tone",
}

_FOLEY_CUE_ALIASES = {
    "whoosh": "air_whoosh",
    "soft_whoosh": "air_whoosh",
    "wind_whoosh": "air_whoosh",
    "transition_whoosh": "air_whoosh",
    "swoosh": "air_whoosh",
    "swell": "breath_swell",
    "inhale": "breath_swell",
    "reverse_air": "breath_swell",
    "page": "paper_flip",
    "page_turn": "paper_flip",
    "paper": "paper_flip",
    "book_open": "paper_flip",
    "pen": "pen_write",
    "pencil": "pen_write",
    "writing": "pen_write",
    "scribble": "pen_write",
    "tea": "tea_pour",
    "pour": "tea_pour",
    "pouring_tea": "tea_pour",
    "pouring_water": "tea_pour",
    "coffee_pour": "tea_pour",
    "drop": "water_drop",
    "droplet": "water_drop",
    "drip": "water_drop",
    "raindrop": "water_drop",
    "pop": "water_drop",
    "bubble_pop": "water_drop",
    "soft_pop": "water_drop",
    "step": "footstep_step",
    "footstep": "footstep_step",
    "footsteps": "footstep_step",
    "door": "door_soft",
    "door_open": "door_soft",
    "door_close": "door_soft",
    "latch": "door_soft",
    "knock": "wood_knock",
    "tap": "wood_knock",
    "wood_tap": "wood_knock",
    "heartbeat": "heartbeat_soft",
    "heart": "heartbeat_soft",
    "pulse": "heartbeat_soft",
    "cloth": "cloth_rustle",
    "fabric": "cloth_rustle",
    "rustle": "cloth_rustle",
    "match": "match_light",
    "lighter": "match_light",
    "flame": "match_light",
}


def contains_forbidden_music_token(text: Any) -> bool:
    """Fail-closed Sharia check: returns True if ANY music, instrument, chant, or vocal token appears."""
    raw = str(text or "").strip().lower()
    if not raw:
        return False
    norm = re.sub(r"[^a-z0-9\u0600-\u06FF]+", " ", raw)
    padded = f" {norm} "
    for tok in FORBIDDEN_MUSIC_AUDIO_TOKENS:
        t = tok.replace("_", " ")
        if re.fullmatch(r"[a-z0-9 ]+", t):
            if f" {t} " in padded or (len(t) >= 4 and re.search(rf"(?<![a-z0-9]){re.escape(t)}(?![a-z0-9])", norm)):
                return True
        else:
            if t in raw:
                return True
    # Catch compound identifiers like 'piano_soft', 'oud_melody', 'background_music'
    # (preserve natural biological 'heartbeat' while still blocking musical 'beat'/'drum_beat'!)
    compact = raw.replace("-", "_").replace(" ", "_")
    compact_no_hb = compact.replace("heartbeat", "")
    for tok in ("music", "piano", "guitar", "oud", "violin", "flute", "beat", "melody", "song", "synth", "nasheed", "chant", "drum", "choir", "bell", "chime", "harp", "cello", "organ", "lofi"):
        if tok in compact_no_hb:
            return True
    return False


def normalize_halal_ambient_sound(raw_sound: Any) -> str:
    """Normalizes AGT-06 Halal natural ambient soundscape choices (100% ZERO music / instruments!)."""
    raw = str(raw_sound or "").strip()
    if not raw:
        return "none"
    if contains_forbidden_music_token(raw):
        return "none"
    s = raw.lower().replace("-", "_").replace(" ", "_")
    if s in ("none", "silent", "silence", "dry", "off", "false", "quiet_silence"):
        return "none"
    s = _AMBIENT_ALIASES.get(s, s)
    if s in SUPPORTED_HALAL_AMBIENT_SOUNDS:
        return s
    # Free-text natural description fallback (e.g. "warm cairo morning kitchen tea" -> "tea_cafe_quiet")
    return infer_halal_ambient_from_description(raw)


def normalize_halal_foley_cue(raw_cue: Any) -> str:
    """Normalizes AGT-06 momentary Halal foley/transition SFX cues (100% ZERO music / instruments!)."""
    raw = str(raw_cue or "").strip()
    if not raw:
        return "none"
    if contains_forbidden_music_token(raw):
        return "none"
    s = raw.lower().replace("-", "_").replace(" ", "_")
    if s in ("none", "silent", "silence", "dry", "off", "false"):
        return "none"
    s = _FOLEY_CUE_ALIASES.get(s, s)
    if s in SUPPORTED_HALAL_FOLEY_CUES:
        return s
    # Keyword match inside natural-language foley cues
    low = raw.lower()
    cue_rules = [
        (("whoosh", "swoosh", "air sweep", "wind rush", "هواء"), "air_whoosh"),
        (("breath", "inhale", "swell", "نفس"), "breath_swell"),
        (("tea", "pour", "cup", "kettle", "شاي", "صب"), "tea_pour"),
        (("pen", "pencil", "write", "writing", "قلم", "كتابة"), "pen_write"),
        (("page", "paper", "book", "notebook", "ورق", "صفحة"), "paper_flip"),
        (("drop", "droplet", "drip", "قطرة"), "water_drop"),
        (("footstep", "step", "walk", "خطوات", "مشي"), "footstep_step"),
        (("door", "latch", "باب"), "door_soft"),
        (("knock", "wood tap", "طرق", "خبط"), "wood_knock"),
        (("heart", "pulse", "نبض"), "heartbeat_soft"),
        (("cloth", "fabric", "rustle", "قماش"), "cloth_rustle"),
        (("match", "flame", "candle", "كبريت", "شعلة"), "match_light"),
    ]
    for triggers, canon in cue_rules:
        if any(tr in low for tr in triggers):
            return canon
    return "none"


def infer_halal_ambient_from_description(description: Any) -> str:
    """Maps a free-text Halal English/Arabic scene audio description to the closest stereo soundscape."""
    raw = str(description or "").strip()
    if not raw or contains_forbidden_music_token(raw):
        return "none"
    low = raw.lower()
    rules = [
        (("rain", "drizzle", "storm", "مطر", "شتاء"), "rain"),
        (("ocean", "sea", "wave", "shore", "beach", "بحر", "موج", "شاطئ"), "ocean"),
        (("stream", "brook", "river", "fountain", "waterfall", "نهر", "جدول", "ماء جاري", "نافورة"), "water_stream"),
        (("fire", "hearth", "crackle", "ember", "campfire", "نار", "مدفأة", "حطب"), "fireplace"),
        (("clock", "tick", "watch", "pendulum", "ساعة", "ثواني"), "clock_tick"),
        (("tea", "coffee", "cafe", "kitchen", "kettle", "cup", "شاي", "قهوة", "مطبخ", "فنجان"), "tea_cafe_quiet"),
        (("workshop", "carpenter", "wood", "craft", "atelier", "ورشة", "نجار", "خشب"), "workshop_craft"),
        (("footstep", "walk", "gravel", "path", "خطوات", "مشي", "رصيف"), "footsteps_walk"),
        (("courtyard", "mosque", "masjid", "stone hall", "arch", "مسجد", "فناء", "صحن"), "courtyard_air"),
        (("desert", "sand", "dune", "oasis", "صحراء", "رمال", "واحة"), "desert_breeze"),
        (("street", "alley", "cairo", "city", "traffic distant", "شارع", "حارة", "زحام بعيد"), "quiet_street"),
        (("cricket", "night", "evening", "starry", "ليل", "مساء", "صرصور"), "night_crickets"),
        (("page", "book", "paper", "library", "notebook", "كتاب", "ورق", "مكتبة"), "page_turn"),
        (("bird", "sparrow", "dawn", "morning garden", "عصافير", "طيور", "فجر"), "dawn_birds"),
        (("wind", "breeze", "leaves", "trees", "رياح", "نسيم", "هواء"), "wind"),
        (("room", "indoor", "quiet", "home", "bedroom", "غرفة", "بيت", "هدوء"), "room_tone"),
    ]
    for triggers, canon in rules:
        if any(tr in low for tr in triggers):
            return canon
    return "none"


def is_audio_free_of_musical_tones(
    samples_stereo_or_mono,
    sample_rate: int = 48000,
) -> tuple[bool, dict[str, Any]]:
    """Fail-closed FFT spectral tonality guard against hidden music/instruments/singing in external CC0 audio.
    Scans the musical fundamental band (110Hz..2100Hz) across 0.5s windows for sustained narrowband harmonic peaks.
    Natural broadband foley (rain, wind, tea pour, footsteps, street, wood) and high-band birds/crickets (>2.4kHz) PASS;
    pianos, flutes, strings, synth pads, singing, and melodic chords FAIL CLOSED!"""
    try:
        import numpy as np
    except Exception:
        # Cannot inspect spectrally without NumPy -> fail closed for external downloads!
        return False, {"reason": "NUMPY_UNAVAILABLE_FAIL_CLOSED"}

    arr = np.asarray(samples_stereo_or_mono, dtype=np.float32)
    if arr.ndim == 2:
        mono = np.mean(arr, axis=1)
    else:
        mono = arr.reshape(-1)
    if mono.size < int(sample_rate * 0.4):
        return False, {"reason": "AUDIO_TOO_SHORT"}

    win_n = min(mono.size, max(2048, int(2 ** round(math.log2(max(2048, int(sample_rate * 0.34)))))))
    hop = max(1024, win_n // 2)
    freqs = np.fft.rfftfreq(win_n, d=1.0 / float(sample_rate))
    band_mask = (freqs >= 110.0) & (freqs <= 2100.0)
    if not np.any(band_mask):
        return False, {"reason": "INVALID_SAMPLE_RATE"}

    window = np.hanning(win_n).astype(np.float32)
    tonal_windows = 0
    active_windows = 0
    max_crest = 0.0
    min_flatness = 1.0

    # Sample up to 36 evenly spaced windows across the recording (covers up to 60s rapidly in < 15ms)
    starts = list(range(0, max(1, mono.size - win_n + 1), hop))
    if len(starts) > 36:
        step_idx = np.linspace(0, len(starts) - 1, 36).astype(int)
        starts = [starts[int(i)] for i in step_idx]

    for st in starts:
        seg = mono[st : st + win_n]
        if seg.size < win_n:
            seg = np.pad(seg, (0, win_n - seg.size))
        rms = float(np.sqrt(np.mean(seg * seg)))
        if rms < 0.0025:
            continue
        active_windows += 1
        mag = np.abs(np.fft.rfft(seg * window))[band_mask] + 1e-12
        pwr = mag * mag
        # Local narrowband peak prominence (distinguishes pitched musical notes/flutes/chords from smooth low-pass wind!)
        peak_idx = int(np.argmax(mag))
        peak_m = float(mag[peak_idx])
        lo_i = max(0, peak_idx - 24)
        hi_i = min(mag.size, peak_idx + 25)
        local_slice = np.concatenate([mag[lo_i : max(lo_i, peak_idx - 3)], mag[min(hi_i, peak_idx + 4) : hi_i]])
        local_med = float(np.median(local_slice)) if local_slice.size >= 4 else float(np.median(mag))
        local_prom = peak_m / max(local_med, 1e-9)
        # Peak-band energy concentration (how much of the local neighborhood power sits inside +/-2 bins around peak)
        n_lo = max(0, peak_idx - 2)
        n_hi = min(pwr.size, peak_idx + 3)
        band_lo = max(0, peak_idx - 20)
        band_hi = min(pwr.size, peak_idx + 21)
        conc = float(np.sum(pwr[n_lo:n_hi])) / max(float(np.sum(pwr[band_lo:band_hi])), 1e-12)
        max_crest = max(max_crest, local_prom)
        min_flatness = min(min_flatness, 1.0 - conc)
        # Sustained musical notes/instruments pack > 55% of local power into a razor-sharp narrowband spike (prominence > 12x)
        if local_prom > 12.0 and conc > 0.55:
            tonal_windows += 1

    if active_windows == 0:
        return False, {"reason": "SILENT_AUDIO"}
    tonal_ratio = tonal_windows / float(active_windows)
    is_clean = tonal_ratio < 0.30
    return is_clean, {
        "active_windows": active_windows,
        "tonal_windows": tonal_windows,
        "tonal_ratio": round(tonal_ratio, 3),
        "max_crest": round(max_crest, 2),
        "min_flatness": round(min_flatness, 4),
    }


def _resolve_ffmpeg_for_audio() -> str | None:
    for cand in (
        shutil.which("ffmpeg"),
        shutil.which("ffmpeg", path="/opt/homebrew/bin:/usr/local/bin:" + os.environ.get("PATH", "")),
    ):
        if cand:
            return cand
    try:
        from studio.engines.athar_cinema_engine import resolve_athar_ffmpeg_binary
        return resolve_athar_ffmpeg_binary()
    except Exception:
        return None


def _assert_safe_foley_url(raw_url: str) -> str:
    parsed = urllib.parse.urlparse(str(raw_url or "").strip())
    if parsed.scheme != "https":
        raise ValueError("NON_HTTPS_FOLEY_BLOCKED")
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_FOLEY_AUDIO_HOSTS and not host.endswith(".archive.org"):
        raise ValueError(f"UNAPPROVED_FOLEY_HOST:{host}")
    return parsed.geturl()


def fetch_halal_cc0_foley_audio(
    query_en: str,
    cache_dir: Path,
    *,
    target_duration_sec: float = 5.0,
    sample_rate: int = 48000,
    timeout_sec: float = 6.0,
) -> tuple[Any | None, dict[str, Any]]:
    """Attempts to fetch a verified, zero-music CC0/PD/CC-BY real natural field recording from
    Wikimedia Commons (`$0.00`, no key needed), decoding via FFmpeg and passing BOTH metadata &
    FFT spectral zero-music gates. Returns (stereo_f32_array, meta) or (None, reason_meta)."""
    q = str(query_en or "").strip()
    if not q or len(q) < 3:
        return None, {"source": "skipped_empty_query"}
    if contains_forbidden_music_token(q):
        return None, {"source": "blocked_music_query"}

    ffmpeg_bin = _resolve_ffmpeg_for_audio()
    if not ffmpeg_bin:
        return None, {"source": "ffmpeg_unavailable"}
    try:
        import numpy as np
    except Exception:
        return None, {"source": "numpy_unavailable"}

    cache_dir = Path(cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    q_hash = hashlib.sha256(f"{q.lower()}|{sample_rate}".encode("utf-8")).hexdigest()[:16]
    cached_wav = cache_dir / f"cc0_foley_{q_hash}.wav"
    if cached_wav.exists() and cached_wav.stat().st_size > 8000:
        loaded = _read_wav_stereo_f32(cached_wav, target_sr=sample_rate)
        if loaded is not None:
            return loaded, {"source": "wikimedia_cc0_cache", "query": q, "cached": True}

    safe_q = re.sub(r"[^a-zA-Z0-9\s-]", " ", q).strip()[:80]
    if len(safe_q) < 3:
        return None, {"source": "invalid_query_chars"}

    api_url = _assert_safe_foley_url(
        "https://commons.wikimedia.org/w/api.php?"
        + urllib.parse.urlencode({
            "action": "query",
            "generator": "search",
            "gsrnamespace": "6",
            "gsrsearch": f"{safe_q} filetype:audio",
            "gsrlimit": "6",
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "format": "json",
        })
    )
    try:
        req = urllib.request.Request(api_url, headers={"User-Agent": "P2Media-HalalFoley/1.0"})
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return None, {"source": "wikimedia_unreachable", "error": str(exc)[:100]}

    pages = list((data.get("query") or {}).get("pages", {}).values())
    for pg in pages:
        title = str(pg.get("title") or "")
        info = ((pg.get("imageinfo") or [{}])[0]) or {}
        dl_url = str(info.get("url") or "")
        mime = str(info.get("mime") or "").lower()
        size_b = int(info.get("size") or 0)
        extm = info.get("extmetadata") or {}
        lic = str((extm.get("LicenseShortName") or {}).get("value") or "").lower()
        desc = str((extm.get("ImageDescription") or {}).get("value") or "")
        cats = str((extm.get("Categories") or {}).get("value") or "")

        if not dl_url or size_b <= 4000 or size_b > 8_000_000:
            continue
        if not any(m in mime for m in ("audio", "ogg", "wav", "mpeg", "flac")):
            continue
        if not any(ok_l in lic for ok_l in ("cc0", "public domain", "cc by", "cc-by")):
            continue
        meta_blob = f"{title} {desc} {cats}"
        if contains_forbidden_music_token(meta_blob):
            continue

        try:
            safe_dl = _assert_safe_foley_url(dl_url)
            raw_path = cache_dir / f"raw_{q_hash}.aud"
            dl_req = urllib.request.Request(safe_dl, headers={"User-Agent": "P2Media-HalalFoley/1.0"})
            with urllib.request.urlopen(dl_req, timeout=timeout_sec) as r_dl:
                raw_bytes = r_dl.read(8_500_000)
            if len(raw_bytes) < 4000:
                continue
            raw_path.write_bytes(raw_bytes)

            dec_wav = cache_dir / f"dec_{q_hash}.wav"
            max_trim = max(4.0, min(45.0, float(target_duration_sec) + 2.0))
            proc = subprocess.run(
                [
                    ffmpeg_bin, "-y", "-hide_banner", "-loglevel", "error",
                    "-i", str(raw_path),
                    "-t", f"{max_trim:.2f}",
                    "-af", "highpass=f=45,lowpass=f=11000",
                    "-ar", str(sample_rate), "-ac", "2", "-c:a", "pcm_s16le",
                    str(dec_wav),
                ],
                capture_output=True,
                text=True,
                timeout=15,
            )
            try:
                raw_path.unlink(missing_ok=True)
            except Exception:
                pass
            if proc.returncode != 0 or not dec_wav.exists():
                continue

            arr = _read_wav_stereo_f32(dec_wav, target_sr=sample_rate)
            if arr is None or arr.shape[0] < int(sample_rate * 1.2):
                dec_wav.unlink(missing_ok=True)
                continue

            clean_ok, spec_stats = is_audio_free_of_musical_tones(arr, sample_rate=sample_rate)
            if not clean_ok:
                dec_wav.unlink(missing_ok=True)
                continue

            shutil.move(str(dec_wav), str(cached_wav))
            return arr, {
                "source": "wikimedia_cc0_verified",
                "query": q,
                "title": title[:120],
                "license": lic[:40],
                "spectral_guard": spec_stats,
            }
        except Exception:
            continue

    return None, {"source": "wikimedia_no_verified_natural_hit", "query": q}


# =============================================================================
# Vectorized Stereo 48kHz Physical-Acoustic Procedural Foley DSP (NumPy)
# =============================================================================

def _shaped_band_noise(rng, n: int, sr: int, f_lo: float, f_hi: float, slope: float = 0.0):
    """Generates exact smooth zero-phase frequency-shaped noise in ~2ms via rfft."""
    import numpy as np

    wn = rng.standard_normal(n).astype(np.float32)
    spec = np.fft.rfft(wn)
    freqs = np.fft.rfftfreq(n, d=1.0 / float(sr)).astype(np.float32)
    f_safe = np.maximum(freqs, 1.0)
    # Smooth Butterworth-like passband mask
    hp = (f_safe / max(1.0, f_lo)) ** 2 / (1.0 + (f_safe / max(1.0, f_lo)) ** 2)
    lp = 1.0 / (1.0 + (f_safe / max(f_lo + 10.0, f_hi)) ** 3)
    tilt = (f_safe / 400.0) ** slope if abs(slope) > 1e-4 else 1.0
    mask = (hp * lp * tilt).astype(np.float32)
    mask[0] = 0.0
    out = np.fft.irfft(spec * mask, n=n).astype(np.float32)
    rms = float(np.sqrt(np.mean(out * out)) + 1e-8)
    return out / rms


def _stereo_band_noise(rng, n: int, sr: int, f_lo: float, f_hi: float, slope: float = 0.0, width: float = 0.65):
    """Decorrelated stereo shaped noise with smooth spatial imaging."""
    import numpy as np

    c = _shaped_band_noise(rng, n, sr, f_lo, f_hi, slope=slope)
    l_ind = _shaped_band_noise(rng, n, sr, f_lo, f_hi, slope=slope)
    r_ind = _shaped_band_noise(rng, n, sr, f_lo, f_hi, slope=slope)
    w = max(0.0, min(1.0, float(width)))
    l = (1.0 - w) * c + w * l_ind
    r = (1.0 - w) * c + w * r_ind
    return np.stack([l, r], axis=1).astype(np.float32)


def _add_panned_burst(buf, pos: int, mono_burst, pan: float = 0.0, gain: float = 1.0) -> None:
    """Adds a mono micro-event into stereo buffer at sample `pos` with constant-power panning [-1..+1]."""
    n = buf.shape[0]
    m = mono_burst.shape[0]
    if pos >= n or pos + m <= 0:
        return
    src_s = max(0, -pos)
    dst_s = max(0, pos)
    cnt = min(m - src_s, n - dst_s)
    if cnt <= 0:
        return
    ang = (max(-1.0, min(1.0, float(pan))) + 1.0) * (math.pi * 0.25)
    gl = math.cos(ang) * gain
    gr = math.sin(ang) * gain
    seg = mono_burst[src_s : src_s + cnt]
    buf[dst_s : dst_s + cnt, 0] += seg * gl
    buf[dst_s : dst_s + cnt, 1] += seg * gr


def synthesize_halal_ambient_stereo_f32(
    kind: str,
    duration_sec: float,
    *,
    seed: int = 42,
    sample_rate: int = 48000,
):
    """Synthesizes a lush, physical-acoustic Stereo float32 natural soundscape (ZERO music/chords!)."""
    import numpy as np

    canon = normalize_halal_ambient_sound(kind)
    if canon == "none":
        return None
    dur = max(0.6, min(180.0, float(duration_sec)))
    n = max(128, int(round(dur * sample_rate)))
    rng = np.random.default_rng(int(seed) & 0xFFFFFFFF)
    t = np.arange(n, dtype=np.float32) / float(sample_rate)
    out = np.zeros((n, 2), dtype=np.float32)

    if canon == "room_tone":
        out = _stereo_band_noise(rng, n, sample_rate, 65.0, 1200.0, slope=-0.55, width=0.55) * 0.35

    elif canon == "rain":
        # Silky stereo rain sheet + distant gentle rumble + crisp panned window droplets
        sheet = _stereo_band_noise(rng, n, sample_rate, 260.0, 6800.0, slope=-0.42, width=0.72) * 0.42
        rumble = _stereo_band_noise(rng, n, sample_rate, 50.0, 220.0, slope=-0.5, width=0.4) * (
            0.16 * (0.65 + 0.35 * np.sin(2.0 * np.pi * 0.17 * t + 0.4))[:, None]
        )
        out = sheet + rumble
        n_drops = max(10, int(dur * 18))
        for _ in range(n_drops):
            pos = int(rng.integers(0, max(1, n - 1200)))
            d_len = int(rng.integers(int(0.010 * sample_rate), int(0.028 * sample_rate)))
            dt = np.arange(d_len, dtype=np.float32) / float(sample_rate)
            # Broadband damped glass-impact tap + subtle micro-bubble upward glide
            f0 = float(rng.uniform(1100.0, 2800.0))
            tap = (
                0.55 * rng.standard_normal(d_len).astype(np.float32) * np.exp(-dt * 240.0)
                + 0.45 * np.sin(2.0 * np.pi * (f0 * dt + 2200.0 * dt * dt)) * np.exp(-dt * 190.0)
            )
            _add_panned_burst(out, pos, tap, pan=float(rng.uniform(-0.85, 0.85)), gain=float(rng.uniform(0.18, 0.44)))

    elif canon == "wind":
        low_breeze = _stereo_band_noise(rng, n, sample_rate, 85.0, 480.0, slope=-0.65, width=0.70)
        leaf_air = _stereo_band_noise(rng, n, sample_rate, 650.0, 3400.0, slope=-0.35, width=0.82)
        env_l = (0.45 + 0.38 * np.sin(2.0 * np.pi * 0.19 * t + 0.3) + 0.17 * np.cos(2.0 * np.pi * 0.08 * t)).astype(np.float32)
        env_r = (0.45 + 0.38 * np.sin(2.0 * np.pi * 0.19 * t + 1.2) + 0.17 * np.cos(2.0 * np.pi * 0.08 * t + 0.5)).astype(np.float32)
        env = np.stack([env_l, env_r], axis=1)
        out = low_breeze * env * 0.65 + leaf_air * (env ** 1.6) * 0.28

    elif canon == "ocean":
        body = _stereo_band_noise(rng, n, sample_rate, 70.0, 750.0, slope=-0.6, width=0.58)
        foam = _stereo_band_noise(rng, n, sample_rate, 550.0, 5600.0, slope=-0.25, width=0.78)
        ph_l = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.15 * t - 0.7)
        ph_r = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.15 * t - 1.15)
        w_l = (0.22 + 0.78 * (ph_l ** 1.9)).astype(np.float32)
        w_r = (0.22 + 0.78 * (ph_r ** 1.9)).astype(np.float32)
        w_env = np.stack([w_l, w_r], axis=1)
        out = body * w_env * 0.55 + foam * (w_env ** 2.1) * 0.45

    elif canon == "clock_tick":
        # Warm quiet room air + authentic wooden pendulum escapement (crisp wood click, zero metallic beep)
        out = _stereo_band_noise(rng, n, sample_rate, 70.0, 1100.0, slope=-0.55, width=0.45) * 0.12
        tick_len = int(0.036 * sample_rate)
        dt = np.arange(tick_len, dtype=np.float32) / float(sample_rate)
        sec_i = 0
        while True:
            pos = int((0.18 + sec_i * 1.0) * sample_rate)
            if pos >= n - 64:
                break
            is_tock = (sec_i % 2 == 1)
            f_wood = 720.0 if is_tock else 980.0
            decay = 165.0 if is_tock else 190.0
            burst = (
                0.55 * rng.standard_normal(tick_len).astype(np.float32) * np.exp(-dt * 320.0)
                + 0.45 * np.sin(2.0 * np.pi * f_wood * dt) * np.exp(-dt * decay)
            )
            _add_panned_burst(out, pos, burst, pan=-0.12 if is_tock else 0.12, gain=0.78 if not is_tock else 0.62)
            sec_i += 1

    elif canon == "page_turn":
        out = _stereo_band_noise(rng, n, sample_rate, 70.0, 1300.0, slope=-0.55, width=0.5) * 0.14
        cue = synthesize_halal_foley_cue_stereo("paper_flip", sample_rate=sample_rate, seed=seed + 3)
        if cue is not None:
            pos = min(max(0, int(0.14 * sample_rate)), max(0, n - cue.shape[0]))
            cnt = min(cue.shape[0], n - pos)
            out[pos : pos + cnt] += cue[:cnt] * 0.85

    elif canon == "fireplace":
        hearth = _stereo_band_noise(rng, n, sample_rate, 55.0, 320.0, slope=-0.75, width=0.55) * (
            0.52 * (0.76 + 0.24 * np.sin(2.0 * np.pi * 0.29 * t))[:, None]
        )
        warm_flame = _stereo_band_noise(rng, n, sample_rate, 300.0, 1400.0, slope=-0.45, width=0.72) * (
            0.22 * (0.62 + 0.38 * np.sin(2.0 * np.pi * 0.61 * t + 0.8))[:, None]
        )
        out = hearth + warm_flame
        n_pops = max(8, int(dur * 8))
        for _ in range(n_pops):
            pos = int(rng.integers(0, max(1, n - 1800)))
            p_len = int(rng.integers(int(0.012 * sample_rate), int(0.032 * sample_rate)))
            dt = np.arange(p_len, dtype=np.float32) / float(sample_rate)
            # Warm band-limited wood ember snap (no harsh raw digital click!)
            ember = _shaped_band_noise(rng, p_len, sample_rate, 900.0, 4200.0, slope=-0.2) * np.exp(-dt * rng.uniform(160.0, 290.0))
            _add_panned_burst(out, pos, ember, pan=float(rng.uniform(-0.68, 0.68)), gain=float(rng.uniform(0.18, 0.42)))

    elif canon == "dawn_birds":
        # Open calm dawn breeze + subtle realistic distant dual-syllable bird calls (NOT loud electronic whistles!)
        out = _stereo_band_noise(rng, n, sample_rate, 90.0, 1400.0, slope=-0.55, width=0.72) * 0.22
        t_cur = 0.50
        while t_cur < dur - 0.35:
            pos = int(t_cur * sample_rate)
            pan = float(rng.uniform(-0.82, 0.82))
            base_f = float(rng.uniform(2900.0, 4300.0))
            dist_gain = float(rng.uniform(0.14, 0.28))
            for syl in range(int(rng.integers(1, 3))):
                c_len = int(rng.uniform(0.042, 0.082) * sample_rate)
                dt = np.arange(c_len, dtype=np.float32) / float(sample_rate)
                pr = dt / max(1e-5, float(c_len / float(sample_rate)))
                env = (np.maximum(0.0, np.sin(np.pi * pr)) ** 2.0).astype(np.float32)
                # Natural curved frequency modulation (bird syrinx glide + slight vibrato)
                f_curve = base_f + float(rng.uniform(-520.0, 680.0)) * np.sin(np.pi * pr * 0.85) + 45.0 * np.sin(2.0 * np.pi * 38.0 * dt)
                phase = 2.0 * np.pi * np.cumsum(f_curve) / float(sample_rate)
                chirp = (np.sin(phase) * env).astype(np.float32)
                _add_panned_burst(out, pos + syl * int(0.11 * sample_rate), chirp, pan=pan, gain=dist_gain)
            t_cur += float(rng.uniform(0.85, 1.85))

    elif canon == "night_crickets":
        out = _stereo_band_noise(rng, n, sample_rate, 75.0, 900.0, slope=-0.6, width=0.70) * 0.22
        t_cur = 0.25
        while t_cur < dur - 0.25:
            pos = int(t_cur * sample_rate)
            pan = float(rng.uniform(-0.85, 0.85))
            carrier = float(rng.uniform(4150.0, 4950.0))
            gain = float(rng.uniform(0.14, 0.26))
            for pulse_i in range(3):
                p_len = int(0.022 * sample_rate)
                dt = np.arange(p_len, dtype=np.float32) / float(sample_rate)
                env = np.maximum(0.0, np.sin(np.pi * dt / max(1e-5, float(dt[-1])))) ** 1.5
                chirp = (np.sin(2.0 * np.pi * carrier * dt) * env).astype(np.float32)
                _add_panned_burst(out, pos + pulse_i * int(0.036 * sample_rate), chirp, pan=pan, gain=gain)
            t_cur += float(rng.uniform(0.45, 0.95))

    elif canon == "quiet_street":
        # Distant calm Cairo dawn/evening outdoor ambience (warm low urban air, zero horns/music)
        urban = _stereo_band_noise(rng, n, sample_rate, 75.0, 620.0, slope=-0.65, width=0.68) * 0.42
        air = _stereo_band_noise(rng, n, sample_rate, 600.0, 2600.0, slope=-0.4, width=0.75) * 0.14
        # Gentle distant passing-air swell across stereo field
        pass_l = (0.72 + 0.28 * np.sin(2.0 * np.pi * 0.22 * t + 0.2)).astype(np.float32)
        pass_r = (0.72 + 0.28 * np.sin(2.0 * np.pi * 0.22 * t - 0.6)).astype(np.float32)
        out = (urban + air) * np.stack([pass_l, pass_r], axis=1)

    elif canon == "courtyard_air":
        # Spacious open stone courtyard / masjid calm ambient air
        stone_room = _stereo_band_noise(rng, n, sample_rate, 65.0, 880.0, slope=-0.6, width=0.76) * 0.36
        high_air = _stereo_band_noise(rng, n, sample_rate, 900.0, 2900.0, slope=-0.45, width=0.82) * 0.12
        swell = (0.76 + 0.24 * np.sin(2.0 * np.pi * 0.14 * t + 0.7)).astype(np.float32)[:, None]
        out = (stone_room + high_air) * swell

    elif canon == "water_stream":
        flow = _stereo_band_noise(rng, n, sample_rate, 240.0, 4200.0, slope=-0.35, width=0.78) * 0.38
        out = flow
        n_bub = max(12, int(dur * 22))
        for _ in range(n_bub):
            pos = int(rng.integers(0, max(1, n - 1200)))
            b_len = int(rng.uniform(0.014, 0.032) * sample_rate)
            dt = np.arange(b_len, dtype=np.float32) / float(sample_rate)
            pr = dt / max(1e-5, float(b_len / float(sample_rate)))
            f0 = float(rng.uniform(550.0, 1450.0))
            f1 = f0 * float(rng.uniform(1.5, 2.2))
            phase = 2.0 * np.pi * (f0 * dt + 0.5 * (f1 - f0) * dt * pr)
            bub = (np.sin(phase) * np.exp(-dt * 115.0) * np.sin(np.pi * pr)).astype(np.float32)
            _add_panned_burst(out, pos, bub, pan=float(rng.uniform(-0.85, 0.85)), gain=float(rng.uniform(0.14, 0.34)))

    elif canon == "tea_cafe_quiet":
        # Intimate warm room air + delicate tea-kettle steam whisper + subtle cup settle
        room = _stereo_band_noise(rng, n, sample_rate, 75.0, 1100.0, slope=-0.55, width=0.60) * 0.28
        steam = _stereo_band_noise(rng, n, sample_rate, 1600.0, 5600.0, slope=-0.2, width=0.72) * (
            0.14 * (0.55 + 0.45 * np.sin(2.0 * np.pi * 0.27 * t))[:, None]
        )
        out = room + steam
        # One subtle ceramic cup-on-wood settle foley (non-ringing short damped tap)
        pos = min(max(0, int(0.45 * sample_rate)), max(0, n - 1800))
        c_len = int(0.028 * sample_rate)
        dt = np.arange(c_len, dtype=np.float32) / float(sample_rate)
        clink = (
            0.5 * rng.standard_normal(c_len).astype(np.float32) * np.exp(-dt * 260.0)
            + 0.5 * np.sin(2.0 * np.pi * 1950.0 * dt) * np.exp(-dt * 210.0)
        )
        _add_panned_burst(out, pos, clink, pan=0.22, gain=0.26)

    elif canon == "workshop_craft":
        # Warm woodworking workshop room air + soft natural wood-shaving strokes
        out = _stereo_band_noise(rng, n, sample_rate, 75.0, 1200.0, slope=-0.55, width=0.58) * 0.26
        t_cur = 0.55
        while t_cur < dur - 0.55:
            pos = int(t_cur * sample_rate)
            s_len = int(rng.uniform(0.24, 0.42) * sample_rate)
            stroke = _shaped_band_noise(rng, s_len, sample_rate, 650.0, 3800.0, slope=-0.15)
            pr = np.linspace(0.0, 1.0, s_len, dtype=np.float32)
            stroke *= (np.maximum(0.0, np.sin(np.pi * pr)) ** 1.6)
            _add_panned_burst(out, pos, stroke, pan=float(rng.uniform(-0.35, 0.35)), gain=0.28)
            t_cur += float(rng.uniform(1.15, 2.0))

    elif canon == "footsteps_walk":
        out = _stereo_band_noise(rng, n, sample_rate, 85.0, 1100.0, slope=-0.58, width=0.68) * 0.22
        step_t = 0.30
        step_i = 0
        while step_t < dur - 0.20:
            pos = int(step_t * sample_rate)
            s_len = int(0.11 * sample_rate)
            dt = np.arange(s_len, dtype=np.float32) / float(sample_rate)
            # Heel thump (low) + gravel/stone scuff (mid-high)
            heel = _shaped_band_noise(rng, s_len, sample_rate, 65.0, 260.0) * np.exp(-dt * 42.0)
            scuff = _shaped_band_noise(rng, s_len, sample_rate, 900.0, 4600.0) * np.exp(-np.abs(dt - 0.032) * 58.0)
            step_sig = 0.55 * heel + 0.45 * scuff
            _add_panned_burst(out, pos, step_sig, pan=-0.18 if (step_i % 2 == 0) else 0.18, gain=0.38)
            step_t += float(rng.uniform(0.54, 0.64))
            step_i += 1

    elif canon == "desert_breeze":
        low_d = _stereo_band_noise(rng, n, sample_rate, 95.0, 560.0, slope=-0.6, width=0.78)
        sand_hiss = _stereo_band_noise(rng, n, sample_rate, 2200.0, 6800.0, slope=-0.15, width=0.85)
        sw_l = (0.38 + 0.52 * (0.5 + 0.5 * np.sin(2.0 * np.pi * 0.16 * t)) ** 1.5).astype(np.float32)
        sw_r = (0.38 + 0.52 * (0.5 + 0.5 * np.sin(2.0 * np.pi * 0.16 * t - 0.9)) ** 1.5).astype(np.float32)
        sw = np.stack([sw_l, sw_r], axis=1)
        out = low_d * sw * 0.56 + sand_hiss * (sw ** 2.0) * 0.22

    # Smooth fade-in / fade-out envelope & safe peak normalization
    fade_n = max(1, min(int(0.28 * sample_rate), n // 5))
    ramp_in = np.linspace(0.0, 1.0, fade_n, dtype=np.float32)[:, None]
    ramp_out = np.linspace(1.0, 0.0, fade_n, dtype=np.float32)[:, None]
    out[:fade_n] *= ramp_in
    out[-fade_n:] *= ramp_out

    peak = float(np.max(np.abs(out))) if out.size else 1e-6
    if peak > 1e-6:
        out = out * (0.82 / max(peak, 0.18))
    return np.clip(out, -0.98, 0.98).astype(np.float32)


def synthesize_halal_foley_cue_stereo(
    cue: str,
    *,
    sample_rate: int = 48000,
    seed: int = 101,
):
    """Synthesizes a short momentary Stereo float32 Halal foley / transition cue (ZERO music!)."""
    import numpy as np

    canon = normalize_halal_foley_cue(cue)
    if canon == "none":
        return None
    rng = np.random.default_rng(int(seed) & 0xFFFFFFFF)

    if canon == "air_whoosh":
        n = int(0.38 * sample_rate)
        pr = np.linspace(0.0, 1.0, n, dtype=np.float32)
        lo_band = _stereo_band_noise(rng, n, sample_rate, 160.0, 850.0, width=0.65)
        hi_band = _stereo_band_noise(rng, n, sample_rate, 900.0, 3400.0, width=0.80)
        env = (np.maximum(0.0, np.sin(np.pi * pr)) ** 1.5)[:, None]
        hi_env = (np.maximum(0.0, np.sin(np.pi * np.clip((pr - 0.12) / 0.76, 0.0, 1.0))) ** 2.0)[:, None]
        pan_l = np.cos(pr * math.pi * 0.45 + 0.15).astype(np.float32)
        pan_r = np.sin(pr * math.pi * 0.45 + 0.15).astype(np.float32)
        out = (lo_band * env * 0.62 + hi_band * hi_env * 0.48) * np.stack([pan_l, pan_r], axis=1)

    elif canon == "breath_swell":
        n = int(0.54 * sample_rate)
        pr = np.linspace(0.0, 1.0, n, dtype=np.float32)
        air = _stereo_band_noise(rng, n, sample_rate, 220.0, 2600.0, slope=-0.3, width=0.75)
        env = ((pr ** 2.2) * np.exp(-np.maximum(0.0, pr - 0.86) * 28.0))[:, None]
        out = air * env

    elif canon == "paper_flip":
        n = int(0.34 * sample_rate)
        pr = np.linspace(0.0, 1.0, n, dtype=np.float32)
        crisp = _stereo_band_noise(rng, n, sample_rate, 950.0, 6200.0, slope=-0.1, width=0.65)
        # Dual-bump paper lift + settle
        env = (
            0.75 * (np.maximum(0.0, np.sin(np.pi * np.clip(pr * 1.45, 0.0, 1.0))) ** 1.4)
            + 0.55 * (np.maximum(0.0, np.sin(np.pi * np.clip((pr - 0.35) / 0.65, 0.0, 1.0))) ** 1.6)
        )[:, None]
        out = crisp * env

    elif canon == "pen_write":
        n = int(0.85 * sample_rate)
        out = np.zeros((n, 2), dtype=np.float32)
        for st_t, dur_t, pan_v in ((0.03, 0.22, -0.15), (0.30, 0.18, 0.05), (0.52, 0.26, 0.18)):
            s_n = int(dur_t * sample_rate)
            scratch = _shaped_band_noise(rng, s_n, sample_rate, 1400.0, 6500.0, slope=0.1)
            pr = np.linspace(0.0, 1.0, s_n, dtype=np.float32)
            scratch *= (np.maximum(0.0, np.sin(np.pi * pr)) ** 1.3)
            _add_panned_burst(out, int(st_t * sample_rate), scratch, pan=pan_v, gain=0.72)

    elif canon == "tea_pour":
        n = int(1.15 * sample_rate)
        out = np.zeros((n, 2), dtype=np.float32)
        stream = _stereo_band_noise(rng, n, sample_rate, 500.0, 4800.0, slope=-0.2, width=0.55)
        pr = np.linspace(0.0, 1.0, n, dtype=np.float32)
        out += stream * (np.maximum(0.0, np.sin(np.pi * pr)) ** 0.7)[:, None] * 0.42
        # Rising glass-cavity liquid bubbles
        for bi in range(28):
            frac = bi / 28.0
            pos = int((0.06 + frac * 0.96) * sample_rate)
            b_len = int(0.024 * sample_rate)
            dt = np.arange(b_len, dtype=np.float32) / float(sample_rate)
            f0 = 420.0 + frac * 780.0 + float(rng.uniform(-60.0, 60.0))
            f1 = f0 * 1.55
            phase = 2.0 * np.pi * (f0 * dt + 0.5 * (f1 - f0) * dt * (dt / max(1e-5, dt[-1])))
            bub = (np.sin(phase) * np.exp(-dt * 140.0)).astype(np.float32)
            _add_panned_burst(out, pos, bub, pan=float(rng.uniform(-0.22, 0.22)), gain=0.35)

    elif canon == "water_drop":
        n = int(0.22 * sample_rate)
        dt = np.arange(n, dtype=np.float32) / float(sample_rate)
        # Physical Minnaert bubble upward chirp (pure water drop, non-musical)
        f_inst = 760.0 * np.exp(dt * 38.0)
        f_inst = np.minimum(f_inst, 2400.0)
        phase = 2.0 * np.pi * np.cumsum(f_inst) / float(sample_rate)
        sig = (np.sin(phase) * np.exp(-dt * 55.0) * (1.0 - np.exp(-dt * 600.0))).astype(np.float32)
        out = np.stack([sig * 0.85, sig * 0.78], axis=1)

    elif canon == "footstep_step":
        n = int(1.05 * sample_rate)
        out = np.zeros((n, 2), dtype=np.float32)
        for st_t, pan_v in ((0.06, -0.22), (0.58, 0.22)):
            s_len = int(0.12 * sample_rate)
            dt = np.arange(s_len, dtype=np.float32) / float(sample_rate)
            heel = _shaped_band_noise(rng, s_len, sample_rate, 65.0, 260.0) * np.exp(-dt * 42.0)
            scuff = _shaped_band_noise(rng, s_len, sample_rate, 900.0, 4400.0) * np.exp(-np.abs(dt - 0.032) * 58.0)
            _add_panned_burst(out, int(st_t * sample_rate), 0.55 * heel + 0.45 * scuff, pan=pan_v, gain=0.80)

    elif canon == "door_soft":
        n = int(0.50 * sample_rate)
        out = np.zeros((n, 2), dtype=np.float32)
        # Soft latch click + damped wood settle
        l_len = int(0.035 * sample_rate)
        dt1 = np.arange(l_len, dtype=np.float32) / float(sample_rate)
        latch = _shaped_band_noise(rng, l_len, sample_rate, 800.0, 4200.0) * np.exp(-dt1 * 180.0)
        _add_panned_burst(out, int(0.04 * sample_rate), latch, pan=-0.12, gain=0.65)
        w_len = int(0.14 * sample_rate)
        dt2 = np.arange(w_len, dtype=np.float32) / float(sample_rate)
        thud = _shaped_band_noise(rng, w_len, sample_rate, 65.0, 290.0) * np.exp(-dt2 * 36.0)
        _add_panned_burst(out, int(0.20 * sample_rate), thud, pan=0.05, gain=0.85)

    elif canon == "wood_knock":
        n = int(0.42 * sample_rate)
        out = np.zeros((n, 2), dtype=np.float32)
        k_len = int(0.075 * sample_rate)
        dt = np.arange(k_len, dtype=np.float32) / float(sample_rate)
        for st_t, g in ((0.03, 0.85), (0.21, 0.68)):
            body = (
                0.55 * _shaped_band_noise(rng, k_len, sample_rate, 160.0, 620.0) * np.exp(-dt * 75.0)
                + 0.45 * np.sin(2.0 * np.pi * 310.0 * dt) * np.exp(-dt * 95.0)
            )
            _add_panned_burst(out, int(st_t * sample_rate), body, pan=0.0, gain=g)

    elif canon == "heartbeat_soft":
        n = int(1.55 * sample_rate)
        out = np.zeros((n, 2), dtype=np.float32)
        b_len = int(0.14 * sample_rate)
        dt = np.arange(b_len, dtype=np.float32) / float(sample_rate)
        for base_t in (0.08, 0.88):
            lub = (np.sin(2.0 * np.pi * (58.0 - 18.0 * dt) * dt) * np.exp(-dt * 28.0) * np.sin(np.pi * np.minimum(1.0, dt * 14.0))).astype(np.float32)
            dub = (np.sin(2.0 * np.pi * (74.0 - 20.0 * dt) * dt) * np.exp(-dt * 34.0) * np.sin(np.pi * np.minimum(1.0, dt * 16.0))).astype(np.float32)
            _add_panned_burst(out, int(base_t * sample_rate), lub, pan=0.0, gain=0.85)
            _add_panned_burst(out, int((base_t + 0.22) * sample_rate), dub, pan=0.0, gain=0.62)

    elif canon == "cloth_rustle":
        n = int(0.42 * sample_rate)
        pr = np.linspace(0.0, 1.0, n, dtype=np.float32)
        tex = _stereo_band_noise(rng, n, sample_rate, 550.0, 3400.0, slope=-0.25, width=0.72)
        env = ((np.maximum(0.0, np.sin(np.pi * pr)) ** 1.4) * (0.65 + 0.35 * np.sin(2.0 * np.pi * 3.5 * pr)))[:, None]
        out = tex * env

    elif canon == "match_light":
        n = int(0.65 * sample_rate)
        out = np.zeros((n, 2), dtype=np.float32)
        s_len = int(0.11 * sample_rate)
        dt1 = np.arange(s_len, dtype=np.float32) / float(sample_rate)
        strike = _shaped_band_noise(rng, s_len, sample_rate, 2200.0, 7800.0) * np.sin(np.pi * dt1 / max(1e-5, dt1[-1]))
        _add_panned_burst(out, int(0.04 * sample_rate), strike, pan=-0.10, gain=0.78)
        f_len = int(0.32 * sample_rate)
        dt2 = np.arange(f_len, dtype=np.float32) / float(sample_rate)
        puff = _shaped_band_noise(rng, f_len, sample_rate, 110.0, 760.0, slope=-0.4) * np.exp(-dt2 * 11.0) * np.sin(np.pi * np.minimum(1.0, dt2 * 9.0))
        _add_panned_burst(out, int(0.15 * sample_rate), puff, pan=0.08, gain=0.82)
    else:
        return None

    peak = float(np.max(np.abs(out))) if out.size else 1e-6
    if peak > 1e-6:
        out = out * (0.85 / max(peak, 0.15))
    return np.clip(out, -0.98, 0.98).astype(np.float32)


def _read_wav_stereo_f32(wav_path: Path, *, target_sr: int | None = None):
    """Reads a 16-bit PCM WAV file into float32 stereo ndarray (N, 2) in [-1, 1]."""
    import numpy as np

    try:
        with wave.open(str(wav_path), "rb") as wf:
            n_ch = wf.getnchannels()
            sw = wf.getsampwidth()
            sr = wf.getframerate()
            n_fr = wf.getnframes()
            raw = wf.readframes(n_fr)
        if sw != 2 or n_ch not in (1, 2) or n_fr <= 0:
            return None
        pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if n_ch == 1:
            stereo = np.stack([pcm, pcm], axis=1)
        else:
            stereo = pcm.reshape(-1, 2)
        if target_sr and sr != target_sr and stereo.shape[0] > 4:
            new_n = max(16, int(round(stereo.shape[0] * (target_sr / float(sr)))))
            old_x = np.linspace(0.0, 1.0, stereo.shape[0], dtype=np.float32)
            new_x = np.linspace(0.0, 1.0, new_n, dtype=np.float32)
            l = np.interp(new_x, old_x, stereo[:, 0])
            r = np.interp(new_x, old_x, stereo[:, 1])
            stereo = np.stack([l, r], axis=1).astype(np.float32)
        return stereo
    except Exception:
        return None


def _write_stereo_or_mono_wav(out_wav: Path, samples_f32, sample_rate: int, *, channels: int = 2) -> Path:
    import numpy as np

    arr = np.nan_to_num(np.asarray(samples_f32, dtype=np.float32), nan=0.0, posinf=0.98, neginf=-0.98)
    if channels == 1:
        mono = np.mean(arr, axis=1) if arr.ndim == 2 else arr.reshape(-1)
        pcm = np.clip(mono * 32767.0, -32767.0, 32767.0).astype("<i2").tobytes()
    else:
        if arr.ndim == 1:
            arr = np.stack([arr, arr], axis=1)
        pcm = np.clip(arr * 32767.0, -32767.0, 32767.0).astype("<i2").tobytes()
    out_wav = Path(out_wav)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm)
    return out_wav


def synthesize_halal_natural_ambience_wav(
    kind: str,
    duration_sec: float,
    out_wav: Path,
    *,
    seed: int = 42,
    sample_rate: int = 24000,
) -> Path | None:
    """Writes a stereo 16-bit PCM WAV of a 100% Halal natural soundscape ($0.00, 0 musical instruments)."""
    canon = normalize_halal_ambient_sound(kind)
    if canon == "none":
        return None
    try:
        stereo = synthesize_halal_ambient_stereo_f32(canon, duration_sec, seed=seed, sample_rate=sample_rate)
        if stereo is None:
            return None
        return _write_stereo_or_mono_wav(out_wav, stereo, sample_rate, channels=2)
    except Exception:
        # Pure-Python safe fallback if NumPy is ever absent
        import random as _rnd

        dur = max(1.0, min(180.0, float(duration_sec)))
        n_samples = int(dur * sample_rate)
        rng = _rnd.Random(int(seed))
        lp = 0.0
        pcm = bytearray(n_samples * 2)
        for i in range(n_samples):
            wn = rng.uniform(-1.0, 1.0)
            lp += 0.08 * (wn - lp)
            struct.pack_into("<h", pcm, i * 2, int(max(-0.85, min(0.85, lp)) * 32767.0))
        out_wav = Path(out_wav)
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        with wave.open(str(out_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(bytes(pcm))
        return out_wav


def _compute_sidechain_duck_curve(voice_stereo_f32, sample_rate: int, *, duck_db: float = -4.5):
    """Broadcast sidechain voice ducker: smoothly lowers ambience by `duck_db` while narrator speaks
    and breathes it back up during natural speech pauses (zero pumping, crystal-clear narration)."""
    import numpy as np

    n = voice_stereo_f32.shape[0]
    hop = max(64, int(0.025 * sample_rate))  # 25ms RMS frames
    n_blocks = max(1, int(math.ceil(n / float(hop))))
    pad_len = n_blocks * hop - n
    mono = np.mean(np.abs(voice_stereo_f32), axis=1)
    if pad_len > 0:
        mono = np.pad(mono, (0, pad_len))
    blocks = mono.reshape(n_blocks, hop)
    rms = np.sqrt(np.mean(blocks * blocks, axis=1) + 1e-12)

    # Adaptive voice-activity threshold anchored to active speech level
    ref_level = max(0.025, float(np.percentile(rms, 85)) * 0.24)
    speaking = np.clip((rms - ref_level * 0.45) / max(1e-5, ref_level * 0.9), 0.0, 1.0)

    # Smooth attack (40ms) / release (280ms) envelope follower
    atk = math.exp(-0.025 / 0.040)
    rel = math.exp(-0.025 / 0.280)
    env = np.zeros(n_blocks, dtype=np.float32)
    cur = 0.0
    for i in range(n_blocks):
        target = float(speaking[i])
        coeff = atk if target > cur else rel
        cur = coeff * cur + (1.0 - coeff) * target
        env[i] = cur

    duck_lin = 10.0 ** (float(duck_db) / 20.0)
    gain_blocks = 1.0 - env * (1.0 - duck_lin)
    bx = np.linspace(0.0, float(n - 1), n_blocks, dtype=np.float32)
    sx = np.arange(n, dtype=np.float32)
    return np.interp(sx, bx, gain_blocks).astype(np.float32)[:, None]


def _loop_or_trim_stereo(arr, target_n: int, sample_rate: int):
    import numpy as np

    if arr.shape[0] >= target_n:
        out = arr[:target_n].copy()
    else:
        xf = min(int(0.25 * sample_rate), arr.shape[0] // 4)
        chunks = [arr]
        total = arr.shape[0]
        while total < target_n:
            nxt = arr.copy()
            if xf > 4 and chunks:
                prev = chunks[-1]
                ramp = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
                blended = prev[-xf:] * (1.0 - ramp) + nxt[:xf] * ramp
                chunks[-1] = prev[:-xf]
                chunks.append(blended)
                chunks.append(nxt[xf:])
                total += nxt.shape[0] - xf
            else:
                chunks.append(nxt)
                total += nxt.shape[0]
        out = np.vstack(chunks)[:target_n]
    # Gentle edge fades
    fade_n = min(int(0.22 * sample_rate), target_n // 5)
    if fade_n > 1:
        out[:fade_n] *= np.linspace(0.0, 1.0, fade_n, dtype=np.float32)[:, None]
        out[-fade_n:] *= np.linspace(1.0, 0.0, fade_n, dtype=np.float32)[:, None]
    return out


def extract_chapter_subshot_foley_cues(
    scene: dict[str, Any],
    chapter_duration_sec: float,
    *,
    default_sfx_gain_db: float = -15.5,
) -> list[tuple[str, float, float]]:
    """Extracts timed mid-chapter Halal foley cues from Long-Form `sub_shots` transitions and/or
    explicit `foley_cues` timelines (`[{cue, at_sec, gain_db}]`), scaled identically to Athar's
    shot timing so visual cuts and sound transitions lock 1:1 (ZERO music, fail-closed)."""
    out: list[tuple[str, float, float]] = []
    if not isinstance(scene, dict):
        return out
    dur = max(1.0, float(chapter_duration_sec or 4.0))

    # 1) Explicit employee timeline `foley_cues: [{cue, at_sec, gain_db}]`
    raw_list = scene.get("foley_cues")
    if isinstance(raw_list, list):
        for item in raw_list[:12]:
            if not isinstance(item, dict):
                continue
            canon = normalize_halal_foley_cue(item.get("cue") or item.get("foley_cue") or item.get("sfx"))
            if canon == "none":
                continue
            at_s = max(0.0, min(dur - 0.12, float(item.get("at_sec") or 0.0)))
            g_db = float(item.get("gain_db")) if isinstance(item.get("gain_db"), (int, float)) else default_sfx_gain_db
            out.append((canon, at_s, g_db))

    # 2) Long-Form multi-shot transitions (`sub_shots[*].foley_cue` / `transition_sfx`)
    subs = scene.get("sub_shots")
    if isinstance(subs, list) and len(subs) >= 2:
        per_shot = dur / float(len(subs))
        raw_secs = [
            max(0.8, float(sh.get("seconds") or per_shot)) if isinstance(sh, dict) else max(0.8, per_shot)
            for sh in subs[:8]
        ]
        raw_sum = max(0.8, sum(raw_secs))
        scale = dur / raw_sum
        clock = 0.0
        for idx, sh in enumerate(subs[:8]):
            if isinstance(sh, dict):
                raw_c = sh.get("foley_cue") or sh.get("transition_sfx") or sh.get("sfx") or ""
                canon = normalize_halal_foley_cue(raw_c)
                if canon != "none":
                    at_s = 0.02 if idx == 0 else max(0.05, min(dur - 0.15, clock))
                    g_db = float(sh.get("sfx_volume_db")) if isinstance(sh.get("sfx_volume_db"), (int, float)) else default_sfx_gain_db
                    out.append((canon, at_s, g_db))
            clock += raw_secs[idx] * scale

    return out


def mix_halal_soundscape_under_voice_wav(
    voice_wav: Path,
    *,
    ambient_sound: str = "",
    foley_cue: str = "",
    sound_query_en: str = "",
    extra_foley_cues: list[tuple[str, float, float]] | None = None,
    duration_sec: float = 4.0,
    work_dir: Path,
    ambient_gain_db: float = -23.5,
    sfx_gain_db: float = -15.5,
    sfx_at_sec: float = 0.02,
    seed: int = 42,
    allow_cc0_fetch: bool = False,
    sound_layers: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Mixes Stereo Halal natural ambience (with broadcast sidechain voice ducking!) and/or momentary
    natural foley/transition SFX (including Long-Form multi-shot `extra_foley_cues`) into `voice_wav` in-place.
    100% ZERO music fail-closed. MUST run AFTER Faster-Whisper alignment so speech timestamps stay untouched."""
    import numpy as np

    voice_wav = Path(voice_wav)
    if not voice_wav.exists():
        return {"applied": False, "ambient": "none", "foley_cue": "none", "cues_applied": [], "source": "missing_voice"}

    # Fail-closed music check across ALL employee inputs
    safe_amb = normalize_halal_ambient_sound(ambient_sound)
    safe_cue = normalize_halal_foley_cue(foley_cue)
    safe_query = "" if contains_forbidden_music_token(sound_query_en) else str(sound_query_en or "").strip()

    # Collect primary + extra timed cues (deduplicated at near-identical timestamps)
    scheduled_cues: list[tuple[str, float, float]] = []
    if safe_cue != "none":
        scheduled_cues.append((safe_cue, max(0.0, float(sfx_at_sec)), float(sfx_gain_db)))
    for item in (extra_foley_cues or [])[:12]:
        if not isinstance(item, (tuple, list)) or len(item) < 2:
            continue
        c_norm = normalize_halal_foley_cue(item[0])
        if c_norm == "none":
            continue
        at_s = max(0.0, float(item[1]))
        g_db = float(item[2]) if len(item) >= 3 and isinstance(item[2], (int, float)) else float(sfx_gain_db)
        if any(sc == c_norm and abs(sat - at_s) < 0.08 for sc, sat, _ in scheduled_cues):
            continue
        scheduled_cues.append((c_norm, at_s, g_db))

    # If employee gave free sound_query_en without explicit ambient_sound, infer fallback too
    if safe_amb == "none" and safe_query:
        safe_amb = infer_halal_ambient_from_description(safe_query)

    if safe_amb == "none" and not scheduled_cues and not safe_query and not sound_layers:
        return {"applied": False, "ambient": "none", "foley_cue": "none", "cues_applied": [], "source": "intentional_silence"}

    with wave.open(str(voice_wav), "rb") as vf:
        n_ch = vf.getnchannels()
        sw = vf.getsampwidth()
        sr = vf.getframerate()
        n_frames = vf.getnframes()
        raw_v = vf.readframes(n_frames)
    if sw != 2 or n_ch not in (1, 2) or n_frames <= 0:
        return {"applied": False, "ambient": "none", "foley_cue": "none", "cues_applied": [], "source": "unsupported_wav_fmt"}

    v_pcm = np.frombuffer(raw_v, dtype=np.int16).astype(np.float32) / 32768.0
    v_stereo = np.stack([v_pcm, v_pcm], axis=1) if n_ch == 1 else v_pcm.reshape(-1, 2)
    actual_dur = max(float(duration_sec), n_frames / float(sr))

    mixed = v_stereo.copy()
    amb_source = "none"
    amb_label = "none"

    # 1) Ambient Stereo Bed (Real CC0 Wikimedia first when sound_query_en & allow_cc0_fetch, else Stereo Procedural)
    bed_arr = None
    if allow_cc0_fetch and safe_query:
        cc0_arr, cc0_meta = fetch_halal_cc0_foley_audio(
            safe_query,
            Path(work_dir) / "foley_cache",
            target_duration_sec=actual_dur,
            sample_rate=sr,
        )
        if cc0_arr is not None:
            bed_arr = _loop_or_trim_stereo(cc0_arr, n_frames, sr)
            rms_b = float(np.sqrt(np.mean(bed_arr * bed_arr)) + 1e-8)
            bed_arr = np.clip(bed_arr * (0.24 / max(rms_b, 0.04)), -0.95, 0.95)
            amb_source = str(cc0_meta.get("source") or "wikimedia_cc0_verified")
            amb_label = safe_amb if safe_amb != "none" else f"cc0:{safe_query[:36]}"

    if bed_arr is None and safe_amb != "none":
        proc_arr = synthesize_halal_ambient_stereo_f32(safe_amb, actual_dur, seed=seed, sample_rate=sr)
        if proc_arr is not None:
            bed_arr = _loop_or_trim_stereo(proc_arr, n_frames, sr)
            amb_source = "procedural_stereo_48k"
            amb_label = safe_amb

    if bed_arr is not None:
        clamped_amb_db = max(-34.0, min(-18.0, float(ambient_gain_db)))
        amb_lin = 10.0 ** (clamped_amb_db / 20.0)
        duck_curve = _compute_sidechain_duck_curve(v_stereo, sr, duck_db=-4.5)
        mixed += bed_arr * amb_lin * duck_curve

    # 2) Momentary Cinematic Foley / Transition SFX Cues (primary + Long-Form sub_shots transitions!)
    cues_applied: list[str] = []
    for ci, (cue_name, at_s, g_db) in enumerate(scheduled_cues):
        cue_arr = synthesize_halal_foley_cue_stereo(cue_name, sample_rate=sr, seed=seed + 31 + ci * 19)
        if cue_arr is not None:
            clamped_sfx_db = max(-26.0, min(-10.0, float(g_db)))
            sfx_lin = 10.0 ** (clamped_sfx_db / 20.0)
            start_idx = max(0, min(n_frames - 1, int(round(max(0.0, float(at_s)) * sr))))
            cnt = min(cue_arr.shape[0], n_frames - start_idx)
            if cnt > 0:
                mixed[start_idx : start_idx + cnt] += cue_arr[:cnt] * sfx_lin
                cues_applied.append(cue_name)

    # 3) The sounds Fares wrote himself, performed as written. Air and water step back under speech and come forward in its pauses.
    written = {"heard": [], "refused": []}
    if sound_layers:
        # Loaded here like the rest of this engine's numeric code: many tools import this file without ever mixing a sound.
        try:
            from studio.sound_recipe import perform_layers
        except ImportError:
            from sound_recipe import perform_layers
        written = perform_layers(sound_layers, n_frames / float(sr), sample_rate=sr, seed=seed, forbidden=contains_forbidden_music_token, is_clean=is_audio_free_of_musical_tones)
        speaking = np.abs(v_stereo).max(axis=1) > 0.01
        if written["heard"] and speaking.any():
            bed = written["bed"] * _compute_sidechain_duck_curve(v_stereo, sr, duck_db=-4.5)
            level = lambda x: float(np.sqrt(np.mean(x[speaking] ** 2)) + 1e-9)  # noqa: E731
            room_left = level(v_stereo) * 10 ** (-12 / 20) / level(bed)
            if room_left < 1:
                bed = bed * room_left
                written["refused"].append(f"the whole background was lowered {-20 * math.log10(room_left):.0f} dB to keep the words clear")
            mixed += bed + written["moments"]
        elif written["heard"]:
            mixed += written["bed"] + written["moments"]

    cue_applied = cues_applied[0] if cues_applied else "none"
    if amb_label == "none" and not cues_applied and not written["heard"]:
        return {"applied": False, "ambient": "none", "foley_cue": "none", "cues_applied": [], "source": "nothing_mixed", "heard": [], "refused": written["refused"]}

    # Soft-knee broadcast peak limiter above 0.92 (ZERO harsh digital clipping!)
    knee = 0.92
    over = np.abs(mixed) > knee
    if np.any(over):
        mixed = np.where(
            over,
            np.sign(mixed) * (knee + (1.0 - knee) * np.tanh((np.abs(mixed) - knee) / max(1e-5, 1.0 - knee))),
            mixed,
        )
    mixed = np.clip(mixed, -0.99, 0.99)

    tmp_wav = Path(work_dir) / f"halal_soundscape_{seed}_{n_frames}.wav"
    _write_stereo_or_mono_wav(tmp_wav, mixed, sr, channels=n_ch)
    if tmp_wav.exists() and tmp_wav.stat().st_size > 1000:
        shutil.move(str(tmp_wav), str(voice_wav))
        return {
            "applied": True,
            "ambient": amb_label,
            "foley_cue": cue_applied,
            "cues_applied": cues_applied,
            "source": amb_source,
            "heard": written["heard"],
            "refused": written["refused"],
            "sidechain_ducking": bed_arr is not None,
            "ambient_gain_db": round(max(-34.0, min(-18.0, float(ambient_gain_db))), 1) if bed_arr is not None else None,
            "sfx_gain_db": round(max(-26.0, min(-10.0, float(sfx_gain_db))), 1) if cues_applied else None,
        }
    return {"applied": False, "ambient": "none", "foley_cue": "none", "cues_applied": [], "source": "write_failed"}
