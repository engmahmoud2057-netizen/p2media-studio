import contextlib
import importlib
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

# Import the real runner without requiring any media dependencies.
animate = types.ModuleType('animate_zozo_scene')
animate.QuotaExhaustedPauseError = type('QuotaExhaustedPauseError', (Exception,), {})
animate.SceneGenerationRequiredError = type('SceneGenerationRequiredError', (Exception,), {})
animate.render_animated_zozo_scene = lambda *args, **kwargs: None
quality = types.ModuleType('quality_gates')
quality.run_all_six_hard_gates = lambda *args, **kwargs: None
pil = types.ModuleType('PIL')
pil.Image = types.SimpleNamespace()
pil.ImageDraw = types.SimpleNamespace()
with patch.dict(sys.modules, {'animate_zozo_scene': animate, 'quality_gates': quality, 'PIL': pil}):
    renderer = importlib.import_module('studio.render_episode')

ENV = {
    'CREATOR_OS_BASE_URL': 'https://p2media-studio.pages.dev', 'STUDIO_BRIDGE_KEY': 'not-a-real-secret',
    'GITHUB_RUN_ID': '71', 'GITHUB_RUN_ATTEMPT': '2', 'GITHUB_SHA': 'a' * 40,
    'P2MEDIA_STUDIO_RUNTIME': 'production', 'CREATOR_CHANNEL_ID': 'tamanina_space', 'EPISODE_ID': 'EP-claimed',
    'PUBLISH_YOUTUBE': 'true',
}
EP_SCRIPT = {'scenes': [{'scene_role': 'closing', 'voiceover': 'خاتمة قصيرة. اللهم صلِّ وسلِّم على نبينا محمد.'}]}
EP = {'id': 'EP-claimed', 'channel_id': 'tamanina_space', 'title_ar': 'عنوان تجريبي', 'format': 'short',
      'script': EP_SCRIPT, 'script_json': json.dumps(EP_SCRIPT, ensure_ascii=False)}
PROOF = {'claim_id': 'claim-opaque-01', 'run_id': '71', 'run_attempt': 2, 'deployment_id': None,
         'deploy_sha': 'a' * 40, 'kill_epoch': 7, 'script_sha256': hashlib.sha256(EP['script_json'].encode()).hexdigest()}
QA = {'can_export_publish': True, 'score': 99, 'verdict': 'PASS',
      'artifact_sha256':hashlib.sha256(b'not a media file').hexdigest()}
MEDIA = {'video_sha256':QA['artifact_sha256'], 'audio_sha256':'a'*64, 'sample_rate':48000,
         'audio_seconds':1, 'audio_bytes':96044, 'mean_db':-18, 'video_bytes':16}

class Response:
    status = 200
    def __init__(self, body=None, headers=None):
        self.body = body or {}
        self.headers = headers or {}
    def __enter__(self):
        return self
    def __exit__(self, *_):
        return False
    def read(self, limit=None):
        return json.dumps(self.body).encode()


