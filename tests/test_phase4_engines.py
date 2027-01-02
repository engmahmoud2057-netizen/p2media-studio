import unittest

from studio.adaptive_production_router import select_scene_production_engine
from studio.engine_b_stock_footage import (
    LicensedMediaCandidate,
    assert_licensed_media_url,
    generate_segment_search_queries,
    score_media_candidate,
)
from studio.engine_c_motion_board import SUPPORTED_MOTION_MODES, validate_motion_board_spec
from studio.religious_content_guard import assert_quran_audio_policy, audit_religious_content


class Phase4ProductionEnginesTest(unittest.TestCase):
    def test_agt15_preserves_zozo_on_engine_a_and_routes_non_gpu_channels(self):
        zozo = select_scene_production_engine(channel_id="zozo_crew", scene={"voiceover": "سمبو في المطبخ"})
        self.assertEqual(zozo["selected_engine"], "engine_a_ai_cinematic")
        self.assertTrue(zozo["preserve_zozo_lock"])

        auto_stock = select_scene_production_engine(
            channel_id="cars_world",
            channel_constitution={"production_mode": "stock_voiceover"},
            scene={"voiceover": "سيارة رياضية سريعة على الطريق"},
        )
        self.assertEqual(auto_stock["selected_engine"], "engine_b_stock_footage")
        self.assertFalse(auto_stock["requires_gpu"])

        auto_hybrid = select_scene_production_engine(
            channel_id="cars_world",
            channel_constitution={"production_mode": "stock_voiceover"},
            scene={"voiceover": "مقارنة مواصفات محرك السيارة الرياضية 780 horsepower"},
        )
        self.assertEqual(auto_hybrid["selected_engine"], "engine_d_hybrid")
        self.assertFalse(auto_hybrid["requires_gpu"])

        rel = select_scene_production_engine(
            channel_id="faith_journey",
            channel_constitution={"production_mode": "motion_graphics", "religious_mode": True, "illustrations_allowed": False},
            scene={"voiceover": "تأمل في سورة الشرح"},
        )
        self.assertEqual(rel["selected_engine"], "engine_c_motion_board")
        self.assertEqual(rel["motion_mode"], "islamic_geometric_patterns")
        self.assertFalse(rel["requires_gpu"])

    def test_engine_b_blocks_social_media_and_ranks_licensed_clips(self):
        self.assertTrue(assert_licensed_media_url("https://api.pexels.com/videos/search?query=car").startswith("https://"))
        for bad in [
            "https://www.tiktok.com/@test/video/1",
            "https://instagram.com/reel/xyz",
            "https://youtube.com/watch?v=abc",
            "http://api.pexels.com/videos/search",
        ]:
            with self.assertRaises(ValueError):
                assert_licensed_media_url(bad)

        qs = generate_segment_search_queries("محرك السيارة التيربو بقوة 780 حصان", "turbo sports car engine close up")
        self.assertEqual(qs[0], "turbo sports car engine close up")
        c1 = LicensedMediaCandidate(
            provider="pexels", media_type="video", asset_id="p1", title="sports car engine close up",
            source_url="https://www.pexels.com/video/1/", download_url="https://videos.pexels.com/1.mp4",
            license_name="Pexels", license_url="https://www.pexels.com/license/", creator_attribution="Creator",
            width=1080, height=1920, duration_sec=4.0, query_used="sports car engine close up",
        )
        c2 = LicensedMediaCandidate(
            provider="wikimedia_commons", media_type="image", asset_id="w1", title="unrelated tree",
            source_url="https://commons.wikimedia.org/1", download_url="https://upload.wikimedia.org/1.jpg",
            license_name="CC BY 4.0", license_url="https://creativecommons.org/licenses/by/4.0/", creator_attribution="User",
            width=640, height=480, duration_sec=4.0, query_used="sports car engine close up",
        )
        self.assertGreater(score_media_candidate(c1, "sports car engine close up"), score_media_candidate(c2, "sports car engine close up"))

    def test_engine_c_supports_all_8_modes_and_blocks_unrestricted_code_injection(self):
        self.assertEqual(len(SUPPORTED_MOTION_MODES), 8)
        for mode in SUPPORTED_MOTION_MODES:
            clean = validate_motion_board_spec({
                "title_ar": "اختبار",
                "scenes": [{"mode": mode, "duration_sec": 3.0, "headline_ar": "عنوان تجريبي"}],
            })
            self.assertEqual(clean["scenes"][0]["mode"], mode)

        for unsafe_val in ["<script>alert(1)</script>", "eval('process.env.KEY')", "javascript:alert(1)", "os.system('id')"]:
            with self.assertRaises(ValueError):
                validate_motion_board_spec({
                    "title_ar": "اختبار",
                    "scenes": [{"mode": "whiteboard_animation", "duration_sec": 3.0, "headline_ar": unsafe_val}],
                })

    def test_religious_guard_forbids_quran_tts_flags_disputed_rulings_and_enforces_channel_restrictions(self):
        with self.assertRaises(ValueError):
            assert_quran_audio_policy("quran_recitation", "gemini-3.8-flash-tts")
        assert_quran_audio_policy("quran_recitation", "VERIFIED_HUMAN_RECITER_AUDIO_ONLY")

        disputed = audit_religious_content(
            script_text_ar="ما هو الحكم الشرعي وفتوى فوائد البنوك والربا؟",
            channel_constitution={"music_allowed": False, "illustrations_allowed": False},
        )
        self.assertFalse(disputed["can_autonomous_publish"])
        self.assertTrue(disputed["requires_specialist_review"])

        music_viol = audit_religious_content(
            script_text_ar="تأمل في الصبر واليقين",
            channel_constitution={"music_allowed": False, "illustrations_allowed": False},
            includes_music=True,
            includes_creature_illustrations=True,
        )
        self.assertFalse(music_viol["can_autonomous_publish"])
        self.assertEqual(len(music_viol["issues"]), 2)

    def test_youtube_upload_cannot_publish_to_wrong_channel(self):
        from studio.render_episode import assert_youtube_upload_channel_match

        # Matching canonical Zozo channel passes
        ok_id = assert_youtube_upload_channel_match(
            "",
            {"channel_id": "zozo_crew"},
            authenticated_channel_id="UCVoin1SjeWKxNMf4RGuq7PA",
        )
        self.assertEqual(ok_id, "UCVoin1SjeWKxNMf4RGuq7PA")

        # Wrong channel OAuth token MUST fail closed!
        with self.assertRaises(RuntimeError) as ctx:
            assert_youtube_upload_channel_match(
                "",
                {"channel_id": "zozo_crew"},
                authenticated_channel_id="UC_WRONG_CHANNEL_99999",
            )
        self.assertIn("WRONG_CHANNEL_PUBLISH_BLOCKED", str(ctx.exception))

        # New channel with explicit youtube_channel_id mismatch MUST fail closed!
        with self.assertRaises(RuntimeError) as ctx2:
            assert_youtube_upload_channel_match(
                "",
                {"channel_id": "cars_world", "youtube_channel_id": "UC_CARS_123"},
                authenticated_channel_id="UCVoin1SjeWKxNMf4RGuq7PA",
            )
        self.assertIn("WRONG_CHANNEL_PUBLISH_BLOCKED", str(ctx2.exception))


if __name__ == "__main__":
    unittest.main()
