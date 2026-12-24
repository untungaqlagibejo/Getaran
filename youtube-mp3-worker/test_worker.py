import os
import unittest

os.environ.setdefault("SUPABASE_URL","https://example.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY","test-key")

from worker import checked_youtube_url, clean_filename


class YoutubeMp3WorkerTests(unittest.TestCase):
    def test_accepts_youtube_watch_url(self):
        url="https://www.youtube.com/watch?v=abcdefghijk"
        self.assertEqual(checked_youtube_url(url),url)

    def test_accepts_short_url(self):
        url="https://youtu.be/abcdefghijk"
        self.assertEqual(checked_youtube_url(url),url)

    def test_rejects_non_youtube_host(self):
        with self.assertRaises(RuntimeError):
            checked_youtube_url("https://example.com/video")

    def test_rejects_non_http_scheme(self):
        with self.assertRaises(RuntimeError):
            checked_youtube_url("file:///etc/passwd")

    def test_sanitizes_output_filename(self):
        self.assertEqual(clean_filename("Lagu Favorit / 2026"),"Lagu-Favorit-2026.mp3")


if __name__=="__main__":
    unittest.main()
