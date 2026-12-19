# GV Music Story — Music Analyzer

CPU-only first milestone for the Story Music Video workflow.

## Requirements
- Python 3.10+
- FFmpeg available on PATH

No GPU, OpenAI API key, transcription service, or paid video-generation credits are used.

## Run
```bash
python analyze_audio.py --audio song.mp3 --lyrics-file lyrics.txt --title "Judul Lagu" --output timeline.json
python -m unittest -v
```

## Output
The JSON contains duration, estimated BPM, approximate beat candidates, RMS/energy frames, coarse energy sections, and lyric lines.

## Important accuracy boundaries
This first milestone does **not** claim automatic lyric alignment, instrument recognition, stem separation, emotion detection, or reliable verse/chorus classification. Lyrics are stored as untimed lines until a later alignment/editor stage. Beat positions and energy changes are estimates and must be reviewed before storyboard generation.

The schema reserves fields for reviewed song sections, instrument events, and emotion events so later stages can extend the timeline without breaking its structure.
