import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'studio'))
import arena_causal_diagnostic as diag
import arena_tool_executor as executor
import cv2
import numpy as np


class Controls(unittest.TestCase):
    def test_reject_scope_overrides_and_manifest_drift_before_render(self):
        import arena_independent_evaluator as evaluator
        scope = {"subject_agent_id":"AGT-01","evaluator_agent_id":"AGT-02"}
        with tempfile.TemporaryDirectory() as d:
            def check(fields):
                return evaluator.evaluate_and_sign_blinded(frozen_manifest={"cases":[],"frozen_at":"2026-01-01T01:00:00Z"},
                    trial_bundle={"started_at":"2026-01-01T02:00:00Z","trials":[{},{}]},
                    scope_fields=fields, private_jwk_str="", artifact_dir=Path(d))
            for changes, reason in [({"cases":[]}, "RESERVED_EVIDENCE_FIELD"),
                                    ({"principle_sha256":"a"*64}, "INTERVENTION_MISMATCH"),
                                    ({}, "FROZEN_CASES_MISMATCH")]:
                with self.assertRaisesRegex(ValueError,reason):
                    check(dict(scope, **changes))

    def test_turn_ledger_rejects_replays(self):
        row = dict(tools_executed=["check","check"],tool_success=[True,False],receipts=["r1","r2","r3"])
        ledger = diag.evidence_index.tool_ledger([row])
        self.assertEqual(ledger["tools"]["check"],dict(requested=2,successful=1))
        with self.assertRaises(ValueError):
            diag.evidence_index.tool_ledger([row,row])

    def test_still_preview_is_not_publishable_video(self):
        with tempfile.TemporaryDirectory() as directory:
            video = Path(directory) / "still.mp4"
            frame = np.full((1920, 1080, 3), 40, dtype=np.uint8)
            cv2.putText(frame, "ARENA", (150, 900), cv2.FONT_HERSHEY_SIMPLEX, 6, (240, 240, 240), 6)
            writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*"mp4v"), 30, (1080, 1920))
            self.assertTrue(writer.isOpened())
            for _ in range(60):
                writer.write(frame)
            writer.release()
            motion, final = executor.quality_gates.evaluate_technical_and_motion_gates(video)
            self.assertFalse(motion["passed"])
            self.assertFalse(final["passed"])
            self.assertTrue(executor.measure_still_preview(video, frame)["passed"])
            self.assertFalse(executor.measure_still_preview(video, 255-frame)["passed"])
            self.assertFalse(executor.measure_still_preview(None, frame)["passed"])

    def test_protocol_is_registered_and_matched(self):
        calls = []
        spec = {"tool_name": "existing_gate", "checks": [{"rule": "non_empty", "field": "body_ar"}]}
        valid_spec = executor.validate_employee_validator_spec(spec)
        def api(action, payload):
            calls.append((action, payload))
            if action == "arena_diagnostic_inputs":
                return {"ok": True, "skills": [{"id": i, "title_ar": str(i), "supporting_evidence_ids_json": '["source"]'} for i in range(2)],
                        "evidence": [{"id":"source","source_type":"arena_real_artifact_ab_experiment"}]}
            if action == "arena_list_persistent_tools":
                return {"ok": True, "tools": [{
                    "tool_kind": "declarative_validator",
                    "tool_name": "existing_gate",
                    "purpose_ar": "test",
                    "sha256": valid_spec["sha256"],
                    "spec": spec,
                }]}
            if action == "arena_cycle_record_audit":
                return {"ok": True, "audit_id": "test"}
            if action == "arena_autonomous_adapt":
                return {"ok": True, "adapted_strategy_ar": "test"}
            return {"ok": True, "provider": "test", "model":"test", "provider_receipt":str(len(calls)),
                    "output_text":"{}", "retrieved_experience_ids":["test"] if payload["condition"] in diag.SYN[2:] else []}
        with tempfile.TemporaryDirectory() as directory, patch.object(diag, "ARTIFACT_DIR", Path(directory)), \
             patch.object(diag, "BRIDGE_KEY", "test"), patch.object(diag, "_api", api), \
             patch.object(diag, "_tg_notify"), patch.object(diag.artifact_delivery, "write_manifest_and_gallery", return_value={"artifact_count":0}), \
             patch.object(diag.artifact_delivery, "deliver_artifacts_to_founder_telegram", return_value={"sent":0}), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(diag.main(), 0)
        audit_idx = next(i for i, (a, p) in enumerate(calls) if a == "arena_cycle_record_audit" and p.get("audit_action") == "ARENA_CAUSAL_PREREGISTRATION")
        first_trial_idx = next(i for i, (a, _) in enumerate(calls) if a == "arena_causal_condition_trial")
        self.assertLess(audit_idx, first_trial_idx)
        trials = [p for action, p in calls if action == "arena_causal_condition_trial"]
        self.assertEqual(len(trials), 33)
        self.assertTrue(all(p["allow_tool_request"] and p["max_output_tokens"] == 2048 for p in trials))
        # Pre-existing persisted reusable tools must be equally available across ALL matched arms (A..D, F0..F4).
        self.assertTrue(all([t["sha256"] for t in (p.get("reusable_tools") or [])] == [valid_spec["sha256"]] for p in trials[2:]))
        self.assertTrue(all(p["query_ar"] == p["prompt_ar"] for p in trials))
        self.assertFalse({p["prompt_ar"] for p in trials[:2]} & {p["prompt_ar"] for p in trials[2:]})
        self.assertEqual({p["condition"] for p in trials[2:]}, set(diag.SYN + diag.FRA))
        final_report = calls[-1][1]["detail"]
        self.assertEqual(final_report["phase2_causal_synapse"][diag.SYN[0]]["passed"], 0)
        cc = final_report["causal_contrasts"]
        self.assertTrue(cc["matched_tool_access"])
        for key in (
            "phase2_tools_only_pass_rate_pct",
            "phase2_tools_plus_synapse_vs_tools_only_pp",
            "phase2_tools_plus_adapt_vs_tools_only_pp",
            "phase2_tools_plus_adapt_vs_tools_synapse_pp",
            "phase4_strongest_single_skill_pass_rate_pct",
            "phase4_fractal_composed_vs_strongest_single_pp",
            "phase4_fractal_adapted_vs_strongest_single_pp",
            "phase4_incremental_value_beyond_strongest_single",
        ):
            self.assertIn(key, cc)
        for action, payload in calls:
            if action == "arena_autonomous_adapt":
                self.assertNotIn("condition", payload["prior_failures"][0])

    def test_persistent_employee_validator_tool_registration_reload_and_execution(self):
        stored_tools = []
        def api(action, payload):
            if action == "arena_cycle_record_audit" and payload.get("audit_action") == "ARENA_PERSISTENT_TOOL_REGISTERED":
                stored_tools.append(payload["detail"])
                return {"ok": True, "audit_id": "OMG-AUD-TOOL-1"}
            if action == "arena_list_persistent_tools":
                return {"ok": True, "tools": stored_tools}
            return {"ok": True}

        adapt_out = {
            "ok": True,
            "receipt": {"response_id": "rcpt-1", "cost_usd": 0},
            "reusable_tool": {
                "tool_kind": "declarative_validator",
                "tool_name": "tamanina_contrast_and_ref_check",
                "purpose_ar": "فحص تباين الألوان والمرجع القرآني قبل الرندر",
                "checks": [
                    {"rule": "wcag_contrast_min", "fg_hex": "#FFFFFF", "bg_field": "bg_hex", "min_ratio": 7.0},
                    {"rule": "wcag_contrast_min", "fg_field": "accent_hex", "bg_field": "bg_hex", "min_ratio": 5.5},
                    {"rule": "int_range", "field": "surah", "min": 1, "max": 114},
                ],
            },
        }
        with tempfile.TemporaryDirectory() as directory, patch.object(diag, "_api", api):
            store = Path(directory) / "reloaded"
            reg = diag._register_and_reload_persistent_tool(adapt_out, batch_id="B1", employee_id="AGT-11", tool_store=store)
            with patch.object(diag, "_api", return_value={"ok":True,"audit_id":"local","tools":[]}):
                unverified = diag._register_and_reload_persistent_tool(adapt_out,batch_id="B2", employee_id="AGT-11",tool_store=store)
                self.assertFalse(unverified["registered"])
            self.assertTrue(reg["registered"])
            self.assertEqual(len(reg["reloaded_tools"]), 1)
            sha = reg["sha256"]
            good = executor.tool_run_employee_validator_tool({
                "sha256": sha,
                "candidate_spec": {"bg_hex": "#0D131A", "accent_hex": "#F5D061", "surah": 13},
            }, store)
            self.assertTrue(good["ok"] and good["all_checks_passed"], good)
            bad = executor.tool_run_employee_validator_tool({
                "sha256": sha,
                "candidate_spec": {"bg_hex": "#EEEEEE", "accent_hex": "#CCCCCC", "surah": 999},
            }, store)
            self.assertTrue(bad["ok"] and not bad["all_checks_passed"], bad)
            self.assertEqual(len(bad["failures"]), 3)

    def test_projection_preserves_failures_and_does_not_count_cache_as_execution(self):
        index = diag.evidence_index
        day = dict(day=2, contributions=[dict(task_id="t", employee="AGT-10", calls=[{"response_id":"secret"}],
                   evidence_ids=["ab"], tool=dict(name="run_employee_validator_tool", ok=True,
                   observation_hash="hash", cache_hit=True))],
                   synapse_distilled=[dict(author="AGT-10", experience_id="exp-1")],
                   scores={"baseline":{"passed":False}})
        graph = index.project("week", days=[day, day])
        self.assertEqual(len(graph["candidate_links"]), 22)
        self.assertEqual(len(graph["nodes"]), 4)
        links = graph["candidate_links"]
        self.assertEqual(links["participation"], links["scientist"])
        self.assertEqual(links["tool_evolution"], [])
        self.assertEqual(len(links["synapse"]), 1)
        self.assertIsNone(graph["independent_sample_count"])
        self.assertIsNone(graph["measured_inference_savings_pct"])
        self.assertNotIn("secret", json.dumps(graph))
        self.assertFalse(graph["nodes"][links["creative_evolution"][0]]["passed"])
        day["contributions"][0]["tool"]["cache_hit"] = False
        self.assertTrue(index.project("week", days=[day])["candidate_links"]["tool_evolution"])

    def test_restored_share_requires_complete_nonoverlapping_receipts(self):
        row = dict(condition="F0", case_sha256="c", ok=True, reason="PASSED_ALL_OBJECTIVE_GATES",
                   receipts=["a"], llm_calls=1, routes=[["p", "m"]], restored_from="saved")
        other = dict(row, condition="F1", restored_from=None, receipts=["b"])
        def share(*trials):
            return diag.evidence_index.project("b", trials=trials, plan=[dict(missing=[("F1",0)])])[
                "diagnostic_restored_call_share_pct"]
        self.assertIsNone(share(row))
        self.assertEqual(share(row, other), 50)
        self.assertIsNone(share(row, dict(other, receipts=["a"])))
        self.assertIsNone(share(row, dict(other, routes=[["p","different"]])))

    def test_gap_plan_keeps_frozen_sample_and_only_skips_verified_cells(self):
        blocks = [("synapse", diag.SYN, diag.PHASE2_UNSEEN_CASES),
                  ("fractal", diag.FRA, diag.PHASE4_FRACTAL_UNSEEN_CASES)]
        plan = diag.evidence_index.missing_blocks(blocks, {}, 3)
        self.assertEqual(plan[0]["block"], "fractal")
        self.assertEqual(sum(len(b["missing"]) for b in plan), 31)
        restored = {(a,i):{} for a in diag.SYN for i in range(4) if i != 2}
        plan = diag.evidence_index.missing_blocks(blocks, restored, 3)
        self.assertEqual(plan[0]["block"], "synapse")
        self.assertEqual(plan[0]["calls_ceiling"], 12)
        self.assertEqual(len(plan[1]["missing"]), 15)

    def test_fractal_resume_negative_and_isolation(self):
        case = diag.PHASE4_FRACTAL_UNSEEN_CASES[0]
        protocol = dict(batch_id="b", release="r", cohort_model="sandbase_deepseek_free",
            rubric={}, conditions=list(diag.SYN+diag.FRA), calls_per_case_max=3, tokens_per_call_max=2048,
            matched_tool_access_across_all_conditions=True, direct_hash="d",
            cases={case["id"]:diag._sha256(case["prompt_ar"])})
        row = dict(ok=True, passed=False, reason="MISSING_HEADLINE_AR", artifact_sha256=None,
                   condition=diag.FRA[0], case_id=case["id"], case_index=0,
                   case_sha256=protocol["cases"][case["id"]], llm_calls=1,
                   receipts=["receipt"], tool_success=[], output_sha256="a"*64,
                   routes=[["sandbase_deepseek_free","deepseek/deepseek-v4.1-flash:free"]])
        arms = {diag.FRA[0]:dict(case_details=[row])}
        saved = dict(registration=dict(protocol=protocol, hash=diag._sha256(protocol)),
                     report=dict(batch_id="b", preregistration_hash=diag._sha256(protocol),
                                 phase4_fractal_composition=arms))
        restored = diag.restore_trials(saved, protocol, "audit")
        with patch.object(diag, "_api", side_effect=AssertionError("unexpected inference")):
            runs = diag._run_condition_on_cases(condition=diag.FRA[0], cases=[case], batch_id="b", restored=restored)
            self.assertFalse(diag._blind_score_all(runs, {})[diag.FRA[0],0]["passed"])
        with self.assertRaisesRegex(RuntimeError, "INCOMPATIBLE"):
            diag.restore_trials(saved, dict(protocol, release="changed"), "audit")
        arms[diag.FRA[1]] = dict(case_details=[dict(row, condition=diag.FRA[1])])
        with self.assertRaisesRegex(RuntimeError, "UNVERIFIED"):
            diag.restore_trials(saved, protocol, "audit")

    def test_procedural_skill_formatting_detects_bare_title(self):
        bare_txt, bare_ok = diag._format_procedural_skill({
            "title_ar": "عنوان مهارة فقط",
            "applicable_conditions_json": "[\"shorts\"]",
            "known_limitations_json": "[\"limit\"]",
            "successful_outcomes_json": "[]",
        })
        self.assertFalse(bare_ok)
        self.assertIn("عنوان مهارة فقط", bare_txt)
        proc_txt, proc_ok = diag._format_procedural_skill({
            "title_ar": "مهارة إجرائية",
            "applicable_conditions_json": "[\"shorts\"]",
            "known_limitations_json": "[\"limit\"]",
            "successful_outcomes_json": "[\"1. تحقق من الآية عبر الأداة ثم 2. قِس التباين\"]",
        })
        self.assertTrue(proc_ok)
        self.assertIn("الإجراء التطبيقي", proc_txt)

    def test_validator_rejects_vacuous_wcag_and_evaluator_reports_spec_code(self):
        bad = executor.validate_employee_validator_spec({
            "tool_name": "broken_contrast",
            "checks": [{"rule": "wcag_contrast_min", "fg_hex": "", "fg_field": "", "bg_hex": "", "bg_field": "bg_hex", "min_ratio": 7.0}],
        })
        self.assertFalse(bad["ok"])
        with tempfile.TemporaryDirectory() as tmp:
            sc = diag.evaluator._score_blind_output(
                output_text=json.dumps({
                    "headline_ar": "عنوان عربي للاختبار",
                    "body_ar": "محتوى عربي تجريبي للاختبار",
                    "citation_ar": "معلومة عامة",
                    "graphic_style": "nonexistent_style_xyz",
                }),
                rubric={"require_headline_ar": True, "require_body_ar": True, "require_citation_ar": True},
                artifact_dir=Path(tmp),
                blind_id="a" * 64,
            )
            self.assertFalse(sc["passed"])
            self.assertEqual(sc["reason"], "INVALID_SPEC:INVALID_GRAPHIC_STYLE")

    def test_confirmatory_suite_disjoint_latin_and_mcnemar(self):
        import arena_confirmatory_suite as conf
        cases = conf.build_disjoint_cases("T", conf.HOLDOUT_THEMES_32)
        self.assertEqual(len(cases), 32)
        conf.verify_disjoint_from_historical(cases)
        # Balanced 8x4 Latin square: each arm 0..3 appears exactly twice in every column
        for col in zip(*conf.LATIN_8X4):
            self.assertEqual(sorted(col), [0, 0, 1, 1, 2, 2, 3, 3])
        self.assertEqual(conf.exact_mcnemar_two_sided_p(8, 0), 0.007812)
        self.assertEqual(conf.exact_mcnemar_two_sided_p(6, 0), 0.03125)
        self.assertEqual(conf.exact_mcnemar_two_sided_p(4, 0), 0.125)
        rows = [
            {"case_index": i, "arm": "A", "score": {"passed": False}} for i in range(8)
        ] + [
            {"case_index": i, "arm": "B", "score": {"passed": True}} for i in range(8)
        ]
        c = conf.paired_contrast(rows, "B", "A")
        self.assertEqual(c["delta_pp"], 100.0)
        self.assertTrue(c["statistically_significant_0_05"])
        self.assertTrue(conf.is_quota_pause_error("ARENA_RESERVED_FOR_PRODUCTION"))
        self.assertFalse(conf.is_quota_pause_error("CONF_ROUTE_DRIFT"))

    def test_persistent_root_executes_hydrated_tool_from_custom_store(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = Path(tmp) / "custom_tool_store"
            saved = executor.persist_employee_validator_tool({
                "tool_name": "headline_non_empty_gate",
                "purpose_ar": "تحقق من عدم فراغ العنوان",
                "checks": [{"rule": "non_empty", "field": "headline_ar"}],
            }, store)
            self.assertTrue(saved["ok"])
            obs = diag._execute_local_arena_tool(
                {"tool": "run_employee_validator_tool", "args": {"sha256": saved["sha256"], "candidate_spec": {"headline_ar": "عنوان"}}},
                Path(tmp) / "other_work_dir",
                persistent_root=store,
            )
            self.assertTrue(obs["ok"])
            self.assertEqual(obs["sha256"], saved["sha256"])

    def test_failure_before_registration_never_calls_model(self):
        with patch.object(diag, "BRIDGE_KEY", "test"), patch.object(diag, "_api", return_value={"ok":False}) as api:
            with self.assertRaises(RuntimeError):
                diag.main()
            self.assertEqual(api.call_count,1)


if __name__ == "__main__":
    unittest.main()
