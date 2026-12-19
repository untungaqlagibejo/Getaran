import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient";

const BUCKET = "gv-music-story-assets";
const MAX_AUDIO_BYTES = 100 * 1024 * 1024;

const STEPS = [
  { id: "audio", label: "Audio & Lirik", number: "01" },
  { id: "concept", label: "Konsep Cerita", number: "02" },
  { id: "storyboard", label: "Storyboard", number: "03" },
  { id: "clips", label: "Produksi Klip", number: "04" },
  { id: "render", label: "Final Render", number: "05" }
];

function safeFileName(name) {
  return String(name || "lagu-audio").normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(-100);
}

function formatDuration(seconds) {
  if (!Number.isFinite(Number(seconds)) || Number(seconds) <= 0) return "—";
  const value = Math.floor(Number(seconds));
  return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
}

export default function MusicStoryStudio({ userId }) {
  const [activeStep, setActiveStep] = useState("audio");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [audioFile, setAudioFile] = useState(null);
  const [audioStoragePath, setAudioStoragePath] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [lyrics, setLyrics] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [savedProjects, setSavedProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);

  const lyricLines = useMemo(
    () => lyrics.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
    [lyrics]
  );
  const hasAudio = Boolean(audioFile || audioStoragePath);
  const ready = Boolean(hasAudio && lyrics.trim());

  async function loadProjects() {
    if (!supabase || !userId) { setLoadingProjects(false); return; }
    setLoadingProjects(true);
    const { data, error: queryError } = await supabase
      .from("gv_music_story_projects")
      .select("id,title,audio_file_name,audio_storage_path,duration_seconds,status,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(12);
    if (queryError) setError("Gagal memuat proyek tersimpan: " + queryError.message);
    else setSavedProjects(data || []);
    setLoadingProjects(false);
  }

  useEffect(() => { loadProjects(); }, [userId]);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    async function resolveAudioUrl() {
      if (audioFile) {
        objectUrl = URL.createObjectURL(audioFile);
        if (active) setAudioUrl(objectUrl);
        return;
      }
      if (audioStoragePath && supabase) {
        const { data, error: signedError } = await supabase.storage.from(BUCKET)
          .createSignedUrl(audioStoragePath, 60 * 60);
        if (!active) return;
        if (signedError) setError("Audio tersimpan tidak dapat dibuka: " + signedError.message);
        setAudioUrl(data?.signedUrl || "");
        return;
      }
      if (active) setAudioUrl("");
    }
    resolveAudioUrl();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [audioFile, audioStoragePath]);

  function chooseAudio(event) {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    setError("");
    setSaveMessage("");
    if (!file) return;
    if (!/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name) && !file.type.startsWith("audio/")) {
      setError("Pilih file audio MP3, WAV, M4A, AAC, OGG, atau FLAC.");
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setError("Ukuran file maksimal 100 MB.");
      return;
    }
    setAudioFile(file);
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ""));
    setDuration(0);
  }

  async function saveProject() {
    if (!supabase || !userId) {
      setError("Koneksi database belum tersedia. Periksa konfigurasi Supabase.");
      return;
    }
    if (!title.trim()) {
      setError("Isi judul proyek terlebih dahulu.");
      return;
    }
    if (!ready) {
      setError("Unggah audio dan masukkan lirik terlebih dahulu.");
      return;
    }
    setSaving(true);
    setError("");
    setSaveMessage("");
    let currentId = projectId;
    let previousPath = audioStoragePath;
    try {
      const basePayload = {
        user_id: userId,
        title: title.trim(),
        lyrics_text: lyrics,
        duration_seconds: duration || null,
        status: audioStoragePath || audioFile ? "uploaded" : "draft"
      };
      if (currentId) {
        const { error: updateError } = await supabase.from("gv_music_story_projects")
          .update({ ...basePayload, updated_at: new Date().toISOString() })
          .eq("id", currentId).eq("user_id", userId);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase.from("gv_music_story_projects")
          .insert(basePayload).select("id").single();
        if (insertError) throw insertError;
        currentId = data.id;
        setProjectId(currentId);
      }

      let nextPath = previousPath;
      if (audioFile) {
        const fileName = safeFileName(audioFile.name);
        nextPath = userId + "/" + currentId + "/" + Date.now() + "-" + fileName;
        const { error: uploadError } = await supabase.storage.from(BUCKET)
          .upload(nextPath, audioFile, {
            contentType: audioFile.type || "audio/mpeg",
            cacheControl: "3600",
            upsert: false
          });
        if (uploadError) throw uploadError;
        const { error: audioUpdateError } = await supabase.from("gv_music_story_projects")
          .update({
            audio_storage_path: nextPath,
            audio_file_name: audioFile.name,
            audio_mime_type: audioFile.type || "audio/mpeg",
            audio_size_bytes: audioFile.size,
            duration_seconds: duration || null,
            status: "uploaded",
            updated_at: new Date().toISOString()
          })
          .eq("id", currentId).eq("user_id", userId);
        if (audioUpdateError) {
          await supabase.storage.from(BUCKET).remove([nextPath]);
          throw audioUpdateError;
        }
        setAudioStoragePath(nextPath);
        setAudioFile(null);
        if (previousPath && previousPath !== nextPath) {
          await supabase.storage.from(BUCKET).remove([previousPath]);
        }
      }
      setSaveMessage("Proyek berhasil disimpan.");
      await loadProjects();
    } catch (saveError) {
      setError("Gagal menyimpan proyek: " + (saveError?.message || "Kesalahan tidak diketahui."));
    } finally {
      setSaving(false);
    }
  }

  async function openProject(id) {
    if (!supabase || !userId) return;
    setError("");
    setSaveMessage("");
    const { data, error: queryError } = await supabase.from("gv_music_story_projects")
      .select("*").eq("id", id).eq("user_id", userId).single();
    if (queryError) {
      setError("Gagal membuka proyek: " + queryError.message);
      return;
    }
    setProjectId(data.id);
    setTitle(data.title || "");
    setLyrics(data.lyrics_text || "");
    setDuration(Number(data.duration_seconds) || 0);
    setAudioStoragePath(data.audio_storage_path || "");
    setAudioFile(null);
    setActiveStep("audio");
    setSaveMessage("Proyek dimuat.");
  }

  function newProject() {
    setProjectId("");
    setTitle("");
    setAudioFile(null);
    setAudioStoragePath("");
    setDuration(0);
    setLyrics("");
    setError("");
    setSaveMessage("");
    setActiveStep("audio");
  }

  function goNext() {
    if (!ready) {
      setError("Unggah audio dan masukkan lirik terlebih dahulu.");
      return;
    }
    setError("");
    setActiveStep("concept");
  }

  return (
    <section className="content music-story-page">
      <div className="music-story-heading">
        <div>
          <div className="eyebrow">PRODUKSI VIDEO MUSIK BERBASIS CERITA</div>
          <h1>GV <em>Music Story</em></h1>
          <p>Bangun video musik 16:9 sebagai satu cerita utuh mengikuti perjalanan lagu dari awal sampai akhir.</p>
        </div>
        <div className="music-story-heading-actions">
          <button type="button" className="music-story-secondary" onClick={newProject}>＋ Proyek Baru</button>
          <div className="music-story-format"><strong>16:9</strong><span>FULL SONG</span></div>
        </div>
      </div>

      <nav className="music-story-steps" aria-label="Tahapan GV Music Story">
        {STEPS.map((step, index) => (
          <button key={step.id} type="button"
            className={activeStep === step.id ? "music-story-step active" : "music-story-step"}
            onClick={() => { setError(""); setActiveStep(step.id); }}>
            <span>{step.number}</span><strong>{step.label}</strong>
            {index < STEPS.length - 1 && <i aria-hidden="true">›</i>}
          </button>
        ))}
      </nav>

      {activeStep === "audio" && (
        <div className="music-story-grid">
          <article className="music-story-panel">
            <div className="music-story-panel-title"><span>01 / SUMBER MUSIK</span><h2>Masukkan audio dan lirik</h2><p>Gunakan file lagu final. Audio asli akan menjadi acuan durasi video.</p></div>
            <label className="music-story-field">Judul proyek
              <input value={title} onChange={event => setTitle(event.target.value)} placeholder="Contoh: Rindu yang Tertinggal" />
            </label>
            <div className="music-story-upload">
              <div className="music-story-upload-icon">♫</div>
              <strong>{audioFile ? audioFile.name : savedProjects.find(item => item.id === projectId)?.audio_file_name || (audioStoragePath ? "Audio tersimpan di proyek" : "Unggah file lagu")}</strong>
              <span>{audioFile ? (audioFile.size / (1024 * 1024)).toFixed(1) + " MB" : "MP3, WAV, M4A, AAC, OGG, atau FLAC · Maks. 100 MB"}</span>
              <label className="music-story-file-button">Pilih Audio<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={chooseAudio} /></label>
            </div>
            {audioUrl && (
              <div className="music-story-audio-preview">
                <audio controls src={audioUrl} onLoadedMetadata={event => {
                  const seconds = Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0;
                  if (seconds > 0) setDuration(seconds);
                }} />
                <span>Durasi terdeteksi: {formatDuration(duration)}</span>
              </div>
            )}
            <label className="music-story-field">Lirik lengkap
              <textarea rows="12" value={lyrics} onChange={event => setLyrics(event.target.value)} placeholder={"Tempel lirik lengkap di sini.\n\nPisahkan setiap baris lirik dengan baris baru."} />
            </label>
            <div className="music-story-form-footer">
              <span>{lyricLines.length} baris lirik · {formatDuration(duration)}</span>
              <div className="music-story-action-row">
                <button type="button" className="music-story-primary" onClick={saveProject} disabled={saving || !ready}>{saving ? "Menyimpan…" : "Simpan Proyek"}</button>
                <button type="button" className="music-story-primary" onClick={goNext} disabled={!ready}>Lanjut ke Konsep Cerita <b>→</b></button>
              </div>
            </div>
            {saveMessage && <div className="music-story-success">{saveMessage}</div>}
            {error && <div className="music-story-error">{error}</div>}
          </article>

          <aside className="music-story-panel music-story-side">
            <div className="music-story-panel-title"><span>ALUR KERJA</span><h2>Bagaimana prosesnya?</h2></div>
            <ol className="music-story-checklist">
              <li><b>01</b><div><strong>Analisis musik</strong><p>Durasi, tempo, ketukan, energi, dan bagian vokal/instrumental.</p></div></li>
              <li><b>02</b><div><strong>Susun cerita</strong><p>Alur pembuka, konflik, klimaks, dan penutup mengikuti lagu.</p></div></li>
              <li><b>03</b><div><strong>Storyboard detail</strong><p>Setiap adegan punya waktu, lirik, emosi, visual, dan gerakan kamera.</p></div></li>
              <li><b>04</b><div><strong>Produksi & sinkronisasi</strong><p>Klip disusun di timeline dan dipadukan dengan audio asli.</p></div></li>
            </ol>
            <div className="music-story-notice"><strong>Catatan tahap ini</strong><p>Proyek, audio, dan lirik sudah dapat disimpan secara privat. Analisis musik dan penyelarasan timestamp akan menjadi tahap berikutnya.</p></div>
            <div className="music-story-project-list">
              <div className="music-story-project-list-head"><strong>Proyek tersimpan</strong><button type="button" onClick={loadProjects}>↻</button></div>
              {loadingProjects ? <p>Memuat proyek…</p> : savedProjects.length === 0 ? <p>Belum ada proyek tersimpan.</p> : savedProjects.map(item => (
                <button type="button" key={item.id} className={item.id === projectId ? "music-story-project-item selected" : "music-story-project-item"} onClick={() => openProject(item.id)}>
                  <strong>{item.title}</strong><span>{item.audio_file_name || "Audio belum diunggah"} · {formatDuration(item.duration_seconds)}</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}

      {activeStep !== "audio" && (
        <div className="music-story-panel music-story-placeholder">
          <div className="music-story-placeholder-icon">{activeStep === "concept" ? "✧" : activeStep === "storyboard" ? "▤" : activeStep === "clips" ? "▰" : "▶"}</div>
          <div className="eyebrow">TAHAP {STEPS.find(step => step.id === activeStep)?.number}</div>
          <h2>{STEPS.find(step => step.id === activeStep)?.label}</h2>
          <p>{activeStep === "concept"
            ? "Tahap ini akan menyusun cerita film pendek yang mengikuti struktur lagu, bukan kumpulan klip acak."
            : activeStep === "storyboard"
              ? "Adegan akan ditampilkan berurutan dengan timestamp, potongan lirik, emosi, visual, dan instruksi kontinuitas."
              : activeStep === "clips"
                ? "Produksi klip dilakukan setelah storyboard disetujui. Belum ada klip yang dibuat atau kredit generator yang digunakan."
                : "Final render akan menggabungkan seluruh adegan dengan audio lagu asli tanpa menggeser sinkronisasi."}</p>
          <div className="music-story-source-summary">
            <span>PROYEK SAAT INI</span><strong>{title || "Belum diberi judul"}</strong>
            <span>SUMBER AUDIO</span><strong>{audioFile?.name || savedProjects.find(item => item.id === projectId)?.audio_file_name || "Belum ada audio"}</strong>
            <span>LIRIK</span><strong>{lyricLines.length} baris tersedia</strong>
          </div>
          <button type="button" className="music-story-secondary" onClick={() => setActiveStep("audio")}>← Kembali ke Audio & Lirik</button>
        </div>
      )}
      <footer>GETARAN VIRTUAL <span>•</span> GV MUSIC STORY</footer>
    </section>
  );
}
