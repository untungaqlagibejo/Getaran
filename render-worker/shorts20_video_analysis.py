"""Local audio+visual analysis for 20 distinct Getaran Virtual Shorts packages."""
import hashlib
import json
import os
import random
import re
import subprocess
import tempfile
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import requests
import torch
from PIL import Image
from faster_whisper import WhisperModel
from transformers import BlipForConditionalGeneration, BlipProcessor

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
PROJECT_ID = os.environ["MUSIC_STORY_PROJECT_ID"]
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "medium")
WHISPER_LANGUAGE = os.getenv("WHISPER_LANGUAGE", "auto")
BLIP_MODEL = os.getenv("BLIP_MODEL", "Salesforce/blip-image-captioning-base")
HEADERS = {"apikey": SERVICE_KEY}
if SERVICE_KEY and not SERVICE_KEY.startswith("sb_secret_"):
    HEADERS["Authorization"] = "Bearer " + SERVICE_KEY
HTTP = requests.Session()
HTTP.headers.update(HEADERS)

def now():
    return datetime.now(timezone.utc).isoformat()

def api(method, path, **kwargs):
    response = HTTP.request(method, SUPABASE_URL + path, timeout=180, **kwargs)
    if not response.ok:
        raise RuntimeError(f"Supabase {method} {path}: HTTP {response.status_code} {response.text[:700]}")
    return response.json() if response.content and "application/json" in response.headers.get("content-type", "") else response.content

def get_project():
    rows = api("GET", "/rest/v1/gv_video_projects",
               params={"id": "eq." + PROJECT_ID, "select": "*", "limit": "1"})
    if not rows:
        raise RuntimeError("Proyek Short tidak ditemukan.")
    return rows[0]

def patch_analysis(data):
    api("PATCH", "/rest/v1/gv_video_projects",
        params={"id": "eq." + PROJECT_ID},
        json={"project_settings": data, "updated_at": now()},
        headers={**HEADERS, "Content-Type": "application/json", "Prefer": "return=minimal"})

def get_drive_token():
    response = HTTP.post(SUPABASE_URL + "/functions/v1/shorts20-drive-worker-token",
        headers={**HEADERS, "Authorization": "Bearer " + SERVICE_KEY},
        json={"project_id": PROJECT_ID}, timeout=90)
    if not response.ok:
        raise RuntimeError("Akses Google Drive gagal: " + response.text[:600])
    token = response.json().get("access_token")
    if not token:
        raise RuntimeError("Google Drive tidak mengirim access token.")
    return token

def download_drive_video(path, destination, token):
    if not str(path).startswith("drive:"):
        raise RuntimeError("Sumber video harus berada di Google Drive.")
    file_id = str(path)[6:]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", file_id):
        raise RuntimeError("ID file Google Drive tidak valid.")
    response = HTTP.get("https://www.googleapis.com/drive/v3/files/" + file_id + "?alt=media",
                        headers={"Authorization": "Bearer " + token}, stream=True, timeout=900)
    if not response.ok:
        raise RuntimeError("Unduh video sumber gagal: HTTP " + str(response.status_code) + " " + response.text[:500])
    with open(destination, "wb") as output:
        for chunk in response.iter_content(1024 * 1024):
            if chunk:
                output.write(chunk)

def probe_duration(path):
    raw = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path)], text=True).strip()
    duration = float(raw)
    if not np.isfinite(duration) or duration < 200:
        raise RuntimeError("Video sumber harus berdurasi minimal 200 detik agar tersedia 20 potongan unik minimal 10 detik.")
    return duration

def transcribe(audio_path):
    model = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8",
                         download_root=os.getenv("WHISPER_CACHE_DIR", "/home/runner/.cache/huggingface"))
    segments, info = model.transcribe(str(audio_path),
        language=WHISPER_LANGUAGE if WHISPER_LANGUAGE != "auto" else None,
        beam_size=5, vad_filter=False, condition_on_previous_text=False,
        temperature=0, no_speech_threshold=0.6, log_prob_threshold=-1.0,
        compression_ratio_threshold=2.4,
        initial_prompt="Lirik lagu dan percakapan berbahasa Indonesia atau Jawa. Pertahankan kata sesuai audio.")
    rows = []
    for item in segments:
        text = re.sub(r"\s+", " ", str(item.text or "")).strip()
        if text:
            rows.append({
                "start": round(float(item.start), 2), "end": round(float(item.end), 2),
                "text": text, "avg_logprob": float(getattr(item, "avg_logprob", 0.0)),
                "compression_ratio": float(getattr(item, "compression_ratio", 0.0)),
                "no_speech_prob": float(getattr(item, "no_speech_prob", 0.0)),
            })
    language = getattr(info, "language", None)
    probability = float(getattr(info, "language_probability", 0) or 0)
    quality = validate_transcript_quality(rows, language, probability)
    return rows, language, probability, quality


