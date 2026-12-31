import datetime as dt, json, os, pathlib, urllib.request, subprocess, shutil
from zoneinfo import ZoneInfo
from market_intelligence import collect, IDS
from onchain import collect_onchain, dollars
from validate import TOKENS, validate
from pronunciation import dialogue_batch
from adaptive import reserve_paid_attempt, MAX_CHARS, MAX_CREDITS, read_json, Reject
from adaptive_v2 import choose_v2, select_v2, previous_news

root = pathlib.Path(__file__).resolve().parent.parent
out = root / "daily-output"
out.mkdir(exist_ok=True)
# Strict mode belongs to the direct editorial trigger only: an accepted V2.3 handoff, or stop before
# any payment. The daily schedule never sets it and keeps its fallback. Any unknown value means strict.
strict = os.getenv("SLUSHY_EDITORIAL_STRICT","") not in ("","false")
def refuse(reason):
    # The log is public: fixed rejection wording only, never file contents or paths.
    print("::error title=Strict mode stopped before payment::V2.3 handoff not accepted: "+reason)
    raise SystemExit(1)
# A verified complete V2.3 handoff must not depend on an unnecessary
# second live provider call. If it fails, collect a fresh fallback snapshot.
# Production pinning is explicitly separate from legacy V1 HMAC credentials.
v2_writer_key=os.getenv("SLUSHY_EDITORIAL_V2_WRITER_PUBLIC_KEY") or os.getenv("SLUSHY_EDITORIAL_HMAC_KEY")
v2_reviewer_key=os.getenv("SLUSHY_EDITORIAL_V2_REVIEWER_PUBLIC_KEY") or os.getenv("SLUSHY_EDITORIAL_REVIEW_HMAC_KEY")
if strict or os.getenv("SLUSHY_EDITORIAL_V2_REQUIRE_PUBLIC_KEYS") == "true":
    v2_writer_key=os.getenv("SLUSHY_EDITORIAL_V2_WRITER_PUBLIC_KEY") or "ed25519:missing"
    v2_reviewer_key=os.getenv("SLUSHY_EDITORIAL_V2_REVIEWER_PUBLIC_KEY") or "ed25519:missing"
    if not v2_writer_key.startswith("ed25519:"):v2_writer_key="ed25519:invalid"
    if not v2_reviewer_key.startswith("ed25519:"):v2_reviewer_key="ed25519:invalid"
preselected = None
reviewed_snapshot = None
rejection = "editorial switches are off"
def accept(now):
    return select_v2(candidate,review,v2_writer_key,
        v2_reviewer_key,reviewed_snapshot,
        now,int(os.getenv("SLUSHY_EDITORIAL_MIN_VERSION","1")),prior)
if os.getenv("SLUSHY_EDITORIAL_ENABLED") == "true" and os.getenv("SLUSHY_EDITORIAL_V2_ENABLED") == "true":
    try:
        reviewed_snapshot = read_json(os.getenv("SLUSHY_EDITORIAL_V2_SNAPSHOT_PATH"), 1024*1024)
        candidate = read_json(os.getenv("SLUSHY_EDITORIAL_V2_CANDIDATE_PATH"), 65536)
        review = read_json(os.getenv("SLUSHY_EDITORIAL_V2_REVIEW_PATH"), 32768)
        prior = previous_news(read_json(root/"briefings"/"manifest.json",1024*1024)) if candidate["payload"]["news"] else ()
        preselected = accept(dt.datetime.now(dt.timezone.utc))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,OverflowError) as e:
        reviewed_snapshot = None
        rejection = str(e) if isinstance(e,Reject) else type(e).__name__
        # The log is public: fixed rejection wording only, never file contents or paths.
        print("V2.3 handoff not used:", rejection)
if strict and preselected is None: refuse(rejection)
if preselected is not None:
    snapshot = reviewed_snapshot
else:
    snapshot = collect()
    activity, onchain_errors = collect_onchain(IDS)
    snapshot["onchain"] = {"source": "CoinGecko onchain (GeckoTerminal)", "tokens": activity, "errors": onchain_errors,
        "notes": "Liquidity is current pool reserves across all pools; DEX volume is rolling 24h; buy share counts trades in the top pools, not trade size. SOL has no buy share."}
