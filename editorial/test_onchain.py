import unittest
from onchain import parse_onchain, dollars, WRAPPED_SOL_MINT

MINT = "MintAAA"


def pool(base, quote, buys, sells):
    return {"type": "pool", "attributes": {"transactions": {"h24": {"buys": buys, "sells": sells}}},
            "relationships": {"base_token": {"data": {"id": base}}, "quote_token": {"data": {"id": quote}}}}


def body(included):
    return {"data": {"id": "solana_" + MINT, "type": "token",
                     "attributes": {"total_reserve_in_usd": "2500000.5", "volume_usd": {"h24": "880000"}}},
            "included": included}


class OnchainTests(unittest.TestCase):
    def test_quote_side_pools_are_flipped_and_unknown_left_out(self):
        r = parse_onchain(body([pool("solana_" + MINT, "solana_SOL", 60, 40),
                                pool("solana_X", "solana_" + MINT, 10, 30),
                                pool("solana_Y", "solana_Z", 999, 1)]), MINT)
        self.assertEqual((r["top_pool_buys_24h"], r["top_pool_sells_24h"]), (90, 50))
        self.assertAlmostEqual(r["top_pool_buy_share_percent"], 100 * 90 / 140)
        self.assertEqual(r["liquidity_usd"], 2500000.5)
        self.assertEqual(r["dex_volume_24h_usd"], 880000)

    def test_missing_values_stay_none(self):
        b = body([pool("solana_" + MINT, "solana_SOL", None, "x")])
        b["data"]["attributes"] = {}
        r = parse_onchain(b, MINT)
        self.assertIsNone(r["liquidity_usd"])
        self.assertIsNone(r["dex_volume_24h_usd"])
        self.assertIsNone(r["top_pool_buy_share_percent"])

    def test_sol_has_no_buy_share(self):
        r = parse_onchain(body([pool("solana_" + MINT, "solana_X", 5, 5)]), WRAPPED_SOL_MINT, count_trades=False)
        self.assertIsNone(r["top_pool_buy_share_percent"])

    def test_not_a_token(self):
        self.assertIsNone(parse_onchain({"errors": []}, MINT))

    def test_dollars(self):
        self.assertEqual(dollars(4_230_000), "4.2 million dollars")
        self.assertEqual(dollars(1_000_000_000), "1 billion dollars")
        self.assertEqual(dollars(250_400_000), "250 million dollars")
        self.assertEqual(dollars(512), "512 dollars")
        self.assertIsNone(dollars(None))


if __name__ == "__main__":
    unittest.main()
