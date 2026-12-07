import asyncio
import json
import math
import os
import subprocess
import signal
import tempfile
import time
import traceback
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

import requests
from PIL import Image, ImageDraw, ImageFont
from shorts import process_kata_bijak_shorts_batch, process_music_short_edit
from lyrics import align_lyrics_with_transcript
# Shorts batches reuse the completed Kata Bijak master and never re-run narration.

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
if not SERVICE_KEY:
    raise RuntimeError("Set SUPABASE_SECRET_KEY (preferred) or SUPABASE_SERVICE_ROLE_KEY.")
POLL_SECONDS = int(os.getenv("POLL_SECONDS", "5"))
# Keep MP4s below Supabase Free global upload limit by default (48 MiB safety margin).
MAX_RENDER_UPLOAD_BYTES = int(os.getenv("MAX_RENDER_UPLOAD_BYTES", str(48 * 1024 * 1024)))
CROSSFADE_SECONDS = float(os.getenv("CROSSFADE_SECONDS", "0.6"))
FONT_PATH = os.getenv("FONT_PATH", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
VOICE_SAMPLE_USER_ID = os.getenv("KATA_BIJAK_VOICE_USER_ID", "b48efd1a-7c41-4bb1-b921-77adf73b3b77")
LARAS_MODELS_DIR = os.getenv("LARAS_MODELS_DIR", "/home/runner/.cache/laras/models")
LARAS_TTS_URL = os.getenv("LARAS_TTS_URL", "http://127.0.0.1:8080").rstrip("/")
WIDTH, HEIGHT, FPS = 1080, 1920, 30
HEADERS = {"apikey": SERVICE_KEY, "Content-Type": "application/json"}
# New sb_secret keys are opaque API keys, not JWTs: send them only as apikey.
# Legacy service_role keys are JWTs and remain valid during the migration period.
if not SERVICE_KEY.startswith("sb_secret_"):
    HEADERS["Authorization"] = f"Bearer {SERVICE_KEY}"
HTTP = requests.Session()
_API_TIMEOUT_SECONDS = 180


def set_shutdown_mode():
    """Bound network waits while handling a runner termination signal."""
    global _API_TIMEOUT_SECONDS
    _API_TIMEOUT_SECONDS = 4
    print("[SHUTDOWN] Supabase request timeout reduced to 4 seconds.", flush=True)


def api(method, path, **kwargs):
    headers = kwargs.pop("headers", HEADERS)
    timeout = kwargs.pop("timeout", _API_TIMEOUT_SECONDS)
    response = HTTP.request(method, f"{SUPABASE_URL}{path}", headers=headers, timeout=timeout, **kwargs)
    if not response.ok:
        raise RuntimeError(f"Supabase {method} {path} failed ({response.status_code}): {response.text[:1200]}")
    if response.content and "application/json" in response.headers.get("content-type", ""):
        return response.json()
    return response.content


def db_rows(table, **params):
    return api("GET", f"/rest/v1/{table}", params=params)


def db_patch(table, filters, values):
    params = {key: f"eq.{value}" for key, value in filters.items()}
    return api("PATCH", f"/rest/v1/{table}", params=params, json=values, headers={**HEADERS, "Prefer": "return=minimal"})


def storage_list_names(bucket, prefix):
    """List existing object names so failed/orphaned renders cannot collide."""
    rows = api(
        "POST",
        f"/storage/v1/object/list/{bucket}",
        json={"prefix": prefix, "limit": 1000, "offset": 0, "sortBy": {"column": "name", "order": "asc"}},
    )
    return [row.get("name", "") for row in rows if row.get("name")]


def storage_download(bucket, object_path, destination):
    encoded = quote(object_path, safe="/")
    response = HTTP.get(
        f"{SUPABASE_URL}/storage/v1/object/{bucket}/{encoded}",
        headers=HEADERS,
        timeout=300,
        stream=True,
    )
    if not response.ok:
        raise RuntimeError(f"Gagal mengunduh {bucket}/{object_path}: {response.status_code} {response.text[:500]}")
    with open(destination, "wb") as output:
        for chunk in response.iter_content(1024 * 1024):
            if chunk:
                output.write(chunk)


def download_latest_voice_sample(destination, gender="female"):
    """Fetch the newest private KATA BIJAK voice reference for the requested voice gender."""
    rows = api(
        "POST",
        "/storage/v1/object/list/gv-voice-samples",
        json={
            "prefix": VOICE_SAMPLE_USER_ID,
            "limit": 1000,
            "offset": 0,
            "sortBy": {"column": "created_at", "order": "desc"},
        },
    )
    candidates = [
        row for row in rows
        if row.get("name")
        and str(row.get("name")).lower().endswith((".mp3", ".wav"))
        and (
            (str(row.get("name")).lower().startswith("male-")
             or str(row.get("name")).lower().endswith("-pa2.mp3")
             or str(row.get("name")).lower().endswith("-pa2.wav"))
            if gender == "male"
            else not (
                str(row.get("name")).lower().startswith("male-")
                or str(row.get("name")).lower().endswith("-pa2.mp3")
                or str(row.get("name")).lower().endswith("-pa2.wav")
            )
        )
    ]
    if not candidates:
        label = "laki-laki" if gender == "male" else "perempuan"
        raise RuntimeError(f"Sampel suara kloning {label} tidak ditemukan. Simpan sampel di menu Kata Bijak.")
    candidates.sort(
        key=lambda row: row.get("created_at") or row.get("updated_at") or "",
        reverse=True,
    )
    name = candidates[0]["name"]
    object_path = name if name.startswith(VOICE_SAMPLE_USER_ID + "/") else f"{VOICE_SAMPLE_USER_ID}/{name}"
    storage_download("gv-voice-samples", object_path, destination)
    if os.path.getsize(destination) < 10_000:
        raise RuntimeError("File sampel suara privat terlalu kecil atau tidak valid.")
    print(f"[TTS] Sampel suara privat siap digunakan: {Path(object_path).name}", flush=True)


def start_laras_tts(reference_path):
    """Start the verified self-hosted Laras engine for this Kata Bijak render only."""
    if not Path(LARAS_MODELS_DIR).is_dir() or not any(Path(LARAS_MODELS_DIR).iterdir()):
        raise RuntimeError("Model Laras belum tersedia pada runner. Periksa tahap unduh model di GitHub Actions.")
    subprocess.run(["docker", "rm", "-f", "getaran-laras-tts"], capture_output=True, check=False)
    command = [
        "docker", "run", "-d", "--name", "getaran-laras-tts",
        "--memory=3g", "--cpus=4", "-p", "127.0.0.1:8080:8080",
        "-v", f"{Path(LARAS_MODELS_DIR).resolve()}:/data/models:ro",
        "-v", f"{Path(reference_path).parent.resolve()}:/data/ref:ro",
        "-e", "MODELS_DIR=/data/models",
        "-e", "REF_WAV=/data/ref/suara.mp3",
        "-e", "CACHE_DIR=/data/cache",
        "-e", "LARAS_LANG=id",
        "-e", "TAKES=1",
        "ghcr.io/urdemonlord/laras-tts:0.2.1",
    ]
    try:
        subprocess.run(command, check=True, capture_output=True, text=True, timeout=180)
        for _ in range(60):
            try:
                response = HTTP.get(f"{LARAS_TTS_URL}/health", timeout=5)
                if response.ok:
                    print(f"[TTS] Laras siap: {response.text[:300]}", flush=True)
                    return
            except requests.RequestException:
                pass
            time.sleep(2)
        logs = subprocess.run(
            ["docker", "logs", "getaran-laras-tts"],
            capture_output=True, text=True, timeout=30, check=False,
        )
        raise RuntimeError("Laras gagal siap: " + (logs.stdout + logs.stderr)[-1800:])
    except Exception:
        subprocess.run(["docker", "rm", "-f", "getaran-laras-tts"], capture_output=True, check=False)
        raise


def stop_laras_tts():
    subprocess.run(["docker", "rm", "-f", "getaran-laras-tts"], capture_output=True, check=False)


def storage_upload(bucket, object_path, source):
    """Upload large rendered files to Supabase Storage using TUS resumable chunks."""
    import base64
    from urllib.parse import urljoin, urlparse

    project_host = urlparse(SUPABASE_URL).hostname
    project_ref = project_host.split(".")[0]
    endpoint = f"https://{project_ref}.storage.supabase.co/storage/v1/upload/resumable"
    file_size = os.path.getsize(source)

    def metadata_value(value):
        return base64.b64encode(value.encode("utf-8")).decode("ascii")

    metadata = ",".join([
        f"bucketName {metadata_value(bucket)}",
        f"objectName {metadata_value(object_path)}",
        f"contentType {metadata_value('video/mp4')}",
        f"cacheControl {metadata_value('3600')}",
    ])
    tus_headers = {
        **HEADERS,
        "Tus-Resumable": "1.0.0",
        "Upload-Length": str(file_size),
        "Upload-Metadata": metadata,
        "x-upsert": "true",
        # HEADERS defaults to application/json for REST calls; TUS creation
        # requests must use the TUS binary content type instead.
        "Content-Type": "application/offset+octet-stream",
    }
    response = HTTP.post(endpoint, headers=tus_headers, data=b"", timeout=120)
    if response.status_code not in (201,):
        raise RuntimeError(
            f"Gagal memulai TUS upload: {response.status_code} {response.text[:1000]}"
        )

    upload_url = urljoin(endpoint, response.headers.get("Location", ""))
    if not response.headers.get("Location"):
        raise RuntimeError("Supabase TUS tidak mengembalikan URL upload.")

    chunk_size = 6 * 1024 * 1024
    offset = 0
    with open(source, "rb") as file_obj:
        while offset < file_size:
            chunk = file_obj.read(min(chunk_size, file_size - offset))
            if not chunk:
                break
            headers = {
                **HEADERS,
                "Tus-Resumable": "1.0.0",
                "Upload-Offset": str(offset),
                "Content-Type": "application/offset+octet-stream",
                "x-upsert": "true",
            }
            response = HTTP.patch(
                upload_url,
                headers=headers,
                data=chunk,
                timeout=300,
            )
            if response.status_code != 204:
                raise RuntimeError(
                    f"Gagal mengunggah potongan MP4 pada byte {offset}: "
                    f"{response.status_code} {response.text[:1000]}"
                )
            try:
                offset = int(response.headers.get("Upload-Offset", offset + len(chunk)))
            except (TypeError, ValueError):
                offset += len(chunk)

    if offset != file_size:
        raise RuntimeError(
            f"Upload MP4 belum lengkap: {offset} dari {file_size} byte."
        )
    print(
        f"[UPLOAD] TUS selesai: {object_path} "
        f"({file_size / (1024 * 1024):.1f} MB)",
        flush=True,
    )


def storage_upload_image(bucket, object_path, source):
    encoded = quote(object_path, safe="/")
    with open(source, "rb") as image_file:
        response = HTTP.post(
            f"{SUPABASE_URL}/storage/v1/object/{bucket}/{encoded}",
            headers={**HEADERS, "Content-Type": "image/jpeg", "x-upsert": "true"},
            data=image_file,
            timeout=180,
        )
    if not response.ok:
        raise RuntimeError(f"Gagal mengunggah referensi thumbnail: {response.status_code} {response.text[:800]}")


_ACTIVE_FFMPEG_PROCESS = None
_ACTIVE_FFMPEG_LOG_PATH = None


def _print_ffmpeg_log_tail(label="FFMPEG"):
    log_path = _ACTIVE_FFMPEG_LOG_PATH
    if not log_path or not os.path.isfile(log_path):
        return
    try:
        with open(log_path, "r", encoding="utf-8", errors="replace") as log_file:
            log_file.seek(0, os.SEEK_END)
            size = log_file.tell()
            log_file.seek(max(0, size - 12000))
            tail = log_file.read()
        if tail.strip():
            print(f"[{label}] Log tail ({len(tail)} chars):\\n{tail}", flush=True)
        else:
            print(f"[{label}] Log file is empty: {log_path}", flush=True)
    except Exception as error:
        print(f"[{label}] Unable to read log {log_path}: {error}", flush=True)


def stop_active_ffmpeg():
    """Stop FFmpeg on runner shutdown and preserve its diagnostic output."""
    process = _ACTIVE_FFMPEG_PROCESS
    if process is not None and process.poll() is None:
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            print("[FFMPEG-SHUTDOWN] FFmpeg did not stop after SIGTERM; sending SIGKILL.", flush=True)
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait(timeout=3)
    _print_ffmpeg_log_tail("FFMPEG-SHUTDOWN")


def probe_duration(path):
    raw = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", path
    ], text=True).strip()
    duration = float(raw)
    if not math.isfinite(duration) or duration <= 0:
        raise RuntimeError("Durasi media tidak valid.")
    return duration


