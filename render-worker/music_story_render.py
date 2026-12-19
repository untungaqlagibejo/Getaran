"""Dedicated FFmpeg renderer for GV Music Story projects.

This worker is intentionally separate from render-worker/worker.py and the
legacy gv_render_jobs queue. It reads one approved gv_music_story_projects
row, loops each uploaded Flow clip to its storyboard duration, crossfades
scene boundaries, and lays the original song continuously underneath.
"""
import argparse
import json
import math
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import quote, urljoin, urlparse

import requests

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
if not SERVICE_KEY:
    raise RuntimeError("SUPABASE_SECRET_KEY belum dikonfigurasi.")
BUCKET_INPUT = "gv-music-story-assets"
BUCKET_OUTPUT = "gv-rendered-videos"
WIDTH, HEIGHT, FPS = 1920, 1080, 30
CROSSFADE_SECONDS = 0.35
HEADERS = {"apikey": SERVICE_KEY, "Content-Type": "application/json"}
if not SERVICE_KEY.startswith("sb_secret_"):
    HEADERS["Authorization"] = f"Bearer {SERVICE_KEY}"
HTTP = requests.Session()


def api(method, path, **kwargs):
    response = HTTP.request(method, f"{SUPABASE_URL}{path}", headers=kwargs.pop("headers", HEADERS), timeout=kwargs.pop("timeout", 180), **kwargs)
    if not response.ok:
        raise RuntimeError(f"Supabase {method} {path} gagal ({response.status_code}): {response.text[:1000]}")
    if response.content and "application/json" in response.headers.get("content-type", ""):
        return response.json()
    return response.content


def update_project(project_id, **fields):
    fields["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    api("PATCH", f"/rest/v1/gv_music_story_projects?id=eq.{project_id}", json=fields,
        headers={**HEADERS, "Prefer": "return=minimal"})


def download_object(bucket, object_path, destination):
    encoded = quote(object_path, safe="/")
    response = HTTP.get(f"{SUPABASE_URL}/storage/v1/object/{bucket}/{encoded}", headers=HEADERS, timeout=300, stream=True)
    if not response.ok:
        raise RuntimeError(f"Gagal mengunduh {bucket}/{object_path}: HTTP {response.status_code} {response.text[:500]}")
    with open(destination, "wb") as target:
        for chunk in response.iter_content(1024 * 1024):
            if chunk:
                target.write(chunk)
    if os.path.getsize(destination) < 1024:
        raise RuntimeError(f"File sumber terlalu kecil atau kosong: {object_path}")


def probe_duration(path):
    value = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path)
    ], text=True).strip()
    duration = float(value)
    if not math.isfinite(duration) or duration <= 0:
        raise RuntimeError(f"Durasi media tidak valid: {path}")
    return duration


def upload_tus(bucket, object_path, source):
    project_host = urlparse(SUPABASE_URL).hostname
    project_ref = project_host.split(".")[0]
    endpoint = f"https://{project_ref}.storage.supabase.co/storage/v1/upload/resumable"
    size = os.path.getsize(source)

    def b64(value):
        import base64
        return base64.b64encode(value.encode("utf-8")).decode("ascii")

    metadata = ",".join([
        f"bucketName {b64(bucket)}",
        f"objectName {b64(object_path)}",
        f"contentType {b64('video/mp4')}",
        f"cacheControl {b64('3600')}",
    ])
    headers = {
        **HEADERS, "Tus-Resumable": "1.0.0", "Upload-Length": str(size),
        "Upload-Metadata": metadata, "x-upsert": "true",
        "Content-Type": "application/offset+octet-stream",
    }
    response = HTTP.post(endpoint, headers=headers, data=b"", timeout=120)
    if response.status_code != 201 or not response.headers.get("Location"):
        raise RuntimeError(f"Gagal memulai upload MP4: HTTP {response.status_code} {response.text[:800]}")
    upload_url = urljoin(endpoint, response.headers["Location"])
    offset = 0
    with open(source, "rb") as stream:
        while offset < size:
            chunk = stream.read(min(6 * 1024 * 1024, size - offset))
            result = HTTP.patch(upload_url, headers={
                **HEADERS, "Tus-Resumable": "1.0.0", "Upload-Offset": str(offset),
                "Content-Type": "application/offset+octet-stream", "x-upsert": "true",
            }, data=chunk, timeout=300)
            if result.status_code != 204:
                raise RuntimeError(f"Upload MP4 gagal pada byte {offset}: HTTP {result.status_code} {result.text[:800]}")
            offset = int(result.headers.get("Upload-Offset", offset + len(chunk)))
            print(f"[UPLOAD] {offset}/{size} bytes ({offset / size:.0%})", flush=True)
    if offset != size:
        raise RuntimeError(f"Upload belum lengkap: {offset}/{size} bytes.")


