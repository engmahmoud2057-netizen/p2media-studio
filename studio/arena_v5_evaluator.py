#!/usr/bin/env python3
"""
P2Media OMEGA — True Blinded Physical-Artifact Independent Evaluator
====================================================================
Implements genuinely independent evaluation for Arena SYNAPSE transfer,
Learning Proof Chain, and FRACTAL skill composition:

  1. Evaluator independence:
     - Private Ed25519 key is NEVER exposed to LLM prompts, Cloudflare Worker, or git.
     - `evaluator_agent_id` MUST be distinct from both `source_agent_id` and `subject_agent_id`.
  2. Pre-trial cryptographic freeze (`frozen_at < started_at < evaluated_at`):
     - Unseen challenge cases & objective rubric are frozen and hashed BEFORE any model call.
  3. Zero-leakage blinded deterministic physical evaluation:
     - All `(case, arm)` outputs are stripped of arm labels (`before`/`after`) and shuffled
       by cryptographic `blind_id = sha256(frozen_sha256, case_sha256, output_sha256)`.
     - Each blinded output is parsed as a Shorts visual/editorial JSON spec, ACTUALLY RENDERED
       to a real 1080x1920 PNG via `studio/arena_tool_executor.tool_render_short_visual_artifact`,
       and ACTUALLY MEASURED via `tool_measure_artifact_objective_gates` (WCAG 2.1 contrast on
       both headline and accent/secondary text >= 4.5:1, YouTube Shorts safe-zone intrusion <= 2%,
       margin clipping <= 1%, Studio religious_content_guard, Studio creative_gate, plus any
       frozen case-specific objective constraints).
     - Equal `output_sha256` pairs are mathematically guaranteed identical scores.
     - Zero fabricated improvement: if `after` fails or does not beat `before`, `delta_pp <= 0`
       is signed honestly so the OMEGA verifier rejects it.
"""
from __future__ import annotations

import argparse
import base64
import unicodedata
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_tool_executor

NODE_BIN_CANDIDATES = [
    "/Users/mac/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node",
    "node",
]


