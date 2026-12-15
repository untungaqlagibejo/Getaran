import os
import sys
import time
import json
import subprocess
from pathlib import Path
from urllib.parse import quote

import requests

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_SECRET_KEY = os.environ["SUPABASE_SECRET_KEY"]
BUCKET = "gv-cafe-session-assets"
LATENTSYNC_DIR = Path(os.environ.get("LATENTSYNC_DIR", "/content/LatentSync"))
LATENTSYNC_PYTHON = os.environ.get("LATENTSYNC_PYTHON", "/content/latentsync-env/bin/python")
if not Path(LATENTSYNC_PYTHON).exists():
    LATENTSYNC_PYTHON = sys.executable

HEADERS = {
    "apikey": SUPABASE_SECRET_KEY,
    "Authorization": f"Bearer {SUPABASE_SECRET_KEY}",
}

def api(method, path, **kwargs):
    response = requests.request(
        method, SUPABASE_URL + path,
        headers={**HEADERS, **kwargs.pop("headers", {})},
        timeout=kwargs.pop("timeout", 1800),
        **kwargs,
    )
    if not response.ok:
        raise RuntimeError(f"Supabase {response.status_code}: {response.text[:1000]}")
    if not response.content:
        return None
    try:
        return response.json()
    except Exception:
        return response.content

def storage_download(path, destination):
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{quote(path, safe='/')}"
    response = requests.get(url, headers=HEADERS, timeout=900)
    if not response.ok:
        raise RuntimeError(f"Download storage gagal ({response.status_code}): {response.text[:500]}")
    destination.write_bytes(response.content)

def storage_upload(path, source):
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{quote(path, safe='/')}"
    with source.open("rb") as stream:
        response = requests.post(
            url,
            headers={**HEADERS, "Content-Type": "video/mp4", "x-upsert": "true"},
            data=stream,
            timeout=1800,
        )
    if not response.ok:
        raise RuntimeError(f"Upload storage gagal ({response.status_code}): {response.text[:800]}")
    return path

def update_job(job_id, fields):
    return api(
        "PATCH",
        f"/rest/v1/gv_cafe_render_jobs?id=eq.{job_id}",
        json=fields,
        headers={"Prefer": "return=minimal", "Content-Type": "application/json"},
    )

def ffmpeg(args):
    result = subprocess.run(args, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        raise RuntimeError(result.stderr[-3000:])
    return result.stdout.strip()

def get_duration(path):
    return float(ffmpeg([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path)
    ]))