def safe_stem(title):
    words = re.findall(r"[A-Za-z0-9]+", title or "music-story")
    return "-".join(words[:5]).lower() or "music-story"


def build_ffmpeg_command(scene_paths, scene_durations, audio_path, output_path, total_duration):
    command = ["ffmpeg", "-hide_banner", "-y", "-loglevel", "warning", "-progress", "pipe:1"]
    for path in scene_paths:
        command += ["-stream_loop", "-1", "-i", str(path)]
    audio_index = len(scene_paths)
    command += ["-i", str(audio_path)]

    filters = []
    for index, duration in enumerate(scene_durations):
        # Add the crossfade length to every scene except the final one. The
        # overlap then consumes exactly that extension, keeping the full
        # storyboard duration unchanged.
        source_duration = duration + (CROSSFADE_SECONDS if index < len(scene_durations) - 1 else 0)
        filters.append(
            f"[{index}:v:0]scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
            f"crop={WIDTH}:{HEIGHT},setsar=1,format=yuv420p,"
            f"trim=duration={source_duration:.3f},setpts=PTS-STARTPTS,fps={FPS}[v{index}]"
        )

    current = "v0"
    elapsed = scene_durations[0]
    for index in range(1, len(scene_durations)):
        next_label = f"vx{index}"
        filters.append(
            f"[{current}][v{index}]xfade=transition=fade:duration={CROSSFADE_SECONDS:.3f}:"
            f"offset={elapsed:.3f}[{next_label}]"
        )
        current = next_label
        elapsed += scene_durations[index]

    filters.append(
        f"[{audio_index}:a:0]aresample=48000,atrim=duration={total_duration:.3f},"
        f"asetpts=PTS-STARTPTS[aout]"
    )
    command += [
        "-filter_complex", ";".join(filters),
        "-map", f"[{current}]", "-map", "[aout]",
        "-t", f"{total_duration:.3f}",
        "-c:v", "libx264", "-preset", "medium", "-b:v", "1050k",
        "-maxrate", "1150k", "-bufsize", "2300k",
        "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-c:a", "aac", "-b:a", "96k", "-ar", "48000",
        "-movflags", "+faststart", str(output_path),
    ]
    return command


