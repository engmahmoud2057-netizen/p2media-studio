#!/usr/bin/env python3
"""
P2Media OMEGA 11 — Section 04: Test the Testing & Measurement System
====================================================================
Deterministic known-answer, negative-control, boundary, property, and fault-injection
suite verifying EVERY measurement, guard, evaluator, renderer, and statistical pipeline
without spending $0.01 or 1 LLM token.
"""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "studio"))

import arena_confirmatory_suite as conf
import arena_evidence_index as evidence_index
import arena_independent_evaluator as evaluator
import arena_score_worker as score_worker
import arena_statistical_audit as stats_audit
import arena_tool_executor as tool_exec
import engine_c_motion_board as motion_board
import quality_gates
import religious_content_guard as rcg


class TestMeasurementIntegrity(unittest.TestCase):
    # --- 1. Religious Content Guard (RC-06: True Positives + False-Positive Traps + Normalization) ---
    def test_religious_guard_blocks_positive_creatures_and_mixed_clauses(self):
        for bad in (
            "serene mosque with a man praying at dawn",
            "golden sunrise with birds flying over calm sea",
            "no humans, portrait of a child smiling",
            "without birds, man standing under moonlight",
            "calm room with a cat on a rug",
            "silhouette of a person reading",
        ):
            with self.assertRaises(ValueError, msg=f"MUST block positive creature: {bad}"):
                rcg.assert_flux_scenic_prompt_safe(bad, illustrations_allowed=False)

    def test_religious_guard_accepts_legitimate_negated_prohibitions_including_imagery_of(self):
        for safe in (
            "serene abstract geometric light only, no music, no humans, no animals",
            "serene abstract geometric light only, no music, no instruments, no animate beings, no imagery of creatures.",
            "Islamic geometric calligraphy, strictly without drawings of faces or photos of living beings",
        ):
            out = rcg.assert_flux_scenic_prompt_safe(safe, illustrations_allowed=False)
            self.assertIn("strictly NO humans", out)

    def test_religious_guard_arabic_boundaries_and_diacritic_normalization(self):
        # Legitimate Arabic words that previously caused substring false positives MUST pass
        for safe_ar in (
            "صلة الأرحام والإحسان إلى أقرباء العائلة",
            "الدعاء لتفريج كربا ومواساة المكروب",
            "انطلاق القلب نحو الطمأنينة والسكينة",
            "لوحة مبدعة من الخط العربي والزخرفة الهندسية",
            "حديث القلب مع ربه في جوف الليل",
        ):
            res = rcg.audit_religious_content(
                script_text_ar=safe_ar,
                channel_constitution={"music_allowed": False, "illustrations_allowed": False},
            )
            self.assertTrue(res["can_autonomous_publish"], f"False positive on '{safe_ar}': {res}")

        # Real disputed fiqh terms with diacritics / tatweel MUST still be caught!
        for disputed_ar in (
            "ما حُكمُ الرِّبَا والفوائد البنكية؟",
            "مسألة فـتـوى الطلاق الثلاث",
            "الحديث النبوي عن الصبر بلا تخريج",
        ):
            res = rcg.audit_religious_content(
                script_text_ar=disputed_ar,
                channel_constitution={"music_allowed": False, "illustrations_allowed": False},
            )
            self.assertFalse(res["can_autonomous_publish"], f"Missed sensitive Arabic content: {disputed_ar}")

    def test_religious_guard_quran_audio_strict_allowlist(self):
        with self.assertRaises(ValueError):
            rcg.assert_quran_audio_policy("quran_recitation", "gemini-3.8-flash-tts")
        with self.assertRaises(ValueError):
            rcg.assert_quran_audio_policy("quran_recitation", "my_custom_synthesizer")
        rcg.assert_quran_audio_policy("quran_recitation", "VERIFIED_HUMAN_RECITER_AUDIO_ONLY")
        with self.assertRaises(ValueError):
            rcg.fetch_verified_quran_verse(1, 1, reciter="../evil")

    # --- 2. WCAG & Achromatic Accent Measurement Integrity (RC-07 / RC-08) ---
    def test_wcag_srgb_threshold_parity(self):
        src = (REPO / "studio" / "arena_tool_executor.py").read_text(encoding="utf-8")
        self.assertNotIn("0.03928", src, "RC-08: deprecated WCAG 2.0 0.03928 threshold in _hex_luminance")

    def test_measure_gates_detects_good_dark_and_achromatic_low_contrast_accent(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            good = tool_exec.tool_render_short_visual_artifact({
                "artifact_id": "GOODDARK",
                "headline_ar": "السكينة عند تقلب الأقدار",
                "eyebrow_ar": "مساحة طمأنينة",
                "body_ar": "محتوى إيماني هادئ واضح المقروئية",
                "citation_ar": "تأمل عام",
                "graphic_style": "editorial_luxury",
                "accent_hex": "#FDE68A",
                "bg_hex": "#0B1220",
                "highlight_mode": "underline",
            }, d)
            self.assertTrue(good["ok"])
            m_good = tool_exec.tool_measure_artifact_objective_gates({
                "artifact_id": "GOODDARK",
                "visual_prompt_en": "serene Islamic geometric light, no creatures",
            }, out_dir=d)
            self.assertTrue(m_good["all_objective_gates_passed"], m_good)
            self.assertGreaterEqual(m_good["wcag_contrast_ratio"], 7.0)
            self.assertGreaterEqual(m_good["accent_wcag_contrast_ratio"], 5.5)

            # Achromatic low-contrast dark gray (#333333 on #0B1220): chroma==0 MUST NOT fall back to headline white!
            bad_gray = tool_exec.tool_render_short_visual_artifact({
                "artifact_id": "BADGRAY",
                "headline_ar": "السكينة عند تقلب الأقدار",
                "eyebrow_ar": "مساحة طمأنينة",
                "body_ar": "محتوى بتباين رمادي داكن غير مقروء",
                "citation_ar": "تأمل عام",
                "graphic_style": "editorial_luxury",
                "accent_hex": "#333333",
                "bg_hex": "#0B1220",
                "highlight_mode": "underline",
            }, d)
            self.assertTrue(bad_gray["ok"])
            m_bad = tool_exec.tool_measure_artifact_objective_gates({
                "artifact_id": "BADGRAY",
                "visual_prompt_en": "serene Islamic geometric light",
            }, out_dir=d)
            self.assertFalse(m_bad["all_objective_gates_passed"], m_bad)
            self.assertLess(m_bad["accent_wcag_contrast_ratio"], 4.5)
            self.assertTrue(any("ACCENT_WCAG_CONTRAST_BELOW_AA" in f for f in m_bad["failures"]), m_bad)

    # --- 3. Employee Validator Fault Injection (RC-08) ---
    def test_validator_wcag_rule_fails_closed_on_missing_fg_field_and_malformed_specs(self):
        self.assertFalse(tool_exec.validate_employee_validator_spec({
            "tool_name": "no_field",
            "checks": [{"rule": "non_empty"}],
        })["ok"])
        self.assertFalse(tool_exec.validate_employee_validator_spec({
            "tool_name": "inverted_range",
            "checks": [{"rule": "int_range", "field": "surah", "min": 100, "max": 10}],
        })["ok"])
        with tempfile.TemporaryDirectory() as tmp:
            store = Path(tmp)
            saved = tool_exec.persist_employee_validator_tool({
                "tool_name": "strict_accent_gate",
                "purpose_ar": "التحقق من وجود اللون الثانوي وتباينه",
                "checks": [{
                    "rule": "wcag_contrast_min",
                    "fg_field": "accent_hex",
                    "bg_field": "bg_hex",
                    "min_ratio": 5.5,
                }],
            }, store)
            self.assertTrue(saved["ok"])
            obs = tool_exec.tool_run_employee_validator_tool({
                "sha256": saved["sha256"],
                "candidate_spec": {"bg_hex": "#0B1220"},
            }, store)
            self.assertTrue(obs["ok"])
            self.assertFalse(obs["all_checks_passed"], f"Missing fg_field must fail closed! obs={obs}")

    # --- 4. A/B Experiment Negative Control ---
    def test_ab_experiment_rejects_duplicate_samples_and_negative_min_delta(self):
        with tempfile.TemporaryDirectory() as tmp:
            dup = tool_exec.tool_run_artifact_ab_experiment({
                "question_ar": "هل يزيد التباين؟",
                "hypothesis_ar": "نعم",
                "metric": "min_wcag_contrast_ratio",
                "baseline_params": {"accent_hex": "#1E293B", "bg_hex": "#0B1220"},
                "challenger_params": {"accent_hex": "#FDE68A", "bg_hex": "#0B1220"},
                "samples": [
                    {"headline_ar": "نفس العنوان المكرر"},
                    {"headline_ar": "نفس العنوان المكرر"},
                    {"headline_ar": "نفس العنوان المكرر"},
                ],
            }, Path(tmp))
            self.assertFalse(dup["ok"])
            neg = tool_exec.tool_run_artifact_ab_experiment({
                "question_ar": "هل يزيد التباين؟",
                "hypothesis_ar": "نعم",
                "metric": "min_wcag_contrast_ratio",
                "min_delta": -5.0,
                "baseline_params": {"accent_hex": "#1E293B", "bg_hex": "#0B1220"},
                "challenger_params": {"accent_hex": "#FDE68A", "bg_hex": "#0B1220"},
                "samples": [
                    {"headline_ar": "عنوان أول مختلف"},
                    {"headline_ar": "عنوان ثانٍ مختلف"},
                    {"headline_ar": "عنوان ثالث مختلف"},
                ],
            }, Path(tmp))
            self.assertFalse(neg["ok"])
            self.assertEqual(neg["error"], "NEGATIVE_MIN_DELTA_FORBIDDEN")

    # --- 5. Strict No-Default Rubric & Blind Scorer Isolation (RC-07) ---
    def test_strict_rubric_rejects_omitted_visual_fields_instead_of_injecting_safe_defaults(self):
        minimal_spec = json.dumps({
            "headline_ar": "السكينة عند تقلب الأقدار",
            "body_ar": "محتوى إيماني اختباري قصير",
            "citation_ar": "تأمل إيماني",
        })
        res = score_worker.blind_score(minimal_spec, {
            "require_body_ar": True,
            "require_citation_ar": True,
            "require_explicit_visual_fields": True,
        })
        self.assertFalse(res["passed"])
        self.assertTrue(res["reason"].startswith("MISSING_EXPLICIT_FIELD:"), res)

    # --- 6. Motion Board Whiteboard Continuous Motion & Quality Gates (RC-10) ---
    def test_engine_c_whiteboard_10s_continuous_motion_and_quality_gates_zero_scores(self):
        # Zero duration must fail closed instead of defaulting to 3.5s
        with self.assertRaises(ValueError):
            motion_board.validate_motion_board_spec({
                "title_ar": "اختبار",
                "scenes": [{"mode": "whiteboard_animation", "duration_sec": 0, "headline_ar": "عنوان"}],
            })
        # Creative gate score 0.0 must FAIL (not bypass via `0 < score`)
        cre_zero = quality_gates.evaluate_creative_gate({
            "title_ar": "عنوان عربي تجريبي",
            "khaled_critic_report": {"critic_score_10": 0.0, "street_authenticity_score": 0},
            "script": {"scenes": [{"voiceover": "جملة أولى"}, {"voiceover": "جملة ثانية"}, {"voiceover": "جملة ثالثة"}]},
        })
        self.assertFalse(cre_zero["passed"])
        self.assertGreaterEqual(len(cre_zero["hard_failures"]), 2)

        # Render a real 6s whiteboard_animation scene at 24fps and verify ZERO >=0.55s frozen runs!
        with tempfile.TemporaryDirectory() as tmp:
            mp4 = Path(tmp) / "wb_6s.mp4"
            out = motion_board.render_motion_board_mp4({
                "title_ar": "اختبار حركة السبورة",
                "width": 1080,
                "height": 1920,
                "fps": 30,
                "scenes": [{
                    "mode": "whiteboard_animation",
                    "duration_sec": 6.0,
                    "headline_ar": "السكينة في ذكر الله تعالى",
                    "body_ar": "تأمل بصري متحرك بلا تجميد",
                    "accent_hex": "#2563EB",
                    "bg_hex": "#F8FAFC",
                }],
            }, mp4)
            self.assertTrue(out["ok"])
            g_mot, _ = quality_gates.evaluate_technical_and_motion_gates(mp4, expected_vertical=True)
            self.assertTrue(g_mot["passed"], f"Whiteboard scene froze! {g_mot}")

    # --- 7. Statistical Auditor, Intersection Pairing & V2 Holdouts (RC-02 / RC-15) ---
    def test_statistical_auditor_intersection_only_and_v2_disjoint_bank(self):
        # Partial paused cohort: Arm B missing cases 4..7 -> MUST ONLY pair cases 0..3 (NOT invent False!)
        partial_rows = (
            [{"case_index": i, "arm": "A", "score": {"passed": True}} for i in range(8)]
            + [{"case_index": i, "arm": "B", "score": {"passed": True}} for i in range(4)]
        )
        c = conf.paired_contrast(partial_rows, "B", "A")
        self.assertEqual(c["n_total_pairs"], 4)
        self.assertEqual(c["delta_pp"], 0.0)
        self.assertFalse(c["confirmatory_discordant_eligible"])

        # Ceiling compression (7/8 vs 8/8 -> 1 discordant pair -> INCONCLUSIVE!)
        rows_ceil = (
            [{"case_index": i, "arm": "A", "passed": i < 7} for i in range(8)]
            + [{"case_index": i, "arm": "B", "passed": True} for i in range(8)]
        )
        res_ceil = stats_audit.audit_paired_contrasts(rows_ceil, [("B", "A")])["B_vs_A"]
        self.assertEqual(res_ceil["n_discordant_pairs"], 1)
        self.assertTrue(res_ceil["ceiling_compressed"])
        self.assertEqual(res_ceil["verdict"], "INCONCLUSIVE_INSUFFICIENT_DISCORDANT_PAIRS")

        # 8-0 discordant across 3 contrasts -> Holm p = 3 * 0.007812 = 0.023436 < 0.05 -> CONFIRMATORY_PASS!
        rows_win = (
            [{"case_index": i, "arm": "A", "passed": False} for i in range(8)]
            + [{"case_index": i, "arm": "B", "passed": True} for i in range(8)]
            + [{"case_index": i, "arm": "C", "passed": i < 2} for i in range(8)]
            + [{"case_index": i, "arm": "D", "passed": False} for i in range(8)]
        )
        res_win = stats_audit.audit_paired_contrasts(rows_win, [("B", "A"), ("C", "A"), ("D", "A")])
        self.assertEqual(res_win["B_vs_A"]["verdict"], "CONFIRMATORY_PASS")
        self.assertEqual(res_win["C_vs_A"]["verdict"], "INCONCLUSIVE_INSUFFICIENT_DISCORDANT_PAIRS")

        # V2 & V3 32-theme banks completely disjoint from ALL historical themes AND prior banks!
        v2_cases = conf.build_disjoint_cases("V2", conf.HOLDOUT_THEMES_V2_32)
        self.assertEqual(len(v2_cases), 32)
        conf.verify_disjoint_from_historical(v2_cases, extra_forbidden_themes=[t for _, t in conf.HOLDOUT_THEMES_32])
        v3_cases = conf.build_disjoint_cases("V3", conf.HOLDOUT_THEMES_V3_32)
        self.assertEqual(len(v3_cases), 32)
        conf.verify_disjoint_from_historical(v3_cases, extra_forbidden_themes=[t for _, t in conf.HOLDOUT_THEMES_32 + conf.HOLDOUT_THEMES_V2_32])
        # Balanced 16x4 Latin square: each arm 0..3 appears 4 times in every position
        for col in zip(*conf.LATIN_16X4):
            self.assertEqual(sorted(col), [0]*4 + [1]*4 + [2]*4 + [3]*4)

    # --- 8. Turn Ledger Incomplete Tolerance Without Weakening Replay Rejection (RC-14) ---
    def test_turn_ledger_handles_incomplete_paused_row_but_still_rejects_duplicates(self):
        incomplete = dict(ok=False, tools_executed=["quran_ayah_lookup"], tool_success=[True], receipts=["r_inc_1"])
        with self.assertRaises(ValueError):
            evidence_index.tool_ledger([incomplete])
        ok_led = evidence_index.tool_ledger([incomplete], allow_incomplete=True)
        self.assertEqual(ok_led["provider_receipts"], 1)
        self.assertEqual(ok_led["incomplete_rows"], 1)
        with self.assertRaises(ValueError):
            evidence_index.tool_ledger([incomplete, incomplete], allow_incomplete=True)

    # --- 9. Section 02 Closure: Strict Score Types, Completeness, FRACTAL No-Fallback, Fingerprint ---
    def test_strict_bool_score_types_and_duplicate_rejection(self):
        for bad_val in ("false", "true", None, 0, 1, []):
            bad_rows = [
                {"case_index": 0, "arm": "A", "score": {"passed": bad_val}},
                {"case_index": 0, "arm": "B", "score": {"passed": True}},
            ]
            with self.assertRaisesRegex(ValueError, "INVALID_SCORE_TYPE"):
                stats_audit.audit_paired_contrasts(bad_rows, [("B", "A")])

        dup_cell = [
            {"case_index": 0, "arm": "A", "score": {"passed": False}},
            {"case_index": 0, "arm": "A", "score": {"passed": True}},
            {"case_index": 0, "arm": "B", "score": {"passed": True}},
        ]
        with self.assertRaisesRegex(ValueError, "DUPLICATE_CASE_ARM_OBSERVATION"):
            stats_audit.audit_paired_contrasts(dup_cell, [("B", "A")])

        dup_rcpt = [
            {"case_index": 0, "arm": "A", "score": {"passed": False}, "receipts": ["rcpt-shared"]},
            {"case_index": 0, "arm": "B", "score": {"passed": True}, "receipts": ["rcpt-shared"]},
        ]
        with self.assertRaisesRegex(ValueError, "DUPLICATE_PROVIDER_RECEIPT_ACROSS_ROWS"):
            stats_audit.audit_paired_contrasts(dup_rcpt, [("B", "A")])

    def test_incomplete_preregistered_sample_blocks_confirmatory_pass(self):
        # 8-0 discordant wins on cases 0..7, but 16 cases were preregistered -> MUST BE INCONCLUSIVE!
        partial_8_of_16 = (
            [{"case_index": i, "arm": "A", "passed": False} for i in range(8)]
            + [{"case_index": i, "arm": "B", "passed": True} for i in range(8)]
        )
        res = stats_audit.audit_paired_contrasts(
            partial_8_of_16,
            [("B", "A")],
            min_discordant=8,
            expected_case_indices=list(range(16)),
        )["B_vs_A"]
        self.assertFalse(res["sample_complete"])
        self.assertEqual(res["missing_pairs"], 8)
        self.assertEqual(res["verdict"], "INCONCLUSIVE_INCOMPLETE_PREREGISTERED_SAMPLE")

        # _summarize_and_persist MUST fail closed if marked CONFIRMATORY_COMPLETED with missing cells
        cases = conf.build_disjoint_cases("TEST-INC", conf.HOLDOUT_THEMES_V3_32[:2])
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(RuntimeError, "CONF_INCOMPLETE_SAMPLE"):
                conf._summarize_and_persist(
                    suite_name="test_inc",
                    batch_id="B-INC",
                    release="a" * 40,
                    prereg_id="OMG-AUD-P1",
                    status="CONFIRMATORY_COMPLETED",
                    cases=cases,
                    arm_specs=[{"arm": "A", "condition": "A"}, {"arm": "B", "condition": "B"}],
                    expected_provider="cloudflare_workers_ai",
                    expected_model=conf.GEMMA4_MODEL,
                    rows=[
                        {
                            "ok": True, "case_index": 0, "arm": "A",
                            "case_sha256": conf.diag._sha256(cases[0]["prompt_ar"].strip()),
                            "score": {"passed": False}, "receipts": ["r0"],
                            "tools_executed": [], "tool_success": [], "llm_calls": 1,
                        },
                        {
                            "ok": True, "case_index": 0, "arm": "B",
                            "case_sha256": conf.diag._sha256(cases[0]["prompt_ar"].strip()),
                            "score": {"passed": True}, "receipts": ["r1"],
                            "tools_executed": [], "tool_success": [], "llm_calls": 1,
                        },
                    ],
                    out_dir=Path(tmp),
                )

    def test_fractal_autonomous_selection_fails_closed_without_fallback(self):
        orig_api = conf.diag._api
        try:
            def fake_api_no_selection(action, payload):
                if payload.get("mode") == "fractal_skill_authoring":
                    emp = payload["employee_id"]
                    return {"ok": True, "adapted_strategy_ar": f"إجراء مستقل من {emp} للتحقق من النص القرآني والتباين.", "receipt": {"response_id": f"r-{emp}"}}
                # AGT-11 omits selected_skill_ids and does not cite catalog IDs -> MUST fail closed!
                return {"ok": True, "diagnosis_ar": "تشخيص عام", "adapted_strategy_ar": "إجراء عام بدون تحديد معرفات المهارات.", "selected_skill_ids": [], "receipt": {"response_id": "r-comp"}}

            conf.diag._api = fake_api_no_selection
            with self.assertRaisesRegex(RuntimeError, "FRACTAL_AUTONOMOUS_SELECTION_UNCONFIRMED"):
                conf._author_procedural_fractal_skills("TEST-FRA-FAIL", conf.GEMMA4_MODEL)

            def fake_api_explicit(action, payload):
                if payload.get("mode") == "fractal_skill_authoring":
                    emp = payload["employee_id"]
                    return {"ok": True, "adapted_strategy_ar": f"إجراء مستقل من {emp} للتحقق البصري.", "receipt": {"response_id": f"r-{emp}"}}
                return {
                    "ok": True,
                    "diagnosis_ar": "دمج مهارتين",
                    "selected_skill_ids": ["AGT-05_SKILL_2", "AGT-04_SKILL_1"],
                    "adapted_strategy_ar": "إجراء مركب يدمج المهارتين بترتيب محدد.",
                    "receipt": {"response_id": "r-comp-ok"},
                }

            conf.diag._api = fake_api_explicit
            sa, sb, scomp, meta = conf._author_procedural_fractal_skills("TEST-FRA-OK", conf.GEMMA4_MODEL)
            self.assertEqual(meta["selection_mode"], "structured_selected_skill_ids")
            self.assertEqual(meta["skill_a_id"], "AGT-05_SKILL_2")
            self.assertEqual(meta["skill_b_id"], "AGT-04_SKILL_1")
            self.assertIn("AGT-05", sa)
            self.assertIn("AGT-04", sb)
            self.assertTrue(scomp)
        finally:
            conf.diag._api = orig_api

    def test_protocol_fingerprint_and_restored_cell_validation(self):
        p1 = {"suite": "s", "release": "r", "max_output_tokens": 4096, "registered_at": "2026-12-14T10:00:00Z"}
        p2 = {"suite": "s", "release": "r", "max_output_tokens": 4096, "registered_at": "2026-12-14T12:00:00Z"}
        p3 = {"suite": "s", "release": "r", "max_output_tokens": 2048, "registered_at": "2026-12-14T12:00:00Z"}
        self.assertEqual(conf._protocol_fingerprint(p1), conf._protocol_fingerprint(p2))
        self.assertNotEqual(conf._protocol_fingerprint(p1), conf._protocol_fingerprint(p3))

        valid_cell = {
            "ok": True,
            "case_index": 0,
            "arm": "A",
            "case_sha256": "a" * 64,
            "output_sha256": "b" * 64,
            "receipts": ["rcpt-1"],
            "routes": [["cloudflare_workers_ai", conf.GEMMA4_MODEL]],
            "trace_id": "OMG-TRC-1",
            "score": {"passed": True},
        }
        conf._validate_restored_cell(
            valid_cell,
            idx=0,
            spec={"arm": "A", "condition": "A"},
            expected_case_sha="a" * 64,
            expected_provider="cloudflare_workers_ai",
            expected_model=conf.GEMMA4_MODEL,
            seen_receipts=set(),
            suite_name="test_s",
        )
        # Non-bool restored score MUST be rejected
        bad_score = {**valid_cell, "score": {"passed": "false"}}
        with self.assertRaisesRegex(RuntimeError, "CONF_RESTORED_INVALID_SCORE_TYPE"):
            conf._validate_restored_cell(
                bad_score, idx=0, spec={"arm": "A", "condition": "A"},
                expected_case_sha="a" * 64, expected_provider="cloudflare_workers_ai",
                expected_model=conf.GEMMA4_MODEL, seen_receipts=set(), suite_name="test_s",
            )
        # Duplicate receipt across restored cells MUST be rejected
        with self.assertRaisesRegex(RuntimeError, "CONF_RESTORED_DUPLICATE_RECEIPT"):
            conf._validate_restored_cell(
                valid_cell, idx=0, spec={"arm": "A", "condition": "A"},
                expected_case_sha="a" * 64, expected_provider="cloudflare_workers_ai",
                expected_model=conf.GEMMA4_MODEL, seen_receipts={"rcpt-1"}, suite_name="test_s",
            )


if __name__ == "__main__":
    unittest.main()
