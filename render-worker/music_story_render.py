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


def drive_api(method, url, access_token, **kwargs):
    headers = kwargs.pop("headers", {})
    headers["Authorization"] = f"Bearer {access_token}"
    response = HTTP.request(method, url, headers=headers, timeout=kwargs.pop("timeout", 180), **kwargs)
    if not response.ok and response.status_code != 308:
        raise RuntimeError(f"Google Drive API gagal ({response.status_code}): {response.text[:1200]}")
    return response


def ensure_drive_folder(name, parent_id, access_token):
    escaped_name = name.replace("\\", "\\\\").replace("'", "\\'")
    query = f"name = '{escaped_name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    if parent_id:
        query += f" and '{parent_id}' in parents"
    response = drive_api("GET", "https://www.googleapis.com/drive/v3/files", access_token,
                         params={"q": query, "pageSize": 100, "fields": "files(id,name)"})
    rows = response.json().get("files", [])
    if rows:
        return rows[0]["id"]
    metadata = {"name": name, "mimeType": "application/vnd.google-apps.folder"}
    if parent_id:
        metadata["parents"] = [parent_id]
    created = drive_api("POST", "https://www.googleapis.com/drive/v3/files", access_token,
                        headers={"Content-Type": "application/json"}, json=metadata).json()
    if not created.get("id"):
        raise RuntimeError(f"Gagal membuat folder Google Drive: {name}")
    return created["id"]


def get_drive_access_token(project_id):
    endpoint = SUPABASE_URL + "/functions/v1/music-story-drive-worker-token"
    response = HTTP.post(endpoint,
        headers={"Authorization": f"Bearer {SERVICE_KEY}", "apikey": SERVICE_KEY, "Content-Type": "application/json"},
        json={"project_id": project_id}, timeout=60)
    if not response.ok:
        raise RuntimeError(f"Gagal mengambil token Google Drive: HTTP {response.status_code} {response.text[:800]}")
    token = response.json().get("access_token")
    if not token:
        raise RuntimeError("Token akses Google Drive tidak diterima.")
    return token


def upload_drive(project_id, title, source):
    access_token = get_drive_access_token(project_id)
    folder_id = None
    for folder_name in ["GV", "Music Story", "Video Hasil Render"]:
        folder_id = ensure_drive_folder(folder_name, folder_id, access_token)
    size = os.path.getsize(source)
    filename = safe_stem(title) + ".mp4"
    metadata = {"name": filename, "mimeType": "video/mp4", "parents": [folder_id]}
    initiate = drive_api("POST", "https://www.googleapis.com/upload/drive/v3/files", access_token,
        params={"uploadType": "resumable", "fields": "id,name,webViewLink"},
        headers={"Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4",
                 "X-Upload-Content-Length": str(size)}, json=metadata, timeout=120)
    upload_url = initiate.headers.get("Location")
    if not upload_url:
        raise RuntimeError("Google Drive tidak memberikan alamat upload resumable.")
    offset, chunk_size = 0, 8 * 1024 * 1024
    with open(source, "rb") as stream:
        while offset < size:
            chunk = stream.read(min(chunk_size, size - offset))
            last = offset + len(chunk) - 1
            result = HTTP.put(upload_url, headers={"Content-Length": str(len(chunk)),
                "Content-Range": f"bytes {offset}-{last}/{size}", "Content-Type": "video/mp4"},
                data=chunk, timeout=300)
            if result.status_code in (200, 201):
                uploaded = result.json()
                file_id = uploaded.get("id")
                web_url = uploaded.get("webViewLink") or (f"https://drive.google.com/file/d/{file_id}/view" if file_id else "")
                if not file_id or not web_url:
                    raise RuntimeError("Upload selesai tetapi Google Drive tidak mengembalikan identitas file.")
                print(f"[DRIVE] Upload selesai: {uploaded.get('name', filename)} ({size} bytes)", flush=True)
                return file_id, web_url
            if result.status_code != 308:
                raise RuntimeError(f"Upload Google Drive gagal pada byte {offset}: HTTP {result.status_code} {result.text[:800]}")
            range_header = result.headers.get("Range", "")
            offset = int(range_header.rsplit("-", 1)[1]) + 1 if range_header.startswith("bytes=0-") else last + 1
            print(f"[DRIVE] {offset}/{size} bytes ({offset / size:.0%})", flush=True)
    raise RuntimeError("Upload Google Drive berakhir tanpa konfirmasi file final.")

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



