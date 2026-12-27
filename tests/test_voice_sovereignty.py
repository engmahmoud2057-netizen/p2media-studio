import base64
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from studio import render_episode


class TestEmployeeVoiceSovereignty(unittest.TestCase):
    def test_narrator_is_not_hardcoded_in_canonical_voice_map(self):
        self.assertNotIn("الراوي الهادئ", render_episode.CANONICAL_GEMINI_38_VOICES)
        # Zozo cast stays intact
        self.assertEqual(render_episode.CANONICAL_GEMINI_38_VOICES["زوزو"], "Aoede")
        self.assertEqual(render_episode.CANONICAL_GEMINI_38_VOICES["بندق"], "Charon")

    def test_dialect_pronunciation_anchor_matches_channel_dialect_without_fusha_drift(self):
        custom = "cinematic poetic reflective cadence with warm measured breath pauses"
        # Egyptian channel/episode -> preserves employee delivery AND anchors Cairo Egyptian pronunciation to stop Fusha drift
        _, style_eg = render_episode.build_acting_performance(
            "لحظة سكوت واحدة",
            "لحظة سكوت واحدة",
            "الراوي الهادئ",
            acting_style_override=custom,
            dialect="egyptian",
        )
        self.assertIn(custom, style_eg)
        self.assertIn("Cairo Egyptian Arabic", style_eg)

        # Fusha episode -> anchors Modern Standard Arabic (never forces Cairo Egyptian!)
        _, style_fusha = render_episode.build_acting_performance(
            "لحظة سكوت واحدة",
            "لحظة سكوت واحدة",
            "الراوي الهادئ",
            acting_style_override=custom,
            dialect="fusha",
        )
        self.assertIn(custom, style_fusha)
        self.assertIn("Modern Standard Arabic", style_fusha)
        self.assertNotIn("Cairo Egyptian Arabic", style_fusha)

        # Gulf episode -> anchors Gulf Arabic (never forces Cairo Egyptian!)
        _, style_gulf = render_episode.build_acting_performance(
            "لحظة سكوت واحدة",
            "لحظة سكوت واحدة",
            "الراوي الهادئ",
            acting_style_override=custom,
            dialect="gulf",
        )
        self.assertIn(custom, style_gulf)
        self.assertIn("Gulf/Saudi Arabic", style_gulf)
        self.assertNotIn("Cairo Egyptian Arabic", style_gulf)

    def test_synthesize_character_voice_sends_exact_employee_chosen_voice_not_charon(self):
        captured_payloads = []
        fake_wav = b"RIFF" + (b"\x00" * 5000)

        class _FakeResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps({
                    "outputs": [{"type": "audio", "data": base64.b64encode(fake_wav).decode("ascii")}]
                }).encode("utf-8")

        def _fake_urlopen(req, timeout=55):
            captured_payloads.append(json.loads(req.data.decode("utf-8")))
            return _FakeResp()

        with tempfile.TemporaryDirectory() as tmp:
            out_wav = Path(tmp) / "out.wav"
            with patch.dict(os.environ, {
                "GEMINI_API_KEY": "fake-key",
                "GEMINI_API_KEY_BACKUP": "",
                "GEMINI_API_KEY_BACKUP_2": "",
                "P2MEDIA_TTS_CACHE_DIR": str(Path(tmp) / "cache"),
                "SKIP_LLM_TTS_DIACRITICS": "1",
            }, clear=False), patch.object(render_episode, "OUT_DIR", Path(tmp)), patch.object(
                render_episode.urllib.request, "urlopen", side_effect=_fake_urlopen
            ):
                _, engine = render_episode.synthesize_character_voice(
                    "ثانيتين سكوت قبل الغضب.",
                    "Enceladus",
                    "الراوي الهادئ",
                    "fusha",
                    out_wav,
                    acting_style_override="deep warm poetic voice authored by AGT-06",
                )

        self.assertEqual(len(captured_payloads), 1)
        sent = captured_payloads[0]
        self.assertEqual(sent["generation_config"]["speech_config"][0]["voice"], "Enceladus")
        self.assertIn(
            "deep warm poetic voice authored by AGT-06",
            sent["input"][0]["content"][0]["annotations"][0]["style"],
        )
        self.assertIn("Modern Standard Arabic", sent["input"][0]["content"][0]["annotations"][0]["style"])
        self.assertIn("Enceladus", engine)


if __name__ == "__main__":
    unittest.main()
