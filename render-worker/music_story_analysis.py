"""Offline analysis for Getaran Virtual music-story projects.

Faster-Whisper transcribes lyrics; librosa measures audio structure. Theme and
emotion labels use transparent local lyric lexicons. No external AI API.
"""
import json
import math
import os
import re
import tempfile
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

import librosa
import numpy as np
import requests
from faster_whisper import WhisperModel

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SERVICE_KEY = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
PROJECT_ID = os.getenv("MUSIC_STORY_PROJECT_ID", "")
BUCKET = "gv-music-story-assets"
MODEL_NAME = os.getenv("WHISPER_MODEL", "small")
MODEL_LANGUAGE = os.getenv("WHISPER_LANGUAGE", "id")
MODEL_CACHE = os.getenv("WHISPER_CACHE_DIR", "/tmp/huggingface")
HEADERS = {"apikey": SERVICE_KEY} if SERVICE_KEY else {}
if SERVICE_KEY and not SERVICE_KEY.startswith("sb_secret_"):
    HEADERS["Authorization"] = "Bearer " + SERVICE_KEY
HTTP = requests.Session()
HTTP.headers.update(HEADERS)

LEXICONS = {
    "heartbreak": {"kehilangan", "ditinggal", "pergi", "berpisah", "patah", "hancur", "luka", "airmata", "tangis", "menangis", "sendiri", "usai", "gone", "broken", "cry", "alone", "goodbye"},
    "longing": {"rindu", "merindu", "menunggu", "kangen", "jauh", "jarak", "pulang", "kembali", "ingat", "kenangan", "bayang", "miss", "waiting", "remember"},
    "love": {"cinta", "sayang", "kasih", "kekasih", "hati", "peluk", "mesra", "bersama", "janji", "setia", "love", "darling", "forever"},
    "betrayal": {"bohong", "dusta", "palsu", "khianat", "selingkuh", "curang", "kecewa", "tipu", "betray", "lie", "cheat"},
    "hope": {"harapan", "harap", "mimpi", "esok", "besok", "cahaya", "percaya", "bahagia", "senyum", "bangkit", "awal", "hope", "dream", "light", "smile"},
    "struggle": {"berjuang", "perjuangan", "bertahan", "jatuh", "bangkit", "langkah", "jalan", "hidup", "lelah", "kuat", "usaha", "mampu", "fight", "strong", "keep"},
    "gratitude": {"syukur", "terima", "anugerah", "berkah", "nikmat", "thank", "grateful", "blessing"},
    "joy": {"bahagia", "gembira", "ceria", "tertawa", "menari", "pesta", "senang", "happy", "dance", "party", "joy"},
}
THEME_COPY = {
    "heartbreak": ("kehilangan dan proses melepaskan", "Cerita mengikuti seseorang yang menghadapi perubahan hubungan dan kenangan yang tertinggal.", "Perjalanan bergerak dari keterikatan pada masa lalu menuju keberanian menerima keadaan."),
    "longing": ("kerinduan dan penantian", "Cerita mengikuti seseorang yang terpisah dari sosok penting dan terus terhubung melalui kenangan.", "Kerinduan berkembang menjadi keputusan untuk berharap, mencari, atau menerima jarak."),
    "love": ("cinta dan kebersamaan", "Cerita mengikuti hubungan dua orang melalui perhatian, kedekatan, dan momen keseharian.", "Kebersamaan diuji atau diperdalam hingga terlihat arti komitmen mereka."),
    "betrayal": ("kekecewaan dan kepercayaan yang retak", "Cerita memperlihatkan hubungan yang menyimpan ketidakjujuran dan kegelisahan.", "Tokoh utama menghadapi kebenaran lalu menentukan batas dan langkah berikutnya."),
    "hope": ("harapan dan awal yang baru", "Cerita mengikuti seseorang yang menemukan alasan untuk kembali percaya pada masa depan.", "Keraguan perlahan berubah menjadi keberanian untuk memulai lagi."),
    "struggle": ("perjuangan dan keteguhan", "Cerita mengikuti perjalanan seseorang melewati rintangan dan kelelahan.", "Setiap tantangan membentuk keteguhan hingga tokoh memilih terus melangkah."),
    "gratitude": ("rasa syukur dan penghargaan", "Cerita menyoroti hal-hal sederhana dan orang-orang yang memberi arti dalam kehidupan.", "Tokoh menyadari nilai kebersamaan dan menutup cerita dengan rasa terima kasih."),
    "joy": ("kebahagiaan dan perayaan hidup", "Cerita menampilkan momen kebersamaan, kebebasan, dan energi positif.", "Kegembiraan berkembang menjadi perayaan atas hubungan atau kehidupan."),
    "reflective": ("perjalanan emosional kehidupan", "Cerita mengikuti tokoh yang merenungkan pengalaman dan perubahan hidup.", "Tokoh memperoleh pemahaman baru dan melangkah dengan sudut pandang berbeda."),
}


