#!/usr/bin/env python3
"""CPU-only first-pass analyzer for GV Music Story.

Produces an honest, editable timeline from an audio file. It estimates tempo,
beat/onset candidates and energy changes. Lyrics are retained as unsynced lines:
accurate word/line alignment requires a separate alignment stage and must not
be fabricated from the audio envelope.
"""
from __future__ import annotations

import argparse
import array
import json
import math
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any


def run(command: list[str]) -> str:
    proc = subprocess.run(command, capture_output=True, text=True, check=False)
    if proc.returncode:
        raise RuntimeError(proc.stderr[-3000:] or "Command failed: " + " ".join(command))
    return proc.stdout.strip()


def decode_audio(source: Path, target: Path, sample_rate: int = 11025) -> None:
    if not shutil.which("ffmpeg"):
        raise RuntimeError("FFmpeg is required. Install FFmpeg and retry.")
    run([
        "ffmpeg", "-y", "-v", "error", "-i", str(source), "-vn",
        "-ac", "1", "-ar", str(sample_rate), "-c:a", "pcm_s16le", str(target)
    ])


def read_pcm(path: Path) -> tuple[array.array, int]:
    with wave.open(str(path), "rb") as audio:
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2:
            raise ValueError("Decoded audio must be mono 16-bit PCM.")
        rate = audio.getframerate()
        samples = array.array("h", audio.readframes(audio.getnframes()))
    if samples.itemsize != 2:
        raise RuntimeError("Unsupported platform integer size for PCM samples.")
    return samples, rate


def frame_features(samples: array.array, rate: int, window: float) -> tuple[list[float], list[float]]:
    size = max(1, int(rate * window))
    rms_values: list[float] = []
    flux_values: list[float] = []
    previous = 0.0
    for start in range(0, len(samples), size):
        chunk = samples[start:start + size]
        if not chunk:
            continue
        mean_square = sum(int(v) * int(v) for v in chunk) / len(chunk)
        rms = math.sqrt(mean_square) / 32768.0
        rms_values.append(rms)
        # Positive energy rise is a lightweight onset novelty signal.
        flux_values.append(max(0.0, rms - previous))
        previous = rms
    return rms_values, flux_values


