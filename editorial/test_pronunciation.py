import unittest
from pronunciation import spoken_text


class PronunciationTests(unittest.TestCase):
    def test_variants_and_possessives(self):
        for text in ("Pyth", "PYTH", "pyth", "Pyth Network", "Pyth's token", "PYTH’s price"):
            with self.subTest(text=text):
                self.assertTrue(spoken_text(text).startswith("pith"))

    def test_other_names_unchanged(self):
        text = "Python, Pythian, Pythagoras, Solana, Pengu and Jitomate."
        self.assertEqual(spoken_text(text), text)

    def test_jito(self):
        for text in ("Jito", "JITO", "Jito's token"):
            with self.subTest(text=text):
                self.assertTrue(spoken_text(text).startswith("Jeeto"))

    def test_transcript_retains_branding_for_both_voices(self):
        transcript = [{"voice_id": v, "text": "PYTH and Pyth Network."} for v in ("Slushy", "Dusty")]
        audio = [{**t, "text": spoken_text(t["text"])} for t in transcript]
        self.assertTrue(all(t["text"] == "pith and pith Network." for t in audio))
        self.assertTrue(all(t["text"] == "PYTH and Pyth Network." for t in transcript))
