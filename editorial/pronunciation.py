"""Speech-only aliases. Never modify displayed transcript text."""
import re


def spoken_text(text):
    """Pyth is pronounced like myth and Jito like JEE-toh, in every capitalization."""
    text = re.sub(r"\bpyth\b", "pith", text, flags=re.IGNORECASE)
    return re.sub(r"\bjito\b", "Jeeto", text, flags=re.IGNORECASE)
