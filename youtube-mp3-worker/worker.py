import os,re,sys,tempfile
from datetime import datetime,timedelta,timezone
from pathlib import Path
from urllib.parse import quote,urlparse
import requests,yt_dlp
SUPABASE_URL=os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY=os.environ["SUPABASE_SECRET_KEY"]
BUCKET="gv-youtube-mp3-temp"
HEADERS={"apikey":SERVICE_KEY}
if not SERVICE_KEY.startswith("sb_secret_"):
 HEADERS["Authorization"]="Bearer "+SERVICE_KEY
HTTP=requests.Session();HTTP.headers.update(HEADERS)
MAX_DURATION_SECONDS=3600;MAX_FILE_BYTES=250*1024*1024
def api(method,path,**kwargs):
 r=HTTP.request(method,SUPABASE_URL+path,timeout=180,**kwargs)
 if not r.ok:raise RuntimeError("Supabase API gagal ("+str(r.status_code)+"): "+r.text[:800])
 return r.json() if r.content and "application/json" in r.headers.get("content-type","") else r.content
def get_job(request_id):
 rows=api("GET","/rest/v1/gv_youtube_mp3_downloads",params={"id":"eq."+request_id,"select":"*","limit":"1"})
 if not rows:raise RuntimeError("Permintaan download tidak ditemukan.")
 return rows[0]
def update_job(request_id,values):
 values["updated_at"]=datetime.now(timezone.utc).isoformat()
 api("PATCH","/rest/v1/gv_youtube_mp3_downloads",params={"id":"eq."+request_id},json=values,headers={**HEADERS,"Content-Type":"application/json","Prefer":"return=minimal"})
def checked_youtube_url(raw):
 p=urlparse(str(raw or ""));host=(p.hostname or "").lower()
 if host.startswith("www."):host=host[4:]
 if host.startswith("m."):host=host[2:]
 if p.scheme not in ("http","https") or host not in ("youtube.com","youtu.be","music.youtube.com"):raise RuntimeError("Sumber harus berupa tautan YouTube yang valid.")
 return raw
def clean_filename(value):
 text=re.sub(r"[^\w\s.-]","",str(value or ""),flags=re.UNICODE);text=re.sub(r"\s+","-",text).strip("-._")
 return (text[:100] or "audio-youtube")+".mp3"
def storage_upload(object_path,source):
 with open(source,"rb") as audio:
  r=HTTP.post(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+quote(object_path,safe="/"),headers={**HEADERS,"Content-Type":"audio/mpeg","x-upsert":"true"},data=audio,timeout=900)
 if not r.ok:raise RuntimeError("Gagal menyimpan MP3 sementara: "+str(r.status_code)+" "+r.text[:700])
def cleanup_expired():
 now=datetime.now(timezone.utc).isoformat()
 rows=api("GET","/rest/v1/gv_youtube_mp3_downloads",params={"status":"eq.ready","expires_at":"lt."+now,"select":"id,file_path","limit":"100"})
 for row in rows:
  path=row.get("file_path")
  if path:
   r=HTTP.delete(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+quote(path,safe="/"),timeout=120)
   if not r.ok and r.status_code!=404:raise RuntimeError("Gagal membersihkan file sementara: "+r.text[:500])
  update_job(row["id"],{"status":"expired","file_path":None})
 print("File MP3 kedaluwarsa dibersihkan: "+str(len(rows)),flush=True)
def download_one(request_id):
 job=get_job(request_id)
 if job.get("status")!="queued":print("Permintaan sudah diproses atau tidak lagi antre: "+str(job.get("status")),flush=True);return
 update_job(request_id,{"status":"processing","error_message":None})
 try:
  source_url=checked_youtube_url(job.get("youtube_url"))
  with tempfile.TemporaryDirectory(prefix="gv-youtube-mp3-") as temp_dir:
   options={"format":"bestaudio/best","outtmpl":str(Path(temp_dir)/"%(id)s.%(ext)s"),"noplaylist":True,"quiet":False,"socket_timeout":30,"retries":3,"fragment_retries":3,
    "postprocessors":[{"key":"FFmpegExtractAudio","preferredcodec":"mp3","preferredquality":"192"}]}
   with yt_dlp.YoutubeDL(options) as downloader:
    info=downloader.extract_info(source_url,download=False);duration=int(info.get("duration") or 0)
    if duration<=0 or duration>MAX_DURATION_SECONDS:raise RuntimeError("Durasi video tidak valid atau melebihi batas 60 menit.")
    downloaded=downloader.process_ie_result(info,download=True);mp3_path=Path(downloader.prepare_filename(downloaded)).with_suffix(".mp3")
   if not mp3_path.is_file():
    candidates=list(Path(temp_dir).glob("*.mp3"))
    if not candidates:raise RuntimeError("File MP3 hasil konversi tidak ditemukan.")
    mp3_path=candidates[0]
   size=mp3_path.stat().st_size
   if size<=0 or size>MAX_FILE_BYTES:raise RuntimeError("Ukuran MP3 kosong atau melebihi batas 250 MB.")
   title=str(info.get("title") or "Audio YouTube")[:240];path=job["user_id"]+"/"+request_id+"/"+clean_filename(title)
   storage_upload(path,mp3_path)
   update_job(request_id,{"status":"ready","title":title,"duration_seconds":duration,"file_path":path,"error_message":None,"expires_at":(datetime.now(timezone.utc)+timedelta(hours=24)).isoformat()})
   print("MP3 siap: "+title+" ("+str(size)+" bytes)",flush=True)
 except Exception as error:
  message=str(error)[:900];print("Gagal memproses MP3: "+message,file=sys.stderr,flush=True)
  update_job(request_id,{"status":"failed","error_message":message});raise
if __name__=="__main__":
 if os.getenv("CLEANUP_ONLY")=="true":cleanup_expired()
 else:
  request_id=os.getenv("YOUTUBE_MP3_REQUEST_ID","")
  if not re.fullmatch(r"[0-9a-fA-F-]{36}",request_id):raise SystemExit("YOUTUBE_MP3_REQUEST_ID tidak valid.")
  download_one(request_id)
