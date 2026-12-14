"""Speech-only aliases. Never modify displayed transcript text."""
import re


def spoken_text(text):
    """Pyth Network: pronounced like myth, in every capitalization."""
    return re.sub(r"\bpyth\b", "pith", text, flags=re.IGNORECASE)
