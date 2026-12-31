import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from studio.ai_visual_policy_router import (
    channel_forbids_ai_living_beings,
    detect_positive_living_beings_in_prompt,
    reframe_prompt_to_symbolic_environment,
    route_ai_visual_prompt_smart,
)


class TestSmartAiVisualPolicyRouter(unittest.TestCase):
    def test_pure_scenic_passes_ai_with_hard_negative_lock(self):
        res = route_ai_visual_prompt_smart(
            "serene golden dawn over misty mountains and calm river, volumetric sunbeams",
            channel_id="tamanina_space",
            purpose="scene",
        )
        self.assertEqual(res["action"], "ALLOW_AI_SCENIC_LOCKED")
        self.assertFalse(res["reroute_to_stock"])
        self.assertFalse(res["reframed"])
        self.assertIn("strictly NO humans", res["prompt_en"])
        self.assertIn("NO animals", res["prompt_en"])

    def test_negated_clauses_do_not_false_trigger(self):
        scan = detect_positive_living_beings_in_prompt(
            "quiet mosque courtyard at sunrise, strictly no humans, no faces, without animals or birds"
        )
        self.assertFalse(scan["has_living_beings"])
        self.assertEqual(scan["matched_terms"], [])

    def test_scene_with_living_being_reroutes_seamlessly_to_real_camera_stock(self):
        res = route_ai_visual_prompt_smart(
            "elderly man praying peacefully at dawn inside a quiet mosque",
            channel_id="tamanina_space",
            purpose="scene",
            allow_stock_reroute=True,
        )
        self.assertEqual(res["action"], "REROUTE_TO_REAL_STOCK_OR_REFRAME")
        self.assertTrue(res["reroute_to_stock"])
        self.assertTrue(res["reframed"])
        self.assertIn("man", res["matched_terms"])
        self.assertIn("praying", res["stock_query_en"].lower())
        # Ready symbolic fallback must contain zero positive living-being tokens!
        fallback_scan = detect_positive_living_beings_in_prompt(res["reframed_ai_prompt_en"])
        self.assertFalse(fallback_scan["has_living_beings"], f"Fallback leaked creature: {fallback_scan}")
        self.assertIn("prayer mat", res["reframed_ai_prompt_en"].lower())

    def test_thumbnail_with_living_being_reframes_to_symbolic_poster_without_crashing(self):
        for prompt, expected_cue in [
            ("lonely traveler walking in desert sunset", "desert dunes"),
            ("hands holding warm cup of tea by rainy window", "tea cup"),
            ("white dove soaring over calm ocean at dawn", "ocean horizon"),
            ("person gazing at starry night sky in quiet hope", "brass lantern"),
        ]:
            res = route_ai_visual_prompt_smart(
                prompt,
                channel_id="tamanina_space",
                purpose="thumbnail",
                allow_stock_reroute=False,
            )
            self.assertEqual(res["action"], "REFRAME_AI_SYMBOLIC")
            self.assertFalse(res["reroute_to_stock"])
            self.assertTrue(res["reframed"])
            self.assertIn(expected_cue, res["prompt_en"].lower())
            post_scan = detect_positive_living_beings_in_prompt(res["prompt_en"])
            self.assertFalse(post_scan["has_living_beings"], f"Reframed thumbnail leaked: {post_scan}")

    def test_thumbnail_with_allow_stock_reroute_preserves_yara_subject_via_real_camera_first(self):
        res = route_ai_visual_prompt_smart(
            "modest man looking quietly out a rainy dawn window",
            channel_id="tamanina_space",
            purpose="thumbnail",
            allow_stock_reroute=True,
        )
        self.assertEqual(res["action"], "REROUTE_TO_REAL_STOCK_OR_REFRAME")
        self.assertTrue(res["reroute_to_stock"])
        self.assertIn("rainy dawn window", res["stock_query_en"].lower())
        # Last-resort symbolic fallback must still contain zero positive living-being tokens
        fallback_scan = detect_positive_living_beings_in_prompt(res["reframed_ai_prompt_en"])
        self.assertFalse(fallback_scan["has_living_beings"], f"Fallback leaked creature: {fallback_scan}")

    def test_modesty_guard_still_blocks_immodest_or_uncovered_women(self):
        with self.assertRaises(ValueError) as ctx:
            route_ai_visual_prompt_smart(
                "blonde woman with flowing hair walking on beach",
                channel_id="tamanina_space",
                purpose="scene",
            )
        self.assertIn("POLICY_RELIGIOUS_MODESTY_GUARD", str(ctx.exception))

    def test_zozo_crew_remains_completely_unaffected(self):
        self.assertFalse(channel_forbids_ai_living_beings("zozo_crew"))
        res = route_ai_visual_prompt_smart(
            "calico cat sitting on kitchen counter looking curious",
            channel_id="zozo_crew",
            purpose="scene",
        )
        self.assertEqual(res["action"], "ALLOW_AI")
        self.assertFalse(res["enforced"])
        self.assertFalse(res["reroute_to_stock"])
        self.assertFalse(res["reframed"])

    def test_ai_video_gen_preserves_hero_object_and_wan22_instead_of_rerouting_to_stock(self):
        res = route_ai_visual_prompt_smart(
            "Close-up of a warm Egyptian hand holding a steaming glass of tea, golden side light highlighting the rising steam against a deep navy background",
            channel_id="tamanina_space",
            purpose="ai_video_gen",
            allow_stock_reroute=False,
        )
        self.assertEqual(res["action"], "REFRAME_AI_VIDEO_OBJECT_FOCUS")
        self.assertFalse(res["reroute_to_stock"], "Wan 2.2 ai_video_gen MUST keep AI video alive instead of dropping to stock")
        self.assertTrue(res["reframed"])
        self.assertIn("steaming glass of tea", res["prompt_en"].lower())
        self.assertIn("golden side light", res["prompt_en"].lower())
        post_scan = detect_positive_living_beings_in_prompt(res["prompt_en"])
        self.assertFalse(post_scan["has_living_beings"], f"Reframed Wan 2.2 prompt leaked living being: {post_scan}")

    def test_carpentry_workshop_with_window_and_hands_never_becomes_tea_cup(self):
        original = (
            "Cinematic close-up inside a warm Egyptian carpentry workshop: "
            "a carpenter's weathered hands guiding a wooden plank through a circular saw, "
            "sawdust flying in a shaft of golden afternoon light from a window"
        )
        # 1) Live AI Cinematographer Rewriter path (injected deterministic stub)
        res_ai = route_ai_visual_prompt_smart(
            original,
            channel_id="tamanina_space",
            purpose="ai_video_gen",
            allow_stock_reroute=False,
            llm_rewriter=lambda _p: (
                "Cinematic close-up inside a warm Egyptian carpentry workshop: "
                "a wooden plank sliding past a spinning circular saw blade, golden sawdust dancing "
                "in a sunlit shaft from a dusty workshop window"
            ),
        )
        self.assertEqual(res_ai["action"], "REFRAME_AI_VIDEO_OBJECT_FOCUS")
        self.assertIn("carpentry workshop", res_ai["prompt_en"].lower())
        self.assertIn("circular saw", res_ai["prompt_en"].lower())
        self.assertNotIn("tea cup", res_ai["prompt_en"].lower())
        self.assertFalse(detect_positive_living_beings_in_prompt(res_ai["prompt_en"])["has_living_beings"])

        # 2) Offline fallback path (no API key): must STILL preserve carpentry workshop + saw + window, NEVER tea cup!
        res_offline = route_ai_visual_prompt_smart(
            original,
            channel_id="tamanina_space",
            purpose="ai_video_gen",
            allow_stock_reroute=False,
        )
        self.assertEqual(res_offline["action"], "REFRAME_AI_VIDEO_OBJECT_FOCUS")
        self.assertIn("carpentry workshop", res_offline["prompt_en"].lower())
        self.assertIn("wooden plank", res_offline["prompt_en"].lower())
        self.assertIn("circular saw", res_offline["prompt_en"].lower())
        self.assertNotIn("tea cup", res_offline["prompt_en"].lower())
        self.assertFalse(detect_positive_living_beings_in_prompt(res_offline["prompt_en"])["has_living_beings"])


if __name__ == "__main__":
    unittest.main()
