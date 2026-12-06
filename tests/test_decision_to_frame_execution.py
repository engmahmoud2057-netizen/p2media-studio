#!/usr/bin/env python3
"""
End-to-End Execution & Decision-to-Frame Traceability Test Suite for P2Media V4.5:
Proves with REAL execution (not paper reports!):
  1. Every dynamic scene sends AGT-15's exact prompt & director_shot to /api/scene-image (FLUX.2 Klein 4B).
  2. When quota runs out mid-episode (HTTP 429 BUDGET_BLOCKED at Scene 3):
       - Production HALTS immediately via QuotaExhaustedPauseError (ZERO static reference/office photo fallback!)
       - Scenes 1 & 2 are saved cleanly in checkpoints/{ep_id}/ + paused_job.json.
  3. After quota resets:
       - Scenes 1 & 2 RESUME from saved checkpoints with ZERO duplicate FLUX calls!
       - Scenes 3 & 4 generate fresh unique scenes via FLUX.
       - Every scene has a unique SHA-256 hash & is_reference_photo_used_as_final == False.
  4. Gate 1 HARD FAILS if a static reference/podcast portrait or unjustified duplicate image ever sneaks into a dynamic story!
  5. build_decision_trace_report verifies every agent's decision -> runtime execution -> final MP4 artifact!
"""
from __future__ import annotations

import base64
import http.server
import io
import json
import os
import shutil
import socketserver
import sys
import tempfile
import threading
import wave
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "studio"))

import animate_zozo_scene as azs
from quality_gates import evaluate_character_identity_gate, run_all_six_hard_gates
from render_episode import build_decision_trace_report


