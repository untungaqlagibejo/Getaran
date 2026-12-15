# Cafe Session CPU Pipeline (separate / experimental)

This folder is isolated from the legacy Cafe Session renderer and its five-Flow-clip
job schema. It does not write to Supabase or dispatch legacy render jobs.

## 1. Audio analysis

```bash
python cafe-session-worker/cpu_pipeline/analyze_audio.py --audio song.mp3 --title "Judul Lagu" --output timeline.json
```

Produces duration, an estimated BPM, beat timestamps, and coarse energy sections.
The BPM confidence is heuristic. It is not a beat-tracking guarantee.

## 2. CPU-only fixed-stage draft

```bash
python render_stage.py \
  --audio song.mp3 \
  --person-1 gitaris.png \
  --person-2 keyboardis.png \
  --title "Judul Lagu" \
  --output hasil/cafe-session-draft.mp4
```

Requirements: Python 3.10+ and FFmpeg/ffprobe on PATH. Python packages: none
(the scripts use the standard library only).

The draft is 1920x1080 at 30 fps. Both supplied still images remain on the same
stage and visible throughout the song. The audio is included. A narrow light strip at the front edge of the stage flashes briefly on detected beat timestamps; both character images remain fixed in place. It also writes a
.timeline.json beat/energy analysis and a .render.json capability record.

## Honest limitations

This CPU renderer does NOT animate people, move mouths, detect vocal/instrumental
parts, transcribe lyrics, or select scenes from lyric meaning. Beat detection is
heuristic, so light flashes may not land perfectly on every musical beat. It is
a stable composition proof-of-concept only. Still photos stay still. For actual generated
body motion and lip-sync, a suitable free GPU runtime or an openly available
pre-rendered animation workflow is still required.

No paid service, Flow credits, GPU, KYC, OpenAI API key, or Whisper dependency is
used. Do not send these outputs to the legacy five-Flow-clip worker.
