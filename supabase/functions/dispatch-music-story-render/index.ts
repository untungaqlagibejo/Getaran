import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://getaran.pages.dev",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

Deno.serve(async (req: Request) => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const githubToken = Deno.env.get("GITHUB_ACTIONS_TOKEN");
    if (!supabaseUrl || !anonKey) return json({ error: "Konfigurasi Supabase belum lengkap." }, 500);
    const authorization = req.headers.get("Authorization") || "";

    if (!authorization.startsWith("Bearer ")) return json({ error: "Silakan login terlebih dahulu." }, 401);
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await client.auth.getUser();
    const user = authData?.user;
    if (authError || !user) return json({ error: "Sesi login tidak valid." }, 401);

    const body = await req.json().catch(() => ({}));
    const projectId = String(body?.project_id || "");
    const testMode = body?.test_mode === true;
    if (testMode && !githubToken) return json({ error: "GITHUB_ACTIONS_TOKEN belum tersedia pada Supabase Function Secrets." }, 500);
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) return json({ error: "ID proyek tidak valid." }, 400);

    const { data: project, error: projectError } = await client
      .from("gv_music_story_projects")
      .select("id,user_id,title,status,audio_storage_path,duration_seconds,storyboard_data,render_status,analysis_data")
      .eq("id", projectId).eq("user_id", user.id).maybeSingle();
    if (projectError) return json({ error: projectError.message }, 500);
    if (!project) return json({ error: "Proyek tidak ditemukan atau bukan milik akun ini." }, 404);
    if (!testMode && project.status !== "approved") return json({ error: "Semua video adegan harus diunggah sebelum render." }, 409);
    if (project.render_status === "processing" || project.render_status === "queued") {
      return json({ error: "Render proyek ini sedang berjalan." }, 409);
    }

    const duration = Number(project.duration_seconds || 0);
    const scenes = Array.isArray(project.storyboard_data) ? project.storyboard_data : [];
    const expectedCount = Math.ceil(duration / 10);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 3600 || scenes.length !== expectedCount) {
      return json({ error: "Durasi atau jumlah adegan proyek tidak valid." }, 409);
    }
    const prefix = user.id + "/" + project.id + "/";
    const isDriveFile = (value: string) => /^drive:[A-Za-z0-9_-]+$/.test(value);
    const isOwnedLegacyPath = (value: string) => value.startsWith(prefix);
    if (!project.audio_storage_path || (!isDriveFile(project.audio_storage_path) && !isOwnedLegacyPath(project.audio_storage_path))) {
      return json({ error: "Lokasi file musik proyek tidak valid." }, 409);
    }
    let cursor = 0;
    const uploadedScenes = [];
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const seconds = Number(scene?.seconds || 0);
      const start = Number(scene?.start_seconds || 0);
      const path = String(scene?.clip_storage_path || "");
      const expectedSeconds = Math.min(10, duration - cursor);
      if (seconds <= 0 || seconds > 10.001 || Math.abs(start - cursor) > 0.15 ||
          Math.abs(seconds - expectedSeconds) > 0.15) {
        return json({ error: "Data durasi atau urutan adegan ke-" + (i + 1) + " tidak valid." }, 409);
      }
      if (path) {
        if (!isDriveFile(path) && !isOwnedLegacyPath(path)) return json({ error: "Lokasi video adegan ke-" + (i + 1) + " tidak valid." }, 409);
        uploadedScenes.push(scene);
      } else if (!testMode) {
        return json({ error: "Video adegan ke-" + (i + 1) + " belum diunggah." }, 409);
      }
      cursor += seconds;
    }
    if (Math.abs(cursor - duration) > 0.2) return json({ error: "Total durasi adegan tidak sama dengan musik." }, 409);
    if (testMode && uploadedScenes.length === 0) return json({ error: "Belum ada klip Flow yang bisa diuji." }, 409);

    const { error: queueError } = await client.from("gv_music_story_projects")
      .update({ render_status: "queued", render_progress: 0, render_error: testMode ? null : "railway:final", render_started_at: null,
        render_completed_at: null, render_output_bucket: null, render_output_path: null, updated_at: new Date().toISOString() })
      .eq("id", project.id).eq("user_id", user.id);
    if (queueError) return json({ error: "Gagal menyiapkan antrean render: " + queueError.message }, 500);
    if (!testMode) return json({ success: true, message: "Render seluruh adegan berhasil masuk antrean Railway.", project_id: project.id, test_mode: false });

    const dispatch = await fetch("https://api.github.com/repos/untungaqlagibejo/Getaran/actions/workflows/render.yml/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + githubToken, Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", "User-Agent": "Getaran-Virtual-Music-Story" },
      body: JSON.stringify({ ref: "main", inputs: { confirm_render: false, music_story_project_id: project.id, render_mode: testMode ? "test" : "final" } }),
    });
    if (dispatch.status !== 204) {
      const detail = await dispatch.text();
      await client.from("gv_music_story_projects").update({
        render_status: "failed", render_error: "GitHub gagal memulai render: " + detail.slice(0, 700),
      }).eq("id", project.id).eq("user_id", user.id);
      return json({ error: "GitHub gagal memulai proses render: " + detail.slice(0, 500) }, 502);
    }
    return json({ success: true, message: testMode ? "Render tes klip yang tersedia berhasil masuk antrean." : "Render seluruh adegan berhasil masuk antrean.", project_id: project.id, test_mode: testMode });
  } catch (error) {
    console.error("dispatch-music-story-render:", error);
    return json({ error: error instanceof Error ? error.message : "Gagal mengirim render." }, 500);
  }
});
