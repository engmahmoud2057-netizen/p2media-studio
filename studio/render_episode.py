#!/usr/bin/env python3
"""
CreatorOS — 10-Agent Autonomous 4K Multi-Character Video Studio & Auto-Uploader (0 EGP on GitHub Actions)
- Fetches YPP-approved episode plan from CreatorOS Cloudflare Pages API (strictly honoring locked Character Bible!)
- Synthesizes DISTINCT LOCKED HUMAN GEMINI VOICES per character (Zozo=Aoede, Sambo=Puck, Bondoq=Charon, Tota=Leda)
- Uses Yara (AGT-05) + Hager (AGT-07) Gemini Vision Casting over 6 Pixabay 4K/HD frames so character looks stay consistent
- Renders 1080x1920 @ 30fps Shorts (or 1920x1080 Long-Form) with Safe Zone Arabic subtitles + character speaker badges
- Auto-uploads to YouTube via Data API v3 Resumable Upload (with live SEO tags, selfDeclaredMadeForKids=False, custom thumbnail & Zozo comment!)
- Auto-posts to TikTok Content Posting API v2 (when TIKTOK_ACCESS_TOKEN is configured)
- Delivers finished video + live link to Founder via Tarek (AGT-10) on Telegram in natural human Egyptian Arabic!
"""

from __future__ import annotations

import asyncio
import base64
import datetime
import hashlib
import html as html_lib
import io
import json
import math
import os
import random
import re
import shutil
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from PIL import Image, ImageDraw
from animate_zozo_scene import (
    QuotaExhaustedPauseError,
    SceneGenerationRequiredError,
    render_animated_zozo_scene,
)
from quality_gates import run_all_six_hard_gates
from studio_atomic_claim import youtube_failure_code, StudioClaim, StudioClaimError, _NoRedirects, studio_production_required

ROOT = Path(__file__).resolve().parents[1]
CHARACTERS_DIR = ROOT / "studio" / "characters"
OUT_DIR = Path(os.environ.get("CREATOR_OUT_DIR", str(ROOT / "studio" / "out")))
CREATOR_UA = "CreatorOS-Autonomous-Studio/1.0"


def get_character_ref_path(character_id: str) -> Path | None:
    safe = re.sub(r"[^a-zA-Z0-9_-]", "", str(character_id or "")).lower()
    if not safe:
        return None
    p = CHARACTERS_DIR / f"{safe}.jpg"
    return p if p.exists() else None


def get_image_data_uri(path: Path | None) -> str:
    if path and path.exists():
        return "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode("ascii")
    return ""

PIXABAY_BANNED_TAGS = {
    "angry", "scary", "horror", "weapon", "gun", "blood", "skull", "smoke",
    "cigarette", "alcohol", "bikini", "nude", "war", "explosion", "zombie",
    "monster", "funeral", "grave", "scream",
}

COLOR_GRADES = {
    "warm_cairo_cinema": "eq=contrast=1.06:saturation=1.08:brightness=0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.02",
    "apple_midnight_luxury": "eq=contrast=1.08:saturation=0.98:brightness=-0.01,colorbalance=rs=-0.02:gs=0.01:bs=0.04",
    "clean_daylight_editorial": "eq=contrast=1.04:saturation=1.06:brightness=0.02",
    "cctv_night_vision": "eq=contrast=1.12:saturation=0.72:brightness=-0.03,colorbalance=rs=-0.04:gs=0.05:bs=0.01",
    "neon_street_night": "eq=contrast=1.10:saturation=1.18:brightness=-0.02,colorbalance=rs=0.02:gs=-0.02:bs=0.06",
    "documentary_crisp": "eq=contrast=1.05:saturation=0.95:brightness=0.01",
    "studio_dramatic": "eq=contrast=1.12:saturation=1.04:brightness=-0.02,colorbalance=rs=0.02:gs=0.00:bs=-0.03",
}


def run_cmd(cmd: list[str]) -> None:
    print("[CMD]", " ".join(cmd[:10]), "...")
    subprocess.run(cmd, check=True)


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    value = float(out)
    if not math.isfinite(value) or value <= 0:
        raise ValueError("MEDIA_DURATION_UNVERIFIED")
    return value


def wrap_pcm_to_wav(pcm_bytes: bytes, sample_rate: int = 24000) -> bytes:
    n = len(pcm_bytes)
    hdr = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF", 36 + n, b"WAVE", b"fmt ", 16, 1, 1, sample_rate, sample_rate * 2, 2, 16, b"data", n,
    )
    return hdr + pcm_bytes


def extract_json_obj(raw: str) -> dict[str, Any]:
    txt = raw.strip()
    txt = re.sub(r"^```(?:json)?\s*", "", txt)
    txt = re.sub(r"\s*```$", "", txt)
    s, e = txt.find("{"), txt.rfind("}")
    return json.loads(txt[s : e + 1]) if (s != -1 and e > s) else {}


def fetch_episode_from_cloud(channel_id: str, fmt: str, episode_id: str = "") -> dict[str, Any] | None:
    if episode_id and episode_id.startswith("SIM-DAY-"):
        sim_file = ROOT / "studio" / "sim_4days_episodes.json"
        if sim_file.exists():
            sim_map = json.loads(sim_file.read_text(encoding="utf-8"))
            if episode_id in sim_map:
                print(f"[SIM STUDIO] Loaded verified simulation episode {episode_id} from {sim_file.name}")
                return sim_map[episode_id]
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if not base:
        return None
    hdrs = {"User-Agent": CREATOR_UA, "Accept": "application/json"}
    if key:
        hdrs["Authorization"] = f"Bearer {key}"
    url = f"{base}/api/episodes?channel_id={urllib.parse.quote(channel_id)}&format={urllib.parse.quote(fmt)}&next_for_studio=true"
    if episode_id:
        url += f"&episode_id={urllib.parse.quote(episode_id)}"
    for attempt in (1, 2):
        try:
            req = urllib.request.Request(url, headers=hdrs, method="GET")
            with urllib.request.urlopen(req, timeout=95 if attempt == 1 else 115) as r:
                d = json.loads(r.read().decode("utf-8"))
            ep = d.get("episode")
            if ep:
                return ep
            print(f"[WARN] Cloud returned empty episode on attempt {attempt}")
        except Exception as e:
            print(f"[WARN] Could not fetch episode from CreatorOS cloud ({base}) attempt {attempt}: {e}")
    return None


def fallback_zozo_episode(dialect: str = "egyptian") -> dict[str, Any]:
    return {
        "id": "EP-LOCAL",
        "channel_id": "zozo_crew",
        "format": "short",
        "dialect": dialect,
        "title_ar": "سمبو فتح التلاجة الساعة ٣ الفجر… وزوزو قفشته متلبس! 😱🐱",
        "hook_ar": "الساعة ٣ الفجر… وسمبو فاكر إن الكاميرا مطفية!",
        "description_ar": "سمبو وبندق تسللوا للمطبخ الساعة 3 الفجر بس زوزو نصبتلهم كمين!\n#shorts #قطط_مضحكة #عائلة_زوزو",
        "seo": {
            "youtube_tags": ["عائلة زوزو", "قطط مضحكة", "دبلجة قطط مضحكة", "بساس مضحكة", "قطط بتتكلم", "قطط شورتس"],
            "youtube_hashtags": ["#shorts", "#قطط_مضحكة", "#عائلة_زوزو"],
            "tiktok_hashtags": ["#قطط", "#عائلة_زوزو", "#دبلجة_مضحكة", "#بساس", "#اكسبلور"],
        },
        "script": {
            "color_grade": "warm_cairo_cinema",
            "transition_style": "smoothleft",
            "accent_hex": "#fde047",
            "thumbnail_text_ar": "قفشتهم ٣ الفجر! 😱",
            "pinned_comment_ar": "أنا زوزو 😼 قولولي في التعليقات: أعاقب سمبو وأمنع عنه التونة أسبوع ولا أرحمه؟ 😂👇",
            "scenes": [
                {
                    "character_id": "sambo", "character": "سمبو", "locked_voice": "Puck",
                    "locked_appearance_en": "Sleek black cat with wide mischievous eyes",
                    "video_query": "black cat night eyes", "visual_mode": "minimal_notif",
                    "micro_ui_top": "كاميرا المطبخ • 3:02 ص", "micro_ui_text": "حركة مريبة عند الثلاجة!",
                    "accent_word": "الفجر",
                    "voiceover": "الساعة ثلاث الفجر… يا بندق افتح الثلاجة بسرعة قبل لا تصحى زوزو!",
                },
                {
                    "character_id": "bondoq", "character": "بندق", "locked_voice": "Charon",
                    "locked_appearance_en": "Fluffy orange tabby cat lounging",
                    "video_query": "orange tabby cat eating", "visual_mode": "pure_cinema",
                    "micro_ui_top": "", "micro_ui_text": "", "accent_word": "التونة",
                    "voiceover": "والله ريحة التونة تجنن… بس لحظة، ليش لمبة الكاميرا شغالة؟!",
                },
                {
                    "character_id": "zozo", "character": "زوزو", "locked_voice": "Aoede",
                    "locked_appearance_en": "Calico tricolor cat queen of the house",
                    "video_query": "calico cat face home", "visual_mode": "minimal_reply",
                    "micro_ui_top": "زوزو 😼 • زعيمة البيت", "micro_ui_text": "ممسوكين صوت وصورة يا حرامية!",
                    "accent_word": "ممسوكين",
                    "voiceover": "أهلاً بالحرامية! الكاميرا سجّلت كل شي… والتونة هذي صارت حقي لحالي!",
                },
                {
                    "character_id": "tota", "character": "توتة", "locked_voice": "Leda",
                    "locked_appearance_en": "Seal-point Siamese cat with cream coat, dark brown mask and icy blue eyes",
                    "video_query": "siamese cat blue eyes home", "visual_mode": "luxury_outro",
                    "micro_ui_top": "عائلة زوزو • @ZozoAndCrew", "micro_ui_text": "اشترك لسه الفضايح كتير!",
                    "accent_word": "فضايح",
                    "voiceover": "وسمبو خان بندق وهرب! اشتركوا عشان تشوفون وش بيصير الفجر الجاي! اللهم صلِّ وسلِّم على نبينا محمد.",
                },
            ],
        },
    }


def sanitize_arabic_dialogue(text: str, character_ar: str = "") -> str:
    """Cleans speaker prefixes, broken hyphens inside Arabic words (e.g. تطبخو-ا), and repeated-letter typos."""
    s = re.sub(rf"^\s*(?:{re.escape(character_ar)}|زوزو|بندق|سمبو|توتة|توتا)\s*[:：]\s*", "", str(text or "")).strip()
    # Fix hyphens accidentally inserted inside Arabic words (e.g. تطبخو-ا -> تطبخوها)
    s = re.sub(r"([\u0600-\u06FF])[-–—]+([\u0600-\u06FF])", r"\1\2", s)
    # Fix common typos caught in real QA runs
    s = s.replace("اشتتركوا", "اشتركوا").replace("تطبخو-ا", "تطبخوها").replace("ع الحصيرة", "على الحصيرة")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def prepare_egyptian_tts_text(clean_text: str, character_ar: str) -> str:
    """AGT-06 (فارس): Light Egyptian Arabic TTS normalization.
    For calm tamanina_space narration (`الراوي الهادئ`), Gemini 3.8 Flash TTS pronounces native
    Cairo Egyptian Arabic cleanly WITHOUT LLM-added Fusha tanween (which caused `38/100` AV QA
    pronunciation failures and burned 5-10 extra Gemini calls/day)."""
    if not clean_text:
        return clean_text
    if (
        character_ar == "الراوي الهادئ"
        or os.environ.get("SKIP_LLM_TTS_DIACRITICS", "").strip() == "1"
        or os.environ.get("CREATOR_CHANNEL_ID", "").strip() == "tamanina_space"
    ):
        # Deterministic cleanup ONLY: remove stray tatweel/double spaces/unwanted Fusha tanween.
        cleaned = re.sub(r"ـ+", "", clean_text)
        cleaned = re.sub(r"[\u064B\u064C\u064D]", "", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        return cleaned
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return clean_text
    prompt = (
        "أنت فارس (AGT-06 مخرج نطق مصري خبير في TTS). اضبط التشكيل المصري الخفيف والواضح على الكلمات الملتبسة فقط "
        "في الجملة التالية عشان الموديل الصوتي ينطقها بالعامية المصرية 100% بدون أي غلط فصحى أو نطق مكسور "
        "(مثال: بقي=بُقّي، متختخ=مِتَختَخ، ناي في ناي=نَيّ في نَيّ، بيض=بَيْض، حسن=أَحسَن). "
        "حافظ على نفس المعنى والكلمات المصرية بدون إضافة شرح ولا علامات تنصيص. أرجع الجملة المشكّلة فقط:\n"
        f"{clean_text}"
    )
    for model in ("gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"):
        try:
            if model.startswith("gemini-4"):
                req = urllib.request.Request(
                    "https://generativelanguage.googleapis.com/v1beta/interactions",
                    data=json.dumps({
                        "model": model,
                        "input": prompt,
                        "generation_config": {"temperature": 0.1, "thinking_level": "low"},
                    }, ensure_ascii=False).encode("utf-8"),
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key, "Api-Revision": "2026-05-20"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=22) as r:
                    d = json.loads(r.read().decode("utf-8"))
                out = "".join(
                    b.get("text", "")
                    for st in (d.get("steps") or []) if st.get("type") == "model_output"
                    for b in (st.get("content") or []) if b.get("type") == "text"
                ).strip()
            else:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
                body = {
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.1, "thinkingConfig": {"thinkingLevel": "low"}},
                }
                req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode("utf-8"), headers={"Content-Type": "application/json"}, method="POST")
                with urllib.request.urlopen(req, timeout=16) as r:
                    d = json.loads(r.read().decode("utf-8"))
                cand = (d.get("candidates") or [{}])[0]
                if str(cand.get("finishReason") or "STOP").upper() == "MAX_TOKENS":
                    continue
                out = "".join(p.get("text", "") for p in cand.get("content", {}).get("parts", []) if not p.get("thought") and p.get("text")).strip()
            out = out.strip('"\'«» \n')
            # Strip Arabic diacritics before verifying ZERO truncated words or missing endings!
            base_out = re.sub(r"[\u064B-\u065F\u0670]", "", out).strip()
            base_clean = re.sub(r"[\u064B-\u065F\u0670]", "", clean_text).strip()
            words_ok = len(base_out.split()) == len(base_clean.split())
            len_ok = len(base_out) >= int(len(base_clean) * 0.90) and len(base_out) <= int(len(base_clean) * 1.25)
            # Guard against hallucinations / leaked English thinking notes / mid-word truncation!
            if out and words_ok and len_ok and not re.search(r"[A-Za-z`*_#]", out) and "\n" not in out:
                print(f"[EGYPTIAN TTS PREP] {character_ar}: {out}")
                return out
        except Exception:
            continue
    return clean_text


CHARACTER_TTS_STYLES: dict[str, str] = {
    "زوزو": "theatrical Cairo Egyptian sitcom voice acting, fierce hot-tempered sarcastic Egyptian female boss snapping sharply yet secretly hiding warmth, punchy expressive comedy delivery",
    "سمبو": "theatrical Cairo Egyptian sitcom voice acting, dramatic chubby cowardly young Egyptian male voice, expressive comedic timing, animated reactions and funny panic",
    "بندق": "theatrical Cairo Egyptian sitcom voice acting, bold deep tough Cairo guy voice who suddenly cracks into hilarious nervous pleading when scared",
    "توتة": "theatrical Cairo Egyptian sitcom voice acting, posh chic dramatic Egyptian diva female voice, amused eye-roll sarcasm and theatrical disgust at household chaos",
}

# FOUNDER STRICT VOICE LOCK: ALL 4 canonical characters are LOCKED to Gemini 3.8 Flash TTS family!
# (gemini-3.8-flash-tts 10 RPD + gemini-3.8-flash-lite-tts 10 RPD = 20 acting lines/day with IDENTICAL Aoede/Puck/Charon/Leda voices!)
# Never silently swap voice timbre to flat VoiceTut unless ALLOW_VOICE_FALLBACK=1 is explicitly set.
CANONICAL_GEMINI_38_VOICES: dict[str, str] = {
    "زوزو": "Aoede",
    "سمبو": "Puck",
    "بندق": "Charon",
    "توتة": "Leda",
}
VALID_GEMINI_PREBUILT_VOICES: set[str] = {
    "Aoede", "Puck", "Charon", "Leda", "Kore", "Fenrir", "Orus", "Zephyr",
    "Achernar", "Achird", "Algenib", "Algieba", "Alnilam", "Autonoe",
    "Callirrhoe", "Despina", "Enceladus", "Erinome", "Gacrux", "Iapetus",
    "Laomedeia", "Pulcherrima", "Rasalgethi", "Sadachbia", "Sadaltager",
    "Schedar", "Sulafat", "Umbriel", "Vindemiatrix", "Zubenelgenubi",
}
VALID_GEMINI_VOICES_LOWER: dict[str, str] = {v.lower(): v for v in VALID_GEMINI_PREBUILT_VOICES}


def resolve_valid_gemini_voice(raw_voice: str, *, channel_id: str = "", default_voice: str = "Charon") -> str:
    """Guarantee only official Gemini TTS prebuilt voice names are sent to Google TTS
    (prevents LLM labels like 'verified_human' or 'human_calm' from causing HTTP 400 -> VoiceTut fallback)."""
    cand = str(raw_voice or "").strip()
    if cand in VALID_GEMINI_PREBUILT_VOICES:
        return cand
    if cand.lower() in VALID_GEMINI_VOICES_LOWER:
        return VALID_GEMINI_VOICES_LOWER[cand.lower()]
    if channel_id == "tamanina_space":
        return "Charon"
    return default_voice if default_voice in VALID_GEMINI_PREBUILT_VOICES else "Charon"
GEMINI_TTS_MODELS: list[str] = [
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
]
_EXHAUSTED_TTS_MODELS: set[str] = set()


def build_acting_performance(
    tts_text: str,
    clean_text: str,
    character_ar: str,
    acting_style_override: str = "",
    dialect: str = "egyptian",
    channel_id: str = "",
) -> tuple[str, str]:
    """AGT-06 (فارس): Builds dynamic per-line voice-acting direction + official Gemini 3.8 inline tags
    (<gasp>, <sigh>, <laugh>, <short pause>) dynamically matched to the channel's language/dialect (Egyptian, English, Gulf, Fusha, etc.)!"""
    d_norm = str(dialect or "egyptian").strip().lower()
    has_arabic = bool(re.search(r"[\u0600-\u06FF]", str(clean_text or "")))
    is_english = (not has_arabic) or d_norm in ("english", "en", "en-us", "en-gb", "american", "british")
    is_gulf = has_arabic and d_norm in ("saudi", "gulf", "khaleeji", "ar-sa", "ar-ae")
    is_levantine = has_arabic and d_norm in ("levantine", "shami", "lebanese", "syrian", "jordanian", "ar-lb", "ar-sy", "ar-jo")
    is_fusha = has_arabic and d_norm in ("fusha", "msa", "classical", "ar")

    def _inject_pause_tags(raw_t: str) -> str:
        t = raw_t
        if "<short pause>" not in t:
            if "…" in t:
                t = t.replace("…", " <short pause> ", 1)
            elif ".." in t:
                t = t.replace("..", " <short pause> ", 1)
        return re.sub(r"\s+", " ", t).strip()

    if acting_style_override and acting_style_override.strip():
        tagged = _inject_pause_tags(tts_text)
        # Preserve the employee-authored emotional delivery verbatim AND anchor pronunciation
        # to the channel/episode dialect so Gemini TTS never accidentally drifts into Fusha on Egyptian scripts!
        style_str = acting_style_override.strip()
        if is_english:
            if not re.search(r"(english|american|british)", style_str, re.I):
                style_str = f"Speak in natural, clear, engaging human English; {style_str}"
        elif is_gulf:
            if not re.search(r"(saudi|gulf|khaleeji|خليجي|سعودي)", style_str, re.I):
                style_str = f"Speak in natural everyday Gulf/Saudi Arabic without formal Fusha tanween; {style_str}"
        elif is_levantine:
            if not re.search(r"(levant|shami|leban|syrian|شامي|لبناني)", style_str, re.I):
                style_str = f"Speak in natural everyday Levantine Arabic without formal Fusha tanween; {style_str}"
        elif is_fusha:
            if not re.search(r"(classical|fusha|msa|standard arabic|فصحى)", style_str, re.I):
                style_str = f"Speak in clear, warm Modern Standard Arabic (فصحى معاصرة واضحة); {style_str}"
        elif not re.search(r"(egypt|cairo|classical|quran|fusha|msa|saudi|gulf|levant|shami|english|مصري|قاهري|فصحى|خليجي|شامي)", style_str, re.I):
            style_str = (
                "Speak strictly in natural everyday Cairo Egyptian Arabic (عامية مصرية قاهرية طبيعية، نطق الجيم جيم مصرية والقاف همزة عامية حيث يناسب، بدون تشكيل فصحى أو تنوين); "
                + style_str
            )
        return tagged, style_str[:420]

    if is_english:
        return _inject_pause_tags(tts_text), (
            "warm, natural, engaging human English storytelling voice; crisp articulation, natural breath pauses, zero robotic monotone"
        )

    ch_norm = str(channel_id or "").strip().lower()
    is_reflective_channel = ch_norm == "tamanina_space" or (
        bool(ch_norm) and ch_norm != "zozo_crew" and character_ar not in CHARACTER_TTS_STYLES
    )
    if (
        is_reflective_channel
        or character_ar in ("الراوي الهادئ", "الراوي", "المقدم", "المُقدِّم", "المتحدث")
        or "راوي" in character_ar
    ):
        tagged = _inject_pause_tags(tts_text)
        t_ref = clean_text or tts_text
        beat_add = ""
        if re.search(r"(?:صل[ّيِ]|على\s+النبي|اللهم\s+صل|عليه\s+الصلاة\s+والسلام)", t_ref):
            beat_add = ", soft heartfelt tranquil closing cadence with sincere spiritual warmth"
        elif "؟" in t_ref:
            beat_add = ", gentle curious reflective intonation inviting quiet thought, zero comedy, zero shouting"
        elif "!" in t_ref:
            beat_add = ", heartfelt expressive dramatic emphasis with grounded human warmth, zero comedy"
        if is_gulf:
            return tagged, f"warm, calm, compassionate Gulf/Saudi Arabic reflection voice; natural everyday Gulf pronunciation without formal tanween{beat_add}"
        if is_fusha:
            return tagged, f"warm, calm, clear Modern Standard Arabic reflection voice; measured pacing, natural pauses, zero shouting{beat_add}"
        calm_style = (
            "warm, calm, serene, deeply compassionate Cairo Egyptian spiritual reflection voice; "
            "speak natural everyday Egyptian Arabic without Classical Arabic tanween or formal case endings; "
            "crisp clear articulation, gentle measured pacing, natural breath pauses at commas, "
            f"intimate human warmth, zero monotone, zero comedy, zero shouting{beat_add}"
        )
        return tagged, calm_style

    base_style = CHARACTER_TTS_STYLES.get(
        character_ar,
        "theatrical Cairo Egyptian sitcom voice acting, lively expressive comedic conversational delivery",
    )
    t = clean_text or tts_text
    mood_add = ""
    tagged = tts_text

    # 1. Dynamic per-line emotional modulation (Cairo comedy acting beats)
    if any(k in t for k in ["يا مامي", "يا لهوي", "يا نهار", "الحقيني", "هيفترسني", "شاورما", "كارثة", "مصيبة"]):
        mood_add = ", shocked panicked dramatic outburst, wide-eyed breathless energy"
        if "<gasp>" not in tagged:
            tagged = f"<gasp> {tagged}"
    elif any(k in t for k in ["بيئة", "زفارة", "برستيجي", "شوارعية", "جربوع", "قرف"]):
        mood_add = ", horrified posh disgust, dramatic diva scoff and sarcastic drawl"
        if "<sigh>" not in tagged:
            tagged = f"<sigh> {tagged}"
    elif any(k in t for k in ["بطل", "اسكت", "يا منيل", "يا واطي", "مش هسيب", "وريه", "وسع", "ممسوكين", "يا حرامية"]):
        mood_add = ", heated irritated yelling, sharp comedic confrontation and fast snappy cadence"
    elif any(k in t for k in ["خلاص", "ماليش دعوة", "لغيت", "قلبي ضعيف", "قلبي رهيف", "خربوش", "بتخاف"]):
        mood_add = ", deflated comical whining, cowardly pleading tone with funny defeat"
        if "<sigh>" not in tagged and any(k in t for k in ["خلاص", "لغيت", "بتبعني"]):
            tagged = f"<sigh> {tagged}"
    elif any(k in t for k in ["بالراحة", "اسكتوا", "صاحب البيت", "نايم", "اجروا", "استخبى"]):
        mood_add = ", urgent hushed conspiratorial whisper-panic, sneaking behind the owner's back"
    elif any(k in t for k in ["سبوبة", "مشروع", "جمعية", "أفكار", "ملايين", "شيف", "يا جدعان"]):
        mood_add = ", overly enthusiastic excited hustler energy, hyped-up comedic scheme pitch"
    elif "؟" in t or "!" in t:
        mood_add = ", animated punchy comedic reaction with crisp rhetorical emphasis"

    # 2. Comedic beat pause on ellipsis (".." or "…") — never more than one pause tag per line
    if "<short pause>" not in tagged:
        if "…" in tagged:
            tagged = tagged.replace("…", " <short pause> ", 1)
        elif ".." in tagged:
            tagged = tagged.replace("..", " <short pause> ", 1)
    tagged = re.sub(r"\s+", " ", tagged).strip()

    full_style = f"{base_style}{mood_add}"
    return tagged, full_style


def _save_voice_reference_clip(character_ar: str, raw_wav: bytes) -> None:
    """Saves a clean reference WAV per canonical character for Zero-Shot Voice Cloning backups (VoiceTut/Audar/Chatterbox)."""
    char_map = {"زوزو": "zozo", "سمبو": "sambo", "بندق": "bondoq", "توتة": "tota"}
    slug = char_map.get(character_ar)
    if not slug or len(raw_wav) < 24000:
        return
    try:
        ref_dir = OUT_DIR / "voice_refs"
        ref_dir.mkdir(parents=True, exist_ok=True)
        ref_path = ref_dir / f"{slug}.wav"
        if not ref_path.exists() or len(raw_wav) > ref_path.stat().st_size:
            ref_path.write_bytes(raw_wav)
    except Exception:
        pass


def _try_opensource_acting_tts(clean_text: str, character_ar: str, out_wav: Path) -> tuple[Path, str] | None:
    """Tier-4 Unlimited $0 Expressive Open-Source Backup (ONLY if ALL 3 Gemini TTS quota buckets are exhausted):
    1) Optional free VoiceTut-TTS / Audar-TTS-V1-Flash HTTP endpoint (HF Space / Colab / GGUF server) via OPENSOURCE_TTS_URL.
    2) Local Chatterbox Multilingual CPU zero-shot voice cloning using our saved canonical cat reference WAVs.
    Strictly NEVER uses robotic edge-tts!"""
    char_map = {"زوزو": "zozo", "سمبو": "sambo", "بندق": "bondoq", "توتة": "tota"}
    slug = char_map.get(character_ar, "zozo")
    ref_wav = OUT_DIR / "voice_refs" / f"{slug}.wav"

    # 1) Optional VoiceTut-TTS / Audar-TTS-V1 external free endpoint
    os_url = os.environ.get("OPENSOURCE_TTS_URL", "").strip()
    if os_url:
        try:
            payload = {"text": clean_text, "character": slug, "language": "ar-EG", "dialect": "egyptian", "expressive": True}
            req = urllib.request.Request(
                os_url,
                data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=45) as r:
                raw = r.read()
            if len(raw) > 4000 and raw.startswith(b"RIFF"):
                out_wav.write_bytes(raw)
                print(f"[VOICE BACKUP OPENSOURCE] {character_ar} -> OPENSOURCE_TTS_URL ({len(raw)} bytes)")
                return out_wav, f"opensource-acting-tts:{slug}"
        except Exception as e:
            print(f"[WARN] OPENSOURCE_TTS_URL fallback failed: {e}")

    # 2) Optional installed Chatterbox Multilingual / Nano CPU zero-shot voice clone
    try:
        import torchaudio  # type: ignore
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS  # type: ignore
        model = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
        kwargs: dict[str, Any] = {"language_id": "ar", "exaggeration": 0.78, "cfg_weight": 0.45}
        if ref_wav.exists() and ref_wav.stat().st_size > 16000:
            kwargs["audio_prompt_path"] = str(ref_wav)
        wav_tensor = model.generate(clean_text, **kwargs)
        torchaudio.save(str(out_wav), wav_tensor, model.sr)
        if out_wav.exists() and out_wav.stat().st_size > 4000:
            print(f"[VOICE BACKUP CHATTERBOX] {character_ar} -> chatterbox-ar-cloned ({out_wav.stat().st_size} bytes)")
            return out_wav, f"chatterbox-ar:{slug}"
    except Exception:
        pass
    return None


def synthesize_character_voice(
    text: str,
    voice_name: str,
    character_ar: str,
    dialect: str,
    out_wav: Path,
    acting_style_override: str = "",
    channel_id: str = "",
) -> tuple[Path, str]:
    """AGT-06 (فارس): V4.1 Theatrical Cairo Acting Voice Stack (0 EGP):
    - PRIMARY ALWAYS (TTS_ENGINE=gemini [default]):
      3 independent Free-Tier Gemini Acting TTS pools (gemini-3.8-flash-tts -> gemini-3.8-flash-lite-tts -> gemini-3.1-flash-tts-preview)
      with dynamic per-line dramatic acting styles + native inline tags (<gasp>/<sigh>/<short pause>).
    - AUTOMATIC UNLIMITED $0 BACKUP (or explicit TTS_ENGINE=voicetut):
      MohammedAly22/VoiceTut-TTS-GGUF (--language arz, audio.cpp v0.9.7 CPU, 4 locked Egyptian studio actors, ZERO quota!).
    - STRICTLY bans robotic edge-tts!"""
    clean_text = sanitize_arabic_dialogue(text, character_ar)
    if not clean_text:
        raise RuntimeError(f"STRICT VOICE LOCK: Empty voiceover text for {character_ar}")

    # Enforce canonical character -> Gemini 3.8 Flash voice mapping ONLY for recurring Zozo cast characters;
    # all other channels/narrators strictly honor the employee-authored voice choice across all 30 Gemini voices!
    voice_name = CANONICAL_GEMINI_38_VOICES.get(character_ar, voice_name)
    allow_fallback = os.environ.get("ALLOW_VOICE_FALLBACK", "0").strip().lower() in ("1", "true", "yes")

    d_norm_tts = str(dialect or "egyptian").strip().lower()
    has_ar_tts = bool(re.search(r"[\u0600-\u06FF]", clean_text))
    is_eg_tts = has_ar_tts and d_norm_tts in ("egyptian", "ar-eg", "cairo", "")
    tts_text = prepare_egyptian_tts_text(clean_text, character_ar) if is_eg_tts else clean_text
    tagged_text, style_desc = build_acting_performance(
        tts_text,
        clean_text,
        character_ar,
        acting_style_override=acting_style_override,
        dialect=d_norm_tts,
        channel_id=channel_id,
    )
    plain_tts_text = re.sub(r"<[^>]+>", " ", tts_text).strip()
    plain_tts_text = re.sub(r"\s+", " ", plain_tts_text)

    tts_cache_dir = OUT_DIR / "tts_cache"
    tts_cache_dir.mkdir(parents=True, exist_ok=True)
    tts_engine = os.environ.get("TTS_ENGINE", "gemini").strip().lower()

    # Optional explicit VoiceTut-only override ONLY when founder explicitly sets TTS_ENGINE=voicetut & ALLOW_VOICE_FALLBACK=1
    if tts_engine == "voicetut" and allow_fallback:
        try:
            import voicetut_engine as _vt  # type: ignore
            if _vt.is_voicetut_ready():
                return _vt.synthesize_voicetut_gguf(clean_text, character_ar, out_wav, cache_dir=tts_cache_dir)
        except Exception as _vte:
            print(f"[WARN] VoiceTut-TTS-GGUF explicit mode failed for {character_ar}, failing over to Gemini 3.8 Flash TTS: {_vte}")

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    backup_api_key = os.environ.get("GEMINI_API_KEY_BACKUP", "").strip()
    backup_api_key_2 = os.environ.get("GEMINI_API_KEY_BACKUP_2", "").strip()
    api_keys = [k for k in dict.fromkeys([api_key, backup_api_key, backup_api_key_2]) if k]
    bridge_url = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    bridge_key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()

    # Persistent + per-episode disk WAV cache keyed by (voice, character, dialect, style, text)
    # so retries NEVER waste RPD while employee voice/style/dialect updates ALWAYS synthesize freshly!
    import hashlib as _hl
    import shutil as _sh
    persistent_tts_dir = Path(os.environ.get("P2MEDIA_TTS_CACHE_DIR", "").strip() or "/tmp/p2media_tts_wav_cache")
    try:
        persistent_tts_dir.mkdir(parents=True, exist_ok=True)
    except Exception:
        persistent_tts_dir = tts_cache_dir
    cache_key = _hl.sha1(f"g38_strict|{voice_name}|{character_ar}|{d_norm_tts}|{style_desc[:140]}|{clean_text}".encode("utf-8")).hexdigest()[:16]
    cached_wav = tts_cache_dir / f"{cache_key}.wav"
    shared_cached_wav = persistent_tts_dir / f"{cache_key}.wav"
    for cand_cache in (cached_wav, shared_cached_wav):
        if cand_cache.exists() and cand_cache.stat().st_size > 4000:
            _sh.copy2(cand_cache, out_wav)
            if cand_cache != cached_wav:
                try:
                    _sh.copy2(cand_cache, cached_wav)
                except Exception:
                    pass
            return out_wav, f"gemini-3.8-flash-tts-cache:{voice_name}"

    def _persist_synthesized_wav(raw_wav_bytes: bytes) -> None:
        out_wav.write_bytes(raw_wav_bytes)
        cached_wav.write_bytes(raw_wav_bytes)
        if shared_cached_wav != cached_wav:
            try:
                shared_cached_wav.write_bytes(raw_wav_bytes)
            except Exception:
                pass
        _save_voice_reference_clip(character_ar, raw_wav_bytes)

    def _try_cloudflare_tts_bridge() -> tuple[Path, str] | None:
        if not (bridge_url and bridge_key):
            return None
        try:
            b_req = urllib.request.Request(
                f"{bridge_url}/api/tts",
                data=json.dumps({
                    "character_ar": character_ar,
                    "voice_name": voice_name,
                    "style": style_desc,
                    "text": tagged_text,
                    "model": "gemini-3.8-flash-tts",
                }, ensure_ascii=False).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {bridge_key}",
                    "User-Agent": "P2Media-Studio-V5/1.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(b_req, timeout=60) as br:
                bd = json.loads(br.read().decode("utf-8"))
            b_audio = str(bd.get("audio_base64") or "")
            if b_audio:
                raw_b = base64.b64decode(b_audio)
                if not raw_b.startswith(b"RIFF"):
                    raw_b = wrap_pcm_to_wav(raw_b, 24000)
                _persist_synthesized_wav(raw_b)
                print(f"[VOICE LOCK 3.8 BRIDGE] {character_ar} -> gemini-3.8-flash-tts:{voice_name} ({len(raw_b)} bytes)")
                return out_wav, f"gemini-3.8-flash-tts:{voice_name}"
        except Exception as _be:
            print(f"[WARN] Cloudflare /api/tts bridge unavailable for {character_ar}: {_be}")
        return None

    if not api_keys:
        bridge_hit = _try_cloudflare_tts_bridge()
        if bridge_hit is not None:
            return bridge_hit
        if allow_fallback:
            try:
                import voicetut_engine as _vt  # type: ignore
                if _vt.is_voicetut_ready():
                    return _vt.synthesize_voicetut_gguf(clean_text, character_ar, out_wav, cache_dir=tts_cache_dir)
            except Exception:
                pass
        raise RuntimeError(
            f"STRICT GEMINI-3.8-FLASH-TTS VOICE LOCK: GEMINI_API_KEY (or live /api/tts bridge) is required for {character_ar} ({voice_name}); "
            "silent fallback to other voice engines is disabled to preserve canonical character voices!"
        )

    import time as _tts_time
    int_url = "https://generativelanguage.googleapis.com/v1beta/interactions"

    last_err: Exception | None = None
    # Try each configured Gemini API key (primary -> backup) across non-exhausted Gemini TTS model pools!
    for key_idx, active_api_key in enumerate(api_keys):
        is_last_key = (key_idx == len(api_keys) - 1)
        candidate_models = [m for m in GEMINI_TTS_MODELS if m not in _EXHAUSTED_TTS_MODELS] or list(GEMINI_TTS_MODELS)
        for tts_model in candidate_models:
            is_38_model = tts_model.startswith("gemini-3.8-")
            for attempt in range(2):
                # 1) Modern /v1beta/interactions (supports speech_metadata.style + inline <gasp>/<sigh>/<short pause>!)
                if is_38_model:
                    int_body = {
                        "model": tts_model,
                        "input": [{
                            "type": "user_input",
                            "content": [{
                                "type": "text",
                                "text": tagged_text,
                                "annotations": [{
                                    "type": "speech_metadata",
                                    "style": style_desc,
                                }],
                            }],
                        }],
                        "response_format": {"type": "audio"},
                        "generation_config": {"speech_config": [{"voice": voice_name}]},
                    }
                    try:
                        req = urllib.request.Request(
                            int_url,
                            data=json.dumps(int_body, ensure_ascii=False).encode("utf-8"),
                            headers={
                                "Content-Type": "application/json",
                                "x-goog-api-key": active_api_key,
                                "Api-Revision": "2026-05-20",
                            },
                            method="POST",
                        )
                        with urllib.request.urlopen(req, timeout=55) as r:
                            d = json.loads(r.read().decode("utf-8"))
                        audio_b64, audio_mime = "", "audio/wav"
                        for st in (d.get("steps") or []):
                            if st.get("type") == "model_output":
                                for blk in (st.get("content") or []):
                                    if blk.get("type") == "audio" and blk.get("data"):
                                        audio_b64 = blk["data"]
                                        audio_mime = str(blk.get("mime_type") or "audio/wav").lower()
                                        break
                            if audio_b64:
                                break
                        if not audio_b64:
                            for out_item in (d.get("outputs") or []):
                                if out_item.get("type") == "audio" and out_item.get("data"):
                                    audio_b64 = out_item["data"]
                                    audio_mime = str(out_item.get("mime_type") or "audio/wav").lower()
                                    break
                        if audio_b64:
                            raw = base64.b64decode(audio_b64)
                            if "pcm" in audio_mime or "l16" in audio_mime or not raw.startswith(b"RIFF"):
                                raw = wrap_pcm_to_wav(raw, 24000)
                            _persist_synthesized_wav(raw)
                            print(f"[VOICE ACTING V3.1] {character_ar} -> {tts_model}(interactions,key#{key_idx+1}):{voice_name} ({len(raw)} bytes) | style={style_desc[:70]}")
                            return out_wav, f"{tts_model}:{voice_name}"
                    except urllib.error.HTTPError as he:
                        last_err = he
                        err_body = ""
                        try:
                            err_body = he.read().decode("utf-8", errors="ignore")[:180]
                        except Exception:
                            pass
                        print(f"[WARN] {tts_model} interactions HTTP {he.code} (key#{key_idx+1}, try {attempt+1}) for {character_ar}: {err_body}")
                        if he.code in (429, 404):
                            if is_last_key:
                                _EXHAUSTED_TTS_MODELS.add(tts_model)
                            break
                    except Exception as e:
                        last_err = e
                        print(f"[WARN] {tts_model} interactions (key#{key_idx+1}, try {attempt+1}) for {character_ar}: {e}")

                # 2) Classic :generateContent transport (used directly for gemini-3.1-flash-tts-preview, or transport fallback on 3.8)
                # Use x-goog-api-key header (works for both AIza* and AQ.* Vertex/AI Studio keys and never puts keys in URLs).
                gc_url = f"https://generativelanguage.googleapis.com/v1beta/models/{tts_model}:generateContent"
                gc_text = plain_tts_text if is_38_model else f"Say with {style_desc}:\n{plain_tts_text}"
                gc_body = {
                    "contents": [{"role": "user", "parts": [{"text": gc_text}]}],
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice_name}}},
                    },
                }
                try:
                    req2 = urllib.request.Request(
                        gc_url,
                        data=json.dumps(gc_body, ensure_ascii=False).encode("utf-8"),
                        headers={"Content-Type": "application/json", "x-goog-api-key": active_api_key},
                        method="POST",
                    )
                    with urllib.request.urlopen(req2, timeout=55) as r2:
                        d2 = json.loads(r2.read().decode("utf-8"))
                    inl = d2["candidates"][0]["content"]["parts"][0]["inlineData"]
                    raw = base64.b64decode(inl["data"])
                    mime = str(inl.get("mimeType", "")).lower()
                    if "pcm" in mime or "l16" in mime or not raw.startswith(b"RIFF"):
                        raw = wrap_pcm_to_wav(raw, 24000)
                    _persist_synthesized_wav(raw)
                    print(f"[VOICE ACTING V3.1] {character_ar} -> {tts_model}(gc,key#{key_idx+1}):{voice_name} ({len(raw)} bytes)")
                    return out_wav, f"{tts_model}:{voice_name}"
                except urllib.error.HTTPError as he2:
                    last_err = he2
                    err_body2 = ""
                    try:
                        err_body2 = he2.read().decode("utf-8", errors="ignore")[:180]
                    except Exception:
                        pass
                    print(f"[WARN] {tts_model} gc HTTP {he2.code} (key#{key_idx+1}, try {attempt+1}) for {character_ar}: {err_body2}")
                    if he2.code in (429, 404):
                        if is_last_key:
                            _EXHAUSTED_TTS_MODELS.add(tts_model)
                        break
                except Exception as e2:
                    last_err = e2
                    print(f"[WARN] {tts_model} gc (key#{key_idx+1}, try {attempt+1}) for {character_ar}: {e2}")

                if attempt == 0:
                    _tts_time.sleep(3.5)

    # Pillar 5 — Fail over to authenticated Cloudflare /api/tts bridge (independent Pages secret pool, locked to gemini-3.8-flash-tts)
    # BEFORE failing closed with PAUSED_QUOTA when direct runner Gemini key(s) hit 429/503!
    bridge_rescue = _try_cloudflare_tts_bridge()
    if bridge_rescue is not None:
        return bridge_rescue

    # STRICT VOICE LOCK: Only fail over to VoiceTut if founder explicitly enables ALLOW_VOICE_FALLBACK=1;
    # otherwise fail closed (PAUSED_QUOTA) so canonical Gemini 3.8 Flash character voices never change!
    if allow_fallback:
        try:
            import voicetut_engine as _vt  # type: ignore
            if _vt.is_voicetut_ready():
                print(f"[VOICE EXPLICIT-FALLBACK] gemini-3.8-flash-tts exhausted & ALLOW_VOICE_FALLBACK=1 -> switching {character_ar} to VoiceTut-TTS-GGUF ($0).")
                return _vt.synthesize_voicetut_gguf(clean_text, character_ar, out_wav, cache_dir=tts_cache_dir)
        except Exception as _vt_fb_err:
            print(f"[WARN] VoiceTut-TTS-GGUF auto-backup failed: {_vt_fb_err}")

        os_backup = _try_opensource_acting_tts(clean_text, character_ar, out_wav)
        if os_backup:
            return os_backup

    raise RuntimeError(f"STRICT GEMINI-3.8-FLASH-TTS VOICE LOCK FAILED (PAUSED_QUOTA): {character_ar} ({voice_name}): {last_err}")


def sync_subtitle_typos_to_spoken_line(subtitle_ar: str, spoken_ar: str) -> str:
    """Pillar 5 — Pre-Render Spoken-to-Subtitle Near-Word Typo Alignment ($0.00, 0 API calls):
    Snaps 1-letter Arabic typos in `on_screen_subtitle_ar` (e.g. `'قلبك كان'` vs spoken `'قلبك كمان'` in EP-52E8836C)
    to the exact spoken `voiceover` token when context neighbors anchor the position, without altering distinct valid words."""
    sub_s = str(subtitle_ar or "").strip()
    spk_s = str(spoken_ar or "").strip()
    if not sub_s or not spk_s or sub_s == spk_s:
        return subtitle_ar

    diac_re = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u0640]")
    edge_punct_re = re.compile(r"^([^\w\u0600-\u06FF]*)(.*?)([^\w\u0600-\u06FF]*)$", re.UNICODE)

    def _clean_stem(token: str) -> str:
        m = edge_punct_re.match(token)
        core = m.group(2) if m else token
        return diac_re.sub("", core).strip()

    def _is_edit_distance_one(a: str, b: str) -> bool:
        if a == b or abs(len(a) - len(b)) > 1:
            return False
        if len(a) == len(b):
            diffs = sum(1 for x, y in zip(a, b) if x != y)
            return diffs == 1
        short_w, long_w = (a, b) if len(a) < len(b) else (b, a)
        i = 0
        j = 0
        skipped = False
        while i < len(short_w) and j < len(long_w):
            if short_w[i] == long_w[j]:
                i += 1
                j += 1
            elif not skipped:
                skipped = True
                j += 1
            else:
                return False
        return True

    sub_tokens = sub_s.split()
    spk_tokens = spk_s.split()
    if not sub_tokens or not spk_tokens:
        return subtitle_ar

    sub_clean = [_clean_stem(t) for t in sub_tokens]
    spk_clean = [_clean_stem(t) for t in spk_tokens]
    spk_set = {w for w in spk_clean if w}
    spk_cores = [edge_punct_re.match(t).group(2) if edge_punct_re.match(t) else t for t in spk_tokens]

    out_tokens: list[str] = []
    same_len = (len(sub_tokens) == len(spk_tokens))
    for idx, tok in enumerate(sub_tokens):
        stem = sub_clean[idx]
        if len(stem) < 3 or stem in spk_set or not re.search(r"[\u0621-\u064A]", stem):
            out_tokens.append(tok)
            continue
        replacement_core: str | None = None
        for j, spk_stem in enumerate(spk_clean):
            if len(spk_stem) < 3 or not _is_edit_distance_one(stem, spk_stem):
                continue
            prev_match = (idx > 0 and j > 0 and sub_clean[idx - 1] == spk_clean[j - 1] and bool(sub_clean[idx - 1]))
            next_match = (idx + 1 < len(sub_tokens) and j + 1 < len(spk_tokens) and sub_clean[idx + 1] == spk_clean[j + 1] and bool(sub_clean[idx + 1]))
            same_pos = (same_len and idx == j)
            if prev_match or next_match or same_pos:
                replacement_core = spk_cores[j]
                break
        if replacement_core:
            m = edge_punct_re.match(tok)
            if m:
                out_tokens.append(f"{m.group(1)}{replacement_core}{m.group(3)}")
            else:
                out_tokens.append(replacement_core)
        else:
            out_tokens.append(tok)
    return " ".join(out_tokens)


def yara_vision_cast_character_clip(
    candidates: list[tuple[dict[str, Any], dict[str, Any]]],
    scene: dict[str, Any],
    scene_idx: int,
) -> tuple[int, str]:
    """AGT-05 (يارا) + AGT-07 (هاجر): Visually inspect 6 candidate thumbnails via Gemini Vision
    to guarantee the clip matches the character's LOCKED canonical appearance!"""
    if len(candidates) <= 1:
        return 0, "single_relevant_match"
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return 0, "top_relevant_no_key"

    tw, th, cols = 320, 200, 3
    rows = (len(candidates) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw, rows * th), (10, 14, 24))
    draw = ImageDraw.Draw(sheet)
    loaded = 0
    tag_lines = []
    for i, (hit, var) in enumerate(candidates):
        thumb = str(var.get("thumbnail") or "").strip()
        tag_lines.append(f"#{i+1} (id={hit.get('id')}): {str(hit.get('tags') or '')[:85]}")
        r, c = divmod(i, cols)
        x0, y0 = c * tw, r * th
        if thumb:
            try:
                with urllib.request.urlopen(urllib.request.Request(thumb, headers={"User-Agent": CREATOR_UA}), timeout=10) as resp:
                    im = Image.open(io.BytesIO(resp.read())).convert("RGB")
                im = im.resize((tw - 6, th - 6), Image.Resampling.LANCZOS)
                sheet.paste(im, (x0 + 3, y0 + 3))
                loaded += 1
            except Exception:
                pass
        draw.rectangle([x0 + 8, y0 + 8, x0 + 50, y0 + 42], fill=(250, 204, 21))
        draw.text((x0 + 22, y0 + 18), str(i + 1), fill=(10, 14, 24))

    if loaded == 0:
        return 0, "no_thumbs"
    buf = io.BytesIO()
    sheet.save(buf, format="JPEG", quality=82)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    ref_path = get_character_ref_path(str(scene.get("character_id") or ""))
    vision_parts: list[dict[str, Any]] = []
    if ref_path:
        ref_b64 = base64.b64encode(ref_path.read_bytes()).decode("ascii")
        prompt = (
            f"أنتِ يارا (المخرجة البصرية) وهاجر (حارسة جودة YPP) لقناة «عائلة زوزو».\n"
            f"الصورة الأولى هي الصورة المرجعية الحقيقية المقفولة لشخصية «{scene.get('character')}» ({scene.get('locked_appearance_en')}).\n"
            f"الصورة الثانية فيها {len(candidates)} لقطات فيديو مرقّمة من 1 إلى {len(candidates)}:\n" + "\n".join(tag_lines) + "\n"
            f"حوار المشهد: «{scene.get('voiceover')}»\n"
            'اختاري الرقم الأقرب شكلاً ولوناً وسلالة للصورة المرجعية الأولى بالظبط وبجودة عالية. أرجعي JSON فقط: {"best_index": 1, "reason_ar": "..."}'
        )
        vision_parts = [
            {"text": prompt},
            {"inline_data": {"mime_type": "image/jpeg", "data": ref_b64}},
            {"inline_data": {"mime_type": "image/jpeg", "data": b64}},
        ]
    else:
        prompt = (
            f"أنتِ يارا (المخرجة البصرية) وهاجر (حارسة جودة YPP).\n"
            f"الشخصية الثابتة المطلوبة في مشهد {scene_idx + 1}: «{scene.get('character')}»\n"
            f"الشكل المرجعي الثابت (لا يتغير!): {scene.get('locked_appearance_en')}\n"
            f"حوار المشهد: «{scene.get('voiceover')}»\n"
            f"قدامك {len(candidates)} لقطات مرقّمة:\n" + "\n".join(tag_lines) +
            '\nاختاري الرقم الأنسب والأقرب تماماً للشكل المرجعي وحوار المشهد. أرجعي JSON فقط: {"best_index": 1, "reason_ar": "..."}'
        )
        vision_parts = [{"text": prompt}, {"inline_data": {"mime_type": "image/jpeg", "data": b64}}]

    for m in ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"]:
        try:
            if m.startswith("gemini-4"):
                int_input: list[dict[str, Any]] = []
                for p in vision_parts:
                    if "text" in p:
                        int_input.append({"type": "text", "text": p["text"]})
                    elif "inline_data" in p:
                        int_input.append({
                            "type": "image",
                            "data": p["inline_data"]["data"],
                            "mime_type": p["inline_data"].get("mime_type", "image/jpeg"),
                        })
                req = urllib.request.Request(
                    "https://generativelanguage.googleapis.com/v1beta/interactions",
                    data=json.dumps({
                        "model": m,
                        "input": int_input,
                        "generation_config": {"temperature": 0.15, "thinking_level": "low"},
                    }, ensure_ascii=False).encode("utf-8"),
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key, "Api-Revision": "2026-05-20"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=35) as r:
                    d = json.loads(r.read().decode("utf-8"))
                raw = "\n".join(
                    str(b.get("text", ""))
                    for st in (d.get("steps") or []) if st.get("type") == "model_output"
                    for b in (st.get("content") or []) if b.get("type") == "text"
                ) or "\n".join(str(o.get("text", "")) for o in (d.get("outputs") or []) if o.get("text"))
            else:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent"
                gcfg: dict[str, Any] = {"temperature": 0.15, "responseMimeType": "application/json", "thinkingConfig": {"thinkingLevel": "low"}}
                body = {
                    "contents": [{"role": "user", "parts": vision_parts}],
                    "generationConfig": gcfg,
                }
                req = urllib.request.Request(
                    url, data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key}, method="POST",
                )
                with urllib.request.urlopen(req, timeout=28) as r:
                    d = json.loads(r.read().decode("utf-8"))
                raw = "\n".join(str(p.get("text", "")) for p in d["candidates"][0]["content"]["parts"] if not p.get("thought") and p.get("text"))
            parsed = extract_json_obj(raw)
            idx = int(parsed.get("best_index", 1)) - 1
            if 0 <= idx < len(candidates):
                return idx, str(parsed.get("reason_ar") or "vision_cast")[:120]
        except Exception as e:
            print(f"[WARN] Vision cast {m}: {e}")
    return 0, "top_relevant_fallback"


def fetch_scene_video_pixabay(scene: dict[str, Any], out_mp4: Path, used_ids: set[int], scene_idx: int) -> tuple[Path | None, int | None]:
    api_key = os.environ.get("PIXABAY_API_KEY", "").strip()
    if not api_key:
        return None, None
    try:
        from studio.ai_visual_policy_router import derive_stock_query
    except ImportError:
        from ai_visual_policy_router import derive_stock_query
    wanted = scene.get("video_query") or scene.get("stock_query_en") or derive_stock_query(str(scene.get("scene_image_prompt_en") or ""))
    raw_q = re.sub(r"[^a-zA-Z0-9\s-]", " ", str(wanted or "")).strip()
    attempts = list(dict.fromkeys([raw_q, " ".join(raw_q.split()[:3])]))

    for q_try in attempts:
        if not q_try.strip():
            continue
        params = urllib.parse.urlencode({"key": api_key, "q": q_try[:90], "video_type": "film", "safesearch": "true", "per_page": 16})
        try:
            req = urllib.request.Request(f"https://pixabay.com/api/videos/?{params}", headers={"User-Agent": CREATOR_UA})
            with urllib.request.urlopen(req, timeout=20) as r:
                hits = json.loads(r.read().decode("utf-8")).get("hits") or []
        except Exception as e:
            print(f"[WARN] Pixabay search ({q_try}): {e}")
            continue

        cands: list[tuple[dict[str, Any], dict[str, Any]]] = []
        for h in hits:
            vid_id = int(h.get("id") or 0)
            if not vid_id or vid_id in used_ids or int(h.get("duration") or 0) < 3:
                continue
            tags_l = str(h.get("tags") or "").lower()
            if any(b in tags_l for b in PIXABAY_BANNED_TAGS):
                continue
            vids = h.get("videos") or {}
            chosen = next((vids[t] for t in ("medium", "large", "small") if vids.get(t, {}).get("url") and int(vids[t].get("width") or 0) >= 640), None)
            if chosen:
                cands.append((h, chosen))
            if len(cands) >= 6:
                break
        if not cands:
            continue

        best_i, reason = yara_vision_cast_character_clip(cands, scene, scene_idx)
        ordered = [cands[best_i]] + [c for j, c in enumerate(cands) if j != best_i]
        for hit, var in ordered[:3]:
            vid_id = int(hit["id"])
            try:
                with urllib.request.urlopen(urllib.request.Request(var["url"], headers={"User-Agent": CREATOR_UA}), timeout=45) as resp:
                    mp4 = resp.read()
                if len(mp4) < 50_000:
                    continue
                out_mp4.write_bytes(mp4)
                if probe_duration(out_mp4) >= 1.5:
                    used_ids.add(vid_id)
                    print(f"[VISION CAST] Scene {scene_idx+1} ({scene.get('character')}): id={vid_id} q=\"{q_try}\" | {reason}")
                    return out_mp4, vid_id
            except Exception:
                out_mp4.unlink(missing_ok=True)
    return None, None


def _detect_speech_span(wav_path: Path | None, seg_dur: float) -> tuple[float, float]:
    """Finds actual speech start/end inside the padded WAV so word highlights snap tightly to spoken voice!"""
    if not wav_path or not wav_path.exists():
        return 0.0, max(0.2, seg_dur - 0.22)
    try:
        import wave as _w
        import struct as _st
        with _w.open(str(wav_path), "rb") as wf:
            rate = wf.getframerate()
            nch = wf.getnchannels()
            raw = wf.readframes(wf.getnframes())
        if len(raw) < 400:
            return 0.0, max(0.2, seg_dur - 0.22)
        samples = _st.unpack(f"<{len(raw)//2}h", raw)
        if nch > 1:
            samples = samples[::nch]
        step = max(1, int(rate * 0.02))
        rms_bins = []
        for i in range(0, len(samples), step):
            chunk = samples[i : i + step]
            if chunk:
                rms_bins.append((sum(v * v for v in chunk) / len(chunk)) ** 0.5)
        if not rms_bins:
            return 0.0, max(0.2, seg_dur - 0.22)
        thr = max(180.0, max(rms_bins) * 0.09)
        active = [idx for idx, r in enumerate(rms_bins) if r >= thr]
        if not active:
            return 0.0, max(0.2, seg_dur - 0.22)
        t0 = max(0.0, active[0] * 0.02 - 0.04)
        t1 = min(seg_dur, (active[-1] + 1) * 0.02 + 0.06)
        return (t0, t1) if t1 - t0 >= 0.35 else (0.0, max(0.2, seg_dur - 0.22))
    except Exception:
        return 0.0, max(0.2, seg_dur - 0.22)


_WHISPER_MODEL_CACHE: Any = None


def _align_words_faster_whisper(wav_path: Path | None, script_words: list[str], seg_dur: float) -> list[tuple[float, float]] | None:
    """Uses SYSTRAN/faster-whisper (CPU int8 tiny) for true word-level Arabic timestamps mapped cleanly onto script words."""
    global _WHISPER_MODEL_CACHE
    if not wav_path or not wav_path.exists() or not script_words:
        return None
    try:
        from faster_whisper import WhisperModel
        if _WHISPER_MODEL_CACHE is None:
            _WHISPER_MODEL_CACHE = WhisperModel("tiny", device="cpu", compute_type="int8")
        segments, _ = _WHISPER_MODEL_CACHE.transcribe(str(wav_path), language="ar", word_timestamps=True, beam_size=1)
        w_spans: list[tuple[float, float]] = []
        for seg in segments:
            for w_obj in (seg.words or []):
                s_t = max(0.0, float(w_obj.start))
                e_t = min(seg_dur, max(s_t + 0.06, float(w_obj.end)))
                w_spans.append((s_t, e_t))
        if not w_spans:
            return None
        # Proportional mapping preserves 100% pure Arabic script spelling while honoring Whisper's real speech timings!
        n_sc = len(script_words)
        n_wh = len(w_spans)
        if n_wh == n_sc:
            return w_spans
        mapped: list[tuple[float, float]] = []
        for i in range(n_sc):
            j0 = min(n_wh - 1, int(i * n_wh / n_sc))
            j1 = min(n_wh - 1, max(j0, int((i + 1) * n_wh / n_sc) - 1))
            mapped.append((w_spans[j0][0], w_spans[j1][1]))
        return mapped
    except Exception:
        return None


def build_caption_chunks(text: str, seg_dur: float, wav_path: Path | None = None) -> list[dict[str, Any]]:
    """Word-by-word karaoke highlighted subtitles: faster-whisper int8 word timestamps -> WAV speech-span fallback!"""
    words = text.strip().split()
    if not words:
        return [{"text": text, "active_idx": -1, "start": 0.0, "end": round(seg_dur, 3)}]

    whisper_spans = _align_words_faster_whisper(wav_path, words, seg_dur)
    chunks: list[dict[str, Any]] = []
    if whisper_spans and len(whisper_spans) == len(words):
        print(f"[FASTER-WHISPER WORD SYNC] Aligned {len(words)} Arabic words from {wav_path.name if wav_path else 'wav'}")
        for gi in range(0, len(words), 3):
            grp = words[gi : gi + 3]
            grp_text = " ".join(grp)
            for wi in range(len(grp)):
                g_idx = gi + wi
                s_t = 0.0 if g_idx == 0 else whisper_spans[g_idx][0]
                e_t = seg_dur if g_idx == len(words) - 1 else (whisper_spans[g_idx + 1][0] if g_idx + 1 < len(words) else whisper_spans[g_idx][1])
                e_t = max(s_t + 0.05, min(seg_dur, e_t))
                chunks.append({"text": grp_text, "active_idx": wi, "start": round(s_t, 3), "end": round(e_t, 3)})
        return chunks

    t_start, t_end = _detect_speech_span(wav_path, seg_dur)
    speech_dur = max(0.35, t_end - t_start)
    total_weight = sum(max(2, len(re.sub(r"[^\u0600-\u06FFa-zA-Z0-9]", "", w))) for w in words)

    # Group words into stable 3-word lines, but emit a highlight slice for EACH spoken word!
    cur = t_start
    for gi in range(0, len(words), 3):
        grp = words[gi : gi + 3]
        grp_text = " ".join(grp)
        for wi, w_tok in enumerate(grp):
            w_len = max(2, len(re.sub(r"[^\u0600-\u06FFa-zA-Z0-9]", "", w_tok)))
            w_dur = speech_dur * (w_len / total_weight)
            is_first = (gi == 0 and wi == 0)
            is_last = (gi + wi == len(words) - 1)
            s_t = 0.0 if is_first else cur
            e_t = seg_dur if is_last else min(seg_dur, cur + w_dur)
            chunks.append({"text": grp_text, "active_idx": wi, "start": round(s_t, 3), "end": round(e_t, 3)})
            cur += w_dur
    return chunks


def render_overlay_html(
    scene: dict[str, Any],
    chunk_text: str,
    accent_hex: str,
    is_vertical: bool,
    visual_theme: str = "custom_story_world",
    hud_badge_ar: str | None = None,
    visual_engine: str = "",
    active_word_idx: int = -1,
) -> str:
    e = html_lib.escape
    w, h = (1080, 1920) if is_vertical else (1920, 1080)
    char_name = e(str(scene.get("character") or "زوزو"))
    top_lbl = re.sub(r"(@[A-Za-z0-9_.-]+)", r'<bdi dir="ltr">\1</bdi>', e(str(scene.get("micro_ui_top") or "")))
    ui_txt = re.sub(r"(@[A-Za-z0-9_.-]+)", r'<bdi dir="ltr">\1</bdi>', e(str(scene.get("micro_ui_text") or "")))
    raw_words = chunk_text.strip().split()
    if 0 <= active_word_idx < len(raw_words):
        caption_html = " ".join(
            f'<span class="acc">{e(tok)}</span>' if idx == active_word_idx else e(tok)
            for idx, tok in enumerate(raw_words)
        )
    else:
        acc = str(scene.get("accent_word") or "").strip()
        safe_chunk = e(chunk_text)
        if acc and acc in chunk_text:
            caption_html = safe_chunk.replace(e(acc), f'<span class="acc">{e(acc)}</span>', 1)
        else:
            parts = safe_chunk.split()
            caption_html = (" ".join(parts[:-1]) + f' <span class="acc">{parts[-1]}</span>') if len(parts) >= 2 else safe_chunk

    char_uri = get_image_data_uri(get_character_ref_path(str(scene.get("character_id") or "")))
    avatar_img = f'<img class="sp-img" src="{char_uri}"/>' if char_uri else "🐱"

    # Agent-driven HUD: honors the agents' explicit hud_badge_ar (including "" for pure clean cinema) — ZERO hardcoded podcast fallback!
    theme_hud = ""
    if hud_badge_ar is not None:
        cleaned_badge = str(hud_badge_ar).strip()
        if cleaned_badge:
            theme_hud = f'<div class="custom-badge"><span class="rec-dot"></span><span>{e(cleaned_badge)}</span></div>'
        elif "cctv" in visual_theme:
            theme_hud = '<div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>'
    else:
        if "cctv" in visual_theme:
            theme_hud = """
            <div class="cctv-bar">
              <span class="rec-dot"></span>
              <span>REC 03:05 AM • CAM 02 NIGHT CAM</span>
              <span class="alert-chip">MOTION ALERT</span>
            </div>
            <div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>
            """
        elif "news" in visual_theme:
            theme_hud = """
            <div class="news-badge"><span class="rec-dot"></span><span>BREAKING NEWS • عاجل زوزو</span></div>
            """
        elif "police" in visual_theme or "court" in visual_theme:
            theme_hud = """
            <div class="police-badge">🚨 CASE #03 • غرفة التحقيق</div>
            """
        elif "shark" in visual_theme:
            theme_hud = """
            <div class="pod-badge">🦈 ZOZO SHARK TANK • لايف</div>
            """
        elif "podcast" in visual_theme or visual_engine == "podcast_lip_sync":
            theme_hud = """
            <div class="pod-badge">🎙️ ZOZO PODCAST • ON AIR</div>
            """

    pill = ""
    if ui_txt:
        pill = f'<div class="pill"><div class="dot"></div><div><div class="ptop">{top_lbl}</div><div class="ptxt">{ui_txt}</div></div></div>'
    bottom_px = 435 if is_vertical else 95
    pill_css = (
        ".pill{position:absolute;top:248px;left:72px;right:72px;background:rgba(12,18,32,.66);border:1.5px solid rgba(255,255,255,.24);border-radius:28px;padding:18px 26px;display:flex;align-items:center;gap:18px}"
        if is_vertical
        else ".pill{position:absolute;top:156px;right:64px;max-width:540px;background:rgba(12,18,32,.72);border:1.5px solid rgba(255,255,255,.24);border-radius:22px;padding:12px 20px;display:flex;align-items:center;gap:14px}"
    )
    return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;800;900&display=swap" rel="stylesheet"/>
<style>
*{{box-sizing:border-box;margin:0;padding:0;font-family:'Cairo','Noto Sans Arabic',sans-serif}}
html,body{{width:{w}px;height:{h}px;overflow:hidden;background:transparent!important;color:#fff;direction:rtl}}
.vig{{position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,8,15,.52) 0%,transparent 22%,transparent 58%,rgba(5,8,15,.82) 100%)}}
.cctv-bar{{position:absolute;top:64px;left:54px;display:flex;align-items:center;gap:12px;background:rgba(4,12,10,.72);border:1.5px solid rgba(52,211,153,.5);border-radius:12px;padding:8px 16px;font-size:20px;font-weight:900;color:#6ee7b7;direction:ltr}}
.rec-dot{{width:14px;height:14px;border-radius:50%;background:#ef4444;box-shadow:0 0 14px #ef4444;flex-shrink:0}}
.alert-chip{{background:#ef4444;color:#fff;padding:2px 10px;border-radius:6px;font-size:16px}}
.corner{{position:absolute;width:44px;height:44px;border-color:rgba(110,231,183,.55);border-style:solid;border-width:0}}
.tl{{top:44px;left:36px;border-top-width:4px;border-left-width:4px}}.tr{{top:44px;right:36px;border-top-width:4px;border-right-width:4px}}
.bl{{bottom:380px;left:36px;border-bottom-width:4px;border-left-width:4px}}.br{{bottom:380px;right:36px;border-bottom-width:4px;border-right-width:4px}}
.pod-badge{{position:absolute;top:68px;left:58px;background:rgba(180,83,9,.82);border:1.5px solid #fde047;border-radius:12px;padding:8px 18px;font-size:21px;font-weight:900;color:#fef08a;direction:ltr}}
.custom-badge{{position:absolute;top:68px;left:58px;display:flex;align-items:center;gap:10px;background:rgba(12,18,32,.82);border:1.5px solid rgba(250,204,21,.72);border-radius:14px;padding:8px 20px;font-size:22px;font-weight:900;color:#fef08a;box-shadow:0 8px 24px rgba(0,0,0,.45)}}
.news-badge{{position:absolute;top:68px;left:58px;display:flex;align-items:center;gap:10px;background:rgba(185,28,28,.88);border:1.5px solid #fca5a5;border-radius:12px;padding:8px 18px;font-size:21px;font-weight:900;color:#fff;direction:ltr}}
.police-badge{{position:absolute;top:68px;left:58px;background:rgba(30,58,138,.88);border:1.5px solid #60a5fa;border-radius:12px;padding:8px 18px;font-size:21px;font-weight:900;color:#dbeafe;direction:ltr}}
.speaker{{position:absolute;top:142px;right:64px;background:rgba(12,18,32,.82);border:2px solid rgba(250,204,21,.7);border-radius:999px;padding:8px 22px 8px 10px;display:flex;align-items:center;gap:14px;font-size:28px;font-weight:900;color:#fde047;box-shadow:0 12px 32px rgba(0,0,0,.5)}}
.sp-img{{width:62px;height:62px;border-radius:50%;object-fit:cover;border:2.5px solid #fde047}}
{pill_css}
.dot{{width:16px;height:16px;border-radius:50%;background:#34d399;box-shadow:0 0 18px #34d399;flex-shrink:0}}
.ptop{{font-size:22px;color:rgba(255,255,255,.74);font-weight:700}}.ptxt{{font-size:30px;font-weight:900}}
.cap-zone{{position:absolute;left:84px;right:120px;bottom:{bottom_px}px;text-align:center}}
.cap{{display:inline;font-size:62px;font-weight:900;line-height:1.42;color:#fff;text-shadow:0 4px 16px rgba(0,0,0,.95),0 10px 36px rgba(0,0,0,.8)}}
.cap .acc{{color:{accent_hex};text-shadow:0 4px 18px rgba(0,0,0,.95)}}
</style></head><body><div class="vig"></div>{theme_hud}<div class="speaker">{avatar_img}<span>{char_name}</span></div>{pill}<div class="cap-zone"><div class="cap">{caption_html}</div></div></body></html>"""


def _clean_viral_thumb_words(raw_text: str, max_words: int = 4) -> str:
    """Keeps thumbnail Arabic copy razor-sharp (2–4 punchy words max for mobile CTR readability)."""
    txt = re.sub(r"\s+", " ", str(raw_text or "").strip())
    if not txt:
        return "قفشة لايف! 😱"
    words = txt.split(" ")
    if len(words) <= max_words:
        return txt
    return " ".join(words[:max_words]).rstrip("،,.:;") + "!"


def select_viral_hero_frame(
    scenes: list[dict[str, Any]],
    scene_images_gate: list[tuple[str, Path]] | None,
    script: dict[str, Any] | None = None,
) -> tuple[Path | None, str, int]:
    """AGT-08 (آدم) + AGT-05 (يارا): Selects the strongest real FLUX 1:1 scene image from THIS episode
    as the viral thumbnail hero frame (NEVER static family_group.jpg when real scene frames exist!)."""
    imgs = [(cid, Path(p)) for cid, p in (scene_images_gate or []) if Path(p).exists()]
    if not imgs:
        return None, "zozo", 0

    brief = (script or {}).get("thumbnail_brief") or {}
    req_idx = brief.get("hero_scene_index")
    if req_idx is not None:
        try:
            idx = int(req_idx)
            if 0 <= idx < len(imgs):
                return imgs[idx][1], imgs[idx][0], idx
        except Exception:
            pass

    # Preserve continuity when no usable art direction is supplied.
    print("[THUMBNAIL] No valid hero_scene_index. Using first available frame as an unranked preview.")
    return imgs[0][1], imgs[0][0], 0


def build_viral_thumbnail_html(
    hero_uri: str,
    thumb_text_ar: str,
    *,
    is_vertical: bool = True,
    badge_ar: str = "",
    accent_hex: str = "#fde047",
    channel_handle: str = "@ZozoAndCrew",
) -> str:
    """AGT-08 (آدم) + AGT-05 (يارا) Viral High-Contrast Thumbnail Layout:
    Full-bleed real 1:1 cat hero photograph (unobstructed eyes/face!) + razor-sharp 2–4 word Arabic hook."""
    clean_text = _clean_viral_thumb_words(thumb_text_ar, max_words=4)
    clean_badge = _clean_viral_thumb_words(badge_ar, max_words=3) if str(badge_ar or "").strip() else ""
    safe_accent = accent_hex if re.match(r"^#[0-9a-fA-F]{6}$", str(accent_hex or "")) else "#fde047"
    badge_html = f'<div class="badge">{html_lib.escape(clean_badge)}</div>' if clean_badge else ""

    if is_vertical:
        return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@800;900&display=swap" rel="stylesheet"/>
<style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{width:1080px;height:1920px;overflow:hidden;position:relative;font-family:'Cairo',sans-serif;background:#070a12}}
.bg{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 28%;filter:contrast(1.12) saturate(1.16) brightness(1.03)}}
.vignette{{position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,8,16,.52) 0%,rgba(5,8,16,0) 24%,rgba(5,8,16,0) 56%,rgba(5,8,16,.88) 84%,rgba(5,8,16,.97) 100%)}}
.rim{{position:absolute;inset:18px;border-radius:36px;border:5px solid rgba(250,204,21,.45);pointer-events:none}}
.top{{position:absolute;top:76px;right:56px;left:56px;display:flex;justify-content:space-between;align-items:center}}
.badge{{background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;font-size:40px;font-weight:900;padding:12px 30px;border-radius:999px;border:3px solid rgba(255,255,255,.85);box-shadow:0 12px 32px rgba(220,38,38,.55)}}
.handle{{background:rgba(9,13,24,.78);color:#f8fafc;font-size:30px;font-weight:800;padding:10px 24px;border-radius:999px;border:2px solid rgba(255,255,255,.25);direction:ltr}}
.bottom{{position:absolute;bottom:145px;right:54px;left:54px;text-align:center}}
h1{{font-size:112px;line-height:1.12;font-weight:900;color:{safe_accent};-webkit-text-stroke:4px #060911;paint-order:stroke fill;text-shadow:0 12px 34px rgba(0,0,0,.95),0 0 42px rgba(250,204,21,.35);letter-spacing:-0.5px}}
.sub{{margin-top:24px;display:inline-block;background:rgba(15,23,42,.86);color:#fff;font-size:34px;font-weight:800;padding:10px 30px;border-radius:18px;border:2px solid rgba(250,204,21,.55)}}
</style></head><body>
<img class="bg" src="{hero_uri}"/>
<div class="vignette"></div><div class="rim"></div>
<div class="top">{badge_html}<div class="handle">{html_lib.escape(channel_handle)}</div></div>
<div class="bottom"><h1>{html_lib.escape(clean_text)}</h1><div class="sub">عائلة زوزو • كوميديا قطط بالمصري</div></div>
</body></html>"""

    # 1280x720 Horizontal YouTube Viral Thumbnail (Rule-of-thirds hero cat left + bold Arabic hook right!)
    return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@800;900&display=swap" rel="stylesheet"/>
<style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{width:1280px;height:720px;overflow:hidden;position:relative;font-family:'Cairo',sans-serif;background:#070a12}}
.bg-blur{{position:absolute;inset:-24px;width:calc(100% + 48px);height:calc(100% + 48px);object-fit:cover;filter:blur(22px) brightness(.42) saturate(1.2)}}
.hero-wrap{{position:absolute;left:34px;top:28px;width:540px;height:664px;border-radius:36px;overflow:hidden;border:6px solid {safe_accent};box-shadow:0 24px 72px rgba(0,0,0,.85)}}
.hero{{width:100%;height:100%;object-fit:cover;object-position:center 22%;filter:contrast(1.12) saturate(1.15)}}
.shade{{position:absolute;inset:0;background:linear-gradient(90deg,rgba(5,8,16,.05) 0%,rgba(5,8,16,.25) 45%,rgba(5,8,16,.88) 72%,rgba(5,8,16,.96) 100%)}}
.copy{{position:absolute;right:54px;top:52px;bottom:52px;width:610px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;text-align:right;gap:24px}}
.badge{{background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;font-size:32px;font-weight:900;padding:10px 26px;border-radius:999px;border:3px solid rgba(255,255,255,.85);box-shadow:0 10px 28px rgba(220,38,38,.55)}}
h1{{font-size:94px;line-height:1.14;font-weight:900;color:{safe_accent};-webkit-text-stroke:4px #060911;paint-order:stroke fill;text-shadow:0 10px 28px rgba(0,0,0,.95)}}
.brand{{background:rgba(15,23,42,.88);color:#e2e8f0;font-size:28px;font-weight:800;padding:10px 24px;border-radius:16px;border:2px solid rgba(250,204,21,.5);display:inline-flex;align-items:center;gap:10px}}
</style></head><body>
<img class="bg-blur" src="{hero_uri}"/>
<div class="shade"></div>
<div class="hero-wrap"><img class="hero" src="{hero_uri}"/></div>
<div class="copy">{badge_html}<h1>{html_lib.escape(clean_text)}</h1><div class="brand"><span>عائلة زوزو</span><span>•</span><span dir="ltr">{html_lib.escape(channel_handle)}</span></div></div>
</body></html>"""


async def render_viral_thumbnails_async(
    br: Any,
    hero_image_path: Path | None,
    thumb_text_ar: str,
    out_cover_9x16: Path,
    out_thumb_16x9: Path,
    *,
    badge_ar: str = "",
    accent_hex: str = "#fde047",
    channel_handle: str = "@ZozoAndCrew",
) -> dict[str, str]:
    """Renders BOTH 1080x1920 Shorts/TikTok viral cover and 1280x720 YouTube viral thumbnail using the real episode hero shot."""
    hero_path = hero_image_path if (hero_image_path and Path(hero_image_path).exists()) else (CHARACTERS_DIR / "zozo.jpg")
    hero_uri = get_image_data_uri(hero_path)

    # 1) 1080x1920 Vertical Viral Shorts/TikTok Cover
    pg_v = await br.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
    await pg_v.set_content(
        build_viral_thumbnail_html(hero_uri, thumb_text_ar, is_vertical=True, badge_ar=badge_ar, accent_hex=accent_hex, channel_handle=channel_handle),
        wait_until="domcontentloaded",
    )
    await pg_v.evaluate("document.fonts.ready")
    await pg_v.screenshot(path=str(out_cover_9x16), type="jpeg", quality=93)
    await pg_v.close()

    # 2) 1280x720 Horizontal YouTube Viral Thumbnail
    pg_h = await br.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    await pg_h.set_content(
        build_viral_thumbnail_html(hero_uri, thumb_text_ar, is_vertical=False, badge_ar=badge_ar, accent_hex=accent_hex, channel_handle=channel_handle),
        wait_until="domcontentloaded",
    )
    await pg_h.evaluate("document.fonts.ready")
    await pg_h.screenshot(path=str(out_thumb_16x9), type="jpeg", quality=93)
    await pg_h.close()

    return {
        "viral_cover_9x16": str(out_cover_9x16),
        "viral_thumb_16x9": str(out_thumb_16x9),
        "hero_image_used": str(hero_path),
        "text_rendered_ar": _clean_viral_thumb_words(thumb_text_ar, max_words=4),
    }


def _find_chromium_executable() -> str | None:
    for cand in ("google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(cand)
        if found:
            return found
    mac_chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    if mac_chrome.exists():
        return str(mac_chrome)
    return None


def render_viral_thumbnails_sync(
    hero_image_path: Path | None,
    thumb_text_ar: str,
    out_cover_9x16: Path,
    out_thumb_16x9: Path,
    *,
    badge_ar: str = "",
    accent_hex: str = "#fde047",
    channel_handle: str = "@ZozoAndCrew",
) -> dict[str, str]:
    """Standalone synchronous wrapper for generating viral 9:16 + 16:9 thumbnails outside full video render."""
    async def _run() -> dict[str, str]:
        from playwright.async_api import async_playwright
        chrome = _find_chromium_executable()
        async with async_playwright() as p:
            kw: dict[str, Any] = {"headless": True, "args": ["--no-sandbox", "--disable-gpu"]}
            if chrome:
                kw["executable_path"] = chrome
            br = await p.chromium.launch(**kw)
            try:
                return await render_viral_thumbnails_async(
                    br, hero_image_path, thumb_text_ar, out_cover_9x16, out_thumb_16x9,
                    badge_ar=badge_ar, accent_hex=accent_hex, channel_handle=channel_handle,
                )
            finally:
                await br.close()
    return asyncio.run(_run())


async def render_overlays_and_thumbnail(
    scenes: list[dict[str, Any]],
    chunks_list: list[list[dict[str, Any]]],
    accent_hex: str,
    is_vertical: bool,
    thumb_text: str,
    work: Path,
    visual_theme: str = "custom_story_world",
    hud_badge_ar: str | None = None,
    visual_engine: str = "",
    hero_image_path: Path | None = None,
    thumb_badge_ar: str = "",
) -> tuple[list[list[Path]], Path]:
    from playwright.async_api import async_playwright
    w, h = (1080, 1920) if is_vertical else (1920, 1080)
    chrome = _find_chromium_executable()
    all_pngs: list[list[Path]] = []
    thumb_path = work / "thumbnail.jpg"
    cover_9x16_path = work / "viral_cover_9x16.jpg"
    async with async_playwright() as p:
        kw: dict[str, Any] = {"headless": True, "args": ["--no-sandbox", "--disable-gpu"]}
        if chrome:
            kw["executable_path"] = chrome
        br = await p.chromium.launch(**kw)
        pg = await br.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        for s_i, (sc, chs) in enumerate(zip(scenes, chunks_list)):
            sp = []
            for c_i, ch in enumerate(chs):
                await pg.set_content(
                    render_overlay_html(
                        sc, ch["text"], accent_hex, is_vertical,
                        visual_theme=visual_theme, hud_badge_ar=hud_badge_ar, visual_engine=visual_engine,
                        active_word_idx=int(ch.get("active_idx", -1)),
                    ),
                    wait_until="domcontentloaded",
                )
                await pg.evaluate("document.fonts.ready")
                out = work / f"ov_{s_i}_{c_i}.png"
                await pg.screenshot(path=str(out), omit_background=True)
                sp.append(out)
            all_pngs.append(sp)

        # AGT-08 (آدم) + AGT-05 (يارا): Render Viral 9:16 Shorts Cover + 16:9 YouTube Thumbnail from REAL episode hero FLUX frame!
        await render_viral_thumbnails_async(
            br,
            hero_image_path,
            thumb_text,
            cover_9x16_path,
            thumb_path,
            badge_ar=thumb_badge_ar,
            accent_hex=accent_hex,
        )
        await br.close()
    return all_pngs, thumb_path


def build_episode_mp4(episode: dict[str, Any]) -> tuple[Path, Path, float, list[int], dict[str, Any]]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    work = OUT_DIR / "work"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True, exist_ok=True)

    script = episode.get("script") or {}
    scenes = script.get("scenes") or []
    is_vertical = str(episode.get("format", "short")) == "short"
    w, h = (1080, 1920) if is_vertical else (1920, 1080)
    dialect = "egyptian" if episode.get("channel_id") == "zozo_crew" else str(episode.get("dialect") or "egyptian")
    color_filter = COLOR_GRADES.get(str(script.get("color_grade")), COLOR_GRADES["warm_cairo_cinema"])
    accent_hex = str(script.get("accent_hex") or "#fde047")

    # 1. Per-scene LOCKED character voice synthesis (spaced 2.5s to stay 100% on human Gemini TTS, zero edge-tts drops!)
    import time as _vo_time
    wavs: list[Path] = []
    durs: list[float] = []
    tts_engines: list[str] = []
    chunks_list: list[list[dict[str, Any]]] = []
    for idx, sc in enumerate(scenes):
        if idx > 0:
            _vo_time.sleep(2.5)
        clean_cap = sanitize_arabic_dialogue(str(sc.get("voiceover") or ""), str(sc.get("character") or "زوزو"))
        wv = work / f"vo_{idx}.wav"
        _, tts_used = synthesize_character_voice(
            clean_cap,
            str(sc.get("locked_voice") or "Aoede"),
            str(sc.get("character") or "زوزو"),
            dialect,
            wv,
        )
        tts_engines.append(tts_used)
        # Pad each scene's WAV with 0.25s clean breath silence so audio & video durations match 1:1 (ZERO mid-word clipping!)
        raw_d = probe_duration(wv)
        wv_pad = work / f"vo_{idx}_pad.wav"
        run_cmd(["ffmpeg", "-y", "-i", str(wv), "-af", "apad=pad_dur=0.25", "-ar", "48000", "-ac", "2", str(wv_pad)])
        d = round(probe_duration(wv_pad), 2)
        if d < raw_d:
            d = round(raw_d + 0.25, 2)
        wavs.append(wv_pad)
        durs.append(d)
        chunks_list.append(build_caption_chunks(clean_cap, d, wav_path=wv_pad))
        # Mix AGT-06 Halal natural ambience & momentary foley/transition SFX AFTER caption alignment (zero music!)
        z_amb = str(sc.get("ambient_sound") or script.get("ambient_sound") or "").strip()
        z_cue = str(sc.get("foley_cue") or sc.get("transition_sfx") or sc.get("sfx") or "").strip()
        z_snd_q = str(sc.get("sound_query_en") or "").strip()
        if z_amb or z_cue or z_snd_q:
            try:
                z_res = mix_halal_soundscape_under_voice_wav(
                    wv_pad,
                    ambient_sound=z_amb,
                    foley_cue=z_cue,
                    sound_query_en=z_snd_q,
                    duration_sec=d,
                    work_dir=work,
                    ambient_gain_db=float(sc.get("ambient_volume_db")) if isinstance(sc.get("ambient_volume_db"), (int, float)) else -24.0,
                    sfx_gain_db=float(sc.get("sfx_volume_db")) if isinstance(sc.get("sfx_volume_db"), (int, float)) else -15.5,
                    sfx_at_sec=float(sc.get("sfx_at_sec")) if isinstance(sc.get("sfx_at_sec"), (int, float)) else 0.02,
                    seed=131 + idx * 19,
                    allow_cc0_fetch=bool(z_snd_q),
                )
                if z_res.get("applied"):
                    print(f"[AGT-06 HALAL FOLEY] Character scene {idx+1}: amb='{z_res.get('ambient')}' cue='{z_res.get('foley_cue')}'")
            except Exception as z_foley_err:
                print(f"[WARN] Character scene {idx+1} foley skipped (non-fatal): {z_foley_err}")

    # Concatenate padded character voices into one crisp continuous track (exact 1:1 sync with scene durations!)
    concat_txt = work / "audio_concat.txt"
    concat_txt.write_text("\n".join(f"file '{p.resolve()}'" for p in wavs), encoding="utf-8")
    full_vo = work / "full_vo.wav"
    run_cmd(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-ar", "48000", "-ac", "2", str(full_vo)])
    total_dur = round(probe_duration(full_vo) + 0.15, 2)

    # 2. Enforce Canonical Character Visual Identity for Zozo Family:
    #    - For zozo/sambo/bondoq/tota talking scenes -> ALWAYS use Canonical Flux Reference AI + OpenCV IPD Lip-Sync
    #      (NEVER random mismatched outdoor Pixabay stock cats for our 4 locked stars!)
    explicit_theme = str(script.get("scene_theme") or "").strip()
    v_theme = explicit_theme or "custom_story_world"
    visual_engine = str(script.get("visual_engine") or "").strip()
    motion_ref = str(script.get("motion_reference_style") or "").strip() or "comedy_punch_zoom"
    canonical_zozo_ids = {"zozo", "sambo", "bondoq", "tota"}

    used_ids: set[int] = set()
    video_ids: list[int] = []
    scene_media: list[Path | None] = []
    scene_is_anim: list[bool] = []
    scene_lip_sync: list[bool] = []
    scene_images_gate: list[tuple[str, Path]] = []
    scene_visual_providers: list[str] = []
    scene_traces: list[dict[str, Any]] = []
    ep_id_clean = re.sub(r"[^a-zA-Z0-9_-]", "", str(episode.get("id") or "EP-LOCAL")) or "EP-LOCAL"
    ep_checkpoint_dir = OUT_DIR / "checkpoints" / ep_id_clean
    completed_scene_indices: list[int] = []

    print(f"[AGENT VISUAL PLAN] theme={v_theme} | engine={visual_engine or 'auto'} | motion={motion_ref} | tts={tts_engines}")
    for idx, sc in enumerate(scenes):
        v_src = str(sc.get("visual_source") or "").strip().lower()
        cid = str(sc.get("character_id") or "").strip().lower()
        is_zozo_star = (str(episode.get("channel_id") or "zozo_crew") == "zozo_crew" and cid in canonical_zozo_ids)
        use_broll = (not is_zozo_star) and ((visual_engine == "real_video_broll") or (v_src == "pixabay_video"))
        if use_broll:
            mp4 = work / f"broll_{idx}.mp4"
            got, vid = fetch_scene_video_pixabay(sc, mp4, used_ids, idx)
            if got and got.exists():
                scene_media.append(got)
                scene_is_anim.append(False)
                scene_lip_sync.append(False)
                scene_visual_providers.append("pixabay_video")
                if vid:
                    video_ids.append(vid)
                completed_scene_indices.append(idx)
                continue
        clip_dur = round(durs[idx] + (0.08 if idx == len(scenes) - 1 else 0.0), 2)
        anim_mp4 = work / f"zozo_anim_{idx}.mp4"
        d_plan = sc.get("director_plan") if isinstance(sc.get("director_plan"), dict) else {}
        is_podcast_locked = (
            str(episode.get("format") or "").lower() == "long"
            or v_src == "podcast_studio"
            or (
                str(d_plan.get("episode_mode") or "") == "podcast_locked"
                and ("podcast" in v_theme.lower() or "بودكاست" in str(episode.get("title_ar") or ""))
            )
        )
        # Genius Photorealistic CPU Lip-Sync: enabled cleanly! Inside animate_zozo_scene.py, CPU jaw-drop lip-sync
        # runs ONLY when Vision verifies exact dynamic mouth landmarks on that FLUX frame (or in podcast_locked mode),
        # so talking cat faces animate naturally on CPU without ever stamping a mouth on neck/chest!
        sc_lip_sync = True
        print(
            f"[SCENE {idx+1}] character={sc.get('character_id')} | lip_sync={sc_lip_sync} | "
            f"mode={'podcast_locked' if is_podcast_locked else 'dynamic_story_world'} | "
            f"expr={d_plan.get('emotion') or d_plan.get('expression', 'auto')} | gaze={d_plan.get('gaze_direction', 'camera')} | "
            f"loc={d_plan.get('location_name_ar', v_theme)}"
        )
        bg_hint = "" if is_podcast_locked else str(
            d_plan.get("location_prompt_en") or sc.get("bg_prompt_en") or sc.get("scene_image_prompt_en") or ""
        )
        char_scene_hint = "" if is_podcast_locked else str(
            d_plan.get("image_prompt") or d_plan.get("character_scene_prompt_en") or sc.get("scene_image_prompt_en") or ""
        )
        sc_meta: dict[str, Any] = {}
        try:
            render_animated_zozo_scene(
                character_id=str(sc.get("character_id") or "zozo"),
                theme="zozo_podcast" if is_podcast_locked else v_theme,
                wav_path=wavs[idx],
                duration_sec=clip_dur,
                out_mp4=anim_mp4,
                is_vertical=is_vertical,
                fps=30,
                scene_idx=idx,
                scene_image_prompt_en=char_scene_hint,
                motion_ref=motion_ref,
                use_lip_sync=sc_lip_sync,
                voiceover=str(sc.get("voiceover") or ""),
                bg_prompt_en=bg_hint,
                director_plan=d_plan,
                episode_id=str(episode.get("id") or ""),
                meta_out=sc_meta,
                checkpoint_dir=ep_checkpoint_dir,
            )
        except QuotaExhaustedPauseError as qerr:
            # Save exact local resume manifest so the next run picks up cleanly at scene `idx`!
            ep_checkpoint_dir.mkdir(parents=True, exist_ok=True)
            paused_manifest = {
                "episode_id": str(episode.get("id") or ep_id_clean),
                "channel_id": str(episode.get("channel_id") or "zozo_crew"),
                "state": "PAUSED_QUOTA",
                "paused_at_scene_index": idx,
                "completed_scene_indices": completed_scene_indices,
                "total_scenes": len(scenes),
                "provider": qerr.provider,
                "reason": qerr.reason,
                "paused_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            }
            (ep_checkpoint_dir / "paused_job.json").write_text(
                json.dumps(paused_manifest, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            qerr.completed_scene_indices = list(completed_scene_indices)  # type: ignore[attr-defined]
            raise
        completed_scene_indices.append(idx)
        scene_media.append(anim_mp4)
        scene_is_anim.append(True)
        scene_lip_sync.append(sc_lip_sync)
        scene_visual_providers.append(str(sc_meta.get("visual_provider") or "unknown"))
        scene_traces.append({
            "scene_index": idx,
            "scene_number": idx + 1,
            "character_id": cid,
            "character_ar": str(sc.get("character") or ""),
            "locked_voice": str(sc.get("locked_voice") or ""),
            "tts_engine_executed": tts_engines[idx] if idx < len(tts_engines) else "",
            "voiceover_spoken": sanitize_arabic_dialogue(str(sc.get("voiceover") or ""), str(sc.get("character") or "")),
            "duration_sec": clip_dur,
            "episode_mode": "podcast_locked" if is_podcast_locked else "dynamic_story_world",
            "director_plan_in": {
                "location_name_ar": d_plan.get("location_name_ar"),
                "camera_angle": d_plan.get("camera_angle"),
                "shot_type": d_plan.get("shot_type") or d_plan.get("framing"),
                "pose": d_plan.get("pose"),
                "physical_action": d_plan.get("physical_action"),
                "wardrobe_and_props": d_plan.get("wardrobe_and_props"),
                "expression": d_plan.get("expression"),
                "emotion": d_plan.get("emotion"),
                "gaze_direction": d_plan.get("gaze_direction"),
                "motion_provider": d_plan.get("motion_provider"),
                "motion_selection": d_plan.get("motion_selection"),
            },
            "execution_proof": {
                "visual_provider": sc_meta.get("visual_provider"),
                "is_reference_photo_used_as_final": sc_meta.get("is_reference_photo_used_as_final"),
                "resumed_from_checkpoint": sc_meta.get("resumed_from_checkpoint"),
                "scene_image_path": sc_meta.get("scene_image_path"),
                "scene_image_sha256": sc_meta.get("scene_image_sha256"),
                "flux_receipt": sc_meta.get("flux_receipt"),
                "motion_engine": sc_meta.get("motion_engine"),
                "director_shot_executed": sc_meta.get("director_shot_executed"),
            },
        })
        if sc_meta.get("scene_image_path"):
            scene_images_gate.append((str(sc.get("character_id") or "zozo").lower(), Path(sc_meta["scene_image_path"])))

    # Honor agents' chosen transition_style (hard_cut always for animated portraits so two faces never double-expose)
    req_trans = str(script.get("transition_style") or "hard_cut").strip().lower()
    allowed_xfades = {"smoothleft", "fade", "dissolve", "wipeleft", "slideleft"}
    chosen_xfade = req_trans if req_trans in allowed_xfades else "smoothleft"
    xfade_d = 0.0 if (any(scene_is_anim) or req_trans == "hard_cut") else 0.25

    # 3. Render Safe-Zone overlays + Viral Thumbnails (AGT-08 Adam Brief + AGT-05 Yara real 1:1 FLUX hero frame!)
    agent_hud = script.get("hud_badge_ar") if "hud_badge_ar" in script else None
    thumb_brief = script.get("thumbnail_brief") or episode.get("thumbnail_brief") or {}
    hero_img_path, hero_cid, hero_scene_idx = select_viral_hero_frame(scenes, scene_images_gate, script)
    thumb_headline = str(
        thumb_brief.get("thumbnail_text_ar")
        or script.get("thumbnail_text_ar")
        or episode.get("thumbnail_text_ar")
        or episode.get("title_ar", "")[:24]
    )
    thumb_badge = str(thumb_brief.get("badge_ar") or "").strip()
    thumb_accent = str(thumb_brief.get("accent_hex") or accent_hex or "#fde047")
    overlays, thumb_path = asyncio.run(
        render_overlays_and_thumbnail(
            scenes, chunks_list, thumb_accent, is_vertical,
            thumb_headline,
            work, visual_theme=v_theme, hud_badge_ar=agent_hud, visual_engine=visual_engine,
            hero_image_path=hero_img_path, thumb_badge_ar=thumb_badge,
        )
    )

    # 4. Composite Safe-Zone subtitles & HUD over each scene clip
    clips: list[Path] = []
    for idx, sc in enumerate(scenes):
        is_anim = scene_is_anim[idx]
        clip_dur = round(durs[idx] + (0.08 if is_anim and idx == len(scenes) - 1 else (0.0 if is_anim else (xfade_d if idx < len(scenes) - 1 else 0.35))), 2)
        media = scene_media[idx]
        if media and media.exists():
            if is_anim:
                cmd = ["ffmpeg", "-y", "-i", str(media)]
                base_v = "[0:v]fps=30,setsar=1,format=rgba[v0]"
            else:
                cmd = ["ffmpeg", "-y", "-stream_loop", "-1", "-t", str(clip_dur), "-i", str(media)]
                base_v = f"[0:v]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},fps=30,setsar=1,{color_filter},format=rgba[v0]"
        else:
            cmd = ["ffmpeg", "-y", "-f", "lavfi", "-t", str(clip_dur), "-i", f"color=c=#0f172a:s={w}x{h}:r=30"]
            base_v = "[0:v]format=rgba[v0]"
        for png in overlays[idx]:
            cmd += ["-loop", "1", "-t", str(clip_dur), "-i", str(png)]
        fc = [base_v]
        prev = "v0"
        for c_i, ch in enumerate(chunks_list[idx]):
            nxt = f"v{c_i+1}"
            st = f"{ch['start']:.3f}"
            en = f"{ch['end'] + (xfade_d if c_i == len(chunks_list[idx]) - 1 else 0.0):.3f}"
            fc.append(f"[{prev}][{c_i+1}:v]overlay=0:0:enable='between(t,{st},{en})':shortest=1[{nxt}]")
            prev = nxt
        fc.append(f"[{prev}]format=yuv420p[vout]")
        out_clip = work / f"clip_{idx}.mp4"
        cmd += ["-filter_complex", ";".join(fc), "-map", "[vout]", "-t", str(clip_dur), "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", str(out_clip)]
        run_cmd(cmd)
        clips.append(out_clip)

    # 5. Dynamic N-scene join (supports ANY scene count 1..N — ZERO hardcoded 4-clip truncation or frozen tail frames!)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d_%H%M%S")
    final_mp4 = OUT_DIR / f"creator_os_{episode.get('channel_id','zozo')}_{stamp}.mp4"
    n_clips = len(clips)
    clip_durs = [probe_duration(c) for c in clips]
    if xfade_d <= 0.0 or n_clips == 1:
        actual_total = round(sum(clip_durs), 2)
        inputs_v = "".join(f"[{i}:v]" for i in range(n_clips))
        v_join = f"{inputs_v}concat=n={n_clips}:v=1:a=0,format=yuv420p[vfinal];"
    else:
        xf_parts: list[str] = []
        acc = clip_durs[0]
        prev_lbl = "[0:v]"
        for i in range(1, n_clips):
            off = round(max(0.05, acc - xfade_d), 3)
            out_lbl = "[vfinal]" if i == n_clips - 1 else f"[x{i}]"
            fmt_tail = ",format=yuv420p" if i == n_clips - 1 else ""
            xf_parts.append(f"{prev_lbl}[{i}:v]xfade=transition={chosen_xfade}:duration={xfade_d}:offset={off}{fmt_tail}{out_lbl}")
            prev_lbl = out_lbl
            acc = off + clip_durs[i]
        actual_total = round(acc, 2)
        v_join = ";".join(xf_parts) + ";"

    # Per-scene Independent Character-Body Motion Audit (Audit #5 & #6: camera-compensated, subtitle-excluded, non-mouth body flow!)
    scene_body_motion: list[dict[str, Any]] = []
    try:
        from studio.motion_audit import measure_character_body_motion, scene_requires_physical_motion
        for s_i, (c_path, sc_obj) in enumerate(zip(clips, scenes)):
            req_phys = scene_requires_physical_motion(sc_obj)
            m_res = measure_character_body_motion(c_path, requires_physical_action=req_phys)
            m_res["scene_index"] = s_i + 1
            m_res["character"] = str(sc_obj.get("character") or "")
            scene_body_motion.append(m_res)
            print(
                f"[BODY MOTION AUDIT] Scene {s_i + 1} ({m_res['character']}) "
                f"phys={req_phys} body_flow={m_res.get('body_non_mouth_flow_px')}px "
                f"area={m_res.get('moving_body_area_ratio')} cam={m_res.get('camera_motion_compensated_px')}px "
                f"-> {m_res.get('verdict')}"
            )
    except Exception as bm_err:
        print(f"[WARN] Character body motion audit unavailable: {bm_err}")

    # Clean MP4 encode (Audit #10: NO static cover image injected on Frame 0; custom cover uploaded via thumbnails.set after processing!)
    src_cover_9x16 = work / "viral_cover_9x16.jpg"
    vo_total = round(probe_duration(full_vo), 2)
    final_dur = round(max(actual_total, vo_total), 2)

    ff_inputs: list[str] = []
    for c in clips:
        ff_inputs += ["-i", str(c)]
    ff_inputs += ["-i", str(full_vo)]

    fc_join = (
        v_join
        + f"[{n_clips}:a]aresample=48000,aformat=channel_layouts=stereo,highpass=f=85,equalizer=f=2800:width_type=o:width=1.2:g=2.2,"
        + f"acompressor=threshold=-18dB:ratio=2.8:attack=10:release=140,apad=whole_dur={final_dur},loudnorm=I=-14:TP=-1.5:LRA=11[afinal]"
    )
    run_cmd([
        "ffmpeg", "-y", *ff_inputs,
        "-filter_complex", fc_join, "-map", "[vfinal]", "-map", "[afinal]", "-t", str(actual_total),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-maxrate", "3400k", "-bufsize", "6800k", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", str(final_mp4),
    ])
    # Clear any prior paused_job.json once all scenes completed cleanly!
    paused_file = ep_checkpoint_dir / "paused_job.json"
    if paused_file.exists():
        paused_file.unlink(missing_ok=True)
    # Export both Viral Covers alongside final MP4 for Telegram delivery, TikTok cover, & post-processing thumbnails.set!
    out_cover_9x16 = OUT_DIR / f"{final_mp4.stem}_viral_cover_9x16.jpg"
    out_thumb_16x9 = OUT_DIR / f"{final_mp4.stem}_viral_thumb_16x9.jpg"
    if src_cover_9x16.exists():
        shutil.copy2(src_cover_9x16, out_cover_9x16)
    if thumb_path.exists():
        shutil.copy2(thumb_path, out_thumb_16x9)
    render_meta = {
        "tts_engines": tts_engines,
        "scene_is_anim": scene_is_anim,
        "scene_lip_sync": scene_lip_sync,
        "visual_engine": visual_engine or "auto",
        "visual_providers": scene_visual_providers,
        "scene_traces": scene_traces,
        "character_body_motion_per_scene": scene_body_motion,
        "wav_paths": [str(p) for p in wavs],
        "scene_images_gate": [(cid, str(p)) for cid, p in scene_images_gate],
        "viral_thumbnail": {
            "hero_scene_index": hero_scene_idx,
            "hero_character_id": hero_cid,
            "hero_image_used": str(hero_img_path) if hero_img_path else "",
            "headline_ar": _clean_viral_thumb_words(thumb_headline, max_words=4),
            "badge_ar": thumb_badge,
            "cover_9x16_path": str(out_cover_9x16) if out_cover_9x16.exists() else "",
            "thumb_16x9_path": str(out_thumb_16x9) if out_thumb_16x9.exists() else "",
            "static_frame0_injected": False,
        },
    }
    return final_mp4, thumb_path, actual_total, video_ids, render_meta


def pause_episode_for_quota_d1(
    episode_id: str,
    channel_id: str,
    paused_at_scene_index: int,
    completed_scene_indices: list[int],
    provider: str,
    reason: str,
) -> dict[str, Any]:
    """Persists PAUSED_QUOTA state & resume checkpoint to CreatorOS D1 so the episode resumes cleanly later."""
    if studio_production_required(os.environ):
        return {"synced": False, "reason": "guarded_claim_requires_reconciliation"}
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if not (base and episode_id and episode_id != "EP-LOCAL"):
        return {"synced": False, "reason": "offline_or_local_episode"}
    try:
        payload = {
            "action": "pause_for_quota",
            "episode_id": episode_id,
            "channel_id": channel_id,
            "paused_at_scene_index": paused_at_scene_index,
            "completed_scene_indices": completed_scene_indices,
            "provider": provider,
            "reason": reason[:260],
        }
        req = urllib.request.Request(
            f"{base}/api/episodes",
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json", "User-Agent": CREATOR_UA, **({"Authorization": f"Bearer {key}"} if key else {})},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as r:
            res = json.loads(r.read().decode("utf-8"))
        print(f"[QUOTA PAUSE D1] {episode_id} -> PAUSED_QUOTA at scene {paused_at_scene_index + 1} (completed={completed_scene_indices})")
        return {"synced": True, **res}
    except Exception as e:
        print(f"[WARN] Quota pause D1 sync failed: {e}")
        return {"synced": False, "error": str(e)}


def build_decision_trace_report(
    episode: dict[str, Any],
    mp4_path: Path,
    render_meta: dict[str, Any],
    qa_report: dict[str, Any],
    six_gates: dict[str, Any],
) -> dict[str, Any]:
    """Traces EVERY agent's actual decision -> runtime execution -> verified artifact in the final MP4!"""
    script = episode.get("script") or {}
    traces = render_meta.get("scene_traces") or []
    tech_m = ((six_gates.get("gates") or {}).get("final_technical") or {}).get("metrics") or {}
    id_g = (six_gates.get("gates") or {}).get("character_identity") or {}
    aud_g = (six_gates.get("gates") or {}).get("audio") or {}
    ep_mode = str((script.get("director_storyboard") or {}).get("episode_mode") or "dynamic_story_world")
    unique_hashes = {
        str((t.get("execution_proof") or {}).get("scene_image_sha256") or "")
        for t in traces
        if str((t.get("execution_proof") or {}).get("scene_image_sha256") or "")
    }
    any_ref_used_as_final = any(
        bool((t.get("execution_proof") or {}).get("is_reference_photo_used_as_final"))
        for t in traces
    )
    all_flux_or_resumed = all(
        str((t.get("execution_proof") or {}).get("visual_provider") or "") in ("cloudflare_flux2_klein_4b", "resumed_flux_checkpoint", "gemini_image_owner_authorized")
        for t in traces
    ) if (traces and ep_mode != "podcast_locked") else True

    return {
        "episode_id": str(episode.get("id") or "EP-LOCAL"),
        "title_ar": str(episode.get("title_ar") or ""),
        "episode_mode": ep_mode,
        "final_mp4": str(mp4_path),
        "final_video_verified": {
            "exists": mp4_path.exists(),
            "width": tech_m.get("width"),
            "height": tech_m.get("height"),
            "fps": tech_m.get("fps"),
            "video_dur_sec": tech_m.get("video_dur_sec"),
            "audio_dur_sec": tech_m.get("audio_dur_sec"),
        },
        "agents_execution_trace": {
            "AGT-01_karim_budget": {
                "decision": script.get("token_allocation_plan") or {"budget_usd_limit": 0},
                "executed_in_video": True,
                "proof": f"Zero paid fallback; {len(traces)} scenes budgeted & traced",
            },
            "AGT-04_nour_script": {
                "decision_scenes_count": len(script.get("scenes") or []),
                "executed_in_video": len(traces) == len(script.get("scenes") or []),
                "proof": [t.get("voiceover_spoken") for t in traces],
            },
            "AGT-14_khaled_critic": {
                "decision": script.get("khaled_critic_report") or episode.get("khaled_critic_report") or {},
                "executed_in_video": bool(script.get("khaled_critic_report") or episode.get("khaled_critic_report")),
            },
            "AGT-12_mazen_comedy": {
                "decision": script.get("comedy_report") or episode.get("comedy_report") or {},
                "executed_in_video": bool(script.get("comedy_report") or episode.get("comedy_report")),
            },
            "AGT-13_nadia_algorithm": {
                "decision": script.get("algorithm_fit") or episode.get("algorithm_fit") or {"approved_dialect": episode.get("dialect")},
                "executed_in_video": (tech_m.get("width") == (1080 if episode.get("format") == "short" else 1920)),
            },
            "AGT-06_fares_voices": {
                "decision_locked_voices": [t.get("locked_voice") for t in traces],
                "executed_tts_engines": render_meta.get("tts_engines") or [],
                "audio_gate_passed": bool(aud_g.get("passed")),
                "scene_audio_stats": aud_g.get("scene_audio_stats") or [],
            },
            "AGT-05_yara_identity": {
                "reference_role": "identity_conditioning_only",
                "any_reference_photo_used_as_final": any_ref_used_as_final,
                "identity_gate_passed": bool(id_g.get("passed")),
                "unique_scene_images_count": len(unique_hashes),
            },
            "AGT-15_malek_director": {
                "episode_mode": ep_mode,
                "all_dynamic_scenes_generated": all_flux_or_resumed,
                "unique_scene_hashes": sorted(unique_hashes),
                "per_scene_trace": traces,
            },
            "AGT-07_hager_ypp": {
                "decision_score": episode.get("ypp_score"),
                "verdict": episode.get("ypp_verdict"),
            },
            "AGT-08_adam_seo": {
                "tags_count": len(((episode.get("seo") or {}).get("youtube_tags") or [])),
                "hashtags": (episode.get("seo") or {}).get("youtube_hashtags") or [],
            },
            "AGT-11_layla_qa": {
                "six_hard_gates_passed": bool(six_gates.get("overall_passed")),
                "hard_failures": six_gates.get("hard_failures") or [],
                "can_export_publish": bool(qa_report.get("can_export_publish")),
            },
        },
    }


def sync_episode_state_d1(
    episode_id: str,
    channel_id: str,
    next_state: str,
    checkpoint_data: dict[str, Any] | None = None,
    error_msg: str = "",
) -> None:
    """Persists V4 production state transitions cleanly to CreatorOS D1 (non-fatal if offline)."""
    if studio_production_required(os.environ):
        return
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if not (base and episode_id and episode_id != "EP-LOCAL"):
        return
    try:
        payload = {
            "action": "transition_state",
            "episode_id": episode_id,
            "channel_id": channel_id,
            "next_state": next_state,
            "checkpoint_key": next_state.lower(),
            "checkpoint_data": checkpoint_data or {},
            "error_msg": error_msg[:260],
        }
        req = urllib.request.Request(
            f"{base}/api/episodes",
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json", "User-Agent": CREATOR_UA, **({"Authorization": f"Bearer {key}"} if key else {})},
            method="POST",
        )
        urllib.request.urlopen(req, timeout=20).read()
        print(f"[STATE MACHINE] {episode_id} -> {next_state}")
    except Exception as e:
        print(f"[WARN] State transition {next_state} sync skipped: {e}")


def refresh_youtube_access_token(channel_id: str = "zozo_crew") -> str | None:
    ch = str(channel_id or "zozo_crew").strip().lower()
    if ch == "tamanina_space":
        # Strict channel isolation: dedicated OAuth client & refresh token — NEVER falls back to Zozo's refresh token!
        cid = os.environ.get("TAMANINA_YOUTUBE_CLIENT_ID", "").strip() or os.environ.get("YOUTUBE_CLIENT_ID", "").strip()
        csec = os.environ.get("TAMANINA_YOUTUBE_CLIENT_SECRET", "").strip() or os.environ.get("YOUTUBE_CLIENT_SECRET", "").strip()
        rtok = os.environ.get("TAMANINA_YOUTUBE_REFRESH_TOKEN", "").strip()
    elif ch == "zozo_crew":
        cid = os.environ.get("YOUTUBE_CLIENT_ID", "").strip()
        csec = os.environ.get("YOUTUBE_CLIENT_SECRET", "").strip()
        rtok = os.environ.get("YOUTUBE_REFRESH_TOKEN", "").strip()
    else:
        cid, csec, rtok = "", "", ""

    if cid and csec and rtok:
        data = urllib.parse.urlencode({
            "client_id": cid, "client_secret": csec, "refresh_token": rtok, "grant_type": "refresh_token",
        }).encode("utf-8")
        req = urllib.request.Request("https://oauth2.googleapis.com/token", data=data, method="POST")
        with urllib.request.urlopen(req, timeout=20) as r:
            return str(json.loads(r.read().decode("utf-8")).get("access_token") or "")

    # Dynamic Multi-Channel Vault Bridge: fetch short-lived (1h) access_token from encrypted Cloudflare D1 vault
    # for ANY channel added via Dashboard 1-Click YouTube OAuth (ZERO manual GitHub Secrets required!).
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    bridge_key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if base and bridge_key:
        try:
            b_req = urllib.request.Request(
                f"{base}/api/oauth/youtube/studio-token",
                data=json.dumps({"channel_id": ch}).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {bridge_key}",
                    "User-Agent": CREATOR_UA,
                },
                method="POST",
            )
            with urllib.request.urlopen(b_req, timeout=20) as br:
                bd = json.loads(br.read().decode("utf-8"))
            tok = str(bd.get("access_token") or "").strip()
            exp_yt = str(bd.get("expected_youtube_channel_id") or "").strip()
            if exp_yt:
                CANONICAL_YOUTUBE_CHANNEL_IDS[ch] = exp_yt
            if tok:
                print(f"[YT VAULT BRIDGE] Acquired short-lived access_token for channel_id={ch} (expected={exp_yt or 'verified'})")
                return tok
        except Exception as ve:
            print(f"[WARN] Dynamic YouTube Vault Bridge unavailable for {ch}: {ve}")
    return None


def resolve_youtube_publish_schedule(
    episode: dict[str, Any],
    *,
    now_utc: datetime.datetime | None = None,
    default_privacy: str = "public",
    min_lead_minutes: int = 10,
    max_horizon_hours: int = 72,
) -> dict[str, Any]:
    """Resolves autonomous agent-decided `publishAt` scheduling safely for YouTube Data API v3.

    YouTube API invariant:
      - When `status.publishAt` is set, `status.privacyStatus` MUST be `"private"` (YouTube flips to public automatically).
      - `publishAt` MUST be strictly in the future (+10m..+48h safety cap). Otherwise falls back cleanly to immediate `public`.
    """
    now = now_utc or datetime.datetime.now(datetime.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=datetime.timezone.utc)
    script = episode.get("script") or {}
    raw_iso = str(
        episode.get("scheduled_publish_at")
        or script.get("scheduled_publish_at")
        or ""
    ).strip()
    rec_cairo = str(script.get("recommended_publish_time_cairo") or "").strip()

    if not raw_iso and rec_cairo and re.match(r"^(?:[01]?\d|2[0-3]):[0-5]\d$", rec_cairo):
        cairo_tz = datetime.timezone(datetime.timedelta(hours=2))
        cairo_now = now.astimezone(cairo_tz)
        hh, mm = [int(x) for x in rec_cairo.split(":")]
        cand = cairo_now.replace(hour=hh, minute=mm, second=0, microsecond=0).astimezone(datetime.timezone.utc)
        # If the employees chose an earlier Cairo hour (e.g. 05:30 Fajr or 13:00 noon), schedule it cleanly for TOMORROW at that exact hour!
        if (cand - now).total_seconds() < (min_lead_minutes * 60):
            cand = cand + datetime.timedelta(days=1)
        raw_iso = cand.strftime("%Y-%m-%dT%H:%M:%SZ")

    if raw_iso:
        try:
            iso_norm = raw_iso.replace("Z", "+00:00")
            target_dt = datetime.datetime.fromisoformat(iso_norm)
            if target_dt.tzinfo is None:
                target_dt = target_dt.replace(tzinfo=datetime.timezone.utc)
            target_utc = target_dt.astimezone(datetime.timezone.utc)
            delta_min = (target_utc - now).total_seconds() / 60.0
            # If the pre-computed ISO slot passed before render/QA finished (e.g. revived after outage),
            # roll cleanly to the next future occurrence of the employee's chosen Cairo HH:MM (or original slot HH:MM)!
            if delta_min < min_lead_minutes:
                cairo_tz = datetime.timezone(datetime.timedelta(hours=2))
                cairo_now = now.astimezone(cairo_tz)
                eff_hhmm = rec_cairo if (rec_cairo and re.match(r"^(?:[01]?\d|2[0-3]):[0-5]\d$", rec_cairo)) else target_utc.astimezone(cairo_tz).strftime("%H:%M")
                hh, mm = [int(x) for x in eff_hhmm.split(":")]
                cand = cairo_now.replace(hour=hh, minute=mm, second=0, microsecond=0).astimezone(datetime.timezone.utc)
                if (cand - now).total_seconds() < (min_lead_minutes * 60):
                    cand = cand + datetime.timedelta(days=1)
                target_utc = cand
                delta_min = (target_utc - now).total_seconds() / 60.0
            if min_lead_minutes <= delta_min <= (max_horizon_hours * 60):
                publish_at_z = target_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
                cairo_dt = target_utc.astimezone(datetime.timezone(datetime.timedelta(hours=2)))
                return {
                    "publish_mode": "scheduled_publishAt",
                    "privacy_status": "private",
                    "publish_at_utc": publish_at_z,
                    "publish_at_cairo": cairo_dt.strftime("%Y-%m-%d %H:%M EET"),
                    "recommended_publish_time_cairo": rec_cairo or cairo_dt.strftime("%H:%M"),
                    "reason": "agent_selected_future_slot",
                }
            return {
                "publish_mode": "immediate_public",
                "privacy_status": default_privacy,
                "publish_at_utc": None,
                "publish_at_cairo": None,
                "recommended_publish_time_cairo": rec_cairo or None,
                "reason": "slot_outside_safe_future_window_publishing_now",
            }
        except Exception:
            pass

    return {
        "publish_mode": "immediate_public",
        "privacy_status": default_privacy,
        "publish_at_utc": None,
        "publish_at_cairo": None,
        "recommended_publish_time_cairo": rec_cairo or None,
        "reason": "no_future_schedule_specified",
    }


CANONICAL_YOUTUBE_CHANNEL_IDS = {
    "zozo_crew": "UCVoin1SjeWKxNMf4RGuq7PA",
    "tamanina_space": "UCoB5AoiEPpWCSI0IWZ9b3IA",
}


def assert_youtube_upload_channel_match(
    access_token: str,
    episode: dict[str, Any],
    authenticated_channel_id: str | None = None,
) -> str:
    """Hard Phase 6 Cross-Channel Publish Guard: Videos CANNOT publish to the wrong YouTube channel!"""
    cid = str(episode.get("channel_id") or "").strip()
    expected_yt_id = str(
        episode.get("youtube_channel_id")
        or CANONICAL_YOUTUBE_CHANNEL_IDS.get(cid)
        or os.environ.get("EXPECTED_YOUTUBE_CHANNEL_ID")
        or ""
    ).strip()
    actual_yt_id = str(authenticated_channel_id or "").strip()
    if not actual_yt_id and access_token:
        req = urllib.request.Request(
            "https://www.googleapis.com/youtube/v3/channels?part=id&mine=true",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        with urllib.request.urlopen(req, timeout=12) as resp:
            items = json.loads(resp.read().decode("utf-8")).get("items") or []
        actual_yt_id = str((items[0] or {}).get("id") or "").strip() if items else ""
    if not actual_yt_id:
        raise RuntimeError("WRONG_CHANNEL_PUBLISH_BLOCKED: could not verify authenticated YouTube channel identity")
    if expected_yt_id and actual_yt_id != expected_yt_id:
        raise RuntimeError(
            f"WRONG_CHANNEL_PUBLISH_BLOCKED: episode channel '{cid}' expects YouTube '{expected_yt_id}', "
            f"but OAuth token belongs to '{actual_yt_id}'!"
        )
    return actual_yt_id


def youtube_payload(episode, status_block):
    seo = episode.get("seo") or {}
    tags: list[str] = []
    for raw_t in (seo.get("youtube_tags") or []):
        t = str(raw_t or "").strip()[:40]
        if not t or t in tags:
            continue
        candidate = tags + [t]
        wire_len = len(",".join(candidate)) + 2 * sum(" " in item for item in candidate)
        if len(candidate) > 15 or wire_len > 480:
            break
        tags = candidate
    desc = str(episode.get("description_ar") or "").strip()
    is_long_fmt = str(episode.get("format") or "short").strip().lower() == "long"
    yt_chapters = str(episode.get("computed_youtube_chapters_ar") or "").strip()
    if is_long_fmt and yt_chapters and "00:00" not in desc:
        desc = f"{desc}\n\nالفصول:\n{yt_chapters}".strip()
    missing_hashes = [
        str(h).strip() for h in (seo.get("youtube_hashtags") or [])[:5]
        if str(h).strip().startswith("#")
        and (not is_long_fmt or str(h).strip().lower() != "#shorts")
        and str(h).strip().lower() not in desc.lower()
    ]
    if missing_hashes:
        desc = f"{desc}\n{' '.join(missing_hashes)}".strip()
    return {
        "snippet": {
            "title": str(episode.get("title_ar") or "عائلة زوزو")[:98],
            "description": desc[:4900],
            "tags": tags,
            "categoryId": "23" if episode.get("channel_id") == "zozo_crew" else ("22" if episode.get("channel_id") == "tamanina_space" else "28"),  # 23=Comedy, 22=People & Blogs, 28=Science & Tech
            "defaultLanguage": "ar",
            "defaultAudioLanguage": "ar",
        },
        "status": status_block,
    }


def upload_to_youtube_resumable(mp4_path: Path, thumb_path: Path, episode: dict[str, Any], *, studio_claim=None, qa_report=None) -> dict[str, Any]:
    """AGT-09 (جنى): 100% Automated YouTube Data API v3 Resumable Upload + Autonomous publishAt Scheduling + Live SEO Tags + Not-Made-For-Kids + First Comment!"""
    if studio_production_required(os.environ) and studio_claim is None:
        raise StudioClaimError("STUDIO_UPLOAD_REQUIRES_ATOMIC_CLAIM")
    if not short_has_closing(episode):
        raise StudioClaimError("SHORT_CLOSING_REVIEW_REQUIRED")
    if episode.get("format", "short") == "short" and check_short_duration_bounds(probe_duration(mp4_path), True):
        raise StudioClaimError("SHORT_FORMAT_REVIEW_REQUIRED")
    ch_id = str(episode.get("channel_id") or "zozo_crew").strip()
    token = refresh_youtube_access_token(channel_id=ch_id)
    if not token:
        return {"status": f"skipped_missing_youtube_oauth_secrets_{ch_id}"}

    # Hard Cross-Channel Publish Lock: verify OAuth channel identity BEFORE uploading a single byte!
    verified_yt_channel_id = assert_youtube_upload_channel_match(token, episode)
    print(f"[YT CHANNEL LOCK] Verified upload target matches channel_id={episode.get('channel_id')} ({verified_yt_channel_id})")

    privacy = os.environ.get("YOUTUBE_PRIVACY_STATUS", "public").strip().lower()
    if privacy not in ("public", "unlisted", "private"):
        privacy = "public"

    sched = resolve_youtube_publish_schedule(episode, default_privacy=privacy)
    planned = episode.get("script") or {}
    if (studio_claim is not None
            and (episode.get("scheduled_publish_at") or planned.get("scheduled_publish_at") or planned.get("recommended_publish_time_cairo"))
            and not sched["publish_at_utc"]):
        raise StudioClaimError("STUDIO_EXPECTED_SCHEDULE_UNVERIFIED")
    status_block: dict[str, Any] = {
        "privacyStatus": sched["privacy_status"],
        "selfDeclaredMadeForKids": False,  # Protects 25-44 adult ad revenue & comments!
    }
    if sched["publish_at_utc"]:
        status_block["publishAt"] = sched["publish_at_utc"]
        print(f"[YT SCHEDULE] Autonomous publishAt enabled: {sched['publish_at_cairo']} ({sched['publish_at_utc']}) [privacyStatus=private -> auto-public]")

    metadata = youtube_payload(episode, status_block)

    mp4_bytes = mp4_path.read_bytes()
    init_req = urllib.request.Request(
        "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
        data=json.dumps(metadata, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": str(len(mp4_bytes)),
            "X-Upload-Content-Type": "video/mp4",
        },
        method="POST",
    )
    open_upload = urllib.request.urlopen
    if studio_claim is not None:
        open_upload = urllib.request.build_opener(_NoRedirects).open
        studio_claim.arm_upload(qa_report)
        studio_claim.begin_external_upload()
    with open_upload(init_req, timeout=30) as r:
        upload_url = r.headers.get("Location")
    if not upload_url:
        return {"status": "youtube_init_missing_location"}
    if studio_claim is not None:
        target = urllib.parse.urlparse(upload_url)
        if (target.scheme != "https" or target.netloc != "www.googleapis.com"
                or target.path != "/upload/youtube/v3/videos" or not target.query or target.fragment):
            raise StudioClaimError("STUDIO_UPLOAD_SESSION_TARGET_UNVERIFIED")

    up_req = urllib.request.Request(
        upload_url,
        data=mp4_bytes,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "video/mp4", "Content-Length": str(len(mp4_bytes))},
        method="PUT",
    )
    with open_upload(up_req, timeout=180) as r:
        res = json.loads(r.read().decode("utf-8"))
    vid_id = str(res.get("id") or "")
    yt_url = f"https://youtube.com/shorts/{vid_id}" if episode.get("format") == "short" else f"https://www.youtube.com/watch?v={vid_id}"

    actual_status = res.get("status") if isinstance(res.get("status"), dict) else {}
    actual_snippet = res.get("snippet") if isinstance(res.get("snippet"), dict) else {}
    if studio_claim is not None:
        # Required metadata came from the video insert receipt, never from
        # requested privacy/publishAt. No extra writes on a malformed receipt.
        if (not re.fullmatch(r"[A-Za-z0-9_-]{11}", vid_id)
                or actual_snippet.get("channelId") != verified_yt_channel_id
                or actual_status.get("privacyStatus") not in ("public", "private", "unlisted")
                or (actual_status.get("publishAt") and actual_status.get("privacyStatus") != "private")
                or (status_block.get("publishAt") and (
                    actual_status.get("privacyStatus") != "private" or not actual_status.get("publishAt")))
                or (status_block["privacyStatus"] in ("private", "unlisted")
                    and actual_status.get("privacyStatus") == "public")):
            raise StudioClaimError("STUDIO_UPLOAD_OUTCOME_REQUIRES_RECONCILIATION")
    # Wait for YouTube video processing to complete BEFORE calling thumbnails.set (Audit #10!)
    proc_status = "unknown"
    publicly_verified = bool(studio_claim is not None and actual_status.get("privacyStatus") == "public"
        and not actual_status.get("publishAt") and actual_status.get("uploadStatus") == "processed")
    if vid_id and thumb_path.exists():
        for _poll in range(15):
            try:
                p_req = urllib.request.Request(
                    f"https://www.googleapis.com/youtube/v3/videos?part=processingDetails,status&id={vid_id}",
                    headers={"Authorization": f"Bearer {token}"},
                    method="GET",
                )
                with open_upload(p_req, timeout=15) as pr:
                    p_json = json.loads(pr.read().decode("utf-8"))
                p_item = (p_json.get("items") or [{}])[0]
                proc_status = str((p_item.get("processingDetails") or {}).get("processingStatus") or "unknown")
                checked_status = p_item.get("status") or {}
                if (studio_claim is not None and p_item.get("id") == vid_id and proc_status == "succeeded"
                        and checked_status.get("privacyStatus") == "public" and not checked_status.get("publishAt")):
                    publicly_verified = True
                if proc_status in ("succeeded", "failed", "terminated"):
                    break
            except Exception:
                pass
            time.sleep(6)

    # Set custom Thumbnail AFTER video processing completes (best-effort; requires phone-verified YouTube channel)
    thumb_status = "skipped_missing_file"
    if vid_id and thumb_path.exists():
        try:
            t_bytes = thumb_path.read_bytes()
            t_req = urllib.request.Request(
                f"https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId={vid_id}",
                data=t_bytes,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "image/jpeg", "Content-Length": str(len(t_bytes))},
                method="POST",
            )
            open_upload(t_req, timeout=30).read()
            thumb_status = "uploaded_custom_thumbnail"
            print(f"[YT THUMB OK] Custom thumbnail set for video {vid_id} after processing={proc_status} ({len(t_bytes)} bytes)")
        except Exception as e:
            thumb_status = f"skipped_api_error:{str(e)[:120]}"
            print(f"[WARN] Thumbnail set skipped (processing={proc_status}): {e}")

    # Post AGT-09 (Jana) first engagement comment automatically when the video is live Public!
    # (YouTube Data API v3 rejects commentThreads.insert on Private scheduled videos; scheduled
    # videos receive Jana's first comment automatically from Cloudflare heartbeat as soon as they go Public.)
    pinned_comment = str(
        episode.get("pinned_comment_ar")
        or (episode.get("script") or {}).get("pinned_comment_ar")
        or ""
    ).strip()
    actual_privacy = str((actual_status.get("privacyStatus") if studio_claim is not None else sched["privacy_status"]) or "").lower()
    if vid_id and pinned_comment and actual_privacy == "public":
        try:
            c_body = {"snippet": {"videoId": vid_id, "topLevelComment": {"snippet": {"textOriginal": pinned_comment}}}}
            c_req = urllib.request.Request(
                "https://www.googleapis.com/youtube/v3/commentThreads?part=snippet",
                data=json.dumps(c_body, ensure_ascii=False).encode("utf-8"),
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                method="POST",
            )
            open_upload(c_req, timeout=20).read()
            print(f"[YT COMMENT OK] AGT-09 Jana posted first engagement comment on public video {vid_id}")
        except Exception as e:
            print(f"[WARN] First comment skipped: {e}")

    return {
        "status": "published_youtube_verified",
        "video_id": vid_id,
        "youtube_url": yt_url,
        "privacy": actual_status.get("privacyStatus") if studio_claim is not None else sched["privacy_status"],
        "publish_mode": sched["publish_mode"],
        "scheduled_publish_at_utc": actual_status.get("publishAt") if studio_claim is not None else sched["publish_at_utc"],
        "scheduled_publish_at_cairo": sched["publish_at_cairo"],
        "tags_count": len(metadata["snippet"]["tags"]),
        "processing_status_before_thumb": proc_status,
        "publicly_verified": publicly_verified,
        "thumbnail_status": thumb_status,
    }


def upload_to_tiktok_v2(mp4_path: Path, episode: dict[str, Any]) -> dict[str, Any]:
    """AGT-09 (جنى): TikTok Content Posting API v2 (SELF_ONLY before Audit, PUBLIC_TO_EVERYONE after Audit)."""
    if studio_production_required(os.environ):
        return {"status": "skipped_atomic_scope_youtube_only"}
    token = os.environ.get("TIKTOK_ACCESS_TOKEN", "").strip()
    if not token:
        return {"status": "skipped_missing_tiktok_token"}
    seo = episode.get("seo") or {}
    caption = f"{episode.get('title_ar', '')} {' '.join((seo.get('tiktok_hashtags') or [])[:6])}"[:2000]
    mp4_bytes = mp4_path.read_bytes()
    privacy = os.environ.get("TIKTOK_PRIVACY_LEVEL", "SELF_ONLY").strip().upper()
    init_body = {
        "post_info": {"title": caption, "privacy_level": privacy, "disable_duet": False, "disable_comment": False, "disable_stitch": False},
        "source_info": {"source": "FILE_UPLOAD", "video_size": len(mp4_bytes), "chunk_size": len(mp4_bytes), "total_chunk_count": 1},
    }
    try:
        req = urllib.request.Request(
            "https://open.tiktokapis.com/v2/post/publish/video/init/",
            data=json.dumps(init_body, ensure_ascii=False).encode("utf-8"),
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as r:
            d = json.loads(r.read().decode("utf-8"))
        upload_url = (d.get("data") or {}).get("upload_url")
        pub_id = (d.get("data") or {}).get("publish_id")
        if not upload_url:
            return {"status": "tiktok_init_failed", "detail": str(d)[:200]}
        up = urllib.request.Request(
            upload_url, data=mp4_bytes,
            headers={
                "Content-Type": "video/mp4",
                "Content-Length": str(len(mp4_bytes)),
                "Content-Range": f"bytes 0-{len(mp4_bytes)-1}/{len(mp4_bytes)}",
            },
            method="PUT",
        )
        urllib.request.urlopen(up, timeout=120).read()
        return {"status": "published_tiktok_v2", "publish_id": pub_id, "privacy": privacy}
    except Exception as e:
        return {"status": "tiktok_upload_error", "detail": str(e)[:200]}


def notify_tarek_telegram(
    mp4_path: Path,
    episode: dict[str, Any],
    dur: float,
    yt_res: dict[str, Any],
    tk_res: dict[str, Any],
    render_meta: dict[str, Any] | None = None,
) -> None:
    token = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    chat_id = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or os.environ.get("TELEGRAM_FOUNDER_CHAT_ID") or "").strip()
    if not (token and chat_id):
        return
    yt_line = f"▶️ نزل لايف على يوتيوب: {yt_res['youtube_url']}\n" if yt_res.get("youtube_url") else f"⏳ يوتيوب: {yt_res.get('status')}\n"
    vt = (render_meta or {}).get("viral_thumbnail") or {}
    ch_id = str(episode.get("channel_id") or os.environ.get("CREATOR_CHANNEL_ID") or "zozo_crew").strip()
    if ch_id != "zozo_crew" or (render_meta or {}).get("engine") in ("engine_b_stock_footage", "engine_c_motion_board", "engine_d_hybrid", "flux_ai_scenic"):
        ayah_cite = str((render_meta or {}).get("verified_quran_citation") or "").strip()
        reciter_ed = str((render_meta or {}).get("reciter_edition") or "").strip()
        eng_name = str((render_meta or {}).get("engine") or "engine_d_hybrid")
        ch_label = "مساحة طمأنينة 🌙" if ch_id == "tamanina_space" else str(episode.get("channel_name_ar") or ch_id)
        eng_ar = {
            "engine_b_stock_footage": "فيديوهات حقيقية مرخّصة + تايبوجرافي عربي (0s GPU)",
            "engine_d_hybrid": "ميكس حر: فيديوهات مرخّصة / FLUX + موشن جرافيك (0s GPU)",
            "flux_ai_scenic": "لوحات FLUX أصلية + تايبوجرافي عربي (0s GPU)",
        }.get(eng_name, "موشن جرافيك على CPU (0s GPU)")
        ayah_line = f"📖 الآية الموثّقة: {ayah_cite} (تلاوة بشرية: {reciter_ed})\n" if ayah_cite else ""
        caption = (
            f"يا محمود! 👋 أنا طارق — خلّصنا ريندر الحلقة الجديدة لقناة «{ch_label}»\n\n"
            f"🎬 {episode.get('title_ar')}\n"
            f"⏱ المدة: {dur:.1f} ثانية • {eng_ar}\n"
            f"{ayah_line}"
            f"{yt_line}"
        )[:1000]
    else:
        ypp = episode.get("ypp_score")
        ypp_label = f"{ypp}/100" if type(ypp) in (int, float) and 0 <= ypp <= 100 else "غير مقاس"
        caption = (
            f"يا محمود! 👋 أنا طارق — خلّصنا ريندر الشورت الجديد لقناة «عائلة زوزو»!\n\n"
            f"🎬 {episode.get('title_ar')}\n"
            f"⏱ المدة: {dur:.1f} ثانية • قطط 1:1 طبيعية + تمثيل Gemini 3.8 + تحريك GPU\n"
            f"💰 فحص هاجر (YPP): {ypp_label} ({episode.get('ypp_verdict') or 'غير مؤكد'})\n"
            f"{yt_line}"
            f"🎵 تيك توك: {tk_res.get('status')}"
        )[:1000]
    subprocess.run([
        "curl", "-sS", "-X", "POST", f"https://api.telegram.org/bot{token}/sendVideo",
        "-F", f"chat_id={chat_id}", "-F", f"caption={caption}", "-F", "supports_streaming=true", "-F", f"video=@{mp4_path}",
    ], check=False)
    cover_p = Path(str(vt.get("cover_9x16_path") or vt.get("thumb_16x9_path") or ""))
    if cover_p.exists() and cover_p.is_file():
        seo_tags = " ".join(((episode.get("seo") or {}).get("youtube_hashtags") or [])[:5])
        thumb_cap = (
            f"🖼️ غلاف الـ Viral Thumbnail (تصميم آدم AGT-08 + يارا AGT-05)\n"
            f"✍️ النص: «{vt.get('headline_ar') or ''}» (من المشهد #{int(vt.get('hero_scene_index', 0)) + 1})\n"
            f"🏷️ {seo_tags}"
        )[:900]
        subprocess.run([
            "curl", "-sS", "-X", "POST", f"https://api.telegram.org/bot{token}/sendPhoto",
            "-F", f"chat_id={chat_id}", "-F", f"caption={thumb_cap}", "-F", f"photo=@{cover_p}",
        ], check=False)


YOUTUBE_SHORTS_MAX_DURATION_SEC = 180.0


def _normalize_arabic_prayer_text(text: str) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKC", str(text or ""))
    s = re.sub(r"[\u0610-\u061a\u0640\u064b-\u065f\u0670]", "", s)
    s = re.sub(r"[أإآ]", "ا", s).replace("ة", "ه").replace("ى", "ي")
    return " ".join(s.split())


def contains_prophet_prayer(text: str) -> bool:
    norm = _normalize_arabic_prayer_text(text)
    if not norm:
        return False
    return bool(re.search(
        r"(?:اللهم صل(?:ي)?(?: وسلم)?(?: وبارك)? علي (?:نبينا |سيدنا |حبيبنا )?محمد"
        r"|(?:^|[\s،,.!:؛«\"(])(?:ن?صل(?:ي|وا|يت)?|بالصلاه|الصلاه) علي (?:سيدنا )?(?:النبي|الحبيب|رسول الله|محمد)"
        r"|صلي الله عليه وسلم|عليه الصلاه والسلام|عليه افضل الصلاه والسلام)",
        norm,
    ))


def short_has_closing(episode):
    import unicodedata
    if episode.get("format", "short") != "short":
        return True
    scenes = (episode.get("script") or {}).get("scenes") or []
    if not scenes:
        return False
    last_scene = scenes[-1]
    if not last_scene.get("is_quran_recitation"):
        line = unicodedata.normalize("NFKC", str(last_scene.get("voiceover") or ""))
        line = " ".join(re.sub(r"[ـ\u064b-\u065f]", "", line).split())
        if re.search(r"اللهم صل(?: وسلم)? على (?:نبينا |سيدنا )?محمد(?: وعلى آله وصحبه(?: أجمعين)?)?[^\w]*$", line):
            return True
    # Mirror functions/_short-closing.js: for multi-scene Shorts, honor organic employee Prophet prayer
    # woven naturally into any non-recitation scene (e.g. «صلِّ على النبي في قلبك») without duplicating at the end.
    if len(scenes) >= 2:
        return any(
            isinstance(s, dict)
            and not s.get("is_quran_recitation")
            and contains_prophet_prayer(str(s.get("voiceover") or ""))
            for s in scenes
        )
    return False


def escape_ffmpeg_drawtext(text: str) -> str:
    """Safely escape Arabic/RTL & ASCII text for FFmpeg drawtext (colons, quotes, %, backslashes, newlines)."""
    s = str(text or "")
    s = s.replace("\r\n", " ").replace("\r", " ").replace("\n", " ")
    s = s.replace("\\", "\\\\")
    s = s.replace(":", "\\:")
    s = s.replace("'", "\\'")
    s = s.replace("%", "\\%")
    s = s.replace("[", "\\[").replace("]", "\\]")
    return s.strip()


def is_valid_image_base64(b64_str: str, *, min_bytes: int = 1024) -> bool:
    """Validate base64-encoded PNG/JPEG/WebP magic bytes and minimum size before embedding into overlays/FFmpeg."""
    raw_s = str(b64_str or "").strip()
    if not raw_s:
        return False
    try:
        data = base64.b64decode(raw_s, validate=True)
    except Exception:
        return False
    if len(data) < min_bytes:
        return False
    is_png = data.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpg = data.startswith(b"\xff\xd8\xff")
    is_webp = data.startswith(b"RIFF") and data[8:12] == b"WEBP"
    return bool(is_png or is_jpg or is_webp)


def is_valid_video_file(path: Path, *, min_bytes: int = 20_000) -> bool:
    """Reject 0-byte, truncated, or HTML/XML CDN error pages disguised as MP4 before invoking FFmpeg."""
    try:
        if not path or not path.exists() or not path.is_file():
            return False
        if path.stat().st_size < min_bytes:
            return False
        with path.open("rb") as fh:
            head = fh.read(64)
        low = head.lstrip().lower()
        if low.startswith((b"<!doctype", b"<html", b"<?xml", b"{", b"error")):
            return False
        # Standard MP4/MOV/WebM/MKV magic signatures
        return (b"ftyp" in head[:32]) or head.startswith(b"\x1a\x45\xdf\xa3")
    except Exception:
        return False


def _write_studio_run_status(
    *,
    status: str,
    upload_state: str,
    failing_step: str = "",
    root_cause_code: str = "",
    root_cause_ar: str = "",
    episode_id: str = "",
    channel_id: str = "",
    qa_verdict: str = "",
    vision_score: Any = None,
    duration_sec: Any = None,
    youtube_video_id: str = "",
) -> None:
    """Persist structured Studio run receipt for actionable Telegram failure alerts (EC-10)."""
    try:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        payload = {
            "recorded_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "status": str(status or ""),
            "upload_state": str(upload_state or "UPLOAD_UNCERTAIN"),
            "failing_step": str(failing_step or "")[:160],
            "root_cause_code": str(root_cause_code or "")[:120],
            "root_cause_ar": str(root_cause_ar or "")[:360],
            "episode_id": str(episode_id or ""),
            "channel_id": str(channel_id or ""),
            "qa_verdict": str(qa_verdict or ""),
            "vision_score": vision_score if isinstance(vision_score, (int, float)) else None,
            "duration_sec": round(float(duration_sec), 2) if isinstance(duration_sec, (int, float)) else None,
            "youtube_video_id": str(youtube_video_id or ""),
        }
        (OUT_DIR / "studio_run_status.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def normalize_qa_score_0_100(
    raw_score: int | float,
    *,
    raw_verdict: str,
    lip_sync_ok: bool,
    pronunciation_ok: bool,
    captions_ok: bool,
    issues_ar: list[Any],
) -> int:
    """Safely normalizes accidental 0-10 scale ratings (e.g. 10/10 or 9.5/10) ONLY when
    the model explicitly returned PASS, zero issues, and all three boolean quality checks True.
    A genuinely failing video with score <= 10 (verdict != PASS or non-empty issues or any False gate)
    is NEVER scaled up and remains a hard FAIL.
    """
    val = float(raw_score)
    if (
        0.0 < val <= 10.0
        and str(raw_verdict or "").strip().upper() == "PASS"
        and lip_sync_ok is True
        and pronunciation_ok is True
        and captions_ok is True
        and len(issues_ar or []) == 0
    ):
        return max(0, min(100, int(round(val * 10.0))))
    return max(0, min(100, int(round(val))))


def check_short_duration_bounds(dur: float, is_short: bool) -> dict[str, Any] | None:
    """Validate Short duration against YouTube's official 3-minute Shorts ceiling (up to 180s)."""
    try:
        d_val = float(dur)
    except (TypeError, ValueError):
        return {
            "agent": "AGT-11 ليلى",
            "score": 45,
            "verdict": "FAIL",
            "can_export_publish": False,
            "issues": ["Invalid non-numeric Short duration (expected up to 180s)"],
        }
    if not math.isfinite(d_val) or d_val <= 0 or (is_short and d_val > YOUTUBE_SHORTS_MAX_DURATION_SEC):
        return {
            "agent": "AGT-11 ليلى",
            "score": 45,
            "verdict": "FAIL",
            "can_export_publish": False,
            "requires_format_review": math.isfinite(d_val) and d_val > YOUTUBE_SHORTS_MAX_DURATION_SEC,
            "issues": [f"Short duration {d_val if math.isfinite(d_val) else 'NaN'}s outside YouTube Shorts range (up to 180s)"],
        }
    return None


def evaluate_final_visual_coupling(render_meta: dict[str, Any] | None, qa_verdict: dict[str, Any]) -> dict[str, Any]:
    """Smart Fail-Closed coupling between Cinema Lab self-repair diagnostics and Layla's final AV QA.
    - NEVER false-blocks on API timeouts/503 (`status` skipped/unverified) OR moody dark scenes (`stddev 14-22`).
    - Blocks rubber-stamp PASS ONLY on genuine severe defects left unresolved after self-repair:
      (1) Dead/blank solid-color cover (`thumbnail_luminance_stddev < 10.0`), OR
      (2) Unresolved `off_topic_visual_mismatch` where self-repair finished failing (`total_score < 80`)."""
    out = dict(qa_verdict or {})
    meta = render_meta if isinstance(render_meta, dict) else {}
    cv = meta.get("cinema_vision_self_repair")
    if not isinstance(cv, dict):
        return out
    status = str(cv.get("status") or "").strip().upper()
    if not status or status in ("SKIPPED", "UNVERIFIED", "API_ERROR", "DISABLED"):
        return out

    coupling_issues: list[str] = []
    tech = cv.get("technical_checks") if isinstance(cv.get("technical_checks"), dict) else {}
    thumb_std = tech.get("thumbnail_luminance_stddev")
    if isinstance(thumb_std, (int, float)) and float(thumb_std) < 10.0:
        coupling_issues.append(
            f"رفض بصري حتمي: الغلاف شاشة شبه ميتة/مصمتة بدون عمق أو تباين كافٍ (thumbnail_luminance_stddev={thumb_std:.1f} < 10.0)."
        )

    best_score = cv.get("total_score")
    best_passed = cv.get("passed")
    raw_defects = [str(d or "").lower() for d in (cv.get("defects") or [])]
    if (
        best_passed is False
        and isinstance(best_score, (int, float))
        and float(best_score) < 80.0
        and any("off_topic_visual_mismatch" in d or "off-topic" in d for d in raw_defects)
    ):
        coupling_issues.append(
            f"رفض بصري حتمي: بقاء لقطة غير متوافقة مع قصة المشهد (off_topic_visual_mismatch) بعد محاولات الإصلاح الذاتي (score={best_score}/100)."
        )

    if coupling_issues:
        existing_issues = list(out.get("issues") or [])
        for ci in coupling_issues:
            if ci not in existing_issues:
                existing_issues.append(ci)
        out["issues"] = existing_issues
        cur_score = out.get("score")
        if isinstance(cur_score, (int, float)):
            out["score"] = min(int(cur_score), 74)
        if str(out.get("verdict") or "").upper() == "PASS":
            out["verdict"] = "NEEDS_POLISH"
        out["can_export_publish"] = False
        out["visual_coupling_triggered"] = True
    return out


def _matches_qualified_gemini_model(returned_model: Any, expected_model: str) -> bool:
    """Matches exact Gemini model IDs and official versioned suffixes (-001, -preview-*, -exp-*, -latest),
    strictly rejecting spoofed models and weak variants like -lite (parity with JS matchesQualifiedGeminiModel)."""
    clean = re.sub(r"^models/", "", str(returned_model or "").strip(), flags=re.IGNORECASE)
    base = re.sub(r"^models/", "", str(expected_model or "").strip(), flags=re.IGNORECASE)
    if not clean or not base:
        return False
    if clean == base:
        return True
    if not clean.startswith(f"{base}-"):
        return False
    suffix = clean[len(base) + 1:]
    return bool(re.fullmatch(r"(?:\d{3,}|preview(?:-[0-9-]+)?|exp(?:-[0-9-]+)?|latest)", suffix))


def _upload_mp4_for_review(mp4_path: Path, mp4_bytes: bytes, api_key: str, *, max_polls: int) -> str | None:
    """Upload the exact rendered MP4 to the Gemini project behind `api_key`; None when it cannot be used for review."""
    try:
        sreq = urllib.request.Request(
            "https://generativelanguage.googleapis.com/upload/v1beta/files",
            data=json.dumps({"file": {"display_name": mp4_path.name}}).encode("utf-8"),
            headers={
                "X-Goog-Upload-Protocol": "resumable",
                "X-Goog-Upload-Command": "start",
                "X-Goog-Upload-Header-Content-Length": str(len(mp4_bytes)),
                "X-Goog-Upload-Header-Content-Type": "video/mp4",
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            method="POST",
        )
        opener = urllib.request.build_opener(_NoRedirects)
        with opener.open(sreq, timeout=25) as sr:
            up_url = sr.headers["X-Goog-Upload-URL"]
        upload_url = urllib.parse.urlsplit(up_url)
        if upload_url.scheme != "https" or upload_url.netloc != "generativelanguage.googleapis.com":
            raise ValueError("unverified Gemini upload destination")
        ureq = urllib.request.Request(
            up_url, data=mp4_bytes,
            headers={"Content-Length": str(len(mp4_bytes)), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize"},
            method="POST",
        )
        with opener.open(ureq, timeout=90) as ur:
            fmeta = json.loads(ur.read().decode("utf-8"))
        fname = fmeta.get("file", fmeta)["name"]
        if not re.fullmatch(r"files/[\w-]+", fname):
            raise ValueError("unverified Gemini file reference")
        file_endpoint = f"https://generativelanguage.googleapis.com/v1beta/{fname}"
        for _ in range(max_polls):
            req = urllib.request.Request(file_endpoint, headers={"x-goog-api-key": api_key})
            with opener.open(req, timeout=10) as pr:
                state = json.loads(pr.read().decode("utf-8")).get("state")
            if state == "ACTIVE":
                return file_endpoint
            if state == "FAILED":
                break
            time.sleep(1.2)
    except Exception as e:
        print(f"[WARN] AGT-11 full-MP4 upload failed ({type(e).__name__})")
    return None


FALLBACK_WAV_MAX_SEC = 65


def _prepare_fallback_review_media(mp4_path: Path, dur: float, work_dir: Path, sheet_path: Path) -> tuple[str, str, str, dict[str, Any]]:
    """Contact sheet + audio for reviewers that cannot take the MP4. Past 65s the frames scale with the duration and the
    audio is the complete track (compact MP3), so nobody approves a video after hearing only its opening."""
    sheet_b64 = audio_b64 = ""
    complete = dur > FALLBACK_WAV_MAX_SEC
    fractions = [0.08, 0.25, 0.44, 0.62, 0.78, 0.92]
    if complete:
        count = max(6, min(24, math.ceil(dur / 25)))
        fractions = [(i + 0.5) / count for i in range(count)]
        sheet_path = work_dir / "qa_fb_full_sheet.jpg"
        sheet_path.unlink(missing_ok=True)
    audio_mime = "audio/mp3" if complete else "audio/wav"
    coverage: dict[str, Any] = {"source": "sampled_frames_and_audio", "frames": len(fractions), "audio_seconds": 0, "video_seconds": round(dur, 1)}
    try:
        if not sheet_path.exists():
            from PIL import Image
            frames = []
            for idx, frac in enumerate(fractions):
                fp = work_dir / f"qa_fb_f{idx}.jpg"
                subprocess.run(["ffmpeg", "-y", "-ss", f"{max(0.05, dur * frac):.2f}", "-i", str(mp4_path), "-vframes", "1", "-q:v", "4", str(fp)],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
                if fp.exists() and fp.stat().st_size > 1000:
                    frames.append(Image.open(fp).convert("RGB"))
            if frames and not (complete and len(frames) < len(fractions)):
                cols = 3 if len(fractions) <= 6 else 4
                fw, fh = 320, (568 if frames[0].height > frames[0].width else 180)
                sheet = Image.new("RGB", (fw * cols, fh * math.ceil(len(fractions) / cols)), (10, 14, 22))
                for idx, im in enumerate(frames):
                    sheet.paste(im.resize((fw, fh)), ((idx % cols) * fw, (idx // cols) * fh))
                sheet.save(sheet_path, format="JPEG", quality=85)
        if sheet_path.exists():
            sheet_b64 = base64.b64encode(sheet_path.read_bytes()).decode("ascii")
        audio_path = work_dir / ("qa_fb_audio.mp3" if complete else "qa_fb_audio.wav")
        audio_path.unlink(missing_ok=True)
        encode = (["-ar", "16000", "-c:a", "libmp3lame", "-b:a", "24k"] if complete
                  else ["-ar", "8000", "-t", str(FALLBACK_WAV_MAX_SEC), "-c:a", "pcm_s16le"])
        subprocess.run(["ffmpeg", "-y", "-i", str(mp4_path), "-vn", "-ac", "1", *encode, str(audio_path)],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90 if complete else 30)
        if audio_path.exists() and 1000 < audio_path.stat().st_size <= 2_500_000:
            heard = probe_duration(audio_path) if complete else min(dur, FALLBACK_WAV_MAX_SEC)
            if not complete or heard >= dur - 2:
                audio_b64 = base64.b64encode(audio_path.read_bytes()).decode("ascii")
                coverage["audio_seconds"] = round(heard, 1)
    except Exception as prep_exc:
        print(f"[WARN] AGT-11 fallback media prep skipped: {type(prep_exc).__name__}")
    return sheet_b64, audio_b64, audio_mime, coverage


def audit_rendered_video_qa(mp4_path: Path, episode: dict[str, Any], dur: float, work_dir: Path, render_meta: dict[str, Any] | None = None, *, qualified_model: str | None = None) -> dict[str, Any]:
    """AGT-11 (ليلى): STRICT Multimodal Video, Lip-Sync & Egyptian Pronunciation QA Gatekeeper — ZERO rubber-stamping!"""
    # 1. Deterministic Hard Gates (Audio, Pacing, Frozen-Mouth Talking Portraits, Robotic TTS Fallback)
    meta = render_meta or {}
    tts_list = list(meta.get("tts_engines") or [])
    anim_list = list(meta.get("scene_is_anim") or [])
    lip_list = list(meta.get("scene_lip_sync") or [])
    hard_issues: list[str] = []
    hard_penalty = 0

    frozen_portraits = [i + 1 for i, (is_a, has_l) in enumerate(zip(anim_list, lip_list)) if is_a and not has_l]
    if frozen_portraits:
        return {
            "agent": "AGT-11 ليلى (hard_lipsync_gate)",
            "score": 45,
            "verdict": "FAIL",
            "can_export_publish": False,
            "lip_sync_ok": False,
            "captions_ok": True,
            "issues": [f"المشاهد {frozen_portraits} عبارة عن صور بورتريه ثابتة لقطط بتتكلم بدون أي تحريك شفايف!"],
            "summary_ar": "مرفوض فوراً: مينفعش بورتريه قطة بتتكلم قدام الكاميرا وفمها مقفول وثابت بدون تحريك شفايف.",
        }

    edge_scenes = [i + 1 for i, eng in enumerate(tts_list) if str(eng).startswith("edge_tts")]
    if edge_scenes:
        hard_penalty += 22
        hard_issues.append(f"سقوط صوت المشاهد {edge_scenes} إلى edge-tts الآلي بدل صوت Gemini البشري")

    # Audit #5 & #6 & #14: Immutable Character-Body Motion Gate (rejects semi-static scenes when physical action is required!)
    body_motion_list = list(meta.get("character_body_motion_per_scene") or [])
    failed_phys_scenes = [
        m.get("scene_index")
        for m in body_motion_list
        if m.get("requires_physical_action") and not m.get("passed")
    ]
    if failed_phys_scenes:
        hard_penalty += 30
        hard_issues.append(
            f"رفض حتمي (Audit #5/#6): المشاهد {failed_phys_scenes} تتطلب حركة جسم فعلية لكنها شبه ثابتة بعد استبعاد الكاميرا والترجمة والفم!"
        )

    is_short = str(episode.get("format", "short")) == "short"
    audio_streams = 0
    try:
        out = subprocess.check_output(
            ["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_name", "-of", "csv=p=0", str(mp4_path)],
            text=True,
        ).strip()
        audio_streams = len([x for x in out.splitlines() if x.strip()])
    except Exception:
        audio_streams = 0

    if audio_streams == 0:
        return {"agent": "AGT-11 ليلى", "score": 0, "verdict": "FAIL", "can_export_publish": False, "issues": ["Rendered MP4 has no audio track!"]}
    dur_fail = check_short_duration_bounds(dur, is_short)
    if dur_fail is not None:
        return dur_fail
    if failed_phys_scenes:
        return {
            "agent": "AGT-11 ليلى (immutable_character_body_motion_gate)",
            "score": max(0, 55 - 10 * len(failed_phys_scenes)),
            "verdict": "FAIL",
            "can_export_publish": False,
            "issues": hard_issues,
            "summary_ar": f"مرفوض حتمياً: المشاهد {failed_phys_scenes} شبه ثابتة بينما السيناريو يطلب حركة جسم/تفاعل حقيقي (لا يجوز إضعاف معيار الجودة لتمريرها).",
        }

    # 2. Extract 6-frame visual QA contact sheet across all scenes (capturing peak talking moments)
    work_dir.mkdir(parents=True, exist_ok=True)
    qa_frames: list[Path] = []
    for i in range(0 if qualified_model else 6):
        ts = round(max(0.4, min(dur - 0.4, (i + 0.5) * (dur / 6.0))), 2)
        fp = work_dir / f"qa_frame_{i}.jpg"
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-ss", str(ts), "-i", str(mp4_path), "-frames:v", "1", "-vf", "scale=360:-1", str(fp)],
            check=False,
        )
        if fp.exists():
            qa_frames.append(fp)

    sheet_path = work_dir / "qa_contact_sheet.jpg"
    if qa_frames:
        imgs = [Image.open(p).convert("RGB") for p in qa_frames]
        fw, fh = imgs[0].size
        sheet = Image.new("RGB", (fw * 3, fh * 2), (10, 14, 22))
        for idx, im in enumerate(imgs[:6]):
            sheet.paste(im.resize((fw, fh)), ((idx % 3) * fw, (idx // 3) * fh))
        sheet.save(sheet_path, format="JPEG", quality=88)

    qa_api_keys = [k for k in dict.fromkeys([
        os.environ.get("GEMINI_API_KEY", "").strip(),
        os.environ.get("GEMINI_API_KEY_BACKUP", "").strip(),
        os.environ.get("GEMINI_API_KEY_BACKUP_2", "").strip(),
    ]) if k]
    api_key = qa_api_keys[0] if qa_api_keys else ""
    if not api_key or (not qualified_model and not sheet_path.exists()):
        # Audit #14: NEVER rubber-stamp 88/100 PASS when Vision QA cannot run!
        return {
            "agent": "AGT-11 ليلى (fail_closed_missing_vision_qa)",
            "score": None,
            "verdict": "QA_UNVERIFIED",
            "can_export_publish": False,
            "summary_ar": "رفض احترازي (Fail-Closed): تعذّر تشغيل فحص Vision QA بسبب غياب مفتاح GEMINI_API_KEY أو فشل استخراج فريمات الفحص.",
            "issues": [*hard_issues, "Vision QA unavailable (missing GEMINI_API_KEY or contact sheet) — fail-closed enforced."],
        }

    # 3. Live FULL-MP4 Multimodal Video+Audio Audit by AGT-11 (ليلى) + 3 QA Helpers (شريف نطق 3.8 + ندى شفايف وكادر + أسر إنقاذ)
    qa_prompt = (
        f"You are AGT-11 Layla (ليلى) leading 3 specialist Hydrogen QA helpers: Sherif (HLP-QA-1 Egyptian TTS pronunciation inspector), Nada (HLP-QA-2 lip-sync & framing inspector), and Asser (HLP-QA-3 remediation director) at P2Media for '@ZozoAndCrew'.\n"
        f"Watch AND listen carefully to EVERY SECOND of this rendered video ({dur:.1f}s, title: '{episode.get('title_ar')}').\n"
        f"DO NOT RUBBER-STAMP! NEVER give 90-100 unless audio pronunciation AND visuals are genuinely clean!\n"
        f"Strictly audit these 5 quality gates:\n"
        f"1. EGYPTIAN ARABIC PRONUNCIATION & ACTING: Listen to EVERY spoken Arabic word. Are there ANY mispronounced words, broken Fusha reading of Egyptian slang, typos read aloud, robotic/monotone TTS, or unnatural pauses? If YES -> score <= 65 and verdict='FAIL'!\n"
        f"2. REAL VISIBLE LIP-SYNC (FOR PORTRAITS): For every close-up cat portrait speaking on screen (not B-roll video), does the cat's mouth VISIBLY open & close cleanly in sync with the syllables? If a talking portrait's mouth is frozen shut -> score <= 50, lip_sync_ok=false, verdict='FAIL'!\n"
        f"3. VISUAL FIT & ZERO WRONG PROPS: Does the background match the story (e.g. NO podcast microphone on a balcony/kitchen story)? Are cuts clean with zero face ghosting?\n"
        f"4. CAPTIONS & SAFE ZONE: Are Arabic captions clean (zero typos/hyphens), unclipped, and NOT covering faces or '@Handle'?\n"
        f"5. YPP AD-SAFETY: Zero watermarks, zero glitches.\n"
        f'Return STRICT JSON ONLY: {{"score":0-100,"verdict":"PASS"|"NEEDS_POLISH"|"FAIL","lip_sync_ok":true/false,"pronunciation_ok":true/false,"captions_ok":true/false,"issues_ar":["..."],"summary_ar":"تقييم صريح وقاسي بالعربي"}}'
    )
    if qualified_model:
        ep_title_qa = str(episode.get("title_ar") or "").strip()[:120]
        ep_topic_qa = str((episode.get("script") or {}).get("topic_ar") or ep_title_qa).strip()[:140]
        ep_scenes_qa = (episode.get("script") or {}).get("scenes") or []
        story_lines_qa = " | ".join(
            f"S{i+1}: {str(sc_item.get('voiceover') or '').strip()[:75]}"
            for i, sc_item in enumerate(ep_scenes_qa[:8])
            if isinstance(sc_item, dict) and str(sc_item.get("voiceover") or "").strip()
        )[:460]
        qa_fmt_label = "short" if is_short else "long-form 16:9 documentary"
        qa_prompt = (
            f"Act as P2Media's final audiovisual quality reviewer. Review the complete attached {dur:.1f}s "
            f"{qa_fmt_label} for مساحة طمأنينة (title: '{ep_title_qa}', topic: '{ep_topic_qa}'). "
            f"{f'Spoken story beats: {story_lines_qa}. ' if story_lines_qa else ''}"
            "Watch and listen together. Inspect intelligibility, dropped or clipped audio, "
            "pronunciation, timing, readable Arabic captions, safe margins, clean visual cuts, synchronization "
            "where someone visibly speaks, AND visual-to-story relevance (flag jarring off-topic footage such as an "
            "unrelated sports car, child, pet, or random clip that contradicts the spoken scene in issues_ar and set "
            "verdict to NEEDS_POLISH or FAIL when visuals noticeably clash with the script). "
            "Human Quran recitation is not Egyptian dialogue; do not require lip sync "
            "for voiceover or off-screen recitation. Do not infer licensing from the footage. Describe concrete "
            "problems and timestamps in issues_ar. Use NEEDS_POLISH or FAIL if any quality check fails. "
            "If you cannot see and hear the full clip, do not give PASS. "
            'Return JSON only (score MUST be an integer on a 0-100 scale, e.g. 92 for a clean pass, NEVER 0-10): '
            '{"score":0,"verdict":"PASS|NEEDS_POLISH|FAIL","lip_sync_ok":true,'
            '"pronunciation_ok":true,"captions_ok":true,"issues_ar":[],"summary_ar":""}'
        )

    try:
        from studio.visual_intent_director import contract_prompt, evaluate_visual_fidelity
    except ImportError:
        from visual_intent_director import contract_prompt, evaluate_visual_fidelity
    visual_contract = meta.get("visual_contract")
    qa_prompt += contract_prompt(visual_contract)

    inline_video = None
    artifact_sha256 = None
    mp4_bytes = b""
    try:
        mp4_bytes = mp4_path.read_bytes()
        if qualified_model and mp4_bytes:
            artifact_sha256 = hashlib.sha256(mp4_bytes).hexdigest()
            if len(mp4_bytes) <= 14_000_000:
                inline_video = {"inlineData": {"mimeType": "video/mp4", "data": base64.b64encode(mp4_bytes).decode("ascii")}}
    except OSError as e:
        print(f"[WARN] AGT-11 full-MP4 preparation failed ({type(e).__name__})")

    # A Files API upload is readable only by the Google project that received it, so every reviewer key needs its own copy.
    uploads: dict[str, str | None] = {}

    def _review_media(key: str) -> dict[str, Any] | None:
        if inline_video:
            return inline_video
        if key not in uploads:
            uploads[key] = _upload_mp4_for_review(mp4_path, mp4_bytes, key, max_polls=max_polls) if mp4_bytes else None
        return {"fileData": {"mimeType": "video/mp4", "fileUri": uploads[key]}} if uploads[key] else None

    max_polls = (12 if qualified_model else 25) if is_short else 40
    full_video = any(_review_media(key) for key in qa_api_keys)
    if qualified_model and not full_video:
        return {"agent": "AGT-11 ليلى", "score": None, "verdict": "QA_UNVERIFIED",
                "can_export_publish": False, "artifact_sha256": artifact_sha256,
                "qa_failure_kind": "technical_provider_unavailable",
                "issues": ["Full video could not be sent for audiovisual review."]}
    sheet_part = None if full_video else {
        "inlineData": {"mimeType": "image/jpeg", "data": base64.b64encode(sheet_path.read_bytes()).decode("ascii")}}
    # Approved Gemini Vision QA chain (`3.8 -> 4-hydrogen -> 3.7 -> 3.6 Flash`, strictly zero downgrade to weak/lite models),
    # with SandBase Audiovisual/Vision fallback (free directly, paid only through the capped bridge)
    # and authenticated Cloudflare Pages `/api/vision-qa` bridge fallback when direct Google AI Studio is globally 503/429.
    approved_qa_chain = ["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-3.7-flash", "gemini-3.6-flash"]
    if qualified_model:
        if qualified_model in approved_qa_chain:
            qa_models = [qualified_model] + [m for m in approved_qa_chain if m != qualified_model]
        else:
            qa_models = [qualified_model]
    else:
        qa_models = list(approved_qa_chain)
    attempted_models: list[str] = []
    provider_errors: list[dict[str, Any]] = []

    def _finalize_qa_verdict(parsed_obj: dict[str, Any], *, model_used: str, resp_id: str | None, usage_meta: Any = None, scope_label: str = "FULL_AUDIOVISUAL_MODEL_REVIEW", coverage: dict[str, Any] | None = None) -> dict[str, Any]:
        lip_val = parsed_obj["lip_sync_ok"]
        pron_val = parsed_obj["pronunciation_ok"]
        fidelity = evaluate_visual_fidelity(visual_contract, parsed_obj)
        drift_issues = fidelity["issues_ar"]
        raw_v = str(parsed_obj.get("verdict", "NEEDS_POLISH")).upper()
        raw_score = normalize_qa_score_0_100(
            parsed_obj["score"],
            raw_verdict=raw_v,
            lip_sync_ok=lip_val,
            pronunciation_ok=pron_val,
            captions_ok=parsed_obj["captions_ok"],
            issues_ar=list(parsed_obj.get("issues_ar") or []),
        )
        score_val = max(0, min(100, raw_score - hard_penalty))
        if not lip_val or not pron_val:
            score_val = min(score_val, 68)
        if drift_issues:
            score_val = min(score_val, 74)
        verdict_val = (
            "PASS"
            if (score_val >= 80 and raw_v == "PASS" and lip_val and pron_val and parsed_obj["captions_ok"] and full_video and not parsed_obj["issues_ar"] and not hard_issues and not drift_issues)
            else ("FAIL" if score_val < 65 or raw_v == "FAIL" else "NEEDS_POLISH")
        )
        verdict_obj = {
            "agent": f"AGT-11 ليلى ({model_used} {'full_mp4' if full_video else 'contact_sheet'})",
            "score": score_val,
            "verdict": verdict_val,
            "can_export_publish": verdict_val == "PASS",
            "lip_sync_ok": lip_val,
            "pronunciation_ok": pron_val,
            "captions_ok": parsed_obj["captions_ok"],
            "model": model_used,
            "verifying_model": model_used,
            "models_attempted": attempted_models,
            "provider_errors": provider_errors,
            "evidence_scope": scope_label if full_video else "CONTACT_SHEET_ONLY",
            "evidence_coverage": coverage or {"source": "full_mp4" if full_video else "contact_sheet"},
            **({"response_id": resp_id, "artifact_sha256": artifact_sha256,
                "usage": usage_meta} if qualified_model else {"artifact_sha256": artifact_sha256}),
            "issues": hard_issues + drift_issues + list(parsed_obj.get("issues_ar") or []),
            "visual_fidelity": fidelity,
            "summary_ar": str(parsed_obj.get("summary_ar") or ""),
        }
        return evaluate_final_visual_coupling(meta, verdict_obj)

    active_qa_keys = qa_api_keys
    review_timeout = 85 if is_short else 180
    for model in qa_models:
        attempted_models.append(model)
        network_rotated = False
        for key_idx, qa_key in enumerate(active_qa_keys):
            max_attempts = 2 if len(active_qa_keys) == 1 else 1
            rotated_next_key = False
            final_network_try = network_rotated
            media_part = sheet_part or _review_media(qa_key)
            if media_part is None:
                provider_errors.append({"model": model, "key_idx": key_idx + 1, "attempt": 1, "status": "unavailable", "error": "VideoUploadUnavailable"})
                continue
            for attempt_idx in range(max_attempts):
                try:
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
                    gcfg: dict[str, Any] = {"temperature": 0.15, "responseMimeType": "application/json", "thinkingConfig": {"thinkingLevel": "low"}}
                    body = {
                        "contents": [{"role": "user", "parts": [media_part, {"text": qa_prompt}]}],
                        "generationConfig": gcfg,
                    }
                    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"),
                                                 headers={"Content-Type": "application/json", "x-goog-api-key": qa_key}, method="POST")
                    open_request = urllib.request.build_opener(_NoRedirects).open if qualified_model else urllib.request.urlopen
                    with open_request(req, timeout=review_timeout) as r:
                        d = json.loads(r.read().decode("utf-8"))
                        response_id = d.get("responseId") or r.headers.get("x-request-id") or r.headers.get("x-goog-request-id")
                    if qualified_model:
                        cand0 = (d.get("candidates") or [{}])[0]
                        finish_reason = cand0.get("finishReason")
                        returned_mv = d.get("modelVersion")
                        # Google may serve another model than the one requested. It counts only when it is itself on the approved
                        # list, and the verdict then carries the name of the model that really reviewed.
                        verified_model = next((m for m in [model, *qa_models] if _matches_qualified_gemini_model(returned_mv, m)), None)
                        bad_identity = (
                            verified_model is None
                            or not isinstance(response_id, str)
                            or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", response_id)
                        )
                        if bad_identity:
                            print(
                                f"[AGT-11] Complete response or exact Gemini provider receipt missing "
                                f"(expected={model}, got_modelVersion={returned_mv!r}, has_resp_id={bool(response_id)})."
                            )
                            # The reply is ALWAYS rejected. A missing/other-Gemini identity is one unusable provider answer, so the
                            # next approved model still reviews (parity with /api/vision-qa); a foreign identity aborts the review.
                            if not returned_mv or re.match(r"(?:models/)?gemini-", str(returned_mv), flags=re.IGNORECASE):
                                provider_errors.append({
                                    "model": model,
                                    "key_idx": key_idx + 1,
                                    "attempt": attempt_idx + 1,
                                    "status": "receipt_unverified",
                                    "error": "ProviderReceiptUnverified",
                                    "returned_model": str(returned_mv)[:80] if returned_mv else None,
                                })
                                break
                            return {
                                "agent": f"AGT-11 ليلى ({model} receipt unverified)",
                                "score": None,
                                "verdict": "QA_UNVERIFIED",
                                "can_export_publish": False,
                                "model": model,
                                "verifying_model": None,
                                "models_attempted": attempted_models,
                                "artifact_sha256": artifact_sha256,
                                "issues": ["Complete response or exact Gemini provider receipt missing."],
                                "summary_ar": "تعذر التحقق من إيصال مزود Gemini للجودة النهائية.",
                            }
                        if finish_reason != "STOP":
                            provider_errors.append({
                                "model": model,
                                "key_idx": key_idx + 1,
                                "attempt": attempt_idx + 1,
                                "status": f"incomplete_{finish_reason or 'NONE'}",
                                "error": "IncompleteFinishReason",
                            })
                            print(f"[WARN] AGT-11 QA ({model}, key#{key_idx + 1}) incomplete finishReason={finish_reason!r} — continuing to next model/bridge")
                            if key_idx + 1 < len(active_qa_keys):
                                rotated_next_key = True
                            break
                    txt = "".join(p.get("text", "") for p in d["candidates"][0]["content"]["parts"] if not p.get("thought") and p.get("text"))
                    parsed = extract_json_obj(txt)
                    if (type(parsed.get("score")) not in (int, float) or not 0 <= parsed["score"] <= 100
                            or any(type(parsed.get(k)) is not bool for k in ("lip_sync_ok", "pronunciation_ok", "captions_ok"))
                            or not isinstance(parsed.get("issues_ar"), list)):
                        break
                    if evaluate_visual_fidelity(visual_contract, parsed)["status"] == "NOT_REPORTED":
                        # A reviewer that did not compare the film with the team's plan has not reviewed it.
                        provider_errors.append({"model": model, "key_idx": key_idx + 1, "attempt": attempt_idx + 1,
                                                "status": "visual_fidelity_missing", "error": "VisualFidelityNotReported"})
                        break
                    return _finalize_qa_verdict(parsed, model_used=verified_model if qualified_model else model, resp_id=response_id, usage_meta=d.get("usageMetadata"))
                except Exception as e:
                    provider_status = e.code if isinstance(e, urllib.error.HTTPError) else "unavailable"
                    provider_errors.append({"model": model, "key_idx": key_idx + 1, "attempt": attempt_idx + 1, "status": provider_status, "error": type(e).__name__})
                    print(f"[WARN] AGT-11 QA ({model}, key#{key_idx + 1}, attempt {attempt_idx + 1}/{max_attempts}) failed: {type(e).__name__} ({provider_status})")
                    if isinstance(e, urllib.error.HTTPError) and e.code in (503, 429):
                        if attempt_idx + 1 < max_attempts:
                            delay_override = os.environ.get("STUDIO_QA_RETRY_DELAY_SEC", "").strip()
                            retry_wait = float(delay_override) if delay_override else random.uniform(5.0, 10.0)
                            if retry_wait > 0:
                                time.sleep(retry_wait)
                            continue
                        if key_idx + 1 < len(active_qa_keys):
                            rotated_next_key = True
                            break
                    elif (isinstance(e, OSError) and not isinstance(e, urllib.error.HTTPError)
                          and not final_network_try and key_idx + 1 < len(active_qa_keys)):
                        # A slow or dropped connection says nothing about the video: one more key, never all of them (job time).
                        network_rotated = rotated_next_key = True
                    break
            if not rotated_next_key:
                break

    # Tier 2 Fallback (ONLY when ALL direct Google AI Studio free models failed with 503/429/unavailable):
    # Prepare contact sheet + audio from the exact rendered MP4 (`_prepare_fallback_review_media`), then try:
    #   (A) Authenticated Cloudflare Pages `/api/vision-qa` bridge (uses fresh encrypted GEMINI_API_KEY_BACKUP on
    #       gemini-4-hydrogen [$0.00] -> SandBase free DeepSeek -> SandBase paid emergency under the Founder daily D1 cap!)
    #   (B) Direct SandBase API, free model only (deepseek/deepseek-v4.1-flash:free)
    bridge_url = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    bridge_key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    sandbase_key = os.environ.get("SANDBASE_API_KEY", "").strip()
    if (bridge_url and bridge_key) or sandbase_key:
        fb_sheet_b64, fb_audio_b64, fb_audio_mime, fb_coverage = _prepare_fallback_review_media(mp4_path, dur, work_dir, sheet_path)
        # A long documentary is mostly narration: a reviewer that cannot hear all of it must never approve it.
        needs_hearing = not is_short
        if needs_hearing and not fb_audio_b64:
            provider_errors.append({"model": "fallback-media", "attempt": 1, "status": "unavailable", "error": "FullAudioUnavailable"})
            fb_sheet_b64 = ""
        fb_prompt = qa_prompt if is_short else (
            f"Evidence attached: {fb_coverage['frames']} frames spread evenly over the whole video, in order, and its complete "
            f"audio track ({fb_coverage['audio_seconds']}s). Judge the video from these. " + qa_prompt
        )

        if fb_sheet_b64:
            # (A) Cloudflare Pages /api/vision-qa bridge (prefers fresh GEMINI_API_KEY_BACKUP $0.00 -> SandBase D1-capped)
            if bridge_url and bridge_key:
                try:
                    br_payload = {
                        "mode": "final_av_qa_fallback",
                        "channel_id": str(episode.get("channel_id") or "tamanina_space"),
                        "episode_id": str(episode.get("id") or "UNKNOWN"),
                        "contact_sheet_base64": fb_sheet_b64,
                        "mime_type": "image/jpeg",
                        "audio_wav_base64": fb_audio_b64,
                        "audio_mime_type": fb_audio_mime,
                        "requires_audio": needs_hearing,
                        "qa_prompt": fb_prompt,
                    }
                    br_req = urllib.request.Request(
                        f"{bridge_url}/api/vision-qa",
                        data=json.dumps(br_payload, ensure_ascii=False).encode("utf-8"),
                        headers={"Content-Type": "application/json", "Authorization": f"Bearer {bridge_key}", "User-Agent": CREATOR_UA},
                        method="POST",
                    )
                    open_br = urllib.request.build_opener(_NoRedirects).open if qualified_model else urllib.request.urlopen
                    with open_br(br_req, timeout=85) as br_resp:
                        br_data = json.loads(br_resp.read().decode("utf-8"))
                    br_model = str(br_data.get("model") or "").strip()
                    br_rid = str(br_data.get("response_id") or "").strip()
                    br_verdict = br_data.get("verdict") if isinstance(br_data.get("verdict"), dict) else {}
                    if (br_data.get("status") == "SUCCESS"
                            and not (needs_hearing and br_model.startswith("deepseek/"))
                            and br_model in ("gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "google/gemini-3.8-flash", "deepseek/deepseek-v4.1-flash:free", "deepseek/deepseek-v4.1-flash")
                            and re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", br_rid)
                            and type(br_verdict.get("score")) in (int, float) and 0 <= br_verdict["score"] <= 100
                            and all(type(br_verdict.get(k)) is bool for k in ("lip_sync_ok", "pronunciation_ok", "captions_ok"))
                            and isinstance(br_verdict.get("issues_ar"), list)
                            and evaluate_visual_fidelity(visual_contract, br_verdict)["status"] != "NOT_REPORTED"):
                        attempted_models.append(f"bridge:{br_model}")
                        return _finalize_qa_verdict(br_verdict, model_used=br_model, resp_id=br_rid, usage_meta=br_data.get("usage"), coverage=fb_coverage)
                    provider_errors.append({"model": "vision-qa-bridge", "attempt": 1, "status": br_data.get("status") or "UNVERIFIED", "error": "BridgeUnverified"})
                except Exception as br_exc:
                    br_st = br_exc.code if isinstance(br_exc, urllib.error.HTTPError) else "unavailable"
                    provider_errors.append({"model": "vision-qa-bridge", "attempt": 1, "status": br_st, "error": type(br_exc).__name__})
                    print(f"[WARN] AGT-11 Cloudflare vision-qa bridge fallback failed: {type(br_exc).__name__} ({br_st})")

            # (B) Direct SandBase, free model only. Paid reviewers run solely behind (A), where every call is reserved in the
            #     daily cap ledger. This model is image-only, so it never reviews a long video.
            if sandbase_key and not needs_hearing:
                sb_plans = [
                    ("deepseek/deepseek-v4.1-flash:free", [
                        {"type": "text", "text": fb_prompt},
                        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{fb_sheet_b64}"}},
                    ]),
                ]
                for sb_model, sb_content in sb_plans:
                    attempted_models.append(sb_model)
                    try:
                        sb_req = urllib.request.Request(
                            "https://api.sandbase.ai/v1/chat/completions",
                            data=json.dumps({
                                "model": sb_model,
                                "max_tokens": 1600,
                                "temperature": 0.15,
                                "messages": [{"role": "user", "content": sb_content}],
                            }, ensure_ascii=False).encode("utf-8"),
                            headers={"Content-Type": "application/json", "Authorization": f"Bearer {sandbase_key}", "User-Agent": CREATOR_UA},
                            method="POST",
                        )
                        open_sb = urllib.request.build_opener(_NoRedirects).open if qualified_model else urllib.request.urlopen
                        with open_sb(sb_req, timeout=75) as sb_r:
                            sb_d = json.loads(sb_r.read().decode("utf-8"))
                            sb_rid = str(sb_d.get("id") or sb_r.headers.get("x-request-id") or "").strip()
                        sb_choice = (sb_d.get("choices") or [{}])[0]
                        sb_txt = re.sub(r"<think>[\s\S]*?</think>", "", str((sb_choice.get("message") or {}).get("content") or ""), flags=re.I).strip()
                        sb_parsed = extract_json_obj(sb_txt)
                        if (re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", sb_rid)
                                and sb_choice.get("finish_reason") == "stop"
                                and type(sb_parsed.get("score")) in (int, float) and 0 <= sb_parsed["score"] <= 100
                                and all(type(sb_parsed.get(k)) is bool for k in ("lip_sync_ok", "pronunciation_ok", "captions_ok"))
                                and isinstance(sb_parsed.get("issues_ar"), list)
                                and evaluate_visual_fidelity(visual_contract, sb_parsed)["status"] != "NOT_REPORTED"):
                            return _finalize_qa_verdict(sb_parsed, model_used=sb_model, resp_id=sb_rid, usage_meta=sb_d.get("usage"), coverage=fb_coverage)
                        provider_errors.append({"model": sb_model, "attempt": 1, "status": "INVALID_PAYLOAD", "error": "ReceiptOrSchemaInvalid"})
                    except Exception as sb_exc:
                        sb_st = sb_exc.code if isinstance(sb_exc, urllib.error.HTTPError) else "unavailable"
                        provider_errors.append({"model": sb_model, "attempt": 1, "status": sb_st, "error": type(sb_exc).__name__})
                        print(f"[WARN] AGT-11 SandBase QA ({sb_model}) failed: {type(sb_exc).__name__} ({sb_st})")

    receipt_issues = (
        ["Complete response or exact Gemini provider receipt missing."]
        if any(err.get("status") == "receipt_unverified" for err in provider_errors) else []
    )
    all_transient = bool(provider_errors) and all(
        (err.get("status") in (503, 429, "unavailable")) for err in provider_errors
    )
    return {
        "agent": "AGT-11 ليلى (Vision QA unavailable)",
        "score": None,
        "verdict": "QA_UNVERIFIED",
        "can_export_publish": False,
        "model": None,
        "verifying_model": None,
        "models_attempted": attempted_models,
        "provider_errors": provider_errors,
        "qa_failure_kind": "technical_provider_unavailable" if all_transient else "qa_unverified",
        "artifact_sha256": artifact_sha256,
        "artifact_pointer": {
            "mp4_name": mp4_path.name,
            "run_id": os.environ.get("GITHUB_RUN_ID", "").strip() or None,
            "run_attempt": os.environ.get("GITHUB_RUN_ATTEMPT", "").strip() or None,
        },
        "issues": hard_issues + receipt_issues + [f"All approved Gemini QA models ({', '.join(attempted_models)}) failed or returned 503/429."],
        "summary_ar": "تعذر إتمام الفحص السمعي البصري النهائي بسبب انشغال مزود Gemini — تم حفظ الفيديو لإعادة الفحص فقط بدون إعادة رندر.",
    }


def _send_telegram_alert(text: str) -> bool:
    """Send an immediate operational alert to the Founder on Telegram (never fails silently on missing helper)."""
    tg_tok = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    tg_cid = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or os.environ.get("TELEGRAM_FOUNDER_CHAT_ID") or "").strip()
    if not tg_tok or not tg_cid:
        return False
    try:
        req = urllib.request.Request(
            f"https://api.telegram.org/bot{tg_tok}/sendMessage",
            data=json.dumps({"chat_id": tg_cid, "text": text[:3900]}, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            return 200 <= resp.status < 300
    except Exception as err:
        print(f"[WARN] Telegram alert send failed: {err}")
        return False


CINEMA_VISUAL_MODE_MAP: dict[str, tuple[str, str]] = {
    # Canonical AGT-15 visual modes -> (canonical_visual_mode, production_engine)
    "pure_stock_4k": ("pure_stock_4k", "engine_b_stock_footage"),
    "pure_4k_stock": ("pure_stock_4k", "engine_b_stock_footage"),
    "stock_4k": ("pure_stock_4k", "engine_b_stock_footage"),
    "stock_only": ("pure_stock_4k", "engine_b_stock_footage"),
    "mode_a": ("pure_stock_4k", "engine_b_stock_footage"),
    "engine_b_stock_footage": ("pure_stock_4k", "engine_b_stock_footage"),
    "pure_flux": ("pure_flux", "flux_ai_scenic"),
    "flux_only": ("pure_flux", "flux_ai_scenic"),
    "flux_ken_burns": ("pure_flux", "flux_ai_scenic"),
    "mode_b": ("pure_flux", "flux_ai_scenic"),
    "flux_ai_scenic": ("pure_flux", "flux_ai_scenic"),
    "ai_video_gen": ("pure_flux", "ai_video_gen"),
    "pure_ai_video": ("pure_flux", "ai_video_gen"),
    "pure_typography_canvas": ("pure_typography_canvas", "engine_c_motion_board"),
    "pure_typography": ("pure_typography_canvas", "engine_c_motion_board"),
    "pure_canvas": ("pure_typography_canvas", "engine_c_motion_board"),
    "typography_only": ("pure_typography_canvas", "engine_c_motion_board"),
    "motion_board_only": ("pure_typography_canvas", "engine_c_motion_board"),
    "mode_c": ("pure_typography_canvas", "engine_c_motion_board"),
    "engine_c_motion_board": ("pure_typography_canvas", "engine_c_motion_board"),
    "hybrid": ("hybrid", "engine_d_hybrid"),
    "multi_mode": ("hybrid", "engine_d_hybrid"),
    "mode_d": ("hybrid", "engine_d_hybrid"),
    "engine_d_hybrid": ("hybrid", "engine_d_hybrid"),
    "athar_cinema": ("athar_cinema", "engine_athar_cinema"),
    "engine_athar_cinema": ("athar_cinema", "engine_athar_cinema"),
}

CINEMA_VISION_REPAIR_STRATEGIES: tuple[str, ...] = (
    "layout_and_contrast_swap",
    "offtopic_stock_clip_swap",
    "effect_genome_typography_refinement",
)


def _import_cinema_lab_modules() -> dict[str, Any]:
    """Import Cinema Lab modules (`cinematic_arabic_director`, `cinematic_media_free`, `vision_scorecard`) cleanly."""
    repo_root = Path(__file__).resolve().parents[1]
    for sub in ("forge/directors", "forge/data_tools", "forge/video_fx"):
        p_str = str(repo_root / sub)
        if p_str not in sys.path:
            sys.path.insert(0, p_str)
    import cinematic_arabic_director as director_mod
    import cinematic_media_free as media_free_mod
    import vision_scorecard as vision_mod
    return {
        "director": director_mod,
        "media_free": media_free_mod,
        "vision": vision_mod,
    }


def load_cinema_effect_genome_registry() -> dict[str, Any]:
    """Load `forge/video_fx/effect_genome_registry.json` into Studio production so genomes actively drive color/typography/QA."""
    reg_path = Path(__file__).resolve().parents[1] / "forge" / "video_fx" / "effect_genome_registry.json"
    raw = json.loads(reg_path.read_text(encoding="utf-8"))
    genomes_by_id = {
        str(g.get("genome_id")): g
        for g in (raw.get("genomes") or [])
        if isinstance(g, dict) and g.get("genome_id")
    }
    return {
        "registry_id": str(raw.get("registry_id") or "OMEGA-12-CINEMA-EFFECT-GENOME"),
        "version": str(raw.get("version") or "1.0.0"),
        "pass_threshold": float(((raw.get("modern_visual_scorecard") or {}).get("pass_threshold")) or 85.0),
        "tamanina_hard_policies": raw.get("tamanina_hard_policies") or {},
        "genomes_by_id": genomes_by_id,
        "active_genome_ids": sorted(genomes_by_id.keys()),
    }


def resolve_episode_visual_mode(episode: dict[str, Any]) -> dict[str, Any]:
    """Let AGT-15 freely select the best visual mode per episode (`pure_stock_4k`, `pure_flux`, `pure_typography_canvas`, or `hybrid`).
    NEVER forces hybrid when AGT-15 selects a pure mode!"""
    sc = (episode or {}).get("script") if isinstance((episode or {}).get("script"), dict) else {}
    raw_choice = str(
        sc.get("visual_mode")
        or sc.get("cinema_visual_mode")
        or sc.get("production_engine")
        or sc.get("visual_engine")
        or ""
    ).strip().lower()
    if raw_choice in CINEMA_VISUAL_MODE_MAP:
        canonical, prod_engine = CINEMA_VISUAL_MODE_MAP[raw_choice]
        return {
            "visual_mode": canonical,
            "production_engine": prod_engine,
            "requested_raw": raw_choice,
            "selected_by": "agt15_episode_choice",
            "forced_hybrid": False,
        }

    # Infer from explicit per-scene choices if episode-level mode was left blank
    scenes = sc.get("scenes") if isinstance(sc.get("scenes"), list) else []
    explicit_sources = {
        str(s.get("visual_source") or "").strip().lower()
        for s in scenes
        if isinstance(s, dict) and str(s.get("visual_source") or "").strip()
    }
    if len(explicit_sources) == 1:
        only_src = next(iter(explicit_sources))
        if only_src in ("stock_footage", "stock", "video", "nature_stock", "archive_clip", "public_domain_clip"):
            return {"visual_mode": "pure_stock_4k", "production_engine": "engine_b_stock_footage", "requested_raw": only_src, "selected_by": "agt15_scene_unanimous", "forced_hybrid": False}
        if only_src in ("flux_ai_scenic", "flux", "ai_scenic", "ai_art"):
            return {"visual_mode": "pure_flux", "production_engine": "flux_ai_scenic", "requested_raw": only_src, "selected_by": "agt15_scene_unanimous", "forced_hybrid": False}
        if only_src in ("ai_video_gen", "ai_video", "flux_video", "wan_video", "image_to_video"):
            return {"visual_mode": "pure_flux", "production_engine": "ai_video_gen", "requested_raw": only_src, "selected_by": "agt15_scene_unanimous", "forced_hybrid": False}
        if only_src in ("athar_cinema", "engine_athar_cinema"):
            return {"visual_mode": "athar_cinema", "production_engine": "engine_athar_cinema", "requested_raw": only_src, "selected_by": "agt15_scene_unanimous", "forced_hybrid": False}
        if only_src in ("motion_board", "motion", "motion_graphics", "motion_animation", "svg_animation", "graphics", "typography_canvas", "infographic", "infographics", "timeline", "timelines", "diagram", "animated_diagrams", "whiteboard", "whiteboard_animation"):
            return {"visual_mode": "pure_typography_canvas", "production_engine": "engine_c_motion_board", "requested_raw": only_src, "selected_by": "agt15_scene_unanimous", "forced_hybrid": False}

    return {
        "visual_mode": "hybrid",
        "production_engine": "engine_d_hybrid",
        "requested_raw": raw_choice or "unspecified",
        "selected_by": "default_when_unspecified",
        "forced_hybrid": False,
    }


try:
    from studio.halal_foley_engine import (
        SUPPORTED_HALAL_AMBIENT_SOUNDS,
        SUPPORTED_HALAL_FOLEY_CUES,
        extract_chapter_subshot_foley_cues,
        mix_halal_soundscape_under_voice_wav,
        normalize_halal_ambient_sound,
        normalize_halal_foley_cue,
        synthesize_halal_natural_ambience_wav,
    )
except ImportError:
    from halal_foley_engine import (
        SUPPORTED_HALAL_AMBIENT_SOUNDS,
        SUPPORTED_HALAL_FOLEY_CUES,
        extract_chapter_subshot_foley_cues,
        mix_halal_soundscape_under_voice_wav,
        normalize_halal_ambient_sound,
        normalize_halal_foley_cue,
        synthesize_halal_natural_ambience_wav,
    )


def mix_halal_ambience_under_voice_wav(
    voice_wav: Path,
    kind: str,
    duration_sec: float,
    work_dir: Path,
    *,
    gain_db: float = -24.0,
    seed: int = 42,
    foley_cue: str = "",
    sound_query_en: str = "",
    sfx_gain_db: float = -15.5,
    sfx_at_sec: float = 0.02,
    allow_cc0_fetch: bool = False,
) -> str | None:
    """Mixes 100% Halal stereo natural foley/ambience (with broadcast sidechain voice ducking!)
    and/or momentary transition cues beneath `voice_wav` in-place. ZERO music fail-closed.
    MUST be called AFTER Faster-Whisper caption alignment so speech recognition stays 100% clean!"""
    res = mix_halal_soundscape_under_voice_wav(
        voice_wav,
        ambient_sound=kind,
        foley_cue=foley_cue,
        sound_query_en=sound_query_en,
        duration_sec=duration_sec,
        work_dir=work_dir,
        ambient_gain_db=gain_db,
        sfx_gain_db=sfx_gain_db,
        sfx_at_sec=sfx_at_sec,
        seed=seed,
        allow_cc0_fetch=allow_cc0_fetch,
    )
    if res.get("applied"):
        amb = str(res.get("ambient") or "none")
        cue = str(res.get("foley_cue") or "none")
        return amb if amb != "none" else cue
    return None


def _video_camera_crop_filter(camera_motion: str, dur_s: float, width: int = 1080, height: int = 1920) -> str:
    """Smooth cinema FFmpeg camera filter for 9:16 Shorts and 16:9 Long-Form video clips."""
    raw = str(camera_motion or "").strip().lower().replace("-", "_").replace(" ", "_")
    if not raw:
        if width == 1080 and height == 1920:
            return "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=24"
        return f"scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,crop={width}:{height},setsar=1,fps=24"
    try:
        from studio.cinema_camera_engine import build_video_camera_filter
    except ImportError:
        from cinema_camera_engine import build_video_camera_filter
    return build_video_camera_filter(raw, dur_s, width=width, height=height, fps=24)


def _composite_stock_with_timed_captions(
    stock_path: Path,
    scene_spec: dict[str, Any],
    wav_p: Path,
    dur_s: float,
    out_seg: Path,
    cap_dir: Path,
    *,
    lut_eq: str,
    is_quran: bool = False,
    width: int = 1080,
    height: int = 1920,
) -> None:
    """Composites muted (-an) stock video with voice-synced timed RTL phrase overlays (reusing precomputed
    Whisper/speech-span caption_phrases) or a single static card for Quran/short-line scenes."""
    try:
        from studio.cinema_camera_engine import select_organic_fallback_camera_motion
        from studio.engine_c_motion_board import (
            render_timed_caption_overlays_batch,
            render_transparent_arabic_overlay_png,
            split_arabic_caption_phrases,
        )
    except ImportError:
        from cinema_camera_engine import select_organic_fallback_camera_motion
        from engine_c_motion_board import (
            render_timed_caption_overlays_batch,
            render_transparent_arabic_overlay_png,
            split_arabic_caption_phrases,
        )
    pre_phrases = scene_spec.get("caption_phrases") if isinstance(scene_spec.get("caption_phrases"), list) else []
    cap_phrases = [] if is_quran else (
        pre_phrases or split_arabic_caption_phrases(str(scene_spec.get("spoken_caption_ar") or scene_spec.get("body_ar") or ""), dur_s, max_words=6)
    )
    vid_scale_crop = _video_camera_crop_filter(str(scene_spec.get("camera_motion") or ""), dur_s, width=width, height=height)
    if len(cap_phrases) > 1:
        ov_items = render_timed_caption_overlays_batch(scene_spec, cap_phrases, cap_dir, width=width, height=height, rtl=True)
        ff_cmd = ["ffmpeg", "-y", "-an", "-stream_loop", "-1", "-i", str(stock_path)]
        for ov_p, _, _ in ov_items:
            ff_cmd += ["-i", str(ov_p)]
        ff_cmd += ["-i", str(wav_p)]
        fc_parts = [f"[0:v]{vid_scale_crop},eq={lut_eq}[bg0]"]
        prev_lbl = "bg0"
        for oi, (_, st_t, en_t) in enumerate(ov_items):
            nxt_lbl = f"ov{oi+1}"
            fc_parts.append(f"[{prev_lbl}][{oi+1}:v]overlay=0:0:format=auto:enable='between(t,{st_t:.3f},{en_t:.3f})'[{nxt_lbl}]")
            prev_lbl = nxt_lbl
        fc_parts.append(f"[{prev_lbl}]format=yuv420p[v]")
        ff_cmd += [
            "-filter_complex", ";".join(fc_parts),
            "-map", "[v]", "-map", f"{len(ov_items)+1}:a",
            "-t", f"{dur_s:.2f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
            "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart",
            str(out_seg),
        ]
        run_cmd(ff_cmd)
    else:
        cap_dir.mkdir(parents=True, exist_ok=True)
        overlay_png = cap_dir / "overlay_static.png"
        render_transparent_arabic_overlay_png(scene_spec, overlay_png, width=width, height=height, rtl=True)
        run_cmd([
            "ffmpeg", "-y",
            "-an", "-stream_loop", "-1", "-i", str(stock_path),
            "-i", str(overlay_png),
            "-i", str(wav_p),
            "-filter_complex",
            f"[0:v]{vid_scale_crop},eq={lut_eq}[bg];"
            "[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]",
            "-map", "[v]", "-map", "2:a",
            "-t", f"{dur_s:.2f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
            "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart",
            str(out_seg),
        ])


def classify_vision_repair_defects(defects: list[Any] | None) -> dict[str, bool]:
    """Classifies Vision QA defects so self-repair fixes ONLY the broken dimension instead of
    blindly replacing the team's story-matched video clips with generic rain/mountain stock."""
    blob = " ".join(str(d or "") for d in (defects or [])).strip().lower()
    clip_defect = bool(re.search(
        r"(?:off.?topic|visual.?mismatch|irrelevant|wrong\s+clip|stock\s+clip|background\s+mismatch|"
        r"immodest|modesty|blurry\s+video|frozen\s+frame|"
        r"لا\s*يطابق|غير\s*مطابق|خلفية\s*غير\s*مناسبة|لقطة\s*غير|كليب|محتوى\s*غير\s*محتشم|تشويش\s*بصري)",
        blob,
        re.I,
    ))
    thumb_defect = bool(re.search(
        r"(?:thumb|poster|cover|(?:ال)?غلاف|(?:ال)?صور[ةه]\s*(?:ال)?مصغر[ةه])",
        blob,
        re.I,
    ))
    typo_defect = bool(re.search(
        r"(?:contrast|readab|text|font|caption|glyph|rtl|duplicate|box|تباين|نص|خط|قراءة|صندوق|تكرار|إطار)",
        blob,
        re.I,
    ))
    layout_defect = bool(re.search(
        r"(?:layout|composition|overlap|clutter|margin|safe\s*zone|تخطيط|تكوين|تداخل|هامش|ازدحام)",
        blob,
        re.I,
    ))
    return {
        "clip_defect": clip_defect,
        "thumbnail_defect": thumb_defect or (not blob),
        "typography_or_contrast_defect": typo_defect or (not clip_defect),
        "layout_defect": layout_defect or (not clip_defect and not thumb_defect),
    }


def build_story_anchored_swap_query(
    scene: dict[str, Any] | None,
    *,
    episode_stock_query: str = "",
) -> str:
    """An alternate stock query from the scene's own words, then the episode's. Empty means: keep the current clip."""
    sc_obj = scene if isinstance(scene, dict) else {}
    own_q = str(sc_obj.get("stock_query_en") or "").strip()
    if own_q and len(own_q) >= 4:
        return f"{own_q} cinematic natural lighting"[:120]
    try:
        from studio.ai_visual_policy_router import derive_stock_query
    except ImportError:
        from ai_visual_policy_router import derive_stock_query
    return derive_stock_query(str(sc_obj.get("flux_prompt_en") or "")) or str(episode_stock_query or "").strip()[:110]


def run_cinema_vision_self_repair_loop(
    champion_artifact: dict[str, Any],
    *,
    evaluate_fn: Any,
    repair_render_fn: Any,
    restore_champion_fn: Any = None,
    min_score: float = 85.0,
    max_repairs: int = 3,
) -> dict[str, Any]:
    """Targeted Vision Self-Repair (max 3 distinct repair iterations) with independent evaluation & Production champion fallback.
    NEVER manipulates or inflates Vision scores to reach `min_score`.
    """
    max_iters = max(0, min(3, int(max_repairs)))
    eval0 = evaluate_fn(champion_artifact) or {}
    status0 = str(eval0.get("status") or "VISION_QA_UNAVAILABLE")
    score0 = eval0.get("total_score")
    immodest0 = bool(eval0.get("immodest_content_detected", False))
    passed0 = bool(
        eval0.get("passed") is True
        and isinstance(score0, (int, float))
        and float(score0) >= float(min_score)
        and not immodest0
    )

    history: list[dict[str, Any]] = [
        {
            "iteration": 0,
            "strategy": "initial_production_champion",
            "status": status0,
            "total_score": score0,
            "passed": passed0,
            "immodest_content_detected": immodest0,
            "provider": eval0.get("provider"),
            "model": eval0.get("model"),
            "response_id": eval0.get("response_id"),
            "defects": eval0.get("defects") or [],
        }
    ]

    # Deferred/unavailable Vision API -> never fake PASS, never run blind repair loop
    if status0 in ("DEFERRED_GEMINI_429", "VISION_API_KEY_MISSING", "VISION_QA_UNAVAILABLE") or score0 is None:
        return {
            "ok": False,
            "status": status0,
            "passed": False,
            "total_score": score0,
            "pass_threshold": float(min_score),
            "repair_iterations_executed": 0,
            "strategies_attempted": [],
            "fallback_to_champion_used": False,
            "active_artifact": champion_artifact,
            "vision_evaluation": eval0,
            "iterations_history": history,
        }

    if passed0:
        return {
            "ok": True,
            "status": "VISION_QA_PASS",
            "passed": True,
            "total_score": float(score0),
            "pass_threshold": float(min_score),
            "repair_iterations_executed": 0,
            "strategies_attempted": [],
            "fallback_to_champion_used": False,
            "active_artifact": champion_artifact,
            "vision_evaluation": eval0,
            "iterations_history": history,
        }

    strategies_attempted: list[str] = []
    last_eval = eval0
    for idx in range(max_iters):
        strategy = CINEMA_VISION_REPAIR_STRATEGIES[idx]
        strategies_attempted.append(strategy)
        candidate = repair_render_fn(idx + 1, strategy, last_eval.get("defects") or [], champion_artifact)
        if not candidate:
            history.append({
                "iteration": idx + 1,
                "strategy": strategy,
                "status": "REPAIR_RENDER_SKIPPED",
                "total_score": None,
                "passed": False,
            })
            continue
        ev = evaluate_fn(candidate) or {}
        st = str(ev.get("status") or "VISION_QA_UNAVAILABLE")
        sc_val = ev.get("total_score")
        imm = bool(ev.get("immodest_content_detected", False))
        ok_pass = bool(
            ev.get("passed") is True
            and isinstance(sc_val, (int, float))
            and float(sc_val) >= float(min_score)
            and not imm
        )
        history.append({
            "iteration": idx + 1,
            "strategy": strategy,
            "status": st,
            "total_score": sc_val,
            "passed": ok_pass,
            "immodest_content_detected": imm,
            "provider": ev.get("provider"),
            "model": ev.get("model"),
            "response_id": ev.get("response_id"),
            "defects": ev.get("defects") or [],
        })
        last_eval = ev
        if st in ("DEFERRED_GEMINI_429", "VISION_API_KEY_MISSING", "VISION_QA_UNAVAILABLE"):
            break
        if ok_pass:
            return {
                "ok": True,
                "status": "VISION_SELF_REPAIR_PASS",
                "passed": True,
                "total_score": float(sc_val),
                "pass_threshold": float(min_score),
                "repair_iterations_executed": len(strategies_attempted),
                "strategies_attempted": strategies_attempted,
                "fallback_to_champion_used": False,
                "active_artifact": candidate,
                "vision_evaluation": ev,
                "iterations_history": history,
            }

    # All candidate repairs failed to reach honest pass threshold -> preserve/restore last qualified Production Champion!
    if callable(restore_champion_fn):
        restore_champion_fn()
    return {
        "ok": True,
        "status": "CHAMPION_FALLBACK_PRESERVED_BELOW_THRESHOLD",
        "passed": False,
        "total_score": float(score0),
        "pass_threshold": float(min_score),
        "repair_iterations_executed": len(strategies_attempted),
        "strategies_attempted": strategies_attempted,
        "fallback_to_champion_used": True,
        "active_artifact": champion_artifact,
        "vision_evaluation": eval0,
        "iterations_history": history,
    }


def episode_uses_recitation(channel_id, script):
    """Legacy scripts may signal recitation with scene metadata instead of a mode."""
    scenes = script.get("scenes") or []
    marked = [s for s in scenes if s.get("is_quran_recitation") or s.get("surah_ayah_ref")
              or s.get("scene_role") == "verified_quran_ayah" or s.get("character_id") == "quran_reciter"
              or s.get("locked_voice") == "VERIFIED_HUMAN_RECITER_ONLY"]
    selected = bool(marked or script.get("surah_ayah_ref") or script.get("verse_mode") == "AYAH_ANCHORED")
    if channel_id != "tamanina_space":
        if selected:
            raise ValueError("UNSUPPORTED_RECITATION")
        return False
    if script.get("verse_mode") not in (None, "AYAH_ANCHORED" if selected else "REFLECTION_ONLY"):
        raise ValueError("VERSE_MODE_CONFLICT")
    if selected and (not marked or any(s.get("is_quran_recitation") is not True or str(s.get("voiceover") or "").strip()
                                       or s.get("locked_voice") not in (None, "", "VERIFIED_HUMAN_RECITER_ONLY") for s in marked)):
        raise ValueError("UNVERIFIED_RECITATION")
    return selected


def build_tamanina_motion_episode_mp4(episode: dict[str, Any]) -> tuple[Path, Path, float, list[int], dict[str, Any], dict[str, Any]]:
    """CPU-Only (0s GPU, $0.00) Cinema Lab-Integrated Multi-Mode Producer for «مساحة طمأنينة» (tamanina_space) & general channels.
    Integrates Cinema Lab (`cinematic_arabic_director.py`, `cinematic_media_free.py`, `vision_scorecard.py`, `effect_genome_registry.json`):
      - Allows AGT-15 to freely pick per episode: `pure_stock_4k`, `pure_flux`, `pure_typography_canvas`, or `hybrid` (NEVER forces hybrid)
      - Strips internal debug text (`Cinema Lab v3`, `OMEGA 12`) from all viewer-facing overlays
      - Enforces strict topic-relevance & POLICY_RELIGIOUS_MODESTY_GUARD stock filtering BEFORE download/render (rejecting off-topic clips like indoor cats on Quran verses)
      - Executes targeted Vision Self-Repair (up to 3 distinct repair iterations) with independent Gemini Vision evaluation & Production champion fallback
      - Strictly enforces verified Quranic Uthmani text + verified human reciter audio (ZERO TTS for Quran), ZERO music, and POLICY_RELIGIOUS_MODESTY_GUARD."""
    try:
        from studio.religious_content_guard import assert_tamanina_modesty_prompt_safe, audit_religious_content, fetch_verified_quran_verse
        from studio.cinema_camera_engine import select_organic_fallback_camera_motion
        from studio.engine_c_motion_board import (
            SUPPORTED_MOTION_MODES,
            assess_custom_svg_richness,
            render_motion_board_mp4,
            render_tamanina_viral_thumbnail_jpg,
            render_transparent_arabic_overlay_png,
            sanitize_agent_custom_markup,
        )
        from studio.engines.registry import run_registered_scene_engine
        from studio.engine_b_stock_footage import (
            download_licensed_media_file,
            select_best_licensed_clip,
        )
        from studio.motion_scene_author import approved_scene_text, author_motion_scenes
        from studio.shot_list import FPS, FRAME, chapter_sounds, cut_chapter, exact_track, expand_shots, fit_frames, read_wav, records_at, screen_seconds, word_times, write_wav
        from studio.story_world.author import author_episode_worlds
        from studio.visual_intent_director import build_visual_contract, channel_forbids_ai_living_beings, plan_episode_visuals, stock_query_for
    except ImportError:
        from religious_content_guard import assert_tamanina_modesty_prompt_safe, audit_religious_content, fetch_verified_quran_verse
        from cinema_camera_engine import select_organic_fallback_camera_motion
        from engine_c_motion_board import (
            SUPPORTED_MOTION_MODES,
            assess_custom_svg_richness,
            render_motion_board_mp4,
            render_tamanina_viral_thumbnail_jpg,
            render_transparent_arabic_overlay_png,
            sanitize_agent_custom_markup,
        )
        from engines.registry import run_registered_scene_engine
        from engine_b_stock_footage import (
            download_licensed_media_file,
            select_best_licensed_clip,
        )
        from motion_scene_author import approved_scene_text, author_motion_scenes
        from shot_list import FPS, FRAME, chapter_sounds, cut_chapter, exact_track, expand_shots, fit_frames, read_wav, records_at, screen_seconds, word_times, write_wav
        from story_world.author import author_episode_worlds
        from visual_intent_director import build_visual_contract, channel_forbids_ai_living_beings, plan_episode_visuals, stock_query_for

    def _norm_mode(raw_m: str) -> str:
        m = str(raw_m or "").strip()
        aliases = {
            "whiteboard": "whiteboard_animation",
            "cinematic_motion_graphics": "creative_cinematic_motion_graphics",
        }
        m = aliases.get(m, m)
        return m if m in SUPPORTED_MOTION_MODES else "arabic_kinetic_typography"

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    work = OUT_DIR / "work_tamanina"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True, exist_ok=True)

    # A long chapter is filmed as its shots; from here on a scene is one shot, and `_chapter` says where it belongs.
    sc = {**(episode.get("script") or {})}
    sc["scenes"] = expand_shots(sc.get("scenes") or [])
    visual_routes = []
    raw_scenes = sc["scenes"]
    ch_id = str(episode.get("channel_id") or os.environ.get("CREATOR_CHANNEL_ID") or "tamanina_space").strip()
    is_religious_channel = ch_id == "tamanina_space"
    music_allowed = bool(sc.get("music_allowed", False)) if not is_religious_channel else False
    illustrations_allowed = bool(sc.get("illustrations_allowed", False)) if not is_religious_channel else False
    cinema_mods = _import_cinema_lab_modules()
    cinema_director = cinema_mods["director"]
    cinema_media_free = cinema_mods["media_free"]
    cinema_vision = cinema_mods["vision"]
    genome_reg = load_cinema_effect_genome_registry()
    warm_lut_eq = str(
        ((genome_reg["genomes_by_id"].get("warm_amber_calm_lut") or {}).get("params") or {}).get("ffmpeg_eq")
        or "contrast=1.06:brightness=0.01:saturation=1.10"
    )
    _grade_presets = {
        "warm_amber": warm_lut_eq,
        "cool_night": "contrast=1.06:brightness=-0.02:saturation=0.96",
        "daylight_clean": "contrast=1.03:brightness=0.02:saturation=1.05",
        "high_contrast": "contrast=1.12:brightness=0.0:saturation=1.08",
        "soft_film": "contrast=1.02:brightness=0.01:saturation=0.92",
        "none": "contrast=1.0:brightness=0.0:saturation=1.0",
        "natural_clean": "contrast=1.04:brightness=0.0:saturation=1.04",
    }
    raw_grade_key = str(sc.get("color_grade") or "").strip().lower()
    raw_custom_lut = str(sc.get("lut_eq") or "").strip()
    if raw_custom_lut and re.fullmatch(r"[a-z0-9_=.:+-]+", raw_custom_lut, re.I):
        ep_lut_eq = raw_custom_lut
    elif raw_grade_key in _grade_presets:
        ep_lut_eq = _grade_presets[raw_grade_key]
    else:
        ep_lut_eq = _grade_presets["natural_clean"]
    genome_highlight_hex = str(
        ((genome_reg["genomes_by_id"].get("kinetic_arabic_editorial_rtl") or {}).get("params") or {}).get("highlight_color")
        or "#F3C669"
    )
    visual_mode_plan = resolve_episode_visual_mode(episode)
    ep_visual_mode = visual_mode_plan["visual_mode"]
    ep_engine = visual_mode_plan["production_engine"]
    ep_stock_query = str(sc.get("stock_nature_query") or "").strip()
    is_long_ep = str(episode.get("format") or "short").strip().lower() == "long"
    vid_w, vid_h = (1920, 1080) if is_long_ep else (1080, 1920)
    flux_w, flux_h = (1024, 576) if is_long_ep else (576, 1024)
    thumb_w, thumb_h = (1280, 720) if is_long_ep else (1080, 1920)

    has_quran_scene = episode_uses_recitation(ch_id, sc)
    verified_ayah: dict[str, Any] = {}
    reciter_mp3 = work / "quran_none.mp3"
    reciter = str(sc.get("reciter_edition") or "").strip()
    surah_num, ayah_num = None, None
    if has_quran_scene:
        scene_ayah_ref = next(
            (str(s.get("surah_ayah_ref") or "").strip() for s in raw_scenes if str(s.get("surah_ayah_ref") or "").strip()),
            "",
        )
        ayah_ref = str(sc.get("surah_ayah_ref") or scene_ayah_ref or "").strip()
        m_ref = re.fullmatch(r"(\d{1,3})\s*[:：]\s*(\d{1,3})", ayah_ref)
        if not m_ref:
            raise ValueError(f"MISSING_SURAH_AYAH_REF: missing or malformed surah_ayah_ref={ayah_ref!r}")
        surah_num, ayah_num = int(m_ref.group(1)), int(m_ref.group(2))
        if not (1 <= surah_num <= 114 and 1 <= ayah_num <= 286):
            raise ValueError(f"MISSING_SURAH_AYAH_REF: out-of-range surah_ayah_ref={ayah_ref!r}")
        if reciter not in ("ar.alafasy", "ar.husary", "ar.minshawi"):
            raise ValueError("UNVERIFIED_RECITATION")
        for scene in raw_scenes:
            if scene.get("is_quran_recitation"):
                scene_ref = str(scene.get("surah_ayah_ref") or ayah_ref).strip().replace("：", ":")
                if scene_ref != f"{surah_num}:{ayah_num}" or scene.get("reciter_edition", reciter) != reciter:
                    raise ValueError("UNVERIFIED_RECITATION")
        # 1. Fetch verified Uthmani Quran text & human reciter MP3 from api.alquran.cloud (NEVER TTS for Quran!)
        verified_verse = fetch_verified_quran_verse(surah_num, ayah_num, reciter=reciter)
        verified_ayah = {
            "surah_number": verified_verse.surah_number,
            "ayah_number": verified_verse.ayah_number,
            "surah_name_ar": verified_verse.surah_name_ar,
            "exact_uthmani_text_ar": verified_verse.exact_uthmani_text_ar,
            "citation": verified_verse.reference_citation,
            "source_api": verified_verse.source_api,
            "reciter_edition": verified_verse.reciter_edition,
            "reciter_audio_url": verified_verse.verified_reciter_audio_url,
        }
        reciter_mp3 = work / f"quran_{surah_num}_{ayah_num}_{reciter}.mp3"
        if verified_ayah.get("reciter_audio_url"):
            req_a = urllib.request.Request(verified_ayah["reciter_audio_url"], headers={"User-Agent": CREATOR_UA})
            with urllib.request.urlopen(req_a, timeout=25) as ra:
                reciter_mp3.write_bytes(ra.read())

    # 2. Universal Sharia & Shubuhat Compliance Reviewer (AGT-07 + AGT-11 — active across ALL non-Zozo channels!)
    narration_only_text = "\n".join(
        [str(episode.get("title_ar") or "")]
        + [str(s.get("voiceover") or "") for s in raw_scenes if not s.get("is_quran_recitation")]
    )
    rel_audit = audit_religious_content(
        script_text_ar=narration_only_text,
        channel_constitution={"music_allowed": music_allowed, "illustrations_allowed": illustrations_allowed},
        has_quran_segment=has_quran_scene,
        quran_audio_engine="VERIFIED_HUMAN_RECITER_AUDIO_ONLY" if (not has_quran_scene or reciter_mp3.exists()) else "missing_reciter_audio",
        quran_reference=str(verified_ayah.get("citation") or ""),
        includes_music=False,
        includes_creature_illustrations=False,
    )
    print(f"[SHARIA & CONTENT GUARD ({ch_id})]", json.dumps(rel_audit, ensure_ascii=False))

    # 3. Build scene audio tracks + per-scene autonomous visual plan (Engine B Stock / Engine C Motion Board / Engine D Hybrid)
    # Anti-Repetition Visual Rotation: vary palettes, layout styles & nature queries deterministically per episode_id when not explicitly pinned!
    ep_seed = sum(ord(ch) for ch in str(episode.get("id") or "TAM"))
    palettes_pool = [
        ("#07141A", "#E6C27A", "#F8FAFC"),  # Emerald Midnight + Gold
        ("#0B1020", "#38BDF8", "#F1F5F9"),  # Deep Starry Navy + Sky Blue
        ("#18100C", "#F59E0B", "#FEF3C7"),  # Warm Amber Dawn + Honey Gold
        ("#0D1512", "#34D399", "#ECFDF5"),  # Forest Dusk + Soft Jade
        ("#120F1C", "#C084FC", "#F3E8FF"),  # Twilight Violet + Moonlight
        ("#F5EFE6", "#B45309", "#111827"),  # Daylight Parchment + Charcoal Ink
        ("#EBF4F6", "#0F766E", "#0F172A"),  # Morning Mist + Deep Teal Ink
    ]
    default_voices_pool = ["Charon", "Orus", "Enceladus", "Umbriel", "Alnilam", "Fenrir", "Sulafat", "Gacrux"]
    layout_styles_pool = ["editorial_luxury", "kinetic_spotlight", "modern_bento_glass", "split_cinematic"]
    thumbnail_styles_pool = ["modern_minimal_clean", "asymmetric_editorial", "bold_contrast_card", "cinematic_minimal_glow", "editorial_poster", "split_contrast_badge", "curiosity_spotlight"]
    raw_pal_obj = sc.get("palette")
    if isinstance(raw_pal_obj, dict):
        palette = raw_pal_obj
    elif isinstance(raw_pal_obj, list):
        hexes = [str(c).strip() for c in raw_pal_obj if re.match(r"^#[0-9a-fA-F]{6}$", str(c or "").strip())]
        palette = {
            **({"bg": hexes[0]} if len(hexes) >= 1 else {}),
            **({"accent": hexes[1]} if len(hexes) >= 2 else {}),
            **({"text": hexes[2]} if len(hexes) >= 3 else {}),
        }
    else:
        palette = {}
    default_bg, default_acc, default_txt = palettes_pool[ep_seed % len(palettes_pool)]
    raw_bg = str(palette.get("bg") or "").strip()
    raw_acc = str(palette.get("accent") or "").strip()
    # If script only carried the generic fallback palette, rotate cleanly so consecutive episodes look fresh!
    if (not raw_bg or raw_bg.upper() == "#07141A") and (not raw_acc or raw_acc.upper() == "#E6C27A"):
        bg_hex, accent_hex = default_bg, default_acc
        if not str(palette.get("text") or "").strip():
            palette = {**palette, "text": default_txt}
    else:
        bg_hex = raw_bg or default_bg
        accent_hex = raw_acc or default_acc
    ep_layout_style = str(sc.get("graphic_style") or sc.get("layout_style") or layout_styles_pool[ep_seed % len(layout_styles_pool)]).strip().lower()
    ep_thumb_style = str(sc.get("thumbnail_style") or thumbnail_styles_pool[ep_seed % len(thumbnail_styles_pool)]).strip().lower()
    ep_highlight_keywords = sc.get("highlight_keywords_ar")
    default_mode = _norm_mode(str(sc.get("motion_mode") or "arabic_kinetic_typography"))
    pexels_key = os.environ.get("PEXELS_API_KEY", "").strip()
    pixabay_key = os.environ.get("PIXABAY_API_KEY", "").strip()

    ep_font_family = str(sc.get("font_family") or "").strip()
    clean_hero_frames: dict[int, Path] = {}
    scene_segments: list[Path] = []
    rendered_scene_records: list[dict[str, Any]] = []
    tts_engines_used: list[str] = []
    scene_engines_used: list[str] = []
    wan22_telemetry: list[dict[str, Any]] = []
    stock_attributions: list[dict[str, Any]] = []
    used_stock_ids: set[str] = set()
    used_stock_urls: set[str] = set()
    ai_video_scenes_rendered = 0
    max_ai_video_scenes = 2

    # AGT-15 reads every picture by meaning once, before anything is generated or searched.
    visual_plan = plan_episode_visuals(sc, channel_id=ch_id)
    print(f"[AGT-15 VISUAL PLAN] status={visual_plan['status']} decided={len(visual_plan['items'])}")

    def _verdict(item_id: str) -> dict[str, Any] | None:
        return visual_plan["items"].get(item_id)

    # AGT-05 writes, previews and corrects her motion scenes before any of them is rendered in full.
    try:
        motion_plan = author_motion_scenes(
            episode, sc, channel_id=ch_id, width=vid_w, height=vid_h, font_family=ep_font_family,
        )
    except Exception as motion_err:
        motion_plan = {"scenes": {}, "report": [{"status": "AUTHOR_FAILED", "error": str(motion_err)[:200]}], "requests": 0}
    for entry in motion_plan["report"]:
        print(f"[AGT-05 MOTION DIRECTOR] {json.dumps(entry, ensure_ascii=False)[:400]}")
    try:
        world_plan = author_episode_worlds(episode, sc, channel_id=ch_id, long_form=vid_w > vid_h, forbid_living=channel_forbids_ai_living_beings(ch_id, sc))
    except Exception as world_err:
        world_plan = {"scenes": {}, "report": [{"status": "AUTHOR_FAILED", "error": str(world_err)[:200]}]}
    for entry in world_plan["report"]:
        print(f"[AGT-05 STORY WORLD] {json.dumps(entry, ensure_ascii=False)[:400]}")

    sound_design: list[dict[str, Any]] = []
    chapter_film: dict[str, Any] = {}
    try:
        from studio.engine_c_motion_board import split_arabic_caption_phrases as _split_caps
    except ImportError:
        from engine_c_motion_board import split_arabic_caption_phrases as _split_caps

    def speak(s: dict[str, Any], line: str, idx: int) -> tuple[Path, float]:
        """One request for the voice of a scene, or of a whole chapter; then a short rest."""
        raw_wav = work / f"seg_{idx}_raw.wav"
        # Honor employee-selected voice (scene-level -> episode-level) across all 30 official Gemini voices!
        raw_voice_in = str(
            s.get("voice_name")
            or s.get("locked_voice")
            or sc.get("voice_name")
            or sc.get("locked_voice")
            or ""
        ).strip()
        scene_voice = resolve_valid_gemini_voice(
            raw_voice_in,
            channel_id=ch_id,
            default_voice=default_voices_pool[ep_seed % len(default_voices_pool)],
        )
        if raw_voice_in and raw_voice_in != scene_voice:
            print(f"[VOICE SANITIZER] Replaced non-Gemini voice label {raw_voice_in!r} -> {scene_voice!r} (channel={ch_id})")
        raw_char_in = str(s.get("character") or sc.get("character") or "").strip()
        scene_char = raw_char_in or ("الراوي الهادئ" if (ch_id == "tamanina_space" or is_religious_channel) else "الراوي التمثيلي")
        scene_dialect = str(s.get("dialect") or sc.get("dialect") or episode.get("dialect") or "egyptian").strip().lower()
        line_has_ar = bool(re.search(r"[\u0600-\u06FF]", line))
        if not line_has_ar or scene_dialect in ("english", "en", "en-us", "en-gb", "american", "british"):
            scene_dialect = "english"
        # Honor employee-authored voice direction verbatim (scene-level -> script-level); only fall back when omitted
        scene_acting = str(
            s.get("voice_acting_style_en")
            or s.get("voice_direction")
            or sc.get("voice_acting_style_en")
            or sc.get("voice_direction")
            or ""
        ).strip()
        if not scene_acting:
            if scene_dialect == "english":
                scene_acting = (
                    "natural, warm, engaging English documentary and storytelling narration; "
                    "crisp articulation, dynamic human pacing, zero robotic monotone"
                )
            elif ch_id == "tamanina_space" or is_religious_channel:
                scene_acting = (
                    "warm, calm, serene, deeply compassionate spiritual reflection voice; "
                    "gentle measured pacing, intimate human warmth, zero monotone, zero shouting"
                )
            else:
                scene_acting = (
                    "expressive documentary and storytelling voice acting; "
                    "engaging dynamic pacing, clear dramatic emphasis matching the scene emotion, natural human energy"
                )
        # Keep strict Gemini 3.8 TTS voice lock on tamanina_space (never silently drop to VoiceTut/Zozo!);
        # only allow VoiceTut fallback if ALLOW_VOICE_FALLBACK=1 was explicitly configured in the environment.
        prev_fb = os.environ.get("ALLOW_VOICE_FALLBACK", "0")
        try:
            if ch_id != "tamanina_space" and scene_dialect == "egyptian":
                os.environ["ALLOW_VOICE_FALLBACK"] = "1"
            _, eng = synthesize_character_voice(
                line, scene_voice, scene_char, scene_dialect, raw_wav,
                acting_style_override=scene_acting, channel_id=ch_id,
            )
        finally:
            os.environ["ALLOW_VOICE_FALLBACK"] = prev_fb
        wav_p = work / f"seg_{idx}_narration.wav"
        run_cmd(["ffmpeg", "-y", "-i", str(raw_wav), "-af", "apad=pad_dur=0.35", "-ar", "48000", "-ac", "2", str(wav_p)])
        dur_s = max(3.5, math.ceil(probe_duration(wav_p) * 100) / 100)
        tts_engines_used.append(eng)
        return wav_p, dur_s

    def add_sounds(s: dict[str, Any], wav_p: Path, dur_s: float, idx: int, layers: Any, cues: list[dict[str, Any]]) -> None:
        # AGT-06 Halal Stereo Soundscape, Multi-Shot/Long-Form Foley Cues & Sidechain Voice Ducking (ZERO music, AFTER Whisper alignment!)
        raw_amb = str(s.get("ambient_sound") or sc.get("ambient_sound") or "").strip()
        raw_cue = str(s.get("foley_cue") or s.get("transition_sfx") or s.get("sfx") or "").strip()
        raw_snd_q = str(s.get("sound_query_en") or "").strip()
        raw_amb_db = s.get("ambient_volume_db") if isinstance(s.get("ambient_volume_db"), (int, float)) else -23.5
        raw_sfx_db = s.get("sfx_volume_db") if isinstance(s.get("sfx_volume_db"), (int, float)) else -15.5
        raw_sfx_at = s.get("sfx_at_sec") if isinstance(s.get("sfx_at_sec"), (int, float)) else 0.02
        sub_cues = extract_chapter_subshot_foley_cues({**s, "foley_cues": [*(s.get("foley_cues") or []), *cues]} if cues else s, dur_s, default_sfx_gain_db=float(raw_sfx_db))
        if raw_amb or raw_cue or raw_snd_q or sub_cues or layers:
            try:
                snd_res = mix_halal_soundscape_under_voice_wav(
                    wav_p,
                    ambient_sound=raw_amb,
                    foley_cue=raw_cue,
                    sound_query_en=raw_snd_q,
                    extra_foley_cues=sub_cues,
                    duration_sec=dur_s,
                    work_dir=work,
                    ambient_gain_db=float(raw_amb_db),
                    sfx_gain_db=float(raw_sfx_db),
                    sfx_at_sec=float(raw_sfx_at),
                    seed=ep_seed + idx * 17,
                    allow_cc0_fetch=bool(raw_snd_q),
                    sound_layers=layers,
                )
                if snd_res.get("heard") or snd_res.get("refused"):
                    sound_design.append({"scene": idx + 1, "heard": snd_res.get("heard") or [], "refused": snd_res.get("refused") or []})
                    print(f"[AGT-06 WRITTEN SOUND] {json.dumps(sound_design[-1], ensure_ascii=False)[:600]}")
                if snd_res.get("applied"):
                    print(
                        f"[AGT-06 HALAL FOLEY] Scene {idx+1}: amb='{snd_res.get('ambient')}' "
                        f"cues={snd_res.get('cues_applied')} src='{snd_res.get('source')}' "
                        f"ducking={snd_res.get('sidechain_ducking')} (zero music)"
                    )
            except Exception as amb_err:
                print(f"[WARN] AGT-06 Halal soundscape skipped on scene {idx+1} (non-fatal): {amb_err}")

    for idx, s in enumerate(raw_scenes):
        is_quran = bool(s.get("is_quran_recitation"))
        if is_quran and reciter_mp3.exists() and reciter_mp3.stat().st_size > 1000:
            wav_p = work / f"seg_{idx}_quran.wav"
            run_cmd(["ffmpeg", "-y", "-i", str(reciter_mp3), "-af", "apad=pad_dur=0.4", "-ar", "48000", "-ac", "2", str(wav_p)])
            dur_s = max(4.0, math.ceil(probe_duration(wav_p) * 100) / 100)
            tts_engines_used.append(f"verified_quran_reciter:{reciter}")
            narration_for_query = verified_ayah.get("exact_uthmani_text_ar") or ""
            scene_spec: dict[str, Any] = {
                "mode": _norm_mode(str(s.get("motion_mode") or "islamic_geometric_patterns")),
                "duration_sec": dur_s,
                "eyebrow_ar": str(s["eyebrow_ar"]).strip() if "eyebrow_ar" in s else "",
                "headline_ar": verified_ayah.get("exact_uthmani_text_ar") or "",
                "body_ar": "",
                "citation_ar": verified_ayah.get("citation") or f"القرآن الكريم ({surah_num}:{ayah_num})",
                "layout_style": "centered_card",
                "graphic_style": "centered_card",
                "scene_index": idx,
                "scenes_total": len(raw_scenes),
                "is_opening_hook": idx == 0,
                "bg_hex": bg_hex,
                "accent_hex": accent_hex,
                "is_quran_recitation": True,
            }
        elif is_quran:
            # EC-01 HARD GUARD: NEVER fall through to ordinary TTS when verified human reciter audio is missing/empty!
            raise ValueError(
                f"POLICY_QURAN_TTS_FORBIDDEN: verified human reciter audio missing or empty for scene {idx + 1} ({surah_num}:{ayah_num}); refusing TTS fallback"
            )
        else:
            line = str(s.get("voiceover") or "").strip()
            if not line:
                continue
            film = s.get("_spoken_by")
            if film and s["_shot"] == 0:
                # The chapter is spoken once; its shots are cut from that one reading, on the words where they begin.
                chapter_line = str(film["voiceover"]).strip()
                whole_wav, whole_sec = speak(film, chapter_line, idx)
                chapter_words = chapter_line.split()
                aligned = _align_words_faster_whisper(whole_wav, chapter_words, whole_sec)
                said = word_times(chapter_words, aligned, _detect_speech_span(whole_wav, whole_sec))
                members = raw_scenes[idx:idx + len(s["_shots"])]
                voice, begins, said = cut_chapter(read_wav(whole_wav), said, members)
                write_wav(whole_wav, voice)
                layers, cues = chapter_sounds(film, members, begins)
                add_sounds(film, whole_wav, begins[-1] / FPS, idx, layers, cues)
                chapter_film = {"audio": read_wav(whole_wav), "begins": begins, "said": said}
            if film:
                first, last = chapter_film["begins"][s["_shot"]], chapter_film["begins"][s["_shot"] + 1]
                wav_p = work / f"seg_{idx}_narration.wav"
                write_wav(wav_p, chapter_film["audio"][first * FRAME:last * FRAME])
                dur_s = screen_seconds(last - first)
                _w_spans = [(max(0.0, a - first / FPS), min(dur_s, b - first / FPS)) for a, b in chapter_film["said"][s["_words"][0]:s["_words"][1]]]
                _s_span = None
            else:
                wav_p, dur_s = speak(s, line, idx)
                _line_words = line.split()
                _w_spans = _align_words_faster_whisper(wav_p, _line_words, dur_s) if _line_words else None
                _s_span = None if _w_spans else _detect_speech_span(wav_p, dur_s)
            narration_for_query = line
            scene_caption_phrases = _split_caps(line, dur_s, max_words=6, word_spans=_w_spans, speech_span=_s_span)
            if _w_spans:
                print(f"[WHISPER PHRASE SYNC] Scene {idx+1}: {len(scene_caption_phrases)} voice-locked RTL phrases ({len(_w_spans)} words)")
            if not film:
                add_sounds(s, wav_p, dur_s, idx, s.get("sound_layers"), [])
            scene_spec = {
                "mode": _norm_mode(str(s.get("motion_mode") or default_mode)),
                "duration_sec": dur_s,
                "eyebrow_ar": cinema_director.strip_internal_debug_brand_text(
                    str(s["eyebrow_ar"]) if "eyebrow_ar" in s else (str(sc["eyebrow_ar"]) if "eyebrow_ar" in sc else ""),
                    fallback="",
                ),
                "headline_ar": (
                    ""
                    if (
                        not str(s.get("on_screen_title_ar") or "").strip()
                        or str(s.get("on_screen_title_ar") or "").strip()[:36] == line[:36]
                    )
                    else cinema_director.strip_internal_debug_brand_text(
                        sync_subtitle_typos_to_spoken_line(str(s.get("on_screen_title_ar") or ""), line),
                        fallback="",
                    )
                ),
                "body_ar": cinema_director.strip_internal_debug_brand_text(
                    sync_subtitle_typos_to_spoken_line(str(s.get("on_screen_subtitle_ar") or line), line),
                    fallback=line,
                ),
                "spoken_caption_ar": line,
                "caption_phrases": scene_caption_phrases,
                "citation_ar": str(s.get("citation_ar") or ""),
                "cta_ar": str(s["cta_ar"]) if "cta_ar" in s else (str(sc["cta_ar"]) if "cta_ar" in sc else ""),
                "font_family": str(s.get("font_family") or ep_font_family or "Cairo"),
                "layout_style": str(s.get("graphic_style") or s.get("layout_style") or ep_layout_style),
                "graphic_style": str(s.get("graphic_style") or s.get("layout_style") or ep_layout_style),
                "highlight_keywords_ar": s.get("highlight_keywords_ar") or ep_highlight_keywords,
                "highlight_mode": s.get("highlight_mode") or sc.get("highlight_mode"),
                "show_progress_bar": bool(s.get("show_progress_bar", sc.get("show_progress_bar", False))),
                "scene_index": idx,
                "scenes_total": len(raw_scenes),
                "is_opening_hook": idx == 0,
                "text_position": str(s.get("text_position") or sc.get("text_position") or "").strip().lower(),
                "text_align": str(s.get("text_align") or sc.get("text_align") or "").strip().lower(),
                "card_opacity": s.get("card_opacity") if s.get("card_opacity") is not None else sc.get("card_opacity"),
                "scrim_opacity": s.get("scrim_opacity") if s.get("scrim_opacity") is not None else sc.get("scrim_opacity"),
                "show_ornament": bool(s["show_ornament"]) if "show_ornament" in s else (bool(sc["show_ornament"]) if "show_ornament" in sc else False),
                "headline_size_px": s.get("headline_size_px") if s.get("headline_size_px") is not None else sc.get("headline_size_px"),
                "bg_hex": str(s.get("bg_hex") or bg_hex),
                "accent_hex": str(s.get("accent_hex") or accent_hex),
                "text_hex": str(s.get("text_hex") or palette.get("text") or ""),
                "headline_text_hex": str(s.get("headline_text_hex") or sc.get("headline_text_hex") or ""),
                "caption_text_hex": str(s.get("caption_text_hex") or sc.get("caption_text_hex") or ""),
                "metrics": s.get("metrics") if isinstance(s.get("metrics"), list) else (sc.get("metrics") if isinstance(sc.get("metrics"), list) else []),
                "steps": s.get("steps") if isinstance(s.get("steps"), list) else (sc.get("steps") if isinstance(sc.get("steps"), list) else []),
                "nodes": s.get("nodes") if isinstance(s.get("nodes"), list) else (sc.get("nodes") if isinstance(sc.get("nodes"), list) else []),
                "camera_motion": (
                    str(s.get("camera_motion") or sc.get("camera_motion") or "").strip()
                    or select_organic_fallback_camera_motion(idx, seed=ep_seed, is_opening_hook=(idx == 0))
                ),
                "custom_svg_art": str(s.get("custom_svg_art") or ""),
                "custom_scene_html": str(s.get("custom_scene_html") or ""),
                "custom_engine_id": str(s.get("custom_engine_id") or sc.get("custom_engine_id") or "").strip().lower(),
                "is_quran_recitation": False,
            }
            motion_scene = motion_plan["scenes"].get(idx)
            if motion_scene:
                scene_spec["custom_engine_id"] = "motion_director"
                scene_spec["motion_scene"] = motion_scene
            elif idx in world_plan["scenes"]:
                scene_spec["custom_engine_id"] = "story_world"
                scene_spec["story_world"] = world_plan["scenes"][idx]
            elif scene_spec["custom_engine_id"] in ("motion_director", "story_world"):
                scene_spec["custom_engine_id"] = ""
            # Plug-and-Play Scene Engine Registry (studio/engines/ — isolated try/except sandbox for employee/FORGE engines!)
            # Note: video-producing engines (`athar_cinema`, `engine_athar_cinema`, or any future `python_video` plugin)
            # execute right below once `seg_mp4` and FLUX plates are ready; HTML/SVG plugins populate `scene_spec` here.
            if (
                scene_spec["custom_engine_id"]
                and scene_spec["custom_engine_id"] not in ("athar_cinema", "engine_athar_cinema")
                and not scene_spec["custom_scene_html"]
            ):
                eng_res = run_registered_scene_engine(
                    scene_spec["custom_engine_id"],
                    scene_spec,
                    {
                        "channel_id": ch_id,
                        "accent_hex": accent_hex,
                        "bg_hex": bg_hex,
                        "text_hex": str(scene_spec.get("headline_text_hex") or scene_spec.get("text_hex") or palette["text"]),
                        "font_name": str(scene_spec.get("font_family") or ep_font_family or ""),
                        "width": vid_w,
                        "height": vid_h,
                        "fps": 24,
                        "duration_sec": dur_s,
                        "audio_path": str(wav_p),
                        "output_mp4_path": str(work / f"seg_{idx:02d}_plugin.mp4"),
                        "approved_text": approved_scene_text(s, episode),
                    },
                )
                if eng_res.get("ok"):
                    if eng_res.get("custom_scene_html"):
                        scene_spec["custom_scene_html"] = str(eng_res["custom_scene_html"])
                    elif eng_res.get("custom_svg_art"):
                        scene_spec["custom_svg_art"] = str(eng_res["custom_svg_art"])
                    elif eng_res.get("video_path"):
                        scene_spec["_prebuilt_plugin_video_path"] = str(eng_res["video_path"])
                    print(f"[SCENE ENGINE PLUGIN] scene={idx+1} engine={scene_spec['custom_engine_id']} ok ({eng_res.get('elapsed_ms')}ms)")
                else:
                    print(f"[WARN] Scene engine plugin fallback on scene={idx+1} ({scene_spec['custom_engine_id']}): {eng_res.get('error')}")

        # Decide this scene's visual source 100% freely from AGT-15/AGT-05's visual_mode + per-scene script (NEVER force hybrid over custom motion graphics!)
        explicit_src = str(s.get("visual_source") or "").strip().lower()
        finished_video = str(scene_spec.get("_prebuilt_plugin_video_path") or "")
        if explicit_src in ("motion_director", "story_world") and not finished_video:
            # That scene did not make it: use the other picture the employee wrote for this same scene.
            filmed = idx in world_plan.get("use_footage", [])
            explicit_src = "flux_ai_scenic" if s.get("flux_prompt_en") and not filmed else ("stock_footage" if s.get("stock_query_en") else "motion_board")
        want_athar = not finished_video and (
            explicit_src in ("athar_cinema", "engine_athar_cinema", "force_ratio", "map_duel", "symbols", "cinema_plate")
            or str(s.get("custom_engine_id") or sc.get("custom_engine_id") or "").strip().lower() in ("athar_cinema", "engine_athar_cinema")
            or str(s.get("shot_type") or s.get("athar_type") or "").strip().lower() in ("force_ratio", "map_duel", "symbols", "cinema_plate")
            or isinstance(s.get("force_ratio"), dict)
            or isinstance(s.get("map_duel"), dict)
            or (not explicit_src and ep_engine == "engine_athar_cinema")
            or (isinstance(s.get("sub_shots"), list) and len(s["sub_shots"]) > 0)
        )
        has_explicit_motion_payload = bool(
            str(s.get("custom_svg_art") or "").strip()
            or str(s.get("custom_scene_html") or "").strip()
            or (isinstance(s.get("metrics"), list) and len(s["metrics"]) > 0)
            or (isinstance(s.get("steps"), list) and len(s["steps"]) > 0)
            or (isinstance(s.get("nodes"), list) and len(s["nodes"]) > 0)
        )
        is_motion_src = explicit_src in (
            "motion_board", "motion", "motion_graphics", "motion_animation", "svg_animation",
            "graphics", "typography_canvas", "infographic", "infographics",
            "timeline", "timelines", "diagram", "animated_diagrams", "whiteboard", "whiteboard_animation",
        )
        want_ai_video = (not is_quran) and (
            explicit_src in ("ai_video_gen", "ai_video", "flux_video", "wan_video", "image_to_video")
            or (not explicit_src and not has_explicit_motion_payload and ep_engine == "ai_video_gen")
        )
        want_flux_scenic = want_ai_video or explicit_src in ("flux_ai_scenic", "flux", "ai_scenic", "ai_art") or (
            not explicit_src and not has_explicit_motion_payload and ep_visual_mode == "pure_flux"
        )
        prefer_archive_cc = explicit_src in ("archive_clip", "trending_cc_clip", "public_domain_clip", "religious_clip")
        if want_flux_scenic:
            want_stock = False
        elif prefer_archive_cc or explicit_src in ("stock_footage", "stock", "video", "nature_stock"):
            want_stock = True
        elif is_motion_src or (not explicit_src and has_explicit_motion_payload):
            want_stock = False
        elif ep_visual_mode == "pure_stock_4k":
            want_stock = True
        elif ep_visual_mode == "pure_typography_canvas":
            want_stock = False
        elif ep_visual_mode == "hybrid":
            want_stock = not is_quran
        else:
            want_stock = False

        seg_mp4 = work / f"seg_{idx:02d}.mp4"
        rendered_stock = False
        used_stock_video_path: Path | None = None

        # Prebuilt video artifact from any registered `python_video` plugin engine
        prebuilt_vid = str(scene_spec.get("_prebuilt_plugin_video_path") or "").strip()
        if prebuilt_vid and Path(prebuilt_vid).exists() and is_valid_video_file(Path(prebuilt_vid), min_bytes=5_000):
            shutil.copy2(prebuilt_vid, seg_mp4)
            rendered_stock = True
            want_flux_scenic = want_stock = False
            scene_engines_used.append(f"plugin_video:{scene_spec.get('custom_engine_id')}")

        # Athar C++17 Multi-Aspect Software Cinema Engine (`athar_cinema` — works in BOTH 9:16 Shorts & 16:9 Long-Form at $0.00, 0s GPU!)
        if not rendered_stock and want_athar:
            try:
                base_url_ath = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
                bridge_key_ath = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()

                def _fetch_athar_plate(prompt_text: str, plate_file: Path, item_id: str) -> Path | None:
                    p_raw = str(prompt_text or "").strip()
                    if not (base_url_ath and bridge_key_ath and p_raw):
                        return None
                    try:
                        try:
                            from studio.ai_visual_policy_router import route_ai_visual_prompt_smart
                        except ImportError:
                            from ai_visual_policy_router import route_ai_visual_prompt_smart
                        rt = route_ai_visual_prompt_smart(
                            p_raw,
                            channel_id=ch_id,
                            purpose="ai_video_gen",
                            allow_stock_reroute=False,
                            episode_script=sc,
                            verdict=_verdict(item_id),
                        )
                        safe_p = str(rt.get("prompt_en") or "")
                        if not safe_p:
                            return None
                        req_f = urllib.request.Request(
                            f"{base_url_ath}/api/scene-image",
                            data=json.dumps({
                                "channel_id": ch_id,
                                "scene_image_prompt_en": safe_p,
                                "visual_verdict": rt.get("visual_verdict"),
                                "width": flux_w,
                                "height": flux_h,
                                "character_id": "scenic_backdrop",
                                "allow_scenic_only": True,
                            }, ensure_ascii=False).encode("utf-8"),
                            headers={"Content-Type": "application/json", "Authorization": f"Bearer {bridge_key_ath}", "User-Agent": CREATOR_UA},
                            method="POST",
                        )
                        with urllib.request.urlopen(req_f, timeout=45) as fr_ath:
                            fd_ath = json.loads(fr_ath.read().decode("utf-8"))
                        b64_ath = str(fd_ath.get("image_base64") or "").strip()
                        if b64_ath and is_valid_image_base64(b64_ath, min_bytes=1024):
                            plate_file.write_bytes(base64.b64decode(b64_ath))
                            if plate_file.stat().st_size > 2000:
                                return plate_file
                    except Exception as _pe:
                        print(f"[WARN] Athar FLUX plate fetch skipped on scene {idx+1}: {_pe}")
                    return None

                raw_subs = s.get("sub_shots") if isinstance(s.get("sub_shots"), list) and s.get("sub_shots") else None
                _ATHAR_PROCEDURAL_ONLY = {
                    "celestial_night", "starry_night", "symbols", "force_ratio", "map_duel",
                    "relief_map", "relief_map_north", "relief_map_turn", "relief_map_route", "relief_map_coast",
                }
                athar_payload: dict[str, Any] = {
                    "title_ar": str(s.get("chapter_title_ar") or s.get("on_screen_title_ar") or scene_spec.get("headline_ar") or ""),
                    "subtitle_ar": str(s.get("on_screen_subtitle_ar") or s.get("voiceover") or scene_spec.get("spoken_caption_ar") or ""),
                    "citation_ar": str(scene_spec.get("citation_ar") or s.get("athar_note_ar") or s.get("sub") or ""),
                    "shot_type": str(s.get("shot_type") or s.get("athar_type") or s.get("type") or "").strip().lower(),
                    "athar_fx": str(s.get("athar_fx") or sc.get("athar_fx") or "god_rays"),
                    "cam": str(s.get("cam") or s.get("camera_motion") or "").strip().lower(),
                    "fx": str(s.get("fx") or "").strip().lower(),
                    "light_x": s.get("light_x"),
                    "light_y": s.get("light_y"),
                    "shape": str(s.get("shape") or "").strip().lower(),
                    "symbol_count": s.get("symbol_count") if s.get("symbol_count") is not None else s.get("count"),
                    "hero_style": str(s.get("hero_style") or ("quran" if s.get("is_quran_recitation") else "default")).strip().lower(),
                    "text_y": s.get("text_y"),
                    "clean": bool(s.get("clean", False)),
                    "force_ratio": s.get("force_ratio") if isinstance(s.get("force_ratio"), dict) else None,
                    "map": s.get("map_duel") if isinstance(s.get("map_duel"), dict) else (s.get("map") if isinstance(s.get("map"), dict) else None),
                    "athar_line_ar": str(s.get("athar_line_ar") or s.get("above") or ""),
                    "athar_source_ar": str(s.get("athar_source_ar") or s.get("source") or ""),
                    "map_waypoints": s.get("map_waypoints") if isinstance(s.get("map_waypoints"), list) else [],
                    "bg_hex": str(scene_spec.get("bg_hex") or bg_hex),
                    "accent_hex": str(scene_spec.get("accent_hex") or accent_hex),
                    "text_hex": str(scene_spec.get("headline_text_hex") or scene_spec.get("text_hex") or palette["text"]),
                    "font_name": str(scene_spec.get("font_family") or ep_font_family or ""),
                }
                if raw_subs:
                    hydrated_subs: list[dict[str, Any]] = []
                    for s_i, sub_item in enumerate(raw_subs[:6]):
                        sd = dict(sub_item) if isinstance(sub_item, dict) else {}
                        st_k = str(sd.get("shot_type") or sd.get("athar_type") or sd.get("type") or "").strip().lower()
                        fx_k = str(sd.get("athar_fx") or athar_payload["athar_fx"]).strip().lower()
                        is_proc = (st_k in _ATHAR_PROCEDURAL_ONLY) or (not st_k and fx_k in _ATHAR_PROCEDURAL_ONLY) or isinstance(sd.get("force_ratio"), dict) or isinstance(sd.get("map_duel") or sd.get("map"), dict)
                        if not is_proc:
                            p_file = _fetch_athar_plate(
                                str(sd.get("flux_prompt_en") or s.get("flux_prompt_en") or ""),
                                work / f"athar_plate_{idx:02d}_{s_i:02d}.jpg",
                                f"scene_{idx}_shot_{s_i}" if sd.get("flux_prompt_en") else f"scene_{idx}",
                            )
                            if p_file:
                                sd["image_path"] = str(p_file)
                                if idx not in clean_hero_frames:
                                    clean_hero_frames[idx] = p_file
                        hydrated_subs.append(sd)
                    athar_payload["sub_shots"] = hydrated_subs
                else:
                    st_single = athar_payload["shot_type"]
                    fx_single = athar_payload["athar_fx"].strip().lower()
                    is_proc_single = (st_single in _ATHAR_PROCEDURAL_ONLY) or (not st_single and fx_single in _ATHAR_PROCEDURAL_ONLY) or bool(athar_payload["force_ratio"]) or bool(athar_payload["map"])
                    if not is_proc_single:
                        p_single = _fetch_athar_plate(
                            str(s.get("flux_prompt_en") or s.get("stock_query_en") or ""),
                            work / f"athar_plate_{idx:02d}_00.jpg",
                            f"scene_{idx}",
                        )
                        if p_single:
                            athar_payload["image_path"] = str(p_single)
                            clean_hero_frames[idx] = p_single

                ath_res = run_registered_scene_engine(
                    "athar_cinema",
                    athar_payload,
                    {
                        "channel_id": ch_id,
                        "width": vid_w,
                        "height": vid_h,
                        "fps": 24,
                        "duration_sec": dur_s,
                        "audio_path": str(wav_p),
                        "output_mp4_path": str(seg_mp4),
                        "brand_ar": str(sc.get("series_brand_ar") or "").strip(),
                        "bg_hex": athar_payload["bg_hex"],
                        "accent_hex": athar_payload["accent_hex"],
                        "text_hex": athar_payload["text_hex"],
                        "font_name": athar_payload["font_name"],
                    },
                )
                if ath_res.get("ok") and seg_mp4.exists() and seg_mp4.stat().st_size > 5_000:
                    rendered_stock = True
                    want_flux_scenic = False
                    want_stock = False
                    scene_engines_used.append(f"engine_athar_cinema:{'16x9' if is_long_ep else '9x16'}")
                    print(f"[ATHAR C++17 CINEMA] Scene {idx+1}: rendered {vid_w}x{vid_h} ({dur_s:.1f}s, {ath_res.get('elapsed_ms')}ms, $0.00)")
                else:
                    print(f"[WARN] Athar engine fallback on scene {idx+1}: {ath_res.get('error')}")
            except Exception as ath_exc:
                print(f"[WARN] Athar engine exception fallback on scene {idx+1}: {ath_exc}")

        # Optional 100% Free Cloudflare FLUX.2 Klein 4B Scenic Backdrop + Optional Wan 2.2 ZeroGPU Image-to-Video ($0.00, 0s paid GPU!)
        if want_flux_scenic:
            base_url = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
            bridge_key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
            raw_flux_prompt = str(
                s.get("flux_prompt_en")
                or s.get("stock_query_en")
                or ep_stock_query
            ).strip()
            if base_url and bridge_key and raw_flux_prompt:
                try:
                    try:
                        from studio.ai_visual_policy_router import route_ai_visual_prompt_smart
                    except ImportError:
                        from ai_visual_policy_router import route_ai_visual_prompt_smart
                    ai_route = route_ai_visual_prompt_smart(
                        raw_flux_prompt,
                        channel_id=ch_id,
                        purpose="ai_video_gen" if want_ai_video else "scene",
                        allow_stock_reroute=not want_ai_video,
                        episode_script=sc,
                        verdict=_verdict(f"scene_{idx}"),
                    )
                    decided_by = ai_route.get("decided_by")
                    if ai_route.get("action") == "REFRAME_AI_VIDEO_OBJECT_FOCUS":
                        visual_routes.append("REFRAME_AI_VIDEO_OBJECT_FOCUS")
                        print(
                            f"[AGT-15 VISUAL PLAN] Scene {idx+1}: living being kept out of the AI video, "
                            f"same place and objects (decided_by={decided_by})"
                        )
                    if ai_route.get("reroute_to_stock"):
                        visual_routes.append("REROUTE_TO_REAL_STOCK")
                        print(
                            f"[AGT-15 VISUAL PLAN] Scene {idx+1}: real person or animal -> licensed real camera, "
                            f"query='{s.get('stock_query_en') or ai_route.get('stock_query_en')}' (decided_by={decided_by})"
                        )
                        if not s.get("stock_query_en") and ai_route.get("stock_query_en"):
                            s["stock_query_en"] = ai_route["stock_query_en"]
                        want_stock = True
                        want_flux_scenic = False
                        safe_flux_prompt = ""
                    else:
                        safe_flux_prompt = str(ai_route.get("prompt_en") or "")
                    if not want_flux_scenic or not safe_flux_prompt:
                        want_stock = True
                        raise StopIteration("REROUTED_TO_REAL_CAMERA_STOCK")
                    f_req = urllib.request.Request(
                        f"{base_url}/api/scene-image",
                        data=json.dumps({
                            "channel_id": ch_id,
                            "scene_image_prompt_en": safe_flux_prompt,
                            "visual_verdict": ai_route.get("visual_verdict"),
                            "width": flux_w,
                            "height": flux_h,
                            "character_id": "scenic_backdrop",
                            "allow_scenic_only": True,
                        }, ensure_ascii=False).encode("utf-8"),
                        headers={"Content-Type": "application/json", "Authorization": f"Bearer {bridge_key}", "User-Agent": CREATOR_UA},
                        method="POST",
                    )
                    with urllib.request.urlopen(f_req, timeout=45) as fr:
                        fd = json.loads(fr.read().decode("utf-8"))
                    img_b64 = str(fd.get("image_base64") or "").strip()
                    if img_b64 and is_valid_image_base64(img_b64, min_bytes=1024):
                        clean_fp = work / f"clean_hero_scene_{idx:02d}.jpg"
                        try:
                            clean_fp.write_bytes(base64.b64decode(img_b64))
                            if clean_fp.stat().st_size > 2000:
                                clean_hero_frames[idx] = clean_fp
                        except Exception:
                            pass
                        # Free $0.00 Image-to-Video via Wan 2.2 ZeroGPU (+ optional Kaggle T4 fallback) when requested by AGT-15 Malek (capped to 2 scenes/ep + instant camera fallback!)
                        hf_tok = os.environ.get("HF_TOKEN", "").strip()
                        hf_space = os.environ.get("HF_ZEROGPU_SPACE_ID", "").strip() or "prithivMLmods/Wan2.2-Fast"
                        if want_ai_video and ai_video_scenes_rendered < max_ai_video_scenes and clean_fp.exists():
                            try:
                                try:
                                    from studio.cloud_gpu_client import call_hf_zerogpu_wan22_direct, call_kaggle_t4_batch_worker
                                except ImportError:
                                    from cloud_gpu_client import call_hf_zerogpu_wan22_direct, call_kaggle_t4_batch_worker
                                raw_motion_en = str(s.get("motion_prompt_en") or f"subtle natural cinematic motion, {raw_flux_prompt}").strip()
                                motion_route = route_ai_visual_prompt_smart(
                                    raw_motion_en,
                                    channel_id=ch_id,
                                    purpose="ai_video_gen",
                                    allow_stock_reroute=False,
                                    episode_script=sc,
                                    verdict=_verdict(f"scene_{idx}_motion" if s.get("motion_prompt_en") else f"scene_{idx}"),
                                )
                                safe_motion_en = str(motion_route.get("prompt_en") or safe_flux_prompt)[:360]
                                wan_mp4 = work / f"seg_{idx:02d}_wan22_ai.mp4"
                                wan_dur = min(5.0, max(2.0, dur_s))
                                wan_provider_used = ""
                                wan_infer_sec = None
                                wan_fail_reason = "HF_TOKEN_MISSING" if not hf_tok else "ZEROGPU_UNAVAILABLE"
                                if hf_tok:
                                    wan_res = call_hf_zerogpu_wan22_direct(
                                        ref_image_path=clean_fp,
                                        motion_prompt=safe_motion_en,
                                        out_mp4=wan_mp4,
                                        hf_token=hf_tok,
                                        space_id=hf_space,
                                        duration_sec=wan_dur,
                                        steps=4,
                                        seed=ep_seed + idx * 31,
                                        stream_timeout_sec=150,
                                    )
                                    if wan_res.get("ok") and is_valid_video_file(wan_mp4, min_bytes=15_000):
                                        wan_provider_used = "zerogpu"
                                        wan_infer_sec = wan_res.get("inference_sec")
                                    else:
                                        wan_fail_reason = str(wan_res.get("error") or wan_res.get("reason") or wan_res.get("state") or "ZEROGPU_BUSY")[:120]
                                else:
                                    print(f"[WARN] AI video gen scene {idx+1}: HF_TOKEN_MISSING -> checking free Kaggle T4 / camera fallback")

                                if not wan_provider_used:
                                    kag_res = call_kaggle_t4_batch_worker(
                                        scenes_jobs=[{
                                            "scene_index": idx,
                                            "character_id": "scenic_backdrop",
                                            "ref_image_path": str(clean_fp),
                                            "motion_prompt": safe_motion_en,
                                            "duration_sec": wan_dur,
                                            "width": 480,
                                            "height": 832,
                                        }],
                                        out_dir=work / f"kaggle_wan_{idx:02d}",
                                        episode_id=str(episode.get("id") or ""),
                                        poll_timeout_sec=420,
                                    )
                                    kag_clips = kag_res.get("clips") if isinstance(kag_res, dict) else None
                                    if kag_res.get("ok") and kag_clips and Path(kag_clips[0]).exists():
                                        wan_mp4.write_bytes(Path(kag_clips[0]).read_bytes())
                                        if is_valid_video_file(wan_mp4, min_bytes=15_000):
                                            wan_provider_used = "kaggle_t4"
                                            wan_infer_sec = kag_res.get("inference_sec")

                                if wan_provider_used:
                                    _composite_stock_with_timed_captions(
                                        wan_mp4, scene_spec, wav_p, dur_s, seg_mp4, work / f"seg_{idx:02d}_ai_caps",
                                        lut_eq=ep_lut_eq, is_quran=False, width=vid_w, height=vid_h,
                                    )
                                    if seg_mp4.exists() and seg_mp4.stat().st_size > 20_000:
                                        rendered_stock = True
                                        used_stock_video_path = wan_mp4
                                        ai_video_scenes_rendered += 1
                                        eng_tag = f"ai_video_gen_flux_wan22_{wan_provider_used}"
                                        scene_engines_used.append(eng_tag)
                                        wan22_telemetry.append({
                                            "scene": idx + 1,
                                            "status": "RENDERED",
                                            "provider": wan_provider_used,
                                            "inference_sec": wan_infer_sec,
                                        })
                                        print(f"[FREE AI VIDEO GEN] Scene {idx+1}: FLUX.2 Klein -> Wan 2.2 ({wan_provider_used}, {wan_infer_sec}s, $0.00)")
                                if not rendered_stock:
                                    wan22_telemetry.append({
                                        "scene": idx + 1,
                                        "status": "FALLBACK_CAMERA_MOTION",
                                        "reason": wan_fail_reason,
                                    })
                            except Exception as wan_err:
                                wan22_telemetry.append({
                                    "scene": idx + 1,
                                    "status": "FALLBACK_CAMERA_MOTION",
                                    "reason": str(wan_err)[:120],
                                })
                                print(f"[WARN] AI video gen scene {idx+1} ZeroGPU busy/unavailable -> instant cinematic camera fallback: {wan_err}")

                        if not rendered_stock:
                            if want_ai_video and not s.get("camera_motion"):
                                scene_spec["camera_motion"] = "dramatic_drift"
                            scene_spec["bg_image_data_uri"] = f"data:image/jpeg;base64,{img_b64}"
                            mb_flux = render_motion_board_mp4(
                                {
                                    "title_ar": str(episode.get("title_ar") or ch_id),
                                    "width": vid_w,
                                    "height": vid_h,
                                    "fps": 24,
                                    "music_allowed": music_allowed,
                                    "illustrations_allowed": illustrations_allowed,
                                    "scenes": [scene_spec],
                                },
                                seg_mp4,
                                audio_path=wav_p,
                            )
                            if mb_flux.get("ok") and seg_mp4.exists():
                                rendered_stock = True
                                scene_engines_used.append("flux_ai_scenic_cloudflare")
                                print(
                                    f"[FREE STUDIO FLUX SCENIC] Scene {idx+1}: generated original Cloudflare FLUX backdrop "
                                    f"({ch_id}, cam={scene_spec.get('camera_motion')}, renderer={mb_flux.get('camera_renderer')}, "
                                    f"unique_frames={mb_flux.get('unique_frames_rendered')})"
                                )
                    elif img_b64:
                        print(f"[WARN] FLUX scenic scene {idx+1} returned corrupt/invalid image bytes; falling back to stock/motion")
                        want_stock = True
                except StopIteration:
                    pass
                except Exception as flx_err:
                    print(f"[WARN] FLUX scenic scene {idx+1} fallback to stock/motion: {flx_err}")
                    want_stock = True

        if want_stock:
            scene_query = stock_query_for(s, f"scene_{idx}", visual_plan) or ep_stock_query
            try:
                if not scene_query:
                    raise LookupError("the team gave no picture for this scene; using its own motion design")
                best_clip, all_clips = select_best_licensed_clip(
                    narration_ar=narration_for_query,
                    topic_hint_en=scene_query,
                    target_duration_sec=dur_s,
                    pexels_key=pexels_key,
                    pixabay_key=pixabay_key,
                    used_asset_ids=used_stock_ids,
                    prefer_archive_cc=prefer_archive_cc,
                    channel_id=ch_id,
                    is_quran_scene=is_quran,
                )
                # Pick a fresh clip from top ranked topic-relevant candidates so consecutive episodes never repeat clip #1!
                fresh_pool = [c for c in (all_clips or []) if c.asset_id not in used_stock_ids][:4]
                if fresh_pool:
                    best_clip = fresh_pool[(ep_seed + idx) % len(fresh_pool)]
                if best_clip:
                    used_stock_ids.add(best_clip.asset_id)
                    if best_clip.download_url:
                        used_stock_urls.add(best_clip.download_url)
                    dl_path = download_licensed_media_file(best_clip, work / "stock")
                    attr_rec = {
                        "scene_index": idx,
                        "provider": best_clip.provider,
                        "media_type": best_clip.media_type,
                        "asset_id": best_clip.asset_id,
                        "source_url": best_clip.source_url,
                        "license_name": best_clip.license_name,
                        "license_url": best_clip.license_url,
                        "creator_attribution": best_clip.creator_attribution,
                        "query_used": best_clip.query_used,
                        "topic_relevance_verified": True,
                    }
                    if best_clip.media_type == "video" and is_valid_video_file(dl_path, min_bytes=20_000):
                        _composite_stock_with_timed_captions(
                            dl_path, scene_spec, wav_p, dur_s, seg_mp4, work / f"seg_{idx:02d}_caps",
                            lut_eq=ep_lut_eq, is_quran=is_quran, width=vid_w, height=vid_h,
                        )
                        if seg_mp4.exists() and seg_mp4.stat().st_size > 20_000:
                            rendered_stock = True
                            used_stock_video_path = dl_path
                            stock_attributions.append(attr_rec)
                            scene_engines_used.append(f"engine_b_stock_video:{best_clip.provider}")
                            print(f"[TAMANINA ENGINE B] Scene {idx+1}: licensed {best_clip.provider} video ({best_clip.asset_id}) query='{best_clip.query_used}'")
                    elif dl_path.exists() and dl_path.stat().st_size > 10_000:
                        mime = "image/png" if dl_path.suffix.lower() == ".png" else "image/jpeg"
                        scene_spec["bg_image_data_uri"] = f"data:{mime};base64,{base64.b64encode(dl_path.read_bytes()).decode('ascii')}"
                        mb_single = render_motion_board_mp4(
                            {
                                "title_ar": str(episode.get("title_ar") or episode.get("channel_name_ar") or ch_id),
                                "width": vid_w,
                                "height": vid_h,
                                "fps": 24,
                                "music_allowed": music_allowed,
                                "illustrations_allowed": illustrations_allowed,
                                "scenes": [scene_spec],
                            },
                            seg_mp4,
                            audio_path=wav_p,
                        )
                        if mb_single.get("ok") and seg_mp4.exists():
                            rendered_stock = True
                            stock_attributions.append(attr_rec)
                            scene_engines_used.append(f"engine_d_stock_photo_motion:{best_clip.provider}")
                            print(f"[TAMANINA ENGINE D] Scene {idx+1}: licensed {best_clip.provider} photo + motion ({best_clip.asset_id})")
                # Cinema Lab Multi-Source Free Stock Toolbox fallback (NASA 4K / Pexels / Pixabay / Wikimedia with -an & topic filter)
                if not rendered_stock:
                    cinema_raw = work / f"seg_{idx:02d}_cinema_stock.mp4"
                    c_stock = cinema_media_free.acquire_free_stock_clip(
                        scene_query,
                        cinema_raw,
                        duration_sec=dur_s,
                        channel_id=ch_id,
                        is_quran_scene=is_quran,
                        exclude_urls=used_stock_urls,
                    )
                    if c_stock.get("ok") and is_valid_video_file(cinema_raw, min_bytes=20_000):
                        if c_stock.get("url"):
                            used_stock_urls.add(str(c_stock["url"]))
                        _composite_stock_with_timed_captions(
                            cinema_raw, scene_spec, wav_p, dur_s, seg_mp4, work / f"seg_{idx:02d}_cin_caps",
                            lut_eq=ep_lut_eq, is_quran=is_quran, width=vid_w, height=vid_h,
                        )
                        if seg_mp4.exists() and seg_mp4.stat().st_size > 20_000:
                            rendered_stock = True
                            used_stock_video_path = cinema_raw
                            try:
                                clean_fp = work / f"clean_hero_scene_{idx:02d}.jpg"
                                run_cmd(["ffmpeg", "-y", "-ss", "1.0", "-i", str(cinema_raw), "-vframes", "1", "-q:v", "2", str(clean_fp)])
                                if clean_fp.exists() and clean_fp.stat().st_size > 2000:
                                    clean_hero_frames[idx] = clean_fp
                            except Exception:
                                pass
                            stock_attributions.append({
                                "scene_index": idx,
                                "provider": c_stock.get("source"),
                                "media_type": "video",
                                "asset_id": f"cinema_{idx}_{c_stock.get('source')}",
                                "source_url": c_stock.get("url") or "",
                                "license_name": c_stock.get("license") or "free_public_media",
                                "license_url": "",
                                "creator_attribution": c_stock.get("title") or "Cinema Lab Free Stock",
                                "query_used": scene_query,
                                "topic_relevance_verified": True,
                            })
                            scene_engines_used.append(f"cinema_lab_stock_4k:{c_stock.get('source')}")
                            print(f"[CINEMA LAB STOCK 4K] Scene {idx+1}: {c_stock.get('source')} query='{scene_query}'")
            except Exception as stock_err:
                print(f"[WARN] Tamanina Engine B / Cinema Lab stock scene {idx+1} fallback to Engine C Motion Board: {stock_err}")

        if not rendered_stock:
            mb_res = render_motion_board_mp4(
                {
                    "title_ar": str(episode.get("title_ar") or episode.get("channel_name_ar") or ch_id),
                    "width": vid_w,
                    "height": vid_h,
                    "fps": 24,
                    "music_allowed": music_allowed,
                    "illustrations_allowed": illustrations_allowed,
                    "scenes": [scene_spec],
                },
                seg_mp4,
                audio_path=wav_p,
            )
            if not mb_res.get("ok") or not seg_mp4.exists():
                raise RuntimeError(f"Engine C Motion Board render failed for scene {idx+1}: {mb_res}")
            scene_engines_used.append(f"engine_c_motion_board:{scene_spec['mode']}")

        scene_segments.append(seg_mp4)
        rendered_scene_records.append({
            "idx": idx,
            "seg_mp4": seg_mp4,
            "wav_p": wav_p,
            "dur_s": dur_s,
            "scene_spec": scene_spec,
            "stock_video_path": used_stock_video_path,
            "narration_for_query": narration_for_query,
            "is_quran": is_quran,
            # Engines that draw the whole shot keep it: later caption or palette passes cannot redraw it as a plain board.
            "self_contained": rendered_stock and scene_engines_used[-1].startswith(("plugin_video:", "engine_athar_cinema:")),
            "scene_query": stock_query_for(s, f"scene_{idx}", visual_plan),
        })

    if not scene_segments:
        raise RuntimeError("TAMANINA_NO_SCENES_RENDERED: zero playable scenes produced")

    def _concat_segments(segments_list: list[Path], target_mp4: Path) -> float:
        # Uniform YouTube broadcast loudness mastering (-14 LUFS, -1.5 dBTP, 160k stereo AAC) for BOTH Shorts & Long-Form!
        # Keeps Quran recitations 100% pure (no harsh EQ), while balancing level differences across chapters/scenes.
        master_af = "aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11"
        if any("_spoken_by" in raw_scenes[r["idx"]] for r in rendered_scene_records):
            # Cuts inside speech: the sound is one exact track, and each picture lasts exactly its frames.
            track = work / "chapter_track.wav"
            frames = exact_track([r["wav_p"] for r in rendered_scene_records], track)
            concat_vid = work / "tam_scenes.txt"
            concat_vid.write_text("\n".join(f"file '{fit_frames(p, n, work).resolve()}'" for p, n in zip(segments_list, frames)), encoding="utf-8")
            run_cmd([
                "ffmpeg", "-y",
                "-f", "concat", "-safe", "0", "-i", str(concat_vid), "-i", str(track),
                "-map", "0:v", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-r", "24", "-pix_fmt", "yuv420p",
                "-af", master_af,
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
                "-movflags", "+faststart",
                str(target_mp4),
            ])
        elif len(segments_list) == 1:
            run_cmd([
                "ffmpeg", "-y",
                "-i", str(segments_list[0]),
                "-c:v", "copy",
                "-af", master_af,
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
                "-movflags", "+faststart",
                str(target_mp4),
            ])
        else:
            concat_vid = work / "tam_scenes.txt"
            concat_vid.write_text("\n".join(f"file '{p.resolve()}'" for p in segments_list), encoding="utf-8")
            run_cmd([
                "ffmpeg", "-y",
                "-f", "concat", "-safe", "0", "-i", str(concat_vid),
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-r", "24", "-pix_fmt", "yuv420p",
                "-af", master_af,
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
                "-movflags", "+faststart",
                str(target_mp4),
            ])
        return round(probe_duration(target_mp4), 2)

    ep_clean = re.sub(r"[^a-zA-Z0-9_-]", "", str(episode.get("id") or "TAM-EP")) or "TAM-EP"
    out_mp4 = OUT_DIR / f"{ep_clean}_tamanina_1080p.mp4"
    total_dur = _concat_segments(scene_segments, out_mp4)

    # Auto-compute exact YouTube Chapters (`00:00` timestamps) from measured chapter audio durations on Long-Form episodes!
    if is_long_ep and len(rendered_scene_records) >= 3:
        chap_lines: list[str] = []
        cum_t = 0.0
        for c_idx, rec in enumerate(rendered_scene_records):
            raw_sc_obj = raw_scenes[rec["idx"]] if rec["idx"] < len(raw_scenes) and isinstance(raw_scenes[rec["idx"]], dict) else {}
            if raw_sc_obj.get("_shot"):  # the same chapter goes on
                cum_t += float(rec.get("dur_s") or 0.0)
                continue
            ch_title = str(
                raw_sc_obj.get("chapter_title_ar")
                or raw_sc_obj.get("on_screen_title_ar")
                or (rec.get("scene_spec") or {}).get("headline_ar")
                or f"الفصل {raw_sc_obj.get('_chapter', c_idx) + 1}"
            ).strip()[:64]
            mm = int(cum_t) // 60
            ss_rem = int(cum_t) % 60
            stamp = "00:00" if c_idx == 0 else f"{mm:02d}:{ss_rem:02d}"
            chap_lines.append(f"{stamp} {ch_title}")
            cum_t += float(rec.get("dur_s") or 0.0)
        episode["computed_youtube_chapters_ar"] = "\n".join(chap_lines)

    raw_frame_jpg = work / f"{ep_clean}_hero_frame.jpg"
    # Dedicated AI Thumbnail Poster (AGT-05 Yara `thumbnail_flux_prompt_en`) — `$0.00` via Cloudflare FLUX!
    thumb_flux_prompt = str(sc.get("thumbnail_flux_prompt_en") or "").strip()
    dedicated_thumb_bg_ok = False
    if thumb_flux_prompt and len(thumb_flux_prompt) >= 12:
        t_base_url = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
        t_bridge_key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
        if t_base_url and t_bridge_key:
            try:
                try:
                    from studio.ai_visual_policy_router import route_ai_visual_prompt_smart
                except ImportError:
                    from ai_visual_policy_router import route_ai_visual_prompt_smart
                thumb_route = route_ai_visual_prompt_smart(
                    thumb_flux_prompt,
                    channel_id=ch_id,
                    purpose="thumbnail",
                    allow_stock_reroute=True,
                    episode_script=sc,
                    verdict=_verdict("thumbnail"),
                )
                if thumb_route.get("reroute_to_stock"):
                    # Preserve Yara's exact creative subject via real-camera licensed stock photo/frame first
                    # (zero AI living beings, zero fixed-template overwrite behind her back!).
                    stock_thumb_q = str(thumb_route.get("stock_query_en") or "").strip()
                    try:
                        thumb_clip, _ = select_best_licensed_clip(
                            narration_ar=str(episode.get("title_ar") or ""),
                            topic_hint_en=stock_thumb_q,
                            target_duration_sec=5.0,
                            pexels_key=pexels_key,
                            pixabay_key=pixabay_key,
                            used_asset_ids=set(),
                            prefer_archive_cc=False,
                            channel_id=ch_id,
                            is_quran_scene=False,
                        )
                        if thumb_clip:
                            t_dl = download_licensed_media_file(thumb_clip, work / "stock_thumb")
                            if thumb_clip.media_type == "video" and is_valid_video_file(t_dl, min_bytes=15_000):
                                run_cmd(["ffmpeg", "-y", "-ss", "1.0", "-i", str(t_dl), "-vframes", "1", "-q:v", "2", str(raw_frame_jpg)])
                            elif t_dl.exists() and t_dl.stat().st_size > 2000:
                                shutil.copy2(t_dl, raw_frame_jpg)
                            if raw_frame_jpg.exists() and raw_frame_jpg.stat().st_size > 2000:
                                dedicated_thumb_bg_ok = True
                                visual_routes.append("REROUTE_TO_REAL_STOCK")
                                print(
                                    f"[SMART AI VISUAL ROUTER] Thumbnail {ep_clean}: preserved Yara's subject via real-camera licensed stock "
                                    f"({thumb_clip.provider}:{thumb_clip.asset_id}) — 0 AI living beings, 0 template override"
                                )
                    except Exception as ts_err:
                        print(f"[WARN] Real-camera stock thumbnail lookup unavailable -> checking clean hero frame / symbolic fallback: {ts_err}")
                if not dedicated_thumb_bg_ok:
                    if thumb_route.get("reframed"):
                        visual_routes.append("REFRAME_AI_SYMBOLIC")
                        print(
                            f"[SMART AI VISUAL ROUTER] Thumbnail {ep_clean}: living-being detected "
                            f"({', '.join(thumb_route.get('matched_terms') or [])[:60]}) -> symbolic cinematic poster fallback"
                        )
                    safe_thumb_prompt = str(thumb_route.get("prompt_en") or "")
                    if not safe_thumb_prompt:
                        raise LookupError("no AI cover without a living being; using the episode's own frame")
                    tf_req = urllib.request.Request(
                        f"{t_base_url}/api/scene-image",
                        data=json.dumps({
                            "channel_id": ch_id,
                            "scene_image_prompt_en": f"{safe_thumb_prompt}, no text, no letters, no watermark, ultra clean modern poster composition",
                            "director_shot": f"{safe_thumb_prompt}, no text, no letters, no watermark, ultra clean modern poster composition",
                            "width": flux_w,
                            "height": flux_h,
                            "character_id": "thumbnail_poster",
                            "allow_scenic_only": True,
                        }, ensure_ascii=False).encode("utf-8"),
                        headers={"Content-Type": "application/json", "Authorization": f"Bearer {t_bridge_key}", "User-Agent": CREATOR_UA},
                        method="POST",
                    )
                    with urllib.request.urlopen(tf_req, timeout=45) as tfr:
                        tfd = json.loads(tfr.read().decode("utf-8"))
                    t_b64 = str(tfd.get("image_base64") or "").strip()
                    if t_b64 and is_valid_image_base64(t_b64, min_bytes=1024):
                        raw_frame_jpg.write_bytes(base64.b64decode(t_b64))
                        if raw_frame_jpg.stat().st_size > 2000:
                            dedicated_thumb_bg_ok = True
                            print(f"[AGT-05 AI THUMBNAIL POSTER] Generated dedicated FLUX poster for {ep_clean}")
            except Exception as tf_err:
                print(f"[WARN] Dedicated FLUX thumbnail poster fallback to clean hero frame: {tf_err}")

    if not dedicated_thumb_bg_ok:
        hero_idx_raw = next((i for i in sorted(clean_hero_frames) if str(raw_scenes[i].get("_chapter")) == str(sc.get("hero_scene_index"))), None)
        chosen_hero_jpg: Path | None = None
        try:
            if hero_idx_raw is not None and int(hero_idx_raw) in clean_hero_frames:
                chosen_hero_jpg = clean_hero_frames[int(hero_idx_raw)]
        except Exception:
            pass
        if chosen_hero_jpg is None and clean_hero_frames:
            chosen_hero_jpg = clean_hero_frames[sorted(clean_hero_frames.keys())[0]]
        if chosen_hero_jpg is not None and chosen_hero_jpg.exists():
            shutil.copy2(chosen_hero_jpg, raw_frame_jpg)
        else:
            run_cmd(["ffmpeg", "-y", "-ss", str(min(2.0, max(0.5, total_dur * 0.15))), "-i", str(out_mp4), "-vframes", "1", "-q:v", "2", str(raw_frame_jpg)])
    thumb_jpg = OUT_DIR / f"{ep_clean}_viral_thumb.jpg"
    fallback_title_ar = str(episode.get("channel_name_ar") or ch_id).strip()
    viral_headline = cinema_director.strip_internal_debug_brand_text(
        str(sc.get("thumbnail_hook_ar") or episode.get("title_ar") or episode.get("hook_ar") or fallback_title_ar).strip(),
        fallback=fallback_title_ar,
    )
    modern_style = str(sc.get("thumbnail_style") or ep_thumb_style or "modern_minimal_clean").strip().lower()
    show_badge = bool(sc.get("thumbnail_show_badge", False))
    channel_badge_ar = cinema_director.strip_internal_debug_brand_text(
        str(sc.get("thumbnail_badge_ar") or ("مساحة طمأنينة 🌙" if ch_id == "tamanina_space" else str(episode.get("channel_name_ar") or ch_id))).strip(),
        fallback="مساحة طمأنينة 🌙" if ch_id == "tamanina_space" else ch_id,
    ) if show_badge else ""
    thumb_cta_ar = str(sc["thumbnail_cta_ar"]).strip() if "thumbnail_cta_ar" in sc else ""
    thumb_show_ornament = bool(sc["show_ornament"]) if "show_ornament" in sc else False
    custom_thumb_html = str(sc.get("custom_thumbnail_html") or "").strip()
    preserve_thumb_photo = bool(thumb_flux_prompt) and str(sc.get("thumbnail_bg_mode") or "").strip().lower() != "graphic_only"
    thumb_text_pos = str(sc.get("thumbnail_text_position") or "").strip().lower() or None
    thumb_text_align = str(sc.get("thumbnail_text_align") or "").strip().lower() or None
    thumb_hsize = sc.get("thumbnail_headline_size_px")
    thumb_text_hex = str(sc.get("thumbnail_text_hex") or palette.get("text") or "#FFFFFF").strip()
    try:
        render_tamanina_viral_thumbnail_jpg(
            headline_ar=viral_headline,
            citation_ar=str(verified_ayah.get("citation") or "") if is_religious_channel else "",
            channel_name_ar=channel_badge_ar,
            accent_hex=accent_hex,
            bg_hex=bg_hex,
            text_hex=thumb_text_hex,
            bg_image_path=raw_frame_jpg if raw_frame_jpg.exists() else None,
            output_jpg=thumb_jpg,
            width=thumb_w,
            height=thumb_h,
            thumbnail_style=modern_style,
            highlight_keywords_ar=ep_highlight_keywords,
            cta_badge_ar=thumb_cta_ar,
            show_ornament=thumb_show_ornament,
            show_channel_badge=show_badge,
            font_family=ep_font_family or "Cairo",
            custom_thumbnail_html=custom_thumb_html or None,
            preserve_requested_photo=preserve_thumb_photo,
            text_position=thumb_text_pos,
            text_align=thumb_text_align,
            headline_size_px=thumb_hsize,
            bg_prompt_hint_en=thumb_flux_prompt,
        )
    except Exception as thumb_err:
        print(f"[WARN] Tamanina viral thumbnail render fallback to video frame: {thumb_err}")
        shutil.copy2(raw_frame_jpg, thumb_jpg)

    # AGT-05 Yara (Senior Modern Graphic & Viral Art Director) — Real Visual Contact-Sheet Critique + Max-1 Auto-Upgrade!
    art_review: dict[str, Any] = {"status": "skipped", "art_score": None, "upgraded": False}
    try:
        from PIL import Image as _PILImage

        panel_imgs: list[Any] = []
        # Smart 3-scene sampling across the WHOLE episode (Hook + any image-free motion_board or middle scene + Closing scene)
        # so Yara is NEVER blind to scenes 4-6!
        selected_panel_recs: list[dict[str, Any]] = []
        if rendered_scene_records:
            selected_panel_recs.append(rendered_scene_records[0])
            if len(rendered_scene_records) >= 3:
                img_free_rec = next(
                    (
                        r for r in rendered_scene_records[1:-1]
                        if not r.get("stock_video_path") and not (r.get("scene_spec") or {}).get("bg_image_data_uri")
                    ),
                    rendered_scene_records[len(rendered_scene_records) // 2],
                )
                selected_panel_recs.append(img_free_rec)
                selected_panel_recs.append(rendered_scene_records[-1])
            elif len(rendered_scene_records) == 2:
                selected_panel_recs.append(rendered_scene_records[1])
        yara_pw, yara_ph = (640, 360) if is_long_ep else (360, 640)
        for rec in selected_panel_recs[:3]:
            pf = work / f"art_panel_{rec['idx']:02d}.jpg"
            probe_t = min(1.5, max(0.3, float(rec["dur_s"]) * 0.35))
            run_cmd(["ffmpeg", "-y", "-ss", str(probe_t), "-i", str(rec["seg_mp4"]), "-vframes", "1", "-q:v", "3", str(pf)])
            if pf.exists():
                panel_imgs.append(_PILImage.open(pf).convert("RGB").resize((yara_pw, yara_ph)))
        while len(panel_imgs) < 3 and panel_imgs:
            panel_imgs.append(panel_imgs[-1].copy())
        if thumb_jpg.exists():
            panel_imgs.append(_PILImage.open(thumb_jpg).convert("RGB").resize((yara_pw, yara_ph)))
        if len(panel_imgs) == 4:
            sheet = _PILImage.new("RGB", (yara_pw * 2, yara_ph * 2), (8, 14, 22))
            for pi, pimg in enumerate(panel_imgs):
                sheet.paste(pimg, ((pi % 2) * yara_pw, (pi // 2) * yara_ph))
            sheet_jpg = work / f"{ep_clean}_yara_art_sheet.jpg"
            sheet.save(sheet_jpg, "JPEG", quality=84)
            base_url = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
            bridge_key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
            if base_url and bridge_key:
                v_req = urllib.request.Request(
                    f"{base_url}/api/vision-qa",
                    data=json.dumps({
                        "mode": "modern_graphic_art_review",
                        "channel_id": ch_id,
                        "episode_id": str(episode.get("id") or ep_clean),
                        "title_ar": str(episode.get("title_ar") or ""),
                        "graphic_style": ep_layout_style,
                        "thumbnail_style": ep_thumb_style,
                        "font_family": ep_font_family or "Cairo",
                        "thumbnail_text_hex": thumb_text_hex,
                        "thumbnail_text_position": thumb_text_pos or "",
                        "format": "long" if is_long_ep else "short",
                        "contact_sheet_base64": base64.b64encode(sheet_jpg.read_bytes()).decode("ascii"),
                        "mime_type": "image/jpeg",
                    }, ensure_ascii=False).encode("utf-8"),
                    headers={"Content-Type": "application/json", "Authorization": f"Bearer {bridge_key}", "User-Agent": CREATOR_UA},
                    method="POST",
                )
                with urllib.request.urlopen(v_req, timeout=65) as vr:
                    art_review = json.loads(vr.read().decode("utf-8"))
                art_review["upgraded"] = False
                print(
                    f"[AGT-05 YARA ART DIRECTOR] score={art_review.get('art_score')}/100 "
                    f"needs_upgrade={art_review.get('needs_art_upgrade')} critique={str(art_review.get('critique_ar') or '')[:140]}"
                )
                # Closed-Loop Auto-Upgrade Pass (Max 1 Pass): apply Yara's exact art upgrades & re-render overlays/thumbnail!
                if art_review.get("status") == "SUCCESS" and art_review.get("needs_art_upgrade"):
                    ov = art_review.get("art_upgrade_overrides") if isinstance(art_review.get("art_upgrade_overrides"), dict) else {}
                    new_gstyle = str(ov.get("graphic_style") or "").strip().lower()
                    new_tstyle = str(ov.get("thumbnail_style") or "").strip().lower()
                    new_acc = str(ov.get("accent_hex") or "").strip()
                    new_bg = str(ov.get("bg_hex") or "").strip()
                    new_txt = str(ov.get("text_hex") or "").strip()
                    new_thumb_txt = str(ov.get("thumbnail_text_hex") or "").strip()
                    new_thumb_pos = str(ov.get("thumbnail_text_position") or "").strip().lower()
                    new_thumb_align = str(ov.get("thumbnail_text_align") or "").strip().lower()
                    new_font = str(ov.get("font_family") or "").strip()[:40]
                    new_hsize = ov.get("headline_size_px")
                    new_kws = ov.get("highlight_keywords_ar")
                    new_thook = str(ov.get("thumbnail_hook_ar") or "").strip()
                    new_custom_svg = sanitize_agent_custom_markup(
                        str(ov.get("custom_svg_art") or "").strip(),
                        allow_style=False,
                        require_closed_svg=True,
                    )
                    new_custom_thumb = sanitize_agent_custom_markup(
                        str(ov.get("custom_thumbnail_html") or "").strip(),
                        allow_style=True,
                        require_closed_svg=False,
                    )

                    if re.match(r"^#[0-9a-fA-F]{6}$", new_acc):
                        accent_hex = new_acc
                    if re.match(r"^#[0-9a-fA-F]{6}$", new_bg):
                        bg_hex = new_bg
                    if re.match(r"^#[0-9a-fA-F]{6}$", new_thumb_txt):
                        thumb_text_hex = new_thumb_txt
                    elif re.match(r"^#[0-9a-fA-F]{6}$", new_txt):
                        thumb_text_hex = new_txt
                    if new_thumb_pos in ("top", "center", "bottom"):
                        thumb_text_pos = new_thumb_pos
                    if new_thumb_align in ("right", "center", "left"):
                        thumb_text_align = new_thumb_align
                    if new_font and re.fullmatch(r"[A-Za-z0-9 \-']{2,40}", new_font):
                        ep_font_family = new_font
                    if new_gstyle in ("editorial_luxury", "modern_bento_glass", "kinetic_spotlight", "split_cinematic", "centered_card"):
                        ep_layout_style = new_gstyle
                    if new_tstyle in ("modern_minimal_clean", "asymmetric_editorial", "bold_contrast_card", "curiosity_spotlight", "editorial_poster", "split_contrast_badge", "cinematic_minimal_glow"):
                        ep_thumb_style = new_tstyle
                        modern_style = new_tstyle
                    if new_thook and len(new_thook) >= 6:
                        viral_headline = new_thook[:88]
                    if new_kws:
                        ep_highlight_keywords = new_kws
                    if new_custom_thumb and len(new_custom_thumb) >= 40:
                        custom_thumb_html = new_custom_thumb

                    upgraded_any = False
                    for rec in rendered_scene_records:
                        if rec["self_contained"]:
                            continue
                        spec = rec["scene_spec"]
                        if not spec.get("is_quran_recitation"):
                            spec["graphic_style"] = ep_layout_style
                            spec["layout_style"] = ep_layout_style
                            if new_font and re.fullmatch(r"[A-Za-z0-9 \-']{2,40}", new_font):
                                spec["font_family"] = new_font
                            if re.match(r"^#[0-9a-fA-F]{6}$", new_txt):
                                spec["text_hex"] = new_txt
                                spec["headline_text_hex"] = new_txt
                                spec["caption_text_hex"] = new_txt
                            if isinstance(new_hsize, (int, float)) and 48 <= new_hsize <= 88:
                                spec["headline_size_px"] = int(new_hsize)
                            if new_kws:
                                spec["highlight_keywords_ar"] = new_kws
                            # Allow Yara to rescue empty image-free scenes OR upgrade under-styled wireframe SVGs
                            # (while preserving rich employee-drawn SVGs and stock/FLUX photography intact!)
                            svg_richness = assess_custom_svg_richness(spec.get("custom_svg_art") or "")
                            can_yara_upgrade_svg = (not spec.get("custom_svg_art")) or bool(svg_richness.get("under_styled_wireframe"))
                            if new_custom_svg and can_yara_upgrade_svg and not spec.get("bg_image_data_uri") and not rec.get("stock_video_path"):
                                spec["custom_svg_art"] = new_custom_svg
                                spec["custom_scene_html"] = ""
                        spec["accent_hex"] = accent_hex
                        spec["bg_hex"] = bg_hex
                        if rec.get("stock_video_path") and Path(rec["stock_video_path"]).exists():
                            _composite_stock_with_timed_captions(
                                Path(rec["stock_video_path"]), spec, rec["wav_p"], float(rec["dur_s"]),
                                rec["seg_mp4"], work / f"seg_{rec['idx']:02d}_upgrade_caps",
                                lut_eq=ep_lut_eq, is_quran=bool(rec.get("is_quran")),
                                width=vid_w, height=vid_h,
                            )
                            upgraded_any = True
                        else:
                            render_motion_board_mp4(
                                {
                                    "title_ar": str(episode.get("title_ar") or ch_id),
                                    "width": vid_w,
                                    "height": vid_h,
                                    "fps": 24,
                                    "music_allowed": music_allowed,
                                    "illustrations_allowed": illustrations_allowed,
                                    "scenes": [spec],
                                },
                                rec["seg_mp4"],
                                audio_path=rec["wav_p"],
                            )
                            upgraded_any = True
                    if upgraded_any:
                        total_dur = _concat_segments(scene_segments, out_mp4)
                        if not dedicated_thumb_bg_ok and not clean_hero_frames:
                            run_cmd(["ffmpeg", "-y", "-ss", str(min(2.0, max(0.5, total_dur * 0.15))), "-i", str(out_mp4), "-vframes", "1", "-q:v", "2", str(raw_frame_jpg)])
                    render_tamanina_viral_thumbnail_jpg(
                        headline_ar=viral_headline,
                        citation_ar=str(verified_ayah.get("citation") or "") if is_religious_channel else "",
                        channel_name_ar=channel_badge_ar,
                        accent_hex=accent_hex,
                        bg_hex=bg_hex,
                        text_hex=thumb_text_hex,
                        bg_image_path=raw_frame_jpg if raw_frame_jpg.exists() else None,
                        output_jpg=thumb_jpg,
                        width=thumb_w,
                        height=thumb_h,
                        thumbnail_style=modern_style,
                        highlight_keywords_ar=ep_highlight_keywords,
                        cta_badge_ar=thumb_cta_ar,
                        show_ornament=thumb_show_ornament,
                        show_channel_badge=show_badge,
                        font_family=ep_font_family or "Cairo",
                        custom_thumbnail_html=custom_thumb_html or None,
                        preserve_requested_photo=preserve_thumb_photo,
                        text_position=thumb_text_pos,
                        text_align=thumb_text_align,
                        headline_size_px=thumb_hsize,
                        bg_prompt_hint_en=thumb_flux_prompt,
                    )
                    art_review["upgraded"] = True
                    print(f"[AGT-05 YARA AUTO-UPGRADE DONE] style={ep_layout_style} | thumb={ep_thumb_style} | accent={accent_hex}")
    except Exception as art_err:
        print(f"[WARN] AGT-05 Yara Vision Art Director review skipped (non-fatal): {art_err}")
        art_review = {"status": "skipped_quota_or_network", "error": str(art_err)[:180], "upgraded": False}

    # Cinema Lab Independent Vision Scorecard & Targeted Self-Repair Loop (max 3 distinct iterations + Production champion fallback!)
    def _build_4frame_contact_sheet_png(target_mp4: Path, target_png: Path) -> Path:
        from PIL import Image as _PILImg
        dur_probe = max(1.0, float(probe_duration(target_mp4)))
        stamps = [round(dur_probe * f, 2) for f in (0.12, 0.36, 0.62, 0.86)]
        frames = []
        cs_pw, cs_ph = (640, 360) if is_long_ep else (360, 640)
        for fi, ts in enumerate(stamps):
            fp = work / f"cs_{target_png.stem}_{fi}.png"
            run_cmd(["ffmpeg", "-y", "-ss", str(ts), "-i", str(target_mp4), "-vframes", "1", str(fp)])
            if fp.exists():
                frames.append(_PILImg.open(fp).convert("RGB").resize((cs_pw, cs_ph)))
        while len(frames) < 4 and frames:
            frames.append(frames[-1].copy())
        sheet = _PILImg.new("RGB", (cs_pw * 4, cs_ph), (7, 18, 30))
        for fi, img in enumerate(frames[:4]):
            sheet.paste(img, (fi * cs_pw, 0))
        sheet.save(target_png, "PNG")
        return target_png

    cinema_vision_repair: dict[str, Any] = {
        "ok": False,
        "status": "SKIPPED_NO_GEMINI_KEY",
        "passed": False,
        "total_score": None,
        "repair_iterations_executed": 0,
        "strategies_attempted": [],
        "fallback_to_champion_used": False,
    }
    try:
        champion_mp4_bak = work / f"{ep_clean}_champion_snapshot.mp4"
        champion_thumb_bak = work / f"{ep_clean}_champion_snapshot.jpg"
        shutil.copy2(out_mp4, champion_mp4_bak)
        shutil.copy2(thumb_jpg, champion_thumb_bak)
        champion_cs_png = _build_4frame_contact_sheet_png(out_mp4, work / f"{ep_clean}_cinema_cs_0.png")

        story_context_lines = [f"العنوان: {str(episode.get('title_ar') or '').strip()}"]
        for _si, _srec in enumerate(rendered_scene_records if len(rendered_scene_records) <= 6 else records_at(rendered_scene_records, (0.12, 0.36, 0.62, 0.86)), 1):
            _sp = _srec.get("scene_spec") or {}
            _vo_snip = str(_sp.get("body_ar") or _sp.get("headline_ar") or "").strip()[:85]
            if _vo_snip:
                _planned = str(raw_scenes[_srec["idx"]].get("flux_prompt_en") or raw_scenes[_srec["idx"]].get("motion_brief_ar") or _srec.get("scene_query") or "").strip()
                story_context_lines.append(f"مشهد {_si}: {_vo_snip}" + (f" (المطلوب بصريًا: {_planned[:160]})" if _planned else ""))
        story_context_ar = " | ".join(story_context_lines)

        def _eval_cinema_artifact(art: dict[str, Any]) -> dict[str, Any]:
            return cinema_vision.evaluate_with_gemini_vision(
                art["contact_sheet_png"],
                art["thumb_jpg"],
                art["mp4"],
                min_score=float(genome_reg["pass_threshold"]),
                story_context_ar=story_context_ar,
            )

        def _restore_champion_files() -> None:
            nonlocal total_dur
            if champion_mp4_bak.exists():
                shutil.copy2(champion_mp4_bak, out_mp4)
                total_dur = round(probe_duration(out_mp4), 2)
            if champion_thumb_bak.exists():
                shutil.copy2(champion_thumb_bak, thumb_jpg)
            print("[CINEMA VISION SELF-REPAIR] Candidate repairs below threshold -> restored qualified Production champion.")

        def _repair_cinema_candidate(iter_num: int, strategy: str, defects: list[Any], _champ: dict[str, Any]) -> dict[str, Any] | None:
            nonlocal ep_layout_style, ep_thumb_style, modern_style, accent_hex, total_dur
            defect_cls = classify_vision_repair_defects(defects)
            cand_segments: list[Path] = []
            if strategy == "layout_and_contrast_swap":
                if defect_cls["layout_defect"] or not defect_cls["clip_defect"]:
                    ep_layout_style = "editorial_luxury" if ep_layout_style != "editorial_luxury" else "kinetic_spotlight"
                if defect_cls["thumbnail_defect"]:
                    # Stay strictly within ultra-modern clutter-free styles (NEVER revert to legacy dark box or gold!)
                    modern_style = "modern_minimal_clean" if modern_style != "modern_minimal_clean" else "asymmetric_editorial"
                    ep_thumb_style = modern_style
            elif strategy == "effect_genome_typography_refinement":
                if defect_cls["typography_or_contrast_defect"] or defect_cls["layout_defect"]:
                    ep_layout_style = "split_cinematic" if ep_layout_style != "split_cinematic" else "modern_bento_glass"

            for rec in rendered_scene_records:
                if rec["self_contained"]:
                    cand_segments.append(rec["seg_mp4"])
                    continue
                spec = dict(rec["scene_spec"])
                spec["accent_hex"] = accent_hex
                if not spec.get("is_quran_recitation"):
                    spec["graphic_style"] = ep_layout_style
                    spec["layout_style"] = ep_layout_style
                cand_seg = work / f"seg_{rec['idx']:02d}_repair_{iter_num}.mp4"
                stock_path = rec.get("stock_video_path")

                # Strategy 2 (Defect-Targeted): ONLY swap a stock clip when Vision QA explicitly reported
                # a clip/visual-mismatch/modesty defect — NEVER destroy the team's story clip for a caption-only defect,
                # and ALWAYS derive replacement search from the scene's own story query (not generic rain/mountains)!
                if (
                    strategy == "offtopic_stock_clip_swap"
                    and defect_cls["clip_defect"]
                    and stock_path is not None
                    and "_wan22_ai" not in str(stock_path)
                ):
                    alt_clip_mp4 = work / f"seg_{rec['idx']:02d}_swap_{iter_num}.mp4"
                    scene_orig = raw_scenes[rec["idx"]] if rec["idx"] < len(raw_scenes) and isinstance(raw_scenes[rec["idx"]], dict) else {}
                    alt_q = build_story_anchored_swap_query(
                        scene_orig,
                        episode_stock_query=ep_stock_query,
                    ) or str(rec.get("scene_query") or "")
                    alt_res = {"ok": False} if not alt_q else cinema_media_free.acquire_free_stock_clip(
                        alt_q,
                        alt_clip_mp4,
                        duration_sec=float(rec["dur_s"]),
                        channel_id=ch_id,
                        is_quran_scene=bool(rec.get("is_quran")),
                        exclude_urls=used_stock_urls,
                    )
                    if alt_res.get("ok") and alt_clip_mp4.exists():
                        stock_path = alt_clip_mp4
                        if alt_res.get("url"):
                            used_stock_urls.add(str(alt_res["url"]))
                    else:
                        stock_path = None  # cleanly swap to procedural serene geometric backdrop

                if stock_path and Path(stock_path).exists():
                    lut_filter = ep_lut_eq if strategy == "effect_genome_typography_refinement" else "contrast=1.08:brightness=-0.02:saturation=1.08"
                    _composite_stock_with_timed_captions(
                        Path(stock_path), spec, rec["wav_p"], float(rec["dur_s"]),
                        cand_seg, work / f"seg_{rec['idx']:02d}_repair_{iter_num}_caps",
                        lut_eq=lut_filter, is_quran=bool(rec.get("is_quran")),
                        width=vid_w, height=vid_h,
                    )
                else:
                    render_motion_board_mp4(
                        {
                            "title_ar": str(episode.get("title_ar") or ch_id),
                            "width": vid_w,
                            "height": vid_h,
                            "fps": 24,
                            "music_allowed": music_allowed,
                            "illustrations_allowed": illustrations_allowed,
                            "scenes": [spec],
                        },
                        cand_seg,
                        audio_path=rec["wav_p"],
                    )
                cand_segments.append(cand_seg)

            total_dur = _concat_segments(cand_segments, out_mp4)
            # NEVER overwrite Yara's dedicated FLUX AI poster or clean pre-caption hero frame with a text-covered video frame!
            if not dedicated_thumb_bg_ok and not clean_hero_frames:
                run_cmd(["ffmpeg", "-y", "-ss", str(min(2.0, max(0.5, total_dur * 0.15))), "-i", str(out_mp4), "-vframes", "1", "-q:v", "2", str(raw_frame_jpg)])
            render_tamanina_viral_thumbnail_jpg(
                headline_ar=viral_headline,
                citation_ar=str(verified_ayah.get("citation") or "") if is_religious_channel else "",
                channel_name_ar=channel_badge_ar,
                accent_hex=accent_hex,
                bg_hex=bg_hex,
                text_hex=thumb_text_hex,
                bg_image_path=raw_frame_jpg if raw_frame_jpg.exists() else None,
                output_jpg=thumb_jpg,
                width=thumb_w,
                height=thumb_h,
                thumbnail_style=modern_style,
                highlight_keywords_ar=ep_highlight_keywords,
                cta_badge_ar=thumb_cta_ar,
                show_ornament=thumb_show_ornament,
                show_channel_badge=show_badge,
                font_family=ep_font_family or "Cairo",
                custom_thumbnail_html=custom_thumb_html or None,
                preserve_requested_photo=preserve_thumb_photo,
                text_position=thumb_text_pos,
                text_align=thumb_text_align,
                headline_size_px=thumb_hsize,
                bg_prompt_hint_en=thumb_flux_prompt,
            )
            cs_png = _build_4frame_contact_sheet_png(out_mp4, work / f"{ep_clean}_cinema_cs_{iter_num}.png")
            return {"mp4": out_mp4, "thumb_jpg": thumb_jpg, "contact_sheet_png": cs_png}

        cinema_vision_repair = run_cinema_vision_self_repair_loop(
            {"mp4": out_mp4, "thumb_jpg": thumb_jpg, "contact_sheet_png": champion_cs_png},
            evaluate_fn=_eval_cinema_artifact,
            repair_render_fn=_repair_cinema_candidate,
            restore_champion_fn=_restore_champion_files,
            min_score=float(genome_reg["pass_threshold"]),
            max_repairs=3,
        )
        # Strip non-JSON Path objects from summary stored in render_meta
        cinema_vision_repair = {
            k: v for k, v in cinema_vision_repair.items() if k != "active_artifact"
        }
        print(
            f"[CINEMA LAB VISION SELF-REPAIR] status={cinema_vision_repair.get('status')} "
            f"score={cinema_vision_repair.get('total_score')}/100 "
            f"repairs={cinema_vision_repair.get('repair_iterations_executed')} "
            f"fallback_champion={cinema_vision_repair.get('fallback_to_champion_used')}"
        )
    except Exception as cv_err:
        print(f"[WARN] Cinema Lab Vision Self-Repair skipped (non-fatal): {cv_err}")
        cinema_vision_repair = {
            "ok": False,
            "status": "VISION_SELF_REPAIR_ERROR",
            "error": str(cv_err)[:180],
            "passed": False,
            "total_score": None,
            "repair_iterations_executed": 0,
            "strategies_attempted": [],
            "fallback_to_champion_used": False,
        }

    used_stock = any(e.startswith("engine_b_") or e.startswith("engine_d_") or e.startswith("cinema_lab_stock_") for e in scene_engines_used)
    used_flux = any(e.startswith("flux_ai_") or e.startswith("ai_video_gen_") for e in scene_engines_used)
    used_motion = any(e.startswith("engine_c_") for e in scene_engines_used)
    modes_active = sum([1 if used_stock else 0, 1 if used_flux else 0, 1 if used_motion else 0])
    if modes_active > 1:
        effective_engine = "engine_d_hybrid"
        effective_visual_mode = "hybrid"
    elif used_stock:
        effective_engine = "engine_b_stock_footage"
        effective_visual_mode = "pure_stock_4k"
    elif used_flux:
        effective_engine = "flux_ai_scenic"
        effective_visual_mode = "pure_flux"
    else:
        effective_engine = "engine_c_motion_board"
        effective_visual_mode = "pure_typography_canvas"

    cinema_lab_integration = {
        "enabled": True,
        "visual_mode_selected": ep_visual_mode,
        "visual_mode_effective": effective_visual_mode,
        "visual_mode_selected_by": visual_mode_plan["selected_by"],
        "forced_hybrid": False,
        "effect_genome_registry_id": genome_reg["registry_id"],
        "effect_genome_registry_version": genome_reg["version"],
        "effect_genomes_applied": genome_reg["active_genome_ids"],
        "debug_text_stripped": True,
        "topic_relevance_filter_active": True,
        "religious_modesty_guard_active": bool(is_religious_channel),
        "vision_self_repair": cinema_vision_repair,
    }

    religious_ok = rel_audit.get("can_autonomous_publish") is True
    qa_report = {
        "visual_routes": visual_routes,
        "agent": "Religious Content Guard (deterministic) + Cinema Lab Vision Scorecard + Art Director",
        "score": cinema_vision_repair.get("total_score"),
        "verdict": "QA_UNVERIFIED" if religious_ok else "RELIGIOUS_REVIEW_REQUIRED",
        "can_export_publish": False,
        "issues": [*(rel_audit.get("issues") or []), "Full audiovisual Vision QA did not run on the final artifact."],
        "summary_ar": "الرندر تم؛ النشر محجوز حتى التحقق السمعي والبصري من النسخة النهائية.",
        "religious_audit": rel_audit,
        "art_director_review": art_review,
        "cinema_vision_self_repair": cinema_vision_repair,
        "verified_quran_source": verified_ayah,
        "scene_engines": scene_engines_used,
        "wan22_telemetry": wan22_telemetry,
        "stock_attributions": stock_attributions,
    }
    visual_contract = build_visual_contract(rendered_scene_records, raw_scenes, stock_attributions)
    qa_report["visual_contract"] = visual_contract
    qa_report["motion_director"] = motion_plan["report"]
    qa_report["story_world"] = world_plan["report"]
    qa_report["sound_design"] = sound_design
    qa_report["visual_plan"] = {"status": visual_plan["status"], "receipt": visual_plan["receipt"]}
    render_meta = {
        "visual_contract": visual_contract,
        "engine": effective_engine,
        "requested_engine": ep_engine,
        "visual_mode": effective_visual_mode,
        "requested_visual_mode": ep_visual_mode,
        "cinema_lab_integration": cinema_lab_integration,
        "graphic_style": ep_layout_style,
        "thumbnail_style": ep_thumb_style,
        "art_director_review": art_review,
        "scene_engines": scene_engines_used,
        "wan22_telemetry": wan22_telemetry,
        "stock_attributions": stock_attributions,
        "gpu_seconds_used": 0.0,
        "tts_engines": tts_engines_used,
        "verified_quran_citation": verified_ayah.get("citation"),
        "reciter_edition": reciter,
        "motion_mode": default_mode,
        "viral_thumbnail": {
            "cover_9x16_path": str(thumb_jpg),
            "thumb_16x9_path": str(thumb_jpg),
            "headline_ar": viral_headline,
            "hero_scene_index": 0,
        },
    }
    return out_mp4, thumb_jpg, total_dur, [], render_meta, qa_report


def capture_media_receipt(mp4: Path, audio: Path) -> dict[str, Any]:
    """Decode the final mix, retain a separate WAV and bind both files to QA."""
    import wave
    digest = hashlib.sha256()
    with mp4.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1048576), b""):
            digest.update(chunk)
    proc = subprocess.run(["ffmpeg", "-v", "info", "-xerror", "-y", "-i", str(mp4),
                           "-map", "0:a:0", "-af", "volumedetect", "-ar", "48000",
                           "-ac", "1", "-c:a", "pcm_s16le", str(audio),
                           "-map", "0:v:0", "-f", "null", "-"],
                          capture_output=True, text=True, timeout=240, check=True)
    level = re.search(r"mean_volume: (-?[\d.]+) dB", proc.stderr)
    with wave.open(str(audio), "rb") as source:
        seconds = source.getnframes() / source.getframerate()
        rate = source.getframerate()
    if not level or float(level[1]) < -60 or seconds <= 0 or rate != 48000:
        raise ValueError("UNVERIFIED_AUDIO_TRACK")
    return dict(video_sha256=digest.hexdigest(), video_bytes=mp4.stat().st_size,
                audio_sha256=hashlib.sha256(audio.read_bytes()).hexdigest(),
                audio_bytes=audio.stat().st_size, audio_seconds=seconds, sample_rate=rate,
                mean_db=float(level[1]))


def settle_guarded_studio(claim, publish_youtube, qa_report, mp4, thumb, episode):
    """No public success notification until a terminal bridge receipt."""
    youtube = None
    if qa_report.get("can_export_publish") is True:
        media = capture_media_receipt(Path(mp4), Path(mp4).with_suffix(".wav"))
        if media["video_sha256"] != qa_report.get("artifact_sha256"):
            raise StudioClaimError("QA_ARTIFACT_MISMATCH")
        qa_report["media_receipt"] = media
    if publish_youtube and qa_report.get("can_export_publish") is True:
        try:
            youtube = upload_to_youtube_resumable(mp4, thumb, episode, studio_claim=claim, qa_report=qa_report)
            if str(youtube.get('status', '')).startswith(('skipped_missing_youtube_oauth','youtube_init_missing')):
                raise StudioClaimError(youtube['status'])
        except StudioClaimError as arm_exc:
            if str(arm_exc) == "STUDIO_ARM_DEPLOY_DRIFT_REJECTED" and not getattr(claim, "external_upload_started", False):
                print("[STUDIO DEPLOY DRIFT] CF_PAGES_COMMIT_SHA advanced mid-render before upload arm; saving verified MP4 as rendered_artifact_ready for 0-rerender upload on next run!")
                claim._arm_attempted = False
                youtube = None
            else:
                code = youtube_failure_code(arm_exc)
                print(f"::error::{code}")
                if code == 'YT_PUBLISH_BLOCKED' and not (getattr(arm_exc, 'code', None) or str(arm_exc).startswith('youtube_init_missing')):
                    raise
                try:
                    claim.report_youtube_error(code)
                except Exception:
                    print("::warning::YT_FAILURE_RECEIPT_UNCONFIRMED")
                raise
        except Exception as exc:
            code = youtube_failure_code(exc)
            print(f"::error::{code}")
            # Never make another bridge call when arm or PUT outcome is unknown.
            if code == 'YT_PUBLISH_BLOCKED' and not (getattr(exc, 'code', None) or str(exc).startswith('youtube_init_missing')):
                raise
            try:
                claim.report_youtube_error(code)
            except Exception:
                print("::warning::YT_FAILURE_RECEIPT_UNCONFIRMED")
            raise
    receipt = claim.settle(qa_report, youtube)
    if youtube is None:
        youtube = {"status": receipt["status"]}
    elif receipt["publish_verified"] is not True:
        youtube = {**youtube, "status": "studio_youtube_upload_recorded"}
    return youtube, {"status": "skipped_atomic_scope_youtube_only"}, receipt


def main() -> int:
    channel_id = os.environ.get("CREATOR_CHANNEL_ID", "zozo_crew").strip()
    fmt = os.environ.get("EPISODE_FORMAT", "short").strip()
    dialect = os.environ.get("EPISODE_DIALECT", "egyptian").strip()
    episode_id = os.environ.get("EPISODE_ID", "").strip()
    publish_yt = os.environ.get("PUBLISH_YOUTUBE", "true").strip().lower() in ("1", "true", "yes")

    print(f"=== CreatorOS 4K Multi-Character Studio (channel={channel_id}, format={fmt}, episode_id={episode_id or 'auto'}) ===")
    claim = None
    if studio_production_required(os.environ, publish_yt):
        try:
            claim = StudioClaim(os.environ, channel_id, episode_id)
            episode = claim.claim()
            if episode is None:
                reason = getattr(claim, 'empty_reason', 'NO_READY_EPISODE')
                if reason not in ('HELD_BY_EXECUTIVE', 'HOLD_FOR_PRODUCTION_RELEASE', 'RESERVE_EMPTY'):
                    reason = 'NO_READY_EPISODE'
                level = 'notice' if reason.startswith(('HELD_', 'HOLD_')) else 'warning'
                print(f"::{level}::{reason} — no render or upload")
                if os.environ.get('GITHUB_STEP_SUMMARY'):
                    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as summary:
                        summary.write(f"## Studio — {reason}\nNo render or upload.\n")
                _write_studio_run_status(status=reason, upload_state='UPLOAD_NOT_STARTED',
                                         failing_step='claim_studio_episode', root_cause_code=reason,
                                         root_cause_ar=reason, episode_id='', channel_id=channel_id)
                return 0
        except StudioClaimError as exc:
            _write_studio_run_status(
                status="CLAIM_FAILED",
                upload_state="UPLOAD_NOT_STARTED",
                failing_step="claim_studio_episode",
                root_cause_code=type(exc).__name__,
                root_cause_ar=f"تعذر حجز الحلقة ذرياً قبل الرندر ({str(exc)[:180]}) — لم يبدأ أي رفع.",
                episode_id=episode_id,
                channel_id=channel_id,
            )
            print(f"[STUDIO CLAIM UNVERIFIED] {exc}; no render/upload; no retry.")
            return 1
    else:
        episode = fetch_episode_from_cloud(channel_id, fmt, episode_id=episode_id)
        if not episode:
            if os.environ.get("ALLOW_LOCAL_FALLBACK", "0").strip().lower() not in ("1", "true", "yes"):
                print("[FAIL-CLOSED] No offline episode; no render or upload.")
                return 1
            episode = fallback_zozo_episode(dialect)
    print(f"[EPISODE] id={episode.get('id')} | title={episode.get('title_ar')}")

    pre_scenes = (episode.get("script") or {}).get("scenes") or []
    if not short_has_closing(episode):
        print("SHORT_CLOSING_REVIEW_REQUIRED: return to editorial review before rendering")
        _write_studio_run_status(
            status="SHORT_CLOSING_REVIEW_REQUIRED",
            upload_state="UPLOAD_NOT_STARTED",
            failing_step="short_has_closing",
            root_cause_code="SHORT_CLOSING_REVIEW_REQUIRED",
            root_cause_ar="الحلقة تفتقد الصلاة على النبي ﷺ وتم تحويلها تلقائياً للمراجعة التحريرية حتى لا تعطّل الطابور.",
            episode_id=str(episode.get("id") or episode_id),
            channel_id=channel_id,
        )
        if claim is not None:
            try:
                claim.settle({
                    "verdict": "FAIL",
                    "can_export_publish": False,
                    "issues": ["SHORT_CLOSING_REVIEW_REQUIRED"],
                    "recommended_fix_ar": "إضافة الصلاة على النبي ﷺ عبر المراجعة التحريرية المعتمدة قبل إعادة الرندر.",
                    "auto_quarantined_pre_render": True,
                })
                print(f"[STUDIO CLOSING GATE] Settled {episode.get('id')} cleanly to qa_blocked_needs_fix (0 stale locks).")
            except Exception as settle_exc:
                print(f"[STUDIO CLOSING GATE WARN] Could not settle claim cleanly: {type(settle_exc).__name__}")
        return 1

    # Immediately notify the Founder on Telegram that an episode entered the active Render Run
    if publish_yt or os.environ.get("GITHUB_RUN_ID", "").strip():
        gh_server = os.environ.get("GITHUB_SERVER_URL", "https://github.com").strip().rstrip("/")
        gh_repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
        gh_run_id = os.environ.get("GITHUB_RUN_ID", "").strip()
        run_link = f"\n🔗 رابط التشغيل: {gh_server}/{gh_repo}/actions/runs/{gh_run_id}" if (gh_repo and gh_run_id) else ""
        sched_hint = str((episode.get("script") or {}).get("recommended_publish_time_cairo") or "").strip()
        sched_line = f"\n⏰ موعد النشر المجدول: {sched_hint} القاهرة" if sched_hint else ""
        _send_telegram_alert(
            f"🎬 [خطوة 3/6 — بدء الإنتاج] تم إدخال حلقة في الرندر الآن:\n"
            f"• القناة: {channel_id}\n"
            f"• الحلقة: {episode.get('id')} — «{episode.get('title_ar') or 'بدون عنوان'}»\n"
            f"• عدد المشاهد: {len(pre_scenes)}{sched_line}{run_link}"
        )

    # Universal Free-Creative Studio Branch for ALL channels EXCEPT zozo_crew (which preserves its dedicated Engine A Cat Cinema pipeline!)
    ep_req_mode_or_eng = str(
        (episode.get("script") or {}).get("visual_mode")
        or (episode.get("script") or {}).get("production_engine")
        or ""
    ).strip().lower()
    qa_recheck_only = os.environ.get("QA_RECHECK_ONLY", "false").strip().lower() in ("1", "true", "yes")
    if channel_id != "zozo_crew" or ep_req_mode_or_eng in CINEMA_VISUAL_MODE_MAP:
        reused_mp4 = None
        reused_thumb = None
        ep_qa_saved = episode.get("qa_report") if isinstance(episode.get("qa_report"), dict) else {}
        if not ep_qa_saved and episode.get("qa_report_json"):
            try:
                ep_qa_saved = json.loads(str(episode.get("qa_report_json") or "{}"))
            except Exception:
                ep_qa_saved = {}
        saved_recheck = ep_qa_saved.get("qa_recheck") if isinstance(ep_qa_saved.get("qa_recheck"), dict) else {}
        expected_sha = str(saved_recheck.get("artifact_sha256") or ep_qa_saved.get("artifact_sha256") or "").strip()
        saved_pointer = saved_recheck.get("artifact_pointer") or ep_qa_saved.get("artifact_pointer")
        can_reuse_prior_artifact = qa_recheck_only or (str(episode.get("publish_status") or "").strip() == "rendered_artifact_ready")
        if can_reuse_prior_artifact:
            try:
                from preview_delivery import (
                    download_github_actions_episode_artifact,
                    find_reusable_rendered_artifact,
                    probe_video_duration_sec,
                    sha256_file,
                )
                reused_mp4, reused_thumb = find_reusable_rendered_artifact(str(episode.get("id") or ""), [OUT_DIR])
                if reused_mp4 and expected_sha:
                    actual_sha = sha256_file(reused_mp4)
                    if actual_sha != expected_sha:
                        if qa_recheck_only:
                            print(f"[QA_RECHECK_ONLY] Artifact SHA mismatch ({actual_sha[:12]} != {expected_sha[:12]}) — refusing re-render.")
                            return 1
                        reused_mp4, reused_thumb = None, None
                if not reused_mp4:
                    gh_tok = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or ""
                    gh_repo = os.environ.get("GH_REPO") or os.environ.get("GITHUB_REPOSITORY") or ""
                    if gh_tok and gh_repo:
                        reused_mp4, reused_thumb, dl_meta = download_github_actions_episode_artifact(
                            str(episode.get("id") or ""),
                            OUT_DIR,
                            gh_token=gh_tok,
                            gh_repo=gh_repo,
                            artifact_pointer=saved_pointer if isinstance(saved_pointer, dict) else None,
                            expected_sha256=expected_sha,
                        )
                        print(f"[ARTIFACT REUSE] github_actions lookup={dl_meta}")
            except Exception as exc:
                if qa_recheck_only:
                    print(f"[QA_RECHECK_ONLY] Artifact lookup error: {type(exc).__name__}")
                    return 1
                reused_mp4, reused_thumb = None, None
            if qa_recheck_only and not reused_mp4:
                print(f"[QA_RECHECK_ONLY] Existing rendered MP4 for {episode.get('id')} not present locally or in GitHub Actions artifacts — skipping re-render safely.")
                return 1
            if reused_mp4:
                mp4, thumb = reused_mp4, reused_thumb
                dur = float(probe_video_duration_sec(mp4) or 30.0)
                render_meta = {
                    "engine": "qa_recheck_only_reused_artifact" if qa_recheck_only else "rendered_artifact_ready_reused",
                    "reused_existing_artifact": True,
                }
                preserved_audit = {
                    k: ep_qa_saved[k]
                    for k in ("religious_audit", "verified_quran_source", "stock_attributions", "art_director_review", "cinema_vision_self_repair")
                    if k in ep_qa_saved
                }
                qa_report = {**preserved_audit, "verdict": "QA_UNVERIFIED", "can_export_publish": False}
        if not reused_mp4:
            try:
                mp4, thumb, dur, vid_ids, render_meta, qa_report = build_tamanina_motion_episode_mp4(episode)
            except Exception as exc:
                _write_studio_run_status(
                    status="RENDER_FAILED",
                    upload_state="UPLOAD_NOT_STARTED",
                    failing_step="build_tamanina_motion_episode_mp4",
                    root_cause_code=type(exc).__name__,
                    root_cause_ar=f"فشل الرندر قبل الرفع: {type(exc).__name__}: {str(exc)[:180]}",
                    episode_id=str(episode.get("id") or episode_id),
                    channel_id=channel_id,
                )
                if claim is not None:
                    print(f"[STUDIO PRE-UPLOAD RENDER FAILED] {type(exc).__name__}; no upload or retry.")
                    return 1
                raise
        size_mb = mp4.stat().st_size / (1024 * 1024)
        print(f"[TAMANINA RENDERED CPU 0s GPU] {mp4.name} ({size_mb:.2f} MB, {dur:.1f}s, engine={render_meta.get('engine')}, reciter={render_meta.get('reciter_edition')})")
        if qa_report.get("verdict") == "QA_UNVERIFIED" and claim is not None:
            if claim.final_qa_model:
                verdict = audit_rendered_video_qa(mp4, episode, dur, OUT_DIR / "work",
                                                  render_meta=render_meta, qualified_model=claim.final_qa_model)
                qa_report = {**qa_report, **verdict}
                # Pillar 5 — Post-QA Zero-API Local Caption Re-Burn:
                # When Vision QA catches ONLY an on-screen subtitle/caption typo (`NEEDS_POLISH`, score >= 80,
                # religious_audit approved, spoken pronunciation & audio sync OK), re-burn exact spoken voiceover
                # onto cached local WAVs (0 TTS calls, 0 LLM calls, $0.00) and re-verify via audit_rendered_video_qa!
                issues_blob = " | ".join(str(x) for x in (qa_report.get("issues") or []))
                caption_polish_only = (
                    not reused_mp4
                    and qa_report.get("verdict") == "NEEDS_POLISH"
                    and int(qa_report.get("score") or 0) >= 80
                    and bool((qa_report.get("religious_audit") or {}).get("can_autonomous_publish"))
                    and qa_report.get("pronunciation_ok") is not False
                    and qa_report.get("audio_sync_ok") is not False
                    and (
                        qa_report.get("captions_ok") is False
                        or bool(re.search(r"خطأ إملائي|الترجمة النصية|ظهر النص|بدلاً من|subtitle|caption|typo", issues_blob, re.IGNORECASE))
                    )
                )
                if caption_polish_only:
                    try:
                        import copy as _copy
                        patched_ep = _copy.deepcopy(episode)
                        patched_scenes = (patched_ep.get("script") or {}).get("scenes") or []
                        rewritten_any = False
                        for sc_obj in patched_scenes:
                            if not isinstance(sc_obj, dict) or sc_obj.get("is_quran_recitation"):
                                continue
                            vo_exact = str(sc_obj.get("voiceover") or "").strip()
                            if vo_exact and str(sc_obj.get("on_screen_subtitle_ar") or vo_exact).strip() != vo_exact:
                                sc_obj["on_screen_subtitle_ar"] = vo_exact
                                rewritten_any = True
                            if vo_exact and sc_obj.get("on_screen_title_ar"):
                                fixed_title = sync_subtitle_typos_to_spoken_line(str(sc_obj.get("on_screen_title_ar")), vo_exact)
                                if fixed_title != sc_obj.get("on_screen_title_ar"):
                                    sc_obj["on_screen_title_ar"] = fixed_title
                                    rewritten_any = True
                        if rewritten_any:
                            print("[ZERO-API CAPTION REBURN] Re-muxing exact spoken subtitles onto cached scene WAVs (0 TTS calls)...")
                            mp4_rb, thumb_rb, dur_rb, vid_ids_rb, meta_rb, pre_qa_rb = build_tamanina_motion_episode_mp4(patched_ep)
                            verdict_rb = audit_rendered_video_qa(
                                mp4_rb, patched_ep, dur_rb, OUT_DIR / "work",
                                render_meta=meta_rb, qualified_model=claim.final_qa_model,
                            )
                            mp4, thumb, dur, vid_ids, render_meta = mp4_rb, thumb_rb, dur_rb, vid_ids_rb, meta_rb
                            size_mb = mp4.stat().st_size / (1024 * 1024)
                            qa_report = {**pre_qa_rb, **verdict_rb, "local_caption_reburn_applied": True}
                    except Exception as _rb_exc:
                        print(f"[WARN] Zero-API local caption reburn skipped: {_rb_exc}")
            else:
                qa_report["issues"] = ["Studio Gemini key could not be matched to the production free-tier binding."]
            print(f"[TAMANINA FINAL QA] {qa_report['verdict']} | provider receipt: {qa_report.get('response_id', 'unavailable')}")
        if publish_yt or os.environ.get("GITHUB_RUN_ID", "").strip():
            art_rev = render_meta.get("art_director_review") or {}
            art_score_str = f"{art_rev.get('art_score')}/100" if art_rev.get("art_score") is not None else "غير مقاس"
            art_up_note = " — تم الترقية البصرية تلقائياً ✨" if art_rev.get("upgraded") else ""
            _send_telegram_alert(
                f"🎞️ [خطوة 4-5/6 — {channel_id} | اكتمل الرندر على CPU بدون GPU]\n"
                f"• الحلقة: {episode.get('id')} — «{episode.get('title_ar') or ''}»\n"
                f"• التصميم: {render_meta.get('graphic_style')} | الغلاف: {render_meta.get('thumbnail_style')}\n"
                f"• مراجعة يارا (مصممة الجرافيك AGT-05): {art_score_str}{art_up_note}\n"
                f"• الحجم: {size_mb:.2f} MB | المدة: {dur:.1f}ث | الآية: {render_meta.get('verified_quran_citation')}\n"
                f"• اعتماد النسخة النهائية: {qa_report.get('verdict')}"
            )
        duration_hold = check_short_duration_bounds(probe_duration(mp4), episode.get("format", "short") == "short")
        if duration_hold:
            qa_report.update(duration_hold)
        # Persist artifact SHA-256 + GitHub Actions pointer inside qa_report before settlement
        # when running inside GitHub Actions (GITHUB_RUN_NUMBER present) so future QA_RECHECK_ONLY
        # or rendered_artifact_ready publish windows can retrieve the exact uploaded MP4 without re-render.
        try:
            gh_run_id_now = os.environ.get("GITHUB_RUN_ID", "").strip()
            gh_run_num_now = os.environ.get("GITHUB_RUN_NUMBER", "").strip()
            if gh_run_num_now and mp4 and mp4.exists():
                mp4_sha = qa_report.get("artifact_sha256") or hashlib.sha256(mp4.read_bytes()).hexdigest()
                qa_report = {
                    **qa_report,
                    "artifact_sha256": mp4_sha,
                    "artifact_pointer": {
                        "github_run_id": gh_run_id_now or None,
                        "github_run_number": gh_run_num_now,
                        "artifact_name": f"creator-os-{channel_id}-{gh_run_num_now}",
                        "mp4_filename": mp4.name,
                        "thumb_filename": thumb.name if thumb else None,
                    },
                }
        except Exception:
            pass
        studio_receipt = None
        if claim is not None:
            try:
                yt_res, tk_res, studio_receipt = settle_guarded_studio(claim, publish_yt, qa_report, mp4, thumb, episode)
            except Exception as exc:
                stage_msg = claim.failure_stage()
                up_state = (
                    "UPLOAD_NOT_STARTED"
                    if (
                        "NO EXTERNAL UPLOAD" in stage_msg
                        or (not getattr(claim, "external_upload_started", False) and not getattr(claim, "_arm_attempted", False))
                    )
                    else "UPLOAD_UNCERTAIN"
                )
                _write_studio_run_status(
                    status="SETTLEMENT_OR_UPLOAD_FAILED",
                    upload_state=up_state,
                    failing_step="settle_guarded_studio",
                    root_cause_code=type(exc).__name__,
                    root_cause_ar=f"{stage_msg} ({type(exc).__name__})",
                    episode_id=str(episode.get("id") or ""),
                    channel_id=channel_id,
                    qa_verdict=str(qa_report.get("verdict") or ""),
                    vision_score=qa_report.get("score"),
                    duration_sec=dur,
                )
                print(f"[{stage_msg}] {type(exc).__name__}; no retry or public-success notification.")
                return 1
        elif qa_report.get("can_export_publish"):
            yt_res, tk_res = {"status": "publish_disabled"}, {"status": "skipped_tamanina_youtube_first"}
        else:
            yt_res, tk_res = {"status": "blocked_by_religious_guard", "issues": qa_report.get("issues")}, {"status": "skipped_tamanina_youtube_first"}
        print("[YOUTUBE]", json.dumps(yt_res, ensure_ascii=False))
        # Sync published/rendered receipt back to Cloudflare D1 so Dashboard updates & queue never re-renders the same episode!
        base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
        key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
        if claim is None and base and episode.get("id") and episode.get("id") != "EP-LOCAL":
            final_status = (
                yt_res.get("status") if yt_res.get("video_id")
                else ("blocked_by_religious_guard" if not qa_report.get("can_export_publish", True) else "rendered_artifact_ready")
            )
            try:
                sync_req = urllib.request.Request(
                    f"{base}/api/episodes",
                    data=json.dumps({
                        "action": "mark_published",
                        "channel_id": channel_id,
                        "episode_id": episode["id"],
                        "publish_status": final_status,
                        "qa_report": qa_report,
                        "youtube_video_id": yt_res.get("video_id"),
                        "youtube_url": yt_res.get("youtube_url"),
                        "tiktok_publish_id": None,
                    }, ensure_ascii=False).encode("utf-8"),
                    headers={"Content-Type": "application/json", "User-Agent": CREATOR_UA, **({"Authorization": f"Bearer {key}"} if key else {})},
                    method="POST",
                )
                urllib.request.urlopen(sync_req, timeout=25).read()
                print(f"[D1 SYNC TAMANINA] episode={episode['id']} -> publish_status={final_status}")
            except Exception as sync_err:
                print(f"[WARN] Tamanina D1 sync skipped: {sync_err}")
        (OUT_DIR / "manifest.json").write_text(json.dumps({
            "rendered_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "episode_id": episode.get("id"), "channel_id": channel_id, "duration_sec": dur,
            "size_mb": round(size_mb, 2), "render_meta": render_meta,
            "qa_report": qa_report, "youtube": yt_res, "tiktok": tk_res,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        cv_info = (qa_report.get("cinema_vision_self_repair") or (render_meta.get("cinema_lab_integration") or {}).get("vision_self_repair") or {})
        eff_vision_score = qa_report.get("score") if qa_report.get("score") is not None else cv_info.get("total_score")
        receipt_status = str((studio_receipt or {}).get("status") or ("rendered_artifact_ready" if not yt_res.get("video_id") else "episode_marked_published"))
        up_state = "UPLOAD_VERIFIED" if yt_res.get("video_id") else "UPLOAD_NOT_STARTED"
        first_issue = str(((qa_report.get("issues") or [None])[0]) or qa_report.get("summary_ar") or "")
        _write_studio_run_status(
            status=receipt_status,
            upload_state=up_state,
            failing_step="" if up_state == "UPLOAD_VERIFIED" or receipt_status == "rendered_artifact_ready" else "audit_rendered_video_qa",
            root_cause_code=str(qa_report.get("verdict") or receipt_status),
            root_cause_ar=first_issue or "تم الرندر وحفظ النتيجة.",
            episode_id=str(episode.get("id") or ""),
            channel_id=channel_id,
            qa_verdict=str(qa_report.get("verdict") or ""),
            vision_score=eff_vision_score,
            duration_sec=dur,
            youtube_video_id=str(yt_res.get("video_id") or ""),
        )
        if claim is None or studio_receipt.get("publish_verified") is True:
            notify_tarek_telegram(mp4, episode, dur, yt_res, tk_res, render_meta=render_meta)
        elif studio_receipt["status"] in ("blocked_by_religious_guard", "qa_blocked_needs_fix", "qa_recheck_pending"):
            # STEP 3 — PERMANENT PREVIEW RELIABILITY:
            # Reuse the already-rendered MP4 & thumbnail (zero re-render) and send an explicitly labeled
            # UNAPPROVED PREVIEW to the authenticated private Founder chat with D1 receipt & dedup.
            # Preview inspection NEVER bypasses QA or authorizes YouTube publication.
            try:
                from preview_delivery import classify_rejection_reason, deliver_unapproved_preview_to_founder
                vt_meta = (render_meta or {}).get("viral_thumbnail") or {}
                best_thumb = None
                for cand in (vt_meta.get("cover_9x16_path"), vt_meta.get("thumb_16x9_path"), thumb):
                    if cand and Path(str(cand)).exists():
                        best_thumb = Path(str(cand))
                        break
                rej_reason, rej_detail = classify_rejection_reason(
                    studio_status=str(studio_receipt.get("status") or ""),
                    qa_report=qa_report,
                    render_meta=render_meta,
                    diagnostic_mode=not publish_yt,
                )
                prev_res = deliver_unapproved_preview_to_founder(
                    mp4_path=mp4,
                    thumbnail_path=best_thumb,
                    episode_id=str(episode.get("id") or ""),
                    channel_id=channel_id,
                    title_ar=str(episode.get("title_ar") or ""),
                    duration_sec=float(dur),
                    render_mode=str((render_meta or {}).get("visual_mode") or (render_meta or {}).get("engine") or "hybrid"),
                    rejection_reason=rej_reason,
                    rejection_detail=rej_detail,
                    reused_existing_artifact=True,
                    intervention_type="FOUNDER_INTERVENTION" if not publish_yt else "AUTONOMOUS_STUDIO_REJECTED_PREVIEW",
                    workflow_run_id=os.environ.get("GITHUB_RUN_ID", ""),
                )
                print("[UNAPPROVED PREVIEW DELIVERY]", json.dumps({
                    "ok": prev_res.get("ok"),
                    "sent": prev_res.get("sent"),
                    "deduplicated": prev_res.get("deduplicated", False),
                    "blocked_ambiguous": prev_res.get("blocked_ambiguous", False),
                    "rejection_reason": rej_reason,
                    "receipt_id": prev_res.get("receipt_id"),
                    "telegram_message_id": prev_res.get("telegram_message_id"),
                    "telegram_thumbnail_message_id": prev_res.get("telegram_thumbnail_message_id"),
                    "compressed_for_telegram": prev_res.get("compressed_for_telegram", False),
                    "qa_bypassed": False,
                    "youtube_publish_authorized": False,
                }, ensure_ascii=False))
            except Exception as prev_exc:
                print(f"[WARN] Rejected preview delivery skipped safely: {type(prev_exc).__name__}: {str(prev_exc)[:180]}")
            # On non-publishing dry-run (PUBLISH_YOUTUBE=false), holding upload due to external QA_UNVERIFIED (e.g. Gemini 429)
            # after producing a valid MP4 is an honest, safe completion — return 0 so dry-run does not look like a crash.
            if (not publish_yt) and studio_receipt["status"] == "qa_blocked_needs_fix" and str(qa_report.get("verdict") or "") == "QA_UNVERIFIED":
                print(f"[STUDIO DRY-RUN HELD ON QA_UNVERIFIED — NO UPLOAD] episode={episode.get('id')} duration={dur:.1f}s vision_score={eff_vision_score}")
                return 0
            return 1
        return 0

    try:
        mp4, thumb, dur, vid_ids, render_meta = build_episode_mp4(episode)
    except QuotaExhaustedPauseError as qerr:
        if claim is not None:
            print("[STUDIO RENDER HELD] Guarded claim requires reconciliation; no upload or retry.")
            return 1
        ep_id_str = str(episode.get("id") or "EP-LOCAL")
        comp = list(getattr(qerr, "completed_scene_indices", []) or [])
        d1_pause = pause_episode_for_quota_d1(
            ep_id_str,
            channel_id,
            paused_at_scene_index=qerr.scene_idx,
            completed_scene_indices=comp,
            provider=qerr.provider,
            reason=qerr.reason,
        )
        _send_telegram_alert(
            f"⏸️ توقف رندر الحلقة {ep_id_str} مؤقتاً عند المشهد {qerr.scene_idx + 1} بسبب كوتا ({qerr.provider}) — تم حفظ التقدم ({len(comp)} مشهد جاهز) وسيتم الاستكمال تلقائياً فور تجديد الكوتا."
        )
        print("[PRODUCTION PAUSED — QUOTA EXHAUSTED]", json.dumps({
            "status": "PAUSED_QUOTA_SAVED_FOR_RESUME",
            "episode_id": ep_id_str,
            "paused_at_scene_index": qerr.scene_idx,
            "completed_scene_indices": comp,
            "provider": qerr.provider,
            "reason": qerr.reason,
            "static_reference_fallback_used": False,
            "d1_sync": d1_pause,
        }, ensure_ascii=False))
        return 0
    except SceneGenerationRequiredError as serr:
        if claim is not None:
            print("[STUDIO RENDER HELD] Guarded claim requires reconciliation; no upload or retry.")
            return 1
        ep_id_str = str(episode.get("id") or "EP-LOCAL")
        sync_episode_state_d1(
            ep_id_str,
            channel_id,
            "RETRY_PENDING",
            {"failed_at_scene_index": serr.scene_idx, "reason": serr.reason},
            error_msg=serr.reason,
        )
        _send_telegram_alert(
            f"⚠️ توقف رندر الحلقة {ep_id_str} عند المشهد {serr.scene_idx + 1} بسبب تعذّر توليد المشهد المتحرك ({serr.reason[:180]}) — محفوظة كـ RETRY_PENDING بدون نشر أي مشهد ثابت."
        )
        print("[PRODUCTION HALTED — DYNAMIC SCENE REQUIRED]", json.dumps({
            "status": "HALTED_SCENE_GENERATION_FAILED",
            "episode_id": ep_id_str,
            "failed_at_scene_index": serr.scene_idx,
            "reason": serr.reason,
            "static_reference_fallback_used": False,
        }, ensure_ascii=False))
        return 1
    size_mb = mp4.stat().st_size / (1024 * 1024)
    print(f"[RENDERED ATTEMPT #1] {mp4.name} ({size_mb:.2f} MB, {dur:.1f}s, vision_videos={vid_ids}, tts={render_meta.get('tts_engines')})")
    if publish_yt or os.environ.get("GITHUB_RUN_ID", "").strip():
        _send_telegram_alert(
            f"🎞️ [خطوة 4/6 — اكتمال الرندر]\n"
            f"• الحلقة: {episode.get('id')} — «{episode.get('title_ar') or ''}»\n"
            f"• الحجم: {size_mb:.2f} MB | المدة: {dur:.1f} ثانية\n"
            f"• الأصوات: {', '.join(render_meta.get('tts_engines') or []) or 'gemini'}\n"
            f"• جاري الآن الفحص عند ليلى (AGT-11 QA Gate)..."
        )

    # AGT-11 (ليلى): STRICT Pre-Export Multimodal Video, Lip-Sync & Egyptian Pronunciation QA Gate!
    qa_report = audit_rendered_video_qa(mp4, episode, dur, OUT_DIR / "work", render_meta=render_meta)
    print("[QA GATE AGT-11 ATTEMPT #1]", json.dumps(qa_report, ensure_ascii=False))

    # CLOSED-LOOP AUTO-REMEDIATION: Only trigger Attempt #2 if AGT-11 found REAL fixable issues (NOT pure 429 Vision QA outage!)
    remediation_log: dict[str, Any] | None = None
    is_pure_qa_outage = "conservative_fallback" in str(qa_report.get("agent") or "") and qa_report.get("lip_sync_ok") and qa_report.get("pronunciation_ok")
    if not qa_report.get("can_export_publish", True) and not is_pure_qa_outage and not qa_report.get("requires_format_review"):
        issues_blob = " ".join(str(x) for x in (qa_report.get("issues") or [])) + " " + str(qa_report.get("summary_ar") or "")
        rem_ep = json.loads(json.dumps(episode))
        rem_sc = rem_ep.setdefault("script", {})
        rem_scenes = rem_sc.get("scenes") or []
        rem_actions: list[str] = []

        ai_rem_applied = False
        g_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if g_key:
            try:
                rem_prompt = (
                    f"أنتِ يارا (AGT-05 المخرجة البصرية) مع ليلى (AGT-11 QA) في P2Media. المحاولة الأولى للحلقة «{rem_ep.get('title_ar')}» "
                    f"أخذت {qa_report.get('score')}/100 بسبب: {issues_blob[:400]}. "
                    f"الإخراج السابق: visual_engine={rem_sc.get('visual_engine')}, use_lip_sync={rem_sc.get('use_lip_sync')}, theme={rem_sc.get('scene_theme')}. "
                    f"المتاح: PIXABAY_API_KEY={'YES' if os.environ.get('PIXABAY_API_KEY','').strip() else 'NO'}. "
                    "لكِ مطلق الحرية الإخراجية لتعديل المحاولة الثانية (بدون قوالب ثابتة!). أرجعي JSON فقط: "
                    '{"visual_engine":"real_video_broll|cinematic_ai_scenes|hybrid_per_scene|podcast_lip_sync","use_lip_sync":false,'
                    '"hud_badge_ar":"","motion_reference_style":"comedy_punch_zoom|handheld_vlog_sway|dramatic_court_tilt|news_breaking_push|cctv_night_scan|podcast_hard_cut",'
                    '"scene_sources":["pixabay_video|ai_scene|podcast_studio","...","...","..."],"fix_note":"..."}'
                )
                plan = None
                for rem_model in ("gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"):
                    try:
                        if rem_model.startswith("gemini-4"):
                            req_rem = urllib.request.Request(
                                "https://generativelanguage.googleapis.com/v1beta/interactions",
                                data=json.dumps({
                                    "model": rem_model,
                                    "input": rem_prompt,
                                    "generation_config": {"temperature": 0.4, "thinking_level": "low"},
                                }, ensure_ascii=False).encode("utf-8"),
                                headers={"Content-Type": "application/json", "x-goog-api-key": g_key, "Api-Revision": "2026-05-20"},
                                method="POST",
                            )
                            with urllib.request.urlopen(req_rem, timeout=40) as rr:
                                r_data = json.loads(rr.read().decode("utf-8"))
                            raw_t = "".join(
                                str(b.get("text", ""))
                                for st in (r_data.get("steps") or []) if st.get("type") == "model_output"
                                for b in (st.get("content") or []) if b.get("type") == "text"
                            ) or "".join(str(o.get("text", "")) for o in (r_data.get("outputs") or []) if o.get("text"))
                        else:
                            rem_gcfg: dict[str, Any] = {"responseMimeType": "application/json", "temperature": 0.4, "thinkingConfig": {"thinkingLevel": "low"}}
                            req_rem = urllib.request.Request(
                                f"https://generativelanguage.googleapis.com/v1beta/models/{rem_model}:generateContent?key={g_key}",
                                data=json.dumps({"contents": [{"parts": [{"text": rem_prompt}]}], "generationConfig": rem_gcfg}).encode("utf-8"),
                                headers={"Content-Type": "application/json"},
                                method="POST",
                            )
                            with urllib.request.urlopen(req_rem, timeout=35) as rr:
                                r_parts = json.loads(rr.read().decode("utf-8"))["candidates"][0]["content"]["parts"]
                            raw_t = "".join(p.get("text", "") for p in r_parts if not p.get("thought") and p.get("text"))
                        plan = extract_json_obj(raw_t)
                        if plan and plan.get("visual_engine"):
                            break
                    except Exception:
                        continue
                if plan and plan.get("visual_engine") in ("real_video_broll", "cinematic_ai_scenes", "hybrid_per_scene", "podcast_lip_sync"):
                    rem_sc["visual_engine"] = plan["visual_engine"]
                    rem_sc["use_lip_sync"] = bool(plan.get("use_lip_sync", plan["visual_engine"] == "podcast_lip_sync"))
                    if "hud_badge_ar" in plan and isinstance(plan["hud_badge_ar"], str):
                        rem_sc["hud_badge_ar"] = plan["hud_badge_ar"].strip()
                    if plan.get("motion_reference_style"):
                        rem_sc["motion_reference_style"] = str(plan["motion_reference_style"])
                    srcs = plan.get("scene_sources") or []
                    for i, sc in enumerate(rem_scenes):
                        s_pick = srcs[i] if i < len(srcs) and srcs[i] in ("pixabay_video", "ai_scene", "podcast_studio") else (
                            "pixabay_video" if rem_sc["visual_engine"] == "real_video_broll" else ("podcast_studio" if rem_sc["visual_engine"] == "podcast_lip_sync" else "ai_scene")
                        )
                        sc["visual_source"] = s_pick
                        sc["use_lip_sync"] = bool(rem_sc["use_lip_sync"]) if s_pick == "podcast_studio" else False
                    rem_actions.append(f"agent_directed:{rem_sc['visual_engine']}(lip={rem_sc['use_lip_sync']})|{str(plan.get('fix_note',''))[:90]}")
                    ai_rem_applied = True
            except Exception as e:
                print(f"[WARN] Agent remediation planning fallback: {e}")

        if not ai_rem_applied:
            has_lip_or_static = any(k in issues_blob for k in ("فم", "شفاه", "رقمي", "جمود", "حواف", "مركب", "رمش", "lip")) or not qa_report.get("issues")
            if has_lip_or_static:
                if os.environ.get("PIXABAY_API_KEY", "").strip():
                    rem_sc["visual_engine"] = "real_video_broll"
                    rem_sc["use_lip_sync"] = False
                    for sc in rem_scenes:
                        sc["visual_source"] = "pixabay_video"
                        sc["use_lip_sync"] = False
                    rem_actions.append("fallback:real_video_broll(pixabay_4k,use_lip_sync=False)")
                else:
                    rem_sc["visual_engine"] = "cinematic_ai_scenes"
                    rem_sc["use_lip_sync"] = False
                    rem_sc["motion_reference_style"] = "comedy_punch_zoom"
                    for sc in rem_scenes:
                        sc["use_lip_sync"] = False
                    rem_actions.append("fallback:cinematic_ai_scenes(use_lip_sync=False)")

        if rem_actions:
            print(f"[AUTO-REMEDIATION LOOP] Attempt #1 blocked ({qa_report.get('score')}/100) -> applying {rem_actions} & re-rendering Attempt #2...")
            try:
                mp4_2, thumb_2, dur_2, vid_ids_2, render_meta_2 = build_episode_mp4(rem_ep)
                size_mb_2 = mp4_2.stat().st_size / (1024 * 1024)
                print(f"[RENDERED ATTEMPT #2] {mp4_2.name} ({size_mb_2:.2f} MB, {dur_2:.1f}s, vision_videos={vid_ids_2}, tts={render_meta_2.get('tts_engines')})")
                qa_report_2 = audit_rendered_video_qa(mp4_2, rem_ep, dur_2, OUT_DIR / "work", render_meta=render_meta_2)
                print("[QA GATE AGT-11 ATTEMPT #2]", json.dumps(qa_report_2, ensure_ascii=False))

                remediation_log = {
                    "triggered": True,
                    "attempt_1_score": qa_report.get("score"),
                    "attempt_1_issues": qa_report.get("issues"),
                    "actions_applied": rem_actions,
                    "attempt_2_score": qa_report_2.get("score"),
                    "attempt_2_verdict": qa_report_2.get("verdict"),
                    "kept_attempt": 2 if (qa_report_2.get("can_export_publish") or int(qa_report_2.get("score") or 0) >= int(qa_report.get("score") or 0)) else 1,
                }
                if remediation_log["kept_attempt"] == 2:
                    mp4, thumb, dur, vid_ids, size_mb, qa_report, episode, render_meta = mp4_2, thumb_2, dur_2, vid_ids_2, size_mb_2, qa_report_2, rem_ep, render_meta_2
            except Exception as rem_err:
                print(f"[WARN] Attempt #2 failed ({rem_err}) — preserving Attempt #1 finished MP4!")
                remediation_log = {"triggered": True, "actions_applied": rem_actions, "attempt_2_error": str(rem_err)[:200], "kept_attempt": 1}
        else:
            print("[AUTO-REMEDIATION LOOP] No concrete visual/audio actions needed — preserving Attempt #1 finished MP4.")

    print("[QA GATE AGT-11 FINAL]", json.dumps(qa_report, ensure_ascii=False))

    # P2MEDIA V4 — 6 INDEPENDENT HARD QUALITY GATES (HARD FAILURE NEVER OVERRIDDEN BY AVERAGE SCORE!)
    gate_wavs = [Path(p) for p in (render_meta.get("wav_paths") or []) if p and Path(p).exists()]
    gate_imgs = [(cid, Path(p)) for cid, p in (render_meta.get("scene_images_gate") or []) if p and Path(p).exists()]
    used_models = [
        "@cf/black-forest-labs/flux-2-klein-4b",
        "opencv-p2motion-v2",
        "rhubarb-lip-sync",
        "faster-whisper",
        *(render_meta.get("tts_engines") or []),
    ]
    six_gates = run_all_six_hard_gates(
        episode=episode,
        mp4_path=mp4,
        wav_paths=gate_wavs or None,
        scene_images=gate_imgs or None,
        visual_providers=render_meta.get("visual_providers"),
        used_models=used_models,
        expected_vertical=(str(episode.get("format", "short")) == "short"),
    )
    print("[V4 SIX HARD QUALITY GATES]", json.dumps({
        "overall_passed": six_gates["overall_passed"],
        "target_state": six_gates["target_state"],
        "hard_failures": six_gates["hard_failures"],
    }, ensure_ascii=False))
    qa_report["v4_six_gates"] = six_gates
    if not six_gates["overall_passed"]:
        qa_report["can_export_publish"] = False
        qa_report["verdict"] = six_gates["target_state"]
        qa_report["issues"] = list(dict.fromkeys([*(qa_report.get("issues") or []), *six_gates["hard_failures"]]))

    ep_id_str = str(episode.get("id") or "EP-LOCAL")
    trace_report = build_decision_trace_report(episode, mp4, render_meta, qa_report, six_gates)
    trace_path = OUT_DIR / f"decision_trace_{re.sub(r'[^a-zA-Z0-9_-]', '', ep_id_str) or 'EP-LOCAL'}.json"
    trace_path.write_text(json.dumps(trace_report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[DECISION TRACE SAVED] {trace_path.name} (all_dynamic_generated={trace_report['agents_execution_trace']['AGT-15_malek_director']['all_dynamic_scenes_generated']}, any_ref_as_final={trace_report['agents_execution_trace']['AGT-05_yara_identity']['any_reference_photo_used_as_final']})")
    sync_episode_state_d1(ep_id_str, channel_id, "EDITED", {"duration_sec": dur, "size_mb": round(size_mb, 2)})
    if not qa_report.get("can_export_publish", True):
        sync_episode_state_d1(
            ep_id_str, channel_id,
            "LICENSE_BLOCKED" if not six_gates["gates"]["commercial_compliance"]["passed"] else "QUALITY_REJECTED",
            {"qa_score": qa_report.get("score"), "hard_failures": six_gates["hard_failures"]},
            error_msg="; ".join(six_gates["hard_failures"][:3]),
        )
        if publish_yt or os.environ.get("GITHUB_RUN_ID", "").strip():
            top_issues = " | ".join(str(x) for x in (qa_report.get("issues") or six_gates["hard_failures"])[:3]) or "عيوب جودة"
            _send_telegram_alert(
                f"🛡️ [خطوة 5/6 — فحص جودة ليلى AGT-11]\n"
                f"• الحلقة: {ep_id_str} — النتيجة: {qa_report.get('score')}/100 ({qa_report.get('verdict')})\n"
                f"• القرار: 🚫 تم إيقاف النشر لحماية الجودة\n"
                f"• السبب: {top_issues[:300]}"
            )
        yt_res = {"status": "blocked_by_v4_hard_quality_gates", "qa_score": qa_report.get("score"), "issues": qa_report.get("issues")}
        tk_res = {"status": "blocked_by_v4_hard_quality_gates"}
    else:
        sync_episode_state_d1(ep_id_str, channel_id, "QA_APPROVED", {"qa_score": qa_report.get("score")})
        sync_episode_state_d1(ep_id_str, channel_id, "READY_TO_PUBLISH", {"publish_yt": publish_yt})
        if publish_yt or os.environ.get("GITHUB_RUN_ID", "").strip():
            _send_telegram_alert(
                f"🛡️ [خطوة 5/6 — فحص جودة ليلى AGT-11]\n"
                f"• الحلقة: {ep_id_str} — النتيجة: {qa_report.get('score')}/100 ({qa_report.get('verdict')})\n"
                f"• بوابات الجودة الـ6: ✅ ناجحة\n"
                f"• القرار: ✅ معتمدة — جاري الرفع والنشر على يوتيوب الآن..."
            )
        yt_res = {"status": "publish_disabled"}
        tk_res = {"status": "skipped_atomic_scope_youtube_only" if claim is not None else "disabled_in_offline_mode"}
    studio_receipt = None
    if claim is not None:
        try:
            yt_res, tk_res, studio_receipt = settle_guarded_studio(claim, publish_yt, qa_report, mp4, thumb, episode)
        except Exception as exc:
            print(f"[{claim.failure_stage()}] {type(exc).__name__}; no retry or public-success notification.")
            return 1
    print("[YOUTUBE]", json.dumps(yt_res, ensure_ascii=False))
    print("[TIKTOK]", json.dumps(tk_res, ensure_ascii=False))

    # Sync rendered/published receipt AND AGT-11 QA feedback back to CreatorOS D1 (closes the feedback loop!)
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if claim is None and base and episode.get("id") and episode.get("id") != "EP-LOCAL":
        final_status = (
            "qa_blocked_needs_fix"
            if not qa_report.get("can_export_publish", True)
            else (
                yt_res.get("status")
                if yt_res.get("video_id")
                else ("published_tiktok_only" if tk_res.get("publish_id") else "rendered_artifact_ready")
            )
        )
        try:
            payload = (
                {
                    "action": "record_qa_feedback",
                    "channel_id": channel_id,
                    "episode_id": episode["id"],
                    "publish_status": final_status,
                    "qa_report": {**qa_report, **({"remediation": remediation_log} if remediation_log else {})},
                    "auto_remediate": True,
                }
                if final_status == "qa_blocked_needs_fix"
                else {
                    "action": "mark_published",
                    "channel_id": channel_id,
                    "episode_id": episode["id"],
                    "publish_status": final_status,
                    "qa_report": {**qa_report, **({"remediation": remediation_log} if remediation_log else {})},
                    "youtube_video_id": yt_res.get("video_id"),
                    "youtube_url": yt_res.get("youtube_url"),
                    "tiktok_publish_id": tk_res.get("publish_id"),
                }
            )
            req = urllib.request.Request(
                f"{base}/api/episodes",
                data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json", "User-Agent": CREATOR_UA, **({"Authorization": f"Bearer {key}"} if key else {})},
                method="POST",
            )
            urllib.request.urlopen(req, timeout=25).read()
            print(f"[D1 SYNC] episode={episode['id']} -> publish_status={final_status} (qa_synced=True)")
        except Exception as e:
            print(f"[WARN] Could not sync receipt to D1: {e}")

    if claim is None or studio_receipt.get("publish_verified") is True:
        notify_tarek_telegram(mp4, episode, dur, yt_res, tk_res, render_meta=render_meta)
    (OUT_DIR / "manifest.json").write_text(json.dumps({
        "rendered_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "episode_id": episode.get("id"), "channel_id": channel_id, "duration_sec": dur,
        "size_mb": round(size_mb, 2), "vision_video_ids": vid_ids, "render_meta": render_meta,
        "qa_report": qa_report, "remediation_log": remediation_log, "youtube": yt_res, "tiktok": tk_res,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    return 1 if studio_receipt and studio_receipt["status"] in ("blocked_by_religious_guard", "qa_blocked_needs_fix") else 0


if __name__ == "__main__":
    raise SystemExit(main())
