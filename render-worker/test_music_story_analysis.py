import tempfile
import unittest
from pathlib import Path

import numpy as np
import soundfile as sf

from music_story_analysis import analyze_audio_features, manual_lyrics_segments, split_long_transcript_segments, score_emotions, summarize_story, validate_transcript_quality

class MusicStoryAnalysisTests(unittest.TestCase):
    def test_indonesian_heartbreak(self):
        emotion, scores = score_emotions("Aku kehilangan kamu, sendiri dalam luka dan air mata")
        self.assertEqual(emotion, "heartbreak")
        self.assertGreater(scores["heartbreak"], 0)

    def test_rejects_corrupted_javanese_transcription(self):
        transcript = [{"start": 0.0, "end": 8.0, "text": "ᴌİ āāṭ cánha ᴀĺŠčté ༀā Ṣã"}]
        with self.assertRaisesRegex(RuntimeError, "tidak wajar"):
            validate_transcript_quality(transcript, "jw", 0.84)

    def test_accepts_normal_javanese_latin_transcription(self):
        transcript = [{"start": 0.0, "end": 8.0, "text": "Aku tresna sliramu nganti tekan pungkasan"}]
        result = validate_transcript_quality(transcript, "jw", 0.84)
        self.assertEqual(result["check"], "passed")

    def test_rejects_low_confidence_javanese_transcription(self):
        transcript = [
            {"start": 0.0, "end": 8.0, "text": "suara umba asat gara laut gitul",
             "avg_logprob": -1.35, "compression_ratio": 1.2, "no_speech_prob": 0.1},
            {"start": 8.0, "end": 16.0, "text": "Eleng senbiyen tarangkol",
             "avg_logprob": -1.22, "compression_ratio": 1.1, "no_speech_prob": 0.1},
            {"start": 16.0, "end": 24.0, "text": "Tapi mestim boblen janik",
             "avg_logprob": -1.18, "compression_ratio": 1.1, "no_speech_prob": 0.1},
        ]
        with self.assertRaisesRegex(RuntimeError, "confidence"):
            validate_transcript_quality(transcript, "jw", 0.82)

    def test_accepts_high_confidence_javanese_transcription(self):
        transcript = [
            {"start": 0.0, "end": 8.0, "text": "Aku tresna sliramu",
             "avg_logprob": -0.35, "compression_ratio": 1.1, "no_speech_prob": 0.05},
            {"start": 8.0, "end": 16.0, "text": "nganti tekan pungkasan",
             "avg_logprob": -0.42, "compression_ratio": 1.0, "no_speech_prob": 0.04},
            {"start": 16.0, "end": 24.0, "text": "eling marang janji",
             "avg_logprob": -0.38, "compression_ratio": 1.1, "no_speech_prob": 0.06},
        ]
        result = validate_transcript_quality(transcript, "jw", 0.84)
        self.assertEqual(result["check"], "passed")
        self.assertEqual(result["scored_segment_count"], 3)

    def test_hope(self):
        emotion, scores = score_emotions("Aku percaya pada harapan dan mimpi esok hari")
        self.assertEqual(emotion, "hope")
        self.assertGreater(scores["hope"], 0)

    def test_librosa_extracts_audio_profile_from_wave(self):
        sample_rate = 22050
        time_axis = np.arange(sample_rate * 3, dtype=np.float32) / sample_rate
        signal = 0.2 * np.sin(2 * np.pi * 220 * time_axis)
        with tempfile.TemporaryDirectory() as folder:
            audio_path = Path(folder) / "sample.wav"
            sf.write(audio_path, signal, sample_rate)
            result = analyze_audio_features(audio_path, 3.0)
        self.assertEqual(len(result["sections"]), 1)
        self.assertIn("tempo_bpm", result)
        self.assertIn(result["sections"][0]["energy"], {"lembut", "sedang", "kuat"})

    def test_manual_lyrics_are_distributed_across_song_duration(self):
        transcript = manual_lyrics_segments("Baris pertama\nBaris kedua\nBaris ketiga", 90.0)
        self.assertEqual(len(transcript), 3)
        self.assertEqual(transcript[0]["text"], "Baris pertama")
        self.assertEqual(transcript[0]["start"], 0.0)
        self.assertEqual(transcript[-1]["end"], 90.0)
        self.assertAlmostEqual(transcript[1]["start"], 30.0, places=2)

    def test_manual_single_paragraph_is_split_into_timed_phrases(self):
        lyrics = "Aku wis tau ngrasakne jerune kedanan ngrasakne bundase kelaran nangisi ning ra ketaran aku ngiyani omongmu seng kesel jalani"
        transcript = manual_lyrics_segments(lyrics, 60.0)
        self.assertGreater(len(transcript), 1)
        self.assertLessEqual(max(len(item["text"].split()) for item in transcript), 6)
        self.assertEqual(transcript[0]["start"], 0.0)
        self.assertEqual(transcript[-1]["end"], 60.0)
        self.assertNotEqual(transcript[0]["text"], transcript[-1]["text"])

    def test_long_automatic_transcript_is_split_for_scene_timing(self):
        transcript = [{
            "start": 0.0, "end": 60.0,
            "text": "Aku wis tau ngrasakne jerune kedanan ngrasakne bundase kelaran nangisi ning ra ketaran aku ngiyani omongmu",
            "avg_logprob": -0.3, "compression_ratio": 1.1, "no_speech_prob": 0.05,
        }]
        parts = split_long_transcript_segments(transcript)
        self.assertGreater(len(parts), 1)
        self.assertLessEqual(max(len(item["text"].split()) for item in parts), 6)
        self.assertEqual(parts[0]["start"], 0.0)
        self.assertEqual(parts[-1]["end"], 60.0)
        self.assertNotEqual(parts[0]["text"], parts[-1]["text"])

    def test_manual_lyrics_reject_empty_text(self):
        with self.assertRaisesRegex(RuntimeError, "Lirik manual kosong"):
            manual_lyrics_segments("  \n  ", 60.0)

    def test_timed_lyrics_and_audio_drive_scenes(self):
        transcript = [
            {"start": 0.0, "end": 8.0, "text": "Aku masih merindukanmu dan menunggu"},
            {"start": 12.0, "end": 19.0, "text": "Kini aku bangkit dan punya harapan"},
        ]
        audio = [
            {"number": 1, "start_seconds": 0.0, "end_seconds": 10.0, "energy": "lembut", "texture": "hangat", "tempo": "lambat"},
            {"number": 2, "start_seconds": 10.0, "end_seconds": 20.0, "energy": "kuat", "texture": "terang", "tempo": "sedang"},
        ]
        synopsis, scenes, lyrics, theme, _ = summarize_story(transcript, audio, 20.0)
        self.assertIn("hybrid cinematic", synopsis)
        self.assertEqual(len(scenes), 2)
        self.assertIn("merindukanmu", scenes[0]["lyric_excerpt"])
        self.assertIn("harapan", scenes[1]["lyric_excerpt"])
        self.assertIn("kuat", scenes[1]["visual_direction"])
        self.assertIn("Aku masih merindukanmu", lyrics)

if __name__ == "__main__":
    unittest.main()
