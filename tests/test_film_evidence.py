"""The review without Google: every planned picture is looked at, the words are compared with the script, and any doubt keeps the film held."""
import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "studio")]

from studio import film_evidence as evidence, render_episode as studio  # noqa: E402

TEXT = "كان يا ما كان في قديم الزمان رجل يحفظ الأمانة ولا يراه أحد"
WORDS = [{"text": w, "start": i * .5, "end": i * .5 + .4} for i, w in enumerate(TEXT.split())]
CLEAN = {"mean_volume_db": -19.0, "max_volume_db": -1.0, "longest_black_sec": 0.0, "longest_silence_sec": 1.0, "longest_still_picture_sec": 0.0, "seconds": 40}
PASS = {"score": 91, "verdict": "PASS", "lip_sync_ok": True, "pronunciation_ok": True, "captions_ok": True, "issues_ar": [], "summary_ar": "سليم"}


def scenes(count, each=5.0):
    return [{"scene": i + 1, "start": i * each, "end": (i + 1) * each, "planned": f"picture {i + 1}"} for i in range(count)]


class Reading(unittest.TestCase):
    def test_spelling_habits_are_not_reading_mistakes(self):
        heard = [{"text": w, "start": i, "end": i} for i, w in enumerate("كَانَ يا ما كان فى قديم الزمان رجل يحفظ الامانه ولا يراه احد".split())]
        self.assertEqual(evidence.compare_reading(TEXT, heard), {"share_heard": 1.0, "differences": []})

    def test_a_missing_or_changed_word_is_named_with_its_second(self):
        heard = [w for w in WORDS if w["text"] != "رجل"]
        reading = evidence.compare_reading(TEXT, heard)
        self.assertEqual([("رجل", "", 3.5 + .5)], [(d["written"], d["heard"], d["at_sec"]) for d in reading["differences"]])

    def test_cut_narration_black_and_silence_are_faults_whatever_the_reviewer_says(self):
        self.assertEqual([], evidence.proven_faults(evidence.compare_reading(TEXT, WORDS), CLEAN))
        self.assertTrue(evidence.proven_faults(evidence.compare_reading(TEXT, WORDS[:8]), CLEAN))
        for change in ({"longest_black_sec": 3.0}, {"longest_silence_sec": 9.0}, {"mean_volume_db": -52.0}):
            self.assertEqual(1, len(evidence.proven_faults({"share_heard": 1.0}, {**CLEAN, **change})), change)


class Frames(unittest.TestCase):
    def test_every_planned_scene_has_a_frame_in_short_and_in_long_films(self):
        for count, duration in ((0, 40.0), (5, 25.0), (60, 480.0), (97, 600.0)):
            planned = scenes(count, duration / count if count else 1)
            parts = evidence.parts_of(duration, planned)
            self.assertEqual((0.0, duration), (parts[0]["start"], parts[-1]["end"]))
            times = [t for part in parts for t in evidence.frame_times(part)]
            self.assertEqual(times, sorted(times))
            self.assertTrue(all(any(s["start"] <= t <= s["end"] for t in times) for s in planned))
            for part in parts:
                self.assertLessEqual(len(evidence.frame_times(part)), evidence.MAX_SHEETS * evidence.FRAMES_ON_SHEET)


