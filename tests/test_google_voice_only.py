"""The narrator is always Google's voice: when it is busy the Studio waits and asks again, and no other voice ever speaks."""
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "studio")]

from studio import render_episode as studio  # noqa: E402

WAV = b"RIFF" + b"\0" * 5000
GOOD = {"outputs": [{"type": "audio", "data": studio.base64.b64encode(WAV).decode()}]}
MINUTE = (429, '{"error":{"details":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}}')
DAY = (429, '{"error":{"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}')
BUSY = (503, "{}")


class GoogleVoiceOnly(unittest.TestCase):
    def read(self, answers, *, channel="tamanina_space", env=None):
        """`answers(n)` is Google's reply to the n-th request."""
        asked, slept = [], []

        def urlopen(request, timeout=0):
            asked.append(request.full_url)
            answer = answers(len(asked))
            if isinstance(answer, tuple):
                raise urllib.error.HTTPError(request.full_url, answer[0], "no", {}, io.BytesIO(answer[1].encode()))
            return io.BytesIO(json.dumps(answer).encode())

        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.dict(os.environ, {"GEMINI_API_KEY": "fixture", "P2MEDIA_TTS_CACHE_DIR": tmp, **(env or {})}, clear=True), \
                mock.patch.object(studio, "OUT_DIR", Path(tmp)), mock.patch.object(studio.urllib.request, "urlopen", urlopen), \
                mock.patch.object(studio, "_EXHAUSTED_TTS_MODELS", set()), mock.patch.object(studio, "_VOICE_WAITS", [30, 60]), \
                mock.patch("time.sleep", slept.append):
            try:
                _, engine = studio.synthesize_character_voice("سكوت قبل الغضب.", "Orus", "الراوي", "fusha", Path(tmp) / "o.wav", channel_id=channel)
            except studio.GoogleVoiceUnavailable as error:
                engine = error
        return engine, asked, [s for s in slept if s >= 30]

    def test_a_busy_voice_is_waited_for_and_the_same_voice_reads_the_line(self):
        for refusal in (MINUTE, BUSY):
            rounds = []
            probe, asked, _ = self.read(lambda n: refusal)
            self.assertIsInstance(probe, studio.GoogleVoiceUnavailable)
            one_round = len(asked) // 3  # the first try and two waits
            engine, _, waits = self.read(lambda n: refusal if n <= one_round else GOOD)
            self.assertEqual(("gemini-3.8-flash-tts:Orus", [30]), (engine, waits), rounds)

    def test_a_spent_day_is_not_waited_for_and_is_named(self):
        error, _, waits = self.read(lambda n: DAY)
        self.assertEqual(([], True), (waits, error.spent_for_today))
        self.assertIn("PAUSED_QUOTA", str(error))

    def test_no_switch_and_no_channel_brings_in_another_voice(self):
        other = {"ALLOW_VOICE_FALLBACK": "1", "TTS_ENGINE": "voicetut", "OPENSOURCE_TTS_URL": "https://other-voice.test/"}
        engine_double = mock.Mock(is_voicetut_ready=lambda: True, synthesize_voicetut_gguf=lambda *_a, **_k: (Path("x"), "voicetut"))
        for channel in ("tamanina_space", "another_channel"):
            with mock.patch.dict(sys.modules, {"voicetut_engine": engine_double}):
                error, asked, _ = self.read(lambda n: DAY, channel=channel, env=other)
            self.assertIsInstance(error, studio.GoogleVoiceUnavailable)
            self.assertFalse([u for u in asked if "googleapis.com" not in u])

    def test_every_line_is_read_before_any_picture_work_starts(self):
        episode = {"id": "EP-VOICE", "channel_id": "tamanina_space", "format": "short", "title_ar": "سكينة", "script": {
            "dialect": "fusha", "voice_name": "Orus", "scenes": [{"voiceover": "الجملة الأولى هنا"}, {"voiceover": "الجملة الثانية هنا"}]}}
        read = []

        def voice(text, *_a, **_k):
            read.append(text)
            if len(read) == 2:
                raise studio.GoogleVoiceUnavailable("PAUSED_QUOTA", spent_for_today=True)
            return Path("x"), "gemini"

        pictures = mock.Mock(side_effect=AssertionError("pictures were planned before the voice was ready"))
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(studio, "OUT_DIR", Path(tmp)), \
                mock.patch.object(studio, "synthesize_character_voice", voice), mock.patch.object(studio, "plan_episode_visuals", pictures, create=True), \
                mock.patch("studio.visual_intent_director.plan_episode_visuals", pictures), mock.patch("urllib.request.urlopen", side_effect=OSError("offline")):
            with self.assertRaises(studio.GoogleVoiceUnavailable):
                studio.build_tamanina_motion_episode_mp4(episode)
        self.assertEqual(2, len(read))


if __name__ == "__main__":
    unittest.main()
