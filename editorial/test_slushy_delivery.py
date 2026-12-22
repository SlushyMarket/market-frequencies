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



class PublisherDeliveryTests(unittest.TestCase):
    """Observe real publisher's dry-run synthesis boundary; network is forbidden."""
    def inspect_publisher(self, harness, run, expected_mode):
        import copy
        from unittest.mock import patch
        import pronunciation
        from adaptive import digest, MAX_CHARS
        from validate import TOKENS

        harness.setUp()
        self.addCleanup(harness.doCleanups)
        captured = []

        def capture(transcripts, voice_id):
            original = copy.deepcopy(transcripts)
            converted = dialogue_batch(transcripts, voice_id)
            self.assertEqual(original, transcripts)
            self.assertEqual("lgLugeUVLjaikI8T0ukn", voice_id)
            captured.append((original, converted))
            return converted

        with patch.object(pronunciation, "dialogue_batch", side_effect=capture):
            meta, scripts = run(harness)
        self.assertEqual(meta["mode"], expected_mode)
        self.assertEqual(set(scripts), TOKENS)
        self.assertEqual(len(captured), 1)
        if expected_mode == "adaptive-v2":
            self.assertEqual(meta["scripts_sha256"], digest(scripts))
        original, (batch, base, overhead) = captured[0]
        self.assertEqual(set(batch), TOKENS)
        self.assertLessEqual(base, MAX_CHARS)
        tagged = 0
        for token, turns in scripts.items():
            for turn, transcript, audio in zip(turns["dialogue"], original[token], batch[token], strict=True):
                is_slushy = turn["speaker"] == "Slushy"
                expected_id = "lgLugeUVLjaikI8T0ukn" if is_slushy else "w0wrCFJVxWAQEgNWVMsD"
                self.assertEqual(transcript, {"voice_id": expected_id, "text": turn["text"]})
                spoken = pronunciation.spoken_text(turn["text"])
                expected_text = SLUSHY_DELIVERY_TAG + spoken.replace("!", ".") if is_slushy else spoken
                self.assertEqual(audio, {"voice_id": expected_id, "text": expected_text})
                tagged += int(is_slushy)
        self.assertEqual(overhead, tagged * len(SLUSHY_DELIVERY_TAG))
        self.assertEqual(sum(len(t["text"]) for lines in batch.values() for t in lines), base + overhead)

    def test_exact_signed_v23_dry_run(self):
        import test_adaptive_v2
        self.inspect_publisher(test_adaptive_v2.V2Publisher(), lambda h: h.publisher(), "adaptive-v2")

    def test_invalid_review_legacy_fallback_keeps_voice(self):
        import test_adaptive_v2
        def run(h):
            h.r.write_text("{}")
            return h.publisher()
        self.inspect_publisher(test_adaptive_v2.V2Publisher(), run, "legacy-fallback")

    def test_v1_adaptive_fallback_keeps_voice(self):
        import test_adaptive_integration
        self.inspect_publisher(test_adaptive_integration.PublisherDryRun(),
                               lambda h: h.run_publisher(h.activity), "adaptive")
