#!/usr/bin/env python3
"""CPU-only audio analysis for the separate Cafe Session pipeline.

This module does not generate AI character motion or transcribe lyrics. It creates
a beat/energy timeline that a later renderer can use without touching the legacy
five-Flow-clip renderer.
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


def run(cmd: list[str]) -> str:
    proc = subprocess.run(cmd, check=False, text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE)
    if proc.returncode:
        raise RuntimeError(proc.stderr[-2500:] or "Perintah gagal: " + " ".join(cmd))
    return proc.stdout.strip()


def decode_audio(source: Path, target: Path, sample_rate: int = 11025) -> None:
    if not shutil.which("ffmpeg"):
        raise RuntimeError("FFmpeg belum terpasang. Pasang FFmpeg lalu ulangi.")
    run(["ffmpeg", "-y", "-v", "error", "-i", str(source), "-vn", "-ac", "1",
         "-ar", str(sample_rate), "-sample_fmt", "s16", str(target)])


def read_pcm(path: Path) -> tuple[array.array, int]:
    with wave.open(str(path), "rb") as wav:
        if wav.getnchannels() != 1 or wav.getsampwidth() != 2:
            raise RuntimeError("Audio sementara harus mono PCM 16-bit.")
        rate = wav.getframerate()
        samples = array.array("h", wav.readframes(wav.getnframes()))
    if samples.itemsize != 2:
        raise RuntimeError("Platform ini tidak mendukung sampel PCM 16-bit.")
    return samples, rate


def window_energy(samples: array.array, rate: int, window_seconds: float = 0.25) -> list[float]:
    size = max(1, int(rate * window_seconds))
    result = []
    for start in range(0, len(samples), size):
        chunk = samples[start:start + size]
        if not chunk:
            continue
        # RMS normalized to 0..1; array values are signed 16-bit PCM.
        square_mean = sum(int(x) * int(x) for x in chunk) / len(chunk)
        result.append(math.sqrt(square_mean) / 32768.0)
    return result


def estimate_bpm(energy: list[float], hop_seconds: float) -> tuple[float | None, float | None]:
    if len(energy) < 16:
        return None, None
    mean = sum(energy) / len(energy)
    centered = [x - mean for x in energy]
    # Search plausible 60..180 BPM; energy envelope autocorrelation.
    min_lag = max(1, int(60.0 / (180.0 * hop_seconds)))
    max_lag = min(len(centered) // 2, int(60.0 / (60.0 * hop_seconds)))
    best_lag, best_score = None, float("-inf")
    for lag in range(min_lag, max_lag + 1):
        score = sum(centered[i] * centered[i - lag] for i in range(lag, len(centered)))
        if score > best_score:
            best_lag, best_score = lag, score
    if not best_lag:
        return None, None
    bpm = 60.0 / (best_lag * hop_seconds)
    # Confidence is deliberately heuristic, not a probability.
    baseline = sum(centered[i] * centered[i] for i in range(len(centered))) or 1e-12
    confidence = max(0.0, min(1.0, (best_score / baseline) * 4.0))
    return round(bpm, 1), round(confidence, 3)


def find_beats(energy: list[float], hop: float, bpm: float | None) -> list[float]:
    if not energy or not bpm:
        return []
    period = 60.0 / bpm
    # Use the strongest energy onset in each estimated beat neighbourhood.
    beats = []
    t = 0.0
    while t < len(energy) * hop:
        center = int(t / hop)
        lo, hi = max(0, center - 2), min(len(energy), center + 3)
        if hi > lo:
            peak = max(range(lo, hi), key=lambda i: energy[i])
            beat_time = peak * hop
            if not beats or beat_time - beats[-1] > period * 0.55:
                beats.append(round(beat_time, 3))
        t += period
    return beats


def make_sections(energy: list[float], hop: float, duration: float) -> list[dict]:
    if not energy:
        return [{"start": 0.0, "end": round(duration, 3), "energy": "unknown"}]
    # Smooth coarse 2-second blocks, then mark sustained energy changes.
    block = max(1, round(2.0 / hop))
    values = [sum(energy[i:i + block]) / len(energy[i:i + block])
              for i in range(0, len(energy), block)]
    sections = []
    start_block = 0
    for i in range(1, len(values)):
        prev = sum(values[max(0, i - 3):i]) / len(values[max(0, i - 3):i])
        curr = sum(values[i:min(len(values), i + 3)]) / len(values[i:min(len(values), i + 3)])
        if abs(curr - prev) >= 0.12 and (i - start_block) * 2.0 >= 8.0:
            sections.append((start_block * 2.0, min(duration, i * 2.0),
                             sum(values[start_block:i]) / max(1, i - start_block)))
            start_block = i
    sections.append((start_block * 2.0, duration,
                     sum(values[start_block:]) / max(1, len(values) - start_block)))
    result = []
    for idx, (start, end, level) in enumerate(sections):
        label = "high" if level >= 0.22 else "medium" if level >= 0.09 else "soft"
        result.append({"index": idx + 1, "start": round(start, 3),
                       "end": round(end, 3), "energy": label})
    return result


def analyze(audio: Path, title: str, output: Path) -> dict:
    if not audio.is_file():
        raise FileNotFoundError(f"File audio tidak ditemukan: {audio}")
    with tempfile.TemporaryDirectory(prefix="gv-cafe-cpu-") as tmp:
        pcm = Path(tmp) / "audio.wav"
        decode_audio(audio, pcm)
        samples, rate = read_pcm(pcm)
    duration = len(samples) / rate
    hop = 0.25
    energy = window_energy(samples, rate, hop)
    bpm, confidence = estimate_bpm(energy, hop)
    beats = find_beats(energy, hop, bpm)
    result = {
        "schema": "getaran.cafe-session.cpu-timeline.v1",
        "title": title.strip() or audio.stem,
        "source_audio": audio.name,
        "duration_seconds": round(duration, 3),
        "analysis": {
            "method": "CPU RMS energy envelope and autocorrelation",
            "estimated_bpm": bpm,
            "tempo_confidence_heuristic": confidence,
            "lyrics_transcribed": False,
            "vocal_activity_detected": False
        },
        "beat_times_seconds": beats,
        "sections": make_sections(energy, hop, duration),
        "notes": [
            "Timeline ini menganalisis tempo dan dinamika audio, bukan mengenali lirik.",
            "Belum menghasilkan animasi karakter atau lip-sync.",
            "Renderer ini terpisah dari Cafe Session lama yang memakai lima klip Flow."
        ]
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Analisis audio Cafe Session tanpa GPU.")
    parser.add_argument("--audio", required=True, help="Path file MP3/WAV")
    parser.add_argument("--title", default="", help="Judul lagu")
    parser.add_argument("--output", default="cafe-session-timeline.json")
    args = parser.parse_args()
    result = analyze(Path(args.audio), args.title, Path(args.output))
    print(json.dumps({
        "output": str(Path(args.output)),
        "duration_seconds": result["duration_seconds"],
        "estimated_bpm": result["analysis"]["estimated_bpm"],
        "section_count": len(result["sections"]),
        "beat_count": len(result["beat_times_seconds"])
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