def validate_transcript_quality(rows, language, probability):
    """Reject corrupted ASR text before it enters titles, descriptions, and Flow prompts."""
    text = " ".join(str(row.get("text") or "") for row in rows).strip()
    if not text:
        raise RuntimeError("Whisper tidak menemukan lirik yang dapat digunakan.")
    letters = [char for char in text if unicodedata.category(char).startswith("L")]
    latin_letters = [char for char in letters if "LATIN" in unicodedata.name(char, "")]
    latin_ratio = len(latin_letters) / max(1, len(letters))
    if language in {"id", "jw", "ms", "en"} and latin_ratio < 0.88:
        raise RuntimeError("Transkripsi Whisper rusak: bahasa terdeteksi " + str(language)
            + ", tetapi hanya " + str(round(latin_ratio * 100))
            + "% huruf menggunakan aksara Latin. Hasil tidak dipakai untuk paket Short.")
    if re.search(r"(.)\1{7,}", text):
        raise RuntimeError("Transkripsi Whisper mengandung pengulangan karakter tidak wajar.")
    tokens = re.findall(r"[\w']+", text.lower())
    longest_repeat = repeat = 1
    for previous, current in zip(tokens, tokens[1:]):
        repeat = repeat + 1 if current == previous else 1
        longest_repeat = max(longest_repeat, repeat)
    if longest_repeat >= 5:
        raise RuntimeError("Transkripsi Whisper mengandung pengulangan kata tidak wajar.")
    probability = float(probability or 0)
    if probability and probability < 0.55:
        raise RuntimeError("Deteksi bahasa Whisper terlalu lemah (" + str(round(probability, 2))
            + "). Transkripsi tidak dipakai untuk paket Short.")
    scored = [row for row in rows if row.get("avg_logprob") is not None]
    if len(scored) >= 3:
        logprobs = sorted(float(row["avg_logprob"]) for row in scored)
        median_logprob = logprobs[len(logprobs) // 2]
        weak_ratio = sum(value < -1.0 for value in logprobs) / len(logprobs)
        compression_bad = sum(float(row.get("compression_ratio") or 0) > 2.4 for row in scored) / len(scored)
        if median_logprob < -1.0 or weak_ratio > 0.45 or compression_bad > 0.35:
            raise RuntimeError("Kualitas transkripsi Whisper terlalu rendah untuk membuat paket Short "
                + "(median log-prob " + str(round(median_logprob, 2))
                + ", segmen lemah " + str(round(weak_ratio * 100)) + "%).")
    return {"check": "passed", "segment_count": len(rows), "language": language,
        "language_probability": round(probability, 4), "latin_letter_ratio": round(latin_ratio, 4)}


def build_segments(duration, project_id):
    rng = random.Random(int(hashlib.sha256(project_id.encode()).hexdigest()[:12], 16))
    lengths = [rng.randint(10, 20) for _ in range(20)]
    excess = sum(lengths) - int(duration)
    while excess > 0:
        candidates = [i for i, value in enumerate(lengths) if value > 10]
        if not candidates:
            raise RuntimeError("Durasi video tidak cukup untuk 20 segmen unik.")
        index = rng.choice(candidates)
        reduction = min(excess, lengths[index] - 10)
        lengths[index] -= reduction
        excess -= reduction
    spare = max(0.0, duration - sum(lengths))
    gap = spare / 19 if spare else 0.0
    result, cursor = [], 0.0
    for index, length in enumerate(lengths):
        start = cursor
        end = min(duration, start + length)
        result.append({"index": index + 1, "start_seconds": round(start, 3),
                       "duration_seconds": round(end - start, 3),
                       "end_seconds": round(end, 3)})
        cursor = end + gap
    return result

def caption_frames(video_path, segments, work_dir):
    processor = BlipProcessor.from_pretrained(BLIP_MODEL)
    model = BlipForConditionalGeneration.from_pretrained(BLIP_MODEL)
    model.eval()
    captions = []
    for segment in segments:
        descriptions = []
        for frame_index, fraction in enumerate((0.2, 0.65), start=1):
            timestamp = segment["start_seconds"] + segment["duration_seconds"] * fraction
            frame_path = Path(work_dir) / ("frame-" + str(segment["index"]) + "-" + str(frame_index) + ".jpg")
            command = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-ss", f"{timestamp:.3f}", "-i", str(video_path), "-map", "0:v:0",
                "-frames:v", "1", "-vf", "scale=768:768:force_original_aspect_ratio=decrease",
                "-q:v", "3", str(frame_path)]
            extracted = subprocess.run(command, capture_output=True, text=True, timeout=120)
            if extracted.returncode != 0 or not frame_path.exists() or frame_path.stat().st_size == 0:
                continue
            try:
                with Image.open(frame_path) as source:
                    image = source.convert("RGB")
            except Exception:
                continue
            inputs = processor(images=image, return_tensors="pt")
            with torch.inference_mode():
                output = model.generate(**inputs, max_new_tokens=40, num_beams=3)
            caption = processor.decode(output[0], skip_special_tokens=True).strip()
            if caption:
                descriptions.append(caption)
        if not descriptions:
            raise RuntimeError("Frame video sumber gagal dibaca atau tidak menghasilkan caption untuk Short " + str(segment["index"]) + ".")
        captions.append(descriptions)
    if len(captions) != len(segments):
        raise RuntimeError("Jumlah hasil analisis visual tidak cocok dengan 20 segmen.")
    return captions
