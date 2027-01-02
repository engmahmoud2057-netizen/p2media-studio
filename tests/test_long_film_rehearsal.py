"""A whole long film, from chapters with shots to the finished MP4, with a stand-in voice and no network. Runs where the Studio's tools are."""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "studio")]
READY = bool(shutil.which("ffmpeg") and shutil.which("ffprobe") and importlib.util.find_spec("playwright"))

WORDS = ("على شاطئ البحر القديم وقف الناس ينتظرون السفينة التي غابت شهورا طويلة والريح تحرك الحبال على الرصيف الحجري "
         "ثم ظهر شراع صغير بعيد عند خط الأفق فسكت الجميع وانتظروا حتى اقترب من الميناء بهدوء").split()


def chapter(n):
    return {"chapter_title_ar": f"الفصل {n}", "voiceover": " ".join(WORDS), "voice_name": "Orus", "visual_source": "motion_board",
            "sound_layers": [{"name": "بحر", "kind": "noise", "low_hz": 60, "high_hz": 700, "gust_every_sec": 4, "gust_depth": .7, "gain_db": -6}],
            "shots": [{"from_ar": WORDS[0], "from_word": 0, "visual_source": "motion_board", "on_screen_title_ar": ""},
                      {"from_ar": WORDS[9], "from_word": 9, "visual_source": "motion_board", "breath_sec": 1,
                       "sound_layers": [{"name": "حبل", "kind": "hit", "modes_hz": [310, 720], "ring_ms": 120, "at_sec": .5}]},
                      {"from_ar": WORDS[17], "from_word": 17, "visual_source": "motion_board"}]}


@unittest.skipUnless(READY, "needs ffmpeg and Chromium")
class Rehearsal(unittest.TestCase):
    def test_chapters_with_shots_become_one_film_with_sound_in_step(self):
        import studio.render_episode as renderer
        from studio import shot_list

        spoken = []

        def voice(text, _name, _who, _dialect, out_wav, **_):
            spoken.append(text)
            words = text.split()
            t = np.arange(int(len(words) * .42 * 48000)) / 48000
            rng = np.random.default_rng(len(spoken))
            loud = (np.sin(2 * np.pi * t / .42 - np.pi / 2) * .5 + .5) ** .5
            shot_list.write_wav(Path(out_wav), np.repeat((rng.standard_normal(len(t)) * loud * 5000).astype(np.int16)[:, None], 2, axis=1))
            return Path(out_wav), "stand-in"

        episode = {"id": "EP-REHEARSAL", "channel_id": "tamanina_space", "format": "long", "title_ar": "سفينة عند الأفق", "hook_ar": "سفينة غابت شهورا",
                   "script": {"voice_name": "Orus", "dialect": "fusha", "production_engine": "engine_c_motion_board", "palette": {"bg": "#0E1726", "accent": "#E2B06B", "text": "#F5F2EA"},
                              "thumbnail_bg_mode": "scene_frame", "hero_scene_index": 1, "music_allowed": False, "scenes": [chapter(1), chapter(2)]}}
        clean = {k: v for k, v in os.environ.items() if not k.endswith(("_KEY", "_TOKEN", "_KEY_BACKUP", "_KEY_BACKUP_2"))}
        with mock.patch.dict(os.environ, {**clean, "P2MEDIA_STUDIO_RUNTIME": ""}, clear=True), \
                mock.patch.object(renderer, "synthesize_character_voice", voice), mock.patch.object(renderer, "_align_words_faster_whisper", return_value=None), \
                mock.patch("urllib.request.urlopen", side_effect=OSError("rehearsal: no network")):
            mp4, thumb, seconds, _, meta, report = renderer.build_tamanina_motion_episode_mp4(episode)

        self.assertEqual(2, len(spoken), "a chapter is read once, not once per picture")
        self.assertEqual(6, len(meta["visual_contract"]["scenes"]) if meta["visual_contract"]["scenes"] else 0)
        probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,duration,nb_read_frames,width,height", "-of", "json", str(mp4)],
                                          check=True, capture_output=True, text=True).stdout)["streams"]
        video, audio = (next(s for s in probe if s["codec_type"] == kind) for kind in ("video", "audio"))
        planned = meta["visual_contract"]["scenes"][-1]["end"]
        self.assertEqual((1920, 1080), (video["width"], video["height"]))
        self.assertAlmostEqual(planned, int(video["nb_read_frames"]) / 24, delta=.15)
        self.assertAlmostEqual(float(audio["duration"]), int(video["nb_read_frames"]) / 24, delta=.1)
        self.assertAlmostEqual(float(seconds), planned, delta=.3)
        # one chapter: its reading, one written second of silence, and the short rest after it
        self.assertAlmostEqual(planned / 2, len(WORDS) * .42 + .35 + 1, delta=.2)
        self.assertEqual([["بحر", "حبل"]] * 2, [s["heard"] for s in report["sound_design"]])
        self.assertTrue(Path(thumb).exists())
        self.assertIsInstance(json.dumps(report, ensure_ascii=False), str)
        self.assertNotIn("_spoken_by", json.dumps(report))


if __name__ == "__main__":
    unittest.main()
