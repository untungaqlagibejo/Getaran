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
            "select": "id,render_error",
            "render_status": "eq.queued",
            "render_error": "in.(railway:final,railway:test)",
            "order": "updated_at.asc",
            "limit": "1",
        },
        timeout=30,
    )
    if not response.ok:
        raise RuntimeError(f"Supabase queue read failed ({response.status_code}): {response.text[:500]}")
    rows = response.json()
    return rows[0] if rows else None


def mark_render_failed(project_id, error):
    response = HTTP.patch(
        f"{SUPABASE_URL}/rest/v1/gv_music_story_projects",
        headers={**HEADERS, "Content-Type": "application/json", "Prefer": "return=minimal"},
        params={"id": f"eq.{project_id}", "render_status": "eq.processing"},
        json={"render_status": "failed", "render_error": str(error)[:4000],
              "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())},
        timeout=30,
    )
    if not response.ok:
        raise RuntimeError(f"Could not mark render {project_id} failed ({response.status_code}): {response.text[:500]}")


def process(job):
    project_id = job["id"]
    test_mode = job.get("render_error") == "railway:test"
    env = os.environ.copy()
    env["MUSIC_STORY_PROJECT_ID"] = project_id
    env["MUSIC_STORY_TEST_MODE"] = "true" if test_mode else "false"
    mode = "test" if test_mode else "final"
    started = time.monotonic()
    print(f"{{\"event\":\"render_subprocess_starting\",\"project_id\":\"{project_id}\",\"mode\":\"{mode}\"}}", flush=True)
    try:
        result = subprocess.run([sys.executable, str(RENDER_SCRIPT)], cwd=str(RENDER_SCRIPT.parent), env=env)
        elapsed = round(time.monotonic() - started, 1)
        print(f"{{\"event\":\"render_subprocess_exited\",\"project_id\":\"{project_id}\",\"return_code\":{result.returncode},\"elapsed_seconds\":{elapsed}}}", flush=True)
        if result.returncode != 0:
            if result.returncode < 0:
                signal_number = -result.returncode
                detail = (f"Render process dihentikan oleh signal {signal_number} "
                          f"(exit code {result.returncode}). Jika signal 9/SIGKILL, "
                          "kemungkinan proses terkena batas memori Railway; perlu konfirmasi metrik.")
            else:
                detail = f"Render process keluar dengan kode {result.returncode}."
            mark_render_failed(project_id, detail)
            print(f"{{\"event\":\"render_failure_recorded\",\"project_id\":\"{project_id}\",\"detail\":\"{detail}\"}}", flush=True)
    except Exception as error:
        print(f"{{\"event\":\"render_subprocess_exception\",\"project_id\":\"{project_id}\",\"error_type\":\"{type(error).__name__}\",\"error\":\"{str(error)[:1000]}\"}}", flush=True)
        raise


def main():
    print(f"Getaran Virtual Railway render worker online; polling every {POLL_SECONDS}s", flush=True)
    while True:
        try:
            job = next_job()
            if job:
                process(job)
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
