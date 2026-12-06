import React, { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";


async function downloadMp4Direct(url, filename) {
  if (!url) throw new Error("Tautan video tidak tersedia.");
  const response = await fetch(url);
  if (!response.ok) throw new Error("Gagal mengunduh video. Silakan coba lagi.");
  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename || "video-getaran.mp4";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 60000);
}

const PLAYLISTS = [
  "LAGU GALAU & PATAH HATI",
  "LAGU CINTA & ROMANTIS",
  "MUSIK AKUSTIK & SANTAI",
  "DANGDUT POP MODERN"
];

const categoryLabels = Object.fromEntries(PLAYLISTS.map(name => [name, name]));

function classifyCategory(text) {
  const value = (text || "").toLocaleLowerCase("id-ID");
  const rules = [
    ["LAGU GALAU & PATAH HATI", ["galau", "patah hati", "kehilangan", "ditinggalkan", "perpisahan", "putus", "mantan", "luka", "kecewa", "air mata", "kesepian", "rindu yang menyakitkan", "tak kembali", "berpisah"]],
    ["LAGU CINTA & ROMANTIS", ["cinta", "sayang", "rindu", "kasih", "romantis", "jatuh hati", "kekasih", "pasangan", "setia", "bersamamu", "selamanya", "pelukan", "janji", "bahagia"]],
    ["DANGDUT POP MODERN", ["dangdut", "koplo", "goyang", "kendang", "sayang", "cinta", "rindu", "pesta", "joget", "bergoyang", "gembira", "ceria", "asik", "asyik"]],
    ["MUSIK AKUSTIK & SANTAI", ["akustik", "acoustic", "gitar", "santai", "tenang", "damai", "relaks", "relax", "pagi", "senja", "kopi", "perjalanan", "menenangkan", "chill"]]
  ];
  let winner = "MUSIK AKUSTIK & SANTAI";
  let highest = 0;
  for (const [category, keywords] of rules) {
    const score = keywords.reduce((total, keyword) => total + (value.includes(keyword) ? (keyword.includes(" ") ? 2 : 1) : 0), 0);
    if (score > highest) { winner = category; highest = score; }
  }
  return winner;
}

const navigation = [
  { label: "Ringkasan", icon: "⌂" },
  { label: "Produksi Musik", icon: "▣" },
  { label: "Produksi Kata", icon: "✦" },
  { label: "Video 16:9", icon: "▰" },
  { label: "Publikasi", icon: "↗" },
  { label: "Pengaturan", icon: "⚙" },
];

function LoginScreen() {
  const [email, setEmail] = useState("admin@getaran.com");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function handleSubmit(event) {
    event.preventDefault();
    if (!supabase) return setError("Koneksi Supabase belum dikonfigurasi.");
    setBusy(true); setError("");
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) setError(signInError.message === "Invalid login credentials" ? "Email atau password tidak sesuai." : signInError.message);
    setBusy(false);
  }
  return <main className="login-page"><section className="login-card">
    <div className="login-brand"><img className="brand-logo" src="https://raw.githubusercontent.com/untungaqlagibejo/Getaran/main/render-worker/assets/Logo02.png" alt="Getaran Virtual" /></div>
    <div className="login-eyebrow">RUANG KERJA PRIBADI</div><h1>Selamat datang kembali.</h1>
    <p className="login-intro">Masuk untuk melanjutkan workspace Getaran Virtual.</p>
    <form onSubmit={handleSubmit} className="login-form"><label htmlFor="login-email">Email</label>
      <input id="login-email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required />
      <label htmlFor="login-password">Password</label><input id="login-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required />
      {error && <div className="login-error" role="alert">{error}</div>}
      <button className="login-submit" type="submit" disabled={busy}>{busy ? "Memeriksa akun..." : "Masuk ke workspace"}</button>
    </form><div className="login-foot">AKSES TERBATAS · ADMIN GETARAN VIRTUAL</div>
  </section></main>;
}

function MusicLibrary({ userId }) {
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState("");
  const [downloading, setDownloading] = useState("");
  const [playing, setPlaying] = useState("");

  async function loadTracks() {
    setLoading(true); setError("");
    const { data, error: queryError } = await supabase.from("gv_media_assets")
      .select("id,name,storage_path,mime_type,size_bytes,duration_seconds,created_at")
      .eq("user_id", userId).eq("asset_type", "music").order("created_at", { ascending: false });
    if (queryError) setError("Gagal memuat koleksi: " + queryError.message);
    else setTracks(data || []);
    setLoading(false);
  }
  useEffect(() => { loadTracks(); }, [userId]);

  async function uploadFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setMessage(""); setError("");
    const allowed = files.filter(file => file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name));
    if (allowed.length !== files.length) { setError("Pilih file audio saja (MP3, WAV, M4A, AAC, OGG, atau FLAC)."); return; }
    const tooLarge = allowed.find(file => file.size > 50 * 1024 * 1024);
    if (tooLarge) { setError("Ukuran setiap file maksimal 50 MB: " + tooLarge.name); return; }
    setUploading(true);
    let success = 0;
    for (const file of allowed) {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "audio";
      const path = userId + "/" + gender + "-" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-music").upload(path, file, { contentType: file.type || "audio/mpeg", upsert: false });
      if (storageError) { setError("Gagal mengunggah " + file.name + ": " + storageError.message); continue; }
      const { error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "music", name: file.name, storage_path: path,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      });
      if (insertError) {
        await supabase.storage.from("gv-music").remove([path]);
        setError("File " + file.name + " tersimpan gagal dicatat: " + insertError.message);
      } else success++;
    }
    if (success) setMessage(success + " file musik berhasil ditambahkan.");
    setUploading(false);
    await loadTracks();
  }

  async function deleteTrack(track) {
    if (!window.confirm('Hapus musik "' + track.name + '" dari koleksi?')) return;
    setDeleting(track.id); setError(""); setMessage("");
    const { error: storageError } = await supabase.storage.from("gv-music").remove([track.storage_path]);
    if (storageError) { setError("Gagal menghapus file: " + storageError.message); setDeleting(""); return; }
    const { error: rowError } = await supabase.from("gv_media_assets").delete().eq("id", track.id).eq("user_id", userId);
    if (rowError) setError("File terhapus dari penyimpanan, tetapi catatan gagal dihapus: " + rowError.message);
    else setMessage("Musik berhasil dihapus.");
    setDeleting(""); await loadTracks();
  }

  async function togglePreview(track) {
    if (playing === track.id) { const currentAudio = document.getElementById("gv-audio-preview"); if (currentAudio) currentAudio.pause(); setPlaying(""); return; }
    const { data, error: urlError } = await supabase.storage.from("gv-music").createSignedUrl(track.storage_path, 60 * 60);
    if (urlError) { setError("Tidak dapat memutar musik: " + urlError.message); return; }
    setPlaying(track.id);
    const audio = document.getElementById("gv-audio-preview");
    if (audio) { audio.src = data.signedUrl; audio.play().catch(() => setError("Browser tidak dapat memutar file ini.")); }
  }

  async function downloadTrack(track) {
    setError("");
    setDownloading(track.id);
    try {
      const { data, error: urlError } = await supabase.storage.from("gv-music").createSignedUrl(track.storage_path, 60 * 60);
      if (urlError || !data?.signedUrl) throw urlError || new Error("Tautan unduhan tidak tersedia.");
      await downloadMp4Direct(data.signedUrl, track.name || "musik-getaran.mp3");
    } catch (downloadError) {
      setError("Gagal mengunduh musik: " + (downloadError?.message || "Silakan coba lagi."));
    } finally {
      setDownloading("");
    }
  }

  const filtered = tracks.filter(track => track.name.toLowerCase().includes(search.toLowerCase()));
  const totalBytes = tracks.reduce((sum, track) => sum + (track.size_bytes || 0), 0);
  const formatSize = bytes => bytes < 1024*1024 ? (bytes/1024).toFixed(0)+" KB" : (bytes/1024/1024).toFixed(1)+" MB";
  return <section className="content music-content">
    <div className="music-heading"><div><div className="eyebrow">PERPUSTAKAAN ASET</div><h1>Koleksi <em>Musik.</em></h1><p>Simpan dan kelola musik latar untuk video Getaran Virtual.</p></div>
      <label className={uploading ? "upload-button disabled" : "upload-button"}>＋ {uploading ? "Mengunggah..." : "Unggah Musik"}
        <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" multiple disabled={uploading} onChange={uploadFiles} />
      </label>
    </div>
    <div className="music-stats"><div><span>JUMLAH MUSIK</span><strong>{tracks.length}</strong></div><div><span>TOTAL UKURAN</span><strong>{formatSize(totalBytes)}</strong></div><div><span>BATAS PER FILE</span><strong>50 MB</strong></div></div>
    <div className="music-toolbar"><div><strong>Semua musik</strong><span>{tracks.length} file tersimpan</span></div><input aria-label="Cari musik" placeholder="Cari nama musik..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
    {message && <div className="music-message success">{message}</div>}
    {error && <div className="music-message error">{error}</div>}
    {loading ? <div className="music-empty">Memuat koleksi musik...</div> :
      filtered.length === 0 ? <div className="music-empty"><div className="empty-note">♫</div><strong>{tracks.length ? "Musik tidak ditemukan" : "Koleksi musik masih kosong"}</strong><p>{tracks.length ? "Coba kata pencarian lain." : "Unggah file musik pertamamu untuk mulai membangun koleksi."}</p></div> :
      <div className="track-list">{filtered.map((track,index)=><article className="track-row" key={track.id}>
        <div className="track-number">{String(index+1).padStart(2,"0")}</div><div className="track-art">♫</div>
        <div className="track-info"><strong title={track.name}>{track.name}</strong><span>{formatSize(track.size_bytes || 0)} · {new Date(track.created_at).toLocaleDateString("id-ID")}</span></div>
        <button className="preview-button" type="button" onClick={()=>togglePreview(track)}>{playing===track.id ? "Ⅱ" : "▶"} <span>{playing===track.id ? "Putar" : "Dengar"}</span></button>
        <button className="preview-button" type="button" disabled={downloading===track.id} onClick={()=>downloadTrack(track)}>{downloading===track.id ? "Mengunduh..." : "↓ Unduh"}</button>
        <button className="delete-button" type="button" disabled={deleting===track.id} onClick={()=>deleteTrack(track)}>{deleting===track.id ? "..." : "Hapus"}</button>
      </article>)}</div>}
    <audio id="gv-audio-preview" controls className="audio-preview" onEnded={()=>setPlaying("")} />
    <div className="music-hint">Format audio: MP3, WAV, M4A, AAC, OGG, FLAC · Maksimal 50 MB per file. File disimpan secara privat.</div>
  </section>;
}


function BackgroundLibrary({ userId }) {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState("");
  const [playing, setPlaying] = useState("");

  async function loadVideos() {
    setLoading(true); setError("");
    const { data, error: queryError } = await supabase.from("gv_media_assets")
      .select("id,name,storage_path,mime_type,size_bytes,duration_seconds,created_at")
      .eq("user_id", userId).eq("asset_type", "background").order("created_at", { ascending: false });
    if (queryError) setError("Gagal memuat video latar: " + queryError.message);
    else setVideos(data || []);
    setLoading(false);
  }
  useEffect(() => { loadVideos(); }, [userId, resultType]);

  async function uploadFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setMessage(""); setError("");
    const allowed = files.filter(file => file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name));
    if (allowed.length !== files.length) { setError("Pilih video MP4, WEBM, MOV, atau M4V saja."); return; }
    const tooLarge = allowed.find(file => file.size > 500 * 1024 * 1024);
    if (tooLarge) { setError("Ukuran setiap video maksimal 500 MB: " + tooLarge.name); return; }
    setUploading(true);
    let success = 0;
    let failed = 0;
    for (const file of allowed) {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "video";
      const path = userId + "/" + gender + "-" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-backgrounds").upload(path, file, {
        contentType: file.type || "video/mp4", upsert: false
      });
      if (storageError) { failed++; setError("Gagal mengunggah " + file.name + ": " + storageError.message); continue; }
      const { error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "background", name: file.name, storage_path: path,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      });
      if (insertError) {
        await supabase.storage.from("gv-backgrounds").remove([path]);
        failed++; setError("File " + file.name + " gagal dicatat: " + insertError.message);
      } else success++;
    }
    if (success) setMessage(success + " video latar berhasil ditambahkan." + (failed ? " " + failed + " file gagal." : ""));
    setUploading(false);
    await loadVideos();
  }

  async function deleteVideo(video) {
    if (!window.confirm('Hapus video latar "' + video.name + '" dari koleksi?')) return;
    setDeleting(video.id); setError(""); setMessage("");
    const { error: storageError } = await supabase.storage.from("gv-backgrounds").remove([video.storage_path]);
    if (storageError) { setError("Gagal menghapus file: " + storageError.message); setDeleting(""); return; }
    const { error: rowError } = await supabase.from("gv_media_assets").delete().eq("id", video.id).eq("user_id", userId);
    if (rowError) setError("File terhapus dari penyimpanan, tetapi catatan gagal dihapus: " + rowError.message);
    else { setMessage("Video latar berhasil dihapus."); if (playing === video.id) setPlaying(""); }
    setDeleting(""); await loadVideos();
  }

  async function togglePreview(video) {
    const player = document.getElementById("gv-background-preview");
    if (playing === video.id) { if (player) player.pause(); setPlaying(""); return; }
    const { data, error: urlError } = await supabase.storage.from("gv-backgrounds").createSignedUrl(video.storage_path, 60 * 60);
    if (urlError) { setError("Tidak dapat membuka pratinjau: " + urlError.message); return; }
    setPlaying(video.id);
    if (player) { player.src = data.signedUrl; player.load(); player.play().catch(() => setError("Browser tidak dapat memutar format video ini.")); }
  }

  const filtered = videos.filter(video => video.name.toLowerCase().includes(search.toLowerCase()));
  const totalBytes = videos.reduce((sum, video) => sum + (video.size_bytes || 0), 0);
  const formatSize = bytes => bytes < 1024*1024 ? (bytes/1024).toFixed(0)+" KB" : (bytes/1024/1024).toFixed(1)+" MB";
  return <section className="content music-content">
    <div className="music-heading"><div><div className="eyebrow">PERPUSTAKAAN ASET</div><h1>Video <em>Latar.</em></h1><p>Unggah dan kelola video latar untuk produksi Getaran Virtual.</p></div>
      <label className={uploading ? "upload-button disabled" : "upload-button"}>＋ {uploading ? "Mengunggah..." : "Unggah Video"}
        <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" multiple disabled={uploading} onChange={uploadFiles} />
      </label>
    </div>
    <div className="music-stats"><div><span>JUMLAH VIDEO</span><strong>{videos.length}</strong></div><div><span>TOTAL UKURAN</span><strong>{formatSize(totalBytes)}</strong></div><div><span>BATAS PER FILE</span><strong>500 MB</strong></div></div>
    <div className="music-toolbar"><div><strong>Semua video latar</strong><span>{videos.length} file tersimpan</span></div><input aria-label="Cari video latar" placeholder="Cari nama video..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
    {message && <div className="music-message success">{message}</div>}
    {error && <div className="music-message error">{error}</div>}
    {loading ? <div className="music-empty">Memuat koleksi video...</div> :
      filtered.length === 0 ? <div className="music-empty"><div className="empty-note">▧</div><strong>{videos.length ? "Video tidak ditemukan" : "Koleksi video latar masih kosong"}</strong><p>{videos.length ? "Coba kata pencarian lain." : "Unggah video latar pertamamu untuk mulai membangun koleksi."}</p></div> :
      <div className="background-grid">{filtered.map((video,index)=><article className="background-card" key={video.id}>
        <div className="background-preview"><div className="background-index">{String(index+1).padStart(2,"0")}</div><span>VIDEO LATAR</span></div>
        <div className="background-details"><strong title={video.name}>{video.name}</strong><span>{formatSize(video.size_bytes || 0)} · {new Date(video.created_at).toLocaleDateString("id-ID")}</span>
          <div className="background-actions"><button className="preview-button" type="button" onClick={()=>togglePreview(video)}>{playing===video.id ? "Ⅱ Jeda" : "▶ Pratinjau"}</button>
            <button className="delete-button" type="button" disabled={deleting===video.id} onClick={()=>deleteVideo(video)}>{deleting===video.id ? "..." : "Hapus"}</button></div>
        </div>
      </article>)}</div>}
    <video id="gv-background-preview" controls playsInline className="background-player" onEnded={()=>setPlaying("")} />
    <div className="music-hint">Format video: MP4, WEBM, MOV, M4V · Maksimal 500 MB per file. File disimpan secara privat.</div>
  </section>;
}


