"""
P2Media Studio — Phase 4 Religious Content Verification & Safety Guard

Hard Theological, Licensing & Editorial Invariants:
  1. Verified Quran & Hadith sources ONLY (official `api.alquran.cloud` Uthmani script + exact Surah:Ayah reference).
  2. NEVER synthesize Quran recitation via ordinary TTS (Gemini TTS, Edge TTS, etc.) — strictly requires
     verified human reciter audio (`VERIFIED_HUMAN_RECITER_AUDIO_ONLY`, e.g., Mishary Alafasy `ar.alafasy`).
  3. Automatically detects disputed fiqh/legal rulings (`حلال/حرام/فتوى/طلاق/ميراث/ربا/خلاف فقهي...`)
     and blocks autonomous publishing until specialist scholar review (`SPECIALIST_SCHOLAR_REVIEW_REQUIRED`).
  4. Enforces channel-specific music (`music_allowed: false`) and illustration (`illustrations_allowed: false`)
     restrictions — blocking background music and human/animal illustrations in favor of pure Islamic geometric art.
"""

from __future__ import annotations

import json
import re
import urllib.request
from dataclasses import dataclass
from typing import Any

OFFICIAL_QURAN_API_HOST = "api.alquran.cloud"

DISPUTED_FIQH_PATTERNS = re.compile(
    r"(?:فتوى|حكم\s+شرعي|حلال\s+أم\s+حرام|حرام\s+أم\s+حلال|يجوز\s+أم\s+لا\s+يجوز|"
    r"طلاق|ميراث|ربا|قرض\s+بنكي|فوائد\s+البنوك|خلاف\s+فقهي|بدعة|تكفير|مكروه|واجب\s+شرعاً|"
    r"مذهب\s+ضد|طائفي|أبراج|تنجيم|قراءة\s+الفنجان|سحر\s+وجلب|"
    r"fatwa|fiqh\s+ruling|halal\s+or\s+haram|divorce\s+ruling|inheritance\s+ruling|astrology|horoscope)",
    re.I,
)

CREATURE_PROMPT_RE = re.compile(
    r"\b(?:person|people|human|man|woman|child|boy|girl|face|portrait|hand|silhouette\s+of\s+a\s+man|"
    r"animal|cat|dog|bird|eagle|horse|lion|wolf|creature|angel|prophet|character)\b",
    re.I,
)


def assert_flux_scenic_prompt_safe(prompt_en: str, illustrations_allowed: bool = False) -> str:
    """Validates/sanitizes AI scenic prompts for non-Zozo channels: when illustrations_allowed=False,
    strictly forbids living-creature depictions and appends explicit scenic-only negative lock."""
    clean = str(prompt_en or "").strip()[:360]
    if not clean:
        clean = "serene golden sunrise over misty mountains and quiet sea, atmospheric cinematic photography"
    if not illustrations_allowed:
        if CREATURE_PROMPT_RE.search(clean):
            raise ValueError(
                "CHANNEL_ILLUSTRATION_RESTRICTION_VIOLATION: living-creature token detected in FLUX prompt while illustrations_allowed=false"
            )
        clean = f"{clean}, pure serene landscape and architecture only, strictly NO humans, NO faces, NO animals, NO birds, NO living creatures, clean textless cinematic art"
    return clean

FORBIDDEN_QURAN_TTS_ENGINES = frozenset({
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "edge-tts",
    "voicetut",
    "elevenlabs",
    "ordinary_tts",
})


@dataclass
class VerifiedQuranVerse:
    surah_number: int
    ayah_number: int
    surah_name_ar: str
    surah_name_en: str
    exact_uthmani_text_ar: str
    reference_citation: str
    source_api: str
    reciter_edition: str
    verified_reciter_audio_url: str


