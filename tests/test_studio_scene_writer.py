"""Scene writing tries the site's writer first and always has the free chain behind it; judging pictures never leaves the free chain."""
import io
import json
import os
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "studio")]

from studio import studio_agent_client as client  # noqa: E402

ENV = {"CREATOR_OS_BASE_URL": "https://site.test/", "STUDIO_BRIDGE_KEY": "bridge-fixture", "GEMINI_API_KEY": "free-fixture"}
FREE = {"modelVersion": "free", "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": '{"by":"free"}'}]}}]}


class SceneWriter(unittest.TestCase):
    def ask(self, site, **options):
        called = []

        def urlopen(request, timeout):
            called.append(request.full_url)
            answer = site if "site.test" in request.full_url else FREE
            if isinstance(answer, Exception):
                raise answer
            return io.BytesIO(json.dumps(answer).encode())

        with mock.patch.dict(os.environ, ENV, clear=True), mock.patch.object(client.urllib.request, "urlopen", urlopen):
            reply, receipt = client.ask_agent_json("x", **options)
        return reply, receipt, called

    def test_the_site_writes_first(self):
        reply, receipt, called = self.ask({"ok": True, "text": '{"by":"grok"}', "model": "grok-4.7", "cost_usd": .03}, written_for="tamanina_space")
        self.assertEqual(({"by": "grok"}, "grok-4.7", ["https://site.test/api/scene-author"]), (reply, receipt["model"], called))

    def test_every_refusal_continues_on_the_free_chain(self):
        for site in ({"ok": False, "error": "GROK_DISABLED"}, {"ok": True, "text": "not json"}, {"ok": True, "text": "[]"}, TimeoutError(),
                     urllib.error.HTTPError("u", 404, "no", {}, None)):
            reply, receipt, _ = self.ask(site, written_for="tamanina_space")
            self.assertEqual(({"by": "free"}, True), (reply, receipt["ok"]), site)
            self.assertEqual("site_writer", receipt["attempts"][0]["model"])

    def test_pictures_and_other_requests_never_reach_the_paid_writer(self):
        for options in ({}, {"written_for": "tamanina_space", "images": [b"jpg"]}):
            _, _, called = self.ask(AssertionError(), **options)
            self.assertNotIn("site.test", "".join(called))


if __name__ == "__main__":
    unittest.main()
