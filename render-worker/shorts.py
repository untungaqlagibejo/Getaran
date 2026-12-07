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
    if not usable:
        raise RuntimeError("Lirik atau narasi tidak terbaca. Pastikan audio video induk memiliki suara yang jelas.")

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
    # If the transcript has too few clean hook candidates, the fallback below
    # still creates seven separate source windows instead of aborting the batch.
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
    if len(chosen_indices) == 7:
        selected = [ordered[index] for index in chosen_indices]
    else:
        # Sung vocals and short song lyrics often do not form clear sentence boundaries.
        # Fall back to seven evenly distributed, fixed-length source windows so a valid
        # song can still produce seven unique Shorts without reusing source time.
        clip_length = 15.0
        minimum_total = 7 * clip_length + 6 * 0.65
        if float(duration) < minimum_total:
            raise RuntimeError("Video induk terlalu pendek untuk tujuh Shorts berbeda tanpa mengulang waktu.")
        available_gap = (float(duration) - 7 * clip_length) / 6
        selected = []
        for clip_index in range(7):
            clip_start = clip_index * (clip_length + available_gap)
            clip_end = clip_start + clip_length
            selected_words = [
                item for item in usable
                if item["end"] > clip_start and item["start"] < clip_end
            ]
            phrase = " ".join(item["text"] for item in selected_words)
            normalized = re.sub(r"[^\\w\\s'-]", "", phrase.lower())
            first_six = " ".join(normalized.split()[:6])
            hook_score = 0.0
            for phrase_key, weight in HOOK_PHRASES.items():
                if first_six.startswith(phrase_key):
                    hook_score = max(hook_score, weight)
                elif phrase_key in first_six:
                    hook_score = max(hook_score, weight * 0.48)
            selected.append({
                "start": clip_start,
                "end": clip_end,
                "duration": clip_length,
                "text": phrase,
                "score": hook_score,
                "word_count": len(selected_words),
            })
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


def _smooth_values(values, radius=1):
    if len(values) < 3:
        return values
    result = []
    for index in range(len(values)):
        nearby = values[max(0, index - radius):min(len(values), index + radius + 1)]
        result.append(sum(nearby) / len(nearby))
    return result


