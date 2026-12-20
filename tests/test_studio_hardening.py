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


class TamaninaTtsAndCaptionSyncTests(unittest.TestCase):
    def test_calm_narrator_skips_llm_diacritizer_and_strips_tanween(self):
        from studio import render_episode
        with patch.object(render_episode.urllib.request, 'urlopen', side_effect=AssertionError('must not call Gemini')):
            out = render_episode.prepare_egyptian_tts_text('مساحةٍ صغيرةٍ  بينك وبين  قلبك', 'الراوي الهادئ')
        self.assertEqual(out, 'مساحة صغيرة بينك وبين قلبك')

    def test_arabic_caption_phrases_cover_duration_continuously_in_short_chunks(self):
        from studio.engine_c_motion_board import split_arabic_caption_phrases
        text = 'إنت بتقعد تفكر في اللي ممكن يحصل وتخاف تخسر حاجة، لكن فيه سر بسيط يخلي قلبك يطمن.'
        phrases = split_arabic_caption_phrases(text, 12.0, max_words=6)
        self.assertGreaterEqual(len(phrases), 3)
        self.assertEqual(phrases[0]['start'], 0.0)
        self.assertEqual(phrases[-1]['end'], 12.0)
        for idx, ph in enumerate(phrases):
            self.assertLessEqual(len(ph['text'].split()), 7)
            if idx > 0:
                self.assertAlmostEqual(ph['start'], phrases[idx - 1]['end'], places=3)

    def test_scene_html_syncs_caption_phrase_by_time_and_preserves_quran_text(self):
        from studio.engine_c_motion_board import _render_scene_html, split_arabic_caption_phrases
        spoken = 'لما تقارن نفسك بالناس بتنسى نعم ربنا اللي بين إيديك وقلبك يضيق'
        scene = {
            'mode': 'islamic_geometric_patterns',
            'duration_sec': 12.0,
            'eyebrow_ar': 'مساحة طمأنينة',
            'headline_ar': 'الرضا بالمقسوم',
            'body_ar': 'عنوان مختصر',
            'spoken_caption_ar': spoken,
            'citation_ar': '',
            'cta_ar': '',
            'accent_hex': '#E6C27A',
            'bg_hex': '#07141A',
            'bg_image_data_uri': '',
            'is_quran_recitation': False,
        }
        phrases = split_arabic_caption_phrases(spoken, 12.0, max_words=6)
        html_early = _render_scene_html(scene, 720, 1280, 0.1, t_sec=0.2)
        html_late = _render_scene_html(scene, 720, 1280, 0.9, t_sec=11.0)
        self.assertIn(phrases[0]['text'], html_early)
        self.assertIn(phrases[-1]['text'], html_late)
        self.assertNotEqual(phrases[0]['text'], phrases[-1]['text'])

        quran_verse = 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ'
        q_scene = {**scene, 'headline_ar': quran_verse, 'body_ar': '', 'spoken_caption_ar': '', 'is_quran_recitation': True}
        q_html = _render_scene_html(q_scene, 720, 1280, 0.5, t_sec=6.0)
        self.assertIn(quran_verse, q_html)
