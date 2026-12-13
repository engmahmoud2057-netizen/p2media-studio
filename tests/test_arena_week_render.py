"""CI fixture only. Never used in an employee trial."""
from pathlib import Path
import json
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "studio"))
import arena_reality_week as week
from arena_reality_week import render_blind


class Render(unittest.TestCase):
    def test_movie(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = render_blind(json.dumps({"scenes":[{"headline_ar":"اختبار مسار الرندر","duration_sec":6}]}),
                                  Path(tmp) / "fixture.mp4")
            print("fixture_6s_1080x1920_bytes", result["bytes"])
            self.assertEqual(result["frames"],180)
            self.assertFalse(result["publication"])
            self.assertTrue(result["technical"]["passed"], result["technical"])

    def test_complete_videos_only_on_days_1_and_7(self):
        self.assertEqual(set(week.VIDEO_DAYS), {1, 7})
        self.assertEqual(week.PROTOCOL["complete_video_days"], [1, 7])
        self.assertEqual(week.PROTOCOL["operations_learning_days"], [2, 3, 4, 5, 6])
        self.assertEqual(len(week.ALL_15_EMPLOYEES), 15)


if __name__ == "__main__":
    unittest.main()
