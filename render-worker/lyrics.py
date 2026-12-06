"""Temporary lyric-reference alignment for GETARAN karaoke subtitles.

The reference lyric is used only to correct ASR text. Word timing continues to
come from Whisper; words synthesized from lyric-only gaps are flagged for review.
"""
import re
from difflib import SequenceMatcher


def _normalize(token):
    return re.sub(r"[^\w]", "", str(token or "").casefold(), flags=re.UNICODE)


def _similarity(left, right):
    a, b = _normalize(left), _normalize(right)
    if not a or not b:
        return 0.0
    return SequenceMatcher(None, a, b, autojunk=False).ratio()


def _weighted_timing(tokens, start, end):
    weights = [max(1, len(_normalize(token))) for token in tokens]
    total = sum(weights) or 1
    cursor = float(start)
    output = []
    for token, weight in zip(tokens, weights):
        next_cursor = cursor + max(0.0, float(end) - float(start)) * weight / total
        output.append({
            "text": token,
            "start": cursor,
            "end": next_cursor,
            "needs_review": True,
        })
        cursor = next_cursor
    return output


def align_lyrics_with_transcript(reference_lyrics, transcript_words, duration):
    """Correct recognized words against lyrics while retaining ASR-only ad-libs.

    Exact matches anchor the alignment. Replacements use the lyric spelling but
    keep the recognized word's timestamps. ASR-only words remain in the output.
    Lyric-only words receive interpolated timestamps and are marked for review.
    """
    reference = [token for token in re.findall(r"\S+", str(reference_lyrics or "").strip()) if token]
    source = [
        dict(word) for word in (transcript_words or [])
        if str(word.get("text") or "").strip()
        and word.get("start") is not None and word.get("end") is not None
        and float(word["end"]) > float(word["start"])
    ]
    duration = max(0.0, float(duration or 0.0))
    if not reference or not source:
        # Never display an entire lyric sheet when the audio contains no
        # recognized vocal evidence; that would invent words over instrumentals.
        return source

    ref_keys = [_normalize(token) for token in reference]
    src_keys = [_normalize(word.get("text")) for word in source]
    matcher = SequenceMatcher(None, ref_keys, src_keys, autojunk=False)
    output = []

    def append_missing(tokens):
        for token in tokens:
            output.append({"text": token, "start": None, "end": None, "needs_review": True})

    for tag, ref_start, ref_end, src_start, src_end in matcher.get_opcodes():
        ref_chunk = reference[ref_start:ref_end]
        src_chunk = source[src_start:src_end]
        if tag == "equal":
            for lyric, recognized in zip(ref_chunk, src_chunk):
                item = dict(recognized)
                item["text"] = lyric
                if not item.get("timing_estimated"):
                    item.pop("needs_review", None)
                output.append(item)
        elif tag == "replace":
            # Whisper sometimes splits one lyric word into multiple tokens
            # (for example, "mencintai mu" versus "mencintaimu"). Merge those
            # tokens when their concatenated spelling strongly matches the lyric.
            if len(ref_chunk) == 1 and len(src_chunk) > 1:
                combined = "".join(str(item.get("text") or "") for item in src_chunk)
                if _similarity(ref_chunk[0], combined) >= 0.55:
                    output.append({
                        "text": ref_chunk[0],
                        "start": float(src_chunk[0]["start"]),
                        "end": float(src_chunk[-1]["end"]),
                    })
                    continue
            if len(src_chunk) == 1 and len(ref_chunk) > 1:
                recognized = dict(src_chunk[0])
                combined_reference = "".join(ref_chunk)
                if _similarity(combined_reference, recognized.get("text")) >= 0.55:
                    generated = _weighted_timing(
                        ref_chunk, float(recognized["start"]), float(recognized["end"])
                    )
                    output.extend(generated)
                else:
                    recognized["needs_review"] = True
                    output.append(recognized)
                continue
            paired = min(len(ref_chunk), len(src_chunk))
            for index in range(paired):
                lyric = ref_chunk[index]
                recognized = dict(src_chunk[index])
                if _similarity(lyric, src_chunk[index].get("text")) < 0.55:
                    # A genuinely different sung word may be an ad-lib or an
                    # alternate lyric, not a spelling error. Keep what audio
                    # recognition heard and ask the user to review it.
                    recognized["needs_review"] = True
                else:
                    recognized["text"] = lyric
                    recognized.pop("needs_review", None)
                output.append(recognized)
            append_missing(ref_chunk[paired:])
            for extra in src_chunk[paired:]:
                item = dict(extra)
                item["needs_review"] = True
                output.append(item)
        elif tag == "delete":
            append_missing(ref_chunk)
        elif tag == "insert":
            for recognized in src_chunk:
                item = dict(recognized)
                item["needs_review"] = True
                output.append(item)

    # Give lyric-only tokens a timestamp between their neighboring recognized
    # words. Keep all original ASR timestamps untouched.
    index = 0
    while index < len(output):
        if output[index].get("start") is not None:
            index += 1
            continue
        run_start = index
        while index < len(output) and output[index].get("start") is None:
            index += 1
        run_end = index
        previous_end = float(output[run_start - 1]["end"]) if run_start else 0.0
        next_start = float(output[run_end]["start"]) if run_end < len(output) else duration
        if next_start < previous_end:
            next_start = previous_end
        # Do not fill a long silent/instrumental gap just because words exist
        # in the reference lyric. Only infer missing words when nearby vocal
        # timestamps provide reasonable evidence that the phrase was sung.
        if next_start - previous_end > 1.25:
            del output[run_start:run_end]
            continue
        generated = _weighted_timing(
            [item["text"] for item in output[run_start:run_end]],
            previous_end,
            next_start,
        )
        output[run_start:run_end] = generated

    # Clamp generated or recognized times to the media duration and ensure
    # monotonic non-negative intervals for FFmpeg's frame sequence.
    previous_start = 0.0
    for item in output:
        latest_start = max(0.0, duration - 0.02)
        start = max(previous_start, max(0.0, min(float(item["start"]), latest_start)))
        end = min(duration, max(start + 0.02, float(item["end"])))
        if end <= start:
            end = duration
        item["start"] = start
        item["end"] = end
        previous_start = start
    return output
