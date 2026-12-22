"""Replay the recorded 2026-12-22 UTC manifest; fake all paid/remote operations."""
import copy
import datetime as dt
import json
import os
import pathlib
import runpy
import unittest
from unittest.mock import Mock, patch

import adaptive
import adaptive_v2
import market_intelligence
import onchain
from pronunciation import dialogue_batch, spoken_text, SLUSHY_DELIVERY_TAG
from validate import TOKENS, validate
import test_adaptive_integration

FIXTURE = pathlib.Path(__file__).parent / "fixtures" / "dec22_2026_manifest.json"
SLUSHY = "lgLugeUVLjaikI8T0ukn"
DUSTY = "w0wrCFJVxWAQEgNWVMsD"


def replay():
    manifest = json.loads(FIXTURE.read_text())
    batch = {k: v["dialogue"] for k, v in manifest.items()}
    scripts = {k: {"dialogue": [
        {"speaker": {SLUSHY: "Slushy", DUSTY: "Dusty"}[t["voice_id"]], "text": t["text"]}
        for t in turns]} for k, turns in batch.items()}
    return manifest, batch, scripts


class December22Replay(unittest.TestCase):
    def test_complete_recorded_batch_and_original_cost(self):
        m, b, s = replay()
        self.assertEqual(set(m), TOKENS)
        self.assertFalse(validate(s))
        self.assertTrue(all(v["timestamp"] == "2026-12-22T00:51:55+00:00" for v in m.values()))
        self.assertTrue(all(not v["review_only"] and v["file"] == k.lower()+".mp3" for k,v in m.items()))
        self.assertEqual(sum(int(v["reported_cost"]) for v in m.values()), 1661)
        self.assertEqual(adaptive.digest(b), "c72a28de8fd636b98f98e8bf9faa28343c417bc46ac38e2ceb4beef41f635125")

    def test_exact_voice_boundary_on_all_ten(self):
        _, original, scripts = replay()
        before = copy.deepcopy(original)
        digest = adaptive.digest(scripts)
        converted, body, tags = dialogue_batch(original, SLUSHY)
        self.assertEqual(original, before)
        self.assertEqual(adaptive.digest(scripts), digest)
        self.assertEqual((body, tags), (3776, 860))
        self.assertEqual(body + tags, 4636)
        self.assertLessEqual(body, adaptive.MAX_CHARS)
        self.assertEqual(adaptive.MAX_CREDITS, 3000)
        for k, turns in original.items():
            for raw, audio in zip(turns, converted[k], strict=True):
                expected = spoken_text(raw["text"])
                if raw["voice_id"] == SLUSHY:
                    expected = SLUSHY_DELIVERY_TAG + expected.replace("!", ".")
                self.assertEqual(audio, {"voice_id": raw["voice_id"], "text": expected})
                self.assertNotIn(SLUSHY_DELIVERY_TAG, raw["text"])
        self.assertEqual(sum(len(t["text"]) for v in converted.values() for t in v), body+tags)

    def test_real_legacy_generator_replays_archived_facts_byte_for_byte(self):
        facts = json.loads(FIXTURE.with_name("dec22_2026_facts.json").read_text())
        archived = FIXTURE.with_name("dec22_2026_scripts.json")
        h = test_adaptive_integration.PublisherDryRun()
        h.setUp()
        self.addCleanup(h.doCleanups)
        chain = facts.pop("onchain")
        with patch.dict(os.environ, {"GENERATE_AUDIO":"false"}, clear=True), \
                patch.object(market_intelligence, "collect", return_value=facts), \
                patch.object(onchain, "collect_onchain", return_value=(chain["tokens"], chain["errors"])), \
                patch("urllib.request.urlopen", side_effect=AssertionError("network forbidden")), \
                patch.object(adaptive, "reserve_paid_attempt", side_effect=AssertionError("reservation forbidden")):
            with self.assertRaises(SystemExit) as e:
                runpy.run_path(str(h.publisher), run_name="__main__")
        self.assertEqual(e.exception.code, 0)
        out = h.root/"daily-output"
        self.assertEqual((out/"scripts.json").read_bytes(), archived.read_bytes())
        self.assertEqual(json.loads((out/"adaptive-provenance.json").read_text())["mode"], "legacy-fallback")
        self.assertFalse((out/"manifest.json").exists())
        self.assertEqual(list(out.glob("*.mp3")), [])

    def test_adaptive_v23_on_real_facts_with_test_only_signatures(self):
        # Fictional policy and assessments, real archived facts, historical clock.
        # Never represent these signatures or scores as genuine editorial approval.
        import test_adaptive_v2 as fixture
        from adaptive_news_verify import review_candidate
        facts = json.loads(FIXTURE.with_name("dec22_2026_facts.json").read_text())
        now = dt.datetime.fromisoformat(facts["retrieved_at"])
        p, _, raw, assessment = fixture.fixture(False, now)
        p["stations"]["JUP"].append({"speaker":"Dusty" if p["stations"]["JUP"][0]["speaker"]=="Dusty" else "Slushy",
                                    "segments":[{"fact":"market_volume"}]})
        p["stations"]["DRIFT"][1]["segments"].append({"fact":"turnover"})
        adaptive_v2.validate_candidate(p, now)
        expected = adaptive_v2.render_v2(p, facts, ())
        candidate = adaptive.sign(p, fixture.WKEY)
        review = review_candidate(candidate, {**assessment,
            "scripts_sha256":adaptive.digest(expected), "snapshot_sha256":adaptive.digest(facts)},
            fixture.RKEY, now, raw.__getitem__, snapshot=facts)
        got, provenance = adaptive_v2.select_v2(candidate, review, fixture.WKEY, fixture.RKEY, facts, now, 1)
        self.assertEqual(got, expected)
        self.assertEqual(provenance["mode"], "adaptive-v2")
        self.assertEqual(provenance["scripts_sha256"], adaptive.digest(got))
        self.assertEqual(set(got), TOKENS)
        self.assertEqual({len(v["dialogue"]) for v in got.values()}, {2,3})
        self.assertIn("91.59 percent", str(got["DRIFT"]))
        self.assertNotIn(SLUSHY_DELIVERY_TAG, str(got))
        self.assertLessEqual(adaptive.char_count(got), adaptive.MAX_CHARS)
        changed = copy.deepcopy(facts)
        changed["markets"]["SOL"]["return_24h_percent"] = -9.99
        with self.assertRaises(adaptive.Reject):
            adaptive_v2.select_v2(candidate, review, fixture.WKEY, fixture.RKEY, changed, now, 1)

    def test_old_recording_is_not_current_review_authority(self):
        m, _, _ = replay()
        historical = dt.datetime.fromisoformat(m["SOL"]["timestamp"])
        snap = {"source":"CoinGecko", "markets":{k:{"updated_at":v["timestamp"]} for k,v in m.items()}}
        with self.assertRaises(adaptive.Reject):
            adaptive.fresh_snapshot(snap, historical + dt.timedelta(minutes=16))


