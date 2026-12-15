# Cafe Session CPU Pipeline (separate / experimental)

This folder is a new, isolated CPU-only foundation for Cafe Session. It does not
modify or replace the existing renderer, the five-Flow-clip job schema, the
LatentSync worker, or any Supabase table/function.

## What works without a GPU

- Reads an MP3/WAV using FFmpeg.
- Measures coarse audio energy.
- Estimates tempo (60–180 BPM) using autocorrelation.
- Produces beat timestamps and coarse low/medium/high energy sections.
- Writes a JSON timeline for a future renderer.

## What this does NOT do yet

- It does not transcribe lyrics from the MP3.
- It does not identify vocal vs instrumental passages.
- It does not animate the two character reference images.
- It does not create lip-sync or a finished music video.

Those features need separate components. In particular, two still images cannot
be turned into convincing full-body performance animation by this CPU analyzer.
No paid service, Flow credit, GPU, KYC, or API key is used by this script.

## Run

Requirements: Python 3.10+ and FFmpeg available on PATH. Python dependencies:
none (standard library only).

```bash
python cafe-session-worker/cpu_pipeline/analyze_audio.py \
  --audio "/path/to/song.mp3" \
  --title "Judul Lagu" \
  --output "/path/to/output/timeline.json"
```

The JSON contains duration, estimated BPM, beat timestamps, and coarse energy
sections. The tempo confidence is heuristic and should be treated as an estimate,
not a verified beat grid.

## Safety boundary

Do not feed jobs from this pipeline into the legacy worker. The legacy worker
expects exactly five Flow MP4 clips. This folder intentionally has no Supabase
job insertion or dispatch code until a separate job schema and renderer are
implemented and tested.
