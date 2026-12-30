import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient";

const TOTAL_SHORTS = 20;

function safeName(value) {
  return String(value || "short-video.mp4").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-120);
}

function clock(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

function readVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const result = { duration: Number(video.duration), width: video.videoWidth, height: video.videoHeight };
      URL.revokeObjectURL(url);
      if (!Number.isFinite(result.duration) || result.duration < 200 || result.duration > 3600) {
        reject(new Error("Video sumber harus berdurasi minimal 3 menit 20 detik dan maksimal 60 menit."));
      } else if (!result.width || !result.height) {
        reject(new Error("Dimensi video sumber tidak dapat dibaca."));
      } else resolve(result);
    };
    video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Video tidak dapat dibuka browser.")); };
    video.src = url;
  });
}

function validateFlowClip(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const duration = Number(video.duration);
      const ratio = video.videoWidth / Math.max(1, video.videoHeight);
      URL.revokeObjectURL(url);
      if (!Number.isFinite(duration) || Math.abs(duration - 10) > 0.15) {
        reject(new Error("Setiap klip Flow harus berdurasi 10 detik (toleransi 0,15 detik)."));
      } else if (!video.videoWidth || !video.videoHeight || Math.abs(ratio - 9 / 16) > 0.01) {
        reject(new Error("Klip Flow harus vertikal 9:16."));
      } else resolve({ duration, width: video.videoWidth, height: video.videoHeight });
    };
    video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("File video Flow tidak dapat dibaca.")); };
    video.src = url;
  });
}

function flowClipCount(item) {
  return Math.max(1, Math.ceil(Number(item?.duration_seconds || 0) / 10));
}

function getFlowClips(item) {
  const count = flowClipCount(item);
  const stored = Array.isArray(item?.flow_clips) ? item.flow_clips : [];
  return Array.from({ length: count }, (_, index) => {
    const clip = stored[index];
    if (clip?.storage_path) return clip;
    if (index === 0 && item?.flow_clip_storage_path) {
      return { storage_path: item.flow_clip_storage_path, file_name: item.flow_clip_name || "Klip Flow lama" };
    }
    return null;
  });
}

function flowClipsReady(item) {
  const clips = getFlowClips(item);
  return clips.length === flowClipCount(item) && clips.every(clip => Boolean(clip?.storage_path));
}

function flowPromptForClip(item, clipIndex, totalClips) {
  const base = String(item?.flow_prompt || "");
  const characterReference =
    "REFERENSI KARAKTER UTAMA WAJIB: gunakan karakter tersimpan Google Flow @Karakter tanpa judul. " +
    "Pilih/lampirkan karakter tersebut sebagai referensi karakter di Flow. Pertahankan identitas, wajah, rambut, " +
    "dan ciri fisiknya secara konsisten; jangan membuat wajah atau karakter utama baru.\\n\\n";
  const prompt = characterReference + base;
  if (totalClips <= 1) return prompt;
  if (clipIndex === 0) {
    return prompt + "\\n\\nBAGIAN 1/" + totalClips + ": Bangun pembuka adegan dan aksi awal. Sisakan perkembangan cerita untuk klip lanjutan. Gunakan karakter utama @Karakter tanpa judul yang sama.";
  }
  return prompt + "\\n\\nBAGIAN " + (clipIndex + 1) + "/" + totalClips +
    ": Ini lanjutan langsung dari klip sebelumnya. Gunakan karakter utama @Karakter tanpa judul yang sama. Pertahankan identitas, wajah, rambut, pakaian, lokasi, waktu, cuaca, dan gaya sinematografi; jangan mengganti atau menciptakan ulang karakter utama. Lanjutkan aksi dari keadaan terakhir secara alami; jangan mengulang pembuka atau memulai cerita baru.";
}

