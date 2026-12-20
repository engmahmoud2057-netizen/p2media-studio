import contextlib
import io
import json
import time
import unittest
from unittest.mock import patch
from studio import hydrogen_patient_client as client


class CouncilRetrySafetyTest(unittest.TestCase):
    def test_stale_release_yields_without_studio_release(self):
        import tempfile
        sha="a"*40
        with tempfile.NamedTemporaryFile() as output, patch.dict(client.os.environ, {"GITHUB_SHA":sha,"GITHUB_OUTPUT":output.name}), patch.object(client.urllib.request,"build_opener") as opener:
            opener.return_value.open.side_effect=client.urllib.error.HTTPError("https://example.invalid",409,"stale",{},io.BytesIO(b'{"status":"WORKDAY_EXACT_STAGE_RELEASE_REQUIRED"}'))
            self.assertEqual(client._run_public_workday("https://p2media-studio.pages.dev","fixture","WD-aaaaaaaa-42",sha),0)
            self.assertEqual(output.read(),b"deferred=true\n")
            self.assertEqual(opener.return_value.open.call_count,1)

    def test_workday_uses_job_deadline_without_replaying_unconfirmed_stage_or_delivery(self):
        sha = "a" * 40
        run = "WD-aaaaaaaa-42"
        council = {"ok": True, "status": "JOB_ASSIGNED", "workday_id": run}
        worker = {"ok": True, "status": "LIVE_WORKDAY_TASK_COMPLETED", "workday_id": run,
                  "artifact": {"employee_id": "AGT-13", "text_ar": "draft", "receipt": {"response_id": "receipt"}}}
        for outcomes, delivery, expected, requests, sent in (
            ([council, worker], True, 0, 2, 1),
            ([council, dict(council, status="STUDIO_HANDOFF_RECORDED", studio_handoff={"task_id":"audio","state":"WAITING_FOR_STUDIO"})], True, 0, 2, 1),
            ([council, dict(worker, status="JOB_ASSIGNED", additional_tasks=2, job={"review": True}),
              dict(worker, status="JOB_ASSIGNED"), worker], True, 0, 4, 1),
            ([council, dict(worker, status="JOB_ASSIGNED", additional_tasks=1, job={"review": True}), worker], True, 0, 3, 1),
            ([council, dict(worker, status="JOB_ASSIGNED", additional_tasks=1)], True, 1, 2, 0),
            ([dict(council, task_count=2), dict(council, failed_task="one"), worker], True, 1, 3, 1),
            ([dict(council, task_count=2), dict(council, blocked_task="dependent"), worker], True, 1, 3, 1),
            ([council, dict(council, status="PARTIAL", failed_optional_task="optional")], True, 1, 2, 1),
            ([council, worker], False, 2, 2, 1),
            ([{"status": "unknown"}], False, 1, 1, 0),
        ):
            with self.subTest(expected=expected), patch.dict(client.os.environ, {"GITHUB_SHA": sha}, clear=True), \
                    patch.object(client.urllib.request, "build_opener") as opener, \
                    patch.object(client, "_send_telegram", return_value=delivery) as notify:
                transport = opener.return_value.open
                transport.return_value.__enter__.return_value.read.side_effect = [
                    json.dumps(item).encode() for item in outcomes]
                self.assertEqual(client._run_public_workday(
                    "https://p2media-studio.pages.dev", "fixture", run, sha), expected)
                self.assertEqual(transport.call_count, requests)
                self.assertTrue(all(call.kwargs == {"timeout": None} for call in transport.call_args_list))
                self.assertEqual(notify.call_count, sent)

    def test_workday_bounded_retry_and_durable_outbox_skip_duplicate_send(self):
        sha = "b" * 40
        run = "WD-bbbbbbbb-42"
        council = {"ok": True, "status": "JOB_ASSIGNED", "workday_id": run, "task_count": 1}
        retried = {"ok": True, "status": "JOB_ASSIGNED", "workday_id": run, "retried_task": "OMG-TSK-17", "retry_attempt": 1, "failure_subreason": "INVALID_REVIEW_JSON"}
        worker_with_outbox = {
            "ok": True,
            "status": "LIVE_WORKDAY_TASK_COMPLETED",
            "workday_id": run,
            "artifact": {"employee_id": "AGT-05", "text_ar": "مخرج مصحح", "receipt": {"response_id": "rcpt-retry-ok"}},
            "report_delivery": {"ok": True, "delivered": True, "status": "SENT", "outbox_id": "OMG-NOTIF-1", "telegram_message_id": 7711, "deduplicated": False},
        }
        with patch.dict(client.os.environ, {"GITHUB_SHA": sha}, clear=True), \
                patch.object(client.urllib.request, "build_opener") as opener, \
                patch.object(client, "_send_telegram") as notify:
            transport = opener.return_value.open
            transport.return_value.__enter__.return_value.read.side_effect = [
                json.dumps(item).encode() for item in (council, retried, worker_with_outbox)
            ]
            rc = client._run_public_workday("https://p2media-studio.pages.dev", "fixture", run, sha)
            self.assertEqual(rc, 0)
            self.assertEqual(transport.call_count, 3)
            notify.assert_not_called()

    def test_hosted_trend_persists_before_sending_and_distinguishes_status_from_real_analysis(self):
        sha="f"*40
        for analysis,expected in [(True,0),(False,2)]:
            with self.subTest(verified=analysis), patch.dict(client.os.environ,{"GITHUB_SHA":sha},clear=True), \
                    patch.object(client.urllib.request,"build_opener") as opener:
                transport=opener.return_value.open
                transport.return_value.__enter__.return_value.read.side_effect=[
                    b'{"ok":true,"status":"TREND_RESULT_SAVED"}',
                    json.dumps({"ok":True,"status":"TREND_DELIVERED","analysis_verified":analysis}).encode()]
                self.assertEqual(client._run_hosted_trend("https://p2media-studio.pages.dev","fixture","42",sha),expected)
                self.assertEqual([json.loads(c.args[0].data)["stage"] for c in transport.call_args_list],["reason","deliver"])
                self.assertTrue(all(c.kwargs=={"timeout":None} for c in transport.call_args_list))
        with patch.dict(client.os.environ,{"GITHUB_SHA":sha},clear=True), \
                patch.object(client.urllib.request,"build_opener") as opener:
            transport=opener.return_value.open
            transport.side_effect=TimeoutError
            self.assertEqual(client._run_hosted_trend("https://p2media-studio.pages.dev","fixture","42",sha),1)
            transport.assert_called_once()

    def test_ambiguous_response_does_not_retry_or_fallback(self):
        with patch.object(client, "_post_json", return_value=(599, {"retryable": True})) as post:
            status, data, used = client.call_patient_hydrogen(
                "https://fixture.invalid", {}, "fixture", label="Council",
                deadline_ts=time.time() + 60, allow_fallback=True)
            self.assertEqual(status, 599)
            self.assertEqual(data["status"], "RECONCILIATION_REQUIRED")
            self.assertFalse(used)
            post.assert_called_once()

    def test_public_schedule_saves_held_meeting_without_autoqueue_or_repeat_delivery(self):
        env = {
            "CREATOR_OS_BASE_URL": "https://fixture.invalid", "STUDIO_BRIDGE_KEY": "offline",
            "CHANNEL_ID": "tamanina_space", "COUNCIL_STRICT_HYDROGEN": "false",
        }
        response = (201, {"status": "HOLD_FOR_PRODUCTION_RELEASE", "id": "MTG", "model_used": "model",
                          "decision": {"production_plan_approved": False, "independent_employee_deliberation_verified": False,
                                       "provenance": {"response_id": "receipt-abc", "cost_usd": 0}}})
        with patch.dict(client.os.environ, env, clear=True), \
                patch.object(client, "_post_json", return_value=response) as post, \
                patch.object(client, "_send_telegram") as notify:
            self.assertEqual(client.main(), 0)
            post.assert_called_once()
            self.assertEqual(post.call_args.args[0], "https://fixture.invalid/api/meeting")
            self.assertFalse(post.call_args.args[1]["strict_hydrogen"])
            self.assertIn("receipt-abc", notify.call_args.args[0])
            self.assertIn("$0.00", notify.call_args.args[0])
        for result, expected in [
            ((409, {"status": "COUNCIL_ALREADY_SAVED", "held_for_production_release": True, "meeting_id": "MTG"}), 0),
            ((201, {"status": "HOLD_FOR_PRODUCTION_RELEASE", "id": "MTG", "model_used": "model"}), 1),
            ((599, {}), 1),
        ]:
            with patch.dict(client.os.environ, env, clear=True), \
                    patch.object(client, "_post_json", return_value=result) as post, \
                    patch.object(client, "_send_telegram") as notify:
                self.assertEqual(client.main(), expected)
                post.assert_called_once()
                notify.assert_not_called()

    def test_morning_failure_alert_is_private_sanitized_and_not_repeated_after_outbox(self):
        env = {"CREATOR_OS_BASE_URL": "https://fixture.invalid", "STUDIO_BRIDGE_KEY": "offline",
               "CHANNEL_ID": "tamanina_space", "COUNCIL_STRICT_HYDROGEN": "false", "SLOT": "10:15_morning_briefing"}
        for status, body, sends in [(599, {"detail": "secret"}, 1),
                                    (503, {"status": "SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED", "alert_status": "SENT"}, 0),
                                    (503, {"status": "secret value"}, 1)]:
            with patch.dict(client.os.environ, env, clear=True), \
                    patch.object(client, "_post_json", return_value=(status, body)) as post, \
                    patch.object(client, "_send_telegram", return_value=True) as notify:
                self.assertEqual(client.main(), 1)
                post.assert_called_once()
                self.assertEqual(notify.call_count, sends)
                if sends:
                    self.assertTrue(notify.call_args.kwargs["verify_private"])
                    self.assertNotIn("secret", notify.call_args.args[0])

    def test_missing_public_council_config_fails_without_any_send(self):
        for missing in ("CREATOR_OS_BASE_URL", "STUDIO_BRIDGE_KEY"):
            env = {"COUNCIL_STRICT_HYDROGEN": "false", "CREATOR_OS_BASE_URL": "https://fixture.invalid",
                   "STUDIO_BRIDGE_KEY": "fixture"}
            del env[missing]
            with self.subTest(missing=missing), patch.dict(client.os.environ, env, clear=True), \
                    patch.object(client, "_post_json") as api, patch.object(client, "_send_telegram") as notify, \
                    contextlib.redirect_stdout(io.StringIO()) as logs:
                self.assertEqual(client.main(), 1)
                self.assertIn("[COUNCIL CONFIGURATION MISSING] " + missing, logs.getvalue())
                api.assert_not_called()
                notify.assert_not_called()

    def test_public_held_council_requires_exact_telegram_acceptance_no_retries(self):
        env = {"CREATOR_OS_BASE_URL": "https://fixture.invalid", "STUDIO_BRIDGE_KEY": "offline",
               "CHANNEL_ID": "tamanina_space", "COUNCIL_STRICT_HYDROGEN": "false",
               "CREATOR_TELEGRAM_CHAT_ID": "12345", "CREATOR_TELEGRAM_BOT_TOKEN": "bot-fixture-secret"}
        held = (201, {"status": "HOLD_FOR_PRODUCTION_RELEASE", "id": "MTG", "model_used": "model",
                      "decision": {"production_plan_approved": False, "independent_employee_deliberation_verified": False,
                                   "provenance": {"response_id": "new-receipt", "cost_usd": 0}}})
        correct = {"ok": True, "result": {"message_id": 42, "chat": {"id": 12345, "type": "private"}}}
        cases = [
            (200, correct, 0),
            (201, correct, 1),
            (200, {"ok": False, "result": correct["result"]}, 1),
            (200, {"ok": True, "result": {"message_id": 42, "chat": {"id": 12346, "type": "private"}}}, 1),
            (200, {"ok": True, "result": {"message_id": 42, "chat": {"id": 12345, "type": "group"}}}, 1),
            (200, {"ok": True, "result": {"message_id": 0, "chat": {"id": 12345, "type": "private"}}}, 1),
            (200, {"ok": True, "result": {"message_id": True, "chat": {"id": 12345, "type": "private"}}}, 1),
            (200, None, 1),
        ]
        for http, result, outcome in cases:
            with self.subTest(http=http, result=result), patch.dict(client.os.environ, env, clear=True), \
                    patch.object(client, "_post_json", return_value=held) as api, \
                    patch.object(client.urllib.request, "build_opener") as opener, \
                    contextlib.redirect_stdout(io.StringIO()) as logs:
                transport = opener.return_value.open
                response = transport.return_value.__enter__.return_value
                response.status = http
                response.read.return_value = json.dumps(result).encode() if result else b"not JSON"
                self.assertEqual(client.main(), outcome)
                api.assert_called_once()
                transport.assert_called_once()
                request = transport.call_args.args[0]
                self.assertEqual(request.get_method(), "POST")
                self.assertEqual(json.loads(request.data)["chat_id"], "12345")
                self.assertIn("COUNCIL SAVED; PRIVATE TELEGRAM DELIVERY VERIFIED" if outcome == 0
                              else "COUNCIL SAVED; TELEGRAM UNCONFIRMED", logs.getvalue())
                self.assertNotIn("bot-fixture-secret", logs.getvalue())
        with patch.dict(client.os.environ, {**env, "CREATOR_TELEGRAM_CHAT_ID": "-100123"}, clear=True), \
                patch.object(client, "_post_json", return_value=held) as api, \
                patch.object(client.urllib.request, "build_opener") as opener:
            self.assertEqual(client.main(), 1)
            api.assert_called_once()
            opener.assert_not_called()

    def test_one_time_recovery_passes_exact_workflow_input_and_never_retries(self):
        receipt = "11112222-3333-4444-8888-999999999999"
        env = {
            "CREATOR_OS_BASE_URL": "https://fixture.invalid", "STUDIO_BRIDGE_KEY": "offline",
            "CHANNEL_ID": "tamanina_space", "SLOT": "10:15_morning_briefing",
            "COUNCIL_STRICT_HYDROGEN": "false", "COUNCIL_RECOVERY_RECEIPT_ID": receipt,
        }
        for response in [(599, {}), (409, {"status": "COUNCIL_RECOVERY_ALREADY_CLAIMED"})]:
            with patch.dict(client.os.environ, env, clear=True), \
                    patch.object(client, "_post_json", return_value=response) as post, \
                    patch.object(client, "_send_telegram") as notify:
                self.assertEqual(client.main(), 1)
                post.assert_called_once()
                self.assertEqual(post.call_args.args[1]["recovery_receipt_id"], receipt)
                self.assertIsNone(post.call_args.kwargs["timeout"])
                self.assertFalse(post.call_args.args[1]["strict_hydrogen"])
                self.assertFalse(post.call_args.args[1]["notify_telegram"])
                notify.assert_not_called()
        with patch.dict(client.os.environ, {**env, "COUNCIL_STRICT_HYDROGEN": "true"}, clear=True), \
                patch.object(client, "_post_json") as post:
            self.assertEqual(client.main(), 1)
            post.assert_not_called()

    def test_skip_is_not_counted_as_a_saved_meeting(self):
        with patch.object(client, "_post_json", return_value=(200, {"skipped": True})) as post:
            status, _, _ = client.call_patient_hydrogen(
                "https://fixture.invalid", {}, "fixture", label="Council", deadline_ts=time.time() + 60)
            self.assertEqual(status, 409)
            post.assert_called_once()

    def test_real_runner_exits_after_unavailable_hydrogen_without_queuing_shorts(self):
        env = {
            "CREATOR_OS_BASE_URL": "https://fixture.invalid",
            "STUDIO_BRIDGE_KEY": "offline-fixture",
            "CHANNEL_ID": "tamanina_space",
            "HYDROGEN_MAX_WAIT_MINUTES": "1",
            "HYDROGEN_RETRY_INTERVAL_SEC": "75",
            "HYDROGEN_MAX_CONTINUATIONS": "0",
            "HYDROGEN_ALLOW_FALLBACK": "false",
        }
        response = (503, {"ok": False, "status": "HYDROGEN_BUSY_RETRY"})
        with patch.dict(client.os.environ, env, clear=True), \
                patch.object(client, "_post_json", return_value=response) as post, \
                patch.object(client, "_send_telegram") as notify:
            self.assertEqual(client.main(), 1)
            post.assert_called_once()
            self.assertEqual(post.call_args.args[0], "https://fixture.invalid/api/meeting")
            self.assertTrue(post.call_args.args[1]["strict_hydrogen"])
            notify.assert_called_once()
            self.assertNotIn("طوال اليوم", notify.call_args.args[0])

    def test_guarded_dual_block_does_not_downgrade_or_repeat(self):
        response = (503, {"ok": False, "status": "COUNCIL_QUALIFIED_ROUTE_UNAVAILABLE"})
        with patch.object(client, "_post_json", return_value=response) as post:
            actual = client.call_patient_hydrogen(
                "https://fixture.invalid/api/meeting", {}, "fixture", label="Council",
                deadline_ts=time.time() + 60, allow_fallback=True)
            self.assertEqual(actual, (*response, False))
            post.assert_called_once()

    def test_council_governance_block_does_not_retry_or_fallback(self):
        response = (409, {"ok": False, "status": "COUNCIL_PROVIDER_GOVERNANCE_UNVERIFIED", "retryable": False})
        with patch.object(client, "_post_json", return_value=response) as post:
            actual = client.call_patient_hydrogen(
                "https://fixture.invalid", {}, "fixture", label="Council",
                deadline_ts=time.time() + 600, allow_fallback=True)
            self.assertEqual(actual, (*response, False))
            post.assert_called_once()

    def test_gateway_error_cannot_retry_a_side_effecting_post(self):
        with patch.object(client, "_post_json", return_value=(524, {})) as post:
            status, data, _ = client.call_patient_hydrogen(
                "https://fixture.invalid/api/meeting", {}, "fixture", label="Council",
                deadline_ts=time.time() + 600, allow_fallback=True)
            self.assertEqual((status, data["status"]), (599, "RECONCILIATION_REQUIRED"))
            post.assert_called_once()

    def test_retry_after_cannot_run_past_deadline(self):
        response = (503, {"ok": False, "status": "HYDROGEN_BUSY_RETRY", "retry_after": "180"})
        with patch.object(client, "_post_json", return_value=response) as post:
            _, data, _ = client.call_patient_hydrogen(
                "https://fixture.invalid/api/meeting", {}, "fixture", label="Council",
                deadline_ts=time.time() + 120)
            self.assertEqual(data["status"], "HYDROGEN_CONTINUE_NEXT_WINDOW")
            post.assert_called_once()
