import datetime as dt
import json, math, os, pathlib, urllib.request, urllib.parse

IDS=dict(zip("SOL JUP BONK RAY PYTH PENGU JTO ORCA HNT DRIFT".split(),
"solana jupiter-exchange-solana bonk raydium pyth-network pudgy-penguins jito-governance-token orca helium drift-protocol".split()))
def number(v):
    return v if type(v) in (int,float) and math.isfinite(v) else None

def collect():
    query=urllib.parse.urlencode({"vs_currency":"usd","ids":",".join(IDS.values()),"per_page":50})
    req=urllib.request.Request("https://pro-api.coingecko.com/api/v3/coins/markets?"+query,headers={"x-cg-pro-api-key":os.environ["COINGECKO_API_KEY"]})
    with urllib.request.urlopen(req,timeout=30) as r:
        rows=json.load(r)
    now=dt.datetime.now(dt.timezone.utc)
    by_id={r["id"]:r for r in rows}
    result={}
    for token,id in IDS.items():
        r=by_id.get(id)
        if not r: raise ValueError("Missing market: "+token)
        updated=dt.datetime.fromisoformat(r["last_updated"].replace("Z","+00:00"))
        if not -60 <= (now-updated).total_seconds() <= 900:
            raise ValueError("Stale or future market: "+token)
        cap=number(r.get("market_cap"))
        vol=number(r.get("total_volume"))
        result[token]={"name":r["name"],"updated_at":updated.isoformat(),"price_usd":number(r.get("current_price")),"market_cap_usd":cap,"volume_24h_usd":vol,"return_24h_percent":number(r.get("price_change_percentage_24h")),"volume_to_cap_percent":100*vol/cap if cap and cap>0 and vol is not None and vol>=0 else None}
    sol=result["SOL"]["return_24h_percent"]
    for token,r in result.items():
        v=r["return_24h_percent"]
        r["snapshot_return_difference_vs_sol_pp"]=v-sol if v is not None and sol is not None else None
    valid=[(k,v["return_24h_percent"]) for k,v in result.items() if v["return_24h_percent"] is not None]
    for k,v in valid:
        result[k]["return_rank_among_available_tokens"]=1+sum(w>v for _,w in valid)
    return {"source":"CoinGecko","retrieved_at":now.isoformat(),"rank_universe_size":len(valid),"markets":result,"notes":"Rolling provider snapshots, not matched candle returns. Volume-to-cap is turnover proxy, not liquidity or historical volume anomaly. No causal inference."}

if __name__=="__main__":
    out=pathlib.Path("intelligence-output")
    out.mkdir(exist_ok=True)
    (out/"market-snapshot.json").write_text(json.dumps(collect(),indent=2,allow_nan=False))
