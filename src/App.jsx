import React, { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import CafeSessionMasterReferences from "./CafeSessionMasterReferences";


function cleanYoutubeTitle(value) {
  return String(value || "")
    .replace(/\bshorts?\b/gi, "")
    .replace(/\s*([|–—-])\s*/g, " $1 ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([|–—-])/g, "$1")
    .replace(/([|–—-])\s*([|–—-])/g, "$1")
    .replace(/^\s*[|–—-]+\s*|\s*[|–—-]+\s*$/g, "")
    .trim()
    .slice(0, 100);
}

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
const PLAYLIST_DESCRIPTIONS = {
  "LAGU GALAU & PATAH HATI": "Kumpulan lagu tentang patah hati, kehilangan, perpisahan, rindu yang menyakitkan, dan perjalanan untuk bangkit kembali. Temani setiap rasa yang sulit diungkapkan lewat musik.",
  "LAGU CINTA & ROMANTIS": "Kumpulan lagu tentang cinta, kasih sayang, kesetiaan, jatuh hati, dan kisah romantis. Musik untuk menemani momen bersama orang tersayang dan setiap cerita cinta.",
  "MUSIK AKUSTIK & SANTAI": "Pilihan musik akustik dan lagu bernuansa lembut untuk bersantai, menemani waktu luang, bekerja, menikmati pagi atau senja, dan menenangkan pikiran.",
  "DANGDUT POP MODERN": "Kumpulan lagu dangdut pop modern dengan sentuhan koplo, melodi pop yang mudah diingat, dan irama yang enerjik. Cocok untuk menemani suasana ceria dan bergoyang."
};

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
  { label: "Video 16:9", icon: "▰" },
  { label: "Short 9:16", icon: "▯" },
  { label: "Cafe Session", icon: "♫" },
  { label: "Publikasi", icon: "↗" },
  { label: "Pengaturan", icon: "⚙" },
];


function PublicationManager({ userId, initialProjectId = "" }) {
  const [projects, setProjects] = useState([]);
  const [publications, setPublications] = useState([]);
  const [selectedProject, setSelectedProject] = useState("");
  const [publicationType, setPublicationType] = useState("video");
  const [selectedShortParent, setSelectedShortParent] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [playlist, setPlaylist] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("19:00");
  const [youtubeVideoId, setYoutubeVideoId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [metadataGenerating, setMetadataGenerating] = useState(false);
  const [metadataMessage, setMetadataMessage] = useState("");
  const metadataRequestRef = useRef(0);
  const [youtubeConnection, setYoutubeConnection] = useState({ connected: false, channel_title: "" });
  const [youtubeBusy, setYoutubeBusy] = useState(false);
  const [uploadingId, setUploadingId] = useState("");
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [backfillProgress, setBackfillProgress] = useState("");
  const [batchPublishing, setBatchPublishing] = useState(false);
  const [batchProgress, setBatchProgress] = useState("");

  async function loadData() {
    setLoading(true); setError("");
    const [projectResult, publicationResult] = await Promise.all([
      supabase.from("gv_video_projects")
        .select("id,title,aspect_ratio,status,output_path,thumbnail_asset_id,video_asset_id,category,project_settings,created_at")
        .eq("user_id", userId).in("status", ["ready","completed","published"])
        .order("created_at", { ascending: false }),
      supabase.from("gv_video_publications")
        .select("id,project_id,youtube_title,description,tags,playlist_name,scheduled_at,status,youtube_video_id,error_message,created_at")
        .eq("user_id", userId).order("created_at", { ascending: false })
    ]);
    if (projectResult.error) setError("Gagal memuat video siap publikasi: " + projectResult.error.message);
    else {
      const projectRows = projectResult.data || [];
      const thumbnailIds = [...new Set(projectRows.map(project => project.thumbnail_asset_id).filter(Boolean))];
      let thumbnailMap = {};
      if (thumbnailIds.length) {
        const { data: assets } = await supabase.from("gv_media_assets")
          .select("id,storage_path").in("id", thumbnailIds).eq("user_id", userId).eq("asset_type", "thumbnail");
        const signed = await Promise.all((assets || []).map(async asset => {
          const { data } = await supabase.storage.from("gv-thumbnails").createSignedUrl(asset.storage_path, 60 * 60);
          return [asset.id, data?.signedUrl || ""];
        }));
        thumbnailMap = Object.fromEntries(signed);
      }
      setProjects(projectRows.map(project => ({ ...project, thumbnailUrl: thumbnailMap[project.thumbnail_asset_id] || "" })));
    }
    if (publicationResult.error) setError("Gagal memuat daftar publikasi: " + publicationResult.error.message);
    else setPublications(publicationResult.data || []);
    setLoading(false);
  }
  async function loadYoutubeConnection() {
    const { data, error: connectionError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "status" } });
    if (!connectionError && data) setYoutubeConnection({ connected: Boolean(data.connected), channel_title: data.channel_title || "" });
  }
  useEffect(() => {
    loadData();
    loadYoutubeConnection();
    const params = new URLSearchParams(window.location.search);
    const youtubeStatus = params.get("youtube");
    if (youtubeStatus === "connected") setMessage("Akun YouTube berhasil dihubungkan: " + (params.get("youtube_message") || "Channel terhubung") + ".");
    if (youtubeStatus === "error") setError("Koneksi YouTube gagal: " + (params.get("youtube_message") || "Silakan coba lagi."));
    if (youtubeStatus) {
      params.delete("youtube"); params.delete("youtube_message");
      const query = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
    }
  }, [userId]);

  const currentProject = projects.find(item => item.id === selectedProject);
  const selectableProjects = projects.filter(project => project.project_settings?.workflow_type !== "kata_bijak_short"
    && String(project.aspect_ratio || "").includes("16:9"));
  const selectableShorts = projects.filter(project => {
    const settings = project.project_settings || {};
    const parent = projects.find(item => item.id === selectedShortParent);
    return settings.workflow_type === "kata_bijak_short"
      && settings.parent_project_id === selectedShortParent
      && (!parent?.project_settings?.shorts_batch_id || settings.shorts_batch_id === parent.project_settings.shorts_batch_id);
  }).sort((a, b) => Number(a.project_settings?.short_index || 0) - Number(b.project_settings?.short_index || 0));
  useEffect(() => {
    if (initialProjectId && projects.some(project => project.id === initialProjectId) && selectedProject !== initialProjectId) {
      const initialProject = projects.find(project => project.id === initialProjectId);
      if (initialProject?.project_settings?.workflow_type === "kata_bijak_short") {
        setPublicationType("short");
        setSelectedShortParent(initialProject.project_settings.parent_project_id || "");
      } else setPublicationType("video");
      chooseProject(initialProjectId);
    }
  }, [initialProjectId, projects]);
  async function chooseProject(id) {
    const requestId = ++metadataRequestRef.current;
    setSelectedProject(id);
    setMetadataMessage("");
    const project = projects.find(item => item.id === id);
    if (!project) {
      setMetadataGenerating(false);
      return;
    }
    setTitle("");
    setDescription("");
    setTags("");
    setMetadataGenerating(true);
    setMetadataMessage("AI sedang membuat judul YouTube baru, deskripsi, dan tag dari genre serta subtitle/lirik video...");
    const { data, error: metadataError } = await supabase.functions.invoke("generate-publication-metadata", {
      body: { project_id: id }
    });
    if (requestId !== metadataRequestRef.current) return;
    setMetadataGenerating(false);
    if (metadataError || data?.error) {
      setMetadataMessage("Metadata otomatis gagal dibuat: " + (data?.error || metadataError?.message || "Kesalahan tidak diketahui") + ". Kamu tetap bisa mengisi kolom secara manual.");
      return;
    }
    setTitle(cleanYoutubeTitle(data.title));
    setDescription(data.description || "");
    setTags(Array.isArray(data.tags) ? data.tags.join(", ") : "");
    setMetadataMessage("Judul YouTube, deskripsi, dan tag berhasil dibuat otomatis. Silakan periksa atau edit sebelum menyimpan.");
  }
  function resetForm() {
    metadataRequestRef.current += 1;
    setMetadataGenerating(false); setMetadataMessage("");
    setEditingId(""); setSelectedProject(""); setPublicationType("video"); setSelectedShortParent(""); setTitle(""); setDescription("");
    setTags(""); setPlaylist(""); setScheduleDate("");
    setScheduleTime("19:00"); setYoutubeVideoId("");
  }
  async function editPublication(item) {
    const requestId = ++metadataRequestRef.current;
    const publicationProject = projects.find(project => project.id === item.project_id);
    setMetadataGenerating(false); setMetadataMessage("");
    setPublicationType(publicationProject?.project_settings?.workflow_type === "kata_bijak_short" ? "short" : "video");
    setSelectedShortParent(publicationProject?.project_settings?.parent_project_id || "");
    setEditingId(item.id); setSelectedProject(item.project_id); setTitle(cleanYoutubeTitle(item.youtube_title));
    setDescription(item.description || ""); setTags((item.tags || []).join(", "));
    setPlaylist(item.playlist_name || "");
    if (item.scheduled_at) {
      const date = new Date(item.scheduled_at);
      const local = new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString();
      setScheduleDate(local.slice(0,10)); setScheduleTime(local.slice(11,16));
    } else { setScheduleDate(""); setScheduleTime("19:00"); }
    setYoutubeVideoId(item.youtube_video_id || "");
    setMessage(""); setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });

    // Older scheduled items may have been queued before metadata generation was connected.
    // Backfill only missing metadata; never change the scheduled time, status, playlist, or video ID.
    const hasDescription = Boolean(String(item.description || "").trim());
    const existingTags = Array.isArray(item.tags) ? item.tags : [];
    if ((!hasDescription || existingTags.length === 0) && publicationProject) {
      setMetadataGenerating(true);
      setMetadataMessage("Melengkapi deskripsi dan tag otomatis dari lirik video...");
      const { data, error: metadataError } = await supabase.functions.invoke("generate-publication-metadata", {
        body: { project_id: item.project_id }
      });
      if (requestId !== metadataRequestRef.current) return;
      setMetadataGenerating(false);
      if (metadataError || data?.error || !data?.description || !Array.isArray(data?.tags) || data.tags.length < 5) {
        setMetadataMessage("Metadata otomatis belum berhasil dibuat: " + (data?.error || metadataError?.message || "Hasil AI belum lengkap") + ". Jadwal tetap aman dan tidak diubah.");
        return;
      }
      const nextDescription = hasDescription ? item.description : String(data.description).trim();
      const nextTags = existingTags.length ? existingTags : data.tags.map(tag => String(tag).trim()).filter(Boolean);
      const { data: updatedPublication, error: updateError } = await supabase.from("gv_video_publications")
        .update({ description: nextDescription, tags: nextTags })
        .eq("id", item.id).eq("user_id", userId)
        .select("id").maybeSingle();
      if (requestId !== metadataRequestRef.current) return;
      if (updateError || !updatedPublication?.id) {
        const saveReason = updateError?.message || "Database tidak mengonfirmasi perubahan pada baris antrean.";
        setMetadataMessage("Deskripsi dan tag berhasil dibuat, tetapi belum terbukti tersimpan: " + saveReason + ". Jadwal tetap aman dan tidak diubah.");
        setDescription(nextDescription); setTags(nextTags.join(", "));
        return;
      }
      setDescription(nextDescription);
      setTags(nextTags.join(", "));
      setMetadataMessage("Deskripsi dan tag berhasil dibuat dan disimpan. Jadwal tayang tetap sama.");
      await loadData();
    }
  }
  async function backfillMissingPublicationMetadata() {
    const pending = publications.filter(item =>
      !String(item.description || "").trim() || !Array.isArray(item.tags) || item.tags.length === 0
    );
    if (!pending.length) {
      setMessage("Semua publikasi sudah memiliki deskripsi dan tag.");
      return;
    }
    setBackfillBusy(true); setError(""); setMessage("");
    let saved = 0;
    const failed = [];
    for (let index = 0; index < pending.length; index += 1) {
      const item = pending[index];
      setBackfillProgress("Melengkapi metadata " + (index + 1) + " dari " + pending.length + ": " + (item.youtube_title || "Video"));
      try {
        const { data, error: metadataError } = await supabase.functions.invoke("generate-publication-metadata", {
          body: { project_id: item.project_id }
        });
        if (metadataError || data?.error || !data?.description || !Array.isArray(data?.tags) || data.tags.length < 5) {
          throw new Error(data?.error || metadataError?.message || "Hasil AI belum lengkap");
        }
        const nextDescription = String(item.description || "").trim() ? item.description : String(data.description).trim();
        const nextTags = Array.isArray(item.tags) && item.tags.length
          ? item.tags : data.tags.map(tag => String(tag).trim()).filter(Boolean);
        const { data: updatedPublication, error: updateError } = await supabase.from("gv_video_publications")
          .update({ description: nextDescription, tags: nextTags })
          .eq("id", item.id).eq("user_id", userId)
          .select("id").maybeSingle();
        if (updateError || !updatedPublication?.id) {
          throw new Error(updateError?.message || "Database tidak mengonfirmasi penyimpanan");
        }
        saved += 1;
      } catch (err) {
        failed.push((item.youtube_title || item.id) + ": " + (err instanceof Error ? err.message : "Gagal"));
      }
    }
    setBackfillBusy(false); setBackfillProgress("");
    await loadData();
    setMessage("Pelengkapan metadata selesai: " + saved + " dari " + pending.length + " publikasi berhasil disimpan." +
      (failed.length ? " " + failed.length + " belum berhasil; jadwal tetap tidak berubah." : " Semua deskripsi dan tag sudah tersimpan."));
    if (failed.length) console.warn("Publication metadata backfill failures:", failed);
  }
  async function savePublication(asScheduled) {
    if (!selectedProject) { setError("Pilih video yang akan dipublikasikan."); return; }
    if (!title.trim()) { setError("Judul YouTube wajib diisi."); return; }
    let scheduledAt = null;
    if (asScheduled) {
      if (!scheduleDate || !scheduleTime) { setError("Isi tanggal dan jam publikasi."); return; }
      const parsed = new Date(scheduleDate + "T" + scheduleTime);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) { setError("Jadwal harus berada di waktu mendatang."); return; }
      scheduledAt = parsed.toISOString();
    }
    setSaving(true); setError(""); setMessage("");
    const payload = {
      user_id: userId, project_id: selectedProject, youtube_title: cleanYoutubeTitle(title),
      description, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean),
      playlist_name: playlist || null, scheduled_at: scheduledAt,
      status: asScheduled ? "scheduled" : "draft",
      youtube_video_id: youtubeVideoId.trim() || null, error_message: null
    };
    const result = editingId
      ? await supabase.from("gv_video_publications").update(payload).eq("id", editingId).eq("user_id", userId)
      : await supabase.from("gv_video_publications").insert(payload);
    if (result.error) setError("Gagal menyimpan publikasi: " + result.error.message);
    else { setMessage(asScheduled ? "Rencana tayang tersimpan. Klik Kirim ke YouTube agar video diunggah sekarang dan jadwal tayang dijalankan oleh YouTube." : "Draft publikasi berhasil disimpan."); resetForm(); await loadData(); }
    setSaving(false);
  }
  async function connectYoutube() {
    setYoutubeBusy(true); setError(""); setMessage("");
    const { data, error: connectError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "start" } });
    setYoutubeBusy(false);
    if (connectError || !data?.authorization_url) {
      setError("Gagal memulai koneksi Google: " + (data?.error || connectError?.message || "Konfigurasi OAuth belum lengkap."));
      return;
    }
    window.location.assign(data.authorization_url);
  }
  async function disconnectYoutube() {
    if (!window.confirm("Putuskan koneksi akun YouTube dari GETARAN VIRTUAL?")) return;
    setYoutubeBusy(true);
    const { error: disconnectError } = await supabase.functions.invoke("youtube-oauth", { body: { action: "disconnect" } });
    setYoutubeBusy(false);
    if (disconnectError) setError("Gagal memutus koneksi: " + disconnectError.message);
    else { setYoutubeConnection({ connected: false, channel_title: "" }); setMessage("Koneksi YouTube berhasil diputus."); }
  }
  async function publishToYoutube(item, skipConfirmation = false) {
    if (!youtubeConnection.connected) { setError("Hubungkan akun YouTube terlebih dahulu."); return false; }
    const plannedAt = item.scheduled_at ? new Date(item.scheduled_at) : null;
    const hasFutureSchedule = Boolean(plannedAt && plannedAt.getTime() > Date.now());
    const scheduleText = hasFutureSchedule ? " Video akan diunggah SEKARANG sebagai privat dan dijadwalkan YouTube untuk tayang " + plannedAt.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) + "." : " Video akan langsung dipublikasikan ke channel.";
    if (!skipConfirmation && !window.confirm("Kirim video ini sekarang ke channel YouTube " + youtubeConnection.channel_title + "?" + scheduleText)) return false;
    setUploadingId(item.id); setError(""); setMessage("");
    try {
      const { data: prepared, error: prepareError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "prepare", publication_id: item.id }
      });
      if (prepareError || !prepared?.upload_url) throw new Error(prepared?.error || prepareError?.message || "Gagal menyiapkan upload YouTube.");
      const videoResponse = await fetch(prepared.video_url);
      if (!videoResponse.ok) throw new Error("Gagal mengambil MP4 dari penyimpanan GETARAN.");
      const videoBlob = await videoResponse.blob();
      const uploadResponse = await fetch(prepared.upload_url, {
        method: "PUT",
        headers: { "Content-Type": prepared.mime_type || videoBlob.type || "video/mp4" },
        body: videoBlob
      });
      const uploadResult = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok || !uploadResult.id) {
        const detail = uploadResult?.error?.message || ("HTTP " + uploadResponse.status);
        throw new Error("YouTube gagal menyelesaikan upload: " + detail);
      }
      const { data: completed, error: completeError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "complete", publication_id: item.id, youtube_video_id: uploadResult.id }
      });
      if (completeError || !completed?.success) throw new Error(completed?.error || completeError?.message || "Video terunggah, tetapi status publikasi gagal diperbarui.");
      let thumbnailMessage = "";
      try {
        for (let attempt = 0; attempt < 60; attempt++) {
          const { data: thumbnailResult, error: thumbnailError } = await supabase.functions.invoke("youtube-upload", {
            body: { action: "set_thumbnail", publication_id: item.id, youtube_video_id: uploadResult.id }
          });
          if (thumbnailError) throw thumbnailError;
          if (thumbnailResult?.status === "set" || thumbnailResult?.status === "skipped" || thumbnailResult?.status === "failed") {
            thumbnailMessage = thumbnailResult.message || "";
            break;
          }
          if (thumbnailResult?.status !== "pending") {
            thumbnailMessage = thumbnailResult?.message || "Status thumbnail belum dapat dipastikan.";
            break;
          }
          if (attempt === 59) thumbnailMessage = "Video sudah terkirim, tetapi YouTube masih memprosesnya. Thumbnail belum dipastikan terpasang; coba lagi setelah beberapa menit.";
          await new Promise(resolve => window.setTimeout(resolve, 10000));
        }
      } catch (thumbnailError) {
        thumbnailMessage = "Video berhasil terkirim, tetapi pemasangan thumbnail gagal: " + (thumbnailError?.message || "silakan coba lagi.");
      }
      setMessage([completed.warning, thumbnailMessage, "Video berhasil dikirim ke channel YouTube " + youtubeConnection.channel_title + "."].filter(Boolean).join(" "));
      await loadData();
      return true;
    } catch (uploadError) {
      await supabase.functions.invoke("youtube-upload", {
        body: { action: "failed", publication_id: item.id, error_message: uploadError instanceof Error ? uploadError.message : "Upload gagal." }
      });
      setError(uploadError instanceof Error ? uploadError.message : "Upload YouTube gagal.");
      await loadData();
      return false;
    } finally {
      setUploadingId("");
    }
  }
  async function publishAllToYoutube() {
    if (!youtubeConnection.connected) { setError("Hubungkan akun YouTube terlebih dahulu."); return; }
    const queue = publications.filter(item =>
      item.status !== "published" &&
      !(item.status === "scheduled" && item.youtube_video_id) &&
      item.status !== "uploading"
    );
    if (!queue.length) { setMessage("Tidak ada publikasi yang menunggu dikirim ke YouTube."); return; }
    if (!window.confirm("Kirim " + queue.length + " video ke channel YouTube " + youtubeConnection.channel_title + "? Proses berjalan SATU PER SATU. Video yang sudah berhasil tidak akan dikirim ulang. Jika satu gagal, proses lanjut ke video berikutnya.")) return;
    setBatchPublishing(true); setBatchProgress(""); setError(""); setMessage("");
    let succeeded = 0;
    const failed = [];
    try {
      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index];
        setBatchProgress("Mengirim " + (index + 1) + " dari " + queue.length + ": " + (item.youtube_title || projectLabel(item.project_id)));
        const ok = await publishToYoutube(item, true);
        if (ok) succeeded += 1;
        else failed.push(item.youtube_title || projectLabel(item.project_id));
      }
      setMessage("Antrean selesai: " + succeeded + " dari " + queue.length + " video berhasil dikirim." +
        (failed.length ? " Gagal: " + failed.join("; ") + "." : " Semua video berhasil."));
      setBatchProgress("");
      await loadData();
    } finally {
      setBatchPublishing(false);
      setUploadingId("");
    }
  }
  async function deletePublication(item) {
    if (!window.confirm("Hapus draft/jadwal publikasi ini?")) return;
    const { error: deleteError } = await supabase.from("gv_video_publications").delete().eq("id", item.id).eq("user_id", userId);
    if (deleteError) setError("Gagal menghapus publikasi: " + deleteError.message);
    else { setMessage("Data publikasi dihapus."); if (editingId === item.id) resetForm(); await loadData(); }
  }
  const statusLabel = { draft:"Draft", scheduled:"Rencana Tayang", uploading:"Sedang diunggah", published:"Terunggah", failed:"Gagal" };
  const projectLabel = id => projects.find(project => project.id === id)?.title || "Video tidak ditemukan";
  return <section className="content publication-content">
    <div className="publication-heading"><div><div className="eyebrow">YOUTUBE STUDIO WORKSPACE</div><h1>Publikasi <em>YouTube.</em></h1><p>Siapkan metadata, thumbnail, dan rencana waktu tayang video.</p></div><span className="publication-connection">{youtubeConnection.connected ? "YOUTUBE TERHUBUNG" : "BELUM TERHUBUNG"}</span></div>
    <div className="publication-notice"><strong>{youtubeConnection.connected ? "YouTube terhubung" : "Hubungkan YouTube"}</strong><span>{youtubeConnection.connected ? "Channel aktif: " + youtubeConnection.channel_title + ". Tombol Publikasikan akan mengunggah video sebagai publik." : "Hubungkan akun Google pemilik channel GETARAN VIRTUAL untuk mengaktifkan publikasi langsung."}</span><div className="publication-youtube-connect"><span className={youtubeConnection.connected ? "youtube-connected" : "youtube-disconnected"}>{youtubeConnection.connected ? "TERHUBUNG" : "BELUM TERHUBUNG"}</span>{youtubeConnection.connected ? <button type="button" className="publication-secondary" disabled={youtubeBusy} onClick={disconnectYoutube}>{youtubeBusy ? "Memproses..." : "Putuskan koneksi"}</button> : <button type="button" className="publication-primary" disabled={youtubeBusy} onClick={connectYoutube}>{youtubeBusy ? "Menghubungkan..." : "Hubungkan akun Google / YouTube"}</button>}</div></div>
    <div className="publication-layout">
      <div className="publication-editor">
        {!editingId && <div className="publication-type-picker">
          <div className="publication-section-title"><span>00 / PILIH KONTEN</span><h2>Pilih Video atau Short</h2></div>
          <div className="publication-form-actions">
            <button type="button" className={publicationType === "video" ? "publication-primary" : "publication-secondary"} onClick={() => { setPublicationType("video"); setSelectedProject(""); setSelectedShortParent(""); setTitle(""); setDescription(""); setTags(""); setMetadataMessage(""); }}>Pilih video</button>
            <button type="button" className={publicationType === "short" ? "publication-primary" : "publication-secondary"} onClick={() => { setPublicationType("short"); setSelectedProject(""); setSelectedShortParent(""); setTitle(""); setDescription(""); setTags(""); setMetadataMessage(""); }}>Pilih Short</button>
          </div>
        </div>}
        <div className="publication-section-title"><span>01 / DETAIL VIDEO</span><h2>{editingId ? "Edit publikasi" : "Buat publikasi baru"}</h2></div>
        {publicationType === "video" ? <>
          <label>Video 16:9 siap publikasi</label>
          <select value={selectedProject} onChange={event=>chooseProject(event.target.value)}>
            <option value="">Pilih video 16:9 dari hasil produksi...</option>
            {selectableProjects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}
          </select>
        </> : <>
          <label>1. Pilih video induk 16:9</label>
          <select value={selectedShortParent} onChange={event=>{ setSelectedShortParent(event.target.value); setSelectedProject(""); setTitle(""); setDescription(""); setTags(""); setMetadataMessage(""); }}>
            <option value="">Pilih video 16:9 untuk melihat Shorts...</option>
            {selectableProjects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}
          </select>
          {selectedShortParent && <div className="publication-short-choices">
            <label>2. Pilih Short yang akan di-upload ke YouTube</label>
            {selectableShorts.length ? <div className="publication-short-choice-list">
              {selectableShorts.map(short=><button key={short.id} type="button" className={selectedProject === short.id ? "publication-short-choice selected" : "publication-short-choice"} onClick={()=>chooseProject(short.id)}>
                <span><strong>Short {short.project_settings?.short_index || ""}</strong> — {short.title || short.quote_text || "Short siap publikasi"}</span>
                {selectedProject === short.id && <strong>✓</strong>}
              </button>)}
            </div> : <div className="publication-empty">Belum ada Short siap publikasi untuk video ini.</div>}
          </div>}
        </>}
        {currentProject && <>
          <div className="publication-selected"><strong>{currentProject.title}</strong><span>{currentProject.aspect_ratio} · {currentProject.status}</span><small>{currentProject.thumbnailUrl ? "Thumbnail video" : "Thumbnail belum dipilih pada proyek"}</small></div>
          <div className="publication-thumbnail-preview">
            <div className="publication-thumbnail-heading">Thumbnail</div>
            {currentProject.thumbnailUrl
              ? <img src={currentProject.thumbnailUrl} alt={"Thumbnail " + currentProject.title} style={{ aspectRatio: String(currentProject.aspect_ratio || "").includes("9:16") ? "9 / 16" : "16 / 9" }} />
              : <div className="publication-thumbnail-empty" style={{ aspectRatio: String(currentProject.aspect_ratio || "").includes("9:16") ? "9 / 16" : "16 / 9" }}>Belum ada thumbnail untuk video ini.</div>}
          </div>
        </>}
        <label htmlFor="publication-title">Judul YouTube</label>
        <input id="publication-title" value={title} maxLength={100} onChange={event=>setTitle(event.target.value)} placeholder={metadataGenerating ? "AI sedang membuat judul YouTube..." : "Judul YouTube otomatis muncul setelah video dipilih."} />
        <div className="publication-count">{title.length}/100 karakter</div>
        <label htmlFor="publication-description">Deskripsi</label>
        <textarea id="publication-description" rows="6" value={description} onChange={event=>setDescription(event.target.value)} placeholder={metadataGenerating ? "AI sedang menyusun deskripsi..." : "Deskripsi otomatis akan muncul setelah video dipilih."} />
        <label htmlFor="publication-tags">Tag (pisahkan dengan koma)</label>
        <input id="publication-tags" value={tags} onChange={event=>setTags(event.target.value)} placeholder={metadataGenerating ? "AI sedang menyusun tag..." : "Tag otomatis akan muncul setelah video dipilih."} />
        {metadataMessage && <div className={"publication-feedback " + (metadataGenerating ? "" : metadataMessage.startsWith("Metadata otomatis gagal") ? "error" : "success")}>{metadataGenerating && <span className="metadata-loading-dot" />} {metadataMessage}</div>}
        <label htmlFor="publication-playlist">Playlist channel</label>
        <select id="publication-playlist" value={playlist} onChange={event=>setPlaylist(event.target.value)}>
          <option value="">Tanpa playlist</option>
          <option>LAGU GALAU & PATAH HATI</option><option>LAGU CINTA & ROMANTIS</option>
          <option>MUSIK AKUSTIK & SANTAI</option><option>DANGDUT POP MODERN</option>
        </select>
        <div className="publication-section-title schedule-title"><span>02 / WAKTU TAYANG</span><h2>Jadwalkan publikasi</h2></div>
        <div className="publication-schedule-fields"><div><label htmlFor="publication-date">Tanggal</label><input id="publication-date" type="date" value={scheduleDate} min={new Date().toLocaleDateString("en-CA")} onChange={event=>setScheduleDate(event.target.value)} /></div><div><label htmlFor="publication-time">Jam</label><input id="publication-time" type="time" value={scheduleTime} onChange={event=>setScheduleTime(event.target.value)} /></div></div>
        <label htmlFor="publication-youtube-id">ID video YouTube (diisi setelah upload)</label>
        <input id="publication-youtube-id" value={youtubeVideoId} onChange={event=>setYoutubeVideoId(event.target.value)} placeholder="Contoh: dQw4w9WgXcQ" />
        {error && <div className="publication-feedback error">{error}</div>}
        {message && <div className="publication-feedback success">{message}</div>}
        <div className="publication-form-actions"><button type="button" className="publication-secondary" onClick={resetForm}>Kosongkan</button><button type="button" disabled={saving} className="publication-secondary" onClick={()=>savePublication(false)}>{saving ? "Menyimpan..." : "Simpan Draft"}</button><button type="button" disabled={saving} className="publication-primary" onClick={()=>savePublication(true)}>{saving ? "Menyimpan..." : "Simpan Jadwal"}</button></div>
      </div>
      <aside className="publication-side">
        <div className="publication-section-title"><span>03 / RINGKASAN</span><h2>Daftar publikasi</h2></div>
         <button type="button" className="publication-primary" style={{width:"100%", marginBottom:10}} disabled={!youtubeConnection.connected || batchPublishing || loading || Boolean(uploadingId)} onClick={publishAllToYoutube}>{batchPublishing ? "Mengirim antrean..." : "↗ KIRIM KE YOUTUBE SEMUA"}</button>
         {batchProgress && <div className="publication-feedback">{batchProgress}</div>}
        <div className="publication-stat-grid"><div><strong>{publications.length}</strong><span>Total</span></div><div><strong>{publications.filter(item=>item.status==="draft").length}</strong><span>Draft</span></div><div><strong>{publications.filter(item=>item.status==="scheduled").length}</strong><span>Jadwal</span></div></div>
        {publications.some(item => !String(item.description || "").trim() || !Array.isArray(item.tags) || item.tags.length === 0) && <div className="publication-feedback"><strong>{publications.filter(item => !String(item.description || "").trim() || !Array.isArray(item.tags) || item.tags.length === 0).length} publikasi belum memiliki deskripsi/tag.</strong><button type="button" className="publication-primary" disabled={backfillBusy || loading} onClick={backfillMissingPublicationMetadata}>{backfillBusy ? "Sedang melengkapi..." : "Lengkapi semua metadata kosong"}</button>{backfillProgress && <small>{backfillProgress}</small>}</div>}
        {message && <div className="publication-feedback success">{message}</div>}
        {loading ? <div className="publication-empty">Memuat data publikasi...</div> : publications.length===0 ? <div className="publication-empty">Belum ada draft atau jadwal. Pilih video untuk mulai menyiapkan publikasi.</div> :
          <div className="publication-list">{publications.map(item=><article className="publication-item" key={item.id}>
            <div className="publication-item-top"><span className={"publication-status "+item.status}>{item.status === "scheduled" && item.youtube_video_id ? "Terjadwal di YouTube" : (statusLabel[item.status] || item.status)}</span><small>{new Date(item.created_at).toLocaleDateString("id-ID")}</small></div>
            <strong>{item.youtube_title || projectLabel(item.project_id)}</strong><span>{projectLabel(item.project_id)}</span>
            {item.scheduled_at && <small>Rencana tayang: {new Date(item.scheduled_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})}</small>}
            {item.youtube_video_id && <a href={"https://www.youtube.com/watch?v="+encodeURIComponent(item.youtube_video_id)} target="_blank" rel="noreferrer">{item.status === "scheduled" ? "Lihat jadwal di YouTube ↗" : "Buka video YouTube ↗"}</a>}
            <div className="publication-item-actions">{item.status !== "published" && !(item.status === "scheduled" && item.youtube_video_id) && <button type="button" className="publication-primary" disabled={!youtubeConnection.connected || Boolean(uploadingId) || batchPublishing} onClick={()=>publishToYoutube(item)}>{uploadingId === item.id ? "Mengunggah..." : "Kirim ke YouTube"}</button>}{item.status === "scheduled" && item.youtube_video_id && <small>Jadwal sudah diserahkan ke YouTube</small>}<button type="button" onClick={()=>editPublication(item)}>Edit</button><button type="button" className="danger" onClick={()=>deletePublication(item)}>Hapus</button></div>
          </article>)}</div>}
      </aside>
    </div>
  </section>;
}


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
      if (ratio === "16:9" && Array.isArray(nextProjectSettings.subtitle_words) && nextProjectSettings.subtitle_words.length) {
        nextProjectSettings.subtitle_locked = true;
      }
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



