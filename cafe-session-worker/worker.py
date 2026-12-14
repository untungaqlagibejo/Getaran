import os, subprocess, tempfile, time, traceback
from pathlib import Path
from urllib.parse import quote
import requests

URL=os.environ["SUPABASE_URL"].rstrip("/")
KEY=os.environ["SUPABASE_SECRET_KEY"]
JOB=os.environ["CAFE_RENDER_JOB_ID"]
H={"apikey":KEY,"Authorization":f"Bearer {KEY}"}
IN_BUCKET="gv-cafe-session-assets"
OUT_BUCKET="gv-cafe-session-rendered"

def request(method,path,**kwargs):
    r=requests.request(method,URL+path,headers={**H,**kwargs.pop("headers",{})},timeout=900,**kwargs)
    if not r.ok: raise RuntimeError(f"Supabase error {r.status_code}: {r.text[:1200]}")
    return r.json() if r.content else None

def update(fields):
    request("PATCH",f"/rest/v1/gv_cafe_render_jobs?id=eq.{JOB}",json=fields,headers={"Prefer":"return=minimal","Content-Type":"application/json"})

def download(bucket,path,dest):
    r=requests.get(f"{URL}/storage/v1/object/{bucket}/{quote(path,safe='/')}",headers=H,timeout=900)
    if not r.ok: raise RuntimeError(f"Download failed {r.status_code}: {r.text[:500]}")
    dest.write_bytes(r.content)

def upload(path,src):
    with src.open("rb") as f:
        r=requests.post(f"{URL}/storage/v1/object/{OUT_BUCKET}/{quote(path,safe='/')}",headers={**H,"Content-Type":"video/mp4","x-upsert":"true"},data=f,timeout=900)
    if not r.ok: raise RuntimeError(f"Upload failed {r.status_code}: {r.text[:1000]}")

def ffmpeg(args):
    p=subprocess.run(args,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    if p.returncode: raise RuntimeError(p.stderr[-4000:])
    return p.stdout.strip()

def main():
    claimed=request("POST","/rest/v1/rpc/gv_cafe_claim_render_job",json={"p_job_id":JOB},headers={"Content-Type":"application/json"})
    if not claimed: raise RuntimeError("Job tidak ditemukan atau sudah diproses.")
    job=claimed[0] if isinstance(claimed,list) else claimed
    try:
        with tempfile.TemporaryDirectory(prefix="gv-cafe-") as td:
            root=Path(td); audio=root/"song-audio"
            update({"status":"processing","progress":2,"error_message":None})
            download(IN_BUCKET,job["audio_path"],audio)
            paths=job["clip_paths"]
            if not isinstance(paths,list) or len(paths)!=8: raise RuntimeError("Harus ada tepat 8 klip Flow.")
            args=[]; filters=[]; labels=[]
            for i,path in enumerate(paths):
                clip=root/f"clip-{i+1:02d}"
                download(IN_BUCKET,path,clip); args += ["-i",str(clip)]
                label=f"v{i}"
                filters.append(f"[{i}:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,setsar=1,format=yuv420p[{label}]")
                labels.append(f"[{label}]")
                update({"progress":5+int((i+1)*3)})
            duration=float(ffmpeg(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",str(audio)]))
            if duration<=0: raise RuntimeError("Durasi audio tidak valid.")
            filters.append("".join(labels)+"concat=n=8:v=1:a=0[vout]")
            sequence=root/"sequence.mp4"
            ffmpeg(["ffmpeg","-hide_banner","-loglevel","error","-y",*args,"-filter_complex",";".join(filters),"-map","[vout]","-an","-c:v","libx264","-preset","veryfast","-crf","21","-pix_fmt","yuv420p","-movflags","+faststart",str(sequence)])
            update({"progress":40})
            output=root/"cafe-session.mp4"
            ffmpeg(["ffmpeg","-hide_banner","-loglevel","error","-y","-stream_loop","-1","-i",str(sequence),"-i",str(audio),"-vf",f"scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30,setsar=1,trim=duration={duration:.3f},setpts=PTS-STARTPTS","-map","0:v:0","-map","1:a:0","-t",f"{duration:.3f}","-c:v","libx264","-preset","veryfast","-crf","28","-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-shortest","-movflags","+faststart",str(output)])
            update({"progress":85})
            output_path=f'{job["user_id"]}/{JOB}.mp4'
            upload(output_path,output)
            update({"status":"completed","progress":100,"output_path":output_path,"finished_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),"error_message":None})
    except Exception as e:
        traceback.print_exc()
        update({"status":"failed","error_message":str(e)[:4000],"finished_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())})
        raise

if __name__=="__main__": main()
