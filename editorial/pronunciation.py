"""Spoken spellings for token names that the voices mispronounce.

Only the text sent to ElevenLabs is changed. Transcripts and the manifest
keep the real token names.
"""
import re

# Real name -> spelling that the voices read correctly.
PRONUNCIATION = {
    "Pyth": "Pith",      # pith
    "Jito": "Jeeto",     # JEE-toh
}

_PATTERNS = [
    (re.compile(r"\b" + re.escape(name) + r"\b", re.IGNORECASE), spoken)
    for name, spoken in PRONUNCIATION.items()
]


def spoken(text):
    """Return text with token names respelled for speech."""
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    return text
