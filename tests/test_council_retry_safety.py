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

    def test_skip_is_not_counted_as_a_saved_meeting(self):
        with patch.object(client, "_post_json", return_value=(200, {"skipped": True})) as post:
            status, _, _ = client.call_patient_hydrogen(
                "https://fixture.invalid", {}, "fixture", label="Council", deadline_ts=time.time() + 60)
            self.assertEqual(status, 409)
            post.assert_called_once()