class StudioAtomicRuntime(unittest.TestCase):
    def test_final_review_checks_entire_render_and_requires_exact_receipt(self):
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, {'GEMINI_API_KEY': 'offline-key'}):
            folder = Path(root)
            video = folder / 'output.mp4'
            video.write_bytes(b'fixture-video')
            verdict = {'score': 90, 'verdict': 'PASS', 'lip_sync_ok': True, 'pronunciation_ok': True,
                       'captions_ok': True, 'issues_ar': [], 'summary_ar': 'fixture only'}
            response = {'modelVersion': 'gemini-3.8-flash', 'responseId': 'real-response-fixture',
                        'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]}
            with patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                send = opener.return_value.open
                send.return_value = Response(response)
                result = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.8-flash')
                self.assertTrue(result['can_export_publish'])
                self.assertEqual(result['artifact_sha256'], hashlib.sha256(video.read_bytes()).hexdigest())
                self.assertEqual(result['evidence_scope'], 'FULL_AUDIOVISUAL_MODEL_REVIEW')
                request = send.call_args.args[0]
                media = json.loads(request.data)['contents'][0]['parts'][0]['inlineData']
                self.assertEqual(media['mimeType'], 'video/mp4')
                self.assertEqual(renderer.base64.b64decode(media['data']), video.read_bytes())
                send.assert_called_once()
                send.return_value = Response({**response, 'modelVersion': 'different-model'})
                result = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.8-flash')
                self.assertFalse(result['can_export_publish'])

    def setup_run(self, dir, stack, *, env=ENV):
        stack.enter_context(patch.dict(os.environ, env, clear=True))
        stack.enter_context(patch.object(renderer, 'OUT_DIR', dir))
        stack.enter_context(patch.object(renderer, '_send_telegram_alert'))
        self.notify = stack.enter_context(patch.object(renderer, 'notify_tarek_telegram'))
        self.render = stack.enter_context(patch.object(renderer, 'build_tamanina_motion_episode_mp4'))
        self.legacy_fetch = stack.enter_context(patch.object(renderer, 'fetch_episode_from_cloud'))
        self.tiktok = stack.enter_context(patch.object(renderer, 'upload_to_tiktok_v2'))
        self.oauth = stack.enter_context(patch.object(renderer, 'refresh_youtube_access_token', return_value='oauth-fixture'))
        stack.enter_context(patch.object(renderer, 'assert_youtube_upload_channel_match', return_value='UC-demo'))
        media = dir / 'fixture.mp4'
        media.write_bytes(b'not a media file')
        self.render.return_value = (media, dir / 'not-present.jpg', 1, [], {}, dict(QA))
        stack.enter_context(patch.object(renderer, 'probe_duration', return_value=40.0))
        self.capture = stack.enter_context(patch.object(renderer,'capture_media_receipt', return_value=MEDIA))
        self.requests = []
        self.log = stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.opener = stack.enter_context(patch.object(renderer.urllib.request, 'build_opener')).return_value.open

    def responder(self, request, upload_status='public', arm_failure=False, wrong_target=False, put_failure=False, **_):
        body = json.loads(request.data) if request.get_method() == 'POST' else None
        self.requests.append((request.get_method(), request.full_url, body))
        if '/api/episodes' in request.full_url:
            action = body['action']
            if action == 'claim_studio_episode':
                return Response({'ok': True, 'episode': EP, 'studio_claim': PROOF})
            for key in ('run_id', 'run_attempt', 'deploy_sha', 'claim_id'):
                self.assertEqual(body[key], PROOF[key])
            self.assertEqual(body['qa_report'], {**QA, 'media_receipt':MEDIA})
            if action == 'arm_studio_upload':
                if arm_failure:
                    raise TimeoutError('uncertain arm')
                return Response({'ok': True, 'status': 'STUDIO_UPLOAD_ARMED'})
            if action == 'mark_published':
                if body['publish_status'] == 'rendered_artifact_ready':
                    self.assertNotIn('youtube_video_id', body)
                    return Response({'ok': True, 'status': 'rendered_artifact_ready', 'publish_verified': False})
                self.assertEqual(body['youtube_video_id'], 'abcDE123456')
                self.assertEqual(body['youtube_privacy_status'], upload_status)
                self.assertEqual(body['youtube_publicly_verified'], upload_status == 'public')
                if upload_status == 'private':
                    self.assertEqual(body['scheduled_publish_at_utc'], '2026-12-12T18:00:00Z')
                    return Response({'ok': True, 'status': 'studio_youtube_upload_recorded', 'publish_verified': False})
                return Response({'ok': True, 'status': 'episode_marked_published', 'publish_verified': True})
            self.fail('unexpected bridge action')
        if request.get_method() == 'POST':
            return Response(headers={'Location': ('https://not-provider.invalid/upload' if wrong_target else
                                                  'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=fake')})
        if put_failure:
            raise TimeoutError('uncertain upload')
        status = {'privacyStatus': upload_status, 'uploadStatus':'processed'}
        if upload_status == 'private':
            status['publishAt'] = '2026-12-12T18:00:00Z'
        return Response({'id': 'abcDE123456', 'snippet': {'channelId': 'UC-demo'}, 'status': status})

    def test_missing_or_mismatched_claim_stops_before_media_even_if_manual(self):
        for config in ({**ENV, 'GITHUB_SHA': ''}, {**ENV, 'EPISODE_ID': 'different'},
                       {**ENV, 'CREATOR_CHANNEL_ID': 'zozo_crew'}):
            with self.subTest(config=config), tempfile.TemporaryDirectory() as root, contextlib.ExitStack() as stack:
                self.setup_run(Path(root), stack, env=config)
                self.opener.side_effect = self.responder
                self.assertEqual(renderer.main(), 1)
                self.render.assert_not_called()
                self.oauth.assert_not_called()
                self.legacy_fetch.assert_not_called()
                self.assertLessEqual(len(self.requests), 1)

    def test_changed_media_after_review_stops_before_oauth_and_arm(self):
        with tempfile.TemporaryDirectory() as root, contextlib.ExitStack() as stack:
            self.setup_run(Path(root), stack)
            self.capture.return_value = {**MEDIA, 'video_sha256':'c'*64}
            self.opener.side_effect = self.responder
            self.assertEqual(renderer.main(), 1)
            self.assertEqual([x[2]['action'] for x in self.requests], ['claim_studio_episode'])
            self.oauth.assert_not_called()
            self.notify.assert_not_called()

    def test_render_only_claims_and_records_one_artifact_without_upload(self):
        with tempfile.TemporaryDirectory() as root, contextlib.ExitStack() as stack:
            self.setup_run(Path(root), stack, env={**ENV, 'EPISODE_ID': '', 'PUBLISH_YOUTUBE': 'false'})
            self.opener.side_effect = self.responder
            self.assertEqual(renderer.main(), 0)
            self.assertEqual([x[2]['action'] for x in self.requests], ['claim_studio_episode', 'mark_published'])
            self.assertEqual(self.requests[0][2]['episode_id'], '')
            self.tiktok.assert_not_called()
            self.notify.assert_not_called()
            self.oauth.assert_not_called()

    def test_only_attested_public_upload_notifies_as_public_and_private_is_not_public(self):
        for upload_status in ('public', 'private'):
            with self.subTest(privacy=upload_status), tempfile.TemporaryDirectory() as root, contextlib.ExitStack() as stack:
                self.setup_run(Path(root), stack)
                self.opener.side_effect = lambda request, **_: self.responder(request, upload_status=upload_status)
                self.assertEqual(renderer.main(), 0)
                self.assertEqual([x[2]['action'] if x[2] and 'action' in x[2] else x[0] for x in self.requests],
                                 ['claim_studio_episode', 'arm_studio_upload', 'POST', 'PUT', 'mark_published'])
                self.assertEqual(self.notify.call_count, 1 if upload_status == 'public' else 0)
                self.tiktok.assert_not_called()

    def test_unknown_arm_or_upload_never_retries_or_claims_success(self):
        for mode in ('arm_failure', 'put_failure', 'wrong_target'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as root, contextlib.ExitStack() as stack:
                self.setup_run(Path(root), stack)
                self.opener.side_effect = lambda request, **_: self.responder(request, **{mode: True})
                self.assertEqual(renderer.main(), 1)
                self.notify.assert_not_called()
                self.tiktok.assert_not_called()
                self.assertEqual(len(self.requests), {'arm_failure': 2, 'wrong_target': 3, 'put_failure': 4}[mode])
                self.assertIn('NO EXTERNAL UPLOAD' if mode == 'arm_failure' else 'UPLOAD OR SETTLEMENT UNVERIFIED',
                              self.log.getvalue())

    def test_qa_chain_steps_down_on_503_with_retry_and_fail_closed(self):
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, {'GEMINI_API_KEY': 'offline-key', 'STUDIO_QA_RETRY_DELAY_SEC': '0', 'SANDBASE_API_KEY': '', 'STUDIO_BRIDGE_KEY': '', 'CREATOR_OS_BASE_URL': ''}):
            folder = Path(root)
            video = folder / 'output.mp4'
            video.write_bytes(b'fixture-video-qa')
            verdict = {'score': 92, 'verdict': 'PASS', 'lip_sync_ok': True, 'pronunciation_ok': True,
                       'captions_ok': True, 'issues_ar': [], 'summary_ar': 'passed on 4-hydrogen'}
            ok_h4 = {'modelVersion': 'gemini-4-hydrogen', 'responseId': 'resp-h4-ok',
                     'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]}
            calls = []
            def fake_open(req, timeout=85):
                calls.append(req.full_url)
                if 'gemini-3.8-flash' in req.full_url:
                    raise renderer.urllib.error.HTTPError(req.full_url, 503, 'Service Unavailable', {}, None)
                return Response(ok_h4)
            with patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                opener.return_value.open.side_effect = fake_open
                res = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.8-flash')
                self.assertTrue(res['can_export_publish'])
                self.assertEqual(res['model'], 'gemini-4-hydrogen')
                self.assertEqual(res['verifying_model'], 'gemini-4-hydrogen')
                # 2 attempts on 3.8 (initial + 1 retry) then 1 success on 4-hydrogen via :generateContent
                self.assertEqual(len([u for u in calls if 'gemini-3.8-flash' in u]), 2)
                self.assertEqual(len([u for u in calls if 'gemini-4-hydrogen:generateContent' in u]), 1)

            # All 4 Google AI Studio models 503 (with no SandBase/Bridge configured) -> strict Fail-Closed QA_UNVERIFIED
            all_calls = []
            def all_503(req, timeout=85):
                all_calls.append(req.full_url)
                raise renderer.urllib.error.HTTPError(req.full_url, 503, 'Service Unavailable', {}, None)
            with patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                opener.return_value.open.side_effect = all_503
                res_fail = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.8-flash')
                self.assertFalse(res_fail['can_export_publish'])
                self.assertEqual(res_fail['verdict'], 'QA_UNVERIFIED')
                self.assertEqual(res_fail['qa_failure_kind'], 'technical_provider_unavailable')
                self.assertEqual(res_fail['models_attempted'], ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.7-flash', 'gemini-3.6-flash'])
                self.assertEqual(len(all_calls), 8)

            # All 4 Google AI Studio models 503 -> Cloudflare /api/vision-qa bridge succeeds with verified DeepSeek receipt
            sheet = folder / 'qa_contact_sheet.jpg'
            sheet.write_bytes(b'\xff\xd8\xff\xe0' + (b'\x00' * 1200))
            bridge_resp = {
                'status': 'SUCCESS',
                'mode': 'final_av_qa_fallback',
                'provider': 'sandbase_deepseek_free_bridge',
                'model': 'deepseek/deepseek-v4.1-flash:free',
                'response_id': 'sb-resp-ds-01',
                'verdict': {'score': 89, 'verdict': 'PASS', 'lip_sync_ok': True, 'pronunciation_ok': True,
                            'captions_ok': True, 'issues_ar': [], 'summary_ar': 'bridge ok'},
            }
            def bridge_open(req, timeout=85):
                if '/api/vision-qa' in req.full_url:
                    return Response(bridge_resp)
                raise renderer.urllib.error.HTTPError(req.full_url, 503, 'Service Unavailable', {}, None)
            with patch.dict(os.environ, {'CREATOR_OS_BASE_URL': 'https://p2media-studio.pages.dev', 'STUDIO_BRIDGE_KEY': 'bridge-secret'}), \
                    patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.subprocess, 'run'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                opener.return_value.open.side_effect = bridge_open
                res_br = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.8-flash')
                self.assertTrue(res_br['can_export_publish'])
                self.assertEqual(res_br['model'], 'deepseek/deepseek-v4.1-flash:free')
                self.assertEqual(res_br['response_id'], 'sb-resp-ds-01')

    def test_qa_incomplete_finish_reason_falls_through_while_spoofed_model_fails_closed(self):
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, {'GEMINI_API_KEY': 'offline-key', 'STUDIO_QA_RETRY_DELAY_SEC': '0'}):
            folder = Path(root)
            video = folder / 'output.mp4'
            video.write_bytes(b'fixture-video-finish-reason')
            verdict = {'score': 91, 'verdict': 'PASS', 'lip_sync_ok': True, 'pronunciation_ok': True,
                       'captions_ok': True, 'issues_ar': [], 'summary_ar': 'passed after MAX_TOKENS fallback'}
            truncated_38 = {'modelVersion': 'gemini-3.8-flash', 'responseId': 'resp-38-trunc',
                            'candidates': [{'finishReason': 'MAX_TOKENS', 'content': {'parts': [{'text': '{"score":9'}]}}]}
            ok_h4 = {'modelVersion': 'gemini-4-hydrogen', 'responseId': 'resp-h4-ok',
                     'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]}
            def open_seq(req, timeout=85):
                if 'gemini-3.8-flash' in req.full_url:
                    return Response(truncated_38)
                return Response(ok_h4)
            with patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                opener.return_value.open.side_effect = open_seq
                res = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.8-flash')
                self.assertTrue(res['can_export_publish'])
                self.assertEqual(res['model'], 'gemini-4-hydrogen')
                self.assertEqual(res['models_attempted'], ['gemini-3.8-flash', 'gemini-4-hydrogen'])

            # Versioned official suffix (-001 / -preview-*) MUST be accepted while -lite & spoofed MUST fail closed!
            versioned_37 = {'modelVersion': 'gemini-3.7-flash-001', 'responseId': 'resp-37-ver',
                            'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]}
            with patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                opener.return_value.open.return_value = Response(versioned_37)
                res_ver = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.7-flash')
                self.assertTrue(res_ver['can_export_publish'])
                self.assertEqual(res_ver['verifying_model'], 'gemini-3.7-flash')

            lite_37 = {'modelVersion': 'gemini-3.7-flash-lite', 'responseId': 'resp-37-lite',
                       'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]}
            with patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                opener.return_value.open.return_value = Response(lite_37)
                res_lite = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.7-flash')
                self.assertFalse(res_lite['can_export_publish'])
                self.assertEqual(res_lite['verdict'], 'QA_UNVERIFIED')

            # Spoofed modelVersion MUST still fail closed immediately without falling through!
            spoofed_38 = {'modelVersion': 'spoofed-model', 'responseId': 'resp-38-spoof',
                          'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]}
            with patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener:
                opener.return_value.open.return_value = Response(spoofed_38)
                res_spoof = renderer.audit_rendered_video_qa(video, EP, 40, folder, qualified_model='gemini-3.8-flash')
                self.assertFalse(res_spoof['can_export_publish'])
                self.assertEqual(res_spoof['verdict'], 'QA_UNVERIFIED')
                self.assertEqual(res_spoof['models_attempted'], ['gemini-3.8-flash'])
                self.assertIn('Complete response or exact Gemini provider receipt missing.', res_spoof['issues'])

    def _run_qa_with_37_reply(self, reply, *, ok_36=True):
        """3.8 + 4-hydrogen time out, 3.7 returns `reply` (with a PASS verdict), 3.6 is healthy or down."""
        calls = []
        verdict = {'score': 93, 'verdict': 'PASS', 'lip_sync_ok': True, 'pronunciation_ok': True,
                   'captions_ok': True, 'issues_ar': [], 'summary_ar': 'fixture'}
        candidates = [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]

        def open_seq(req, timeout=85):
            model = req.full_url.split('/models/')[1].split(':')[0]
            calls.append(model)
            if model == 'gemini-3.7-flash':
                return Response({'candidates': candidates, **reply})
            if model == 'gemini-3.6-flash' and ok_36:
                return Response({'modelVersion': model, 'responseId': 'resp-36-ok', 'candidates': candidates})
            raise TimeoutError('offline provider outage')

        env = {'GEMINI_API_KEY': 'offline-key', 'STUDIO_QA_RETRY_DELAY_SEC': '0'}
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, env, clear=True), \
                patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                patch.object(renderer.urllib.request, 'build_opener') as opener, \
                contextlib.redirect_stdout(io.StringIO()):
            video = Path(root) / 'output.mp4'
            video.write_bytes(b'fixture-video-receipt')
            opener.return_value.open.side_effect = open_seq
            return renderer.audit_rendered_video_qa(video, EP, 40, Path(root), qualified_model='gemini-3.8-flash'), calls

    def _review_long_video(self, open_url, *, env=None, audio_seconds=480.0):
        """Review a 480s long-form render that is too large to send inline; ffmpeg and the network are faked."""
        from PIL import Image
        commands = []

        def fake_ffmpeg(cmd, **_):
            commands.append(cmd)
            target = Path(cmd[-1])
            if target.suffix == '.jpg':
                Image.effect_noise((320, 180), 90).convert('RGB').save(target, format='JPEG')
            else:
                target.write_bytes(b'\x01' * 4000)

        episode = {**EP, 'format': 'long'}
        keys = {'GEMINI_API_KEY': 'key-one', 'GEMINI_API_KEY_BACKUP': 'key-two', 'STUDIO_QA_RETRY_DELAY_SEC': '0', **(env or {})}
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, keys, clear=True), \
                patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                patch.object(renderer.subprocess, 'run', side_effect=fake_ffmpeg), \
                patch.object(renderer, 'probe_duration', return_value=audio_seconds), \
                patch.object(renderer.time, 'sleep'), \
                patch.object(renderer.urllib.request, 'build_opener') as opener, \
                contextlib.redirect_stdout(io.StringIO()):
            video = Path(root) / 'long.mp4'
            video.write_bytes(b'v' * 14_000_001)
            opener.return_value.open.side_effect = open_url
            return renderer.audit_rendered_video_qa(video, episode, 480, Path(root), qualified_model='gemini-3.8-flash'), commands

    @staticmethod
    def _gemini_files_api(generate, *, upload_ok=lambda key: True):
        """Files API double: an uploaded file exists only inside the project of the key that uploaded it."""
        def open_url(req, timeout=85):
            key = req.get_header('X-goog-api-key')
            base = 'https://generativelanguage.googleapis.com'
            if req.full_url == f'{base}/upload/v1beta/files':
                if not upload_ok(key):
                    raise TimeoutError('upload start timed out')
                return Response(headers={'X-Goog-Upload-URL': f'{base}/upload/session?owner={key}'})
            if '/upload/session' in req.full_url:
                return Response({'file': {'name': 'files/' + req.full_url.split('owner=')[1]}})
            if '/v1beta/files/' in req.full_url:
                return Response({'state': 'ACTIVE'})
            if ':generateContent' in req.full_url:
                uri = json.loads(req.data)['contents'][0]['parts'][0]['fileData']['fileUri']
                assert uri.endswith('/files/' + key), 'a key was given a file that belongs to another project'
                return generate(req, key)
            raise renderer.urllib.error.HTTPError(req.full_url, 503, 'down', {}, None)
        return open_url

    @staticmethod
    def _pass_reply(model):
        verdict = {'score': 93, 'verdict': 'PASS', 'lip_sync_ok': True, 'pronunciation_ok': True,
                   'captions_ok': True, 'issues_ar': [], 'summary_ar': 'fixture'}
        return verdict, {'modelVersion': model, 'responseId': 'resp-long',
                         'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]}

    def test_long_video_is_uploaded_for_every_reviewer_key_and_survives_one_dead_key(self):
        def busy_first_key(req, key):
            if key == 'key-one':
                raise renderer.urllib.error.HTTPError(req.full_url, 429, 'quota', {}, None)
            return Response(self._pass_reply('gemini-3.8-flash')[1])

        for name, files_api in {
            'first_key_over_quota': self._gemini_files_api(busy_first_key),
            'first_key_cannot_upload': self._gemini_files_api(busy_first_key, upload_ok=lambda key: key != 'key-one'),
        }.items():
            with self.subTest(name):
                result, _ = self._review_long_video(files_api)
                self.assertTrue(result['can_export_publish'])
                self.assertEqual(result['models_attempted'], ['gemini-3.8-flash'])
                self.assertEqual(result['evidence_coverage'], {'source': 'full_mp4'})

    def test_long_video_that_cannot_be_uploaded_is_held_for_a_technical_recheck(self):
        result, _ = self._review_long_video(self._gemini_files_api(None, upload_ok=lambda key: False))
        self.assertFalse(result['can_export_publish'])
        self.assertEqual(result['verdict'], 'QA_UNVERIFIED')
        self.assertEqual(result['qa_failure_kind'], 'technical_provider_unavailable')

    def test_long_video_fallback_hears_the_whole_audio_and_rejects_reviewers_that_cannot(self):
        def google_down(req, key):
            raise renderer.urllib.error.HTTPError(req.full_url, 503, 'down', {}, None)

        files_api = self._gemini_files_api(google_down)
        env = {'CREATOR_OS_BASE_URL': 'https://p2media-studio.pages.dev', 'STUDIO_BRIDGE_KEY': 'bridge', 'SANDBASE_API_KEY': 'sb'}
        for reviewer, audio_seconds, approved in (
            ('gemini-4-hydrogen', 480.0, True),
            ('deepseek/deepseek-v4.1-flash:free', 480.0, False),
            ('gemini-4-hydrogen', 65.0, False),
        ):
            sent, sandbase = [], []

            def open_url(req, timeout=85):
                if req.full_url.endswith('/api/vision-qa'):
                    sent.append(json.loads(req.data))
                    return Response({'status': 'SUCCESS', 'model': reviewer, 'response_id': 'bridge-1',
                                     'verdict': self._pass_reply(reviewer)[0]})
                if 'api.sandbase.ai' in req.full_url:
                    sandbase.append(json.loads(req.data)['model'])
                    raise renderer.urllib.error.HTTPError(req.full_url, 503, 'down', {}, None)
                return files_api(req, timeout)

            with self.subTest(reviewer=reviewer, audio_seconds=audio_seconds):
                result, commands = self._review_long_video(open_url, env=env, audio_seconds=audio_seconds)
                self.assertEqual(result['can_export_publish'], approved)
                self.assertEqual(sandbase, [], 'an image-only or unmetered paid reviewer must not see a long video')
                audio_cmd = next(c for c in commands if c[-1].endswith('.mp3'))
                self.assertNotIn('-t', audio_cmd, 'the narration must not be cut')
                self.assertGreaterEqual(len([c for c in commands if c[-1].endswith('.jpg')]), 20)
                if audio_seconds < 480:
                    self.assertEqual(sent, [], 'a truncated track is not evidence for the whole video')
                    continue
                self.assertTrue(sent[0]['requires_audio'])
                self.assertEqual(sent[0]['audio_mime_type'], 'audio/mp3')
                if approved:
                    self.assertEqual(result['evidence_coverage'],
                                     {'source': 'sampled_frames_and_audio', 'frames': 20, 'audio_seconds': 480.0, 'video_seconds': 480})

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'needs real ffmpeg (always present in CI)')
    def test_fallback_media_from_a_real_video_contains_its_complete_audio(self):
        with tempfile.TemporaryDirectory() as root:
            video = Path(root) / 'real.mp4'
            subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=2:duration=100',
                            '-f', 'lavfi', '-i', 'sine=frequency=300:duration=100', '-shortest', '-pix_fmt', 'yuv420p', str(video)], check=True)
            sheet, audio, mime, coverage = renderer._prepare_fallback_review_media(video, 100.0, Path(root), Path(root) / 'sheet.jpg')
            self.assertTrue(sheet)
            self.assertEqual(mime, 'audio/mp3')
            self.assertGreaterEqual(coverage['audio_seconds'], 98)
            self.assertEqual(coverage['frames'], 6)
            heard = Path(root) / 'heard.mp3'
            heard.write_bytes(renderer.base64.b64decode(audio))
            self.assertGreaterEqual(renderer.probe_duration(heard), 98)

    def test_cinema_lab_vision_fallback_uses_only_the_free_sandbase_model(self):
        scorecard = importlib.import_module('forge.video_fx.vision_scorecard')
        self.assertTrue(all(model.endswith(':free') for model in scorecard.SANDBASE_VISION_FALLBACK_CASCADE),
                        'paid models may only run through the Cloudflare route that reserves the daily cap')

    def test_renderer_never_calls_a_paid_sandbase_model_outside_the_daily_cap_ledger(self):
        models = []

        def all_down(req, timeout=85):
            if 'api.sandbase.ai' in req.full_url:
                models.append(json.loads(req.data)['model'])
            raise renderer.urllib.error.HTTPError(req.full_url, 503, 'down', {}, None)

        env = {'GEMINI_API_KEY': 'offline-key', 'STUDIO_QA_RETRY_DELAY_SEC': '0', 'SANDBASE_API_KEY': 'sb'}
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, env, clear=True), \
                patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                patch.object(renderer.subprocess, 'run', side_effect=lambda cmd, **_: Path(cmd[-1]).write_bytes(b'\x01' * 4000)), \
                patch.object(renderer.urllib.request, 'build_opener') as opener, \
                contextlib.redirect_stdout(io.StringIO()):
            (Path(root) / 'qa_contact_sheet.jpg').write_bytes(b'\xff' * 1200)
            video = Path(root) / 'output.mp4'
            video.write_bytes(b'fixture')
            opener.return_value.open.side_effect = all_down
            renderer.audit_rendered_video_qa(video, EP, 40, Path(root), qualified_model='gemini-3.8-flash')
        self.assertEqual(models, ['deepseek/deepseek-v4.1-flash:free'])

    def test_qa_rejects_unverifiable_gemini_receipt_and_continues_to_next_approved_model(self):
        unverifiable = {
            'missing_model_version': {'responseId': 'resp-37'},
            'other_gemini_model': {'modelVersion': 'gemini-3.5-flash', 'responseId': 'resp-37'},
            'weak_lite_model': {'modelVersion': 'gemini-3.7-flash-lite', 'responseId': 'resp-37'},
            'missing_response_id': {'modelVersion': 'gemini-3.7-flash'},
            'malformed_response_id': {'modelVersion': 'gemini-3.7-flash', 'responseId': 'bad id!'},
        }
        for name, reply in unverifiable.items():
            with self.subTest(name):
                res, calls = self._run_qa_with_37_reply(reply)
                self.assertEqual(calls, ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.7-flash', 'gemini-3.6-flash'])
                self.assertTrue(res['can_export_publish'])
                # The approval comes ONLY from the verified 3.6 receipt, never from the rejected 3.7 reply.
                self.assertEqual((res['verifying_model'], res['response_id']), ('gemini-3.6-flash', 'resp-36-ok'))
                rejected = [e for e in res['provider_errors'] if e['status'] == 'receipt_unverified']
                self.assertEqual([(e['model'], e['returned_model']) for e in rejected],
                                 [('gemini-3.7-flash', reply.get('modelVersion'))])

    def test_qa_accepts_a_reply_served_by_another_approved_model_and_names_the_model_that_reviewed(self):
        # Production 2027-01-02 (EP-A181D656): Google served 3.8 for a 3.7 request and the finished review was thrown away.
        for served in ('gemini-3.8-flash', 'models/gemini-3.8-flash-001'):
            with self.subTest(served):
                res, calls = self._run_qa_with_37_reply({'modelVersion': served, 'responseId': 'resp-38'})
                self.assertEqual(calls[-1], 'gemini-3.7-flash')
                self.assertTrue(res['can_export_publish'])
                self.assertEqual((res['verifying_model'], res['response_id']), ('gemini-3.8-flash', 'resp-38'))

    def test_qa_network_timeout_tries_one_more_key_per_model_and_stays_bounded(self):
        verdict = {'score': 93, 'verdict': 'PASS', 'lip_sync_ok': True, 'pronunciation_ok': True, 'captions_ok': True, 'issues_ar': [], 'summary_ar': ''}
        env = {'GEMINI_API_KEY': 'k1', 'GEMINI_API_KEY_BACKUP': 'k2', 'GEMINI_API_KEY_BACKUP_2': 'k3', 'STUDIO_QA_RETRY_DELAY_SEC': '0'}
        for healthy_key, expected_calls in (('k2', 2), (None, 8)):
            calls = []

            def open_url(req, timeout=85):
                model, key = req.full_url.split('/models/')[1].split(':')[0], req.get_header('X-goog-api-key')
                calls.append((model, key))
                if key != healthy_key:
                    raise TimeoutError('slow')
                return Response({'modelVersion': model, 'responseId': 'resp-ok',
                                 'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(verdict)}]}}]})
            with self.subTest(healthy_key=healthy_key), tempfile.TemporaryDirectory() as root, patch.dict(os.environ, env, clear=True), \
                    patch.object(renderer.subprocess, 'check_output', return_value='aac\n'), \
                    patch.object(renderer.urllib.request, 'build_opener') as opener, contextlib.redirect_stdout(io.StringIO()):
                video = Path(root) / 'output.mp4'
                video.write_bytes(b'fixture')
                opener.return_value.open.side_effect = open_url
                res = renderer.audit_rendered_video_qa(video, EP, 40, Path(root), qualified_model='gemini-3.8-flash')
                self.assertEqual(len(calls), expected_calls)
                self.assertEqual(calls[:2], [('gemini-3.8-flash', 'k1'), ('gemini-3.8-flash', 'k2')])
                self.assertEqual(res['can_export_publish'], healthy_key is not None)

    def test_qa_unverifiable_receipt_never_publishes_when_no_other_model_verifies(self):
        res, _ = self._run_qa_with_37_reply({'modelVersion': 'gemini-3.5-flash', 'responseId': 'resp-37'}, ok_36=False)
        self.assertFalse(res['can_export_publish'])
        self.assertEqual(res['verdict'], 'QA_UNVERIFIED')
        self.assertIsNone(res['score'])
        self.assertIn('Complete response or exact Gemini provider receipt missing.', res['issues'])

    def test_qa_foreign_identity_still_aborts_mid_chain(self):
        res, calls = self._run_qa_with_37_reply({'modelVersion': 'spoofed-model', 'responseId': 'resp-37'})
        self.assertFalse(res['can_export_publish'])
        self.assertEqual(calls[-1], 'gemini-3.7-flash')
        self.assertEqual(res['issues'], ['Complete response or exact Gemini provider receipt missing.'])

    def test_settlement_accepts_only_the_server_recheck_hold_for_unverified_qa(self):
        cases = (
            # (client QA report, server status, settlement accepted)
            ({'verdict': 'QA_UNVERIFIED', 'qa_failure_kind': 'qa_unverified'}, 'qa_recheck_pending', True),
            ({'verdict': 'QA_UNVERIFIED', 'qa_failure_kind': 'qa_unverified'}, 'qa_blocked_needs_fix', True),
            ({'verdict': 'QA_UNVERIFIED', 'qa_failure_kind': 'qa_unverified'}, 'rendered_artifact_ready', False),
            ({'verdict': 'FAIL', 'score': 40}, 'qa_recheck_pending', False),
            ({'verdict': 'RELIGIOUS_REVIEW_REQUIRED'}, 'qa_recheck_pending', False),
        )
        for report, server_status, accepted in cases:
            with self.subTest(report=report, server=server_status), tempfile.TemporaryDirectory() as root, \
                    contextlib.ExitStack() as stack:
                self.setup_run(Path(root), stack)
                qa = {'can_export_publish': False, 'score': None, 'issues': ['held'], **report}
                self.render.return_value = (Path(root) / 'fixture.mp4', Path(root) / 'not-present.jpg', 12.0, [], {}, qa)

                def bridge(request, **_):
                    body = json.loads(request.data)
                    self.requests.append(body['action'])
                    if body['action'] == 'claim_studio_episode':
                        return Response({'ok': True, 'episode': EP, 'studio_claim': PROOF})
                    return Response({'ok': True, 'status': server_status, 'publish_verified': False})
                self.opener.side_effect = bridge
                self.assertEqual(renderer.main(), 1)
                self.assertEqual(self.requests[:2], ['claim_studio_episode', 'mark_published'])
                self.assertNotIn('arm_studio_upload', self.requests)
                self.oauth.assert_not_called()
                saved = json.loads((Path(root) / 'studio_run_status.json').read_text(encoding='utf-8'))
                self.assertEqual(saved['status'], server_status if accepted else 'SETTLEMENT_OR_UPLOAD_FAILED')
                self.assertEqual(saved['upload_state'], 'UPLOAD_NOT_STARTED')

    def test_resolve_youtube_publish_schedule_rolls_past_iso_without_rec_cairo(self):
        import datetime as _dt
        now_utc = _dt.datetime(2027, 1, 1, 20, 0, tzinfo=_dt.timezone.utc)
        sched = renderer.resolve_youtube_publish_schedule(
            {'script': {'scheduled_publish_at': '2027-01-01T04:15:00Z'}},
            now_utc=now_utc,
        )
        self.assertEqual(sched['publish_mode'], 'scheduled_publishAt')
        self.assertEqual(sched['privacy_status'], 'private')
        self.assertEqual(sched['publish_at_utc'], '2027-01-02T04:15:00Z')

    def test_pre_upload_settlement_failure_sets_upload_not_started(self):
        with tempfile.TemporaryDirectory() as root, contextlib.ExitStack() as stack:
            self.setup_run(Path(root), stack, env={**ENV, 'PUBLISH_YOUTUBE': 'false'})
            qa_unverified = {'can_export_publish': False, 'verdict': 'QA_UNVERIFIED', 'score': None, 'issues': ['503']}
            self.render.return_value = (Path(root) / 'fixture.mp4', Path(root) / 'not-present.jpg', 12.0, [], {}, qa_unverified)
            def fail_settle(request, **_):
                body = json.loads(request.data)
                if body['action'] == 'claim_studio_episode':
                    return Response({'ok': True, 'episode': EP, 'studio_claim': PROOF})
                raise renderer.StudioClaimError('STUDIO_RECEIPT_RECONCILIATION_REQUIRED')
            self.opener.side_effect = fail_settle
            self.assertEqual(renderer.main(), 1)
            status_file = Path(root) / 'studio_run_status.json'
            status_data = json.loads(status_file.read_text(encoding='utf-8'))
            self.assertEqual(status_data['upload_state'], 'UPLOAD_NOT_STARTED')

    def test_missing_or_malformed_surah_ayah_ref_fails_closed_without_65_3_fallback(self):
        for bad_ref in ('', '   ', 'invalid', '115:1', '65:0'):
            with self.subTest(bad_ref=bad_ref), tempfile.TemporaryDirectory() as root, \
                    patch.object(renderer, 'OUT_DIR', Path(root)):
                bad_ep = {
                    'id': 'EP-NO-AYAH',
                    'channel_id': 'tamanina_space',
                    'title_ar': 'حلقة بدون آية صالحة',
                    'script': {
                        'surah_ayah_ref': bad_ref,
                        'scenes': [{'scene_role': 'verified_quran_ayah', 'is_quran_recitation': True, 'voiceover': ''}],
                    },
                }
                with self.assertRaises(ValueError) as ctx:
                    renderer.build_tamanina_motion_episode_mp4(bad_ep)
                self.assertIn('MISSING_SURAH_AYAH_REF', str(ctx.exception))

    def test_optional_recitation_scope_and_no_tts(self):
        plain = {"verse_mode": "REFLECTION_ONLY", "scenes": [{"voiceover": "تأمل"}]}
        self.assertFalse(renderer.episode_uses_recitation("tamanina_space", plain))
        self.assertFalse(renderer.episode_uses_recitation("other", {"scenes": []}))
        scene = {"is_quran_recitation": True, "voiceover": ""}
        script = {"verse_mode": "AYAH_ANCHORED", "surah_ayah_ref": "2:186", "scenes": [scene]}
        self.assertTrue(renderer.episode_uses_recitation("tamanina_space", script))
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_RECITATION"):
            renderer.episode_uses_recitation("other", script)
        scene["voiceover"] = "disallowed"
        with self.assertRaisesRegex(ValueError, "UNVERIFIED_RECITATION"):
            renderer.episode_uses_recitation("tamanina_space", script)

    def test_recitation_rejects_mismatched_source(self):
        from studio import religious_content_guard as guard
        response = {"code": 200, "data": [
            {"edition": {"identifier": "quran-uthmani"}, "surah": {"number": 2}, "numberInSurah": 186, "text": "fixture"},
            {"edition": {"identifier": "ar.husary"}, "surah": {"number": 2}, "numberInSurah": 187, "audio": "https://example.invalid/audio"},
        ]}
        with patch.object(guard.urllib.request, "urlopen") as fetch:
            fetch.return_value.__enter__.return_value.read.return_value = json.dumps(response).encode()
            with self.assertRaisesRegex(RuntimeError, "QURAN_SOURCE_MISMATCH"):
                guard.fetch_verified_quran_verse(2, 186, "ar.husary")
