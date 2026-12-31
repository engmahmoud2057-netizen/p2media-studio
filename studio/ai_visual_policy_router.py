"""
P2Media Studio — Smart AI Living-Beings Visual Policy Router
============================================================
Enforces a zero-disruption, non-intrusive visual boundary on AI-SYNTHESIZED
images/videos (FLUX, Wan 2.2, AI thumbnails) without interfering in the team's
creative decisions, stories, or scripts and without modifying IMMUTABLE_KERNEL
`studio/religious_content_guard.py`.

How it works (Creative Sovereignty + Strict AI Boundary):
  1. Employees (Yara AGT-05, Malek AGT-15, Nour AGT-04, Kareem AGT-01) retain
     100% freedom to design any story, metaphor, or human/nature scene.
  2. Real-camera licensed stock footage (`stock_footage`) is photography of real
     creation — NOT AI-synthesized living beings — and stays allowed under
     `POLICY_RELIGIOUS_MODESTY_GUARD`.
  3. At the AI synthesis boundary (`flux_ai_scenic`, `ai_video_gen`,
     `thumbnail_flux_prompt_en`) for channels where `ai_living_beings_allowed`
     is False (e.g. `tamanina_space`):
       - Pure scenic/architectural prompts pass straight to AI with an appended
         hard negative lock so the model never hallucinates background people/birds.
       - Scene prompts containing living beings are seamlessly REROUTED to
         licensed real-camera stock (preserving the team's exact creative intent)
         with a ready symbolic atmospheric fallback.
       - AI thumbnail / forced-AI prompts containing living beings are
         intelligently REFRAMED into poetic symbolic environmental compositions
         preserving the exact lighting, color mood, and story metaphor — with
         ZERO AI-generated humans, faces, hands, silhouettes, animals, or birds.
"""

from __future__ import annotations

import json
import os
import re
import urllib.request
from typing import Any, Callable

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

_METAPHOR_RULES: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(r"\b(?:pray|praying|prayer|dua|sujood|mosque|masjid|mihrab|worship|pilgrim|quran)\b", re.I),
        "serene sunlit mosque courtyard and woven prayer mat facing a carved stone arch bathed in warm golden dawn rays, floating dust motes, quiet spiritual sanctuary",
    ),
    (
        re.compile(r"\b(?:tea|coffee|cup|mug)\b", re.I),
        "warm steaming ceramic tea cup resting beside an open notebook on a wooden sill next to a rain-streaked glass window, cozy amber interior lamp glow, quiet cinematic still life",
    ),
    (
        re.compile(r"\b(?:traveler|walking|walk|journey|path|road|desert|dune|caravan|footsteps)\b", re.I),
        "winding peaceful path across sweeping golden desert dunes with soft fading footprints leading toward warm horizon light at golden hour, expansive atmospheric landscape",
    ),
    (
        re.compile(r"\b(?:bird|birds|dove|eagle|hawk|soar|soaring|fly|flying|wings|sea|ocean|waves|shore|beach)\b", re.I),
        "luminous golden clouds and radiant sunbeams reflected over a tranquil turquoise ocean horizon at dawn, gentle rolling ripples, expansive peaceful sky",
    ),
    (
        re.compile(r"\b(?:night|star|stars|starry|moon|crescent|lantern|candle|dark|lonely|grief|hope|peace|silence|calm)\b", re.I),
        "glowing warm brass lantern resting on a quiet stone terrace under a vast deep-indigo starry sky and soft crescent moon, serene atmospheric contrast",
    ),
    (
        re.compile(r"\b(?:garden|tree|forest|flower|meadow|mountain|valley|river|lake|spring|nature|mist)\b", re.I),
        "sun-dappled misty green valley with gentle flowing stream, ancient olive trees, and soft morning sunbeams filtering through clear mountain air",
    ),
]

