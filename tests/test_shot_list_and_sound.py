"""A chapter filmed as shots keeps one voice and exact cuts; a written sound is performed, or refused with its reason."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from studio import halal_foley_engine as mixer  # noqa: E402
from studio import shot_list as film  # noqa: E402
from studio.sound_recipe import perform_layers  # noqa: E402
from studio.studio_atomic_claim import report_that_fits  # noqa: E402
from studio.visual_intent_director import build_visual_contract, evaluate_visual_fidelity  # noqa: E402

WORDS = [f"كلمة{i}" for i in range(30)]


def chapter(**more):
    return {"voiceover": " ".join(WORDS), "voice_name": "Orus", "chapter_title_ar": "البداية", "on_screen_title_ar": "البداية", "flux_prompt_en": "chapter picture",
            "sub_shots": [{}, {}], "sound_layers": [{"name": "ريح", "kind": "noise", "low_hz": 80, "high_hz": 500}],
            "shots": [{"from_ar": "كلمة0", "from_word": 0, "flux_prompt_en": "a", "sound_layers": [{"name": "خبطة", "kind": "hit", "modes_hz": [200], "at_sec": [1, 2]}]},
                      {"from_ar": "كلمة12", "from_word": 12, "stock_query_en": "b", "foley_cue": "wood_knock", "breath_sec": 1.5},
                      {"from_ar": "كلمة20", "from_word": 20, "visual_source": "story_world", "story_world_brief_ar": "بحر"}], **more}


class Shots(unittest.TestCase):
    def test_every_word_is_filmed_once_and_each_shot_has_only_its_own_picture(self):
        scenes = film.expand_shots([chapter(), {"voiceover": "ختام", "flux_prompt_en": "c"}])
        self.assertEqual(4, len(scenes))
        self.assertEqual(" ".join(WORDS), " ".join(s["voiceover"] for s in scenes[:3]))
        self.assertEqual(["a", None, None], [s.get("flux_prompt_en") for s in scenes[:3]])
        self.assertFalse(any("sub_shots" in s for s in scenes[:3]))
        self.assertEqual(["Orus"] * 3, [s["voice_name"] for s in scenes[:3]])
        self.assertEqual(["البداية", "", ""], [s["on_screen_title_ar"] for s in scenes[:3]], "the title appears once")
        self.assertEqual([0, 0, 0, 1], [s["_chapter"] for s in scenes])
        self.assertNotIn("_spoken_by", scenes[3])

    def test_a_recitation_is_never_cut_and_broken_shots_do_not_lose_words(self):
        recitation = chapter(is_quran_recitation=True)
        self.assertEqual([{**recitation, "_chapter": 0}], film.expand_shots([recitation]))
        odd = chapter()
        odd["shots"] = [{"from_word": 4, "flux_prompt_en": "a"}, {"from_word": 2}, {"from_word": 99}, {"from_word": True}, "x", {"from_word": 9, "flux_prompt_en": "b"}]
        scenes = film.expand_shots([odd])
        self.assertEqual([(0, 2), (2, 9), (9, 30)], [s["_words"] for s in scenes])
        self.assertEqual(1, len(film.expand_shots([chapter(shots=[])])))

    def cut(self, seconds=12.3):
        scenes = film.expand_shots([chapter()])
        voice = (np.sin(np.arange(int(seconds * film.RATE)) * .03)[:, None] * [[9000, 9000]]).astype(np.int16)
        words = film.word_times(WORDS, None, (0.2, seconds - .4))
        return scenes, voice, words, film.cut_chapter(voice, words, scenes)

    def test_cuts_fall_on_film_frames_between_words_and_the_silence_is_the_writers(self):
        scenes, voice, words, (audio, begins, said) = self.cut()
        self.assertEqual(0, len(audio) % film.FRAME)
        self.assertEqual(begins[-1] * film.FRAME, len(audio))
        self.assertLess(abs(begins[1] / film.FPS - words[12][0]), .06)
        added = (len(audio) - len(voice)) / film.RATE
        self.assertTrue(1.5 <= added < 1.5 + 1 / film.FPS + 1e-6, added)
        quiet = audio[int((begins[2] / film.FPS - 1.4) * film.RATE):begins[2] * film.FRAME]
        self.assertEqual(0, np.abs(quiet).max())
        self.assertAlmostEqual(said[20][0] - words[20][0], 1.5, places=2)
        self.assertTrue(np.array_equal(audio[:begins[1] * film.FRAME], voice[:begins[1] * film.FRAME]), "the voice itself is untouched")

    def test_every_renderer_gives_a_shot_the_same_number_of_frames(self):
        for frames in range(24, 2000):
            seconds = film.screen_seconds(frames)
            shown = float(f"{seconds:.2f}")
            self.assertEqual(frames, int(np.ceil(shown * film.FPS - 1e-9)))
            self.assertEqual(frames, int(round(seconds * film.FPS)))

    def test_sounds_start_with_their_picture(self):
        scenes, _, _, (_, begins, _) = self.cut()
        layers, cues = film.chapter_sounds(chapter(), scenes, begins)
        self.assertEqual(["ريح", "خبطة"], [x["name"] for x in layers])
        self.assertEqual([1, 2], layers[1]["at_sec"])
        self.assertAlmostEqual(begins[1] / film.FPS + .02, cues[0]["at_sec"])
        late = film.chapter_sounds({}, [{"sound_layers": [{"kind": "noise"}, {"kind": "noise", "at_sec": 2, "seconds": 9}]}], [48, 96])[0]
        self.assertEqual([(2.0, 2.5), (4.0, 9)], [(x["at_sec"], x["seconds"]) for x in late])

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_fifty_cuts_keep_picture_and_sound_together(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            wavs, pictures, total = [], [], 0
            for k in range(50):
                frames = 24 + (k * 7) % 40
                total += frames
                wavs.append(folder / f"{k}.wav")
                film.write_wav(wavs[-1], np.zeros((frames * film.FRAME, 2), np.int16))
                made = folder / f"{k}.mp4"
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c=gray:s=128x72:r={(24, 30)[k % 2]}", "-t", f"{film.screen_seconds(frames) + (k % 3 - 1) * .1:.2f}", str(made)], check=True)
                pictures.append(made)
            counts = film.exact_track(wavs, folder / "track.wav")
            lines = "\n".join(f"file '{film.fit_frames(p, n, folder)}'" for p, n in zip(pictures, counts))
            (folder / "list.txt").write_text(lines)
            out = folder / "out.mp4"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(folder / "list.txt"), "-i", str(folder / "track.wav"), "-map", "0:v", "-map", "1:a", "-r", "24", str(out)], check=True)
            shown = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(out)], check=True, capture_output=True, text=True).stdout
            self.assertEqual(total, int(shown.strip().strip(",")))


class Fidelity(unittest.TestCase):
    def contract(self, shots):
        scene = {"flux_prompt_en": "x", "_chapter": 0, **({"_spoken_by": {}} if shots else {})}
        return build_visual_contract([{"idx": i, "dur_s": 5} for i in range(20)], [{**scene, "flux_prompt_en": f"x{i}"} for i in range(20)], [])

    def reply(self, wrong, missing=0):
        return {"scene_fidelity": [{"scene": i + 1, "shown": "y", "serves_plan": i >= wrong} for i in range(20 - missing)]}

    def test_shots_are_held_to_the_share_a_chapter_picture_had(self):
        status = lambda shots, *a: evaluate_visual_fidelity(self.contract(shots), self.reply(*a))["status"]  # noqa: E731
        self.assertEqual(["FAITHFUL", "FAITHFUL", "DRIFTED"], [status(True, n) for n in (0, 1, 2)])
        self.assertEqual("DRIFTED", status(False, 1), "a film without shots keeps its strict rule")
        self.assertEqual(["FAITHFUL", "NOT_REPORTED"], [status(True, 0, 1), status(True, 0, 2)])
        self.assertEqual("NOT_REPORTED", status(False, 0, 1))
        self.assertEqual(1, len(evaluate_visual_fidelity(self.contract(True), self.reply(1))["notes_ar"]), "it is still written down")


class Report(unittest.TestCase):
    def test_the_report_of_a_fifty_shot_film_is_accepted_and_keeps_its_verdict(self):
        shots = [{"flux_prompt_en": "Wide shot of an abandoned stone harbour at first light, wet ropes on the quay, " * 4,
                  "voiceover": "كلمة عربية طويلة " * 7, "_chapter": i // 8, "_spoken_by": {}} for i in range(60)]
        stock = [{"scene_index": i, "provider": "pexels", "asset_id": f"pexels_{i}", "source_url": "https://www.pexels.com/video/a-long-title-of-the-video/",
                  "license_name": "Pexels License", "license_url": "https://www.pexels.com/license/", "query_used": "old stone harbour", "creator_attribution": "Somebody"} for i in range(60)]
        contract = build_visual_contract([{"idx": i, "dur_s": 8} for i in range(60)], shots, stock)
        fidelity = evaluate_visual_fidelity(contract, {"scene_fidelity": [{"scene": i + 1, "shown": "an old harbour " * 9, "serves_plan": i > 0} for i in range(60)]})
        report = {"verdict": "PASS", "can_export_publish": True, "issues": [], "artifact_sha256": "a" * 64, "visual_contract": contract, "visual_fidelity": fidelity, "stock_attributions": stock}
        size = lambda r: len(json.dumps(r, ensure_ascii=False))  # noqa: E731
        self.assertGreater(size(report), 50000)
        sent = report_that_fits(report)
        self.assertLess(size(sent), 46000)
        self.assertEqual([report[k] for k in ("verdict", "can_export_publish", "issues", "artifact_sha256")], [sent[k] for k in ("verdict", "can_export_publish", "issues", "artifact_sha256")])
        self.assertEqual(["visual_contract"], sent["report_shortened"][:1])
        self.assertEqual([1], [s["scene"] for s in report_that_fits(report, 1000)["visual_fidelity"]["scenes"]], "a picture that missed its plan is never dropped")
        self.assertIn("planned", report["visual_contract"]["scenes"][0], "the original is not changed")
        small = {"verdict": "PASS", "visual_contract": {"scenes": [{"planned": "x"}]}}
        self.assertEqual(small, report_that_fits(small))


class Sound(unittest.TestCase):
    def play(self, *layers, seconds=8):
        return perform_layers(list(layers), seconds, forbidden=mixer.contains_forbidden_music_token, is_clean=mixer.is_audio_free_of_musical_tones)

    def test_any_place_can_be_written(self):
        out = self.play({"name": "موج", "kind": "noise", "low_hz": 60, "high_hz": 700, "gust_every_sec": 3, "gust_depth": .8, "distance": .5},
                        {"name": "مطر", "kind": "grains", "per_sec": 90, "low_hz": 1500, "high_hz": 9000, "grain_ms": 4},
                        {"name": "سيفين", "kind": "hit", "modes_hz": [1900, 3120, 5210], "ring_ms": 400, "at_sec": [2, 2.3], "room": .6},
                        {"name": "حبل", "kind": "call", "from_hz": 320, "to_hz": 240, "rough": .8, "at_sec": 4},
                        {"name": "طائر بعيد", "kind": "call", "from_hz": 3200, "to_hz": 4100, "ms": 90, "every_sec": 2.1, "distance": .7})
        self.assertEqual(([], 5), (out["refused"], len(out["heard"])))
        self.assertTrue(np.isfinite(out["bed"]).all() and np.isfinite(out["moments"]).all())
        swords = self.play({"kind": "hit", "modes_hz": [1900, 3120, 5210], "ring_ms": 400, "at_sec": [2, 2.3]})["moments"]
        self.assertEqual(0, np.abs(swords[:int(1.99 * 48000)]).max())
        self.assertGreater(np.abs(swords[int(2 * 48000):int(2.2 * 48000)]).max(), .01)

    def test_sound_moves_across_the_picture_and_distance_softens_it(self):
        out = self.play({"kind": "noise", "low_hz": 300, "high_hz": 3000, "pan": -1, "pan_to": 1, "fade_in": 0, "fade_out": 0})["bed"]
        left, right = (np.sqrt((out[part] ** 2).mean(axis=0)) for part in (slice(0, 48000), slice(-48000, None)))
        self.assertTrue(left[0] > 3 * left[1] and right[1] > 3 * right[0])
        bright = lambda d: np.abs(np.diff(self.play({"kind": "grains", "per_sec": 50, "low_hz": 200, "high_hz": 12000, "distance": d})["bed"], axis=0)).mean()  # noqa: E731
        self.assertLess(bright(.9), bright(0) * .6)

    def test_music_is_refused_by_how_it_is_built(self):
        beat = {"kind": "hit", "modes_hz": [90], "ring_ms": 80, "every_sec": .5}
        ring = {"kind": "hit", "modes_hz": [440], "ring_ms": 800, "at_sec": [0, 1, 2]}
        for layers, said in (([{"name": "flute", "kind": "noise", "low_hz": 100, "high_hz": 900}], "music"), ([{"kind": "call", "from_hz": 440}], "note"),
                             ([{"kind": "noise", "low_hz": 439, "high_hz": 441}], "note"), ([beat, {**beat, "modes_hz": [180]}], "drum"), ([ring, ring, ring], "tune")):
            out = self.play(*layers)
            self.assertEqual(1, len(out["refused"]), layers)
            self.assertIn(said, out["refused"][0])
        later = {**beat, "at_sec": 5, "seconds": 3, "every_sec": .4}
        self.assertEqual([], self.play({**beat, "seconds": 3}, later)["refused"], "two walks at different times are not a drum")

    def test_a_writing_mistake_costs_one_layer_and_is_named(self):
        good = {"name": "نار", "kind": "grains", "per_sec": 12, "low_hz": 300, "high_hz": 6000}
        for bad in (None, 5, {}, {"kind": "light"}, {"kind": "noise"}, {"kind": "noise", "low_hz": "x", "high_hz": 9}, {"kind": "noise", "low_hz": float("nan"), "high_hz": 900},
                    {"kind": "hit"}, {"kind": "hit", "modes_hz": [True]}, {"kind": "hit", "modes_hz": [200], "at_sec": ["x"]}, {"kind": "noise", "low_hz": 900, "high_hz": 100}):
            out = self.play(bad, good, seconds=2)
            self.assertEqual((["نار"], 1), (out["heard"], len(out["refused"])), bad)
        self.assertEqual([], perform_layers("x", 2)["heard"])

    def test_the_words_stay_clear_and_silence_stays_silent(self):
        rng = np.random.default_rng(1)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "v.wav"
            voice = np.zeros((48000 * 6, 2), np.int16)
            voice[48000:48000 * 4] = (rng.standard_normal((48000 * 3, 1)) * 3200).astype(np.int16)
            film.write_wav(path, voice)
            loud = {"name": "عاصفة", "kind": "noise", "low_hz": 60, "high_hz": 5000, "gain_db": -6}
            done = mixer.mix_halal_soundscape_under_voice_wav(path, sound_layers=[loud], duration_sec=6, work_dir=Path(temp))
            self.assertEqual((True, ["عاصفة"]), (done["applied"], done["heard"]))
            self.assertIn("lowered", done["refused"][0])
            added = film.read_wav(path).astype(float) - voice
            level = lambda x: np.sqrt((x ** 2).mean())  # noqa: E731
            self.assertLess(level(added[48000:48000 * 4]), level(voice[48000:48000 * 4].astype(float)) * .3)
            self.assertGreater(level(added[int(48000 * 4.8):int(48000 * 5.3)]), 1.2 * level(added[48000 * 2:48000 * 3]), "the place comes forward when the voice rests")
            self.assertEqual("intentional_silence", mixer.mix_halal_soundscape_under_voice_wav(path, sound_layers=[], duration_sec=6, work_dir=Path(temp))["source"])


if __name__ == "__main__":
    unittest.main()
