"""The Motion Director executes what an employee wrote, and nothing else."""
import copy
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "studio")]

from studio import motion_scene_author as author  # noqa: E402
from studio.engines import motion_director_engine as engine  # noqa: E402
from studio.engines.registry import run_registered_scene_engine  # noqa: E402

LINE = "قبل ما تفتح الستارة فيه دقيقة محدش شايفها"
PHRASES = [{"text": "قبل ما تفتح الستارة", "start": 0.0, "end": 2.0}, {"text": "فيه دقيقة محدش شايفها", "start": 2.0, "end": 4.0}]
SCENE = {
    "background": {"fill": "#102030"},
    "camera": [{"t": 0, "zoom": 1.1}, {"t": "end", "zoom": 1}],
    "layers": [
        {"type": "rect", "x": 200, "y": 300, "w": 120, "h": 120, "fill": "#FF0000", "keys": [{"t": 0, "x": 120}, {"t": "w5+0.2", "x": 420}]},
        {"type": "text", "text": "دقيقة محدش شايفها", "x": 270, "y": 120, "size": 36, "fill": "#FFFFFF", "reveal": "voice"},
    ],
    "captions": {"y": 780, "size": 30, "color": "#FFFFFF", "active_color": "#FFCC00"},
}


def compiled(scene, **kwargs):
    return engine.compile_motion_scene(scene, phrases=PHRASES, duration=4.0, height=960, approved_text=LINE, **kwargs)


def problems_of(scene):
    try:
        compiled(scene)
    except engine.MotionSpecError as exc:
        return " | ".join(exc.problems)
    return ""


class MotionSceneContract(unittest.TestCase):
    def test_times_follow_the_spoken_words(self):
        spec = compiled(SCENE)
        words = engine.spoken_words(PHRASES)
        self.assertEqual(words[4]["start"], 2.0)
        self.assertAlmostEqual(spec["layers"][0]["keys"][1]["t"], 2.2)
        self.assertEqual(spec["layers"][1]["reveal_times"], [w["start"] for w in words[5:8]])
        self.assertEqual(spec["camera"]["keys"][-1]["t"], 4.0)

    def test_every_problem_is_reported_at_once_and_nothing_is_filled_in(self):
        bad = {"layers": [{"type": "rect", "x": "left", "w": 10, "h": 10}, {"type": "video", "src": "https://x"},
                          {"type": "path", "d": "url(#x)", "fill": "red"}, {"type": "ellipse", "fill": "#FFFFFF", "keys": [{"t": "w99"}]}]}
        found = problems_of(bad)
        for part in ("background", "expected a number", "needs fill or stroke", "type must be one of", "plain SVG path", "expected #RRGGBB", "word 99"):
            self.assertIn(part, found)

    def test_unapproved_words_cannot_reach_the_screen(self):
        for layer in ({"type": "text", "text": "قال رسول الله", "fill": "#FFFFFF"},
                      {"type": "counter", "fill": "#FFFFFF", "keys": [{"t": 0, "value": 0}, {"t": 1, "value": 99}]}):
            scene = copy.deepcopy(SCENE)
            scene["layers"].append(layer)
            self.assertIn("is not in the approved script", problems_of(scene))

    def test_employee_text_cannot_become_markup(self):
        text = "</script><img src=x>"
        scene = {**SCENE, "layers": [{"type": "text", "text": text, "fill": "#FFFFFF"}]}
        spec = engine.compile_motion_scene(scene, phrases=PHRASES, duration=4.0, height=960, approved_text=text)
        html = engine._page_html(spec, 540, 960, "Cairo")
        self.assertEqual(html.count("</script>"), 1)
        self.assertNotIn("<img", html)

    def test_engine_has_no_look_of_its_own(self):
        source = (ROOT / "studio/engines/motion_director_engine.py").read_text(encoding="utf-8") + (ROOT / "studio/motion_scene_author.py").read_text(encoding="utf-8")
        self.assertEqual(set(re.findall(r'"#[0-9A-Fa-f]{6,8}"', source)), {'"#00000000"', '"#000000"'})
        for motif in ("minaret", "crescent", "lantern", "curtain", "sunrise", "طمأنينة", "tamanina_space"):
            self.assertFalse(motif in source, motif)


