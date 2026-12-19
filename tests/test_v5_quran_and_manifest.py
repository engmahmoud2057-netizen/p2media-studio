import json
import sys
from pathlib import Path
from unittest import mock
import unittest

ROOT = Path(__file__).resolve().parent.parent
STUDIO = ROOT / "studio"
if str(STUDIO) not in sys.path:
    sys.path.insert(0, str(STUDIO))

import arena_v5_evaluator as ev
import arena_v5_suite as conf


class TestV5QuranValidationAndManifest(unittest.TestCase):
    def test_priority_yields_if_config_missing_or_check_fails(self):
        with mock.patch.dict("os.environ", {}, clear=True):
            self.assertTrue(conf.production_has_priority())
        with mock.patch.dict("os.environ", {"GITHUB_ACTIONS":"true","STUDIO_BRIDGE_KEY":"fixture"}), mock.patch("urllib.request.build_opener",side_effect=TimeoutError):
            self.assertTrue(conf.production_has_priority())

    def test_strict_quran_int_parsing_symmetric(self):
        self.assertEqual(ev._parse_strict_quran_int(94), 94)
        self.assertEqual(ev._parse_strict_quran_int("94"), 94)
        self.assertEqual(ev._parse_strict_quran_int("٩٤"), 94)
        self.assertIsNone(ev._parse_strict_quran_int(True))
        self.assertIsNone(ev._parse_strict_quran_int(False))
        self.assertIsNone(ev._parse_strict_quran_int(94.5))
        self.assertIsNone(ev._parse_strict_quran_int("سورة الشرح"))

    def test_extract_quran_ref_from_string_dict_and_scenes(self):
        self.assertEqual(ev._extract_verified_quran_ref({"surah": "94", "ayah": "5"}), (94, 5))
        self.assertEqual(ev._extract_verified_quran_ref({"quran_ref": "12:2"}), (12, 2))
        self.assertEqual(ev._extract_verified_quran_ref({"quran_ref": {"surah": "١٢", "ayah": "٢"}}), (12, 2))
        self.assertEqual(
            ev._extract_verified_quran_ref({"scenes": [{"surah": 12, "ayah": 2}, {"body_ar": "test"}]}),
            (12, 2),
        )
        # Ambiguous conflicting scene refs must NOT resolve
        self.assertEqual(
            ev._extract_verified_quran_ref({"scenes": [{"surah": 12, "ayah": 2}, {"surah": 94, "ayah": 5}]}),
            (None, None),
        )

    def test_verse_tokens_match_preserves_diacritics_and_handles_basmalah_and_motion_scenes(self):
        uthmani_12_2 = "إِنَّآ أَنزَلْنَٰهُ قُرْءَٰنًا عَرَبِيًّا لَّعَلَّكُمْ تَعْقِلُونَ"
        # Exact match works
        self.assertTrue(ev._verse_tokens_match(uthmani_12_2, uthmani_12_2))
        # Altered/stripped diacritics MUST STILL FAIL (no weakening!)
        self.assertFalse(ev._verse_tokens_match("انا انزلناه قرانا عربيا لعلكم تعقلون", uthmani_12_2))
        # Motion-board verbatim containment inside a scene caption works
        scene_caption = f"استشهاد موثّق: {uthmani_12_2}"
        self.assertFalse(ev._verse_tokens_match(scene_caption, uthmani_12_2, allow_contained=False))
        self.assertTrue(ev._verse_tokens_match(scene_caption, uthmani_12_2, allow_contained=True))
        # Ayah-1 Basmalah prefix handling for surah != 1, 9
        official_ayah1 = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ أَلَمْ نَشْرَحْ لَكَ صَدْرَكَ"
        self.assertTrue(ev._verse_tokens_match("أَلَمْ نَشْرَحْ لَكَ صَدْرَكَ", official_ayah1, surah=94, ayah=1))
        # Surah 1 Ayah 1 must NOT strip Basmalah
        self.assertFalse(ev._verse_tokens_match("ٱلرَّحِيمِ", "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", surah=1, ayah=1))

    def test_v5_holdouts_64_disjoint_from_all_prior_banks(self):
        self.assertEqual(len(conf.HOLDOUT_THEMES_V5_64), 64)
        v5_cases = (
            conf.build_disjoint_cases("CONF-20261215-V5-MULTI-PROVIDER", conf.HOLDOUT_THEMES_V5_64[:48])
            + conf.build_motion_board_cases("CONF-20261215-V5-MULTI-PROVIDER", conf.HOLDOUT_THEMES_V5_64[48:], v5_strict=True)
        )
        extra = [
            t for _, t in (
                conf.HOLDOUT_THEMES_32
                + conf.HOLDOUT_THEMES_V2_32
                + conf.HOLDOUT_THEMES_V3_32
                + conf.HOLDOUT_THEMES_V4_64
            )
        ]
        conf.verify_disjoint_from_historical(v5_cases, extra_forbidden_themes=extra, check_semantic=True)

    def test_resolve_cohort_target_and_finite_forecast(self):
        self.assertEqual(
            conf._resolve_cohort_target("", conf.DEEPSEEK_FREE_MODEL),
            ("sandbase_deepseek_free", conf.DEEPSEEK_FREE_MODEL, "", ""),
        )
        self.assertEqual(
            conf._resolve_cohort_target("gemini-3.8-flash", conf.DEEPSEEK_FREE_MODEL),
            ("google_gemini", "gemini-3.8-flash", "", "gemini-3.8-flash"),
        )
        self.assertEqual(
            conf._resolve_cohort_target("@cf/openai/gpt-oss-120b", conf.DEEPSEEK_FREE_MODEL),
            ("cloudflare_workers_ai", "@cf/openai/gpt-oss-120b", "@cf/openai/gpt-oss-120b", ""),
        )
        summary = {
            "suites": {
                "synapse_causal_n16": {
                    "status": "PAUSED_QUOTA",
                    "completed_cells": 4,
                    "expected_cells": 64,
                    "arm_summary": {
                        "A_BASELINE": {"total_llm_calls": 4, "total_input_tokens": 1200, "total_output_tokens": 800, "total_tokens": 2000},
                        "C_SYNAPSE_XEMP": {"total_llm_calls": 4, "total_input_tokens": 1400, "total_output_tokens": 900, "total_tokens": 2300},
                    },
                    "paired_contrasts": {},
                }
            }
        }
        fc = conf.compute_measured_completion_forecast(summary, elapsed_seconds=40.0)
        self.assertEqual(fc["total_completed_cells"], 4)
        self.assertEqual(fc["remaining_cells"], 60)
        self.assertEqual(fc["measured_requests_per_cell"], 2.0)
        self.assertEqual(fc["estimated_remaining_requests"], 120)
        self.assertEqual(fc["measured_seconds_per_cell"], 10.0)
        self.assertEqual(fc["per_suite"]["synapse_causal_n16"]["finite_verdict"], "BLOCKED")

    def test_classify_suite_verdict_enforces_holm_bonferroni_and_sample_completeness(self):
        # Unadjusted p < 0.05 MUST NOT produce PASS when Holm-Bonferroni adjusted p >= 0.05!
        unadjusted_only = {
            "C_vs_A": {
                "delta_pp": 31.25,
                "sample_complete": True,
                "confirmatory_discordant_eligible": True,
                "exact_mcnemar_p": 0.039,
                "holm_bonferroni_p": 0.117,
                "verdict": "INCONCLUSIVE_NOT_SIGNIFICANT_AFTER_HOLM",
            }
        }
        self.assertEqual(conf._classify_suite_verdict("CONFIRMATORY_COMPLETED", unadjusted_only, {}), "INCONCLUSIVE")

        # Incomplete sample MUST NOT produce PASS
        incomplete = {
            "C_vs_A": {
                "delta_pp": 50.0,
                "sample_complete": False,
                "confirmatory_discordant_eligible": True,
                "exact_mcnemar_p": 0.0078,
                "holm_bonferroni_p": 0.0234,
                "verdict": "CONFIRMATORY_PASS",
            }
        }
        self.assertEqual(conf._classify_suite_verdict("CONFIRMATORY_COMPLETED", incomplete, {}), "INCONCLUSIVE")

        # Valid Holm-Bonferroni CONFIRMATORY_PASS produces PASS
        valid_pass = {
            "C_vs_A": {
                "delta_pp": 50.0,
                "sample_complete": True,
                "confirmatory_discordant_eligible": True,
                "exact_mcnemar_p": 0.0078,
                "holm_bonferroni_p": 0.0234,
                "verdict": "CONFIRMATORY_PASS",
            }
        }
        self.assertEqual(conf._classify_suite_verdict("CONFIRMATORY_COMPLETED", valid_pass, {}), "PASS")

        # Valid Holm-Bonferroni negative transfer produces FAIL
        valid_fail = {
            "C_vs_A": {
                "delta_pp": -50.0,
                "sample_complete": True,
                "confirmatory_discordant_eligible": True,
                "exact_mcnemar_p": 0.0078,
                "holm_bonferroni_p": 0.0234,
                "verdict": "CONFIRMATORY_FAIL_NEGATIVE_TRANSFER",
            }
        }
        self.assertEqual(conf._classify_suite_verdict("CONFIRMATORY_COMPLETED", valid_fail, {}), "FAIL")


if __name__ == "__main__":
    unittest.main()
