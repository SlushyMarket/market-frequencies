"""Solana DEX activity for the daily radio, from the CoinGecko Pro API.

Mirrors lib/onchain.mjs used by the app:
- Solana mint from /coins/{id} (platforms.solana); SOL uses wrapped SOL.
- /onchain/networks/solana/tokens/{mint}?include=top_pools gives liquidity across all pools
  (total_reserve_in_usd) and 24h DEX volume (volume_usd.h24).
- Buys and sells sit on each top pool and count trades of the pool's BASE token. When our token is
  the QUOTE side, buys and sells are swapped. Pools where the side is unknown are left out.
- SOL gets no buy share: it is the quote side of thousands of pools, so its top pools describe
  other tokens.

Anything missing or non-numeric becomes None, never 0. A failed lookup returns None for that token
so the briefing falls back to its price-only script instead of stopping the whole batch.
"""
import datetime as dt
import json
import math
import os
import urllib.parse
import urllib.request

BASE = "https://pro-api.coingecko.com/api/v3"
WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112"


def num(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value if math.isfinite(value) else None
    if isinstance(value, str) and value.strip():
        try:
            n = float(value)
        except ValueError:
            return None
        return n if math.isfinite(n) else None
    return None


def obj(value):
    return value if isinstance(value, dict) else {}


def _pool(item, token_id):
    p = obj(item)
    if p.get("type") != "pool":
        return None
    a = obj(p.get("attributes"))
    h24 = obj(obj(a.get("transactions")).get("h24"))
    rel = obj(p.get("relationships"))
    base = obj(obj(rel.get("base_token")).get("data")).get("id")
    quote = obj(obj(rel.get("quote_token")).get("data")).get("id")
    side = "base" if base == token_id else "quote" if quote == token_id else None
    buys, sells = num(h24.get("buys")), num(h24.get("sells"))
    if side == "quote":
        buys, sells = sells, buys
    return {"side": side, "buys": buys, "sells": sells}


def parse_onchain(body, mint, count_trades=True):
    """Returns liquidity, 24h DEX volume and top-pool buy share, or None if the body is not a token."""
    root = obj(body)
    data = obj(root.get("data"))
    if data.get("type") != "token":
        return None
    a = obj(data.get("attributes"))
    token_id = data.get("id") if isinstance(data.get("id"), str) else "solana_" + mint
    pools = [p for p in (_pool(i, token_id) for i in (root.get("included") or [])) if p]
    counted = [p for p in pools if p["side"] and p["buys"] is not None and p["sells"] is not None] if count_trades else []
    buys = sum(p["buys"] for p in counted) if counted else None
    sells = sum(p["sells"] for p in counted) if counted else None
    total = (buys or 0) + (sells or 0)
    return {
        "mint": mint,
        "liquidity_usd": num(a.get("total_reserve_in_usd")),
        "dex_volume_24h_usd": num(obj(a.get("volume_usd")).get("h24")),
        "top_pool_buys_24h": buys,
        "top_pool_sells_24h": sells,
        "top_pool_buy_share_percent": 100 * buys / total if buys is not None and total > 0 else None,
    }


def _get(path, params):
    url = BASE + path + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"accept": "application/json", "x-cg-pro-api-key": os.environ["COINGECKO_API_KEY"]})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def solana_mint(coin_id):
    if coin_id == "solana":
        return WRAPPED_SOL_MINT
    body = _get("/coins/" + urllib.parse.quote(coin_id), {k: "false" for k in ("localization", "tickers", "market_data", "community_data", "developer_data", "sparkline")})
    mint = obj(body.get("platforms")).get("solana")
    return mint if isinstance(mint, str) and mint else None


def collect_onchain(ids):
    """ids: token symbol -> CoinGecko id. At most 20 calls. Returns (activity, errors)."""
    activity, errors = {}, {}
    for token, coin_id in ids.items():
        try:
            mint = solana_mint(coin_id)
            if not mint:
                errors[token] = "no Solana mint listed"
                activity[token] = None
                continue
            body = _get("/onchain/networks/solana/tokens/" + urllib.parse.quote(mint), {"include": "top_pools"})
            parsed = parse_onchain(body, mint, count_trades=mint != WRAPPED_SOL_MINT)
            if parsed:
                parsed["retrieved_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
            activity[token] = parsed
            if not parsed:
                errors[token] = "response was not a token"
        except Exception as e:  # one token failing must not stop the batch
            activity[token] = None
            errors[token] = type(e).__name__
    return activity, errors


def dollars(value):
    """Spoken amount, e.g. 4.2 million dollars. None stays None."""
    if value is None or value < 0:
        return None
    for size, word in ((1e9, "billion"), (1e6, "million"), (1e3, "thousand")):
        if value >= size:
            n = value / size
            text = f"{n:.0f}" if n >= 100 else f"{n:.1f}".rstrip("0").rstrip(".")
            return f"{text} {word} dollars"
    return f"{value:.0f} dollars"
