#!/usr/bin/env python3
"""Isolated MuseTalk 1.5 ONNX CPU trial using MIT YuNet instead of SCRFD."""
import hashlib, json, os, shutil, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import quote

import requests

ROOT = Path(os.environ["GITHUB_WORKSPACE"])
LIB = ROOT / "_musetalk_addon"
sys.path.insert(0, str(LIB))
JOB_ID = os.environ["CAFE_RENDER_JOB_ID"]
SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SECRET_KEY"]
BUCKET = "gv-cafe-session-assets"
HEADERS = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}
YUNET_URL = "https://huggingface.co/opencv/opencv_zoo/resolve/d4938dfc9d4ec5d098bfa33e98b3f3345a236586/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
YUNET_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"

def run(cmd):
    p = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode:
        raise RuntimeError(p.stderr[-4000:])
    return p.stdout.strip()

def duration(p):
    return float(run(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",str(p)]))

def storage(path, target):
    u = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{quote(path, safe='/')}"
    r = requests.get(u, headers=HEADERS, timeout=600); r.raise_for_status()
    target.write_bytes(r.content)

def main():
    import cv2
    import numpy as np
    from musetalk_haiku import models

    r = requests.get(f"{SUPABASE_URL}/rest/v1/gv_cafe_render_jobs",
        headers=HEADERS, params={"id":f"eq.{JOB_ID}","select":"id,title,audio_path,clip_paths","limit":"1"}, timeout=60)
    r.raise_for_status()
    rows = r.json()
    if len(rows) != 1: raise RuntimeError("Job Tes 4 tidak ditemukan.")
    job = rows[0]
    clips = job["clip_paths"]["clips"]
    intro = float(job["clip_paths"].get("intro_seconds",0) or 0)
    if abs(intro-16.0)>0.01 or len(clips)!=5: raise RuntimeError("Validasi intro/5 klip gagal.")

    with tempfile.TemporaryDirectory(prefix="gv-musetalk-cpu-") as td:
        td = Path(td)
        video, audio, segment = td/"vocalist.mp4", td/"song.mp3", td/"vocal-16-24.mp3"
        yunet = td/"yunet.onnx"
        storage(clips[1],video); storage(job["audio_path"],audio)
        if duration(video)<7.5 or duration(audio)<24: raise RuntimeError("Input video/audio tidak memenuhi durasi.")
        run(["ffmpeg","-hide_banner","-loglevel","error","-y","-ss","16","-i",str(audio),"-t","8","-c:a","libmp3lame","-q:a","2",str(segment)])
        if abs(duration(segment)-8.0)>0.12: raise RuntimeError("Audio crop bukan 8 detik.")
        rr=requests.get(YUNET_URL,timeout=120); rr.raise_for_status(); yunet.write_bytes(rr.content)
        digest=hashlib.sha256(yunet.read_bytes()).hexdigest()
        if digest!=YUNET_SHA256: raise RuntimeError("Checksum YuNet tidak cocok.")

        # Patch the upstream CPU implementation only in this temporary runner checkout.
        face_py=LIB/"musetalk_haiku"/"face.py"
        face_py.write_text(face_py.read_text(encoding="utf-8")+'''

class YuNetDetector:
    """OpenCV Zoo YuNet (MIT) adapter for MuseTalk's face-box interface."""
    def __init__(self, model_path, input_size=(320, 320)):
        import cv2
        self.detector = cv2.FaceDetectorYN_create(str(model_path), "", input_size, 0.60, 0.30, 5000)
    def detect(self, img, thresh=0.5):
        h, w = img.shape[:2]
        self.detector.setInputSize((w, h))
        _, faces = self.detector.detect(img)
        found = []
        if faces is not None:
            for f in faces:
                x, y, bw, bh, score = map(float, (f[0], f[1], f[2], f[3], f[-1]))
                if score >= thresh and bw > 0 and bh > 0:
                    found.append((np.array([x, y, x+bw, y+bh], dtype=np.float32), score, None))
        return sorted(found, key=lambda item: item[1], reverse=True)
''',encoding="utf-8")

        pipe_py=LIB/"musetalk_haiku"/"pipeline.py"
        source=pipe_py.read_text(encoding="utf-8")
        old="self.detector = face.SCRFD(_session(paths['scrfd_2.5g.onnx'], threads))"
        if old not in source: raise RuntimeError("Baris inisialisasi SCRFD berubah; patch dibatalkan.")
        pipe_py.write_text(source.replace(old,"self.detector = face.YuNetDetector(paths['yunet.onnx'])"),encoding="utf-8")

        # Exclude SCRFD entirely: its pretrained weights are non-commercial.
        models.COMMON = tuple(n for n in models.COMMON if n != "scrfd_2.5g.onnx")
        folder = td/"models"; folder.mkdir()
        t0=time.time()
        paths=models.ensure(str(folder),True,lambda f,m: print(f"MODEL {f:.1%} {m}",flush=True),lambda:False)
        paths["yunet.onnx"]=str(yunet)
        print(f"MODEL_DOWNLOAD_SECONDS={time.time()-t0:.1f}",flush=True)

        from musetalk_haiku import pipeline
        engine=pipeline.Engine(paths,True,8)
        output=ROOT/"musetalk-cpu-trial.mp4"
        work=td/"work"; work.mkdir()
        t1=time.time()
        result=pipeline.run(engine,str(video),str(segment),str(output),shutil.which("ffmpeg"),str(work),{"fps":25,"extra_margin":10},lambda v,m: print(f"INFERENCE {v:.1%} {m}",flush=True),lambda:False)
        elapsed=time.time()-t1
        report={
            "job_title":job["title"],"job_id":JOB_ID,
            "input_video":"clip-02-vokalis.mp4","input_video_duration_s":round(duration(video),3),
            "audio_source":"song.mp3","audio_crop_s":[16,24],"audio_crop_duration_s":round(duration(segment),3),
            "engine":"MuseTalk 1.5 ONNX Runtime CPU","face_detector":"OpenCV Zoo YuNet 2023mar","face_detector_license":"MIT",
            "face_detector_sha256":digest,"scrfd_loaded":False,"landmark_model":"2DFAN4 BSD-3-Clause",
            "model_precision":"fp16 ONNX","inference_seconds":round(elapsed,1),
            "frames":result["frames"],"source_frames":result["source_frames"],"fps":result["fps"],
            "stage_timings":result["timings"].seconds,"output_bytes":output.stat().st_size,
            "scope":"Isolated test only; no production worker/database updates."
        }
        (ROOT/"musetalk-cpu-trial-report.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
        print(json.dumps(report,indent=2),flush=True)

if __name__=="__main__": main()
