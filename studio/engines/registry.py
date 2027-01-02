#!/usr/bin/env python3
"""
P2Media OMEGA 12 — Isolated Plug-and-Play Scene & AI Visual Engine Registry
===========================================================================
Allows OMEGA employees (via FORGE Multi-PR milestones in `studio/engines/*.py`) to invent
and plug in brand-new Python directing engines or $0.00 AI video/image generation pipelines
WITHOUT modifying monolithic `studio/render_episode.py`!

Safety invariants enforced outside every plugin:
  1. $0.00 budget invariant (`cost_usd` must be 0.0; paid engines are rejected).
  2. `ai_visual_policy_router` check on AI image/video prompts (`POLICY_RELIGIOUS_MODESTY_GUARD`
     + zero AI living beings on `tamanina_space`).
  3. Strict `try/except` crash & empty-output isolation: any faulty plugin cleanly returns
     `fallback_required=True` so the episode falls back safely without ever stalling a render.
"""
from __future__ import annotations

import html
import os
import re
import time
from dataclasses import dataclass
from typing import Any, Callable

try:
    from studio.ai_visual_policy_router import route_ai_visual_prompt_smart
except ImportError:
    from ai_visual_policy_router import route_ai_visual_prompt_smart


@dataclass(frozen=True)
class SceneEngineMeta:
    engine_id: str
    title_ar: str
    kind: str  # "procedural_html" | "python_video" | "ai_image" | "ai_video" | "hybrid"
    cost_usd: float = 0.0
    supports_tamanina: bool = True
    requires_gpu: bool = False
    description_ar: str = ""


SceneEngineFn = Callable[[dict[str, Any], dict[str, Any]], dict[str, Any]]

_ENGINE_REGISTRY: dict[str, tuple[SceneEngineMeta, SceneEngineFn]] = {}
_ENGINE_ID_RE = re.compile(r"^[a-z][a-z0-9_]{2,48}$")


def register_scene_engine(meta: SceneEngineMeta, fn: SceneEngineFn) -> None:
    """Registers a validated $0.00 scene engine plugin."""
    if not isinstance(meta, SceneEngineMeta) or not _ENGINE_ID_RE.match(meta.engine_id or ""):
        raise ValueError(f"INVALID_SCENE_ENGINE_ID:{getattr(meta, 'engine_id', '')}")
    if float(meta.cost_usd) > 0.0:
        raise ValueError(f"FORGE_ZERO_BUDGET_VIOLATION:{meta.engine_id}:cost_usd={meta.cost_usd}")
    if not callable(fn):
        raise ValueError(f"INVALID_SCENE_ENGINE_CALLABLE:{meta.engine_id}")
    _ENGINE_REGISTRY[meta.engine_id] = (meta, fn)


def get_scene_engine(engine_id: str) -> tuple[SceneEngineMeta, SceneEngineFn] | None:
    return _ENGINE_REGISTRY.get(str(engine_id or "").strip().lower())


def list_registered_scene_engines(*, channel_id: str = "") -> list[dict[str, Any]]:
    cid = str(channel_id or "").strip().lower()
    out: list[dict[str, Any]] = []
    for eid in sorted(_ENGINE_REGISTRY.keys()):
        meta, _ = _ENGINE_REGISTRY[eid]
        if cid == "tamanina_space" and not meta.supports_tamanina:
            continue
        out.append({
            "engine_id": meta.engine_id,
            "title_ar": meta.title_ar,
            "kind": meta.kind,
            "cost_usd": meta.cost_usd,
            "requires_gpu": meta.requires_gpu,
            "description_ar": meta.description_ar,
        })
    return out


