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

const categoryLabels = {
  "REALITA KEHIDUPAN": "REALITA KEHIDUPAN",
  "CINTA DAN LUKA": "CINTA DAN LUKA",
  "MOTIVASI DAN PERJUANGAN": "MOTIVASI DAN PERJUANGAN",
  "KATA BIJAK KEHIDUPAN": "KATA BIJAK KEHIDUPAN",
  Motivasi: "MOTIVASI DAN PERJUANGAN",
  Kehidupan: "REALITA KEHIDUPAN",
  Renungan: "KATA BIJAK KEHIDUPAN"
};

function classifyCategory(text) {
  const value = (text || "").toLocaleLowerCase("id-ID");
  const rules = [
    ["CINTA DAN LUKA", ["cinta", "sayang", "rindu", "mantan", "patah hati", "luka", "kecewa", "selingkuh", "setia", "hubungan", "pasangan", "ditinggalkan", "perasaan", "jatuh hati"]],
    ["MOTIVASI DAN PERJUANGAN", ["semangat", "menyerah", "bangkit", "gagal", "sukses", "mimpi", "usaha", "kerja keras", "berjuang", "perjuangan", "mencoba", "berani", "malas", "kesempatan", "target", "masa depan", "berhasil"]],
    ["REALITA KEHIDUPAN", ["gaji", "tagihan", "dompet", "belanja", "istri", "suami", "rumah tangga", "uang", "tanggal tua", "diskon", "rekening", "pekerjaan", "kantor", "tetangga", "hp", "ponsel", "cicilan", "liburan", "warung", "makan"]],
    ["KATA BIJAK KEHIDUPAN", ["syukur", "bersyukur", "sabar", "ikhlas", "waktu", "menghargai", "kehidupan", "pelajaran", "nasihat", "renungan", "hati", "tenang", "kesabaran", "masa lalu", "penyesalan", "kebaikan"]]
  ];
  let winner = "KATA BIJAK KEHIDUPAN";
  let highest = 0;
  for (const [category, keywords] of rules) {
    const score = keywords.reduce((total, keyword) => total + (value.includes(keyword) ? (keyword.includes(" ") ? 2 : 1) : 0), 0);
    if (score > highest) { winner = category; highest = score; }
  }
  return winner;
}

const navigation = [
  { label: "Dashboard", icon: "⌂" },
  { label: "Identitas Penyanyi AI", icon: "◉" },
  { label: "Produksi Lagu", icon: "♫" },
  { label: "Koleksi Lagu", icon: "▤" },
  { label: "Produksi Video Musik", icon: "▰" },
  { label: "Thumbnail", icon: "▧" },
  { label: "Publikasi YouTube", icon: "↗" },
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
      const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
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
      const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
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
      const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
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
  const [quote, setQuote] = useState("");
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
    setQuote(project.quote_text || "");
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
    setEditingId(""); setTitle(""); setQuote(""); setSubtitleCorrections(""); setTypingSpeed(55); setTextSize(72); setTextColor("cyan"); setTextPosition("center"); setRatio("9:16");
    setMusicId(""); setBackgroundId(""); setThumbnailId("");
    setError(""); setMessage("Form siap untuk proyek baru.");
  }

  async function uploadProductionAsset(type, event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const config = {
      music: { bucket: "gv-music", accept: file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name), max: 50 * 1024 * 1024, label: "musik", idSetter: setMusicId },
      background: { bucket: "gv-backgrounds", accept: file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name), max: 500 * 1024 * 1024, label: "video latar", idSetter: setBackgroundId },
      thumbnail: { bucket: "gv-thumbnails", accept: ["image/jpeg","image/png","image/webp"].includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name), max: 10 * 1024 * 1024, label: "thumbnail", idSetter: setThumbnailId }
    }[type];
    if (!config.accept) { setError("Format file " + config.label + " tidak didukung."); return; }
    if (file.size > config.max) { setError("Ukuran file " + config.label + " melebihi batas."); return; }
    setError(""); setMessage(""); setUploadingAsset(type);
    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || type;
    const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
    const { error: storageError } = await supabase.storage.from(config.bucket).upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (storageError) { setError("Gagal mengunggah " + config.label + ": " + storageError.message); setUploadingAsset(""); return; }
    const { data, error: insertError } = await supabase.from("gv_media_assets").insert({
      user_id: userId, asset_type: type, name: file.name, storage_path: path,
      mime_type: file.type || null, size_bytes: file.size, metadata: { original_name: file.name }
    }).select("id,name,asset_type,storage_path").single();
    if (insertError) {
      await supabase.storage.from(config.bucket).remove([path]);
      setError("File gagal dicatat: " + insertError.message);
    } else {
      setAssets(current => ({ ...current, [type]: [data, ...current[type]] }));
      config.idSetter(data.id);
      setMessage(file.name + " berhasil ditambahkan untuk produksi ini.");
    }
    setUploadingAsset("");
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

  const category = classifyCategory(title + " " + quote);

  async function createProject(event) {
    event.preventDefault();
    if (editingId) { await renderVideo(); return; }
    setError(""); setMessage(""); setRenderedUrl(""); setRenderProgress(0);
    if (!title.trim()) { setError("Masukkan nama proyek terlebih dahulu."); return; }
    if (!musicId || !backgroundId) { setError("Unggah/pilih musik dan video latar terlebih dahulu."); return; }
    if (uploadingAsset) { setError("Tunggu unggahan aset selesai."); return; }
    setSaving(true);
    try {
      const values = {
        user_id: userId, title: title.trim(), quote_text: quote.trim(), category, aspect_ratio: ratio,
        typing_speed_ms: typingSpeed, text_size: textSize, text_color: textColor, text_position: textPosition,
        music_asset_id: musicId, background_asset_id: backgroundId, thumbnail_asset_id: thumbnailId || null,
        project_settings: { editor_version: 1, canvas_ratio: ratio, subtitle_corrections: parseSubtitleCorrections(subtitleCorrections) }, status: "queued"
      };
      const { data: project, error: projectError } = await supabase.from("gv_video_projects")
        .insert(values)
        .select("id,title,quote_text,category,aspect_ratio,status,music_asset_id,background_asset_id,thumbnail_asset_id,typing_speed_ms,text_size,text_color,text_position,output_bucket,output_path,output_duration_seconds,render_error,created_at")
        .single();
      if (projectError) throw projectError;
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
        throw new Error(dispatchError.message);
      }
      setProjects(current => [project, ...current]);
      setRendering(true);
      setRenderProgress(1);
      setMessage("Proses pembuatan MP4 dimulai. Tunggu sampai video selesai.");
    } catch (createError) {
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
    try {
      const { error: projectError } = await supabase.from("gv_video_projects").update({
        title: title.trim(), quote_text: quote.trim(), category, aspect_ratio: ratio,
        typing_speed_ms: typingSpeed, text_size: textSize, text_color: textColor, text_position: textPosition,
        music_asset_id: musicId, background_asset_id: backgroundId, thumbnail_asset_id: thumbnailId || null,
        project_settings: { ...(projects.find(project => project.id === editingId)?.project_settings || {}), editor_version: 1, canvas_ratio: ratio, subtitle_corrections: parseSubtitleCorrections(subtitleCorrections) },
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
        throw new Error(dispatchError.message);
      }
      setRendering(true);
      setRenderProgress(1);
      setProjects(current => current.map(project => project.id === editingId ? {
        ...project, title: title.trim(), quote_text: quote.trim(), category, aspect_ratio: ratio, status: "queued"
      } : project));
      setMessage("Proses pembuatan MP4 dimulai. Kamu bisa menunggu di halaman ini.");
    } catch (renderError) {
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
        <label className="studio-label">Teks / kata-kata<textarea value={quote} onChange={e=>setQuote(e.target.value)} placeholder="Tuliskan kata-kata yang akan ditampilkan dalam video..." rows={5} maxLength={3000} /></label>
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
        <div className="studio-canvas-wrap"><div className={ratio==="9:16" ? "studio-canvas canvas-vertical" : "studio-canvas canvas-horizontal"}><span>{ratio}</span><strong>{title.trim() || "Judul proyek"}</strong><p>{quote.trim() || "Tanpa teks utama — video tetap dapat dibuat."}</p><small>PRATINJAU KONSEP</small></div></div>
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
        <div className="studio-canvas-wrap"><div className={ratio==="9:16" ? "studio-canvas canvas-vertical" : "studio-canvas canvas-horizontal"}>
          <span>{ratio} · KATA BIJAK</span><strong>{title.trim() || "Judul dibuat otomatis"}</strong>
          <p><span className="karaoke-preview-word">Inilah</span> kenyataan yang sering kita lupakan.</p><small>{narrationVoice === "laras-cloned" ? "SUARA KLONING SAYA" : narrationVoice === "id-ID-GadisNeural" ? "SUARA PEREMPUAN" : "SUARA LAKI-LAKI"} · KARAOKE PER KATA</small>
        </div></div>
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

  const categories = [
    "REALITA KEHIDUPAN",
    "CINTA DAN LUKA",
    "MOTIVASI DAN PERJUANGAN",
    "KATA BIJAK KEHIDUPAN"
  ];

  const displayCategory = value => categoryLabels[value] || value || "KATA BIJAK KEHIDUPAN";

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
    if (!window.confirm("Hapus video ini secara permanen?")) return;
    setDeletingId(video.id);
    setError("");
    try {
      const { error: jobsError } = await supabase.from("gv_render_jobs").delete().eq("project_id", video.id).eq("user_id", userId);
      if (jobsError) throw jobsError;
      const childIds = video.project_settings?.shorts_child_ids || [];
      if (childIds.length) {
        const { data: children, error: childrenQueryError } = await supabase.from("gv_video_projects")
          .select("id,output_bucket,output_path").in("id", childIds).eq("user_id", userId);
        if (childrenQueryError) throw childrenQueryError;
        const pathsByBucket = {};
        for (const child of children || []) {
          if (!child.output_path) continue;
          const bucket = child.output_bucket || "gv-rendered-videos";
          pathsByBucket[bucket] = [...(pathsByBucket[bucket] || []), child.output_path];
        }
        for (const [bucket, paths] of Object.entries(pathsByBucket)) {
          const { error: removeError } = await supabase.storage.from(bucket).remove(paths);
          if (removeError) throw removeError;
        }
        const { error: deleteChildrenError } = await supabase.from("gv_video_projects")
          .delete().in("id", childIds).eq("user_id", userId);
        if (deleteChildrenError) throw deleteChildrenError;
      }
      if (video.output_path) {
        const { error: storageError } = await supabase.storage.from(video.output_bucket || "gv-rendered-videos").remove([video.output_path]);
        if (storageError) throw storageError;
      }
      const { error: projectError } = await supabase.from("gv_video_projects").delete().eq("id", video.id).eq("user_id", userId);
      if (projectError) throw projectError;
      setVideos(current => current.filter(item => item.id !== video.id));
      setOpenMenuId("");
    } catch (deleteError) {
      setError("Gagal menghapus video: " + (deleteError?.message || "Kesalahan tidak diketahui"));
    } finally {
      setDeletingId("");
    }
  }

  return <section className="content video-results-content">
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
            : video.videoUrl
              ? <video src={video.videoUrl} muted playsInline preload="metadata" />
              : <div className="video-result-placeholder"><span>GETARAN VIRTUAL</span></div>}
          <span className="video-result-status is-completed">SELESAI</span>
          {video.videoUrl && <span className="video-result-play">▶</span>}
        </a>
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
                <button type="button" className="danger" disabled={deletingId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)} onClick={() => deleteVideo(video)}>
                  {deletingId === video.id ? "Menghapus..." : "⌫ Hapus video"}
                </button>
              </div>}
            </div>
          </div>
          <span className="video-result-category">{displayCategory(video.category)}</span>
          <span>{formatDuration(video.output_duration_seconds)} · {new Date(video.created_at || video.updated_at).toLocaleDateString("id-ID")}</span>
          {video.render_error && <span className="video-result-error">{video.render_error}</span>}
          {video.videoUrl && <button className="video-result-download" type="button"
            onClick={() => downloadMp4Direct(video.videoUrl, video.output_path?.split("/").pop() || (video.title || "video-getaran").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".mp4").catch(error => window.alert(error.message))}>↓ Download MP4</button>}
          {(isKataBijakResults || isLandscapeResults) && video.aspect_ratio === "16:9" && <div className="shorts-folder-panel">
            <button className="shorts-create-button" type="button"
              disabled={shortsBusyId === video.id || ["queued", "processing", "completed"].includes(video.project_settings?.shorts_batch_status) || Number(video.output_duration_seconds || 0) < 110}
              onClick={() => openShortsCropModal(video)}>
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
                  {short.videoUrl && <button type="button" onClick={() => downloadMp4Direct(short.videoUrl, short.output_path?.split("/").pop() || "getaran-short.mp4").catch(error => window.alert(error.message))}>↓ Unduh</button>}
                  <button type="button" className="danger" disabled={deletingId === short.id} onClick={() => deleteShort(video, short)}>{deletingId === short.id ? "Menghapus..." : "Hapus Short"}</button>
                </div>
              </div>)}
            </div>}
          </div>}
        </div>
      </article>)}</div>}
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


