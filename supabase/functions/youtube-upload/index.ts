import { createClient } from "npm:@supabase/supabase-js@2";

const APP_URL = "https://getaran.pages.dev";
const corsHeaders = {
  "Access-Control-Allow-Origin": APP_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function b64(bytes: Uint8Array) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s);
}
function unb64(s: string) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
async function key() {
  const raw = Deno.env.get("YOUTUBE_TOKEN_ENCRYPTION_KEY");
  if (!raw) throw new Error("YOUTUBE_TOKEN_ENCRYPTION_KEY belum dipasang.");
  const bytes = unb64(raw);
  if (bytes.length !== 32) throw new Error("Kunci enkripsi harus Base64 dari 32 byte.");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function decryptTokens(ciphertext: string) {
  const packed = unb64(ciphertext);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: packed.slice(0, 12) }, await key(), packed.slice(12));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function encryptTokens(value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(JSON.stringify(value)));
  return b64(new Uint8Array([...iv, ...new Uint8Array(cipher)]));
}
function clients() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const service = Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  if (!url || !service || !anon) throw new Error("Konfigurasi Supabase server belum lengkap.");
  return {
    admin: createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }),
    anon,
  };
}
async function authorized(req: Request) {
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const { admin, anon } = clients();
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await userClient.auth.getUser(authHeader.slice(7));
  const user = data?.user;
  if (error || !user || user.app_metadata?.app_role !== "admin") return null;
  return { user, admin };
}
async function driveAccessToken(admin: any, userId: string) {
  const { data: connection, error } = await admin.from("gv_google_drive_connections")
    .select("encrypted_refresh_token,token_iv").eq("user_id", userId).maybeSingle();
  if (error || !connection) throw new Error("Google Drive belum terhubung pada akun GETARAN.");
  const rawKey = Deno.env.get("GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY") || "";
  if (!rawKey) throw new Error("Kunci enkripsi Google Drive belum tersedia.");
  const keyBytes = unb64(rawKey);
  if (keyBytes.length !== 32) throw new Error("Kunci enkripsi Google Drive tidak valid.");
  const cryptoKey = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const refreshToken = new TextDecoder().decode(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(connection.token_iv) }, cryptoKey, unb64(connection.encrypted_refresh_token)
  ));
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID") || "";
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET") || "";
  if (!clientId || !clientSecret) throw new Error("Konfigurasi Google OAuth belum lengkap.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  const token = await response.json().catch(() => ({}));
  if (!response.ok || !token.access_token) throw new Error(token.error_description || token.error || "Gagal memperbarui akses Google Drive.");
  return String(token.access_token);
}
function driveFileId(value: string) {
  const text = String(value || "");
  const match = text.match(/^drive:([A-Za-z0-9_-]+)$/) ||
    text.match(/\/file\/d\/([A-Za-z0-9_-]+)/) ||
    text.match(/[?&]id=([A-Za-z0-9_-]+)/);
  return match?.[1] || "";
}

function collectDriveIds(value: unknown, result = new Set<string>()) {
  if (typeof value === "string") {
    const matches = value.matchAll(/drive:([A-Za-z0-9_-]+)|drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/gi);
    for (const match of matches) {
      const id = match[1] || match[2];
      if (id) result.add(id);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectDriveIds(item, result);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) collectDriveIds(item, result);
  }
  return result;
}

