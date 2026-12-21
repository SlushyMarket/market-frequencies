"""Speech-only aliases. Never modify displayed transcript text."""
import re


def spoken_text(text):
    """Pyth is pronounced like myth and Jito like JEE-toh, in every capitalization."""
    text = re.sub(r"\bpyth\b", "pith", text, flags=re.IGNORECASE)
    return re.sub(r"\bjito\b", "Jeeto", text, flags=re.IGNORECASE)


# Exact daily-news delivery instruction. Never include it in displayed transcripts.
SLUSHY_DELIVERY_TAG = "[calm, relaxed, a little slower and lower] "


def dialogue_batch(transcript_batch, slushy_voice_id):
    """Build TTD inputs without changing transcripts; account for tag overhead."""
    result = {}
    spoken_chars = 0
    tag_chars = 0
    for token, lines in transcript_batch.items():
        result[token] = []
        for turn in lines:
            text = spoken_text(turn["text"])
            is_slushy = turn["voice_id"] == slushy_voice_id
            if is_slushy:
                text = text.replace("!", ".")
            spoken_chars += len(text)
            if is_slushy:
                text = SLUSHY_DELIVERY_TAG + text
                tag_chars += len(SLUSHY_DELIVERY_TAG)
            result[token].append({**turn, "text": text})
    return result, spoken_chars, tag_chars