markets = snapshot["markets"]
# One distinct on-chain line per token. Wording differs per token so the similarity check never
# flags two briefings, and a line is only used when both volume and liquidity are available.
ONCHAIN={
    "SOL":("On chain, wrapped SOL cleared {v} of Solana DEX volume in a day, backed by {l} of pool liquidity.",None),
    "JUP":("Now some on-chain context. Jupiter's token pools hold {l}, and its DEX volume reached {v} over twenty-four hours.","By trade count, buys were {b} percent of its top pool activity."),
    "BONK":("BONK's on-chain picture: {v} changed hands across Solana DEX pools, which together hold {l}.","Buys made up {b} percent of the trades in its busiest pools."),
    "RAY":("Raydium's token itself traded {v} on Solana DEXs in the last day, with {l} sitting across its pools.","Its top pools counted {b} percent buys, measured by number of trades rather than size."),
    "PYTH":("Looking on chain, Pyth pools show {l} of liquidity and {v} of trading over the past day.","{b} percent of trades in those leading pools were purchases."),
    "PENGU":("Pengu's Solana pools add more context: {v} of DEX volume in the last day against {l} in liquidity.","Purchases accounted for {b} percent of top pool trades, counted per trade."),
    "JTO":("On Solana exchanges, Jito's token saw {v} of swaps, while its pools held {l}.","Roughly {b} percent of those top pool trades were buys."),
    "ORCA":("Here is the depth side. Orca's token pools carry {l}, and DEX trading came to {v} over the past day.","In its main pools, buys were {b} percent of the trade count."),
    "HNT":("Helium's token on Solana: {l} sits in its pools, and {v} traded through them in twenty-four hours.","Buys versus sells? {b} percent buys, by number of trades in the top pools."),
    "DRIFT":("Drift's token, not its exchange, traded {v} on Solana DEXs, with pool liquidity of {l}.","Among the top pools, {b} percent of trades were buys."),
}
def onchain_line(k):
    a=activity.get(k) or {}
    v,l=dollars(a.get("dex_volume_24h_usd")),dollars(a.get("liquidity_usd"))
    if not v or not l: return None
    main,share=ONCHAIN[k]
    text=main.format(v=v,l=l)
    b=a.get("top_pool_buy_share_percent")
    if share and b is not None: text+=" "+share.format(b=f"{b:.0f}")
    return text
COUNT_WORDS="none one two three four five six seven eight nine ten".split()
def breadth(up):
    if up==10: return "All ten of our tokens are positive over the rolling snapshot."
    return f"{COUNT_WORDS[up].capitalize()} of our ten tokens {'is' if up==1 else 'are'} positive over the rolling snapshot."
if preselected is not None:
    scripts, provenance = preselected
