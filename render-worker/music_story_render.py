"""Render a complete Flow music-story project into one 16:9 MP4."""
import json
import math
import os
import select
import subprocess
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, urlparse

import requests

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
PROJECT_ID = os.environ["MUSIC_STORY_PROJECT_ID"]
TEST_MODE = os.getenv("MUSIC_STORY_TEST_MODE", "false").lower() == "true"
BUCKET = "gv-music-story-assets"
if not SERVICE_KEY:
    raise RuntimeError("SUPABASE_SECRET_KEY is required.")
HEADERS = {"apikey": SERVICE_KEY}
if not SERVICE_KEY.startswith("sb_secret_"):
    HEADERS["Authorization"] = f"Bearer {SERVICE_KEY}"
HTTP = requests.Session()
TIMEOUT = 180
CURRENT_STAGE = "startup"


def log_event(event, **fields):
    print(json.dumps({"event": event, "project_id": PROJECT_ID,
                      "stage": CURRENT_STAGE, **fields}), flush=True)


def api(method, path, **kwargs):
    headers = {**HEADERS, **kwargs.pop("headers", {})}
    response = HTTP.request(method, SUPABASE_URL + path, headers=headers, timeout=TIMEOUT, **kwargs)
    if not response.ok:
        raise RuntimeError(f"Supabase {method} {path} failed ({response.status_code}): {response.text[:1000]}")
    if response.content and "application/json" in response.headers.get("content-type", ""):
        return response.json()
    return response.content


def patch_project(values, expected_status=None):
    params = {"id": f"eq.{PROJECT_ID}"}
    if expected_status:
        params["render_status"] = f"eq.{expected_status}"
    return api("PATCH", "/rest/v1/gv_music_story_projects", params=params, json=values,
               headers={"Prefer": "return=representation"})


def download_object(path, destination, drive_token=None):
    if str(path).startswith("drive:"):
        file_id = str(path)[6:]
        if not file_id or not drive_token:
            raise RuntimeError("ID file Google Drive atau token akses tidak tersedia.")
        response = HTTP.get(
            f"https://www.googleapis.com/drive/v3/files/{quote(file_id, safe='')}?alt=media",
            headers={"Authorization": f"Bearer {drive_token}"}, stream=True, timeout=900
        )
    else:
        encoded = quote(path, safe="/")
        response = HTTP.get(f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{encoded}",
                            headers=HEADERS, stream=True, timeout=300)
    if not response.ok:
        raise RuntimeError(f"Gagal mengunduh {path}: HTTP {response.status_code} {response.text[:500]}")
    with open(destination, "wb") as output:
        for chunk in response.iter_content(1024 * 1024):
            if chunk:
                output.write(chunk)


def probe_duration(path):
    value = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)], text=True
    ).strip()
    duration = float(value)
    if not math.isfinite(duration) or duration <= 0:
        raise RuntimeError(f"Durasi media tidak valid: {path.name}")
    return duration

def probe_video_dimensions(path):
    value = subprocess.check_output(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height", "-of", "csv=s=x:p=0", str(path)],
        text=True
    ).strip()
    try:
        width, height = (int(part) for part in value.split("x", 1))
    except (TypeError, ValueError):
        raise RuntimeError(f"Dimensi video tidak dapat dibaca: {path.name}")
    if width <= 0 or height <= 0:
        raise RuntimeError(f"Dimensi video tidak valid: {path.name}")
    return width, height


