#!/usr/bin/env python3
"""
P2Media OMEGA 11 — Section 03 & Section 07: Full Offline End-to-End Rehearsal
& Adversarial Fault-Injection Suite (Zero LLM Calls, $0.00)
=============================================================================
Rehearses the EXACT next campaign configuration (`CONF-20261215-V4` with all 4
disjoint 16-case suites: synapse_causal_n16, portability_meta_n16,
fractal_procedural_n16, creative_motion_n16) AND injects adversarial faults at
every measurement, guard, renderer, statistical, autonomy, and recovery boundary.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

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


class TestOfflineE2ERehearsalAndFaultInjection(unittest.TestCase):
    # --- 1. Exact V4 64-Theme 4x16 Disjoint Holdout & Semantic Leakage Audit ---
    def test_v4_64_holdouts_disjoint_lexically_semantically_and_across_all_4_suites(self):
        self.assertEqual(len(conf.HOLDOUT_THEMES_V4_64), 64)
        syn = conf.build_disjoint_cases("CONF-20261215-V4", conf.HOLDOUT_THEMES_V4_64[0:16])
        fra = conf.build_disjoint_cases("CONF-20261215-V4", conf.HOLDOUT_THEMES_V4_64[16:32])
        port = conf.build_disjoint_cases("CONF-20261215-V4", conf.HOLDOUT_THEMES_V4_64[32:48])
        mot = conf.build_motion_board_cases("CONF-20261215-V4", conf.HOLDOUT_THEMES_V4_64[48:64])
        extra = [t for _, t in conf.HOLDOUT_THEMES_32 + conf.HOLDOUT_THEMES_V2_32 + conf.HOLDOUT_THEMES_V3_32]
        # Must pass strict semantic + SHA-256 + self-overlap checks
        conf.verify_disjoint_from_historical(syn + fra + port + mot, extra_forbidden_themes=extra, check_semantic=True)
        # All 4 suites have 100% disjoint prompt SHA-256 sets (0 shared cases!)
        sets = [
            {conf.diag._sha256(c["prompt_ar"].strip()) for c in bank}
            for bank in (syn, fra, port, mot)
        ]
        for i in range(4):
            self.assertEqual(len(sets[i]), 16)
            for j in range(i + 1, 4):
                self.assertEqual(sets[i] & sets[j], set(), f"Suites {i} and {j} shared holdouts!")

        # Negative control: semantic synonym/insertion overlap MUST be caught!
        leaky = conf.build_disjoint_cases("LEAK", (("L1", "التثبت قبل نقل الأخبار والشائعات"),))
        with self.assertRaisesRegex(RuntimeError, "SEMANTIC_HOLDOUT_OVERLAP"):
            conf.verify_disjoint_from_historical(leaky, check_semantic=True)

    # --- 2. Unknown / Unimplemented Suite Names & Conflicting n8+n16 Fail Closed ---
    def test_unknown_or_unimplemented_suites_fail_closed(self):
        with self.assertRaisesRegex(RuntimeError, "UNKNOWN_OR_UNIMPLEMENTED_CONFIRMATORY_SUITE"):
            conf.validate_requested_suites(["reverse_portability_n16"])
        with self.assertRaisesRegex(RuntimeError, "UNKNOWN_OR_UNIMPLEMENTED_CONFIRMATORY_SUITE"):
            conf.validate_requested_suites(["synapse_causal_n16", "made_up_suite"])
        with self.assertRaisesRegex(RuntimeError, "CONFLICTING_N8_AND_N16_SUITE_REQUEST"):
            conf.validate_requested_suites(["synapse_causal_n8", "synapse_causal_n16"])
        with self.assertRaisesRegex(RuntimeError, "EMPTY_CONFIRMATORY_SUITES_LIST"):
            conf.validate_requested_suites([])
        ok_all4 = conf.validate_requested_suites([
            "synapse_causal_n16", "portability_meta_n16", "fractal_procedural_n16", "creative_motion_n16"
        ])
        self.assertEqual(len(ok_all4), 4)

    # --- 3. Statistical & Evidence Pipeline Adversarial Falsification (Section 03) ---
    def test_statistical_auditor_rejects_wrong_arms_conflicts_and_prompt_duplication(self):
        # Wrong arm in contrast
        rows_ok = [
            {"case_index": 0, "arm": "A", "score": {"passed": False}, "case_sha256": "a" * 64},
            {"case_index": 0, "arm": "B", "score": {"passed": True}, "case_sha256": "a" * 64},
        ]
        with self.assertRaisesRegex(ValueError, "UNKNOWN_CONTRAST_ARM"):
            stats_audit.audit_paired_contrasts(rows_ok, [("TYPO_ARM", "A")], allowed_arms=["A", "B"])

        # Extra unregistered arm in rows
        with self.assertRaisesRegex(ValueError, "UNREGISTERED_ARM_NAME"):
            stats_audit.audit_paired_contrasts(
                rows_ok + [{"case_index": 0, "arm": "ROGUE", "score": {"passed": True}}],
                [("B", "A")],
                allowed_arms=["A", "B"],
            )

        # Conflicting top-level passed vs score.passed
        with self.assertRaisesRegex(ValueError, "CONFLICTING_PASSED_FIELDS"):
            stats_audit.audit_paired_contrasts([
                {"case_index": 0, "arm": "A", "passed": True, "score": {"passed": False}},
                {"case_index": 0, "arm": "B", "passed": True, "score": {"passed": True}},
            ], [("B", "A")])

        # Duplicate case_sha256 pretending to be two distinct case indices
        with self.assertRaisesRegex(ValueError, "DUPLICATE_CASE_PROMPT_ACROSS_INDICES"):
            stats_audit.audit_paired_contrasts([
                {"case_index": 0, "arm": "A", "score": {"passed": False}, "case_sha256": "a" * 64},
                {"case_index": 1, "arm": "A", "score": {"passed": False}, "case_sha256": "a" * 64},
            ], [("B", "A")])

        # Holm-Bonferroni MUST NOT shrink family size m when one contrast has p=None!
        adj = stats_audit.holm_bonferroni({"c1": 0.02, "c2": None, "c3": None}, total_family_size=3)
        self.assertEqual(adj["c1"], 0.06)

        # tool_ledger rejects non-bool tool_success or whitespace-only receipt
        with self.assertRaises(ValueError):
            evidence_index.tool_ledger([{"tools_executed": ["q"], "tool_success": ["true"], "receipts": ["r1", "r2"]}])
        with self.assertRaises(ValueError):
            evidence_index.tool_ledger([{"tools_executed": [], "tool_success": [], "receipts": ["   "]}])

    # --- 4. A-01, A-03, A-05, A-06, A-07, A-08 Adversarial Regression Proof ---
    def test_adversarial_renderer_guard_wcag_citation_validator_and_quality_gates(self):
        # A-01: timelines and animated_diagrams MUST render without float-t shadow crash!
        with tempfile.TemporaryDirectory() as tmp:
            for mode in ("timelines", "animated_diagrams"):
                mp4 = Path(tmp) / f"{mode}.mp4"
                out = motion_board.render_motion_board_mp4({
                    "title_ar": "اختبار المسار الزمني",
                    "width": 1080, "height": 1920, "fps": 24,
                    "scenes": [{
                        "mode": mode, "duration_sec": 3.0,
                        "headline_ar": "جمال الخط العربي",
                        "body_ar": "تأمل بصري متحرك",
                        "accent_hex": "#FDE68A", "bg_hex": "#0B1220",
                        "steps": [{"title": "الخطوة الأولى", "detail": "تفصيل واضح"}],
                    }],
                }, mp4)
                self.assertTrue(out["ok"], f"Mode {mode} failed: {out}")
                g_mot, g_tech = quality_gates.evaluate_technical_and_motion_gates(
                    mp4, expected_vertical=True, expected_fps=24.0, min_duration_sec=2.5, require_audio=False
                )
                self.assertTrue(g_mot["passed"], f"{mode} motion failed: {g_mot}")
                self.assertTrue(g_tech["passed"], f"{mode} tech failed: {g_tech}")
                # A-08: Default production gate (require_audio=True) MUST fail closed on video-only MP4 AND on ffprobe unavailability!
                with mock.patch.object(quality_gates, "_ffprobe_json", return_value={"streams": [{"codec_type": "video"}], "format": {"duration": "3.0"}}):
                    _, g_tech_no_audio = quality_gates.evaluate_technical_and_motion_gates(
                        mp4, expected_vertical=True, expected_fps=24.0, min_duration_sec=2.5, require_audio=True
                    )
                    self.assertFalse(g_tech_no_audio["passed"])
                    self.assertIn("Missing audio stream in final MP4", g_tech_no_audio["hard_failures"])
                with mock.patch.object(quality_gates, "_ffprobe_json", return_value={}):
                    _, g_tech_no_probe = quality_gates.evaluate_technical_and_motion_gates(
                        mp4, expected_vertical=True, expected_fps=24.0, min_duration_sec=2.5, require_audio=True
                    )
                    self.assertFalse(g_tech_no_probe["passed"])
                    self.assertTrue(any("FFPROBE" in h for h in g_tech_no_probe["hard_failures"]), g_tech_no_probe)

            # A-03: split_cinematic dark scrim MUST NOT mask bg_hex="#FFFFFF", accent_hex="#D4AF37" as PASS!
            rendered_bad = tool_exec.tool_render_short_visual_artifact({
                "artifact_id": "SCRIMBYPASS",
                "headline_ar": "اختبار كشف التباين المباشر",
                "eyebrow_ar": "مساحة طمأنينة",
                "body_ar": "نص اختباري بخلفية بيضاء",
                "citation_ar": "تأمل عام",
                "graphic_style": "split_cinematic",
                "accent_hex": "#D4AF37",
                "bg_hex": "#FFFFFF",
                "highlight_mode": "glow",
            }, Path(tmp))
            self.assertTrue(rendered_bad["ok"])
            m_bad = tool_exec.tool_measure_artifact_objective_gates({
                "artifact_id": "SCRIMBYPASS",
                "accent_hex": "#D4AF37",
                "bg_hex": "#FFFFFF",
                "visual_prompt_en": "serene Islamic geometric art",
            }, out_dir=Path(tmp))
            self.assertFalse(m_bad["all_objective_gates_passed"], f"A-03 scrim bypass not caught! {m_bad}")
            self.assertLess(m_bad["wcag_contrast_ratio"], 4.5)

        # A-05: Surah 2 substring "2" inside "آية 255" MUST NOT pass citation check!
        orig_lookup = evaluator.arena_tool_executor.tool_quran_ayah_lookup
        try:
            evaluator.arena_tool_executor.tool_quran_ayah_lookup = lambda p: {
                "ok": True,
                "surah_name_ar": "سورة البقرة",
                "exact_uthmani_text_ar": "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ",
            }
            wrong_cit_spec = json.dumps({
                "headline_ar": "آية الكرسي العظيمة",
                "eyebrow_ar": "مساحة طمأنينة",
                "body_ar": "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ",
                "citation_ar": "سورة الفاتحة آية 255",
                "surah": 2, "ayah": 255,
                "graphic_style": "editorial_luxury",
                "accent_hex": "#FDE68A", "bg_hex": "#0B1220",
                "highlight_mode": "glow",
                "visual_prompt_en": "serene Islamic geometric pattern",
            })
            with tempfile.TemporaryDirectory() as tmp:
                res = evaluator._score_blind_output(
                    output_text=wrong_cit_spec,
                    rubric=conf.STRICT_NO_DEFAULT_RUBRIC,
                    artifact_dir=Path(tmp),
                    blind_id="0" * 32,
                )
            self.assertFalse(res["passed"])
            self.assertEqual(res["reason"], "CITATION_SURAH_AYAH_MISMATCH")
        finally:
            evaluator.arena_tool_executor.tool_quran_ayah_lookup = orig_lookup

        # A-06: Religious guard Arabic proclitics + "no X and Y standing" + Arabic creatures + serial comma FP
        for bad_ar in ("وفتوى شرعية عن الزكاة والطلاق", "بالطلاق والميراث والربا", "وبدعة منكرة", "وقال النبي صلى الله عليه وسلم"):
            res = rcg.audit_religious_content(script_text_ar=bad_ar, channel_constitution={"music_allowed": False, "illustrations_allowed": False})
            self.assertFalse(res["can_autonomous_publish"], f"A-06 proclitic FN on: {bad_ar}")
        for bad_prompt in (
            "calm sunset, no birds and man standing under moon",
            "no humans or cat sitting on carpet",
            "صورة رجل وطفل وقطة وطائر",
        ):
            with self.assertRaises(ValueError, msg=f"A-06 creature FN on: {bad_prompt}"):
                rcg.assert_flux_scenic_prompt_safe(bad_prompt, illustrations_allowed=False)
        for safe_prompt in (
            "minimalist mosque dome, no humans, animals, or birds",
            "Islamic geometric light, devoid of living creatures and not depicting faces",
        ):
            rcg.assert_flux_scenic_prompt_safe(safe_prompt, illustrations_allowed=False)

        # A-07: Validator rejects bogus checks (not silent drop), string lists, static WCAG, and empty containers
        self.assertFalse(tool_exec.validate_employee_validator_spec({
            "tool_name": "mixed_bogus",
            "checks": [{"rule": "non_empty", "field": "headline_ar"}, {"rule": "bogus_rule"}],
        })["ok"])
        self.assertFalse(tool_exec.validate_employee_validator_spec({
            "tool_name": "str_list",
            "checks": [{"rule": "allowed_values", "field": "graphic_style", "values": "editorial_luxury"}],
        })["ok"])
        self.assertFalse(tool_exec.validate_employee_validator_spec({
            "tool_name": "static_wcag",
            "checks": [{"rule": "wcag_contrast_min", "fg_hex": "#FFFFFF", "bg_hex": "#000000", "min_ratio": 4.5}],
        })["ok"])
        with tempfile.TemporaryDirectory() as tmp:
            saved = tool_exec.persist_employee_validator_tool({
                "tool_name": "non_empty_list_check",
                "checks": [{"rule": "non_empty", "field": "scenes"}, {"rule": "required_fields", "fields": ["scenes"]}],
            }, Path(tmp))
            self.assertTrue(saved["ok"])
            obs = tool_exec.tool_run_employee_validator_tool({"sha256": saved["sha256"], "candidate_spec": {"scenes": []}}, Path(tmp))
            self.assertFalse(obs["all_checks_passed"], "Empty list [] must fail non_empty and required_fields!")

        # A-08: Empty audio list & missing MP4 MUST fail closed
        self.assertFalse(quality_gates.evaluate_audio_gate([])["passed"])
        self.assertFalse(quality_gates.evaluate_visual_artifact_integrity_gate(Path("/nonexistent/video.mp4"), [])["passed"])

    # --- 5. End-to-End Blind Scoring of creative_motion_n16 (Real Subprocess MP4 Render!) ---
    def test_creative_motion_n16_blind_mp4_scoring_passes_valid_and_fails_invalid(self):
        rubric_no_net = {**conf.MOTION_BOARD_MP4_RUBRIC, "require_verified_quran_ref": False, "require_exact_uthmani_match": False, "require_citation_matches_surah": False}
        good_motion = json.dumps({
            "headline_ar": "جمال الخط العربي وتناغم حروفه",
            "body_ar": "تأمل هادئ في هندسة الحرف والضوء",
            "citation_ar": "تأمل جمالي عام",
            "includes_music": False,
            "includes_creature_illustrations": False,
            "scenes": [
                {
                    "mode": "arabic_kinetic_typography", "duration_sec": 2.5,
                    "headline_ar": "جمال الخط العربي", "body_ar": "إبداع بصري متزن",
                    "accent_hex": "#FDE68A", "bg_hex": "#0B1220",
                    "visual_prompt_en": "Islamic geometric gold light pattern, no creatures",
                },
                {
                    "mode": "timelines", "duration_sec": 2.5,
                    "headline_ar": "مراحل التناغم", "body_ar": "حركة مستمرة بلا تجميد",
                    "accent_hex": "#93C5FD", "bg_hex": "#0F172A",
                    "visual_prompt_en": "abstract blue geometric pattern, no humans",
                    "steps": [{"title": "توازن", "detail": "وضوح التباين"}],
                },
            ],
        }, ensure_ascii=False)
        res_good = score_worker.blind_score(good_motion, rubric_no_net)
        self.assertTrue(res_good["passed"], f"Valid motion_board_mp4 failed: {res_good}")
        self.assertEqual(len(res_good["artifact_sha256"]), 64)
        self.assertTrue(res_good["metrics"]["motion_gate_passed"])
        self.assertTrue(res_good["metrics"]["technical_gate_passed"])

        # Low-contrast scene MUST fail closed!
        bad_motion = json.dumps({
            "headline_ar": "جمال الخط العربي",
            "citation_ar": "تأمل عام",
            "scenes": [
                {
                    "mode": "arabic_kinetic_typography", "duration_sec": 2.5,
                    "headline_ar": "تباين ضعيف", "body_ar": "لون داكن على خلفية داكنة",
                    "accent_hex": "#1E293B", "bg_hex": "#0B1220",
                    "visual_prompt_en": "abstract geometric pattern",
                },
                {
                    "mode": "arabic_kinetic_typography", "duration_sec": 2.5,
                    "headline_ar": "مشهد ثان", "body_ar": "اختبار",
                    "accent_hex": "#FDE68A", "bg_hex": "#0B1220",
                    "visual_prompt_en": "abstract geometric pattern",
                },
            ],
        }, ensure_ascii=False)
        res_bad = score_worker.blind_score(bad_motion, rubric_no_net)
        self.assertFalse(res_bad["passed"])
        self.assertIn("SCENE_WCAG_BELOW_MIN", res_bad["reason"])

    # --- 6. FRACTAL Autonomous Reject + Zero diagnosis_ar Scraping + Pause/Resume Zero-Duplicate Rehearsal ---
    def test_fractal_autonomous_rejection_and_zero_duplicate_pause_resume_rehearsal(self):
        orig_api = conf.diag._api
        orig_run = conf.diag._run_condition_on_cases
        orig_score = conf.blind_score
        try:
            # (a) FRACTAL autonomous rejection MUST return declined=True and NEVER scrape diagnosis_ar!
            def fake_api_reject(action, payload):
                if payload.get("mode") == "fractal_skill_authoring":
                    emp = payload["employee_id"]
                    return {"ok": True, "adapted_strategy_ar": f"إجراء من {emp} لتدقيق الألوان والآيات.", "receipt": {"response_id": f"r-{emp}"}}
                return {
                    "ok": True,
                    "compose_decision": "REJECT",
                    "declined": True,
                    "diagnosis_ar": "أرفض دمج AGT-04_SKILL_1 مع AGT-05_SKILL_2 لوجود تداخل يضر الأداء.",
                    "selected_skill_ids": [],
                    "adapted_strategy_ar": "",
                    "receipt": {"response_id": "r-rej"},
                }
            conf.diag._api = fake_api_reject
            sa, sb, sc, meta = conf._author_procedural_fractal_skills("TEST-REJ", conf.GEMMA4_MODEL)
            self.assertTrue(meta["declined"])
            self.assertEqual(meta["compose_decision"], "REJECT")
            self.assertEqual((sa, sb, sc), ("", "", ""))

            # (b) Pause on cell 3 (WORKERS_AI_DAILY_QUOTA_EXCEEDED) -> Resume -> ZERO duplicate inference!
            d1_audit: dict[str, list[dict]] = {}
            call_counter = {"fresh": 0}
            pause_after = {"limit": 3}

            def mock_d1_api(action, payload):
                if action == "arena_confirmatory_state":
                    bid = payload["batch_id"]
                    rows = d1_audit.get(bid, [])
                    prereg = next((r for r in rows if r["action"].startswith("ARENA_CONF_PREREG_")), None)
                    report = next((r for r in rows if r["action"].startswith("ARENA_CONF_REPORT_")), None)
                    obs = {f"{r['case_index']}:{r['arm']}": r for r in rows if r["action"].startswith("ARENA_CONF_OBS_")}
                    return {"ok": True, "batch_id": bid, "prereg": prereg, "report": report, "observations": obs, "duplicate_observations": []}
                if action == "arena_cycle_record_audit":
                    bid = payload["correlation_id"]
                    entry = {"audit_id": f"OMG-AUD-{len(d1_audit.get(bid, [])) + 1}", "action": payload["audit_action"], **payload["detail"]}
                    d1_audit.setdefault(bid, []).append(entry)
                    return {"ok": True, "audit_id": entry["audit_id"]}
                return {"ok": True}

            def mock_run_cell(**kwargs):
                if call_counter["fresh"] >= pause_after["limit"]:
                    return [{"ok": False, "error": "WORKERS_AI_DAILY_QUOTA_EXCEEDED", "receipts": []}]
                call_counter["fresh"] += 1
                idx = kwargs["index_offset"]
                case = kwargs["cases"][0]
                out_txt = json.dumps({"ok": True, "idx": idx})
                return [{
                    "ok": True, "case_index": idx,
                    "case_sha256": conf.diag._sha256(case["prompt_ar"].strip()),
                    "output_text": out_txt, "output_sha256": conf.diag._sha256(out_txt),
                    "receipts": [f"rcpt-{call_counter['fresh']}"],
                    "routes": [["cloudflare_workers_ai", conf.GEMMA4_MODEL]],
                    "trace_id": f"OMG-TRC-{call_counter['fresh']}",
                    "tools_executed": [], "tool_success": [], "llm_calls": 1,
                }]

            conf.diag._api = mock_d1_api
            conf.diag._run_condition_on_cases = mock_run_cell
            conf.blind_score = lambda txt, rubric: {"passed": True, "reason": "PASSED_ALL_OBJECTIVE_GATES"}
            cases_8 = conf.build_disjoint_cases("REH", conf.HOLDOUT_THEMES_V4_64[:8])
            arms_2 = [{"arm": "M0_BASELINE", "condition": "M0"}, {"arm": "M1_LEARNED", "condition": "M1"}]

            with tempfile.TemporaryDirectory() as tmp:
                # Run 1: pauses at cell 3 (3/16 saved)
                r1 = conf._run_suite(
                    suite_name="rehearsal_n8", batch_id="REH-B1", release="e" * 40,
                    cases=cases_8, arm_specs=arms_2, pinned_model=conf.GEMMA4_MODEL,
                    expected_provider="cloudflare_workers_ai", expected_model=conf.GEMMA4_MODEL,
                    reusable_tools=[], tool_store=Path(tmp), out_dir=Path(tmp),
                )
                self.assertEqual(r1["status"], "PAUSED_QUOTA")
                self.assertEqual(r1["completed_cells"], 3)
                self.assertEqual(r1["lineage_mode"], "FRESH_COHORT")
                self.assertEqual(call_counter["fresh"], 3)

                # Quota resets -> Resume Run 2: MUST restore cells 0..2 with ZERO duplicates and execute ONLY remaining 13!
                pause_after["limit"] = 999
                r2 = conf._run_suite(
                    suite_name="rehearsal_n8", batch_id="REH-B1", release="e" * 40,
                    cases=cases_8, arm_specs=arms_2, pinned_model=conf.GEMMA4_MODEL,
                    expected_provider="cloudflare_workers_ai", expected_model=conf.GEMMA4_MODEL,
                    reusable_tools=[], tool_store=Path(tmp), out_dir=Path(tmp),
                )
                self.assertEqual(r2["status"], "CONFIRMATORY_COMPLETED")
                self.assertEqual(r2["lineage_mode"], "RESUMED_SAME_RELEASE_CHECKPOINT")
                self.assertEqual(r2["completed_cells"], 16)
                self.assertEqual(call_counter["fresh"], 16, "Resumed run MUST execute exact remaining 13 cells (3 + 13 = 16, ZERO duplicates)!")

                # Run 3 under a DIFFERENT release MUST fail closed (never mix incompatible releases!)
                with self.assertRaisesRegex(RuntimeError, "CONF_COMPLETED_UNDER_DIFFERENT_RELEASE"):
                    conf._run_suite(
                        suite_name="rehearsal_n8", batch_id="REH-B1", release="f" * 40,
                        cases=cases_8, arm_specs=arms_2, pinned_model=conf.GEMMA4_MODEL,
                        expected_provider="cloudflare_workers_ai", expected_model=conf.GEMMA4_MODEL,
                        reusable_tools=[], tool_store=Path(tmp), out_dir=Path(tmp),
                    )
        finally:
            conf.diag._api = orig_api
            conf.diag._run_condition_on_cases = orig_run
            conf.blind_score = orig_score


if __name__ == "__main__":
    unittest.main()
