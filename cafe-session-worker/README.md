# Cafe Session Render Worker

Dedicated FFmpeg worker for Cafe Session, independent of `render-worker/`. It uses its own queue and storage buckets. Required environment: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `CAFE_RENDER_JOB_ID`.
