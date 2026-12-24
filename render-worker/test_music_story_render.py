import os
import unittest

os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "test-secret")
os.environ.setdefault("MUSIC_STORY_PROJECT_ID", "11111111-1111-4111-8111-111111111111")

from music_story_render import validate_project


USER_ID = "22222222-2222-4222-8222-222222222222"
PROJECT_ID = os.environ["MUSIC_STORY_PROJECT_ID"]
PREFIX = f"{USER_ID}/{PROJECT_ID}/"


def project(duration, lengths):
    scenes = []
    cursor = 0.0
    for index, seconds in enumerate(lengths):
        scenes.append({
            "number": index + 1,
            "start_seconds": cursor,
            "seconds": seconds,
            "clip_storage_path": PREFIX + f"flow-clips/scene-{index + 1}.mp4",
        })
        cursor += seconds
    return {
        "user_id": USER_ID,
        "audio_storage_path": PREFIX + "audio/song.mp3",
        "duration_seconds": duration,
        "storyboard_data": scenes,
    }


class MusicStoryValidationTests(unittest.TestCase):
    def test_valid_full_ten_second_clips_and_short_final_clip(self):
        duration, scenes, audio = validate_project(project(25.5, [10, 10, 5.5]))
        self.assertEqual(duration, 25.5)
        self.assertEqual(len(scenes), 3)
        self.assertTrue(audio.endswith("audio/song.mp3"))

    def test_valid_fractional_final_clip_under_one_second(self):
        duration, scenes, _ = validate_project(project(20.4, [10, 10, 0.4]))
        self.assertAlmostEqual(sum(scene["seconds"] for scene in scenes), duration)

    def test_rejects_missing_scene(self):
        with self.assertRaisesRegex(RuntimeError, "Jumlah adegan"):
            validate_project(project(25.5, [10, 10]))

    def test_rejects_missing_clip(self):
        data = project(20, [10, 10])
        data["storyboard_data"][1]["clip_storage_path"] = ""
        with self.assertRaisesRegex(RuntimeError, "Video adegan 2"):
            validate_project(data)

    def test_rejects_path_outside_user_project_folder(self):
        data = project(10, [10])
        data["storyboard_data"][0]["clip_storage_path"] = "someone-else/project/video.mp4"
        with self.assertRaisesRegex(RuntimeError, "Lokasi video adegan 1 tidak valid\\."):
            validate_project(data)

    def test_rejects_gaps_between_scenes(self):
        data = project(20, [10, 10])
        data["storyboard_data"][1]["start_seconds"] = 11
        with self.assertRaisesRegex(RuntimeError, "tidak berurutan"):
            validate_project(data)


if __name__ == "__main__":
    unittest.main()