function VideoResults({ userId, onEdit, onPublish, resultType = "studio" }) {
  const isLandscapeResults = resultType === "landscape";
  const isPortraitMusicResults = resultType === "portrait-music";
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [syncingPlaylists, setSyncingPlaylists] = useState(false);
  const [playlistSyncMessage, setPlaylistSyncMessage] = useState("");
  const [activeCategory, setActiveCategory] = useState("Semua");
  const [activeRatio, setActiveRatio] = useState("Semua");
  const [openMenuId, setOpenMenuId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [uploadingThumbnailId, setUploadingThumbnailId] = useState("");
  const [thumbnailMessage, setThumbnailMessage] = useState("");
  const [shortsBusyId, setShortsBusyId] = useState("");
  const [expandedShortsId, setExpandedShortsId] = useState("");
  const [playingShortId, setPlayingShortId] = useState("");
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
      .eq("user_id", userId).or("status.eq.completed,and(project_settings->>workflow_type.eq.kata_bijak_short,status.in.(failed,rendering,completed))").not("output_path", "is", null)
      .order("updated_at", { ascending: false });
    if (queryError) {
      setError("Gagal memuat hasil video: " + queryError.message);
      setVideos([]);
    } else {
      const allProjects = data || [];
      const projects = allProjects.filter(project => {
        const workflow = (project.project_settings || {}).workflow_type;
        if (isLandscapeResults) return true;
        if (isPortraitMusicResults) return workflow !== "kata_bijak" && workflow !== "kata_bijak_short"
          && String(project.aspect_ratio || "").includes("9:16");
        return workflow !== "kata_bijak" && workflow !== "kata_bijak_short";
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
      if (isLandscapeResults) {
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


  async function syncYoutubePlaylists() {
    const approved = window.confirm("Samakan empat playlist resmi GETARAN VIRTUAL di YouTube? Sistem akan membuat atau memperbarui nama dan deskripsi playlist, lalu mengelompokkan seluruh video channel ke playlist yang paling sesuai. Video akan dipindahkan antar empat playlist resmi. Playlist lain di luar empat playlist ini tidak dihapus.");
    if (!approved) return;
    setSyncingPlaylists(true);
    setPlaylistSyncMessage("");
    setError("");
    try {
      const { data, error: syncError } = await supabase.functions.invoke("youtube-upload", {
        body: { action: "sync_playlists" }
      });
      if (syncError || data?.error || !data?.success) {
        throw new Error(data?.error || syncError?.message || (data?.errors || []).slice(0, 3).join(" | ") || "Sinkronisasi belum selesai.");
      }
      const counts = data.category_counts || {};
      setPlaylistSyncMessage("Playlist YouTube berhasil disamakan. " + data.videos_scanned + " video diperiksa; " + data.added + " video ditambahkan dan " + data.removed + " keanggotaan playlist lama dipindahkan. " +
        PLAYLISTS.map(name => name + ": " + (counts[name] || 0)).join(" • "));
    } catch (syncError) {
      setError("Sinkronisasi playlist YouTube gagal: " + (syncError?.message || "Silakan coba lagi."));
    } finally {
      setSyncingPlaylists(false);
    }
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
    if (currentStatus === "completed" && (video.shorts?.length || 0) === 7) {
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
      let uploadFile = file;
      if (file.type === "image/webp" || /\.webp$/i.test(file.name)) {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Browser tidak dapat mengonversi thumbnail WEBP.");
        context.drawImage(bitmap, 0, 0); bitmap.close();
        const pngBlob = await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Konversi thumbnail ke PNG gagal.")), "image/png"));
        uploadFile = new File([pngBlob], file.name.replace(/\.webp$/i, ".png"), { type: "image/png" });
      }
      const safeName = uploadFile.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "thumbnail.png";
      const path = userId + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: storageError } = await supabase.storage.from("gv-thumbnails").upload(path, uploadFile, {
        contentType: uploadFile.type || "image/png", upsert: false
      });
      if (storageError) throw storageError;

      const { data: asset, error: insertError } = await supabase.from("gv_media_assets").insert({
        user_id: userId, asset_type: "thumbnail", name: uploadFile.name, storage_path: path,
        mime_type: uploadFile.type || null, size_bytes: uploadFile.size, metadata: { original_name: file.name }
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

      const { data: signed, error: signedError } = await supabase.storage.from("gv-thumbnails").createSignedUrl(path, 60 * 60);
      if (signedError) throw signedError;
      setVideos(current => current.map(item => item.id === video.id
        ? { ...item, thumbnail_asset_id: asset.id, thumbnailUrl: signed.signedUrl }
        : { ...item, shorts: (item.shorts || []).map(short => short.id === video.id
          ? { ...short, thumbnail_asset_id: asset.id, thumbnailUrl: signed.signedUrl }
          : short) }));
      setThumbnailMessage("Thumbnail berhasil dipasang pada " + (video.project_settings?.workflow_type === "kata_bijak_short" || video.project_settings?.short_index ? "Short." : "video."));
      setOpenMenuId("");
    } catch (uploadError) {
      setError("Gagal mengunggah thumbnail: " + (uploadError?.message || "Silakan coba lagi."));
    } finally {
      setUploadingThumbnailId("");
    }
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
      <div><div className="eyebrow">ARSIP PRODUKSI</div><h1>{isLandscapeResults ? <>Video <em>16:9.</em></> : isPortraitMusicResults ? <>Short <em>9:16.</em></> : <>Hasil <em>Video.</em></>}</h1>
        <p>{isLandscapeResults ? "Video utama 16:9 dan tujuh Shorts anaknya, dikelompokkan per playlist." : isPortraitMusicResults ? "Hasil produksi musik dengan rasio layar 9:16 tersimpan di sini." : "Semua video dari Studio Video tersimpan di sini."}</p></div>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        {isLandscapeResults && <button className="upload-button" type="button" onClick={syncYoutubePlaylists} disabled={syncingPlaylists}>
          {syncingPlaylists ? "Menyamakan..." : "Samakan Playlist YouTube"}
        </button>}
        <button className="upload-button" type="button" onClick={() => loadVideos(true)} disabled={refreshing}>
          {refreshing ? "Memuat..." : "↻ Muat Ulang"}
        </button>
      </div>
    </div>
    {!isLandscapeResults && !isPortraitMusicResults && <div className="video-results-category-tabs video-results-ratio-tabs" role="tablist" aria-label="Filter rasio video">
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
    {activeCategory !== "Semua" && <div style={{ margin: "12px 0 18px", padding: "14px 16px", borderRadius: "12px", background: "var(--panel, rgba(127,127,127,.08))", border: "1px solid var(--border, rgba(127,127,127,.18))" }}>
      <strong>{activeCategory}</strong>
      <p style={{ margin: "6px 0 0", lineHeight: 1.6 }}>{PLAYLIST_DESCRIPTIONS[activeCategory] || ""}</p>
    </div>}
    {playlistSyncMessage && <div className="music-message success">{playlistSyncMessage}</div>}
    {error && <div className="music-message error">{error}</div>}
    {thumbnailMessage && <div className="music-message success">{thumbnailMessage}</div>}
    {shortsMessage && <div className="music-message success">{shortsMessage}</div>}
    {loading ? <div className="music-empty">Memuat hasil video...</div> :
      visibleVideos.length === 0 ? <div className="music-empty">
        <div className="empty-note">▶</div><strong>{videos.length ? "Belum ada video dalam kategori ini" : "Belum ada video selesai"}</strong>
        <p>{videos.length ? "Pilih kategori lain untuk melihat video yang tersimpan." : "Video yang berhasil dibuat dari Studio Video akan otomatis muncul di halaman ini."}</p>
      </div> :
      <div className={isLandscapeResults ? "video-results-grid landscape-family-list" : "video-results-grid"}>{visibleVideos.map((video, index) => <article className={"video-result-card " + (String(video.aspect_ratio || "").includes("16:9") ? "is-landscape" : "is-portrait")} key={video.id}>
        <div className={isLandscapeResults ? "video-result-main" : undefined}>
        <a className="video-result-cover" href={video.videoUrl || undefined} target={video.videoUrl ? "_blank" : undefined}
          rel="noreferrer" aria-label="Tonton video">
          {video.thumbnailUrl
            ? <img src={video.thumbnailUrl} alt="Thumbnail video" />
            : video.videoUrl              ? <video src={video.videoUrl} muted playsInline preload="metadata" />
              : <div className="video-result-placeholder"><span>GETARAN VIRTUAL</span></div>}
          <span className="video-result-status is-completed">SELESAI</span>
          {video.videoUrl && <span className="video-result-play">▶</span>}
        </a>
        {video.videoUrl && <button className="video-result-download video-result-subtitle-edit" type="button"
          onClick={() => openSubtitleEditor(video)}>✎ Edit Subtitle</button>}
          {video.videoUrl && <button className="video-result-download" type="button"
            onClick={() => downloadMp4Direct(video.videoUrl, video.output_path?.split("/").pop() || (video.title || "video-getaran").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".mp4").catch(error => window.alert(error.message))}>↓ Download MP4</button>}
            <button className="shorts-create-button" type="button"
              disabled={shortsBusyId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status) || (video.project_settings?.shorts_batch_status === "completed" && (video.shorts?.length || 0) === 7) || Number(video.output_duration_seconds || 0) < 110}              onClick={() => openShortsCropModal(video)}>
              {shortsBusyId === video.id ? "Menyiapkan..." :
                video.project_settings?.shorts_batch_status === "queued" || video.project_settings?.shorts_batch_status === "processing"
                  ? "Sedang membuat " + Number(video.project_settings?.shorts_batch_completed_count || 0) + "/7 Shorts..."
                  : video.project_settings?.shorts_batch_status === "completed" && (video.shorts?.length || 0) === 7 ? "✓ 7 Shorts selesai"
                  : video.project_settings?.shorts_batch_status === "failed" ? "↻ Coba Lagi Buat 7 Shorts"
                  : "▶ Buat 7 Shorts"}
            </button>
          <div className="video-result-management-actions">
            <label className="video-result-management-item" htmlFor={"thumbnail-upload-" + video.id}>
              {uploadingThumbnailId === video.id ? "Mengunggah..." : "▧ Upload Thumbnail"}
            </label>
            <input id={"thumbnail-upload-" + video.id} className="video-result-file-input" type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              disabled={uploadingThumbnailId === video.id}
              onChange={event => uploadVideoThumbnail(video, event)} />
            <button type="button" className="video-result-management-item" onClick={() => onEdit(video)}>✎ Edit video</button>
            {video.shorts?.length > 0 && <button className="shorts-folder-toggle video-result-management-item" type="button"
              onClick={() => setExpandedShortsId(current => current === video.id ? "" : video.id)}>
              ▣ Folder 7 Shorts ({video.shorts.length}/7) {expandedShortsId === video.id ? "−" : "+"}
            </button>}
            <button type="button" className="video-result-management-item danger" disabled={deletingId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)} onClick={() => deleteVideo(video)}>
              {deletingId === video.id ? "Menghapus..." : "⌫ Hapus video"}
            </button>
          </div>
        </div>
        <div className="video-result-info">
          <div className="video-result-actions">
          </div>
          <span className="video-result-category">{displayCategory(video.category)}</span>
          <span>{formatDuration(video.output_duration_seconds)} · {new Date(video.created_at || video.updated_at).toLocaleDateString("id-ID")}</span>
          {video.render_error && <span className="video-result-error">{video.render_error}</span>}

          {isLandscapeResults && video.aspect_ratio === "16:9" && <div className="shorts-folder-panel">
            {Number(video.output_duration_seconds || 0) < 110
              ? <small>Minimal durasi video induk 1 menit 45 detik agar tujuh Shorts tidak mengulang bagian waktu.</small>
              : <small>Audio dari video induk · satu video latar dipotong manual untuk semua Shorts · subtitle dibuat ulang.</small>}
            {video.project_settings?.shorts_batch_error && video.project_settings?.shorts_batch_status === "failed"
              && <small className="shorts-folder-error">{video.project_settings.shorts_batch_error}</small>}
            {(isLandscapeResults || expandedShortsId === video.id) && video.shorts?.length > 0 && <div className={isLandscapeResults ? "shorts-folder-grid landscape-shorts-row" : "shorts-folder-grid"}>
              {video.shorts.map(short => <div className="shorts-child-card" key={short.id}>
                <div className="shorts-child-media" style={{ position: "relative", width: "100%", aspectRatio: "9 / 16", overflow: "hidden", borderRadius: "8px", background: "#111" }}>
                  {short.videoUrl ? <video id={"short-video-" + short.id} className="shorts-child-video" src={short.videoUrl} poster={short.thumbnailUrl || undefined} playsInline preload="metadata" onEnded={() => setPlayingShortId("")} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : short.thumbnailUrl ? <img src={short.thumbnailUrl} alt={"Thumbnail Short " + (short.project_settings?.short_index || "")} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <div className="shorts-child-placeholder">VIDEO SHORT {short.project_settings?.short_index || ""}</div>}
                  {short.videoUrl && <button type="button" aria-label={playingShortId === short.id ? "Jeda Short" : "Putar Short"} onClick={() => { const player = document.getElementById("short-video-" + short.id); if (!player) return; if (playingShortId === short.id) { player.pause(); setPlayingShortId(""); } else { document.querySelectorAll(".shorts-child-video").forEach(item => item.pause()); player.play().then(() => setPlayingShortId(short.id)).catch(() => setError("Video Short tidak dapat diputar.")); } }} style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: "52px", height: "52px", border: "0", borderRadius: "50%", background: "rgba(0,0,0,.72)", color: "#fff", fontSize: "22px", cursor: "pointer", display: "grid", placeItems: "center" }}>{playingShortId === short.id ? "Ⅱ" : "▶"}</button>}
                </div>
                <strong>Short {short.project_settings?.short_index || ""}</strong>
                <p>{short.quote_text}</p>
                <small>{formatDuration(short.output_duration_seconds)} · {Number(short.project_settings?.source_start_seconds || 0).toFixed(1)}–{Number(short.project_settings?.source_end_seconds || 0).toFixed(1)} detik pada video induk</small>
                <div className="shorts-child-actions">
                  <label className="video-result-management-item" htmlFor={"short-thumbnail-upload-" + short.id}
                    style={{ cursor: uploadingThumbnailId === short.id ? "wait" : "pointer", opacity: uploadingThumbnailId === short.id ? 0.65 : 1 }}>
                    {uploadingThumbnailId === short.id ? "Mengunggah..." : "＋ Add Thumbnail"}
                  </label>
                  <input id={"short-thumbnail-upload-" + short.id} className="video-result-file-input" type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    disabled={uploadingThumbnailId === short.id}
                    onChange={event => uploadVideoThumbnail(short, event)} />
                  <button type="button" onClick={() => onPublish?.(short)}>↗ Kirim ke YouTube</button>
                  <button type="button" onClick={() => openShortEdit(short)}>✎ Edit</button>{short.videoUrl && <button type="button" onClick={() => downloadMp4Direct(short.videoUrl, short.output_path?.split("/").pop() || "getaran-short.mp4").catch(error => window.alert(error.message))}>↓ Unduh</button>}
                  <button type="button" className="danger" disabled={deletingId === short.id} onClick={() => deleteShort(video, short)}>{deletingId === short.id ? "Menghapus..." : "Hapus Short"}</button>
                </div>
              </div>)}
            </div>}
          </div>}
          {isLandscapeResults && <button type="button"
            disabled={deletingId === video.id || ["queued", "processing"].includes(video.project_settings?.shorts_batch_status)}
            title={["queued", "processing"].includes(video.project_settings?.shorts_batch_status) ? "Tunggu proses pembuatan Shorts selesai sebelum menghapus." : "Hapus video 16:9 beserta semua Shorts"}
            onClick={() => deleteVideo(video)}
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", marginTop: "4px", padding: "7px 8px", border: "1px solid #b42318", borderRadius: "6px", background: "#b42318", color: "#fff", fontSize: "8px", fontWeight: 700, cursor: "pointer", opacity: deletingId === video.id ? 0.65 : 1 }}>
            {deletingId === video.id ? "Menghapus video + Shorts..." : "⌫ HAPUS VIDEO 16:9 + SEMUA SHORTS"}
          </button>}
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



function CafeSessionRender({ userId }) {
  const [title,setTitle]=useState("");
  const [audio,setAudio]=useState(null);
  const [clips,setClips]=useState(Array(5).fill(null));
  const [introSeconds,setIntroSeconds]=useState("12");
  const [busy,setBusy]=useState(false);
  const [driveBusy,setDriveBusy]=useState(false);
  const [driveConnection,setDriveConnection]=useState({connected:false,google_email:""});
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [jobs,setJobs]=useState([]);
  const [outputUrl,setOutputUrl]=useState("");
  const bucket="gv-cafe-session-assets";
  const [voiceType,setVoiceType]=useState("duet");
  const requiredClipIndexes=voiceType==="female"?[0,1,4]:voiceType==="male"?[0,2,4]:[0,1,2,3,4];
  const clipNames=["01 · Panggung & penonton (intro instrumental)",voiceType==="duet"?"02 · Duet — sudut gitar":"02 · Gitaris perempuan (vokal solo)",voiceType==="duet"?"03 · Duet — sudut keyboard":"03 · Keyboardist laki-laki (vokal solo)","04 · Duet — penampilan utama","05 · Penutup instrumental"];
  async function loadDriveConnection(){
    const {data,error:statusError}=await supabase.functions.invoke("google-drive-oauth-callback",{body:{action:"status"}});
    if(!statusError&&data)setDriveConnection({connected:Boolean(data.connected),google_email:data.google_email||""});
  }
  async function connectDrive(){
    setDriveBusy(true);setError("");setNotice("Membuka persetujuan Google Drive...");
    const {data,error:connectError}=await supabase.functions.invoke("google-drive-oauth-callback",{body:{action:"start"}});
    if(connectError||!data?.auth_url){
      setError("Gagal memulai koneksi Google Drive: "+(data?.error||connectError?.message||"URL persetujuan tidak tersedia."));
      setNotice("");setDriveBusy(false);return;
    }
    window.location.assign(data.auth_url);
  }
  async function loadJobs(){
    const {data,error:loadError}=await supabase.from("gv_cafe_render_jobs")
      .select("id,title,status,progress,lipsync_status,lipsync_progress,output_path,output_url,error_message,created_at")
      .eq("user_id",userId).order("created_at",{ascending:false}).limit(10);
    if(!loadError)setJobs(data||[]);
  }
  useEffect(()=>{
    loadJobs();loadDriveConnection();
    const params=new URLSearchParams(window.location.search);
    const driveStatus=params.get("drive");
    if(driveStatus==="connected")setNotice("Google Drive berhasil dihubungkan. Hasil render akan disimpan ke GV/Cafe Session/Video Hasil Render.");
    if(driveStatus==="error")setError("Koneksi Google Drive gagal: "+(params.get("drive_message")||"Silakan coba lagi."));
    if(driveStatus){params.delete("drive");params.delete("drive_message");const q=params.toString();window.history.replaceState({},"",window.location.pathname+(q?"?"+q:"")+window.location.hash);}
  },[userId]);
  useEffect(()=>{const timer=window.setInterval(()=>{loadJobs();loadDriveConnection();},10000);return ()=>window.clearInterval(timer);},[userId]);
  async function startRender(){
    setError("");setNotice("");setOutputUrl("");
    if(!driveConnection.connected){setError("Hubungkan Google Drive terlebih dahulu.");return;}
    if(!title.trim()){setError("Isi judul lagu terlebih dahulu.");return;}
    if(!audio){setError("Pilih file audio lagu.");return;}
    if(requiredClipIndexes.some(index=>!clips[index])){setError(voiceType==="duet"?"Mode duet memerlukan kelima klip: intro, tiga sudut penampilan duet, dan penutup.":"Lengkapi klip 1 dan 5 serta klip vokal yang sesuai dengan mode suara.");return;}
    if(!audio.type.startsWith("audio/")&&!/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(audio.name)){setError("File lagu harus berupa audio.");return;}
    const invalid=clips.find(file=>file&& !file.type.startsWith("video/")&&!/\.(mp4|mov|webm|m4v)$/i.test(file.name));
    if(invalid){setError("Semua klip harus berupa video MP4, MOV, atau WebM.");return;}
    setBusy(true);
    const safe=(name)=>name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"-").replace(/^-+|-+$/g,"")||"media";
    const base=userId+"/"+crypto.randomUUID();
    try{
      setNotice("Mengunggah audio lagu...");
      const audioPath=base+"/audio-"+safe(audio.name);
      const audioUpload=await supabase.storage.from(bucket).upload(audioPath,audio,{contentType:audio.type||"audio/mpeg",upsert:false});
      if(audioUpload.error)throw audioUpload.error;
      const clipPaths=[];
      for(let i=0;i<clips.length;i++){
        if(!requiredClipIndexes.includes(i)){
          // Isi slot yang tidak dipakai pada mode suara ini dengan klip 1
          // agar format lima path lama tetap kompatibel tanpa upload tambahan.
          clipPaths.push(clipPaths[0]);
          continue;
        }
        setNotice("Mengunggah klip Flow "+(i+1)+" dari 5...");
        const path=base+"/clip-"+String(i+1).padStart(2,"0")+"-"+safe(clips[i].name);
        const result=await supabase.storage.from(bucket).upload(path,clips[i],{contentType:clips[i].type||"video/mp4",upsert:false});
        if(result.error)throw result.error;
        clipPaths.push(path);
      }
      setNotice("Menyimpan antrean render Cafe Session...");
      const {data:job,error:insertError}=await supabase.from("gv_cafe_render_jobs").insert({
        user_id:userId,title:title.trim(),audio_path:audioPath,clip_paths:{clips:clipPaths,intro_seconds:Math.max(0,Math.min(180,Number(introSeconds)||0)),voice_type:voiceType},status:"queued",progress:0
      }).select("id").single();
      if(insertError)throw insertError;
      setNotice("Memanggil worker render khusus Cafe Session...");
      const {data:dispatchData,error:dispatchError}=await supabase.functions.invoke("dispatch-cafe-render",{body:{job_id:job.id}});
      if(dispatchError||dispatchData?.error)throw new Error(dispatchData?.error||dispatchError?.message||"Worker belum berhasil dipanggil.");
      setNotice("Render masuk antrean. Hasil akhir akan disimpan ke Google Drive.");
      setAudio(null);setClips(Array(5).fill(null));
      await loadJobs();
    }catch(err){
      setError("Gagal memulai render: "+(err?.message||"Kesalahan tidak diketahui")+". Jika antrean sudah tersimpan, periksa status render sebelum mengulang.");
    }finally{setBusy(false);}
  }
  async function openOutput(job){
    if(job.output_url){setOutputUrl(job.output_url);return;}
    setError("Tautan hasil render belum tersedia. Muat ulang riwayat beberapa saat lagi.");
  }
  return <div className="cafe-render-layout">
    <div className="cafe-render-editor">
      <div className="section-heading"><div><span className="eyebrow">WORKER TERPISAH</span><h2>Render Video Cafe Session</h2></div><span className="setup-tag"><i/> FFmpeg · 16:9</span></div>
      <p className="cafe-storage-note">Klip 1 selalu menjadi intro dan klip 5 menjadi 8 detik penutup. Mode Perempuan memakai klip 2 untuk LipSync gitaris; mode Laki-laki memakai klip 3 untuk LipSync keyboardist. Mode Duet memakai klip 2, 3, dan 4 sebagai tiga sudut penampilan bersama yang dirangkai menjadi montase 24 detik sebelum diulang. Untuk duet, buat kelima klip; untuk solo cukup tiga klip yang ditandai wajib.</p>
      {voiceType!=="duet"&&<div className="bottom-note"><div className="note-icon">⚡</div><div><strong>Aktifkan GPU Colab untuk LipSync solo</strong><p>Buka <a href="https://github.com/untungaqlagibejo/Getaran/blob/main/cafe-session-worker/GETARAN_CafeSession_LatentSync_Colab.ipynb" target="_blank" rel="noreferrer">Notebook LatentSync GETARAN</a>, jalankan sel worker sampai tertulis aktif, lalu mulai render. Jangan tutup runtime Colab sampai proses selesai.</p></div></div>}
      {voiceType==="duet"&&<div className="bottom-note"><div className="note-icon">♫</div><div><strong>Mode duet tidak memakai LatentSync</strong><p>Klip 2, 3, dan 4 harus sama-sama menampilkan kedua personel bernyanyi bersamaan, dengan sudut kamera berbeda. Worker merangkai ketiganya menjadi montase 24 detik sebelum mengulangnya. Pastikan wajah, pakaian, instrumen, posisi, dan mikrofon tetap sama pada ketiga klip.</p></div></div>}<div className="cafe-drive-connect">
        <div><strong>Google Drive</strong><small>{driveConnection.connected?"Terhubung: "+driveConnection.google_email:"Belum terhubung"}</small><small>Folder tujuan: GV / Cafe Session / Video Hasil Render</small></div>
        <button type="button" disabled={driveBusy} onClick={connectDrive}>{driveBusy?"Menghubungkan...":driveConnection.connected?"Hubungkan Ulang Google Drive":"Hubungkan Google Drive"}</button>
      </div>
      <label className="cafe-render-field">Judul lagu<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Masukkan judul lagu"/></label>
      <label className="cafe-render-field">Audio lagu (MP3 / WAV / M4A)<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={e=>setAudio(e.target.files?.[0]||null)}/>{audio&&<small>{audio.name}</small>}</label>
      <label className="cafe-render-field">Jenis suara lagu<select value={voiceType} onChange={e=>setVoiceType(e.target.value)}><option value="female">Perempuan — gitaris yang bernyanyi</option><option value="male">Laki-laki — keyboardist yang bernyanyi</option><option value="duet">Duet — keduanya bernyanyi</option></select></label>
      <label className="cafe-render-field">Durasi intro sebelum pemain mulai bernyanyi (detik)<input type="number" min="0" max="180" step="1" value={introSeconds} onChange={e=>setIntroSeconds(e.target.value)}/><small>Contoh 12 detik. Klip 1 mengisi intro; klip 5 mengisi 8 detik terakhir sebagai penutup instrumental. Klip penyanyi yang sesuai dipakai hanya pada bagian tengah.</small></label>
      <div className="cafe-render-clip-grid">{clipNames.map((name,index)=><label className="cafe-render-field" key={name}><span>{name}</span>{!requiredClipIndexes.includes(index)?<small>Tidak diperlukan untuk mode {voiceType==="female"?"Perempuan":voiceType==="male"?"Laki-laki":"Duet"} — boleh dilewati tanpa membuat video baru.</small>:<><input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v" onChange={e=>setClips(current=>current.map((file,i)=>i===index?(e.target.files?.[0]||null):file))}/><small>{clips[index]?.name||"Belum dipilih"}</small></>}</label>)}</div>
      <div className="cafe-render-actions"><button type="button" disabled={busy||!driveConnection.connected} onClick={startRender}>{busy?"Menyiapkan render...":"Mulai Render Cafe Session"}</button></div>
      {notice&&<p className="cafe-flow-notice">{notice}</p>}
      {error&&<div className="publication-feedback error">{error}</div>}
      {outputUrl&&<div className="cafe-render-output"><strong>Hasil render siap di Google Drive</strong><a href={outputUrl} target="_blank" rel="noreferrer">Buka / Unduh MP4 di Google Drive</a></div>}
    </div>
    <aside className="cafe-render-history"><div className="section-heading"><div><span className="eyebrow">ANTREAN KHUSUS</span><h2>Riwayat Render</h2></div><button type="button" onClick={loadJobs}>Muat ulang</button></div>
      {jobs.length?jobs.map(job=><article className="cafe-render-job" key={job.id}><strong>{job.title}</strong><span className={"publication-status "+job.status}>{({queued:"Menunggu",processing:"Diproses",completed:"Selesai",failed:"Gagal"})[job.status]||job.status}</span><div className="cafe-render-progress"><i style={{width:Math.max(0,Math.min(100,job.progress||0))+"%"}}/></div><small>{job.status==="completed"?"Video tersimpan di Google Drive":job.status==="failed"?(job.error_message||"Render gagal"):job.lipsync_status==="processing"?("LatentSync GPU "+(job.lipsync_progress||0)+"% · Render "+(job.progress||0)+"%"):job.lipsync_status==="queued"?"Menunggu worker GPU Colab":job.lipsync_status==="skipped"?"LipSync dilewati — mode duet":("Progress "+(job.progress||0)+"%")}</small>{job.status==="completed"&&<button type="button" onClick={()=>openOutput(job)}>Buka hasil MP4</button>}</article>):<div className="publication-empty">Belum ada riwayat render Cafe Session.</div>}
    </aside>
  </div>;
}

function CafeSessionStudio({ userId }) {
  const [activeTab, setActiveTab] = useState("Personil");
  const [songTitle, setSongTitle] = useState("");
  const [vocalType, setVocalType] = useState("duet");
  const [clipPrompts, setClipPrompts] = useState([]);
  const [clipNotice, setClipNotice] = useState("");
  const storageKey = "gv-cafe-session-v1-" + userId;
  const masterReferenceKey = "gv-cafe-master-references-v1-" + userId;
  const [masterReferences, setMasterReferences] = useState({});
  useEffect(() => {
    function readMasterReferences() {
      try { setMasterReferences(JSON.parse(localStorage.getItem(masterReferenceKey) || "{}")); }
      catch { setMasterReferences({}); }
    }
    readMasterReferences();
    window.addEventListener("focus", readMasterReferences);
    return () => window.removeEventListener("focus", readMasterReferences);
  }, [masterReferenceKey, activeTab]);
  const masterReferenceItems = [
    { key: "guitarist", label: "Master Gitaris Perempuan" },
    { key: "keyboardist", label: "Master Keyboardist Laki-laki" },
    { key: "stage", label: "Master Panggung Kafe" }
  ];
  const readyMasterReferences = masterReferenceItems.filter(item => masterReferences[item.key]?.url);
  const defaults = {
    band: [
      { role: "Gitaris perempuan", detail: "Gunakan karakter perempuan yang sudah disimpan di Google Flow: wajah cantik, imut dan menggemaskan, rambut panjang bergelombang, outfit panggung kasual elegan warna gelap yang SAMA PERSIS dengan Character Reference/master karakter, termasuk seluruh aksesori dan sepatu; memegang gitar elektrik sunburst yang sama. Jangan menebak atau mengganti detail outfit dari referensi. Saat bagian vokal perempuan, dia bernyanyi sambil memainkan gitar." },
      { role: "Keyboardist laki-laki", detail: "Gunakan karakter laki-laki yang sudah disimpan di Google Flow: tampan dan keren, rambut hitam rapi, outfit panggung hitam modern yang SAMA PERSIS dengan Character Reference/master karakter, termasuk kemeja, celana, aksesori, dan sepatu; memainkan keyboard elektronik hitam yang sama. Jangan menebak atau mengganti detail outfit dari referensi. Saat bagian vokal laki-laki, dia bernyanyi sambil memainkan keyboard." }
    ]
  };
  const [profile, setProfile] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
      const oldBand = Array.isArray(stored.band) ? stored.band : [];
      const oldGuitar = oldBand.find(member => member.role === "Gitaris perempuan") || {};
      const oldKeys = oldBand.find(member => member.role === "Keyboardist laki-laki" || member.role === "Keyboardist") || {};
      const guitarDetail = (oldGuitar.detail || defaults.band[0].detail).replace("outfit cream dan jeans biru gelap", "outfit panggung kasual elegan warna gelap yang sama persis dengan Character Reference/master karakter");
      const keysDetail = (oldKeys.detail || defaults.band[1].detail).replace("kemeja hitam dan celana gelap", "outfit panggung hitam modern yang sama persis dengan Character Reference/master karakter");
      return {
        band: [
          { ...defaults.band[0], ...oldGuitar, detail: guitarDetail, role: "Gitaris perempuan" },
          { ...defaults.band[1], ...oldKeys, detail: keysDetail, role: "Keyboardist laki-laki" }
        ]
      };
    } catch { return defaults; }
  });
  const [saved, setSaved] = useState(false);
  const sceneKey = "gv-cafe-scene-v1-" + userId;
  const sceneDefaults = {
    cafeStyle: "Kafe modern industrial yang hangat dan elegan, interior kayu gelap, bata ekspos, tanaman hijau, suasana intim.",
    stage: "Satu panggung kayu yang sedikit lebih tinggi dari lantai kafe, dengan batas depan panggung terlihat jelas terhadap area penonton. Pertahankan bentuk, ketinggian, arah, dan hubungan panggung dengan lantai serta meja penonton sebagai satu lokasi yang sama di seluruh klip. Logo GETARAN VIRTUAL pada backdrop, tanpa tulisan tambahan.",
    lighting: "Lampu panggung warm amber dan soft white, pencahayaan wajah kedua pemain jelas, latar kafe sedikit redup.",
    audience: "Pengunjung dewasa Indonesia duduk di meja-meja kafe menghadap panggung, menikmati musik, beberapa tersenyum dan bertepuk tangan secara natural.",
    layout: "KUNCI TATA LETAK BERDASARKAN MASTER PANGGUNG: gunakan gambar Master Panggung Kafe sebagai denah visual yang persis, bukan sekadar inspirasi. Satu panggung kayu selalu lebih tinggi dari lantai penonton. Gitaris perempuan selalu di KIRI panggung dengan gitar elektrik sunburst; keyboardist laki-laki selalu di KANAN panggung tepat di belakang keyboard hitam beserta stand. Keyboard dan seluruh kakinya selalu berada di atas permukaan panggung. Satu mikrofon dan satu stand berada tepat pada titik yang sama seperti gambar Master Panggung; seluruh kaki/base stand menapak di atas panggung, bukan di lantai penonton. Meja dan kursi penonton selalu di lantai bawah. Jangan mengubah jarak, ukuran, tinggi, arah, atau hubungan posisi antarobjek. Hanya dua personel yang sama, tanpa pemain tambahan.",
    camera: "KAMERA FRONTAL TERKUNCI untuk semua klip: satu kamera dari arah penonton, setinggi mata, tripod diam, lensa dan jarak sama, komposisi wide simetris yang memperlihatkan seluruh panggung, kedua personel, gitar, keyboard beserta stand, mikrofon beserta stand, serta sebagian penonton. Dilarang berpindah sudut, zoom, pan, tilt, close-up, reaction shot, atau mengubah framing. Variasi hanya pada gerakan natural pemain dan penonton. Kamera frontal terkunci untuk semua klip: satu kamera dari arah penonton, setinggi mata, tripod diam, lensa dan jarak sama, komposisi wide simetris yang memperlihatkan seluruh panggung, kedua personel, gitar, keyboard beserta stand, mikrofon beserta stand, serta sebagian penonton. Dilarang berpindah sudut, zoom, pan, tilt, close-up, reaction shot, atau mengubah framing. Variasi hanya pada gerakan natural pemain dan penonton."
  };
  const [scene, setScene] = useState(() => {
    try {
      const storedScene = JSON.parse(localStorage.getItem(sceneKey) || "{}");
      return { ...sceneDefaults, ...storedScene, layout: sceneDefaults.layout, camera: sceneDefaults.camera };
    } catch { return sceneDefaults; }
  });
  const [sceneSaved, setSceneSaved] = useState(false);
  useEffect(() => {
    try { localStorage.setItem(sceneKey, JSON.stringify(scene)); setSceneSaved(true); }
    catch { setSceneSaved(false); }
  }, [scene, sceneKey]);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(profile)); setSaved(true); }
    catch { setSaved(false); }
  }, [profile, storageKey]);
  const updateBand = (index, value) => setProfile(current => ({
    ...current, band: current.band.map((member, i) => i === index ? { ...member, detail: value } : member)
  }));
  const scenePrompt = [
    "MASTER LOKASI CAFE SESSION — gunakan lokasi dan tata panggung yang sama di seluruh klip.",
    "Desain kafe: " + scene.cafeStyle,
    "Panggung: " + scene.stage,
    "Pencahayaan: " + scene.lighting,
    "Penonton: " + scene.audience,
    "Posisi personel dan tata ruang: " + scene.layout,
    "KONTINUITAS WAJIB KLIP 1–5: gunakan satu kafe dan satu panggung kayu yang sama. Panggung selalu lebih tinggi dari lantai penonton; batas depan dan ketinggiannya tidak berubah. Hanya ada DUA personel yang sama. Gitaris perempuan selalu memakai pakaian yang SAMA PERSIS seperti Character Reference/master karakter: model, warna, bahan, aksesori, sepatu, dan gaya rambut tidak boleh berubah. Keyboardist laki-laki juga memakai pakaian yang SAMA PERSIS seperti Character Reference/master karakter; tidak boleh berganti kemeja, warna, celana, sepatu, atau aksesori. Jangan menambah, mengurangi, atau mengganti item pakaian pada klip mana pun. Mikrofon dan stand hanya SATU set: stand tegak berada di ATAS panggung pada titik tetap di bagian depan panggung, tepat di bagian depan TENGAH panggung seperti pada referensi klip pertama. Kaki/base stand seluruhnya menapak di permukaan panggung kayu, bukan di lantai penonton; tiang tidak boleh miring jauh, berpindah sisi, turun ke lantai bawah, hilang, atau muncul sebagai stand kedua. Posisi mikrofon, tinggi tiang, arah, dan jarak terhadap tepi depan panggung sama di kelima klip. Pemain boleh bergerak wajar; yang tidak boleh berpindah adalah panggung, keyboard beserta stand di sisi KANAN panggung, tepat di hadapan keyboardist, serta mikrofon beserta stand pada titik tetapnya. Meja dan kursi penonton selalu di lantai bawah menghadap panggung. Semua shot wide atau medium-wide, memperlihatkan kedua personel, keyboard dan stand, serta mikrofon dan stand dengan jelas. Perubahan kamera tidak boleh mengubah geometri panggung atau membuat alat musik/stand terlihat berada di lantai penonton.",
    "Gaya kamera: " + scene.camera,
    "Jaga kesinambungan interior, posisi panggung, meja, pencahayaan, dan suasana penonton. Jangan berpindah lokasi."
  ].join("\n");
  const prompt = [
    "KONSISTENSI CAFE SESSION — tepat dua personel tetap pada seluruh klip.",
    "Gitaris perempuan — POSISI TETAP KIRI PANGGUNG, gitar sunburst: " + profile.band[0].detail,
    "Keyboardist laki-laki — POSISI TETAP KANAN PANGGUNG, keyboard hitam: " + profile.band[1].detail,
    "ATURAN VOKAL: tidak ada vokalis tambahan. Lagu suara perempuan dinyanyikan gitaris perempuan sambil memainkan gitar. Lagu suara laki-laki dinyanyikan keyboardist laki-laki sambil memainkan keyboard. Lagu duet dinyanyikan keduanya bersama-sama. Pemain yang tidak mendapat bagian vokal tetap memainkan instrumennya dan mulutnya tidak bergerak seperti sedang bernyanyi.",
    "KUNCI IDENTITAS DAN WARDROBE: wajah, bentuk tubuh, rambut, pakaian lengkap, warna pakaian, aksesori, dan sepatu kedua karakter harus sama persis dengan Character Reference/master karakter pada SEMUA klip. Jangan mengganti outfit, jangan menambah atau melepas jaket/aksesori, jangan mengubah warna atau model pakaian. Gitar elektrik sunburst dan keyboard elektronik hitam beserta stand juga tetap sama. Tepat dua personel; tidak ada pemain atau vokalis tambahan."
  ].join("\n");
  return <section className="content">
    <div className="welcome-row"><div><div className="eyebrow">LIVE CAFE SESSION</div><h1>Cafe <em>Session.</em></h1><p>Dua pemain musik, keduanya dapat menjadi penyanyi sesuai karakter suara lagu.</p></div><div className="welcome-symbol" aria-hidden="true">♫</div></div>
    <div className="cafe-tabs" role="tablist" aria-label="Menu Cafe Session">
      {["Personil","Panggung Kafe","Prompt","Render"].map(tab => <button key={tab} type="button" role="tab" aria-selected={activeTab===tab} className={activeTab===tab ? "cafe-tab active" : "cafe-tab"} onClick={() => setActiveTab(tab)}>{tab}</button>)}
    </div>
    {activeTab==="Personil" && <>
      <div className="section-heading"><div><span className="eyebrow">DUA PERSONEL UTAMA</span><h2>Pemain sekaligus penyanyi</h2></div><span className="setup-tag"><i /> {saved ? "Tersimpan di perangkat ini" : "Belum tersimpan"}</span></div>
      <div className="cafe-band-grid">{profile.band.map((member,index)=><label className="cafe-band-member" key={member.role}><span>{index===0?"01 / GITARIS PEREMPUAN":"02 / KEYBOARDIST LAKI-LAKI"}</span><textarea rows="5" value={member.detail} onChange={e => updateBand(index,e.target.value)} /></label>)}</div>
      <CafeSessionMasterReferences userId={userId} />
      <div className="bottom-note"><div className="note-icon">✦</div><div><strong>Tidak ada vokalis terpisah</strong><p>Gitaris perempuan menyanyikan lagu suara perempuan. Keyboardist laki-laki menyanyikan lagu suara laki-laki. Saat duet, keduanya bernyanyi bersama.</p></div></div>
      <pre className="cafe-prompt-preview">{prompt}</pre>
      <div className="cafe-actions"><button type="button" onClick={() => { navigator.clipboard?.writeText(prompt).then(() => window.alert("Prompt personil berhasil disalin.")); }}>Salin Prompt Personil</button><button type="button" className="cafe-reset" onClick={() => { if (window.confirm("Kembalikan personil ke pengaturan awal?")) setProfile(defaults); }}>Reset ke Awal</button></div>
      <p className="cafe-storage-note">Perubahan tersimpan otomatis di browser/perangkat ini.</p>
    </>}
    {activeTab==="Panggung Kafe" && <>
      <div className="section-heading"><div><span className="eyebrow">SETUP 02 / LOKASI</span><h2>Desain Panggung Kafe</h2></div><span className="setup-tag"><i /> {sceneSaved ? "Tersimpan di perangkat ini" : "Belum tersimpan"}</span></div>
      <p className="cafe-storage-note">Atur suasana kafe, panggung, pencahayaan, dan posisi penonton. Formasi dua personel dikunci.</p>
      <div className="cafe-form-grid">
        <label>Gaya interior kafe<textarea rows="3" value={scene.cafeStyle} onChange={e => setScene(current => ({...current,cafeStyle:e.target.value}))} /></label>
        <label>Desain panggung & backdrop<textarea rows="3" value={scene.stage} onChange={e => setScene(current => ({...current,stage:e.target.value}))} /></label>
        <label>Pencahayaan<textarea rows="3" value={scene.lighting} onChange={e => setScene(current => ({...current,lighting:e.target.value}))} /></label>
        <label>Suasana penonton<textarea rows="3" value={scene.audience} onChange={e => setScene(current => ({...current,audience:e.target.value}))} /></label>
        <label>Posisi dua pemain & meja penonton<textarea rows="3" value={scene.layout} readOnly /></label>
        <label>Gaya pengambilan gambar<textarea rows="3" value={scene.camera} readOnly /></label>
      </div>
      <div className="bottom-note"><div className="note-icon">☕</div><div><strong>Master lokasi Cafe Session</strong><p>Gunakan prompt ini agar interior, panggung, dan penonton konsisten di seluruh klip.</p></div></div>
      <pre className="cafe-prompt-preview">{scenePrompt}</pre>
      <div className="cafe-actions"><button type="button" onClick={() => { navigator.clipboard?.writeText(scenePrompt).then(() => window.alert("Prompt panggung kafe berhasil disalin.")); }}>Salin Prompt Panggung Kafe</button><button type="button" className="cafe-reset" onClick={() => { if (window.confirm("Kembalikan desain panggung kafe ke pengaturan awal?")) setScene(sceneDefaults); }}>Reset Panggung Kafe</button></div>
    </>}
    {activeTab==="Render" && <CafeSessionRender userId={userId}/>}
    {activeTab==="Prompt" && <>
      <div className="section-heading"><div><span className="eyebrow">SETUP 03 / FLOW VIDEO</span><h2>Prompt & Klip Flow</h2></div><span className="setup-tag"><i /> Klip 8 detik</span></div>
      <p className="cafe-storage-note">Buat prompt sesuai mode suara: mode solo menghasilkan 3 klip, sedangkan duet menghasilkan 5 klip. Sebelum setiap generasi, lampirkan ketiga gambar master yang sama di Google Flow.</p>
      <div className="cafe-master-flow-panel">
        <div className="cafe-master-flow-heading">
          <strong>Referensi visual yang wajib dilampirkan di Flow</strong>
          <span>{readyMasterReferences.length}/3 master tersedia</span>
        </div>
        <div className="cafe-master-flow-grid">
          {masterReferenceItems.map(item => {
            const reference = masterReferences[item.key];
            return <article className="cafe-master-flow-item" key={item.key}>
              {reference?.url
                ? <a href={reference.url} target="_blank" rel="noreferrer" title={"Buka " + item.label}>
                    <img src={reference.url} alt={item.label} />
                  </a>
                : <div className="cafe-master-flow-missing">Belum tersedia</div>}
              <strong>{item.label}</strong>
              {reference?.url
                ? <a href={reference.url} target="_blank" rel="noreferrer">Buka gambar untuk dilampirkan ↗</a>
                : <small>Buka tab Personil dan unggah gambar ini.</small>}
            </article>;
          })}
        </div>
        <p>Di Flow, lampirkan ketiga gambar tersebut sebagai referensi visual pada setiap klip. Tetapkan master gitaris untuk karakter kiri, master keyboardist untuk karakter kanan, dan master panggung untuk lokasi. Tautan gambar saja tidak otomatis menjadi lampiran Flow.</p>
      </div>
      <div className="cafe-flow-toolbar">
        <label>Judul lagu<input value={songTitle} onChange={e => setSongTitle(e.target.value)} placeholder="Contoh: Aku Pernah Jadi Rumahmu" /></label>
        <label>Jenis suara lagu<select value={vocalType} onChange={e => setVocalType(e.target.value)}><option value="female">Suara perempuan</option><option value="male">Suara laki-laki</option><option value="duet">Duet perempuan + laki-laki</option></select></label>
        <button type="button" onClick={() => {
          const singer = vocalType === "female"
            ? "HANYA gitaris perempuan di KIRI panggung yang bernyanyi sambil memainkan gitar elektrik sunburst. Keyboardist laki-laki di KANAN tetap memainkan keyboard hitam dan mulut tertutup."
            : vocalType === "male"
              ? "HANYA keyboardist laki-laki di KANAN panggung yang bernyanyi sambil memainkan keyboard hitam. Gitaris perempuan di KIRI tetap memainkan gitar elektrik sunburst dan mulut tertutup."
              : "KEDUA pemain bernyanyi bersama sebagai duet: gitaris perempuan di KIRI sambil memainkan gitar elektrik sunburst dan keyboardist laki-laki di KANAN sambil memainkan keyboard hitam.";
          const singerLabel = vocalType === "female" ? "Gitaris perempuan bernyanyi"
            : vocalType === "male" ? "Keyboardist laki-laki bernyanyi" : "Duet — keduanya bernyanyi";
          const singerTypeLabel = vocalType === "female" ? "suara perempuan"
            : vocalType === "male" ? "suara laki-laki" : "duet perempuan dan laki-laki";
          const micLock = "IKUTI PERSIS POSISI MIKROFON PADA MASTER PANGGUNG KAFE: hanya SATU mikrofon dan SATU stand, pada titik, arah, tinggi, dan jarak yang sama di setiap klip. Seluruh kaki/base stand wajib menapak di atas permukaan panggung kayu, bukan lantai penonton. Jangan memindahkan, memiringkan, menggandakan, menghilangkan, atau menggambar ulang stand.";
          const shots = [
            ["01","Panggung & penonton","KAMERA FRONTAL TERKUNCI — WIDE SHOT SIMETRIS, tripod diam, tinggi mata, tanpa zoom atau perpindahan sudut. Kedua personel berdiri di atas panggung kayu yang ditinggikan. Gitaris perempuan selalu di KIRI dengan gitar elektrik sunburst; keyboardist laki-laki selalu di KANAN dengan keyboard elektronik hitam pada stand. Keduanya memainkan bagian instrumental, mulut tertutup dan tanpa gerakan bibir. " + micLock + " Penonton duduk di meja kafe pada lantai bawah menghadap panggung. Tidak ada kursi atau stool untuk pemain."],
            ["02",singerLabel,"KAMERA FRONTAL TERKUNCI — PERSIS SAMA DENGAN KLIP 01: posisi kamera, jarak, lensa, tinggi, dan framing tidak berubah. " + singer + " Tampilkan kedua pemain sekaligus. " + micLock + " Gerakan bibir mengikuti pembagian vokal: pada duet, KEDUA pemain menggerakkan bibir bersama secara natural; pada lagu solo, hanya pemain yang mendapat bagian vokal yang menggerakkan bibir dan pemain lainnya tetap memainkan instrumen dengan mulut tertutup. Wajah, rambut, pakaian, dan instrumen sama persis seperti Character Reference."],
            ["03","Permainan gitar & keyboard","KAMERA FRONTAL TERKUNCI — PERSIS SAMA DENGAN KLIP 01 DAN 02: posisi kamera, jarak, lensa, tinggi, dan framing tidak berubah. " + singer + " Gitaris tetap di KIRI panggung dan keyboardist tetap di KANAN panggung. Keduanya memainkan instrumen masing-masing; tidak ada pertukaran instrumen atau posisi. " + micLock + " Pertahankan pembagian vokal " + singerTypeLabel + " yang sama; jangan membuat pemain yang bukan penyanyi ikut menggerakkan mulut."],
            ["04","Penampilan utama","KAMERA FRONTAL TERKUNCI — PERSIS SAMA DENGAN KLIP 01–03: posisi kamera, jarak, lensa, tinggi, dan framing tidak berubah. " + singer + " Kedua pemain tetap terlihat bersama dalam satu panggung yang sama. " + micLock + " Tidak ada vokalis tambahan, drummer, personel ketiga, atau karakter duplikat. Gerakan bibir hanya mengikuti pembagian vokal " + singerTypeLabel + "."],
            ["05","Penutup instrumental","KAMERA FRONTAL TERKUNCI — PERSIS SAMA DENGAN KLIP 01–04: posisi kamera, jarak, lensa, tinggi, dan framing tidak berubah. Kedua personel memainkan musik secara instrumental: gitaris perempuan tetap di KIRI memainkan gitar elektrik sunburst, keyboardist laki-laki tetap di KANAN memainkan keyboard elektronik hitam pada stand. Tidak ada yang bernyanyi; kedua mulut tertutup dan tidak ada gerakan bibir. " + micLock + " Penonton tetap di lantai bawah. Penampilan, pakaian, wajah, rambut, dan instrumen sama persis seperti klip 1–4."]
          ];;
           const identity = ["REFERENSI GAMBAR WAJIB: lampirkan Master Gitaris Perempuan sebagai referensi karakter kiri, Master Keyboardist Laki-laki sebagai referensi karakter kanan, dan Master Panggung Kafe sebagai referensi lokasi. Gunakan ketiganya pada setiap klip; jangan membuat ulang desain berdasarkan teks saja.", prompt, scenePrompt, "KUNCI KONTINUITAS UNTUK SEMUA KLIP YANG DIPAKAI: tepat dua karakter yang sama; gitaris perempuan selalu di KIRI panggung dengan gitar elektrik sunburst; keyboardist laki-laki selalu di KANAN panggung dengan keyboard elektronik hitam dan stand. Posisi kiri-kanan, instrumen, wajah, rambut, pakaian lengkap, warna, aksesori, dan sepatu tidak berubah. Satu panggung kayu yang sama dan lebih tinggi daripada lantai penonton. Satu mikrofon dan satu stand tetap di titik depan tengah panggung; seluruh kaki stand berada di atas panggung, tidak pernah di lantai penonton. Mikrofon dan stand tidak boleh berpindah, menghilang, miring, atau tergandakan. Tidak ada pemain tambahan, drummer, atau vokalis terpisah. Pembagian vokal untuk mode " + singer + " Klip 1 dan klip 5 adalah instrumental; kedua pemain tidak bernyanyi dan mulut tetap tertutup. Setiap klip memakai satu framing frontal wide yang identik, memperlihatkan seluruh panggung, kedua personel, instrumen, keyboard dan stand, serta mikrofon dan stand."].join("\n");
          const titleLine = songTitle.trim() ? "Judul lagu: "+songTitle.trim()+"." : "Pertunjukan live GETARAN VIRTUAL.";
          const vocalLine = "Jenis suara lagu: " + singerTypeLabel + ".";
           const neededNumbers=vocalType==="female"?["01","02","05"]:vocalType==="male"?["01","03","05"]:["01","02","03","04","05"];
           const neededShots=shots.filter(([number])=>neededNumbers.includes(number));
           setClipPrompts(neededShots.map(([number,name,action]) => ({number,name,text:titleLine+" "+vocalLine+" Durasi tepat 8 detik. "+identity+"\\nAdegan klip: "+action+"\\nVideo horizontal 16:9, visual realistis sinematik. Gunakan dua Character Reference Flow yang sama pada semua klip yang diperlukan. Wajah, rambut, pakaian lengkap, warna pakaian, aksesori, sepatu, dan instrumen harus identik. Panggung, keyboard dan stand, mikrofon dan stand tidak boleh berpindah lokasi. Gunakan framing frontal wide yang sama persis pada semua klip; tripod dan kamera tidak bergerak, tanpa zoom atau perpindahan sudut. Tanpa teks, subtitle, logo acak, atau watermark. Video tanpa audio; musik lagu ditambahkan saat editing."})));
           setClipNotice((neededNumbers.length===5?"5":"3")+" prompt wajib dibuat untuk " + singerTypeLabel + ". "+(neededNumbers.length===5?"Buat kelima klip; tiga klip tengah adalah sudut duet berbeda.":"Hanya buat klip 1, "+neededNumbers[1]+", dan 5; klip lain tidak diperlukan untuk mode ini."));
        }}>Buat Prompt Klip</button>
      </div>
      {clipNotice && <p className="cafe-flow-notice">{clipNotice}</p>}
      {clipPrompts.length>0 ? <>
        <div className="cafe-flow-heading"><strong>Rangkaian klip Cafe Session</strong><button type="button" onClick={() => { navigator.clipboard?.writeText(clipPrompts.map(p => p.number+" — "+p.name+"\n"+p.text).join("\n\n")).then(() => setClipNotice("Semua prompt berhasil disalin.")); }}>Salin Semua Prompt</button></div>
        <div className="cafe-clip-grid">{clipPrompts.map(clip => <article className="cafe-clip-card" key={clip.number}><div className="cafe-clip-top"><span>{clip.number} / KLIP 8 DETIK</span><strong>{clip.name}</strong></div><textarea rows="8" value={clip.text} onChange={e => setClipPrompts(current => current.map(item => item.number===clip.number ? {...item,text:e.target.value} : item))}/><button type="button" onClick={() => { navigator.clipboard?.writeText(clip.text).then(() => setClipNotice("Prompt "+clip.number+" berhasil disalin.")); }}>Salin Prompt Klip {clip.number}</button></article>)}</div>
      </> : <div className="cafe-coming-soon"><div className="note-icon">✦</div><h2>Siap membuat klip Flow</h2><p>Tekan Buat Prompt Klip. Mode solo menghasilkan 3 klip; mode duet menghasilkan 5 klip dengan tiga sudut penampilan bersama.</p><span>3 / 5 KLIP × 8 DETIK</span></div>}
      <div className="bottom-note"><div className="note-icon">☕</div><div><strong>Alur kerja Flow</strong><p>Salin prompt satu per satu ke Flow. Gunakan identitas dan lokasi yang sama, lalu gabungkan dengan audio lagu saat editing.</p></div></div>
    </>}
    <footer>GETARAN VIRTUAL <span>•</span> CAFE SESSION</footer>
  </section>;
}
function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [databaseStatus, setDatabaseStatus] = useState("checking");
  const [signingOut, setSigningOut] = useState(false);
  const [activePage, setActivePage] = useState("Ringkasan");
  const [projectToEdit, setProjectToEdit] = useState(null);
  const [projectToPublish, setProjectToPublish] = useState("");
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
          {item.label!=="Ringkasan" && item.label!=="Produksi Musik" && item.label!=="Video 16:9" && item.label!=="Short 9:16" && item.label!=="Cafe Session" && item.label!=="Publikasi" && <span className="nav-soon">NANTI</span>}</button>)}
      </nav><div className="sidebar-bottom"><div className="status-dot" /><div><strong>Workspace siap</strong><span>Admin pribadi</span></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {activePage}</div>
      <div className="topbar-right"><span className="environment"><i /> ADMIN</span><div className="user-chip"><div className="avatar">{displayName.slice(0,1).toUpperCase()}</div><span>{displayName}</span></div>
        <button className="logout-button" type="button" onClick={handleSignOut} disabled={signingOut}>{signingOut ? "Keluar..." : "Keluar"}</button></div></header>
      {activePage==="Cafe Session" ? <CafeSessionStudio userId={user.id}/> : activePage==="Publikasi" ? <PublicationManager userId={user.id} initialProjectId={projectToPublish}/> : activePage==="Produksi Musik" ? <VideoStudio userId={user.id} initialProject={projectToEdit}/> : activePage==="Hasil Video" ? <VideoResults userId={user.id} onEdit={project => { setProjectToEdit(project); setActivePage("Produksi Musik"); }}/> : activePage==="Video 16:9" ? <VideoResults userId={user.id} resultType="landscape" onEdit={project => { setProjectToEdit(project); setActivePage("Produksi Musik"); }} onPublish={short => { setProjectToPublish(short.id); setActivePage("Publikasi"); }}/> : activePage==="Short 9:16" ? <VideoResults userId={user.id} resultType="portrait-music" onEdit={project => { setProjectToEdit(project); setActivePage("Produksi Musik"); }}/> : activePage==="Ringkasan" ? <section className="content">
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