def _make_dummy_wav(path: Path, dur_sec: float = 2.0, sr: int = 24000) -> None:
    t = np.arange(int(dur_sec * sr), dtype=np.float32) / sr
    sig = (0.28 * np.sin(2.0 * np.pi * 240.0 * t) * (0.5 + 0.5 * np.sin(2.0 * np.pi * 4.5 * t))).astype(np.float32)
    pcm = np.round(np.clip(sig, -0.95, 0.95) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def _make_unique_scene_jpeg(scene_idx: int, char_id: str) -> bytes:
    """Generates a distinct realistic-sized 576x1024 scene image whose central ROI matches character fur DNA."""
    bg_colors = [(22, 34, 68), (68, 38, 22), (24, 58, 46), (52, 24, 58)]
    im = Image.new("RGB", (576, 1024), bg_colors[scene_idx % len(bg_colors)])
    dr = ImageDraw.Draw(im)
    # Distinct background decor geometry per scene
    dr.rectangle([40 + scene_idx * 30, 80, 520 - scene_idx * 20, 260], fill=(90 + scene_idx * 30, 120, 160))
    # Character face-core ROI matching canonical fur colors (dark for sambo, ginger-white for bondoq, calico for zozo, cream/brown for tota)
    face_fill = {
        "sambo": (18, 18, 22),
        "bondoq": (218, 132, 54),
        "zozo": (225, 190, 145),
        "tota": (215, 200, 180),
    }.get(char_id, (180, 150, 120))
    dr.ellipse([150, 260, 426, 650], fill=face_fill)
    dr.ellipse([215, 395, 255, 430], fill=(235, 220, 60))
    dr.ellipse([320, 395, 360, 430], fill=(235, 220, 60))
    # Ensure > 10KB payload
    rng = np.random.default_rng(100 + scene_idx)
    arr = np.clip(np.array(im, dtype=np.int16) + rng.integers(-6, 7, size=(1024, 576, 3)), 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def main() -> int:
    state: dict[str, Any] = {
        "quota_limit_calls": 2,
        "calls_received": [],
    }

    class MockFluxHandler(http.server.BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            state["calls_received"].append(body)
            if len(state["calls_received"]) > state["quota_limit_calls"]:
                self.send_response(429)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({
                    "ok": False,
                    "state": "BUDGET_BLOCKED",
                    "reason": "Daily 90% free ceiling reached (9000/9000 neurons) — halt and pause!",
                }).encode("utf-8"))
                return
            sc_i = int(body.get("scene_index", 0))
            cid = str(body.get("character_id", "zozo"))
            jpg_bytes = _make_unique_scene_jpeg(sc_i, cid)
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({
                "ok": True,
                "model": "@cf/black-forest-labs/flux-2-klein-4b",
                "license": "Apache-2.0",
                "reference_used": True,
                "reference_role": "identity_conditioning_only",
                "character_manifest": body.get("character_ids") or [cid],
                "prompt_sha256": f"sha_scene_{sc_i:02d}_verified",
                "prompt_sent_preview": str(body.get("scene_image_prompt_en") or "")[:200],
                "director_shot_applied": {"has_location": True, "has_pose": True, "has_camera_angle": True},
                "neurons_estimated": 109.57,
                "budget_remaining_90pct": 8890.43 - sc_i * 109.57,
                "image_base64": base64.b64encode(jpg_bytes).decode("ascii"),
            }).encode("utf-8"))

    httpd = socketserver.TCPServer(("127.0.0.1", 0), MockFluxHandler)
    port = httpd.server_address[1]
    srv_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    srv_thread.start()

    tmp_dir = Path(tempfile.mkdtemp(prefix="p2media_trace_test_"))
    old_base = os.environ.get("CREATOR_OS_BASE_URL")
    old_key = os.environ.get("STUDIO_BRIDGE_KEY")
    old_gkey = os.environ.get("GEMINI_API_KEY")
    try:
        os.environ["CREATOR_OS_BASE_URL"] = f"http://127.0.0.1:{port}"
        os.environ["STUDIO_BRIDGE_KEY"] = "test-bridge-key"
        os.environ["GEMINI_API_KEY"] = ""  # deterministic local landmarks without external API calls
        azs._CF_FLUX_EXHAUSTED = False
        azs._CF_FLUX_LAST_REASON = ""

        episode_id = "EP-TRACE-EXEC-01"
        ckpt_dir = tmp_dir / "checkpoints" / episode_id
        scenes_spec = [
            {
                "character_id": "zozo", "character": "زوزو", "locked_voice": "Aoede",
                "voiceover": "يا عبده شغّل الإيقاع المسرح كله مستنينا!",
                "director_plan": {
                    "episode_mode": "dynamic_story_world",
                    "location_name_ar": "مسرح سطح النيل بالليل",
                    "location_prompt_en": "Neon Cairo rooftop stage overlooking the Nile at night",
                    "wardrobe_and_props": "tiny sparkling gold scarf",
                    "pose": "confident_dancing_stance",
                    "physical_action": "Zozo grooves under Cairo stage lights",
                    "expression": "excited", "emotion": "happiness",
                    "gaze_direction": "right", "camera_angle": "low_angle_heroic", "shot_type": "medium",
                    "image_prompt": "Calico cat Zozo dancing energetically on neon Cairo rooftop stage with golden scarf, low angle",
                },
            },
            {
                "character_id": "bondoq", "character": "بندق", "locked_voice": "Charon",
                "voiceover": "ألو يا فندم أنا عبده مدير أعمال الفنانة زوزو!",
                "director_plan": {
                    "episode_mode": "dynamic_story_world",
                    "location_name_ar": "كواليس المسرح",
                    "location_prompt_en": "Backstage greenroom with warm vanity mirrors and cables",
                    "wardrobe_and_props": "tiny manager lanyard and smartphone",
                    "pose": "holding_phone_negotiating",
                    "physical_action": "Bondoq negotiates backstage on smartphone",
                    "expression": "smug", "emotion": "sarcasm",
                    "gaze_direction": "left", "camera_angle": "over_shoulder_three_quarter", "shot_type": "medium",
                    "image_prompt": "Ginger-white cat Bondoq holding smartphone backstage negotiating smugly",
                },
            },
            {
                "character_id": "sambo", "character": "سمبو", "locked_voice": "Puck",
                "voiceover": "يا نهار أبيض السماعة فصلت والمولد ولّع!",
                "director_plan": {
                    "episode_mode": "dynamic_story_world",
                    "location_name_ar": "خيمة الصوتيات",
                    "location_prompt_en": "Cairo rooftop audio mixer booth with blinking red LEDs",
                    "wardrobe_and_props": "oversized studio headphones around neck",
                    "pose": "panicked_crouch_wide_eyes",
                    "physical_action": "Sambo panics next to smoking audio mixer",
                    "expression": "scared", "emotion": "fear",
                    "gaze_direction": "camera", "camera_angle": "eye_level_tight", "shot_type": "closeup",
                    "image_prompt": "Jet-black chubby cat Sambo panicking wide-eyed beside rooftop audio mixer",
                },
            },
            {
                "character_id": "tota", "character": "توتة", "locked_voice": "Leda",
                "voiceover": "أنا قلتلكم من الأول الحفلة دي هتبقى ترند!",
                "director_plan": {
                    "episode_mode": "dynamic_story_world",
                    "location_name_ar": "شرفة الـ VIP",
                    "location_prompt_en": "Chic VIP balcony lounge with fairy lights above Cairo",
                    "wardrobe_and_props": "velvet cushion and fancy espresso cup",
                    "pose": "lounging_elegantly_smirking",
                    "physical_action": "Tota watches chaos calmly from VIP balcony",
                    "expression": "smug", "emotion": "sarcasm",
                    "gaze_direction": "camera", "camera_angle": "slightly_high_establishing", "shot_type": "wide",
                    "image_prompt": "Seal-point Siamese cat Tota lounging elegantly on VIP balcony overlooking Cairo",
                },
            },
        ]

        wavs = []
        for i in range(4):
            wp = tmp_dir / f"s{i}.wav"
            _make_dummy_wav(wp, dur_sec=1.6)
            wavs.append(wp)

        # === PHASE 1: RUN UNTIL QUOTA HITS AT SCENE 3 -> MUST HALT & SAVE CHECKPOINTS (NO STATIC FALLBACK!) ===
        paused_hit = False
        metas_phase1: list[dict[str, Any]] = []
        for idx, sc in enumerate(scenes_spec):
            m: dict[str, Any] = {}
            try:
                azs.render_animated_zozo_scene(
                    character_id=sc["character_id"],
                    theme="cairo_rooftop_stage",
                    wav_path=wavs[idx],
                    duration_sec=1.6,
                    out_mp4=tmp_dir / f"p1_s{idx}.mp4",
                    is_vertical=True,
                    fps=30,
                    scene_idx=idx,
                    scene_image_prompt_en=sc["director_plan"]["image_prompt"],
                    voiceover=sc["voiceover"],
                    director_plan=sc["director_plan"],
                    episode_id=episode_id,
                    meta_out=m,
                    checkpoint_dir=ckpt_dir,
                )
                metas_phase1.append(m)
            except azs.QuotaExhaustedPauseError as qerr:
                paused_hit = True
                assert qerr.scene_idx == 2, f"Expected quota pause at scene index 2, got {qerr.scene_idx}"
                break

        assert paused_hit, "FAIL: Pipeline did NOT halt on HTTP 429 BUDGET_BLOCKED!"
        assert len(metas_phase1) == 2, f"Expected exactly 2 completed scenes before pause, got {len(metas_phase1)}"
        assert (ckpt_dir / "scene_0.gen.jpg").exists() and (ckpt_dir / "scene_1.gen.jpg").exists()
        assert not (ckpt_dir / "scene_2.gen.jpg").exists()
        # Verify director_shot actually reached /api/scene-image HTTP payload!
        assert state["calls_received"][0]["director_shot"]["wardrobe_and_props"] == "tiny sparkling gold scarf"
        assert state["calls_received"][1]["director_shot"]["camera_angle"] == "over_shoulder_three_quarter"
        print("[PASS 1] Quota pause halted cleanly at Scene 3 with ZERO static reference fallback & preserved Scenes 1-2 checkpoints!")

        # === PHASE 2: SIMULATE QUOTA RESET -> RESUME FROM CHECKPOINT (ZERO DUPLICATE FLUX CALLS FOR SCENES 1-2!) ===
        azs._CF_FLUX_EXHAUSTED = False
        azs._CF_FLUX_LAST_REASON = ""
        calls_before_resume = len(state["calls_received"])  # 3 (scene 0, scene 1, blocked scene 2)
        state["quota_limit_calls"] = 10

        metas_final: list[dict[str, Any]] = []
        scene_imgs_for_gate: list[tuple[str, Path]] = []
        visual_providers: list[str] = []
        for idx, sc in enumerate(scenes_spec):
            m = {}
            azs.render_animated_zozo_scene(
                character_id=sc["character_id"],
                theme="cairo_rooftop_stage",
                wav_path=wavs[idx],
                duration_sec=1.6,
                out_mp4=tmp_dir / f"p2_s{idx}.mp4",
                is_vertical=True,
                fps=30,
                scene_idx=idx,
                scene_image_prompt_en=sc["director_plan"]["image_prompt"],
                voiceover=sc["voiceover"],
                director_plan=sc["director_plan"],
                episode_id=episode_id,
                meta_out=m,
                checkpoint_dir=ckpt_dir,
            )
            metas_final.append(m)
            scene_imgs_for_gate.append((sc["character_id"], Path(m["scene_image_path"])))
            visual_providers.append(m["visual_provider"])

        calls_after_resume = len(state["calls_received"])
        assert calls_after_resume - calls_before_resume == 2, (
            f"Expected ONLY 2 new FLUX calls (Scenes 3 & 4), got {calls_after_resume - calls_before_resume}!"
        )
        assert metas_final[0]["resumed_from_checkpoint"] is True
        assert metas_final[1]["resumed_from_checkpoint"] is True
        assert metas_final[2]["visual_provider"] == "cloudflare_flux2_klein_4b"
        assert metas_final[3]["visual_provider"] == "cloudflare_flux2_klein_4b"
        hashes = {m["scene_image_sha256"] for m in metas_final}
        assert len(hashes) == 4, f"Expected 4 unique generated scene images, got {len(hashes)}"
        assert all(m["is_reference_photo_used_as_final"] is False for m in metas_final)
        print(f"[PASS 2] Resumed cleanly! Scenes 1-2 reused checkpoints (0 duplicate calls), Scenes 3-4 generated fresh -> 4 unique SHA256 hashes: {sorted(hashes)}")

        # === PHASE 3: GATE 1 MUST HARD-FAIL STATIC REFERENCE PORTRAITS & UNJUSTIFIED DUPLICATES ===
        ep_obj = {
            "id": episode_id,
            "format": "short",
            "dialect": "egyptian",
            "title_ar": "الفنانة زوزو وعبده على مسرح النيل",
            "ypp_score": 100,
            "ypp_verdict": "MONETIZATION_SAFE",
            "seo": {"youtube_tags": ["عائلة زوزو"], "youtube_hashtags": ["#shorts"]},
            "script": {
                "director_storyboard": {"episode_mode": "dynamic_story_world"},
                "scenes": scenes_spec,
            },
        }
        # 3a) Valid 4 unique generated scenes -> PASS!
        g1_ok = evaluate_character_identity_gate(scene_imgs_for_gate, episode=ep_obj, visual_providers=visual_providers)
        assert g1_ok["passed"] is True, f"Valid generated scenes failed Gate 1: {g1_ok}"

        # 3b) Static podcast desk reference photo injected in dynamic_story_world -> MUST HARD FAIL!
        static_ref = ROOT / "studio" / "puppets" / "zozo_podcast" / "zozo.jpg"
        g1_ref_fail = evaluate_character_identity_gate(
            [("zozo", static_ref), *scene_imgs_for_gate[1:]],
            episode=ep_obj,
            visual_providers=["canonical_studio_portrait", *visual_providers[1:]],
        )
        assert g1_ref_fail["passed"] is False, "FAIL: Gate 1 allowed static studio portrait in dynamic_story_world!"
        assert any("static reference/studio photo" in msg for msg in g1_ref_fail["hard_failures"])

        # 3c) Duplicate image across Scene 1 & Scene 2 WITHOUT reuse_justification_ar -> MUST HARD FAIL!
        g1_dup_fail = evaluate_character_identity_gate(
            [("zozo", scene_imgs_for_gate[0][1]), ("bondoq", scene_imgs_for_gate[0][1])],
            episode=ep_obj,
            visual_providers=["cloudflare_flux2_klein_4b", "cloudflare_flux2_klein_4b"],
        )
        assert g1_dup_fail["passed"] is False, "FAIL: Gate 1 allowed unjustified duplicate image across scenes!"
        assert any("duplicated exact image" in msg for msg in g1_dup_fail["hard_failures"])
        print("[PASS 3] Gate 1 HARD-FAILED static reference portrait AND unjustified duplicate scene image, while PASSING 4 unique FLUX scenes!")

        # === PHASE 4: BUILD FULL DECISION-TO-FRAME TRACEABILITY REPORT ===
        render_meta = {
            "tts_engines": ["gemini-3.8-flash-tts"] * 4,
            "visual_providers": visual_providers,
            "scene_traces": [
                {
                    "scene_index": i,
                    "character_id": scenes_spec[i]["character_id"],
                    "locked_voice": scenes_spec[i]["locked_voice"],
                    "voiceover_spoken": scenes_spec[i]["voiceover"],
                    "director_plan_in": scenes_spec[i]["director_plan"],
                    "execution_proof": {
                        "visual_provider": metas_final[i]["visual_provider"],
                        "is_reference_photo_used_as_final": metas_final[i]["is_reference_photo_used_as_final"],
                        "resumed_from_checkpoint": metas_final[i]["resumed_from_checkpoint"],
                        "scene_image_sha256": metas_final[i]["scene_image_sha256"],
                        "flux_receipt": metas_final[i]["flux_receipt"],
                    },
                }
                for i in range(4)
            ],
        }
        trace = build_decision_trace_report(
            ep_obj,
            tmp_dir / "p2_s0.mp4",
            render_meta,
            {"can_export_publish": True},
            {"overall_passed": True, "hard_failures": [], "gates": {"character_identity": g1_ok, "audio": {"passed": True}, "final_technical": {"metrics": {"width": 1080, "height": 1920, "fps": 30.0}}}},
        )
        assert trace["agents_execution_trace"]["AGT-05_yara_identity"]["any_reference_photo_used_as_final"] is False
        assert trace["agents_execution_trace"]["AGT-15_malek_director"]["all_dynamic_scenes_generated"] is True
        assert len(trace["agents_execution_trace"]["AGT-15_malek_director"]["unique_scene_hashes"]) == 4
        print("[PASS 4] End-to-End Decision-to-Frame Traceability Report verified across all agents!")
        return 0
    finally:
        httpd.shutdown()
        httpd.server_close()
        shutil.rmtree(tmp_dir, ignore_errors=True)
        if old_base is None:
            os.environ.pop("CREATOR_OS_BASE_URL", None)
        else:
            os.environ["CREATOR_OS_BASE_URL"] = old_base
        if old_key is None:
            os.environ.pop("STUDIO_BRIDGE_KEY", None)
        else:
            os.environ["STUDIO_BRIDGE_KEY"] = old_key
        if old_gkey is None:
            os.environ.pop("GEMINI_API_KEY", None)
        else:
            os.environ["GEMINI_API_KEY"] = old_gkey


if __name__ == "__main__":
    raise SystemExit(main())
