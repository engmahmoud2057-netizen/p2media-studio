"""
P2Media Studio — AI living-beings boundary for synthesized pictures.

Who decides: `visual_intent_director` (AGT-15) reads the prompt by meaning and passes its `verdict` here. This module only
applies that verdict: it appends the negative lock, or sends the scene to real-camera stock with the scene's own query.
Real-camera stock is photography of real creation and stays allowed under `POLICY_RELIGIOUS_MODESTY_GUARD`.

When no employee could be reached, a word scan is the fail-closed fallback. It never overrides a verdict, never swaps in a
ready-made scene, and only ever removes the living being from the employee's own words.
"""

from __future__ import annotations

import re
from typing import Any

try:
    from studio.religious_content_guard import (
        NEGATED_CREATURE_CLAUSE_RE,
        assert_tamanina_modesty_prompt_safe,
    )
except ImportError:
    from religious_content_guard import (
        NEGATED_CREATURE_CLAUSE_RE,
        assert_tamanina_modesty_prompt_safe,
    )

# Founder-authorized Option B (2026-12-31):
# Disembodied modest hands/fingers/palms (WITHOUT any head, face, eyes, full person, silhouette,
# animal, or bird) are permitted in AI synthesis (`FLUX` / `Wan 2.2` / thumbnails) per the classical
# head/face boundary ("الصورة الرأس"), while `studio/religious_content_guard.py` (IMMUTABLE_KERNEL)
# and `POLICY_RELIGIOUS_MODESTY_GUARD` remain 100% untouched and enforced.
_MODEST_POSSESSIVE_HAND_PHRASE_RE = re.compile(
    r"\b(?:(?:an?|the)\s+)?(?:warm\s+|elderly\s+|young\s+|modest\s+|egyptian\s+|arab\s+|weathered\s+|aged\s+|gentle\s+|steady\s+|calloused\s+)*"
    r"(?:man|person|human|craftsman|carpenter|artisan|worker|father|mother|elder|believer|baker|tailor|scribe)'s\s+"
    r"(?:warm\s+|weathered\s+|aged\s+|gentle\s+|steady\s+|calloused\s+|modest\s+|open\s+|cupped\s+)*"
    r"(?:hand|hands|palm|palms|finger|fingers)\b",
    re.I,
)

_MODEST_HAND_MENTION_RE = re.compile(
    r"(?:\b(?:hand|hands|palm|palms|finger|fingers)\b(?!-?(?:drawn|made|crafted|written|woven|painted|carved))|"
    r"(?<![\u0621-\u064A])(?:[وفبلك]?ال|[وفبل])?(?:يد|يدين|ايدي|أيدي|كف|كفين|اصابع|أصابع)(?![\u0621-\u064A]))",
    re.I,
)

AI_HEADED_CREATURE_PROMPT_RE = re.compile(
    r"(?:\b(?:person|persons|people|human|humans|man|men|woman|women|child|children|boy|boys|girl|girls|"
    r"baby|babies|mother|mothers|father|fathers|traveler|travelers|shepherd|shepherds|fisherman|fishermen|knight|knights|"
    r"face|faces|portrait|portraits|head|heads|silhouette|silhouettes|figure|figures|"
    r"pilgrim|pilgrims|worshipper|worshippers|sheikh|sheikhs|body|bodies|eye|eyes|smile|tears\s+on\s+face|"
    r"crowd|crowds|family|families|friend|friends|elder|elders|childhood|youth|"
    r"muslim|believer|believers|servant|doctor|teacher|student|neighbor|neighbors|stranger|strangers|"
    r"animal|animals|cat|cats|dog|dogs|bird|birds|dove|doves|eagle|eagles|horse|horses|stallion|sheep|"
    r"camel|camels|deer|lion|lions|wolf|wolves|fish|fishes|butterfly|butterflies|sparrow|sparrows|"
    r"falcon|hawk|owl|fox|bear|whale|dolphin|kitten|puppy|wing|wings|feather|feathers|foot|feet|"
    r"creature|creatures|angel|angels|prophet|prophets|character|characters)\b|"
    r"(?<![\u0621-\u064A])(?:[وفبلك]?ال|[وفبل])?(?:رجل|امراة|امراه|طفل|اطفال|انسان|اشخاص|شخص|بشر|بشري|وجه|وجوه|راس|رأس|جار|مسافر|عابد|مصلي|شيخ|عائلة|صديق|شاب|عجوز|حيوان|حيوانات|قط|قطة|قطه|كلب|طائر|طيور|حمامة|حمام|عصفور|عصافير|سمك|فراشة|غزال|ذئب|خيل|حصان|جمل|اسد|مخلوق|مخلوقات|كائنات\s+حية|ذوات\s+ارواح|خارجية\s+لشخص)(?![\u0621-\u064A]))",
    re.I,
)