def sync_video_library_entry(project, drive_file_id, drive_url, duration):
    """Register a completed Music Story render in the existing Video 16:9 library."""
    project_id = project["id"]
    user_id = project["user_id"]
    settings = {
        "workflow_type": "music_story",
        "source_type": "gv_music_story",
        "music_story_project_id": project_id,
        "drive_file_id": drive_file_id,
        "drive_url": drive_url,
        "canvas_ratio": "16:9",
    }
    params = (
        f"/rest/v1/gv_video_projects?user_id=eq.{user_id}"
        f"&project_settings->>music_story_project_id=eq.{project_id}&select=id&limit=1"
    )
    existing = api("GET", params)
    payload = {
        "user_id": user_id,
        "title": project.get("title") or "Music Story",
        "quote_text": project.get("lyrics_text") or "",
        "aspect_ratio": "16:9",
        "status": "completed",
        "category": "MUSIK AKUSTIK & SANTAI",
        "output_bucket": "google-drive",
        "output_path": drive_url,
        "output_duration_seconds": duration,
        "project_settings": settings,
        "render_error": None,
    }
    if existing:
        api("PATCH", f"/rest/v1/gv_video_projects?id=eq.{existing[0]['id']}",
            json=payload, headers={**HEADERS, "Prefer": "return=minimal"})
        print(f"[LIBRARY] Updated Video 16:9 entry id={existing[0]['id']}", flush=True)
    else:
        api("POST", "/rest/v1/gv_video_projects", json=payload,
            headers={**HEADERS, "Prefer": "return=minimal"})
        print(f"[LIBRARY] Registered Music Story project={project_id} in Video 16:9", flush=True)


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
    scenes = sorted(scenes, key=lambda scene: float(scene.get("start_seconds", 0)))[:5]
    if len(scenes) < 5:
        raise RuntimeError("Mode tes Final Render membutuhkan minimal 5 klip Flow.")
    total_duration = min(expected_duration, float(scenes[-1].get("end_seconds", expected_duration))) if expected_duration else float(scenes[-1].get("end_seconds", 0))
    print(f"[TEST MODE] Rendering first {len(scenes)} clips only; audio trimmed to {total_duration:.2f}s.", flush=True)
    if any(not scene.get("clip_storage_path") for scene in scenes):
        raise RuntimeError("Lima video pertama belum semuanya memiliki klip Flow.")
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
                print(f"[SOURCE] Scene {index + 1}/{len(scenes)} downloaded: {path.stat().st_size} bytes", flush=True)

            audio_duration = probe_duration(audio_file)
            if audio_duration + 0.5 < total_duration:
                raise RuntimeError(f"Audio hanya {audio_duration:.2f}s, lebih pendek dari timeline {total_duration:.2f}s.")
            output_file = folder / "final.mp4"
            command = build_ffmpeg_command(clip_files, timeline, audio_file, output_file, total_duration)
            print(f"[FFMPEG] Starting 1920x1080 render with {len(scenes)} looping scene clips and original continuous audio.", flush=True)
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
            update_project(project_id, render_progress=90)
            file_id, web_url = upload_drive(project_id, project.get("title"), output_file)
            sync_video_library_entry(project, file_id, web_url, rendered_duration)
            update_project(project_id, render_status="completed", render_progress=100,
                           render_output_bucket="google-drive", render_output_path=web_url,
                           render_error=None, render_completed_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            print(f"[DONE] GV Music Story project={project_id} Google Drive file={file_id} url={web_url}", flush=True)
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
