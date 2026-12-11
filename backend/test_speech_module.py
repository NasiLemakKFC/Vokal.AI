import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import speech_module as sm


class SpeechModuleTests(unittest.TestCase):
    def test_build_transcript_strips_fillers_but_keeps_raw(self):
        words = [
            {"word": "Um,", "start": 0.0, "end": 0.2},
            {"word": "I", "start": 0.2, "end": 0.4},
            {"word": "built", "start": 0.4, "end": 0.7},
            {"word": "it", "start": 0.7, "end": 0.9},
            {"word": "lah.", "start": 0.9, "end": 1.2},
        ]
        t = sm.build_transcript(words)
        self.assertEqual(t["raw_text"], "Um, I built it lah.")
        self.assertEqual(t["clean_text"], "I built it.")
        self.assertEqual(t["duration_sec"], 1.2)

    def test_detect_fillers_handles_english_manglish_contextual_like_and_soft(self):
        words = [
            {"word": "Um,", "start": 0.0, "end": 0.2},
            {"word": "actually", "start": 0.2, "end": 0.5},
            {"word": "I", "start": 0.5, "end": 0.6},
            {"word": "like", "start": 0.6, "end": 0.8},
            {"word": "teamwork,", "start": 0.8, "end": 1.1},
            {"word": "like", "start": 1.15, "end": 1.35},  # follows comma -> filler
            {"word": "you", "start": 1.4, "end": 1.5},
            {"word": "know", "start": 1.5, "end": 1.7},
            {"word": "lah.", "start": 1.7, "end": 1.9},
        ]
        res = sm.detect_fillers(words)
        self.assertEqual(res["total"], 4)  # um, like (filler), you know, lah
        self.assertEqual(res["manglish_total"], 1)
        self.assertEqual(res["breakdown"]["like"], 1)
        self.assertEqual(res["breakdown"]["actually"], 1)

    def test_detect_pauses_and_fluency_score_caps(self):
        words = [
            {"word": "Start", "start": 0.0, "end": 0.4},
            {"word": "middle", "start": 1.1, "end": 1.5},   # 0.7s natural pause
            {"word": "end", "start": 4.0, "end": 4.4},      # 2.5s long pause
        ]
        pauses = sm.detect_pauses(words)
        self.assertEqual(pauses["natural_pause_count"], 1)
        self.assertEqual(pauses["long_pause_count"], 1)
        self.assertEqual(pauses["longest_pause_sec"], 2.5)

        ideal = sm.fluency_score(filler_rate=0.0, long_pauses=0, wpm=140.0)
        self.assertEqual(ideal["score"], 100)

        capped = sm.fluency_score(filler_rate=50.0, long_pauses=10, wpm=20.0)
        self.assertEqual(capped["score"], 0)
        self.assertEqual(capped["penalties"], {"filler": 40, "pause": 30, "speaking_rate": 30})

    def test_speaking_rate_excludes_fillers(self):
        words = [
            {"word": "Um", "start": 0.0, "end": 1.0},
            {"word": "I", "start": 1.0, "end": 2.0},
            {"word": "debugged", "start": 2.0, "end": 30.0},
        ]
        self.assertEqual(sm.speaking_rate(words), 4.0)

    def test_preprocess_audio_timeout_raises_runtime_error(self):
        with patch("shutil.which", return_value="ffmpeg"), patch(
            "subprocess.run", side_effect=subprocess.TimeoutExpired(cmd="ffmpeg", timeout=30)
        ):
            with self.assertRaises(RuntimeError):
                sm.preprocess_audio("fake.webm")

    def test_whisper_decoding_guardrails(self):
        opts = sm.CONFIG["whisper_options"]
        self.assertFalse(opts["condition_on_previous_text"])
        self.assertNotIn("hallucination_silence_threshold", opts)
        self.assertIsNone(sm.CONFIG["hotwords"])
        self.assertGreaterEqual(opts["vad_parameters"]["threshold"], 0.4)
        self.assertGreaterEqual(opts["vad_parameters"]["min_silence_duration_ms"], 1000)

    def test_transcribe_splits_vad_chunks_with_exact_pause_offsets(self):
        import os
        import tempfile
        import types
        import numpy as np
        import soundfile as sf

        sr = 16000
        # 1s tone + 2.5s silence + 1s tone = 4.5s total
        t = np.linspace(0, 1.0, sr, endpoint=False, dtype=np.float32)
        tone = (0.15 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
        audio = np.concatenate([tone, np.zeros(int(2.5 * sr), dtype=np.float32), tone])
        fd, wav_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        sf.write(wav_path, audio, sr)

        calls = []

        class FakeModel:
            def transcribe(self, chunk_audio, **kwargs):
                calls.append((len(chunk_audio), kwargs.get("vad_filter")))
                word_text = "first" if len(calls) == 1 else "second"
                w = types.SimpleNamespace(word=f" {word_text}", start=0.1, end=0.5)
                seg = types.SimpleNamespace(words=[w])
                info = types.SimpleNamespace(duration=len(chunk_audio) / sr)
                return [seg], info

        fake_chunks = [
            {"start": 0, "end": sr},
            {"start": int(3.5 * sr), "end": int(4.5 * sr)},
        ]
        try:
            with patch.object(sm, "_get_model", return_value=(FakeModel(), "cpu")), patch(
                "faster_whisper.vad.get_speech_timestamps", return_value=fake_chunks
            ):
                res = sm.transcribe(wav_path)
            self.assertEqual(len(calls), 2)
            self.assertTrue(all(vad_flag is False for _, vad_flag in calls))
            self.assertEqual([w["word"] for w in res["words"]], ["first", "second"])
            self.assertEqual(res["words"][0]["start"], 0.1)
            self.assertEqual(res["words"][1]["start"], 3.6)
            pauses = sm.detect_pauses(res["words"])
            self.assertEqual(pauses["long_pause_count"], 1)
            self.assertGreaterEqual(pauses["longest_pause_sec"], 2.5)
        finally:
            Path(wav_path).unlink(missing_ok=True)

    def test_prepare_audio_for_whisper_is_conservative(self):
        import os
        import tempfile
        import numpy as np
        import soundfile as sf

        sr = 16000
        t = np.linspace(0, 1.0, sr, endpoint=False, dtype=np.float32)

        # Normal-level speech (RMS ~0.07) should pass through untouched.
        normal = (0.10 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
        fd1, normal_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd1)
        # Quiet speech (RMS ~0.01) should be boosted modestly (<= 5x) without clipping.
        quiet = (0.014 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
        fd2, quiet_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd2)
        norm_out = quiet_path
        try:
            sf.write(normal_path, normal, sr)
            self.assertEqual(sm.prepare_audio_for_whisper(normal_path), normal_path)

            sf.write(quiet_path, quiet, sr)
            norm_out = sm.prepare_audio_for_whisper(quiet_path)
            self.assertNotEqual(norm_out, quiet_path)
            boosted, _ = sf.read(norm_out, dtype="float32")
            max_gain = float(np.max(np.abs(boosted)) / np.max(np.abs(quiet)))
            self.assertLessEqual(max_gain, 5.05)
            self.assertLess(float(np.max(np.abs(boosted))), 0.85)
        finally:
            for p in {normal_path, quiet_path, norm_out}:
                Path(p).unlink(missing_ok=True)

    def test_prepare_audio_boosts_very_quiet_speech_even_with_click_spike(self):
        import os
        import tempfile
        import numpy as np
        import soundfile as sf

        sr = 16000
        t = np.linspace(0, 2.0, 2 * sr, endpoint=False, dtype=np.float32)
        # Very quiet speech (~0.0014 RMS) plus a brief 10ms desk/mouse click spike
        very_quiet = (0.002 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
        very_quiet[1000:1160] = 0.65
        fd, wav_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        norm_out = wav_path
        try:
            sf.write(wav_path, very_quiet, sr)
            norm_out = sm.prepare_audio_for_whisper(wav_path)
            self.assertNotEqual(norm_out, wav_path, "Very quiet speech with brief click should still be boosted")
            boosted, _ = sf.read(norm_out, dtype="float32")
            # Speech portion (away from click) should be noticeably boosted
            orig_speech_rms = float(np.sqrt(np.mean(very_quiet[4000:] ** 2)))
            boosted_speech_rms = float(np.sqrt(np.mean(boosted[4000:] ** 2)))
            self.assertGreater(boosted_speech_rms, orig_speech_rms * 4.0)
        finally:
            for p in {wav_path, norm_out}:
                Path(p).unlink(missing_ok=True)

    def test_transcribe_recovers_modulated_speech_when_vad_returns_empty_but_skips_silence(self):
        import os
        import tempfile
        import types
        import numpy as np
        import soundfile as sf

        sr = 16000
        t = np.linspace(0, 1.0, sr, endpoint=False, dtype=np.float32)
        # 0.5s silence + 1.0s modulated tone (simulates soft voice with dynamic range > 10dB)
        modulated = np.concatenate([
            np.zeros(sr // 2, dtype=np.float32),
            (0.03 * np.sin(2 * np.pi * 220 * t)).astype(np.float32),
        ])
        silence = np.zeros(sr, dtype=np.float32)

        fd1, mod_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd1)
        fd2, sil_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd2)

        calls = []

        class FakeModel:
            def transcribe(self, chunk_audio, **kwargs):
                calls.append(kwargs)
                w = types.SimpleNamespace(word=" hello", start=0.1, end=0.4)
                seg = types.SimpleNamespace(words=[w])
                info = types.SimpleNamespace(duration=len(chunk_audio) / sr)
                return [seg], info

        try:
            sf.write(mod_path, modulated, sr)
            sf.write(sil_path, silence, sr)

            with patch.object(sm, "_get_model", return_value=(FakeModel(), "cpu")), patch(
                "faster_whisper.vad.get_speech_timestamps", return_value=[]
            ):
                sil_res = sm.transcribe(sil_path)
                self.assertEqual(sil_res["words"], [], "Dead silence must never trigger Whisper decode")
                self.assertEqual(len(calls), 0)

                mod_res = sm.transcribe(mod_path)
                self.assertEqual([w["word"] for w in mod_res["words"]], ["hello"])
                self.assertEqual(len(calls), 1)
        finally:
            Path(mod_path).unlink(missing_ok=True)
            Path(sil_path).unlink(missing_ok=True)

    def test_classify_empty_transcript_reason_is_specific(self):
        silent_msg = sm.classify_empty_transcript_reason(
            {"rms_max": 0.0001, "rms_p95": 0.00005, "dynamic_range_db": 0.0}
        )
        self.assertIn("silent", silent_msg.lower())

        quiet_msg = sm.classify_empty_transcript_reason(
            {"rms_max": 0.008, "rms_p95": 0.002, "dynamic_range_db": 15.0}
        )
        self.assertIn("too quiet", quiet_msg.lower())

        unclear_msg = sm.classify_empty_transcript_reason(
            {"rms_max": 0.12, "rms_p95": 0.04, "dynamic_range_db": 22.0}
        )
        self.assertIn("noise suppression", unclear_msg.lower())


if __name__ == "__main__":
    unittest.main()