def api(method, path, **kwargs):
    response = HTTP.request(method, SUPABASE_URL + path, timeout=180, **kwargs)
    if not response.ok:
        raise RuntimeError("Supabase " + method + " " + path + " gagal: " + str(response.status_code) + " " + response.text[:800])
    return response.json() if response.content and "application/json" in response.headers.get("content-type", "") else response.content


def get_project():
    rows = api("GET", "/rest/v1/gv_music_story_projects", params={"id": "eq." + PROJECT_ID, "select": "*", "limit": "1"})
    if not rows:
        raise RuntimeError("Proyek musik tidak ditemukan.")
    return rows[0]


def patch_project(values):
    values["updated_at"] = datetime.now(timezone.utc).isoformat()
    api("PATCH", "/rest/v1/gv_music_story_projects", params={"id": "eq." + PROJECT_ID},
        json=values, headers={**HEADERS, "Content-Type": "application/json", "Prefer": "return=minimal"})


def get_drive_token():
    response = HTTP.post(
        SUPABASE_URL + "/functions/v1/music-story-drive-worker-token",
        json={"project_id": PROJECT_ID}, timeout=90,
        headers={**HEADERS, "Authorization": "Bearer " + SERVICE_KEY},
    )
    if not response.ok:
        raise RuntimeError("Gagal memperoleh akses Google Drive: " + str(response.status_code) + " " + response.text[:700])
    token = response.json().get("access_token")
    if not token:
        raise RuntimeError("Google Drive tidak mengirim access token.")
    return token


def download_audio(audio_path, destination):
    if str(audio_path).startswith("drive:"):
        file_id = str(audio_path)[6:]
        token = get_drive_token()
        response = HTTP.get(
            "https://www.googleapis.com/drive/v3/files/" + quote(file_id, safe="") + "?alt=media",
            headers={"Authorization": "Bearer " + token}, stream=True, timeout=900,
        )
    else:
        encoded = quote(str(audio_path), safe="/")
        response = HTTP.get(SUPABASE_URL + "/storage/v1/object/" + BUCKET + "/" + encoded,
                            headers=HEADERS, stream=True, timeout=900)
    if not response.ok:
        raise RuntimeError("Gagal mengunduh audio: HTTP " + str(response.status_code) + " " + response.text[:500])
    with open(destination, "wb") as output:
        for chunk in response.iter_content(1024 * 1024):
            if chunk:
                output.write(chunk)


