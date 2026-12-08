"""
P2Media Studio — Phase 4 Engine D: Scene-Level Hybrid Production Composer ($0.00, 0s GPU for B+C)

Combines compatible scene-level engines cleanly:
  - Engine B (Licensed Stock Footage from Pexels/Pixabay/Wikimedia)
  - Engine C (CPU Motion Board: kinetic typography, technical specs infographics, timelines, diagrams)
Produces a single synchronized 1080x1920 MP4 + complete asset attribution & cost manifest.
"""

from __future__ import annotations

import base64
import urllib.request
from pathlib import Path
from typing import Any

from studio.engine_b_stock_footage import (
    assert_licensed_media_url,
    build_asset_provenance_record,
    select_best_licensed_clip,
    verify_frame_with_gemini_vision,
)
from studio.engine_c_motion_board import render_motion_board_mp4


def render_hybrid_stock_and_motion_mp4(
    *,
    channel_id: str,
    episode_id: str,
    title_ar: str,
    segments: list[dict[str, Any]],
    output_mp4: Path,
    audio_path: Path | None = None,
    contact_sheet_path: Path | None = None,
    pexels_key: str = "",
    pixabay_key: str = "",
    gemini_api_key: str = "",
) -> dict[str, Any]:
    """
    Composes Engine B licensed visual assets + Engine C kinetic graphics & specs overlays
    into one playable 1080x1920 MP4 with complete provenance & attribution tracking.
    """
    used_ids: set[str] = set()
    provenance: list[dict[str, Any]] = []
    motion_scenes: list[dict[str, Any]] = []
    api_calls = 0

    for idx, seg in enumerate(segments):
        narration = str(seg.get("narration_ar") or "").strip()
        topic_en = str(seg.get("topic_hint_en") or "").strip()
        mode = str(seg.get("motion_mode") or "creative_cinematic_motion_graphics")
        dur = float(seg.get("duration_sec") or 3.5)
        bg_uri = ""

        if seg.get("use_stock_bg", True):
            api_calls += 1
            best, _all = select_best_licensed_clip(
                narration_ar=narration,
                topic_hint_en=topic_en,
                target_duration_sec=dur,
                pexels_key=pexels_key,
                pixabay_key=pixabay_key,
                used_asset_ids=used_ids,
            )
            if best:
                used_ids.add(best.asset_id)
                safe_dl = assert_licensed_media_url(best.download_url)
                req = urllib.request.Request(
                    safe_dl,
                    headers={"User-Agent": "P2MediaStudio/4.0 (https://p2media-studio.pages.dev)"},
                )
                try:
                    with urllib.request.urlopen(req, timeout=15) as r:
                        img_bytes = r.read()
                    if gemini_api_key:
                        api_calls += 1
                    ok_vis, vis_note = verify_frame_with_gemini_vision(img_bytes, narration, gemini_api_key)
                    best.vision_verified = ok_vis
                    best.vision_note = vis_note
                    mime = "image/png" if safe_dl.lower().endswith(".png") else "image/jpeg"
                    bg_uri = f"data:{mime};base64,{base64.b64encode(img_bytes).decode('ascii')}"
                except Exception as exc:
                    best.vision_verified = False
                    best.vision_note = f"download_skip:{type(exc).__name__}"
                provenance.append(build_asset_provenance_record(best, channel_id, episode_id, idx))

        motion_scenes.append({
            "mode": mode,
            "duration_sec": dur,
            "eyebrow_ar": str(seg.get("eyebrow_ar") or ""),
            "headline_ar": str(seg.get("headline_ar") or narration[:80]),
            "body_ar": str(seg.get("body_ar") or narration),
            "citation_ar": str(seg.get("citation_ar") or (provenance[-1]["creator_attribution"] if provenance else "")),
            "accent_hex": str(seg.get("accent_hex") or "#60a5fa"),
            "bg_hex": str(seg.get("bg_hex") or "#090a14"),
            "metrics": seg.get("metrics") or [],
            "steps": seg.get("steps") or [],
            "bg_image_data_uri": bg_uri,
        })

    render_res = render_motion_board_mp4(
        spec={
            "title_ar": title_ar,
            "width": 1080,
            "height": 1920,
            "fps": 24,
            "rtl": True,
            "scenes": motion_scenes,
        },
        output_mp4=output_mp4,
        audio_path=audio_path,
        contact_sheet_path=contact_sheet_path,
    )
    render_res["engine"] = "engine_d_hybrid"
    render_res["sub_engines"] = ["engine_b_stock_footage", "engine_c_motion_board"]
    render_res["api_calls_made"] = api_calls
    render_res["licensed_assets_count"] = len(provenance)
    render_res["asset_provenance"] = provenance
    return render_res