def wrap_text(text, font, max_width, draw):
    words = text.split()
    lines, current = [], ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if current and draw.textbbox((0, 0), candidate, font=font)[2] > max_width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


@lru_cache(maxsize=1)
def load_channel_logo():
    """Load the manually supplied GETARAN VIRTUAL logo from the worker assets folder."""
    logo_path = Path(__file__).resolve().parent / "assets" / "Logo02.png"
    if not logo_path.is_file():
        raise RuntimeError(f"Logo watermark tidak ditemukan: {logo_path}")
    with Image.open(logo_path) as source:
        logo = source.convert("RGBA")
    # Remove only fully transparent outer margins and preserve the original artwork.
    alpha = logo.getchannel("A")
    bounds = alpha.getbbox()
    if bounds:
        logo = logo.crop(bounds)
    max_width = int(WIDTH * 0.24)
    if logo.width > max_width:
        new_height = max(1, round(logo.height * max_width / logo.width))
        logo = logo.resize((max_width, new_height), Image.Resampling.LANCZOS)
    return logo


def draw_channel_logo(frame):
    logo = load_channel_logo()
    x = (WIDTH - logo.width) // 2
    # Keep the landscape watermark closer to the lower edge; preserve the vertical layout.
    bottom_margin = 24 if WIDTH > HEIGHT else 72
    y = HEIGHT - logo.height - bottom_margin
    frame.alpha_composite(logo, (x, y))



