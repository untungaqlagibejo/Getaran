import tempfile
import unittest
from pathlib import Path

import numpy as np
import soundfile as sf

from music_story_analysis import analyze_audio_features, score_emotions, summarize_story, validate_transcript_quality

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