_MOOD_TOKENS_RE = re.compile(
    r"\b(?:dawn|sunrise|sunset|golden\s+hour|twilight|midnight|starry|rainy|misty|foggy|warm|amber|cool|deep\s+blue|"
    r"emerald|minimalist|cinematic|dramatic\s+lighting|soft\s+light|volumetric\s+rays|candlelight|lantern\s+glow|"
    r"autumn|winter|spring|summer|tranquil|serene|peaceful|moody|high\s+contrast)\b",
    re.I,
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


_EXTRA_NEGATED_LOCK_RE = re.compile(
    r"\b(?:strictly\s+|explicitly\s+)?(?:no|without|zero|never)\s+(?:any\s+)?(?:full\s+|living\s+|human\s+)*(?:heads?|faces?|eyes?|humans?|people|silhouettes?|animals?|birds?|creatures?)\b",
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


def reframe_prompt_to_symbolic_environment(prompt_en: str, *, mood_hint: str = "") -> str:
    """Intelligently reframes a prompt containing living beings into a high-CTR symbolic
    environmental metaphor preserving the original mood, lighting, and setting — with
    ZERO AI-generated humans, faces, hands, silhouettes, animals, or birds."""
    raw = str(prompt_en or "").strip()
    combined = f"{raw} {mood_hint}".strip()
    moods = list(dict.fromkeys(m.group(0).strip().lower() for m in _MOOD_TOKENS_RE.finditer(combined)))[:4]
    mood_suffix = f", {', '.join(moods)}" if moods else ""

    for pattern, metaphor in _METAPHOR_RULES:
        if pattern.search(combined):
            return f"{metaphor}{mood_suffix}, {AI_NO_LIVING_BEINGS_LOCK_EN}"

    # Fallback: preserve lighting/mood tokens inside a clean atmospheric architectural landscape
    return (
        f"serene atmospheric architectural archway opening onto a tranquil sunlit natural horizon"
        f"{mood_suffix}, rich cinematic depth, {AI_NO_LIVING_BEINGS_LOCK_EN}"
    )


_LIVING_BEING_STRIP_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:a\s+|an\s+|the\s+)?(?:warm\s+|elderly\s+|young\s+|modest\s+|egyptian\s+|arab\s+|weathered\s+)*(?:human\s+|man'?s?\s+|woman'?s?\s+|person'?s?\s+|craftsman'?s?\s+|carpenter'?s?\s+|artisan'?s?\s+|worker'?s?\s+)?(?:weathered\s+|aged\s+|gentle\s+|steady\s+)*(?:hand|hands|palm|palms|fingers?)\s+(?:gently\s+|softly\s+|warmly\s+|carefully\s+|slowly\s+)?(?:holding|gripping|lifting|pouring|touching|reaching\s+for|cradling|guiding|turning|cutting|carving|shaping|measuring|resting\s+on|working\s+on|placing|opening|closing)\b", re.I), ""),
    (re.compile(r"\b(?:a\s+|an\s+|the\s+)?(?:warm\s+|calm\s+|peaceful\s+|egyptian\s+|modest\s+)*(?:man'?s?\s+|person'?s?\s+|human\s+)?(?:chest|shoulders?|face|eyes|profile|silhouette)\s+(?:rising\s+and\s+falling\s+with\s+a\s+deep\s+breath|breathing\s+deeply|looking\s+out|gazing\s+at)\b", re.I), "soft sunlit morning breeze gently moving sheer linen curtains beside an open wooden window"),
    (re.compile(r"\b(?:hand|hands|palm|palms|finger|fingers)\s+(?:gently\s+|softly\s+)?(?:adjusts?\s+grip|moves?|holds?|lifts?|touches?|guides?|turns?)\b", re.I), "warm gentle motion drifts softly"),
    # Strip any residual isolated living-being noun phrase while preserving all physical objects/environment
    (re.compile(r"\b(?:a\s+|an\s+|the\s+)?(?:elderly\s+|young\s+|modest\s+|egyptian\s+|arab\s+|weathered\s+)*(?:carpenter'?s?|craftsman'?s?|artisan'?s?|worker'?s?|man'?s?|woman'?s?|person'?s?|human'?s?)\s+(?:weathered\s+|aged\s+)?(?:hand|hands|palm|palms|fingers?|face|eyes|silhouette|body)\b", re.I), ""),
]


def ai_rewrite_prompt_inanimate_via_llm(
    prompt_en: str,
    *,
    mood_hint: str = "",
    llm_rewriter: Callable[[str], str] | None = None,
) -> str:
    """AI-native cinematographer rewriter (replaces brittle regex/template hijacking):
    Asks Gemini Flash ($0.00 free tier, <600ms) to preserve 100% of the employee's exact physical
    hero objects, workshop/setting, camera framing, lighting, and color palette while removing ONLY
    human body parts/living beings — strictly forbidding inventing unrelated objects (e.g. tea cups).
    Returns empty string cleanly when offline or if verification detects any residual living being."""
    raw = str(prompt_en or "").strip()
    if not raw:
        return ""
    if callable(llm_rewriter):
        try:
            out = str(llm_rewriter(raw) or "").strip()
            if len(out) >= 18 and not detect_positive_living_beings_in_prompt(out)["has_living_beings"]:
                return f"{out[:340]}, {AI_NO_LIVING_BEINGS_LOCK_EN}"
        except Exception:
            pass
        return ""

    # Live runtime only (never fires during offline tests without API keys)
    keys = [
        k.strip()
        for k in (
            os.environ.get("GEMINI_API_KEY_BACKUP", ""),
            os.environ.get("GEMINI_API_KEY_BACKUP_2", ""),
            os.environ.get("GEMINI_API_KEY", ""),
        )
        if k and k.strip() and not k.strip().startswith(("test", "gem-"))
    ]
    if not keys:
        return ""

    sys_prompt = (
        "You are an expert AI cinematography prompt editor. Rewrite the user's English visual prompt "
        "to preserve 100% of its exact physical hero objects, tools, setting, lighting, camera angle, "
        "depth of field, and color palette, while removing ONLY any mention of humans, people, faces, "
        "hands, fingers, silhouettes, animals, or birds (describe the inanimate objects/tools/environment in motion instead). "
        "CRITICAL: NEVER replace the scene with unrelated clichés like tea cups, lanterns, or deserts that were NOT in the original prompt. "
        "Return ONLY one concise English visual prompt (no markdown, no explanation).\n"
        f"Original prompt: {raw}"
        + (f"\nMood hint: {mood_hint}" if mood_hint else "")
    )
    payload = json.dumps({
        "contents": [{"role": "user", "parts": [{"text": sys_prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 180},
    }).encode("utf-8")

    for key in keys[:2]:
        try:
            req = urllib.request.Request(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent",
                data=payload,
                headers={"Content-Type": "application/json", "x-goog-api-key": key},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=6) as resp:
                if getattr(resp, "status", 200) != 200:
                    continue
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
                parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                rewritten = " ".join(
                    str(p.get("text") or "").strip() for p in parts if not p.get("thought") and p.get("text")
                ).strip().strip('"\'`')
                if len(rewritten) >= 18 and not detect_positive_living_beings_in_prompt(rewritten)["has_living_beings"]:
                    return f"{rewritten[:340]}, {AI_NO_LIVING_BEINGS_LOCK_EN}"
        except Exception:
            continue
    return ""


def reframe_ai_video_object_focus(
    prompt_en: str,
    *,
    mood_hint: str = "",
    llm_rewriter: Callable[[str], str] | None = None,
) -> str:
    """AI-first object-preserving reframe for `ai_video_gen` (Wan 2.2) & inanimate AI art:
    1) Uses Gemini Flash cinematographer rewriter (when available) to keep 100% of the employee's
       exact workshop/tools/objects/palette while removing only human body parts.
    2) Offline deterministic fallback removes only the living-being subject tokens cleanly,
       NEVER hijacking a carpentry/workshop scene into a hardcoded tea cup!"""
    raw = str(prompt_en or "").strip()
    if not raw:
        return reframe_prompt_to_symbolic_environment(raw, mood_hint=mood_hint)

    ai_rewritten = ai_rewrite_prompt_inanimate_via_llm(raw, mood_hint=mood_hint, llm_rewriter=llm_rewriter)
    if ai_rewritten:
        return ai_rewritten

    cleaned = raw
    for pat, repl in _LIVING_BEING_STRIP_PATTERNS:
        cleaned = pat.sub(repl, cleaned)
    cleaned = re.sub(r"\s*:\s*,\s*", ": ", cleaned)
    cleaned = re.sub(r"\s*,\s*,+", ", ", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" ,.-")
    # Preserve original hero composition when surgical stripping removed ALL living beings cleanly
    if len(cleaned) >= 18 and not detect_positive_living_beings_in_prompt(cleaned)["has_living_beings"]:
        return f"{cleaned[:330]}, {AI_NO_LIVING_BEINGS_LOCK_EN}"
    return reframe_prompt_to_symbolic_environment(raw, mood_hint=mood_hint)


def route_ai_visual_prompt_smart(
    prompt_en: str,
    *,
    channel_id: str = "tamanina_space",
    purpose: str = "scene",
    allow_stock_reroute: bool = True,
    episode_script: dict[str, Any] | None = None,
    mood_hint: str = "",
    llm_rewriter: Callable[[str], str] | None = None,
) -> dict[str, Any]:
    """Smart, non-intrusive visual policy router for AI synthesis boundaries.

    - Always preserves `POLICY_RELIGIOUS_MODESTY_GUARD` for `tamanina_space` (still raises on
      immodest / uncovered-woman prompts).
    - Never blocks or rejects the team's creative idea or story.
    - When a living being is detected in an AI prompt on a protected channel:
        * For `purpose="scene"` with `allow_stock_reroute=True`: cleanly reroutes to licensed
          real-camera stock (preserving the exact creative moment with zero AI living beings)
          AND provides `reframed_ai_prompt_en` as a ready symbolic AI fallback.
        * For `purpose="thumbnail"` (or `allow_stock_reroute=False`): reframes into a poetic
          symbolic environmental FLUX poster with hard non-animate lock.
    """
    raw = str(prompt_en or "").strip()
    if not raw:
        raw = "serene golden sunrise over misty mountains and quiet sea, atmospheric cinematic photography"

    # Keep existing modesty guard intact without duplicating or weakening it
    safe_base = assert_tamanina_modesty_prompt_safe(raw, channel_id=channel_id) if str(channel_id or "").strip().lower() == "tamanina_space" else raw[:360]

    if not channel_forbids_ai_living_beings(channel_id, episode_script):
        return {
            "policy": "SMART_AI_LIVING_BEINGS_ROUTER",
            "enforced": False,
            "action": "ALLOW_AI",
            "prompt_en": safe_base,
            "reroute_to_stock": False,
            "reframed": False,
            "matched_terms": [],
        }

    scan = detect_positive_living_beings_in_prompt(raw)
    if not scan["has_living_beings"]:
        lock_en = AI_MODEST_HANDS_NO_FACE_LOCK_EN if scan.get("has_modest_hands") else AI_NO_LIVING_BEINGS_LOCK_EN
        return {
            "policy": "SMART_AI_LIVING_BEINGS_ROUTER",
            "enforced": True,
            "action": "ALLOW_AI_SCENIC_LOCKED",
            "prompt_en": f"{raw[:340]}, {lock_en}",
            "reroute_to_stock": False,
            "reframed": False,
            "matched_terms": [],
            "modest_hands_permitted": bool(scan.get("has_modest_hands")),
        }

    purpose_norm = str(purpose or "scene").strip().lower()
    if purpose_norm == "ai_video_gen":
        object_focused = reframe_ai_video_object_focus(raw, mood_hint=mood_hint, llm_rewriter=llm_rewriter)
        return {
            "policy": "SMART_AI_LIVING_BEINGS_ROUTER",
            "enforced": True,
            "action": "REFRAME_AI_VIDEO_OBJECT_FOCUS",
            "prompt_en": object_focused,
            "reframed_ai_prompt_en": object_focused,
            "reroute_to_stock": False,
            "reframed": True,
            "matched_terms": scan["matched_terms"],
        }

    # For thumbnails/scenes needing AI fallback, try AI-native object-preserving rewrite first when live
    # so unrelated templates (like tea cups) NEVER override the employee's exact subject!
    ai_reframed = ai_rewrite_prompt_inanimate_via_llm(raw, mood_hint=mood_hint, llm_rewriter=llm_rewriter)
    reframed = ai_reframed or reframe_prompt_to_symbolic_environment(raw, mood_hint=mood_hint)
    if purpose_norm in ("scene", "thumbnail") and allow_stock_reroute:
        # Preserve the employee's exact creative visual subject via real-camera licensed media first;
        # keep `reframed_ai_prompt_en` ONLY as last-resort fallback if stock lookup is unavailable.
        clean_stock_q = re.sub(r"\s+", " ", raw).strip()[:140]
        return {
            "policy": "SMART_AI_LIVING_BEINGS_ROUTER",
            "enforced": True,
            "action": "REROUTE_TO_REAL_STOCK_OR_REFRAME",
            "prompt_en": reframed,
            "reframed_ai_prompt_en": reframed,
            "stock_query_en": clean_stock_q,
            "reroute_to_stock": True,
            "reframed": True,
            "matched_terms": scan["matched_terms"],
        }

    return {
        "policy": "SMART_AI_LIVING_BEINGS_ROUTER",
        "enforced": True,
        "action": "REFRAME_AI_SYMBOLIC",
        "prompt_en": reframed,
        "reframed_ai_prompt_en": reframed,
        "reroute_to_stock": False,
        "reframed": True,
        "matched_terms": scan["matched_terms"],
    }