AI_NO_LIVING_BEINGS_LOCK_EN = (
    "pure atmospheric environment, architecture and nature only, "
    "strictly NO humans, NO people, NO faces, NO heads, NO silhouettes, "
    "NO animals, NO birds, NO living creatures, clean textless cinematic art"
)

AI_MODEST_HANDS_NO_FACE_LOCK_EN = (
    "tight hands-and-object framing only, strictly NO faces, NO heads, NO eyes, "
    "NO full humans, NO silhouettes, NO animals, NO birds, NO living creatures, clean textless cinematic art"
)

def channel_forbids_ai_living_beings(
    channel_id: str = "tamanina_space",
    episode_script: dict[str, Any] | None = None,
) -> bool:
    """Determines whether AI-synthesized living beings are disallowed for this channel.
    Default: True for `tamanina_space` and non-character channels with `illustrations_allowed=False`
    or `ai_living_beings_allowed=False`; False for `zozo_crew` and cartoon character channels."""
    ch = str(channel_id or "").strip().lower()
    sc = episode_script if isinstance(episode_script, dict) else {}
    if "ai_living_beings_allowed" in sc:
        return not bool(sc.get("ai_living_beings_allowed"))
    if ch == "zozo_crew":
        return False
    if ch == "tamanina_space":
        return True
    if sc.get("illustrations_allowed") is False:
        return True
    return False


# "no clear faces", "no full human figures", "without any visible person": a negation covers the being it introduces.
_EXTRA_NEGATED_LOCK_RE = re.compile(
    r"\b(?:no|without|zero|never)\s+(?:[a-z-]+\s+){0,3}?(?:heads?|faces?|eyes?|humans?|persons?|people|silhouettes?|figures?|bodies|body|"
    r"animals?|birds?|creatures?|beings?)\b(?:\s+(?:figures?|faces?|silhouettes?|beings?))?",
    re.I,
)


def detect_positive_living_beings_in_prompt(prompt_en: str) -> dict[str, Any]:
    """Detects positive mentions of headed/full humans, faces, eyes, silhouettes, animals, or birds
    while ignoring explicit negation clauses ('no humans, no faces, no heads') and permitting Founder-approved
    Option B modest disembodied hands/palms/fingers without faces or heads."""
    raw = str(prompt_en or "").strip()
    if not raw:
        return {"has_living_beings": False, "matched_terms": [], "has_modest_hands": False}
    positive_only = _EXTRA_NEGATED_LOCK_RE.sub(" ", NEGATED_CREATURE_CLAUSE_RE.sub(" ", raw))
    has_modest_hands = bool(_MODEST_HAND_MENTION_RE.search(positive_only))
    # Possessive hand phrases (e.g. "carpenter's weathered hands", "man's hands") denote hands only,
    # NOT a face/head/full person; scrub those phrases before scanning for full/headed beings.
    headed_scan_text = _MODEST_POSSESSIVE_HAND_PHRASE_RE.sub(" ", positive_only)
    matches: list[str] = []
    for m in AI_HEADED_CREATURE_PROMPT_RE.finditer(headed_scan_text):
        tok = m.group(0).strip().lower()
        if tok and tok not in matches:
            matches.append(tok)
    return {
        "has_living_beings": len(matches) > 0,
        "matched_terms": matches,
        "has_modest_hands": has_modest_hands,
    }


# Function words and camera jargon carry no subject, so a stock library should not be asked for them.
_NON_SUBJECT_WORDS = frozenset(
    "a an the of in on at to into onto and or with without from for by near beside over under inside out up down its his her their is are "
    "no not very close closeup close-up macro wide medium tight shot view angle cinematic photorealistic realistic dramatic vertical "
    "horizontal 4k 8k hd scene".split()
)


def derive_stock_query(prompt_en: str, *, max_words: int = 7) -> str:
    """The leading subject of the employee's own prompt as a short library query. Empty when there is no subject."""
    positive = _EXTRA_NEGATED_LOCK_RE.sub(" ", NEGATED_CREATURE_CLAUSE_RE.sub(" ", str(prompt_en or "")))
    for clause in re.split(r"[,.;:|]", positive):
        words = [w for w in re.findall(r"[A-Za-z0-9][A-Za-z0-9'-]*", clause) if w.lower() not in _NON_SUBJECT_WORDS]
        if len(words) >= 2:
            return " ".join(words[:max_words])
    return ""


