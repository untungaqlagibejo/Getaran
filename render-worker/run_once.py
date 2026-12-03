"""Run exactly one queued GETARAN VIRTUAL render job on a CI runner."""
import traceback

from worker import claim_job, fail_job, process_job


def main():
    print("[GETARAN VIRTUAL] GitHub Actions render runner started.", flush=True)
    job = claim_job()
    if not job:
        print("[GETARAN VIRTUAL] No queued job found; exiting.", flush=True)
        return

    print(f"[START] job={job['job_id']} project={job['project_id']}", flush=True)
    try:
        process_job(job)
    except Exception as error:
        traceback.print_exc()
        fail_job(job, error)
        raise


if __name__ == "__main__":
    main()
