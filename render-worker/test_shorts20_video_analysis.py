import os
import sys
import types
import unittest

os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("MUSIC_STORY_PROJECT_ID", "test-project")

def stub_module(name, **attributes):
    module = types.ModuleType(name)
    for key, value in attributes.items():
        setattr(module, key, value)
    sys.modules[name] = module
    return module

class UnusedWhisperModel:
    pass

stub_module("torch", inference_mode=lambda: None, Tensor=type)
stub_module("PIL", Image=types.SimpleNamespace(open=None))
stub_module("faster_whisper", WhisperModel=UnusedWhisperModel)
stub_module("transformers", BlipForConditionalGeneration=object, BlipProcessor=object)

import shorts20_video_analysis as worker

class Shorts20AnalysisTests(unittest.TestCase):
    def test_javanese_latin_transcript_passes_quality_gate(self):
        rows = [{"text": "Aku tresna sliramu nganti tekan pungkasan",
                 "avg_logprob": -0.2, "compression_ratio": 1.1}]
        result = worker.validate_transcript_quality(rows, "jw", 0.8)
        self.assertEqual(result["check"], "passed")
        self.assertGreater(result["latin_letter_ratio"], 0.98)

    def test_corrupted_non_latin_transcript_is_rejected(self):
        rows = [{"text": "වවවවවවවවවවවවවවවවවවවවවවවවවව",
                 "avg_logprob": -0.1, "compression_ratio": 1.0}]
        with self.assertRaisesRegex(RuntimeError, "Transkripsi Whisper rusak"):
            worker.validate_transcript_quality(rows, "jw", 0.8)

    def test_repeated_character_hallucination_is_rejected(self):
        rows = [{"text": "aaaaaaaaaaaaaaaaaaaaaaaa",
                 "avg_logprob": -0.1, "compression_ratio": 1.0}]
        with self.assertRaisesRegex(RuntimeError, "pengulangan karakter"):
            worker.validate_transcript_quality(rows, "id", 0.9)

    def test_twenty_segments_have_distinct_audio_lengths(self):
        segments = worker.build_segments(292.9, "test-project")
        durations = [item["duration_seconds"] for item in segments]
        self.assertEqual(len(segments), 20)
        self.assertTrue(all(10 <= value <= 20 for value in durations))
        self.assertGreaterEqual(len(set(durations)), 4)
        self.assertLessEqual(segments[-1]["end_seconds"], 292.9)

if __name__ == "__main__":
    unittest.main()