def estimate_tempo(onsets: list[float], hop: float) -> tuple[float | None, float | None]:
    if len(onsets) < 24:
        return None, None
    mean = sum(onsets) / len(onsets)
    values = [v - mean for v in onsets]
    low = max(1, int(60.0 / (180.0 * hop)))
    high = min(len(values) // 2, int(60.0 / (60.0 * hop)))
    if high < low:
        return None, None
    scores = []
    for lag in range(low, high + 1):
        score = sum(values[i] * values[i - lag] for i in range(lag, len(values)))
        scores.append((score, lag))
    score, lag = max(scores)
    bpm = 60.0 / (lag * hop)
    # Fold half/double-time estimates into a conventional range.
    while bpm < 70:
        bpm *= 2
    while bpm > 160:
        bpm /= 2
    total = sum(v * v for v in values) or 1e-12
    confidence = max(0.0, min(1.0, score / total * 4.0))
    return round(bpm, 1), round(confidence, 3)


def detect_beats(onsets: list[float], hop: float, bpm: float | None) -> list[float]:
    if not onsets or not bpm:
        return []
    period = 60.0 / bpm
    # Pick the strongest onset near each expected beat. This is a guide, not
    # sample-accurate beat tracking; the timeline remains editable.
    beats: list[float] = []
    t = 0.0
    duration = len(onsets) * hop
    while t < duration:
        center = int(t / hop)
        radius = max(1, int(0.12 / hop))
        lo, hi = max(0, center - radius), min(len(onsets), center + radius + 1)
        peak = max(range(lo, hi), key=lambda i: onsets[i]) if hi > lo else center
        candidate = peak * hop
        if not beats or candidate - beats[-1] >= period * 0.55:
            beats.append(round(candidate, 3))
        t += period
    return beats


def energy_sections(rms: list[float], hop: float, duration: float) -> list[dict[str, Any]]:
    if not rms:
        return [{"start": 0.0, "end": round(duration, 3), "energy": "unknown", "mean_rms": 0.0}]
    block_frames = max(1, round(2.0 / hop))
    blocks = [
        sum(rms[i:i + block_frames]) / len(rms[i:i + block_frames])
        for i in range(0, len(rms), block_frames)
    ]
    # Mark only sustained changes; avoid creating a cut on every transient.
    boundaries = [0]
    last = 0
    for i in range(3, len(blocks) - 2):
        before = sum(blocks[max(0, i - 3):i]) / len(blocks[max(0, i - 3):i])
        after = sum(blocks[i:i + 3]) / len(blocks[i:i + 3])
        if abs(after - before) >= 0.035 and i - last >= 4:
            boundaries.append(i)
            last = i
    boundaries.append(len(blocks))
    result = []
    for index, (a, b) in enumerate(zip(boundaries, boundaries[1:]), start=1):
        value = sum(blocks[a:b]) / max(1, b - a)
        label = "high" if value >= 0.22 else "medium" if value >= 0.09 else "soft"
        result.append({
            "index": index,
            "start": round(a * block_frames * hop, 3),
            "end": round(min(duration, b * block_frames * hop), 3),
            "energy": label,
            "mean_rms": round(value, 4),
        })
    return result


def split_lyrics(lyrics: str) -> list[dict[str, Any]]:
    lines = [line.strip() for line in lyrics.replace("\r", "").split("\n") if line.strip()]
    return [
        {"index": i, "text": line, "start": None, "end": None, "timing_status": "needs_alignment"}
        for i, line in enumerate(lines, start=1)
    ]


def analyze(audio: Path, lyrics: str = "", title: str = "", output: Path | None = None) -> dict[str, Any]:
    if not audio.is_file():
        raise FileNotFoundError(f"Audio file not found: {audio}")
    with tempfile.TemporaryDirectory(prefix="gv-music-story-") as tmp:
        wav_path = Path(tmp) / "decoded.wav"
        decode_audio(audio, wav_path)
        samples, rate = read_pcm(wav_path)

    duration = len(samples) / rate
    hop = 0.25
    rms, onsets = frame_features(samples, rate, hop)
    bpm, confidence = estimate_tempo(onsets, hop)
    beats = detect_beats(onsets, hop, bpm)
    result: dict[str, Any] = {
        "schema": "getaran.music-story.timeline.v1",
        "title": title.strip() or audio.stem,
        "source_audio": audio.name,
        "duration_seconds": round(duration, 3),
        "analysis": {
            "engine": "ffmpeg_pcm_rms_onset_cpu_v1",
            "estimated_bpm": bpm,
            "tempo_confidence_heuristic": confidence,
            "frame_seconds": hop,
            "limitations": [
                "Beat positions are estimates and should be reviewed.",
                "This version does not identify instrument names or separate stems.",
                "Lyrics are not automatically aligned to timestamps.",
                "Emotion and song-section labels require storyboard review."
            ]
        },
        "beat_times_seconds": beats,
        "energy_frames": [
            {"time": round(i * hop, 3), "rms": round(value, 4), "onset": round(onsets[i], 4)}
            for i, value in enumerate(rms)
        ],
        "energy_sections": energy_sections(rms, hop, duration),
        "lyrics": split_lyrics(lyrics),
        "song_sections": [],
        "instrument_events": [],
        "emotion_events": [],
        "review": {
            "status": "analysis_ready_needs_editor_review",
            "required_before_storyboard": [
                "Review beat markers",
                "Align lyric lines to audio",
                "Mark intro, verse, chorus, bridge and outro",
                "Review instrument changes and emotional arc"
            ]
        }
    }
    if output:
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyze a GV Music Story audio file on CPU.")
    parser.add_argument("--audio", required=True, help="Input MP3/WAV file")
    parser.add_argument("--lyrics-file", default="", help="Optional UTF-8 text file containing lyrics")
    parser.add_argument("--title", default="", help="Song title")
    parser.add_argument("--output", default="music-story-timeline.json", help="Output JSON path")
    args = parser.parse_args()
    lyrics = Path(args.lyrics_file).read_text(encoding="utf-8") if args.lyrics_file else ""
    result = analyze(Path(args.audio), lyrics, args.title, Path(args.output))
    print(json.dumps({
        "output": args.output,
        "duration_seconds": result["duration_seconds"],
        "estimated_bpm": result["analysis"]["estimated_bpm"],
        "beat_count": len(result["beat_times_seconds"]),
        "lyric_lines": len(result["lyrics"]),
        "review_status": result["review"]["status"]
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