def make_typewriter_sequence(text, speed_ms, duration, folder, project):
    font_size = max(42, min(96, int(project.get('text_size') or 72)))
    text_color = project.get('text_color') or 'cyan'
    text_fill = {'cyan': (76, 225, 240, 255), 'white': (255, 255, 255, 255), 'gold': (255, 190, 35, 255)}.get(text_color, (76, 225, 240, 255))
    text_y = {'upper': 0.34, 'center': 0.55, 'lower': 0.62}.get(project.get('text_position') or 'center', 0.55)
    probe = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(probe)
    max_text_width = int(WIDTH * 0.90)
    while font_size > 34:
        font = ImageFont.truetype(FONT_PATH, font_size)
        lines = wrap_text(text, font, max_text_width, draw)
        line_height = int(font_size * 1.32)
        if len(lines) <= 9 and len(lines) * line_height <= int(HEIGHT * 0.48):
            break
        font_size -= 2
    chars_per_stage = len(text)
    typing_duration = chars_per_stage * speed_ms / 1000.0
    stage_duration = speed_ms / 1000.0
    list_path = folder / "typewriter.txt"
    with open(list_path, "w", encoding="utf-8") as listing:
        for count in range(chars_per_stage + 1):
            visible = text[:count]
            stage_lines = wrap_text(visible, font, max_text_width, draw) if visible.strip() else []
            image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
            painter = ImageDraw.Draw(image)
            line_height = int(font_size * 1.32)
            total_height = max(line_height, len(stage_lines) * line_height)
            y = int(HEIGHT * text_y - total_height / 2)
            for line in stage_lines:
                bounds = painter.textbbox((0, 0), line, font=font)
                x = (WIDTH - (bounds[2] - bounds[0])) // 2
                painter.text((x + 4, y + 6), line, font=font, fill=(0, 0, 0, 190), stroke_width=13, stroke_fill=(0, 0, 0, 170))
                painter.text((x, y), line, font=font, fill=text_fill, stroke_width=10, stroke_fill=(4, 22, 31, 255))
                painter.text((x, y), line, font=font, fill=text_fill, stroke_width=2, stroke_fill=(16, 89, 111, 255))
                y += line_height
            draw_channel_logo(image)
            image_path = folder / f"stage_{count:04d}.png"
            image.save(image_path, format="PNG", optimize=False, compress_level=1)
            listing.write(f"file '{image_path.as_posix()}'\n")
            if count < chars_per_stage:
                listing.write(f"duration {stage_duration:.6f}\n")
        final_path = folder / f"stage_{chars_per_stage:04d}.png"
        hold = max(0.1, duration - typing_duration)
        listing.write(f"file '{final_path.as_posix()}'\n")
        listing.write(f"duration {hold:.6f}\n")
        listing.write(f"file '{final_path.as_posix()}'\n")
    return list_path



def split_into_lines(text, font, max_width, draw):
    """Wrap a quote into display lines that fit the video width."""
    words = text.split()
    lines, current = [], []
    for word in words:
        candidate = " ".join(current + [word])
        if current and draw.textbbox((0, 0), candidate, font=font)[2] > max_width:
            lines.append(current)
            current = [word]
        else:
            current.append(word)
    if current:
        lines.append(current)
    return lines


def analyze_music_beat_boundaries(music_path, duration, words):
    """Detect musical beats with librosa and map each displayed word to a beat interval."""
    import numpy as np
    import librosa

    try:
        audio, sample_rate = librosa.load(music_path, sr=22050, mono=True, duration=duration)
        hop_length = 512
        onset_envelope = librosa.onset.onset_strength(
            y=audio, sr=sample_rate, hop_length=hop_length
        )
        tempo, beat_frames = librosa.beat.beat_track(
            onset_envelope=onset_envelope,
            sr=sample_rate,
            hop_length=hop_length,
            units="frames",
            trim=False,
        )
        beat_times = librosa.frames_to_time(
            beat_frames, sr=sample_rate, hop_length=hop_length
        )
        beat_times = np.asarray(
            [float(value) for value in beat_times if 0 < float(value) < duration],
            dtype=float,
        )
        beat_times = np.unique(beat_times)
        # Build exact beat boundaries. Allocate a whole-number count of detected
        # beat intervals to each word (weighted by word length), rather than
        # interpolating fractional beat positions across the song.
        beat_grid = np.concatenate(([0.0], beat_times, [float(duration)]))
        if len(beat_grid) < 2 or not np.all(np.isfinite(beat_grid)):
            raise ValueError("Beat grid kosong atau tidak valid.")
        interval_count = len(beat_grid) - 1
        if interval_count < len(words):
            raise ValueError("Jumlah ketukan lebih sedikit daripada jumlah kata.")
        weights = np.asarray([max(1, len(word)) for word in words], dtype=float)
        allocation = np.ones(len(words), dtype=int)
        remaining = interval_count - len(words)
        if remaining:
            shares = remaining * weights / weights.sum()
            whole = np.floor(shares).astype(int)
            allocation += whole
            left = remaining - int(whole.sum())
            order = np.argsort(-(shares - whole))
            for index in order[:left]:
                allocation[index] += 1
        boundaries = [0.0]
        beat_index = 0
        for beat_slots in allocation:
            beat_index += int(beat_slots)
            boundaries.append(float(beat_grid[beat_index]))
        boundaries[-1] = float(duration)
        boundaries = np.asarray(boundaries, dtype=float)
        if np.any(np.diff(boundaries) <= 0):
            raise ValueError("Batas ketukan tidak meningkat.")
        print(
            f"[KARAOKE] Beat analysis OK: tempo={tempo} detected_beats={len(beat_times)} words={len(words)}",
            flush=True,
        )
        return boundaries.tolist()
    except Exception as error:
        # A safe fallback keeps rendering available if a track has unusual audio.
        print(f"[KARAOKE] Beat analysis fallback: {error}", flush=True)
        weights = [max(1, len(word)) for word in words]
        total = sum(weights) or 1
        boundaries = [0.0]
        elapsed = 0.0
        for weight in weights:
            elapsed += duration * weight / total
            boundaries.append(elapsed)
        boundaries[-1] = float(duration)
        return boundaries