def _fit_prompt(text: str, limit: int = 1200) -> str:
    """Whole clauses only; the image endpoint is the real ceiling."""
    clean = re.sub(r"\s+", " ", str(text or "")).strip(" ,")
    return clean if len(clean) <= limit else clean[:limit].rsplit(",", 1)[0].strip(" ,")


def remove_living_beings(prompt_en: str) -> str:
    """Offline fallback: the employee's own setting, objects and light without the living being. Empty if nothing is left."""
    clauses = []
    for clause in re.split(r"\s*,\s*", _EXTRA_NEGATED_LOCK_RE.sub(" ", NEGATED_CREATURE_CLAUSE_RE.sub(" ", str(prompt_en or "")))):
        kept = AI_HEADED_CREATURE_PROMPT_RE.sub(" ", clause)
        kept = re.sub(r"\s*'s\b", "", kept)
        kept = re.sub(r"^(?:\s*(?:an?|the|and|of)\b)+", " ", re.sub(r"\s{2,}", " ", kept), flags=re.I).strip()
        if len(re.findall(r"[A-Za-z]{3,}", kept)) >= 2:
            clauses.append(kept)
    cleaned = _fit_prompt(", ".join(clauses))
    return "" if not cleaned or detect_positive_living_beings_in_prompt(cleaned)["has_living_beings"] else cleaned


def route_ai_visual_prompt_smart(
    prompt_en: str,
    *,
    channel_id: str = "tamanina_space",
    purpose: str = "scene",
    allow_stock_reroute: bool = True,
    episode_script: dict[str, Any] | None = None,
    verdict: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Applies the director's verdict to one AI picture prompt. `prompt_en == ""` means: do not synthesize this picture."""
    raw = str(prompt_en or "").strip()
    base = {"policy": "SMART_AI_LIVING_BEINGS_ROUTER", "reroute_to_stock": False, "reframed": False, "matched_terms": []}
    if not raw:
        return {**base, "enforced": True, "action": "NO_PROMPT", "prompt_en": "", "decided_by": "none"}

    # The modesty policy is not a matter of interpretation: it runs first and raises, whoever decides the rest.
    religious = str(channel_id or "").strip().lower() == "tamanina_space"
    safe_base = assert_tamanina_modesty_prompt_safe(raw, channel_id=channel_id) if religious else raw[:360]
    if not channel_forbids_ai_living_beings(channel_id, episode_script):
        return {**base, "enforced": False, "action": "ALLOW_AI", "prompt_en": safe_base, "decided_by": "channel_policy"}

    judged = isinstance(verdict, dict) and verdict.get("depicts") in ("none", "modest_hands", "living_being")
    if judged:
        living, hands, matched = verdict["depicts"] == "living_being", verdict["depicts"] == "modest_hands", []
    else:
        scan = detect_positive_living_beings_in_prompt(raw)
        living, hands, matched = scan["has_living_beings"], scan["has_modest_hands"], scan["matched_terms"]
    base = {**base, "enforced": True, "matched_terms": matched, "decided_by": "AGT-15" if judged else "offline_word_scan"}

    if not living:
        lock = AI_MODEST_HANDS_NO_FACE_LOCK_EN if hands else AI_NO_LIVING_BEINGS_LOCK_EN
        return {**base, "action": "ALLOW_AI_SCENIC_LOCKED", "prompt_en": f"{_fit_prompt(raw)}, {lock}",
                "modest_hands_permitted": bool(hands), "visual_verdict": "modest_hands" if hands else "none"}

    reframed = _fit_prompt(verdict.get("reframed_prompt_en")) if judged else ""
    reframed = reframed or remove_living_beings(raw)
    reframed = f"{reframed}, {AI_NO_LIVING_BEINGS_LOCK_EN}" if reframed else ""
    base = {**base, "reframed": True, "prompt_en": reframed, "reframed_ai_prompt_en": reframed, "visual_verdict": "none"}
    if str(purpose or "scene").strip().lower() == "ai_video_gen":
        return {**base, "action": "REFRAME_AI_VIDEO_OBJECT_FOCUS"}
    if allow_stock_reroute:
        query = str((verdict or {}).get("stock_query_en") or "").strip() or derive_stock_query(raw)
        return {**base, "action": "REROUTE_TO_REAL_STOCK_OR_REFRAME", "stock_query_en": query, "reroute_to_stock": True}
    return {**base, "action": "REFRAME_AI_SYMBOLIC"}
