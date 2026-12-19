import React, { useEffect, useMemo, useState } from "react";

const STEPS = [
  { id: "audio", label: "Audio & Lirik", number: "01" },
  { id: "concept", label: "Konsep Cerita", number: "02" },
  { id: "storyboard", label: "Storyboard", number: "03" },
  { id: "clips", label: "Produksi Klip", number: "04" },
  { id: "render", label: "Final Render", number: "05" }
];

export default function MusicStoryStudio() {
  const [activeStep, setActiveStep] = useState("audio");
  const [title, setTitle] = useState("");
  const [audioFile, setAudioFile] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [lyrics, setLyrics] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!audioFile) { setAudioUrl(""); setDuration(0); return undefined; }
    const url = URL.createObjectURL(audioFile);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [audioFile]);

  const lyricLines = useMemo(
    () => lyrics.split(/\\r?\\n/).map(line => line.trim()).filter(Boolean),
    [lyrics]
  );
  const ready = Boolean(audioFile && lyrics.trim());

  function chooseAudio(event) {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    setError("");
    if (!file) return;
    if (!/\\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name) && !file.type.startsWith("audio/")) {
      setError("Pilih file audio MP3, WAV, M4A, AAC, OGG, atau FLAC.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setError("Ukuran file maksimal 100 MB.");
      return;
    }
    setAudioFile(file);
    if (!title.trim()) setTitle(file.name.replace(/\\.[^.]+$/, ""));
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
        <div className="music-story-format"><strong>16:9</strong><span>FULL SONG</span></div>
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
              <strong>{audioFile ? audioFile.name : "Unggah file lagu"}</strong>
              <span>{audioFile ? (audioFile.size / (1024 * 1024)).toFixed(1) + " MB" : "MP3, WAV, M4A, AAC, OGG, atau FLAC · Maks. 100 MB"}</span>
              <label className="music-story-file-button">Pilih Audio<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={chooseAudio} /></label>
            </div>
            {audioUrl && (
              <div className="music-story-audio-preview">
                <audio controls src={audioUrl} onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)} />
                <span>Durasi terdeteksi: {duration ? Math.floor(duration / 60) + ":" + String(Math.floor(duration % 60)).padStart(2, "0") : "membaca durasi…"}</span>
              </div>
            )}
            <label className="music-story-field">Lirik lengkap
              <textarea rows="12" value={lyrics} onChange={event => setLyrics(event.target.value)} placeholder={"Tempel lirik lengkap di sini.\\n\\nPisahkan setiap baris lirik dengan baris baru."} />
            </label>
            <div className="music-story-form-footer">
              <span>{lyricLines.length} baris lirik terisi</span>
              <button type="button" className="music-story-primary" onClick={goNext} disabled={!ready}>Lanjut ke Konsep Cerita <b>→</b></button>
            </div>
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
            <div className="music-story-notice"><strong>Catatan tahap pertama</strong><p>Audio dan lirik saat ini dipakai sebagai input di halaman ini. Penyimpanan proyek, analisis otomatis, dan penyelarasan timestamp belum diaktifkan.</p></div>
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
            <span>SUMBER AUDIO</span><strong>{audioFile?.name || "Belum ada audio"}</strong>
            <span>LIRIK</span><strong>{lyricLines.length} baris tersedia</strong>
          </div>
          <button type="button" className="music-story-secondary" onClick={() => setActiveStep("audio")}>← Kembali ke Audio & Lirik</button>
        </div>
      )}
      <footer>GETARAN VIRTUAL <span>•</span> GV MUSIC STORY</footer>
    </section>
  );
}