def transcribe_music_words(music_path, duration):
    """Extract sung lyrics from the music file with word-level timestamps."""
    from faster_whisper import WhisperModel

    model_name = os.getenv("WHISPER_MODEL", "small")
    cache_dir = os.getenv("WHISPER_CACHE_DIR")
    print(f"[LYRICS] Loading multilingual Whisper model: {model_name}", flush=True)
    model = WhisperModel(
        model_name,
        device="cpu",
        compute_type="int8",
        cpu_threads=max(1, min(8, os.cpu_count() or 2)),
        download_root=cache_dir,
    )
    language = os.getenv("WHISPER_LANGUAGE", "id").strip() or "id"
    print(f"[LYRICS] Forcing Whisper language: {language}", flush=True)
    segments, info = model.transcribe(
        str(music_path),
        language=language,
        beam_size=5,
        word_timestamps=True,
        condition_on_previous_text=False,
        vad_filter=False,
    )

    words = []
    for segment in segments:
        segment_words = segment.words or []
        if segment_words:
            for item in segment_words:
                token = (item.word or "").strip()
                if not token:
                    continue
                start = max(0.0, min(float(item.start), float(duration)))
                end = max(start, min(float(item.end), float(duration)))
                if end <= start:
                    continue
                words.append({"text": token, "start": start, "end": end})
        else:
            # Some Whisper segments contain vocal text but no word-level
            # timestamps. Use the detected vocal segment as timing evidence,
            # then divide only that segment across its recognized tokens.
            tokens = str(segment.text or "").split()
            segment_start = max(0.0, min(float(segment.start), float(duration)))
            segment_end = max(segment_start, min(float(segment.end), float(duration)))
            weights = [max(1, len(token.strip(".,!?;:\"'()[]{}"))) for token in tokens]
            total_weight = sum(weights) or 1
            cursor = segment_start
            for token, weight in zip(tokens, weights):
                next_cursor = cursor + (segment_end - segment_start) * weight / total_weight
                if next_cursor > cursor:
                    words.append({
                        "text": token,
                        "start": cursor,
                        "end": next_cursor,
                        "needs_review": True,
                        "timing_estimated": True,
                    })
                cursor = next_cursor

    if not words:
        print(
            "[LYRICS] No vocals detected; continuing without subtitle text.",
            flush=True,
        )
        return []
    print(
        f"[LYRICS] Transcription OK: language={info.language} "
        f"probability={info.language_probability:.2f} words={len(words)}",
        flush=True,
    )
    return words




async def _collect_kata_bijak_speech(text, destination, voice):
    import edge_tts

    voice_settings = {
        "id-ID-GadisNeural": {"label": "perempuan", "pitch": "-6Hz"},
        "id-ID-ArdiNeural": {"label": "laki-laki", "pitch": "-2Hz"},
    }
    if voice not in voice_settings:
        raise RuntimeError("Pilihan suara KATA BIJAK tidak dikenal.")
    selected = voice_settings[voice]
    communicator = edge_tts.Communicate(
        text,
        voice=voice,
        rate="-8%",
        pitch=selected["pitch"],
        boundary="WordBoundary",
    )
    words = []
    with open(destination, "wb") as audio_file:
        async for chunk in communicator.stream():
            if chunk.get("type") == "audio":
                audio_file.write(chunk["data"])
            elif chunk.get("type") == "WordBoundary":
                token_text = (chunk.get("text") or "").strip()
                if not token_text:
                    continue
                start = max(0.0, float(chunk.get("offset", 0)) / 10_000_000)
                span = max(0.04, float(chunk.get("duration", 0)) / 10_000_000)
                tokens = token_text.split()
                total_chars = sum(max(1, len(token)) for token in tokens)
                cursor = start
                for token in tokens:
                    token_duration = span * max(1, len(token)) / total_chars
                    words.append({
                        "text": token,
                        "start": cursor,
                        "end": cursor + token_duration,
                    })
                    cursor += token_duration
    if not os.path.getsize(destination):
        raise RuntimeError("Layanan suara tidak menghasilkan audio narasi.")
    if not words:
        raise RuntimeError("Layanan suara tidak mengembalikan sinkronisasi kata.")
    return words


def split_narration_chunks(text, max_chars=320):
    """Split long narration into sentence-aware chunks to avoid provider text limits."""
    import re

    sentences = re.split(r"(?<=[.!?…])\s+", (text or "").strip())
    chunks = []
    current = ""

    def append_piece(piece):
        nonlocal current
        piece = piece.strip()
        if not piece:
            return
        candidate = f"{current} {piece}".strip()
        if len(candidate) <= max_chars:
            current = candidate
            return
        if current:
            chunks.append(current)
            current = ""
        if len(piece) <= max_chars:
            current = piece
            return
        words = piece.split()
        for word in words:
            candidate = f"{current} {word}".strip()
            if len(candidate) > max_chars and current:
                chunks.append(current)
                current = word
            else:
                current = candidate

    for sentence in sentences:
        append_piece(sentence)
    if current:
        chunks.append(current)
    return chunks


def generate_kata_bijak_speech(title, quote, destination, voice="id-ID-GadisNeural"):
    narration = (title.strip() + ". " + quote.strip()).strip()
    if not narration:
        raise RuntimeError("Judul dan isi kata bijak tidak boleh kosong.")
    if voice in ("laras-cloned", "laras-female-cloned", "laras-male-cloned"):
        chunks = split_narration_chunks(narration)
        print(f"[TTS] Narasi kloning dibagi menjadi {len(chunks)} bagian agar tidak terpotong.", flush=True)
        with tempfile.TemporaryDirectory(prefix="getaran-tts-") as temp_dir:
            temp_dir = Path(temp_dir)
            chunk_paths = []
            for index, chunk in enumerate(chunks, start=1):
                print(f"[TTS] Membuat bagian {index}/{len(chunks)} ({len(chunk)} karakter).", flush=True)
                response = HTTP.post(
                    f"{LARAS_TTS_URL}/tts",
                    json={"text": chunk, "takes": 1},
                    timeout=(30, 300),
                )
                if not response.ok:
                    raise RuntimeError(f"Laras gagal membuat bagian {index}/{len(chunks)} ({response.status_code}): {response.text[:800]}")
                if not response.content:
                    raise RuntimeError(f"Laras tidak menghasilkan audio pada bagian {index}/{len(chunks)}.")
                chunk_path = temp_dir / f"narration-{index:03d}.wav"
                chunk_path.write_bytes(response.content)
                chunk_paths.append(chunk_path)

            concat_list = temp_dir / "narration_concat.txt"
            with concat_list.open("w", encoding="utf-8") as listing:
                for chunk_path in chunk_paths:
                    listing.write(f"file '{chunk_path.as_posix()}'\n")
            subprocess.run(
                ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                 "-f", "concat", "-safe", "0", "-i", str(concat_list),
                 "-vn", "-acodec", "pcm_s16le", str(destination)],
                check=True, capture_output=True, text=True, timeout=600,
            )

        if not os.path.getsize(destination):
            raise RuntimeError("Penggabungan audio Laras tidak menghasilkan narasi.")
        duration = probe_duration(destination)
        words = transcribe_music_words(destination, duration)
        if not words:
            raise RuntimeError("Audio Laras berhasil dibuat, tetapi sinkronisasi kata karaoke tidak terbaca.")
        print(f"[TTS] Narasi kloning lengkap: {len(words)} kata, {duration:.1f} detik dari {len(chunks)} bagian.", flush=True)
        return words

    voice_labels = {
        "id-ID-GadisNeural": "perempuan Indonesia",
        "id-ID-ArdiNeural": "laki-laki Indonesia",
    }
    if voice not in voice_labels:
        raise RuntimeError("Pilihan suara KATA BIJAK tidak didukung.")
    print(f"[TTS] Membuat narasi {voice_labels[voice]} ({voice}).", flush=True)
    words = asyncio.run(_collect_kata_bijak_speech(narration, destination, voice))
    print(f"[TTS] Narasi siap: {len(words)} kata.", flush=True)
    return words