STOP = {"yang","dan","di","ke","dari","aku","kamu","ini","itu","tak","tidak","ada","dengan","untuk","pada","dalam","the","and","you","are","to","of","a","i","me","my"}

def words(text):
    return [w.lower() for w in re.findall(r"[A-Za-zÀ-ÿ0-9']+", str(text or "")) if len(w) > 2 and w.lower() not in STOP]

def title_for(index, lyric, captions):
    source = words(lyric)
    if len(source) >= 3:
        phrase = " ".join(source[:7]).title()
    else:
        visual = words(" ".join(captions))
        phrase = " ".join(visual[:6]).title() if visual else "Momen Sinematik " + str(index)
    phrase = re.sub(r"\s+", " ", phrase).strip()[:68]
    return (phrase or "Cerita Dalam Musik") + " · Momen " + str(index).zfill(2) + " | Getaran Virtual"

def create_package(segment, lyric, captions, emotion):
    index = segment["index"]
    title = title_for(index, lyric, captions)
    if not captions:
        raise RuntimeError("Deskripsi visual kosong; paket Short tidak boleh dibuat.")
    visual = "; ".join(captions)
    lyric_context = lyric or "Bagian instrumental; gunakan ekspresi dan suasana visual dari adegan sumber."
    prompt = (
        "BUAT KLIP GOOGLE FLOW UNTUK YOUTUBE SHORT. DURASI VISUAL 10 DETIK, RASIO 9:16 VERTIKAL, "
        "360p, Omni 1.2 Flash, cinematic realistis.\n"
        "REFERENSI VISUAL DARI VIDEO SUMBER: " + visual + ".\n"
        "KONTEKS AUDIO/LIRIK PADA BAGIAN INI: " + lyric_context + ".\n"
        "ARAHAN: Buat satu adegan kontinu yang mengembangkan momen sumber secara kreatif dan relevan. "
        "Gunakan aksi nyata, komposisi vertikal yang kuat, detail ekspresi, gerakan kamera halus, "
        "dan pembuka visual yang menarik sejak detik pertama. Jangan tampilkan subtitle, teks lirik, "
        "watermark, logo, mikrofon, panggung, atau lip-sync."
    )
    hashtags = ["#Shorts", "#GetaranVirtual", "#MusikIndonesia", "#CeritaMusik"]
    if emotion == "heartbreak":
        hashtags += ["#LaguGalau", "#PatahHati"]
    elif emotion == "love":
        hashtags += ["#LaguCinta", "#Romantis"]
    elif emotion == "joy":
        hashtags += ["#MusikBahagia", "#MomenSeru"]
    hashtag_stop = {"getaran", "virtual", "momen", "shorts", "musik", "indonesia", "official", "video"}
    for keyword in dict.fromkeys(words(title) + words(lyric_context) + words(visual)):
        if len(keyword) > 3 and keyword not in hashtag_stop:
            candidate = "#" + keyword.title()
            if candidate not in hashtags:
                hashtags.append(candidate)
            if len(hashtags) >= 7:
                break
    description = (lyric_context + "\n\n" + visual + "\n\n" + " ".join(hashtags))
    tag_candidates = list(dict.fromkeys(words(title + " " + lyric_context + " " + visual) +
        ["getaran virtual", "shorts indonesia", "musik indonesia", "video musik", "lagu indonesia", "short video"]))
    tags = [tag[:30] for tag in tag_candidates if tag and tag not in {"320", "potongan"}][:25]
    return {
        **segment, "title": title, "description": description,
        "hashtags": hashtags, "tags": tags, "flow_prompt": prompt,
        "thumbnail_suggestion": "Ambil frame dengan ekspresi atau aksi paling jelas dari adegan: " + visual[:240],
        "pinned_comment": "Apa yang paling kamu rasakan dari momen " + title + "? Ceritakan di komentar ❤️",
        "lyric_excerpt": lyric_context, "visual_summary": visual, "emotion": emotion
    }

