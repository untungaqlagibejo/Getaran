"""Long-running Railway worker for queued Getaran Virtual music-story renders."""
import os
import subprocess
import sys
import time
from pathlib import Path

import requests

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
if not SERVICE_KEY:
    raise RuntimeError("SUPABASE_SECRET_KEY is required.")
POLL_SECONDS = max(3, int(os.getenv("MUSIC_STORY_POLL_SECONDS", "10")))
HEADERS = {"apikey": SERVICE_KEY}
if not SERVICE_KEY.startswith("sb_secret_"):
    HEADERS["Authorization"] = f"Bearer {SERVICE_KEY}"
HTTP = requests.Session()
RENDER_SCRIPT = Path(__file__).with_name("music_story_render.py")


def next_job():
    response = HTTP.get(
        f"{SUPABASE_URL}/rest/v1/gv_music_story_projects",
        headers=HEADERS,
        params={
            "select": "id",
            "render_status": "eq.queued",
            "render_error": "eq.railway:final",
            "order": "updated_at.asc",
            "limit": "1",
        },
        timeout=30,
    )
    if not response.ok:
        raise RuntimeError(f"Supabase queue read failed ({response.status_code}): {response.text[:500]}")
    rows = response.json()
    return rows[0]["id"] if rows else None


def process(project_id):
    env = os.environ.copy()
    env["MUSIC_STORY_PROJECT_ID"] = project_id
    env["MUSIC_STORY_TEST_MODE"] = "false"
    print(f"Starting final render for project {project_id}", flush=True)
    result = subprocess.run([sys.executable, str(RENDER_SCRIPT)], cwd=str(RENDER_SCRIPT.parent), env=env)
    if result.returncode:
        print(f"Render process exited with code {result.returncode} for {project_id}", flush=True)
    else:
        print(f"Render process completed for {project_id}", flush=True)


def main():
    print(f"Getaran Virtual Railway render worker online; polling every {POLL_SECONDS}s", flush=True)
    while True:
        try:
            project_id = next_job()
            if project_id:
                process(project_id)
            else:
                time.sleep(POLL_SECONDS)
        except KeyboardInterrupt:
            print("Worker stopping.", flush=True)
            return
        except Exception as error:
            print(f"Worker loop error: {error}", flush=True)
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
