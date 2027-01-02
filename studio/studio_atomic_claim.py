"""One-shot client for the existing Studio claim and settlement bridge."""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import urllib.parse
import urllib.request


class StudioClaimError(RuntimeError):
    """The operation did not return a verifiable receipt; never retry."""


class _NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


# The site keeps a quality report of at most 50,000 characters, and a film of fifty shots writes a longer one.
REPORT_LIMIT = 45000


def _without(rows, *fields):
    return [{k: v for k, v in row.items() if k not in fields} if isinstance(row, dict) else row for row in rows or []]


def report_that_fits(report, limit=REPORT_LIMIT):
    """Drops what is already written elsewhere, one step at a time, and names it. Verdicts, issues and receipts stay."""
    def size(value):
        return len(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-16-le')) // 2

    steps = (
        ('visual_contract', lambda v: {**v, 'scenes': _without(v.get('scenes'), 'planned', 'narration')}),  # in the saved script
        ('visual_fidelity', lambda v: {**v, 'scenes': [x for x in v.get('scenes') or [] if not x.get('serves_plan')]}),
        ('stock_attributions', lambda v: _without(v, 'query_used', 'topic_relevance_verified', 'license_url')),
        ('wan22_telemetry', lambda v: None),
        ('scene_engines', lambda v: None),
        ('sound_design', lambda v: [{**x, 'refused': x['refused'][:1]} for x in v if x.get('refused')]),
    )
    fitted, trimmed = dict(report), []
    for field, shorten in steps:
        if size(fitted) <= limit:
            break
        if fitted.get(field):
            fitted[field] = shorten(fitted[field])
            trimmed.append(field)
            fitted['report_shortened'] = trimmed
    return fitted


def studio_production_required(env, publish_youtube=False):
    return publish_youtube or any(str(env.get(name) or '').strip() for name in (
        'GITHUB_RUN_ID', 'STUDIO_BRIDGE_KEY', 'CREATOR_OS_BASE_URL',
    )) or env.get('P2MEDIA_STUDIO_RUNTIME') == 'production'


APPROVED_FINAL_QA_MODELS = (
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'google/gemini-3.8-flash',
    'deepseek/deepseek-v4.1-flash:free',
    'deepseek/deepseek-v4.1-flash',
)


class StudioClaim:
    def __init__(self, env, channel, episode_id):
        base = str(env.get('CREATOR_OS_BASE_URL') or '').strip().rstrip('/')
        key = str(env.get('STUDIO_BRIDGE_KEY') or '').strip()
        run_id = str(env.get('GITHUB_RUN_ID') or '').strip()
        attempt = str(env.get('GITHUB_RUN_ATTEMPT') or '').strip()
        deploy_sha = str(env.get('GITHUB_SHA') or '').strip()
        url = urllib.parse.urlparse(base)
        if (url.scheme != 'https' or url.netloc != 'p2media-studio.pages.dev' or url.path or url.query or url.fragment
                or not key or not re.fullmatch(r'[1-9][0-9]{0,19}', run_id)
                or not re.fullmatch(r'[1-9][0-9]{0,6}', attempt)
                or not re.fullmatch(r'[a-f0-9]{40}', deploy_sha)
                or not re.fullmatch(r'[a-z0-9_-]{1,64}', channel) or channel == 'zozo_crew'
                or (episode_id and not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', episode_id))):
            raise StudioClaimError('STUDIO_CLAIM_CONFIGURATION_UNVERIFIED')
        self._endpoint = base + '/api/episodes'
        self._key = key
        self._opener = urllib.request.build_opener(_NoRedirects)
        self._tuple = {
            'channel_id': channel, 'episode_id': episode_id, 'run_id': run_id,
            'run_attempt': int(attempt), 'deploy_sha': deploy_sha,
        }
        self._claim_attempted = False
        self._arm_attempted = False
        self._armed = False
        self.external_upload_started = False
        self._settlement_attempted = False
        self.final_qa_model = None
        self.final_qa_models = []
        raw_fmt = str(env.get('EPISODE_FORMAT') or '').strip().lower()
        self._requested_format = raw_fmt if raw_fmt in ('short', 'long') else ''
        gemini_key = str(env.get('GEMINI_API_KEY') or '').strip()
        proof_context = f'studio-final-qa:{channel}:{run_id}:{int(attempt)}:{deploy_sha}'
        self._qa_key_proof = hmac.new(gemini_key.encode(), proof_context.encode(), 'sha256').hexdigest() if gemini_key else None

    def _post(self, action, **fields):
        req = urllib.request.Request(
            self._endpoint, method='POST',
            headers={'Authorization': 'Bearer ' + self._key, 'Content-Type': 'application/json',
                     'Accept': 'application/json', 'User-Agent': 'P2Media-Studio-Atomic/1.0'},
            data=json.dumps({'action': action, **self._tuple, **fields}, ensure_ascii=False, allow_nan=False).encode(),
        )
        try:
            with self._opener.open(req, timeout=45) as response:
                if response.status not in (200, 201):
                    raise ValueError('unexpected status')
                body = json.loads(response.read(2_000_000))
            if not isinstance(body, dict) or body.get('ok') is not True:
                raise ValueError('unverified acknowledgement')
            return body
        except urllib.error.HTTPError as he:
            if action == 'arm_studio_upload' and he.code == 409:
                try:
                    err_payload = json.loads(he.read(65536).decode('utf-8', errors='ignore'))
                except Exception:
                    err_payload = {}
                if isinstance(err_payload, dict) and err_payload.get('ok') is False and err_payload.get('status') == 'STUDIO_CLAIM_CONTEXT_UNVERIFIED':
                    raise StudioClaimError('STUDIO_ARM_DEPLOY_DRIFT_REJECTED') from None
            raise StudioClaimError('STUDIO_' + action.upper() + '_ACK_UNVERIFIED') from None
        except Exception:
            # Do not log body, URL, credentials, or retry an operation that may
            # already be committed. A durable claim/arm is resolved server-side.
            raise StudioClaimError('STUDIO_' + action.upper() + '_ACK_UNVERIFIED') from None

    def claim(self):
        if self._claim_attempted:
            raise StudioClaimError('STUDIO_CLAIM_ALREADY_ATTEMPTED')
        self._claim_attempted = True
        fields = {'qa_key_proof': self._qa_key_proof} if self._qa_key_proof else {}
        if self._requested_format and not self._tuple.get('episode_id'):
            fields['format'] = self._requested_format
        result = self._post('claim_studio_episode', **fields)
        if not self._tuple['episode_id'] and result.get('status') == 'STUDIO_QUEUE_EMPTY' and result.get('episode') is None and 'studio_claim' not in result:
            self.empty_reason = result.get('reason') or 'NO_READY_EPISODE'
            return None
        claim, episode = result.get('studio_claim'), result.get('episode')
        if not isinstance(claim, dict) or not isinstance(episode, dict):
            raise StudioClaimError('STUDIO_CLAIM_RECEIPT_INVALID')
        episode_id = episode.get('id')
        deployment = claim.get('deployment_id')
        raw_script = episode.get('script_json')
        try:
            script_verified = (isinstance(raw_script,str)
                and hashlib.sha256(raw_script.encode()).hexdigest() == claim.get('script_sha256')
                and json.loads(raw_script) == episode.get('script'))
        except (TypeError, ValueError):
            script_verified = False
        if (not isinstance(episode_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', episode_id)
                or (self._tuple['episode_id'] and self._tuple['episode_id'] != episode_id)
                or not script_verified or episode.get('channel_id') != self._tuple['channel_id']
                or claim.get('run_id') != self._tuple['run_id']
                or type(claim.get('run_attempt')) is not int or claim['run_attempt'] != self._tuple['run_attempt']
                or claim.get('deploy_sha') != self._tuple['deploy_sha']
                or not isinstance(claim.get('claim_id'), str) or not re.fullmatch(r'[A-Za-z0-9_:-]{8,140}', claim['claim_id'])
                or type(claim.get('kill_epoch')) is not int or claim['kill_epoch'] < 0
                or (deployment is not None and (not isinstance(deployment, str) or
                    not re.fullmatch(r'[A-Za-z0-9_.:-]{1,140}', deployment)))):
            raise StudioClaimError('STUDIO_CLAIM_RECEIPT_INVALID')
        self._tuple['episode_id'] = episode_id
        self._tuple['claim_id'] = claim['claim_id']
        if self._qa_key_proof and claim.get('final_qa_model') in APPROVED_FINAL_QA_MODELS:
            self.final_qa_model = claim['final_qa_model']
            self.final_qa_models = [self.final_qa_model] + [m for m in APPROVED_FINAL_QA_MODELS if m != self.final_qa_model]
        return episode

    def report_youtube_error(self, code):
        self._post('studio_youtube_error', code=code)

    def arm_upload(self, qa_report):
        if 'claim_id' not in self._tuple or self._arm_attempted or self._settlement_attempted:
            raise StudioClaimError('STUDIO_UPLOAD_NOT_ELIGIBLE')
        if not isinstance(qa_report, dict) or qa_report.get('can_export_publish') is not True:
            raise StudioClaimError('STUDIO_QA_RELEASE_UNVERIFIED')
        self._arm_attempted = True
        result = self._post('arm_studio_upload', qa_report=report_that_fits(qa_report))
        if result.get('status') != 'STUDIO_UPLOAD_ARMED':
            raise StudioClaimError('STUDIO_UPLOAD_ARM_RECEIPT_INVALID')
        self._armed = True

    def begin_external_upload(self):
        if not self._armed or self.external_upload_started or self._settlement_attempted:
            raise StudioClaimError('STUDIO_UPLOAD_NOT_ELIGIBLE')
        self.external_upload_started = True

    def failure_stage(self):
        if self.external_upload_started:
            return 'STUDIO UPLOAD OR SETTLEMENT UNVERIFIED'
        if self._arm_attempted:
            return 'STUDIO ARM UNVERIFIED; NO EXTERNAL UPLOAD'
        return 'STUDIO PRE-UPLOAD OUTCOME UNVERIFIED'

    def settle(self, qa_report, youtube=None):
        if 'claim_id' not in self._tuple or self._settlement_attempted:
            raise StudioClaimError('STUDIO_SETTLEMENT_NOT_ELIGIBLE')
        if not isinstance(qa_report, dict) or type(qa_report.get('can_export_publish')) is not bool:
            raise StudioClaimError('STUDIO_QA_RELEASE_UNVERIFIED')
        if youtube is None:
            if self._arm_attempted:
                raise StudioClaimError('STUDIO_UPLOAD_OUTCOME_REQUIRES_RECONCILIATION')
            expected = (
                'rendered_artifact_ready' if qa_report['can_export_publish'] else
                'blocked_by_religious_guard' if qa_report.get('verdict') == 'RELIGIOUS_REVIEW_REQUIRED' else
                'qa_recheck_pending' if (
                    qa_report.get('verdict') == 'QA_UNVERIFIED'
                    and qa_report.get('qa_failure_kind') == 'technical_provider_unavailable'
                ) else
                'qa_blocked_needs_fix'
            )
            fields = {'publish_status': expected}
        else:
            video_id = youtube.get('video_id')
            video_url = youtube.get('youtube_url')
            privacy = youtube.get('privacy')
            scheduled = youtube.get('scheduled_publish_at_utc')
            if (not self.external_upload_started or qa_report['can_export_publish'] is not True
                    or not isinstance(video_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id)
                    or video_url not in (f'https://youtube.com/shorts/{video_id}', f'https://www.youtube.com/watch?v={video_id}')
                    or privacy not in ('public', 'unlisted', 'private') or (scheduled and privacy != 'private')):
                raise StudioClaimError('STUDIO_UPLOAD_OUTCOME_REQUIRES_RECONCILIATION')
            fields = {'publish_status': 'published_youtube_verified',
                      'youtube_video_id': video_id, 'youtube_url': video_url,
                      'youtube_privacy_status': privacy, 'scheduled_publish_at_utc': scheduled or None,
                      'youtube_publicly_verified': youtube.get('publicly_verified') is True}
            expected = None
        self._settlement_attempted = True
        result = self._post('mark_published', qa_report=report_that_fits(qa_report), **fields)
        status, published = result.get('status'), result.get('publish_verified')
        # The server owns hold classification: it may turn an unverified-QA block into a recheck of the same artifact.
        accepted = {expected}
        if expected == 'qa_blocked_needs_fix' and qa_report.get('verdict') == 'QA_UNVERIFIED':
            accepted.add('qa_recheck_pending')
        if (expected and (status not in accepted or published is not False)
                or not expected and not (
                    (status == 'episode_marked_published' and published is True and privacy == 'public' and not scheduled
                      and youtube.get('publicly_verified') is True)
                    or (status == 'studio_youtube_upload_recorded' and published is False)
                )):
            raise StudioClaimError('STUDIO_SETTLEMENT_RECEIPT_INVALID')
        return result


def youtube_failure_code(exc):
    status = getattr(exc, 'code', None)
    detail = str(exc)
    if status in (400, 403):
        try:
            detail += exc.read(4096).decode('utf-8', errors='replace')
        except Exception:
            pass
    if status == 429 or re.search('quotaExceeded|rateLimitExceeded|dailyLimitExceeded|uploadLimitExceeded', detail, re.I):
        return 'YT_QUOTA_EXCEEDED'
    if status in (401, 403) or re.search('invalid_grant|oauth|insufficientPermissions', detail, re.I):
        return 'YT_AUTH_ERROR'
    return 'YT_PUBLISH_BLOCKED'
