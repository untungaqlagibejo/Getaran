#!/usr/bin/env python3
"""CPU-only Indonesian ASR experiment for GV Music Story (not trained for singing)."""
import argparse
import json
import os
import subprocess
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

import soundfile as sf
import torch
from transformers import AutoModelForCTC, AutoProcessor

MODEL_ID = "Wikidepia/wav2vec2-xls-r-300m-indonesian"
ALLOWED_HOST = "vqxepwpdfcunfdvrmtka.supabase.co"


def download_audio(url: str, destination: Path) -> None:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != ALLOWED_HOST:
        raise ValueError("URL audio harus berupa signed URL HTTPS dari bucket Supabase GETARAN.")
    request = urllib.request.Request(url, headers={"User-Agent": "GV-Music-Story-GitHub-Action"})
    with urllib.request.urlopen(request, timeout=120) as response, destination.open("wb") as output:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            if destination.stat().st_size > 100 * 1024 * 1024:
                raise ValueError("Audio melebihi batas 100 MB.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", default="transcription-output")
    args = parser.parse_args()
    audio_url = os.environ.get("AUDIO_URL", "").strip()
    if not audio_url:
        raise SystemExit("AUDIO_URL belum diisi pada workflow input.")

    torch.set_num_threads(2)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as temp_dir:
        raw_path = Path(temp_dir) / "source-audio"
        wav_path = Path(temp_dir) / "normalized.wav"
        download_audio(audio_url, raw_path)
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(raw_path), "-vn", "-ac", "1", "-ar", "16000",
             "-sample_fmt", "s16", str(wav_path)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE
        )
        audio, sample_rate = sf.read(wav_path, dtype="float32")
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        if sample_rate != 16000:
            raise ValueError("Audio gagal dikonversi ke 16 kHz.")

        processor = AutoProcessor.from_pretrained(MODEL_ID)
        model = AutoModelForCTC.from_pretrained(MODEL_ID).cpu().eval()
        chunk_seconds = 20
        chunk_samples = chunk_seconds * sample_rate
        segments = []

        for start in range(0, len(audio), chunk_samples):
            end = min(len(audio), start + chunk_samples)
            samples = audio[start:end]
            if len(samples) < sample_rate:
                continue
            inputs = processor(samples, sampling_rate=sample_rate, return_tensors="pt", padding=True)
            with torch.inference_mode():
                logits = model(inputs.input_values).logits
            predicted_ids = torch.argmax(logits, dim=-1)
            text = processor.batch_decode(predicted_ids)[0].strip()
            if text:
                segments.append({
                    "start_seconds": round(start / sample_rate, 2),
                    "end_seconds": round(end / sample_rate, 2),
                    "text": text
                })

    lyrics = "\n".join(item["text"] for item in segments)
    (output_dir / "lyrics.txt").write_text(lyrics + ("\n" if lyrics else ""), encoding="utf-8")
    result = {
        "model": MODEL_ID,
        "language": "id",
        "audio_duration_seconds": round(len(audio) / sample_rate, 2),
        "segments": segments,
        "lyrics": lyrics,
        "limitations": [
            "Model dilatih terutama pada percakapan Bahasa Indonesia, bukan nyanyian.",
            "Teks per segmen 20 detik bukan timestamp kata yang presisi.",
            "Musik pengiring, reverb, vokal berlapis, dan artikulasi bernyanyi dapat menurunkan akurasi.",
            "Periksa dan koreksi lirik sebelum menyimpan proyek."
        ]
    }
    (output_dir / "transcription.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print("Transkripsi selesai. Segmen teks:", len(segments))
    print(lyrics[:4000])


if __name__ == "__main__":
    main()
