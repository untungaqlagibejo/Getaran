import asyncio
import os
import uuid
from typing import Any
from urllib.parse import urlparse
import httpx
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="GETARAN YouTube Upload Worker")
app.add_middleware(CORSMiddleware, allow_origins=["https://getaran.pages.dev"], allow_credentials=False, allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["Authorization", "Content-Type"])
JOBS: dict[str, dict[str, Any]] = {}
CHUNK_SIZE = 8 * 1024 * 1024
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY", "")

class UploadRequest(BaseModel):
    source_url: str
    upload_url: str
    mime_type: str = "video/mp4"
    size_bytes: int = Field(gt=0)
    source_authorization: str | None = None

def allowed_source(url: str) -> bool:
    p = urlparse(url)
    host = (p.hostname or "").lower()
    return p.scheme == "https" and (host.endswith(".supabase.co") or host.endswith(".supabase.in") or host == "www.googleapis.com")

def allowed_upload(url: str) -> bool:
    p = urlparse(url)
    host = (p.hostname or "").lower()
    return p.scheme == "https" and (host == "www.googleapis.com" or host.endswith(".googleapis.com")) and p.path.startswith("/upload/youtube/v3/videos")

async def verify_user(token: str) -> dict:
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(503, "Konfigurasi autentikasi worker belum lengkap.")
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(SUPABASE_URL + "/auth/v1/user", headers={"apikey": SUPABASE_ANON_KEY, "Authorization": "Bearer " + token})
    if response.status_code != 200:
        raise HTTPException(401, "Sesi GETARAN tidak valid.")
    user = response.json()
    if (user.get("app_metadata") or {}).get("app_role") != "admin":
        raise HTTPException(403, "Akses upload tidak diizinkan.")
    return user

async def run_upload(job_id: str, req: UploadRequest, token: str):
    job = JOBS[job_id]
    source_headers = {"Authorization": req.source_authorization} if req.source_authorization else {}
    sent = 0
    try:
        timeout = httpx.Timeout(connect=30, read=180, write=180, pool=30)
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            async with client.stream("GET", req.source_url, headers=source_headers) as source:
                if source.status_code != 200:
                    detail = (await source.aread()).decode("utf-8", "replace")[:400]
                    raise RuntimeError("Gagal membaca sumber video: " + (detail or str(source.status_code)))
                content_length = source.headers.get("content-length")
                if content_length and int(content_length) != req.size_bytes:
                    raise RuntimeError("Ukuran sumber video berubah; upload dibatalkan.")
                buffer = bytearray()
                async for part in source.aiter_bytes():
                    buffer.extend(part)
                    while len(buffer) >= CHUNK_SIZE:
                        chunk = bytes(buffer[:CHUNK_SIZE])
                        del buffer[:CHUNK_SIZE]
                        end = sent + len(chunk) - 1
                        response = await client.put(req.upload_url, content=chunk, headers={"Content-Type": req.mime_type, "Content-Length": str(len(chunk)), "Content-Range": f"bytes {sent}-{end}/{req.size_bytes}"})
                        if response.status_code not in (200, 201, 308):
                            raise RuntimeError("YouTube menolak potongan upload: " + response.text[:400])
                        sent += len(chunk)
                        job["bytes_uploaded"] = sent
                        job["progress"] = min(99, int(sent * 100 / req.size_bytes))
                        if response.status_code in (200, 201):
                            data = response.json()
                            job.update(status="completed", progress=100, youtube_video_id=data.get("id"), result=data)
                            return
                if buffer:
                    chunk = bytes(buffer)
                    end = sent + len(chunk) - 1
                    response = await client.put(req.upload_url, content=chunk, headers={"Content-Type": req.mime_type, "Content-Length": str(len(chunk)), "Content-Range": f"bytes {sent}-{end}/{req.size_bytes}"})
                    if response.status_code not in (200, 201):
                        raise RuntimeError("YouTube belum menyelesaikan upload: " + response.text[:400])
                    data = response.json()
                    sent += len(chunk)
                    job.update(status="completed", progress=100, bytes_uploaded=sent, youtube_video_id=data.get("id"), result=data)
                    return
                if sent != req.size_bytes:
                    raise RuntimeError(f"Ukuran sumber tidak cocok ({sent} dari {req.size_bytes} byte).")
                raise RuntimeError("YouTube belum mengembalikan hasil akhir upload.")
    except Exception as exc:
        job.update(status="failed", error=str(exc)[:700], bytes_uploaded=sent)

@app.get("/health")
async def health():
    return {"ok": True, "service": "youtube-upload-worker"}

@app.post("/upload")
async def start_upload(req: UploadRequest, authorization: str | None = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sesi GETARAN wajib disertakan.")
    token = authorization[7:]
    await verify_user(token)
    if not allowed_source(req.source_url):
        raise HTTPException(400, "Alamat sumber video tidak diizinkan.")
    if not allowed_upload(req.upload_url):
        raise HTTPException(400, "Alamat sesi YouTube tidak valid.")
    job_id = str(uuid.uuid4())
    JOBS[job_id] = {"id": job_id, "status": "queued", "progress": 0, "bytes_uploaded": 0}
    asyncio.create_task(run_upload(job_id, req, token))
    return {"job_id": job_id, "status": "queued"}

@app.get("/status/{job_id}")
async def upload_status(job_id: str, authorization: str | None = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sesi GETARAN wajib disertakan.")
    await verify_user(authorization[7:])
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Pekerjaan upload tidak ditemukan atau worker dimulai ulang.")
    return job