function ThumbnailLibrary({ userId }) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState("");

  async function loadImages() {
    setLoading(true); setError("");
    const { data, error: queryError } = await supabase.from("gv_media_assets")
      .select("id,name,storage_path,mime_type,size_bytes,created_at")
      .eq("user_id", userId).eq("asset_type", "thumbnail").order("created_at", { ascending: false });
    if (queryError) {
      setError("Gagal memuat thumbnail: " + queryError.message);
      setImages([]);
    } else {
      const rows = await Promise.all((data || []).map(async image => {
        const { data: signed, error: signedError } = await supabase.storage.from("gv-thumbnails")
          .createSignedUrl(image.storage_path, 60 * 60);
        return { ...image, previewUrl: signedError ? "" : signed?.signedUrl || "" };
      }));
      setImages(rows);
    }
    setLoading(false);
  }
  useEffect(() => { loadImages(); }, [userId]);

  async function uploadFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setMessage(""); setError("");
    const allowed = files.filter(file => ["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name));
    if (allowed.length !== files.length) { setError("Pilih gambar JPG, JPEG, PNG, atau WEBP saja."); return; }
    const tooLarge = allowed.find(file => file.size > 10 * 1024 * 1024);
    if (tooLarge) { setError("Ukuran setiap thumbnail maksimal 10 MB: " + tooLarge.name); return; }
    setUploading(true);
    let success = 0, failed = 0;
    for (const file of allowed) {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "thumbnail";
      const path = userId + "/" + gender + "-" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-thumbnails").upload(path, file, {
        contentType: file.type || "image/jpeg", upsert: false
      });
      if (storageError) { failed++; setError("Gagal mengunggah " + file.name + ": " + storageError.message); continue; }
      const { error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "thumbnail", name: file.name, storage_path: path,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      });
      if (insertError) {
        await supabase.storage.from("gv-thumbnails").remove([path]);
        failed++; setError("File " + file.name + " gagal dicatat: " + insertError.message);
      } else success++;
    }
    if (success) setMessage(success + " thumbnail berhasil ditambahkan." + (failed ? " " + failed + " file gagal." : ""));
    setUploading(false);
    await loadImages();
  }

  async function deleteImage(image) {
    if (!window.confirm('Hapus thumbnail "' + image.name + '" dari koleksi?')) return;
    setDeleting(image.id); setError(""); setMessage("");
    const { error: storageError } = await supabase.storage.from("gv-thumbnails").remove([image.storage_path]);
    if (storageError) { setError("Gagal menghapus file: " + storageError.message); setDeleting(""); return; }
    const { error: rowError } = await supabase.from("gv_media_assets").delete().eq("id", image.id).eq("user_id", userId);
    if (rowError) setError("File terhapus dari penyimpanan, tetapi catatan gagal dihapus: " + rowError.message);
    else setMessage("Thumbnail berhasil dihapus.");
    setDeleting("");
    await loadImages();
  }

  const filtered = images.filter(image => image.name.toLowerCase().includes(search.toLowerCase()));
  const totalBytes = images.reduce((sum, image) => sum + (image.size_bytes || 0), 0);
  const formatSize = bytes => bytes < 1024*1024 ? (bytes/1024).toFixed(0)+" KB" : (bytes/1024/1024).toFixed(1)+" MB";
  return <section className="content music-content">
    <div className="music-heading"><div><div className="eyebrow">PERPUSTAKAAN ASET</div><h1>Koleksi <em>Thumbnail.</em></h1><p>Unggah dan kelola gambar thumbnail buatanmu sendiri.</p></div>
      <label className={uploading ? "upload-button disabled" : "upload-button"}>＋ {uploading ? "Mengunggah..." : "Unggah Thumbnail"}
        <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple disabled={uploading} onChange={uploadFiles} />
      </label>
    </div>
    <div className="music-stats"><div><span>JUMLAH THUMBNAIL</span><strong>{images.length}</strong></div><div><span>TOTAL UKURAN</span><strong>{formatSize(totalBytes)}</strong></div><div><span>BATAS PER FILE</span><strong>10 MB</strong></div></div>
    <div className="music-toolbar"><div><strong>Semua thumbnail</strong><span>{images.length} gambar tersimpan</span></div><input aria-label="Cari thumbnail" placeholder="Cari nama thumbnail..." value={search} onChange={e=>setSearch(e.target.value)} /></div>
    {message && <div className="music-message success">{message}</div>}
    {error && <div className="music-message error">{error}</div>}
    {loading ? <div className="music-empty">Memuat koleksi thumbnail...</div> :
      filtered.length === 0 ? <div className="music-empty"><div className="empty-note">▤</div><strong>{images.length ? "Thumbnail tidak ditemukan" : "Koleksi thumbnail masih kosong"}</strong><p>{images.length ? "Coba kata pencarian lain." : "Unggah thumbnail pertamamu untuk mulai membangun koleksi."}</p></div> :
      <div className="thumbnail-grid">{filtered.map((image,index)=><article className="thumbnail-card" key={image.id}>
        <div className="thumbnail-image">{image.previewUrl ? <img src={image.previewUrl} alt={image.name} loading="lazy" /> : <span>Pratinjau tidak tersedia</span>}<span className="thumbnail-index">{String(index+1).padStart(2,"0")}</span></div>
        <div className="thumbnail-details"><strong title={image.name}>{image.name}</strong><span>{formatSize(image.size_bytes || 0)} · {new Date(image.created_at).toLocaleDateString("id-ID")}</span>
          <button className="delete-button" type="button" disabled={deleting===image.id} onClick={()=>deleteImage(image)}>{deleting===image.id ? "Menghapus..." : "Hapus thumbnail"}</button></div>
      </article>)}</div>}
    <div className="music-hint">Format gambar: JPG, JPEG, PNG, WEBP · Maksimal 10 MB per file. Thumbnail diunggah manual dan disimpan secara privat.</div>
  </section>;
}


