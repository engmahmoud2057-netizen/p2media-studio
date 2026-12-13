"""CI fixture only. Never used in an employee trial."""
from pathlib import Path
import json
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "studio"))
from arena_reality_week import render_blind


class Render(unittest.TestCase):
    def test_movie(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = render_blind(json.dumps({"scenes":[{"headline_ar":"اختبار مسار الرندر","duration_sec":6}]}),
                                  Path(tmp) / "fixture.mp4")
            self.assertEqual(result["frames"],180)
            self.assertFalse(result["publication"])
            self.assertTrue(result["technical"]["passed"], result["technical"])


if __name__ == "__main__":
    unittest.main()
