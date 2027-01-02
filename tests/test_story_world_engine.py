"""Story World films what an employee wrote, reports every mistake, and stays unreachable until it is turned on."""
import copy
import json
import os
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "studio")]

from studio.engines import story_world_engine as engine  # noqa: E402
from studio.engines.motion_director_engine import MotionSpecError  # noqa: E402
from studio.story_world import author  # noqa: E402
from studio.story_world.pieces import PIECES  # noqa: E402
from studio.story_world.scene import GRAMMAR, MATERIALS, compile_story_world, grammar  # noqa: E402

TEXT = "نار فوق صخرة عند البحر"
SCENE = {
    "sky": {"light_from": [-.6, .35, -.8], "light": [1.5, 1.5, 1.5], "top": [.2, .25, .3], "horizon": [.5, .5, .5], "glow": [.1, .1, .1],
            "cloud_lit": [1, 1, 1], "cloud_shade": [.2, .2, .2], "cloud_cover": .4},
    "air": {"fog": .002}, "sea": {"height": .2, "wind": 8},
    "parts": [{"shape": "rock", "material": "stone", "at": [0, -1, 0], "half": [9, 4, 7]},
              {"shape": "repeat", "count": 4, "turn_step": 90, "at": [0, 2, 0], "part": {"shape": "box", "material": "stone", "at": [2, 1, 0], "half": [.3, 1, .3]}}],
    "camera": {"keys": [{"at": 0, "from": [12, 3, 20], "look": [0, 2, 0], "lens": 45}, {"at": 1, "from": [6, 4, 16], "look": [0, 3, 0], "lens": 45}]},
    "grade": {"exposure": 1},
}
STORY = {"id": "s", "seconds": 4, "voiceover": TEXT, "approved_text": TEXT}


def problems_of(**changes):
    scene = copy.deepcopy(SCENE)
    scene.update(changes)
    try:
        compile_story_world(scene, approved_text=TEXT)
    except MotionSpecError as exc:
        return " | ".join(exc.problems)
    return ""


def lines(scene, word):
    return [[float(x) for x in line.split()[1:]] for line in compile_story_world(scene)["text"].splitlines() if line.split()[0] == word]


class SceneCompiler(unittest.TestCase):
    def test_every_mistake_is_reported_at_once_with_its_place(self):
        found = problems_of(parts=[{"shape": "blob"}, {"shape": "box", "material": "gold", "half": [1, 1]}], grade={}, surprise=1)
        for piece in ("parts[0]", "shape is not one of", "'gold' is not one of", "half: needs 3 numbers", "grade.exposure: is missing", "unknown keys surprise"):
            self.assertIn(piece, found)

    def test_hostile_or_broken_values_never_reach_the_renderer(self):
        for value in (float("nan"), float("inf"), "1; rm", True, None, 1e30):
            self.assertIn("half", problems_of(parts=[{"shape": "box", "material": "stone", "half": [value, 1, 1]}]), value)
        self.assertEqual("", problems_of())
        for scene in (None, [], "x"):
            with self.assertRaises(MotionSpecError):
                compile_story_world(scene)

    def test_too_many_copies_are_refused_instead_of_filling_the_machine(self):
        inner = {"shape": "repeat", "count": 200, "part": {"shape": "repeat", "count": 200, "part": {"shape": "box", "material": "stone", "half": [1, 1, 1]}}}
        self.assertIn("more than", problems_of(parts=[inner]))

    def test_repeat_turns_copies_around_its_point(self):
        scene = {**SCENE, "parts": SCENE["parts"][1:]}
        centres = {(round(b[2], 3) + 0.0, round(b[4], 3) + 0.0) for b in lines(scene, "box")}
        self.assertEqual({(2, 0), (0, -2), (-2, 0), (0, 2)}, centres)

    def test_wall_opening_is_a_real_hole_and_lights_a_closed_room(self):
        wall = {"shape": "wall", "material": "plaster", "length": 4, "height": 3, "thick": .2, "openings": [{"x": 0, "y": 1, "w": 1, "h": 1}]}
        scene = {**SCENE, "parts": [wall], "inside": {"window_light": [1, 1, 1], "fill": [0, 0, 0]}}
        del scene["sea"]
        boxes = lines(scene, "box")
        self.assertAlmostEqual(4 * 3 - 1, sum(4 * b[5] * b[6] for b in boxes), places=3)
        self.assertFalse(any(abs(0 - b[2]) < b[5] and abs(1.5 - b[3]) < b[6] for b in boxes))
        self.assertEqual(1, len(lines(scene, "window")))

    def test_only_approved_words_can_be_written_in_a_book(self):
        book = {"shape": "open_book", "title": "نار", "lines": ["كلام مخترع"]}
        self.assertIn("كلام مخترع", problems_of(parts=[book]))
        self.assertEqual("", problems_of(parts=[{**book, "lines": ["فوق صخرة"]}]))

    def test_grammar_lists_every_material_and_piece(self):
        text = grammar()
        self.assertEqual([], [m for m in MATERIALS if m not in GRAMMAR])
        self.assertEqual([], [p for p in PIECES if f"{p} (" not in text])

    def test_every_piece_compiles(self):
        for name in PIECES:
            self.assertEqual("", problems_of(parts=[{"shape": "piece", "name": name}]), name)