class SimulatedPublisherBudget(unittest.TestCase):
    """Run actual publisher after replacing data and selection with fixtures.
    No real credentials, network, decoder or remote Git reservation.
    The archived manifest is transcript evidence, not a signed V2.3 candidate.
    """
    def exercise(self, *, costs=None, bad_audio=False, no_cost=False, reject_claim=False, dry=False):
        m, original, scripts = replay()
        h = test_adaptive_integration.PublisherDryRun()
        h.setUp()
        self.addCleanup(h.doCleanups)
        expected, _, _ = dialogue_batch(original, SLUSHY)
        keys = list(original)
        requests = []
        reserve = Mock(side_effect=adaptive.Reject("duplicate attempt") if reject_claim else None)
        def fake_urlopen(req, timeout):
            i = len(requests)
            self.assertEqual(reserve.call_count, 1)
            self.assertEqual(req.full_url, "https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128")
            self.assertEqual(json.loads(req.data), {"model_id":"eleven_v4", "inputs":expected[keys[i]]})
            requests.append(keys[i])
            response = Mock()
            response.__enter__ = Mock(return_value=response)
            response.__exit__ = Mock(return_value=False)
            response.read.return_value = b"x" * (12 if bad_audio else 1200)
            response.headers = {"Content-Type":"audio/mpeg", "character-cost":"" if no_cost else str(costs[i] if costs else m[keys[i]]["reported_cost"])}
            return response
        env = {"GENERATE_AUDIO":"false" if dry else "true", "ELEVENLABS_API_KEY":"not-a-real-key",
               "SLUSHY_RADIO_RESERVE_PAID_ATTEMPT":"true"}
        with patch.dict(os.environ, env, clear=True), \
                patch.object(market_intelligence, "collect", return_value=h.snapshot), \
                patch.object(onchain, "collect_onchain", return_value=({}, {})), \
                patch.object(adaptive_v2, "choose_v2", return_value=(scripts, {"mode":"offline-fixture"})), \
                patch.object(adaptive, "reserve_paid_attempt", reserve), \
                patch("urllib.request.urlopen", side_effect=fake_urlopen), \
                patch("shutil.which", return_value="/mock/ffmpeg"), \
                patch("subprocess.run") as decoder:
            try:
                runpy.run_path(str(h.publisher), run_name="__main__")
                error = None
            except (SystemExit, adaptive.Reject) as exc:
                error = exc
        out = h.root/"daily-output"
        return requests, reserve, decoder, out, error, original

    def test_simulated_success_retains_original_transcript(self):
        calls, claim, decoder, out, error, original = self.exercise()
        self.assertIsNone(error)
        self.assertEqual(set(calls), TOKENS)
        self.assertEqual(decoder.call_count, 10)
        self.assertEqual(claim.call_count, 1)
        published = json.loads((out/"manifest.json").read_text())
        self.assertEqual({k:v["dialogue"] for k,v in published.items()}, original)
        self.assertEqual(sum(int(v["reported_cost"]) for v in published.values()), 1661)

    def test_reported_credit_limit_stops_without_manifest(self):
        calls, _, decoder, out, error, _ = self.exercise(costs=[3001]*10)
        self.assertEqual(str(error), "Reported budget exceeded")
        self.assertEqual(len(calls), 1)
        self.assertEqual(decoder.call_count, 0)
        self.assertFalse((out/"manifest.json").exists())

    def test_remaining_credit_guard_prevents_second_request(self):
        calls, _, _, out, error, _ = self.exercise(costs=[2950]*10)
        self.assertEqual(str(error), "Remaining budget exceeded")
        self.assertEqual(len(calls), 1)
        self.assertFalse((out/"manifest.json").exists())

    def test_missing_cost_rejected(self):
        calls, _, _, out, error, _ = self.exercise(no_cost=True)
        self.assertEqual(str(error), "Invalid audio or missing cost")
        self.assertEqual(len(calls), 1)
        self.assertFalse((out/"manifest.json").exists())

    def test_invalid_audio_rejected(self):
        calls, _, _, out, error, _ = self.exercise(bad_audio=True)
        self.assertEqual(str(error), "Invalid audio or missing cost")
        self.assertEqual(len(calls), 1)
        self.assertFalse((out/"manifest.json").exists())

    def test_reserved_attempt_duplicate_never_calls_provider(self):
        calls, claim, _, out, error, _ = self.exercise(reject_claim=True)
        self.assertIsInstance(error, adaptive.Reject)
        self.assertEqual(claim.call_count, 1)
        self.assertEqual(calls, [])
        self.assertFalse((out/"manifest.json").exists())

    def test_dry_run_never_reserves_or_calls_provider(self):
        calls, claim, decoder, out, error, _ = self.exercise(dry=True)
        self.assertEqual(error.code, 0)
        self.assertEqual(calls, [])
        self.assertEqual(claim.call_count, 0)
        self.assertEqual(decoder.call_count, 0)
        self.assertFalse((out/"manifest.json").exists())
