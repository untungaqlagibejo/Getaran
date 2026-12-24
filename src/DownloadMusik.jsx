import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import "./DownloadMusik.css";
const YOUTUBE_URL = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be|music\.youtube\.com)\//i;
function formatDuration(seconds) {
  const value=Math.max(0,Number(seconds)||0), hours=Math.floor(value/3600), minutes=Math.floor((value%3600)/60), secs=Math.floor(value%60);
  return hours?[hours,minutes,secs].map(part=>String(part).padStart(2,"0")).join(":"):[minutes,secs].map(part=>String(part).padStart(2,"0")).join(":");
}
export default function DownloadMusik({userId}) {
  const [youtubeUrl,setYoutubeUrl]=useState(""),[requestId,setRequestId]=useState(""),[job,setJob]=useState(null);
  const [submitting,setSubmitting]=useState(false),[downloading,setDownloading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  useEffect(()=>{
    if(!requestId||!supabase)return undefined;
    let active=true,timer;
    const refresh=async()=>{
      const {data,error:readError}=await supabase.from("gv_youtube_mp3_downloads").select("id,status,title,duration_seconds,file_path,error_message,expires_at").eq("id",requestId).eq("user_id",userId).maybeSingle();
      if(!active)return;
      if(readError){setError("Gagal memeriksa status unduhan: "+readError.message);return;}
      if(data){setJob(data);if(data.status==="failed")setError(data.error_message||"Gagal memproses audio YouTube.");if(data.status==="ready")setNotice("MP3 siap diunduh ke komputer.");if(data.status==="queued"||data.status==="processing")timer=window.setTimeout(refresh,4000);}
    };
    refresh();return()=>{active=false;window.clearTimeout(timer);};
  },[requestId,userId]);
  async function startDownload(event){
    event.preventDefault();setError("");setNotice("");setJob(null);setRequestId("");
    const url=youtubeUrl.trim();
    if(!YOUTUBE_URL.test(url)){setError("Masukkan link video YouTube yang valid.");return;}
    if(!supabase){setError("Koneksi Supabase belum tersedia.");return;}
    setSubmitting(true);
    try{
      const {data,error:invokeError}=await supabase.functions.invoke("dispatch-youtube-mp3",{body:{youtube_url:url}});
      if(invokeError)throw invokeError;
      if(!data?.request_id)throw new Error(data?.error||"Worker gagal menerima permintaan.");
      setRequestId(data.request_id);setJob({id:data.request_id,status:"queued"});setNotice("Permintaan diterima. GitHub Worker sedang menyiapkan MP3.");
    }catch(err){setError(err?.message||"Gagal memulai proses download.");}finally{setSubmitting(false);}
  }
  async function downloadFile(){
    if(!job?.file_path||!supabase)return;setDownloading(true);setError("");
    try{
      const {data,error:signError}=await supabase.storage.from("gv-youtube-mp3-temp").createSignedUrl(job.file_path,900,{download:(job.title||"musik-getaran-virtual")+".mp3"});
      if(signError)throw signError;if(!data?.signedUrl)throw new Error("Tautan unduhan tidak tersedia.");
      window.location.assign(data.signedUrl);setNotice("Unduhan MP3 dimulai. File sementara akan dihapus otomatis dalam 24 jam.");
    }catch(err){setError(err?.message||"Gagal membuat tautan unduhan.");}finally{setDownloading(false);}
  }
  function resetForm(){setYoutubeUrl("");setRequestId("");setJob(null);setError("");setNotice("");}
  const isWorking=job?.status==="queued"||job?.status==="processing";
  return <section className="content download-music-page">
    <div className="welcome-row"><div><div className="eyebrow">AUDIO DOWNLOADER · GITHUB WORKER</div><h1>Download <em>Musik.</em></h1><p>Masukkan link YouTube untuk mengambil audionya dan menyimpan MP3 ke komputer.</p></div><div className="welcome-symbol" aria-hidden="true">♫</div></div>
    <div className="download-music-card">
      <div className="download-music-card-head"><span className="download-music-icon">♫</span><div><strong>Unduh audio YouTube</strong><p>MP3 · kualitas audio terbaik yang tersedia</p></div></div>
      <form onSubmit={startDownload} className="download-music-form"><label htmlFor="gv-youtube-mp3-url">Link video YouTube</label><input id="gv-youtube-mp3-url" type="url" value={youtubeUrl} onChange={event=>setYoutubeUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." disabled={submitting||isWorking} required/><button type="submit" disabled={submitting||isWorking||!youtubeUrl.trim()}>{submitting?"Mengirim permintaan...":isWorking?"Sedang memproses...":"↓ Download MP3"}</button></form>
      {error&&<div className="download-music-message error">{error}</div>}{notice&&<div className="download-music-message success">{notice}</div>}
      {isWorking&&<div className="download-music-progress"><div className="download-music-spinner"/><div><strong>{job.status==="queued"?"Menunggu GitHub Worker":"Mengambil dan mengubah audio ke MP3"}</strong><span>Jangan tutup halaman sampai proses selesai.</span></div></div>}
      {job?.status==="ready"&&<div className="download-music-result"><div className="download-music-result-copy"><span className="download-music-ready">MP3 SIAP</span><strong>{job.title||"Audio YouTube"}</strong><span>{job.duration_seconds?formatDuration(job.duration_seconds)+" · MP3":"Format MP3"}</span></div><button type="button" onClick={downloadFile} disabled={downloading}>{downloading?"Menyiapkan...":"↓ Unduh ke Komputer"}</button></div>}
      {(job?.status==="ready"||job?.status==="failed")&&<button className="download-music-reset" type="button" onClick={resetForm}>Download link lain</button>}
    </div>
    <div className="download-music-note"><strong>Proses di Getaran Virtual</strong><p>Audio diproses oleh GitHub Worker. File MP3 hanya disimpan sementara di penyimpanan privat GV dan dihapus otomatis setelah 24 jam. Tidak disimpan ke Google Drive.</p></div>
    <footer>GETARAN VIRTUAL <span>•</span> DOWNLOAD MUSIK</footer>
  </section>;
}
