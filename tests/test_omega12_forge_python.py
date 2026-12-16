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

    def test_cinema_v3_multimode_audio_strip_and_channel_policies(self):
        sys.path.insert(0, str(REPO_ROOT / "forge" / "data_tools"))
        import cinematic_media_free as media_v3

        # 1) Channel-aware policy: tamanina_space enforces -an audio strip & no_animate_beings; other channels stay open
        tam_pol = media_v3.get_channel_cinema_policy("tamanina_space")
        self.assertTrue(tam_pol["strip_stock_audio"])
        self.assertEqual(tam_pol["ffmpeg_audio_strip_flag"], "-an")
        self.assertTrue(tam_pol["no_music"])
        self.assertTrue(tam_pol["no_animate_beings"])

        open_pol = media_v3.get_channel_cinema_policy("p2tech_yt")
        self.assertFalse(open_pol["strip_stock_audio"])
        self.assertFalse(open_pol["no_animate_beings"])

        # 2) NO_ANIMATE_BEINGS blocks human/astronaut/bird queries on tamanina_space, allows serene nature/space
        self.assertTrue(media_v3.check_media_policy("astronaut walking on moon", "tamanina_space")["blocked"])
        self.assertTrue(media_v3.check_media_policy("flock of birds flying over sea", "tamanina_space")["blocked"])
        self.assertFalse(media_v3.check_media_policy("aurora borealis earth night stars serene", "tamanina_space")["blocked"])
        self.assertFalse(media_v3.check_media_policy("astronaut walking on moon", "p2tech_yt")["blocked"])

        # 3) FFmpeg stock transcode strictly includes `-an` for tamanina_space and omits it for open channel
        cmd_tam = media_v3.build_stock_transcode_cmd("/tmp/in.mp4", "/tmp/out.mp4", duration_sec=5.0, channel_id="tamanina_space")
        self.assertIn("-an", cmd_tam)
        cmd_open = media_v3.build_stock_transcode_cmd("/tmp/in.mp4", "/tmp/out.mp4", duration_sec=5.0, channel_id="p2tech_yt")
        self.assertNotIn("-an", cmd_open)
        # Image Ken Burns must NOT combine `-loop 1` with `zoompan:d=` (which multiplies frame count by 25*dur)
        cmd_img = media_v3.build_stock_transcode_cmd("/tmp/still.png", "/tmp/out.mp4", duration_sec=6.0, channel_id="tamanina_space", media_type="image")
        self.assertNotIn("-loop", cmd_img)
        self.assertIn("-an", cmd_img)

        # 4) Hybrid multi-scene xfade filtergraph chains 3 visual modes seamlessly
        fg, out_lbl = media_v3.build_hybrid_xfade_filtergraph([5.5, 6.0, 4.5], ["fade", "dissolve"], xfade_sec=0.5)
        self.assertEqual(out_lbl, "[vout]")
        self.assertIn("xfade=transition=fade:duration=0.50:offset=5.00", fg)
        self.assertIn("xfade=transition=dissolve:duration=0.50:offset=10.50", fg)

        # 5) Mode C player HTML generator used by Cinema v3 must be defined and contain render hook
        sb_v3 = director.build_storyboard_json({
            "surah": 13, "ayah": 28, "surah_name_ar": "سورة الرعد",
            "text_uthmani": "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ",
            "reciter": "ar.alafasy", "audio_url": "https://cdn.islamic.network/quran/audio/128/ar.alafasy/1735.mp3",
        })
        player_html = director._build_direct_dom_v2_player_html(sb_v3, split_compare=False)
        self.assertIn("window.__renderFrame", player_html)


if __name__ == "__main__":
    unittest.main()
