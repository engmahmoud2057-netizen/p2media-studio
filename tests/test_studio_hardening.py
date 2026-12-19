import io
import unittest
from urllib.error import HTTPError
from unittest.mock import patch
from studio.studio_atomic_claim import StudioClaim, youtube_failure_code


class StudioUploadFailureTests(unittest.TestCase):
    def test_definitive_provider_failure_reports_only_safe_class(self):
        for status, reason, expected in (
            (403, 'insufficientPermissions', 'YT_AUTH_ERROR'),
            (403, 'quotaExceeded', 'YT_QUOTA_EXCEEDED'),
            (401, 'expired', 'YT_AUTH_ERROR'),
            (400, 'invalid_grant', 'YT_AUTH_ERROR'),
            (429, 'limit', 'YT_QUOTA_EXCEEDED'),
            (400, 'invalidMetadata', 'YT_PUBLISH_BLOCKED'),
        ):
            with self.subTest(reason=reason), patch.object(StudioClaim, '_post') as send:
                err = HTTPError('test', status, 'error', {}, io.BytesIO(reason.encode()))
                StudioClaim.__new__(StudioClaim).report_youtube_error(youtube_failure_code(err))
                send.assert_called_once_with('studio_youtube_error', code=expected)

    def test_uncertain_timeout_never_classified_as_success(self):
        self.assertEqual(youtube_failure_code(TimeoutError()), 'YT_PUBLISH_BLOCKED')