def fetch_verified_quran_verse(surah: int, ayah: int, reciter: str = "ar.alafasy") -> VerifiedQuranVerse:
    """Fetches exact Uthmani Quran text AND verified human reciter audio URL from official api.alquran.cloud."""
    url = f"https://{OFFICIAL_QURAN_API_HOST}/v1/ayah/{int(surah)}:{int(ayah)}/editions/quran-uthmani,{reciter}"
    req = urllib.request.Request(url, headers={"User-Agent": "P2Media-ReligiousGuard/1.0"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if payload.get("code") != 200 or not isinstance(payload.get("data"), list) or len(payload["data"]) < 2:
        raise RuntimeError(f"QURAN_SOURCE_UNAVAILABLE: official API failed for {surah}:{ayah}")
    text_ed = payload["data"][0]
    audio_ed = payload["data"][1]
    surah_obj = text_ed.get("surah") or {}
    exact_text = str(text_ed.get("text") or "").strip()
    audio_url = str(audio_ed.get("audio") or "").strip()
    if not exact_text or not audio_url:
        raise RuntimeError("QURAN_VERIFICATION_INCOMPLETE: missing exact text or verified reciter audio")
    surah_ar = str(surah_obj.get("name") or f"سورة {surah}")
    return VerifiedQuranVerse(
        surah_number=int(surah),
        ayah_number=int(ayah),
        surah_name_ar=surah_ar,
        surah_name_en=str(surah_obj.get("englishName") or ""),
        exact_uthmani_text_ar=exact_text,
        reference_citation=f"{surah_ar} — آية {ayah} ({surah}:{ayah})",
        source_api=url,
        reciter_edition=reciter,
        verified_reciter_audio_url=audio_url,
    )


def assert_quran_audio_policy(segment_type: str, audio_engine: str) -> None:
    """Hard invariant: NEVER allow ordinary TTS for Quran recitation."""
    if str(segment_type or "").lower() == "quran_recitation":
        eng = str(audio_engine or "").lower().strip()
        if eng in FORBIDDEN_QURAN_TTS_ENGINES or "tts" in eng:
            raise ValueError(
                f"QURAN_TTS_FORBIDDEN: ordinary TTS engine '{audio_engine}' is strictly forbidden for Quran recitation. "
                "Use VERIFIED_HUMAN_RECITER_AUDIO_ONLY."
            )


def audit_religious_content(
    *,
    script_text_ar: str,
    channel_constitution: dict[str, Any] | None = None,
    has_quran_segment: bool = False,
    quran_audio_engine: str = "VERIFIED_HUMAN_RECITER_AUDIO_ONLY",
    quran_reference: str = "",
    hadith_reference: str = "",
    includes_music: bool = False,
    includes_creature_illustrations: bool = False,
) -> dict[str, Any]:
    """Audits religious content against exact source preservation, reciter policy, disputed rulings & channel rules."""
    const = channel_constitution or {}
    music_allowed = bool(const.get("music_allowed", False))
    illustrations_allowed = bool(const.get("illustrations_allowed", False))

    issues: list[str] = []
    requires_specialist_review = False

    if has_quran_segment:
        try:
            assert_quran_audio_policy("quran_recitation", quran_audio_engine)
        except ValueError as exc:
            issues.append(str(exc))
        if not str(quran_reference or "").strip():
            issues.append("QURAN_REFERENCE_MISSING: exact Surah:Ayah citation is mandatory.")

    if re.search(r"قال\s+رسول\s+الله|حديث|رواه", script_text_ar or "") and not str(hadith_reference or "").strip():
        issues.append("HADITH_REFERENCE_MISSING: verified collection, book/number, and grading required.")

    if DISPUTED_FIQH_PATTERNS.search(script_text_ar or ""):
        requires_specialist_review = True
        issues.append("SPECIALIST_SCHOLAR_REVIEW_REQUIRED: detected fiqh/disputed religious ruling topic — autonomous publishing blocked.")

    if includes_music and not music_allowed:
        issues.append("CHANNEL_MUSIC_RESTRICTION_VIOLATION: channel constitution sets music_allowed=false.")

    if includes_creature_illustrations and not illustrations_allowed:
        issues.append("CHANNEL_ILLUSTRATION_RESTRICTION_VIOLATION: channel constitution forbids creature illustrations; use Islamic geometric patterns.")

    can_publish = (len(issues) == 0) and (not requires_specialist_review)
    return {
        "can_autonomous_publish": can_publish,
        "requires_specialist_review": requires_specialist_review,
        "music_allowed": music_allowed,
        "illustrations_allowed": illustrations_allowed,
        "issues": issues,
        "verdict": "APPROVED_VERIFIED_RELIGIOUS" if can_publish else ("SPECIALIST_REVIEW_REQUIRED" if requires_specialist_review else "BLOCKED_RELIGIOUS_POLICY"),
    }
