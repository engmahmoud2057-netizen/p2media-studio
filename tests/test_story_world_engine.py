"""Story World films what an employee wrote, reports every mistake, and stays unreachable until it is turned on."""
import copy
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "studio")]

from studio.engines import story_world_engine as engine  # noqa: E402
from studio.engines.motion_director_engine import MotionSpecError  # noqa: E402
from studio.story_world import author, contest  # noqa: E402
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

    def test_it_is_one_choice_among_others_and_one_switch_closes_it(self):
        self.assertEqual("False", self.ids({}))
        self.assertEqual("True", self.ids({"STORY_WORLD_ENABLED": "1"}))
        catalog = (ROOT / "functions/_domain/media/studio-engine-catalog.js").read_text(encoding="utf-8")
        self.assertIn("engine_id: 'story_world'", catalog)
        self.assertIn(f"{author.FILM_SECONDS['short']:.0f} ثواني في الشورت و{author.FILM_SECONDS['long']:.0f} في الطويل", catalog)
        studio = (ROOT / ".github/workflows/creator_os_studio.yml").read_text(encoding="utf-8")
        self.assertIn("STORY_WORLD_ENABLED: '1'", studio)
        minutes = author.FILM_SECONDS["long"] * engine.RENDER_SECONDS_PER_SECOND / 60
        self.assertLessEqual(minutes, 90 * .4, "filming may not use the time the rest of a long episode needs")

    def plan(self, scenes, enabled="1", **options):
        written = []

        def write(stories, **kwargs):
            written.append((stories, kwargs))
            return {"wide": False, "sheets": {}, "scenes": {s["id"]: SCENE for s in stories[:1]}, "report": {s["id"]: {"status": "x"} for s in stories}, "requests": []}

        with mock.patch.dict(os.environ, {"STORY_WORLD_ENABLED": enabled}):
            return author.author_episode_worlds({}, {"scenes": scenes}, channel_id="tamanina_space", forbid_living=True, write=write, **{"long_form": False, **options}), written

    def test_only_scenes_the_team_gave_it_are_written_and_never_a_recitation(self):
        scenes = [{"visual_source": "stock", "voiceover": TEXT}, {"visual_source": "story_world", "voiceover": TEXT},
                  {"visual_source": "story_world", "voiceover": TEXT, "is_quran_recitation": True}, {"custom_engine_id": "story_world", "voiceover": TEXT}]
        plan, written = self.plan(scenes, long_form=True)
        self.assertEqual([["1", "3"]], [[s["id"] for s in stories] for stories, _ in written])
        self.assertEqual(((640, 360), "tamanina_space"), (written[0][1]["size"], written[0][1]["written_for"]))
        self.assertEqual([1], list(plan["scenes"]))
        self.assertEqual([], self.plan(scenes, enabled="0")[1])

    def test_a_place_that_loses_to_real_footage_gives_its_moment_to_it(self):
        scenes = [{"visual_source": "story_world", "voiceover": TEXT, "stock_query_en": "old sea port"}]

        def write(stories, **kwargs):
            self.assertEqual("old sea port", stories[0]["footage_en"])
            return {"wide": True, "sheets": {"0": b"place"}, "scenes": {"0": SCENE}, "report": {"0": {"status": "KEPT"}}, "requests": []}

        for winner, kept, footage in (("footage", [], [0]), ("neither", [], []), ("place", [0], []), ("tie", [0], []), ("not_judged", [0], [])):
            with mock.patch.dict(os.environ, {"STORY_WORLD_ENABLED": "1"}), mock.patch.object(contest, "find_footage", return_value={"sheet": b"real"}), \
                    mock.patch.object(contest, "judge", return_value={"0": {"winner": winner, "readings": []}}) as judge:
                plan = author.author_episode_worlds({}, {"scenes": scenes}, channel_id="tamanina_space", forbid_living=True, long_form=True, write=write)
            self.assertEqual((kept, footage), (list(plan["scenes"]), plan["use_footage"]), winner)
            self.assertEqual(b"place", judge.call_args[0][0][0]["place"])
        with mock.patch.dict(os.environ, {"STORY_WORLD_ENABLED": "1"}), mock.patch.object(contest, "find_footage", side_effect=OSError("offline")):
            plan = author.author_episode_worlds({}, {"scenes": scenes}, channel_id="tamanina_space", forbid_living=True, long_form=True, write=write)
        self.assertEqual([0], list(plan["scenes"]), "no contest is not a reason to lose the place")

    def test_a_scene_the_machine_has_no_time_for_is_reported_not_started(self):
        plan, written = self.plan([{"visual_source": "story_world", "voiceover": "كلمة " * 18}] * 2)
        self.assertEqual(1, len(written[0][0]))
        self.assertIn("NO_TIME_LEFT_TO_FILM", [r["status"] for r in plan["report"]])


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


PINE = {"shape": "plant", "height": 6, "radius": .15, "material": "bark", "branching": 1, "branches": 30, "angle": 95, "cone": 1,
        "leaves": {"kind": "needle", "size": .3, "count": 20, "material": "green"}}