def run_registered_scene_engine(
    engine_id: str,
    scene: dict[str, Any],
    ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Executes a registered scene engine inside a strict policy & exception sandbox.
    Never raises to the caller — returns `ok=False, fallback_required=True` on any fault."""
    eid = str(engine_id or "").strip().lower()
    entry = _ENGINE_REGISTRY.get(eid)
    if not entry:
        return {"ok": False, "engine_id": eid, "fallback_required": True, "error": f"ENGINE_NOT_REGISTERED:{eid}"}

    meta, fn = entry
    run_ctx = dict(ctx or {})
    channel_id = str(run_ctx.get("channel_id") or scene.get("channel_id") or "tamanina_space").strip().lower()

    if channel_id == "tamanina_space" and not meta.supports_tamanina:
        return {"ok": False, "engine_id": eid, "fallback_required": True, "error": "ENGINE_NOT_ALLOWED_FOR_TAMANINA"}

    # Enforce religious modesty & no-AI-living-beings router on any AI visual prompt before plugin execution!
    safe_scene = dict(scene or {})
    policy_route_info: dict[str, Any] | None = None
    if meta.kind in ("ai_image", "ai_video", "hybrid"):
        raw_prompt = str(
            safe_scene.get("ai_video_prompt_en")
            or safe_scene.get("flux_prompt_en")
            or safe_scene.get("visual_prompt_en")
            or ""
        ).strip()
        if raw_prompt:
            purpose = "ai_video_gen" if meta.kind == "ai_video" else "scene"
            try:
                routed = route_ai_visual_prompt_smart(
                    raw_prompt,
                    channel_id=channel_id,
                    purpose=purpose,
                    allow_stock_reroute=(meta.kind != "ai_video"),
                    verdict=safe_scene.get("visual_verdict"),
                )
            except ValueError as mod_err:
                if "POLICY_RELIGIOUS_MODESTY_GUARD" in str(mod_err):
                    return {
                        "ok": False,
                        "engine_id": eid,
                        "fallback_required": True,
                        "error": "POLICY_RELIGIOUS_MODESTY_GUARD",
                    }
                raise
            policy_route_info = routed
            if routed.get("prompt_en"):
                safe_scene["routed_prompt_en"] = routed["prompt_en"]

    t0 = time.perf_counter()
    try:
        res = fn(safe_scene, run_ctx)
        if not isinstance(res, dict) or not res.get("ok"):
            return {
                "ok": False,
                "engine_id": eid,
                "fallback_required": True,
                "error": str((res or {}).get("error") if isinstance(res, dict) else "INVALID_ENGINE_RESULT"),
                "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
            }
        # Guarantee output actually carries a usable scene artifact (HTML, SVG, MP4, or image path)
        has_artifact = any(
            bool(res.get(k))
            for k in ("custom_scene_html", "custom_svg_art", "video_path", "image_path")
        )
        if not has_artifact:
            return {
                "ok": False,
                "engine_id": eid,
                "fallback_required": True,
                "error": "EMPTY_ENGINE_ARTIFACT",
                "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
            }
        return {
            **res,
            "ok": True,
            "engine_id": eid,
            "fallback_required": False,
            "policy_route": policy_route_info,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
        }
    except Exception as exc:
        return {
            "ok": False,
            "engine_id": eid,
            "fallback_required": True,
            "error": f"{type(exc).__name__}:{str(exc)[:180]}",
            "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
        }


def _builtin_modern_parallax_canvas(scene: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
    """Built-in $0.00 procedural modern cinema CSS/SVG 2.5D parallax scene engine.
    Demonstrates the Plug-and-Play Engine Contract (`custom_scene_html` driven by `--p` and `--t` at 24fps)."""
    accent = str(scene.get("accent_hex") or ctx.get("accent_hex") or "#D4A373").strip()
    bg = str(scene.get("bg_hex") or ctx.get("bg_hex") or "#0B1622").strip()
    text_hex = str(scene.get("headline_text_hex") or scene.get("text_hex") or ctx.get("text_hex") or "#F8FAFC").strip()
    if not re.match(r"^#[0-9a-fA-F]{6}$", accent):
        accent = "#D4A373"
    if not re.match(r"^#[0-9a-fA-F]{6}$", bg):
        bg = "#0B1622"
    if not re.match(r"^#[0-9a-fA-F]{6}$", text_hex):
        text_hex = "#F8FAFC"
    w = int(ctx.get("width") or scene.get("width") or 1080)
    h = int(ctx.get("height") or scene.get("height") or 1920)
    headline = html.escape(str(scene.get("on_screen_title_ar") or scene.get("headline_ar") or "").strip()[:72])
    has_bg = bool(scene.get("bg_image_data_uri") or scene.get("bg_image_path"))
    bg_layer = (
        '<img src="{{BG_IMAGE}}" style="position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;'
        'transform:scale(calc(1.03 + var(--p) * 0.08)) translate3d(calc((var(--p) - 0.5) * -28px),calc((var(--p) - 0.5) * -18px),0);'
        'filter:brightness(0.76) contrast(1.10) saturate(1.08);"/>'
        if has_bg else
        f'<div style="position:absolute;inset:0;background:radial-gradient(circle at calc(32% + var(--p) * 36%) calc(28% + var(--p) * 18%),{accent}38 0%,{bg} 68%);"></div>'
    )
    title_block = (
        f'<div style="position:absolute;top:{110 if w > h else 170}px;inset-inline:84px;z-index:4;text-align:right;">'
        f'<div style="width:calc(72px + var(--p) * 90px);height:6px;border-radius:99px;background:{accent};margin:0 0 22px auto;box-shadow:0 0 22px {accent}99;"></div>'
        f'<div style="font-size:66px;font-weight:900;line-height:1.28;color:{text_hex};text-shadow:0 10px 32px rgba(0,0,0,0.88);">{headline}</div>'
        f'</div>'
        if headline else ""
    )
    scene_html = (
        f'<div style="position:relative;width:{w}px;height:{h}px;overflow:hidden;background:{bg};">'
        f'{bg_layer}'
        f'<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(4,9,16,0.42) 0%,rgba(4,9,16,0.12) 42%,rgba(4,9,16,0.78) 84%,{bg} 100%);z-index:1;"></div>'
        f'<svg viewBox="0 0 {w} {h}" width="{w}" height="{h}" style="position:absolute;inset:0;z-index:2;pointer-events:none;">'
        f'<defs><radialGradient id="plxGlow" cx="50%" cy="50%" r="50%">'
        f'<stop offset="0%" stop-color="{accent}" stop-opacity="0.28"/>'
        f'<stop offset="100%" stop-color="{accent}" stop-opacity="0"/>'
        f'</radialGradient></defs>'
        f'<circle cx="{int(w * 0.76)}" cy="{int(h * 0.22)}" r="320" fill="url(#plxGlow)"/>'
        f'<rect x="52" y="72" width="{w - 104}" height="{h - 144}" rx="34" fill="none" stroke="{accent}" stroke-width="1.5" opacity="0.22"/>'
        f'</svg>'
        f'{title_block}'
        f'</div>'
    )
    return {
        "ok": True,
        "custom_scene_html": scene_html,
        "render_mode": "procedural_parallax_25d",
    }


register_scene_engine(
    SceneEngineMeta(
        engine_id="modern_parallax_canvas",
        title_ar="محرك الكاميرا السينمائية العميقة 2.5D",
        kind="procedural_html",
        cost_usd=0.0,
        supports_tamanina=True,
        requires_gpu=False,
        description_ar="يحوّل أي صورة أو خلفية إلى حركة كاميرا 2.5D سينمائية وإضاءة دافئة بسرعة 24fps بتكلفة $0.",
    ),
    _builtin_modern_parallax_canvas,
)

try:
    from studio.engines.athar_cinema_engine import run_athar_scene_plugin as _athar_plugin
except ImportError:
    from athar_cinema_engine import run_athar_scene_plugin as _athar_plugin

for _athar_id in ("athar_cinema", "engine_athar_cinema"):
    register_scene_engine(
        SceneEngineMeta(
            engine_id=_athar_id,
            title_ar="محرك «أثَر» السينمائي C++17 (2.5D + خرائط تضاريس 3D + أشعة وسماء نجوم — 9:16 و 16:9)",
            kind="python_video",
            cost_usd=0.0,
            supports_tamanina=True,
            requires_gpu=False,
            description_ar=(
                "محرك سينمائي C++17 متعدد الخيوط بتكلفة $0 وبدون GPU: عمق 2.5D حقيقي بشبكة مثلثات، "
                "أشعة حجمية، سماء نجوم دوّارة، خرائط تضاريس 3D بمسارات وبوصلة متحركة، وتايبوجرافي عربي بلمعة معدنية للشورتس 9:16 والفيديو الطويل 16:9."
            ),
        ),
        _athar_plugin,
    )

try:
    from studio.engines.motion_director_engine import run_motion_director_plugin as _motion_director_plugin
except ImportError:
    from motion_director_engine import run_motion_director_plugin as _motion_director_plugin

register_scene_engine(
    SceneEngineMeta(
        engine_id="motion_director",
        title_ar="محرك «مُخرج الموشن»: الموظف يصف المشهد بنفسه، ويراه، ويصلحه قبل الرندر",
        kind="python_video",
        cost_usd=0.0,
        supports_tamanina=True,
        requires_gpu=False,
        description_ar=(
            "موشن جرافيك 24 فريم حقيقي بلا أي قالب: عناصر وعمق وكاميرا وإضاءة وخطوط ترسم نفسها وكلمات متزامنة مع الصوت، "
            "كلها من وصف الموظف نفسه، للشورتس 9:16 والطويل 16:9."
        ),
    ),
    _motion_director_plugin,
)

# Pilot only: no employee, council or episode can reach this engine until the Founder turns it on.
if os.environ.get("STORY_WORLD_ENABLED") == "1":
    try:
        from studio.engines.story_world_engine import run_story_world_plugin as _story_world_plugin
    except ImportError:
        from story_world_engine import run_story_world_plugin as _story_world_plugin

    register_scene_engine(
        SceneEngineMeta(
            engine_id="story_world",
            title_ar="محرك «عالم القصة»: الموظف يبني المكان بنفسه ويصوّره بإضاءة حقيقية",
            kind="python_video",
            cost_usd=0.0,
            supports_tamanina=True,
            requires_gpu=False,
            description_ar="مكان ثلاثي الأبعاد كامل من وصف الموظف: ضوء وظلال وبحر ورمال وغبار وكاميرا سينما، على المعالج فقط وبدون أي قالب.",
        ),
        _story_world_plugin,
    )