class MotionRender(unittest.TestCase):
    def test_frames_move_and_repeat_exactly(self):
        spec = compiled(SCENE)
        frames, faults = engine.preview_motion_scene(spec, [0.1, 2.4, 0.1], width=540, height=960, font_family="Cairo")
        self.assertEqual(frames[0], frames[2])
        self.assertNotEqual(frames[0], frames[1])
        self.assertEqual(faults, [])

    def test_preview_reports_text_out_of_frame_and_on_captions(self):
        scene = copy.deepcopy(SCENE)
        scene["layers"][1].update(reveal="none", x=520)
        scene["layers"].append({"type": "text", "text": "الستارة", "x": 270, "y": 800, "size": 40, "fill": "#FFFFFF"})
        _, faults = engine.preview_motion_scene(compiled(scene), [1.0], width=540, height=960, font_family="Cairo")
        self.assertIn("leaves the safe frame", " ".join(faults))
        self.assertIn("overlaps the captions", " ".join(faults))

    def test_registry_returns_a_finished_file_or_a_fallback(self):
        ctx = {"channel_id": "tamanina_space", "width": 270, "height": 480, "fps": 4, "duration_sec": 4.0, "font_name": "Cairo", "approved_text": LINE}
        with tempfile.TemporaryDirectory() as tmp:
            ctx["output_mp4_path"] = str(Path(tmp) / "s.mp4")
            done = run_registered_scene_engine("motion_director", {"motion_scene": SCENE, "caption_phrases": PHRASES}, ctx)
            self.assertTrue(done["ok"], done)
            self.assertGreater(Path(done["video_path"]).stat().st_size, 1000)
            failed = run_registered_scene_engine("motion_director", {"motion_scene": {"layers": []}, "caption_phrases": PHRASES}, ctx)
            self.assertTrue(failed["fallback_required"])


class AuthorLoop(unittest.TestCase):
    EPISODE = {"title_ar": "عنوان"}

    def run_author(self, replies, faults=(), scenes=None, channel="tamanina_space"):
        asked = []

        def ask(prompt, **kwargs):
            asked.append((prompt, kwargs))
            reply = replies[len(asked) - 1] if len(asked) <= len(replies) else None
            return reply, {"ok": bool(reply)}

        script = {"scenes": scenes or [{"visual_source": "motion_director", "motion_brief_ar": "ستارة بتتفتح", "voiceover": LINE},
                                       {"visual_source": "stock_footage", "voiceover": "تاني"}]}
        with mock.patch.object(author, "_contact_sheet", return_value=b"jpg"):
            result = author.author_motion_scenes(self.EPISODE, script, channel_id=channel, width=1080, height=1920, font_family="Cairo",
                                                 ask=ask, preview=lambda *a, **k: ([b"x"], list(faults)))
        return result, asked

    def reply(self, **fields):
        return {"scenes": [{"id": "scene_0", **fields}]}

    def test_author_sees_the_preview_before_the_scene_is_accepted(self):
        result, asked = self.run_author([self.reply(motion_scene=SCENE), self.reply(verdict="keep")])
        self.assertEqual(result["scenes"], {0: SCENE})
        self.assertEqual(result["requests"], 2)
        self.assertEqual(asked[1][1]["images"], [b"jpg"])
        self.assertIn("no face", asked[0][0])
        self.assertNotIn("no face", self.run_author([None], channel="science_lab")[1][0][0])

    def test_fix_replaces_an_invalid_draft(self):
        fixed = {**SCENE, "grain": 0.1}
        result, asked = self.run_author([self.reply(motion_scene={"layers": []}), self.reply(verdict="fix", motion_scene=fixed)])
        self.assertEqual(result["scenes"][0], fixed)
        self.assertIn("the scene is empty", asked[1][0])

    def test_nothing_unseen_rejected_or_faulty_is_rendered(self):
        draft = self.reply(motion_scene=SCENE)
        for replies, faults, status in (([draft], (), "NOT_REVIEWED"), ([draft, self.reply(verdict="reject")], (), "REJECTED_BY_AUTHOR"),
                                        ([draft, self.reply(verdict="keep")], ("text leaves the safe frame",), "INVALID"), ([None], (), "NOT_WRITTEN")):
            result, _ = self.run_author(replies, faults)
            self.assertEqual((result["scenes"], result["report"][0]["status"]), ({}, status))

    def test_no_request_without_motion_scenes_and_quran_is_never_taken(self):
        scenes = [{"visual_source": "motion_director", "is_quran_recitation": True, "voiceover": "x"}, {"visual_source": "stock_footage", "voiceover": "y"}]
        result, asked = self.run_author([], scenes=scenes)
        self.assertEqual((result["requests"], asked), (0, []))

    def test_modesty_guard_runs_before_any_request(self):
        with mock.patch.object(author, "assert_tamanina_modesty_prompt_safe", side_effect=ValueError("POLICY")):
            result, asked = self.run_author([None])
        self.assertEqual((result["report"], asked), ([{"scene": 1, "status": "POLICY_BLOCKED"}], []))

    def test_episode_time_limit_is_reported(self):
        long_line = " ".join(["كلمة"] * 100)
        scenes = [{"visual_source": "motion_director", "voiceover": long_line}, {"visual_source": "motion_director", "voiceover": long_line}]
        result, _ = self.run_author([None], scenes=scenes)
        self.assertEqual(result["report"][0], {"scene": 2, "status": "OVER_EPISODE_TIME", "limit_sec": engine.MAX_SECONDS_PER_EPISODE})


if __name__ == "__main__":
    unittest.main()
