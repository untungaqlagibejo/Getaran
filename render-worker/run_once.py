"""Run exactly one queued GETARAN VIRTUAL render job on a CI runner."""

# Shorts batches are handled by the same parent-project render queue.
import signal
import traceback

from worker import claim_job, fail_job, process_job, set_shutdown_mode, stop_active_ffmpeg


_active_job = None


def handle_shutdown(signum, _frame):
    """Best-effort database cleanup when GitHub stops the runner."""
    if _active_job:
        reason = f"Render dihentikan oleh runner GitHub (signal {signum}). Silakan ulangi proses dari Studio Video."
        print(f"[SHUTDOWN] {reason}", flush=True)
        set_shutdown_mode()
        try:
            stop_active_ffmpeg()
        except Exception:
            traceback.print_exc()
        try:
            fail_job(_active_job, reason)
        except Exception:
            traceback.print_exc()
    raise SystemExit(128 + signum)


def main():
    global _active_job
    signal.signal(signal.SIGTERM, handle_shutdown)
    signal.signal(signal.SIGINT, handle_shutdown)

    print("[GETARAN VIRTUAL] GitHub Actions render runner started.", flush=True)
    job = claim_job()
    if not job:
        print("[GETARAN VIRTUAL] No queued job found; exiting.", flush=True)
        return

    _active_job = job
    print(f"[START] job={job['job_id']} project={job['project_id']}", flush=True)
    try:
        process_job(job)
    except SystemExit:
        raise
    except Exception as error:
        traceback.print_exc()
        fail_job(job, error)
        raise
    finally:
        _active_job = None


if __name__ == "__main__":
    main()