class WithoutGoogle(unittest.TestCase):
    """The Studio's final review with every Google reviewer refusing."""

    def review(self, *, words=WORDS, verdicts=(PASS,), model="grok-4.7", plan=None, upload=True, refuse=None, measured=CLEAN, bridge=True):
        asked, sandbase, queue = [], [], list(verdicts)

        def open_url(request, timeout=0):
            url = request.full_url
            if url.endswith("/api/film-check"):
                body = json.loads(request.data)
                asked.append(body)
                if refuse == body["step"]:
                    return io.BytesIO(json.dumps({"ok": False, "error": "EMERGENCY_DAILY_CAP_REACHED"}).encode())
                answer = ({"words": words} if body["step"] == "transcript"
                          else {"model": model, "response_id": f"resp-{len(asked)}", "verdict": queue.pop(0) if len(queue) > 1 else queue[0]})
                return io.BytesIO(json.dumps({"ok": True, **answer}).encode())
            if "sandbase" in url:
                sandbase.append(url)
            raise urllib.error.HTTPError(url, 503, "down", {}, None)

        episode = {"id": "EP-1", "channel_id": "tamanina_space", "format": "short", "title_ar": "أمانة",
                   "script": {"dialect": "egyptian", "scenes": [{"voiceover": TEXT}, {"voiceover": "آية", "is_quran_recitation": True}]}}
        env = {"GEMINI_API_KEY": "k", "STUDIO_QA_RETRY_DELAY_SEC": "0", "SANDBASE_API_KEY": "sb"}
        if bridge:
            env.update(CREATOR_OS_BASE_URL="https://site.test", STUDIO_BRIDGE_KEY="bridge")
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, env, clear=True), \
                mock.patch.object(studio.subprocess, "check_output", return_value="aac\n"), \
                mock.patch.object(subprocess, "run", side_effect=lambda cmd, **_: cmd[-1] != "-" and Path(cmd[-1]).write_bytes(b"\1" * 4000)), \
                mock.patch.object(evidence, "picture_sheets", lambda _f, times, _w: ["anBn"] * -(-len(times) // 4)), \
                mock.patch.object(evidence, "measure", lambda *_: measured), \
                mock.patch.object(studio, "_upload_mp4_for_review", return_value=None), \
                mock.patch.object(studio.urllib.request, "build_opener") as opener, contextlib.redirect_stdout(io.StringIO()):
            opener.return_value.open.side_effect = open_url
            film = Path(tmp) / "film.mp4"
            film.write_bytes(b"v" * (100 if upload else 14_000_001))
            return studio.audit_rendered_video_qa(film, episode, 40, Path(tmp), render_meta={"visual_contract": plan} if plan else None,
                                                  qualified_model="gemini-3.8-flash"), asked, sandbase

    def test_a_clean_film_passes_with_the_reviewer_named_and_the_evidence_recorded(self):
        for upload in (True, False):  # Google answers 503, or does not even take the file
            result, asked, sandbase = self.review(upload=upload)
            self.assertEqual((True, "PASS", "grok-4.7", "FULL_AUDIOVISUAL_MODEL_REVIEW"),
                             (result["can_export_publish"], result["verdict"], result["model"], result["evidence_scope"]), result)
            self.assertEqual((evidence.EVIDENCE_SOURCE, 1.0), (result["evidence_coverage"]["source"], result["evidence_coverage"]["words_heard"]))
            self.assertEqual((["transcript", "review"], []), ([a["step"] for a in asked], sandbase))

    def test_doubt_or_damage_never_passes(self):
        held = {
            "words missing": dict(words=WORDS[:7]), "black picture": dict(measured={**CLEAN, "longest_black_sec": 4.0}),
            "an issue inside a PASS": dict(verdicts=({**PASS, "issues_ar": ["كلمة مقصوصة"]},)), "bad captions": dict(verdicts=({**PASS, "captions_ok": False},)),
            "another model": dict(model="grok-imagine"), "no gate": dict(verdicts=({"score": 99, "verdict": "PASS", "issues_ar": []},)),
            "cap reached": dict(refuse="review"), "no transcript": dict(refuse="transcript"), "no site": dict(bridge=False),
        }
        for name, case in held.items():
            with self.subTest(name):
                result, _, _ = self.review(**case)
                self.assertFalse(result["can_export_publish"])

    def test_money_is_not_spent_on_a_judge_when_the_sound_is_already_broken(self):
        _, asked, _ = self.review(words=WORDS[:7])
        self.assertEqual(["transcript"], [a["step"] for a in asked])

    def test_one_bad_part_holds_a_film_of_many_shots(self):
        plan = {"scenes": scenes(40, 1.0)}

        def part(first, last, **change):
            return {**PASS, "scene_fidelity": [{"scene": n, "shown": "x", "serves_plan": True} for n in range(first, last + 1)], **change}

        good, asked, _ = self.review(plan=plan, verdicts=(part(1, 24), part(25, 40)))
        self.assertTrue(good["can_export_publish"], good)
        self.assertEqual(3, len(asked))
        self.assertIn("Scene 25 (", asked[2]["prompt"])
        self.assertNotIn("Scene 24 (", asked[2]["prompt"])
        bad, _, _ = self.review(plan=plan, verdicts=(part(1, 24), part(25, 40, score=60, verdict="FAIL", issues_ar=["قطع"])))
        self.assertEqual((False, "FAIL"), (bad["can_export_publish"], bad["verdict"]))
        unseen, _, _ = self.review(plan=plan, verdicts=(part(1, 24), part(25, 30)))
        self.assertFalse(unseen["can_export_publish"], "a planned scene nobody reported on is not approved")


@unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
class RealFilm(unittest.TestCase):
    def test_damage_in_a_real_file_is_measured(self):
        with tempfile.TemporaryDirectory() as tmp:
            film = Path(tmp) / "f.mp4"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=24:duration=20", "-f", "lavfi", "-i", "sine=frequency=300:duration=20",
                            "-vf", "drawbox=enable='between(t,5,9)':color=black:t=fill", "-af", "volume=enable='between(t,10,18)':volume=0", "-pix_fmt", "yuv420p", str(film)], check=True)
            measured = evidence.measure(film, 20.0)
            self.assertAlmostEqual(4, measured["longest_black_sec"], delta=.3)
            self.assertAlmostEqual(8, measured["longest_silence_sec"], delta=.3)
            self.assertEqual(2, len(evidence.proven_faults({"share_heard": 1.0}, measured)))
            self.assertEqual(3, len(evidence.picture_sheets(film, evidence.frame_times({"scenes": [], "start": 0.0, "end": 45.0})[:4] + [1.0] * 5, Path(tmp))))


if __name__ == "__main__":
    unittest.main()