OPEN = {"sea": None, "air": {"fog": .05, "color": [.6, 1, 1.1]}, "ground": {"land": "mountains", "height": 40, "size": 90, "flat_radius": 20, "material": "snowy"},
        "materials": {"snowy": {"light": [.3, .3, .3], "pattern": "layers", "size": 6, "top": {"color": [.85, .88, .94], "from": .4}},
                      "bark": {"light": [.15, .1, .07], "pattern": "grain", "size": .3}, "green": {"light": [.05, .1, .05], "see_through": .4}},
        "scatter": [{"part": PINE, "count": 60, "area": {"at": [0, -20], "radius": 30}, "gap": 2}], "parts": []}


class OpenRecipes(unittest.TestCase):
    """Whatever the story needs is described, not picked from a closed list."""

    def scene(self, **changes):
        scene = {**copy.deepcopy(SCENE), **copy.deepcopy(OPEN), **changes}
        scene.pop("sea") if scene.get("sea") is None else None
        return scene

    def problems(self, **changes):
        try:
            compile_story_world(self.scene(**changes))
        except MotionSpecError as exc:
            return " | ".join(exc.problems)
        return ""

    def test_her_own_surfaces_reach_the_land_and_every_part(self):
        recipes, land = lines(self.scene(), "recipe"), lines(self.scene(), "dunes")[0]
        self.assertEqual((3, 40), (len(recipes), land[-2]))
        self.assertEqual([41, 42], [lines(self.scene(), "plant")[0][0], lines(self.scene(), "plant")[0][15]])

    def test_an_undescribed_surface_says_how_to_add_it(self):
        self.assertIn("describe it under materials", self.problems(ground={"land": "hills", "height": 2, "material": "lava"}))

    def test_wrong_words_and_numbers_are_named(self):
        for changes, said in (({"materials": {"x": {"light": [.1, .1, .1], "pattern": "zebra"}}}, "materials.x.pattern"), ({"ground": {"land": "city"}}, "ground.land"),
                              ({"scatter": [{"part": PINE, "count": 9000, "area": {"radius": 9}}]}, "scatter[0].count"),
                              ({"scatter": [{"part": PINE, "count": 3500, "area": {"radius": 9}}] * 2}, "7000 copies"),
                              ({"materials": {"x": {"light": ["1; rm", 0, 0]}}}, "materials.x.light")):
            self.assertIn(said, self.problems(**changes))

    def test_copies_are_different_individuals(self):
        self.assertEqual(3, len({plant[-1] for plant in lines(self.scene(), "plant")}))

    def test_the_way_she_wrote_sand_before_still_works(self):
        old = lines({**SCENE, "sea": None, "dunes": {"height": 3}}, "dunes")[0]
        self.assertEqual([0.0, MATERIALS["sand"]], [old[8], old[11]])


class Contest(unittest.TestCase):
    PAIR = {"id": "s", "voiceover": TEXT, "place": b"place", "footage": b"footage"}

    def verdict(self, *choices, **options):
        asked = []

        def ask(prompt, **kwargs):
            asked.append((prompt, kwargs))
            choice = choices[len(asked) - 1]
            return (None, {"ok": False}) if choice is None else ({"moments": [{"id": "s", "choice": choice, "a_shows": "a", "b_shows": "b"}]}, {"model": "fake"})

        return contest.judge([self.PAIR], ask=ask, **options)["s"], asked

    def test_the_order_is_turned_round_and_the_judge_is_told_nothing(self):
        result, asked = self.verdict("A", "B")
        self.assertEqual("place", result["winner"])
        self.assertEqual([[b"place", b"footage"], [b"footage", b"place"]], [k["images"] for _, k in asked])
        for prompt, kwargs in asked:
            self.assertNotIn("written_for", kwargs)
            self.assertNotRegex(prompt.lower(), r"engine|stock|generated|rendered|yara|3d")

    def test_only_an_agreement_decides(self):
        self.assertEqual(["tie", "footage", "neither", "not_judged"], [self.verdict(*c)[0]["winner"] for c in (("A", "A"), ("B", "A"), ("neither", "neither"), ("A", None))])

    def test_what_was_seen_is_recorded_under_the_right_name(self):
        first, second = self.verdict("A", "B")[0]["readings"]
        self.assertEqual(("a", "b"), (first["place_shows"], second["place_shows"]))

    def test_living_beings_rule_reaches_the_judge(self):
        self.assertEqual([True, False], [author.NO_LIVING in self.verdict("A", "A", forbid_living=f)[1][0][0] for f in (True, False)])

    def test_no_words_to_search_with_means_no_footage(self):
        self.assertIsNone(contest.find_footage({**STORY, "footage_en": ""}, Path("unused"), channel_id="", size=(36, 64)))

    def test_a_dead_link_moves_to_the_next_clip_and_photos_are_not_footage(self):
        clips = [mock.Mock(media_type="image", asset_id="photo"), mock.Mock(media_type="video", asset_id="dead"), mock.Mock(media_type="video", asset_id="good")]
        with mock.patch.object(contest.stock, "select_best_licensed_clip", return_value=(clips[0], clips)), \
                mock.patch.object(contest.stock, "download_licensed_media_file", side_effect=lambda clip, folder: clip.asset_id), \
                mock.patch.object(contest, "footage_frames", side_effect=[OSError("dead"), np.zeros((4, 64, 36, 3), np.uint8)]):
            self.assertIs(clips[2], contest.find_footage({**STORY, "footage_en": "sea rock"}, Path("unused"), channel_id="", size=(36, 64))["clip"])

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_a_wide_clip_is_cropped_to_the_tall_frame(self):
        with tempfile.TemporaryDirectory() as folder:
            clip = Path(folder) / "c.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=320x180:d=3", str(clip)], check=True)
            self.assertEqual((4, 64, 36, 3), contest.footage_frames(clip, seconds=2, size=(36, 64)).shape)


