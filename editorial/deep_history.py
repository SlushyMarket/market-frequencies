"""Daily UTC sampled history; no synthesis or publication."""
import datetime as dt
import math, os, statistics, urllib.request, urllib.parse, json
from market_intelligence import IDS, number

DAY=86400000

def daily(rows, cutoff, positive=False):
    result={}
    for stamp, value in rows:
        if number(stamp) is None or number(value) is None or value<0 or (positive and value==0):
            continue
        if stamp % DAY == 0 and stamp <= cutoff:
            result[int(stamp)]=value
    return result

def metrics(payload, cutoff):
    p=daily(payload["prices"],cutoff,True)
    v=daily(payload["total_volumes"],cutoff)
    end=max(p)
    if cutoff-end>DAY: raise ValueError("stale history")
    dates=[end-i*DAY for i in range(31)]
    if not all(d in p for d in dates): raise ValueError("incomplete price history")
    prices=[p[d] for d in reversed(dates)]
    returns=[math.log(b/a) for a,b in zip(prices,prices[1:])]
    prior=[v[d] for d in dates[1:] if d in v]
    baseline=statistics.mean(prior) if len(prior)==30 else None
    return {"as_of_utc":dt.datetime.fromtimestamp(end/1000,dt.timezone.utc).isoformat(),
        "return_7d_pct":100*(prices[-1]/prices[-8]-1),
        "return_30d_pct":100*(prices[-1]/prices[0]-1),
        "daily_log_volatility_30d_pct":100*statistics.stdev(returns),
        "distance_from_30d_sample_high_pct":100*(prices[-1]/max(prices)-1),
        "volume_vs_prior_30d_mean":v[end]/baseline if end in v and baseline and baseline>0 else None}

def collect_history(now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    cutoff=int(now.timestamp()*1000)//DAY*DAY
    result,errors={},{}
    for token,coin in IDS.items():
        query=urllib.parse.urlencode({"vs_currency":"usd","days":35,"interval":"daily"})
        req=urllib.request.Request("https://pro-api.coingecko.com/api/v3/coins/"+coin+"/market_chart?"+query,headers={"x-cg-pro-api-key":os.environ["COINGECKO_API_KEY"]})
        try:
            with urllib.request.urlopen(req,timeout=12) as response:
                result[token]=metrics(json.load(response),cutoff)
        except Exception as exc:
            errors[token]=type(exc).__name__
            if getattr(exc,"code",None)==429: break
    sol=result.get("SOL")
    for token,row in result.items():
        for days in (7,30):
            key=f"return_{days}d_pct"
            row[f"relative_{days}d_pp"]=row[key]-sol[key] if sol and row["as_of_utc"]==sol["as_of_utc"] else None
    return {"source":"CoinGecko market_chart","tokens":result,"errors":errors,"notes":"Daily UTC samples, not intraday highs. Volume is sampled rolling 24h volume, not summed. Relative returns are percentage-point differences."}