def draw_main_quote(image, quote, project):
    """Keep the user's entered quote as a separate, static main-text layer."""
    if not (quote or "").strip():
        return
    font_size = max(42, min(96, int(project.get("text_size") or 72)))
    color = project.get("text_color") or "cyan"
    fill = {
        "cyan": (76, 225, 240, 255),
        "white": (255, 255, 255, 255),
        "gold": (255, 190, 35, 255),
    }.get(color, (76, 225, 240, 255))
    text_y = {"upper": 0.34, "kata_bijak_upper": 0.10, "center": 0.55, "lower": 0.62}.get(
        project.get("text_position") or "center", 0.55
    )
    painter = ImageDraw.Draw(image)
    max_width = int(WIDTH * 0.90)
    while font_size > 34:
        font = ImageFont.truetype(FONT_PATH, font_size)
        lines = wrap_text(quote, font, max_width, painter)
        line_height = int(font_size * 1.32)
        if len(lines) <= 9 and len(lines) * line_height <= int(HEIGHT * 0.40):
            break
        font_size -= 2
    font = ImageFont.truetype(FONT_PATH, font_size)
    lines = wrap_text(quote, font, max_width, painter)
    line_height = int(font_size * 1.32)
    total_height = len(lines) * line_height
    y = int(HEIGHT * text_y - total_height / 2)
    for line in lines:
        bounds = painter.textbbox((0, 0), line, font=font)
        x = (WIDTH - (bounds[2] - bounds[0])) // 2
        painter.text(
            (x + 4, y + 6), line, font=font, fill=(0, 0, 0, 190),
            stroke_width=13, stroke_fill=(0, 0, 0, 170)
        )
        painter.text(
            (x, y), line, font=font, fill=fill,
            stroke_width=10, stroke_fill=(4, 22, 31, 255)
        )
        painter.text(
            (x, y), line, font=font, fill=fill,
            stroke_width=2, stroke_fill=(16, 89, 111, 255)
        )
        y += line_height


def make_karaoke_sequence(duration, folder, music_path, quote, project, words_override=None):
    """Render word-synchronized karaoke from saved timing or fresh Whisper transcription."""
    settings = dict(project.get("project_settings") or {})
    saved_words = settings.get("subtitle_words")
    subtitles_locked = bool(settings.get("subtitle_locked") and saved_words)
    words = words_override if words_override is not None else (saved_words if saved_words else transcribe_music_words(music_path, duration))
    reference_lyrics = None if subtitles_locked else settings.get("subtitle_reference_lyrics")
    if reference_lyrics:
        words = align_lyrics_with_transcript(reference_lyrics, words, duration)
        settings["subtitle_words"] = words
        db_patch("gv_video_projects", {"id": project["id"]}, {"project_settings": settings})
        project["project_settings"] = settings
        print(f"[LYRICS] Applied temporary lyric reference to {len(words)} timed words.", flush=True)
    elif words and not saved_words and project.get("id"):
        settings["subtitle_words"] = words
        db_patch("gv_video_projects", {"id": project["id"]}, {"project_settings": settings})
        project["project_settings"] = settings
        print(f"[LYRICS] Saved editable word transcript: {len(words)} words.", flush=True)
    corrections = {} if subtitles_locked else ((project.get("project_settings") or {}).get("subtitle_corrections") or {})
    if corrections:
        import re
        for item in words:
            token = item.get("text", "")
            match = re.match(r"^([^\w]*)([\w'-]+)([^\w]*)$", token, flags=re.UNICODE)
            if not match:
                continue
            prefix, core, suffix = match.groups()
            replacement = corrections.get(core.lower())
            if replacement:
                if core[:1].isupper():
                    replacement = replacement[:1].upper() + replacement[1:]
                item["text"] = prefix + replacement + suffix
        print(f"[KARAOKE] Applied {len(corrections)} manual spelling correction(s).", flush=True)

    # Whisper can return a phrase containing multiple display words in one
    # timed segment. The subtitle layout splits that phrase into individual
    # words, so expand its timing interval proportionally before calculating
    # frame offsets. This keeps display-word indices aligned with timed words.
    expanded_words = []
    for item in words or []:
        parts = str(item.get("text") or "").split()
        if not parts:
            continue
        if len(parts) == 1:
            expanded_words.append(item)
            continue
        try:
            segment_start = float(item.get("start", 0))
            segment_end = float(item.get("end", segment_start))
        except (TypeError, ValueError):
            expanded_words.extend({**item, "text": part} for part in parts)
            continue
        segment_span = max(0.0, segment_end - segment_start)
        for part_index, part in enumerate(parts):
            expanded_words.append({
                **item,
                "text": part,
                "start": segment_start + segment_span * part_index / len(parts),
                "end": segment_start + segment_span * (part_index + 1) / len(parts),
            })
    words = expanded_words

    if not words:
        # Instrumental tracks still produce a valid MP4; show only the channel logo.
        image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        draw_channel_logo(image)
        image_path = folder / "karaoke_empty.png"
        image.save(image_path, format="PNG", optimize=False, compress_level=1)
        listing_path = folder / "karaoke_two_lines.txt"
        with open(listing_path, "w", encoding="utf-8") as listing:
            listing.write(f"file '{image_path.as_posix()}'\n")
            listing.write(f"duration {duration:.6f}\n")
            listing.write(f"file '{image_path.as_posix()}'\n")
        print("[KARAOKE] No sung lyrics detected; rendering without subtitles.", flush=True)
        return listing_path
    font_size = max(38, min(68, int(HEIGHT * 0.035)))
    probe = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(probe)
    max_width = int(WIDTH * 0.86)

    while font_size > 30:
        font = ImageFont.truetype(FONT_PATH, font_size)
        if max((draw.textbbox((0, 0), item["text"], font=font)[2] for item in words), default=0) <= max_width:
            break
        font_size -= 2
    font = ImageFont.truetype(FONT_PATH, font_size)

    lines = split_into_lines(" ".join(item["text"] for item in words), font, max_width, draw) or [[]]
    line_word_counts = [len(line) for line in lines]
    line_height = int(font_size * 1.45)
    panel_width = int(WIDTH * 0.92)
    panel_height = int(line_height * 2 + font_size * 0.85)
    panel_x = (WIDTH - panel_width) // 2
    panel_y = int(HEIGHT * 0.78) - panel_height // 2
    panel_y = max(12, min(HEIGHT - panel_height - 125, panel_y))
    line_ys = [
        panel_y + int(font_size * 0.35),
        panel_y + int(font_size * 0.35) + line_height,
    ]

    listing_path = folder / "karaoke_two_lines.txt"
    frame_number = 0
    global_word_offset = 0
    with open(listing_path, "w", encoding="utf-8") as listing:
        # Keep the intro free of karaoke highlighting. Whisper timestamps are
        # absolute offsets in the source track, so the concat timeline must
        # preserve the gap before the first detected sung word.
        first_word_start = max(0.0, min(float(words[0]["start"]), float(duration)))
        if first_word_start > 0.04:
            intro_image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
            draw_channel_logo(intro_image)
            intro_path = folder / "karaoke_intro.png"
            intro_image.save(intro_path, format="PNG", optimize=False, compress_level=1)
            listing.write(f"file '{intro_path.as_posix()}'\n")
            listing.write(f"duration {first_word_start:.6f}\n")
            print(
                f"[KARAOKE] Intro preserved: first lyric highlight starts at {first_word_start:.2f}s",
                flush=True,
            )

        for active_line_index, active_words in enumerate(lines):
            if active_line_index % 2 == 0:
                visible_lines = [
                    lines[active_line_index],
                    lines[active_line_index + 1] if active_line_index + 1 < len(lines) else [],
                ]
                active_row = 0
            else:
                visible_lines = [
                    lines[active_line_index + 1] if active_line_index + 1 < len(lines) else [],
                    lines[active_line_index],
                ]
                active_row = 1

            for active_word_index, _active_word in enumerate(active_words):
                image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
                if (project.get("project_settings") or {}).get("workflow_type") not in ("kata_bijak", "kata_bijak_short"):
                    draw_main_quote(image, quote, project)
                painter = ImageDraw.Draw(image)
                for row_index, row_words in enumerate(visible_lines):
                    if not row_words:
                        continue
                    widths = [
                        painter.textbbox((0, 0), word, font=font)[2]
                        for word in row_words
                    ]
                    space_width = painter.textbbox((0, 0), " ", font=font)[2]
                    line_width = sum(widths) + space_width * (len(widths) - 1)
                    x = (WIDTH - line_width) // 2
                    y = line_ys[row_index]
                    for word_index, word in enumerate(row_words):
                        is_active = row_index == active_row and word_index == active_word_index
                        fill = (255, 210, 55, 255) if is_active else (255, 255, 255, 255)
                        # Transparent subtitle: readable shadow, no panel or filled box.
                        painter.text(
                            (x + 3, y + 4), word, font=font,
                            fill=(0, 0, 0, 225), stroke_width=4,
                            stroke_fill=(0, 0, 0, 210)
                        )
                        painter.text(
                            (x, y), word, font=font, fill=fill,
                            stroke_width=1, stroke_fill=(8, 12, 20, 230)
                        )
                        x += widths[word_index] + space_width

                draw_channel_logo(image)
                image_path = folder / f"karaoke_{frame_number:04d}.png"
                image.save(image_path, format="PNG", optimize=False, compress_level=6 if duration > 300 else 1)
                listing.write(f"file '{image_path.as_posix()}'\n")

                word_position = global_word_offset + active_word_index
                current_start = words[word_position]["start"]
                if word_position + 1 < len(words):
                    next_start = words[word_position + 1]["start"]
                    frame_duration = max(0.06, next_start - current_start)
                else:
                    frame_duration = max(0.06, duration - current_start)
                listing.write(f"duration {frame_duration:.6f}\n")
                frame_number += 1
            global_word_offset += line_word_counts[active_line_index]

        last_path = folder / f"karaoke_{frame_number - 1:04d}.png"
        listing.write(f"file '{last_path.as_posix()}'\n")
    print(
        f"[KARAOKE] Two-line lyric captions generated from MP3: {len(words)} words",
        flush=True,
    )
    return listing_path