async function freshAccessToken(admin: any, userId: string) {
  const { data: connection, error } = await admin.from("gv_youtube_connections")
    .select("token_ciphertext,channel_title,channel_id").eq("user_id", userId).single();
  if (error || !connection) throw new Error("Akun YouTube belum terhubung. Hubungkan akun terlebih dahulu.");
  const tokens = await decryptTokens(connection.token_ciphertext);
  if (Number(tokens.expires_at || 0) > Date.now() + 90_000) return { token: tokens.access_token, connection, tokens };
  const clientId = Deno.env.get("YOUTUBE_CLIENT_ID");
  const clientSecret = Deno.env.get("YOUTUBE_CLIENT_SECRET");
  if (!clientId || !clientSecret || !tokens.refresh_token) throw new Error("Token YouTube kedaluwarsa. Hubungkan ulang akun YouTube.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: tokens.refresh_token, grant_type: "refresh_token" }),
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Gagal memperbarui token YouTube. Hubungkan ulang akun.");
  const updated = { ...tokens, access_token: data.access_token, expires_at: Date.now() + Number(data.expires_in || 3600) * 1000 };
  await admin.from("gv_youtube_connections").update({
    token_ciphertext: await encryptTokens(updated), token_expires_at: new Date(updated.expires_at).toISOString(), updated_at: new Date().toISOString(),
  }).eq("user_id", userId);
  return { token: updated.access_token, connection, tokens: updated };
}


const OFFICIAL_PLAYLISTS = [
  "LAGU GALAU & PATAH HATI",
  "LAGU CINTA & ROMANTIS",
  "MUSIK AKUSTIK & SANTAI",
  "DANGDUT POP MODERN",
];
const PLAYLIST_DESCRIPTIONS: Record<string, string> = {
  "LAGU GALAU & PATAH HATI": "Kumpulan lagu tentang patah hati, kehilangan, perpisahan, rindu yang menyakitkan, dan perjalanan untuk bangkit kembali. Temani setiap rasa yang sulit diungkapkan lewat musik.",
  "LAGU CINTA & ROMANTIS": "Kumpulan lagu tentang cinta, kasih sayang, kesetiaan, jatuh hati, dan kisah romantis. Musik untuk menemani momen bersama orang tersayang dan setiap cerita cinta.",
  "MUSIK AKUSTIK & SANTAI": "Pilihan musik akustik dan lagu bernuansa lembut untuk bersantai, menemani waktu luang, bekerja, menikmati pagi atau senja, dan menenangkan pikiran.",
  "DANGDUT POP MODERN": "Kumpulan lagu dangdut pop modern dengan sentuhan koplo, melodi pop yang mudah diingat, dan irama yang enerjik. Cocok untuk menemani suasana ceria dan bergoyang.",
};
function normalizePlaylistText(value: unknown) {
  return String(value || "").toLocaleLowerCase("id-ID").normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function classifyPlaylist(title: string, description: string, tags: string[], knownCategory?: string | null) {
  if (knownCategory && OFFICIAL_PLAYLISTS.includes(knownCategory)) return knownCategory;
  const text = normalizePlaylistText([title, description, ...tags].join(" "));
  const groups: Array<[string, string[], number]> = [
    ["DANGDUT POP MODERN", ["dangdut", "koplo", "goyang", "kendang", "joget", "bergoyang", "pop dangdut"], 5],
    ["LAGU GALAU & PATAH HATI", ["patah hati", "kecewa", "kehilangan", "ditinggalkan", "perpisahan", "air mata", "sakit hati", "dusta", "tak kembali", "berpisah", "dikhianati", "menangis", "luka"], 3],
    ["LAGU CINTA & ROMANTIS", ["cinta", "sayang", "kasih", "romantis", "kekasih", "setia", "asmara", "pelukan", "jatuh hati", "selamanya", "rindu", "janji suci"], 2],
    ["MUSIK AKUSTIK & SANTAI", ["akustik", "acoustic", "gitar", "santai", "tenang", "damai", "relaks", "relax", "chill", "instrumental", "musik tidur", "musik relaksasi"], 4],
  ];
  let winner = "DANGDUT POP MODERN";
  let highest = 0;
  for (const [category, keywords, weight] of groups) {
    const score = keywords.reduce((sum, word) => sum + (text.includes(normalizePlaylistText(word)) ? weight : 0), 0);
    if (score > highest) { highest = score; winner = category; }
  }
  return winner;
}
async function youtubeJson(url: string, token: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, headers: { Authorization: "Bearer " + token, ...(init.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("YouTube API: " + (data?.error?.message || response.statusText));
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const isCron = Boolean(req.headers.get("x-getaran-cron"));
    const auth = isCron ? { user: { id: "system" }, admin: clients().admin } : await authorized(req);
    if (!auth) return json({ error: "Sesi admin tidak valid." }, 401);
    const body = await req.json();
    const action = String(body.action || "prepare");
    let operationStage = "memproses " + action;
    const { admin, user } = auth;

    if (action === "sync_playlists") {
      let token: string;
      try {
        const refreshed = await freshAccessToken(admin, user.id);
        token = refreshed.token;
      } catch (tokenError) {
        const detail = tokenError instanceof Error ? tokenError.message : String(tokenError || "");
        console.error("youtube-upload sync_playlists token:", detail);
        const reconnectMessage = /invalid_grant|expired|revoked|refresh token/i.test(detail)
          ? "Koneksi YouTube Getaran Virtual sudah kedaluwarsa atau izinnya dicabut. Buka menu Publikasi YouTube, klik Hubungkan YouTube, lalu izinkan kembali akun Getaran Virtual. Setelah status terhubung, jalankan Samakan Playlist YouTube lagi."
          : "Gagal memperbarui akses YouTube: " + detail + ". Buka menu Publikasi YouTube dan hubungkan ulang akun jika diminta.";
        return json({ success: false, reconnect_required: true, error: reconnectMessage });
      }
      const channelData = await youtubeJson("https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true", token);
      const uploadsId = channelData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploadsId) throw new Error("Playlist unggahan channel YouTube tidak ditemukan.");
      const { data: projects, error: projectsError } = await admin.from("gv_video_projects")
        .select("id,title,category").eq("user_id", user.id);
      if (projectsError) throw projectsError;
      const projectByTitle = new Map((projects || []).map((p: any) => [normalizePlaylistText(p.title), p]));
      const uploads: any[] = [];
      let pageToken = "";
      do {
        const params = new URLSearchParams({ part: "snippet", playlistId: uploadsId, maxResults: "50" });
        if (pageToken) params.set("pageToken", pageToken);
        const page = await youtubeJson("https://www.googleapis.com/youtube/v3/playlistItems?" + params.toString(), token);
        uploads.push(...(page.items || []));
        pageToken = page.nextPageToken || "";
      } while (pageToken);
      const videoIds = [...new Set(uploads.map(item => item.snippet?.resourceId?.videoId).filter(Boolean))] as string[];
      const videoDetails: any[] = [];
      for (let i = 0; i < videoIds.length; i += 50) {
        const params = new URLSearchParams({ part: "snippet", id: videoIds.slice(i, i + 50).join(",") });
        const details = await youtubeJson("https://www.googleapis.com/youtube/v3/videos?" + params.toString(), token);
        videoDetails.push(...(details.items || []));
      }
      const videoMap = new Map(videoDetails.map(video => [video.id, video]));
      const classified = uploads.map(item => {
        const videoId = item.snippet?.resourceId?.videoId;
        const video = videoMap.get(videoId);
        const title = video?.snippet?.title || item.snippet?.title || "";
        const description = video?.snippet?.description || "";
        const tags = Array.isArray(video?.snippet?.tags) ? video.snippet.tags : [];
        const knownProject = projectByTitle.get(normalizePlaylistText(title));
        return { videoId, title, category: classifyPlaylist(title, description, tags, knownProject?.category), projectId: knownProject?.id || null };
      }).filter(item => item.videoId);
      let playlistsPageToken = "";
      const existingPlaylists: any[] = [];
      do {
        const params = new URLSearchParams({ part: "snippet", mine: "true", maxResults: "50" });
        if (playlistsPageToken) params.set("pageToken", playlistsPageToken);
        const page = await youtubeJson("https://www.googleapis.com/youtube/v3/playlists?" + params.toString(), token);
        existingPlaylists.push(...(page.items || []));
        playlistsPageToken = page.nextPageToken || "";
      } while (playlistsPageToken);
      const playlistIds: Record<string, string> = {};
      for (const title of OFFICIAL_PLAYLISTS) {
        const existing = existingPlaylists.find(item => item.snippet?.title === title);
        if (existing?.id) {
          await youtubeJson("https://www.googleapis.com/youtube/v3/playlists?part=snippet", token, {
            method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: existing.id, snippet: { title, description: PLAYLIST_DESCRIPTIONS[title] } }),
          });
          playlistIds[title] = existing.id;
        } else {
          const created = await youtubeJson("https://www.googleapis.com/youtube/v3/playlists?part=snippet%2Cstatus", token, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ snippet: { title, description: PLAYLIST_DESCRIPTIONS[title] }, status: { privacyStatus: "public" } }),
          });
          playlistIds[title] = created.id;
        }
      }
      const memberships: Record<string, Map<string, string>> = {};
      for (const title of OFFICIAL_PLAYLISTS) {
        memberships[title] = new Map<string, string>();
        let itemPageToken = "";
        do {
          const params = new URLSearchParams({ part: "snippet", playlistId: playlistIds[title], maxResults: "50" });
          if (itemPageToken) params.set("pageToken", itemPageToken);
          const page = await youtubeJson("https://www.googleapis.com/youtube/v3/playlistItems?" + params.toString(), token);
          for (const entry of page.items || []) {
            const id = entry.snippet?.resourceId?.videoId;
            if (id && entry.id) memberships[title].set(id, entry.id);
          }
          itemPageToken = page.nextPageToken || "";
        } while (itemPageToken);
      }
      let added = 0, removed = 0, failed = 0;
      const errors: string[] = [];
      const categoryCounts: Record<string, number> = Object.fromEntries(OFFICIAL_PLAYLISTS.map(title => [title, 0]));
      for (const video of classified) {
        categoryCounts[video.category]++;
        for (const title of OFFICIAL_PLAYLISTS) {
          const itemId = memberships[title].get(video.videoId);
          if (title !== video.category && itemId) {
            try {
              await youtubeJson("https://www.googleapis.com/youtube/v3/playlistItems?id=" + encodeURIComponent(itemId), token, { method: "DELETE" });
              memberships[title].delete(video.videoId);
              removed++;
            } catch (error) { failed++; errors.push(video.title + ": " + (error instanceof Error ? error.message : "Gagal menghapus dari playlist lama.")); }
          }
        }
        if (!memberships[video.category].has(video.videoId)) {
          try {
            await youtubeJson("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", token, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ snippet: { playlistId: playlistIds[video.category], resourceId: { kind: "youtube#video", videoId: video.videoId } } }),
            });
            added++;
          } catch (error) { failed++; errors.push(video.title + ": " + (error instanceof Error ? error.message : "Gagal menambahkan ke playlist.")); }
        }
      }
      for (const project of projects || []) {
        const match = classified.find(item => item.projectId === project.id);
        if (match && project.category !== match.category) {
          await admin.from("gv_video_projects").update({ category: match.category }).eq("id", project.id).eq("user_id", user.id);
        }
      }
      const { data: publications } = await admin.from("gv_video_publications").select("id,project_id").eq("user_id", user.id);
      for (const publication of publications || []) {
        const project = (projects || []).find((item: any) => item.id === publication.project_id);
        if (project) {
          const match = classified.find(item => item.projectId === project.id);
          const category = match?.category || (OFFICIAL_PLAYLISTS.includes(project.category) ? project.category : null);
          if (category) await admin.from("gv_video_publications").update({ playlist_name: category }).eq("id", publication.id).eq("user_id", user.id);
        }
      }
      return json({ success: failed === 0, playlists: OFFICIAL_PLAYLISTS.map(title => ({ title, description: PLAYLIST_DESCRIPTIONS[title], playlist_id: playlistIds[title] })), videos_scanned: classified.length, added, removed, failed, category_counts: categoryCounts, errors: errors.slice(0, 20), note: "Hanya keanggotaan pada empat playlist resmi yang disesuaikan. Playlist lain di channel tidak dihapus." });
    }
    if (action === "process_due") {
      return json({ success: true, processed: 0, results: [], message: "Pengiriman otomatis dinonaktifkan. Jadwal tayang dijalankan langsung oleh YouTube setelah video dikirim manual." });
    }
    if (action === "prepare") {
      operationStage = "membaca data publikasi";
      const publicationId = String(body.publication_id || "");
      if (!publicationId) return json({ error: "ID publikasi wajib diisi." }, 400);
      const { data: publication, error: pubError } = await admin.from("gv_video_publications").select("*")
        .eq("id", publicationId).eq("user_id", user.id).single();
      if (pubError || !publication) return json({ error: "Data publikasi tidak ditemukan." }, 404);
      if (publication.status === "published" && publication.youtube_video_id) return json({ error: "Video ini sudah diunggah ke YouTube." }, 409);

      let project: any = null;
      let sourceUrl = "";
      let sourceAuthorization = "";
      let size = 0;
      let mime = "video/mp4";

      if (publication.source_type === "music_story" && publication.music_story_project_id) {
        operationStage = "membaca data proyek Music Story";
        const { data: story, error: storyError } = await admin.from("gv_music_story_projects")
          .select("id,title,render_status,render_output_path")
          .eq("id", publication.music_story_project_id).eq("user_id", user.id).single();
        if (storyError || !story?.render_output_path || story.render_status !== "completed") {
          return json({ error: "Hasil render Music Story tidak ditemukan atau belum selesai." }, 404);
        }
        const fileId = driveFileId(story.render_output_path);
        if (!fileId) return json({ error: "ID file Google Drive hasil render tidak valid." }, 422);
        operationStage = "memperbarui akses Google Drive";
        const driveToken = await driveAccessToken(admin, user.id);
        sourceUrl = "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media";
        sourceAuthorization = "Bearer " + driveToken;
        const metadataResponse = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?fields=size%2CmimeType", {
          headers: { Authorization: sourceAuthorization },
        });
        const driveMetadata = await metadataResponse.json().catch(() => ({}));
        if (!metadataResponse.ok || !driveMetadata.size) {
          return json({ error: "Ukuran MP4 Google Drive tidak dapat dibaca: " + (driveMetadata.error?.message || metadataResponse.statusText) }, 502);
        }
        size = Number(driveMetadata.size);
        mime = driveMetadata.mimeType || "video/mp4";
        project = { title: story.title };
      } else {
        const { data: videoProject, error: projectError } = await admin.from("gv_video_projects")
          .select("id,title,output_path,output_bucket,status").eq("id", publication.project_id).eq("user_id", user.id).single();
        if (projectError || !videoProject?.output_path) return json({ error: "File MP4 hasil render tidak ditemukan." }, 404);
        project = videoProject;
        const bucket = videoProject.output_bucket || "gv-rendered-videos";
        // Hasil render di Google Drive adalah URL Drive, bukan objek Supabase Storage.
        if (bucket === "google-drive" || String(videoProject.output_path || "").startsWith("https://drive.google.com/") || String(videoProject.output_path || "").startsWith("https://docs.google.com/")) {
          const fileId = driveFileId(String(videoProject.output_path || ""));
          if (!fileId) return json({ error: "ID file Google Drive hasil render tidak valid." }, 422);
          operationStage = "memperbarui akses Google Drive";
          const driveToken = await driveAccessToken(admin, user.id);
          sourceUrl = "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media";
          sourceAuthorization = "Bearer " + driveToken;
          const metadataResponse = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?fields=size%2CmimeType%2Ctrashed", {
            headers: { Authorization: sourceAuthorization },
          });
          const driveMetadata = await metadataResponse.json().catch(() => ({}));
          if (!metadataResponse.ok || driveMetadata.trashed || !driveMetadata.size) {
            return json({ error: "MP4 Google Drive tidak dapat dibaca: " + (driveMetadata.error?.message || (driveMetadata.trashed ? "file berada di sampah" : metadataResponse.statusText)) }, 502);
          }
          size = Number(driveMetadata.size);
          mime = driveMetadata.mimeType || "video/mp4";
          project = videoProject;
        } else {
          const { data: signed, error: signedError } = await admin.storage.from(bucket).createSignedUrl(videoProject.output_path, 60 * 60);
          if (signedError || !signed?.signedUrl) return json({ error: "Tidak dapat membaca file MP4: " + (signedError?.message || "URL gagal dibuat") }, 500);
          sourceUrl = signed.signedUrl;
          const head = await fetch(sourceUrl, { method: "HEAD" });
          if (!head.ok) return json({ error: "File MP4 tidak dapat diakses dari penyimpanan." }, 502);
          size = Number(head.headers.get("content-length") || 0);
          mime = head.headers.get("content-type") || "video/mp4";
        }
      }
      if (!size || !Number.isFinite(size)) return json({ error: "Ukuran file MP4 tidak dapat diketahui." }, 422);

      operationStage = "memperbarui akses YouTube";
      const { token, connection } = await freshAccessToken(admin, user.id);
      const metadata = {
        snippet: {
          title: String(publication.youtube_title || project.title).slice(0, 100),
          description: String(publication.description || "").slice(0, 5000),
          tags: (() => {
            const rawTags = Array.isArray(publication.tags) ? publication.tags : [];
            const safeTags: string[] = [];
            let totalTagLength = 0;
            for (const value of rawTags) {
              const tag = String(value ?? "").replace(/[,\\r\\n]+/g, " ").trim().slice(0, 30);
              if (!tag) continue;
              const nextLength = totalTagLength + tag.length + (safeTags.length ? 1 : 0);
              if (nextLength > 450 || safeTags.length >= 30) break;
              safeTags.push(tag);
              totalTagLength = nextLength;
            }
            return safeTags;
          })(),
          categoryId: "10",
        },
        status: {
          ...(publication.scheduled_at && new Date(publication.scheduled_at).getTime() > Date.now()
            ? { privacyStatus: "private", publishAt: new Date(publication.scheduled_at).toISOString() }
            : { privacyStatus: "public" }),
          containsSyntheticMedia: true,
        },
      };
      operationStage = "meminta sesi upload dari YouTube";
      const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(size),
          "X-Upload-Content-Type": mime,
          "Origin": APP_URL,
        },
        body: JSON.stringify(metadata),
        redirect: "manual",
      });
      if (!init.ok) {
        const detail = await init.text();
        const redirectLocation = init.headers.get("location");
        return json({ error: "YouTube menolak pembuatan sesi upload (HTTP " + init.status + " " + init.statusText + ")." + (redirectLocation ? " Server mengirim pengalihan " + init.status + " ke " + new URL(redirectLocation).origin + "." : "") + " Detail: " + detail.slice(0, 500) }, 502);
      }
      const uploadUrl = init.headers.get("location");
      if (!uploadUrl) {
        const responseBody = await init.text().catch(() => "");
        const responseHeaders = [...init.headers.keys()].sort().join(", ") || "(tidak ada header)";
        console.error("youtube-upload: sesi YouTube tanpa Location", { status: init.status, headers: responseHeaders, body: responseBody.slice(0, 500) });
        return json({ error: "YouTube merespons HTTP " + init.status + " tetapi tidak mengirim header Location. Header yang diterima: " + responseHeaders + ". Isi respons: " + (responseBody.slice(0, 300) || "(kosong)") }, 502);
      }

      operationStage = "memulai upload melalui Railway";
      const workerUrl = "https://youtube-upload-worker-production.up.railway.app";
      const authHeader = req.headers.get("Authorization") || "";
      const workerResponse = await fetch(workerUrl + "/upload", {
        method: "POST",
        headers: { "Authorization": authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({
          source_url: sourceUrl,
          source_authorization: sourceAuthorization || null,
          upload_url: uploadUrl,
          mime_type: mime,
          size_bytes: size,
        }),
      });
      const workerData = await workerResponse.json().catch(() => ({}));
      if (!workerResponse.ok || !workerData.job_id) {
        return json({ error: "Railway gagal memulai upload: " + (workerData.detail || workerData.error || workerResponse.statusText) }, 502);
      }
      await admin.from("gv_video_publications").update({ status: "uploading", error_message: null }).eq("id", publicationId).eq("user_id", user.id);
      return json({ job_id: workerData.job_id, channel_title: connection.channel_title, size_bytes: size });
    }
    if (action === "set_thumbnail") {
      const publicationId = String(body.publication_id || "");
      const videoId = String(body.youtube_video_id || "");
      if (!publicationId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return json({ error: "Data publikasi atau ID video YouTube tidak valid." }, 400);
      const { data: publication, error: publicationError } = await admin.from("gv_video_publications")
        .select("id,source_type,project_id,music_story_project_id,youtube_video_id")
        .eq("id", publicationId).eq("user_id", user.id).single();
      if (publicationError || !publication) return json({ error: "Data publikasi tidak ditemukan." }, 404);
      if (publication.youtube_video_id && publication.youtube_video_id !== videoId) return json({ error: "ID video YouTube tidak cocok dengan publikasi ini." }, 409);
      const isMusicStory = publication.source_type === "music_story" && publication.music_story_project_id;
      const sourceTable = isMusicStory ? "gv_music_story_projects" : "gv_video_projects";
      const sourceId = isMusicStory ? publication.music_story_project_id : publication.project_id;
      const { data: project, error: projectError } = await admin.from(sourceTable)
        .select("thumbnail_asset_id").eq("id", sourceId).eq("user_id", user.id).single();
      if (projectError || !project) return json({ error: "Proyek video tidak ditemukan." }, 404);
      if (!project.thumbnail_asset_id) return json({ success: true, status: "skipped", message: "Tidak ada thumbnail khusus pada Short ini." });
      const { data: asset, error: assetError } = await admin.from("gv_media_assets")
        .select("id,storage_path,mime_type,size_bytes").eq("id", project.thumbnail_asset_id)
        .eq("user_id", user.id).eq("asset_type", "thumbnail").single();
      if (assetError || !asset?.storage_path) return json({ error: "File thumbnail tidak ditemukan di koleksi GETARAN." }, 404);
      const mime = String(asset.mime_type || "").toLowerCase();
      if (!["image/jpeg", "image/png"].includes(mime)) {
        return json({ success: false, status: "failed", message: "Thumbnail harus JPG atau PNG agar dapat dikirim ke YouTube. Unggah ulang thumbnail dalam format JPG/PNG." });
      }
      const { token } = await freshAccessToken(admin, user.id);
      const processing = await youtubeJson("https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=" + encodeURIComponent(videoId), token);
      const processingStatus = processing.items?.[0]?.processingDetails?.processingStatus;
      if (processingStatus === "failed") return json({ success: false, status: "failed", message: "YouTube gagal memproses video sehingga thumbnail khusus tidak dapat dipasang." });
      if (processingStatus !== "succeeded") return json({ success: true, status: "pending", message: "YouTube masih memproses Short. Thumbnail akan dicoba lagi setelah pemrosesan selesai." });
      const { data: imageBlob, error: downloadError } = await admin.storage.from("gv-thumbnails").download(asset.storage_path);
      if (downloadError || !imageBlob) throw new Error("Gagal membaca thumbnail dari penyimpanan GETARAN: " + (downloadError?.message || "file tidak tersedia"));
      const imageBytes = new Uint8Array(await imageBlob.arrayBuffer());
      if (imageBytes.length < 4 || imageBytes.length > 50 * 1024 * 1024) return json({ success: false, status: "failed", message: "Ukuran thumbnail tidak valid untuk YouTube (maksimal 50 MB)." });
      const thumbnailResponse = await fetch("https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=" + encodeURIComponent(videoId), {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": mime }, body: imageBytes,
      });
      const thumbnailResult = await thumbnailResponse.json().catch(() => ({}));
      if (!thumbnailResponse.ok) {
        const detail = thumbnailResult?.error?.message || thumbnailResponse.statusText;
        return json({ success: false, status: "failed", message: "YouTube menolak thumbnail: " + detail });
      }
      return json({ success: true, status: "set", message: "Thumbnail berhasil dipasang di YouTube." });
    }
    if (action === "complete") {
      const publicationId = String(body.publication_id || "");
      const videoId = String(body.youtube_video_id || "");
      if (!publicationId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return json({ error: "ID video YouTube tidak valid." }, 400);
      const { data: publication, error } = await admin.from("gv_video_publications").select("id,playlist_name")
        .eq("id", publicationId).eq("user_id", user.id).single();
      if (error || !publication) return json({ error: "Data publikasi tidak ditemukan." }, 404);
      const { token } = await freshAccessToken(admin, user.id);
      let playlistWarning = "";
      if (publication.playlist_name) {
        const listResponse = await fetch("https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50", {
          headers: { Authorization: "Bearer " + token },
        });
        const listData = await listResponse.json();
        const playlist = (listData.items || []).find((item: any) => item.snippet?.title === publication.playlist_name);
        if (playlist?.id) {
          const addResponse = await fetch("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
            method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify({ snippet: { playlistId: playlist.id, resourceId: { kind: "youtube#video", videoId } } }),
          });
          if (!addResponse.ok) playlistWarning = "Video terunggah, tetapi gagal ditambahkan ke playlist YouTube.";
        } else playlistWarning = "Video terunggah, tetapi playlist dengan nama tersebut belum ditemukan di channel YouTube.";
      }
      const { data: completePublication } = await admin.from("gv_video_publications").select("scheduled_at")
        .eq("id", publicationId).eq("user_id", user.id).single();
      const youtubeScheduled = Boolean(completePublication?.scheduled_at && new Date(completePublication.scheduled_at).getTime() > Date.now());
      const { error: updateError } = await admin.from("gv_video_publications").update({
        status: youtubeScheduled ? "scheduled" : "published", youtube_video_id: videoId,
        error_message: playlistWarning || null, updated_at: new Date().toISOString(),
      }).eq("id", publicationId).eq("user_id", user.id);
      if (updateError) throw updateError;
      return json({ success: true, youtube_video_id: videoId, youtube_url: "https://www.youtube.com/watch?v=" + videoId, warning: playlistWarning });
    }
    if (action === "cleanup") {
      const publicationId = String(body.publication_id || "");
      const videoId = String(body.youtube_video_id || "");
      const requestedProjectId = String(body.project_id || "");
      if (!publicationId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return json({ error: "ID publikasi atau video YouTube tidak valid." }, 400);
      }
      const { data: publication, error: publicationError } = await admin.from("gv_video_publications")
        .select("id,source_type,music_story_project_id,status,youtube_video_id")
        .eq("id", publicationId).eq("user_id", user.id).maybeSingle();
      if (publicationError) throw publicationError;
      if (!publication || publication.source_type !== "music_story"
        || !["published", "scheduled"].includes(publication.status)
        || publication.youtube_video_id !== videoId) {
        return json({ error: "Upload belum terverifikasi sukses. File produksi tetap disimpan." }, 409);
      }
      const { token: youtubeToken, connection: youtubeConnection } = await freshAccessToken(admin, user.id);
      const verifiedVideo = await youtubeJson(
        "https://www.googleapis.com/youtube/v3/videos?part=snippet%2Cstatus&id=" + encodeURIComponent(videoId),
        youtubeToken
      );
      const ownedVideo = (verifiedVideo.items || []).some((item: any) =>
        item.id === videoId && item.snippet?.channelId === youtubeConnection.channel_id
      );
      if (!ownedVideo) {
        return json({ error: "YouTube belum mengonfirmasi video ini pada channel Getaran Virtual. File produksi tetap disimpan." }, 409);
      }
      const projectId = publication.music_story_project_id || requestedProjectId;
      if (!projectId || (publication.music_story_project_id && requestedProjectId
        && publication.music_story_project_id !== requestedProjectId)) {
        return json({ error: "ID proyek tidak cocok dengan publikasi." }, 409);
      }
      const { data: project, error: projectError } = await admin.from("gv_music_story_projects")
        .select("id,user_id,audio_storage_path,render_status,render_output_bucket,render_output_path,storyboard_data,thumbnail_asset_id")
        .eq("id", projectId).eq("user_id", user.id).maybeSingle();
      if (projectError) throw projectError;
      if (!project) {
        const { error: publicationDeleteError } = await admin.from("gv_video_publications")
          .delete().eq("id", publicationId).eq("user_id", user.id);
        if (publicationDeleteError) throw publicationDeleteError;
        return json({ success: true, already_cleaned: true, deleted_files: 0, message: "Data proyek sebelumnya sudah dibersihkan." });
      }
      if (project.render_status !== "completed" || !project.render_output_path) {
        return json({ error: "Proyek belum selesai dirender. File produksi tidak dihapus." }, 409);
      }

      const { data: otherStories, error: otherStoriesError } = await admin.from("gv_music_story_projects")
        .select("id,audio_storage_path,render_output_path,storyboard_data,thumbnail_asset_id")
        .eq("user_id", user.id).neq("id", projectId);
      if (otherStoriesError) throw otherStoriesError;
      const { data: otherVideoProjects, error: otherVideoProjectsError } = await admin.from("gv_video_projects")
        .select("output_path,project_settings,thumbnail_asset_id")
        .eq("user_id", user.id);
      if (otherVideoProjectsError) throw otherVideoProjectsError;

      const referencedDriveIds = new Set<string>();
      for (const other of otherStories || []) {
        collectDriveIds(other.audio_storage_path, referencedDriveIds);
        collectDriveIds(other.render_output_path, referencedDriveIds);
        collectDriveIds(other.storyboard_data, referencedDriveIds);
      }
      for (const other of otherVideoProjects || []) {
        collectDriveIds(other.output_path, referencedDriveIds);
        collectDriveIds(other.project_settings, referencedDriveIds);
      }

      const projectDriveIds = collectDriveIds([
        project.audio_storage_path,
        project.render_output_path,
        project.storyboard_data,
      ]);
      const driveIdsToDelete = [...projectDriveIds].filter(id => !referencedDriveIds.has(id));
      let deletedDriveFiles = 0;
      if (driveIdsToDelete.length) {
        const accessToken = await driveAccessToken(admin, user.id);
        for (const fileId of driveIdsToDelete) {
          const response = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId), {
            method: "DELETE",
            headers: { Authorization: "Bearer " + accessToken },
          });
          if (!response.ok && response.status !== 404) {
            const detail = await response.text();
            throw new Error("Gagal menghapus file Google Drive " + fileId + ": " + detail.slice(0, 250));
          }
          if (response.status !== 404) deletedDriveFiles++;
        }
      }

      let thumbnailAsset: any = null;
      let deletedThumbnail = false;
      const thumbnailId = project.thumbnail_asset_id;
      const thumbnailShared = Boolean(thumbnailId && (
        (otherStories || []).some((other: any) => other.thumbnail_asset_id === thumbnailId)
        || (otherVideoProjects || []).some((other: any) => other.thumbnail_asset_id === thumbnailId)
      ));
      if (thumbnailId && !thumbnailShared) {
        const { data: asset, error: assetError } = await admin.from("gv_media_assets")
          .select("id,storage_path").eq("id", thumbnailId).eq("user_id", user.id)
          .eq("asset_type", "thumbnail").maybeSingle();
        if (assetError) throw assetError;
        thumbnailAsset = asset;
        if (asset?.storage_path) {
          const { error: storageError } = await admin.storage.from("gv-thumbnails").remove([asset.storage_path]);
          if (storageError) throw new Error("File thumbnail gagal dihapus: " + storageError.message);
          deletedThumbnail = true;
        }
      }

      const { error: detachError } = await admin.from("gv_video_publications")
        .update({ music_story_project_id: null, updated_at: new Date().toISOString() })
        .eq("id", publicationId).eq("user_id", user.id);
      if (detachError) throw detachError;

      const { error: deleteProjectError } = await admin.from("gv_music_story_projects")
        .delete().eq("id", projectId).eq("user_id", user.id);
      if (deleteProjectError) throw deleteProjectError;

      if (thumbnailAsset?.id) {
        const { error: assetDeleteError } = await admin.from("gv_media_assets")
          .delete().eq("id", thumbnailAsset.id).eq("user_id", user.id).eq("asset_type", "thumbnail");
        if (assetDeleteError) throw assetDeleteError;
      }
      const { error: publicationDeleteError } = await admin.from("gv_video_publications")
        .delete().eq("id", publicationId).eq("user_id", user.id);
      if (publicationDeleteError) throw publicationDeleteError;

      return json({
        success: true,
        deleted_drive_files: deletedDriveFiles,
        deleted_thumbnail: deletedThumbnail,
        skipped_shared_drive_files: projectDriveIds.size - driveIdsToDelete.length,
        skipped_shared_thumbnail: thumbnailShared,
        deleted_project: true,
        deleted_publication: true,
      });
    }
    if (action === "failed") {
      const publicationId = String(body.publication_id || "");
      const reason = String(body.error_message || "Upload tidak selesai.").slice(0, 500);
      await admin.from("gv_video_publications").update({ status: "failed", error_message: reason, updated_at: new Date().toISOString() })
        .eq("id", publicationId).eq("user_id", user.id);
      return json({ success: true });
    }
    return json({ error: "Aksi tidak dikenal." }, 400);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Terjadi kesalahan server.";
    console.error("youtube-upload:", operationStage, detail);
    return json({ error: "Gagal saat " + operationStage + ": " + detail }, 500);
  }
});