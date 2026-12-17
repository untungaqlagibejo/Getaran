import os, subprocess, tempfile, time, traceback
from pathlib import Path
from urllib.parse import quote
import requests

URL=os.environ["SUPABASE_URL"].rstrip("/")
KEY=os.environ["SUPABASE_SECRET_KEY"]
JOB=os.environ["CAFE_RENDER_JOB_ID"]
H={"apikey":KEY,"Authorization":f"Bearer {KEY}"}
IN_BUCKET="gv-cafe-session-assets"
DRIVE_TOKEN_FUNCTION=URL+"/functions/v1/cafe-drive-worker-token"
DRIVE_FOLDER_NAMES=["GV","Cafe Session","Video Hasil Render"]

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

def get_drive_token():
    r=requests.post(DRIVE_TOKEN_FUNCTION,headers={**H,"Content-Type":"application/json"},json={"job_id":JOB},timeout=90)
    if not r.ok: raise RuntimeError("Google Drive token failed %s: %s" % (r.status_code,r.text[:800]))
    token=r.json().get("access_token")
    if not token: raise RuntimeError("Google Drive tidak mengirim access token.")
    return token

def drive_request(method,url,token,**kwargs):
    headers={"Authorization":"Bearer "+token,**kwargs.pop("headers",{})}
    r=requests.request(method,url,headers=headers,timeout=900,**kwargs)
    if not r.ok: raise RuntimeError("Google Drive API %s: %s" % (r.status_code,r.text[:1200]))
    return r.json() if r.content else None

def ensure_drive_folder(name,parent,token):
    q="name = '"+name.replace("'","\\'")+"' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    if parent: q += " and '"+parent+"' in parents"
    result=drive_request("GET","https://www.googleapis.com/drive/v3/files",token,params={"q":q,"fields":"files(id,name)","pageSize":10})
    if result.get("files"): return result["files"][0]["id"]
    metadata={"name":name,"mimeType":"application/vnd.google-apps.folder"}
    if parent: metadata["parents"]=[parent]
    created=drive_request("POST","https://www.googleapis.com/drive/v3/files",token,json=metadata,headers={"Content-Type":"application/json"})
    return created["id"]

def upload_to_drive(src,title,token):
    parent=None
    for folder in DRIVE_FOLDER_NAMES: parent=ensure_drive_folder(folder,parent,token)
    metadata={"name":title+".mp4","mimeType":"video/mp4","parents":[parent]}
    session=requests.post("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink",
        headers={"Authorization":"Bearer "+token,"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":"video/mp4","X-Upload-Content-Length":str(src.stat().st_size)},
        json=metadata,timeout=90)
    if not session.ok: raise RuntimeError("Google Drive upload session failed %s: %s" % (session.status_code,session.text[:1000]))
    upload_url=session.headers.get("Location")
    if not upload_url: raise RuntimeError("Google Drive tidak memberikan URL upload.")
    with src.open("rb") as stream:
        result=requests.put(upload_url,data=stream,headers={"Content-Type":"video/mp4","Content-Length":str(src.stat().st_size)},timeout=1800)
    if not result.ok: raise RuntimeError("Google Drive upload failed %s: %s" % (result.status_code,result.text[:1000]))
    return result.json()

def upload_to_supabase(src,title,user_id):
    safe="".join(c.lower() if c.isalnum() or c in "-_" else "-" for c in title).strip("-") or "cafe-session"
    object_path=f"{user_id}/{JOB}/{safe}.mp4"
    url=f"{URL}/storage/v1/object/gv-cafe-session-rendered/{quote(object_path,safe='/')}"
    with src.open("rb") as stream:
        r=requests.post(url,headers={**H,"Content-Type":"video/mp4","x-upsert":"true"},data=stream,timeout=1800)
    if not r.ok:
        raise RuntimeError("Supabase Storage upload failed %s: %s"%(r.status_code,r.text[:1200]))
    return object_path

