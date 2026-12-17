#!/usr/bin/env python3
"""Isolated CPU-only Cafe Session input diagnostic. Does not modify render jobs."""
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import quote

import cv2
import requests

JOB_ID = os.environ["CAFE_RENDER_JOB_ID"]
SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SECRET_KEY"]
BUCKET = "gv-cafe-session-assets"
EXPECTED_INTRO = 16.0
SEGMENT_SECONDS = 8.0
YUNET_URL = (
    "https://huggingface.co/opencv/opencv_zoo/resolve/"
    "d4938dfc9d4ec5d098bfa33e98b3f3345a236586/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
)
YUNET_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"
HEADERS = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}


def run(args):
    p = subprocess.run(args, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode:
        raise RuntimeError(p.stderr[-2500:])
    return p.stdout.strip()


def duration(path):
    return float(run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path)
    ]))


def download_storage(path, target):
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{quote(path, safe='/')}"
    r = requests.get(url, headers=HEADERS, timeout=600)
    r.raise_for_status()
    target.write_bytes(r.content)


def main():
    response = requests.get(
        f"{SUPABASE_URL}/rest/v1/gv_cafe_render_jobs",
        headers=HEADERS,
        params={
            "id": f"eq.{JOB_ID}",
            "select": "id,title,audio_path,clip_paths,status",
            "limit": "1",
        },
        timeout=60,
    )
    response.raise_for_status()
    rows = response.json()
    if len(rows) != 1:
        raise RuntimeError("Job Tes 4 tidak ditemukan atau hasil query tidak tunggal.")
    job = rows[0]
    clips = job["clip_paths"]["clips"]
    intro = float(job["clip_paths"].get("intro_seconds", 0) or 0)
    if abs(intro - EXPECTED_INTRO) > 0.01:
        raise RuntimeError(f"Intro tidak sesuai: database={intro}s, yang diharapkan=16s.")
    if len(clips) != 5:
        raise RuntimeError(f"Jumlah klip bukan 5: {len(clips)}")

    with tempfile.TemporaryDirectory(prefix="gv-yunet-diagnostic-") as tmp:
        root = Path(tmp)
        video = root / "vocalist.mp4"
        audio = root / "song.mp3"
        segment = root / "vocal-16-24.mp3"
        model = root / "yunet.onnx"

        download_storage(clips[1], video)
        download_storage(job["audio_path"], audio)

        video_duration = duration(video)
        audio_duration = duration(audio)
        if video_duration < 7.5:
            raise RuntimeError(f"Klip vokalis terlalu pendek: {video_duration:.3f}s")
        if audio_duration < EXPECTED_INTRO + SEGMENT_SECONDS:
            raise RuntimeError(f"Audio tidak mencapai detik 24: {audio_duration:.3f}s")

        run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", "16", "-i", str(audio), "-t", "8",
            "-c:a", "libmp3lame", "-q:a", "2", str(segment)
        ])
        segment_duration = duration(segment)
        if abs(segment_duration - 8.0) > 0.12:
            raise RuntimeError(f"Durasi crop audio bukan 8 detik: {segment_duration:.3f}s")

        r = requests.get(YUNET_URL, timeout=120)
        r.raise_for_status()
        model.write_bytes(r.content)
        actual_hash = hashlib.sha256(model.read_bytes()).hexdigest()
        if actual_hash != YUNET_SHA256:
            raise RuntimeError(f"SHA-256 YuNet tidak cocok: {actual_hash}")

        detector = cv2.FaceDetectorYN_create(
            str(model), "", (640, 640), 0.60, 0.30, 5000
        )
        cap = cv2.VideoCapture(str(video))
        if not cap.isOpened():
            raise RuntimeError("Video vokalis tidak bisa dibuka.")
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        samples = []
        previews = []
        for second in [0.4, 1.2, 2.0, 2.8, 3.6, 4.4, 5.2, 6.0, 6.8, 7.6]:
            frame_no = min(max(0, int(second * fps)), max(0, frame_count - 1))
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_no)
            ok, frame = cap.read()
            if not ok:
                samples.append({"time_s": second, "faces": 0, "read_error": True})
                continue
            h, w = frame.shape[:2]
            detector.setInputSize((w, h))
            _, faces = detector.detect(frame)
            found = []
            if faces is not None:
                for face in faces:
                    found.append({
                        "confidence": round(float(face[-1]), 4),
                        "box": [round(float(v), 1) for v in face[:4]],
                    })
            samples.append({"time_s": second, "faces": len(found), "detections": found})
            preview = cv2.resize(frame, (320, 180))
            scale_x, scale_y = 320 / w, 180 / h
            for face in found:
                x, y, bw, bh = face["box"]
                p1 = (int(x * scale_x), int(y * scale_y))
                p2 = (int((x + bw) * scale_x), int((y + bh) * scale_y))
                cv2.rectangle(preview, p1, p2, (0, 220, 255), 2)
            cv2.putText(preview, f"{second:.1f}s | {len(found)} faces", (8, 18),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.48, (255, 255, 255), 1, cv2.LINE_AA)
            previews.append(preview)
        cap.release()
        contact = cv2.vconcat([cv2.hconcat(previews[:5]), cv2.hconcat(previews[5:])])
        cv2.imwrite("yunet-contact-sheet.jpg", contact, [int(cv2.IMWRITE_JPEG_QUALITY), 88])

        positive = sum(1 for x in samples if x["faces"] > 0)
        report = {
            "job_title": job["title"],
            "job_id": JOB_ID,
            "video": {
                "source": "clip-02-vokalis.mp4",
                "duration_seconds": round(video_duration, 3),
                "fps": round(fps, 3),
                "sampled_frames": len(samples),
            },
            "audio": {
                "source": "Aku Pernah Jadi Rumahmu.mp3",
                "intro_seconds": intro,
                "crop_start_seconds": 16,
                "crop_end_seconds": 24,
                "crop_duration_seconds": round(segment_duration, 3),
            },
            "yunet": {
                "model": "OpenCV Zoo YuNet 2023mar",
                "license": "MIT",
                "sha256": actual_hash,
                "opencv_version": cv2.__version__,
            },
            "face_detection": {
                "samples_with_face": positive,
                "samples_total": len(samples),
                "pass": positive >= 8,
                "samples": samples,
            },
            "scope": "Input diagnostic only; no lip-sync inference and no production changes.",
        }
        Path("yunet-diagnostic-report.json").write_text(
            json.dumps(report, indent=2), encoding="utf-8"
        )
        print(json.dumps(report, indent=2))
        if positive < 8:
            raise RuntimeError(
                f"Wajah hanya terdeteksi pada {positive}/10 sampel; "
                "jangan lanjut ke lip-sync inference."
            )


if __name__ == "__main__":
    main()