else:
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
        move = "unchanged" if change == 0 else f"{direction} {abs(change):.2f} percent"
        comparison = "level with Solana" if rel == 0 else f"{abs(rel):.2f} percentage points {side} Solana"
        pairs={
          "SOL":("Let's start with Solana. How's our benchmark doing today?",f"It's {move} over the past twenty-four hours. {breadth(up)}"),
          "JUP":("Over to Jupiter. How does it stack up against Solana?",f"Jupiter is {move} over the past day, putting its return {comparison}. It ranks number {rank} in our group."),
          "BONK":("Let's check in on BONK. Where does it sit in today's lineup?",f"Number {rank} out of ten. Its price is {move} over the past day, with a return {comparison}."),
          "RAY":("Raydium is next. What's happening with the token today?",f"It's {move} over twenty-four hours. Reported trading volume equals {turnover:.2f} percent of its market cap."),
          "PYTH":("Time for Pyth. How is its price holding up against our benchmark?",f"On the price scoreboard, Pyth comes in at number {rank}. Over twenty-four hours it's {move}, leaving its return {comparison}."),
          "PENGU":("Let's see where Pengu lands in today's ten-token lineup.",f"It's number {rank}, with its price {move} over the past day. Trading volume equals {turnover:.2f} percent of market cap."),
          "JTO":("Jito is on the radar. What's the latest price move?",f"It's {move} over the past twenty-four hours. That puts its return {comparison}, among the tokens we're tracking today."),
          "ORCA":("Let's turn to Orca. How has its token performed today?",f"Orca is {move} over the past day and ranks number {rank} in our group. Trading volume equals {turnover:.2f} percent of market cap."),
          "HNT":("Helium is up next. How does it compare with our benchmark?",f"Its return is {comparison}. The token is {move} over twenty-four hours, placing it at number {rank} in our lineup."),
          "DRIFT":("And now Drift. Where does the token sit in today's market lineup?",f"Drift's daily price is {move}. In our group it takes spot {rank}. For every hundred dollars of token market value, reported trading volume was {turnover:.2f} dollars.")
        }
        first,second=pairs[k]
        turns=[{"speaker":"Slushy","text":first},{"speaker":"Dusty","text":second}]
        # Missing optional on-chain data must never become a request for more data.
        # Use only already validated market facts; keep the two-host format.
        endings={
            "SOL":f"Reported trading volume equals {turnover:.2f} percent of Solana's market capitalization.",
            "JUP":f"Jupiter ranks number {rank} among our ten tracked tokens by daily return.",
            "BONK":f"Reported BONK trading volume equals {turnover:.2f} percent of its market capitalization.",
            "RAY":f"Against Solana, Raydium's daily return is {abs(rel):.2f} percentage points {side}.",
            "PYTH":f"Pyth ranks number {rank} in today's tracked group by rolling return.",
            "PENGU":f"Pengu's own daily return is {abs(change):.2f} percent {'higher' if change>=0 else 'lower'}.",
            "JTO":f"Reported Jito turnover stands at {turnover:.2f} percent of token capitalization.",
            "ORCA":f"Orca is {direction} {abs(change):.2f} percent over the rolling twenty-four hours.",
            "HNT":f"Helium ranks number {rank} among the ten assets we follow by daily return.",
            "DRIFT":f"Drift's own token return is {abs(change):.2f} percent {'higher' if change>=0 else 'lower'} over the rolling day."
        }
        line=onchain_line(k)
        if line:
            turns.append({"speaker":"Slushy","text":line})
        elif sum(len(t["text"].split()) for t in turns)<30:
            turns.append({"speaker":"Slushy","text":endings[k]})
        scripts[k]={"dialogue":turns}

    # Choose a signed, date-bound editorial policy. Missing/invalid input uses deployed wording.
    scripts, provenance = choose_v2(scripts, snapshot, dt.datetime.now(dt.timezone.utc),
        enabled=os.getenv("SLUSHY_EDITORIAL_V2_ENABLED") == "true",
        reviewed_snapshot=None,require_reviewed_snapshot=True,
        candidate_path=os.getenv("SLUSHY_EDITORIAL_V2_CANDIDATE_PATH"),
        review_path=os.getenv("SLUSHY_EDITORIAL_V2_REVIEW_PATH"),
        review_key=v2_reviewer_key,
        previous_manifest_path=root/"briefings"/"manifest.json",
        path=os.getenv("SLUSHY_EDITORIAL_POLICY_PATH"), writer_key=v2_writer_key,
        v1_writer_key=os.getenv("SLUSHY_EDITORIAL_HMAC_KEY"),
        minimum=os.getenv("SLUSHY_EDITORIAL_MIN_VERSION", "1"),
        approved_path=os.getenv("SLUSHY_EDITORIAL_APPROVED_PATH"),
        approved_key=os.getenv("SLUSHY_EDITORIAL_APPROVED_HMAC_KEY"),
        kill=os.getenv("SLUSHY_EDITORIAL_ENABLED") != "true")
if not strict: (out/"adaptive-provenance.json").write_text(json.dumps(provenance,indent=2))
print("Editorial mode:",provenance["mode"])