export default function BuatShort({ userId }) {
  const [sourceFile, setSourceFile] = useState(null);
  const [project, setProject] = useState(null);
  const [projects, setProjects] = useState([]);
  const [children, setChildren] = useState({});
  const [globalRenderActive, setGlobalRenderActive] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState("");
  const [renderingIndex, setRenderingIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const packages = useMemo(() => {
    const rows = project?.project_settings?.shorts20?.packages;
    return Array.isArray(rows) ? rows : [];
  }, [project?.project_settings]);

  async function getDriveToken() {
    const { data, error: tokenError } = await supabase.functions.invoke("music-story-drive-worker-token", {
      body: { action: "access_token" }
    });
    if (tokenError) throw tokenError;
    if (!data?.access_token) throw new Error(data?.error || "Akses Google Drive gagal.");
    return data.access_token;
  }

  async function driveRequest(url, token, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { Authorization: "Bearer " + token, ...(options.headers || {}) }
    });
    if (!response.ok) throw new Error("Google Drive " + response.status + ": " + (await response.text()).slice(0, 500));
    return response;
  }

  async function ensureFolder(name, parentId, token) {
    let query = "name = '" + name.replace(/\\/g, "\\\\").replace(/'/g, "\\'") +
      "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
    if (parentId) query += " and '" + parentId + "' in parents";
    const response = await driveRequest("https://www.googleapis.com/drive/v3/files?" +
      new URLSearchParams({ q: query, fields: "files(id,name)", pageSize: "20" }), token);
    const found = await response.json();
    if (found.files?.length) return found.files[0].id;
    const created = await driveRequest("https://www.googleapis.com/drive/v3/files?fields=id,name", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", ...(parentId ? { parents: [parentId] } : {}) })
    });
    const folder = await created.json();
    if (!folder.id) throw new Error("Folder Google Drive gagal dibuat.");
    return folder.id;
  }

  async function uploadDriveFile(file, folderNames) {
    const token = await getDriveToken();
    let parentId = null;
    for (const name of ["GETARAN VIRTUAL", ...folderNames]) {
      parentId = await ensureFolder(name, parentId, token);
    }
    const mimeType = file.type || "application/octet-stream";
    const metadata = { name: Date.now() + "-" + safeName(file.name), mimeType, parents: [parentId] };
    const session = await driveRequest(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink",
      token,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": mimeType,
          "X-Upload-Content-Length": String(file.size)
        },
        body: JSON.stringify(metadata)
      }
    );
    const uploadUrl = session.headers.get("Location");
    if (!uploadUrl) throw new Error("Google Drive tidak memberikan alamat upload.");
    const uploaded = await driveRequest(uploadUrl, token, {
      method: "PUT", headers: { "Content-Type": mimeType }, body: file
    });
    const saved = await uploaded.json();
    if (!saved.id) throw new Error("Google Drive belum mengonfirmasi file tersimpan.");
    return { storage_path: "drive:" + saved.id, file_id: saved.id, name: saved.name || file.name, mime_type: mimeType };
  }

  async function refreshProject(projectId) {
    const { data, error: loadError } = await supabase.from("gv_video_projects")
      .select("id,user_id,title,aspect_ratio,status,project_settings,created_at,updated_at")
      .eq("id", projectId).eq("user_id", userId).maybeSingle();
    if (loadError) throw loadError;
    if (data) setProject(data);
    return data;
  }

  async function loadProjects() {
    setLoadingProjects(true);
    const { data, error: loadError } = await supabase.from("gv_video_projects")
      .select("id,title,aspect_ratio,status,project_settings,created_at,updated_at")
      .eq("user_id", userId).order("updated_at", { ascending: false }).limit(30);
    if (loadError) {
      setError("Gagal memuat proyek Short: " + loadError.message);
    } else {
      const filtered = (data || []).filter(row => row.project_settings?.short_video_source?.storage_path);
      setProjects(filtered);
    }
    setLoadingProjects(false);
  }

  useEffect(() => { loadProjects(); }, [userId]);

  useEffect(() => {
    if (!project?.id) return;
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const { data } = await supabase.from("gv_video_projects")
          .select("id,user_id,title,aspect_ratio,status,project_settings,created_at,updated_at")
          .eq("id", project.id).eq("user_id", userId).maybeSingle();
        if (active && data) setProject(data);
        const ids = (data?.project_settings?.shorts20?.packages || [])
          .map(item => item.child_project_id).filter(Boolean);
        const { data: activeRows } = await supabase.from("gv_music_story_projects")
          .select("id").eq("user_id", userId).in("render_status", ["queued", "processing"]).limit(1);
        if (active && activeRows) setGlobalRenderActive(activeRows.length > 0);
        if (ids.length) {
          const { data: rows } = await supabase.from("gv_music_story_projects")
            .select("id,render_status,render_progress,render_output_path,render_error")
            .eq("user_id", userId).in("id", ids);
          if (active && rows) {
            const map = {};
            rows.forEach(row => { map[row.id] = row; });
            setChildren(map);
          }
        } else if (active) {
          setChildren({});
        }
      } finally { inFlight = false; }
    };
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [project?.id, userId]);

  async function savePackages(nextPackages) {
    const { data: latest, error: readError } = await supabase.from("gv_video_projects")
      .select("project_settings").eq("id", project.id).eq("user_id", userId).single();
    if (readError) throw readError;
    const nextAnalysis = {
      ...(latest.project_settings || {}),
      shorts20: { ...(latest.project_settings?.shorts20 || {}), packages: nextPackages }
    };
    const { error: updateError } = await supabase.from("gv_video_projects")
      .update({ project_settings: nextAnalysis, updated_at: new Date().toISOString() })
      .eq("id", project.id).eq("user_id", userId);
    if (updateError) throw updateError;
    setProject(current => ({ ...current, project_settings: nextAnalysis }));
  }

  async function startAnalysis() {
    if (!sourceFile || busy) return;
    setBusy(true); setError(""); setMessage("Memeriksa video dan menyimpan sumber ke Google Drive...");
    try {
      const media = await readVideo(sourceFile);
      const projectId = crypto.randomUUID();
      const uploaded = await uploadDriveFile(sourceFile, ["Shorts 20", projectId, "Sumber"]);
      const analysisData = {
        project_type: "shorts20_source",
        source_duration_seconds: media.duration,
        visual_aspect_ratio: "9:16",
        short_video_source: {
          storage_path: uploaded.storage_path,
          file_name: sourceFile.name,
          mime_type: uploaded.mime_type,
          size_bytes: sourceFile.size,
          video_width: media.width,
          video_height: media.height
        },
        short_video_analysis: { status: "not_started", engine: "local-whisper+blip-base-v1" },
        shorts20: { status: "uploaded", packages: [] }
      };
      const payload = {
        id: projectId, user_id: userId,
        title: sourceFile.name.replace(/\.[^.]+$/, "").slice(0, 180) || "Sumber 20 Shorts",
        quote_text: "Sumber analisis audio-visual untuk 20 paket YouTube Shorts.",
        aspect_ratio: "9:16",
        project_settings: analysisData,
        status: "draft"
      };
      const { data: saved, error: saveError } = await supabase.from("gv_video_projects")
        .insert(payload).select("id").single();
      if (saveError || !saved?.id) throw new Error("Metadata proyek gagal disimpan: " + (saveError?.message || "tidak ada konfirmasi database."));
      const { data: dispatchData, error: dispatchError } = await supabase.functions.invoke(
        "dispatch-shorts20-analysis", { body: { project_id: projectId } }
      );
      if (dispatchError || !dispatchData?.success) throw new Error(dispatchData?.error || dispatchError?.message || "GitHub belum menerima analisis.");
      await refreshProject(projectId);
      await loadProjects();
      setMessage("Video sumber tersimpan. Analisis audio dan visual 20 Short sudah masuk antrean GitHub Actions.");
      setSourceFile(null);
    } catch (e) {
      setError(e?.message || "Gagal memulai analisis video.");
      setMessage("");
    } finally { setBusy(false); }
  }

  async function rerunAnalysis() {
    if (!project || busy || ["queued", "processing"].includes(project.project_settings?.short_video_analysis?.status)) return;
    setBusy(true); setError(""); setMessage("Mengirim ulang analisis dari video yang sudah tersimpan di Google Drive...");
    try {
      const { data, error: dispatchError } = await supabase.functions.invoke(
        "dispatch-shorts20-analysis", { body: { project_id: project.id } }
      );
      if (dispatchError || !data?.success) {
        throw new Error(data?.error || dispatchError?.message || "GitHub belum menerima analisis ulang.");
      }
      await refreshProject(project.id);
      await loadProjects();
      setMessage("Analisis ulang 20 Short berhasil masuk antrean. Video sumber tetap memakai file Google Drive yang sama.");
    } catch (e) {
      setError(e?.message || "Gagal mengirim analisis ulang.");
      setMessage("");
    } finally { setBusy(false); }
  }

  async function uploadFlowClip(index, clipIndex, file) {
    const slotKey = String(index) + "-" + String(clipIndex + 1);
    if (!project || !file || uploadingSlot) return;
    setUploadingSlot(slotKey); setError(""); setMessage("");
    try {
      await validateFlowClip(file);
      const uploaded = await uploadDriveFile(file, ["Shorts 20", project.id, "Flow"]);
      const next = packages.map(item => {
        if (item.index !== index) return item;
        const clips = getFlowClips(item);
        clips[clipIndex] = { storage_path: uploaded.storage_path, file_name: file.name };
        return {
          ...item,
          flow_clips: clips,
          ...(clipIndex === 0 ? {
            flow_clip_storage_path: uploaded.storage_path,
            flow_clip_name: file.name
          } : {})
        };
      });
      await savePackages(next);
      setMessage("Klip Flow " + (clipIndex + 1) + " untuk Short " + index + " tersimpan di Google Drive.");
    } catch (e) {
      setError("Upload Flow " + (clipIndex + 1) + " Short " + index + " gagal: " + (e?.message || String(e)));
    } finally { setUploadingSlot(""); }
  }

  async function renderOne(item) {
    if (!project || !flowClipsReady(item) || renderingIndex || globalRenderActive || Object.values(children).some(row => ["queued", "processing"].includes(row.render_status))) return;
    setRenderingIndex(item.index); setError(""); setMessage("Menyiapkan Short " + item.index + " untuk dirender di Railway...");
    try {
      const { data: activeRows, error: activeError } = await supabase.from("gv_music_story_projects")
        .select("id").eq("user_id", userId).in("render_status", ["queued", "processing"]).limit(1);
      if (activeError) throw activeError;
      if (activeRows?.length) throw new Error("Tunggu render yang sedang berjalan selesai sebelum memulai Short berikutnya.");
      const childId = item.child_project_id || crypto.randomUUID();
      const duration = Number(item.duration_seconds);
      const flowClips = getFlowClips(item);
      const sceneRows = [];
      let remaining = duration;
      let cursor = 0;
      let sceneNumber = 1;
      while (remaining > 0.001) {
        const seconds = Math.min(10, remaining);
        const clipIndex = sceneNumber - 1;
        const clip = flowClips[clipIndex];
        if (!clip?.storage_path) throw new Error("Video Flow bagian " + sceneNumber + " belum diunggah.");
        sceneRows.push({
          number: sceneNumber, start_seconds: Number(cursor.toFixed(3)),
          seconds: Number(seconds.toFixed(3)), end_seconds: Number((cursor + seconds).toFixed(3)),
          prompt: flowPromptForClip(item, clipIndex, flowClips.length),
          clip_storage_path: clip.storage_path
        });
        sceneNumber += 1;
        cursor += seconds;
        remaining -= seconds;
      }
      const source = project.project_settings?.short_video_source || {};
      const youtubeKit = {
        title: item.title, description: item.description, tags: item.tags || [],
        hashtags: item.hashtags || [], pinned_comment: item.pinned_comment || "",
        thumbnail_suggestion: item.thumbnail_suggestion || ""
      };
      const childPayload = {
        id: childId, user_id: userId,
        title: item.title || (project.title + " · Short " + item.index),
        audio_storage_path: source.storage_path,
        audio_file_name: source.file_name || project.title,
        audio_mime_type: source.mime_type || "video/mp4",
        audio_size_bytes: source.size_bytes || null,
        duration_seconds: duration,
        lyrics_text: item.lyric_excerpt || "",
        story_concept: item.visual_summary || "Short vertikal hasil analisis audio-visual.",
        analysis_data: {
          visual_aspect_ratio: "9:16",
          shorts_parent_video_project_id: project.id,
          shorts_index: item.index,
          audio_segment_start_seconds: Number(item.start_seconds),
          audio_segment_duration_seconds: duration,
          short_video_source_id: source.storage_path,
          youtube_kit: youtubeKit
        },
        storyboard_data: sceneRows,
        youtube_kit: youtubeKit,
        status: "approved",
        render_status: "not_started",
        render_progress: 0,
        render_error: null
      };
      const { error: saveError } = await supabase.from("gv_music_story_projects")
        .upsert(childPayload, { onConflict: "id" });
      if (saveError) throw new Error("Gagal menyimpan proyek Short: " + saveError.message);
      const next = packages.map(row => row.index === item.index ? { ...row, child_project_id: childId } : row);
      await savePackages(next);
      const { data, error: dispatchError } = await supabase.functions.invoke(
        "dispatch-music-story-render", { body: { project_id: childId } }
      );
      if (dispatchError || !data?.success) throw new Error(data?.error || dispatchError?.message || "Railway belum menerima render.");
      setChildren(current => ({ ...current, [childId]: { id: childId, render_status: "queued", render_progress: 0 } }));
      setGlobalRenderActive(true);
      setMessage("Short " + item.index + " masuk antrean Railway. Short lain tidak ikut dirender.");
      await refreshProject(project.id);
    } catch (e) {
      setError("Render Short " + item.index + " gagal disiapkan: " + (e?.message || String(e)));
      setMessage("");
    } finally { setRenderingIndex(0); }
  }

  const analysisStatus = project?.project_settings?.short_video_analysis?.status || "not_started";
  const activeRender = globalRenderActive || Object.values(children).some(row => ["queued", "processing"].includes(row.render_status));
  const doneCount = packages.filter(item => {
    const row = children[item.child_project_id];
    return row?.render_status === "completed" && row?.render_output_path;
  }).length;

  return <section className="content" style={{ maxWidth: 1180, paddingTop: 8 }}>
    <div className="eyebrow" style={{ marginBottom: 4 }}>VIDEO SUMBER • ANALISIS AUDIO-VISUAL • 20 SHORTS</div>
    <h1 style={{ margin: "2px 0 6px" }}>Buat Short</h1>
    <p className="login-intro" style={{ margin: "0 0 14px", lineHeight: 1.5 }}>
      Upload satu video sumber. GV menganalisis isi visual dan audio, lalu menyiapkan 20 paket Short. Buat video Flow dan render setiap Short satu per satu.
    </p>

    <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 8px" }}>01 / Upload video sumber</h3>
      <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.mkv"
        disabled={busy} onChange={event => { setSourceFile(event.target.files?.[0] || null); event.target.value = ""; }} />
      {sourceFile && <p style={{ margin: "8px 0" }}>{sourceFile.name} · {(sourceFile.size / (1024 * 1024)).toFixed(1)} MB</p>}
      <button type="button" className="shorts-create-button" disabled={!sourceFile || busy} onClick={startAnalysis}>
        {busy ? "Menyimpan dan mengirim analisis..." : "Upload & Analisis 20 Short"}
      </button>
      <p style={{ fontSize: 12, opacity: .7, marginBottom: 0 }}>
        Minimal 3 menit 20 detik, maksimal 60 menit. File sumber disimpan di Google Drive. Analisis lokal gratis melalui GitHub Actions; tidak memakai OpenAI API.
      </p>
    </div>

    <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 8px" }}>02 / Proyek tersimpan</h3>
      {loadingProjects ? <p>Memuat proyek...</p> : projects.length ? <div style={{ display: "grid", gap: 8 }}>
        {projects.map(row => <button key={row.id} type="button" className="video-result-download"
          style={{ display: "flex", justifyContent: "space-between", textAlign: "left", gap: 12, padding: 12, border: project?.id === row.id ? "2px solid var(--accent)" : undefined }}
          onClick={() => { setChildren({}); setProject(row); setError(""); setMessage(""); }}>
          <span><strong>{row.title}</strong><small style={{ display: "block", opacity: .7 }}>{clock(row.project_settings?.source_duration_seconds)} · {row.project_settings?.short_video_analysis?.status || "belum dianalisis"}</small></span>
          <span>{row.project_settings?.shorts20?.packages?.length || 0}/20 paket</span>
        </button>)}
      </div> : <p style={{ opacity: .7 }}>Belum ada proyek video sumber.</p>}
    </div>

    {project && <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div><h3 style={{ margin: 0 }}>{project.title}</h3><small style={{ opacity: .7 }}>{clock(project.project_settings?.source_duration_seconds)} · Analisis: {analysisStatus}</small></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="video-result-download" onClick={() => refreshProject(project.id)}>Perbarui Status</button>
          {analysisStatus === "completed" || analysisStatus === "failed" ? (
            <button type="button" className="shorts-create-button" disabled={busy}
              onClick={rerunAnalysis}>{busy ? "Mengirim analisis..." : "Analisis Ulang 20 Short"}</button>
          ) : null}
        </div>
      </div>
      {analysisStatus === "queued" || analysisStatus === "processing"
        ? <p>GitHub Actions sedang menganalisis audio, lirik, adegan, objek, dan suasana visual. Proses ini dapat memerlukan waktu.</p>
        : null}
      {analysisStatus === "failed" && <p style={{ color: "var(--danger)" }}>{project.project_settings?.short_video_analysis?.error || "Analisis gagal."}</p>}
      {packages.length > 0 && <>
        <p><strong>{packages.length}/20 paket siap · {doneCount}/20 Short selesai dirender</strong></p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12 }}>
          {packages.map(item => {
            const child = children[item.child_project_id] || {};
            return <article key={item.index} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>Short {String(item.index).padStart(2, "0")}</strong>
                <small>{clock(item.start_seconds)}–{clock(item.end_seconds)} sumber · {Number(item.duration_seconds).toFixed(1)} detik</small>
              </div>
              <h4 style={{ margin: "8px 0" }}>{item.title}</h4>
              <p style={{ fontSize: 12, opacity: .8 }}>{item.lyric_excerpt}</p>
              <p style={{ fontSize: 12 }}><strong>Visual sumber:</strong> {item.visual_summary}</p>
              <details style={{ marginTop: 8 }}>
                <summary>Metadata YouTube</summary>
                <p><strong>Judul:</strong> {item.title}</p>
                <p><strong>Deskripsi:</strong> {item.description}</p>
                <p><strong>Hashtag:</strong> {(item.hashtags || []).join(" ")}</p>
                <p><strong>Tag:</strong> {(item.tags || []).join(", ")}</p>
                <p><strong>Thumbnail:</strong> {item.thumbnail_suggestion}</p>
                <p><strong>Komentar sematan:</strong> {item.pinned_comment}</p>
              </details>
              <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                {Array.from({ length: flowClipCount(item) }, (_, clipIndex) => {
                  const clips = getFlowClips(item);
                  const clip = clips[clipIndex];
                  const slotKey = String(item.index) + "-" + String(clipIndex + 1);
                  const prompt = flowPromptForClip(item, clipIndex, clips.length);
                  const isUploading = uploadingSlot === slotKey;
                  return <div key={slotKey} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 9 }}>
                    <strong style={{ fontSize: 12 }}>Video latar {clipIndex + 1}/{clips.length} · {Math.min(10, Number(item.duration_seconds) - clipIndex * 10).toFixed(1)} detik terpakai</strong>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginTop: 6 }}>Prompt Google Flow
                      <textarea readOnly rows={5} value={prompt} style={{ width: "100%", boxSizing: "border-box", marginTop: 5, fontSize: 12 }} />
                    </label>
                    <button type="button" className="video-result-download" onClick={() => navigator.clipboard.writeText(prompt)}>Salin Prompt Flow {clipIndex + 1}</button>
                    <label style={{ display: "block", marginTop: 8, fontSize: 12 }}>Upload klip Flow {clipIndex + 1} (10 detik, 9:16)
                      <input type="file" accept="video/mp4,video/quicktime,.mp4,.mov"
                        disabled={busy || Boolean(uploadingSlot) || Boolean(child.render_status === "queued" || child.render_status === "processing")}
                        onChange={event => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) uploadFlowClip(item.index, clipIndex, file);
                        }} />
                    </label>
                    <small style={{ display: "block", marginTop: 4, opacity: .7 }}>
                      {isUploading ? "Mengunggah ke Google Drive..." : clip?.file_name || "Klip Flow belum diunggah"}
                    </small>
                  </div>;
                })}
              </div>
              <button type="button" className="shorts-create-button"
                disabled={!flowClipsReady(item) || Boolean(renderingIndex) || activeRender || child.render_status === "completed"}
                style={{ marginTop: 10, width: "100%" }}
                onClick={() => renderOne(item)}>
                {renderingIndex === item.index ? "Menyiapkan render..." : child.render_status === "completed" ? "Render Selesai" : child.render_status === "queued" || child.render_status === "processing" ? "Sedang Dirender di Railway" : activeRender ? "Tunggu Short sebelumnya selesai" : "Buat Short"}
              </button>
              {child.render_status && <small style={{ display: "block", marginTop: 6 }}>Status: {child.render_status} · {Number(child.render_progress || 0)}%</small>}
              {child.render_error && <small style={{ display: "block", color: "var(--danger)", marginTop: 4 }}>{child.render_error}</small>}
              {child.render_output_path && <a href={child.render_output_path} target="_blank" rel="noreferrer">Buka hasil Short di Google Drive</a>}
            </article>;
          })}
        </div>
      </>}
    </div>}

    {message && <div className="music-message success" style={{ marginTop: 12 }}>{message}</div>}
    {error && <div className="music-message error" style={{ marginTop: 12 }}>{error}</div>}
  </section>;
}
