# GV Music Story — CPU Audio Analyzer

## Audio analysis
The analyzer estimates audio duration, BPM, beat candidates, RMS/energy frames, and coarse energy sections using FFmpeg and lightweight CPU processing.

Lyrics are supplied by the creator through copy-paste in the GV Music Story editor. The analyzer retains lyric lines but does not automatically align them to timestamps. Beat positions and energy changes are estimates and should be reviewed.

## Current workflow
1. Upload the original audio in GV Music Story.
2. Copy and paste the complete lyrics into the lyrics field.
3. Save the project and run **Analisis Audio**.
4. Generate and review the story concept.
5. Generate and review the storyboard before approving it.
6. Prepare Flow prompts from the approved storyboard.

No AudioShake, Whisper, OpenAI API, paid transcription API, or GPU is required. No automatic lyric-transcription workflow is part of this project.

## Accuracy boundaries
This analyzer does not separate stems or identify instrument names. It does not reliably identify song sections, emotion, or exact lyric timing. These details must be reviewed and edited in the storyboard. Estimated BPM and beat markers are guides, not sample-accurate beat tracking.
