import unittest

from shorts import select_seven_hook_segments, _crop_x_expression


class ShortsHookSelectionTests(unittest.TestCase):
    def test_selects_seven_distinct_15_to_30_second_windows(self):
        words = []
        sentence = [
            "Jangan", "pernah", "menyerah", "karena", "hidup",
            "selalu", "memberi", "kesempatan", "baru", "kepadamu.",
        ]
        for sentence_index in range(40):
            sentence_start = sentence_index * 4.0
            for word_index, token in enumerate(sentence):
                start = sentence_start + word_index * 0.4
                words.append({
                    "text": token,
                    "start": start,
                    "end": start + 0.32,
                })

        clips = select_seven_hook_segments(words, 160.0)

        self.assertEqual(len(clips), 7)
        for clip in clips:
            self.assertGreaterEqual(clip["duration"], 15.0)
            self.assertLessEqual(clip["duration"], 30.0)
            self.assertGreater(clip["word_count"], 0)
        for previous, current in zip(clips, clips[1:]):
            self.assertGreaterEqual(current["start"], previous["end"])

    def test_falls_back_to_seven_distinct_windows_with_sparse_transcript(self):
        words = []
        for index in range(24):
            start = index * 4.5
            words.append({
                "text": "rindu" if index % 2 == 0 else "kembali",
                "start": start,
                "end": start + 0.5,
            })

        clips = select_seven_hook_segments(words, 110.0)

        self.assertEqual(len(clips), 7)
        for clip in clips:
            self.assertEqual(clip["duration"], 15.0)
        for previous, current in zip(clips, clips[1:]):
            self.assertGreaterEqual(current["start"], previous["end"])

    def test_smart_crop_expression_tracks_between_positions(self):
        expression = _crop_x_expression([(0.0, 100.0), (5.0, 300.0), (10.0, 200.0)])
        self.assertIn("if(lt(t,5.000)", expression)
        self.assertIn("if(lt(t,10.000)", expression)
        self.assertIn("min(iw-ow", expression)

    def test_rejects_short_source_without_repeated_time(self):
        words = []
        for index in range(80):
            start = index * 0.5
            words.append({"text": "kata", "start": start, "end": start + 0.35})
        with self.assertRaises(RuntimeError):
            select_seven_hook_segments(words, 40.0)


if __name__ == "__main__":
    unittest.main()