const defaultArtistProfile = {
  artist_name: "Penyanyi AI GETARAN",
  voice_gender: "Pria",
  voice_character: "Lembut, dalam, romantis",
  primary_genre: "Dangdut koplo modern",
  genre_notes: "Dangdut koplo modern dengan sentuhan pop melodius, ritme enerjik, dan nuansa romantis.",
  vocal_direction: "Suara pria dewasa yang lembut dan dalam, hangat, romantis, artikulasi jelas, penghayatan emosional, tidak terlalu agresif, dengan cengkok dangdut yang halus.",
  identity_prompt: "Male Indonesian singer with a consistent soft, deep, warm and romantic voice. Modern dangdut koplo style with melodic pop influence, expressive but controlled emotion, clear Indonesian diction, smooth subtle dangdut ornaments, rich low-mid register. Keep the same vocal identity, tone, timbre and singing personality across every song."
};

function ArtistIdentity({ userId }) {
  const [profile, setProfile] = useState(defaultArtistProfile);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      setLoading(true); setError("");
      const { data, error: queryError } = await supabase.from("gv_artist_profiles")
        .select("artist_name,voice_gender,voice_character,primary_genre,genre_notes,vocal_direction,identity_prompt")
        .eq("user_id", userId).maybeSingle();
      if (!active) return;
      if (queryError) setError("Gagal memuat identitas: " + queryError.message);
      else if (data) setProfile({ ...defaultArtistProfile, ...data });
      setLoading(false);
    }
    loadProfile();
    return () => { active = false; };
  }, [userId]);

  function updateField(field, value) {
    setProfile(current => ({ ...current, [field]: value }));
    setMessage("");
  }

  function buildIdentityPrompt() {
    const prompt = `Consistent Indonesian male singer named ${profile.artist_name}. Voice identity: ${profile.voice_character}. Vocal direction: ${profile.vocal_direction}. Main genre: ${profile.primary_genre}. Musical style: ${profile.genre_notes}. Keep exactly the same singer identity, vocal timbre, tone, register, pronunciation and singing personality across every song. Do not change to another singer or vocal character.`;
    updateField("identity_prompt", prompt);
  }

  async function saveProfile(event) {
    event.preventDefault();
    setSaving(true); setMessage(""); setError("");
    const payload = { ...profile, user_id: userId, is_default: true, updated_at: new Date().toISOString() };
    const { error: saveError } = await supabase.from("gv_artist_profiles")
      .upsert(payload, { onConflict: "user_id" });
    if (saveError) setError("Gagal menyimpan identitas: " + saveError.message);
    else setMessage("Identitas penyanyi berhasil disimpan dan siap digunakan untuk produksi lagu berikutnya.");
    setSaving(false);
  }

  return <section className="content artist-identity-content">
    <div className="artist-page-heading">
      <div><div className="eyebrow">KARAKTER VOKAL UTAMA</div><h1>Identitas <em>Penyanyi AI.</em></h1>
        <p>Simpan satu karakter penyanyi utama agar warna suara dan gaya vokalnya konsisten di setiap lagu.</p></div>
      <div className="artist-mark">♫</div>
    </div>
    {error && <div className="music-message error">{error}</div>}
    {message && <div className="music-message success">{message}</div>}
    {loading ? <div className="music-empty">Memuat identitas penyanyi...</div> : <form className="artist-profile-form" onSubmit={saveProfile}>
      <div className="artist-profile-grid">
        <div className="artist-form-card">
          <div className="artist-card-kicker">01 / PROFIL PENYANYI</div>
          <h2>Karakter utama</h2>
          <label>Nama panggung / nama penyanyi</label>
          <input value={profile.artist_name} onChange={e => updateField("artist_name", e.target.value)} required />
          <div className="artist-two-fields">
            <div><label>Jenis suara</label><select value={profile.voice_gender} onChange={e => updateField("voice_gender", e.target.value)}><option>Pria</option><option>Wanita</option></select></div>
            <div><label>Karakter suara</label><input value={profile.voice_character} onChange={e => updateField("voice_character", e.target.value)} required /></div>
          </div>
          <label>Genre utama</label>
          <input value={profile.primary_genre} onChange={e => updateField("primary_genre", e.target.value)} required />
          <label>Warna musik / ciri khas genre</label>
          <textarea rows="3" value={profile.genre_notes} onChange={e => updateField("genre_notes", e.target.value)} />
          <label>Arahan vokal</label>
          <textarea rows="4" value={profile.vocal_direction} onChange={e => updateField("vocal_direction", e.target.value)} />
        </div>
        <div className="artist-form-card artist-prompt-card">
          <div className="artist-card-kicker">02 / KUNCI KONSISTENSI SUARA</div>
          <h2>Prompt identitas tetap</h2>
          <p>Prompt ini menjadi acuan karakter penyanyi saat menyiapkan lagu di AceMusic. Simpan dan gunakan kembali pada setiap produksi.</p>
          <textarea className="artist-identity-prompt" rows="12" value={profile.identity_prompt} onChange={e => updateField("identity_prompt", e.target.value)} required />
          <button className="artist-secondary-button" type="button" onClick={buildIdentityPrompt}>↻ Susun prompt dari profil</button>
          <div className="artist-prompt-tip"><strong>Catatan konsistensi</strong><span>Gunakan identitas vokal yang sama pada setiap lagu. Hasil suara tetap bergantung pada kemampuan dan pengaturan model di AceMusic.</span></div>
        </div>
      </div>
      <div className="artist-save-row">
        <div><strong>Identitas utama GETARAN</strong><span>Profil ini disimpan di akun dan dapat dipakai ulang untuk lagu berikutnya.</span></div>
        <button className="artist-save-button" type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Identitas Penyanyi"}</button>
      </div>
    </form>}
  </section>;
}


