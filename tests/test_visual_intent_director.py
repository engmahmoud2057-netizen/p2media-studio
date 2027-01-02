"""Incident EP-DDB40D3F (n7AiyDiS_c4): five employee-designed Cairo scenes were silently replaced by rain and ocean stock."""
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
for folder in (ROOT, ROOT / "studio"):
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))

from studio import engine_b_stock_footage as stock
from studio import render_episode as renderer
from studio import visual_intent_director as director
from studio.ai_visual_policy_router import derive_stock_query, route_ai_visual_prompt_smart

SCENES = [
    "Close-up of a hand opening a window curtain at dawn in a quiet Cairo apartment, soft teal morning light, no face, no full person",
    "Close-up of a hand placing a simple glass of water on a small wooden table beside a prayer mat, no face, no full person",
    "Close-up of two open palms raised in silent supplication near a window at dawn, no face, no full person",
    "Close-up of a hand holding a bus handle in a crowded Cairo morning bus, no clear faces, calm and human",
    "Close-up of a hand touching a window frame at sunset, no face, no full person",
]
COVER = "pre-dawn Cairo apartment window, a single open palm silhouette, no faces, no full human figures"
QUERIES = ["hand opening curtain dawn", "glass water wooden table", "open palms window light", "hand holding bus handle", "hand window frame sunset"]


def script(**scene_extra):
    return {
        "thumbnail_flux_prompt_en": COVER,
        "scenes": [
            {"visual_source": "flux_ai_scenic", "flux_prompt_en": p, "voiceover": "جملة", **scene_extra} for p in SCENES
        ],
    }


def judge(depicts="modest_hands", **overrides):
    """A healthy AGT-15 reply; records how many requests the episode cost."""
    calls = []

    def ask(prompt, **kwargs):
        calls.append({"prompt": prompt, **kwargs})
        items = json.loads(prompt[prompt.index("ITEMS_JSON:") + len("ITEMS_JSON:"):])
        return {"items": [
            {"id": it["id"], "depicts": depicts, "stock_query_en": f"{it['id'].replace('_', ' ')} cairo dawn",
             "reframed_prompt_en": "", "reason_ar": "", **overrides} for it in items
        ]}, {"ok": True, "model": "gemini-3.8-flash", "response_id": "r-1"}
    ask.calls = calls
    return ask


class TestIncidentReplay(unittest.TestCase):
    def test_every_designed_scene_and_cover_reaches_the_image_model_untouched_in_one_request(self):
        ask = judge()
        sc = script()
        plan = director.plan_episode_visuals(sc, channel_id="tamanina_space", ask=ask)
        self.assertEqual(len(ask.calls), 1)
        self.assertEqual(plan["status"], "JUDGED")
        for item_id, prompt in [*((f"scene_{i}", p) for i, p in enumerate(SCENES)), ("thumbnail", COVER)]:
            route = route_ai_visual_prompt_smart(prompt, channel_id="tamanina_space", verdict=plan["items"][item_id])
            self.assertFalse(route["reroute_to_stock"], item_id)
            self.assertFalse(route["reframed"], item_id)
            self.assertTrue(route["prompt_en"].startswith(prompt), item_id)
            self.assertIn("NO faces", route["prompt_en"])

    def test_without_any_ai_the_plain_negations_still_pass_and_nothing_becomes_rain_or_ocean(self):
        plan = director.plan_episode_visuals(script(), channel_id="tamanina_space", ask=lambda *a, **k: (None, {"ok": False}))
        self.assertEqual(plan["status"], "JUDGE_UNAVAILABLE")
        for i in (0, 1, 2, 4):
            self.assertFalse(route_ai_visual_prompt_smart(SCENES[i], channel_id="tamanina_space")["reroute_to_stock"], SCENES[i])
        for i, prompt in enumerate(SCENES):
            route = route_ai_visual_prompt_smart(prompt, channel_id="tamanina_space")
            for query in stock.generate_segment_search_queries("جملة", route.get("stock_query_en") or derive_stock_query(prompt)):
                self.assertNotRegex(query, r"rain|ocean|night|waves|starry", f"scene {i}")
                self.assertLessEqual(len(query.split()), 8)


