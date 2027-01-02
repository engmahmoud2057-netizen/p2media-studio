import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from studio.ai_visual_policy_router import (
    channel_forbids_ai_living_beings,
    detect_positive_living_beings_in_prompt,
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
        # The fallback is the employee's own mosque at dawn, never a ready-made scene.
        self.assertIn("quiet mosque", res["reframed_ai_prompt_en"].lower())

    def test_thumbnail_with_living_being_keeps_the_employees_own_setting_without_a_template(self):
        for prompt, expected_cue in [
            ("lonely traveler walking in desert sunset", "desert sunset"),
            ("elderly person drinking warm cup of tea by rainy window", "cup of tea by rainy window"),
            ("white dove soaring over calm ocean at dawn", "calm ocean at dawn"),
            ("person gazing at starry night sky in quiet hope", "starry night sky"),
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

    def test_option_b_modest_disembodied_hands_pass_untouched_while_faces_and_full_humans_stay_blocked(self):
        # Option B: modest hands without faces/heads pass 100% untouched (no tea-cup hijack, no contradictory "NO hands" lock!)
        carpentry = (
            "Cinematic close-up inside a warm Egyptian carpentry workshop: "
            "a carpenter's weathered hands guiding a wooden plank through a circular saw, "
            "sawdust flying in a shaft of golden afternoon light from a window"
        )
        res_hands = route_ai_visual_prompt_smart(
            carpentry,
            channel_id="tamanina_space",
            purpose="ai_video_gen",
            allow_stock_reroute=False,
        )
        self.assertEqual(res_hands["action"], "ALLOW_AI_SCENIC_LOCKED")
        self.assertFalse(res_hands["reframed"])
        self.assertTrue(res_hands["modest_hands_permitted"])
        self.assertIn("carpenter's weathered hands", res_hands["prompt_en"].lower())
        self.assertIn("strictly NO faces, NO heads", res_hands["prompt_en"])
        self.assertNotIn("NO hands", res_hands["prompt_en"])
        self.assertNotIn("tea cup", res_hands["prompt_en"].lower())

        # Hands + face/full person STILL gets reframed cleanly (preserving carpentry workshop + saw, ZERO tea cup!)
        headed_prompt = (
            "Cinematic close-up inside a warm Egyptian carpentry workshop: "
            "a smiling man's face and hands guiding a wooden plank through a circular saw near a sunlit window"
        )
        res_ai = route_ai_visual_prompt_smart(
            headed_prompt,
            channel_id="tamanina_space",
            purpose="ai_video_gen",
            allow_stock_reroute=False,
            verdict={"depicts": "living_being", "reframed_prompt_en": (
                "Cinematic close-up inside a warm Egyptian carpentry workshop: "
                "a wooden plank sliding past a spinning circular saw blade, golden sawdust dancing "
                "in a sunlit shaft from a dusty workshop window"
            )},
        )
        self.assertEqual(res_ai["action"], "REFRAME_AI_VIDEO_OBJECT_FOCUS")
        self.assertIn("carpentry workshop", res_ai["prompt_en"].lower())
        self.assertIn("circular saw", res_ai["prompt_en"].lower())
        self.assertNotIn("tea cup", res_ai["prompt_en"].lower())
        self.assertFalse(detect_positive_living_beings_in_prompt(res_ai["prompt_en"])["has_living_beings"])

        # Offline fallback on headed prompt must STILL preserve workshop + saw and NEVER hijack to tea cup!
        res_offline = route_ai_visual_prompt_smart(
            "Close-up of a man's face looking at a wooden plank on a carpentry bench near a window",
            channel_id="tamanina_space",
            purpose="ai_video_gen",
            allow_stock_reroute=False,
        )
        self.assertEqual(res_offline["action"], "REFRAME_AI_VIDEO_OBJECT_FOCUS")
        self.assertNotIn("tea cup", res_offline["prompt_en"].lower())
        self.assertFalse(detect_positive_living_beings_in_prompt(res_offline["prompt_en"])["has_living_beings"])


if __name__ == "__main__":
    unittest.main()