def upload_tus(bucket, object_path, source):
    import base64
    project_ref = urlparse(SUPABASE_URL).hostname.split(".")[0]
    endpoint = f"https://{project_ref}.storage.supabase.co/storage/v1/upload/resumable"
    size = os.path.getsize(source)
    def enc(value):
        return base64.b64encode(value.encode()).decode()
    metadata = ",".join([
        f"bucketName {enc(bucket)}", f"objectName {enc(object_path)}",
        f"contentType {enc('video/mp4')}", f"cacheControl {enc('3600')}"
    ])
    headers = {**HEADERS, "Tus-Resumable": "1.0.0", "Upload-Length": str(size),
               "Upload-Metadata": metadata, "x-upsert": "true",
               "Content-Type": "application/offset+octet-stream"}
    response = HTTP.post(endpoint, headers=headers, data=b"", timeout=120)
    if response.status_code != 201 or not response.headers.get("Location"):
        raise RuntimeError(f"Gagal memulai upload hasil render: {response.status_code} {response.text[:800]}")
    upload_url = response.headers["Location"]
    if upload_url.startswith("/"):
        upload_url = endpoint.split("/storage/")[0] + upload_url
    offset = 0
    with open(source, "rb") as file_obj:
        while offset < size:
            chunk = file_obj.read(min(6 * 1024 * 1024, size - offset))
            result = HTTP.patch(upload_url, headers={**HEADERS, "Tus-Resumable": "1.0.0",
                               "Upload-Offset": str(offset), "Content-Type": "application/offset+octet-stream",
                               "x-upsert": "true"}, data=chunk, timeout=300)
            if result.status_code != 204:
                raise RuntimeError(f"Upload hasil render gagal pada byte {offset}: {result.status_code} {result.text[:800]}")
            offset = int(result.headers.get("Upload-Offset", offset + len(chunk)))
    if offset != size:
        raise RuntimeError(f"Upload hasil render belum lengkap: {offset}/{size} byte.")


def get_drive_token():
    endpoint = f"{SUPABASE_URL}/functions/v1/music-story-drive-worker-token"
    response = HTTP.post(endpoint, headers={**HEADERS, "Authorization": f"Bearer {SERVICE_KEY}"}, json={"project_id": PROJECT_ID}, timeout=90)
    if not response.ok:
        raise RuntimeError(f"Gagal memperoleh akses Google Drive: HTTP {response.status_code} {response.text[:800]}")
    token = response.json().get("access_token")
    if not token:
        raise RuntimeError("Google Drive tidak mengirim access token.")
    return token


def drive_request(method, url, token, **kwargs):
    headers = {"Authorization": f"Bearer {token}", **kwargs.pop("headers", {})}
    response = HTTP.request(method, url, headers=headers, timeout=900, **kwargs)
    if not response.ok:
        raise RuntimeError(f"Google Drive API {method} gagal: HTTP {response.status_code} {response.text[:1000]}")
    return response.json() if response.content else {}


def ensure_drive_folder(name, parent_id, token):
    query = "name = '" + name.replace("'", "\\\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    if parent_id:
        query += f" and '{parent_id}' in parents"
    result = drive_request(
        "GET", "https://www.googleapis.com/drive/v3/files", token,
        params={"q": query, "fields": "files(id,name)", "pageSize": 10}
    )
    if result.get("files"):
        return result["files"][0]["id"]
    metadata = {"name": name, "mimeType": "application/vnd.google-apps.folder"}
    if parent_id:
        metadata["parents"] = [parent_id]
    created = drive_request(
        "POST", "https://www.googleapis.com/drive/v3/files", token,
        json=metadata, headers={"Content-Type": "application/json"}
    )
    return created["id"]


def upload_to_drive(source, filename, token, output_folder="Video Hasil Render"):
    parent_id = None
    for folder_name in ("GV", "Music Story", output_folder):
        parent_id = ensure_drive_folder(folder_name, parent_id, token)
    metadata = {"name": filename, "mimeType": "video/mp4", "parents": [parent_id]}
    session = HTTP.post(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": "video/mp4",
            "X-Upload-Content-Length": str(os.path.getsize(source)),
        },
        json=metadata, timeout=90
    )
    if not session.ok:
        raise RuntimeError(f"Gagal memulai upload Google Drive: HTTP {session.status_code} {session.text[:1000]}")
    upload_url = session.headers.get("Location")
    if not upload_url:
        raise RuntimeError("Google Drive tidak memberikan URL upload.")
    with open(source, "rb") as stream:
        result = HTTP.put(
            upload_url, data=stream,
            headers={"Content-Type": "video/mp4", "Content-Length": str(os.path.getsize(source))},
            timeout=1800
        )
    if not result.ok:
        raise RuntimeError(f"Upload Google Drive gagal: HTTP {result.status_code} {result.text[:1000]}")
    return result.json()


