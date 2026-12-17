#!/usr/bin/env python3
"""One-clip Sync Labs lip-sync proof for GETARAN Cafe Session.

This is deliberately isolated from the production Cafe Session renderer.
It processes exactly one 8-second female-vocalist Flow clip and one 8-second
audio excerpt, then writes a local MP4 for GitHub Actions to publish as an artifact.
No GPU, Colab, Supabase schema changes, or production render-job mutation.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import quote

import requests

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SECRET_KEY"]
SYNC_API_KEY = os.environ["SYNC_API_KEY"]
BUCKET = "gv-cafe-session-assets"
SYNC_BASE = "https://api.sync.so/v2"


def run(cmd: list[str]) -> str:
    p = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode:
        raise RuntimeError(p.stderr[-3000:] or "FFmpeg command failed.")
    return p.stdout.strip()


def supabase_headers() -> dict[str, str]:
    return {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}


def load_job(job_id: str) -> dict:
    response = requests.get(
        f"{SUPABASE_URL}/rest/v1/gv_cafe_render_jobs",
        headers=supabase_headers(),
        params={"id": f"eq.{job_id}", "select": "id,user_id,title,audio_path,clip_paths"},
        timeout=60,
    )
    response.raise_for_status()
    rows = response.json()
    if not rows:
        raise RuntimeError(f"Render job {job_id} tidak ditemukan.")
    return rows[0]


def storage_download(object_path: str, destination: Path) -> None:
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{quote(object_path, safe='/')}"
    response = requests.get(url, headers=supabase_headers(), timeout=900)
    response.raise_for_status()
    destination.write_bytes(response.content)


def create_lipsync(video_path: Path, audio_path: Path, idempotency_key: str) -> Path:
    headers = {
        "x-api-key": SYNC_API_KEY,
        "Idempotency-Key": idempotency_key,
    }
    with video_path.open("rb") as video, audio_path.open("rb") as audio:
        response = requests.post(
            f"{SYNC_BASE}/generate",
            headers=headers,
            data={"model": "lipsync-2"},
            files={
                "video": (video_path.name, video, "video/mp4"),
                "audio": (audio_path.name, audio, "audio/wav"),
            },
            timeout=300,
        )
    if response.status_code not in (200, 201):
        raise RuntimeError(
            f"Sync Labs menolak permintaan ({response.status_code}): {response.text[:1800]}"
        )
    generation = response.json()
    generation_id = generation.get("id")
    if not generation_id:
        raise RuntimeError(f"Sync Labs tidak mengembalikan generation ID: {generation}")

    print(f"Sync Labs generation: {generation_id}", flush=True)
    deadline = time.monotonic() + 30 * 60
    while time.monotonic() < deadline:
        status_response = requests.get(
            f"{SYNC_BASE}/generate/{generation_id}",
            headers={"x-api-key": SYNC_API_KEY},
            timeout=60,
        )
        status_response.raise_for_status()
        state = status_response.json()
        status = str(state.get("status", "")).upper()
        print(f"Sync Labs status: {status}", flush=True)
        if status == "COMPLETED":
            output_url = state.get("outputUrl")
            if not output_url:
                raise RuntimeError("Generation selesai tetapi outputUrl kosong.")
            output = Path("sync-labs-lipsync-test.mp4")
            download = requests.get(output_url, timeout=900)
            download.raise_for_status()
            output.write_bytes(download.content)
            if output.stat().st_size < 10_000:
                raise RuntimeError("File hasil terlalu kecil atau kosong.")
            return output
        if status in {"FAILED", "REJECTED", "NO_OP"}:
            raise RuntimeError(
                f"Sync Labs {status}: {state.get('error') or state.get('errorCode') or 'tanpa rincian'}"
            )
        time.sleep(8)
    raise TimeoutError("Menunggu Sync Labs lebih dari 30 menit.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--job-id", required=True)
    parser.add_argument("--audio-start", type=float, required=True,
                        help="Detik awal potongan audio vokal yang akan diuji.")
    parser.add_argument("--confirm-api-usage", action="store_true",
                        help="Konfirmasi eksplisit pemakaian jatah gratis atau biaya API.")
    args = parser.parse_args()

    if not args.confirm_api_usage:
        raise RuntimeError(
            "Dihentikan: jalankan ulang hanya setelah menyetujui pemakaian kuota/biaya API."
        )
    if args.audio_start < 0:
        raise ValueError("--audio-start tidak boleh negatif.")

    job = load_job(args.job_id)
    clip_data = job.get("clip_paths")
    if not isinstance(clip_data, dict):
        raise RuntimeError("Job lama tidak memiliki struktur clip_paths yang dikenali.")
    clips = clip_data.get("clips") or []
    if len(clips) != 5:
        raise RuntimeError("Job harus berisi tepat lima klip Flow.")
    # In the current one-person layout, clip 2 is the female singer/guitarist.
    with __import__("tempfile").TemporaryDirectory(prefix="gv-sync-test-") as tmp:
        root = Path(tmp)
        source_video = root / "vocalist-flow.mp4"
        source_audio = root / "song-audio"
        audio_excerpt = root / "vocal-excerpt.wav"
        storage_download(clips[1], source_video)
        storage_download(job["audio_path"], source_audio)

        audio_duration = float(run([
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(source_audio)
        ]))
        if args.audio_start + 8.0 > audio_duration + 0.05:
            raise RuntimeError(
                f"Potongan 8 detik melewati durasi audio ({audio_duration:.2f}s)."
            )

        normalized_video = root / "vocalist-8s.mp4"
        run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(source_video), "-t", "8",
            "-vf", "fps=25,scale=1280:720:force_original_aspect_ratio=decrease,"
                   "pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p",
            "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
            str(normalized_video),
        ])
        run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", f"{args.audio_start:.3f}", "-i", str(source_audio),
            "-t", "8", "-af", "apad=pad_dur=8", "-ar", "16000", "-ac", "1",
            "-c:a", "pcm_s16le", str(audio_excerpt),
        ])
        start_ms = int(round(args.audio_start * 1000))
        result = create_lipsync(
            normalized_video, audio_excerpt,
            f"gv-cafe-cpu-test-{job['id']}-{start_ms}",
        )
        destination = Path("sync-labs-lipsync-test.mp4")
        destination.write_bytes(result.read_bytes())
        print(f"OUTPUT={destination.resolve()}", flush=True)
        print(f"TITLE={job.get('title') or 'Cafe Session'}", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