function VideoStudio({ userId, initialProject }) {
  const [title, setTitle] = useState("");
  const [referenceLyrics, setReferenceLyrics] = useState("");
  const [subtitleCorrections, setSubtitleCorrections] = useState("");
  const [typingSpeed, setTypingSpeed] = useState(55);
  const [textSize, setTextSize] = useState(72);
  const [textColor, setTextColor] = useState("cyan");
  const [textPosition, setTextPosition] = useState("center");
  const [ratio, setRatio] = useState("9:16");
  const [musicId, setMusicId] = useState("");
  const [backgroundId, setBackgroundId] = useState("");
  const [thumbnailId, setThumbnailId] = useState("");
  const [assets, setAssets] = useState({ music: [], background: [], thumbnail: [] });
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [previewUrls, setPreviewUrls] = useState({ music: "", background: "", thumbnail: "" });
  const [rendering, setRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderedUrl, setRenderedUrl] = useState("");
  const [uploadingAsset, setUploadingAsset] = useState("");

  async function loadStudio() {
    setLoading(true); setError("");
    const [assetResult, projectResult] = await Promise.all([
      supabase.from("gv_media_assets").select("id,name,asset_type,storage_path").eq("user_id", userId).in("asset_type", ["music","background","thumbnail"]).order("created_at", { ascending: false }),
      supabase.from("gv_video_projects").select("id,title,quote_text,category,aspect_ratio,status,music_asset_id,background_asset_id,thumbnail_asset_id,typing_speed_ms,text_size,text_color,text_position,project_settings,output_bucket,output_path,output_duration_seconds,render_error,created_at").eq("user_id", userId).order("updated_at", { ascending: false })
    ]);
    if (assetResult.error) setError("Gagal memuat aset: " + assetResult.error.message);
    else {
      const rows = assetResult.data || [];
      setAssets({
        music: rows.filter(row => row.asset_type === "music"),
        background: rows.filter(row => row.asset_type === "background"),
        thumbnail: rows.filter(row => row.asset_type === "thumbnail")
      });
    }
    if (projectResult.error) setError("Gagal memuat proyek: " + projectResult.error.message);
    else setProjects(projectResult.data || []);
    setLoading(false);
  }
  useEffect(() => { loadStudio(); }, [userId]);
  useEffect(() => { if (initialProject?.id) openProject(initialProject); }, [initialProject?.id]);

  useEffect(() => {
    let active = true;
    async function loadSelectedPreviews() {
      const selected = [
        ["music", musicId, assets.music, "gv-music"],
        ["background", backgroundId, assets.background, "gv-backgrounds"],
        ["thumbnail", thumbnailId, assets.thumbnail, "gv-thumbnails"]
      ];
      const next = { music: "", background: "", thumbnail: "" };
      await Promise.all(selected.map(async ([type, id, list, bucket]) => {
        const item = list.find(asset => asset.id === id);
        if (!item?.storage_path) return;
        const { data, error: urlError } = await supabase.storage.from(bucket).createSignedUrl(item.storage_path, 60 * 60);
        if (!urlError && data?.signedUrl) next[type] = data.signedUrl;
      }));
      if (active) setPreviewUrls(next);
    }
    loadSelectedPreviews();
    return () => { active = false; };
  }, [musicId, backgroundId, thumbnailId, assets]);

  function openProject(project) {
    setEditingId(project.id);
    setTitle(project.title || "");
    setReferenceLyrics("");
    const savedCorrections = project.project_settings?.subtitle_corrections || {};
    setSubtitleCorrections(Object.entries(savedCorrections).map(([wrong, right]) => `${wrong}=${right}`).join("\n"));
    setTypingSpeed(Number(project.typing_speed_ms || 55));
    setTextSize(Number(project.text_size || 72));
    setTextColor(project.text_color || "cyan");
    setTextPosition(project.text_position || "center");
    setRatio(project.aspect_ratio || "9:16");
    setMusicId(project.music_asset_id || "");
    setBackgroundId(project.background_asset_id || "");
    setThumbnailId(project.thumbnail_asset_id || "");
    setError(""); setMessage("Draft dibuka. Silakan ubah pengaturan lalu simpan perubahan.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetEditor() {
    setEditingId(""); setTitle(""); setReferenceLyrics(""); setSubtitleCorrections(""); setTypingSpeed(55); setTextSize(72); setTextColor("cyan"); setTextPosition("center"); setRatio("9:16");
    setMusicId(""); setBackgroundId(""); setThumbnailId("");
    setError(""); setMessage("Form siap untuk proyek baru.");
  }

  async function uploadProductionAsset(type, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const config = {
      music: { bucket: "gv-music", accept: file.type.startsWith("audio/") || /\\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name), max: 50 * 1024 * 1024, label: "musik", idSetter: setMusicId },
      background: { bucket: "gv-backgrounds", accept: file.type.startsWith("video/") || /\\.(mp4|webm|mov|m4v)$/i.test(file.name), max: 500 * 1024 * 1024, label: "video latar", idSetter: setBackgroundId },
      thumbnail: { bucket: "gv-thumbnails", accept: ["image/jpeg","image/png","image/webp"].includes(file.type) || /\\.(jpe?g|png|webp)$/i.test(file.name), max: 10 * 1024 * 1024, label: "thumbnail", idSetter: setThumbnailId }
    }[type];
    if (!config) { setError("Jenis aset tidak dikenal."); return; }
    if (!config.accept) { setError("Format file " + config.label + " tidak didukung."); return; }
    if (file.size > config.max) { setError("Ukuran file " + config.label + " melebihi batas."); return; }
    setError(""); setMessage(""); setUploadingAsset(type);
    let storagePath = "";
    try {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || type;
      storagePath = userId + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from(config.bucket).upload(storagePath, file, {
        contentType: file.type || undefined, upsert: false
      });
      if (storageError) throw new Error(storageError.message || "Penyimpanan menolak file.");
      const { data, error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: type, name: file.name, storage_path: storagePath,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      }).select("id,name,asset_type,storage_path").single();
      if (insertError) {
        await supabase.storage.from(config.bucket).remove([storagePath]);
        storagePath = "";
        throw new Error(insertError.message || "Gagal mencatat aset ke koleksi.");
      }
      setAssets(current => ({ ...current, [type]: [data, ...current[type]] }));
      config.idSetter(data.id);
      setMessage(file.name + " berhasil ditambahkan untuk produksi ini.");
    } catch (uploadError) {
      setError("Gagal mengunggah " + config.label + ": " + (uploadError?.message || "Silakan coba lagi."));
      if (storagePath) {
        await supabase.storage.from(config.bucket).remove([storagePath]).catch(() => {});
      }
    } finally {
      setUploadingAsset("");
    }
  }

  function parseSubtitleCorrections(raw) {
    const corrections = {};
    for (const line of String(raw || "").split(/\r?\n/)) {
      const separator = line.indexOf("=");
      if (separator < 1) continue;
      const wrong = line.slice(0, separator).trim().toLocaleLowerCase("id-ID");
      const right = line.slice(separator + 1).trim();
      if (wrong && right && !/\s/.test(wrong)) corrections[wrong] = right;
    }
    return corrections;
  }

  const category = classifyCategory(title);

  async function createProject(event) {
    event.preventDefault();
    if (editingId) { await renderVideo(); return; }
    setError(""); setMessage(""); setRenderedUrl(""); setRenderProgress(0);
    if (!title.trim()) { setError("Masukkan nama proyek terlebih dahulu."); return; }
    if (!musicId || !backgroundId) { setError("Unggah/pilih musik dan video latar terlebih dahulu."); return; }
    if (uploadingAsset) { setError("Tunggu unggahan aset selesai."); return; }
    setSaving(true);
    let createdProjectId = "";
    try {
      const values = {
        user_id: userId, title: title.trim(), quote_text: "", category, aspect_ratio: ratio,
        typing_speed_ms: typingSpeed, text_size: textSize, text_color: textColor, text_position: textPosition,
        music_asset_id: musicId, background_asset_id: backgroundId, thumbnail_asset_id: thumbnailId || null,
        project_settings: {
          editor_version: 1,
          canvas_ratio: ratio,
          subtitle_corrections: parseSubtitleCorrections(subtitleCorrections),
          ...(referenceLyrics.trim() ? { subtitle_reference_lyrics: referenceLyrics.trim() } : {})
        },
        status: "queued"
      };
      const { data: project, error: projectError } = await supabase.from("gv_video_projects")
        .insert(values)
        .select("id,title,quote_text,category,aspect_ratio,status,music_asset_id,background_asset_id,thumbnail_asset_id,typing_speed_ms,text_size,text_color,text_position,output_bucket,output_path,output_duration_seconds,render_error,created_at")
        .single();
      if (projectError) throw projectError;
      createdProjectId = project.id;
      setEditingId(project.id);
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs").insert({
        project_id: project.id, user_id: userId, status: "queued", progress: 0
      }).select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: project.id, job_id: job.id }
      });
      if (dispatchError) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: dispatchError.message }).eq("id", job.id);
        const clearedSettings = { ...values.project_settings };
        delete clearedSettings.subtitle_reference_lyrics;
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings }).eq("id", project.id).eq("user_id", userId);
        throw new Error(dispatchError.message);
      }
      setProjects(current => [project, ...current]);
      setRendering(true);
      setRenderProgress(1);
      setMessage("Proses pembuatan MP4 dimulai. Tunggu sampai video selesai.");
    } catch (createError) {
      if (createdProjectId && referenceLyrics.trim()) {
        const clearedSettings = {
          editor_version: 1,
          canvas_ratio: ratio,
          subtitle_corrections: parseSubtitleCorrections(subtitleCorrections)
        };
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings })
          .eq("id", createdProjectId).eq("user_id", userId);
      }
      setError(createError?.message || "Gagal memulai pembuatan video.");
    } finally {
      setSaving(false);
    }
  }

  async function renderVideo() {
    if (!editingId) { setError("Simpan draft terlebih dahulu."); return; }
    if (!musicId || !backgroundId) { setError("Pilih musik dan video latar terlebih dahulu."); return; }
    if (!previewUrls.music || !previewUrls.background) { setError("Tunggu sampai pratinjau musik dan video latar siap."); return; }
    setError(""); setMessage(""); setRenderedUrl(""); setRenderProgress(0);
    setSaving(true);
    let pendingProjectSettings = null;
    try {
      const nextProjectSettings = {
        ...(projects.find(project => project.id === editingId)?.project_settings || {}),
        editor_version: 1,
        canvas_ratio: ratio,
        subtitle_corrections: parseSubtitleCorrections(subtitleCorrections)
      };
      if (referenceLyrics.trim()) nextProjectSettings.subtitle_reference_lyrics = referenceLyrics.trim();
      else delete nextProjectSettings.subtitle_reference_lyrics;
      pendingProjectSettings = nextProjectSettings;
      const { error: projectError } = await supabase.from("gv_video_projects").update({
        title: title.trim(), quote_text: "", category, aspect_ratio: ratio,
        typing_speed_ms: typingSpeed, text_size: textSize, text_color: textColor, text_position: textPosition,
        music_asset_id: musicId, background_asset_id: backgroundId, thumbnail_asset_id: thumbnailId || null,
        project_settings: nextProjectSettings,
        status: "queued", output_path: null, render_error: null, updated_at: new Date().toISOString()
      }).eq("id", editingId).eq("user_id", userId);
      if (projectError) throw projectError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs").insert({
        project_id: editingId, user_id: userId, status: "queued", progress: 0
      }).select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: editingId, job_id: job.id }
      });
      if (dispatchError) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: dispatchError.message }).eq("id", job.id);
        const clearedSettings = { ...nextProjectSettings };
        delete clearedSettings.subtitle_reference_lyrics;
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings }).eq("id", editingId).eq("user_id", userId);
        throw new Error(dispatchError.message);
      }
      setRendering(true);
      setRenderProgress(1);
      setProjects(current => current.map(project => project.id === editingId ? {
        ...project, title: title.trim(), quote_text: "", category, aspect_ratio: ratio, status: "queued"
      } : project));
      setMessage("Proses pembuatan MP4 dimulai. Kamu bisa menunggu di halaman ini.");
    } catch (renderError) {
      if (pendingProjectSettings?.subtitle_reference_lyrics) {
        const clearedSettings = { ...pendingProjectSettings };
        delete clearedSettings.subtitle_reference_lyrics;
        await supabase.from("gv_video_projects").update({ project_settings: clearedSettings })
          .eq("id", editingId).eq("user_id", userId);
      }
      setError(renderError?.message || "Gagal memulai proses render.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!rendering || !editingId) return undefined;
    let active = true;
    const poll = async () => {
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .select("status,progress,error_message")
        .eq("project_id", editingId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (jobError) { setError("Gagal memeriksa proses render: " + jobError.message); return; }
      if (job) setRenderProgress(Number(job.progress || 0));
      if (job?.status === "failed") {
        setRendering(false);
        setError(job.error_message || "Render gagal. Silakan coba lagi.");
        await loadStudio();
        return;
      }
      if (job?.status === "completed") {
        const { data: project, error: projectError } = await supabase.from("gv_video_projects")
          .select("output_bucket,output_path,output_duration_seconds,status")
          .eq("id", editingId).eq("user_id", userId).single();
        if (!active) return;
        if (projectError) { setRendering(false); setError(projectError.message); return; }
        if (project.output_bucket && project.output_path) {
          const { data: signed, error: signedError } = await supabase.storage.from(project.output_bucket)
            .createSignedUrl(project.output_path, 60 * 60);
          if (!active) return;
          if (signedError) setError("MP4 selesai, tetapi tautan pemutaran gagal dibuat: " + signedError.message);
          else setRenderedUrl(signed.signedUrl);
        }
        setRendering(false);
        setRenderProgress(100);
        setMessage("Selesai! Video MP4 sudah jadi dan tersimpan.");
        setReferenceLyrics("");
        await loadStudio();
      }
    };
    poll();
    const timer = window.setInterval(poll, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [rendering, editingId, userId]);

  const assetName = (list,id) => list.find(item => item.id === id)?.name || "Belum dipilih";
  return <section className="content music-content studio-content">
    <div className="music-heading"><div><div className="eyebrow">RUANG PRODUKSI</div><h1>Studio <em>Video.</em></h1><p>Atur video, unggah aset, lalu langsung buat MP4.</p></div></div>
    <div className="studio-layout">
      <form className="studio-form" onSubmit={createProject}>
        <div className="studio-section-title"><span>01 / PENGATURAN VIDEO</span><strong>Siapkan video baru</strong></div>
        <div className="studio-category-hint">Playlist ditentukan otomatis: <strong>{category}</strong></div>
        <label className="studio-label">Nama proyek<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Contoh: Semangat menjalani hari" maxLength={120} required /></label>
        <label className="studio-label">Lirik Lagu (opsional)
          <textarea value={referenceLyrics} onChange={e=>setReferenceLyrics(e.target.value)} placeholder="Tempelkan lirik lagu di sini untuk membantu koreksi subtitle..." rows={7} maxLength={20000} />
          <small>Lirik hanya dipakai sementara sebagai referensi koreksi dan pelengkapan subtitle. Setelah render selesai, lirik dihapus. Kata tambahan dan pengulangan penyanyi tetap mengikuti audio. Subtitle maksimal dua baris; kalimat pendek tetap satu baris.</small>
        </label>
        <label className="studio-label">Koreksi ejaan subtitle lagu (opsional)<textarea value={subtitleCorrections} onChange={e=>setSubtitleCorrections(e.target.value)} placeholder={"Salah=Benar\ncontoh: bahagya=bahagia"} rows={4} /><small>Satu koreksi per baris dengan format kata salah=kata benar. Koreksi diterapkan pada kata hasil deteksi Whisper tanpa mengubah waktu karaoke. Gunakan hanya kata yang memang terdengar di lagu.</small></label>
        <div className="studio-section-title"><span>02 / FORMAT VIDEO</span><strong>Pilih rasio layar</strong></div>
        <div className="ratio-options">
          <button type="button" className={ratio==="9:16" ? "ratio-option selected" : "ratio-option"} onClick={()=>setRatio("9:16")}><span className="ratio-shape vertical-shape" /><strong>9:16</strong><small>Vertikal · Shorts</small></button>
          <button type="button" className={ratio==="16:9" ? "ratio-option selected" : "ratio-option"} onClick={()=>setRatio("16:9")}><span className="ratio-shape horizontal-shape" /><strong>16:9</strong><small>Horizontal · Maks. 60 menit</small></button>
        </div>
        <div className="studio-section-title"><span>03 / TAMPILAN TEKS</span><strong>Atur gaya kata-kata</strong></div>
        <label className="studio-label">Kecepatan efek ketik: {typingSpeed} ms per huruf<input type="range" min="25" max="100" step="5" value={typingSpeed} onChange={e=>setTypingSpeed(Number(e.target.value))}/></label>
        <label className="studio-label">Ukuran teks: {textSize}px<input type="range" min="42" max="96" step="2" value={textSize} onChange={e=>setTextSize(Number(e.target.value))}/></label>
        <div className="style-control-grid">
          <label>Warna teks<select value={textColor} onChange={e=>setTextColor(e.target.value)}><option value="cyan">Biru toska</option><option value="white">Putih</option><option value="gold">Emas</option></select></label>
          <label>Posisi teks<select value={textPosition} onChange={e=>setTextPosition(e.target.value)}><option value="upper">Atas</option><option value="center">Tengah</option><option value="lower">Bawah</option></select></label>
        </div>
        <div className="studio-section-title"><span>04 / TAMBAHKAN ASET</span><strong>Unggah saat akan produksi</strong></div>
        <label className="studio-label">Musik latar<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" disabled={!!uploadingAsset} onChange={e=>uploadProductionAsset("music",e)} /><small>{assetName(assets.music,musicId)} · Maks. 50 MB · MP3/WAV/M4A/AAC/OGG/FLAC</small></label>
        <label className="studio-label">Video latar<input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" disabled={!!uploadingAsset} onChange={e=>uploadProductionAsset("background",e)} /><small>{assetName(assets.background,backgroundId)} · Maks. 500 MB · MP4/WEBM/MOV/M4V</small></label>
        <label className="studio-label">Thumbnail manual<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" disabled={!!uploadingAsset} onChange={e=>uploadProductionAsset("thumbnail",e)} /><small>{assetName(assets.thumbnail,thumbnailId)} · Maks. 10 MB · JPG/PNG/WEBP</small></label>
        {uploadingAsset && <div className="music-message success">Mengunggah {uploadingAsset}...</div>}
        {error && <div className="music-message error">{error}</div>}
        {message && <div className="music-message success">{message}</div>}
        <button className="studio-render-button" type="submit" disabled={saving || rendering || !!uploadingAsset}>▶ BUAT VIDEO MP4</button>
        <div className="studio-render-panel">
          {rendering && <><div className="studio-render-track" role="progressbar" aria-label="Progres pembuatan video" aria-valuemin="0" aria-valuemax="100" aria-valuenow={renderProgress}><span className={renderProgress <= 1 ? "is-indeterminate" : ""} style={renderProgress > 1 ? {width:renderProgress+"%"} : undefined} /></div><small>{renderProgress <= 1 ? "Menyiapkan mesin render..." : renderProgress < 15 ? "Menyiapkan bahan video..." : renderProgress < 90 ? "Merender video..." : "Menyimpan hasil MP4..."}</small></>}
          {renderedUrl && <div className="studio-render-result"><strong>Video MP4 selesai</strong><video src={renderedUrl} controls playsInline /><button className="studio-render-button" type="button" onClick={() => downloadMp4Direct(renderedUrl, projects.find(project => project.id === editingId)?.output_path?.split("/").pop() || (title || "video-getaran").toLowerCase().replace(/[^a-z0-9]+/g,"-")+".mp4").catch(error => window.alert(error.message))}>Unduh MP4</button></div>}
          <small>{ratio === "16:9" ? "Durasi mengikuti musik, maksimal 60 menit." : "Durasi mengikuti musik (40–60 detik)."} Video latar pendek diulang otomatis hingga musik selesai. Hasil akhir MP4 Full HD.</small>
        </div>
        <p className="studio-footnote">Video akan langsung diproses dan otomatis tersimpan di menu Hasil Video setelah selesai.</p>
      </form>
      <aside className="studio-summary">
        <div className="studio-section-title"><span>PRATINJAU PENGATURAN</span><strong>Ringkasan proyek</strong></div>
        <div className="studio-canvas-wrap"><div className={ratio==="9:16" ? "studio-canvas canvas-vertical" : "studio-canvas canvas-horizontal"}><span>{ratio}</span><strong>{title.trim() || "Judul proyek"}</strong><small>PRATINJAU KONSEP</small></div></div>
        <div className="studio-live-previews">
          {backgroundId && <div className="studio-live-preview"><span>PRATINJAU VIDEO LATAR</span>{previewUrls.background ? <video src={previewUrls.background} controls playsInline crossOrigin="anonymous" /> : <small>Memuat pratinjau video...</small>}</div>}
          {musicId && <div className="studio-live-preview"><span>PRATINJAU MUSIK</span>{previewUrls.music ? <audio src={previewUrls.music} controls crossOrigin="anonymous" /> : <small>Memuat pratinjau musik...</small>}</div>}
          {thumbnailId && <div className="studio-live-preview"><span>THUMBNAIL TERPILIH</span>{previewUrls.thumbnail ? <img src={previewUrls.thumbnail} alt="Thumbnail terpilih" /> : <small>Memuat thumbnail...</small>}</div>}
          {!musicId && !backgroundId && !thumbnailId && <div className="studio-preview-empty">Pilih musik, video latar, atau thumbnail untuk melihat pratinjau aset di sini.</div>}
        </div>
        <div className="studio-asset-summary"><div><span>♫ Musik</span><strong>{assetName(assets.music,musicId)}</strong></div><div><span>▧ Video latar</span><strong>{assetName(assets.background,backgroundId)}</strong></div><div><span>▤ Thumbnail</span><strong>{assetName(assets.thumbnail,thumbnailId)}</strong></div></div>
      </aside>
    </div>

  </section>;
}



function KataBijakStudio({ userId }) {
  const [title, setTitle] = useState("");
  const [quote, setQuote] = useState("");
  const [ratio, setRatio] = useState("9:16");
  const [narrationVoice, setNarrationVoice] = useState("id-ID-GadisNeural");
  const [voiceSample, setVoiceSample] = useState(null);
  const [voiceSampleMale, setVoiceSampleMale] = useState(null);
  const [voiceSampleLoading, setVoiceSampleLoading] = useState(true);
  const [voiceSampleUploading, setVoiceSampleUploading] = useState(false);
  const [backgroundId, setBackgroundId] = useState("");
  const [musicId, setMusicId] = useState("");
  const [assets, setAssets] = useState({ background: [], music: [] });
  const [backgroundUrl, setBackgroundUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [projectId, setProjectId] = useState("");
  const [renderedUrl, setRenderedUrl] = useState("");
  const [renderedName, setRenderedName] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadAssets() {
    setLoading(true);
    const { data, error: loadError } = await supabase.from("gv_media_assets")
      .select("id,name,asset_type,storage_path").eq("user_id", userId)
      .in("asset_type", ["background", "music"]).order("created_at", { ascending: false });
    if (loadError) setError("Gagal memuat aset: " + loadError.message);
    else {
      const rows = data || [];
      setAssets({ background: rows.filter(x => x.asset_type === "background"), music: rows.filter(x => x.asset_type === "music") });
    }
    setLoading(false);
  }
  useEffect(() => { loadAssets(); }, [userId]);

  async function loadVoiceSample() {
    setVoiceSampleLoading(true);
    try {
      const { data, error: listError } = await supabase.storage.from("gv-voice-samples")
        .list(userId, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
      if (listError) throw listError;
      const files = (data || []).filter(item => item?.name && !item.name.endsWith("/")
        && /\.(mp3|wav)$/i.test(item.name));
      files.sort((a, b) => new Date(b.created_at || b.updated_at || 0).getTime()
        - new Date(a.created_at || a.updated_at || 0).getTime());
      const isMaleSample = name => /^male-/i.test(name) || /-pa2\.(mp3|wav)$/i.test(name);
      const maleFile = files.find(item => isMaleSample(item.name));
      const femaleFile = files.find(item => !isMaleSample(item.name));
      async function resolveSample(item) {
        if (!item) return null;
        const path = item.name.includes("/") ? item.name : userId + "/" + item.name;
        const { data: signed, error: signedError } = await supabase.storage.from("gv-voice-samples").createSignedUrl(path, 3600);
        if (signedError) throw signedError;
        return { name: item.name.split("/").pop(), path, signedUrl: signed.signedUrl };
      }
      const [femaleSample, maleSample] = await Promise.all([resolveSample(femaleFile), resolveSample(maleFile)]);
      setVoiceSample(femaleSample);
      setVoiceSampleMale(maleSample);
      setError("");
    } catch (loadError) {
      setVoiceSample(null);
      setVoiceSampleMale(null);
      setError("Sampel tersimpan, tetapi gagal ditampilkan: " + (loadError?.message || "Coba muat ulang."));
    } finally {
      setVoiceSampleLoading(false);
    }
  }
  useEffect(() => { loadVoiceSample(); }, [userId]);

  async function uploadVoiceSample(event, gender = "female") {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!(file.type === "audio/mpeg" || file.type === "audio/mp3" || file.type === "audio/wav" || /\.(mp3|wav)$/i.test(file.name))) {
      setError("Sampel suara harus berupa MP3 atau WAV.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Ukuran sampel suara maksimal 10 MB.");
      return;
    }
    setError(""); setMessage(""); setVoiceSampleUploading(true);
    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "voice-sample.mp3";
    const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
    const { error: uploadError } = await supabase.storage.from("gv-voice-samples").upload(path, file, {
      contentType: file.type || (file.name.toLowerCase().endsWith(".wav") ? "audio/wav" : "audio/mpeg"),
      upsert: false
    });
    if (uploadError) {
      setError("Gagal menyimpan sampel suara: " + uploadError.message);
    } else {
      setMessage("Sampel suara berhasil disimpan secara privat.");
      await loadVoiceSample();
    }
    setVoiceSampleUploading(false);
  }

  useEffect(() => {
    let active = true;
    async function loadPreview() {
      const item = assets.background.find(x => x.id === backgroundId);
      if (!item?.storage_path) { setBackgroundUrl(""); return; }
      const { data, error: urlError } = await supabase.storage.from("gv-backgrounds").createSignedUrl(item.storage_path, 3600);
      if (active) setBackgroundUrl(urlError ? "" : data?.signedUrl || "");
    }
    loadPreview();
    return () => { active = false; };
  }, [backgroundId, assets.background]);

  async function uploadBackground(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!(file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name))) {
      setError("Pilih video MP4, WEBM, MOV, atau M4V."); return;
    }
    if (file.size > 500 * 1024 * 1024) { setError("Ukuran video latar maksimal 500 MB."); return; }
    setError(""); setMessage(""); setUploading(true);
    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "video";
    const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
    const { error: storageError } = await supabase.storage.from("gv-backgrounds").upload(path, file, { contentType: file.type || "video/mp4", upsert: false });
    if (storageError) { setError("Gagal mengunggah video latar: " + storageError.message); setUploading(false); return; }
    const { data, error: insertError } = await supabase.from("gv_media_assets").insert({
      user_id: userId, asset_type: "background", name: file.name, storage_path: path,
      mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
    }).select("id,name,asset_type,storage_path").single();
    if (insertError) {
      await supabase.storage.from("gv-backgrounds").remove([path]);
      setError("Video gagal dicatat: " + insertError.message);
    } else {
      setAssets(current => ({ ...current, background: [data, ...current.background] }));
      setBackgroundId(data.id);
      setMessage("Video latar berhasil diunggah.");
    }
    setUploading(false);
  }

  async function createKataBijak(event) {
    event.preventDefault();
    setError(""); setMessage(""); setRenderedUrl(""); setProgress(0);
    if (!quote.trim()) { setError("Masukkan isi kata bijak yang akan dibacakan."); return; }
    if (narrationVoice === "laras-female-cloned" && !voiceSample?.path) { setError("Sampel kloning perempuan belum tersedia."); return; }
    if (narrationVoice === "laras-male-cloned" && !voiceSampleMale?.path) { setError("Sampel kloning laki-laki belum tersedia. Simpan sampel laki-laki terlebih dahulu."); return; }
    setSaving(true);
    try {
      const projectTitle = title.trim() || quote.trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 160);
      const category = classifyCategory(projectTitle + " " + quote);
      const values = {
        user_id: userId, title: projectTitle, quote_text: quote.trim(), category,
        aspect_ratio: ratio, typing_speed_ms: 55, text_size: 64, text_color: "gold",
        text_position: "lower", music_asset_id: musicId || null, background_asset_id: backgroundId || null,
        thumbnail_asset_id: null,
        project_settings: {
          editor_version: 1, canvas_ratio: ratio, workflow_type: "kata_bijak",
          narration_voice: narrationVoice, narration_style: "calm_authoritative",
          karaoke_mode: "word"
        },
        status: "queued"
      };
      const { data: project, error: projectError } = await supabase.from("gv_video_projects")
        .insert(values).select("id,title,quote_text,category,aspect_ratio,status").single();
      if (projectError) throw projectError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .insert({ project_id: project.id, user_id: userId, status: "queued", progress: 0 }).select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: project.id, job_id: job.id }
      });
      if (dispatchError) throw dispatchError;
      setProjectId(project.id);
      setRendering(true);
      setProgress(1);
      setMessage("Narasi sedang dibuat dan video mulai dirender. Suara pilihan akan membacakan judul lalu isi kata bijak.");
    } catch (createError) {
      setError(createError?.message || "Gagal memulai pembuatan video.");
    } finally { setSaving(false); }
  }

  useEffect(() => {
    if (!rendering || !projectId) return undefined;
    let active = true;
    const poll = async () => {
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .select("status,progress,error_message").eq("project_id", projectId)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (jobError) { setError("Gagal memeriksa render: " + jobError.message); return; }
      if (job) setProgress(Number(job.progress || 0));
      if (job?.status === "failed") {
        setRendering(false); setError(job.error_message || "Pembuatan video gagal."); return;
      }
      if (job?.status === "completed") {
        const { data: project, error: projectError } = await supabase.from("gv_video_projects")
          .select("output_bucket,output_path").eq("id", projectId).eq("user_id", userId).single();
        if (!active) return;
        if (projectError) { setRendering(false); setError(projectError.message); return; }
        const { data: signed, error: signedError } = await supabase.storage.from(project.output_bucket || "gv-rendered-videos")
          .createSignedUrl(project.output_path, 3600);
        if (!active) return;
        if (signedError) setError("MP4 selesai, tetapi tautan gagal dibuat: " + signedError.message);
        else {
          setRenderedUrl(signed.signedUrl);
          setRenderedName(project.output_path?.split("/").pop() || "kata-bijak.mp4");
        }
        setRendering(false); setProgress(100);
        setMessage("Selesai! Video Kata Bijak sudah tersimpan di Hasil Kata Bijak.");
      }
    };
    poll();
    const timer = window.setInterval(poll, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [rendering, projectId, userId]);

  const category = classifyCategory(title + " " + quote);
  return <section className="content music-content studio-content kata-bijak-content">
    <div className="music-heading"><div><div className="eyebrow">RUANG PRODUKSI NARASI</div><h1>Kata <em>Bijak.</em></h1>
      <p>Ubah tulisan menjadi narasi suara pilihanmu dengan teks karaoke per kata.</p></div></div>
    <div className="studio-layout">
      <form className="studio-form" onSubmit={createKataBijak}>
        <div className="studio-section-title"><span>01 / TULISAN</span><strong>Siapkan kata bijak</strong></div>
        <label className="studio-label">Judul<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="Opsional — kosongkan untuk judul otomatis" /></label>
        <label className="studio-label">Isi kata bijak<textarea value={quote} onChange={e=>setQuote(e.target.value)} rows={6} maxLength={10000} placeholder="Tuliskan kalimat yang akan dibacakan..." required /></label>
        <div className="studio-category-hint">Playlist otomatis: <strong>{category}</strong></div>
        <div className="studio-section-title"><span>02 / FORMAT VIDEO</span><strong>Pilih rasio layar</strong></div>
        <div className="ratio-options">
          <button type="button" className={ratio==="9:16" ? "ratio-option selected" : "ratio-option"} onClick={()=>setRatio("9:16")}><span className="ratio-shape vertical-shape" /><strong>9:16</strong><small>Vertikal · Shorts</small></button>
          <button type="button" className={ratio==="16:9" ? "ratio-option selected" : "ratio-option"} onClick={()=>setRatio("16:9")}><span className="ratio-shape horizontal-shape" /><strong>16:9</strong><small>Horizontal · Maks. 60 menit</small></button>
        </div>
        <p className="studio-footnote kata-duration-note">Durasi mengikuti panjang suara narasi. Format 9:16 maksimal 60 detik; format 16:9 maksimal 3 menit.</p>
        <div className="studio-section-title"><span>03 / SUARA NARASI</span><strong>Suara narasi</strong></div>
        <div className="studio-label">
          <span>Sampel kloning perempuan</span>
          <label className={voiceSampleUploading ? "upload-button disabled kata-upload-button" : "upload-button kata-upload-button"}>
            ＋ {voiceSampleUploading ? "Menyimpan sampel..." : "Upload Sampel Perempuan"}
            <input type="file" accept="audio/mpeg,audio/wav,.mp3,.wav" disabled={voiceSampleUploading} onChange={event=>uploadVoiceSample(event, "female")} />
          </label>
          <small>{voiceSampleLoading ? "Memeriksa sampel..." : voiceSample ? "Tersimpan privat: " + voiceSample.name : "Sampel perempuan lama belum ditemukan."}</small>
          {voiceSample?.signedUrl && <audio className="audio-preview" src={voiceSample.signedUrl} controls preload="metadata" />}
          <span>Sampel kloning laki-laki</span>
          <label className={voiceSampleUploading ? "upload-button disabled kata-upload-button" : "upload-button kata-upload-button"}>
            ＋ {voiceSampleUploading ? "Menyimpan sampel..." : "Upload Sampel Laki-laki"}
            <input type="file" accept="audio/mpeg,audio/wav,.mp3,.wav" disabled={voiceSampleUploading} onChange={event=>uploadVoiceSample(event, "male")} />
          </label>
          <small>{voiceSampleLoading ? "Memeriksa sampel..." : voiceSampleMale ? "Tersimpan privat: " + voiceSampleMale.name : "Sampel laki-laki belum tersedia."}</small>
          {voiceSampleMale?.signedUrl && <audio className="audio-preview" src={voiceSampleMale.signedUrl} controls preload="metadata" />}
          <button type="button" className="preview-button" onClick={loadVoiceSample} disabled={voiceSampleLoading}>{voiceSampleLoading ? "Memeriksa..." : "↻ Periksa Sampel Tersimpan"}</button>
        </div>
        <label className="studio-label">Karakter suara
          <select value={narrationVoice} onChange={e=>setNarrationVoice(e.target.value)}>
            <option value="id-ID-GadisNeural">Perempuan — tenang dan lembut</option>
            <option value="id-ID-ArdiNeural">Laki-laki — tenang dan tegas</option>
            <option value="laras-female-cloned" disabled={!voiceSample}>Kloning suara perempuan{voiceSample ? "" : " — sampel belum tersedia"}</option>
            <option value="laras-male-cloned" disabled={!voiceSampleMale}>Kloning suara laki-laki{voiceSampleMale ? "" : " — sampel belum tersedia"}</option>
          </select>
          <small>{narrationVoice === "laras-female-cloned" ? "Menggunakan sampel kloning perempuan." : narrationVoice === "laras-male-cloned" ? "Menggunakan sampel kloning laki-laki." : "Suara bawaan tersedia tanpa sampel kloning."}</small>
        </label>
        <div className="studio-section-title"><span>04 / VIDEO LATAR (OPSIONAL)</span><strong>Video atau background polos</strong></div>
        <label className="studio-label">Pilih video latar
          <select value={backgroundId} onChange={e=>setBackgroundId(e.target.value)}>
            <option value="">Tanpa video latar — polos hitam</option>{assets.background.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <small>{assets.background.length} video tersedia. Jika tidak memilih video, sistem memakai background hitam polos. Klip video latar berdurasi 7–15 detik akan diulang sampai narasi selesai.</small>
        </label>
        <label className="upload-button kata-upload-button">＋ {uploading ? "Mengunggah..." : "Upload Video Latar"}
          <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" disabled={uploading} onChange={uploadBackground} />
        </label>
        <div className="studio-section-title"><span>05 / MUSIK LATAR (OPSIONAL)</span><strong>Tambahkan musik pelan</strong></div>
        <label className="studio-label">Musik latar
          <select value={musicId} onChange={e=>setMusicId(e.target.value)}>
            <option value="">Tanpa musik latar</option>{assets.music.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <small>Jika dipilih, musik akan diputar lebih pelan di bawah suara narasi.</small>
        </label>
        {error && <div className="music-message error">{error}</div>}
        {message && <div className="music-message success">{message}</div>}
        <button className="studio-render-button" type="submit" disabled={saving || rendering || uploading}>
          {saving ? "Menyiapkan..." : rendering ? "Sedang membuat video..." : "▶ BUAT VIDEO KATA BIJAK"}
        </button>
        <div className="studio-render-panel">
          {rendering && <><div className="studio-render-track" role="progressbar" aria-label="Progres pembuatan video" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}><span className={progress <= 1 ? "is-indeterminate" : ""} style={progress > 1 ? {width:progress+"%"} : undefined} /></div><small>{progress < 15 ? "Membuat suara narasi..." : progress < 90 ? "Merender video dan menyinkronkan karaoke..." : "Menyimpan hasil MP4..."}</small></>}
          {renderedUrl && <div className="studio-render-result"><strong>Video Kata Bijak selesai</strong><video src={renderedUrl} controls playsInline /><button className="studio-render-button" type="button" onClick={()=>downloadMp4Direct(renderedUrl,renderedName).catch(err=>window.alert(err.message))}>Unduh MP4</button></div>}
          <small>Suara Indonesia · Judul dibacakan lebih dahulu · Kata aktif berwarna kuning. Durasi mengikuti suara narasi.</small>
        </div>
        <p className="studio-footnote">Video hasil otomatis masuk ke menu Hasil Kata Bijak. Playlist tetap sama dengan sistem klasifikasi otomatis.</p>
      </form>
      <aside className="studio-summary">
        <div className="studio-section-title"><span>PRATINJAU KONSEP</span><strong>Ringkasan produksi</strong></div>
        <div className="studio-canvas-wrap"><div className={ratio==="9:16" ? "studio-canvas canvas-vertical" : "studio-canvas canvas-horizontal"}>          <span>{ratio} · KATA BIJAK</span><strong>{title.trim() || "Judul dibuat otomatis"}</strong>
          <p><span className="karaoke-preview-word">Inilah</span> kenyataan yang sering kita lupakan.</p><small>{narrationVoice === "laras-cloned" ? "SUARA KLONING SAYA" : narrationVoice === "id-ID-GadisNeural" ? "SUARA PEREMPUAN" : "SUARA LAKI-LAKI"} · KARAOKE PER KATA</small>        </div></div>
        {backgroundUrl && <div className="studio-live-preview"><span>PRATINJAU VIDEO LATAR</span><video src={backgroundUrl} controls playsInline /></div>}
        <div className="studio-asset-summary">
          <div><span>♫ Musik latar</span><strong>{assets.music.find(x=>x.id===musicId)?.name || "Tanpa musik"}</strong></div>
          <div><span>▧ Video latar</span><strong>{assets.background.find(x=>x.id===backgroundId)?.name || "Belum dipilih"}</strong></div>
          <div><span>◉ Narasi</span><strong>{narrationVoice === "laras-cloned" ? "Suara Kloning Saya · Laras" : narrationVoice === "id-ID-GadisNeural" ? "Perempuan · Gadis Neural" : "Laki-laki · Ardi Neural"}</strong></div>
          <div><span>▤ Playlist</span><strong>{category}</strong></div>
        </div>
      </aside>
    </div>
  </section>;
}



function parseBerkasCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const source = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.length === 0) quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  if (rows.length < 2) throw new Error("CSV belum berisi baris data.");
  const headers = rows[0].map(value => value.trim().toLocaleLowerCase("id-ID").replace(/\s+/g, " "));
  const titleIndex = headers.findIndex(value => ["judul", "title"].includes(value));
  const quoteIndex = headers.findIndex(value => ["kata bijak", "kata_bijak", "quote", "quote_text"].includes(value));
  if (quoteIndex < 0) throw new Error('Kolom "Kata Bijak" tidak ditemukan. Gunakan header Judul,Kata Bijak.');
  return rows.slice(1).map((values, index) => ({
    line: index + 2,
    title: titleIndex < 0 ? "" : (values[titleIndex] || "").trim().slice(0, 160),
    quote: (values[quoteIndex] || "").trim().slice(0, 5000)
  }));
}
function KataBijakBerkas({ userId }) {
  const playlists = PLAYLISTS;
  const [activePlaylist, setActivePlaylist] = useState(PLAYLISTS[0]);
  const [assets, setAssets] = useState({ background: [], music: [] });
  const [drafts, setDrafts] = useState([]);
  const [title, setTitle] = useState("");
  const [quote, setQuote] = useState("");
  const [ratio, setRatio] = useState("9:16");
  const [narrationVoice, setNarrationVoice] = useState("id-ID-GadisNeural");
  const [voiceAvailability, setVoiceAvailability] = useState({ female: false, male: false });
  const [musicFile, setMusicFile] = useState(null);
  const [backgroundFile, setBackgroundFile] = useState(null);
  const [editingId, setEditingId] = useState("");
  const [openRowMenu, setOpenRowMenu] = useState("");
  const [backgroundId, setBackgroundId] = useState("");
  const [musicId, setMusicId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeRenderId, setActiveRenderId] = useState("");
  const activeRenderLock = useRef(false);
  const [renderStates, setRenderStates] = useState({});
  const [uploadingRowAsset, setUploadingRowAsset] = useState("");
  const [voiceReady, setVoiceReady] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [importRows, setImportRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importFileName, setImportFileName] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");
    const [assetResult, draftResult, voiceResult] = await Promise.all([
      supabase.from("gv_media_assets")
        .select("id,name,asset_type,storage_path")
        .eq("user_id", userId)
        .in("asset_type", ["background", "music"])
        .order("created_at", { ascending: false }),
      supabase.from("gv_video_projects")
        .select("id,title,quote_text,category,background_asset_id,music_asset_id,created_at,project_settings")
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
      supabase.storage.from("gv-voice-samples").list(userId, {
        limit: 100,
        sortBy: { column: "created_at", order: "desc" }
      })
    ]);
    if (assetResult.error) setError("Gagal memuat koleksi aset: " + assetResult.error.message);
    else {
      const rows = assetResult.data || [];
      setAssets({
        background: rows.filter(item => item.asset_type === "background"),
        music: rows.filter(item => item.asset_type === "music")
      });
    }
    if (draftResult.error) setError("Gagal memuat daftar berkas: " + draftResult.error.message);
    else {
      const loadedDrafts = (draftResult.data || []).filter(project => {
        let settings = project.project_settings || {};
        if (typeof settings === "string") { try { settings = JSON.parse(settings); } catch { settings = {}; } }
        return settings.workflow_type === "kata_bijak" && settings.is_draft !== false;
      });
      setDrafts(loadedDrafts);
      const playlistOrder = PLAYLISTS;
      if (loadedDrafts.length && !loadedDrafts.some(project => project.category === activePlaylist)) {
        const firstPopulated = playlistOrder.find(name => loadedDrafts.some(project => project.category === name));
        if (firstPopulated) setActivePlaylist(firstPopulated);
      }
    }
    if (voiceResult.error) setError("Gagal memeriksa sampel suara narasi: " + voiceResult.error.message);
    else {
      const samples = (voiceResult.data || []).filter(item => item?.name && /\.(mp3|wav)$/i.test(item.name));
      const male = samples.some(item => /(^male-|\-pa2\.(mp3|wav)$)/i.test(item.name));
      const female = samples.some(item => !/(^male-|\-pa2\.(mp3|wav)$)/i.test(item.name));
      setVoiceAvailability({ female, male });
      setVoiceReady(samples.length > 0);
    }
    setLoading(false);
  }

  useEffect(() => { loadData(); }, [userId]);

  async function addDraft(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!quote.trim()) { setError("Kata Bijak wajib diisi."); return; }
    setSaving(true);
    try {
      const category = activePlaylist;
      let selectedBackgroundId = backgroundId || null;
      if (backgroundFile) {
        if (!(backgroundFile.type.startsWith("video/") || /\\.(mp4|webm|mov|m4v)$/i.test(backgroundFile.name))) throw new Error("Pilih video MP4, WEBM, MOV, atau M4V.");
        if (backgroundFile.size > 500 * 1024 * 1024) throw new Error("Ukuran video latar maksimal 500 MB.");
        const safeName = backgroundFile.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "video";
        const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
        const { error: uploadError } = await supabase.storage.from("gv-backgrounds").upload(path, backgroundFile, { contentType: backgroundFile.type || "video/mp4", upsert: false });
        if (uploadError) throw uploadError;
        const { data: asset, error: assetError } = await supabase.from("gv_media_assets").insert({ user_id:userId, asset_type:"background", name:backgroundFile.name, storage_path:path, mime_type:backgroundFile.type || null, size_bytes:backgroundFile.size, metadata:{original_name:backgroundFile.name} }).select("id,name,asset_type,storage_path").single();
        if (assetError) { await supabase.storage.from("gv-backgrounds").remove([path]); throw assetError; }
        selectedBackgroundId = asset.id;
        setAssets(current => ({ ...current, background: [asset, ...current.background] }));
      }
      let selectedMusicId = musicId || null;
      if (musicFile) {
        const safeName = musicFile.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-") || "musik.mp3";
        const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
        const { error: uploadError } = await supabase.storage.from("gv-music").upload(path, musicFile, { contentType: musicFile.type || "audio/mpeg", upsert: false });
        if (uploadError) throw uploadError;
        const { data: asset, error: assetError } = await supabase.from("gv_media_assets").insert({ user_id:userId, asset_type:"music", name:musicFile.name, storage_path:path, mime_type:musicFile.type || null, size_bytes:musicFile.size, metadata:{original_name:musicFile.name} }).select("id").single();
        if (assetError) { await supabase.storage.from("gv-music").remove([path]); throw assetError; }
        selectedMusicId = asset.id;
      }
      const values = {
        user_id: userId,
        title: title.trim(),
        quote_text: quote.trim(),
        category,
        aspect_ratio: ratio,
        typing_speed_ms: 55,
        text_size: 64,
        text_color: "gold",
        text_position: "lower",
        music_asset_id: selectedMusicId,
        background_asset_id: selectedBackgroundId,
        thumbnail_asset_id: null,
        project_settings: {
          editor_version: 1,
          canvas_ratio: ratio,
          workflow_type: "kata_bijak",
          is_draft: true,
          narration_voice: narrationVoice,
          narration_style: "calm_authoritative",
          karaoke_mode: "word"
        },
        status: "queued"
      };
      const wasEditing = Boolean(editingId);
      const { data, error: insertError } = editingId
        ? await supabase.from("gv_video_projects").update({ title:values.title, quote_text:values.quote_text, category:values.category, aspect_ratio:values.aspect_ratio, music_asset_id:values.music_asset_id, background_asset_id:values.background_asset_id, project_settings:values.project_settings }).eq("id",editingId).eq("user_id",userId).select("id,title,quote_text,category,aspect_ratio,background_asset_id,music_asset_id,created_at,project_settings").single()
        : await supabase.from("gv_video_projects").insert(values).select("id,title,quote_text,category,aspect_ratio,background_asset_id,music_asset_id,created_at,project_settings").single();
      if (insertError) throw insertError;
      setDrafts(current => editingId ? current.map(item => item.id === editingId ? data : item) : [...current, data]);
      setEditingId("");
      setTitle("");
      setQuote("");
      setRatio("9:16");
      setMusicFile(null);
      setBackgroundFile(null);
      setBackgroundId("");
      setMusicId("");
      setMessage(wasEditing ? "Berkas berhasil diperbarui." : "Berkas berhasil disimpan. Baris kosong berikutnya siap diisi.");
    } catch (saveError) {
      setError(saveError?.message || "Gagal menyimpan berkas.");
    } finally {
      setSaving(false);
    }
  }


  function exportDraftsCsv() {
    const quoteCell = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const playlistDrafts = drafts.filter(item => item.category === activePlaylist);
    const lines = [["Judul", "Kata Bijak"], ...playlistDrafts.map(item => [item.title || "", item.quote_text || ""])]
      .map(row => row.map(quoteCell).join(","));
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "getaran-berkas-kata-bijak.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setMessage(playlistDrafts.length + " berkas playlist " + activePlaylist + " berhasil diekspor ke CSV.");
    setError("");
  }

  async function previewImportCsv(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(""); setMessage(""); setImportRows([]); setImportFileName("");
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") {
      setError("Pilih file CSV."); return;
    }
    if (file.size > 10 * 1024 * 1024) { setError("Ukuran CSV maksimal 10 MB."); return; }
    try {
      const parsed = parseBerkasCsv(await file.text());
      const valid = parsed.filter(row => row.quote);
      const skipped = parsed.length - valid.length;
      if (!valid.length) throw new Error("Tidak ada baris dengan Kata Bijak yang terisi.");
      setImportRows(valid);
      setImportFileName(file.name);
      setMessage("CSV terbaca: " + valid.length + " baris siap ditambahkan" + (skipped ? ", " + skipped + " baris kosong akan dilewati." : "."));
    } catch (parseError) {
      setError(parseError?.message || "Gagal membaca CSV.");
    }
  }

  async function importDraftsCsv() {
    if (!importRows.length || importing) return;
    setImporting(true); setError(""); setMessage("");
    try {
      const values = importRows.map(row => ({
        user_id: userId,
        title: row.title,
        quote_text: row.quote,
        category: activePlaylist,
        aspect_ratio: "9:16",
        typing_speed_ms: 55,
        text_size: 64,
        text_color: "gold",
        text_position: "lower",
        music_asset_id: null,
        background_asset_id: null,
        thumbnail_asset_id: null,
        project_settings: {
          editor_version: 1, canvas_ratio: "9:16", workflow_type: "kata_bijak",
          is_draft: true, narration_voice: narrationVoice,
          narration_style: "calm_authoritative", karaoke_mode: "word"
        },
        status: "queued"
      }));
      const { data, error: insertError } = await supabase.from("gv_video_projects")
        .insert(values)
        .select("id,title,quote_text,category,background_asset_id,music_asset_id,created_at,project_settings");
      if (insertError) throw insertError;
      setDrafts(current => [...current, ...(data || [])]);
      setMessage((data || []).length + " berkas baru berhasil diimpor. Berkas lama tetap tidak berubah.");
      setImportRows([]);
      setImportFileName("");
    } catch (importError) {
      setError("Impor CSV gagal: " + (importError?.message || "Silakan coba lagi."));
    } finally {
      setImporting(false);
    }
  }
  async function createOneVideo(project) {
    if (activeRenderLock.current || activeRenderId) {
      setError("Satu video sedang diproses. Tunggu sampai selesai sebelum membuat video berikutnya.");
      return;
    }
    const chosenVoice = project.project_settings?.narration_voice || "id-ID-GadisNeural";
    if (chosenVoice === "laras-female-cloned" && !voiceAvailability.female) {
      setError("Sampel kloning perempuan belum tersedia. Edit berkas dan pilih suara bawaan atau unggah sampel perempuan.");
      return;
    }
    if (chosenVoice === "laras-male-cloned" && !voiceAvailability.male) {
      setError("Sampel kloning laki-laki belum tersedia. Edit berkas dan pilih suara bawaan atau unggah sampel laki-laki.");
      return;
    }
    if (chosenVoice === "laras-cloned" && !voiceReady) {
      setError("Sampel suara kloning belum tersedia. Edit berkas dan pilih suara bawaan atau unggah sampel kloning.");
      return;
    }
    activeRenderLock.current = true;
    setError("");
    setMessage("");
    setRenderStates(current => ({ ...current, [project.id]: "Menyiapkan..." }));
    setActiveRenderId(project.id);
    let createdJobId = "";
    try {
      const settings = {
        ...(project.project_settings || {}),
        workflow_type: "kata_bijak",
        is_draft: false,
        canvas_ratio: project.aspect_ratio || "9:16",
        narration_voice: chosenVoice,
        narration_style: "calm_authoritative",
        karaoke_mode: "word"
      };
      const { error: projectError } = await supabase.from("gv_video_projects")
        .update({
          aspect_ratio: project.aspect_ratio || "9:16",
          project_settings: settings,
          status: "queued",
          render_error: null,
          updated_at: new Date().toISOString()
        })
        .eq("id", project.id)
        .eq("user_id", userId);
      if (projectError) throw projectError;

      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .insert({ project_id: project.id, user_id: userId, status: "queued", progress: 0 })
        .select("id")
        .single();
      if (jobError) throw jobError;
      createdJobId = job.id;

      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: project.id, job_id: job.id }
      });
      if (dispatchError) throw dispatchError;

      setRenderStates(current => ({ ...current, [project.id]: "Sedang dibuat" }));
      setMessage("Video untuk berkas nomor ini mulai diproses. Berkas lain tidak ikut dibuat.");
    } catch (renderError) {
      if (createdJobId) {
        await supabase.from("gv_render_jobs")
          .update({ status: "failed", error_message: renderError?.message || "Dispatch gagal." })
          .eq("id", createdJobId).eq("user_id", userId);
      }
      await supabase.from("gv_video_projects")
        .update({
          project_settings: { ...(project.project_settings || {}), workflow_type: "kata_bijak", is_draft: true, canvas_ratio: project.aspect_ratio || "9:16", narration_voice: chosenVoice },
          status: "queued"
        })
        .eq("id", project.id)
        .eq("user_id", userId);
      setError(renderError?.message || "Gagal memulai render video.");
      setRenderStates(current => ({ ...current, [project.id]: "Gagal — coba lagi" }));
      setActiveRenderId("");
      activeRenderLock.current = false;
    }
  }

  useEffect(() => {
    if (!activeRenderId) return undefined;
    let active = true;
    const poll = async () => {
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .select("status,progress,error_message")
        .eq("project_id", activeRenderId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!active) return;
      if (jobError) {
        setError("Gagal memeriksa proses render: " + jobError.message);
        return;
      }
      if (job) setRenderStates(current => ({
        ...current,
        [activeRenderId]: job.status === "completed" ? "Selesai" :
          job.status === "failed" ? "Gagal — " + (job.error_message || "periksa Hasil Kata Bijak") :
          "Sedang dibuat · " + Number(job.progress || 0) + "%"
      }));
      if (job?.status === "completed") {
        setRenderStates(current => ({ ...current, [activeRenderId]: "Selesai" }));
        setMessage("Selesai! Video sudah tersimpan di menu Hasil Kata Bijak.");
        setActiveRenderId("");
        activeRenderLock.current = false;
      } else if (job?.status === "failed") {
        await supabase.from("gv_video_projects")
          .update({ project_settings: { ...(drafts.find(item => item.id === activeRenderId)?.project_settings || {}), workflow_type: "kata_bijak", is_draft: true, canvas_ratio: drafts.find(item => item.id === activeRenderId)?.aspect_ratio || "9:16", narration_style: "calm_authoritative", karaoke_mode: "word" }, status: "queued" })
          .eq("id", activeRenderId).eq("user_id", userId);
        setRenderStates(current => ({ ...current, [activeRenderId]: "Gagal — coba lagi" }));
        setError(job.error_message || "Render gagal. Berkas dapat dicoba kembali.");
        setActiveRenderId("");
        activeRenderLock.current = false;
        await loadData();
      }
    };
    poll();
    const timer = window.setInterval(poll, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [activeRenderId, userId]);

  const assetName = (kind, id) => assets[kind].find(item => item.id === id)?.name || "—";

  async function uploadAssetForRow(project, kind, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const isBackground = kind === "background";
    const valid = isBackground
      ? (file.type.startsWith("video/") || /\\.(mp4|webm|mov|m4v)$/i.test(file.name))
      : (file.type.startsWith("audio/") || /\\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name));
    if (!valid) {
      setError(isBackground ? "Pilih video MP4, WEBM, MOV, atau M4V." : "Pilih audio MP3, WAV, M4A, AAC, atau OGG.");
      return;
    }
    if (isBackground && file.size > 500 * 1024 * 1024) {
      setError("Ukuran video latar maksimal 500 MB.");
      return;
    }
    const field = isBackground ? "background_asset_id" : "music_asset_id";
    const bucket = isBackground ? "gv-backgrounds" : "gv-music";
    const key = project.id + ":" + kind;
    setError("");
    setMessage("");
    setUploadingRowAsset(key);
    let path = "";
    let assetId = "";
    try {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || (isBackground ? "video" : "musik");
      path = userId + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, {
        contentType: file.type || (isBackground ? "video/mp4" : "audio/mpeg"),
        upsert: false
      });
      if (uploadError) throw uploadError;
      const { data: asset, error: assetError } = await supabase.from("gv_media_assets").insert({
        user_id: userId,
        asset_type: kind,
        name: file.name,
        storage_path: path,
        mime_type: file.type || null,
        size_bytes: file.size,
        metadata: { original_name: file.name }
      }).select("id,name,asset_type,storage_path").single();
      if (assetError) throw assetError;
      assetId = asset.id;
      const { error: projectError } = await supabase.from("gv_video_projects")
        .update({ [field]: assetId })
        .eq("id", project.id)
        .eq("user_id", userId);
      if (projectError) throw projectError;
      setAssets(current => ({ ...current, [kind]: [asset, ...current[kind]] }));
      setDrafts(current => current.map(item => item.id === project.id ? { ...item, [field]: assetId } : item));
      setMessage((isBackground ? "Video latar" : "Musik latar") + " berhasil diunggah untuk berkas nomor " + (drafts.findIndex(item => item.id === project.id) + 1) + ".");
    } catch (uploadError) {
      if (assetId) await supabase.from("gv_media_assets").delete().eq("id", assetId).eq("user_id", userId);
      if (path) await supabase.storage.from(bucket).remove([path]);
      setError(uploadError?.message || "Gagal mengunggah aset.");
    } finally {
      setUploadingRowAsset("");
    }
  }

  return <section className="content music-content kata-bijak-content berkas-content">
    <div className="music-heading">
      <div><div className="eyebrow">PERSIAPAN PRODUKSI</div><h1>Buat <em>Berkas.</em></h1>
        <p>Simpan materi terlebih dahulu, lalu buat video satu per satu.</p></div>
    </div>
    <div className="berkas-playlist-tabs" style={{display:"flex",flexWrap:"wrap",gap:8,margin:"18px 0 12px"}}>
      {playlists.map(name => {
        const count = drafts.filter(item => item.category === name).length;
        const active = activePlaylist === name;
        return <button key={name} type="button" onClick={() => {setActivePlaylist(name);setImportRows([]);setImportFileName("");setError("");setMessage("");}} aria-pressed={active} style={{padding:"10px 14px",borderRadius:10,border:active?"1px solid var(--accent, #b58a45)":"1px solid var(--line, #ddd)",background:active?"var(--surface-2, rgba(181,138,69,.14))":"transparent",color:"inherit",fontWeight:active?700:500,cursor:"pointer"}}>
          <strong>{name} ({count})</strong>
        </button>;
      })}
    </div>
    <div className="berkas-csv-tools" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:10,margin:"18px 0",padding:16,border:"1px solid var(--line, #ddd)",borderRadius:12}}>
      <div style={{flex:"1 1 220px"}}><strong>Kelola berkas dengan CSV</strong><div style={{fontSize:12,opacity:.72,marginTop:4}}>Ekspor untuk cadangan atau impor baris baru tanpa menimpa berkas lama.</div></div>
      <button className="preview-button" type="button" onClick={exportDraftsCsv} disabled={!drafts.some(item => item.category === activePlaylist)}>↓ Ekspor CSV ({drafts.filter(item => item.category === activePlaylist).length})</button>
      <label className="upload-button" style={{cursor:"pointer"}}>↑ Pilih CSV
        <input type="file" accept=".csv,text/csv" onChange={previewImportCsv} style={{display:"none"}} />
      </label>
    </div>
    {importRows.length > 0 && <div className="music-message" style={{marginBottom:16}}>
      <strong>{importFileName}</strong><div>{importRows.length} baris valid siap ditambahkan. Baris tanpa Kata Bijak dilewati.</div>
      <div style={{maxHeight:180,overflow:"auto",marginTop:8,fontSize:12}}>
        {importRows.slice(0,8).map((row,index)=><div key={row.line} style={{padding:"5px 0",borderTop:"1px solid var(--line, #ddd)"}}>{index+1}. {row.title || "(Tanpa judul)"} — {row.quote.slice(0,120)}{row.quote.length>120?"…":""}</div>)}
        {importRows.length>8 && <div>…dan {importRows.length-8} baris lainnya.</div>}
      </div>
      <div style={{display:"flex",gap:8,marginTop:10,flexWrap:"wrap"}}>
        <button className="studio-render-button" type="button" onClick={importDraftsCsv} disabled={importing}>{importing?"Mengimpor...":"＋ Tambahkan "+importRows.length+" Berkas Baru"}</button>
        <button className="preview-button" type="button" onClick={()=>{setImportRows([]);setImportFileName("");}}>Batal</button>
      </div>      <small>Impor selalu membuat baris baru; tidak mengubah atau menghapus berkas yang sudah tersimpan.</small>
    </div>}
    <form className="berkas-create-form" onSubmit={addDraft}>      <div className="studio-section-title"><span>PLAYLIST TUJUAN</span><strong>{activePlaylist}</strong><small>Berkas baru akan disimpan ke playlist ini.</small></div>
      <div className="berkas-form-grid">
        <label className="studio-label">Judul
          <input value={title} onChange={event => setTitle(event.target.value)} maxLength={160} placeholder="Masukkan judul... (opsional)" />
        </label>
        <label className="studio-label berkas-quote-field">Kata Bijak
          <textarea value={quote} onChange={event => setQuote(event.target.value)} rows={4} maxLength={10000} placeholder="Ketik atau tempel kata bijak di sini..." required />
        </label>
        <label className="studio-label">Video Latar · Opsional, upload video
          <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" onChange={event => { const file=event.target.files?.[0]; event.target.value=""; if(file){setBackgroundFile(file);setBackgroundId("");} }} />
          <small>{backgroundFile?.name || (backgroundId ? assetName("background",backgroundId) : "Klik untuk upload video MP4 / WEBM / MOV · Maksimal 500 MB")}</small>
        </label>
        <label className="studio-label">Musik Latar · Upload audio (opsional)
          <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg" onChange={event => { const file=event.target.files?.[0]; event.target.value=""; if(file){setMusicFile(file);setMusicId("");} }} />
          <small>{musicFile?.name || (musicId ? assetName("music",musicId) : "Klik untuk upload MP3 / WAV / M4A")}</small>
        </label>
      </div>
      <div className="berkas-fixed-settings">
        <label className="studio-label">Rasio layar
          <select value={ratio} onChange={event => setRatio(event.target.value)}>
            <option value="9:16">9:16 · Vertikal (Shorts)</option>
            <option value="16:9">16:9 · Horizontal (YouTube)</option>
          </select>
        </label>
        <label className="studio-label">Suara narasi
          <select value={narrationVoice} onChange={event => setNarrationVoice(event.target.value)}>
            <option value="id-ID-GadisNeural">Perempuan — tenang dan lembut (bawaan)</option>
            <option value="id-ID-ArdiNeural">Laki-laki — tenang dan tegas (bawaan)</option>
            <option value="laras-female-cloned" disabled={!voiceAvailability.female}>Kloning suara perempuan{voiceAvailability.female ? "" : " — sampel belum tersedia"}</option>
            <option value="laras-male-cloned" disabled={!voiceAvailability.male}>Kloning suara laki-laki{voiceAvailability.male ? "" : " — sampel belum tersedia"}</option>
          </select>
          <small>{voiceAvailability.female || voiceAvailability.male ? "Sampel kloning tersedia sesuai pilihan." : "Belum ada sampel kloning. Suara bawaan tetap bisa digunakan."}</small>
        </label>
        <span>Musik latar <strong>Opsional</strong></span>
      </div>
      <button className="studio-render-button berkas-save-button" type="submit" disabled={saving || loading}>
        {saving ? "Menyimpan berkas..." : editingId ? "SIMPAN PERUBAHAN" : "＋ SIMPAN"}
      </button>
      {editingId && <button className="preview-button" type="button" onClick={()=>{setEditingId("");setTitle("");setQuote("");setRatio("9:16");setNarrationVoice("id-ID-GadisNeural");setMusicFile(null);setBackgroundFile(null);setBackgroundId("");setMusicId("");}}>Batal Edit</button>}
    </form>

    {error && <div className="music-message error">{error}</div>}
    {message && <div className="music-message success">{message}</div>}

    <div className="berkas-list-heading">
      <div><div className="eyebrow">DAFTAR MATERI</div><h2>Antrean berkas</h2></div>
      <div style={{display:"flex",alignItems:"center",gap:12}}><span>{drafts.length} berkas tersimpan</span><button className="upload-button" type="button" onClick={loadData} disabled={loading}>{loading ? "Memuat..." : "↻ Muat Ulang"}</button></div>
    </div>
    {loading ? <div className="music-empty">Memuat berkas...</div> :
      drafts.filter(item => item.category === activePlaylist).length === 0 ? <div className="music-empty"><div className="empty-note">▤</div><strong>Belum ada berkas di playlist ini</strong><p>Pilih playlist lain atau isi formulir di atas untuk menambahkan materi.</p></div> :
      <div className="berkas-table-wrap"><table className="berkas-table">
        <thead><tr><th>No</th><th>Judul</th><th>Kata Bijak</th><th>Video Latar</th><th>Musik Latar</th><th>Buat</th></tr></thead>
        <tbody>{drafts.filter(item => item.category === activePlaylist).map((project, index) => <tr key={project.id}>
          <td data-label="No">{index + 1}</td>
          <td data-label="Judul"><strong>{project.title}</strong></td>
          <td data-label="Kata Bijak"><span className="berkas-quote">{project.quote_text}</span></td>
          <td data-label="Video Latar"><div className="berkas-row-upload-cell"><span className="berkas-row-asset-name">{assetName("background", project.background_asset_id)}</span><label style={{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:6,padding:"7px 10px",border:"1px solid var(--line, #ddd)",borderRadius:8,cursor:uploadingRowAsset===project.id+":background"?"wait":"pointer",fontSize:12,whiteSpace:"nowrap",opacity:uploadingRowAsset===project.id+":background"?0.55:1}}>{uploadingRowAsset===project.id+":background"?"Mengunggah…":"＋ Upload"}<input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" disabled={Boolean(uploadingRowAsset)} onChange={event=>uploadAssetForRow(project,"background",event)} style={{display:"none"}} /></label></div></td>
          <td data-label="Musik Latar"><div className="berkas-row-upload-cell"><span className="berkas-row-asset-name">{assetName("music", project.music_asset_id)}</span><label style={{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:6,padding:"7px 10px",border:"1px solid var(--line, #ddd)",borderRadius:8,cursor:uploadingRowAsset===project.id+":music"?"wait":"pointer",fontSize:12,whiteSpace:"nowrap",opacity:uploadingRowAsset===project.id+":music"?0.55:1}}>{uploadingRowAsset===project.id+":music"?"Mengunggah…":"＋ Upload"}<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg" disabled={Boolean(uploadingRowAsset)} onChange={event=>uploadAssetForRow(project,"music",event)} style={{display:"none"}} /></label></div></td>
          <td data-label="Buat"><div className="berkas-row-actions"><div className="berkas-row-menu-wrap"><button className="video-result-menu-trigger" type="button" aria-label="Menu berkas" onClick={()=>setOpenRowMenu(openRowMenu===project.id?"":project.id)}>⋮</button>{openRowMenu===project.id && <div className="video-result-menu"><button type="button" onClick={()=>{setEditingId(project.id);setActivePlaylist(PLAYLISTS.includes(project.category) ? project.category : classifyCategory((project.title || "") + " " + (project.quote_text || "")));setTitle(project.title||"");setQuote(project.quote_text||"");setRatio(project.aspect_ratio || project.project_settings?.canvas_ratio || "9:16");setNarrationVoice(project.project_settings?.narration_voice || "id-ID-GadisNeural");setBackgroundId(project.background_asset_id||"");setMusicId(project.music_asset_id||"");setMusicFile(null);setBackgroundFile(null);setOpenRowMenu("");window.scrollTo({top:0,behavior:"smooth"});}}>Edit</button><button type="button" className="danger" onClick={async()=>{if(!window.confirm("Hapus berkas ini?"))return;const {error:e}=await supabase.from("gv_video_projects").delete().eq("id",project.id).eq("user_id",userId);if(e)setError("Gagal menghapus: "+e.message);else setDrafts(current=>current.filter(item=>item.id!==project.id));setOpenRowMenu("");}}>Hapus</button></div>}</div><button className="berkas-create-button" type="button"
            onClick={() => createOneVideo(project)}
            disabled={Boolean(activeRenderId) || renderStates[project.id] === "Selesai"}>
            {renderStates[project.id] === "Selesai" ? "✓ Selesai" : activeRenderId === project.id ? "Memproses..." : renderStates[project.id]?.startsWith("Gagal") ? "↻ Coba lagi" : "▶ Buat"}
          </button></div></td>
        </tr>)}<tr className="berkas-empty-row"><td>{drafts.filter(item => item.category === activePlaylist).length+1}</td><td colSpan="5"><span>＋ Baris kosong — isi materi baru pada formulir di atas</span></td></tr></tbody>
      </table></div>}
    <p className="studio-footnote">Setiap tombol Buat hanya memproses baris yang dipilih. Saat satu video sedang dibuat, tombol baris lainnya dikunci sampai proses selesai.</p>
  </section>;
}


