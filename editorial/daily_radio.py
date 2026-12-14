import datetime as dt, json, os, pathlib, urllib.request, subprocess, shutil
from zoneinfo import ZoneInfo
from market_intelligence import collect
from validate import TOKENS, validate
from pronunciation import spoken_text

root = pathlib.Path(__file__).resolve().parent.parent
out = root / "daily-output"
out.mkdir(exist_ok=True)
snapshot = collect()
markets = snapshot["markets"]
names = {k:v["name"] for k,v in markets.items()}
scripts = {}
for k,m in markets.items():
    change = m["return_24h_percent"]
    rel = m["snapshot_return_difference_vs_sol_pp"]
    turnover = m["volume_to_cap_percent"]
    if change is None or turnover is None or rel is None:
        raise SystemExit("Missing required facts: "+k)
    name = names[k]
    direction = "up" if change >= 0 else "down"
    rank=m["return_rank_among_available_tokens"]
    side="above" if rel>=0 else "below"
    up=sum(v["return_24h_percent"]>0 for v in markets.values())
    pairs={
      "SOL":(f"Solana, our benchmark, is {direction} {abs(change):.2f} percent over twenty-four hours.",f"{up} of our ten tokens are positive over the rolling snapshot. That is breadth, not a prediction."),
      "JUP":(f"How does Jupiter compare with Solana today?",f"Jupiter is {direction} {abs(change):.2f} percent, {abs(rel):.2f} percentage points {side} Solana. Token returns do not measure swap routing activity."),
      "BONK":(f"BONK stands at number {rank} in our ten-token return ranking.",f"Its rolling daily return is {abs(change):.2f} percent {'higher' if change>=0 else 'lower'}. The ranking covers this group only, not the entire market."),
      "RAY":(f"Raydium's token is {direction} {abs(change):.2f} percent over the rolling day.",f"Reported turnover is {turnover:.2f} percent of market capitalization. That does not measure pool reserves or exchange protocol volume."),
      "PYTH":(f"Pyth's token return is {abs(rel):.2f} percentage points {side} our Solana benchmark.",f"Its own rolling return is {abs(change):.2f} percent {'higher' if change>=0 else 'lower'}. This tells us about price, not oracle accuracy."),
      "PENGU":(f"Let's check the consumer-token side of the market. Pengu ranks {rank} in our group.",f"Reported turnover equals {turnover:.2f} percent of token market capitalization. These numbers do not measure brand revenue."),
      "JTO":(f"Jito is {direction} {abs(change):.2f} percent on the latest daily snapshot.",f"Its return sits {abs(rel):.2f} percentage points {side} Solana. That is a price comparison, rather than staking demand."),
      "ORCA":(f"Orca's reported token turnover is {turnover:.2f} percent of market cap.",f"Across our ten tracked assets its return ranks {rank}. Turnover is not the same as liquidity or price impact."),
      "HNT":(f"Helium's relative return is {abs(rel):.2f} percentage points {side} Solana.",f"The token is {direction} {abs(change):.2f} percent over the latest twenty-four hours. Network usage cannot be inferred from this price movement."),
      "DRIFT":(f"Drift is number {rank} in the ten-token return ranking today.",f"Reported token turnover equals {turnover:.2f} percent of capitalization. Neither figure measures perpetual futures trading activity.")
    }
    first,second=pairs[k]
    turns=[{"speaker":"Slushy","text":first},{"speaker":"Dusty","text":second}]
    endings={
        "SOL":"These are rolling snapshots rather than completed daily candles.",
        "JUP":"We would need separate on-chain figures to assess routing.",
        "BONK":"A relative ranking says little about future performance.",
        "RAY":"Actual swap activity requires a different data source.",
        "PYTH":"Oracle service quality needs its own measurements.",
        "PENGU":"Keep token economics separate from the consumer business.",
        "JTO":"Staking statistics would answer a different question.",
        "ORCA":"Pool depth requires independent measurements.",
        "HNT":"Network participation must be measured independently.",
        "DRIFT":"Protocol trading activity needs separate exchange data."
    }
    if sum(len(t["text"].split()) for t in turns)<30:
        turns.append({"speaker":"Slushy","text":endings[k]})
    scripts[k]={"dialogue":turns}

errors=validate(scripts)
if errors: raise SystemExit(str(errors))
assert set(scripts)==TOKENS
(out/"facts.json").write_text(json.dumps(snapshot,indent=2))
(out/"scripts.json").write_text(json.dumps(scripts,indent=2))
voices={"Slushy":"lgLugeUVLjaikI8T0ukn","Dusty":"w0wrCFJVxWAQEgNWVMsD"}
transcript_batch={k:[{"voice_id":voices[t["speaker"]],"text":t["text"]} for t in v["dialogue"]] for k,v in scripts.items()}
# Apply pronunciation aliases only at the synthesis boundary.
batch={k:[{**t,"text":spoken_text(t["text"])} for t in lines] for k,lines in transcript_batch.items()}
budget=3000
lengths={k:sum(len(t["text"]) for t in v) for k,v in batch.items()}
if sum(lengths.values())>budget: raise SystemExit("Input budget exceeded")
if os.getenv("GENERATE_AUDIO") != "true":
    print("Data and scripts validated; input characters:",sum(lengths.values()))
    raise SystemExit(0)
if not shutil.which("ffmpeg"): raise SystemExit("Audio decoder missing")
if not os.getenv("ELEVENLABS_API_KEY"): raise SystemExit("Audio credentials missing")
manifest={}
cost=0
for k,lines in batch.items():
    if cost+lengths[k]>budget: raise SystemExit("Remaining budget exceeded")
    req=urllib.request.Request("https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128",data=json.dumps({"model_id":"eleven_v4","inputs":lines}).encode(),headers={"xi-api-key":os.environ["ELEVENLABS_API_KEY"],"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=90) as r:
        audio=r.read(); reported=r.headers.get("character-cost",""); typ=r.headers.get("Content-Type","")
    if len(audio)<1000 or "audio" not in typ or not reported.isdigit(): raise SystemExit("Invalid audio or missing cost")
    cost+=int(reported)
    if cost>budget: raise SystemExit("Reported budget exceeded")
    file=k.lower()+".mp3"
    (out/file).write_bytes(audio)
    subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(out/file),"-f","null","-"],check=True)
    manifest[k]={"file":file,"timestamp":markets[k]["updated_at"],"dialogue":transcript_batch[k],"reported_cost":reported,"review_only":False}
assert set(manifest)==TOKENS
(out/"manifest.json").write_text(json.dumps(manifest,indent=2))
print("Complete audio test batch; reported credits:",cost)
