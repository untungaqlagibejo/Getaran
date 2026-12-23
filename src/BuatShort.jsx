import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import BuatVideo from "./BuatVideo";

function clock(value) {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
}

function parseClock(value) {
  const match = String(value).trim().match(/^(\d{1,3}):(\d{1,2})$/);
  if (!match || Number(match[2]) > 59) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function wavBlob(buffer, start, end) {
  const rate = buffer.sampleRate;
  const first = Math.max(0, Math.floor(start * rate));
  const last = Math.min(buffer.length, Math.floor(end * rate));
  const length = last - first;
  const channels = buffer.numberOfChannels;
  if (length < rate) throw new Error("Potongan musik minimal 1 detik.");
  const bytes = 2;
  const ab = new ArrayBuffer(44 + length * channels * bytes);
  const view = new DataView(ab);
  const write = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  write(0, "RIFF");
  view.setUint32(4, 36 + length * channels * bytes, true);
  write(8, "WAVE"); write(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, channels, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * bytes, true);
  view.setUint16(32, channels * bytes, true); view.setUint16(34, 16, true);
  write(36, "data"); view.setUint32(40, length * channels * bytes, true);
  let offset = 44;
  for (let i = first; i < last; i++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[i]));
      view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

export default function BuatShort({ userId }) {
  const [sourceFile, setSourceFile] = useState(null);
  const [buffer, setBuffer] = useState(null);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [startText, setStartText] = useState("00:00");
  const [endText, setEndText] = useState("00:00");
  const [musicFile, setMusicFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [trimPreviewUrl, setTrimPreviewUrl] = useState("");
  const [continueToCreate, setContinueToCreate] = useState(false);
  const [savedProjects, setSavedProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [selectedProjectId, setSelectedProjectId] = useState("");

  useEffect(() => {
    let active = true;
    async function loadSavedProjects() {
      setLoadingProjects(true);
      const { data, error: listError } = await supabase.from("gv_music_story_projects")
        .select("id,title,duration_seconds,status,render_status,created_at,updated_at")
        .eq("user_id", userId).order("updated_at", { ascending: false }).limit(20);
      if (active && !listError) setSavedProjects(data || []);
      if (active) setLoadingProjects(false);
    }
    loadSavedProjects();
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (!sourceFile) { setPreviewUrl(""); return; }
    const url = URL.createObjectURL(sourceFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [sourceFile]);

  useEffect(() => () => {
    if (buffer?.close) buffer.close();
  }, [buffer]);

  useEffect(() => {
    if (!musicFile) { setTrimPreviewUrl(""); return; }
    const url = URL.createObjectURL(musicFile);
    setTrimPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [musicFile]);

  async function loadMusic(file) {
    if (!file) return;
    setBusy(true); setError(""); setNotice(""); setMusicFile(null); setContinueToCreate(false); setBuffer(null);
    try {
      if (!file.type.startsWith("audio/") && !/\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(file.name)) {
        throw new Error("Pilih file musik/audio, bukan file video.");
      }
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Browser tidak mendukung pembacaan file audio.");
      const context = new AudioContextClass();
      try {
        const decoded = await context.decodeAudioData(await file.arrayBuffer());
        setSourceFile(file); setBuffer(decoded); setStart(0); setEnd(decoded.duration); setStartText("00:00"); setEndText(clock(decoded.duration));
        setNotice("File musik berhasil dimuat. Atur bagian lagu yang ingin digunakan.");
      } finally {
        await context.close();
      }
    } catch (e) {
      setSourceFile(null); setBuffer(null);
      setError(e.message || "File musik tidak dapat dibaca.");
    } finally {
      setBusy(false);
    }
  }

  function applyTrim() {
    try {
      if (!buffer || !sourceFile) throw new Error("Upload file musik terlebih dahulu.");
      const blob = wavBlob(buffer, start, end);
      const base = sourceFile.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-");
      setMusicFile(new File([blob], (base || "musik") + "-short.wav", { type: "audio/wav" }));
      setContinueToCreate(false);
      setError(""); setNotice("Potongan musik berhasil dibuat. Dengarkan hasilnya, lalu lanjutkan ke pembuatan Short.");
    } catch (e) {
      setError(e.message);
    }
  }

  const panel = { border: "1px solid var(--border)", borderRadius: 12, padding: 14, marginTop: 10 };
  const button = { border: 0, borderRadius: 9, padding: "10px 14px", background: "#176b52", color: "#fff", fontWeight: 700, cursor: "pointer" };

  return <section className="content" style={{ maxWidth: 1180, paddingTop: 8 }}>
    <div className="eyebrow" style={{ marginBottom: 4 }}>UPLOAD MUSIK • POTONG AUDIO • SHORT 9:16</div>
    <h1 style={{ margin: "2px 0 6px" }}>Buat Short</h1>
    <p className="login-intro" style={{ margin: "0 0 6px", lineHeight: 1.45 }}>Upload file musik dari perangkat, potong bagian lagu yang diperlukan, lalu lanjutkan proses pembuatan Short.</p>
    <div style={panel}>
      <h3 style={{ margin: "0 0 6px" }}>Proyek Tersimpan</h3>
      {loadingProjects ? <p>Memuat proyek tersimpan...</p> : savedProjects.length ? <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
        {savedProjects.map(project => <div key={project.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: 10, border: "1px solid var(--border)", borderRadius: 10 }}>
          <div style={{ minWidth: 180, flex: "1 1 220px" }}><strong>{project.title || "Proyek tanpa judul"}</strong><div style={{ fontSize: 12, opacity: .7, marginTop: 3 }}>{clock(project.duration_seconds)} · {project.render_status === "completed" ? "Render selesai" : project.status || "Tersimpan"}</div></div>
          <button type="button" style={button} onClick={() => setSelectedProjectId(project.id)}>Lanjutkan Proyek</button>
        </div>)}
      </div> : <p style={{ opacity: .7, marginTop: 8 }}>Belum ada proyek tersimpan.</p>}
    </div>
    <div style={panel}>
      <h3 style={{ margin: "0 0 6px" }}>01 / Upload file musik</h3>
      <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus" disabled={busy} onChange={e => { loadMusic(e.target.files?.[0]); e.target.value = ""; }} style={{ display: "block", marginTop: 12, maxWidth: "100%" }} />
      {busy && <p>Memuat file musik...</p>}
      {sourceFile && <p style={{ marginTop: 10 }}>♫ <strong>{sourceFile.name}</strong> · {buffer ? clock(buffer.duration) : ""}</p>}
    </div>
    {buffer && <div style={panel}>
      <h3 style={{ margin: "0 0 6px" }}>02 / Potong file musik</h3>
      <p>Dengarkan musik terlebih dahulu, lalu atur titik mulai dan selesai untuk memilih bagian lagu.</p>
      <div style={{ margin: "12px 0 18px", padding: 12, border: "1px solid var(--border)", borderRadius: 10 }}>
        <strong style={{ display: "block", marginBottom: 8 }}>♫ Dengarkan file musik</strong>
        {previewUrl && <audio key={previewUrl} controls preload="metadata" src={previewUrl} style={{ display: "block", width: "100%" }}>Browser tidak mendukung pemutar audio.</audio>}
        <p style={{ fontSize: 12, opacity: .7, margin: "7px 0 0" }}>Putar, jeda, dan geser posisi pemutaran untuk mendengarkan bagian lagu sebelum menentukan potongan.</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginTop: 16 }}>
        <div style={{ padding: 12, border: "1px solid var(--border)", borderRadius: 10 }}>
          <label htmlFor="short-start-time" style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>Waktu Mulai (MM:SS)</label>
          <input id="short-start-time" type="text" inputMode="text" placeholder="Contoh: 00:30" value={startText} onChange={e => setStartText(e.target.value)} onBlur={() => { const parsed = parseClock(startText); if (parsed !== null) { const value = Math.min(parsed, Math.max(0, buffer.duration - 1)); setStart(value); if (value >= end) { const nextEnd = Math.min(buffer.duration, value + 1); setEnd(nextEnd); setEndText(clock(nextEnd)); } setStartText(clock(value)); setMusicFile(null); setContinueToCreate(false); } else setStartText(clock(start)); }} style={{ display: "block", boxSizing: "border-box", width: "100%", maxWidth: 220, minHeight: 44, padding: "10px 12px", border: "2px solid #64748b", borderRadius: 8, background: "#ffffff", color: "#111827", fontSize: 17, fontWeight: 700 }} />
        </div>
        <div style={{ padding: 12, border: "1px solid var(--border)", borderRadius: 10 }}>
          <label htmlFor="short-end-time" style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>Waktu Selesai (MM:SS)</label>
          <input id="short-end-time" type="text" inputMode="text" placeholder="Contoh: 03:45" value={endText} onChange={e => setEndText(e.target.value)} onBlur={() => { const parsed = parseClock(endText); if (parsed !== null) { const value = Math.max(start + 1, Math.min(parsed, buffer.duration)); setEnd(value); setEndText(clock(value)); setMusicFile(null); setContinueToCreate(false); } else setEndText(clock(end)); }} style={{ display: "block", boxSizing: "border-box", width: "100%", maxWidth: 220, minHeight: 44, padding: "10px 12px", border: "2px solid #64748b", borderRadius: 8, background: "#ffffff", color: "#111827", fontSize: 17, fontWeight: 700 }} />
        </div>
      </div>
      <label style={{ display: "block", marginTop: 16 }}>Geser titik mulai: {clock(start)}
        <input aria-label="Geser titik mulai" type="range" min="0" max={Math.max(0, buffer.duration - 1)} step="0.1" value={Math.min(start, Math.max(0, buffer.duration - 1))} onChange={e => { const value = Number(e.target.value); setStart(value); setStartText(clock(value)); if (value >= end) { const nextEnd = Math.min(buffer.duration, value + 1); setEnd(nextEnd); setEndText(clock(nextEnd)); } setMusicFile(null); setContinueToCreate(false); }} style={{ width: "100%" }} />
      </label>
      <label style={{ display: "block", marginTop: 12 }}>Geser titik selesai: {clock(end)}
        <input aria-label="Geser titik selesai" type="range" min={Math.min(buffer.duration, start + 1)} max={buffer.duration} step="0.1" value={end} onChange={e => { const value = Number(e.target.value); setEnd(value); setEndText(clock(value)); setMusicFile(null); setContinueToCreate(false); }} style={{ width: "100%" }} />
      </label>
      <p style={{ fontSize: 12, opacity: .7 }}>Masukkan waktu dengan format menit:detik (contoh: 01:25), atau gunakan slider.</p>
      <p>Durasi potongan: <strong>{Math.max(0, end - start).toFixed(1)} detik</strong></p>
      <button type="button" style={button} onClick={applyTrim}>Gunakan Potongan Musik</button>
      {musicFile && <div style={{ marginTop: 14, padding: 14, border: "1px solid #16803d", borderRadius: 10 }}>
        <strong style={{ color: "#16803d" }}>✓ Potongan musik siap</strong>
        <p style={{ margin: "6px 0 10px", fontSize: 13 }}>{musicFile.name} · {clock(end - start)}</p>
        {trimPreviewUrl && <audio key={trimPreviewUrl} controls preload="metadata" src={trimPreviewUrl} style={{ display: "block", width: "100%" }}>Browser tidak mendukung pemutar audio.</audio>}
        <p style={{ fontSize: 12, opacity: .72, margin: "8px 0" }}>Langkah berikutnya: periksa audio, lalu buka alur produksi Short 9:16. File ini akan langsung dipakai tanpa upload ulang.</p>
        <button type="button" style={{ ...button, marginTop: 4 }} onClick={() => { setContinueToCreate(true); setNotice("Potongan musik diteruskan ke alur pembuatan Short 9:16."); setError(""); }}>Lanjutkan Buat Short</button>
      </div>}
    </div>}
    {(notice || error) && <div role={error ? "alert" : "status"} style={{ ...panel, borderColor: error ? "#d92d20" : "#16803d" }}>{error || notice}</div>}
    {selectedProjectId && <BuatVideo key={"saved-short-" + selectedProjectId} userId={userId} initialProjectId={selectedProjectId} renderAspectRatio="9:16" />}
    {musicFile && continueToCreate && <BuatVideo key={musicFile.name + musicFile.size} userId={userId} initialMusicFile={musicFile} hideMusicPicker renderAspectRatio="9:16" />}
  </section>;
}
