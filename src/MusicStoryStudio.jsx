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


async function analyzeAudioInput(source, remoteUrl = "") {
  let bytes;
  if (source) bytes = await source.arrayBuffer();
  else {
    if (!remoteUrl) throw new Error("Audio belum tersedia untuk dianalisis.");
    const response = await fetch(remoteUrl);
    if (!response.ok) throw new Error("Gagal mengambil audio tersimpan untuk analisis.");
    bytes = await response.arrayBuffer();
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Browser ini belum mendukung Web Audio API.");
  const context = new AudioContextClass();
  try {
    const buffer = await context.decodeAudioData(bytes.slice(0));
    const stepSeconds = 0.05;
    const frameSize = Math.max(1, Math.floor(buffer.sampleRate * stepSeconds));
    const frameCount = Math.ceil(buffer.length / frameSize);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
    const energy = new Float32Array(frameCount);

    for (let frame = 0; frame < frameCount; frame++) {
      const start = frame * frameSize;
      const end = Math.min(buffer.length, start + frameSize);
      let sum = 0;
      let count = 0;
      for (const channel of channels) {
        for (let i = start; i < end; i++) {
          const sample = channel[i];
          sum += sample * sample;
          count++;
        }
      }
      energy[frame] = count ? Math.sqrt(sum / count) : 0;
    }

    const novelty = new Float32Array(frameCount);
    let noveltyMean = 0;
    for (let i = 1; i < frameCount; i++) {
      novelty[i] = Math.max(0, energy[i] - energy[i - 1]);
      noveltyMean += novelty[i];
    }
    noveltyMean /= Math.max(1, frameCount - 1);
    let variance = 0;
    for (let i = 1; i < frameCount; i++) {
      const centered = novelty[i] - noveltyMean;
      variance += centered * centered;
    }
    const denominatorBase = variance || 1;

    let best = { bpm: 0, lag: 0, score: -1 };
    for (let bpm = 60; bpm <= 180; bpm++) {
      const lag = Math.max(1, Math.round(60 / bpm / stepSeconds));
      if (lag >= frameCount / 2) continue;
      let covariance = 0;
      let leftEnergy = 0;
      let rightEnergy = 0;
      for (let i = lag; i < frameCount; i++) {
        const left = novelty[i] - noveltyMean;
        const right = novelty[i - lag] - noveltyMean;
        covariance += left * right;
        leftEnergy += left * left;
        rightEnergy += right * right;
      }
      const score = covariance / Math.sqrt((leftEnergy || 1) * (rightEnergy || 1));
      if (score > best.score) best = { bpm: Math.round(60 / (lag * stepSeconds)), lag, score };
    }

    let phase = 0;
    if (best.lag > 0) {
      let bestPhaseScore = -Infinity;
      for (let candidate = 0; candidate < best.lag; candidate++) {
        let score = 0;
        for (let i = candidate; i < frameCount; i += best.lag) score += novelty[i];
        if (score > bestPhaseScore) { bestPhaseScore = score; phase = candidate; }
      }
    }

    const beatInterval = best.lag * stepSeconds;
    const beatGrid = [];
    if (beatInterval > 0) {
      for (let time = phase * stepSeconds; time < buffer.duration && beatGrid.length < 300; time += beatInterval) {
        beatGrid.push(Number(time.toFixed(3)));
      }
    }

    const blockSeconds = 5;
    const blockFrames = Math.max(1, Math.round(blockSeconds / stepSeconds));
    const energyProfile = [];
    for (let start = 0; start < frameCount; start += blockFrames) {
      const end = Math.min(frameCount, start + blockFrames);
      let sum = 0;
      for (let i = start; i < end; i++) sum += energy[i];
      energyProfile.push({
        start_seconds: Number((start * stepSeconds).toFixed(1)),
        end_seconds: Number(Math.min(buffer.duration, end * stepSeconds).toFixed(1)),
        rms: Number((sum / Math.max(1, end - start)).toFixed(5))
      });
    }

    return {
      analysis_version: "gv-music-story-browser-v1",
      duration_seconds: Number(buffer.duration.toFixed(3)),
      sample_rate: buffer.sampleRate,
      tempo_bpm_estimate: best.bpm || null,
      tempo_correlation_score: Number(Math.max(0, best.score).toFixed(3)),
      tempo_confidence: best.score >= 0.45 ? "medium" : best.score >= 0.25 ? "low" : "very_low",
      beat_interval_seconds_estimate: beatInterval ? Number(beatInterval.toFixed(3)) : null,
      beat_grid_candidates_seconds: beatGrid,
      energy_profile_seconds_per_block: blockSeconds,
      energy_profile: energyProfile,
      limitations: [
        "Tempo dan kandidat ketukan dihitung dari perubahan energi audio; hasilnya perkiraan, bukan beat/downbeat yang dijamin tepat.",
        "Belum memisahkan vokal dan instrumen.",
        "Belum menyelaraskan timestamp lirik secara otomatis.",
        "Struktur lagu dan emosi adegan masih perlu ditinjau."
      ]
    };
  } finally {
    await context.close().catch(() => {});
  }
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
  const [analysisData, setAnalysisData] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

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
    setAnalysisData(null);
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
        analysis_data: analysisData || {},
        status: analysisData?.tempo_bpm_estimate ? "analyzed" : (audioStoragePath || audioFile ? "uploaded" : "draft")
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
      return currentId;
    } catch (saveError) {
      setError("Gagal menyimpan proyek: " + (saveError?.message || "Kesalahan tidak diketahui."));
      return null;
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
    setAnalysisData(data.analysis_data && Object.keys(data.analysis_data).length ? data.analysis_data : null);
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
    setAnalysisData(null);
    setLyrics("");
    setError("");
    setSaveMessage("");
    setActiveStep("audio");
  }

  async function runAnalysis() {
    if (!ready) {
      setError("Unggah audio terlebih dahulu sebelum analisis.");
      return;
    }
    setAnalyzing(true);
    setError("");
    setSaveMessage("");
    const sourceFile = audioFile;
    try {
      const id = await saveProject();
      if (!id) return;
      if (!sourceFile && !audioUrl) throw new Error("Tunggu audio tersimpan selesai dimuat, lalu coba lagi.");
      const result = await analyzeAudioInput(sourceFile, sourceFile ? "" : audioUrl);
      const { error: updateError } = await supabase.from("gv_music_story_projects")
        .update({
          analysis_data: result,
          duration_seconds: result.duration_seconds,
          status: "analyzed",
          updated_at: new Date().toISOString()
        })
        .eq("id", id).eq("user_id", userId);
      if (updateError) throw updateError;
      setDuration(result.duration_seconds);
      setAnalysisData(result);
      setSaveMessage("Analisis selesai dan hasilnya tersimpan.");
      await loadProjects();
    } catch (analysisError) {
      setError("Analisis audio gagal: " + (analysisError?.message || "Kesalahan tidak diketahui."));
    } finally {
      setAnalyzing(false);
    }
  }

  const maxEnergyLevel = Math.max(0.001, ...(analysisData?.energy_profile || []).map(item => item.rms));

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
            {analysisData && (
              <div className="music-story-analysis">
                <div className="music-story-analysis-head"><strong>Hasil analisis awal</strong><span>PERKIRAAN OTOMATIS</span></div>
                <div className="music-story-analysis-stats">
                  <div><b>{analysisData.tempo_bpm_estimate || "—"}</b><span>BPM perkiraan</span></div>
                  <div><b>{formatDuration(analysisData.duration_seconds)}</b><span>Durasi audio</span></div>
                  <div><b>{analysisData.tempo_confidence || "—"}</b><span>Keyakinan tempo</span></div>
                </div>
                <div className="music-story-energy-label">Profil energi lagu · blok 5 detik</div>
                <div className="music-story-energy-bars" role="img" aria-label="Profil energi audio per lima detik">
                  {(analysisData.energy_profile || []).map((item, index) => (
                    <span key={index} title={formatDuration(item.start_seconds) + "–" + formatDuration(item.end_seconds)}
                      style={{ height: Math.max(8, Math.round((item.rms / maxEnergyLevel) * 100)) + "%" }} />
                  ))}
                </div>
                <p className="music-story-analysis-note">Tempo dan kandidat ketukan masih berupa perkiraan dari energi audio. Vokal, instrumen, serta timestamp lirik belum dipisahkan otomatis.</p>
              </div>
            )}
            <label className="music-story-field">Lirik lengkap
              <textarea rows="12" value={lyrics} onChange={event => setLyrics(event.target.value)} placeholder={"Tempel lirik lengkap di sini.\n\nPisahkan setiap baris lirik dengan baris baru."} />
            </label>
            <div className="music-story-form-footer">
              <span>{lyricLines.length} baris lirik · {formatDuration(duration)}</span>
              <div className="music-story-action-row">
                <button type="button" className="music-story-primary" onClick={saveProject} disabled={saving || !ready}>{saving ? "Menyimpan…" : "Simpan Proyek"}</button>
                <button type="button" className="music-story-secondary" onClick={runAnalysis} disabled={saving || analyzing || !ready}>{analyzing ? "Menganalisis…" : "Analisis Audio"}</button>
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
            <div className="music-story-notice"><strong>Catatan tahap ini</strong><p>Proyek, audio, lirik, dan hasil analisis awal tersimpan secara privat. Analisis ini memperkirakan tempo serta profil energi; sinkronisasi vokal dan timestamp lirik menyusul.</p></div>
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
