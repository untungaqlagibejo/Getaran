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