def render(project_id):
    rows = api("GET", f"/rest/v1/gv_music_story_projects?id=eq.{project_id}&select=*")
    if not rows:
        raise RuntimeError("Proyek GV Music Story tidak ditemukan.")
    project = rows[0]
    if project.get("status") != "approved":
        raise RuntimeError("Storyboard belum disetujui; render dibatalkan.")
    user_id = project.get("user_id")
    audio_path = project.get("audio_storage_path")
    scenes = project.get("storyboard_data") or []
    expected_duration = float(project.get("duration_seconds") or 0)
    if not user_id or not audio_path or not scenes:
        raise RuntimeError("Audio, pengguna, atau storyboard proyek belum lengkap.")
    scenes = sorted(scenes, key=lambda scene: float(scene.get("start_seconds", 0)))
    if len(scenes) != 8:
        raise RuntimeError(f"Render membutuhkan seluruh adegan storyboard; ditemukan {len(scenes)} adegan.")
    if any(not scene.get("clip_storage_path") for scene in scenes):
        raise RuntimeError("Masih ada adegan yang belum memiliki klip Flow.")
    timeline = []
    cursor = 0.0
    for index, scene in enumerate(scenes):
        start = float(scene.get("start_seconds", -1))
        end = float(scene.get("end_seconds", -1))
        if not math.isfinite(start) or not math.isfinite(end) or end <= start:
            raise RuntimeError(f"Rentang waktu adegan {index + 1} tidak valid.")
        if abs(start - cursor) > 0.08:
            raise RuntimeError(f"Timeline tidak tersambung pada adegan {index + 1}: mulai {start:.2f}s, seharusnya {cursor:.2f}s.")
        timeline.append(end - start)
        cursor = end
    total_duration = expected_duration or cursor
    if abs(cursor - total_duration) > 1.0:
        raise RuntimeError(f"Storyboard berakhir di {cursor:.2f}s, sedangkan durasi audio tercatat {total_duration:.2f}s.")
    if abs(cursor - total_duration) > 0.08:
        timeline[-1] += total_duration - cursor
        if timeline[-1] <= 0:
            raise RuntimeError("Penyesuaian durasi adegan terakhir tidak valid.")

    update_project(project_id, render_status="processing", render_progress=2, render_error=None,
                   render_started_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                   render_completed_at=None, render_output_bucket=None, render_output_path=None)
    try:
        with tempfile.TemporaryDirectory(prefix=f"gv-music-story-{project_id}-") as temp:
            folder = Path(temp)
            audio_file = folder / "original-audio"
            download_object(BUCKET_INPUT, audio_path, audio_file)
            clip_files = []
            for index, scene in enumerate(scenes):
                path = folder / f"scene-{index + 1:02d}.mp4"
                download_object(BUCKET_INPUT, scene["clip_storage_path"], path)
                clip_files.append(path)
                update_project(project_id, render_progress=5 + int((index + 1) / len(scenes) * 20))
                print(f"[SOURCE] Scene {index + 1}/8 downloaded: {path.stat().st_size} bytes", flush=True)

            audio_duration = probe_duration(audio_file)
            if audio_duration + 0.5 < total_duration:
                raise RuntimeError(f"Audio hanya {audio_duration:.2f}s, lebih pendek dari timeline {total_duration:.2f}s.")
            output_file = folder / "final.mp4"
            command = build_ffmpeg_command(clip_files, timeline, audio_file, output_file, total_duration)
            print("[FFMPEG] Starting 1920x1080 render with 8 looping clips and original continuous audio.", flush=True)
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
            for line in process.stdout:
                line = line.strip()
                if line.startswith("out_time_ms="):
                    try:
                        rendered = int(line.split("=", 1)[1]) / 1_000_000
                        progress = 25 + min(65, int(rendered / total_duration * 65))
                        update_project(project_id, render_progress=progress)
                    except (ValueError, ZeroDivisionError):
                        pass
                elif line:
                    print("[FFMPEG] " + line[:500], flush=True)
            code = process.wait(timeout=5 * 60 * 60)
            if code != 0 or not output_file.exists():
                raise RuntimeError(f"FFmpeg gagal (exit code {code}). Periksa log GitHub Actions.")
            rendered_duration = probe_duration(output_file)
            if abs(rendered_duration - total_duration) > 0.8:
                raise RuntimeError(f"Durasi hasil {rendered_duration:.2f}s tidak sesuai timeline {total_duration:.2f}s.")
            size = output_file.stat().st_size
            print(f"[OUTPUT] {rendered_duration:.2f}s, {size / (1024 * 1024):.1f} MiB", flush=True)
            # Supabase project upload cap is 50 MiB; keep margin for the TUS endpoint.
            if size > 45 * 1024 * 1024:
                raise RuntimeError(f"MP4 hasil terlalu besar ({size / (1024 * 1024):.1f} MiB). Target kompresi belum memenuhi batas aman 45 MiB.")
            update_project(project_id, render_progress=93)
            output_path = f"{user_id}/music-story/{project_id}/{safe_stem(project.get('title'))}.mp4"
            upload_tus(BUCKET_OUTPUT, output_path, output_file)
            update_project(project_id, render_status="completed", render_progress=100,
                           render_output_bucket=BUCKET_OUTPUT, render_output_path=output_path,
                           render_error=None, render_completed_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            print(f"[DONE] GV Music Story project={project_id} output={BUCKET_OUTPUT}/{output_path}", flush=True)
    except Exception as error:
        update_project(project_id, render_status="failed", render_error=str(error)[:3500])
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project-id", required=True)
    args = parser.parse_args()
    render(args.project_id)


if __name__ == "__main__":
    main()