# Reject known editorial regressions before any synthesis request.
import re
for token, script in scripts.items():
    for turn in script["dialogue"]:
        if re.search(r"\b(?:need(?:s|ed)?|require(?:s|d)?|must be measured)\b[^.!?]{0,90}\b(?:data|measurements?|independently|statistics|figures)\b", turn["text"], re.I):
            raise SystemExit("Editorial regression: "+token)
errors=validate(scripts)
if errors: raise SystemExit(str(errors))
assert set(scripts)==TOKENS
def save_texts():
    for name,value in (("adaptive-provenance",provenance),("facts",snapshot),("scripts",scripts)):
        (out/(name+".json")).write_text(json.dumps(value,indent=2))
# daily-output becomes a public artifact even when a run fails. A strict run saves these texts only once
# the day is reserved, so a handoff that was stopped unpaid stays private.
if not strict: save_texts()
voices={"Slushy":"lgLugeUVLjaikI8T0ukn","Dusty":"w0wrCFJVxWAQEgNWVMsD"}
transcript_batch={k:[{"voice_id":voices[t["speaker"]],"text":t["text"]} for t in v["dialogue"]] for k,v in scripts.items()}
# Voice-only transformation after the exact reviewed scripts have been validated.
# Neither scripts, their signed hashes, nor displayed transcripts contain delivery tags.
# Keep the original body-character ceiling; allow only the measured fixed tag overhead.
batch, spoken_chars, tag_chars = dialogue_batch(transcript_batch, voices["Slushy"])
if spoken_chars>MAX_CHARS: raise SystemExit("Input budget exceeded")
budget=MAX_CHARS+tag_chars
lengths={k:sum(len(t["text"]) for t in v) for k,v in batch.items()}
if sum(lengths.values())>budget: raise SystemExit("Tagged input budget exceeded")
if os.getenv("GENERATE_AUDIO") != "true":
    print("Data and scripts validated; input characters:",sum(lengths.values()), "body:",spoken_chars,"delivery tags:",tag_chars)
    raise SystemExit(0)
if not shutil.which("ffmpeg"): raise SystemExit("Audio decoder missing")
if not os.getenv("ELEVENLABS_API_KEY"): raise SystemExit("Audio credentials missing")
paid_at = dt.datetime.now(dt.timezone.utc)
if strict:
    # A trigger sent on time can still be processed late, so check freshness and date again right before paying.
    try: accept(paid_at)
    except Reject as e: refuse(str(e))
# No paid call until every station is validated and the date has an atomic reservation.
if os.getenv("SLUSHY_RADIO_RESERVE_PAID_ATTEMPT") == "true" or os.getenv("SLUSHY_EDITORIAL_ENABLED") == "true":
    reserve_paid_attempt(root, paid_at.astimezone(ZoneInfo("America/Los_Angeles")).date().isoformat(),
                         os.getenv("GITHUB_RUN_ID","manual"))
if strict: save_texts()
manifest={}
cost=0
for k,lines in batch.items():
    if cost+lengths[k]>MAX_CREDITS: raise SystemExit("Remaining budget exceeded")
    req=urllib.request.Request("https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128",data=json.dumps({"model_id":"eleven_v4","inputs":lines}).encode(),headers={"xi-api-key":os.environ["ELEVENLABS_API_KEY"],"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=90) as r:
        audio=r.read(); reported=r.headers.get("character-cost",""); typ=r.headers.get("Content-Type","")
    if len(audio)<1000 or "audio" not in typ or not reported.isdigit(): raise SystemExit("Invalid audio or missing cost")
    cost+=int(reported)
    if cost>MAX_CREDITS: raise SystemExit("Reported budget exceeded")
    file=k.lower()+".mp3"
    (out/file).write_bytes(audio)
    subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(out/file),"-f","null","-"],check=True)
    manifest[k]={"file":file,"timestamp":markets[k]["updated_at"],"dialogue":transcript_batch[k],"reported_cost":reported,"review_only":False,"editorial":provenance}
assert set(manifest)==TOKENS
(out/"manifest.json").write_text(json.dumps(manifest,indent=2))
print("Complete audio test batch; reported credits:",cost)
