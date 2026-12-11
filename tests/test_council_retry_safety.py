import contextlib
import io
import json
import time
import unittest
from unittest.mock import patch
from studio import hydrogen_patient_client as client


class CouncilRetrySafetyTest(unittest.TestCase):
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