class Locked(unittest.TestCase):
    def ids(self, value):
        env = {k: v for k, v in os.environ.items() if k != "STORY_WORLD_ENABLED"}
        code = "from studio.engines.registry import list_registered_scene_engines as l; print('story_world' in [e['engine_id'] for e in l()])"
        return subprocess.run([sys.executable, "-c", code], cwd=ROOT, env={**env, **value}, capture_output=True, text=True, check=True).stdout.strip()

    def test_no_episode_can_reach_it_until_it_is_turned_on(self):
        self.assertEqual("False", self.ids({}))
        self.assertEqual("True", self.ids({"STORY_WORLD_ENABLED": "1"}))
        catalog = (ROOT / "functions/_domain/media/studio-engine-catalog.js").read_text(encoding="utf-8")
        self.assertNotIn("story_world", catalog)


class Authoring(unittest.TestCase):
    def run_author(self, replies, faults=()):
        asked, faults = [], list(faults)

        def ask(prompt, **kwargs):
            asked.append((prompt, kwargs))
            reply = replies[len(asked) - 1] if len(asked) <= len(replies) else None
            return (None, {"ok": False, "error": "AGENT_UNAVAILABLE"}) if reply is None else ({"scenes": [{"id": "s", **reply}]}, {"ok": True, "model": "fake"})

        def preview(compiled, moments, **kwargs):
            return np.zeros((len(moments), 8, 4, 3), np.uint8), (faults.pop(0) if faults else [])

        return author.author_story_worlds([STORY], ask=ask, preview=preview), asked

    def test_she_sees_real_frames_before_keeping(self):
        result, asked = self.run_author([{"story_world": SCENE}, {"verdict": "keep"}])
        self.assertEqual({"s": SCENE}, result["scenes"])
        self.assertEqual([0, 1], [len(k.get("images", ())) for _, k in asked])

    def test_a_scene_with_a_measured_fault_cannot_be_kept(self):
        result, _ = self.run_author([{"story_world": SCENE}, {"verdict": "keep"}, {"verdict": "keep"}], faults=[["black"], ["black"]])
        self.assertEqual({}, result["scenes"])

    def test_her_correction_replaces_the_draft_and_is_looked_at(self):
        better = {**SCENE, "grade": {"exposure": 1.4}}
        result, asked = self.run_author([{"story_world": {"broken": 1}}, {"story_world": better}, {"verdict": "keep"}])
        self.assertEqual(better, result["scenes"]["s"])
        self.assertIn("unknown keys broken", asked[1][0])
        self.assertEqual(3, len(asked))

    def test_writing_mistakes_never_use_up_her_looks_at_the_picture(self):
        # Pilot 2027-01-02: both looks went to missing "shape" and "material", and two unseen places were filmed.
        unreadable, fixed = {"broken": 1}, {**SCENE, "grade": {"exposure": 1.4}}
        result, asked = self.run_author([{"story_world": unreadable}, {"story_world": unreadable}, {"story_world": SCENE}, {"verdict": "fix", "story_world": fixed}, {"verdict": "keep"}])
        self.assertEqual({"s": fixed}, result["scenes"])
        self.assertEqual([0, 0, 0, 1, 1], [len(k.get("images", ())) for _, k in asked])

    def test_a_last_correction_she_never_saw_is_not_filmed(self):
        result, _ = self.run_author([{"story_world": SCENE}, *[{"verdict": "fix", "story_world": SCENE}] * author.MAX_LOOKS])
        self.assertEqual(({}, "FIX_NOT_SEEN"), (result["scenes"], result["report"]["s"]["status"]))

    def test_a_place_that_stays_unreadable_is_dropped(self):
        result, asked = self.run_author([{"story_world": {"broken": 1}}] * 9)
        self.assertEqual(({}, "INVALID", 1 + author.MAX_REPAIRS), (result["scenes"], result["report"]["s"]["status"], len(asked)))

    def test_silence_or_rejection_renders_nothing(self):
        for replies, status in (([], "NOT_WRITTEN"), ([{"story_world": SCENE}], "NOT_REVIEWED"), ([{"story_world": SCENE}, {"verdict": "reject"}], "REJECTED_BY_AUTHOR")):
            result, _ = self.run_author(replies)
            self.assertEqual(({}, status), (result["scenes"], result["report"]["s"]["status"]))

    def test_living_beings_rule_reaches_her(self):
        _, asked = self.run_author([{"story_world": SCENE}])
        self.assertTrue(all(author.NO_LIVING in prompt for prompt, _ in asked))


@unittest.skipUnless(shutil.which("clang++"), "needs clang++")
class Filming(unittest.TestCase):
    def test_real_frames_change_and_follow_the_written_scene(self):
        moments = [0.05, 0.95]
        frames, faults = engine.preview_story_world(compile_story_world(SCENE), moments, seconds=2, width=96, height=160)
        self.assertEqual(((2, 160, 96, 3), []), (frames.shape, faults))
        dark = json.loads(json.dumps(SCENE))
        dark["sky"].update({k: [0, 0, 0] for k in ("light", "top", "horizon", "glow", "cloud_lit", "cloud_shade")})
        _, faults = engine.preview_story_world(compile_story_world(dark), moments, seconds=2, width=96, height=160)
        self.assertIn("almost everything is black", " ".join(faults))


if __name__ == "__main__":
    unittest.main()