def render_video(project, music_asset, background_asset, music_path, background_path, output_path, workdir, job_id, narration_path=None, narration_words=None):
    is_narration = narration_path is not None
    duration = probe_duration(narration_path if is_narration else music_path)
    clip_duration = probe_duration(background_path) if background_path else None
    aspect_ratio = project.get("aspect_ratio", "9:16")
    if aspect_ratio == "16:9":
        if is_narration and duration > 180:
            raise RuntimeError(
                f"Durasi narasi {duration:.1f} detik melewati batas maksimal 180 detik (3 menit) untuk video 16:9."
            )
        if duration > 60 * 60:
            raise RuntimeError(
                f"Durasi audio {duration / 60:.1f} menit melewati batas maksimal 60 menit untuk video 16:9."
            )
    elif aspect_ratio == "9:16":
        minimum_duration = 0 if is_narration else 40
        if not minimum_duration <= duration <= 60:
            if is_narration:
                raise RuntimeError(f"Durasi narasi {duration:.1f} detik melewati batas maksimal 60 detik untuk video 9:16. Pilih format 16:9 untuk narasi yang lebih panjang.")
            raise RuntimeError(f"Durasi musik {duration:.1f} detik di luar rentang 40–60 detik untuk video 9:16.")

    else:
        raise RuntimeError(f"Rasio video tidak didukung: {aspect_ratio}. Pilih 9:16 atau 16:9.")

    if clip_duration is not None and not 7.0 <= clip_duration <= 15.0:
        raise RuntimeError(f"Durasi video latar {clip_duration:.1f} detik di luar rentang 7–15 detik.")

    quote = (project.get("quote_text") or "").strip()
    karaoke_list = make_karaoke_sequence(
        duration, workdir, music_path or narration_path, quote, project,
        words_override=(narration_words if is_narration else ((project.get("project_settings") or {}).get("subtitle_words") or None)),
    )
    command = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostats", "-progress", "pipe:1", "-y"]
    filters = []
    use_stream_loop = bool(background_path) and aspect_ratio == "16:9" and duration > 300
    if not background_path:
        command += ["-f", "lavfi", "-i", f"color=c=black:s={WIDTH}x{HEIGHT}:r={FPS}:d={duration:.3f}"]
        video_input_count = 1
        filters.append("[0:v]format=yuv420p[background]")
    elif use_stream_loop:
        command += ["-stream_loop", "-1", "-i", background_path]
        video_input_count = 1
        filters.append(
            f"[0:v]settb=AVTB,setpts=PTS-STARTPTS,"
            f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
            f"crop={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p,"
            f"trim=duration={duration:.3f},setpts=PTS-STARTPTS[background]"
        )
    else:
        # Main 16:9 videos need a longer blend at each repeated background seam.
        # Keep the existing short crossfade untouched for the 9:16 Shorts pipeline.
        if aspect_ratio == "16:9":
            crossfade = min(1.5, clip_duration / 4)
        else:
            crossfade = min(CROSSFADE_SECONDS, clip_duration / 5)
        step = clip_duration - crossfade
        segments = max(1, math.ceil(max(0, duration - clip_duration) / step) + 1)
        for _ in range(segments):
            command += ["-i", background_path]
        video_input_count = segments
        for index in range(segments):
            filters.append(
                f"[{index}:v]settb=AVTB,setpts=PTS-STARTPTS,"
                f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
                f"crop={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p[v{index}]"
            )
        previous = "v0"
        for index in range(1, segments):
            output_label = f"x{index}"
            offset = index * step
            filters.append(
                f"[{previous}][v{index}]xfade=transition=fade:duration={crossfade:.4f}:offset={offset:.4f}[{output_label}]"
            )
            previous = output_label
        filters.append(f"[{previous}]trim=duration={duration:.3f},setpts=PTS-STARTPTS[background]")

    if is_narration:
        speech_index = video_input_count
        command += ["-i", narration_path]
        if music_path:
            music_index = video_input_count + 1
            command += ["-i", music_path]
            filters.append(f"[{speech_index}:a:0]volume=1.0[voice]")
            filters.append(f"[{music_index}:a:0]volume=0.16[bed]")
            filters.append("[voice][bed]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.95[aout]")
            audio_map = "[aout]"
            overlay_index = video_input_count + 2
        else:
            audio_map = f"{speech_index}:a:0"
            overlay_index = video_input_count + 1
    else:
        music_index = video_input_count
        command += ["-i", music_path]
        audio_map = f"{music_index}:a:0"
        overlay_index = video_input_count + 1

    command += ["-f", "concat", "-safe", "0", "-i", str(karaoke_list)]
    filters.append(
        f"[{overlay_index}:v]fps={FPS},format=rgba,"
        f"tpad=stop_mode=clone:stop_duration={duration:.3f}[karaoke]"
    )
    filters.append("[background][karaoke]overlay=shortest=0:format=auto,format=yuv420p[vout]")

    if aspect_ratio == "16:9":
        audio_bps = 96_000
        target_total_bps = int(MAX_RENDER_UPLOAD_BYTES * 8 / duration * 0.88)
        video_bps = min(2_000_000, target_total_bps - audio_bps)
        minimum_video_bps = 300_000
        if video_bps < minimum_video_bps:
            required_limit_mb = math.ceil(
                (duration * (minimum_video_bps + audio_bps) / 0.88) / (8 * 1024 * 1024)
            )
            raise RuntimeError(
                f"Durasi {duration / 60:.1f} menit tidak dapat disimpan dengan kualitas minimum "
                f"pada batas unggah {MAX_RENDER_UPLOAD_BYTES / (1024 * 1024):.0f} MiB. "
                f"Naikkan Global file size limit Supabase menjadi setidaknya {required_limit_mb} MiB "
                "pada Storage Settings (memerlukan paket yang mendukung), lalu sesuaikan "
                "MAX_RENDER_UPLOAD_BYTES pada workflow GETARAN."
            )
        video_rate = f"{video_bps}"
        max_rate = f"{int(video_bps * 1.12)}"
        buffer_size = f"{int(video_bps * 2)}"
        audio_rate = "96k"
    else:
        video_rate, max_rate, buffer_size, audio_rate = "2000k", "2400k", "4800k", "192k"

    command += [
        "-filter_complex", ";".join(filters),
        "-map", "[vout]", "-map", audio_map,
        "-t", f"{duration:.3f}",
        "-c:v", "libx264", "-preset", "veryfast",
        "-b:v", video_rate, "-maxrate", max_rate, "-bufsize", buffer_size,
        "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-c:a", "aac", "-b:a", audio_rate, "-movflags", "+faststart",
        output_path,
    ]
    global _ACTIVE_FFMPEG_PROCESS, _ACTIVE_FFMPEG_LOG_PATH
    ffmpeg_log_path = str(Path(tempfile.gettempdir()) / f"getaran-ffmpeg-{job_id}.log")
    _ACTIVE_FFMPEG_LOG_PATH = ffmpeg_log_path
    print(f"[FFMPEG] Starting encode; diagnostics={ffmpeg_log_path}", flush=True)
    ffmpeg_log_file = open(ffmpeg_log_path, "w", encoding="utf-8", errors="replace")
    process = subprocess.Popen(
        command,
        stdout=subprocess.PIPE,
        stderr=ffmpeg_log_file,
        text=True,
        bufsize=1,
        start_new_session=True,
    )
    _ACTIVE_FFMPEG_PROCESS = process
    last_progress_update = 0.0
    try:
        for line in process.stdout:
            if line.startswith("out_time_ms="):
                try:
                    rendered_seconds = int(line.split("=", 1)[1].strip()) / 1_000_000
                    progress = 15 + min(75, int(rendered_seconds / duration * 75))
                    now = time.time()
                    if now - last_progress_update >= 2:
                        db_patch("gv_render_jobs", {"id": job_id}, {"progress": progress})
                        last_progress_update = now
                except (ValueError, ZeroDivisionError):
                    pass
        try:
            return_code = process.wait(timeout=5 * 60 * 60)
        except subprocess.TimeoutExpired:
            stop_active_ffmpeg()
            raise RuntimeError("Proses FFmpeg melewati batas waktu 5 jam.")
        ffmpeg_log_file.flush()
        _print_ffmpeg_log_tail("FFMPEG")
        if return_code != 0:
            raise RuntimeError(
                f"FFmpeg gagal (kode {return_code}). Log: {ffmpeg_log_path}"
            )
        print(f"[FFMPEG] Encode completed successfully; log={ffmpeg_log_path}", flush=True)
        return duration
    finally:
        ffmpeg_log_file.close()
        _ACTIVE_FFMPEG_PROCESS = None
        _ACTIVE_FFMPEG_LOG_PATH = None