function VideoResults({ userId, onEdit, resultType = "studio" }) {
  // Kata Bijak 16:9 cards own their automatically generated Shorts folder.
  const isLandscapeResults = resultType === "landscape";
  const isKataBijakResults = resultType === "kata_bijak";
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [activeCategory, setActiveCategory] = useState("Semua");
  const [activeRatio, setActiveRatio] = useState("Semua");
  const [openMenuId, setOpenMenuId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [uploadingThumbnailId, setUploadingThumbnailId] = useState("");
  const [thumbnailMessage, setThumbnailMessage] = useState("");
  const [shortsBusyId, setShortsBusyId] = useState("");
  const [expandedShortsId, setExpandedShortsId] = useState("");
  const [shortsMessage, setShortsMessage] = useState("");
  const [shortsCropVideo, setShortsCropVideo] = useState(null);
  const [shortsCropUrl, setShortsCropUrl] = useState("");
  const [shortsCropCenter, setShortsCropCenter] = useState(50);
  const [shortsCropLoading, setShortsCropLoading] = useState(false);
  const [subtitleEditorVideo, setSubtitleEditorVideo] = useState(null);
  const [subtitleDraft, setSubtitleDraft] = useState([]);
  const [subtitleSaving, setSubtitleSaving] = useState(false);
  const [subtitleProgress, setSubtitleProgress] = useState("");
  const [editingShort, setEditingShort] = useState(null);
  const [shortEditFiles, setShortEditFiles] = useState([null, null]);
  const [shortEditBusy, setShortEditBusy] = useState(false);
  const [shortEditMessage, setShortEditMessage] = useState("");

  const categories = PLAYLISTS;

  const displayCategory = value => categoryLabels[value] || value || "MUSIK AKUSTIK & SANTAI";

  async function loadVideos(isRefresh = false) {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase.from("gv_video_projects")
      .select("id,title,quote_text,category,aspect_ratio,output_bucket,output_path,output_duration_seconds,created_at,updated_at,status,render_error,thumbnail_asset_id,music_asset_id,background_asset_id,typing_speed_ms,text_size,text_color,text_position,project_settings")
      .eq("user_id", userId).eq("status", "completed").not("output_path", "is", null)
      .order("updated_at", { ascending: false });
    if (queryError) {
      setError("Gagal memuat hasil video: " + queryError.message);
      setVideos([]);
    } else {
      const allProjects = data || [];
      const projects = allProjects.filter(project => {
        const workflow = (project.project_settings || {}).workflow_type;
        if (isLandscapeResults) return true;
        return isKataBijakResults
          ? workflow === "kata_bijak" || workflow === "kata_bijak_short"
          : workflow !== "kata_bijak" && workflow !== "kata_bijak_short";
      });
      const thumbnailIds = [...new Set(projects.map(project => project.thumbnail_asset_id).filter(Boolean))];
      let thumbnailMap = {};
      if (thumbnailIds.length) {
        const { data: assets } = await supabase.from("gv_media_assets")
          .select("id,storage_path").in("id", thumbnailIds).eq("user_id", userId);
        const signedThumbnails = await Promise.all((assets || []).map(async asset => {
          const { data: signed } = await supabase.storage.from("gv-thumbnails")
            .createSignedUrl(asset.storage_path, 60 * 60);
          return [asset.id, signed?.signedUrl || ""];
        }));
        thumbnailMap = Object.fromEntries(signedThumbnails);
      }
      const rows = await Promise.all(projects.map(async project => {
        const { data: signed, error: signedError } = await supabase.storage
          .from(project.output_bucket || "gv-rendered-videos")
          .createSignedUrl(project.output_path, 60 * 60);
        return { ...project, videoUrl: signedError ? "" : signed?.signedUrl || "",
          thumbnailUrl: thumbnailMap[project.thumbnail_asset_id] || "" };
      }));
      if (isKataBijakResults || isLandscapeResults) {
        const parents = rows.filter(project => (project.project_settings || {}).workflow_type !== "kata_bijak_short"
          && (!isLandscapeResults || String(project.aspect_ratio || "").includes("16:9")));
        const children = rows.filter(project => (project.project_settings || {}).workflow_type === "kata_bijak_short");
        setVideos(parents.map(parent => {
          const parentSettings = parent.project_settings || {};
          const shorts = children.filter(short => {
            const shortSettings = short.project_settings || {};
            return shortSettings.parent_project_id === parent.id
              && shortSettings.shorts_batch_id === parentSettings.shorts_batch_id;
          }).sort((a, b) => Number(a.project_settings?.short_index || 0) - Number(b.project_settings?.short_index || 0));
          return { ...parent, shorts };
        }));
      } else {
        setVideos(rows);
      }
    }
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { loadVideos(); }, [userId]);
  useEffect(() => {
    const hasActiveBatch = videos.some(video =>
      ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)
    );
    if (!hasActiveBatch) return undefined;
    const timer = window.setInterval(() => loadVideos(true), 5000);
    return () => window.clearInterval(timer);
  }, [videos, userId]);

  async function openShortsCropModal(video) {
    if (!video.background_asset_id) {
      setError("Video latar proyek ini tidak ditemukan. Pasang video latar terlebih dahulu.");
      return;
    }
    setShortsCropLoading(true);
    setError("");
    try {
      const { data: asset, error: assetError } = await supabase.from("gv_media_assets")
        .select("id,name,storage_path").eq("id", video.background_asset_id)
        .eq("user_id", userId).eq("asset_type", "background").single();
      if (assetError) throw assetError;
      const { data: signed, error: signedError } = await supabase.storage.from("gv-backgrounds")
        .createSignedUrl(asset.storage_path, 60 * 60);
      if (signedError) throw signedError;
      setShortsCropVideo(video);
      setShortsCropUrl(signed.signedUrl);
      setShortsCropCenter(50);
    } catch (cropError) {
      setError("Gagal membuka video latar: " + (cropError?.message || "Silakan coba lagi."));
    } finally { setShortsCropLoading(false); }
  }

  async function createShortsBatch(video, cropCenter = 50) {
    const currentStatus = video.project_settings?.shorts_batch_status;
    if (["queued", "processing"].includes(currentStatus)) return;
    if (currentStatus === "completed") {
      window.alert("Tujuh Shorts untuk video ini sudah selesai dibuat.");
      return;
    }
    // Seven distinct clips need enough source time for their 15-second minimums and clean cuts.
    if (Number(video.output_duration_seconds || 0) < 110) {
      setError("Video induk minimal 1 menit 50 detik agar tujuh Shorts 15 detik dapat dibuat tanpa mengulang waktu.");
      return;
    }
    setShortsBusyId(video.id);
    setError("");
    setShortsMessage("");
    const batchId = crypto.randomUUID();
    const nextSettings = {
      ...(video.project_settings || {}),
      shorts_batch_id: batchId,
      shorts_batch_status: "queued",
      shorts_batch_progress: 0,
      shorts_batch_completed_count: 0,
      shorts_batch_error: null,
      shorts_child_ids: [],
      shorts_background_asset_id: video.background_asset_id,
      shorts_background_crop_center: Math.max(0, Math.min(100, Number(cropCenter))) / 100,
      shorts_subtitles_from_audio: true
    };
    let createdJobId = "";
    let previousChildrenCleaned = false;
    try {
      const previousChildIds = video.project_settings?.shorts_child_ids || [];
      if (previousChildIds.length) {
        const { data: previousChildren, error: childrenQueryError } = await supabase.from("gv_video_projects")
          .select("id,output_bucket,output_path").in("id", previousChildIds).eq("user_id", userId);
        if (childrenQueryError) throw childrenQueryError;
        const pathsByBucket = {};
        for (const child of previousChildren || []) {
          if (!child.output_path) continue;
          const bucket = child.output_bucket || "gv-rendered-videos";
          pathsByBucket[bucket] = [...(pathsByBucket[bucket] || []), child.output_path];
        }
        for (const [bucket, paths] of Object.entries(pathsByBucket)) {
          const { error: removeError } = await supabase.storage.from(bucket).remove(paths);
          if (removeError) throw removeError;
        }
        const { error: deleteChildrenError } = await supabase.from("gv_video_projects")
          .delete().in("id", previousChildIds).eq("user_id", userId);
        if (deleteChildrenError) throw deleteChildrenError;
      }
      previousChildrenCleaned = true;
      const { error: updateError } = await supabase.from("gv_video_projects")
        .update({ project_settings: nextSettings })
        .eq("id", video.id).eq("user_id", userId);
      if (updateError) throw updateError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .insert({ project_id: video.id, user_id: userId, status: "queued", progress: 0 })
        .select("id").single();
      if (jobError) throw jobError;
      createdJobId = job.id;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: video.id, job_id: job.id }
      });
      if (dispatchError) throw dispatchError;
      setVideos(current => current.map(item => item.id === video.id
        ? { ...item, project_settings: nextSettings, shorts: [] }
        : item));
      setShortsMessage("Analisis video dimulai. GETARAN sedang memilih tujuh hook dan merender Shorts satu per satu.");
    } catch (batchError) {
      const message = batchError?.message || "Gagal memulai proses tujuh Shorts.";
      const failedBaseSettings = previousChildrenCleaned ? nextSettings : (video.project_settings || {});
      const failedSettings = { ...failedBaseSettings, shorts_batch_status: "failed", shorts_batch_error: message };
      await supabase.from("gv_video_projects").update({ project_settings: failedSettings })
        .eq("id", video.id).eq("user_id", userId);
      if (createdJobId) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: message, finished_at: new Date().toISOString() })
          .eq("id", createdJobId).eq("user_id", userId);
      }
      setVideos(current => current.map(item => item.id === video.id
        ? { ...item, project_settings: failedSettings, shorts: previousChildrenCleaned ? [] : item.shorts }
        : item));
      setError("Gagal memulai pembuatan 7 Shorts: " + message);
    } finally {
      setShortsBusyId("");
    }
  }

  const formatDuration = value => {
    if (value == null) return "—";
    const seconds = Math.round(Number(value));
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  };
  const ratioVideos = isLandscapeResults ? videos : activeRatio === "Semua"
    ? videos : videos.filter(video => String(video.aspect_ratio || "").includes(activeRatio));
  const visibleVideos = activeCategory === "Semua"
    ? ratioVideos
    : ratioVideos.filter(video => displayCategory(video.category) === activeCategory);

  async function uploadVideoThumbnail(video, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setThumbnailMessage("");
    const validType = ["image/jpeg", "image/png", "image/webp"].includes(file.type)
      || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validType) { setError("Thumbnail harus berupa JPG, PNG, atau WEBP."); return; }
    if (file.size > 10 * 1024 * 1024) { setError("Ukuran thumbnail maksimal 10 MB."); return; }

    setUploadingThumbnailId(video.id);
    try {
      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "thumbnail";
      const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-thumbnails").upload(path, file, {
        contentType: file.type || "image/jpeg", upsert: false
      });
      if (storageError) throw storageError;

      const { data: asset, error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "thumbnail", name: file.name, storage_path: path,
        mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
      }).select("id").single();
      if (insertError) {
        await supabase.storage.from("gv-thumbnails").remove([path]);
        throw insertError;
      }

      const { error: projectError } = await supabase.from("gv_video_projects")
        .update({ thumbnail_asset_id: asset.id }).eq("id", video.id).eq("user_id", userId);
      if (projectError) {
        await supabase.from("gv_media_assets").delete().eq("id", asset.id).eq("user_id", userId);
        await supabase.storage.from("gv-thumbnails").remove([path]);
        throw projectError;
      }

      const { data: signed, error: signedError } = await supabase.storage.from("gv-thumbnails")
        .createSignedUrl(path, 60 * 60);
      if (signedError) throw signedError;
      setVideos(current => current.map(item => item.id === video.id
        ? { ...item, thumbnail_asset_id: asset.id, thumbnailUrl: signed.signedUrl }
        : item));
      setThumbnailMessage("Thumbnail berhasil dipasang pada video.");
      setOpenMenuId("");
    } catch (uploadError) {
      setError("Gagal mengunggah thumbnail: " + (uploadError?.message || "Silakan coba lagi."));
    } finally {
      setUploadingThumbnailId("");
    }
  }


  function openShortEdit(short) {
    setEditingShort(short);
    setShortEditFiles([null, null]);
    setShortEditMessage("");
    setError("");
  }

  async function saveShortEdit() {
    if (!editingShort || shortEditBusy) return;
    if (shortEditFiles.some(file => !file)) { setError("Pilih dua video Flow terlebih dahulu."); return; }
    for (const file of shortEditFiles) {
      if (!String(file.type || "").startsWith("video/") && !/\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
        setError("File latar harus berupa video MP4, MOV, atau WEBM."); return;
      }
      if (file.size > 150 * 1024 * 1024) { setError("Ukuran setiap video maksimal 150 MB."); return; }
    }
    setShortEditBusy(true); setError(""); setShortEditMessage("Mengunggah dua video Flow...");
    const uploaded = [];
    try {
      for (let index = 0; index < 2; index++) {
        const file = shortEditFiles[index];
        const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-") || "flow.mp4";
        const path = userId + "/short-edits/" + crypto.randomUUID() + "-" + safeName;
        const { error: storageError } = await supabase.storage.from("gv-backgrounds").upload(path, file, { contentType: file.type || "video/mp4", upsert: false });
        if (storageError) throw storageError;
        const { data: asset, error: assetError } = await supabase.from("gv_media_assets").insert({
          user_id: userId, asset_type: "background", name: file.name, storage_path: path,
          mime_type: file.type || null, size_bytes: file.size,
          metadata: { purpose: "short_edit_flow", short_id: editingShort.id, flow_clip: index + 1 }
        }).select("id").single();
        if (assetError) { await supabase.storage.from("gv-backgrounds").remove([path]); throw assetError; }
        uploaded.push(asset.id);
      }
      const settings = { ...(editingShort.project_settings || {}), short_edit_status: "queued", short_edit_error: null, edit_background_asset_ids: uploaded };
      if (!settings.source_video_path) throw new Error("Video induk sumber tidak ditemukan untuk Short ini.");
      const { error: updateError } = await supabase.from("gv_video_projects").update({ project_settings: settings, render_error: null }).eq("id", editingShort.id).eq("user_id", userId);
      if (updateError) throw updateError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs").insert({ project_id: editingShort.id, user_id: userId, status: "queued", progress: 0 }).select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", { body: { project_id: editingShort.id, job_id: job.id } });
      if (dispatchError) throw dispatchError;
      setShortEditMessage("Render ulang berjalan. Audio dan subtitle memakai bagian lagu yang sama.");
      setVideos(current => current.map(parent => ({ ...parent, shorts: (parent.shorts || []).map(short => short.id === editingShort.id ? { ...short, project_settings: settings } : short) })));
      const poll = window.setInterval(async () => {
        try {
          const { data: currentJob, error: pollError } = await supabase.from("gv_render_jobs").select("status,error_message").eq("id", job.id).eq("user_id", userId).maybeSingle();
          if (pollError) throw pollError;
          if (currentJob?.status === "completed") {
            window.clearInterval(poll); setShortEditMessage("Berhasil! Short sudah diperbarui."); await loadVideos(true); setEditingShort(null);
          } else if (currentJob?.status === "failed") {
            window.clearInterval(poll); setError("Render ulang Short gagal: " + (currentJob.error_message || "Silakan coba lagi."));
          }
        } catch (pollError) { window.clearInterval(poll); setError("Gagal memeriksa proses render: " + (pollError?.message || "Silakan coba lagi.")); }
      }, 4000);
    } catch (editError) {
      if (uploaded.length) {
        const { data: assets } = await supabase.from("gv_media_assets").select("id,storage_path").in("id", uploaded).eq("user_id", userId);
        if (assets?.length) { await supabase.storage.from("gv-backgrounds").remove(assets.map(asset => asset.storage_path)); await supabase.from("gv_media_assets").delete().in("id", uploaded).eq("user_id", userId); }
      }
      setError("Gagal memproses edit Short: " + (editError?.message || "Silakan coba lagi."));
    } finally { setShortEditBusy(false); }
  }

  async function deleteShort(parent, short) {
    if (!window.confirm("Hapus Short " + (short.project_settings?.short_index || "") + " saja? Video utama dan Shorts lainnya tidak akan dihapus.")) return;
    setDeletingId(short.id); setError(""); setShortsMessage("");
    try {
      const { error: jobsError } = await supabase.from("gv_render_jobs").delete().eq("project_id", short.id).eq("user_id", userId);
      if (jobsError) throw jobsError;
      if (short.output_path) {
        const { error: storageError } = await supabase.storage.from(short.output_bucket || "gv-rendered-videos").remove([short.output_path]);
        if (storageError) throw storageError;
      }
      const { error: childError } = await supabase.from("gv_video_projects").delete().eq("id", short.id).eq("user_id", userId);
      if (childError) throw childError;
      const nextIds = (parent.project_settings?.shorts_child_ids || []).filter(id => id !== short.id);
      const remainingShorts = (parent.shorts || []).filter(child => child.id !== short.id);
      const allShortsDeleted = remainingShorts.length === 0;
      const nextSettings = {
        ...(parent.project_settings || {}),
        shorts_child_ids: nextIds,
        ...(allShortsDeleted ? {
          shorts_batch_id: null,
          shorts_batch_status: null,
          shorts_batch_progress: 0,
          shorts_batch_completed_count: 0,
          shorts_batch_completed_at: null,
          shorts_batch_error: null
        } : {})
      };
      const { error: parentError } = await supabase.from("gv_video_projects").update({ project_settings: nextSettings }).eq("id", parent.id).eq("user_id", userId);
      if (parentError) throw parentError;
      setVideos(current => current.map(item => item.id === parent.id
        ? { ...item, project_settings: nextSettings, shorts: remainingShorts }
        : item));
      setShortsMessage("Short berhasil dihapus. Video utama dan Shorts lainnya tetap aman.");
    } catch (deleteError) {
      setError("Gagal menghapus Short: " + (deleteError?.message || "Kesalahan tidak diketahui"));
    } finally { setDeletingId(""); }
  }

  async function deleteVideo(video) {
    const shortCount = video.shorts?.length || video.project_settings?.shorts_child_ids?.length || 0;
    if (!window.confirm("Hapus video 16:9 ini beserta " + shortCount + " Shorts yang terhubung? Semua file video dan catatan produksinya akan dihapus permanen.")) return;
    setDeletingId(video.id);
    setError("");
    setShortsMessage("");
    try {
      const { data: linkedChildren, error: childrenQueryError } = await supabase.from("gv_video_projects")
        .select("id,output_bucket,output_path,thumbnail_asset_id")
        .eq("user_id", userId)
        .contains("project_settings", { parent_project_id: video.id });
      if (childrenQueryError) throw childrenQueryError;

      const knownIds = [
        ...(video.project_settings?.shorts_child_ids || []),
        ...(video.shorts || []).map(short => short.id),
        ...((linkedChildren || []).map(child => child.id))
      ];
      const childIds = [...new Set(knownIds.filter(id => id && id !== video.id))];
      let children = linkedChildren || [];
      if (childIds.length) {
        const { data: allChildren, error: allChildrenError } = await supabase.from("gv_video_projects")
          .select("id,output_bucket,output_path,thumbnail_asset_id")
          .in("id", childIds).eq("user_id", userId);
        if (allChildrenError) throw allChildrenError;
        children = allChildren || [];
      }

      const allProjectIds = [video.id, ...childIds];
      const { error: jobsError } = await supabase.from("gv_render_jobs")
        .delete().in("project_id", allProjectIds).eq("user_id", userId);
      if (jobsError) throw jobsError;

      const pathsByBucket = {};
      for (const project of [video, ...children]) {
        if (!project.output_path) continue;
        const bucket = project.output_bucket || "gv-rendered-videos";
        pathsByBucket[bucket] = [...(pathsByBucket[bucket] || []), project.output_path];
      }
      for (const [bucket, paths] of Object.entries(pathsByBucket)) {
        const { error: removeError } = await supabase.storage.from(bucket).remove([...new Set(paths)]);
        if (removeError) throw removeError;
      }

      const thumbnailIds = [...new Set([video.thumbnail_asset_id, ...children.map(child => child.thumbnail_asset_id)].filter(Boolean))];
      if (thumbnailIds.length) {
        const { data: thumbnails, error: thumbnailQueryError } = await supabase.from("gv_media_assets")
          .select("id,storage_path").in("id", thumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
        if (thumbnailQueryError) throw thumbnailQueryError;
        const thumbnailPaths = (thumbnails || []).map(asset => asset.storage_path).filter(Boolean);
        if (thumbnailPaths.length) {
          const { error: thumbnailStorageError } = await supabase.storage.from("gv-thumbnails").remove(thumbnailPaths);
          if (thumbnailStorageError) throw thumbnailStorageError;
        }
        const { error: thumbnailRowsError } = await supabase.from("gv_media_assets")
          .delete().in("id", thumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
        if (thumbnailRowsError) throw thumbnailRowsError;
      }

      if (childIds.length) {
        const { error: deleteChildrenError } = await supabase.from("gv_video_projects")
          .delete().in("id", childIds).eq("user_id", userId);
        if (deleteChildrenError) throw deleteChildrenError;
      }
      const { error: projectError } = await supabase.from("gv_video_projects")
        .delete().eq("id", video.id).eq("user_id", userId);
      if (projectError) throw projectError;

      setVideos(current => current.filter(item => item.id !== video.id));
      setOpenMenuId("");
      setShortsMessage("Video utama dan " + childIds.length + " Shorts yang terhubung berhasil dihapus.");
    } catch (deleteError) {
      setError("Gagal menghapus video beserta Shorts: " + (deleteError?.message || "Kesalahan tidak diketahui"));
    } finally {
      setDeletingId("");
    }
  }

  function openSubtitleEditor(video) {
    const words = video.project_settings?.subtitle_words || [];
    if (!words.length) {
      setError("Transkrip subtitle belum tersedia untuk video ini. Buat ulang video satu kali agar sistem menyimpan hasil deteksi lirik.");
      return;
    }
    setSubtitleEditorVideo(video);
    setSubtitleDraft(words.map(word => ({ ...word })));
    setSubtitleProgress("");
    setOpenMenuId("");
  }

  async function saveSubtitleAndRender() {
    if (!subtitleEditorVideo || !subtitleDraft.length || subtitleSaving) return;
    if (subtitleDraft.some(word => !String(word.text || "").trim())) {
      setError("Teks subtitle tidak boleh kosong.");
      return;
    }
    setSubtitleSaving(true);
    setError("");
    setSubtitleProgress("Menyimpan subtitle dan mengantrekan render ulang...");
    try {
      const nextSettings = { ...(subtitleEditorVideo.project_settings || {}), subtitle_words: subtitleDraft };
      const { error: updateError } = await supabase.from("gv_video_projects")
        .update({ project_settings: nextSettings, render_error: null })
        .eq("id", subtitleEditorVideo.id).eq("user_id", userId);
      if (updateError) throw updateError;
      const { data: job, error: jobError } = await supabase.from("gv_render_jobs")
        .insert({ project_id: subtitleEditorVideo.id, user_id: userId, status: "queued", progress: 0 })
        .select("id").single();
      if (jobError) throw jobError;
      const { error: dispatchError } = await supabase.functions.invoke("dispatch-render", {
        body: { project_id: subtitleEditorVideo.id, job_id: job.id }
      });
      if (dispatchError) {
        await supabase.from("gv_render_jobs").update({ status: "failed", error_message: dispatchError.message }).eq("id", job.id);
        throw dispatchError;
      }
      setVideos(current => current.map(item => item.id === subtitleEditorVideo.id
        ? { ...item, project_settings: nextSettings } : item));
      setSubtitleProgress("Render ulang berjalan. Video lama tetap tersimpan sampai hasil baru selesai.");
      const projectId = subtitleEditorVideo.id;
      const pollSubtitleJob = async () => {
        const { data: currentJob, error: pollError } = await supabase.from("gv_render_jobs")
          .select("status,error_message").eq("id", job.id).eq("user_id", userId).maybeSingle();
        if (pollError) throw pollError;
        if (currentJob?.status === "completed") {
          setSubtitleProgress("Berhasil! MP4 baru dengan subtitle yang diperbaiki sudah tersimpan.");
          setSubtitleEditorVideo(null);
          await loadVideos(true);
          return true;
        }
        if (currentJob?.status === "failed") throw new Error(currentJob.error_message || "Render ulang gagal.");
        return false;
      };
      const pollTimer = window.setInterval(async () => {
        try {
          if (await pollSubtitleJob()) window.clearInterval(pollTimer);
        } catch (pollError) {
          window.clearInterval(pollTimer);
          setSubtitleProgress("");
          setError("Render ulang gagal: " + (pollError?.message || "Silakan coba lagi."));
        }
      }, 4000);
    } catch (saveError) {
      setSubtitleProgress("");
      setError("Gagal memperbarui subtitle: " + (saveError?.message || "Silakan coba lagi."));
    } finally {
      setSubtitleSaving(false);
    }
  }

  return <section className="content video-results-content">
    {subtitleEditorVideo && <div className="shorts-crop-modal" role="dialog" aria-modal="true" aria-label="Edit subtitle video">
      <div className="shorts-crop-dialog">
        <div className="studio-section-title"><span>PERBAIKAN SUBTITLE</span><strong>{subtitleEditorVideo.title}</strong></div>
        <p>Edit teks pada setiap baris. Waktu karaoke tiap kata dipertahankan, jadi jangan menghapus atau menambah baris.</p>
        <div className="subtitle-word-editor">
          {subtitleDraft.map((word, index) => <label key={index}>
            <small>{index + 1} · {Number(word.start).toFixed(2)}s {word.needs_review ? "· ⚠ Perlu diperiksa" : ""}</small>
            <input value={word.text} onChange={event => setSubtitleDraft(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.target.value } : item))} />
            {word.needs_review && <button type="button" className="preview-button" onClick={() => setSubtitleDraft(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, needs_review: false } : item))}>Tandai sudah diperiksa</button>}
          </label>)}
        </div>
        {subtitleProgress && <div className="music-message success">{subtitleProgress}</div>}
        <div className="shorts-crop-actions">
          <button type="button" disabled={subtitleSaving} onClick={() => setSubtitleEditorVideo(null)}>Tutup</button>
          <button type="button" className="studio-render-button" disabled={subtitleSaving || !subtitleDraft.length} onClick={saveSubtitleAndRender}>{subtitleSaving ? "Menyimpan..." : "Simpan & Perbarui MP4"}</button>
        </div>
      </div>
    </div>}
    <div className="music-heading">
      <div><div className="eyebrow">ARSIP PRODUKSI</div><h1>{isLandscapeResults ? <>Video <em>16:9.</em></> : isKataBijakResults ? <>Hasil <em>Kata Bijak.</em></> : <>Hasil <em>Video.</em></>}</h1>
        <p>{isLandscapeResults ? "Video utama 16:9 dan tujuh Shorts anaknya, dikelompokkan per playlist." : isKataBijakResults ? "Semua video hasil narasi Kata Bijak tersimpan khusus di sini." : "Semua video dari Studio Video tersimpan di sini."}</p></div>
      <button className="upload-button" type="button" onClick={() => loadVideos(true)} disabled={refreshing}>
        {refreshing ? "Memuat..." : "↻ Muat Ulang"}
      </button>
    </div>
    {!isLandscapeResults && <div className="video-results-category-tabs video-results-ratio-tabs" role="tablist" aria-label="Filter rasio video">
      {[
        { label: "Semua Rasio", value: "Semua" },
        { label: "16:9", value: "16:9" },
        { label: "9:16", value: "9:16" }
      ].map(option => {
        const count = option.value === "Semua"
          ? videos.length
          : videos.filter(video => String(video.aspect_ratio || "").includes(option.value)).length;
        return <button key={option.value} type="button" role="tab"
          aria-selected={activeRatio === option.value} className={activeRatio === option.value ? "active" : ""}
          onClick={() => setActiveRatio(option.value)}><strong>{option.label} ({count})</strong></button>;
      })}
    </div>}
    <div className="video-results-category-tabs" role="tablist" aria-label="Filter kategori video">
      {["Semua", ...categories].map(category => {
        const count = category === "Semua"
          ? videos.length
          : videos.filter(video => displayCategory(video.category) === category).length;
        return <button key={category} type="button" role="tab"
          aria-selected={activeCategory === category} className={activeCategory === category ? "active" : ""}
          onClick={() => setActiveCategory(category)}><strong>{category} ({count})</strong></button>;
      })}
    </div>
    {error && <div className="music-message error">{error}</div>}
    {thumbnailMessage && <div className="music-message success">{thumbnailMessage}</div>}
    {shortsMessage && <div className="music-message success">{shortsMessage}</div>}
    {loading ? <div className="music-empty">Memuat hasil video...</div> :
      visibleVideos.length === 0 ? <div className="music-empty">
        <div className="empty-note">▶</div><strong>{videos.length ? "Belum ada video dalam kategori ini" : "Belum ada video selesai"}</strong>
        <p>{videos.length ? "Pilih kategori lain untuk melihat video yang tersimpan." : isKataBijakResults ? "Video yang berhasil dibuat dari menu Kata Bijak akan otomatis muncul di halaman ini." : "Video yang berhasil dibuat dari Studio Video akan otomatis muncul di halaman ini."}</p>
      </div> :
      <div className={isLandscapeResults ? "video-results-grid landscape-family-list" : "video-results-grid"}>{visibleVideos.map((video, index) => <article className={"video-result-card " + (String(video.aspect_ratio || "").includes("16:9") ? "is-landscape" : "is-portrait")} key={video.id}>
        <a className="video-result-cover" href={video.videoUrl || undefined} target={video.videoUrl ? "_blank" : undefined}
          rel="noreferrer" aria-label="Tonton video">
          {video.thumbnailUrl
            ? <img src={video.thumbnailUrl} alt="Thumbnail video" />
            : video.videoUrl              ? <video src={video.videoUrl} muted playsInline preload="metadata" />
              : <div className="video-result-placeholder"><span>GETARAN VIRTUAL</span></div>}
          <span className="video-result-status is-completed">SELESAI</span>
          {video.videoUrl && <span className="video-result-play">▶</span>}
        </a>
        {isLandscapeResults && <button type="button"
          disabled={deletingId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)}
          title={["queued", "processing"].includes(video.project_settings?.shorts_batch_status) ? "Tunggu proses pembuatan Shorts selesai sebelum menghapus." : "Hapus video 16:9 beserta semua Shorts"}
          onClick={() => deleteVideo(video)}
          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", marginTop: "4px", padding: "7px 8px", border: "1px solid #b42318", borderRadius: "6px", background: "#b42318", color: "#fff", fontSize: "8px", fontWeight: 700, cursor: "pointer", opacity: deletingId === video.id ? 0.65 : 1 }}>
          {deletingId === video.id ? "Menghapus video + Shorts..." : "⌫ HAPUS VIDEO 16:9 + SEMUA SHORTS"}
        </button>}
        <div className="video-result-info">
          <div className="video-result-actions">
            <strong title={video.quote_text || video.title || "Video tanpa judul"}>{video.quote_text || video.title || "Video tanpa judul"}</strong>
            <div className="video-result-menu-wrap">
              <button className="video-result-menu-trigger" type="button" aria-label="Menu video"
                aria-expanded={openMenuId === video.id} onClick={() => setOpenMenuId(current => current === video.id ? "" : video.id)}>⋮</button>
              {openMenuId === video.id && <div className="video-result-menu">
                <label className="video-result-menu-item" htmlFor={"thumbnail-upload-" + video.id}>
                  {uploadingThumbnailId === video.id ? "Mengunggah..." : "▧ Upload Thumbnail"}
                </label>
                <input id={"thumbnail-upload-" + video.id} className="video-result-file-input" type="file"
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  disabled={uploadingThumbnailId === video.id}
                  onChange={event => uploadVideoThumbnail(video, event)} />
                {(video.project_settings || {}).workflow_type !== "kata_bijak" && <button type="button" onClick={() => { onEdit(video); setOpenMenuId(""); }}>✎ Edit video</button>}
                {(video.project_settings || {}).workflow_type !== "kata_bijak" && <button type="button" onClick={() => openSubtitleEditor(video)}>✎ Edit Subtitle</button>}
                <button type="button" className="danger" disabled={deletingId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)} onClick={() => deleteVideo(video)}>
                  {deletingId === video.id ? "Menghapus..." : "⌫ Hapus video"}
                </button>
              </div>}
            </div>
          </div>
          <span className="video-result-category">{displayCategory(video.category)}</span>
          <span>{formatDuration(video.output_duration_seconds)} · {new Date(video.created_at || video.updated_at).toLocaleDateString("id-ID")}</span>
          {video.render_error && <span className="video-result-error">{video.render_error}</span>}
          {video.videoUrl && (video.project_settings || {}).workflow_type !== "kata_bijak" && <button className="video-result-download" type="button"
            onClick={() => openSubtitleEditor(video)}>✎ Edit Subtitle</button>}
          {video.videoUrl && <button className="video-result-download" type="button"
            onClick={() => downloadMp4Direct(video.videoUrl, video.output_path?.split("/").pop() || (video.title || "video-getaran").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".mp4").catch(error => window.alert(error.message))}>↓ Download MP4</button>}
          {(isKataBijakResults || isLandscapeResults) && video.aspect_ratio === "16:9" && <div className="shorts-folder-panel">
            <button className="shorts-create-button" type="button"
              disabled={shortsBusyId === video.id || ["queued", "processing", "completed"].includes(video.project_settings?.shorts_batch_status) || Number(video.output_duration_seconds || 0) < 110}              onClick={() => openShortsCropModal(video)}>
              {shortsBusyId === video.id ? "Menyiapkan..." :
                video.project_settings?.shorts_batch_status === "queued" || video.project_settings?.shorts_batch_status === "processing"
                  ? "Sedang membuat " + Number(video.project_settings?.shorts_batch_completed_count || 0) + "/7 Shorts..."
                  : video.project_settings?.shorts_batch_status === "completed" ? "✓ 7 Shorts selesai"
                  : video.project_settings?.shorts_batch_status === "failed" ? "↻ Coba Lagi Buat 7 Shorts"
                  : "▶ Buat 7 Shorts"}
            </button>
            {Number(video.output_duration_seconds || 0) < 110
              ? <small>Minimal durasi video induk 1 menit 45 detik agar tujuh Shorts tidak mengulang bagian waktu.</small>
              : <small>Audio dari video induk · satu video latar dipotong manual untuk semua Shorts · subtitle dibuat ulang.</small>}
            {video.project_settings?.shorts_batch_error && video.project_settings?.shorts_batch_status === "failed"
              && <small className="shorts-folder-error">{video.project_settings.shorts_batch_error}</small>}
            {video.shorts?.length > 0 && <button className="shorts-folder-toggle" type="button"
              onClick={() => setExpandedShortsId(current => current === video.id ? "" : video.id)}>
              ▣ Folder 7 Shorts ({video.shorts.length}/7) {expandedShortsId === video.id ? "−" : "+"}
            </button>}
            {(isLandscapeResults || expandedShortsId === video.id) && video.shorts?.length > 0 && <div className={isLandscapeResults ? "shorts-folder-grid landscape-shorts-row" : "shorts-folder-grid"}>
              {video.shorts.map(short => <div className="shorts-child-card" key={short.id}>
                {short.videoUrl ? <video src={short.videoUrl} controls playsInline preload="metadata" /> : <div className="shorts-child-placeholder">VIDEO SHORT {short.project_settings?.short_index || ""}</div>}
                <strong>Short {short.project_settings?.short_index || ""}</strong>
                <p>{short.quote_text}</p>
                <small>{formatDuration(short.output_duration_seconds)} · {Number(short.project_settings?.source_start_seconds || 0).toFixed(1)}–{Number(short.project_settings?.source_end_seconds || 0).toFixed(1)} detik pada video induk</small>
                <div className="shorts-child-actions">
                  <button type="button" onClick={() => openShortEdit(short)}>✎ Edit</button>{short.videoUrl && <button type="button" onClick={() => downloadMp4Direct(short.videoUrl, short.output_path?.split("/").pop() || "getaran-short.mp4").catch(error => window.alert(error.message))}>↓ Unduh</button>}
                  <button type="button" className="danger" disabled={deletingId === short.id} onClick={() => deleteShort(video, short)}>{deletingId === short.id ? "Menghapus..." : "Hapus Short"}</button>
                </div>
              </div>)}
            </div>}
          </div>}
        </div>
      </article>)}</div>}
    {editingShort && <div className="shorts-crop-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !shortEditBusy) setEditingShort(null); }}>
      <div className="shorts-crop-modal" role="dialog" aria-modal="true" aria-label="Edit video Short">
        <div className="shorts-crop-heading"><div><span>EDIT SHORT</span><h2>Ganti dua video latar Flow</h2><p>Audio lagu dan subtitle tetap mengikuti bagian Short yang sama.</p></div><button type="button" aria-label="Tutup" disabled={shortEditBusy} onClick={() => setEditingShort(null)}>×</button></div>
        <div className="shorts-crop-controls"><strong>Short {editingShort.project_settings?.short_index || ""}</strong><p>Unggah dua klip Flow berbeda, masing-masing 8 detik dan seamless loop.</p>
          {[0,1].map(index => <label key={index} style={{display:"block",marginTop:14}}><strong>Video Flow {index + 1} · 8 detik</strong><input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" disabled={shortEditBusy} onChange={event => setShortEditFiles(current => current.map((file,i) => i === index ? event.target.files?.[0] || null : file))} /><small>{shortEditFiles[index]?.name || "Belum ada video dipilih"}</small></label>)}
          {shortEditMessage && <p>{shortEditMessage}</p>}
        </div>
        <div className="shorts-crop-actions"><button type="button" disabled={shortEditBusy} onClick={() => setEditingShort(null)}>Batal</button><button type="button" className="shorts-crop-confirm" disabled={shortEditBusy || shortEditFiles.some(file => !file)} onClick={saveShortEdit}>{shortEditBusy ? "Memproses..." : "Simpan & Render Ulang"}</button></div>
      </div>
    </div>}
    {shortsCropVideo && <div className="shorts-crop-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) { setShortsCropVideo(null); setShortsCropUrl(""); }
    }}>
      <div className="shorts-crop-modal" role="dialog" aria-modal="true" aria-label="Potong video latar Shorts">
        <div className="shorts-crop-heading">
          <div><span>LANGKAH SEBELUM RENDER</span><h2>Potong video latar 9:16</h2><p>Satu video bergerak ini dipakai untuk ketujuh Shorts.</p></div>
          <button type="button" aria-label="Tutup" onClick={() => { setShortsCropVideo(null); setShortsCropUrl(""); }}>×</button>
        </div>
        <div className="shorts-crop-workspace">
          <div className="shorts-crop-preview-wrap"><div className="shorts-crop-preview">
            <video src={shortsCropUrl} controls muted playsInline loop style={{ objectPosition: String(shortsCropCenter) + "% center" }} />
            <span>PRATINJAU 9:16</span>
          </div></div>
          <div className="shorts-crop-controls">
            <strong>{shortsCropVideo.title}</strong>
            <p>Geser bingkai ke kiri atau kanan sampai subjek berada di posisi yang kamu inginkan. Gerakan video tetap dipertahankan.</p>
            <label htmlFor="shorts-crop-position">Posisi potongan horizontal</label>
            <input id="shorts-crop-position" type="range" min="0" max="100" value={shortsCropCenter} onChange={event => setShortsCropCenter(Number(event.target.value))} />
            <div className="shorts-crop-range-labels"><span>Kiri</span><strong>{shortsCropCenter}%</strong><span>Kanan</span></div>
            <small>Potongan yang sama digunakan pada semua 7 Shorts. Audio dan subtitle dibuat terpisah dari video induk.</small>
          </div>
        </div>
        <div className="shorts-crop-actions">
          <button type="button" className="shorts-crop-cancel" onClick={() => { setShortsCropVideo(null); setShortsCropUrl(""); }}>Batal</button>
          <button type="button" className="shorts-crop-confirm" disabled={Boolean(shortsBusyId)} onClick={() => {
            const selected = shortsCropVideo; const center = shortsCropCenter;
            setShortsCropVideo(null); setShortsCropUrl(""); createShortsBatch(selected, center);
          }}>Gunakan potongan ini & Buat 7 Shorts</button>
        </div>
      </div>
    </div>}
  </section>;
}

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [databaseStatus, setDatabaseStatus] = useState("checking");
  const [signingOut, setSigningOut] = useState(false);
  const [activePage, setActivePage] = useState("Ringkasan");
  const [projectToEdit, setProjectToEdit] = useState(null);
  useEffect(() => {
    if (!supabase) { setDatabaseStatus("missing-config"); setAuthReady(true); return; }
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setSession(data?.session ?? null); setDatabaseStatus(error ? "error" : "connected"); setAuthReady(true);
    }).catch(() => { if (active) { setDatabaseStatus("error"); setAuthReady(true); } });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => { setSession(nextSession); setAuthReady(true); });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  async function handleSignOut() {
    if (!supabase) return;
    setSigningOut(true); const { error } = await supabase.auth.signOut();
    if (error) window.alert("Gagal keluar: " + error.message);
    setSigningOut(false);
  }
  if (!authReady) return <main className="login-page"><div className="login-loading">Menyiapkan Getaran Virtual...</div></main>;
  if (!session) return <LoginScreen />;
  const user = session.user;
  if (user?.app_metadata?.app_role !== "admin") return <main className="login-page"><section className="login-card">
    <div className="login-brand"><img className="brand-logo" src="https://raw.githubusercontent.com/untungaqlagibejo/Getaran/main/render-worker/assets/Logo02.png" alt="Getaran Virtual" /></div>
    <h1>Akses belum diizinkan.</h1><p className="login-intro">Akun ini belum memiliki hak akses admin Getaran Virtual.</p>
    <button className="login-submit" onClick={handleSignOut}>Keluar</button></section></main>;
  const displayName = user.user_metadata?.display_name || "Mabfuri";
  const connectionLabel = { checking:"Memeriksa koneksi...",connected:"Supabase terhubung",error:"Koneksi Supabase bermasalah","missing-config":"Konfigurasi Supabase belum terbaca" }[databaseStatus];
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><img className="brand-logo" src="https://raw.githubusercontent.com/untungaqlagibejo/Getaran/main/render-worker/assets/Logo02.png" alt="Getaran Virtual" /></div>
      <div className="workspace-label">WORKSPACE</div><nav className="navigation" aria-label="Navigasi utama">
        {navigation.map(item=><button className={(activePage===item.label ? "nav-item active" : "nav-item") + (item.label==="Buat Berkas" ? " nav-subitem" : "")} key={item.label} type="button"
          onClick={()=>setActivePage(item.label)}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>
          {item.label!=="Ringkasan" && item.label!=="Produksi Musik" && item.label!=="Produksi Kata" && item.label!=="Video 16:9" && item.label!=="Buat Berkas" && <span className="nav-soon">NANTI</span>}</button>)}
      </nav><div className="sidebar-bottom"><div className="status-dot" /><div><strong>Workspace siap</strong><span>Admin pribadi</span></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {activePage}</div>
      <div className="topbar-right"><span className="environment"><i /> ADMIN</span><div className="user-chip"><div className="avatar">{displayName.slice(0,1).toUpperCase()}</div><span>{displayName}</span></div>
        <button className="logout-button" type="button" onClick={handleSignOut} disabled={signingOut}>{signingOut ? "Keluar..." : "Keluar"}</button></div></header>
      {activePage==="Produksi Musik" ? <VideoStudio userId={user.id} initialProject={projectToEdit}/> : activePage==="Produksi Kata" ? <KataBijakStudio userId={user.id}/> : activePage==="Hasil Video" ? <VideoResults userId={user.id} onEdit={project => { setProjectToEdit(project); setActivePage("Produksi Musik"); }}/> : activePage==="Hasil Kata Bijak" ? <VideoResults userId={user.id} resultType="kata_bijak"/> : activePage==="Video 16:9" ? <VideoResults userId={user.id} resultType="landscape"/> : activePage==="Ringkasan" ? <section className="content">
        <div className="welcome-row"><div><div className="eyebrow">VIDEO WORKSPACE</div><h1>Selamat datang, <em>{displayName}.</em></h1><p>Ruang kerja pribadi untuk menyiapkan, mengelola, dan menerbitkan video.</p></div><div className="welcome-symbol" aria-hidden="true">✳</div></div>
        <div className="section-heading"><div><span className="eyebrow">PUSAT KENDALI</span><h2>Ringkasan workspace</h2></div><span className="setup-tag"><i /> Tahap pembangunan</span></div>
        <div className="feature-grid">
          <article className="feature-card"><div className="card-icon purple">▣</div><div className="card-kicker">01 / PRODUKSI</div><h3>Studio Video</h3><p>Tempat menyusun video dengan format vertikal 9:16 dan horizontal 16:9.</p><span className="card-state">Akan dibangun</span></article>
          <article className="feature-card"><div className="card-icon orange">♫</div><div className="card-kicker">02 / ASET</div><h3>Musik & Video Latar</h3><p>Kelola koleksi musik dan video latar yang akan digunakan dalam produksi.</p><span className="card-state">Koleksi aset aktif bertahap</span></article>
          <article className="feature-card"><div className="card-icon blue">▤</div><div className="card-kicker">03 / PERSIAPAN</div><h3>Thumbnail</h3><p>Unggah thumbnail sendiri untuk setiap video yang akan diterbitkan.</p><span className="card-state">Akan dibangun</span></article>
          <article className="feature-card"><div className="card-icon green">↗</div><div className="card-kicker">04 / PUBLIKASI</div><h3>Publikasi YouTube</h3><p>Siapkan metadata, unggah video, dan tentukan jadwal tayang pilihanmu.</p><span className="card-state">Akan dibangun</span></article>
        </div>
        <div className="bottom-note"><div className="note-icon">⌁</div><div><strong>{connectionLabel}</strong><p>{databaseStatus==="connected" ? "Aplikasi berhasil menjangkau layanan Supabase." : "Periksa kembali konfigurasi koneksi Supabase."}</p></div></div>
        <div className="bottom-note"><div className="note-icon">✦</div><div><strong>Dibangun tahap demi tahap</strong><p>Fitur dikembangkan bertahap dengan menjaga alur produksi yang sudah berjalan.</p></div></div>
        <footer>GETARAN VIRTUAL <span>•</span> WORKSPACE PRODUKSI VIDEO</footer></section> :
        <section className="content"><div className="eyebrow">DALAM PENGEMBANGAN</div><h1>{activePage}</h1><p className="login-intro">Menu ini akan kita bangun pada tahap berikutnya.</p></section>}
    </main></div>;
}
export default App;