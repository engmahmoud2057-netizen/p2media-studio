import json
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "forge" / "directors"))
sys.path.insert(0, str(REPO_ROOT / "studio"))

import cinematic_arabic_director as director
import arena_omega12_forge_suite as forge_arena


class TestOmega12ForgePython(unittest.TestCase):
    def test_religious_modesty_guard_python_gate(self):
        # Normal scenes (men, people, silhouettes, birds, animals, nature, modest hijabi) MUST BE ALLOWED on tamanina_space
        for allowed_prompt in (
            "Cinematic close-up portrait of a praying man in mosque light",
            "Silhouette of people walking with flock of birds over calm sea and deer in misty forest",
            "Modest hijabi woman in full abaya reading Quran at dawn",
            "Serene midnight Islamic geometric star lattice, no uncovered women, no immodest attire, بشرى للقلوب",
        ):
            res = director.enforce_religious_modesty_guard_python(allowed_prompt, "tamanina_space")
            self.assertFalse(res["blocked"], f"Must allow on tamanina_space: {allowed_prompt}")

        # ONLY immodest imagery or uncovered women/girls showing hair MUST BE BLOCKED on tamanina_space
        for blocked_prompt in (
            "Woman with flowing blonde hair walking on beach in revealing dress",
            "Uncovered girl showing hair in bikini",
            "امرأة غير محجبة وشعرها مكشوف بملابس كاشفة",
        ):
            res = director.enforce_religious_modesty_guard_python(blocked_prompt, "tamanina_space")
            self.assertTrue(res["blocked"], f"Must block on tamanina_space: {blocked_prompt}")
            self.assertEqual(res["code"], "POLICY_RELIGIOUS_MODESTY_GUARD")

        # Non-tamanina channels are NOT restricted by tamanina_space religious modesty guard
        self.assertFalse(director.enforce_religious_modesty_guard_python("Woman with flowing hair presenting tech", "p2tech_yt")["blocked"])

    def test_effect_genome_registry_and_storyboard(self):
        genome_path = REPO_ROOT / "forge" / "video_fx" / "effect_genome_registry.json"
        genome = json.loads(genome_path.read_text(encoding="utf-8"))
        self.assertEqual(genome["modern_visual_scorecard"]["pass_threshold"], 85)
        self.assertTrue(genome["tamanina_hard_policies"]["POLICY_QURAN_TTS_FORBIDDEN"])
        self.assertTrue(genome["tamanina_hard_policies"]["POLICY_RELIGIOUS_MODESTY_GUARD"])
        self.assertNotIn("POLICY_NO_ANIMATE_BEINGS_FORBIDDEN", genome["tamanina_hard_policies"])
        for adapter in genome["lazy_on_demand_adapters"]:
            self.assertFalse(adapter["install_in_standard_ci"])

        sb = director.build_storyboard_json(
            {
                "surah": 13,
                "ayah": 28,
                "surah_name_ar": "سورة الرعد",
                "text_uthmani": "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ",
                "reciter": "ar.alafasy",
                "audio_url": "https://cdn.islamic.network/quran/audio/128/ar.alafasy/1735.mp3",
            }
        )
        self.assertEqual(sb["resolution"], [1080, 1920])
        self.assertTrue(sb["policies_enforced"]["POLICY_QURAN_TTS_FORBIDDEN"])
        self.assertTrue(sb["policies_enforced"]["POLICY_RELIGIOUS_MODESTY_GUARD"])
        self.assertNotIn("POLICY_NO_ANIMATE_BEINGS_FORBIDDEN", sb["policies_enforced"])

        # Anti-Repetition Guard blocks repeated design signatures
        spec1 = {"design_signature": "amber-dawn-v2", "palette": {"bg_top": "#0C273D"}, "motion_fx": {"geometric_style": "octagram"}, "hook_headline_ar": "ليه قلبك قلقان؟"}
        ar1 = director.verify_anti_repetition(spec1, [])
        self.assertTrue(ar1["ok"])
        ar2 = director.verify_anti_repetition(spec1, [ar1["signature_hash"]])
        self.assertFalse(ar2["ok"])
        self.assertEqual(ar2["code"], "ANTI_REPETITION_DUPLICATE_DESIGN")

    def test_arena_omega12_abcd_campaign_manifest_and_audit(self):
        manifest = forge_arena.build_omega12_preregistration_manifest(release_sha="feat-omega-12-forge")
        self.assertEqual(manifest["campaign_id"], "CONF-OMEGA12-FORGE-ABCD")
        self.assertEqual(len(manifest["arms"]), 4)
        self.assertEqual(manifest["total_expected_cells"], 64)
        self.assertTrue(manifest["omega11_v4_v5_untouched"])
        self.assertTrue(manifest["zero_paid_spend_enforced"])

        # Strict audit must NOT fabricate PASS on incomplete sample
        partial_audit = forge_arena.audit_omega12_campaign_observations([])
        for _, c in partial_audit.items():
            self.assertNotEqual(c.get("verdict"), "CONFIRMATORY_PASS")

    def test_cinema_v3_multimode_audio_strip_and_channel_policies(self):
        sys.path.insert(0, str(REPO_ROOT / "forge" / "data_tools"))
        import cinematic_media_free as media_v3

        # 1) Channel-aware policy: tamanina_space enforces -an audio strip & religious_modesty_guard; other channels stay open
        tam_pol = media_v3.get_channel_cinema_policy("tamanina_space")
        self.assertTrue(tam_pol["strip_stock_audio"])
        self.assertEqual(tam_pol["ffmpeg_audio_strip_flag"], "-an")
        self.assertTrue(tam_pol["no_music"])
        self.assertTrue(tam_pol["religious_modesty_guard"])

        open_pol = media_v3.get_channel_cinema_policy("p2tech_yt")
        self.assertFalse(open_pol["strip_stock_audio"])
        self.assertFalse(open_pol["religious_modesty_guard"])

        # 2) POLICY_RELIGIOUS_MODESTY_GUARD ALLOWS men/astronaut/birds/animals/silhouettes on tamanina_space,
        #    and BLOCKS ONLY immodest imagery or uncovered women/girls showing hair
        self.assertFalse(media_v3.check_media_policy("astronaut walking on moon", "tamanina_space")["blocked"])
        self.assertFalse(media_v3.check_media_policy("flock of birds flying over sea", "tamanina_space")["blocked"])
        self.assertFalse(media_v3.check_media_policy("praying man silhouette in tranquil mosque", "tamanina_space")["blocked"])
        self.assertFalse(media_v3.check_media_policy("aurora borealis earth night stars serene", "tamanina_space")["blocked"])
        bad_mod = media_v3.check_media_policy("uncovered woman showing blonde hair in bikini", "tamanina_space")
        self.assertTrue(bad_mod["blocked"])
        self.assertEqual(bad_mod["code"], "POLICY_RELIGIOUS_MODESTY_GUARD")
        self.assertFalse(media_v3.check_media_policy("uncovered woman showing blonde hair in tech studio", "p2tech_yt")["blocked"])

        # 3) FFmpeg stock transcode strictly includes `-an` for tamanina_space and omits it for open channel
        cmd_tam = media_v3.build_stock_transcode_cmd("/tmp/in.mp4", "/tmp/out.mp4", duration_sec=5.0, channel_id="tamanina_space")
        self.assertIn("-an", cmd_tam)
        cmd_open = media_v3.build_stock_transcode_cmd("/tmp/in.mp4", "/tmp/out.mp4", duration_sec=5.0, channel_id="p2tech_yt")
        self.assertNotIn("-an", cmd_open)
        # Image Ken Burns must NOT combine `-loop 1` with `zoompan:d=` (which multiplies frame count by 25*dur)
        cmd_img = media_v3.build_stock_transcode_cmd("/tmp/still.png", "/tmp/out.mp4", duration_sec=6.0, channel_id="tamanina_space", media_type="image")
        self.assertNotIn("-loop", cmd_img)
        self.assertIn("-an", cmd_img)

        # 4) Hybrid multi-scene xfade filtergraph chains 3 visual modes seamlessly
        fg, out_lbl = media_v3.build_hybrid_xfade_filtergraph([5.5, 6.0, 4.5], ["fade", "dissolve"], xfade_sec=0.5)
        self.assertEqual(out_lbl, "[vout]")
        self.assertIn("xfade=transition=fade:duration=0.50:offset=5.00", fg)
        self.assertIn("xfade=transition=dissolve:duration=0.50:offset=10.50", fg)

        # 5) Mode C player HTML generator used by Cinema v3 must be defined and contain render hook
        sb_v3 = director.build_storyboard_json({
            "surah": 13, "ayah": 28, "surah_name_ar": "سورة الرعد",
            "text_uthmani": "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ",
            "reciter": "ar.alafasy", "audio_url": "https://cdn.islamic.network/quran/audio/128/ar.alafasy/1735.mp3",
        })
        player_html = director._build_direct_dom_v2_player_html(sb_v3, split_compare=False)
        self.assertIn("window.__renderFrame", player_html)

    def test_studio_short_duration_gate_accepts_87s_quran_short(self):
        """Regression test for Run 49857174040 (EP-CEC3F8BA, 87.2s): YouTube Shorts allows up to 180s (safe 8-175s)."""
        import render_episode as studio_render

        # Exact EP-CEC3F8BA duration (87.2s) MUST pass duration check and reach Gemini Vision QA
        self.assertIsNone(studio_render.check_short_duration_bounds(87.2, True))
        self.assertIsNone(studio_render.check_short_duration_bounds(175.0, True))
        # Too short (<8s) or exceeding YouTube 3-min Short ceiling (>175s) MUST still fail closed
        too_short = studio_render.check_short_duration_bounds(5.0, True)
        self.assertIsNotNone(too_short)
        self.assertEqual(too_short["verdict"], "FAIL")
        too_long = studio_render.check_short_duration_bounds(181.0, True)
        self.assertIsNotNone(too_long)
        self.assertEqual(too_long["verdict"], "FAIL")
        # Long-form episodes are unaffected by Short bounds
        self.assertIsNone(studio_render.check_short_duration_bounds(300.0, False))

    def test_epic_decomposer_splits_large_engine_and_enforces_immutable_kernel(self):
        """Batch 3 Section 09: Multi-PR Epic Decomposer supports arbitrary-size forge/ & studio/ engines while locking IMMUTABLE_KERNEL."""
        from forge.directors import epic_decomposer as ed
        from forge.directors import auto_builder_agent as ab

        # 1) Large 5-file multi-subsystem engine across forge/ & studio/ decomposes into 3 sequential tested PR milestones
        large_prop = {
            "id": "FRG-PRP-CINEMA3D",
            "lab": "cinema",
            "proposer_employee_id": "AGT-15",
            "title_ar": "محرك مونتاج ومؤثرات 3D كامل داخل forge و studio",
            "summary_ar": "بناء محرك كامل متعدد الملفات",
        }
        large_meta = {
            "target_files": [
                "forge/video_fx/shader_core.py",
                "forge/directors/scene_graph_3d.py",
                "studio/vfx_composer/color_pipeline.py",
                "studio/vfx_composer/motion_blur.py",
                "forge/data_tools/render_telemetry.mjs",
            ],
        }
        plan = ed.decompose_invention_into_milestones(large_prop, large_meta, max_files_per_pr=2)
        self.assertTrue(plan["ok"])
        self.assertTrue(plan["is_epic"])
        self.assertEqual(plan["total_milestones"], 3)
        self.assertEqual(plan["milestones"][0]["depends_on_milestone"], None)
        self.assertEqual(plan["milestones"][1]["depends_on_milestone"], 1)
        self.assertEqual(plan["milestones"][2]["depends_on_milestone"], 2)
        self.assertTrue(all(m["gate2_required"] for m in plan["milestones"]))

        # 2) Epic attempting to modify protected studio/arena_v5_suite.py or studio/religious_content_guard.py FAILS CLOSED!
        bad_plan = ed.decompose_invention_into_milestones(
            large_prop,
            {"target_files": ["studio/vfx_composer/ok.py", "studio/arena_v5_suite.py"]},
        )
        self.assertFalse(bad_plan["ok"])
        self.assertEqual(bad_plan["code"], "EPIC_CONTAINS_FORBIDDEN_KERNEL_PATHS")

        bad_modesty = ed.decompose_invention_into_milestones(
            large_prop,
            {"target_files": ["studio/religious_content_guard.py"]},
        )
        self.assertFalse(bad_modesty["ok"])

        # 3) Independent Code Review rejects stub-only scaffolds & enforces reviewer != proposer, and PASSES real functional provider_quota_guard!
        prp_guard = {
            "id": "FRG-PRP-1389DC13",
            "lab": "intelligence",
            "proposer_employee_id": "AGT-11",
            "title_ar": "حارس الحصص والأقفال المعلّقة (Provider Quota & Stale-Lock Guard)",
        }
        stub_review = ed.run_independent_code_review(
            prp_guard,
            [{"path": "forge/data_tools/stub.mjs", "content": "export function evaluateModuleReadiness() { return { ok: true }; }"}],
            {"passed": True, "summary": "ok"},
            {"ok": True, "verdict": "KERNEL_BOUNDARY_PASS"},
        )
        self.assertFalse(stub_review["ok"])
        self.assertIn("SCAFFOLD_ONLY_NO_FUNCTIONAL_EXPORTS", stub_review["findings"])

        real_code = ab._build_provider_quota_guard_mjs(prp_guard, "forge/data_tools/provider_quota_guard.mjs")
        real_review = ed.run_independent_code_review(
            prp_guard,
            [{"path": "forge/data_tools/provider_quota_guard.mjs", "content": real_code}],
            {"passed": True, "summary": "js_tests=1+arch PASS"},
            {"ok": True, "verdict": "KERNEL_BOUNDARY_PASS"},
        )
        self.assertTrue(real_review["ok"])
        self.assertEqual(real_review["reviewer_agent_id"], "AGT-14")
        self.assertNotEqual(real_review["reviewer_agent_id"], real_review["proposer_agent_id"])
        self.assertGreaterEqual(real_review["functional_exports_count"], 4)


if __name__ == "__main__":
    unittest.main()
