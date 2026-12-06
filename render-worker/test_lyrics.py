import unittest

from lyrics import align_lyrics_with_transcript


class LyricsAlignmentTests(unittest.TestCase):
    def test_corrects_recognized_spelling_and_keeps_timing(self):
        source = [
            {"text": "Aku", "start": 0.2, "end": 0.5},
            {"text": "mencintai", "start": 0.6, "end": 1.0},
            {"text": "mu", "start": 1.0, "end": 1.2},
        ]
        result = align_lyrics_with_transcript("Aku mencintaimu", source, 2.0)
        self.assertEqual([item["text"] for item in result], ["Aku", "mencintaimu"])
        self.assertEqual(result[1]["start"], 0.6)
        self.assertEqual(result[1]["end"], 1.2)

    def test_keeps_a_distinct_sung_word_for_manual_review(self):
        source = [
            {"text": "Aku", "start": 0.0, "end": 0.2},
            {"text": "rindu", "start": 0.3, "end": 0.6},
            {"text": "kamu", "start": 0.7, "end": 1.0},
        ]
        result = align_lyrics_with_transcript("Aku cinta kamu", source, 1.5)
        self.assertEqual([item["text"] for item in result], ["Aku", "rindu", "kamu"])
        self.assertTrue(result[1]["needs_review"])

    def test_keeps_repeated_and_extra_sung_words(self):
        source = [
            {"text": "Aku", "start": 0.0, "end": 0.2},
            {"text": "kan", "start": 0.2, "end": 0.35},
            {"text": "selalu", "start": 0.4, "end": 0.7},
            {"text": "selalu", "start": 0.8, "end": 1.1},
            {"text": "sayang", "start": 1.2, "end": 1.5},
        ]
        result = align_lyrics_with_transcript("Aku selalu sayang", source, 2.0)
        self.assertEqual([item["text"] for item in result], ["Aku", "kan", "selalu", "selalu", "sayang"])
        self.assertTrue(result[1]["needs_review"])

    def test_fills_lyric_gap_and_marks_it_for_review(self):
        source = [
            {"text": "Aku", "start": 0.0, "end": 0.2},
            {"text": "sayang", "start": 0.8, "end": 1.0},
        ]
        result = align_lyrics_with_transcript("Aku masih sayang", source, 1.5)
        self.assertEqual([item["text"] for item in result], ["Aku", "masih", "sayang"])
        self.assertTrue(result[1]["needs_review"])
        self.assertGreaterEqual(result[1]["start"], result[0]["end"])
        self.assertLessEqual(result[1]["end"], result[2]["start"])

    def test_does_not_fill_long_instrumental_gap(self):
        source = [
            {"text": "Aku", "start": 0.0, "end": 0.2},
            {"text": "kamu", "start": 4.0, "end": 4.2},
        ]
        result = align_lyrics_with_transcript("Aku cinta kamu", source, 5.0)
        self.assertEqual([item["text"] for item in result], ["Aku", "kamu"])

    def test_does_not_invent_lyrics_without_vocal_evidence(self):
        result = align_lyrics_with_transcript("Aku masih di sini", [], 4.0)
        self.assertEqual(result, [])


if __name__ == "__main__":
    unittest.main()
