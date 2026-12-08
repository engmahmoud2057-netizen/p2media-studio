"""
P2Media Studio — Phase 4 AGT-15 Adaptive Scene-Level Production Router

AGT-15 (مالك) independently selects the best production engine per scene:
  - engine_a_ai_cinematic : Protected @ZozoAndCrew FLUX + Wan2.2-Fast ZeroGPU + Egyptian TTS + motion_audit
  - engine_b_stock_footage: Licensed Pexels / Pixabay / Wikimedia Commons + Vision verify + narration + HUD
  - engine_c_motion_board : CPU Playwright/SVG/Canvas/FFmpeg motion graphics (0s GPU, Islamic patterns, diagrams, kinetic RTL)
  - engine_d_hybrid       : Scene-level composition combining compatible engines (e.g., Engine B + Engine C overlays)

Hard Invariant:
  - NEVER weakens or replaces @ZozoAndCrew's Engine A cinematic pipeline!
"""

from __future__ import annotations

from typing import Any

PROTECTED_AI_CINEMA_CHANNELS = frozenset({"zozo_crew"})


def select_scene_production_engine(
    *,
    channel_id: str,
    channel_constitution: dict[str, Any] | None = None,
    scene: dict[str, Any] | None = None,
    available_resources: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """AGT-15 scene-level adaptive production decision with explicit rationale."""
    cid = str(channel_id or "").strip()
    const = channel_constitution or {}
    sc = scene or {}
    res = available_resources or {}

    # 1. Hard Protection: @ZozoAndCrew ALWAYS uses Engine A (AI Cinematic) unless an explicit hybrid title overlay is requested
    if cid in PROTECTED_AI_CINEMA_CHANNELS:
        return {
            "director": "AGT-15 مالك",
            "selected_engine": "engine_a_ai_cinematic",
            "requires_gpu": True,
            "preserve_zozo_lock": True,
            "rationale_ar": "قناة @ZozoAndCrew محمية بالكامل على Engine A (FLUX + Wan2.2-Fast ZeroGPU + أصوات مقفولة + بوابة ليلى).",
        }

    pref_mode = str(const.get("production_mode") or "").lower()
    illustrations_allowed = bool(const.get("illustrations_allowed", True))
    is_religious = bool(const.get("religious_mode", False)) or pref_mode == "religious_motion"
    scene_text = f"{sc.get('voiceover') or ''} {sc.get('visual_goal') or ''} {sc.get('scene_type') or ''}".lower()

    # 2. Religious / No-illustration channels -> strictly Engine C CPU Motion Board (Islamic geometric + kinetic RTL, 0s GPU)
    if is_religious or not illustrations_allowed:
        return {
            "director": "AGT-15 مالك",
            "selected_engine": "engine_c_motion_board",
            "motion_mode": "islamic_geometric_patterns" if is_religious else "arabic_kinetic_typography",
            "requires_gpu": False,
            "rationale_ar": "دستور القناة يمنع الرسوم الكرتونية أو يتطلب محتوى ديني موثّق — اختيار Engine C (موشن جرافيك CPU بدون GPU).",
        }

    # 3. Infographic / Diagram / Timeline / Whiteboard scene beats -> Engine C Motion Board (or Hybrid with Stock!)
    needs_graphic = any(k in scene_text for k in ("رسم بياني", "مقارنة", "إحصائية", "خط زمني", "سبورة", "infographic", "timeline", "diagram", "whiteboard", "specs", "horsepower"))
    needs_real_footage = any(k in scene_text for k in ("سيارة", "محرك", "حلبة", "طريق", "طبيعة", "car", "engine", "track", "driving", "real footage"))

    if pref_mode == "stock_voiceover":
        if needs_graphic and needs_real_footage:
            return {
                "director": "AGT-15 مالك",
                "selected_engine": "engine_d_hybrid",
                "sub_engines": ["engine_b_stock_footage", "engine_c_motion_board"],
                "requires_gpu": False,
                "rationale_ar": "مشهد يجمع بين لقطة مرخصة حقيقية + بطاقة مواصفات/مقارنة تقنية — اختيار Engine D Hybrid (0s GPU).",
            }
        if needs_graphic:
            return {
                "director": "AGT-15 مالك",
                "selected_engine": "engine_c_motion_board",
                "motion_mode": "infographics",
                "requires_gpu": False,
                "rationale_ar": "مشهد أرقام ومواصفات تقنية — اختيار Engine C (إنفوجرافيك متحرك على CPU بدون GPU).",
            }
        return {
            "director": "AGT-15 مالك",
            "selected_engine": "engine_b_stock_footage",
            "requires_gpu": False,
            "rationale_ar": "قناة لقطات حقيقية + تعليق صوتي — اختيار Engine B (Pexels/Pixabay/Wikimedia مرخص بدون GPU).",
        }

    if pref_mode == "motion_graphics":
        return {
            "director": "AGT-15 مالك",
            "selected_engine": "engine_c_motion_board",
            "motion_mode": "arabic_kinetic_typography",
            "requires_gpu": False,
            "rationale_ar": "قناة موشن جرافيك — اختيار Engine C (HTML/SVG/Playwright/FFmpeg على CPU بـ $0.00).",
        }

    # 4. General creative fallback: use GPU Engine A only if explicitly configured & available; else CPU Motion/Stock
    gpu_ready = bool(res.get("gpu_available", False))
    if pref_mode == "ai_cinema" and gpu_ready:
        return {
            "director": "AGT-15 مالك",
            "selected_engine": "engine_a_ai_cinematic",
            "requires_gpu": True,
            "rationale_ar": "القناة مصنفة AI Cinema وموارد GPU المخصصة متاحة.",
        }
    return {
        "director": "AGT-15 مالك",
        "selected_engine": "engine_c_motion_board",
        "motion_mode": "creative_cinematic_motion_graphics",
        "requires_gpu": False,
        "rationale_ar": "اختيار Engine C كمخرج CPU عالي الجودة بدون استهلاك GPU.",
    }
