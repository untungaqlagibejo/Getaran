import os,re,sys,tempfile
from datetime import datetime,timedelta,timezone
from pathlib import Path
from urllib.parse import quote,urlparse
import requests,yt_dlp
SUPABASE_URL=os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY=os.environ["SUPABASE_SECRET_KEY"]
HEADERS={"apikey":SERVICE_KEY}
if not SERVICE_KEY.startswith("sb_secret_"): HEADERS["Authorization"]="Bearer "+SERVICE_KEY
HTTP=requests.Session();HTTP.headers.update(HEADERS)
MAX_DURATION_SECONDS=3600;MAX_FILE_BYTES=250*1024*1024
TOKEN_FUNCTION=SUPABASE_URL+"/functions/v1/youtube-mp3-drive-access"
FOLDER_NAMES=["GV","Download Musik"]
def api(method,path,**kwargs):
 r=HTTP.request(method,SUPABASE_URL+path,timeout=180,**kwargs)
 if not r.ok: raise RuntimeError("Supabase API gagal ("+str(r.status_code)+"): "+r.text[:800])
 return r.json() if r.content and "application/json" in r.headers.get("content-type","") else r.content
def get_job(request_id):
 rows=api("GET","/rest/v1/gv_youtube_mp3_downloads",params={"id":"eq."+request_id,"select":"*","limit":"1"})
 if not rows: raise RuntimeError("Permintaan download tidak ditemukan.")
 return rows[0]
def update_job(request_id,values):
 values["updated_at"]=datetime.now(timezone.utc).isoformat()
 api("PATCH","/rest/v1/gv_youtube_mp3_downloads",params={"id":"eq."+request_id},json=values,headers={**HEADERS,"Content-Type":"application/json","Prefer":"return=minimal"})
def checked_youtube_url(raw):
 p=urlparse(str(raw or ""));host=(p.hostname or "").lower()
 if host.startswith("www."):host=host[4:]
 if host.startswith("m."):host=host[2:]
 if p.scheme not in ("http","https") or host not in ("youtube.com","youtu.be","music.youtube.com"): raise RuntimeError("Sumber harus berupa tautan YouTube yang valid.")
 return raw
def clean_filename(value):
 text=re.sub(r"[^\w\s.-]","",str(value or ""),flags=re.UNICODE);text=re.sub(r"\s+","-",text).strip("-._")
 return (text[:100] or "audio-youtube")+".mp3"
def get_drive_token(request_id):
 r=requests.post(TOKEN_FUNCTION,headers={**HEADERS,"Authorization":"Bearer "+SERVICE_KEY,"Content-Type":"application/json"},json={"request_id":request_id},timeout=90)
 if not r.ok: raise RuntimeError("Token Google Drive gagal: "+r.text[:700])
 token=r.json().get("access_token")
 if not token: raise RuntimeError("Google Drive tidak mengirim access token.")
 return token
def drive_request(method,url,token,**kwargs):
 r=requests.request(method,url,headers={"Authorization":"Bearer "+token,**kwargs.pop("headers",{})},timeout=900,**kwargs)
 if not r.ok: raise RuntimeError("Google Drive API gagal ("+str(r.status_code)+"): "+r.text[:800])
 return r.json() if r.content else None
def ensure_folder(name,parent,token):
 q="name = '"+name.replace("'","\\'")+"' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
 if parent:q+=" and '"+parent+"' in parents"
 data=drive_request("GET","https://www.googleapis.com/drive/v3/files",token,params={"q":q,"fields":"files(id,name)","pageSize":20})
 if data.get("files"):return data["files"][0]["id"]
 meta={"name":name,"mimeType":"application/vnd.google-apps.folder"}
 if parent:meta["parents"]=[parent]
 return drive_request("POST","https://www.googleapis.com/drive/v3/files",token,json=meta,headers={"Content-Type":"application/json"})["id"]