def analyze_smart_crop(video_path, start, duration):
    """Track the main face through a clip; fall back to visual saliency when no face is found."""
    import av
    import numpy as np

    width, height = _probe_dimensions(video_path)
    crop_width = min(width, max(1, round(height * 9 / 16)))
    max_x = max(0, width - crop_width)
    try:
        import cv2
        face_detector = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        if face_detector.empty():
            face_detector = None
    except Exception:
        face_detector = None

    samples = []
    container = av.open(str(video_path))
    next_sample = float(start)
    clip_end = float(start) + float(duration)
    try:
        for frame in container.decode(video=0):
            timestamp = float(frame.time or 0.0)
            if timestamp + 0.02 < next_sample:
                continue
            if timestamp > clip_end:
                break
            image = frame.to_image().convert("RGB")
            image.thumbnail((640, 640), Image.Resampling.BILINEAR)
            array = np.asarray(image, dtype=np.uint8)
            sample_width, sample_height = image.size
            sample_crop_width = min(sample_width, max(1, round(sample_height * 9 / 16)))
            gray = np.asarray(image.convert("L"), dtype=np.uint8)
            target_x = None
            face_area = 0.0
            if face_detector is not None:
                try:
                    faces = face_detector.detectMultiScale(
                        gray, scaleFactor=1.1, minNeighbors=4, minSize=(24, 24)
                    )
                    if len(faces):
                        centers = []
                        weights = []
                        for fx, fy, fw, fh in faces:
                            area = float(fw * fh)
                            centers.append(float(fx) + float(fw) / 2)
                            weights.append(area)
                        target_x = sum(x * weight for x, weight in zip(centers, weights)) / sum(weights)
                        face_area = sum(weights)
                except Exception:
                    target_x = None

            if target_x is None:
                # Prefer the crop window with the most visual detail, not a blurred background.
                gray_float = gray.astype(np.float32)
                gx = np.abs(np.diff(gray_float, axis=1, prepend=gray_float[:, :1]))
                gy = np.abs(np.diff(gray_float, axis=0, prepend=gray_float[:1, :]))
                saturation = array.max(axis=2).astype(np.float32) - array.min(axis=2).astype(np.float32)
                saliency = gx + gy + saturation * 0.18
                column_energy = saliency.mean(axis=0)
                window = max(1, sample_crop_width)
                if window >= sample_width:
                    target_x = sample_width / 2
                else:
                    cumulative = np.concatenate(([0.0], np.cumsum(column_energy)))
                    energies = cumulative[window:] - cumulative[:-window]
                    left = int(np.argmax(energies))
                    target_x = left + window / 2

            scale = width / sample_width
            center_x = max(crop_width / 2, min(width - crop_width / 2, target_x * scale))
            relative_time = max(0.0, min(float(duration), timestamp - float(start)))
            samples.append((relative_time, center_x - crop_width / 2, face_area))
            next_sample += 1.25
            if relative_time >= duration:
                break
    finally:
        container.close()

    if not samples:
        return crop_width, [(0.0, max_x / 2), (float(duration), max_x / 2)]

    raw_x = _smooth_values([sample[1] for sample in samples], radius=2)
    points = []
    for sample, crop_x in zip(samples, raw_x):
        x = max(0.0, min(float(max_x), crop_x))
        if points and sample[0] - points[-1][0] < 0.15:
            points[-1] = (sample[0], x)
        else:
            points.append((sample[0], x))
    if points[0][0] > 0:
        points.insert(0, (0.0, points[0][1]))
    if points[-1][0] < duration:
        points.append((float(duration), points[-1][1]))

    face_samples = sum(1 for sample in samples if sample[2] > 0)
    print(
        f"[SHORTS] Smart crop tracked {len(points)} positions; "
        f"face detected in {face_samples}/{len(samples)} samples",
        flush=True,
    )
    return crop_width, points


def _crop_x_expression(points):
    if len(points) == 1:
        return f"{points[0][1]:.2f}"
    expression = f"{points[-1][1]:.2f}"
    for index in range(len(points) - 2, -1, -1):
        t0, x0 = points[index]
        t1, x1 = points[index + 1]
        if t1 <= t0:
            continue
        segment = (
            f"({x0:.2f}+({x1 - x0:.2f})*(t-{t0:.3f})/"
            f"{t1 - t0:.3f})"
        )
        expression = f"if(lt(t,{t1:.3f}),{segment},{expression})"
    return f"max(0,min(iw-ow,{expression}))"


