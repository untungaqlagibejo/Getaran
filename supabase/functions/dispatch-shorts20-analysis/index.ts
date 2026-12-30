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
    if (!githubToken) return json({ error: "GITHUB_ACTIONS_TOKEN belum tersedia pada Supabase Function Secrets." }, 500);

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
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) return json({ error: "ID proyek tidak valid." }, 400);

    const { data: project, error: projectError } = await client
      .from("gv_video_projects")
      .select("id,user_id,aspect_ratio,status,project_settings")
      .eq("id", projectId).eq("user_id", user.id).maybeSingle();
    if (projectError) return json({ error: projectError.message }, 500);
    if (!project) return json({ error: "Proyek tidak ditemukan atau bukan milik akun ini." }, 404);

    const analysisData = project.project_settings && typeof project.project_settings === "object" ? project.project_settings : {};
    const duration = Number(analysisData.source_duration_seconds || 0);
    if (analysisData.project_type !== "shorts20_source" || project.aspect_ratio !== "9:16") {
      return json({ error: "Proyek ini bukan proyek sumber Shorts 20." }, 409);
    }
    const source = analysisData.short_video_source && typeof analysisData.short_video_source === "object"
      ? analysisData.short_video_source : {};
    const storagePath = String(source.storage_path || "");
    if (!Number.isFinite(duration) || duration < 200 || duration > 3600) {
      return json({ error: "Video sumber harus berdurasi 200 detik sampai 60 menit." }, 409);
    }
    if (!/^drive:[A-Za-z0-9_-]+$/.test(storagePath)) {
      return json({ error: "Video sumber belum tersimpan di Google Drive." }, 409);
    }
    const status = analysisData.short_video_analysis?.status;
    if (status === "queued" || status === "processing") return json({ error: "Analisis video sedang berjalan." }, 409);

    const queuedData = {
      ...analysisData,
      short_video_analysis: {
        status: "queued", engine: "local-whisper-medium+ffmpeg-blip-v2", queued_at: new Date().toISOString(),
      },
      shorts20: { status: "analysis_queued", packages: [] },
    };
    const { error: queueError } = await client.from("gv_video_projects")
      .update({ project_settings: queuedData, updated_at: new Date().toISOString() })
      .eq("id", project.id).eq("user_id", user.id);
    if (queueError) return json({ error: "Gagal menyiapkan analisis: " + queueError.message }, 500);

    const dispatch = await fetch("https://api.github.com/repos/untungaqlagibejo/Getaran/actions/workflows/shorts20-video-analysis.yml/dispatches", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + githubToken, Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json",
        "User-Agent": "Getaran-Virtual-Shorts20-Analysis",
      },
      body: JSON.stringify({ ref: "main", inputs: { music_story_project_id: project.id } }),
    });
    if (dispatch.status !== 204) {
      const detail = await dispatch.text();
      const failedData = {
        ...queuedData,
        short_video_analysis: { status: "failed", error: "GitHub gagal memulai analisis: " + detail.slice(0, 600) },
      };
      await client.from("gv_video_projects").update({ project_settings: failedData })
        .eq("id", project.id).eq("user_id", user.id);
      return json({ error: "GitHub gagal memulai analisis: " + detail.slice(0, 500) }, 502);
    }
    return json({ success: true, message: "Analisis audio-visual masuk antrean GitHub Actions.", project_id: project.id });
  } catch (error) {
    console.error("dispatch-shorts20-analysis:", error);
    return json({ error: error instanceof Error ? error.message : "Gagal mengirim analisis video." }, 500);
  }
});
