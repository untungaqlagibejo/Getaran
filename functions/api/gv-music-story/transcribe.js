const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
const AUDIO_SHAKE_API = "https://api.audioshake.ai";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

async function authenticate(request, env) {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !anonKey) throw new Error("Konfigurasi autentikasi Supabase untuk Pages Functions belum tersedia.");
  const response = await fetch(supabaseUrl.replace(/\/$/, "") + "/auth/v1/user", {
    headers: { apikey: anonKey, authorization }
  });
  if (!response.ok) return null;
  const user = await response.json();
  return user?.app_metadata?.app_role === "admin" ? user : null;
}

async function audioShakeRequest(path, apiKey, options = {}) {
  const response = await fetch(AUDIO_SHAKE_API + path, {
    ...options,
    headers: { "x-api-key": apiKey, ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.message || payload?.error?.message || payload?.error || ("HTTP " + response.status);
    throw new Error("AudioShake: " + String(detail).slice(0, 300));
  }
  return payload;
}

function extractTranscriptText(value) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object") return "";
  for (const key of ["lyrics", "text", "transcript", "full_text"]) {
    if (typeof value[key] === "string" && value[key].trim()) return value[key].trim();
  }
  for (const key of ["lines", "segments", "sentences", "words", "items"]) {
    if (Array.isArray(value[key])) {
      const parts = value[key].map(item => {
        if (typeof item === "string") return item.trim();
        if (!item || typeof item !== "object") return "";
        return String(item.text || item.word || item.lyric || item.content || "").trim();
      }).filter(Boolean);
      if (parts.length) return key === "words" ? parts.join(" ") : parts.join("\n");
    }
  }
  for (const key of ["result", "data", "transcription", "transcript"]) {
    const nested = extractTranscriptText(value[key]);
    if (nested) return nested;
  }
  return "";
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await authenticate(request, env);
    if (!user?.id) return json({ error: "Sesi login tidak valid. Silakan login ulang." }, 401);
    const apiKey = env.AUDIOSHAKE_API_KEY;
    if (!apiKey) return json({ error: "Secret AUDIOSHAKE_API_KEY belum tersedia pada environment Pages Functions." }, 503);

    const form = await request.formData();
    const file = form.get("audio");
    if (!(file instanceof File)) return json({ error: "File audio tidak ditemukan." }, 400);
    if (!file.size || file.size > MAX_AUDIO_BYTES) return json({ error: "Ukuran audio harus lebih dari 0 dan maksimal 100 MB." }, 400);
    if (!/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name || "")) return json({ error: "Format audio tidak didukung." }, 415);

    const uploadForm = new FormData();
    uploadForm.append("file", file, file.name);
    const asset = await audioShakeRequest("/assets", apiKey, { method: "POST", body: uploadForm });
    if (!asset?.id) throw new Error("AudioShake tidak mengembalikan ID aset audio.");

    const task = await audioShakeRequest("/tasks", apiKey, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        assetId: asset.id,
        targets: [{ model: "transcription", formats: ["json"], language: "id" }],
        metadata: JSON.stringify({ product: "GETARAN_VIRTUAL_GV_MUSIC_STORY", owner: user.id })
      })
    });
    if (!task?.id) throw new Error("AudioShake tidak mengembalikan ID tugas transkripsi.");
    return json({ taskId: task.id, status: "processing" }, 202);
  } catch (error) {
    return json({ error: error?.message || "Gagal memulai transkripsi lirik." }, 500);
  }
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await authenticate(request, env);
    if (!user?.id) return json({ error: "Sesi login tidak valid. Silakan login ulang." }, 401);
    const apiKey = env.AUDIOSHAKE_API_KEY;
    if (!apiKey) return json({ error: "Secret AUDIOSHAKE_API_KEY belum tersedia pada environment Pages Functions." }, 503);
    const taskId = new URL(request.url).searchParams.get("taskId") || "";
    if (!/^[a-zA-Z0-9_-]{6,160}$/.test(taskId)) return json({ error: "ID tugas tidak valid." }, 400);

    const task = await audioShakeRequest("/tasks/" + encodeURIComponent(taskId), apiKey);
    let taskMetadata = {};
    try { taskMetadata = JSON.parse(task.metadata || "{}"); } catch { taskMetadata = {}; }
    if (taskMetadata.owner !== user.id || taskMetadata.product !== "GETARAN_VIRTUAL_GV_MUSIC_STORY") {
      return json({ error: "Tugas transkripsi tidak ditemukan untuk akun ini." }, 404);
    }
    const target = (task.targets || []).find(item => item.model === "transcription") || (task.targets || [])[0];
    if (!target) return json({ status: "processing" });
    if (target.status === "error" || target.error) {
      return json({ status: "failed", error: target.error?.message || "AudioShake gagal mengenali lirik." });
    }
    if (target.status !== "completed" && !target.transcriptUrl && !(target.output || []).length) {
      return json({ status: "processing" });
    }

    const outputFile = (target.output || []).find(item => String(item.format || "").toLowerCase() === "json") || (target.output || [])[0];
    if (!outputFile?.link) {
      return json({ status: "failed", error: "AudioShake menyatakan transkripsi selesai, tetapi belum memberikan tautan output. Respons: " + JSON.stringify({ status: target.status, formats: target.formats, output: target.output }).slice(0, 900) });
    }
    const response = await fetch(outputFile.link);
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 500);
      return json({ status: "failed", error: "Unduhan output AudioShake ditolak (HTTP " + response.status + "). " + detail });
    }
    const rawOutput = await response.text();
    let transcript = null;
    try { transcript = JSON.parse(rawOutput); } catch { transcript = rawOutput; }
    const lyrics = extractTranscriptText(transcript);
    if (!lyrics) {
      return json({ status: "failed", error: "File output berhasil diunduh, tetapi format lirik belum dikenali. Format: " + String(outputFile.format || "tidak diketahui") + ". Awal output: " + rawOutput.slice(0, 500) });
    }
    return json({ status: "completed", lyrics, transcript, language: target.language || "id", cost: target.cost ?? task.cost ?? null });
  } catch (error) {
    return json({ error: error?.message || "Gagal mengambil hasil transkripsi." }, 500);
  }
}