def _render_short(background_path, audio_path, output_path, duration, crop_center, karaoke_list):
    width, height = _probe_dimensions(background_path)
    crop_width = min(width, max(1, round(height * 9 / 16)))
    max_x = max(0, width - crop_width)
    crop_x = max(0, min(float(max_x), max_x * float(crop_center)))
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-stream_loop", "-1", "-i", str(background_path),
        "-i", str(audio_path),
        "-f", "concat", "-safe", "0", "-i", str(karaoke_list),
        "-filter_complex",
        (
            f"[0:v]crop={crop_width}:ih:{crop_x:.2f}:0,"
            "scale=1080:1920:flags=lanczos,setsar=1,fps=30,format=yuv420p[background];"
            f"[2:v]fps=30,format=rgba,tpad=stop_mode=clone:stop_duration={duration:.3f}[captions];"
            "[background][captions]overlay=shortest=0:format=auto,format=yuv420p[vout]"
        ),
        "-map", "[vout]", "-map", "1:a:0",
        "-t", f"{duration:.3f}",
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

        background_id = settings.get("shorts_background_asset_id") or project.get("background_asset_id")
        background_rows = db_rows("gv_media_assets", id=f"eq.{background_id}", user_id=f"eq.{user_id}", select="*") if background_id else []
        if not background_rows:
            raise RuntimeError("Video latar untuk Shorts tidak ditemukan. Pilih ulang video latar lalu coba lagi.")
        background_asset = background_rows[0]
        background_path = folder / "shorts-background.mp4"
        storage_download("gv-backgrounds", background_asset["storage_path"], background_path)
        crop_center = max(0.0, min(1.0, float(settings.get("shorts_background_crop_center", 0.5))))

        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(source_path), "-vn", "-ac", "1", "-ar", "16000",
            "-c:a", "pcm_s16le", str(audio_path),
        ], check=True, capture_output=True, text=True, timeout=300)
        words = transcribe_words(audio_path, duration)
        clips = select_seven_hook_segments(words, duration)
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
            clip_audio = short_folder / "voice.m4a"
            subprocess.run([
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-ss", f"{clip['start']:.3f}", "-i", str(audio_path),
                "-t", f"{clip_duration:.3f}", "-vn", "-c:a", "aac", "-b:a", "160k",
                str(clip_audio),
            ], check=True, capture_output=True, text=True, timeout=300)
            clip_words = []
            for word in words:
                if float(word["end"]) <= clip["start"] or float(word["start"]) >= clip["end"]:
                    continue
                clip_words.append({
                    "text": word["text"],
                    "start": max(0.0, float(word["start"]) - clip["start"]),
                    "end": min(clip_duration, float(word["end"]) - clip["start"]),
                })
            karaoke_list = helpers["make_karaoke_sequence"](
                clip_duration, short_folder, clip_audio, clip["text"],
                {"project_settings": {"workflow_type": "kata_bijak_short"}},
                words_override=clip_words,
            )
            _render_short(
                background_path, clip_audio, output_path, clip_duration,
                crop_center, karaoke_list,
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
                "smart_crop": False,
                "manual_background_crop": True,
                "background_crop_center": crop_center,
                "subtitle_generated_from_audio": True,
                "subtitle_locked_during_background_edit": True,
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
                f"({clip_duration:.1f}s), manual_crop_center={crop_center:.2f}, subtitles={len(clip_words)} words",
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


def process_music_short_edit(project, job, helpers):
    """Re-render one existing music Short with two alternating Flow backgrounds."""
    settings = dict(project.get("project_settings") or {})
    if settings.get("workflow_type") != "kata_bijak_short" or settings.get("short_edit_status") not in ("queued", "processing"):
        raise RuntimeError("Jenis render edit Shorts tidak valid.")
    settings["short_edit_status"] = "processing"
    helpers["db_patch"]("gv_video_projects", {"id": project["id"]}, {"project_settings": settings})
    parent_id = settings.get("parent_project_id")
    source_path_value = settings.get("source_video_path")
    start = float(settings.get("source_start_seconds") or 0)
    duration = float(project.get("output_duration_seconds") or 0)
    ids = settings.get("edit_background_asset_ids") or []
    if not parent_id or not source_path_value or duration <= 0 or len(ids) != 2:
        raise RuntimeError("Data sumber atau dua video latar edit Shorts belum lengkap.")
    user_id = job["user_id"]
    rows = helpers["db_rows"](
        "gv_media_assets", id="in.(" + ",".join(ids) + ")",
        user_id=f"eq.{user_id}", asset_type="eq.background", select="*"
    )
    assets = {row["id"]: row for row in rows}
    if any(asset_id not in assets for asset_id in ids):
        raise RuntimeError("Salah satu video latar Flow tidak ditemukan.")
    parent_rows = helpers["db_rows"](
        "gv_video_projects", id=f"eq.{parent_id}", user_id=f"eq.{user_id}", select="id,output_path,output_bucket,project_settings"
    )
    if not parent_rows or not parent_rows[0].get("output_path"):
        raise RuntimeError("Video induk sumber tidak ditemukan.")
    parent = parent_rows[0]

    # Keep the user's latest subtitle edits locked while only the background changes.
    saved_words = settings.get("subtitle_words")
    if isinstance(saved_words, list) and saved_words:
        locked_words = [
            {"text": str(word.get("text") or ""), "start": float(word.get("start") or 0), "end": float(word.get("end") or 0)}
            for word in saved_words
            if isinstance(word, dict) and str(word.get("text") or "").strip()
        ]
    else:
        # Older Shorts may not have their own word timings; reuse the saved parent
        # timings for this exact clip, never run a fresh transcription.
        parent_settings = parent.get("project_settings") or {}
        parent_words = parent_settings.get("subtitle_words") or []
        clip_end = start + duration
        locked_words = [
            {
                "text": str(word.get("text") or ""),
                "start": max(0.0, float(word.get("start") or 0) - start),
                "end": min(duration, float(word.get("end") or 0) - start),
            }
            for word in parent_words
            if isinstance(word, dict)
            and str(word.get("text") or "").strip()
            and float(word.get("end") or 0) > start
            and float(word.get("start") or 0) < clip_end
        ]
    if not locked_words:
        raise RuntimeError("Subtitle tersimpan untuk Short ini tidak ditemukan. Edit video latar dibatalkan agar subtitle tidak berubah.")
    with tempfile.TemporaryDirectory(prefix=f"getaran-short-edit-{project['id'][:8]}-") as temp:
        folder = Path(temp)
        source = folder / "master.mp4"
        audio = folder / "short-audio.wav"
        bg_a, bg_b = folder / "flow-a.mp4", folder / "flow-b.mp4"
        playlist = folder / "backgrounds.txt"
        output = folder / "edited-short.mp4"
        helpers["storage_download"](parent.get("output_bucket") or "gv-rendered-videos", parent["output_path"], source)
        for asset_id, destination in zip(ids, (bg_a, bg_b)):
            helpers["storage_download"]("gv-backgrounds", assets[asset_id]["storage_path"], destination)
            clip_len = helpers["probe_duration"](destination)
            if abs(clip_len - 8.0) > 0.75:
                raise RuntimeError("Masing-masing video Flow harus berdurasi 8 detik.")
        with open(playlist, "w", encoding="utf-8") as listing:
            listing.write(f"file '{bg_a.as_posix()}'\n")
            listing.write(f"file '{bg_b.as_posix()}'\n")
        loop_background = folder / "flow-pair.mp4"
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-f", "concat", "-safe", "0", "-i", str(playlist),
            "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
            str(loop_background)
        ], check=True, capture_output=True, text=True, timeout=600)
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", f"{start:.3f}", "-i", str(source), "-t", f"{duration:.3f}",
            "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(audio)
        ], check=True, capture_output=True, text=True, timeout=300)
        karaoke = helpers["make_karaoke_sequence"](
            duration, folder, audio, project.get("quote_text") or "",
            {"project_settings": {"workflow_type": "kata_bijak_short"}},
            words_override=locked_words,
        )
        _render_short(
            loop_background, audio, output, duration,
            float(settings.get("background_crop_center", 0.5)), karaoke,
        )
        new_path = f"{user_id}/shorts/{parent_id}/edited-{project['id']}-{job['job_id']}.mp4"
        helpers["storage_upload"]("gv-rendered-videos", new_path, output)
        helpers["db_patch"]("gv_video_projects", {"id": project["id"]}, {
            "output_bucket": "gv-rendered-videos",
            "output_path": new_path,
            "project_settings": {
                **settings,
                "workflow_type": "kata_bijak_short",
                "edit_background_asset_ids": ids,
                "short_edit_status": "completed",
                "short_edit_error": None,
                "subtitle_generated_from_audio": True,
            },
            "status": "completed",
            "render_error": None,
        })
        helpers["db_patch"]("gv_render_jobs", {"id": job["job_id"]}, {
            "status": "completed", "progress": 100,
            "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "error_message": None,
        })
