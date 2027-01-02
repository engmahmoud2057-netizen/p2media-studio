#!/usr/bin/env python3
"""Unit & acoustic-safety tests for P2Media AGT-06 Halal Cinema Soundscape & Foley Engine."""
from __future__ import annotations

import struct
import sys
import tempfile
import unittest
import wave
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import numpy as np

from studio.halal_foley_engine import (
    SUPPORTED_HALAL_AMBIENT_SOUNDS,
    SUPPORTED_HALAL_FOLEY_CUES,
    _compute_sidechain_duck_curve,
    contains_forbidden_music_token,
    extract_chapter_subshot_foley_cues,
    infer_halal_ambient_from_description,
    is_audio_free_of_musical_tones,
    mix_halal_soundscape_under_voice_wav,
    normalize_halal_ambient_sound,
    normalize_halal_foley_cue,
    synthesize_halal_ambient_stereo_f32,
    synthesize_halal_foley_cue_stereo,
    synthesize_halal_natural_ambience_wav,
)
from studio.render_episode import mix_halal_ambience_under_voice_wav


class TestHalalFoleyEngine(unittest.TestCase):
    def test_strict_zero_music_fail_closed_banlist(self) -> None:
        banned_inputs = [
            "background_music", "piano_soft", "oud_melody", "guitar", "nasheed_chant",
            "synth_pad", "ambient_flute", "cinematic_violin", "soft_chimes", "tibetan_bowl",
            "gentle_drum_beat", "lofi_study", "موسيقى هادئة", "عزف عود شرقي", "نشيد إسلامي", "أغنية",
        ]
        for bad in banned_inputs:
            self.assertTrue(contains_forbidden_music_token(bad), f"Must flag forbidden music token: {bad}")
            self.assertEqual(normalize_halal_ambient_sound(bad), "none", f"Ambient must reject: {bad}")
            self.assertEqual(normalize_halal_foley_cue(bad), "none", f"Foley cue must reject: {bad}")
            self.assertEqual(infer_halal_ambient_from_description(bad), "none", f"Inference must reject: {bad}")

    def test_free_text_halal_scene_descriptions_map_accurately(self) -> None:
        self.assertEqual(normalize_halal_ambient_sound("quiet cairo morning kitchen tea"), "tea_cafe_quiet")
        self.assertEqual(normalize_halal_ambient_sound("صوت مطر خفيف على الشباك"), "rain")
        self.assertEqual(normalize_halal_ambient_sound("stone mosque courtyard breeze"), "courtyard_air")
        self.assertEqual(normalize_halal_ambient_sound("carpenter woodworking workshop"), "workshop_craft")
        self.assertEqual(normalize_halal_ambient_sound("desert night sand breeze"), "desert_breeze")
        self.assertEqual(normalize_halal_ambient_sound("walking footsteps on gravel path"), "footsteps_walk")
        self.assertEqual(normalize_halal_foley_cue("soft air transition whoosh"), "air_whoosh")
        self.assertEqual(normalize_halal_foley_cue("pouring hot tea in glass cup"), "tea_pour")
        self.assertEqual(normalize_halal_foley_cue("pen writing on paper"), "pen_write")

    def test_fft_spectral_guard_rejects_music_and_passes_all_natural_foley(self) -> None:
        sr = 24000
        t = np.arange(int(sr * 2.5), dtype=np.float32) / float(sr)

        # 1) Musical C-major chord with overtones -> MUST REJECT!
        chord = (
            0.35 * np.sin(2.0 * np.pi * 261.63 * t)
            + 0.30 * np.sin(2.0 * np.pi * 329.63 * t)
            + 0.25 * np.sin(2.0 * np.pi * 392.00 * t)
            + 0.12 * np.sin(2.0 * np.pi * 523.25 * t)
        ).astype(np.float32)
        ok_chord, stats_chord = is_audio_free_of_musical_tones(chord, sample_rate=sr)
        self.assertFalse(ok_chord, f"Musical chord MUST fail spectral zero-music guard: {stats_chord}")

        # 2) Sustained flute/ney-like 440Hz + harmonics -> MUST REJECT!
        flute = (
            0.55 * np.sin(2.0 * np.pi * 440.0 * t)
            + 0.22 * np.sin(2.0 * np.pi * 880.0 * t)
            + 0.08 * np.sin(2.0 * np.pi * 1320.0 * t)
        ).astype(np.float32)
        ok_flute, stats_flute = is_audio_free_of_musical_tones(flute, sample_rate=sr)
        self.assertFalse(ok_flute, f"Flute harmonic stack MUST fail spectral zero-music guard: {stats_flute}")

        # 3) ALL 16 synthesized non-silent Halal natural soundscapes MUST PASS spectral guard!
        for amb in sorted(SUPPORTED_HALAL_AMBIENT_SOUNDS - {"none"}):
            st = synthesize_halal_ambient_stereo_f32(amb, 2.2, seed=19, sample_rate=sr)
            self.assertIsNotNone(st)
            self.assertEqual(st.ndim, 2)
            self.assertEqual(st.shape[1], 2)
            self.assertTrue(np.all(np.isfinite(st)))
            # True stereo decorrelation (L != R)
            side_energy = float(np.std(st[:, 0] - st[:, 1]))
            self.assertGreater(side_energy, 0.005, f"Ambience '{amb}' must have true stereo width (L!=R)")
            clean_ok, stats = is_audio_free_of_musical_tones(st, sample_rate=sr)
            self.assertTrue(clean_ok, f"Natural ambience '{amb}' falsely tripped music guard: {stats}")

    def test_all_12_momentary_foley_cues_render_cleanly(self) -> None:
        sr = 24000
        for cue in sorted(SUPPORTED_HALAL_FOLEY_CUES - {"none"}):
            arr = synthesize_halal_foley_cue_stereo(cue, sample_rate=sr, seed=77)
            self.assertIsNotNone(arr, f"Cue '{cue}' returned None")
            self.assertEqual(arr.ndim, 2)
            self.assertEqual(arr.shape[1], 2)
            self.assertGreater(arr.shape[0], int(0.15 * sr))
            self.assertTrue(np.all(np.isfinite(arr)))
            self.assertLessEqual(float(np.max(np.abs(arr))), 0.99)

    def test_broadcast_sidechain_voice_ducking_and_momentary_cue_on_silence(self) -> None:
        sr = 24000
        dur = 2.4
        n = int(sr * dur)
        half = n // 2

        # Active speech-like broadband signal in first half, natural pause in second half
        rng = np.random.default_rng(123)
        voice = np.zeros((n, 2), dtype=np.float32)
        voice[:half, 0] = rng.uniform(-0.35, 0.35, size=half)
        voice[:half, 1] = voice[:half, 0]

        duck = _compute_sidechain_duck_curve(voice, sr, duck_db=-4.5)
        mean_during_speech = float(np.mean(duck[int(0.2 * sr) : int(1.0 * sr)]))
        mean_during_pause = float(np.mean(duck[int(1.6 * sr) : int(2.2 * sr)]))
        self.assertLess(
            mean_during_speech,
            mean_during_pause - 0.25,
            f"Sidechain ducking must lower bed during speech ({mean_during_speech:.3f}) vs pause ({mean_during_pause:.3f})",
        )

        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            # Test 1: Mix full stereo ambience + momentary cue with sidechain ducking
            v_wav = td_p / "voice_mix.wav"
            pcm = np.clip(voice * 32767.0, -32767, 32767).astype("<i2").tobytes()
            with wave.open(str(v_wav), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm)

            res = mix_halal_soundscape_under_voice_wav(
                v_wav,
                ambient_sound="tea_cafe_quiet",
                foley_cue="tea_pour",
                duration_sec=dur,
                work_dir=td_p,
                ambient_gain_db=-22.0,
                sfx_gain_db=-15.0,
                seed=9,
                allow_cc0_fetch=False,
            )
            self.assertTrue(res["applied"])
            self.assertEqual(res["ambient"], "tea_cafe_quiet")
            self.assertEqual(res["foley_cue"], "tea_pour")
            self.assertTrue(res["sidechain_ducking"])

            # Test 2: Momentary cue ONLY on an intentionally silent ambient_sound="none" scene!
            v_sil = td_p / "voice_cue_only.wav"
            with wave.open(str(v_sil), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm)
            res2 = mix_halal_soundscape_under_voice_wav(
                v_sil,
                ambient_sound="none",
                foley_cue="air_whoosh",
                duration_sec=dur,
                work_dir=td_p,
                seed=12,
                allow_cc0_fetch=False,
            )
            self.assertTrue(res2["applied"])
            self.assertEqual(res2["ambient"], "none")
            self.assertEqual(res2["foley_cue"], "air_whoosh")
            self.assertFalse(res2["sidechain_ducking"])

            # Test 3: Backward-compatible wrapper in render_episode.py rejects music fail-closed
            v_mus = td_p / "voice_music_blocked.wav"
            with wave.open(str(v_mus), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm)
            blocked = mix_halal_ambience_under_voice_wav(
                v_mus, "piano_soft", dur, td_p, foley_cue="oud_melody", sound_query_en="background music violin"
            )
            self.assertIsNone(blocked)

            # Test 4: High-level voice + loud SFX never clips beyond int16 bounds
            v_hot = td_p / "voice_hot.wav"
            hot_pcm = struct.pack("<2h", 31500, -31500) * sr
            with wave.open(str(v_hot), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(hot_pcm)
            ok_hot = mix_halal_ambience_under_voice_wav(
                v_hot, "rain", 1.0, td_p, gain_db=-18.0, foley_cue="wood_knock", sfx_gain_db=-10.0, seed=5
            )
            self.assertEqual(ok_hot, "rain")
            w_out = synthesize_halal_natural_ambience_wav("night_crickets", 1.4, td_p / "crickets.wav", seed=3)
            self.assertIsNotNone(w_out)
            self.assertTrue(w_out.exists() and w_out.stat().st_size > 20_000)

    def test_longform_subshot_and_timeline_foley_cues_and_zozo_pop_alias(self) -> None:
        # Zozo / character-episode safe non-musical aliases
        self.assertEqual(normalize_halal_foley_cue("pop"), "water_drop")
        self.assertEqual(normalize_halal_foley_cue("whoosh"), "air_whoosh")

        # Long-Form multi-shot chapter (60s across 3 sub_shots with proportional scaling + music rejection)
        chapter = {
            "sub_shots": [
                {"shot_type": "cinema_plate", "seconds": 10.0, "foley_cue": "breath_swell"},
                {"shot_type": "map_duel", "seconds": 20.0, "foley_cue": "paper_flip"},
                {"shot_type": "cinema_plate", "seconds": 30.0, "foley_cue": "piano_melody"},  # MUST be blocked!
            ],
            "foley_cues": [
                {"cue": "air_whoosh", "at_sec": 30.0, "gain_db": -16.0},
            ],
        }
        cues = extract_chapter_subshot_foley_cues(chapter, chapter_duration_sec=60.0)
        names = [c[0] for c in cues]
        self.assertIn("breath_swell", names)
        self.assertIn("paper_flip", names)
        self.assertIn("air_whoosh", names)
        self.assertEqual(len(cues), 3, "Music sub_shot cue must be rejected fail-closed")
        # Shot 2 starts at exact 10.0s boundary
        paper_at = next(at for nm, at, _ in cues if nm == "paper_flip")
        self.assertAlmostEqual(paper_at, 10.0, places=2)

        # Mix multiple timed cues into a 4.0s chapter WAV
        sr = 24000
        dur = 4.0
        n = int(sr * dur)
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            ch_wav = td_p / "long_chapter.wav"
            zeros = np.zeros((n, 2), dtype=np.int16).tobytes()
            with wave.open(str(ch_wav), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(zeros)
            res = mix_halal_soundscape_under_voice_wav(
                ch_wav,
                ambient_sound="desert_breeze",
                foley_cue="breath_swell",
                extra_foley_cues=[("paper_flip", 1.5, -15.0), ("air_whoosh", 3.0, -16.0)],
                duration_sec=dur,
                work_dir=td_p,
                seed=21,
                allow_cc0_fetch=False,
            )
            self.assertTrue(res["applied"])
            self.assertEqual(res["ambient"], "desert_breeze")
            self.assertEqual(res["cues_applied"], ["breath_swell", "paper_flip", "air_whoosh"])


if __name__ == "__main__":
    unittest.main()