class TimeOnTheMachine(unittest.TestCase):
    def test_a_slow_machine_films_smaller_and_says_when_it_cannot(self):
        sizes = [engine.affordable_size(s / (720 * 1280), 1080, 1920, 24) for s in (4, 8, 13, 40)]
        self.assertEqual([(720, 1280), (540, 960), (432, 768), None], sizes)

    def test_the_cost_of_a_pixel_comes_from_the_renderers_own_clock(self):
        self.assertAlmostEqual(2.0 / (2 * engine.PASSES * 100), engine._pixel_seconds("x\nframes 2 2.0s\n", 10, 10))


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

    def film(self, scene, frames=10, relight="4"):
        with tempfile.TemporaryDirectory() as temp, mock.patch.dict(os.environ, {"RELIGHT": relight}):
            raw = Path(temp) / "raw"
            subprocess.run(engine._command(compile_story_world(scene), Path(temp), frames / 24, 96, 160, 4, 24, str(raw), []), check=True, capture_output=True)
            return np.frombuffer(raw.read_bytes(), np.uint8).reshape(-1, 160, 96, 3).astype(float)

    def copies_placed(self, **changes):
        scene = {**{k: v for k, v in SCENE.items() if k != "sea"}, **{k: v for k, v in copy.deepcopy(OPEN).items() if v is not None}, **changes}
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / "o"
            done = subprocess.run(engine._command(compile_story_world(scene), Path(folder), 1, 96, 160, 1, 24, str(out), [0]), capture_output=True, text=True, timeout=120)
            self.assertEqual(0, done.returncode, done.stderr)
            return int(re.search(r"(\d+) of 60 placed", done.stderr)[1]), np.frombuffer(out.read_bytes(), np.uint8)

    def test_a_forest_on_a_snowy_mountain_is_filmed(self):
        placed, picture = self.copies_placed()
        self.assertGreater(placed, 40)
        self.assertGreater(picture.std(), 10)

    def test_copies_never_stand_in_deep_water(self):
        under = {"land": "plain", "height": 0, "size": 60, "material": "snowy", "slope": [0, 0], "flat_at": [0, -3, 0]}
        self.assertEqual(0, self.copies_placed(ground=under, sea={"height": .1, "wind": 5})[0])

    def test_carried_light_looks_like_light_computed_every_frame(self):
        carried, fresh = self.film(SCENE), self.film(SCENE, relight="1")
        self.assertLess(np.abs(carried[-1] - fresh[-1]).mean(), 4)
        steady = [np.abs(np.diff(f, axis=0)).mean() for f in (carried, fresh)]
        self.assertLess(steady[0], steady[1] * 1.15)

    def test_a_revealed_line_grows_during_the_shot(self):
        line = {"shape": "line", "material": "flame", "points": [[-4, 5, 2], [4, 5, 2]], "radius": .25}
        with_line = self.film({**SCENE, "reveal": [{"from": .1, "to": .8, "parts": [line]}]})
        changed = (np.abs(with_line - self.film(SCENE)).max(axis=3) > 40).sum(axis=(1, 2))
        self.assertLess(changed[0], 5)
        self.assertLess(changed[0], changed[5])
        self.assertLess(changed[5], changed[9])

    def test_falling_snow_is_seen_in_the_open_and_hidden_by_what_stands_in_front(self):
        snow = {"air": {"floating": [{"kind": "snow", "amount": 1}]}}
        clear = {**SCENE, "air": {}}
        self.assertGreater(np.abs(self.film({**clear, **snow}, 2) - self.film(clear, 2)).max(), 20)
        board = {"shape": "box", "material": "stone", "at": [12, 3, 19.75], "half": [3, 3, .02]}
        wall = {**clear, "parts": SCENE["parts"] + [board], "camera": {"keys": [{"at": a, "from": [12, 3, 20], "look": [12, 3, 0], "lens": 45} for a in (0, 1)]}}
        self.assertLess(np.abs(self.film({**wall, **snow}, 2) - self.film(wall, 2)).max(), 1)

    def test_a_picture_with_nothing_in_it_is_a_fault(self):
        bare = np.full((1, 160, 96, 3), 120, np.uint8)
        self.assertTrue(engine._measured_faults(bare))


if __name__ == "__main__":
    unittest.main()
