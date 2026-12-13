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

    def test_complete_videos_only_on_days_1_and_6_with_resource_optimization(self):
        self.assertEqual(week.TOTAL_DAYS, 6)
        self.assertEqual(set(week.VIDEO_DAYS), {1, 6})
        self.assertEqual(week.PROTOCOL["complete_video_days"], [1, 6])
        self.assertEqual(week.PROTOCOL["operations_learning_days"], [2, 3, 4, 5])
        self.assertEqual(len(week.ALL_15_EMPLOYEES), 15)
        self.assertTrue(week.PROTOCOL["resource_optimization"]["never_cache_unseen_trials_or_llm"])
        compacted, stats = week.compact_peer_outputs([
            {"employee": "AGT-04", "output": "أ" * 1200, "tool": {"name": "quran_ayah_lookup", "ok": True}},
            {"employee": "AGT-05", "output": "ب" * 1200, "tool": None},
        ])
        self.assertEqual(len(compacted), 2)
        self.assertGreaterEqual(stats["compaction_savings_pct"], 60.0)
        with tempfile.TemporaryDirectory() as tmp:
            cache_dir = Path(tmp) / "tool_cache"
            week._tool_cache_put(cache_dir, "quran_ayah_lookup", {"surah": 13, "ayah": 28}, {"ok": True, "exact": "آية"})
            hit = week._tool_cache_get(cache_dir, "quran_ayah_lookup", {"surah": 13, "ayah": 28})
            self.assertTrue(hit and hit["cache_hit"] and hit["exact"] == "آية")
            # Non-deterministic / unknown tool is never cached
            week._tool_cache_put(cache_dir, "unseen_llm_answer", {"p": 1}, {"ok": True, "text": "x"})
            self.assertIsNone(week._tool_cache_get(cache_dir, "unseen_llm_answer", {"p": 1}))


if __name__ == "__main__":
    unittest.main()
