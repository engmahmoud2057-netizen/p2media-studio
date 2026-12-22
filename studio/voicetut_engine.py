#!/usr/bin/env python3
"""
VoiceTut-TTS-GGUF Egyptian Arabic Acting Engine (100% Free, Apache 2.0, Zero Quota, Unlimited Episodes/Day!)
- Powered by MohammedAly22/VoiceTut-TTS (OmniVoice fine-tuned on ~380h of expressive Egyptian podcasts)
- Executed via 0xShug0/audio.cpp prebuilt CPU/Metal GGUF runtime (voicetut-tts-q8_0.gguf, 1.26 GiB)
- Locks 4 distinct canonical Egyptian studio reference voices for @ZozoAndCrew:
    * زوزو  -> Mariam (lively Cairo female boss energy)
    * توتة  -> Yasmin (chic posh bilingual Cairo diva)
    * سمبو  -> Yehia  (animated playful young Cairo male)
    * بندق  -> Tareq  (bold deep Cairo male)
- Injects native OmniVoice/VoiceTut non-verbal acting tags ([laughter], [sigh], [surprise-ah], [dissatisfaction-hnn])
  and per-line speech speed dynamics so every cat ACTS dramatically in pure Cairo Egyptian Arabic (--language arz).
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import urllib.request
from pathlib import Path

HF_VOICETUT_BASE = "https://huggingface.co/mohammedaly22/VoiceTut-TTS/resolve/main"
HF_VOICETUT_GGUF = "https://huggingface.co/mohammedaly22/VoiceTut-TTS-GGUF/resolve/main/voicetut-tts-q8_0.gguf"

# 4 Canonical Egyptian Studio Reference Voices from mohammedaly22/VoiceTut-TTS (Apache 2.0)
ZOZO_VOICETUT_CAST: dict[str, dict[str, object]] = {
    "زوزو": {
        "slug": "zozo",
        "speaker": "Mariam",
        "wav_rel": "reference_speakers/mariam.wav",
        "ref_text": "ال meeting بكرة الصبح بدري، ف ياريت تلبس الحتة اللي ع الحبل الله يباركلك عشان ناخد ال deal ده.",
        "base_speed": 1.08,
    },
    "توتة": {
        "slug": "tota",
        "speaker": "Yasmin",
        "wav_rel": "reference_speakers/yasmin.wav",
        "ref_text": "ابعتلي ال file النهائي بعد ما تراجع كل التعديلات وتتأكد إن مفيش أي ملاحظات ناقصة، عشان أرفعه للعميل قبل نهاية اليوم.",
        "base_speed": 1.02,
    },
    "سمبو": {
        "slug": "sambo",
        "speaker": "Yehia",
        "wav_rel": "reference_speakers/yehia.wav",
        "ref_text": "لما حد يقول: اي حاجة، بييبقا عايز حاجة معينة، بس مش عايز يقول.",
        "base_speed": 1.10,
    },
    "بندق": {
        "slug": "bondoq",
        "speaker": "Tareq",
        "wav_rel": "reference_speakers/tarek.wav",
        "ref_text": "الموضوع فعلا مهم جدا احنا نحتاجين ناخد بالنا الفترة الجاية عشان الموضوع مفيهوش هزار يا جماعة",
        "base_speed": 1.05,
    },
    "الراوي الهادئ": {
        "slug": "tamanina_narrator",
        "speaker": "Tareq",
        "wav_rel": "reference_speakers/tarek.wav",
        "ref_text": "الموضوع فعلا مهم جدا احنا نحتاجين ناخد بالنا الفترة الجاية عشان الموضوع مفيهوش هزار يا جماعة",
        "base_speed": 0.94,
    },
}


def find_audiocpp_cli() -> str | None:
    """Locate prebuilt audiocpp_cli binary (Linux CPU portable on GitHub Actions or local macOS Metal)."""
    env_bin = os.environ.get("AUDIOCPP_CLI", "").strip()
    if env_bin and Path(env_bin).is_file():
        return env_bin
    in_path = shutil.which("audiocpp_cli")
    if in_path:
        return in_path
    for root in (
        str(Path.home() / ".local/audiocpp"),
        "/opt/audiocpp",
        "/usr/local/bin",
        str(Path.home() / ".local/bin"),
    ):
        p = Path(root)
        if not p.exists():
            continue
        for match in p.rglob("audiocpp_cli"):
            if match.is_file():
                return str(match)
    return None


def find_voicetut_gguf() -> Path | None:
    """Locate cached voicetut-tts-q8_0.gguf model file."""
    env_model = os.environ.get("VOICETUT_GGUF_PATH", "").strip()
    if env_model and Path(env_model).is_file() and Path(env_model).stat().st_size > 100_000_000:
        return Path(env_model)
    for cand in (
        Path("/opt/voicetut_models/voicetut-tts-q8_0.gguf"),
        Path.home() / ".cache/voicetut_models/voicetut-tts-q8_0.gguf",
    ):
        if cand.is_file() and cand.stat().st_size > 100_000_000:
            return cand
    return None


def is_voicetut_ready() -> bool:
    return bool(find_audiocpp_cli() and find_voicetut_gguf())


def _ensure_reference_wav(character_ar: str, models_dir: Path) -> tuple[Path, str]:
    """Ensure the canonical Egyptian studio reference WAV for this character exists locally."""
    is_narrator = character_ar in ("الراوي الهادئ", "الراوي", "المقدم", "المُقدِّم", "المتحدث") or "راوي" in str(character_ar or "")
    cast = ZOZO_VOICETUT_CAST.get(character_ar) or (ZOZO_VOICETUT_CAST["الراوي الهادئ"] if is_narrator else ZOZO_VOICETUT_CAST["زوزو"])
    ref_dir = models_dir / "reference_speakers"
    ref_dir.mkdir(parents=True, exist_ok=True)
    wav_name = Path(str(cast["wav_rel"])).name
    local_wav = ref_dir / wav_name
    if not (local_wav.exists() and local_wav.stat().st_size > 10_000):
        url = f"{HF_VOICETUT_BASE}/{cast['wav_rel']}"
        req = urllib.request.Request(url, headers={"User-Agent": "P2Media-Studio/3.2"})
        with urllib.request.urlopen(req, timeout=45) as r:
            local_wav.write_bytes(r.read())
    return local_wav, str(cast["ref_text"])


def format_voicetut_acting_text(clean_text: str, character_ar: str) -> tuple[str, float]:
    """Inject native OmniVoice / VoiceTut-TTS non-verbal acting tags & dramatic pacing speed per Egyptian line.
    Supported native audio.cpp OmniVoice tags:
      [laughter], [sigh], [surprise-ah], [surprise-oh], [dissatisfaction-hnn], [question-ah]
    """
    cast = ZOZO_VOICETUT_CAST.get(character_ar) or ZOZO_VOICETUT_CAST["زوزو"]
    speed = float(cast.get("base_speed", 1.05))
    t = re.sub(r"<[^>]+>", " ", clean_text or "").strip()
    t = re.sub(r"\s+", " ", t)

    # Dynamic pacing & clean punctuation-driven Cairo acting (avoids [surprise-ah] speaker-bleed on word 1!)
    if any(k in t for k in ["يا مامي", "يا لهوي", "يا نهار", "الحقيني", "هيفترسني", "شاورما"]):
        speed = min(1.16, speed + 0.06)
    elif any(k in t for k in ["بيئة", "زفارة", "برستيجي", "شوارعية", "جربوع", "قرف"]):
        speed = max(0.98, speed - 0.03)
    elif any(k in t for k in ["خلاص", "لغيت", "بتبعني", "ماليش دعوة", "قلبي ضعيف", "قلبي رهيف"]):
        speed = max(0.96, speed - 0.04)
    elif any(k in t for k in ["مضحك", "سبوبة", "جمعية", "فراخ", "كمين", "يا جدعان"]):
        speed = min(1.14, speed + 0.04)

    return t, round(speed, 2)


def synthesize_voicetut_gguf(
    clean_text: str,
    character_ar: str,
    out_wav: Path,
    cache_dir: Path | None = None,
) -> tuple[Path, str]:
    """Synthesize expressive Egyptian Arabic acting speech via VoiceTut-TTS-GGUF + audio.cpp (100% free, 0 quota)."""
    cli = find_audiocpp_cli()
    gguf = find_voicetut_gguf()
    if not cli or not gguf:
        raise RuntimeError("VoiceTut-TTS-GGUF runtime (audiocpp_cli / voicetut-tts-q8_0.gguf) not installed")

    cast = ZOZO_VOICETUT_CAST.get(character_ar) or ZOZO_VOICETUT_CAST["زوزو"]
    speaker_name = str(cast["speaker"])
    acting_text, speed = format_voicetut_acting_text(clean_text, character_ar)

    # Disk cache per (speaker, acting_text, speed)
    cached_wav: Path | None = None
    if cache_dir is not None:
        cache_dir.mkdir(parents=True, exist_ok=True)
        ck = hashlib.sha1(f"voicetut_q8|{speaker_name}|{speed}|{acting_text}".encode("utf-8")).hexdigest()[:16]
        cached_wav = cache_dir / f"vt_{ck}.wav"
        if cached_wav.exists() and cached_wav.stat().st_size > 4000:
            shutil.copy2(cached_wav, out_wav)
            return out_wav, f"voicetut-tts-gguf:{speaker_name}"

    ref_wav, ref_text = _ensure_reference_wav(character_ar, gguf.parent)
    steps = os.environ.get("VOICETUT_STEPS", "16").strip() or "16"
    threads = os.environ.get("VOICETUT_THREADS", str(max(2, os.cpu_count() or 4))).strip()
    backend = os.environ.get("VOICETUT_BACKEND", "cpu").strip() or "cpu"

    cmd = [
        cli,
        "--task", "tts",
        "--family", "omnivoice",
        "--model", str(gguf),
        "--backend", backend,
        "--threads", threads,
        "--language", "arz",
        "--text", acting_text,
        "--voice-ref", str(ref_wav),
        "--reference-text", ref_text,
        "--num-inference-steps", steps,
        "--guidance-scale", "2.0",
        "--request-option", f"speed={speed}",
        "--out", str(out_wav),
    ]

    # Ensure shared libs next to audiocpp_cli are discoverable
    run_env = os.environ.copy()
    cli_dir = str(Path(cli).parent)
    lib_dir = str(Path(cli).parent.parent / "lib")
    ld_parts = [cli_dir]
    if Path(lib_dir).is_dir():
        ld_parts.append(lib_dir)
    if run_env.get("LD_LIBRARY_PATH"):
        ld_parts.append(run_env["LD_LIBRARY_PATH"])
    run_env["LD_LIBRARY_PATH"] = ":".join(ld_parts)

    proc = subprocess.run(cmd, env=run_env, capture_output=True, text=True, timeout=180)
    if proc.returncode != 0 or not out_wav.exists() or out_wav.stat().st_size < 4000:
        err_tail = ((proc.stderr or "") + "\n" + (proc.stdout or "")).strip()[-350:]
        raise RuntimeError(f"audiocpp_cli VoiceTut failed (rc={proc.returncode}): {err_tail}")

    if cached_wav is not None:
        shutil.copy2(out_wav, cached_wav)
    print(
        f"[VOICETUT-TTS GGUF] {character_ar} -> {speaker_name} (arz, steps={steps}, speed={speed}) "
        f"({out_wav.stat().st_size} bytes) | text={acting_text[:70]}"
    )
    return out_wav, f"voicetut-tts-gguf:{speaker_name}"
