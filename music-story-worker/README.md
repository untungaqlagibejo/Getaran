# GV Music Story — CPU Music Analyzer & Indonesian ASR experiment

## Audio analysis
The first milestone analyzes duration, estimated BPM, approximate beat candidates, RMS/energy frames, coarse energy sections, and lyric lines.

## Optional lyric transcription experiment (GitHub Actions)
This experiment uses the open-source `Wikidepia/wav2vec2-xls-r-300m-indonesian` model on a standard GitHub-hosted CPU runner. It does not use AudioShake, Whisper, a GPU, OpenAI, or a paid transcription API.

1. Upload and save the audio in the GV Music Story project.
2. In the app, click **Siapkan Transkripsi via GitHub Actions**. The app copies a private Supabase signed URL to the clipboard; it expires after one hour.
3. Open the repository Actions tab and run **Transkripsi Lirik GV Music Story**.
4. Paste the copied URL into the `audio_url` input and start the workflow.
5. When it finishes, download artifact `gv-music-story-lyrics`; use `lyrics.txt` and review it before saving.

The workflow is manually dispatched. GitHub requires a workflow file to exist on the repository's default branch before it can be run from the Actions UI. Because this work is being kept on the feature branch, the workflow becomes manually runnable after that branch is merged to the default branch. Do not merge without the owner's approval.

## Accuracy boundaries
The selected model is an Indonesian speech-recognition model trained primarily on conversational speech, not singing. Published benchmark scores on speech datasets do not predict performance on songs. Music accompaniment, reverberation, backing vocals, vocal effects, and sung pronunciation may produce omissions or hallucinations. The current output groups text into 20-second segments; it does not provide precise word timestamps or reliable lyric alignment. Treat this as an experiment, not a guaranteed lyric transcription system.

The workflow uses a temporary signed Supabase URL and masks it in the job log. The URL expires after one hour. Artifacts are retained for three days. No third-party transcription account or API key is required.
