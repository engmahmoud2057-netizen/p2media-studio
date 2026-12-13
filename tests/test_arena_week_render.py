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
        self.assertEqual(stats["compaction_savings_pct"], 0.0)
        self.assertEqual(len(compacted[1]["output"]),1200)
        repeated, stats = week.compact_peer_outputs([{"employee":e,"output":"x"*1200} for e in ("AGT-01","AGT-02")])
        self.assertEqual(repeated[1]["same_output_as"],0)
        self.assertGreater(stats["compaction_savings_pct"],40)
        with tempfile.TemporaryDirectory() as tmp:
            cache_dir = Path(tmp) / "tool_cache"
            week._tool_cache_put(cache_dir, "quran_ayah_lookup", {"surah": 13, "ayah": 28}, {"ok": True, "exact": "آية"})
            hit = week._tool_cache_get(cache_dir, "quran_ayah_lookup", {"surah": 13, "ayah": 28})
            self.assertIsNone(hit)
            params = {"sha256":"a"*64,"candidate_spec":{"headline_ar":"اختبار"}}
            spec = Path(tmp)/"persistent_tools"/("a"*64+".json")
            spec.parent.mkdir()
            spec.write_text("{}")
            week._tool_cache_put(cache_dir,"run_employee_validator_tool",params,{"ok":True,"passed":False})
            hit = week._tool_cache_get(cache_dir,"run_employee_validator_tool",params)
            self.assertTrue(hit["cache_hit"])
            self.assertFalse(hit["passed"])
            spec.write_text('{"version":2}')
            self.assertIsNone(week._tool_cache_get(cache_dir,"run_employee_validator_tool",params))
            self.assertNotIn("run_artifact_ab_experiment", week.CACHEABLE_DETERMINISTIC_TOOLS)
            # Non-deterministic / unknown tool is never cached
            week._tool_cache_put(cache_dir, "unseen_llm_answer", {"p": 1}, {"ok": True, "text": "x"})
            self.assertIsNone(week._tool_cache_get(cache_dir, "unseen_llm_answer", {"p": 1}))


    def test_exact_recovery(self):
        reg = {"id":"id","producer":"AGT-13","brief_hash":week.diag._sha256("a"),"prior_hash":week.diag._sha256("b")}
        self.assertEqual(week.registered_brief(reg,"a","b","AGT-13"),"id")
        with self.assertRaises(RuntimeError):
            week.registered_brief(reg,"a","changed","AGT-13")
        job = {"task_id":"t","owner_role_id":"AGT-15"}
        artifact = {"employee_id":"AGT-15","receipt":{"response_id":"r","cost_usd":0},"text_ar":"x"*1600}
        saved = {"completed":{"t":artifact}}
        self.assertEqual(week.restored_job(job,saved)["output"],artifact["text_ar"])
        artifact["receipt"]["cost_usd"] = None
        with self.assertRaises(RuntimeError):
            week.restored_job(job,saved)


if __name__ == "__main__":
    unittest.main()