def upload_drive(source,title,request_id,token):
 parent=None
 for folder in FOLDER_NAMES:parent=ensure_folder(folder,parent,token)
 metadata={"name":clean_filename(title),"mimeType":"audio/mpeg","parents":[parent],"appProperties":{"gv_youtube_mp3_request_id":request_id}}
 session=requests.post("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name",
  headers={"Authorization":"Bearer "+token,"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":"audio/mpeg","X-Upload-Content-Length":str(source.stat().st_size)},json=metadata,timeout=90)
 if not session.ok:raise RuntimeError("Google Drive gagal membuat sesi upload: "+session.text[:700])
 upload_url=session.headers.get("Location")
 if not upload_url:raise RuntimeError("Google Drive tidak memberikan URL upload.")
 with source.open("rb") as stream:
  response=requests.put(upload_url,data=stream,headers={"Content-Type":"audio/mpeg","Content-Length":str(source.stat().st_size)},timeout=1800)
 if not response.ok:raise RuntimeError("Upload MP3 ke Google Drive gagal: "+response.text[:700])
 return response.json()["id"]
def cleanup_expired():
 now=datetime.now(timezone.utc).isoformat()
 rows=api("GET","/rest/v1/gv_youtube_mp3_downloads",params={"status":"eq.ready","expires_at":"lt."+now,"select":"id,drive_file_id","limit":"100"})
 for row in rows:
  file_id=row.get("drive_file_id")
  if file_id:
   # A completed deletion or an already-missing file both count as cleaned.
   token=get_drive_token(row["id"])
   response=requests.delete("https://www.googleapis.com/drive/v3/files/"+quote(file_id,safe=""),headers={"Authorization":"Bearer "+token},timeout=120)
   if not response.ok and response.status_code!=404:raise RuntimeError("Gagal menghapus MP3 kedaluwarsa dari Google Drive: "+response.text[:500])
  update_job(row["id"],{"status":"expired","drive_file_id":None})
 print("File MP3 kedaluwarsa dibersihkan: "+str(len(rows)),flush=True)
def download_one(request_id):
 job=get_job(request_id)
 if job.get("status")!="queued":print("Permintaan tidak lagi antre: "+str(job.get("status")),flush=True);return
 update_job(request_id,{"status":"processing","error_message":None})
 try:
  source_url=checked_youtube_url(job.get("youtube_url"))
  with tempfile.TemporaryDirectory(prefix="gv-youtube-mp3-") as temp_dir:
   options={"format":"bestaudio/best","outtmpl":str(Path(temp_dir)/"%(id)s.%(ext)s"),"noplaylist":True,"quiet":False,"socket_timeout":30,"retries":3,"fragment_retries":3,"postprocessors":[{"key":"FFmpegExtractAudio","preferredcodec":"mp3","preferredquality":"192"}]}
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
   title=str(info.get("title") or "Audio YouTube")[:240]
   token=get_drive_token(request_id)
   drive_file_id=upload_drive(mp3_path,title,request_id,token)
   update_job(request_id,{"status":"ready","title":title,"duration_seconds":duration,"drive_file_id":drive_file_id,"error_message":None,"expires_at":(datetime.now(timezone.utc)+timedelta(hours=24)).isoformat()})
   print("MP3 tersimpan sementara di Google Drive: "+title+" ("+str(size)+" bytes)",flush=True)
 except Exception as error:
  message=str(error)[:900];print("Gagal memproses MP3: "+message,file=sys.stderr,flush=True)
  update_job(request_id,{"status":"failed","error_message":message});raise
if __name__=="__main__":
 if os.getenv("CLEANUP_ONLY")=="true":cleanup_expired()
 else:
  request_id=os.getenv("YOUTUBE_MP3_REQUEST_ID","")
  if not re.fullmatch(r"[0-9a-fA-F-]{36}",request_id):raise SystemExit("YOUTUBE_MP3_REQUEST_ID tidak valid.")
  download_one(request_id)
