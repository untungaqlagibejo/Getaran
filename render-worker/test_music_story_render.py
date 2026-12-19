import os
import unittest

os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "test-key")

from music_story_render import build_ffmpeg_command, safe_stem


class MusicStoryRenderTests(unittest.TestCase):
    def test_eight_scene_timeline_uses_seven_crossfades_and_full_audio(self):
        scenes = [f"/tmp/scene-{i}.mp4" for i in range(8)]
        durations = [30.0] * 8
        command = build_ffmpeg_command(scenes, durations, "/tmp/song.mp3", "/tmp/final.mp4", 240.0)
        graph = command[command.index("-filter_complex") + 1]
        self.assertEqual(graph.count("xfade=transition=fade"), 7)
        self.assertIn("offset=30.000", graph)
        self.assertIn("offset=210.000", graph)
        self.assertIn("atrim=duration=240.000", graph)
        self.assertIn("crop=1920:1080", graph)
        self.assertIn("setpts=PTS-STARTPTS,fps=30", graph)
        self.assertNotIn("settb=AVTB", graph)
        self.assertEqual(command.count("-stream_loop"), 8)
        self.assertIn("1050k", command)
        self.assertIn("1150k", command)
        self.assertIn("96k", command)

    def test_four_minute_song_uses_twenty_four_independent_ten_second_clips(self):
        clips = [f"/tmp/clip-{i:02d}.mp4" for i in range(24)]
        durations = [10.0] * 24
        command = build_ffmpeg_command(clips, durations, "/tmp/song.mp3", "/tmp/final.mp4", 240.0)
        graph = command[command.index("-filter_complex") + 1]
        self.assertEqual(graph.count("xfade=transition=fade"), 23)
        self.assertIn("offset=10.000", graph)
        self.assertIn("offset=120.000", graph)
        self.assertIn("offset=230.000", graph)
        self.assertIn("atrim=duration=240.000", graph)
        self.assertEqual(command.count("-stream_loop"), 24)

    def test_legacy_five_scene_timeline_remains_supported(self):
        scenes = [f"/tmp/scene-{i}.mp4" for i in range(5)]
        durations = [50.0, 50.0, 50.0, 50.0, 40.0]
        command = build_ffmpeg_command(scenes, durations, "/tmp/song.mp3", "/tmp/final.mp4", 240.0)
        graph = command[command.index("-filter_complex") + 1]
        self.assertEqual(graph.count("xfade=transition=fade"), 4)
        self.assertIn("offset=50.000", graph)
        self.assertIn("offset=200.000", graph)
        self.assertIn("atrim=duration=240.000", graph)
        self.assertEqual(command.count("-stream_loop"), 5)

    def test_five_clip_test_render_uses_first_fifty_seconds_of_audio(self):
        clips = [f"/tmp/test-clip-{i:02d}.mp4" for i in range(5)]
        durations = [10.0] * 5
        command = build_ffmpeg_command(clips, durations, "/tmp/song.mp3", "/tmp/test.mp4", 50.0)
        graph = command[command.index("-filter_complex") + 1]
        self.assertEqual(command.count("-stream_loop"), 5)
        self.assertEqual(graph.count("xfade=transition=fade"), 4)
        self.assertIn("atrim=duration=50.000", graph)
        self.assertIn("-t", command)
        self.assertIn("50.000", command)

    def test_safe_output_filename_uses_simple_slug(self):
        self.assertEqual(safe_stem("KITA PERNAH SEINDAH ITU"), "kita-pernah-seindah-itu")

    def test_single_scene_has_no_crossfade(self):
        command = build_ffmpeg_command(["/tmp/scene.mp4"], [12.0], "/tmp/song.mp3", "/tmp/out.mp4", 12.0)
        graph = command[command.index("-filter_complex") + 1]
        self.assertNotIn("xfade=", graph)
        self.assertIn("atrim=duration=12.000", graph)


if __name__ == "__main__":
    unittest.main()
