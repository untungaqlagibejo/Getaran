import os, tempfile, subprocess
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

app = FastAPI(title="GETARAN Penyanyi Cewek CPU Renderer")
allowed = [x.strip() for x in os.getenv("ALLOWED_ORIGINS", "https://getaran.pages.dev").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=allowed, allow_methods=["GET","POST","OPTIONS"], allow_headers=["*"])

MAX_BYTES = 250 * 1024 * 1024
@app.get("/health")
def health():
    return {"ok": True, "service": "penyanyi-cewek-cpu-renderer", "engine": "ffmpeg-cpu"}

async def save_upload(upload: UploadFile, path: Path, allowed_ext):
    ext = Path(upload.filename or "").suffix.lower()
    if ext not in allowed_ext:
        raise HTTPException(400, f"Format file tidak didukung: {ext}")
    size = 0
    with path.open("wb") as out:
        while True:
            chunk = await upload.read(1024 * 1024)
            if not chunk: break
            size += len(chunk)
            if size > MAX_BYTES: raise HTTPException(413, "Ukuran setiap file maksimal 250 MB.")
            out.write(chunk)
    if size == 0: raise HTTPException(400, "File kosong.")
    return size

@app.post("/render")
async def render(video: UploadFile = File(...), audio: UploadFile = File(...), fit: str = "loop"):
    if fit not in ("loop", "trim"):
        raise HTTPException(400, "Mode video tidak valid.")
    work = Path(tempfile.mkdtemp(prefix="gv-penyanyi-"))
    source = work / "source.mp4"
    song = work / "song.mp3"
    output = work / "getaran-penyanyi-cewek.mp4"
    try:
        await save_upload(video, source, {".mp4",".mov",".m4v"})
        await save_upload(audio, song, {".mp3",".wav",".m4a",".aac",".ogg"})
        cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y"]
        if fit == "loop":
            cmd += ["-stream_loop","-1","-i",str(source),"-i",str(song),"-map","0:v:0","-map","1:a:0","-shortest"]
        else:
            cmd += ["-i",str(source),"-i",str(song),"-map","0:v:0","-map","1:a:0","-shortest"]
        cmd += ["-c:v","libx264","-preset","veryfast","-crf","20","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",str(output)]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
        if result.returncode != 0:
            raise HTTPException(500, "FFmpeg gagal memproses video: " + (result.stderr[-1200:] or "Kesalahan encoder"))
        return FileResponse(str(output), media_type="video/mp4", filename="getaran-penyanyi-cewek.mp4",
            background=BackgroundTask(lambda: __import__("shutil").rmtree(work, ignore_errors=True)))
    except subprocess.TimeoutExpired:
        import shutil; shutil.rmtree(work, ignore_errors=True)
        raise HTTPException(504, "Render melebihi batas waktu 15 menit.")
    except Exception:
        import shutil; shutil.rmtree(work, ignore_errors=True)
        raise