def transcribe_lyrics(audio_path):
    model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8", download_root=MODEL_CACHE)
    segments, info = model.transcribe(
        str(audio_path), language=MODEL_LANGUAGE if MODEL_LANGUAGE and MODEL_LANGUAGE != "auto" else None,
        beam_size=5, vad_filter=False, condition_on_previous_text=False,
        temperature=0, no_speech_threshold=0.6, log_prob_threshold=-1.0,
        compression_ratio_threshold=2.4,
        initial_prompt=(
            "Lirik lagu berbahasa Jawa (Jawa ngoko) dan Indonesia. "
            "Pertahankan kata-kata Jawa apa adanya, jangan diterjemahkan. "
            "Judul lagu: Laut Kidul. Penyanyi: Denny Caknan dan Hendra Kumbara."
        ),
    )
    transcript = []
    for segment in segments:
        text = re.sub(r"\s+", " ", str(segment.text or "")).strip()
        if text:
            transcript.append({
                "start": round(max(0.0, float(segment.start)), 3),
                "end": round(max(float(segment.start), float(segment.end)), 3),
                "text": text,
                "avg_logprob": round(float(getattr(segment, "avg_logprob", 0.0)), 4),
                "compression_ratio": round(float(getattr(segment, "compression_ratio", 0.0)), 4),
                "no_speech_prob": round(float(getattr(segment, "no_speech_prob", 0.0)), 4),
            })
    return transcript, getattr(info, "language", None), getattr(info, "language_probability", None)




def manual_lyrics_segments(lyrics, duration):
    """Split pasted lyrics into short, time-aligned phrases instead of one full-song segment."""
    source_lines = [re.sub(r"\s+", " ", line).strip() for line in str(lyrics or "").splitlines()]
    source_lines = [line for line in source_lines if line]
    if not source_lines:
        source_lines = [part.strip() for part in re.split(r"(?<=[.!?;])\s+", str(lyrics or "")) if part.strip()]
    if not source_lines:
        raise RuntimeError("Lirik manual kosong. Tempelkan lirik sebelum analisis ulang.")

    phrases = []
    for line in source_lines:
        # Preserve meaningful user-entered lyric lines, but break a pasted paragraph
        # into short phrases so every 10-second scene does not receive the whole song.
        words = line.split()
        if len(words) <= 8:
            phrases.append(line)
            continue
        phrases.extend(" ".join(words[offset:offset + 6]) for offset in range(0, len(words), 6))

    segment_length = float(duration) / len(phrases)
    return [
        {
            "start": round(index * segment_length, 3),
            "end": round(min(float(duration), (index + 1) * segment_length), 3),
            "text": phrase,
            "avg_logprob": 0.0,
            "compression_ratio": 0.0,
            "no_speech_prob": 0.0,
        }
        for index, phrase in enumerate(phrases)
    ]

def split_long_transcript_segments(transcript, max_words=6):
    """Break unusually long ASR segments into approximate phrases for scene-level lyric cues."""
    result = []
    for segment in transcript or []:
        words = str(segment.get("text") or "").split()
        start = float(segment.get("start") or 0.0)
        end = max(start, float(segment.get("end") or start))
        if len(words) <= 8 or end - start <= 15:
            result.append(segment)
            continue
        chunks = [" ".join(words[offset:offset + max_words]) for offset in range(0, len(words), max_words)]
        span = end - start
        for index, phrase in enumerate(chunks):
            result.append({
                **segment,
                "start": round(start + span * index / len(chunks), 3),
                "end": round(start + span * (index + 1) / len(chunks), 3),
                "text": phrase,
            })
    return result


