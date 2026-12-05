"""Automatic seven-Shorts extraction for completed 16:9 Kata Bijak videos."""
import bisect
import io
import math
import re
import subprocess
import tempfile
import time
from pathlib import Path

from PIL import Image


HOOK_PHRASES = {
    "jangan pernah": 5.0,
    "tidak semua": 4.2,
    "tak semua": 4.0,
    "ternyata": 3.8,
    "ingatlah": 3.6,
    "ketahuilah": 3.6,
    "sebenarnya": 3.3,
    "jangan": 3.2,
    "pernahkah": 3.1,
    "berhenti": 2.9,
    "percayalah": 2.9,
    "ingat": 2.7,
    "kadang": 2.5,
    "ketika": 2.2,
    "meskipun": 2.0,
    "walaupun": 2.0,
    "rahasia": 2.4,
    "mungkin": 1.8,
    "hidup": 1.3,
    "kamu": 1.0,
}
EMOTIONAL_WORDS = {
    "berjuang", "menyerah", "kehilangan", "bahagia", "sabar", "ikhlas",
    "cinta", "luka", "kecewa", "mimpi", "gagal", "berhasil", "takdir",
    "kesempatan", "waktu", "perubahan", "percaya", "perjuangan", "sendiri",
    "menghargai", "mengerti", "terluka", "kuat", "bangkit", "berharga",
}


def _clean_word(value):
    return re.sub(r"\s+", " ", str(value or "")).strip()


def select_seven_hook_segments(words, duration):
    """Choose exactly seven 15–30s, non-overlapping speech windows using transcript cues."""
    usable = []
    for item in words or []:
        token = _clean_word(item.get("text"))
        try:
            start = float(item.get("start", 0))
            end = float(item.get("end", start))
        except (TypeError, ValueError):
            continue
        if token and math.isfinite(start) and math.isfinite(end) and end > start:
            usable.append({"text": token, "start": max(0.0, start), "end": min(float(duration), end)})
    usable = [item for item in usable if item["end"] > item["start"]]
    if len(usable) < 35:
        raise RuntimeError("Narasi video terlalu sedikit terbaca untuk memilih tujuh hook yang utuh.")

    sentence_starts = [0]
    sentence_ends = []
    for index, item in enumerate(usable):
        previous = usable[index - 1] if index else None
        following = usable[index + 1] if index + 1 < len(usable) else None
        if index and previous:
            gap = item["start"] - previous["end"]
            if gap >= 0.48 or re.search(r"[.!?…][\"')\]]*$", previous["text"]):
                sentence_starts.append(index)
        if not following:
            sentence_ends.append(index)
        else:
            gap = following["start"] - item["end"]
            if gap >= 0.48 or re.search(r"[.!?…][\"')\]]*$", item["text"]):
                sentence_ends.append(index)

    if len(sentence_starts) < 8:
        fallback_starts = []
        next_allowed = 0.0
        for index, item in enumerate(usable):
            if item["start"] >= next_allowed:
                fallback_starts.append(index)
                next_allowed = item["start"] + 3.0
        sentence_starts = sorted(set(sentence_starts + fallback_starts))

    if len(sentence_ends) < 8:
        fallback_ends = []
        next_allowed = 0.0
        for index, item in enumerate(usable):
            if item["end"] >= next_allowed:
                fallback_ends.append(index)
                next_allowed = item["end"] + 1.6
        sentence_ends = sorted(set(sentence_ends + fallback_ends))

    end_times = [(usable[index]["end"], index) for index in sentence_ends]
    candidates = {}
    targets = (17.0, 21.0, 25.0, 29.0)
    for start_index in sentence_starts:
        start_item = usable[start_index]
        clip_start = max(0.0, start_item["start"] - 0.12)
        possible = []
        for end_time, end_index in end_times:
            clip_end = min(float(duration), end_time + 0.18)
            span = clip_end - clip_start
            if 15.0 <= span <= 30.0 and end_index > start_index:
                possible.append((abs(span - 22.0), clip_end, end_index, span))
        if not possible:
            continue
        chosen = []
        for target in targets:
            nearest = min(possible, key=lambda item: abs(item[3] - target))
            if nearest not in chosen:
                chosen.append(nearest)
        for _, clip_end, end_index, span in chosen:
            selected_words = usable[start_index:end_index + 1]
            phrase = " ".join(item["text"] for item in selected_words)
            normalized = re.sub(r"[^\w\s'-]", "", phrase.lower())
            first_six = " ".join(normalized.split()[:6])
            hook_score = 0.0
            for phrase_key, weight in HOOK_PHRASES.items():
                if first_six.startswith(phrase_key):
                    hook_score = max(hook_score, weight)
                elif phrase_key in first_six:
                    hook_score = max(hook_score, weight * 0.48)
            tokens = re.findall(r"[a-zA-ZÀ-ÿ]+", normalized.lower())
            emotional_count = sum(1 for token in tokens if token in EMOTIONAL_WORDS)
            density = len(tokens) / max(span, 1.0)
            density_score = 1.0 if 0.9 <= density <= 4.5 else 0.25
            ending_score = 1.0 if re.search(r"[.!?…][\"')\]]*$", selected_words[-1]["text"]) else 0.25
            duration_score = max(0.0, 1.5 - abs(span - 22.0) / 12.0)
            score = hook_score + min(2.0, emotional_count * 0.28) + density_score + ending_score + duration_score
            key = (round(clip_start, 2), round(clip_end, 2))
            candidates[key] = {
                "start": clip_start,
                "end": clip_end,
                "duration": span,
                "text": phrase,
                "score": score,
                "word_count": len(selected_words),
            }

    ordered = sorted(candidates.values(), key=lambda item: (item["start"], item["end"]))
    if len(ordered) < 7:
        raise RuntimeError("Tidak ditemukan tujuh bagian narasi berdurasi 15–30 detik. Pastikan video 16:9 cukup panjang dan narasinya terbaca.")

    starts = [item["start"] for item in ordered]
    from functools import lru_cache

    @lru_cache(maxsize=None)
    def solve(index, remaining, region_mask):
        if remaining == 0:
            return 0.0, ()
        if index >= len(ordered) or len(ordered) - index < remaining:
            return -1e9, ()
        skip_score, skip_items = solve(index + 1, remaining, region_mask)
        item = ordered[index]
        next_index = bisect.bisect_left(starts, item["end"] + 0.65, lo=index + 1)
        region = min(2, max(0, int((item["start"] / max(duration, 1.0)) * 3)))
        bit = 1 << region
        diversity_bonus = 0.9 if not (region_mask & bit) else 0.0
        take_tail_score, take_tail_items = solve(next_index, remaining - 1, region_mask | bit)
        take_score = item["score"] + diversity_bonus + take_tail_score
        if take_score > skip_score:
            return take_score, (index,) + take_tail_items
        return skip_score, skip_items

    _, chosen_indices = solve(0, 7, 0)
    if len(chosen_indices) != 7:
        raise RuntimeError("Sistem belum menemukan tujuh bagian hook yang berbeda tanpa tumpang tindih.")
    selected = [ordered[index] for index in chosen_indices]
    selected.sort(key=lambda item: item["start"])
    for index in range(1, len(selected)):
        if selected[index]["start"] < selected[index - 1]["end"]:
            raise RuntimeError("Analisis menghasilkan potongan yang bertumpang tindih. Proses dibatalkan.")
    return selected


