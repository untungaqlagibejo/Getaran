#!/usr/bin/env python3
"""CPU-only Cafe Session compositor for the paired master character images.

The two supplied images depict the same cafe stage from the same camera.
The renderer joins the LEFT half of person 1 with the RIGHT half of person 2,
so the shared stage/background remains one continuous scene. Both people,
their instruments, outfits, and positions remain fixed for the whole song.
This is a deterministic still-image compositor, not AI animation or lip-sync.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from pathlib import Path

from analyze_audio import analyze

WIDTH, HEIGHT, DEFAULT_FPS = 1920, 1080, 30


def run(cmd: list[str]) -> str:
    p = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode:
        raise RuntimeError(p.stderr[-4500:] or "FFmpeg gagal.")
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


def build_filter(beat_times: list[float]) -> str:
    # The source photos share the same cafe scene and camera framing.
    # Keep the left half of the female guitarist image and right half of
    # the male keyboardist image, then join them into ONE continuous frame.
    filters = [
        f"[0:v]scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
        f"crop={WIDTH}:{HEIGHT},setsar=1[leftsrc];"
        f"[1:v]scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
        f"crop={WIDTH}:{HEIGHT},setsar=1[rightsrc];"
        f"[leftsrc]crop={WIDTH // 2}:{HEIGHT}:0:0[left];"
        f"[rightsrc]crop={WIDTH // 2}:{HEIGHT}:{WIDTH // 2}:0[right];"
        "[left][right]hstack=inputs=2:shortest=1,format=yuv420p[vbase]"
    ]
    input_label = "vbase"
    for index, beat in enumerate(beat_times[:600]):
        start = max(0.0, float(beat))
        end = start + 0.12
        output_label = f"beat{index}"
        filters.append(
            f"[{input_label}]drawbox=x=0:y=1068:w=1920:h=12:"
            f"color=0xf5c76e@0.48:t=fill:"
            f"enable='between(t\\,{start:.3f}\\,{end:.3f})'[{output_label}]"
        )
        input_label = output_label
    filters.append(f"[{input_label}]format=yuv420p[v]")
    return ";".join(filters)


def render(audio: Path, character_one: Path, character_two: Path,
           output: Path, title: str, fps: int = DEFAULT_FPS) -> dict:
    for item, label in ((audio, "Audio"), (character_one, "Foto gitaris perempuan"),
                        (character_two, "Foto keyboardis laki-laki")):
        if not item.is_file():
            raise FileNotFoundError(f"{label} tidak ditemukan: {item}")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError("FFmpeg dan ffprobe wajib tersedia di PATH.")
    if fps < 1 or fps > 60:
        raise ValueError("FPS harus antara 1 dan 60.")

    duration = probe_duration(audio)
    output.parent.mkdir(parents=True, exist_ok=True)
    timeline_path = output.with_suffix(".timeline.json")
    timeline = analyze(audio, title, timeline_path)
    beats = timeline.get("beat_times_seconds", [])

    command = [
        "ffmpeg", "-y", "-v", "error",
        "-loop", "1", "-framerate", str(fps), "-i", str(character_one),
        "-loop", "1", "-framerate", str(fps), "-i", str(character_two),
        "-i", str(audio),
        "-filter_complex", build_filter(beats),
        "-map", "[v]", "-map", "2:a:0",
        "-t", f"{duration:.3f}",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
        "-pix_fmt", "yuv420p", "-r", str(fps),
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
        str(output)
    ]
    run(command)

    result = {
        "schema": "getaran.cafe-session.cpu-render.v3",
        "title": title.strip() or audio.stem,
        "video": str(output),
        "timeline": str(timeline_path),
        "width": WIDTH,
        "height": HEIGHT,
        "fps": fps,
        "duration_seconds": round(duration, 3),
        "composition": "shared-stage-left-half-female-right-half-male",
        "both_characters_visible_for_full_song": True,
        "shared_stage_background_continuous": True,
        "character_positions_fixed": True,
        "beat_synchronized_stage_light": bool(beats),
        "beat_flash_count": min(len(beats), 600),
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
        description="Buat video Cafe Session 16:9 dari MP3 dan dua foto personel, tanpa GPU.")
    parser.add_argument("--audio", required=True, help="File MP3/WAV lagu")
    parser.add_argument("--person-1", required=True, help="Foto gitaris perempuan")
    parser.add_argument("--person-2", required=True, help="Foto keyboardis laki-laki")
    parser.add_argument("--title", default="", help="Judul lagu")
    parser.add_argument("--output", default="cafe-session-draft.mp4")
    parser.add_argument("--fps", type=int, default=DEFAULT_FPS, help="FPS output (1-60)")
    args = parser.parse_args()
    result = render(Path(args.audio), Path(args.person_1), Path(args.person_2),
                    Path(args.output), args.title, args.fps)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