class TestSemanticVerdict(unittest.TestCase):
    def test_real_person_goes_to_the_judges_scene_accurate_camera_query(self):
        verdict = {"depicts": "living_being", "stock_query_en": "man praying mosque dawn", "reframed_prompt_en": "sunlit mosque hall, empty prayer row"}
        route = route_ai_visual_prompt_smart("a worshipper in a mosque at dawn", channel_id="tamanina_space", verdict=verdict)
        self.assertTrue(route["reroute_to_stock"])
        self.assertEqual(route["stock_query_en"], "man praying mosque dawn")
        self.assertTrue(route["reframed_ai_prompt_en"].startswith("sunlit mosque hall, empty prayer row"))

    def test_modesty_guard_runs_before_and_regardless_of_the_judge(self):
        with self.assertRaises(ValueError):
            route_ai_visual_prompt_smart("blonde woman with flowing hair walking on beach", channel_id="tamanina_space",
                                         verdict={"depicts": "none", "stock_query_en": "beach"})

    def test_incomplete_judge_reply_is_not_trusted(self):
        def partial(prompt, **_):
            return {"items": [{"id": "scene_0", "depicts": "none", "stock_query_en": "a b c"}]}, {"ok": True}
        plan = director.plan_episode_visuals(script(), channel_id="tamanina_space", ask=partial)
        self.assertEqual(plan["status"], "JUDGE_PARTIAL")
        self.assertNotIn("scene_3", plan["items"])

    def test_employee_query_wins_and_complete_scripts_cost_no_request(self):
        sc = {"scenes": [{"visual_source": "stock_footage", "stock_query_en": q, "voiceover": "ج"} for q in QUERIES]}
        ask = judge()
        plan = director.plan_episode_visuals(sc, channel_id="tamanina_space", ask=ask)
        self.assertEqual(ask.calls, [])
        self.assertEqual([director.stock_query_for(s, f"scene_{i}", plan) for i, s in enumerate(sc["scenes"])], QUERIES)

    def test_judge_cannot_hand_the_same_query_to_different_scenes(self):
        sc = script()
        plan = director.plan_episode_visuals(sc, channel_id="tamanina_space", ask=judge(stock_query_en="quiet room light"))
        queries = [director.stock_query_for(s, f"scene_{i}", plan) for i, s in enumerate(sc["scenes"])]
        self.assertEqual(len(set(queries)), len(queries), queries)


class TestNoInventedFootage(unittest.TestCase):
    def test_no_hint_means_no_search_instead_of_a_hardcoded_mood(self):
        self.assertEqual(stock.generate_segment_search_queries("قلبي قلقان وأنا جنب الشباك والميه", ""), [])
        with mock.patch.object(stock, "search_wikimedia_commons_media", side_effect=AssertionError("searched")):
            self.assertEqual(stock.select_best_licensed_clip("أي كلام", ""), (None, []))

    def test_source_has_no_hardcoded_scene_maps(self):
        text = "".join((ROOT / p).read_text(encoding="utf-8") for p in (
            "studio/engine_b_stock_footage.py", "studio/ai_visual_policy_router.py", "studio/render_episode.py",
            "functions/_domain/media/ai-visual-policy.js", "functions/_application/media/generate-episode-use-case.js"))
        for banned in ("keyword_map", "nature_queries_pool", "METAPHOR_RULES", "gentle rain drops", "calm ocean waves", "calm sunrise over quiet sea", "brass lantern", "cute cat"):
            self.assertFalse(banned in text, banned)


class TestLaylaSeesThePlan(unittest.TestCase):
    def contract(self):
        return director.build_visual_contract(
            [{"idx": i, "dur_s": 6.0} for i in range(5)], script()["scenes"],
            [{"scene_index": i, "asset_id": f"pixabay_{i}", "query_used": "gentle rain drops window night peaceful"} for i in (0, 2, 3, 4)])

    def test_contract_lists_plan_and_timing(self):
        c = self.contract()
        self.assertEqual((c["scenes"][1]["start"], c["scenes"][1]["end"]), (6.0, 12.0))
        self.assertIn("glass of water", c["scenes"][1]["planned"])
        self.assertIn("crowded Cairo morning bus", director.contract_prompt(c))

    def test_incident_video_can_no_longer_pass(self):
        reply = {"scene_fidelity": [{"scene": i + 1, "shown": "rain on glass", "serves_plan": i == 1} for i in range(5)]}
        verdict = director.evaluate_visual_fidelity(self.contract(), reply)
        self.assertEqual(verdict["status"], "DRIFTED")
        self.assertTrue(verdict["issues_ar"])

    def test_same_search_reused_for_different_scenes_is_caught_without_ai(self):
        reply = {"scene_fidelity": [{"scene": i + 1, "shown": "x", "serves_plan": True} for i in range(5)]}
        self.assertEqual(director.evaluate_visual_fidelity(self.contract(), reply)["status"], "DRIFTED")

    def test_missing_scene_answers_are_unverified_not_a_pass(self):
        self.assertEqual(director.evaluate_visual_fidelity(self.contract(), {})["status"], "NOT_REPORTED")
        self.assertEqual(director.evaluate_visual_fidelity(None, {})["status"], "NO_CONTRACT")


if __name__ == "__main__":
    unittest.main()
