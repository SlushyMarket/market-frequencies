"""Text-only writer and exact independent assessment boundary for daily V2.3.

Never synthesizes, signs an assessment it invented, or publishes. All factual
numbers come from the publisher's fact renderer. The independent assessor must
return a real separate verdict; a rejected verdict never becomes a release.
"""
import datetime as dt
import math
import secrets
from adaptive import PT, TOKENS, Reject, digest, strict_keys, fresh_snapshot
from adaptive_v2 import SCHEMA_V2, fact, validate_candidate, render_v2, require_fresh_facts
from adaptive_news_verify import review_candidate
from market_intelligence import collect, IDS
from onchain import collect_onchain

# Each entry gives a distinct subject-specific conversational hook, contrast,
# and observation; alternating host starts and formats are rotated by date.
HOOKS = {
 "SOL":("What kind of session are we looking at, Dusty?", "The benchmark belongs at the center of this picture.", "A broad move tells us more than an isolated price print."),
 "JUP":("Let's separate the swap service from the token, Slushy.", "The distinction matters when we talk about trading activity.", "Token trading isn't a measure of trades routed through Jupiter."),
 "BONK":("How does BONK fit into the pack today, Dusty?", "A move on its own can be misleading.", "The broader group gives that price move some perspective."),
 "RAY":("Raydium has a token scoreboard of its own, Dusty.", "Price and traded value describe different aspects of the market.", "Trading activity is not the same thing as pool depth."),
 "PYTH":("What does the Pyth price check tell us, Slushy?", "The network and its token are different things.", "Price action alone cannot tell us how the oracle is being used."),
 "PENGU":("Let's give Pengu a moment on the dial, Dusty.", "Not every token moves with the benchmark.", "Its own price move deserves to be read separately from the brand."),
 "JTO":("How is Jito's token sitting on the board, Slushy?", "Token turnover is useful context, not a protocol usage measure.", "That context helps separate price from trading activity."),
 "ORCA":("Orca's token has its own market, Dusty.", "Trading volume tells us about activity, not the reason for a move.", "It's worth keeping trading activity and price direction distinct."),
 "HNT":("Helium's token is on the dial, Slushy.", "The network is a different subject from the token price.", "The token's market position does not measure its network adoption."),
 "DRIFT":("Drift's exchange and token aren't interchangeable, Dusty.", "Relative performance and turnover measure different things.", "Reported token trading is not the volume on its derivatives exchange."),
}
ORDER=list("SOL JUP BONK RAY PYTH PENGU JTO ORCA HNT DRIFT".split())

def snapshot():
    s=collect()
    activity,errors=collect_onchain(IDS)
    s["onchain"]={"source":"CoinGecko onchain (GeckoTerminal)","tokens":activity,"errors":errors,
                  "notes":"Pool reserves and rolling DEX volume; buy share by trade count, not size."}
    return s

def usable(token, slot, s, now):
    try:
        if slot in {"dex","liquidity","buy_share"}:
            from adaptive import iso
            stamp=iso(s["onchain"]["tokens"][token]["retrieved_at"])
            if not -60 <= (now-stamp).total_seconds() <= 900:return False
        fact(token,slot,s)
        return True
    except (ValueError,KeyError,TypeError,OverflowError):return False

def make_candidate(s,now,version,run_id=None):
    fresh_snapshot(s,now)
    # Version should be assigned by controller from monotonic run sequence,
    # never from a historical receipt or fabricated approval.
    day=now.astimezone(PT).date().toordinal()
    stations={}
    for i,k in enumerate(ORDER):
        a,b,c=HOOKS[k]
        # Choose information based on observed turnover and available fresh
        # token volume; diversify rather than require an on-chain sentence.
        row=s["markets"][k]
        if k=="SOL":context="breadth"
        elif k=="JUP":context=next((f for f in ("dex","market_volume","rank") if usable(k,f,s,now)),"rank")
        elif k=="DRIFT" and usable(k,"turnover",s,now):context="turnover"
        else:
            choices=("rank","market_volume","turnover","relative_signal")
            if isinstance(row.get("volume_to_cap_percent"),(int,float)) and row["volume_to_cap_percent"]>=15:choices=("turnover","market_volume","rank")
            start=(day+i)%len(choices)
            context=next((f for f in choices[start:]+choices[:start] if usable(k,f,s,now)),"rank")
        # Host start changes each day. Address names only when speaking to that host.
        host="Slushy" if (day+i)%2 else "Dusty"
        other="Dusty" if host=="Slushy" else "Slushy"
        a=a.replace("Dusty",other).replace("Slushy",other) if host=="Slushy" else a.replace("Slushy",other).replace("Dusty",other)
        t=lambda speaker,*segments:{"speaker":speaker,"segments":[{"fact":x[1:]} if x.startswith("@") else {"text":x} for x in segments]}
        fmt=(day+i)%4
        if fmt==0:turns=[t(host,a),t(other,"@move","@"+context),t(host,c)]
        elif fmt==1:turns=[t(host,"@move",b),t(other,"@"+context,c)]
        elif fmt==2:turns=[t(host,a,"@move"),t(other,"@"+context,c),t(host,b)]
        else:turns=[t(host,"@"+context,b),t(other,"@move",c)]
        # The existing validator is authoritative: fail rather than extend with filler.
        stations[k]=turns
    p={"schema":SCHEMA_V2,"version":version,"run_id":run_id or "daily-"+secrets.token_hex(12),
       "writer":"deterministic-daily-writer","created_at":now.isoformat(),
       "expires_at":(now+dt.timedelta(minutes=15)).isoformat(),
       "pacific_date":now.astimezone(PT).date().isoformat(),"stations":stations,"news":{}}
    validate_candidate(p,now)
    require_fresh_facts(p,s,now)
    scripts=render_v2(p,s,())
    return p,scripts

def assessment_request(candidate,snapshot,scripts):
    """Exact evidence for an independently invoked reviewer, no writer score."""
    return {"candidate":candidate,"snapshot":snapshot,"scripts":scripts,
            "candidate_sha256":digest(candidate),"snapshot_sha256":digest(snapshot),
            "scripts_sha256":digest(scripts)}

def assessment_from_verdict(verdict,request,reviewer):
    """Strictly validate a real caller-supplied verdict; never generate a score."""
    strict_keys(verdict,("candidate_sha256","snapshot_sha256","scripts_sha256","scores","hard_blockers","claims_reviewed","news_verified"))
    if any(verdict[k]!=request[k] for k in ("candidate_sha256","snapshot_sha256","scripts_sha256")):
        raise Reject("independent reviewer did not bind exact evidence")
    if not isinstance(verdict["hard_blockers"],list) or verdict["hard_blockers"] or verdict["claims_reviewed"] is not True or verdict["news_verified"] is not True:
        raise Reject("independent assessment rejected")
    strict_keys(verdict["scores"],TOKENS)
    if any(type(v) not in (int,float) or not math.isfinite(v) or not 8.5<=v<=10 for v in verdict["scores"].values()):
        raise Reject("station failed independent review")
    if not reviewer or reviewer==request["candidate"]["writer"]:raise Reject("reviewer not independent")
    return {"reviewer":reviewer,"scores":verdict["scores"],"claims_reviewed":True,"news_verified":True,
            "scripts_sha256":request["scripts_sha256"],"snapshot_sha256":request["snapshot_sha256"]}