def validate_project(project):
    user_id = str(project["user_id"])
    prefix = f"{user_id}/{PROJECT_ID}/"
    audio_path = str(project.get("audio_storage_path") or "")
    is_drive_file = lambda value: value.startswith("drive:") and bool(value[6:]) and all(ch.isalnum() or ch in "_-" for ch in value[6:])
    is_owned_legacy_path = lambda value: value.startswith(prefix)
    if not (is_drive_file(audio_path) or is_owned_legacy_path(audio_path)):
        raise RuntimeError("Lokasi file musik proyek tidak valid.")
    full_duration = float(project.get("duration_seconds") or 0)
    if not math.isfinite(full_duration) or full_duration <= 0 or full_duration > 3600:
        raise RuntimeError("Durasi musik tidak valid atau melebihi batas 60 menit.")
    all_scenes = project.get("storyboard_data")
    if not isinstance(all_scenes, list) or not all_scenes:
        raise RuntimeError("Storyboard kosong.")
    expected_count = math.ceil(full_duration / 10)
    if len(all_scenes) != expected_count:
        raise RuntimeError(f"Jumlah adegan tidak sesuai durasi musik. Dibutuhkan {expected_count}, tersedia {len(all_scenes)}.")
    cursor = 0.0
    selected = []
    selected_duration = 0.0
    for index, scene in enumerate(all_scenes):
        seconds = float(scene.get("seconds") or 0)
        start = float(scene.get("start_seconds") or 0)
        path = str(scene.get("clip_storage_path") or "")
        expected = min(10.0, full_duration - cursor)
        if abs(start - cursor) > 0.15:
            raise RuntimeError(f"Waktu video adegan {index + 1} tidak berurutan.")
        if not 0 < seconds <= 10.0001 or abs(seconds - expected) > 0.15:
            raise RuntimeError(f"Rentang waktu adegan {index + 1} tidak valid.")
        if path:
            if not (is_drive_file(path) or is_owned_legacy_path(path)):
                raise RuntimeError(f"Lokasi video adegan {index + 1} tidak valid.")
            selected.append({**scene, "start_seconds": selected_duration})
            selected_duration += seconds
        elif not TEST_MODE:
            raise RuntimeError(f"Video adegan {index + 1} belum tersedia.")
        cursor += seconds
    if abs(cursor - full_duration) > 0.2:
        raise RuntimeError("Total durasi storyboard tidak sama dengan durasi musik.")
    if TEST_MODE and not selected:
        raise RuntimeError("Belum ada klip Flow yang tersedia untuk tes render.")
    scenes = selected if TEST_MODE else all_scenes
    duration = selected_duration if TEST_MODE else full_duration
    return duration, scenes, audio_path


