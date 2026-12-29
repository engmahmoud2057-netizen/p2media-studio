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
        self.assertEqual(render_episode.resolve_valid_gemini_voice("verified_human", channel_id="tamanina_space"), "Charon")
        self.assertEqual(render_episode.resolve_valid_gemini_voice("human_calm", channel_id="tamanina_space"), "Charon")
        self.assertEqual(render_episode.resolve_valid_gemini_voice("charon", channel_id="tamanina_space"), "Charon")
        self.assertEqual(render_episode.resolve_valid_gemini_voice("Orus", channel_id="tamanina_space"), "Orus")
        _, style_narr = render_episode.build_acting_performance("مرحباً", "مرحباً", "الراوي")
        self.assertNotIn("sitcom", style_narr.lower())
        self.assertIn("calm", style_narr.lower())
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

    def test_whisper_word_spans_and_speech_span_align_caption_phrases(self):
        from studio.engine_c_motion_board import split_arabic_caption_phrases
        text = 'أول جملة هادئة الآن، وتاني جملة بعد سكتة قصيرة.'
        words = text.split()
        # Simulate 0.6s leading silence + 2.0s mid pause between chunk 1 (4 words) and chunk 2 (5 words)
        spans = [(0.6 + i * 0.4, 0.95 + i * 0.4) for i in range(4)] + [(4.2 + i * 0.4, 4.55 + i * 0.4) for i in range(5)]
        phrases = split_arabic_caption_phrases(text, 8.0, max_words=6, word_spans=spans)
        self.assertEqual(len(phrases), 2)
        self.assertEqual(phrases[0]['start'], 0.0)
        self.assertAlmostEqual(phrases[0]['end'], (2.15 + 4.2) * 0.5, places=2)
        self.assertAlmostEqual(phrases[1]['start'], phrases[0]['end'], places=3)
        self.assertEqual(phrases[1]['end'], 8.0)

        sp = split_arabic_caption_phrases(text, 8.0, max_words=6, speech_span=(1.2, 6.8))
        self.assertEqual(sp[0]['start'], 0.0)
        self.assertEqual(sp[-1]['end'], 8.0)
        self.assertAlmostEqual(sp[0]['end'], sp[1]['start'], places=3)

    def test_validate_motion_board_spec_preserves_precomputed_caption_phrases_except_quran(self):
        from studio.engine_c_motion_board import validate_motion_board_spec, _render_scene_html
        pre = [
            {'text': 'أول عبارة', 'start': 0.0, 'end': 4.8, 'index': 0, 'total': 2},
            {'text': 'تاني عبارة', 'start': 4.8, 'end': 10.0, 'index': 1, 'total': 2},
        ]
        spec = validate_motion_board_spec({
            'title_ar': 'اختبار',
            'scenes': [
                {'mode': 'islamic_geometric_patterns', 'duration_sec': 10.0, 'headline_ar': 'عنوان', 'body_ar': 'أول عبارة تاني عبارة', 'caption_phrases': pre, 'is_quran_recitation': False},
                {'mode': 'islamic_geometric_patterns', 'duration_sec': 10.0, 'headline_ar': 'آية كريمة', 'body_ar': '', 'caption_phrases': pre, 'is_quran_recitation': True},
            ],
        })
        self.assertEqual(spec['scenes'][0]['caption_phrases'], pre)
        self.assertEqual(spec['scenes'][1]['caption_phrases'], [])
        self.assertIn('تاني عبارة', _render_scene_html(spec['scenes'][0], 720, 1280, 0.5, t_sec=5.0))
        self.assertNotIn('تاني عبارة', _render_scene_html(spec['scenes'][1], 720, 1280, 0.5, t_sec=5.0))

    def test_all_stock_compositing_paths_use_timed_caption_helper_and_strip_audio(self):
        from pathlib import Path
        src = Path('studio/render_episode.py').read_text(encoding='utf-8')
        # Definition + 5 call sites (Wan 2.2 AI Video Gen, Engine B Stock, Cinema Lab Stock, Yara Upgrade, Cinema Repair)
        self.assertEqual(src.count('_composite_stock_with_timed_captions('), 6)
        helper_body = src.split('def _composite_stock_with_timed_captions(', 1)[1].split('\ndef ', 1)[0]
        self.assertGreaterEqual(helper_body.count('"-an"'), 2)
        self.assertNotIn('overlay_upgraded.png', src)
        self.assertNotIn('_repair_{iter_num}_ov.png', src)


class Wan22TelemetryAndEngineClassificationTests(unittest.TestCase):
    def test_wan22_timeout_telemetry_and_effective_engine_classification(self):
        from pathlib import Path
        src = Path('studio/render_episode.py').read_text(encoding='utf-8')
        # 1) ZeroGPU stream timeout must give cold/queued A10G enough headroom (>=150s)
        self.assertTrue('stream_timeout_sec=150' in src, 'stream_timeout_sec=150 missing')
        # 2) Effective engine classification must count ai_video_gen_flux_wan22_zerogpu / kaggle_t4 as AI scenic/video (not engine_c_motion_board!)
        self.assertTrue('ai_video_gen_' in src, 'ai_video_gen_ classification missing')
        # 3) qa_report must persist scene_engines and wan22_telemetry to D1 so Salma & Khalid can audit actual engine usage
        self.assertTrue('"scene_engines": scene_engines_used' in src, 'scene_engines missing from qa_report')
        self.assertTrue('"wan22_telemetry": wan22_telemetry' in src, 'wan22_telemetry missing from qa_report')
        # 4) Missing HF_TOKEN when ai_video_gen is requested must emit explicit warning + optional Kaggle T4 fallback
        self.assertTrue('HF_TOKEN_MISSING' in src, 'HF_TOKEN_MISSING telemetry missing')
        self.assertTrue('call_kaggle_t4_batch_worker' in src, 'Kaggle T4 fallback missing')