def project_video_filename(project, existing_paths):
    """Use exactly two title words; add 01, 02, ... when the name is already used."""
    import re
    raw_title = (project.get("title") or "").strip()
    normalized = raw_title
    try:
        import unicodedata
        normalized = unicodedata.normalize("NFKD", raw_title).encode("ascii", "ignore").decode("ascii")
    except Exception:
        pass
    words = re.findall(r"[A-Za-z0-9]+", normalized)[:2]
    if len(words) < 2:
        words = (words + ["Video", "Getaran"])[:2]
    base = "-".join(word.lower() for word in words)
    used = set(existing_paths)
    candidate = f"{base}.mp4"
    suffix = 1
    while candidate in used:
        candidate = f"{base}-{suffix:02d}.mp4"
        suffix += 1
    return candidate

def process_job(job):
    global WIDTH, HEIGHT
    job_id, project_id = job["job_id"], job["project_id"]
    project_rows = db_rows("gv_video_projects", id=f"eq.{project_id}", select="*")
    if not project_rows:
        raise RuntimeError("Proyek video tidak ditemukan.")
    project = project_rows[0]
    WIDTH, HEIGHT = (1080, 1920) if project.get("aspect_ratio", "9:16") == "9:16" else (1920, 1080)
    settings = project.get("project_settings") or {}
    if settings.get("short_edit_status") in ("queued", "processing"):
        WIDTH, HEIGHT = 1080, 1920
        process_music_short_edit(project, job, {
            "db_rows": db_rows, "db_patch": db_patch, "storage_download": storage_download,
            "storage_upload": storage_upload, "probe_duration": probe_duration,
            "transcribe_music_words": transcribe_music_words,
            "make_karaoke_sequence": make_karaoke_sequence,
        })
        return
    if settings.get("shorts_batch_status") in ("queued", "processing"):
        WIDTH, HEIGHT = 1080, 1920
        process_kata_bijak_shorts_batch(project, job, {
            "api": api,
            "db_rows": db_rows,
            "db_patch": db_patch,
            "storage_download": storage_download,
            "storage_upload": storage_upload,
            "probe_duration": probe_duration,
            "transcribe_music_words": transcribe_music_words,
            "make_karaoke_sequence": make_karaoke_sequence,
            "headers": HEADERS,
        })
        return
    is_kata_bijak = settings.get("workflow_type") == "kata_bijak"
    music_rows = db_rows("gv_media_assets", id=f"eq.{project['music_asset_id']}", select="*") if project.get("music_asset_id") else []
    video_rows = db_rows("gv_media_assets", id=f"eq.{project['background_asset_id']}", select="*") if project.get("background_asset_id") else []
    if (not video_rows and not is_kata_bijak) or (not is_kata_bijak and not music_rows):
        raise RuntimeError("File musik/video latar proyek tidak lengkap.")
    music_asset = music_rows[0] if music_rows else None
    video_asset = video_rows[0] if video_rows else None
    if music_asset:
        music_asset["storage_bucket"] = "gv-music"
    if video_asset:
        video_asset["storage_bucket"] = "gv-backgrounds"

    with tempfile.TemporaryDirectory(prefix=f"getaran-{job_id}-") as temp:
        folder = Path(temp)
        music_path = folder / "music.mp3" if music_asset else None
        background_path = folder / "background.mp4" if video_asset else None
        output_path = folder / "final.mp4"
        print(f"[STAGE] job={job_id}: downloading source assets.", flush=True)
        if music_asset:
            storage_download(music_asset["storage_bucket"], music_asset["storage_path"], music_path)
        db_patch("gv_render_jobs", {"id": job_id}, {"progress": 8})
        if video_asset:
            storage_download(video_asset["storage_bucket"], video_asset["storage_path"], background_path)
        db_patch("gv_render_jobs", {"id": job_id}, {"progress": 15})
        print(f"[STAGE] job={job_id}: source downloads complete; preparing narration/render.", flush=True)
        if is_kata_bijak:
            selected_voice = settings.get("narration_voice") or "id-ID-GadisNeural"
            is_cloned_voice = selected_voice in ("laras-cloned", "laras-female-cloned", "laras-male-cloned")
            narration_path = folder / ("narration.wav" if is_cloned_voice else "narration.mp3")
            if is_cloned_voice:
                voice_gender = "male" if selected_voice == "laras-male-cloned" else "female"
                reference_path = folder / "suara.mp3"
                download_latest_voice_sample(reference_path, gender=voice_gender)
                start_laras_tts(reference_path)
                try:
                    narration_words = generate_kata_bijak_speech(
                        project.get("title") or "",
                        project.get("quote_text") or "",
                        narration_path,
                        voice=selected_voice,
                    )
                finally:
                    stop_laras_tts()
            else:
                narration_words = generate_kata_bijak_speech(
                    project.get("title") or "",
                    project.get("quote_text") or "",
                    narration_path,
                    voice=selected_voice,
                )
            duration = render_video(project, music_asset, video_asset, music_path, background_path, output_path, folder, job_id,
                                    narration_path=narration_path, narration_words=narration_words)
        else:
            duration = render_video(project, music_asset, video_asset, music_path, background_path, output_path, folder, job_id)
        print(f"[STAGE] job={job_id}: FFmpeg render completed; preparing output upload.", flush=True)
        output_size = os.path.getsize(output_path)
        print(
            f"[RENDER] MP4 ready: {output_size / (1024 * 1024):.1f} MiB "
            f"(upload ceiling {MAX_RENDER_UPLOAD_BYTES / (1024 * 1024):.0f} MiB)",
            flush=True,
        )
        if output_size > MAX_RENDER_UPLOAD_BYTES:
            raise RuntimeError(
                f"Ukuran MP4 {output_size / (1024 * 1024):.1f} MiB melewati batas unggah "
                f"GETARAN {MAX_RENDER_UPLOAD_BYTES / (1024 * 1024):.0f} MiB. "
                "Periksa Global file size limit di Supabase Storage Settings."
            )
        db_patch("gv_render_jobs", {"id": job_id}, {"progress": 90})
        existing_projects = db_rows(
            "gv_video_projects",
            user_id=f"eq.{job['user_id']}",
            select="id,output_path",
            output_path="not.is.null",
        )
        existing_names = [
            row["output_path"].rsplit("/", 1)[-1]
            for row in existing_projects
            if row.get("id") != project_id and row.get("output_path")
        ]
        # Include Storage objects too: a prior failed render may have left an
        # MP4 behind even though its database output_path was never saved.
        existing_names.extend(storage_list_names("gv-rendered-videos", job["user_id"]))
        output_filename = project_video_filename(project, existing_names)
        output_object = f"{job['user_id']}/{output_filename}"
        print(f"[STAGE] job={job_id}: uploading MP4 to Supabase Storage.", flush=True)
        storage_upload("gv-rendered-videos", output_object, output_path)
        completed_settings = dict(project.get("project_settings") or {})
        completed_settings.pop("subtitle_reference_lyrics", None)
        db_patch("gv_video_projects", {"id": project_id}, {
            "status": "completed",
            "output_bucket": "gv-rendered-videos",
            "output_path": output_object,
            "output_duration_seconds": round(duration, 3),
            "render_error": None,
            "project_settings": completed_settings,
        })
        db_patch("gv_render_jobs", {"id": job_id}, {
            "status": "completed", "progress": 100, "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "error_message": None,
        })
        print(f"[DONE] job={job_id} project={project_id} duration={duration:.2f}s output={output_object}", flush=True)


