import unittest
from music_story_analysis import score_emotions, summarize_story

class MusicStoryAnalysisTests(unittest.TestCase):
    def test_indonesian_heartbreak(self):
        emotion, scores = score_emotions("Aku kehilangan kamu, sendiri dalam luka dan air mata")
        self.assertEqual(emotion, "heartbreak")
        self.assertGreater(scores["heartbreak"], 0)

    def test_hope(self):
        emotion, scores = score_emotions("Aku percaya pada harapan dan mimpi esok hari")
        self.assertEqual(emotion, "hope")
        self.assertGreater(scores["hope"], 0)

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
