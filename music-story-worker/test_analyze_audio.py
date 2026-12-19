import unittest
from pathlib import Path

from analyze_audio import energy_sections, estimate_tempo, split_lyrics


class MusicStoryAnalyzerTests(unittest.TestCase):
    def test_lyrics_are_not_given_fake_timestamps(self):
        lines = split_lyrics("Baris satu\n\nBaris dua")
        self.assertEqual(len(lines), 2)
        self.assertIsNone(lines[0]["start"])
        self.assertEqual(lines[1]["timing_status"], "needs_alignment")

    def test_empty_energy_is_safe(self):
        sections = energy_sections([], 0.25, 12.0)
        self.assertEqual(sections[0]["start"], 0.0)
        self.assertEqual(sections[0]["end"], 12.0)

    def test_tempo_returns_none_for_too_short_signal(self):
        self.assertEqual(estimate_tempo([0.0] * 10, 0.25), (None, None))


if __name__ == "__main__":
    unittest.main()