def _probe_dimensions(path):
    raw = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height",
        "-of", "csv=s=x:p=0", str(path),
    ], text=True, timeout=30).strip()
    width, height = [int(value) for value in raw.split("x", 1)]
    if width <= 0 or height <= 0:
        raise RuntimeError("Ukuran video latar tidak valid.")
    return width, height


def _score_crop(image, x, crop_width):
    import numpy as np

    width, height = image.size
    left = max(0, min(width - crop_width, int(x)))
    crop = image.crop((left, 0, left + crop_width, height)).resize((72, 128), Image.Resampling.BILINEAR)
    pixels = np.asarray(crop, dtype=np.float32)
    gray = pixels.mean(axis=2)
    contrast = float(gray.std())
    edges = float(abs(np.diff(gray, axis=0)).mean() + abs(np.diff(gray, axis=1)).mean())
    saturation = float((pixels.max(axis=2) - pixels.min(axis=2)).mean())
    return edges * 0.62 + contrast * 0.27 + saturation * 0.11


def choose_best_blur_crop(video_path):
    """Compare left/center/right vertical crops; choose the most visually informative zone."""
    import av
    import numpy as np

    width, height = _probe_dimensions(video_path)
    crop_width = min(width, max(1, round(height * 9 / 16)))
    frames = []
    try:
        container = av.open(str(video_path))
        next_sample = 0.0
        for frame in container.decode(video=0):
            timestamp = float(frame.time or 0.0)
            if timestamp + 0.01 < next_sample:
                continue
            array = frame.to_ndarray(format="rgb24")
            image = Image.fromarray(array).convert("RGB")
            image.thumbnail((480, 480), Image.Resampling.BILINEAR)
            frames.append(image)
            next_sample = timestamp + 1.8
            if len(frames) >= 6:
                break
        container.close()
    except Exception as error:
        print(f"[SHORTS] Background visual analysis fallback: {error}", flush=True)

    if not frames:
        fallback = subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(video_path),
            "-frames:v", "1", "-vf", "scale=480:-1", "-f", "image2pipe", "-vcodec", "png", "pipe:1",
        ], capture_output=True, timeout=60, check=False)
        if fallback.stdout:
            try:
                frames = [Image.open(io.BytesIO(fallback.stdout)).convert("RGB")]
            except Exception:
                frames = []
    if not frames:
        return max(0, (width - crop_width) // 2), crop_width

    scaled_width, scaled_height = frames[0].size
    scaled_crop = min(scaled_width, max(1, round(scaled_height * 9 / 16)))
    zone_width = scaled_width / 3
    if scaled_crop <= zone_width:
        positions = [round(i * zone_width + (zone_width - scaled_crop) / 2) for i in range(3)]
    else:
        positions = [0, (scaled_width - scaled_crop) // 2, scaled_width - scaled_crop]
    scores = []
    for position in positions:
        score = sum(_score_crop(frame, position, scaled_crop) for frame in frames) / len(frames)
        scores.append(score)
    best_small_x = positions[max(range(3), key=lambda index: scores[index])]
    scale = width / scaled_width
    native_x = max(0, min(width - crop_width, round(best_small_x * scale)))
    print(
        f"[SHORTS] Background crop analysis: left={scores[0]:.1f}, "
        f"center={scores[1]:.1f}, right={scores[2]:.1f}; selected x={native_x}",
        flush=True,
    )
    return native_x, crop_width


def _render_short(background_path, source_path, output_path, start, duration, crop_x, crop_width):
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-stream_loop", "-1", "-i", str(background_path),
        "-ss", f"{start:.3f}", "-i", str(source_path),
        "-filter_complex",
        (
            f"[0:v]crop={crop_width}:ih:{crop_x}:0,"
            "scale=1080:1920:flags=lanczos,boxblur=28:10,"
            "eq=brightness=-0.12:saturation=0.88[blur];"
            "[1:v]scale=1080:-2:force_original_aspect_ratio=decrease:flags=lanczos[main];"
            "[blur][main]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p[vout]"
        ),
        "-map", "[vout]", "-map", "1:a:0",
        "-t", f"{duration:.3f}", "-shortest",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
        "-maxrate", "2500k", "-bufsize", "5000k",
        "-pix_fmt", "yuv420p", "-r", "30",
        "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
        str(output_path),
    ]
    result = subprocess.run(command, capture_output=True, text=True, timeout=45 * 60)
    if result.returncode != 0:
        raise RuntimeError("FFmpeg gagal membuat Shorts: " + (result.stderr or "")[-1800:])
    if not output_path.is_file() or output_path.stat().st_size < 20_000:
        raise RuntimeError("File Shorts tidak terbentuk atau ukurannya tidak valid.")


def process_kata_bijak_shorts_batch(project, job, helpers):
    """Analyze one finished 16:9 master and render seven child Shorts in its folder."""
    parent_id = project["id"]
    user_id = job["user_id"]
    settings = dict(project.get("project_settings") or {})
    batch_id = settings.get("shorts_batch_id")
    if not batch_id:
        raise RuntimeError("ID batch Shorts tidak ditemukan. Muat ulang video induk lalu coba lagi.")
    if project.get("aspect_ratio") != "16:9":
        raise RuntimeError("Fitur Buat 7 Shorts hanya tersedia untuk video induk 16:9.")
    if not project.get("output_path"):
        raise RuntimeError("File video induk belum tersedia.")
    settings.update({
        "shorts_batch_status": "processing",
        "shorts_batch_progress": 0,
        "shorts_batch_completed_count": 0,
        "shorts_batch_error": None,
    })
    helpers["db_patch"]("gv_video_projects", {"id": parent_id}, {"project_settings": settings})
    parent_duration = float(project.get("output_duration_seconds") or 0)
    if parent_duration and parent_duration < 110:
        raise RuntimeError("Video induk minimal 1 menit 50 detik agar tujuh Shorts 15 detik dapat dibuat tanpa pengulangan waktu.")

    db_rows = helpers["db_rows"]
    db_patch = helpers["db_patch"]
    api = helpers["api"]
    storage_download = helpers["storage_download"]
    storage_upload = helpers["storage_upload"]
    probe_duration = helpers["probe_duration"]
    transcribe_words = helpers["transcribe_music_words"]

    bucket = project.get("output_bucket") or "gv-rendered-videos"
    with tempfile.TemporaryDirectory(prefix=f"getaran-shorts-{parent_id[:8]}-") as temporary:
        folder = Path(temporary)
        source_path = folder / "master.mp4"
        audio_path = folder / "master-audio.wav"
        storage_download(bucket, project["output_path"], source_path)
        duration = probe_duration(source_path)
        if duration < 110:
            raise RuntimeError(
                f"Durasi video induk hanya {duration:.1f} detik. Minimal 110 detik diperlukan untuk tujuh Shorts tanpa potongan waktu berulang."
            )
        if duration > 180.5:
            raise RuntimeError("Durasi video induk melebihi batas Kata Bijak 16:9, yaitu 3 menit.")

        background_path = source_path
        background_id = project.get("background_asset_id")
        if background_id:
            assets = db_rows(
                "gv_media_assets",
                id=f"eq.{background_id}",
                user_id=f"eq.{user_id}",
                select="id,storage_path",
            )
            if assets:
                background_path = folder / "background-source.mp4"
                storage_download("gv-backgrounds", assets[0]["storage_path"], background_path)

        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(source_path), "-vn", "-ac", "1", "-ar", "16000",
            "-c:a", "pcm_s16le", str(audio_path),
        ], check=True, capture_output=True, text=True, timeout=300)
        words = transcribe_words(audio_path, duration)
        clips = select_seven_hook_segments(words, duration)
        crop_x, crop_width = choose_best_blur_crop(background_path)
        print(
            "[SHORTS] Seven distinct hook windows selected: "
            + ", ".join(f"{clip['start']:.1f}-{clip['end']:.1f}s" for clip in clips),
            flush=True,
        )

        child_ids = []
        for index, clip in enumerate(clips, start=1):
            short_folder = folder / f"short-{index:02d}"
            short_folder.mkdir(parents=True, exist_ok=True)
            output_path = short_folder / "short.mp4"
            clip_duration = clip["end"] - clip["start"]
            _render_short(
                background_path, source_path, output_path,
                clip["start"], clip_duration, crop_x, crop_width,
            )
            output_object = (
                f"{user_id}/shorts/{parent_id}/{batch_id}/short-{index:02d}.mp4"
            )
            storage_upload("gv-rendered-videos", output_object, output_path)
            tokens = clip["text"].split()
            short_title = " ".join(tokens[:2]).strip() or f"Short {index}"
            child_settings = {
                "editor_version": 1,
                "canvas_ratio": "9:16",
                "workflow_type": "kata_bijak_short",
                "parent_project_id": parent_id,
                "shorts_batch_id": batch_id,
                "short_index": index,
                "source_start_seconds": round(clip["start"], 3),
                "source_end_seconds": round(clip["end"], 3),
                "hook_score": round(clip["score"], 3),
                "background_crop_x": crop_x,
                "background_crop_width": crop_width,
                "source_video_path": project["output_path"],
            }
            child = {
                "user_id": user_id,
                "title": f"{short_title} · Short {index}",
                "quote_text": clip["text"],
                "category": project.get("category") or "KATA BIJAK KEHIDUPAN",
                "aspect_ratio": "9:16",
                "status": "completed",
                "background_asset_id": background_id,
                "music_asset_id": project.get("music_asset_id"),
                "output_bucket": "gv-rendered-videos",
                "output_path": output_object,
                "output_duration_seconds": round(clip_duration, 3),
                "project_settings": child_settings,
            }
            inserted = api(
                "POST", "/rest/v1/gv_video_projects",
                json=child,
                headers={**helpers["headers"], "Prefer": "return=representation"},
            )
            if not inserted:
                raise RuntimeError(f"Short {index} selesai dirender tetapi gagal dicatat ke folder video induk.")
            child_ids.append(inserted[0].get("id"))
            settings.update({
                "shorts_batch_status": "processing",
                "shorts_batch_progress": index,
                "shorts_batch_completed_count": index,
                "shorts_batch_error": None,
                "shorts_child_ids": child_ids,
            })
            db_patch("gv_video_projects", {"id": parent_id}, {"project_settings": settings})
            db_patch("gv_render_jobs", {"id": job["job_id"]}, {
                "progress": min(95, 15 + round(index / 7 * 80)),
            })
            print(
                f"[SHORTS] {index}/7 ready: {clip['start']:.1f}-{clip['end']:.1f}s "
                f"({clip_duration:.1f}s), crop_x={crop_x}",
                flush=True,
            )

        settings.update({
            "shorts_batch_status": "completed",
            "shorts_batch_progress": 7,
            "shorts_batch_completed_count": 7,
            "shorts_batch_error": None,
            "shorts_child_ids": child_ids,
            "shorts_batch_completed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        })
        db_patch("gv_video_projects", {"id": parent_id}, {"project_settings": settings})
        db_patch("gv_render_jobs", {"id": job["job_id"]}, {
            "status": "completed",
            "progress": 100,
            "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "error_message": None,
        })
        print(f"[SHORTS] Batch complete: parent={parent_id} children={len(child_ids)}", flush=True)