def run():
    if not SERVICE_KEY or not PROJECT_ID:
        raise RuntimeError("SUPABASE_SECRET_KEY dan MUSIC_STORY_PROJECT_ID wajib tersedia.")
    project = get_project()
    analysis = dict(project.get("project_settings") or {})
    if analysis.get("project_type") != "shorts20_source":
        raise RuntimeError("Proyek ini bukan sumber analisis Shorts 20.")
    source = analysis.get("short_video_source") or {}
    path = str(source.get("storage_path") or "")
    if not path.startswith("drive:"):
        raise RuntimeError("File video sumber belum tersimpan di Google Drive.")
    analysis["short_video_analysis"] = {"status": "processing", "engine": "local-whisper-medium+ffmpeg-blip-v2", "started_at": now()}
    analysis["shorts20"] = {"status": "analysis_processing", "packages": []}
    patch_analysis(analysis)
    try:
        with tempfile.TemporaryDirectory(prefix="gv-shorts20-analysis-") as temp:
            folder = Path(temp)
            video_path = folder / "source-video"
            audio_path = folder / "source-audio.wav"
            token = get_drive_token()
            download_drive_video(path, video_path, token)
            duration = probe_duration(video_path)
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video_path),
                "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(audio_path)],
                check=True, timeout=1800, capture_output=True, text=True)
            transcript, language, language_probability, transcript_quality = transcribe(audio_path)
            segments = build_segments(duration, PROJECT_ID)
            visual_captions = caption_frames(video_path, segments, folder)
            packages = []
            for segment, captions in zip(segments, visual_captions):
                excerpt = " ".join(row["text"] for row in transcript
                    if row["end"] > segment["start_seconds"] and row["start"] < segment["end_seconds"]).strip()
                from music_story_analysis import score_emotions
                emotion, _ = score_emotions(excerpt)
                packages.append(create_package(segment, excerpt, captions, emotion))
        result = {
            "status": "completed", "engine": "local-whisper-medium+ffmpeg-blip-v2",
            "completed_at": now(), "source_duration_seconds": round(duration, 3),
            "language": language, "language_probability": round(language_probability, 4),
            "transcription_quality": transcript_quality,
            "visual_quality": {"check": "passed", "segments_with_captions": len(visual_captions)},
            "transcript_segments": transcript, "packages": packages,
            "note": "Audio dan visual dianalisis lokal. Paket tidak otomatis dirender atau dijadwalkan."
        }
        final_data = dict(project.get("project_settings") or {})
        final_data["short_video_analysis"] = result
        final_data["shorts20"] = {"status": "packages_ready", "packages": packages}
        api("PATCH", "/rest/v1/gv_video_projects", params={"id": "eq." + PROJECT_ID},
            json={"project_settings": final_data, "updated_at": now()},
            headers={**HEADERS, "Content-Type": "application/json", "Prefer": "return=minimal"})
        print(json.dumps({"success": True, "project_id": PROJECT_ID, "package_count": len(packages)}, ensure_ascii=False))
    except Exception as error:
        failed = dict(project.get("project_settings") or {})
        failed["short_video_analysis"] = {"status": "failed", "engine": "local-whisper-medium+ffmpeg-blip-v2",
            "error": str(error)[:1500], "failed_at": now()}
        failed["shorts20"] = {"status": "analysis_failed", "packages": []}
        patch_analysis(failed)
        raise

if __name__ == "__main__":
    run()
