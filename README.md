# Getaran Virtual

Workspace produksi dan pengelolaan video.

## Teknologi
- React
- Vite
- JavaScript

## Menjalankan secara lokal
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Catatan proyek
- Proyek ini terpisah dari KUBANGKATA.
- Tidak menggunakan fitur AI.
- Mendukung rencana format video 9:16 dan 16:9.
- Thumbnail diunggah secara manual.
- Jadwal publikasi dipilih kemudian oleh pengguna.


## FFmpeg MP4 render pipeline

The render pipeline is isolated to this Getaran Virtual repository and Supabase project.

- The browser saves a project and creates a row in `gv_render_jobs`.
- The deployed Supabase Edge Function `dispatch-render` validates the authenticated admin and dispatches the GitHub Actions workflow.
- `.github/workflows/render.yml` runs FFmpeg on an on-demand GitHub-hosted runner.
- `render-worker/worker.py` downloads the selected private music/background assets, uses the music track duration, loops the background with crossfades, applies the typewriter quote and exports H.264/AAC MP4.
- The output is saved privately in `gv-rendered-videos`; the dashboard polls the render job and presents the MP4 download.

### One-time server secrets still required

In **Getaran Virtual → Supabase → Edge Functions → Secrets**, set:
- `GITHUB_ACTIONS_TOKEN`: a fine-grained GitHub token scoped only to `untungaqlagibejo/Getaran`, with Actions read/write permission.

In **GitHub → untungaqlagibejo/Getaran → Settings → Secrets and variables → Actions**, set:
- `SUPABASE_URL`: `https://vqxepwpdfcunfdvrmtka.supabase.co`
- `SUPABASE_SECRET_KEY`: the server-side Supabase secret key for the Getaran Virtual project (never use the publishable key).

Do not put any of these server secrets in `VITE_*` variables or frontend source files.

The app remains single-admin. Thumbnail artwork is uploaded manually by the user; this project does not use AI generation.


## YouTube OAuth and direct publishing

The Supabase project includes two Edge Functions:
- `youtube-oauth`: starts Google OAuth, validates the callback state, stores the channel connection, reports connection status, and disconnects the channel.
- `youtube-upload`: creates a YouTube resumable upload session, refreshes access tokens server-side, and records the resulting YouTube video ID. The browser transfers the MP4 directly to the temporary Google upload session URL; Google access and refresh tokens never enter frontend code.

The refresh token is encrypted with AES-GCM and stored in service-role-only tables with RLS enabled and no client policies.

### Google Cloud setup (one-time)

1. Open Google Cloud Console and select/create a project.
2. Enable **YouTube Data API v3**.
3. Configure the OAuth consent screen. Add the Google account that owns the GETARAN VIRTUAL channel as a test user if the app remains in Testing.
4. Create an OAuth Client ID with application type **Web application**.
5. Add this Authorized JavaScript origin:
   - `https://getaran.pages.dev`
6. Add this Authorized redirect URI exactly:
   - `https://vqxepwpdfcunfdvrmtka.supabase.co/functions/v1/youtube-oauth`
7. Copy the OAuth Client ID and Client Secret.

### Supabase Edge Function Secrets

In **Supabase → Project Virtual → Edge Functions → Secrets**, add:

- `YOUTUBE_CLIENT_ID`: OAuth Client ID from Google Cloud.
- `YOUTUBE_CLIENT_SECRET`: OAuth Client Secret from Google Cloud.
- `YOUTUBE_TOKEN_ENCRYPTION_KEY`: output of `openssl rand -base64 32` (exactly 32 random bytes encoded as Base64).

Do not put these values in Cloudflare Pages variables, `VITE_*` variables, GitHub, or frontend source code.

After the secrets are saved and the latest Cloudflare Pages deployment is live, open Publikasi → Hubungkan akun Google / YouTube and authorize the channel owner account. Publishing uploads the selected MP4 with the saved title, description, and tags, sets visibility to **public**, and attempts to add it to a YouTube playlist whose title exactly matches the selected GETARAN playlist. If no matching YouTube playlist exists, the video still uploads and the UI reports the playlist warning.

Google may restrict uploads from an OAuth project that has not completed its YouTube API audit; in that case the API can reject public uploads or keep them private until the project is verified.