def ffmpeg(args):
    p=subprocess.run(args,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    if p.returncode: raise RuntimeError(p.stderr[-4000:])
    return p.stdout.strip()

def ffmpeg_with_progress(args,total_duration,progress_start=42,progress_span=40):
    # Keep stderr on a temporary file: an unread PIPE can fill up and deadlock FFmpeg
    # while this worker is consuming the machine-readable progress stream on stdout.
    command=args[:-1]+["-progress","pipe:1","-nostats",args[-1]]
    last_reported=progress_start
    last_update=time.monotonic()
    last_heartbeat=last_update
    last_out_time=0.0
    last_speed="n/a"
    with tempfile.TemporaryFile(mode="w+t") as error_stream:
        process=subprocess.Popen(command,text=True,stdout=subprocess.PIPE,stderr=error_stream,bufsize=1)
        try:
            for line in process.stdout:
                key,sep,value=line.strip().partition("=")
                if not sep:
                    continue
                if key=="speed":
                    last_speed=value
                elif key=="out_time_ms":
                    try:
                        last_out_time=max(0.0,float(value)/1_000_000.0)
                    except ValueError:
                        continue
                    fraction=min(1.0,last_out_time/max(total_duration,0.1))
                    current=min(progress_start+progress_span,progress_start+int(fraction*progress_span))
                    now=time.monotonic()
                    if current>last_reported and (current-last_reported>=1 or now-last_update>=5):
                        update({"progress":current})
                        print(f"[ffmpeg] progress={current}% output={last_out_time:.1f}/{total_duration:.1f}s speed={last_speed}",flush=True)
                        last_reported=current
                        last_update=now
                    if now-last_heartbeat>=15:
                        print(f"[ffmpeg] heartbeat output={last_out_time:.1f}/{total_duration:.1f}s speed={last_speed}",flush=True)
                        last_heartbeat=now
            return_code=process.wait()
            error_stream.flush()
            error_stream.seek(0)
            error=error_stream.read()
            if return_code:
                raise RuntimeError(error[-4000:] or "FFmpeg gagal saat encoding video akhir.")
            if last_reported<progress_start+progress_span:
                update({"progress":progress_start+progress_span})
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
            if process.stdout:
                process.stdout.close()

def wait_for_lipsync(timeout_seconds=10200):
    started=time.monotonic()
    last_progress=-1
    while time.monotonic()-started<timeout_seconds:
        rows=request("GET",f"/rest/v1/gv_cafe_render_jobs?id=eq.{JOB}&select=lipsync_status,lipsync_progress,lipsync_output_paths,lipsync_error")
        if not rows:
            raise RuntimeError("Status LipSync job tidak ditemukan.")
        row=rows[0]
        state=row.get("lipsync_status")
        pct=int(row.get("lipsync_progress") or 0)
        overall=min(35,5+int(pct*0.30))
        if overall>last_progress:
            update({"progress":overall})
            last_progress=overall
        if state=="completed":
            return row.get("lipsync_output_paths") or {}
        if state=="failed":
            raise RuntimeError("LatentSync gagal: "+str(row.get("lipsync_error") or "Kesalahan tanpa rincian"))
        if state=="skipped":
            raise RuntimeError("LipSync dilewati, tetapi render ini memerlukan hasil LatentSync.")
        print(f"[LatentSync] Menunggu Colab GPU: {state} {pct}%",flush=True)
        time.sleep(15)
    raise RuntimeError("Waktu tunggu Colab GPU habis (170 menit). Pastikan notebook Colab tetap berjalan.")

def build_lipsync_sequence(root, lipsync_data, voice_type):
    chunks=lipsync_data.get("chunks",[])
    if not chunks:
        raise RuntimeError("Colab tidak mengirim daftar hasil LipSync.")
    parts=[]
    for index,chunk in enumerate(chunks):
        duration=float(chunk.get("duration",8))
        if duration<=0:
            continue
        selections=[]
        if voice_type=="female":
            selections=[("female",0.0,duration)]
        elif voice_type=="male":
            selections=[("male",0.0,duration)]
        elif voice_type=="duet":
            first=min(4.0,duration)
            if first>0: selections.append(("female",0.0,first))
            second=max(0.0,duration-4.0)
            if second>0: selections.append(("male",4.0,second))
        else:
            raise RuntimeError("Jenis suara tidak dikenal untuk LipSync.")
        for singer,offset,span in selections:
            object_path=chunk.get(singer)
            if not object_path:
                raise RuntimeError(f"Hasil LipSync {singer} pada segmen {index+1} tidak tersedia.")
            source=root/f"lipsync-{index:04d}-{singer}.mp4"
            target=root/f"lipsync-part-{len(parts):04d}.mp4"
            download(IN_BUCKET,object_path,source)
            ffmpeg([
                "ffmpeg","-hide_banner","-loglevel","error","-y",
                "-ss",f"{offset:.3f}","-i",str(source),"-t",f"{span:.3f}",
                "-vf","scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30,setsar=1,format=yuv420p",
                "-an","-c:v","libx264","-preset","veryfast","-crf","21","-pix_fmt","yuv420p",
                "-movflags","+faststart",str(target)
            ])
            parts.append(target)
    if not parts:
        raise RuntimeError("Tidak ada segmen LipSync yang bisa dirangkai.")
    listing=root/"lipsync-full-sequence.txt"
    listing.write_text("".join("file '"+str(p).replace("'","'\\''")+"'\\n" for p in parts))
    target=root/"lipsync-full-sequence.mp4"
    ffmpeg(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",str(listing),"-c","copy","-movflags","+faststart",str(target)])
    return target

def main():
    claimed=request("POST","/rest/v1/rpc/gv_cafe_claim_render_job",json={"p_job_id":JOB},headers={"Content-Type":"application/json"})
    if not claimed: raise RuntimeError("Job tidak ditemukan atau sudah diproses.")
    job=claimed[0] if isinstance(claimed,list) else claimed
    try:
        update({"status":"processing","progress":2,"error_message":None})
        clip_data=job["clip_paths"]
        voice_type=clip_data.get("voice_type") if isinstance(clip_data,dict) else None
        # Solo vocals use LatentSync on the matching performer source.
        # Duet uses Flow clip 4, which is generated with both performers singing
        # in the same shot; a single-face LatentSync pass cannot animate both.
        lipsync_data=None
        if voice_type in ("female","male"):
            lipsync_data=wait_for_lipsync()
        elif voice_type=="duet":
            # Prevent the background Colab worker from claiming this job.
            update({"lipsync_status":"skipped","lipsync_progress":100,
                    "lipsync_error":None})
        with tempfile.TemporaryDirectory(prefix="gv-cafe-") as td:
            root=Path(td); audio=root/"song-audio"
            download(IN_BUCKET,job["audio_path"],audio)
            if isinstance(clip_data,dict):
                paths=clip_data.get("clips",[])
                intro_seconds=float(clip_data.get("intro_seconds",12) or 0)
            else:
                paths=clip_data
                intro_seconds=0
            if not isinstance(paths,list) or len(paths)!=5: raise RuntimeError("Harus ada tepat 5 klip Flow.")
            normalized=[]
            for i,path in enumerate(paths):
                source=root/f"clip-{i+1:02d}-source"
                normalized_clip=root/f"clip-{i+1:02d}.mp4"
                download(IN_BUCKET,path,source)
                ffmpeg(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(source),"-vf","scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30,setsar=1,format=yuv420p","-an","-c:v","libx264","-preset","veryfast","-crf","21","-pix_fmt","yuv420p","-movflags","+faststart",str(normalized_clip)])
                normalized.append(normalized_clip)
                update({"progress":5+int((i+1)*4)})
            duration=float(ffmpeg(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",str(audio)]))
            if duration<=0: raise RuntimeError("Durasi audio tidak valid.")
            intro_seconds=max(0,min(float(intro_seconds),duration))
            def make_concat(name,items):
                listing=root/(name+".txt")
                listing.write_text("".join("file '"+str(item).replace("'","'\\''")+"'\n" for item in items))
                target=root/(name+".mp4")
                ffmpeg(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",str(listing),"-c","copy","-movflags","+faststart",str(target)])
                return target
            # Five-clip timeline:
            # 1 = instrumental opening, 2-4 = vocal performance angles,
            # 5 = instrumental ending. Solo modes use the matching LatentSync
            # source; duet concatenates all three Flow angles before looping.
            intro_sequence=normalized[0]
            if voice_type=="duet":
                # Duet uses three distinct Flow angles (clips 2, 3, 4).
                # The 24-second montage is looped only after all three angles play.
                vocal_sequence=make_concat("duet-vocal-sequence",normalized[1:4])
            elif voice_type in ("female","male"):
                vocal_sequence=build_lipsync_sequence(root,lipsync_data,voice_type)
            else:
                vocal_sequence=make_concat("vocal-sequence",[normalized[1],normalized[2],normalized[3]])
            outro_sequence=normalized[4]
            update({"progress":42})
            output=root/"cafe-session.mp4"

            # Encode each timeline section as a finite file, then concatenate.
            # This keeps clip 1 at the opening and clip 5 at the actual ending.
            intro_segment=root/"intro-segment.mp4"
            vocal_segment=root/"vocal-segment.mp4"
            outro_segment=root/"outro-segment.mp4"
            full_visual=root/"full-visual.mp4"

            def encode_loop_segment(source,target,segment_duration,progress_start,progress_span):
                ffmpeg_with_progress([
                    "ffmpeg","-hide_banner","-loglevel","error","-y",
                    "-stream_loop","-1","-i",str(source),
                    "-t",f"{segment_duration:.3f}",
                    "-an","-vf","fps=30,setsar=1,format=yuv420p",
                    "-c:v","libx264","-preset","ultrafast","-crf","28",
                    "-pix_fmt","yuv420p","-movflags","+faststart",str(target)
                ],segment_duration,progress_start=progress_start,progress_span=progress_span)

            intro_duration=min(intro_seconds,duration)
            outro_duration=min(8.0,max(0.0,duration-intro_duration))
            vocal_duration=max(0.0,duration-intro_duration-outro_duration)
            visual_segments=[]
            if intro_duration>0:
                encode_loop_segment(intro_sequence,intro_segment,intro_duration,42,3)
                visual_segments.append(intro_segment)
            if vocal_duration>0.05:
                encode_loop_segment(vocal_sequence,vocal_segment,vocal_duration,45,33)
                visual_segments.append(vocal_segment)
            if outro_duration>0:
                encode_loop_segment(outro_sequence,outro_segment,outro_duration,78,4)
                visual_segments.append(outro_segment)
            if not visual_segments:
                raise RuntimeError("Tidak ada segmen visual yang dapat dirangkai.")
            visual_listing=root/"full-visual-sequence.txt"
            visual_listing.write_text("".join(
                "file '"+str(segment).replace("'","'\\''")+"\n"
                for segment in visual_segments
            ))
            ffmpeg([
                "ffmpeg","-hide_banner","-loglevel","error","-y",
                "-f","concat","-safe","0","-i",str(visual_listing),
                "-c","copy","-movflags","+faststart",str(full_visual)
            ])

            # The visual track is already encoded; mux the original song audio
            # without re-encoding video or running another complex filter graph.
            ffmpeg([
                "ffmpeg","-hide_banner","-loglevel","error","-y",
                "-i",str(full_visual),"-i",str(audio),
                "-map","0:v:0","-map","1:a:0",
                "-t",f"{duration:.3f}",
                "-c:v","copy","-c:a","aac","-b:a","128k",
                "-movflags","+faststart",str(output)
            ])
            update({"progress":85})
            update({"progress":90})
            output_path=upload_to_supabase(output,job["title"],job["user_id"])
            drive_token=get_drive_token()
            drive_file=upload_to_drive(output,job["title"],drive_token)
            output_url=drive_file.get("webViewLink") or ("https://drive.google.com/file/d/"+drive_file["id"]+"/view")
            update({"status":"completed","progress":100,"output_path":output_path,"output_url":output_url,"finished_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),"error_message":None})
    except Exception as e:
        traceback.print_exc()
        update({"status":"failed","error_message":str(e)[:4000],"finished_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())})
        raise

if __name__=="__main__": main()
