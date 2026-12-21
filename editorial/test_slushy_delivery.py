import unittest
from pronunciation import dialogue_batch, SLUSHY_DELIVERY_TAG


class SlushyDeliveryTests(unittest.TestCase):
    def test_voice_only_transform_and_accounting(self):
        original = {"PYTH": [
            {"voice_id": "slushy", "text": "Pyth!"},
            {"voice_id": "dusty", "text": "Jito!"},
            {"voice_id": "slushy", "text": "Interesting!"},
        ]}
        audio, base, overhead = dialogue_batch(original, "slushy")
        self.assertEqual(audio["PYTH"], [
            {"voice_id": "slushy", "text": SLUSHY_DELIVERY_TAG + "pith."},
            {"voice_id": "dusty", "text": "Jeeto!"},
            {"voice_id": "slushy", "text": SLUSHY_DELIVERY_TAG + "Interesting."},
        ])
        self.assertEqual(original["PYTH"][0]["text"], "Pyth!")
        self.assertEqual(original["PYTH"][1]["text"], "Jito!")
        self.assertEqual(base, len("pith.Jeeto!Interesting."))
        self.assertEqual(overhead, 2 * len(SLUSHY_DELIVERY_TAG))
        self.assertEqual(sum(len(t["text"]) for t in audio["PYTH"]), base + overhead)

    def test_large_batch_preserves_original_text_budget(self):
        original = {"SOL": [{"voice_id": "slushy", "text": "a" * 1900},
                          {"voice_id": "dusty", "text": "b" * 1900}]}
        audio, base, overhead = dialogue_batch(original, "slushy")
        self.assertEqual(base, 3800)
        self.assertEqual(overhead, len(SLUSHY_DELIVERY_TAG))
        self.assertEqual(sum(len(t["text"]) for t in audio["SOL"]), 3800 + overhead)
