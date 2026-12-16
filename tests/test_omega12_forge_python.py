import json
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "forge" / "directors"))
sys.path.insert(0, str(REPO_ROOT / "studio"))

import cinematic_arabic_director as director
import arena_omega12_forge_suite as forge_arena


class TestOmega12ForgePython(unittest.TestCase):
    def test_no_animate_beings_python_gate(self):
        bad = director.enforce_no_animate_beings_python(
            "Cinematic close-up portrait of a praying man in mosque light", "tamanina_space"
        )
        self.assertTrue(bad["blocked"])
        self.assertEqual(bad["code"], "POLICY_NO_ANIMATE_BEINGS_FORBIDDEN")

        good = director.enforce_no_animate_beings_python(
            "Serene midnight Islamic geometric star lattice, zero animate beings, no human figures, بشرى للقلوب، تلاوة بشرية معتمدة",
            "tamanina_space",
        )
        self.assertFalse(good["blocked"])

    def test_effect_genome_registry_and_storyboard(self):
        genome_path = REPO_ROOT / "forge" / "video_fx" / "effect_genome_registry.json"
        genome = json.loads(genome_path.read_text(encoding="utf-8"))
        self.assertEqual(genome["modern_visual_scorecard"]["pass_threshold"], 85)
        self.assertTrue(genome["tamanina_hard_policies"]["POLICY_QURAN_TTS_FORBIDDEN"])
        self.assertTrue(genome["tamanina_hard_policies"]["POLICY_NO_ANIMATE_BEINGS_FORBIDDEN"])
        for adapter in genome["lazy_on_demand_adapters"]:
            self.assertFalse(adapter["install_in_standard_ci"])

        sb = director.build_storyboard_json(
            {
                "surah": 13,
                "ayah": 28,
                "surah_name_ar": "سورة الرعد",
                "text_uthmani": "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ",
                "reciter": "ar.alafasy",
                "audio_url": "https://cdn.islamic.network/quran/audio/128/ar.alafasy/1735.mp3",
            }
        )
        self.assertEqual(sb["resolution"], [1080, 1920])
        self.assertTrue(sb["policies_enforced"]["POLICY_QURAN_TTS_FORBIDDEN"])
        self.assertTrue(sb["policies_enforced"]["POLICY_NO_ANIMATE_BEINGS_FORBIDDEN"])

        # Anti-Repetition Guard blocks repeated design signatures
        spec1 = {"design_signature": "amber-dawn-v2", "palette": {"bg_top": "#0C273D"}, "motion_fx": {"geometric_style": "octagram"}, "hook_headline_ar": "ليه قلبك قلقان؟"}
        ar1 = director.verify_anti_repetition(spec1, [])
        self.assertTrue(ar1["ok"])
        ar2 = director.verify_anti_repetition(spec1, [ar1["signature_hash"]])
        self.assertFalse(ar2["ok"])
        self.assertEqual(ar2["code"], "ANTI_REPETITION_DUPLICATE_DESIGN")

    def test_arena_omega12_abcd_campaign_manifest_and_audit(self):
        manifest = forge_arena.build_omega12_preregistration_manifest(release_sha="feat-omega-12-forge")
        self.assertEqual(manifest["campaign_id"], "CONF-OMEGA12-FORGE-ABCD")
        self.assertEqual(len(manifest["arms"]), 4)
        self.assertEqual(manifest["total_expected_cells"], 64)
        self.assertTrue(manifest["omega11_v4_v5_untouched"])
        self.assertTrue(manifest["zero_paid_spend_enforced"])

        # Strict audit must NOT fabricate PASS on incomplete sample
        partial_audit = forge_arena.audit_omega12_campaign_observations([])
        for _, c in partial_audit.items():
            self.assertNotEqual(c.get("verdict"), "CONFIRMATORY_PASS")


if __name__ == "__main__":
    unittest.main()
