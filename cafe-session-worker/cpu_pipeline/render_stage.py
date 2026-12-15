#!/usr/bin/env python3
"""CPU-only Cafe Session stage compositor.

Keeps both supplied character reference images visible on one fixed 16:9 cafe
stage for the complete song. This is a deterministic still-image compositor,
not an AI animation or lip-sync model.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from pathlib import Path

from analyze_audio import analyze


WIDTH, HEIGHT, FPS = 1920, 1080, 30


def run(cmd: list[str]) -> str:
    p = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode:
        raise RuntimeError(p.stderr[-3500:] or "FFmpeg gagal.")
    return p.stdout.strip()


def probe_duration(audio: Path) -> float:
    value = run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(audio)
    ])
    duration = float(value)
    if duration <= 0:
        raise RuntimeError("Durasi audio tidak valid.")
    return duration


def build_filter() -> str:
    # The two source images are contained, never stretched or swapped.
    # Both are present in every frame; only the stage lighting is decorative.
    return (
        "[0:v]drawbox=x=0:y=0:w=1920:h=1080:color=0x111827:t=fill,"
        "drawbox=x=0:y=790:w=1920:h=290:color=0x302337:t=fill,"
        "drawbox=x=0:y=786:w=1920:h=8:color=0xd6a85f@0.8:t=fill,"
        "drawbox=x=180:y=0:w=90:h=790:color=0xb58bd0@0.10:t=fill,"
        "drawbox=x=1650:y=0:w=90:h=790:color=0xd6a85f@0.10:t=fill[bg];"
        "[1:v]scale=520:850:force_original_aspect_ratio=decrease,"
        "format=rgba,pad=520:850:(ow-iw)/2:(oh-ih)/2:color=0x00000000[c1];"
        "[2:v]scale=520:850:force_original_aspect_ratio=decrease,"
        "format=rgba,pad=520:850:(ow-iw)/2:(oh-ih)/2:color=0x00000000[c2];"
        "[bg][c1]overlay=x=330:y=80:shortest=1[tmp];"
        "[tmp][c2]overlay=x=1070:y=80:shortest=1,format=yuv420p[v]"
    )


def render(audio: Path, character_one: Path, character_two: Path,
           output: Path, title: str) -> dict:
    for item, label in ((audio, "Audio"), (character_one, "Foto personel 1"),
                        (character_two, "Foto personel 2")):
        if not item.is_file():
            raise FileNotFoundError(f"{label} tidak ditemukan: {item}")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError("FFmpeg dan ffprobe wajib tersedia di PATH.")
    duration = probe_duration(audio)
    output.parent.mkdir(parents=True, exist_ok=True)

    command = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "lavfi", "-i",
        f"color=c=#111827:s={WIDTH}x{HEIGHT}:r={FPS}:d={duration:.3f}",
        "-loop", "1", "-framerate", str(FPS), "-i", str(character_one),
        "-loop", "1", "-framerate", str(FPS), "-i", str(character_two),
        "-i", str(audio),
        "-filter_complex", build_filter(),
        "-map", "[v]", "-map", "3:a:0",
        "-t", f"{duration:.3f}",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
        "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
        str(output)
    ]
    run(command)

    timeline_path = output.with_suffix(".timeline.json")
    timeline = analyze(audio, title, timeline_path)
    result = {
        "schema": "getaran.cafe-session.cpu-render.v1",
        "title": title.strip() or audio.stem,
        "video": str(output),
        "timeline": str(timeline_path),
        "width": WIDTH,
        "height": HEIGHT,
        "fps": FPS,
        "duration_seconds": round(duration, 3),
        "both_characters_visible_for_full_song": True,
        "uses_gpu": False,
        "ai_animation": False,
        "lip_sync": False,
        "lyrics_scene_matching": False,
        "audio_analysis": timeline["analysis"]
    }
    output.with_suffix(".render.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Buat video panggung kafe 16:9 dari MP3 dan dua foto, tanpa GPU.")
    parser.add_argument("--audio", required=True, help="File MP3/WAV lagu")
    parser.add_argument("--person-1", required=True, help="Foto personel pertama")
    parser.add_argument("--person-2", required=True, help="Foto personel kedua")
    parser.add_argument("--title", default="", help="Judul lagu")
    parser.add_argument("--output", default="cafe-session-draft.mp4")
    args = parser.parse_args()
    result = render(Path(args.audio), Path(args.person_1), Path(args.person_2),
                    Path(args.output), args.title)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