def fail_job(job, error):
    message = str(error)[:4000]
    try:
        db_patch("gv_render_jobs", {"id": job["job_id"]}, {
            "status": "failed", "error_message": message,
            "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        })
        project_rows = db_rows("gv_video_projects", id=f"eq.{job['project_id']}", select="id,project_settings,output_path")
        project_settings = (project_rows[0].get("project_settings") or {}) if project_rows else {}
        if "subtitle_reference_lyrics" in project_settings:
            project_settings.pop("subtitle_reference_lyrics", None)
            db_patch("gv_video_projects", {"id": job["project_id"]}, {"project_settings": project_settings})
        if project_settings.get("short_edit_status") in ("queued", "processing"):
            project_settings.update({"short_edit_status": "failed", "short_edit_error": message})
            db_patch("gv_video_projects", {"id": job["project_id"]}, {"project_settings": project_settings})
        elif project_settings.get("shorts_batch_status") in ("queued", "processing"):
            project_settings.update({
                "shorts_batch_status": "failed",
                "shorts_batch_error": message,
            })
            # A Shorts batch operates on an already completed master video.
            # Keep that master visible in the results list even if Shorts fail.
            restore_fields = {"project_settings": project_settings}
            if project_rows and project_rows[0].get("output_path"):
                restore_fields.update({"status": "completed", "render_error": None})
            db_patch("gv_video_projects", {"id": job["project_id"]}, restore_fields)
        elif project_rows and project_rows[0].get("output_path"):
            db_patch("gv_video_projects", {"id": job["project_id"]}, {
                "status": "completed", "render_error": message,
            })
        else:
            db_patch("gv_video_projects", {"id": job["project_id"]}, {
                "status": "failed", "render_error": message,
            })
    except Exception:
        traceback.print_exc()
    print(f"[FAILED] job={job.get('job_id')} error={message}", flush=True)


def claim_job():
    result = api("POST", "/rest/v1/rpc/gv_claim_next_render_job", json={})
    return result[0] if result else None


def main():
    print("[GETARAN VIRTUAL] FFmpeg worker started; waiting for render jobs.", flush=True)
    while True:
        try:
            job = claim_job()
            if not job:
                time.sleep(POLL_SECONDS)
                continue
            print(f"[START] job={job['job_id']} project={job['project_id']}", flush=True)
            try:
                process_job(job)
            except Exception as error:
                traceback.print_exc()
                fail_job(job, error)
        except Exception:
            traceback.print_exc()
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