def render(project):
    global CURRENT_STAGE
    CURRENT_STAGE = "validate_project"
    duration, scenes, audio_storage_path = validate_project(project)
    log_event("project_validated", duration_seconds=duration, scene_count=len(scenes))
    aspect = str((project.get("analysis_data") or {}).get("visual_aspect_ratio") or "").strip()
    if aspect not in ("9:16", "16:9"):
        raise RuntimeError("Rasio video proyek tidak tercatat dengan benar. Render dihentikan agar format tidak berubah otomatis menjadi 16:9.")
    width, height = (1080, 1920) if aspect == "9:16" else (1920, 1080)
    expected_ratio = width / height
    user_id = str(project["user_id"])
    with tempfile.TemporaryDirectory(prefix="gv-music-story-") as temp:
        folder = Path(temp)
        CURRENT_STAGE = "get_drive_token_for_sources"
        log_event("drive_token_request_started")
        drive_token = get_drive_token()
        log_event("drive_token_ready")
        audio_path = folder / "music-source"
        CURRENT_STAGE = "download_audio"
        log_event("audio_download_started", source_kind="google_drive" if str(audio_storage_path).startswith("drive:") else "legacy_storage")
        download_object(audio_storage_path, audio_path, drive_token)
        log_event("audio_download_completed", bytes=os.path.getsize(audio_path))
        analysis = project.get("analysis_data") or {}
        segment_start = analysis.get("audio_segment_start_seconds")
        if segment_start is not None:
            try:
                segment_start = float(segment_start)
            except (TypeError, ValueError):
                raise RuntimeError("Penanda waktu musik untuk Short tidak valid.")
            if not math.isfinite(segment_start) or segment_start < 0:
                raise RuntimeError("Penanda waktu musik untuk Short tidak valid.")
            source_audio = audio_path
            audio_path = folder / "music-segment.m4a"
            subprocess.run([
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-ss", f"{segment_start:.3f}", "-i", str(source_audio),
                "-t", f"{duration:.3f}", "-vn", "-c:a", "aac", "-b:a", "160k",
                str(audio_path),
            ], check=True, timeout=300, capture_output=True, text=True)
        CURRENT_STAGE = "probe_audio"
        audio_duration = probe_duration(audio_path)
        log_event("audio_probe_completed", audio_duration_seconds=round(audio_duration, 3))
        duration_mismatch = (audio_duration + 0.1 < duration) if TEST_MODE else (abs(audio_duration - duration) > 1.5)
        if duration_mismatch:
            raise RuntimeError(f"Durasi audio aktual ({audio_duration:.2f}s) tidak mencukupi atau berbeda jauh dari durasi render ({duration:.2f}s).")
        clip_paths = []
        for index, scene in enumerate(scenes):
            clip = folder / f"scene-{index + 1:03d}.mp4"
            CURRENT_STAGE = f"download_and_probe_scene_{index + 1}"
            log_event("scene_download_started", scene=index + 1, total_scenes=len(scenes))
            download_object(scene["clip_storage_path"], clip, drive_token)
            log_event("scene_download_completed", scene=index + 1, bytes=os.path.getsize(clip))
            clip_duration = probe_duration(clip)
            clip_width, clip_height = probe_video_dimensions(clip)
            log_event("scene_probe_completed", scene=index + 1, duration_seconds=round(clip_duration, 3), width=clip_width, height=clip_height)
            actual_ratio = clip_width / clip_height
            if abs(actual_ratio - expected_ratio) > 0.01:
                raise RuntimeError(
                    f"Rasio video adegan {index + 1} adalah {clip_width}x{clip_height} "
                    f"({actual_ratio:.4f}), sedangkan proyek meminta {aspect}. "
                    "Render dihentikan; file sumber tidak akan diubah ke rasio lain."
                )
            required = float(scene["seconds"])
            if clip_duration + 0.15 < required:
                raise RuntimeError(f"Video adegan {index + 1} hanya {clip_duration:.2f} detik; perlu minimal {required:.2f} detik.")
            clip_paths.append(clip)
        CURRENT_STAGE = "prepare_ffmpeg_command"
        log_event("all_sources_ready", scene_count=len(clip_paths))
        patch_project({"render_progress": 25, "updated_at": datetime.now(timezone.utc).isoformat()})
        filters = []
        command = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                   "-filter_complex_threads", "1", "-threads", "1", "-i", str(audio_path)]
        scene_durations = [float(scene["seconds"]) for scene in scenes]
        for clip in clip_paths:
            command += ["-threads", "1", "-i", str(clip)]

        # Blend adjacent Flow clips with a short dissolve. xfade overlaps clips,
        # so slightly slow the visuals by the exact overlap ratio to preserve
        # the requested total duration; the original music remains untouched.
        transition = min(0.5, min(scene_durations) / 4) if len(clip_paths) > 1 else 0.0
        total_overlap = transition * max(0, len(clip_paths) - 1)
        video_time_scale = duration / (duration - total_overlap) if total_overlap else 1.0
        # Long 16:9 renders keep transitions at the Flow source resolution and
        # upscale only the merged stream. Leave the 9:16 Short render path intact.
        is_long_render = aspect == "16:9"
        filter_width, filter_height = (width // 3, height // 3) if is_long_render else (width, height)
        final_upscale = f",scale={width}:{height}:flags=lanczos" if is_long_render else ""
        labels = []
        for index, seconds in enumerate(scene_durations):
            label = f"v{index}"
            filters.append(
                f"[{index + 1}:v:0]trim=duration={seconds:.5f},"
                f"setpts=(PTS-STARTPTS)*{video_time_scale:.10f},"
                f"scale={filter_width}:{filter_height}:force_original_aspect_ratio=increase,"
                f"crop={filter_width}:{filter_height},fps=30,setsar=1,format=yuv420p"
                f"[{label}]"
            )
            labels.append(label)

        if len(labels) == 1:
            if is_long_render:
                filters.append(
                    f"[{labels[0]}]setpts=PTS-STARTPTS{final_upscale},"
                    f"setsar=1,format=yuv420p[outv]"
                )
            else:
                filters.append(f"[{labels[0]}]setpts=PTS-STARTPTS[outv]")
        else:
            previous = labels[0]
            elapsed = scene_durations[0] * video_time_scale
            for index in range(1, len(labels)):
                output_label = f"x{index}"
                offset = elapsed - transition * index
                filters.append(
                    f"[{previous}][{labels[index]}]xfade=transition=fade:"
                    f"duration={transition:.5f}:offset={offset:.5f}[{output_label}]"
                )
                previous = output_label
                elapsed += scene_durations[index] * video_time_scale
            if is_long_render:
                filters.append(
                    f"[{previous}]trim=duration={duration:.5f},setpts=PTS-STARTPTS{final_upscale},"
                    f"setsar=1,format=yuv420p[outv]"
                )
            else:
                filters.append(
                    f"[{previous}]trim=duration={duration:.5f},setpts=PTS-STARTPTS[outv]"
                )
        output = folder / "getaran-virtual-final.mp4"
        # Final MP4 is stored in Google Drive, so it no longer needs the old
        # Supabase Storage 100 MiB size cap.
        video_bitrate = 2_500_000
        max_video_bitrate = int(video_bitrate * 1.12)
        command += ["-filter_complex", ";".join(filters), "-map", "[outv]", "-map", "0:a:0",
                    "-t", f"{duration:.5f}", "-c:v", "libx264", "-preset", "veryfast", "-threads:v", "2",
                    "-b:v", str(video_bitrate), "-maxrate", str(max_video_bitrate),
                    "-bufsize", str(video_bitrate * 2), "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(output)]
        CURRENT_STAGE = "launch_ffmpeg"
        patch_project({"render_progress": 40, "updated_at": datetime.now(timezone.utc).isoformat()})
        log_event("ffmpeg_command_prepared", command_arg_count=len(command), output_path=str(output))
        # FFmpeg's -progress stream reports encoded media time. Keep rendering on
        # Railway and translate that stream into real project progress updates.
        progress_command = command[:-1] + ["-progress", "pipe:1", "-nostats", command[-1]]
        ffmpeg_log = folder / "ffmpeg-render.log"
        log_event("ffmpeg_launching", duration_seconds=duration, scene_count=len(clip_paths))
        started_at = time.monotonic()
        last_db_update = 0.0
        last_log = started_at
        last_percent = 40
        buffer = b""
        progress_values = {}
        with open(ffmpeg_log, "w", encoding="utf-8") as error_log:
            process = subprocess.Popen(
                progress_command, stdout=subprocess.PIPE, stderr=error_log, bufsize=0
            )
            log_event("ffmpeg_started", pid=process.pid, duration_seconds=duration,
                      scene_count=len(clip_paths))
            try:
                while True:
                    ready, _, _ = select.select([process.stdout], [], [], 5)
                    if ready:
                        chunk = os.read(process.stdout.fileno(), 4096)
                        if not chunk:
                            break
                        buffer += chunk
                        while b"\n" in buffer:
                            raw_line, buffer = buffer.split(b"\n", 1)
                            line = raw_line.decode("utf-8", errors="replace").strip()
                            if "=" not in line:
                                continue
                            key, value = line.split("=", 1)
                            progress_values[key] = value
                            if key == "progress":
                                raw_time = progress_values.get("out_time_us") or progress_values.get("out_time_ms")
                                if raw_time and raw_time not in ("N/A", "0"):
                                    try:
                                        encoded_seconds = max(0.0, int(raw_time) / 1_000_000)
                                        percent = min(85, max(40, 40 + int(encoded_seconds / duration * 45)))
                                        now = time.monotonic()
                                        if percent > last_percent or now - last_db_update >= 5:
                                            patch_project({"render_progress": percent,
                                                           "updated_at": datetime.now(timezone.utc).isoformat()})
                                            last_percent = max(last_percent, percent)
                                            last_db_update = now
                                        if now - last_log >= 30:
                                            print(json.dumps({"event": "ffmpeg_progress",
                                                              "progress": percent,
                                                              "encoded_seconds": round(encoded_seconds, 2),
                                                              "duration_seconds": duration}), flush=True)
                                            last_log = now
                                    except (TypeError, ValueError):
                                        pass
                                progress_values = {}
                    return_code = process.poll()
                    if return_code is not None and not ready:
                        break
                    if time.monotonic() - started_at > 5 * 60 * 60:
                        process.kill()
                        raise TimeoutError("FFmpeg melewati batas waktu render 5 jam.")
                return_code = process.wait(timeout=30)
            except Exception:
                if process.poll() is None:
                    process.kill()
                process.wait()
                raise
        if return_code != 0:
            error_text = ffmpeg_log.read_text(encoding="utf-8", errors="replace")[-4000:]
            raise RuntimeError(f"FFmpeg gagal (exit {return_code}): {error_text or 'tidak ada detail error'}")
        CURRENT_STAGE = "verify_rendered_output"
        patch_project({"render_progress": 85, "updated_at": datetime.now(timezone.utc).isoformat()})
        log_event("ffmpeg_completed", elapsed_seconds=round(time.monotonic() - started_at, 1), return_code=return_code)
        rendered_duration = probe_duration(output)
        if abs(rendered_duration - duration) > 0.35:
            raise RuntimeError(f"Durasi hasil render {rendered_duration:.2f}s tidak sesuai musik {duration:.2f}s.")
        CURRENT_STAGE = "prepare_drive_upload"
        patch_project({"render_progress": 90, "updated_at": datetime.now(timezone.utc).isoformat()})
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        label = "tes" if TEST_MODE else "final"
        safe_title = "".join(ch if ch.isalnum() or ch in " ._-" else "-" for ch in str(project.get("title") or "Getaran Virtual")).strip(" .-_")
        filename = f"{safe_title or 'Getaran Virtual'}-{label}-{stamp}.mp4"
        CURRENT_STAGE = "upload_to_google_drive"
        drive_folder = "Short Jadi" if aspect == "9:16" else "Video Hasil Render"
        log_event("drive_upload_started", filename=filename, folder=drive_folder)
        drive_token = get_drive_token()
        drive_file = upload_to_drive(output, filename, drive_token, drive_folder)
        log_event("drive_upload_completed", drive_file_id=drive_file.get("id"), bytes=os.path.getsize(output))
        drive_url = drive_file.get("webViewLink") or f"https://drive.google.com/file/d/{drive_file['id']}/view"
        patch_project({
            "render_status": "completed", "render_progress": 100, "render_error": None,
            "render_output_bucket": "google-drive", "render_output_path": drive_url,
            "render_completed_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
        print(json.dumps({"success": True, "project_id": PROJECT_ID, "test_mode": TEST_MODE,
                          "drive_file_id": drive_file.get("id"), "output_url": drive_url,
                          "duration_seconds": rendered_duration, "bytes": os.path.getsize(output)}))


def main():
    global CURRENT_STAGE
    CURRENT_STAGE = "load_project"
    rows = api("GET", "/rest/v1/gv_music_story_projects",
               params={"id": f"eq.{PROJECT_ID}", "select": "*", "limit": "1"})
    if not rows:
        raise RuntimeError("Proyek musik tidak ditemukan.")
    project = rows[0]
    log_event("project_loaded", render_status=project.get("render_status"))
    if project.get("render_status") not in ("queued", "processing"):
        raise RuntimeError(f"Status render tidak siap: {project.get('render_status')}")
    CURRENT_STAGE = "claim_project"
    claimed = patch_project({
        "render_status": "processing", "render_progress": 5, "render_error": None,
        "render_started_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }, expected_status="queued")
    if not claimed:
        raise RuntimeError("Proyek render sudah diambil worker lain atau status antrean berubah.")
    log_event("project_claimed")
    try:
        render(project)
    except Exception as error:
        log_event("render_failed", error_type=type(error).__name__, error=str(error)[:1500])
        patch_project({
            "render_status": "failed", "render_error": str(error)[:4000],
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
        raise


if __name__ == "__main__":
    main()
