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
python cafe-session-worker/cpu_pipeline/render_stage.py \
  --audio song.mp3 \
  --person-1 gitaris.png \
  --person-2 keyboardis.png \
  --title "Judul Lagu" \
  --output hasil/cafe-session-draft.mp4
```

Requirements: Python 3.10+ and FFmpeg/ffprobe on PATH. Python packages: none
(the scripts use the standard library only).

The renderer expects two reference images with the SAME cafe stage, camera framing,
and background. It joins the left half of person 1's image with the right half of
person 2's image to create one continuous 1920x1080 stage frame. Both people and
their instruments stay in fixed positions for the whole song. Default output is
30 fps; use `--fps 1` for a lightweight full-duration visual proof on constrained
CPU machines. A narrow strip at the bottom of the stage flashes briefly on detected
beat timestamps. It also writes a .timeline.json beat/energy analysis and a
.render.json capability record.

## Honest limitations

This CPU renderer does NOT animate people, move mouths, detect vocal/instrumental
parts, transcribe lyrics, or select scenes from lyric meaning. Beat detection is
heuristic, so light flashes may not land perfectly on every musical beat. Still
photos stay still. The two source images must depict a matching stage; the renderer
does not generate or reconcile different backgrounds.

No paid service, Flow credits, GPU, KYC, OpenAI API key, or Whisper dependency is
used. Do not send these outputs to the legacy five-Flow-clip worker.