def run_inference(video, audio, output):
    command = [
        LATENTSYNC_PYTHON, "-m", "scripts.inference",
        "--unet_config_path", "configs/unet/stage2.yaml",
        "--inference_ckpt_path", "checkpoints/latentsync_unet.pt",
        "--video_path", str(video),
        "--audio_path", str(audio),
        "--video_out_path", str(output),
        "--inference_steps", "20",
        "--guidance_scale", "1.5",
        "--enable_deepcache",
    ]
    env = {**os.environ, "MPLBACKEND": "Agg"}
    result = subprocess.run(command, cwd=str(LATENTSYNC_DIR), env=env, text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if result.returncode or not output.exists() or output.stat().st_size < 10000:
        raise RuntimeError("LatentSync inference gagal:\n" + result.stdout[-5000:])

def claim_next_job():
    rows = api(
        "GET",
        "/rest/v1/gv_cafe_render_jobs?status=eq.processing&lipsync_status=eq.queued"
        "&select=id,user_id,title,audio_path,clip_paths&order=created_at.asc&limit=1",
    )
    if not rows:
        return None
    job = rows[0]
    claimed = api(
        "PATCH",
        f"/rest/v1/gv_cafe_render_jobs?id=eq.{job['id']}&lipsync_status=eq.queued",
        json={"lipsync_status": "processing", "lipsync_progress": 0,
              "lipsync_started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
              "lipsync_error": None},
        headers={"Prefer": "return=representation", "Content-Type": "application/json"},
    )
    return job if claimed else None

def process_job(job):
    job_id = job["id"]
    try:
        clip_data = job["clip_paths"]
        voice_type = clip_data.get("voice_type") if isinstance(clip_data, dict) else None
        if voice_type == "duet":
            # Duet video already contains both singers in three Flow angles.
            # Never spend Colab GPU credits on single-face LatentSync for duet jobs.
            update_job(job_id, {
                "lipsync_status": "skipped",
                "lipsync_progress": 100,
                "lipsync_error": None,
                "lipsync_finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            })
            print(f"[Cafe LipSync] Dilewati untuk duet: {job['title']}", flush=True)
            return
        if voice_type not in ("female", "male"):
            raise RuntimeError("Jenis suara job tidak valid. Pilih Perempuan atau Laki-laki di menu Render.")
        clip_paths = clip_data.get("clips", [])
        if len(clip_paths) != 5:
            raise RuntimeError("Job harus memiliki lima klip Flow.")
        intro_seconds = max(0.0, float(clip_data.get("intro_seconds", 0) or 0))
        with __import__("tempfile").TemporaryDirectory(prefix="gv-lipsync-") as temp:
            root = Path(temp)
            audio = root / "song-audio"
            guitar = root / "guitarist.mp4"
            keyboard = root / "keyboardist.mp4"
            storage_download(job["audio_path"], audio)
            selected = {}
            if voice_type == "female":
                storage_download(clip_paths[1], guitar)
                selected["female"] = guitar
            if voice_type == "male":
                storage_download(clip_paths[2], keyboard)
                selected["male"] = keyboard

            total_duration = get_duration(audio)
            intro_seconds = min(intro_seconds, total_duration)
            outro_seconds = min(8.0, max(0.0, total_duration - intro_seconds))
            vocal_duration = max(0.0, total_duration - intro_seconds - outro_seconds)
            if vocal_duration <= 0:
                raise RuntimeError("Durasi lagu tidak memiliki bagian vokal di antara intro dan penutup instrumental.")
            chunks = []
            chunk_count = int((vocal_duration + 7.999) // 8)
            for index in range(chunk_count):
                start = intro_seconds + index * 8.0
                actual_duration = min(8.0, vocal_duration - index * 8.0)
                chunk_audio = root / f"audio-{index:04d}.wav"
                ffmpeg([
                    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                    "-ss", f"{start:.3f}", "-i", str(audio), "-t", "8",
                    "-af", "apad=pad_dur=8", "-ar", "16000", "-ac", "1",
                    "-c:a", "pcm_s16le", str(chunk_audio),
                ])
                chunk_result = {"duration": actual_duration}
                for singer, source_video in selected.items():
                    output = root / f"{singer}-{index:04d}.mp4"
                    run_inference(source_video, chunk_audio, output)
                    object_path = f"{job['user_id']}/{job_id}/lipsync/{singer}-{index:04d}.mp4"
                    storage_upload(object_path, output)
                    chunk_result[singer] = object_path
                chunks.append(chunk_result)
                progress = min(99, int((index + 1) * 100 / chunk_count))
                update_job(job_id, {"lipsync_progress": progress})
                print(f"[Cafe LipSync] {job['title']} — segmen {index+1}/{chunk_count} ({progress}%)", flush=True)

            update_job(job_id, {
                "lipsync_status": "completed",
                "lipsync_progress": 100,
                "lipsync_output_paths": {"voice_type": voice_type, "chunks": chunks},
                "lipsync_finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "lipsync_error": None,
            })
            print(f"[Cafe LipSync] Selesai: {job['title']} ({chunk_count} segmen)", flush=True)
    except Exception as error:
        update_job(job_id, {
            "lipsync_status": "failed",
            "lipsync_error": str(error)[:3500],
            "lipsync_finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        })
        raise

def run_worker():
    if not (LATENTSYNC_DIR / "scripts" / "inference.py").exists():
        raise RuntimeError(f"Folder LatentSync tidak ditemukan: {LATENTSYNC_DIR}")
    if not (LATENTSYNC_DIR / "checkpoints" / "latentsync_unet.pt").exists():
        raise RuntimeError("Checkpoint LatentSync tidak ditemukan di checkpoints/latentsync_unet.pt")
    print("GETARAN CAFE SESSION — COLAB GPU WORKER AKTIF", flush=True)
    print("GPU:", subprocess.run(["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
                                 text=True, capture_output=True).stdout.strip() or "GPU tidak terdeteksi", flush=True)
    while True:
        job = claim_next_job()
        if not job:
            time.sleep(12)
            continue
        print(f"[Cafe LipSync] Memproses: {job['title']} ({job['id']})", flush=True)
        try:
            process_job(job)
        except Exception as error:
            print(f"[Cafe LipSync] GAGAL: {error}", flush=True)

if __name__ == "__main__":
    run_worker()
