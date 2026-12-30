import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function fromB64(value: string) {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}

async function decrypt(ciphertext: string, iv: string) {
  const raw = Deno.env.get("GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY");
  if (!raw) throw new Error("Kunci enkripsi Google Drive belum tersedia.");
  const keyBytes = fromB64(raw);
  if (keyBytes.length !== 32) throw new Error("Kunci enkripsi Google Drive tidak valid.");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) }, key, fromB64(ciphertext));
  return new TextDecoder().decode(plain);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const secret = Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!url || !secret) return json({ error: "Konfigurasi Supabase worker belum lengkap." }, 500);
    if (req.headers.get("Authorization") !== "Bearer " + secret) {
      return json({ error: "Akses worker tidak diizinkan." }, 401);
    }
    const body = await req.json().catch(() => ({}));
    const projectId = String(body.project_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) return json({ error: "ID proyek tidak valid." }, 400);

    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: project, error: projectError } = await admin.from("gv_video_projects")
      .select("id,user_id,project_settings").eq("id", projectId).maybeSingle();
    if (projectError || !project) return json({ error: "Proyek Shorts 20 tidak ditemukan." }, 404);

    const settings = project.project_settings && typeof project.project_settings === "object" ? project.project_settings : {};
    const sourcePath = String(settings.short_video_source?.storage_path || "");
    if (settings.project_type !== "shorts20_source" || settings.short_video_analysis?.status !== "processing" || !/^drive:[A-Za-z0-9_-]+$/.test(sourcePath)) {
      return json({ error: "Status analisis belum mengizinkan akses Google Drive." }, 409);
    }

    const { data: connection, error: connectionError } = await admin.from("gv_google_drive_connections")
      .select("encrypted_refresh_token,token_iv,google_email").eq("user_id", project.user_id).maybeSingle();
    if (connectionError || !connection) return json({ error: "Google Drive belum dihubungkan pada akun ini." }, 409);

    const refreshToken = await decrypt(connection.encrypted_refresh_token, connection.token_iv);
    const clientId = Deno.env.get("GOOGLE_CLIENT_ID") || "";
    const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET") || "";
    if (!clientId || !clientSecret) return json({ error: "Google OAuth Client belum lengkap di Supabase Secrets." }, 500);

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret,
        refresh_token: refreshToken, grant_type: "refresh_token"
      })
    });
    const token = await response.json();
    if (!response.ok || !token.access_token) {
      return json({ error: token.error_description || token.error || "Gagal memperbarui token Google Drive." }, 502);
    }
    return json({ access_token: token.access_token, expires_in: token.expires_in || 3600,
      google_email: connection.google_email || "" });
  } catch (error) {
    console.error("shorts20-drive-worker-token:", error);
    return json({ error: error instanceof Error ? error.message : "Kesalahan server." }, 500);
  }
});
