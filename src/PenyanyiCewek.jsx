import React, { useEffect, useMemo, useState } from "react";

const WORKER_URL = (import.meta.env.VITE_PENYANYI_CEWEK_WORKER_URL || "https://penyanyi-cewek-cpu-worker-production.up.railway.app").replace(/\/$/, "");
const ACCEPT_VIDEO = ".mp4,.mov,.m4v";
const ACCEPT_AUDIO = ".mp3,.wav,.m4a,.aac,.ogg";
function formatSize(bytes) { return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : (bytes / 1024).toFixed(0) + " KB"; }

export default function PenyanyiCewek() {
  const [video,setVideo]=useState(null), [audio,setAudio]=useState(null), [fit,setFit]=useState("loop");
  const [busy,setBusy]=useState(false), [progress,setProgress]=useState(""), [error,setError]=useState(""), [message,setMessage]=useState("");
  const [videoUrl,setVideoUrl]=useState(""), [audioUrl,setAudioUrl]=useState("");
  useEffect(()=>{const u=video?URL.createObjectURL(video):"";setVideoUrl(u);return()=>{if(u)URL.revokeObjectURL(u);};},[video]);
  useEffect(()=>{const u=audio?URL.createObjectURL(audio):"";setAudioUrl(u);return()=>{if(u)URL.revokeObjectURL(u);};},[audio]);
  const ready=Boolean(video&&audio&&WORKER_URL&&!busy);
  const summary=useMemo(()=>video&&audio?"Video "+formatSize(video.size)+" • Lagu "+formatSize(audio.size):"",[video,audio]);
  async function renderVideo(){
    if(!video||!audio){setError("Pilih video penyanyi dan file lagu terlebih dahulu.");return;}
    if(!WORKER_URL){setError("Mesin render Railway belum tersambung.");return;}
    setBusy(true);setError("");setMessage("");setProgress("Mengunggah video dan lagu ke mesin render CPU…");
    try{
      const body=new FormData();body.append("video",video);body.append("audio",audio);body.append("fit",fit);
      setProgress("FFmpeg sedang menggabungkan video dan lagu. Waktu proses bergantung pada ukuran dan durasi file…");
      const response=await fetch(WORKER_URL+"/render",{method:"POST",body});
      if(!response.ok){let reason="Render gagal.";try{const data=await response.json();reason=data.detail||reason;}catch{}throw new Error(reason);}
      const blob=await response.blob();if(!blob.size)throw new Error("Hasil render kosong.");
      const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="GETARAN-Penyanyi-Cewek.mp4";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      setMessage("Render selesai. MP4 berhasil diunduh.");setProgress("");
    }catch(err){setError(err?.message||"Render gagal. Periksa koneksi worker Railway.");setProgress("");}
    finally{setBusy(false);}
  }
  return <section className="content">
    <div className="eyebrow">PRODUKSI VIDEO MUSIK • CPU RENDER</div><h1>Penyanyi Cewek</h1>
    <p className="login-intro">Gabungkan video penyanyi dari foto master dengan lagu GETARAN. Audio bawaan video diganti dengan lagu pilihan. Mesin render menggunakan FFmpeg di Railway CPU.</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))",gap:18,marginTop:22,maxWidth:1080}}>
      <article className="feature-card" style={{minWidth:0}}><div className="card-kicker">01 / VIDEO PENYANYI</div><h3>Pilih video 30 detik</h3><p>Gunakan video yang sudah dibuat dari foto master.</p>
        <label style={{display:"block",padding:14,border:"1px dashed var(--border)",borderRadius:10,cursor:"pointer"}}><strong>{video?video.name:"Pilih file video"}</strong><small style={{display:"block",marginTop:5,opacity:.7}}>{video?formatSize(video.size):"MP4, MOV atau M4V"}</small><input type="file" accept={ACCEPT_VIDEO} onChange={e=>setVideo(e.target.files?.[0]||null)} style={{display:"block",width:"100%",marginTop:12}}/></label>
        {videoUrl&&<video src={videoUrl} controls playsInline style={{width:"100%",maxHeight:300,objectFit:"contain",marginTop:14,borderRadius:10,background:"#111"}}/>}
      </article>
      <article className="feature-card" style={{minWidth:0}}><div className="card-kicker">02 / AUDIO LAGU</div><h3>Pilih lagu GETARAN</h3><p>Lagu ini akan menjadi audio utama video final.</p>
        <label style={{display:"block",padding:14,border:"1px dashed var(--border)",borderRadius:10,cursor:"pointer"}}><strong>{audio?audio.name:"Pilih file lagu"}</strong><small style={{display:"block",marginTop:5,opacity:.7}}>{audio?formatSize(audio.size):"MP3, WAV, M4A, AAC atau OGG"}</small><input type="file" accept={ACCEPT_AUDIO} onChange={e=>setAudio(e.target.files?.[0]||null)} style={{display:"block",width:"100%",marginTop:12}}/></label>
        {audioUrl&&<audio src={audioUrl} controls style={{width:"100%",marginTop:18}}/>}
      </article>
    </div>
    <article className="feature-card" style={{maxWidth:1080,marginTop:18}}><div className="card-kicker">03 / PENGATURAN & RENDER</div><h3>Sesuaikan durasi video dengan lagu</h3>
      <div style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:12}}>
        <label style={{display:"flex",gap:8,alignItems:"center",padding:12,border:"1px solid var(--border)",borderRadius:9}}><input type="radio" name="fit" checked={fit==="loop"} onChange={()=>setFit("loop")}/><span><strong>Ulangi video</strong><small style={{display:"block",opacity:.7}}>Video diulang sampai lagu selesai.</small></span></label>
        <label style={{display:"flex",gap:8,alignItems:"center",padding:12,border:"1px solid var(--border)",borderRadius:9}}><input type="radio" name="fit" checked={fit==="trim"} onChange={()=>setFit("trim")}/><span><strong>Potong sesuai durasi video</strong><small style={{display:"block",opacity:.7}}>Lagu berhenti saat video selesai.</small></span></label>
      </div>
      {summary&&<p style={{marginTop:12,opacity:.75}}>{summary}</p>}
      <button className="login-submit" type="button" onClick={renderVideo} disabled={!ready} style={{marginTop:16,minWidth:210}}>{busy?"Sedang merender…":"Render Video MP4"}</button>
      {busy&&<p role="status" style={{marginTop:12}}>{progress}</p>}{message&&<p role="status" style={{marginTop:12,color:"#16803d"}}>{message}</p>}{error&&<p role="alert" style={{marginTop:12,color:"#b42318"}}>{error}</p>}
      {!WORKER_URL&&<p style={{marginTop:12,fontSize:12,opacity:.7}}>Worker Railway sedang disiapkan. Tombol render akan aktif setelah alamat layanan dipasang.</p>}
      <p style={{marginTop:14,fontSize:12,opacity:.65}}>Tahap pertama mengunduh MP4 ke perangkat. Penyimpanan otomatis ke Google Drive akan ditambahkan setelah render teruji.</p>
    </article>
    <div className="bottom-note" style={{marginTop:18}}><div className="note-icon">✓</div><div><strong>Identitas penyanyi tetap</strong><p>Video dari foto master dipakai sebagai visual utama. Proses ini fokus menyatukan video dan lagu, bukan membuat ulang karakter.</p></div></div>
  </section>;
}