function SongProduction({ userId }) {
  const blank = { title:"", theme:"", mood:"Romantis", tempo:"Menengah", arrangement:"Dangdut koplo modern dengan sentuhan pop melodius", language:"Bahasa Indonesia", lyrics:"", music_prompt:"" };
  const [form,setForm]=useState(blank);
  const [artist,setArtist]=useState(null);
  const [drafts,setDrafts]=useState([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [editingId,setEditingId]=useState(null);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [copyState,setCopyState]=useState("");

  useEffect(()=>{
    let active=true;
    async function load(){
      setLoading(true);setError("");
      const [artistResult,draftResult]=await Promise.all([
        supabase.from("gv_artist_profiles").select("artist_name,voice_gender,voice_character,primary_genre,genre_notes,vocal_direction,identity_prompt").eq("user_id",userId).maybeSingle(),
        supabase.from("gv_song_drafts").select("id,title,theme,mood,tempo,arrangement,language,lyrics,music_prompt,status,created_at,updated_at").eq("user_id",userId).order("updated_at",{ascending:false})
      ]);
      if(!active)return;
      if(artistResult.error)setError("Gagal memuat identitas penyanyi: "+artistResult.error.message);
      else setArtist(artistResult.data||null);
      if(draftResult.error)setError("Gagal memuat draft lagu: "+draftResult.error.message);
      else setDrafts((draftResult.data||[]).map(draft=>({...draft,music_prompt:normalizeSavedStyle(draft.music_prompt)})));
      setLoading(false);
    }
    load();
    return ()=>{active=false;};
  },[userId]);

  function normalizeSavedStyle(value){
    const raw=(value||"").trim();
    if(!raw.includes("LYRICS:"))return raw;
    const identityStart=raw.indexOf("SINGER IDENTITY — KEEP CONSISTENT:");
    const lyricsStart=raw.indexOf("\\nLYRICS:");
    if(identityStart<0||lyricsStart<0)return raw;
    let style=raw.slice(identityStart,lyricsStart).trim();
    style=style.replace(/\\nSONG STRUCTURE:[\\s\\S]*?(?=\\nPRODUCTION NOTES:|$)/,"");
    return style.trim();
  }
  function change(field,value){setForm(current=>({...current,[field]:value}));setMessage("");}
  function makePrompt(){
    if(!artist){setError("Simpan Identitas Penyanyi AI terlebih dahulu agar karakter vokal tetap dapat dimasukkan.");return;}
    if(!form.title.trim()){setError("Isi judul lagu terlebih dahulu.");return;}
    const singer = artist.identity_prompt || `Indonesian ${artist.voice_gender||"male"} singer with ${artist.voice_character||"soft, deep and romantic"} voice. Main genre: ${artist.primary_genre||"modern dangdut koplo"}. ${artist.vocal_direction||""}`;
    const prompt = [
      "MUSIC STYLE FOR ACEMUSIC",
      "Song title: "+form.title.trim(),
      "Language: "+form.language,
      "Theme and emotional direction: "+(form.theme.trim()||"Create an emotional, relatable story that fits the song title."),
      "Mood: "+form.mood,
      "Tempo: "+form.tempo,
      "Main genre: "+(artist.primary_genre||"Modern dangdut koplo"),
      "Arrangement: "+form.arrangement,
      "SINGER IDENTITY — KEEP CONSISTENT:",
      singer,
      "VOCAL PERFORMANCE: Clear Indonesian pronunciation, expressive storytelling, natural phrasing, memorable melodic hooks, polished studio recording. Keep the same singer identity, vocal tone, timbre and singing personality throughout the entire song.",
      "PRODUCTION NOTES: Balanced modern arrangement, warm bass, tight koplo percussion, melodic keyboard and guitar accents, clean mix, vocals upfront. Keep the arrangement musical and supportive of the lyrics. Avoid changing the singer's voice identity."
    ].join("\\n");
    change("music_prompt",prompt);setError("");setMessage("Style musik AceMusic berhasil disusun. Salin Style ke kolom Style dan salin lirik ke kolom Lyrics di AceMusic.");
  }
  async function copyText(value,label){
    if(!value){setError("Belum ada teks yang bisa disalin.");return;}
    try{await navigator.clipboard.writeText(value);setCopyState(label);setTimeout(()=>setCopyState(""),1800);}
    catch(e){setError("Clipboard tidak tersedia di browser ini. Pilih dan salin teks secara manual.");}
  }
  async function saveDraft(){
    if(!form.title.trim()){setError("Judul lagu wajib diisi.");return;}
    setSaving(true);setError("");setMessage("");
    const payload={...form,title:form.title.trim(),user_id:userId,updated_at:new Date().toISOString()};
    const query=editingId
      ? supabase.from("gv_song_drafts").update(payload).eq("id",editingId).eq("user_id",userId).select("id").single()
      : supabase.from("gv_song_drafts").insert(payload).select("id").single();
    const {data,error:saveError}=await query;
    if(saveError)setError("Draft gagal disimpan: "+saveError.message);
    else{
      setEditingId(data.id);setMessage("Draft lagu berhasil disimpan.");
      const {data:rows,error:loadError}=await supabase.from("gv_song_drafts").select("id,title,theme,mood,tempo,arrangement,language,lyrics,music_prompt,status,created_at,updated_at").eq("user_id",userId).order("updated_at",{ascending:false});
      if(!loadError)setDrafts((rows||[]).map(draft=>({...draft,music_prompt:normalizeSavedStyle(draft.music_prompt)})));
    }
    setSaving(false);
  }
  function openDraft(draft){
    setForm({title:draft.title||"",theme:draft.theme||"",mood:draft.mood||"Romantis",tempo:draft.tempo||"Menengah",arrangement:draft.arrangement||"",language:draft.language||"Bahasa Indonesia",lyrics:draft.lyrics||"",music_prompt:normalizeSavedStyle(draft.music_prompt||"")});
    setEditingId(draft.id);setMessage("Draft "+draft.title+" dibuka.");setError("");
  }
  async function deleteDraft(draft){
    if(!window.confirm('Hapus draft lagu "'+draft.title+'" ?'))return;
    const {error:deleteError}=await supabase.from("gv_song_drafts").delete().eq("id",draft.id).eq("user_id",userId);
    if(deleteError)setError("Draft gagal dihapus: "+deleteError.message);
    else{setDrafts(current=>current.filter(item=>item.id!==draft.id));if(editingId===draft.id){setForm(blank);setEditingId(null);}setMessage("Draft lagu berhasil dihapus.");}
  }
  function newDraft(){setForm(blank);setEditingId(null);setMessage("");setError("");}
  return <section className="content song-production-content">
    <div className="music-heading song-production-heading"><div><div className="eyebrow">RUANG KREASI ORIGINAL</div><h1>Produksi <em>Lagu.</em></h1><p>Siapkan lirik dan Style Musik secara terpisah, mengikuti kolom Custom di AceMusic.</p></div><div className="song-heading-mark">♫</div></div>
    <div className="song-workflow"><span className="song-step active">01 <b>Materi lagu</b></span><i>→</i><span className="song-step active">02 <b>Lyrics &amp; Style</b></span><i>→</i><span className="song-step">03 <b>Produksi audio</b></span></div>
    {error&&<div className="music-message error">{error}</div>}{message&&<div className="music-message success">{message}</div>}
    {loading?<div className="music-empty">Memuat ruang produksi...</div>:<>
      <div className="song-artist-strip">
        <div className="song-artist-icon">◉</div><div><span>IDENTITAS VOKAL AKTIF</span><strong>{artist?.artist_name||"Identitas penyanyi belum disimpan"}</strong><small>{artist?artist.voice_character+" · "+artist.primary_genre:"Buka menu Identitas Penyanyi AI dan simpan profil terlebih dahulu."}</small></div>
        <span className={artist?"song-ready":"song-not-ready"}>{artist?"TERHUBUNG":"BELUM SIAP"}</span>
      </div>
      <div className="song-editor-grid">
        <div className="song-editor-card">
          <div className="song-card-top"><div><span>01 / MATERI LAGU</span><h2>Konsep &amp; Lyrics</h2></div><button type="button" className="song-new-button" onClick={newDraft}>＋ Draft baru</button></div>
          <label>Judul lagu</label><input className="song-field" value={form.title} onChange={e=>change("title",e.target.value)} placeholder="Contoh: Cinta yang Tak Pernah Usai" />
          <label>Cerita / tema lagu</label><textarea className="song-field" rows="3" value={form.theme} onChange={e=>change("theme",e.target.value)} placeholder="Ceritakan pesan utama, tokoh, suasana, atau kisah yang ingin disampaikan..." />
          <div className="song-field-pair">
            <div><label>Nuansa lagu</label><select className="song-field" value={form.mood} onChange={e=>change("mood",e.target.value)}>{["Romantis","Sedih dan menyentuh","Bahagia","Semangat","Patah hati","Rindu","Syahdu","Penuh harapan"].map(v=><option key={v}>{v}</option>)}</select></div>
            <div><label>Tempo</label><select className="song-field" value={form.tempo} onChange={e=>change("tempo",e.target.value)}>{["Lambat","Menengah","Cepat"].map(v=><option key={v}>{v}</option>)}</select></div>
          </div>
          <label>Gaya aransemen</label><input className="song-field" value={form.arrangement} onChange={e=>change("arrangement",e.target.value)} />
          <label>Bahasa lirik</label><select className="song-field" value={form.language} onChange={e=>change("language",e.target.value)}><option>Bahasa Indonesia</option><option>Bahasa Jawa</option><option>Indonesia dan Jawa</option><option>Bahasa Melayu</option></select>
          <label>Lyrics — tempel ke kolom Lyrics AceMusic</label><textarea className="song-field song-lyrics-field" rows="14" value={form.lyrics} onChange={e=>change("lyrics",e.target.value)} placeholder={"[Intro]\n\n[Verse 1]\nTuliskan bait pertama di sini...\n\n[Chorus]\nTuliskan bagian reff yang mudah diingat...\n\n[Verse 2]\n\n[Bridge]\n\n[Outro]"} />
          <div className="song-lyrics-footer"><span>{form.lyrics.trim()?form.lyrics.trim().split(/\s+/).length:0} kata · Salin ke kolom Lyrics AceMusic</span><button type="button" onClick={()=>copyText(form.lyrics,"Lirik tersalin")}> {copyState==="Lirik tersalin"?"✓ Lirik tersalin":"Salin Lyrics"} </button></div>
          <div className="song-form-actions"><button type="button" className="song-save-draft" onClick={saveDraft} disabled={saving}>{saving?"Menyimpan...":editingId?"Perbarui draft":"Simpan draft lagu"}</button><button type="button" className="song-build-prompt" onClick={makePrompt}>Susun Style AceMusic ↗</button></div>
        </div>
        <div className="song-prompt-column">
          <div className="song-editor-card song-prompt-card">
            <div className="song-card-top"><div><span>02 / KOLOM STYLE ACEMUSIC</span><h2>Style Musik</h2></div><div className="song-prompt-icon">✦</div></div>
            <p className="song-prompt-intro">Style dibuat terpisah dari lirik. Identitas vokal dan genre utama penyanyi otomatis dimasukkan di sini.</p>
            <textarea className="song-field song-prompt-output" rows="16" value={form.music_prompt} onChange={e=>change("music_prompt",e.target.value)} placeholder="Klik Susun Style AceMusic. Hasilnya disalin ke kolom Style di AceMusic Custom." />
            <button type="button" className="song-copy-prompt" onClick={()=>copyText(form.music_prompt,"Style tersalin")}>{copyState==="Style tersalin"?"✓ Style tersalin":"Salin Style Musik"}</button>
            <div className="song-acemusic-note"><strong>Langkah di AceMusic Custom</strong><ol><li>Salin lirik dari tombol Salin Lyrics, lalu tempel ke kolom Lyrics.</li><li>Salin arahan musik dari tombol Salin Style Musik, lalu tempel ke kolom Style.</li><li>Periksa kembali kedua kolom, kemudian klik Generate / Hasilkan.</li><li>Dengarkan hasilnya. Jika cocok, unduh audio lalu unggah ke Koleksi Lagu GETARAN.</li></ol><small>GETARAN menyiapkan Lyrics dan Style. Pembuatan audio tetap dilakukan langsung di AceMusic.</small></div>
          </div>
          <div className="song-editor-card song-drafts-card">
            <div className="song-card-top"><div><span>03 / ARSIP KREASI</span><h2>Draft tersimpan</h2></div><span className="song-draft-count">{drafts.length}</span></div>
            {drafts.length===0?<div className="song-draft-empty">Belum ada draft. Simpan konsep lagu agar bisa dilanjutkan nanti.</div>:<div className="song-draft-list">{drafts.map(draft=><div className={"song-draft-row"+(editingId===draft.id?" selected":"")} key={draft.id}><button type="button" className="song-draft-open" onClick={()=>openDraft(draft)}><strong>{draft.title}</strong><span>{draft.mood} · {draft.tempo} · {new Date(draft.updated_at).toLocaleDateString("id-ID")}</span></button><button type="button" className="song-draft-delete" onClick={()=>deleteDraft(draft)} aria-label={"Hapus "+draft.title}>×</button></div>)}</div>}
          </div>
        </div>
      </div>
    </>}
  </section>;
}


function MusicVideoProduction({ userId }) {
  const blank = { title:"", song_asset_id:"", visual_concept:"", visual_style:"Cinematic realistis", aspect_ratio:"16:9", target_platform:"YouTube", video_prompt:"" };
  const [form,setForm]=useState(blank);
  const [songs,setSongs]=useState([]);
  const [projects,setProjects]=useState([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [editingId,setEditingId]=useState(null);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [previewUrl,setPreviewUrl]=useState("");
  const [previewProject,setPreviewProject]=useState("");

  async function loadAll(){
    setLoading(true);setError("");
    const [songResult,projectResult]=await Promise.all([
      supabase.from("gv_media_assets").select("id,name,storage_path,mime_type,size_bytes,created_at").eq("user_id",userId).eq("asset_type","music").order("created_at",{ascending:false}),
      supabase.from("gv_music_video_projects").select("*").eq("user_id",userId).order("updated_at",{ascending:false})
    ]);
    if(songResult.error)setError("Gagal memuat koleksi lagu: "+songResult.error.message);else setSongs(songResult.data||[]);
    if(projectResult.error)setError("Gagal memuat proyek video: "+projectResult.error.message);else setProjects(projectResult.data||[]);
    setLoading(false);
  }
  useEffect(()=>{loadAll();},[userId]);

  function change(field,value){setForm(current=>({...current,[field]:value}));setMessage("");}
  function newProject(){setForm(blank);setEditingId(null);setPreviewUrl("");setPreviewProject("");setError("");setMessage("");}
  function makePrompt(){
    if(!form.title.trim()){setError("Isi judul video musik terlebih dahulu.");return;}
    if(!form.song_asset_id){setError("Pilih lagu dari Koleksi Lagu terlebih dahulu.");return;}
    if(!form.visual_concept.trim()){setError("Ceritakan konsep visual video musiknya terlebih dahulu.");return;}
    const song=songs.find(item=>item.id===form.song_asset_id);
    const ratio=form.aspect_ratio==="16:9"?"horizontal widescreen 16:9 landscape composition":"vertical 9:16 portrait composition";
    const prompt=[
      "Create an original music video for the song titled \""+form.title.trim()+"\".",
      "Audio reference: use the provided song \""+(song?.name||"selected original song")+"\" as the exact soundtrack. Match visual cuts, pacing, emotion and transitions to the music. Do not create or replace the song audio.",
      "Visual concept: "+form.visual_concept.trim(),
      "Visual style: "+form.visual_style+".",
      "Frame and composition: "+ratio+". Keep the main subject and important action safely inside the frame. Avoid cropped faces, hands or important objects.",
      "Storytelling: create a coherent visual sequence with a clear opening, emotional development and satisfying ending. Use varied cinematic shots, natural movement, consistent characters, realistic lighting and polished color grading.",
      "If people appear, portray Indonesian people with natural Indonesian appearance, wardrobe and environments appropriate to the story.",
      "Continuity: keep character appearance, wardrobe, location and lighting consistent between shots. Avoid flicker, warped anatomy, duplicate people, random text, logos, watermarks and abrupt unrelated scene changes.",
      "Deliver a clean, high-quality music video suitable for "+form.target_platform+". The visuals must support the lyrics and emotion without displaying unrequested subtitles or captions."
    ].join("\n\n");
    change("video_prompt",prompt);setError("");setMessage("Prompt video musik berhasil disusun. Salin prompt ini ke aplikasi video AI pilihanmu.");
  }
  async function saveProject(){
    if(!form.title.trim()){setError("Judul proyek wajib diisi.");return;}
    setSaving(true);setError("");setMessage("");
    const payload={user_id:userId,title:form.title.trim(),song_asset_id:form.song_asset_id||null,visual_concept:form.visual_concept,visual_style:form.visual_style,aspect_ratio:form.aspect_ratio,target_platform:form.target_platform,video_prompt:form.video_prompt,status:editingId?(projects.find(p=>p.id===editingId)?.status||"draft"):"draft",updated_at:new Date().toISOString()};
    const result=editingId
      ? await supabase.from("gv_music_video_projects").update(payload).eq("id",editingId).eq("user_id",userId).select().single()
      : await supabase.from("gv_music_video_projects").insert(payload).select().single();
    if(result.error)setError("Gagal menyimpan proyek: "+result.error.message);
    else{setEditingId(result.data.id);setMessage("Proyek video musik berhasil disimpan.");await loadAll();}
    setSaving(false);
  }
  function openProject(project){
    setEditingId(project.id);
    setForm({title:project.title||"",song_asset_id:project.song_asset_id||"",visual_concept:project.visual_concept||"",visual_style:project.visual_style||"Cinematic realistis",aspect_ratio:project.aspect_ratio||"16:9",target_platform:project.target_platform||"YouTube",video_prompt:project.video_prompt||""});
    setPreviewUrl("");setPreviewProject("");setError("");setMessage("Proyek dibuka untuk diedit.");
  }
  async function copyPrompt(){
    if(!form.video_prompt.trim()){setError("Susun prompt terlebih dahulu.");return;}
    try{await navigator.clipboard.writeText(form.video_prompt);setMessage("Prompt berhasil disalin.");}catch(e){setError("Clipboard tidak tersedia di browser ini.");}
  }
  async function uploadVideo(event){
    const file=event.target.files?.[0];event.target.value="";
    if(!file)return;
    if(!editingId){setError("Simpan proyek terlebih dahulu sebelum mengunggah hasil video.");return;}
    if(!(file.type.startsWith("video/")||/\.(mp4|mov|webm|m4v)$/i.test(file.name))){setError("Pilih video MP4, MOV, WEBM, atau M4V.");return;}
    if(file.size>2*1024*1024*1024){setError("Ukuran video maksimal 2 GB.");return;}
    setUploading(true);setError("");setMessage("");
    const path=userId+"/"+crypto.randomUUID()+"-"+file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"-");
    const {error:uploadError}=await supabase.storage.from("gv-videos").upload(path,file,{contentType:file.type||"video/mp4",upsert:false});
    if(uploadError){setError("Gagal mengunggah video: "+uploadError.message);setUploading(false);return;}
    const {data:updateData,error:updateError}=await supabase.from("gv_music_video_projects").update({video_storage_path:path,video_file_name:file.name,video_mime_type:file.type||"video/mp4",video_size_bytes:file.size,status:"uploaded",updated_at:new Date().toISOString()}).eq("id",editingId).eq("user_id",userId).select().single();
    if(updateError){await supabase.storage.from("gv-videos").remove([path]);setError("Video terunggah tetapi catatan proyek gagal diperbarui: "+updateError.message);}
    else{const old=projects.find(p=>p.id===editingId)?.video_storage_path;if(old)await supabase.storage.from("gv-videos").remove([old]);setMessage("Hasil video berhasil diunggah dan ditautkan ke proyek.");await loadAll();}
    setUploading(false);
  }
  async function previewVideo(project){
    if(!project.video_storage_path)return;
    const {data,error:signError}=await supabase.storage.from("gv-videos").createSignedUrl(project.video_storage_path,3600);
    if(signError){setError("Tidak dapat membuka video: "+signError.message);return;}
    setPreviewUrl(data.signedUrl);setPreviewProject(project.id);
  }
  async function deleteProject(project){
    if(!window.confirm('Hapus proyek "'+project.title+'" beserta video hasil unggahannya?'))return;
    setError("");setMessage("");
    if(project.video_storage_path){const {error:removeError}=await supabase.storage.from("gv-videos").remove([project.video_storage_path]);if(removeError){setError("Gagal menghapus file video: "+removeError.message);return;}}
    const {error:deleteError}=await supabase.from("gv_music_video_projects").delete().eq("id",project.id).eq("user_id",userId);
    if(deleteError)setError("Gagal menghapus proyek: "+deleteError.message);
    else{if(editingId===project.id)newProject();setMessage("Proyek berhasil dihapus.");await loadAll();}
  }
  const selectedSong=songs.find(song=>song.id===form.song_asset_id);
  return <section className="content music-video-content">
    <div className="music-video-heading"><div><div className="eyebrow">TAHAP 04 / VISUALISASI LAGU</div><h1>Produksi Video <em>Musik.</em></h1><p>Pilih lagu, rancang konsep visual, susun prompt, lalu unggah hasil video dari aplikasi AI pilihanmu.</p></div><div className="music-video-mark">▰</div></div>
    <div className="music-video-steps"><span className="active">01 Pilih lagu</span><span>02 Konsep visual</span><span>03 Buat di AI video</span><span>04 Unggah hasil</span></div>
    {message&&<div className="music-video-message success">{message}</div>}{error&&<div className="music-video-message error">{error}</div>}
    <div className="music-video-grid">
      <div className="music-video-editor">
        <div className="music-video-card">
          <div className="music-video-card-title"><div><span>EDITOR PROYEK</span><h2>{editingId?"Edit proyek video":"Proyek video baru"}</h2></div><button type="button" onClick={newProject}>＋ Proyek baru</button></div>
          <label>Judul proyek video</label><input className="song-field" value={form.title} onChange={e=>change("title",e.target.value)} placeholder="Contoh: Cinta di Ujung Senja"/>
          <label>Lagu dari Koleksi Lagu</label><select className="song-field" value={form.song_asset_id} onChange={e=>change("song_asset_id",e.target.value)}><option value="">Pilih lagu...</option>{songs.map(song=><option key={song.id} value={song.id}>{song.name}</option>)}</select>
          {!songs.length&&<div className="music-video-help">Koleksi lagu masih kosong. Unggah hasil audio dari AceMusic melalui menu Koleksi Lagu terlebih dahulu.</div>}
          {selectedSong&&<div className="music-video-selected-song">♫ <span>{selectedSong.name}</span><small>{(selectedSong.size_bytes/1024/1024).toFixed(1)} MB</small></div>}
          <label>Konsep cerita / visual</label><textarea className="song-field music-video-concept" value={form.visual_concept} onChange={e=>change("visual_concept",e.target.value)} placeholder="Ceritakan suasana, alur cerita, lokasi, karakter, dan adegan yang ingin ditampilkan..."/>
          <div className="song-field-pair">
            <div><label>Gaya visual</label><select className="song-field" value={form.visual_style} onChange={e=>change("visual_style",e.target.value)}>{["Cinematic realistis","Romantis sinematik","Kehidupan pedesaan Indonesia","Storytelling film pendek","Performance panggung musik","Animasi 3D artistik"].map(v=><option key={v}>{v}</option>)}</select></div>
            <div><label>Rasio video</label><select className="song-field" value={form.aspect_ratio} onChange={e=>change("aspect_ratio",e.target.value)}><option>16:9</option><option>9:16</option></select></div>
          </div>
          <label>Platform tujuan</label><select className="song-field" value={form.target_platform} onChange={e=>change("target_platform",e.target.value)}><option>YouTube</option><option>YouTube Shorts</option><option>TikTok</option><option>Instagram Reels</option></select>
          <div className="music-video-actions"><button type="button" className="music-video-save" disabled={saving} onClick={saveProject}>{saving?"Menyimpan...":"Simpan proyek"}</button><button type="button" className="music-video-generate" onClick={makePrompt}>Susun prompt video</button></div>
        </div>
        <div className="music-video-card music-video-output-card">
          <div className="music-video-card-title"><div><span>PROMPT VIDEO AI</span><h2>Prompt siap digunakan</h2></div><span className="music-video-ai-tag">FLOW / AI VIDEO</span></div>
          <p className="music-video-intro">Prompt ini bisa disalin ke Flow atau aplikasi video AI lain. GETARAN menyiapkan prompt dan menyimpan proyek; proses render dilakukan di aplikasi video AI.</p>
          <textarea className="song-field music-video-prompt" value={form.video_prompt} onChange={e=>change("video_prompt",e.target.value)} placeholder="Klik Susun prompt video setelah mengisi judul, lagu, dan konsep visual..."/>
          <button type="button" className="music-video-copy" onClick={copyPrompt}>Salin prompt video</button>
        </div>
      </div>
      <aside className="music-video-library">
        <div className="music-video-card">
          <div className="music-video-card-title"><div><span>ARSIP PRODUKSI</span><h2>Proyek tersimpan</h2></div><strong>{projects.length}</strong></div>
          {loading?<div className="music-video-empty">Memuat proyek...</div>:!projects.length?<div className="music-video-empty">Belum ada proyek video musik. Simpan proyek pertamamu di sini.</div>:
            <div className="music-video-project-list">{projects.map(project=><article className={"music-video-project "+(editingId===project.id?"selected":"")} key={project.id}>
              <button type="button" className="music-video-project-open" onClick={()=>openProject(project)}><strong>{project.title}</strong><span>{project.aspect_ratio} · {project.target_platform}</span><small>{project.status==="uploaded"?"Video sudah diunggah":"Draft proyek"}</small></button>
              {project.video_storage_path&&<button type="button" className="music-video-mini" onClick={()=>previewVideo(project)}>▶</button>}
              <button type="button" className="music-video-delete" onClick={()=>deleteProject(project)}>×</button>
              {previewProject===project.id&&previewUrl&&<video className="music-video-preview" src={previewUrl} controls playsInline/>}
            </article>)}</div>}
          {editingId&&<div className="music-video-upload-area"><label className={uploading?"disabled":""}>＋ {uploading?"Mengunggah video...":"Unggah hasil video"}<input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v" disabled={uploading} onChange={uploadVideo}/></label><small>Simpan proyek terlebih dahulu. MP4, MOV, WEBM, atau M4V · Maksimal 2 GB.</small></div>}
          <button type="button" className="music-video-refresh" onClick={loadAll}>Muat ulang daftar</button>
        </div>
      </aside>
    </div>
    <div className="music-video-note"><strong>Catatan alur kerja</strong><p>Audio lagu tetap berasal dari AceMusic. Gunakan prompt di atas pada Flow atau alat video AI lain, lalu unggah hasil akhirnya ke proyek ini. File video disimpan privat di akunmu.</p></div>
  </section>;
}



function MusicThumbnailStudio({ userId }) {
  const blank={title:"",video_project_id:"",overlay_text:"",visual_concept:"",visual_style:"Cinematic realistis",aspect_ratio:"16:9",image_prompt:""};
  const [form,setForm]=useState(blank);
  const [projects,setProjects]=useState([]);
  const [items,setItems]=useState([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [editingId,setEditingId]=useState(null);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");

  async function loadAll(){
    setLoading(true);setError("");
    const [projectResult,itemResult]=await Promise.all([
      supabase.from("gv_music_video_projects").select("id,title,aspect_ratio").eq("user_id",userId).order("updated_at",{ascending:false}),
      supabase.from("gv_music_thumbnails").select("*").eq("user_id",userId).order("updated_at",{ascending:false})
    ]);
    if(projectResult.error)setError("Gagal memuat proyek video: "+projectResult.error.message);else setProjects(projectResult.data||[]);
    if(itemResult.error)setError("Gagal memuat thumbnail: "+itemResult.error.message);
    else{
      const rows=await Promise.all((itemResult.data||[]).map(async item=>{
        if(!item.image_storage_path)return {...item,preview_url:""};
        const {data}=await supabase.storage.from("gv-thumbnails").createSignedUrl(item.image_storage_path,3600);
        return {...item,preview_url:data?.signedUrl||""};
      }));
      setItems(rows);
    }
    setLoading(false);
  }
  useEffect(()=>{loadAll();},[userId]);
  function change(field,value){setForm(current=>({...current,[field]:value}));setMessage("");}
  function newItem(){setForm(blank);setEditingId(null);setError("");setMessage("");}
  function buildPrompt(){
    if(!form.title.trim()){setError("Isi judul thumbnail terlebih dahulu.");return;}
    if(!form.visual_concept.trim()){setError("Isi konsep visual thumbnail terlebih dahulu.");return;}
    const ratio=form.aspect_ratio==="16:9"?"16:9 landscape YouTube thumbnail, 1280x720 composition":"9:16 vertical portrait cover, 1080x1920 composition";
    const prompt=[
      "Create a striking, professional music thumbnail for an original Indonesian song titled \""+form.title.trim()+"\".",
      "Visual concept: "+form.visual_concept.trim(),
      "Art direction: "+form.visual_style+". "+ratio+".",
      "Composition: one clear dominant focal subject, expressive emotion, cinematic lighting, rich but tasteful contrast, premium color grading, clean background separation, carefully balanced negative space and strong visual hierarchy. Make the subject large and instantly recognizable even at small mobile preview size.",
      form.overlay_text.trim()?"Include the exact Indonesian title text \""+form.overlay_text.trim()+"\" as a large, highly legible typographic element. Spell every character exactly. Use bold elegant typography with strong contrast; do not add any other words.":"Do not include any text, letters, logos, labels, watermarks or typography.",
      "If people appear, portray Indonesian people with natural Indonesian appearance and wardrobe suitable for the story. Keep anatomy realistic and facial expressions natural.",
      "Avoid clutter, tiny details, excessive decorative elements, distorted faces, extra fingers, duplicate subjects, misspelled text, platform logos and watermarks. The finished image should look like an eye-catching official music release artwork."
    ].join("\n\n");
    change("image_prompt",prompt);setError("");setMessage("Prompt thumbnail berhasil disusun. Salin prompt ke aplikasi pembuat gambar pilihanmu.");
  }
  async function saveItem(){
    if(!form.title.trim()){setError("Judul thumbnail wajib diisi.");return;}
    setSaving(true);setError("");setMessage("");
    const payload={user_id:userId,video_project_id:form.video_project_id||null,title:form.title.trim(),overlay_text:form.overlay_text,visual_concept:form.visual_concept,visual_style:form.visual_style,aspect_ratio:form.aspect_ratio,image_prompt:form.image_prompt,updated_at:new Date().toISOString()};
    const result=editingId
      ?await supabase.from("gv_music_thumbnails").update(payload).eq("id",editingId).eq("user_id",userId).select().single()
      :await supabase.from("gv_music_thumbnails").insert(payload).select().single();
    if(result.error)setError("Gagal menyimpan thumbnail: "+result.error.message);
    else{setEditingId(result.data.id);setMessage("Proyek thumbnail berhasil disimpan.");await loadAll();}
    setSaving(false);
  }
  async function copyPrompt(){
    if(!form.image_prompt.trim()){setError("Susun prompt thumbnail terlebih dahulu.");return;}
    try{await navigator.clipboard.writeText(form.image_prompt);setMessage("Prompt thumbnail berhasil disalin.");}catch(e){setError("Clipboard tidak tersedia di browser ini.");}
  }
  async function uploadImage(event){
    const file=event.target.files?.[0];event.target.value="";
    if(!file)return;
    if(!editingId){setError("Simpan proyek thumbnail terlebih dahulu sebelum mengunggah gambar.");return;}
    if(!file.type.startsWith("image/")){setError("Pilih file gambar JPG, PNG, atau WEBP.");return;}
    if(file.size>10*1024*1024){setError("Ukuran gambar maksimal 10 MB.");return;}
    setUploading(true);setError("");setMessage("");
    const ext=(file.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"")||"jpg";
    const path=userId+"/"+crypto.randomUUID()+"."+ext;
    const {error:uploadError}=await supabase.storage.from("gv-thumbnails").upload(path,file,{contentType:file.type,upsert:false});
    if(uploadError){setError("Gagal mengunggah gambar: "+uploadError.message);setUploading(false);return;}
    const old=items.find(item=>item.id===editingId)?.image_storage_path;
    const {error:updateError}=await supabase.from("gv_music_thumbnails").update({image_storage_path:path,image_file_name:file.name,image_mime_type:file.type,image_size_bytes:file.size,updated_at:new Date().toISOString()}).eq("id",editingId).eq("user_id",userId);
    if(updateError){await supabase.storage.from("gv-thumbnails").remove([path]);setError("Gambar terunggah tetapi catatan gagal diperbarui: "+updateError.message);}
    else{if(old)await supabase.storage.from("gv-thumbnails").remove([old]);setMessage("Thumbnail berhasil diunggah.");await loadAll();}
    setUploading(false);
  }
  function openItem(item){
    setEditingId(item.id);
    setForm({title:item.title||"",video_project_id:item.video_project_id||"",overlay_text:item.overlay_text||"",visual_concept:item.visual_concept||"",visual_style:item.visual_style||"Cinematic realistis",aspect_ratio:item.aspect_ratio||"16:9",image_prompt:item.image_prompt||""});
    setError("");setMessage("Thumbnail dibuka untuk diedit.");
  }
  async function deleteItem(item){
    if(!window.confirm('Hapus thumbnail "'+item.title+'" beserta file gambarnya?'))return;
    setError("");setMessage("");
    if(item.image_storage_path){const {error:removeError}=await supabase.storage.from("gv-thumbnails").remove([item.image_storage_path]);if(removeError){setError("Gagal menghapus file gambar: "+removeError.message);return;}}
    const {error:deleteError}=await supabase.from("gv_music_thumbnails").delete().eq("id",item.id).eq("user_id",userId);
    if(deleteError)setError("Gagal menghapus thumbnail: "+deleteError.message);
    else{if(editingId===item.id)newItem();setMessage("Thumbnail berhasil dihapus.");await loadAll();}
  }
  const selectedProject=projects.find(project=>project.id===form.video_project_id);
  return <section className="content thumbnail-content">
    <div className="thumbnail-heading"><div><div className="eyebrow">TAHAP 05 / VISUAL RILIS MUSIK</div><h1>Studio <em>Thumbnail.</em></h1><p>Siapkan artwork yang menarik, simpan prompt, dan kelola gambar thumbnail untuk setiap rilisan musik.</p></div><div className="thumbnail-mark">▧</div></div>
    <div className="thumbnail-flow"><span className="active">01 Rancang konsep</span><span>02 Susun prompt</span><span>03 Buat gambar AI</span><span>04 Unggah & simpan</span></div>
    {message&&<div className="thumbnail-message success">{message}</div>}{error&&<div className="thumbnail-message error">{error}</div>}
    <div className="thumbnail-grid">
      <div className="thumbnail-editor">
        <div className="thumbnail-card">
          <div className="thumbnail-card-title"><div><span>EDITOR THUMBNAIL</span><h2>{editingId?"Edit thumbnail":"Buat thumbnail baru"}</h2></div><button type="button" onClick={newItem}>＋ Baru</button></div>
          <label>Judul thumbnail / lagu</label><input className="song-field" value={form.title} onChange={e=>change("title",e.target.value)} placeholder="Contoh: Cinta di Ujung Senja"/>
          <label>Hubungkan ke proyek video (opsional)</label><select className="song-field" value={form.video_project_id} onChange={e=>change("video_project_id",e.target.value)}><option value="">Tidak dihubungkan</option>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select>
          {selectedProject&&<div className="thumbnail-linked-project">▰ Terhubung: {selectedProject.title}</div>}
          <label>Teks yang tampil di gambar (opsional)</label><input className="song-field" value={form.overlay_text} onChange={e=>change("overlay_text",e.target.value)} placeholder="Contoh: CINTA DI UJUNG SENJA"/>
          <label>Konsep visual</label><textarea className="song-field thumbnail-concept" value={form.visual_concept} onChange={e=>change("visual_concept",e.target.value)} placeholder="Ceritakan objek utama, suasana, latar, warna, karakter, dan emosi yang ingin ditampilkan..."/>
          <div className="song-field-pair">
            <div><label>Gaya gambar</label><select className="song-field" value={form.visual_style} onChange={e=>change("visual_style",e.target.value)}>{["Cinematic realistis","Romantis sinematik","Dangdut koplo modern","Kehidupan pedesaan Indonesia","Portrait artist / penyanyi","Ilustrasi artistik"].map(v=><option key={v}>{v}</option>)}</select></div>
            <div><label>Rasio gambar</label><select className="song-field" value={form.aspect_ratio} onChange={e=>change("aspect_ratio",e.target.value)}><option>16:9</option><option>9:16</option></select></div>
          </div>
          <div className="thumbnail-actions"><button type="button" className="thumbnail-save" disabled={saving} onClick={saveItem}>{saving?"Menyimpan...":"Simpan proyek"}</button><button type="button" className="thumbnail-build" onClick={buildPrompt}>Susun prompt gambar</button></div>
        </div>
        <div className="thumbnail-card">
          <div className="thumbnail-card-title"><div><span>PROMPT GAMBAR AI</span><h2>Artwork siap dibuat</h2></div><span className="thumbnail-ai-tag">IMAGE AI</span></div>
          <p className="thumbnail-intro">Gunakan prompt ini di aplikasi pembuat gambar AI pilihanmu. GETARAN menyimpan konsep dan hasil gambar, bukan merender gambar secara otomatis.</p>
          <textarea className="song-field thumbnail-prompt" value={form.image_prompt} onChange={e=>change("image_prompt",e.target.value)} placeholder="Klik Susun prompt gambar setelah mengisi judul dan konsep visual..."/>
          <div className="thumbnail-prompt-actions"><button type="button" onClick={copyPrompt}>Salin prompt</button><button type="button" disabled={!editingId||uploading} onClick={()=>document.getElementById("gv-thumbnail-upload")?.click()}>{uploading?"Mengunggah...":"Unggah gambar hasil"}</button><input id="gv-thumbnail-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadImage}/></div>
          <small className="thumbnail-upload-hint">Simpan proyek dahulu sebelum mengunggah gambar. JPG, PNG, WEBP · Maksimal 10 MB.</small>
        </div>
      </div>
      <aside className="thumbnail-library"><div className="thumbnail-card">
        <div className="thumbnail-card-title"><div><span>ARSIP ARTWORK</span><h2>Thumbnail tersimpan</h2></div><strong>{items.length}</strong></div>
        {loading?<div className="thumbnail-empty">Memuat thumbnail...</div>:!items.length?<div className="thumbnail-empty">Belum ada thumbnail. Simpan konsep pertamamu untuk memulai.</div>:
          <div className="thumbnail-list">{items.map(item=><article className={"thumbnail-item "+(editingId===item.id?"selected":"")} key={item.id}>
            {item.preview_url?<img src={item.preview_url} alt={item.title}/>:<div className="thumbnail-no-image">▧<small>Belum ada gambar</small></div>}
            <div className="thumbnail-item-info"><button type="button" onClick={()=>openItem(item)}><strong>{item.title}</strong><span>{item.aspect_ratio} · {item.image_file_name||"Prompt tersimpan"}</span></button><button type="button" className="thumbnail-delete" onClick={()=>deleteItem(item)}>Hapus</button></div>
          </article>)}</div>}
        <button type="button" className="thumbnail-refresh" onClick={loadAll}>Muat ulang daftar</button>
      </div></aside>
    </div>
    <div className="thumbnail-note"><strong>Ukuran yang disarankan</strong><p>Thumbnail video YouTube: 16:9 (1280 × 720 piksel). Cover vertikal untuk Shorts: 9:16 (1080 × 1920 piksel). Untuk teks pada gambar AI, periksa kembali ejaan sebelum digunakan.</p></div>
  </section>;
}



function YouTubePublicationStudio({ userId }) {
  const blank={video_project_id:"",thumbnail_id:"",title:"",description:"",tags:"",visibility:"public",scheduled_at:"",status:"draft",youtube_url:"",notes:""};
  const [form,setForm]=useState(blank);
  const [projects,setProjects]=useState([]);
  const [thumbnails,setThumbnails]=useState([]);
  const [records,setRecords]=useState([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [editingId,setEditingId]=useState(null);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  async function loadAll(){
    setLoading(true);setError("");
    const [p,t,r]=await Promise.all([
      supabase.from("gv_music_video_projects").select("id,title,aspect_ratio,status,video_storage_path,video_file_name").eq("user_id",userId).order("updated_at",{ascending:false}),
      supabase.from("gv_music_thumbnails").select("id,title,aspect_ratio,image_storage_path,image_file_name").eq("user_id",userId).order("updated_at",{ascending:false}),
      supabase.from("gv_youtube_publications").select("*").eq("user_id",userId).order("updated_at",{ascending:false})
    ]);
    if(p.error)setError("Gagal memuat proyek video: "+p.error.message);else setProjects(p.data||[]);
    if(t.error)setError("Gagal memuat thumbnail: "+t.error.message);else setThumbnails(t.data||[]);
    if(r.error)setError("Gagal memuat daftar publikasi: "+r.error.message);else setRecords(r.data||[]);
    setLoading(false);
  }
  useEffect(()=>{loadAll();},[userId]);
  function change(field,value){setForm(current=>({...current,[field]:value}));setMessage("");}
  function newRecord(){setForm(blank);setEditingId(null);setError("");setMessage("");}
  function chooseProject(id){
    const project=projects.find(item=>item.id===id);
    setForm(current=>({...current,video_project_id:id,title:current.title||project?.title||""}));
  }
  function buildDescription(){
    const project=projects.find(item=>item.id===form.video_project_id);
    const cleanTitle=form.title.trim()||project?.title||"Lagu original";
    const suggested=[
      "Dengarkan lagu \""+cleanTitle+"\" — karya musik original dari GETARAN VIRTUAL.",
      "",
      "Terima kasih sudah mendengarkan. Jika kamu menikmati lagu ini, jangan lupa Like, Comment, Share, dan Subscribe.",
      "",
      "Ikuti rilisan musik terbaru dari GETARAN VIRTUAL.",
      "",
      "#MusikIndonesia #DangdutKoplo #LaguOriginal #MusikAI"
    ].join("\n");
    change("description",suggested);setMessage("Template deskripsi berhasil dibuat. Silakan sesuaikan sebelum dipublikasikan.");
  }
  async function saveRecord(){
    if(!form.title.trim()){setError("Judul YouTube wajib diisi.");return;}
    if(form.status==="scheduled"&&!form.scheduled_at){setError("Tentukan tanggal dan jam tayang untuk status Terjadwal.");return;}
    if(form.status==="published"&&!form.youtube_url.trim()){setError("Masukkan URL YouTube setelah video benar-benar tayang.");return;}
    setSaving(true);setError("");setMessage("");
    const scheduled=form.scheduled_at?new Date(form.scheduled_at).toISOString():null;
    if(scheduled&&Number.isNaN(new Date(scheduled).getTime())){setError("Tanggal jadwal tidak valid.");setSaving(false);return;}
    const payload={user_id:userId,video_project_id:form.video_project_id||null,thumbnail_id:form.thumbnail_id||null,title:form.title.trim(),description:form.description,tags:form.tags.split(",").map(v=>v.trim()).filter(Boolean),visibility:form.visibility,scheduled_at:scheduled,status:form.status,youtube_url:form.youtube_url.trim()||null,notes:form.notes,updated_at:new Date().toISOString()};
    const result=editingId
      ?await supabase.from("gv_youtube_publications").update(payload).eq("id",editingId).eq("user_id",userId).select().single()
      :await supabase.from("gv_youtube_publications").insert(payload).select().single();
    if(result.error)setError("Gagal menyimpan publikasi: "+result.error.message);
    else{setEditingId(result.data.id);setMessage("Data publikasi berhasil disimpan.");await loadAll();}
    setSaving(false);
  }
  function openRecord(record){
    setEditingId(record.id);
    setForm({video_project_id:record.video_project_id||"",thumbnail_id:record.thumbnail_id||"",title:record.title||"",description:record.description||"",tags:(record.tags||[]).join(", "),visibility:record.visibility||"public",scheduled_at:record.scheduled_at?new Date(record.scheduled_at).toISOString().slice(0,16):"",status:record.status||"draft",youtube_url:record.youtube_url||"",notes:record.notes||""});
    setError("");setMessage("Data publikasi dibuka untuk diedit.");
  }
  async function copyPackage(){
    const textPackage=[form.title,form.description,"Tags: "+form.tags,"Visibilitas: "+form.visibility,form.scheduled_at?"Jadwal: "+form.scheduled_at:""].filter(Boolean).join("\n\n");
    try{await navigator.clipboard.writeText(textPackage);setMessage("Paket metadata YouTube berhasil disalin.");}catch(e){setError("Clipboard tidak tersedia di browser ini.");}
  }
  async function deleteRecord(record){
    if(!window.confirm('Hapus data publikasi "'+record.title+'" dari GETARAN?'))return;
    const {error:deleteError}=await supabase.from("gv_youtube_publications").delete().eq("id",record.id).eq("user_id",userId);
    if(deleteError)setError("Gagal menghapus data: "+deleteError.message);
    else{if(editingId===record.id)newRecord();setMessage("Data publikasi berhasil dihapus.");await loadAll();}
  }
  const selectedProject=projects.find(item=>item.id===form.video_project_id);
  const selectedThumbnail=thumbnails.find(item=>item.id===form.thumbnail_id);
  const readyProjects=projects.filter(item=>item.video_storage_path);
  const statusLabel={draft:"Draft",ready:"Siap unggah",scheduled:"Terjadwal",published:"Sudah tayang"};
  return <section className="content youtube-content">
    <div className="youtube-heading"><div><div className="eyebrow">TAHAP 06 / DISTRIBUSI MUSIK</div><h1>Publikasi <em>YouTube.</em></h1><p>Siapkan metadata, hubungkan video dan thumbnail, catat jadwal, serta pantau status setiap rilisan.</p></div><div className="youtube-mark">↗</div></div>
    <div className="youtube-flow"><span className="active">01 Pilih video</span><span>02 Metadata</span><span>03 Jadwal</span><span>04 Publikasikan</span></div>
    {message&&<div className="youtube-message success">{message}</div>}{error&&<div className="youtube-message error">{error}</div>}
    <div className="youtube-grid">
      <div className="youtube-editor">
        <div className="youtube-card">
          <div className="youtube-card-title"><div><span>EDITOR PUBLIKASI</span><h2>{editingId?"Edit data publikasi":"Rilisan YouTube baru"}</h2></div><button type="button" onClick={newRecord}>＋ Baru</button></div>
          <label>Proyek video musik</label><select className="song-field" value={form.video_project_id} onChange={e=>chooseProject(e.target.value)}><option value="">Pilih proyek video...</option>{projects.map(project=><option key={project.id} value={project.id}>{project.title}{project.video_storage_path?" · Video siap":" · Belum ada file video"}</option>)}</select>
          {selectedProject&&<div className={"youtube-asset-state "+(selectedProject.video_storage_path?"ready":"pending")}>{selectedProject.video_storage_path?"✓ File video tersedia: "+(selectedProject.video_file_name||"video terunggah"):"! Hasil video belum diunggah ke proyek ini"}</div>}
          <label>Thumbnail</label><select className="song-field" value={form.thumbnail_id} onChange={e=>change("thumbnail_id",e.target.value)}><option value="">Pilih thumbnail...</option>{thumbnails.map(item=><option key={item.id} value={item.id}>{item.title}{item.image_storage_path?" · Gambar tersedia":" · Belum ada gambar"}</option>)}</select>
          {selectedThumbnail&&<div className={"youtube-asset-state "+(selectedThumbnail.image_storage_path?"ready":"pending")}>{selectedThumbnail.image_storage_path?"✓ Thumbnail tersedia: "+(selectedThumbnail.image_file_name||selectedThumbnail.title):"! Gambar thumbnail belum diunggah"}</div>}
          <label>Judul YouTube</label><input className="song-field" maxLength={100} value={form.title} onChange={e=>change("title",e.target.value)} placeholder="Judul lagu yang menarik dan mudah dicari"/>
          <div className="youtube-character-count">{form.title.length}/100 karakter</div>
          <label>Deskripsi</label><textarea className="song-field youtube-description" value={form.description} onChange={e=>change("description",e.target.value)} placeholder="Tulis deskripsi lagu, kredit, ajakan subscribe, dan informasi lainnya..."/>
          <button type="button" className="youtube-template" onClick={buildDescription}>Buat template deskripsi</button>
          <label>Tag YouTube (pisahkan dengan koma)</label><textarea className="song-field youtube-tags" value={form.tags} onChange={e=>change("tags",e.target.value)} placeholder="dangdut koplo, lagu original, musik indonesia, getaran virtual"/>
          <div className="youtube-field-pair">
            <div><label>Visibilitas</label><select className="song-field" value={form.visibility} onChange={e=>change("visibility",e.target.value)}><option value="public">Publik</option><option value="unlisted">Tidak publik</option><option value="private">Pribadi</option></select></div>
            <div><label>Status publikasi</label><select className="song-field" value={form.status} onChange={e=>change("status",e.target.value)}><option value="draft">Draft</option><option value="ready">Siap unggah</option><option value="scheduled">Terjadwal</option><option value="published">Sudah tayang</option></select></div>
          </div>
          {form.status==="scheduled"&&<><label>Jadwal tayang (waktu lokal perangkat)</label><input className="song-field" type="datetime-local" value={form.scheduled_at} onChange={e=>change("scheduled_at",e.target.value)}/></>}
          {form.status==="published"&&<><label>URL video YouTube</label><input className="song-field" value={form.youtube_url} onChange={e=>change("youtube_url",e.target.value)} placeholder="https://www.youtube.com/watch?v=..."/></>}
          <label>Catatan internal (opsional)</label><textarea className="song-field youtube-notes" value={form.notes} onChange={e=>change("notes",e.target.value)} placeholder="Catatan untuk jadwal, promosi, atau evaluasi..."/>
          <div className="youtube-actions"><button type="button" className="youtube-save" disabled={saving} onClick={saveRecord}>{saving?"Menyimpan...":"Simpan publikasi"}</button><button type="button" className="youtube-copy" onClick={copyPackage}>Salin paket metadata</button></div>
        </div>
        <div className="youtube-card youtube-manual-card"><strong>Publikasikan melalui YouTube Studio</strong><p>GETARAN saat ini menyiapkan dan menyimpan data publikasi. Unggah video, pilih thumbnail, atur visibilitas dan jadwal tayang langsung di YouTube Studio. Status di GETARAN diperbarui secara manual setelah prosesnya selesai.</p><a href="https://studio.youtube.com/" target="_blank" rel="noreferrer">Buka YouTube Studio ↗</a></div>
      </div>
      <aside className="youtube-archive"><div className="youtube-card">
        <div className="youtube-card-title"><div><span>ARSIP RILISAN</span><h2>Daftar publikasi</h2></div><strong>{records.length}</strong></div>
        {loading?<div className="youtube-empty">Memuat data...</div>:!records.length?<div className="youtube-empty">Belum ada data publikasi. Siapkan rilisan pertamamu.</div>:
          <div className="youtube-record-list">{records.map(record=><article className={"youtube-record "+(editingId===record.id?"selected":"")} key={record.id}>
            <button type="button" className="youtube-record-open" onClick={()=>openRecord(record)}><strong>{record.title}</strong><span>{statusLabel[record.status]||record.status} · {record.visibility}</span><small>{record.scheduled_at?new Date(record.scheduled_at).toLocaleString():"Belum ada jadwal"}</small></button>
            <button type="button" className="youtube-record-delete" onClick={()=>deleteRecord(record)}>×</button>
            {record.youtube_url&&<a className="youtube-record-link" href={record.youtube_url} target="_blank" rel="noreferrer">Buka video YouTube ↗</a>}
          </article>)}</div>}
        <button type="button" className="youtube-refresh" onClick={loadAll}>Muat ulang daftar</button>
      </div></aside>
    </div>
    <div className="youtube-note"><strong>Catatan penting</strong><p>Jadwal dan status yang disimpan di GETARAN adalah catatan kerja, bukan penjadwalan otomatis ke YouTube. Untuk benar-benar mengunggah atau menjadwalkan video dari aplikasi ini diperlukan integrasi resmi YouTube API dan otorisasi akun Google.</p></div>
  </section>;
}


function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [databaseStatus, setDatabaseStatus] = useState("checking");
  const [signingOut, setSigningOut] = useState(false);
  const [activePage, setActivePage] = useState("Dashboard");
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
        {navigation.map(item=><button className={(activePage===item.label ? "nav-item active" : "nav-item")} key={item.label} type="button"
          onClick={()=>setActivePage(item.label)}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>
</button>)}
      </nav><div className="sidebar-bottom"><div className="status-dot" /><div><strong>Workspace siap</strong><span>Admin pribadi</span></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {activePage}</div>
      <div className="topbar-right"><span className="environment"><i /> ADMIN</span><div className="user-chip"><div className="avatar">{displayName.slice(0,1).toUpperCase()}</div><span>{displayName}</span></div>
        <button className="logout-button" type="button" onClick={handleSignOut} disabled={signingOut}>{signingOut ? "Keluar..." : "Keluar"}</button></div></header>
      {activePage==="Identitas Penyanyi AI" ? <ArtistIdentity userId={user.id}/> : activePage==="Produksi Lagu" ? <SongProduction userId={user.id}/> : activePage==="Produksi Video Musik" ? <MusicVideoProduction userId={user.id}/> : activePage==="Thumbnail" ? <MusicThumbnailStudio userId={user.id}/> : activePage==="Publikasi YouTube" ? <YouTubePublicationStudio userId={user.id}/> : activePage==="Koleksi Lagu" ? <MusicLibrary userId={user.id}/> : activePage==="Dashboard" ? <section className="content">
        <div className="welcome-row"><div><div className="eyebrow">AI MUSIC WORKSPACE</div><h1>Selamat datang, <em>{displayName}.</em></h1><p>Ruang kerja untuk menciptakan lagu original dan membangun katalog musik AI.</p></div><div className="welcome-symbol" aria-hidden="true">♫</div></div>
        <div className="section-heading"><div><span className="eyebrow">PUSAT KENDALI</span><h2>Produksi musik AI</h2></div><span className="setup-tag"><i /> Proyek aktif</span></div>
        <div className="feature-grid">
          <article className="feature-card"><div className="card-icon purple">◉</div><div className="card-kicker">01 / IDENTITAS</div><h3>Penyanyi AI</h3><p>Bangun karakter penyanyi tetap: pria dengan suara lembut, dalam, dan romantis.</p><span className="card-state">Tahap berikutnya</span></article>
          <article className="feature-card"><div className="card-icon orange">♫</div><div className="card-kicker">02 / KREASI</div><h3>Produksi Lagu</h3><p>Siapkan judul, lirik, genre, dan prompt untuk diproduksi melalui AceMusic.</p><span className="card-state">AceMusic · Dangdut koplo modern</span></article>
          <article className="feature-card"><div className="card-icon blue">▤</div><div className="card-kicker">03 / KATALOG</div><h3>Koleksi Lagu</h3><p>Simpan file audio hasil produksi, dengarkan kembali, dan kelola katalog lagu original.</p><span className="card-state">Perpustakaan audio</span></article>
          <article className="feature-card"><div className="card-icon green">▰</div><div className="card-kicker">04 / KONTEN</div><h3>Video Musik & Thumbnail</h3><p>Siapkan visual lagu, thumbnail, dan materi publikasi untuk kanal YouTube.</p><span className="card-state">Tahap berikutnya</span></article>
        </div>
        <div className="bottom-note"><div className="note-icon">⌁</div><div><strong>{connectionLabel}</strong><p>{databaseStatus==="connected" ? "Aplikasi berhasil menjangkau layanan Supabase." : "Periksa kembali konfigurasi koneksi Supabase."}</p></div></div>
        <div className="bottom-note"><div className="note-icon">✦</div><div><strong>Alur produksi baru</strong><p>Identitas penyanyi → produksi lagu di AceMusic → simpan audio → produksi video musik → publikasi.</p></div></div>
        <footer>GETARAN VIRTUAL <span>•</span> AI MUSIC WORKSPACE</footer></section> :
        <section className="content"><div className="eyebrow">RUANG PRODUKSI MUSIK AI</div><h1>{activePage}</h1><p className="login-intro">{activePage==="Identitas Penyanyi AI" ? "Pengaturan karakter penyanyi tetap sedang disiapkan." : activePage==="Produksi Video Musik" ? "Ruang untuk mengolah lagu menjadi video musik sedang disiapkan." : activePage==="Thumbnail" ? "Pengelolaan thumbnail untuk setiap lagu sedang disiapkan." : "Pengelolaan metadata dan jadwal publikasi YouTube sedang disiapkan."}</p><div className="bottom-note"><div className="note-icon">♫</div><div><strong>Fondasi GETARAN VIRTUAL</strong><p>Menu ini akan diaktifkan bertahap tanpa menghapus data produksi lama dari Supabase.</p></div></div></section>}
    </main></div>;
}
export default App;
