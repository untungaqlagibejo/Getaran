import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient";

const TOTAL_SHORTS = 20;
const CLIP_SECONDS = 10;

function safeName(value) {
  return String(value || "flow-short.mp4").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-120);
}

function validateVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const result = { duration: Number(video.duration), width: video.videoWidth, height: video.videoHeight };
      URL.revokeObjectURL(url);
      if (!Number.isFinite(result.duration) || Math.abs(result.duration - CLIP_SECONDS) > 0.55) {
        reject(new Error("Durasi klip harus 10 detik (toleransi 0,55 detik)."));
      } else if (!result.width || !result.height || Math.abs(result.width / result.height - 9 / 16) > 0.025) {
        reject(new Error("Video Flow harus vertikal 9:16."));
      } else resolve(result);
    };
    video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("File video tidak dapat dibaca.")); };
    video.src = url;
  });
}

export default function MusicStoryShorts20({ userId, parentProjectId, onClose }) {
  const [parent, setParent] = useState(null);
  const [clips, setClips] = useState({});
  const [children, setChildren] = useState([]);
  const [busy, setBusy] = useState(false);
  const [uploadingIndex, setUploadingIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [batch, setBatch] = useState(null);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [sourceAudioFile, setSourceAudioFile] = useState(null);
  const [sourceAudioBusy, setSourceAudioBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error: loadError } = await supabase.from("gv_music_story_projects")
        .select("id,user_id,title,audio_storage_path,audio_file_name,audio_mime_type,audio_size_bytes,duration_seconds,lyrics_text,story_concept,storyboard_data,analysis_data")
        .eq("id", parentProjectId).eq("user_id", userId).single();
      if (!active) return;
      if (loadError) { setError("Gagal membaca proyek video utama: " + loadError.message); return; }
      setParent(data);
      const saved = data.analysis_data?.shorts20 || null;
      if (saved?.child_ids?.length) {
        setBatch(saved);
        const { data: rows, error: childError } = await supabase.from("gv_music_story_projects")
          .select("id,title,render_status,render_progress,render_output_path,render_error,analysis_data")
          .eq("user_id", userId).in("id", saved.child_ids);
        if (active && !childError) setChildren(rows || []);
      }
    })();
    return () => { active = false; };
  }, [parentProjectId, userId]);

  useEffect(() => {
    if (!batch?.child_ids?.length) return;
    let active = true;
    const refresh = async () => {
      const { data, error: refreshError } = await supabase.from("gv_music_story_projects")
        .select("id,title,render_status,render_progress,render_output_path,render_error,analysis_data")
        .eq("user_id", userId).in("id", batch.child_ids);
      if (active && !refreshError) setChildren(data || []);
    };
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [batch?.batch_id, userId]);

  const storyboard = Array.isArray(parent?.storyboard_data) ? parent.storyboard_data : [];
  const plans = useMemo(() => Array.from({ length: TOTAL_SHORTS }, (_, index) => {
    const sourceIndex = TOTAL_SHORTS === 1 ? 0 : Math.round(index * Math.max(0, storyboard.length - 1) / (TOTAL_SHORTS - 1));
    const scene = storyboard[sourceIndex] || {};
    const sourceStart = Math.max(0, Math.min(
      Math.max(0, Number(parent?.duration_seconds || 0) - CLIP_SECONDS),
      Number(scene.start_seconds ?? index * (Number(parent?.duration_seconds || 0) / TOTAL_SHORTS))
    ));
    const originalPrompt = String(scene.prompt || scene.sceneDirection || scene.conceptCue || "");
    const prompt = [
      "BUAT SATU VIDEO FLOW BARU UNTUK SHORT GETARAN VIRTUAL.",
      "DURASI WAJIB: 10 DETIK. RASIO: 9:16 VERTIKAL. RESOLUSI: 360p. MODEL: Omni 1.2 Flash.",
      "Gunakan adegan dan karakter dari cerita video utama berikut, tetapi susun komposisi khusus layar vertikal. Jangan menampilkan lirik, subtitle, watermark, atau orang bernyanyi.",
      originalPrompt.replace(/16:9\s*\(?horizontal\)?/gi, "9:16 (vertical)").replace(/1920\s*:\s*1080/gi, "1080:1920")
    ].filter(Boolean).join("\n\n");
    return { index: index + 1, sourceIndex: sourceIndex + 1, start: sourceStart, scene, prompt };
  }), [parent?.duration_seconds, storyboard]);

  async function driveToken() {
    const { data, error: tokenError } = await supabase.functions.invoke("music-story-drive-worker-token", { body: { action: "access_token" } });
    if (tokenError) throw tokenError;
    if (!data?.access_token) throw new Error(data?.error || "Akses Google Drive gagal.");
    return data.access_token;
  }

  async function driveRequest(url, token, options = {}) {
    const response = await fetch(url, { ...options, headers: { Authorization: "Bearer " + token, ...(options.headers || {}) } });
    if (!response.ok) throw new Error("Google Drive " + response.status + ": " + (await response.text()).slice(0, 400));
    return response;
  }

  async function ensureFolder(name, parentId, token) {
    const query = "name = '" + name.replace(/'/g, "\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" + (parentId ? " and '" + parentId + "' in parents" : "");
    const response = await driveRequest("https://www.googleapis.com/drive/v3/files?" + new URLSearchParams({ q: query, fields: "files(id,name)", pageSize: "20" }), token);
    const found = await response.json();
    if (found.files?.length) return found.files[0].id;
    const created = await driveRequest("https://www.googleapis.com/drive/v3/files?fields=id,name", token, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", ...(parentId ? { parents: [parentId] } : {}) })
    });
    const folder = await created.json();
    if (!folder.id) throw new Error("Folder Google Drive gagal dibuat.");
    return folder.id;
  }

  async function verifyAudioPath(path) {
    if (!String(path || "").startsWith("drive:")) throw new Error("Alamat musik bukan file Google Drive yang valid. Pilih file musik pengganti.");
    const token = await driveToken();
    const fileId = String(path).slice(6);
    const response = await driveRequest("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?fields=id,name,mimeType,size,trashed", token);
    const metadata = await response.json();
    if (!metadata.id || metadata.trashed || !String(metadata.mimeType || "").startsWith("audio/")) {
      throw new Error("File musik tidak ditemukan, sudah dihapus, atau tidak dapat diakses akun Google Drive GV. Pilih file musik pengganti.");
    }
    return metadata;
  }

  function readAudioDuration(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = "metadata";
      audio.onloadedmetadata = () => {
        const duration = Number(audio.duration);
        URL.revokeObjectURL(url);
        if (!Number.isFinite(duration) || duration <= 0) reject(new Error("Durasi file musik tidak dapat dibaca."));
        else resolve(duration);
      };
      audio.onerror = () => { URL.revokeObjectURL(url); reject(new Error("File musik tidak dapat dibuka.")); };
      audio.src = url;
    });
  }

  async function uploadSourceAudio(file) {
    const token = await driveToken();
    const root = await ensureFolder("GETARAN VIRTUAL", null, token);
    const videoFolder = await ensureFolder("Buat Video", root, token);
    const projectFolder = await ensureFolder(parentProjectId, videoFolder, token);
    const musicFolder = await ensureFolder("Musik", projectFolder, token);
    const metadata = {
      name: Date.now() + "-" + safeName(file.name),
      mimeType: file.type || "audio/mpeg",
      parents: [musicFolder]
    };
    const session = await driveRequest("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name", token, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": file.type || "audio/mpeg",
        "X-Upload-Content-Length": String(file.size)
      },
      body: JSON.stringify(metadata)
    });
    const uploadUrl = session.headers.get("Location");
    if (!uploadUrl) throw new Error("Google Drive tidak memberikan alamat upload musik.");
    const uploaded = await driveRequest(uploadUrl, token, {
      method: "PUT",
      headers: { "Content-Type": file.type || "audio/mpeg" },
      body: file
    });
    const saved = await uploaded.json();
    if (!saved.id) throw new Error("Google Drive belum mengonfirmasi musik tersimpan.");
    const path = "drive:" + saved.id;
    await verifyAudioPath(path);
    return path;
  }

  async function replaceAudioAndRetry() {
    if (sourceAudioBusy || !sourceAudioFile || !parent || !batch?.child_ids?.length) return;
    if (batch.child_ids.length !== TOTAL_SHORTS || children.length !== TOTAL_SHORTS) {
      setError("Data 20 proyek Short belum lengkap. Muat ulang jendela ini sebelum memperbaiki musik.");
      return;
    }
    if (children.some(child => ["queued", "processing"].includes(child.render_status))) {
      setError("Masih ada Short dalam antrean atau sedang dirender. Tunggu hingga statusnya selesai sebelum mengulang.");
      return;
    }
    const failed = children.filter(child => child.render_status === "failed");
    if (!failed.length) {
      setError("Tidak ada Short berstatus gagal yang perlu diulang.");
      return;
    }
    setSourceAudioBusy(true); setError(""); setMessage("Memeriksa durasi dan mengunggah musik pengganti ke Google Drive...");
    try {
      const duration = await readAudioDuration(sourceAudioFile);
      const requiredDuration = Math.max(...plans.map(plan => plan.start + CLIP_SECONDS));
      if (duration + 0.25 < requiredDuration) {
        throw new Error("Durasi musik " + duration.toFixed(1) + " detik, tetapi potongan terakhir membutuhkan " + requiredDuration.toFixed(1) + " detik. Pilih audio lengkap yang sesuai.");
      }
      const audioPath = await uploadSourceAudio(sourceAudioFile);
      const audioMime = sourceAudioFile.type || "audio/mpeg";
      const now = new Date().toISOString();
      const { data: parentSaved, error: parentError } = await supabase.from("gv_music_story_projects")
        .update({
          audio_storage_path: audioPath,
          audio_file_name: sourceAudioFile.name,
          audio_mime_type: audioMime,
          audio_size_bytes: sourceAudioFile.size,
          updated_at: now
        })
        .eq("id", parentProjectId).eq("user_id", userId).select("id").single();
      if (parentError || !parentSaved?.id) throw new Error("Musik baru sudah di Drive, tetapi metadata proyek utama gagal diperbarui: " + (parentError?.message || "proyek tidak ditemukan."));
      const failedIds = failed.map(child => child.id);
      const { data: resetRows, error: childUpdateError } = await supabase.from("gv_music_story_projects")
        .update({
          audio_storage_path: audioPath,
          audio_file_name: sourceAudioFile.name,
          audio_mime_type: audioMime,
          audio_size_bytes: sourceAudioFile.size,
          render_status: "not_started",
          render_progress: 0,
          render_error: null,
          updated_at: now
        })
        .eq("user_id", userId).in("id", failedIds).eq("render_status", "failed")
        .select("id");
      if (childUpdateError) throw new Error("Musik proyek utama sudah diperbarui, tetapi pembaruan proyek Short gagal: " + childUpdateError.message);
      if ((resetRows || []).length !== failedIds.length) throw new Error("Jumlah proyek Short yang diperbarui tidak cocok. Render belum dikirim ulang.");
      setParent(current => ({ ...current, audio_storage_path: audioPath, audio_file_name: sourceAudioFile.name, audio_mime_type: audioMime, audio_size_bytes: sourceAudioFile.size }));
      setMessage("Musik baru terverifikasi. Mengirim ulang " + failedIds.length + " Short yang gagal ke Railway...");
      const dispatchFailures = [];
      for (let i = 0; i < failedIds.length; i++) {
        const child = failed.find(row => row.id === failedIds[i]);
        const shortNumber = Number(child.analysis_data?.shorts_index || i + 1);
        const { data, error: dispatchError } = await supabase.functions.invoke("dispatch-music-story-render", { body: { project_id: failedIds[i] } });
        if (dispatchError || !data?.success) {
          const reason = data?.error || dispatchError?.message || "Gagal mengirim ke Railway.";
          dispatchFailures.push("Short " + shortNumber + ": " + reason);
          await supabase.from("gv_music_story_projects").update({ render_status: "failed", render_error: reason, updated_at: new Date().toISOString() }).eq("id", failedIds[i]).eq("user_id", userId);
        }
      }
      await refreshChildren(batch.child_ids);
      if (dispatchFailures.length) {
        setError("Sebagian tugas belum terkirim: " + dispatchFailures.join(" · ") + ". Tekan ulang setelah status gagal tampil.");
        setMessage("");
      } else {
        setMessage(failedIds.length + " Short yang gagal berhasil dikirim ulang ke Railway. Video Flow lama tetap digunakan; tidak perlu upload ulang.");
        setSourceAudioFile(null);
      }
    } catch (retryError) {
      setError(retryError.message || "Gagal memperbarui musik dan mengulang render.");
      setMessage("");
    } finally { setSourceAudioBusy(false); }
  }

  async function uploadFlowClip(file, index) {
    await validateVideo(file);
    const token = await driveToken();
    const root = await ensureFolder("GETARAN VIRTUAL", null, token);
    const storyFolder = await ensureFolder("Music Story Shorts", root, token);
    const parentFolder = await ensureFolder(parentProjectId, storyFolder, token);
    const batchFolder = await ensureFolder(batch?.batch_id || "shorts-20", parentFolder, token);
    const metadata = { name: String(index).padStart(2, "0") + "-" + safeName(file.name), mimeType: file.type || "video/mp4", parents: [batchFolder] };
    const session = await driveRequest("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink", token, {
      method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": file.type || "video/mp4", "X-Upload-Content-Length": String(file.size) },
      body: JSON.stringify(metadata)
    });
    const uploadUrl = session.headers.get("Location");
    if (!uploadUrl) throw new Error("Google Drive tidak memberikan alamat upload.");
    const uploaded = await driveRequest(uploadUrl, token, { method: "PUT", headers: { "Content-Type": file.type || "video/mp4" }, body: file });
    const result = await uploaded.json();
    if (!result.id) throw new Error("Google Drive tidak mengonfirmasi upload klip.");
    return "drive:" + result.id;
  }

  async function handleFile(index, file) {
    if (!file || !parent) return;
    setError(""); setMessage(""); setUploadingIndex(index);
    try {
      const path = await uploadFlowClip(file, index);
      setClips(current => ({ ...current, [index]: { name: file.name, path } }));
      setMessage("Klip Short " + index + " berhasil disimpan di Google Drive.");
    } catch (uploadError) {
      setError("Short " + index + ": " + (uploadError.message || "Upload gagal."));
    } finally { setUploadingIndex(0); }
  }

  async function createAndQueue() {
    if (!parent || busy) return;
    const missing = plans.filter(plan => !clips[plan.index]?.path);
    if (missing.length) { setError("Masih ada " + missing.length + " video Flow yang belum diunggah."); return; }
    if (!parent.audio_storage_path) { setError("File musik sumber pada proyek utama tidak ditemukan. Pilih file musik pengganti."); return; }
    setBusy(true); setError(""); setMessage("Menyimpan 20 proyek Short dan mengirim render ke Railway...");
    const batchId = batch?.batch_id || crypto.randomUUID();
    const childIds = [];
    try {
      await verifyAudioPath(parent.audio_storage_path);
      for (const plan of plans) {
        const childId = batch?.child_ids?.[plan.index - 1] || crypto.randomUUID();
        const childAnalysis = {
          visual_aspect_ratio: "9:16",
          shorts_parent_project_id: parentProjectId,
          shorts_batch_id: batchId,
          shorts_index: plan.index,
          audio_segment_start_seconds: Number(plan.start.toFixed(3)),
          audio_segment_duration_seconds: CLIP_SECONDS
        };
        const payload = {
          id: childId, user_id: userId,
          title: (parent.title || "Music Story") + " · Short " + String(plan.index).padStart(2, "0"),
          audio_storage_path: parent.audio_storage_path,
          audio_file_name: parent.audio_file_name || parent.title || "music-story-audio",
          duration_seconds: CLIP_SECONDS,
          lyrics_text: String(plan.scene.conceptCue || plan.scene.storyBeat || ""),
          story_concept: "Short vertikal dari Music Story induk: " + parent.title,
          analysis_data: childAnalysis,
          storyboard_data: [{ number: 1, start_seconds: 0, seconds: CLIP_SECONDS, end_seconds: CLIP_SECONDS, prompt: plan.prompt, clip_storage_path: clips[plan.index].path, storyBeat: plan.scene.storyBeat || "" }],
          status: "approved",
          render_status: "not_started"
        };
        const { error: insertError } = await supabase.from("gv_music_story_projects").upsert(payload, { onConflict: "id" });
        if (insertError) throw new Error("Gagal menyimpan Short " + plan.index + ": " + insertError.message);
        childIds.push(childId);
      }
      const savedBatch = { batch_id: batchId, child_ids: childIds, status: "queued", created_at: new Date().toISOString() };
      const { error: parentUpdateError } = await supabase.from("gv_music_story_projects")
        .update({ analysis_data: { ...(parent.analysis_data || {}), shorts20: savedBatch }, updated_at: new Date().toISOString() })
        .eq("id", parentProjectId).eq("user_id", userId);
      if (parentUpdateError) throw parentUpdateError;
      setBatch(savedBatch);
      for (let i = 0; i < childIds.length; i++) {
        const { data: dispatchData, error: dispatchError } = await supabase.functions.invoke("dispatch-music-story-render", { body: { project_id: childIds[i] } });
        if (dispatchError || !dispatchData?.success) throw new Error("Short " + (i + 1) + " gagal masuk antrean Railway: " + (dispatchData?.error || dispatchError?.message || "Kesalahan tidak diketahui"));
      }
      setMessage("20 Shorts berhasil masuk antrean render Railway. Pantau progres di bawah; hasil akan muncul satu per satu di Short Jadi.");
      await refreshChildren(childIds);
    } catch (createError) {
      setError(createError.message || "Gagal memulai produksi 20 Shorts.");
      if (childIds.length) {
        const partial = { batch_id: batchId, child_ids: childIds, status: "partial", created_at: new Date().toISOString() };
        setBatch(partial);
        await supabase.from("gv_music_story_projects").update({ analysis_data: { ...(parent.analysis_data || {}), shorts20: partial } }).eq("id", parentProjectId).eq("user_id", userId);
      }
    } finally { setBusy(false); }
  }

  async function refreshChildren(ids = batch?.child_ids || []) {
    if (!ids.length) return;
    const { data } = await supabase.from("gv_music_story_projects")
      .select("id,title,render_status,render_progress,render_output_path,render_error,analysis_data")
      .eq("user_id", userId).in("id", ids);
    setChildren(data || []);
  }

  async function scheduleTwenty() {
    if (scheduleBusy || children.length !== TOTAL_SHORTS || children.some(child => child.render_status !== "completed" || !child.render_output_path)) {
      setError("Tunggu sampai seluruh 20 Shorts selesai dirender di Railway.");
      return;
    }
    setScheduleBusy(true); setError(""); setMessage("");
    try {
      const { data: parentPublication, error: parentPubError } = await supabase.from("gv_video_publications")
        .select("id,scheduled_at,status").eq("user_id", userId).eq("music_story_project_id", parentProjectId)
        .eq("source_type", "music_story").eq("status", "scheduled").not("scheduled_at", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (parentPubError) throw parentPubError;
      if (!parentPublication?.scheduled_at) throw new Error("Jadwalkan video utama terlebih dahulu di Publikasi YouTube. Jadwal 20 Shorts dihitung dari waktu tayang video utama.");
      const { data: existing, error: existingError } = await supabase.from("gv_video_publications")
        .select("id,music_story_project_id").eq("user_id", userId).in("music_story_project_id", batch.child_ids);
      if (existingError) throw existingError;
      const existingIds = new Set((existing || []).map(row => row.music_story_project_id));
      const parentTime = new Date(parentPublication.scheduled_at).getTime();
      const inserts = [];
      for (let i = 0; i < TOTAL_SHORTS; i++) {
        const child = children.find(row => row.id === batch.child_ids[i]);
        if (!child || existingIds.has(child.id)) continue;
        const scheduledAt = new Date(parentTime + (i + 1) * 40 * 60 * 1000).toISOString();
        inserts.push({
          user_id: userId, source_type: "music_story", music_story_project_id: child.id,
          project_id: null, youtube_title: (parent.title || "Getaran Virtual") + " · Short " + String(i + 1).padStart(2, "0"),
          description: "🎵 " + (parent.title || "Getaran Virtual") + "\n\nShort dari Getaran Virtual. Tonton video utama di channel Getaran Virtual.\n#GetaranVirtual #Shorts #MusikIndonesia",
          tags: ["Getaran Virtual", "Shorts", "Musik Indonesia"],
          scheduled_at: scheduledAt, status: "scheduled", playlist_name: null, error_message: null
        });
      }
      if (inserts.length) {
        const { error: insertError } = await supabase.from("gv_video_publications").insert(inserts);
        if (insertError) throw insertError;
      }
      setMessage("Jadwal 20 Shorts tersimpan di Publikasi YouTube: Short 1 mulai 40 menit setelah video utama, lalu setiap 40 menit sampai Short 20. Pengunggahan tetap memakai mekanisme YouTube GV yang sudah ada.");
    } catch (scheduleError) { setError(scheduleError.message || "Gagal membuat jadwal Shorts."); }
    finally { setScheduleBusy(false); }
  }

  const completedCount = children.filter(child => child.render_status === "completed" && child.render_output_path).length;
  const queuedCount = children.filter(child => ["queued", "processing"].includes(child.render_status)).length;

  return <div className="shorts-crop-modal" role="dialog" aria-modal="true" aria-label="Produksi 20 Shorts Music Story">
    <div className="shorts-crop-dialog" style={{ width: "min(1080px, 96vw)", maxHeight: "92vh", overflow: "auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div><h2>Produksi 20 Shorts · Music Story</h2><p>20 video Flow baru · 10 detik · vertikal 9:16 · musik otomatis dari lagu utama.</p></div>
        <button type="button" className="video-result-management-item" onClick={onClose}>Tutup</button>
      </div>
      {!parent ? <p>Memuat proyek utama...</p> : <>
        <p><strong>{parent.title}</strong> · {Number(parent.duration_seconds || 0).toFixed(0)} detik · {storyboard.length} adegan sumber.</p>
        {batch && <section style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12, margin: "12px 0" }}>
          <strong>Perbaiki musik sumber 20 Shorts</strong>
          <p style={{ margin: "6px 0", fontSize: 13 }}>Jika musik lama tidak bisa diakses Google Drive, pilih ulang file musik lengkap. Sistem akan memeriksa file, memperbarui proyek utama dan proyek Short yang gagal, lalu mengirim ulang render ke Railway. Video Flow tidak perlu diunggah ulang.</p>
          <label style={{ display: "block", fontSize: 13 }}>Pilih file musik pengganti (MP3, WAV, atau audio lain)
            <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg" disabled={busy || sourceAudioBusy}
              onChange={event => setSourceAudioFile(event.target.files?.[0] || null)} />
          </label>
          {sourceAudioFile && <small style={{ display: "block", marginTop: 6 }}>Dipilih: {sourceAudioFile.name} · {(sourceAudioFile.size / (1024 * 1024)).toFixed(1)} MB</small>}
          <button type="button" className="shorts-create-button" style={{ marginTop: 8 }} disabled={!sourceAudioFile || sourceAudioBusy || busy || children.length !== TOTAL_SHORTS || !children.some(child => child.render_status === "failed")}
            onClick={replaceAudioAndRetry}>{sourceAudioBusy ? "Memperbaiki musik dan mengirim render..." : "Simpan Musik Pengganti & Ulangi Render Gagal"}</button>
        </section>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 10 }}>
          {plans.map(plan => <article key={plan.index} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}>
            <strong>Short {String(plan.index).padStart(2, "0")}</strong>
            <small style={{ display: "block", opacity: .7, margin: "4px 0" }}>Referensi adegan {plan.sourceIndex} · audio {Math.floor(plan.start / 60)}:{String(Math.floor(plan.start % 60)).padStart(2, "0")}</small>
            <textarea readOnly value={plan.prompt} rows={5} style={{ width: "100%", resize: "vertical", fontSize: 12 }} />
            <button type="button" className="video-result-download" onClick={() => navigator.clipboard.writeText(plan.prompt)}>Salin Prompt Flow</button>
            <label style={{ display: "block", marginTop: 8, fontSize: 12 }}>Upload video Flow 10 detik 9:16
              <input type="file" accept="video/mp4,video/quicktime,.mp4,.mov" disabled={busy || uploadingIndex === plan.index}
                onChange={event => handleFile(plan.index, event.target.files?.[0])} />
            </label>
            <small>{uploadingIndex === plan.index ? "Mengunggah ke Google Drive..." : clips[plan.index]?.name || "Belum diunggah"}</small>
          </article>)}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
          <button type="button" className="shorts-create-button" disabled={busy || Object.keys(clips).length !== TOTAL_SHORTS} onClick={createAndQueue}>{busy ? "Menyiapkan 20 Shorts..." : "Render 20 Shorts di Railway"}</button>
          <button type="button" className="video-result-download" disabled={scheduleBusy || completedCount !== TOTAL_SHORTS} onClick={scheduleTwenty}>{scheduleBusy ? "Menyimpan jadwal..." : "Buat Jadwal 20 Shorts"}</button>
        </div>
        {batch && <div style={{ marginTop: 16 }}>
          <strong>Progres render: {completedCount}/20 selesai · {queuedCount} dalam antrean/proses</strong>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 8, marginTop: 8 }}>
            {[...children].sort((a,b) => Number(a.analysis_data?.shorts_index || 0) - Number(b.analysis_data?.shorts_index || 0)).map(child => <div key={child.id} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 8 }}>
              <strong>Short {child.analysis_data?.shorts_index || "?"}</strong>
              <div>{child.render_status || "draft"} · {Number(child.render_progress || 0)}%</div>
              {child.render_error && <small style={{ color: "var(--danger)" }}>{child.render_error}</small>}
            </div>)}
          </div>
        </div>}
      </>}
      {message && <div className="music-message success" style={{ marginTop: 12 }}>{message}</div>}
      {error && <div className="music-message error" style={{ marginTop: 12 }}>{error}</div>}
    </div>
  </div>;
}
