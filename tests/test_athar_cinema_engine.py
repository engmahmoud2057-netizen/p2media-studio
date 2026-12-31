import math
import struct
import sys
import tempfile
import unittest
import wave
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from studio.engines.registry import (
    list_registered_scene_engines,
    run_registered_scene_engine,
)


def _write_test_wav(path: Path, duration_sec: float = 1.6, sample_rate: int = 24000) -> None:
    n_samples = int(duration_sec * sample_rate)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(n_samples):
            val = int(1600 * math.sin(2.0 * math.pi * 220.0 * (i / sample_rate)))
            frames += struct.pack("<h", val)
        wf.writeframes(bytes(frames))


class TestAtharCinemaEngine(unittest.TestCase):
    def test_01_athar_registered_zero_cost_no_gpu(self):
        engines = list_registered_scene_engines(channel_id="tamanina_space")
        by_id = {e["engine_id"]: e for e in engines}
        self.assertIn("athar_cinema", by_id)
        self.assertIn("engine_athar_cinema", by_id)
        self.assertEqual(by_id["athar_cinema"]["cost_usd"], 0.0)
        self.assertFalse(by_id["athar_cinema"]["requires_gpu"])

    def test_02_athar_renders_9x16_short_with_dynamic_3d_relief_map(self):
        with tempfile.TemporaryDirectory() as td:
            out_mp4 = Path(td) / "short_9x16_map.mp4"
            res = run_registered_scene_engine(
                "athar_cinema",
                {
                    "title_ar": "رحلة إلى الشمال بدأت جنوباً",
                    "subtitle_ar": "لماذا اتجه الطريق عكس المتوقع في أول خطوة؟",
                    "athar_fx": "relief_map_turn",
                    "map_waypoints": ["مكّة", "المدينة", "غار ثور"],
                    "duration_sec": 1.2,
                },
                {
                    "channel_id": "tamanina_space",
                    "width": 360,
                    "height": 640,
                    "fps": 24,
                    "output_mp4_path": str(out_mp4),
                    "brand_ar": "مساحة طمأنينة",
                    "accent_hex": "#D9A45B",
                    "bg_hex": "#07141A",
                },
            )
            self.assertTrue(res["ok"], f"Expected 9:16 Athar render ok, got: {res}")
            self.assertTrue(out_mp4.exists() and out_mp4.stat().st_size > 10_000)

    def test_03_athar_renders_16x9_longform_multi_shot_chapter_over_single_audio(self):
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            plate_jpg = td_p / "plate_16x9.jpg"
            img = Image.new("RGB", (640, 360), (24, 48, 68))
            img.save(plate_jpg, "JPEG", quality=88)

            chap_wav = td_p / "chapter_01.wav"
            _write_test_wav(chap_wav, duration_sec=1.8)

            out_mp4 = td_p / "long_16x9_chapter.mp4"
            res = run_registered_scene_engine(
                "engine_athar_cinema",
                {
                    "title_ar": "الفصل الأول: الليلة التي سبقت الفجر",
                    "duration_sec": 1.8,
                    "sub_shots": [
                        {
                            "athar_fx": "celestial_night",
                            "line_ar": "حين تهدأ الأصوات كلها",
                            "hero_ar": "يبدأ الفهم الحقيقي",
                        },
                        {
                            "athar_fx": "god_rays",
                            "image_path": str(plate_jpg),
                            "line_ar": "ومع أول شعاع ضوء",
                            "hero_ar": "تتضح معالم الطريق",
                        },
                    ],
                },
                {
                    "channel_id": "tamanina_space",
                    "width": 640,
                    "height": 360,
                    "fps": 24,
                    "duration_sec": 1.8,
                    "audio_path": str(chap_wav),
                    "output_mp4_path": str(out_mp4),
                    "brand_ar": "وثائقيات طمأنينة",
                    "accent_hex": "#C98A3E",
                    "bg_hex": "#0B1622",
                },
            )
            self.assertTrue(res["ok"], f"Expected 16:9 multi-shot chapter render ok, got: {res}")
            self.assertTrue(out_mp4.exists() and out_mp4.stat().st_size > 12_000)

    def test_04_youtube_payload_injects_chapters_and_excludes_shorts_hashtag_on_longform(self):
        from studio.render_episode import youtube_payload

        long_ep = {
            "channel_id": "tamanina_space",
            "format": "long",
            "title_ar": "وثائقي: الثلاث ليالٍ التي غيّرت مجرى التاريخ",
            "description_ar": "رحلة وثائقية عميقة في التخطيط والتوكل.",
            "computed_youtube_chapters_ar": "00:00 السؤال الذي حيّر المطاردين\n01:15 خطوة نحو الجنوب\n03:05 ثلاث ليالٍ في الغار",
            "seo": {
                "youtube_tags": ["مساحة طمأنينة", "السيرة النبوية", "الهجرة النبوية"],
                "youtube_hashtags": ["#السيرة_النبوية", "#الهجرة", "#shorts", "#مساحة_طمأنينة"],
            },
        }
        payload = youtube_payload(long_ep, {"privacyStatus": "private", "selfDeclaredMadeForKids": False})
        desc = payload["snippet"]["description"]
        self.assertIn("00:00 السؤال الذي حيّر المطاردين", desc)
        self.assertIn("#السيرة_النبوية", desc)
        self.assertNotIn("#shorts", desc.lower())

    def test_05_athar_omni_v3_composable_primitives_9x16_and_16x9_zero_hardcoding(self):
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            plate_jpg = td_p / "omni_plate.jpg"
            Image.new("RGB", (640, 360), (20, 34, 52)).save(plate_jpg, "JPEG", quality=88)

            # 16:9 multi-shot chapter combining ALL 4 Omni V3 employee-directed primitives:
            # force_ratio + map_duel + symbols (crescent/shield/drop) + cinema_plate (pan_right + rain + descent)!
            out_16x9 = td_p / "omni_v3_16x9.mp4"
            res_16 = run_registered_scene_engine(
                "athar_cinema",
                {
                    "title_ar": "تركيب أومني V3 الحر",
                    "duration_sec": 3.2,
                    "sub_shots": [
                        {
                            "shot_type": "force_ratio",
                            "line_ar": "مقارنة عددية حرة",
                            "hero_ar": "٣١٣ أمام ١٠٠٠",
                            "force_ratio": {
                                "left_count": 1000,
                                "right_count": 313,
                                "left_label": "الطرف الأول",
                                "right_label": "الطرف الثاني",
                            },
                        },
                        {
                            "shot_type": "map_duel",
                            "line_ar": "مساران متلاقيان",
                            "hero_ar": "نقطة الالتقاء",
                            "map": {
                                "point_a": [0.56, 0.25],
                                "point_b": [0.52, 0.78],
                                "meet": [0.43, 0.45],
                                "label_a": "المسار أ",
                                "label_b": "المسار ب",
                                "label_meet": "نقطة الالتقاء",
                                "label_dir": "اتجاه الحركة",
                                "compass_deg": 205.0,
                            },
                        },
                        {
                            "shot_type": "symbols",
                            "shape": "shield",
                            "symbol_count": 4,
                            "line_ar": "أربعة مبادئ",
                            "hero_ar": "الصدق والإتقان",
                        },
                        {
                            "shot_type": "cinema_plate",
                            "image_path": str(plate_jpg),
                            "cam": "pan_right",
                            "fx": "rain",
                            "light_x": 0.48,
                            "light_y": 0.18,
                            "line_ar": "مشهد جوي متحرك",
                            "hero_ar": "مطرٌ يثبّت الخطى",
                            "hero_style": "quran",
                        },
                    ],
                },
                {
                    "channel_id": "tamanina_space",
                    "width": 640,
                    "height": 360,
                    "fps": 24,
                    "duration_sec": 3.2,
                    "output_mp4_path": str(out_16x9),
                    "brand_ar": "وثائقيات طمأنينة",
                    "accent_hex": "#D9A45B",
                    "bg_hex": "#07141A",
                },
            )
            self.assertTrue(res_16["ok"], f"Expected 16:9 Omni V3 render ok, got: {res_16}")
            self.assertTrue(out_16x9.exists() and out_16x9.stat().st_size > 15_000)

            # 9:16 Short with cinema_plate descent + symbols crescent
            out_9x16 = td_p / "omni_v3_9x16.mp4"
            res_9 = run_registered_scene_engine(
                "athar_cinema",
                {
                    "title_ar": "سكينة الفجر",
                    "duration_sec": 1.6,
                    "sub_shots": [
                        {
                            "shot_type": "symbols",
                            "shape": "crescent",
                            "symbol_count": 1,
                            "hero_ar": "سكينة قبل الفجر",
                        },
                        {
                            "shot_type": "cinema_plate",
                            "image_path": str(plate_jpg),
                            "cam": "tilt_down",
                            "fx": "descent",
                            "hero_ar": "نور من السماء",
                        },
                    ],
                },
                {
                    "channel_id": "tamanina_space",
                    "width": 360,
                    "height": 640,
                    "fps": 24,
                    "duration_sec": 1.6,
                    "output_mp4_path": str(out_9x16),
                    "brand_ar": "مساحة طمأنينة",
                },
            )
            self.assertTrue(res_9["ok"], f"Expected 9:16 Omni V3 render ok, got: {res_9}")
            self.assertTrue(out_9x16.exists() and out_9x16.stat().st_size > 10_000)


if __name__ == "__main__":
    unittest.main()