def validate_transcript_quality(transcript, language, language_probability):
    """Reject malformed or low-confidence ASR before it drives story generation."""
    text = " ".join(item.get("text", "") for item in transcript).strip()
    if not text:
        raise RuntimeError("Whisper tidak menemukan lirik yang dapat ditranskripsikan.")

    # Indonesian, Javanese, Malay, and English are normally written in Latin script.
    if language in {"id", "jw", "ms", "en"}:
        letters = [char for char in text if unicodedata.category(char).startswith("L")]
        if letters:
            ascii_ratio = sum(char.isascii() and char.isalpha() for char in letters) / len(letters)
            if ascii_ratio < 0.72:
                raise RuntimeError(
                    "Transkripsi Whisper terdeteksi tidak wajar untuk bahasa "
                    + str(language) + " (rasio huruf Latin standar "
                    + str(round(ascii_ratio, 2))
                    + "). Hasil tidak dipakai untuk membuat konsep cerita."
                )

    probability = float(language_probability or 0)
    if probability and probability < 0.55:
        raise RuntimeError(
            "Deteksi bahasa Whisper terlalu lemah ("
            + str(round(probability, 2))
            + "). Periksa bahasa audio sebelum membuat konsep cerita."
        )

    # Faster-Whisper exposes acoustic confidence per decoded segment.
    # Keep this conservative: reject only when confidence is consistently poor.
    scored = [
        item for item in transcript
        if item.get("avg_logprob") is not None
        and item.get("no_speech_prob") is not None
    ]
    confidence_summary = {}
    if scored:
        logprobs = sorted(float(item["avg_logprob"]) for item in scored)
        median_logprob = logprobs[len(logprobs) // 2]
        weak_ratio = sum(value < -1.0 for value in logprobs) / len(logprobs)
        likely_speech = [
            item for item in scored if float(item.get("no_speech_prob", 1.0)) < 0.8
        ]
        confidence_summary = {
            "scored_segment_count": len(scored),
            "median_avg_logprob": round(median_logprob, 4),
            "weak_segment_ratio": round(weak_ratio, 4),
        }
        if len(scored) >= 3 and (
            median_logprob < -0.85 or weak_ratio > 0.35
        ):
            raise RuntimeError(
                "Kualitas pengenalan suara Whisper rendah: median confidence "
                + str(round(median_logprob, 2))
                + ", segmen lemah "
                + str(round(weak_ratio * 100))
                + "%. Transkrip tidak dipakai untuk membuat konsep cerita."
            )
        if len(scored) >= 3 and len(likely_speech) / len(scored) < 0.5:
            raise RuntimeError(
                "Sebagian besar segmen terdeteksi sebagai kemungkinan bukan ucapan. "
                "Transkrip tidak dipakai untuk membuat konsep cerita."
            )

    return {
        "check": "passed",
        "segment_count": len(transcript),
        "language_probability": round(probability, 4),
        **confidence_summary,
    }

def tokenise(text):
    return re.findall(r"[a-zA-ZÀ-ÿ']+", (text or "").lower())


def score_emotions(text):
    words = tokenise(text)
    counts = {emotion: sum(1 for word in words if any(word == term or word.startswith(term) for term in vocabulary)) for emotion, vocabulary in LEXICONS.items()}
    ranked = sorted(counts.items(), key=lambda item: item[1], reverse=True)
    return (ranked[0][0], counts) if ranked and ranked[0][1] else ("reflective", counts)


def analyze_audio_features(audio_path, duration):
    audio, sample_rate = librosa.load(str(audio_path), sr=22050, mono=True)
    if not len(audio):
        raise RuntimeError("Audio kosong atau tidak dapat dibaca.")
    hop = 512
    rms = librosa.feature.rms(y=audio, frame_length=2048, hop_length=hop)[0]
    centroid = librosa.feature.spectral_centroid(y=audio, sr=sample_rate, hop_length=hop)[0]
    onset = librosa.onset.onset_strength(y=audio, sr=sample_rate, hop_length=hop)
    tempo, _ = librosa.beat.beat_track(y=audio, sr=sample_rate, hop_length=hop, trim=False)
    tempo_bpm = float(np.asarray(tempo).reshape(-1)[0]) if np.size(tempo) else 0.0
    tempo_bpm = round(tempo_bpm, 1) if math.isfinite(tempo_bpm) else 0.0
    frame_seconds = hop / sample_rate
    rms_low = float(np.quantile(rms, 0.30)) if len(rms) else 0.0
    rms_high = float(np.quantile(rms, 0.70)) if len(rms) else 0.0
    rows = []
    for index in range(max(1, math.ceil(duration / 10))):
        start, end = index * 10.0, min(duration, (index + 1) * 10.0)
        first, last = max(0, int(start / frame_seconds)), max(1, int(end / frame_seconds))
        e = float(np.mean(rms[first:last])) if len(rms[first:last]) else 0.0
        c = float(np.mean(centroid[first:last])) if len(centroid[first:last]) else 0.0
        o = float(np.mean(onset[first:last])) if len(onset[first:last]) else 0.0
        energy = "lembut" if e <= rms_low else "kuat" if e >= rms_high else "sedang"
        rows.append({
            "number": index + 1, "start_seconds": round(start, 2), "end_seconds": round(end, 2),
            "rms_energy": round(e, 5), "spectral_centroid_hz": round(c, 1),
            "onset_activity": round(o, 4), "energy": energy,
            "texture": "hangat dan tidak terlalu terang" if c < 1800 else "terang dan berkilau",
            "tempo": "lambat" if tempo_bpm < 75 else "sedang" if tempo_bpm < 115 else "cepat",
        })
    return {"tempo_bpm": tempo_bpm, "average_rms": round(float(np.mean(rms)), 5), "sections": rows}


def summarize_story(transcript, audio_sections, duration):
    full_text = " ".join(item["text"] for item in transcript)
    theme_scores = {key: sum(score_emotions(item["text"])[1][key] for item in transcript) for key in LEXICONS}
    theme = max(theme_scores, key=theme_scores.get) if any(theme_scores.values()) else "reflective"
    theme_name, opening, ending = THEME_COPY[theme]
    synopsis = (
        "Konsep visual GV mengangkat tema " + theme_name + ". " + opening
        + " Cerita berkembang mengikuti urutan lirik yang terdeteksi, sementara perubahan intensitas musik menentukan tempo visual dan kekuatan adegan. "
        + ending + " Gunakan gaya hybrid cinematic: adegan cerita yang jelas dipadukan dengan visual suasana dan establishing shot."
    )
    scenes = []
    for index, audio in enumerate(audio_sections):
        start, end = audio["start_seconds"], audio["end_seconds"]
        excerpt = " ".join(item["text"] for item in transcript if item["end"] > start and item["start"] < end).strip()
        emotion, counts = score_emotions(excerpt)
        ratio = (start + end) / 2 / max(duration, 1)
        phase = "pembukaan" if ratio < 0.22 else "perkembangan" if ratio < 0.68 else "klimaks" if ratio < 0.88 else "penutup"
        if excerpt:
            visual = "Terjemahkan makna lirik bagian ini ke dalam aksi atau momen cerita yang terlihat. Jangan tampilkan teks lirik atau orang bernyanyi. Emosi lirik terdeteksi: " + emotion + "."
        else:
            visual = "Bagian instrumental atau jeda lirik: bangun suasana sinematik dan lanjutkan keadaan cerita sebelumnya tanpa memaksakan aksi literal."
        if audio["energy"] == "kuat":
            visual += " Musik kuat: gunakan komposisi lebih tegas dan gerak visual lebih dinamis, tetap relevan dengan cerita."
        elif audio["energy"] == "lembut":
            visual += " Musik lembut: gunakan gerak kamera halus, gestur kecil, dan ruang visual tenang."
        else:
            visual += " Musik sedang: pertahankan gerak visual terukur dan kesinambungan cerita."
        scenes.append({**audio, "lyric_excerpt": excerpt, "lyric_emotion": emotion,
                       "emotion_scores": counts, "story_phase": phase, "visual_direction": visual})
    return synopsis, scenes, full_text, theme, theme_scores


def run_analysis():
    if not SUPABASE_URL or not SERVICE_KEY or not PROJECT_ID:
        raise RuntimeError("SUPABASE_URL, SUPABASE_SECRET_KEY, and MUSIC_STORY_PROJECT_ID are required.")
    project = get_project()
    analysis = dict(project.get("analysis_data") or {})
    analysis["audio_analysis"] = {"status": "processing", "engine": "faster-whisper+librosa-local-v1",
                                  "started_at": datetime.now(timezone.utc).isoformat()}
    patch_project({"analysis_data": analysis})
    try:
        audio_path = str(project.get("audio_storage_path") or "")
        if not audio_path:
            raise RuntimeError("Lokasi file musik belum tersimpan.")
        with tempfile.TemporaryDirectory(prefix="gv-song-analysis-") as temp:
            source = Path(temp) / "source-audio"
            download_audio(audio_path, source)
            duration = float(project.get("duration_seconds") or 0)
            actual_duration = float(librosa.get_duration(path=str(source)))
            if actual_duration <= 0 or abs(actual_duration - duration) > 2.0:
                raise RuntimeError("Durasi audio aktual tidak sesuai durasi proyek.")
            lyrics_source = str(analysis.get("lyrics_source") or "automatic")
            if lyrics_source == "manual":
                manual_lyrics = str(project.get("lyrics_text") or "").strip()
                transcript = manual_lyrics_segments(manual_lyrics, actual_duration)
                language, probability = "manual", 1.0
                transcription_quality = {"check": "manual", "segment_count": len(transcript)}
            else:
                transcript, language, probability = transcribe_lyrics(source)
                transcript = split_long_transcript_segments(transcript)
                transcription_quality = validate_transcript_quality(transcript, language, probability)
            audio = analyze_audio_features(source, actual_duration)
            synopsis, scene_analysis, lyrics, theme, theme_scores = summarize_story(transcript, audio["sections"], actual_duration)
        result = {
            "status": "completed", "engine": "faster-whisper+librosa-local-v1",
            "completed_at": datetime.now(timezone.utc).isoformat(), "language": language,
            "language_probability": round(float(probability or 0), 4),
            "transcription_quality": transcription_quality,
            "duration_seconds": round(actual_duration, 3), "tempo_bpm": audio["tempo_bpm"],
            "music_profile": {"average_energy": audio["average_rms"],
                              "description": "Tempo dan dinamika per bagian dihitung langsung dari audio.",
                              "analysis_note": "Tempo, energi RMS, kecerahan spektral, dan aktivitas onset dihitung dari audio. Nama instrumen spesifik tidak ditebak."},
            "theme": theme, "theme_scores": theme_scores, "story_concept": synopsis, "transcript_segments": transcript,
            "lyrics_source": lyrics_source, "scene_analysis": scene_analysis,
            "limitations": ("Lirik dimasukkan manual; pembagian waktu tiap baris merupakan perkiraan merata sepanjang durasi lagu. " if lyrics_source == "manual" else "") + "Emosi dan tema lirik dipetakan memakai kamus kata lokal; ini petunjuk otomatis, bukan pemahaman semantik setara model bahasa besar. Periksa transkripsi jika pelafalan atau bahasa lagu tidak jelas."
        }
        final_data = dict(project.get("analysis_data") or {})
        final_data["audio_analysis"] = result
        final_data["lyrics_source"] = lyrics_source
        if lyrics_source != "manual":
            final_data["lyrics_confirmed"] = False
        final_data["visual_style"] = "hybrid cinematic"
        final_data["analysis_basis"] = "lyrics+audio+emotion"
        patch_project({"analysis_data": final_data, "story_concept": synopsis, "lyrics_text": lyrics})
        print(json.dumps({"success": True, "project_id": PROJECT_ID, "language": language,
                          "tempo_bpm": audio["tempo_bpm"], "scene_count": len(scene_analysis),
                          "theme": theme}, ensure_ascii=False))
    except Exception as error:
        failed = dict(project.get("analysis_data") or {})
        failed["audio_analysis"] = {"status": "failed", "engine": "faster-whisper+librosa-local-v1",
                                    "error": str(error)[:1500], "failed_at": datetime.now(timezone.utc).isoformat()}
        patch_project({"analysis_data": failed})
        raise


if __name__ == "__main__":
    run_analysis()
