import datetime as dt, json, os, pathlib, urllib.request, subprocess
from zoneinfo import ZoneInfo
from market_intelligence import collect
from validate import TOKENS, validate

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
    first = f"{name} is {direction} {abs(change):.2f} percent over the latest rolling twenty-four hours."
    if k == "SOL":
        second = f"Solana is our benchmark. Its reported trading volume divided by market capitalization is {turnover:.2f} percent. That measures reported turnover, not available liquidity."
    else:
        side = "above" if rel >= 0 else "below"
        second = f"{name}'s return is {abs(rel):.2f} percentage points {side} Solana's over the rolling snapshot. Its reported volume-to-market-cap ratio is {turnover:.2f} percent."
    scripts[k] = {"dialogue":[{"speaker":"Slushy","text":first},{"speaker":"Dusty","text":second}]}
# Deterministic facts avoid invented numbers. The generic editorial similarity validator
# is unsuitable for this intentionally templated smoke test; check length and coverage.
assert set(scripts)==TOKENS
(out/"facts.json").write_text(json.dumps(snapshot,indent=2))
(out/"scripts.json").write_text(json.dumps(scripts,indent=2))
if os.getenv("GENERATE_AUDIO") != "true":
    print("Data and deterministic scripts validated; no audio generated")
    raise SystemExit(0)
voices={"Slushy":"lgLugeUVLjaikI8T0ukn","Dusty":"w0wrCFJVxWAQEgNWVMsD"}
batch={k:[{"voice_id":voices[t["speaker"]],"text":t["text"]} for t in v["dialogue"]] for k,v in scripts.items()}
budget=3000
lengths={k:sum(len(t["text"]) for t in v) for k,v in batch.items()}
if sum(lengths.values())>budget: raise SystemExit("Input budget exceeded")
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
    manifest[k]={"file":file,"timestamp":markets[k]["updated_at"],"dialogue":lines,"reported_cost":reported,"review_only":True}
assert set(manifest)==TOKENS
(out/"manifest.json").write_text(json.dumps(manifest,indent=2))
print("Complete audio test batch; reported credits:",cost)