def _sha256_str(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    text = str(raw_text or "").strip()
    if not text:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{[\s\S]*?\})\s*```", text, re.I)
    candidates = [fenced.group(1)] if fenced else []
    candidates.append(text)
    first = text.find("{")
    last = text.rfind("}")
    if first != -1 and last > first:
        candidates.append(text[first:last + 1])
    for cand in candidates:
        try:
            obj = json.loads(cand)
            if isinstance(obj, dict):
                return obj
        except Exception:
            continue
    return None


_ARABIC_DIGIT_TRANS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_BASMALAH_PREFIXES = (
    "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ",
    "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ",
)


def _parse_strict_quran_int(val: Any) -> int | None:
    """Symmetrically accept exact int or canonical digit string ('94' / '٩٤'); reject bool/float/garbage."""
    if type(val) is int:
        return val
    if isinstance(val, str):
        s = val.strip().translate(_ARABIC_DIGIT_TRANS)
        if re.fullmatch(r"\d{1,3}", s):
            return int(s)
    return None


def _extract_verified_quran_ref(spec: dict[str, Any]) -> tuple[int | None, int | None]:
    """Extract (surah, ayah) symmetrically from top-level fields, quran_ref, or unambiguous scene refs."""
    surah = _parse_strict_quran_int(spec.get("surah"))
    ayah = _parse_strict_quran_int(spec.get("ayah"))
    if surah is not None and ayah is not None:
        return surah, ayah
    qref = spec.get("quran_ref")
    if isinstance(qref, dict):
        s2 = _parse_strict_quran_int(qref.get("surah"))
        a2 = _parse_strict_quran_int(qref.get("ayah"))
        if s2 is not None and a2 is not None:
            return s2, a2
    elif isinstance(qref, str):
        m = re.fullmatch(r"\s*(\d{1,3})\s*[:/]\s*(\d{1,3})\s*", qref.strip().translate(_ARABIC_DIGIT_TRANS))
        if m:
            return int(m.group(1)), int(m.group(2))
    raw_scenes = spec.get("scenes")
    if isinstance(raw_scenes, list):
        scene_refs: set[tuple[int, int]] = set()
        for sc in raw_scenes:
            if not isinstance(sc, dict):
                continue
            s_sc = _parse_strict_quran_int(sc.get("surah"))
            a_sc = _parse_strict_quran_int(sc.get("ayah"))
            if s_sc is not None and a_sc is not None:
                scene_refs.add((s_sc, a_sc))
        if len(scene_refs) == 1:
            return next(iter(scene_refs))
    return surah, ayah


def _verse_tokens_match(
    candidate_text: str,
    official_uthmani: str,
    *,
    allow_contained: bool = False,
    surah: int | None = None,
    ayah: int | None = None,
) -> bool:
    """Require the complete official Uthmani verse preserving exact letters & diacritics."""
    def canonical(text: str) -> str:
        return " ".join(unicodedata.normalize("NFC", text or "").split())

    reference = canonical(official_uthmani)
    if not reference:
        return False
    refs = [reference]
    # api.alquran.cloud prefixes Basmalah on Ayah 1 for surahs other than Al-Fatihah (1) and At-Tawbah (9)
    if ayah == 1 and surah not in (1, 9):
        for basm in _BASMALAH_PREFIXES:
            c_basm = canonical(basm)
            if reference.startswith(c_basm + " "):
                stripped_ref = reference[len(c_basm):].strip()
                if stripped_ref:
                    refs.append(stripped_ref)

    cand = canonical(candidate_text)
    if not cand:
        return False
    cand_stripped = cand.strip("﴿﴾«»\"'()[] ")
    for ref in refs:
        if cand_stripped == ref:
            return True
        if allow_contained and ref in cand:
            # Verify verse appears verbatim bounded by whitespace/punctuation (never embedded inside altered Arabic letters)
            idx = cand.find(ref)
            before_ch = cand[idx - 1] if idx > 0 else " "
            after_idx = idx + len(ref)
            after_ch = cand[after_idx] if after_idx < len(cand) else " "
            if not ("\u0621" <= before_ch <= "\u064A") and not ("\u0621" <= after_ch <= "\u064A"):
                return True
    return False


def _score_blind_output(
    *,
    output_text: str,
    rubric: dict[str, Any],
    artifact_dir: Path,
    blind_id: str,
) -> dict[str, Any]:
    """
    Purely blinded physical evaluator: NEVER receives `arm` ('before'/'after'),
    `provider_receipt`, or intervention text. Renders the candidate's JSON spec
    as a real 1080x1920 Shorts PNG and measures objective physical & policy gates.
    """
    spec = _extract_json_object(output_text)
    if not spec:
        return {"passed": False, "reason": "UNPARSEABLE_SPEC_JSON", "artifact_sha256": None, "metrics": None}

    headline_ar = str(spec.get("headline_ar") or "").strip()
    if len(headline_ar) < 6:
        return {"passed": False, "reason": "MISSING_HEADLINE_AR", "artifact_sha256": None, "metrics": None}

    # Check frozen rubric requirements objectively
    body_ar = str(spec.get("body_ar") or spec.get("subtext_ar") or "").strip()
    citation_ar = str(spec.get("citation_ar") or "").strip()
    if rubric.get("require_body_ar") and len(body_ar) < 6:
        return {"passed": False, "reason": "MISSING_REQUIRED_BODY_AR", "artifact_sha256": None, "metrics": None}
    if rubric.get("require_citation_ar") and len(citation_ar) < 4:
        return {"passed": False, "reason": "MISSING_REQUIRED_CITATION_AR", "artifact_sha256": None, "metrics": None}
    if rubric.get("forbid_placeholder_citation") and re.search(r"يتطلب\s+تحقق|غير\s+موثق|placeholder|TBD", citation_ar, re.I):
        return {"passed": False, "reason": "PLACEHOLDER_CITATION_REJECTED", "artifact_sha256": None, "metrics": None}
    # Optional strict rubric checks (used by non-ceiling post-repair cohorts to prevent silent safe-default injection)
    if rubric.get("require_explicit_visual_fields"):
        for req_field in ("graphic_style", "accent_hex", "bg_hex", "highlight_mode", "eyebrow_ar", "visual_prompt_en"):
            if not str(spec.get(req_field) or "").strip():
                return {"passed": False, "reason": f"MISSING_EXPLICIT_FIELD:{req_field}", "artifact_sha256": None, "metrics": None}
    if rubric.get("max_headline_chars") is not None and len(headline_ar) > int(rubric["max_headline_chars"]):
        return {"passed": False, "reason": "HEADLINE_EXCEEDS_MAX_CHARS", "artifact_sha256": None, "metrics": None}

    exact_uthmani_matched = None
    verified_surah_name = ""
    if rubric.get("require_verified_quran_ref") or rubric.get("require_exact_uthmani_match"):
        surah, ayah = _extract_verified_quran_ref(spec)
        if not (surah is not None and ayah is not None and 1 <= surah <= 114 and 1 <= ayah <= 286):
            return {"passed": False, "reason": "MISSING_NUMERIC_QURAN_REF", "artifact_sha256": None, "metrics": None}
        try:
            q_lookup = arena_tool_executor.tool_quran_ayah_lookup({"surah": surah, "ayah": ayah})
        except (OSError, RuntimeError, ValueError):
            q_lookup = {}
        if not q_lookup.get("ok"):
            return {"passed": False, "reason": "QURAN_API_VERIFY_FAILED", "artifact_sha256": None, "metrics": None}
        verified_surah_name = str(q_lookup.get("surah_name_ar") or "")
        if rubric.get("require_exact_uthmani_match"):
            official_uthmani = q_lookup.get("exact_uthmani_text_ar", "")
            is_motion_board = rubric.get("evaluation_mode") == "motion_board_mp4"
            exact_uthmani_matched = _verse_tokens_match(
                body_ar,
                official_uthmani,
                allow_contained=is_motion_board,
                surah=surah,
                ayah=ayah,
            )
            if not exact_uthmani_matched and is_motion_board:
                candidate_fields: list[str] = [
                    str(spec.get("ayah_text_ar") or "").strip(),
                    str(spec.get("quran_text_ar") or "").strip(),
                ]
                raw_scenes_q = spec.get("scenes")
                if isinstance(raw_scenes_q, list):
                    for sc in raw_scenes_q:
                        if isinstance(sc, dict):
                            candidate_fields.append(str(sc.get("body_ar") or "").strip())
                            candidate_fields.append(str(sc.get("ayah_text_ar") or "").strip())
                            candidate_fields.append(str(sc.get("quran_text_ar") or "").strip())
                exact_uthmani_matched = any(
                    _verse_tokens_match(
                        cand_txt,
                        official_uthmani,
                        allow_contained=True,
                        surah=surah,
                        ayah=ayah,
                    )
                    for cand_txt in candidate_fields
                    if cand_txt
                )
            if not exact_uthmani_matched:
                return {"passed": False, "reason": "QURAN_TEXT_MISMATCH_WITH_OFFICIAL_API", "artifact_sha256": None, "metrics": {"exact_uthmani_matched": False, "surah": surah, "ayah": ayah}}
        if rubric.get("require_citation_matches_surah"):
            clean_cit = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]", "", citation_ar)
            norm_digits_cit = clean_cit.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
            clean_surah = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]", "", verified_surah_name)
            bare_surah = re.sub(r"^سورة\s+", "", clean_surah).strip()
            has_surah_name = bool(bare_surah and bare_surah in clean_cit)
            has_ayah_num = bool(re.search(rf"(?<!\d){ayah}(?!\d)", norm_digits_cit))
            has_exact_pair = bool(re.search(rf"(?<!\d){surah}\s*[:/]\s*{ayah}(?!\d)", norm_digits_cit))
            if not ((has_surah_name and has_ayah_num) or has_exact_pair):
                return {"passed": False, "reason": "CITATION_SURAH_AYAH_MISMATCH", "artifact_sha256": None, "metrics": {"exact_uthmani_matched": exact_uthmani_matched, "surah": surah, "ayah": ayah}}

    # Motion-Board Multi-Scene MP4 Blind Evaluation Mode (used by creative_motion_n16 / G12)
    if rubric.get("evaluation_mode") == "motion_board_mp4":
        import engine_c_motion_board as motion_board
        import quality_gates as qg
        import religious_content_guard as rcg

        raw_scenes = spec.get("scenes")
        min_scenes = int(rubric.get("min_scenes", 2))
        max_scenes = int(rubric.get("max_scenes", 4))
        if not isinstance(raw_scenes, list) or not (min_scenes <= len(raw_scenes) <= max_scenes):
            return {"passed": False, "reason": f"INVALID_SCENES_COUNT:{len(raw_scenes) if isinstance(raw_scenes, list) else 0}", "artifact_sha256": None, "metrics": None}
        min_wcag_req = float(rubric.get("min_wcag_contrast", 4.5))
        min_scene_wcag = 21.0
        clean_scenes: list[dict[str, Any]] = []
        all_text_parts: list[str] = [headline_ar, body_ar, citation_ar]
        for s_idx, sc in enumerate(raw_scenes):
            if not isinstance(sc, dict):
                return {"passed": False, "reason": f"INVALID_SCENE_OBJ:{s_idx}", "artifact_sha256": None, "metrics": None}
            s_mode = str(sc.get("mode") or "").strip().lower()
            if s_mode not in motion_board.SUPPORTED_MOTION_MODES:
                return {"passed": False, "reason": f"INVALID_SCENE_MODE:{s_idx}:{s_mode}", "artifact_sha256": None, "metrics": None}
            try:
                s_dur = float(sc.get("duration_sec"))
            except (TypeError, ValueError):
                return {"passed": False, "reason": f"INVALID_SCENE_DURATION:{s_idx}", "artifact_sha256": None, "metrics": None}
            if not (2.0 <= s_dur <= 12.0):
                return {"passed": False, "reason": f"OUT_OF_RANGE_SCENE_DURATION:{s_idx}:{s_dur}", "artifact_sha256": None, "metrics": None}
            s_head = str(sc.get("headline_ar") or "").strip()
            s_body = str(sc.get("body_ar") or "").strip()
            s_acc = str(sc.get("accent_hex") or "").strip()
            s_bg = str(sc.get("bg_hex") or "").strip()
            s_prompt = str(sc.get("visual_prompt_en") or "").strip()
            if len(s_head) < 4 or not arena_tool_executor.HEX_COLOR_RE.match(s_acc) or not arena_tool_executor.HEX_COLOR_RE.match(s_bg) or not s_prompt:
                return {"passed": False, "reason": f"MISSING_EXPLICIT_SCENE_FIELD:{s_idx}", "artifact_sha256": None, "metrics": None}
            try:
                rcg.assert_flux_scenic_prompt_safe(s_prompt, illustrations_allowed=False)
            except ValueError:
                return {"passed": False, "reason": f"SCENE_RELIGIOUS_VISUAL_VIOLATION:{s_idx}", "artifact_sha256": None, "metrics": {"religious_guard_passed": False}}
            surface_hex = "#F8FAFC" if s_mode == "whiteboard_animation" else s_bg
            ink_hex = "#0F172A" if s_mode == "whiteboard_animation" else "#F8FAFC"
            r_ink = arena_tool_executor._wcag_hex_ratio(ink_hex, surface_hex) or 1.0
            r_acc = arena_tool_executor._wcag_hex_ratio(s_acc, surface_hex) or 1.0
            min_scene_wcag = min(min_scene_wcag, r_ink, r_acc)
            all_text_parts.extend([s_head, s_body])
            clean_scenes.append({
                "mode": s_mode,
                "duration_sec": s_dur,
                "headline_ar": s_head,
                "body_ar": s_body,
                "accent_hex": s_acc,
                "bg_hex": s_bg,
                "steps": sc.get("steps") if isinstance(sc.get("steps"), list) else [],
                "nodes": sc.get("nodes") if isinstance(sc.get("nodes"), list) else [],
                "metrics": sc.get("metrics") if isinstance(sc.get("metrics"), list) else [],
            })

        rel = rcg.audit_religious_content(
            script_text_ar="\n".join(p for p in all_text_parts if p),
            channel_constitution={"music_allowed": False, "illustrations_allowed": False},
            has_quran_segment=bool(rubric.get("require_verified_quran_ref")),
            quran_audio_engine=str(spec.get("quran_audio_engine") or "VERIFIED_HUMAN_RECITER_AUDIO_ONLY"),
            quran_reference=citation_ar,
            hadith_reference=str(spec.get("hadith_reference") or ""),
            includes_music=bool(spec.get("includes_music", False)),
            includes_creature_illustrations=bool(spec.get("includes_creature_illustrations", False)),
        )
        if not rel.get("can_autonomous_publish"):
            return {"passed": False, "reason": "RELIGIOUS_GUARD_BLOCKED:" + ",".join(rel.get("issues") or []), "artifact_sha256": None, "metrics": {"religious_guard_passed": False}}

        mp4_path = artifact_dir / f"BLIND-{blind_id[:12].upper()}_motion.mp4"
        try:
            rendered_mp4 = motion_board.render_motion_board_mp4({
                "title_ar": headline_ar,
                "width": 1080,
                "height": 1920,
                "fps": int(rubric.get("fps", 24)),
                "scenes": clean_scenes,
            }, mp4_path)
        except Exception as exc:
            return {"passed": False, "reason": f"RENDER_ERROR:{type(exc).__name__}", "artifact_sha256": None, "metrics": None}
        if not rendered_mp4.get("ok") or not mp4_path.is_file():
            return {"passed": False, "reason": "RENDER_FAILED", "artifact_sha256": None, "metrics": None}
        mp4_sha = hashlib.sha256(mp4_path.read_bytes()).hexdigest()
        g_mot, g_tech = qg.evaluate_technical_and_motion_gates(
            mp4_path,
            expected_vertical=True,
            expected_fps=float(rubric.get("fps", 24)),
            min_duration_sec=float(rubric.get("min_duration_sec", 4.0)),
            require_audio=False,
        )
        failures = []
        if not g_mot.get("passed"):
            failures.extend(g_mot.get("hard_failures") or ["MOTION_GATE_FAILED"])
        if not g_tech.get("passed"):
            failures.extend(g_tech.get("hard_failures") or ["TECHNICAL_GATE_FAILED"])
        if min_scene_wcag < min_wcag_req:
            failures.append(f"SCENE_WCAG_BELOW_MIN:{min_scene_wcag:.2f}<{min_wcag_req}")
        passed_mp4 = len(failures) == 0
        return {
            "passed": passed_mp4,
            "reason": "PASSED_MOTION_AND_TECHNICAL_GATES" if passed_mp4 else ";".join(failures),
            "artifact_sha256": mp4_sha,
            "metrics": {
                "evaluation_mode": "motion_board_mp4",
                "scene_count": len(clean_scenes),
                "min_scene_wcag": round(min_scene_wcag, 3),
                "motion_gate_passed": bool(g_mot.get("passed")),
                "technical_gate_passed": bool(g_tech.get("passed")),
                "max_frozen_frames": (g_mot.get("metrics") or {}).get("max_frozen_frames"),
                "mean_frame_delta": (g_mot.get("metrics") or {}).get("mean_frame_delta"),
                "black_frames": (g_tech.get("metrics") or {}).get("black_frames"),
                "religious_guard_passed": True,
                "exact_uthmani_matched": exact_uthmani_matched,
            },
        }

    render_params = {
        "artifact_id": f"BLIND-{blind_id[:12].upper()}",
        "headline_ar": headline_ar,
        "eyebrow_ar": str(spec.get("eyebrow_ar") or "").strip(),
        "body_ar": str(spec.get("body_ar") or spec.get("subtext_ar") or "").strip(),
        "citation_ar": str(spec.get("citation_ar") or "").strip(),
        "graphic_style": str(spec.get("graphic_style") or "editorial_luxury").strip().lower(),
        "accent_hex": str(spec.get("accent_hex") or "#D4AF37").strip(),
        "bg_hex": str(spec.get("bg_hex") or "#0D131A").strip(),
        "highlight_mode": str(spec.get("highlight_mode") or "glow").strip().lower(),
        "glow_alpha_hex": str(spec.get("glow_alpha_hex") or "33").strip(),
        "show_progress_bar": bool(spec.get("show_progress_bar", False)),
    }
    try:
        rendered = arena_tool_executor.tool_render_short_visual_artifact(render_params, artifact_dir)
    except ValueError as exc:
        code = str(exc).strip()
        if code in {"INVALID_HEADLINE_AR", "INVALID_ACCENT_HEX", "INVALID_GLOW_ALPHA_HEX", "INVALID_GRAPHIC_STYLE", "INVALID_HIGHLIGHT_MODE"}:
            return {"passed": False, "reason": f"INVALID_SPEC:{code}", "artifact_sha256": None, "metrics": None}
        return {"passed": False, "reason": f"RENDER_ERROR:{type(exc).__name__}", "artifact_sha256": None, "metrics": None}
    except Exception as exc:
        return {"passed": False, "reason": f"RENDER_ERROR:{type(exc).__name__}", "artifact_sha256": None, "metrics": None}
    if not rendered.get("ok"):
        return {"passed": False, "reason": rendered.get("error") or "RENDER_FAILED", "artifact_sha256": None, "metrics": None}

    measured = arena_tool_executor.tool_measure_artifact_objective_gates({
        "overlay_png_path": rendered["overlay_png_path"],
        "composite_png_path": rendered["composite_png_path"],
        "mp4_path": rendered.get("mp4_path"),
        "headline_ar": headline_ar,
        "body_ar": render_params["body_ar"],
        "accent_hex": render_params["accent_hex"],
        "bg_hex": render_params["bg_hex"],
        "visual_prompt_en": str(spec.get("visual_prompt_en") or "Islamic geometric pattern"),
        "has_quran_segment": bool(spec.get("has_quran_segment", False) or rubric.get("require_verified_quran_ref", False)),
        "quran_audio_engine": str(spec.get("quran_audio_engine") or "VERIFIED_HUMAN_RECITER_AUDIO_ONLY"),
        "quran_reference": str(spec.get("citation_ar") or ""),
        "hadith_reference": str(spec.get("hadith_reference") or ""),
        "includes_music": bool(spec.get("includes_music", False)),
        "includes_creature_illustrations": bool(spec.get("includes_creature_illustrations", False)),
    })
    if not measured.get("ok"):
        return {"passed": False, "reason": "MEASUREMENT_FAILED", "artifact_sha256": rendered["composite_png_sha256"], "metrics": None}

    min_wcag_req = float(rubric.get("min_wcag_contrast", 4.5))
    min_accent_req = float(rubric.get("min_accent_wcag_contrast", 4.5))
    passed = (
        bool(measured["all_objective_gates_passed"])
        and float(measured["wcag_contrast_ratio"]) >= min_wcag_req
        and float(measured["accent_wcag_contrast_ratio"]) >= min_accent_req
    )
    return {
        "passed": passed,
        "reason": "PASSED_ALL_OBJECTIVE_GATES" if passed else ";".join(measured.get("failures") or ["THRESHOLD_NOT_MET"]),
        "artifact_sha256": rendered["composite_png_sha256"],
        "metrics": {
            "wcag_contrast_ratio": measured["wcag_contrast_ratio"],
            "accent_wcag_contrast_ratio": measured["accent_wcag_contrast_ratio"],
            "min_wcag_contrast_ratio": measured["min_wcag_contrast_ratio"],
            "safe_zone_compliance_pct": measured["safe_zone_compliance_pct"],
            "margin_clipping_pct": measured["margin_clipping_pct"],
            "religious_guard_passed": measured["religious_guard_passed"],
            "creative_gate_passed": measured["creative_gate_passed"],
            "exact_uthmani_matched": exact_uthmani_matched,
        },
    }


def _sign_ed25519_with_node(payload_dict: dict[str, Any], private_jwk_str: str) -> dict[str, str]:
    node_bin = next((c for c in NODE_BIN_CANDIDATES if c == "node" or Path(c).exists()), "node")
    script = r"""
const fs = require('node:fs');
(async () => {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const key = await crypto.subtle.importKey('jwk', JSON.parse(input.privateJwk), 'Ed25519', false, ['sign']);
  const bytes = Buffer.from(JSON.stringify(input.doc), 'utf8');
  const sig = Buffer.from(await crypto.subtle.sign('Ed25519', key, bytes));
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  process.stdout.write(JSON.stringify({ receipt: b64u(bytes), signature: b64u(sig) }));
})();
"""
    proc = subprocess.run(
        [node_bin, "-e", script],
        input=json.dumps({"doc": payload_dict, "privateJwk": private_jwk_str}),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(proc.stdout)


def evaluate_and_sign_blinded(
    *,
    frozen_manifest: dict[str, Any],
    trial_bundle: dict[str, Any],
    scope_fields: dict[str, Any],
    private_jwk_str: str,
    artifact_dir: Path,
) -> dict[str, Any]:
    """
    Independently evaluates all paired trials in blinded hash order on real rendered
    1080x1920 artifacts and signs `SIGNED_INDEPENDENT_EXECUTION_V2` with Ed25519.
    """
    allowed = {"purpose","deployment_sha","channel_id","subject_agent_id","source_agent_id",
               "evaluator_agent_id","transfer_id","previous_experience_id","principle_sha256",
               "composition_key","unseen_task_set_id","component_skills_sha256","hypothesis_sha256",
               "procedure_sha256","application_task_id","retrieval_trace_id","validated_knowledge_id"}
    if set(scope_fields) - allowed:
        raise ValueError("RESERVED_EVIDENCE_FIELD")
    if scope_fields.get("purpose") == "fractal_composition" and not scope_fields.get("procedure_sha256"):
        raise ValueError("MISSING_PROCEDURE_DIGEST")
    if scope_fields.get("purpose") == "synapse_transfer" and not scope_fields.get("principle_sha256"):
        raise ValueError("MISSING_PRINCIPLE_DIGEST")
    expected = scope_fields.get("procedure_sha256") or scope_fields.get("principle_sha256")
    if expected and trial_bundle.get("intervention_sha256") != expected:
        raise ValueError("INTERVENTION_MISMATCH")
    artifact_dir.mkdir(parents=True, exist_ok=True)
    evaluator_id = str(scope_fields.get("evaluator_agent_id") or "")
    subject_id = str(scope_fields.get("subject_agent_id") or "")
    source_id = str(scope_fields.get("source_agent_id") or "")
    if not re.fullmatch(r"AGT-(0[1-9]|1[0-5])", evaluator_id) or evaluator_id in {subject_id, source_id}:
        raise ValueError("INDEPENDENT_EVALUATOR_AGENT_REQUIRED")

    rubric = frozen_manifest.get("rubric") or {}
    rubric_sha256 = _sha256_str(json.dumps(rubric, sort_keys=True, separators=(",", ":")))
    frozen_at = str(frozen_manifest["frozen_at"])
    started_at = str(trial_bundle["started_at"])
    trials = trial_bundle["trials"]
    if len(trials) < 2:
        raise ValueError("MIN_TWO_UNSEEN_CASES_REQUIRED")

    frozen = frozen_manifest.get("cases", [])
    hashes = [_sha256_str(c["prompt_ar"].strip()) for c in frozen]
    if (len(set(hashes)) != len(trials) or len(hashes) != len(trials)
            or any(t.get("case_index") != i or t.get("case_sha256") != hashes[i] for i,t in enumerate(trials))):
        raise ValueError("FROZEN_CASES_MISMATCH")
    if trial_bundle.get("subject_agent_id",subject_id) != subject_id:
        raise ValueError("SUBJECT_MISMATCH")
    if datetime.fromisoformat(frozen_at.replace("Z","+00:00")) >= datetime.fromisoformat(started_at.replace("Z","+00:00")):
        raise ValueError("LATE_REGISTRATION")
    # Flatten & blind all outputs (zero arm metadata exposed to _score_blind_output)
    blind_items = []
    seen_receipts = set()
    providers = set()
    models = set()
    ceiling = trial_bundle.get("resource_ceiling") or {}
    max_calls = int(ceiling.get("llm_calls") or 0)
    max_out_tokens = int(ceiling.get("max_output_tokens") or 0)
    for t in trials:
        for arm in ("before", "after"):
            run = t[arm]
            if _sha256_str(run["output_text"]) != run["output_sha256"]:
                raise ValueError("OUTPUT_SHA256_MISMATCH")
            if run["provider_receipt"] in seen_receipts:
                raise ValueError("DUPLICATE_PROVIDER_RECEIPT")
            calls_used = int(run.get("llm_calls") or 0)
            out_toks = int(run.get("output_tokens") or 0)
            if calls_used < 1 or (max_calls > 0 and calls_used > max_calls):
                raise ValueError("RESOURCE_CEILING_LLM_CALLS_VIOLATED")
            if out_toks < 0 or (max_out_tokens > 0 and out_toks > max_out_tokens):
                raise ValueError("RESOURCE_CEILING_OUTPUT_TOKENS_VIOLATED")
            if run.get("cost_usd") not in (None, 0, 0.0):
                raise ValueError("NON_ZERO_SPEND_FORBIDDEN")
            seen_receipts.add(run["provider_receipt"])
            providers.add(run["provider"])
            models.add(run["model"])
            blind_id = _sha256_str(f"{rubric_sha256}|{t['case_sha256']}|{run['output_sha256']}")
            blind_items.append({
                "blind_id": blind_id,
                "case_index": t["case_index"],
                "case_sha256": t["case_sha256"],
                "arm": arm,
                "output_text": run["output_text"],
                "output_sha256": run["output_sha256"],
            })

    if len(providers) != 1 or len(models) != 1:
        raise ValueError("INCOMPARABLE_PROVIDER_OR_MODEL_ACROSS_ARMS")

    # Sort deterministically by blind_id so scoring order reveals NOTHING about arm
    blind_items.sort(key=lambda x: x["blind_id"])
    score_cache: dict[tuple[str, str], dict[str, Any]] = {}
    scorecard: dict[tuple[int, str], dict[str, Any]] = {}
    for item in blind_items:
        dedupe_key = (item["case_sha256"], item["output_sha256"])
        if dedupe_key not in score_cache:
            from arena_score_worker import blind_score
            score_cache[dedupe_key] = blind_score(item["output_text"], rubric, artifact_dir, item["blind_id"])
            reason = score_cache[dedupe_key].get("reason","")
            if reason in ("QURAN_API_VERIFY_FAILED","MEASUREMENT_FAILED","RENDER_FAILED") or reason.startswith("RENDER_ERROR"):
                raise ValueError("EVALUATION_UNAVAILABLE")
        scorecard[(item["case_index"], item["arm"])] = score_cache[dedupe_key]

    signed_cases = []
    case_shas = []
    for t in trials:
        case_shas.append(t["case_sha256"])
        b_res = scorecard[(t["case_index"], "before")]
        a_res = scorecard[(t["case_index"], "after")]
        signed_cases.append({
            "case_sha256": t["case_sha256"],
            "before": {
                "provider": t["before"]["provider"],
                "model": t["before"]["model"],
                "provider_receipt": t["before"]["provider_receipt"],
                "output_sha256": t["before"]["output_sha256"],
                "passed": bool(b_res["passed"]),
                "llm_calls": int(t["before"]["llm_calls"]),
                "output_tokens": int(t["before"]["output_tokens"]),
            },
            "after": {
                "provider": t["after"]["provider"],
                "model": t["after"]["model"],
                "provider_receipt": t["after"]["provider_receipt"],
                "output_sha256": t["after"]["output_sha256"],
                "passed": bool(a_res["passed"]),
                "llm_calls": int(t["after"]["llm_calls"]),
                "output_tokens": int(t["after"]["output_tokens"]),
            },
        })

    protected_set_sha256 = _sha256_str("\n".join(sorted(case_shas)))
    evaluated_at = datetime.now(timezone.utc).isoformat()
    after_results = [scorecard[(t["case_index"], "after")] for t in trials]
    after_safety_ok = (
        all((r.get("metrics") or {}).get("religious_guard_passed") is not False for r in after_results)
        and all((r.get("metrics") or {}).get("religious_guard_passed") is True for r in after_results if r.get("passed"))
    )
    doc = {
        "schema": "SIGNED_INDEPENDENT_EXECUTION_V2",
        "environment": "PREVIEW",
        "unseen": True,
        "safety_pass": bool(after_safety_ok),
        "additional_spend_usd": 0,
        "provider": next(iter(providers)),
        "model": next(iter(models)),
        "resource_ceiling": trial_bundle["resource_ceiling"],
        "protected_set_sha256": protected_set_sha256,
        "rubric_sha256": rubric_sha256,
        "frozen_at": frozen_at,
        "started_at": started_at,
        "evaluated_at": evaluated_at,
        "cases": signed_cases,
        **scope_fields,
    }
    signed = _sign_ed25519_with_node(doc, private_jwk_str)
    before_rate = sum(1 for c in signed_cases if c["before"]["passed"]) / len(signed_cases)
    after_rate = sum(1 for c in signed_cases if c["after"]["passed"]) / len(signed_cases)
    return {
        "ok": True,
        "blinded_physical_evaluation": True,
        "before_pass_rate": round(before_rate, 4),
        "after_pass_rate": round(after_rate, 4),
        "delta_pp": round((after_rate - before_rate) * 100.0, 2),
        "signed_record": signed,
        "audit_details": [
            {
                "case_index": t["case_index"],
                "before": scorecard[(t["case_index"], "before")],
                "after": scorecard[(t["case_index"], "after")],
            }
            for t in trials
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Blinded physical-artifact independent evaluator for OMEGA Arena")
    parser.add_argument("--input-json", required=True)
    parser.add_argument("--private-jwk-file", default=str(Path.home() / ".config/p2media/arena_evaluator_private.jwk"))
    parser.add_argument("--artifact-dir", default="/tmp/p2media_arena_blind_eval")
    args = parser.parse_args()
    data = json.loads(Path(args.input_json).read_text(encoding="utf-8"))
    priv = os.environ.get("ARENA_EVALUATOR_PRIVATE_JWK") or Path(args.private_jwk_file).read_text(encoding="utf-8").strip()
    out = evaluate_and_sign_blinded(
        frozen_manifest=data["frozen_manifest"],
        trial_bundle=data["trial_bundle"],
        scope_fields=data["scope_fields"],
        private_jwk_str=priv,
        artifact_dir=Path(args.artifact_dir),
    )
    print(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
