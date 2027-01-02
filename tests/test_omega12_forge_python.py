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
        self.assertIsNone(studio_render.check_short_duration_bounds(180.0, True))
        self.assertIsNone(studio_render.check_short_duration_bounds(5.0, True))
        too_short = studio_render.check_short_duration_bounds(0.0, True)
        self.assertIsNotNone(too_short)
        self.assertEqual(too_short["verdict"], "FAIL")
        too_long = studio_render.check_short_duration_bounds(181.0, True)
        self.assertIsNotNone(too_long)
        self.assertEqual(too_long["verdict"], "FAIL")
        # Long-form episodes are unaffected by Short bounds
        self.assertIsNone(studio_render.check_short_duration_bounds(300.0, False))
        self.assertTrue(too_long["requires_format_review"])
        self.assertTrue(studio_render.check_short_duration_bounds(180.01, True)["requires_format_review"])
        self.assertFalse(studio_render.short_has_closing({"format": "short", "script": {"scenes": []}}))
        last = {"voiceover": "نهاية. اللهم صلِّ وسلِّم على نبينا محمد."}
        ep = {"format": "short", "script": {"scenes": [last]}}
        self.assertTrue(studio_render.short_has_closing(ep))
        last["voiceover"] += " وبعد ذلك"
        self.assertFalse(studio_render.short_has_closing(ep))
        ep["format"] = "long"
        self.assertTrue(studio_render.short_has_closing(ep))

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

    def test_batch1_cinema_debug_text_stripped_and_topic_relevance_stock_filter(self):
        """Batch 1 Section 05: Strip internal debug text (Cinema Lab v3) & reject off-topic clips (indoor cats on Quran verses) while preserving POLICY_RELIGIOUS_MODESTY_GUARD."""
        sys.path.insert(0, str(REPO_ROOT / "forge" / "data_tools"))
        import cinematic_media_free as media_v3
        import engine_b_stock_footage as engine_b

        # 1) Viewer-facing overlay HTML must NEVER expose internal debug labels (`Cinema Lab v3`, `OMEGA 12`)
        ov_html = director.build_transparent_arabic_overlay_html(
            badge_ar="✦ سورة الرعد • Cinema Lab v3 ✦",
            main_ar="﴿ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ ﴾",
            sub_ar="تلاوة: مشاري راشد العفاسي",
            brand_label_ar="مساحة طمأنينة • Cinema Lab v3",
            is_ayah=True,
        )
        self.assertIn("مساحة طمأنينة", ov_html)
        self.assertNotIn("Cinema Lab", ov_html)
        self.assertNotIn("v3", ov_html)
        self.assertNotIn("OMEGA 12", ov_html)

        # 2) Off-topic indoor cat / party / unrelated tag-spam clips MUST be rejected on Quran / tamanina_space scenes
        cat_chk = media_v3.check_stock_topic_relevance(
            "calm sunrise mountain clouds peaceful golden light",
            "cute fluffy tabby cat sleeping on living room sofa indoor pet",
            channel_id="tamanina_space",
            is_quran_scene=True,
        )
        self.assertTrue(cat_chk["blocked"])
        self.assertEqual(cat_chk["code"], "OFF_TOPIC_STOCK_CLIP_REJECTED")

        party_chk = media_v3.check_stock_topic_relevance(
            "mosque architecture golden sunrise light",
            "nightclub disco party dj remix drinks",
            channel_id="tamanina_space",
            is_quran_scene=False,
        )
        self.assertTrue(party_chk["blocked"])
        self.assertEqual(party_chk["code"], "OFF_TOPIC_STOCK_CLIP_REJECTED")

        # 3) Topic-relevant serene nature, birds flying at dawn, and praying man silhouettes MUST PASS (NO blanket animate-beings ban!)
        for good_clip in (
            "flock of birds soaring over calm golden sunrise ocean waves",
            "praying man silhouette in tranquil mosque courtyard dawn light",
            "gentle rain drops on dark window night peaceful reflection",
            "aurora borealis stars night sky earth space",
        ):
            ok_chk = media_v3.check_stock_topic_relevance(
                "calm sunrise ocean peaceful",
                good_clip,
                channel_id="tamanina_space",
                is_quran_scene=True,
            )
            self.assertFalse(ok_chk["blocked"], f"Must allow topic-relevant clip: {good_clip} -> {ok_chk}")

        # 4) Uncovered woman / immodest attire STILL blocked by POLICY_RELIGIOUS_MODESTY_GUARD
        mod_chk = media_v3.check_stock_topic_relevance(
            "calm ocean waves sunset",
            "woman with flowing blonde hair walking on sunset ocean beach",
            channel_id="tamanina_space",
            is_quran_scene=False,
        )
        self.assertTrue(mod_chk["blocked"])
        self.assertEqual(mod_chk["code"], "POLICY_RELIGIOUS_MODESTY_GUARD")

        # 5) engine_b_stock_footage.filter_candidates_by_topic_relevance rejects indoor cat BEFORE download/render
        cands = [
            engine_b.LicensedMediaCandidate(
                provider="pixabay", media_type="video", asset_id="px_cat",
                title="indoor tabby cat on couch", source_url="https://pixabay.com/videos/cat-1/",
                download_url="https://cdn.pixabay.com/video/cat.mp4", license_name="Pixabay",
                license_url="https://pixabay.com/service/license-summary/", creator_attribution="u1",
                width=1080, height=1920, duration_sec=6.0, query_used="calm sunrise mountain clouds",
            ),
            engine_b.LicensedMediaCandidate(
                provider="pixabay", media_type="video", asset_id="px_dawn",
                title="misty sunrise mountain clouds golden light", source_url="https://pixabay.com/videos/dawn-2/",
                download_url="https://cdn.pixabay.com/video/dawn.mp4", license_name="Pixabay",
                license_url="https://pixabay.com/service/license-summary/", creator_attribution="u2",
                width=1080, height=1920, duration_sec=6.0, query_used="calm sunrise mountain clouds",
            ),
        ]
        kept, rejected = engine_b.filter_candidates_by_topic_relevance(cands, channel_id="tamanina_space", is_quran_scene=True)
        self.assertEqual([c.asset_id for c in kept], ["px_dawn"])
        self.assertEqual([r["asset_id"] for r in rejected], ["px_cat"])
        self.assertEqual(rejected[0]["code"], "OFF_TOPIC_STOCK_CLIP_REJECTED")

    def test_batch1_studio_free_visual_mode_genome_and_vision_self_repair_fallback(self):
        """Batch 1 Section 05: Free AGT-15 visual mode selection (never forces hybrid), Effect Genome Registry, and Vision Self-Repair max-3 + champion fallback."""
        import render_episode as studio_render

        # 1) Effect Genome Registry loads cleanly into Studio production with POLICY_RELIGIOUS_MODESTY_GUARD
        reg = studio_render.load_cinema_effect_genome_registry()
        self.assertEqual(reg["registry_id"], "OMEGA-12-CINEMA-EFFECT-GENOME")
        self.assertEqual(reg["pass_threshold"], 85.0)
        self.assertTrue(reg["tamanina_hard_policies"]["POLICY_RELIGIOUS_MODESTY_GUARD"])
        self.assertIn("warm_amber_calm_lut", reg["genomes_by_id"])
        self.assertIn("kinetic_arabic_editorial_rtl", reg["genomes_by_id"])

        # 2) AGT-15 can freely pick ANY visual mode without ever being forced into hybrid
        for req_mode, exp_mode, exp_eng in (
            ("pure_stock_4k", "pure_stock_4k", "engine_b_stock_footage"),
            ("pure_flux", "pure_flux", "flux_ai_scenic"),
            ("pure_typography_canvas", "pure_typography_canvas", "engine_c_motion_board"),
            ("hybrid", "hybrid", "engine_d_hybrid"),
        ):
            plan = studio_render.resolve_episode_visual_mode({"script": {"visual_mode": req_mode}})
            self.assertEqual(plan["visual_mode"], exp_mode)
            self.assertEqual(plan["production_engine"], exp_eng)
            self.assertFalse(plan["forced_hybrid"])

        # 3) Vision Self-Repair succeeds honestly on iteration 2 with distinct strategies
        scores_pass = [74.0, 81.0, 89.5]
        eval_calls = []
        seen_strategies = []

        def fake_eval_pass(art):
            sc = scores_pass[len(eval_calls)]
            eval_calls.append(art["tag"])
            return {
                "ok": True,
                "status": "VISION_QA_PASS" if sc >= 85.0 else "VISION_QA_BELOW_THRESHOLD",
                "passed": sc >= 85.0,
                "total_score": sc,
                "immodest_content_detected": False,
                "provider": "google_gemini",
                "model": "gemini-3.8-flash",
                "defects": ["low contrast"] if sc < 85.0 else [],
            }

        def fake_repair(iter_num, strategy, defects, champ):
            seen_strategies.append(strategy)
            return {"tag": f"repair_{iter_num}_{strategy}"}

        res_pass = studio_render.run_cinema_vision_self_repair_loop(
            {"tag": "champion"},
            evaluate_fn=fake_eval_pass,
            repair_render_fn=fake_repair,
            min_score=85.0,
            max_repairs=3,
        )
        self.assertTrue(res_pass["passed"])
        self.assertEqual(res_pass["status"], "VISION_SELF_REPAIR_PASS")
        self.assertEqual(res_pass["total_score"], 89.5)
        self.assertEqual(res_pass["repair_iterations_executed"], 2)
        self.assertEqual(len(set(seen_strategies)), 2)
        self.assertFalse(res_pass["fallback_to_champion_used"])

        # 4) Vision Self-Repair runs max 3 distinct repairs & restores Production champion when all fail (NEVER manipulates scores!)
        restored = {"called": False}
        fail_strategies = []
        res_fallback = studio_render.run_cinema_vision_self_repair_loop(
            {"tag": "qualified_champion"},
            evaluate_fn=lambda art: {
                "ok": True,
                "status": "VISION_QA_BELOW_THRESHOLD",
                "passed": False,
                "total_score": 78.0 if art["tag"] == "qualified_champion" else 76.0,
                "immodest_content_detected": False,
                "defects": ["weak framing"],
            },
            repair_render_fn=lambda i, st, d, c: (fail_strategies.append(st) or {"tag": f"cand_{i}"}),
            restore_champion_fn=lambda: restored.__setitem__("called", True),
            min_score=85.0,
            max_repairs=3,
        )
        self.assertFalse(res_fallback["passed"])
        self.assertEqual(res_fallback["status"], "CHAMPION_FALLBACK_PRESERVED_BELOW_THRESHOLD")
        self.assertEqual(res_fallback["repair_iterations_executed"], 3)
        self.assertEqual(len(set(fail_strategies)), 3)
        self.assertTrue(res_fallback["fallback_to_champion_used"])
        self.assertTrue(restored["called"])
        self.assertEqual(res_fallback["active_artifact"]["tag"], "qualified_champion")
        self.assertEqual(res_fallback["total_score"], 78.0)

        # 5) DEFERRED_GEMINI_429 exits immediately with 0 repairs and NEVER fabricates PASS
        res_429 = studio_render.run_cinema_vision_self_repair_loop(
            {"tag": "qualified_champion"},
            evaluate_fn=lambda art: {"ok": False, "status": "DEFERRED_GEMINI_429", "passed": False, "total_score": None},
            repair_render_fn=lambda *a: (_ for _ in ()).throw(AssertionError("Must not repair on 429")),
            min_score=85.0,
            max_repairs=3,
        )
        self.assertFalse(res_429["passed"])
        self.assertEqual(res_429["status"], "DEFERRED_GEMINI_429")
        self.assertEqual(res_429["repair_iterations_executed"], 0)
        self.assertIsNone(res_429["total_score"])

    def test_auto_builder_ci_red_self_repair_helpers_and_3_attempt_cap(self):
        """PR CI RED -> Auto-Builder Self-Repair loop helpers: branch ID extraction, zero-bypass check-run evaluation, and <= 3 repair cap."""
        from forge.directors import auto_builder_agent as ab

        # 1) Extract proposal ID from feat/omega-auto-* branch names
        self.assertEqual(ab.extract_proposal_id_from_branch("feat/omega-auto-frg_prp_1389dc13"), "FRG-PRP-1389DC13")
        self.assertEqual(ab.extract_proposal_id_from_branch("feat/omega-auto-frg_prp_abc12345-m2"), "FRG-PRP-ABC12345")
        self.assertEqual(ab.extract_proposal_id_from_branch("main"), "")

        # 2) Zero-bypass check-run evaluation (matches _omega-forge-core.js)
        pr16_old = ab.evaluate_pr_check_runs([
            {"name": "Workers Builds: p2media-cron", "status": "completed", "conclusion": "failure", "app": {"slug": "cloudflare-workers-and-pages"}},
            {"name": "Workers Builds: p2media-cron-dispatcher", "status": "completed", "conclusion": "failure", "app": {"slug": "cloudflare-workers-and-pages"}},
            {"name": "Cloudflare Pages", "status": "completed", "conclusion": "success", "app": {"slug": "cloudflare-workers-and-pages"}},
        ])
        self.assertEqual(pr16_old["ci_status"], "RED")
        self.assertFalse(pr16_old["controls_present"])

        pr16_controls_fail = ab.evaluate_pr_check_runs([
            {"name": "controls", "status": "completed", "conclusion": "failure", "app": {"slug": "github-actions"}},
            {"name": "Cloudflare Pages", "status": "completed", "conclusion": "success", "app": {"slug": "cloudflare-workers-and-pages"}},
        ])
        self.assertEqual(pr16_controls_fail["ci_status"], "RED")
        self.assertIn("controls", pr16_controls_fail["failed_required_checks"])

        pr16_green = ab.evaluate_pr_check_runs([
            {"name": "controls", "status": "completed", "conclusion": "success", "html_url": "https://github.com/run/1", "app": {"slug": "github-actions"}},
            {"name": "Cloudflare Pages", "status": "completed", "conclusion": "success", "app": {"slug": "cloudflare-workers-and-pages"}},
            {"name": "Workers Builds: p2media-cron", "status": "completed", "conclusion": "failure", "app": {"slug": "cloudflare-workers-and-pages"}},
        ])
        self.assertEqual(pr16_green["ci_status"], "GREEN")
        self.assertTrue(pr16_green["controls_present"])
        self.assertEqual(pr16_green["controls_url"], "https://github.com/run/1")

        # 3) Durable <= 3 CI self-repair attempt counter merges D1 metadata + git commit tags
        self.assertEqual(ab.MAX_PR_CI_REPAIR_ATTEMPTS, 3)
        self.assertEqual(ab.count_prior_ci_repair_attempts({"metadata": {"ci_repair_attempts": 1}}, []), 1)
        self.assertEqual(
            ab.count_prior_ci_repair_attempts(
                {"metadata": {"ci_repair_attempts": 1}},
                [
                    "OMEGA 12 Auto-Build (FRG-PRP-1389DC13) [ci-repair 3/3]: fix",
                    "OMEGA 12 Auto-Build (FRG-PRP-1389DC13) [ci-repair 2/3]: fix",
                    "OMEGA 12 Auto-Build (FRG-PRP-1389DC13) [ci-repair 1/3]: fix",
                ],
            ),
            3,
        )

    def test_short_has_closing_honors_organic_multi_scene_prayer_and_rejects_prayerless_legacy(self):
        """Sync studio/render_episode.py short_has_closing with functions/_short-closing.js organic prayer weaving."""
        from studio import render_episode as studio_render

        # Organic Prophet prayer woven naturally into Scene 2 of a 3-scene Short MUST pass
        organic_ep = {
            "format": "short",
            "script": {
                "scenes": [
                    {"voiceover": "تليفونك بيرن طول اليوم… بس قلبك ساكت ليه؟"},
                    {"voiceover": "صلِّ على النبي في قلبك لحظة… وهتحس بفرق عجيب."},
                    {"voiceover": "سيب الشاشة دقيقة النهاردة وارجع لنفسك."},
                ]
            },
        }
        self.assertTrue(studio_render.short_has_closing(organic_ep))

        # Legacy 4-scene Short (like EP-DAD0A398) with ZERO Prophet prayer anywhere MUST still fail
        legacy_missing_prayer = {
            "format": "short",
            "script": {
                "scenes": [
                    {"voiceover": "في ورشة صغيرة في حي قديم كان فيه عم صابر."},
                    {"voiceover": "عم صابر حط الفلوس في درج وقال لازم أرجعها."},
                    {"voiceover": "الأمانة مش محتاجة حد يشوفك."},
                    {"voiceover": "وعم صابر فضل في ورشته مرتاح البال."},
                ]
            },
        }
        self.assertFalse(studio_render.short_has_closing(legacy_missing_prayer))

        # Quran recitation scene carrying prayer text MUST NOT satisfy non-recitation prayer check
        recitation_only = {
            "format": "short",
            "script": {
                "scenes": [
                    {"voiceover": "مقدمة عادية بدون ذكر."},
                    {"voiceover": "صلِّ على النبي", "is_quran_recitation": True},
                ]
            },
        }
        self.assertFalse(studio_render.short_has_closing(recitation_only))

    def test_defect_targeted_vision_repair_preserves_story_clips_and_story_anchored_swap_query(self):
        """Solutions #2 & #4: Vision self-repair must NOT wipe story clips for contrast-only defects and must anchor swaps to the scene's story."""
        from studio import render_episode as studio_render

        # Contrast/thumbnail-only defect MUST NOT trigger clip_defect
        c_only = studio_render.classify_vision_repair_defects(["تباين ضعيف نسبياً في أسفل الصورة المصغرة"])
        self.assertFalse(c_only["clip_defect"])
        self.assertTrue(c_only["thumbnail_defect"])
        self.assertTrue(c_only["typography_or_contrast_defect"])

        # Explicit off-topic visual mismatch MUST trigger clip_defect
        mismatch = studio_render.classify_vision_repair_defects(["off_topic_visual_mismatch: rain does not match steaming tea"])
        self.assertTrue(mismatch["clip_defect"])

        # Story-anchored swap query MUST prefer the scene's actual subject over generic rain/mountain nature pool
        q = studio_render.build_story_anchored_swap_query(
            {"stock_query_en": "steaming glass tea wooden table morning light", "flux_prompt_en": "steaming glass of tea, 4k"},
            episode_stock_query="peaceful sunrise",
        )
        self.assertIn("steaming glass tea", q.lower())
        self.assertNotIn("rain", q.lower())
        # With no subject at all, repair keeps the current clip instead of inventing one
        self.assertEqual(studio_render.build_story_anchored_swap_query({}), "")

        # Expanded warm Egyptian prayer phrasing in Python matches JS
        self.assertTrue(studio_render.contains_prophet_prayer("تعالوا نصلّي على النبي لحظة"))
        self.assertTrue(studio_render.contains_prophet_prayer("القلب يهدى بالصلاة على النبي"))


if __name__ == "__main__":
    unittest.main()
