"""Role-separated creative editorial scripts and independently reviewed news evidence.
A candidate cannot publish arbitrary market data; all factual slots are rendered fresh.
No external source retrieval takes place in the production publisher.
"""
import datetime as dt, hmac, math, re, unicodedata, base64, pathlib, subprocess, tempfile
from urllib.parse import urlsplit
from adaptive import (read_json, TOKENS, PT, Reject, digest, canonical, sign, strict_keys, iso,
                      check_scripts, fresh_snapshot, MAX_CHARS)
from onchain import dollars

SCHEMA_V2="slushy-radio-editorial-v2"
MAX_NEWS=3
MAX_AGE=72*3600
# Only vetted project domains and independently owned editorial publishers.
PRIMARY={
 "SOL":{"solana.com"},"JUP":{"jup.ag"},"BONK":{"bonkcoin.com"},
 "RAY":{"raydium.io"},"PYTH":{"pyth.network"},"PENGU":{"pudgypenguins.com"},
 "JTO":{"jito.network"},"ORCA":{"orca.so"},"HNT":{"helium.com"},"DRIFT":{"drift.trade"}
}
SECONDARY={"coindesk.com":"CoinDesk","theblock.co":"The Block",
           "decrypt.co":"Decrypt","blockworks.co":"Blockworks",
           "cointelegraph.com":"Cointelegraph"}
NAME={"SOL":"Solana","JUP":"Jupiter","BONK":"BONK","RAY":"Raydium","PYTH":"Pyth",
      "PENGU":"Pengu","JTO":"Jito","ORCA":"Orca","HNT":"Helium","DRIFT":"Drift"}
FACTS={"move","relative","rank","turnover","breadth","dex","liquidity","buy_share","move_relative","relative_signal","market_volume"}
COVERAGE={"move_relative":{"move","relative"},"relative_signal":{"relative"}}
MOVE_TEXT={
 "SOL":"Solana is {move} over the past twenty-four hours.",
 "JUP":"Jupiter's token is {move} over the past day.",
 "BONK":"BONK’s price is {move} over the past day.",
 "RAY":"Raydium’s token is {move} since this time yesterday.",
 "PYTH":"Pyth's token is {move} over twenty-four hours.",
 "PENGU":"Here’s the price check: over the last day, Pengu’s token is {move}.",
 "JTO":"Over the past day, Jito's token is {move}.",
 "ORCA":"The latest daily price check has Orca's token {move}.",
 "HNT":"Measured across twenty-four hours, Helium's token is {move}.",
 "DRIFT":"Drift's own token is {move} in the latest daily snapshot."
}
REL_TEXT={
 "JUP":"Against Solana, Jupiter's return sits {gap}.",
 "BONK":"That puts BONK {gap} Solana in return terms.",
 "RAY":"On the relative scoreboard, Raydium's return is {gap} Solana.",
 "PYTH":"Using Solana as the benchmark, Pyth is {gap} its return.",
 "PENGU":"Pengu's daily return lands {gap} Solana's result.",
 "JTO":"Jito’s daily return was {gap} Solana’s.",
 "ORCA":"Orca's return comes in {gap} the Solana benchmark.",
 "HNT":"Helium's price return is {gap} the benchmark Solana.",
 "DRIFT":"Against Solana, Drift's token return stands {gap}."
}
KEY_RE=re.compile(r"[A-Za-z0-9_-]{1,80}\Z")
SHA_RE=re.compile(r"[a-f0-9]{64}\Z")
CLAIM_BLOCK=re.compile(r"\b(?:buy now|sell now|guaranteed|risk.free|will definitely|price target|financial advice)\b",re.I)

def check_id(s):
    if not isinstance(s,str) or not KEY_RE.fullmatch(s): raise Reject("invalid id")

def clean_text(s,limit,creative=False):
    if not isinstance(s,str) or not s.strip() or len(s)>limit or s!=s.strip(): raise Reject("text bounds")
    if any(unicodedata.category(c)[0]=="C" for c in s) or any(c in s for c in "<>[]{}\x60") or re.search(r"https?://|www\.",s,re.I): raise Reject("unsafe text")
    if CLAIM_BLOCK.search(s): raise Reject("advice or guarantee")
    # Numeric market claims in creative text must be typed fact references; review also checks semantic claims.
    if creative and (any(c.isnumeric() for c in s) or re.search(r"[%$€£]|\b(?:million|billion|trillion|percent|percentage points)\b",s,re.I)): raise Reject("literal numeric claim")
    return s

def verify_envelope(env,key):
    if isinstance(key,str) and key.startswith("ed25519:"):
        strict_keys(env,("payload","ed25519_signature"))
        try:
            pub=base64.b64decode(key.split(":",1)[1],validate=True)
            sig=base64.b64decode(env["ed25519_signature"],validate=True)
            if len(pub)!=44 or len(sig)!=64 or pub[:12]!=bytes.fromhex("302a300506032b6570032100"):raise Reject("signature")
            with tempfile.TemporaryDirectory() as d:
                fs=pathlib.Path(d)
                (fs/"key").write_bytes(pub); (fs/"sig").write_bytes(sig); (fs/"payload").write_bytes(canonical(env["payload"]))
                r=subprocess.run(["openssl","pkeyutl","-verify","-rawin","-pubin","-keyform","DER","-inkey",str(fs/"key"),"-sigfile",str(fs/"sig"),"-in",str(fs/"payload")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=5)
                if r.returncode:raise Reject("signature")
        except (OSError,TypeError,ValueError,subprocess.SubprocessError) as e:raise Reject("signature") from e
        return env["payload"]
    strict_keys(env,("payload","hmac_sha256"))
    if not isinstance(env["hmac_sha256"],str) or not hmac.compare_digest(sign(env["payload"],key)["hmac_sha256"],env["hmac_sha256"]):raise Reject("signature")
    return env["payload"]

def allowed_domain(url,hosts):
    if not isinstance(url,str) or len(url)>500: raise Reject("URL bounds")
    u=urlsplit(url)
    if u.scheme!="https" or u.username or u.password or u.port not in (None,443) or u.fragment or not u.hostname or u.query: raise Reject("URL scheme/credentials/query/fragment")
    host=u.hostname.lower().rstrip(".")
    if not u.path or u.path=="/":raise Reject("source must be article-specific")
    for d in hosts:
        if host==d or host=="www."+d or (hosts is not SECONDARY and host in ("blog."+d,"docs."+d)):return d
    raise Reject("unapproved source host")

def source_check(s,token,role,now):
    strict_keys(s,("url","published_at","retrieved_at","evidence","content_sha256"))
    published,retrieved=iso(s["published_at"]),iso(s["retrieved_at"])
    if not published<=retrieved<=now or (now-published).total_seconds()>MAX_AGE or (now-retrieved).total_seconds()>86400: raise Reject("stale/future news evidence")
    if not isinstance(s["content_sha256"],str) or not SHA_RE.fullmatch(s["content_sha256"]):raise Reject("missing source hash")
    if not isinstance(s["evidence"],str) or not 30<=len(s["evidence"])<=500 or not s["evidence"].strip():raise Reject("source evidence bounds")
    return allowed_domain(s["url"],PRIMARY[token] if role=="primary" else SECONDARY)

def validate_candidate(p,now,minimum=1):
    strict_keys(p,("schema","version","run_id","writer","created_at","expires_at","pacific_date","stations","news"))
    if p["schema"]!=SCHEMA_V2 or type(p["version"]) is not int or p["version"]<max(1,minimum):raise Reject("schema/version")
    check_id(p["run_id"]);check_id(p["writer"])
    created,expires=iso(p["created_at"]),iso(p["expires_at"])
    if not created<=now<=expires or expires-created>dt.timedelta(hours=24) or p["pacific_date"]!=now.astimezone(PT).date().isoformat():raise Reject("candidate freshness/date")
    strict_keys(p["stations"],TOKENS)
    news=p["news"]
    if type(news) is not dict or len(news)>MAX_NEWS:raise Reject("news budget")
    used=set();numeric_gaps=0
    for nid,item in news.items():
        check_id(nid)
        strict_keys(item,("token","sentence","event_at","expires_at","primary","corroboration"))
        token=item["token"]
        if token not in TOKENS:raise Reject("news token")
        clean_text(item["sentence"],230)
        event,deadline=iso(item["event_at"]),iso(item["expires_at"])
        if not event<=now<=deadline or (deadline-event).total_seconds()>MAX_AGE:raise Reject("news event expiry")
        a=source_check(item["primary"],token,"primary",now);b=source_check(item["corroboration"],token,"secondary",now)
        if a==b or item["primary"]["url"]==item["corroboration"]["url"] or item["primary"]["content_sha256"]==item["corroboration"]["content_sha256"] or item["primary"]["evidence"].strip()==item["corroboration"]["evidence"].strip():raise Reject("not distinct corroboration")
        if event>iso(item["primary"]["published_at"]) or event>iso(item["corroboration"]["published_at"]):raise Reject("event after reporting")
    for token,turns in p["stations"].items():
        if type(turns) is not list or not 2<=len(turns)<=6:raise Reject("turn count")
        facts=set()
        for turn in turns:
            strict_keys(turn,("speaker","segments"))
            if turn["speaker"] not in ("Slushy","Dusty") or type(turn["segments"]) is not list or not 1<=len(turn["segments"])<=4:raise Reject("turn schema")
            for segment in turn["segments"]:
                if type(segment) is not dict or len(segment)!=1:raise Reject("segment schema")
                if "text" in segment:
                    text=clean_text(segment["text"],250,True)
                    if re.match(re.escape(turn["speaker"])+r"[,!]",text,re.I):raise Reject("host addressing self")
                    if text[-1] not in ".?!":raise Reject("creative fragment must be a full sentence")
                elif "fact" in segment:
                    f=segment["fact"]
                    if not isinstance(f,str) or f not in FACTS:raise Reject("fact reference")
                    if f in ("relative","move_relative"):
                        numeric_gaps+=1
                        if numeric_gaps>1:raise Reject("numeric benchmark gap budget")
                    covered=COVERAGE.get(f,{f})
                    if covered & facts:raise Reject("duplicate factual coverage")
                    if (f=="breadth" and token!="SOL") or (f in ("relative","relative_signal","move_relative","buy_share") and token=="SOL"):raise Reject("fact not applicable")
                    facts.update(covered)
                elif "news" in segment:
                    nid=segment["news"]
                    if not isinstance(nid,str) or nid not in news or news[nid]["token"]!=token or nid in used:raise Reject("news reference")
                    used.add(nid)
                else:raise Reject("segment type")
        if "move" not in facts:raise Reject("missing price move")
        if token=="SOL" and "breadth" not in facts:raise Reject("missing benchmark breadth")
        if token!="SOL" and not facts.intersection({"relative","rank","turnover","market_volume","dex","liquidity","buy_share"}) and not any(item["token"]==token for item in news.values()):raise Reject("missing market context")
    if used!=set(news):raise Reject("unreferenced news")
    return p

def verify_review(envelope,review_key,p,now,writer_key):
    if review_key==writer_key:raise Reject("reviewer credential not independent")
    r=verify_envelope(envelope,review_key)
    strict_keys(r,("schema","candidate_sha256","snapshot_sha256","snapshot_at","scripts_sha256","reviewer","method","reviewed_at","scores","news_sha256","claims_reviewed","news_verified"))
    check_id(r["reviewer"])
    if r["schema"]!="slushy-radio-independent-exact-review-v2.3" or r["reviewer"]==p["writer"] or r["method"]!="independent-text-and-source-review" or r["candidate_sha256"]!=digest(p):raise Reject("review binding")
    if r["claims_reviewed"] is not True or r["news_verified"] is not True:raise Reject("missing independent verification")
    t=iso(r["reviewed_at"])
    if not iso(p["created_at"])<=t<=now or (now-t).total_seconds()>900:raise Reject("review stale")
    if any(not isinstance(r[k],str) or not SHA_RE.fullmatch(r[k]) for k in ("snapshot_sha256","scripts_sha256")):raise Reject("missing exact evidence hash")
    snapshot_at=iso(r["snapshot_at"])
    if not snapshot_at<=t or not -60<=(now-snapshot_at).total_seconds()<=900:raise Reject("reviewed snapshot stale")
    if any(iso(s["retrieved_at"])>t for n in p["news"].values() for s in (n["primary"],n["corroboration"])):raise Reject("review precedes evidence")
    strict_keys(r["scores"],TOKENS)
    for v in r["scores"].values():
        if type(v) not in (int,float) or not math.isfinite(v) or not 8.5<=v<=10:raise Reject("station score")
    strict_keys(r["news_sha256"],p["news"])
    if any(r["news_sha256"][k]!=digest(v) for k,v in p["news"].items()):raise Reject("news changed after review")
    return r

def finite(v):
    if type(v) not in (int,float) or not math.isfinite(v):raise Reject("unavailable fact")
    return v

def move(v):
    v=finite(v)
    return "unchanged" if v==0 else ("up" if v>0 else "down")+(f" {abs(v):.2f} percent" if abs(v)>=0.005 else " by less than one hundredth of a percent")

def fact(token,slot,snapshot):
    m=snapshot["markets"][token]; n=NAME[token]
    if slot=="move_relative":
        mtext=move(m["return_24h_percent"])
        relative=finite(m["snapshot_return_difference_vs_sol_pp"])
        gap=f"{abs(relative):.2f} percentage points"
        # Complete, fresh, contextualized facts. No writer-supplied numbers.
        if relative==0:comparison="matched Solana's return"
        elif relative>0:comparison=f"outperformed Solana by {gap}"
        else:comparison=f"trailed Solana by {gap}"
        if token=="JUP":
            second="It matched Solana." if relative==0 else f"Solana's return was {gap} {'lower' if relative>0 else 'higher'}."
            return f"Jupiter's token is {mtext} over twenty-four hours. {second}"
        if token=="BONK":return f"BONK is {mtext} on the day; its return {comparison}."
        if token=="RAY":return f"Over the past day, Raydium's token is {mtext} and has {comparison}."
        if token=="PYTH":return f"Pyth's token is {mtext} over twenty-four hours. It {comparison}."
        if token=="PENGU":return f"Pengu's daily move is {mtext}, and it {comparison}."
        if token=="JTO":return f"Jito's token is {mtext} since this time yesterday; it {comparison}."
        if token=="ORCA":
            second="That's the same return as SOL." if relative==0 else f"That's {gap} {'ahead of' if relative>0 else 'behind'} SOL's return."
            return f"Over the last twenty-four hours, Orca’s token is {mtext}. {second}"
        if token=="HNT":return f"Helium is {mtext} over the past day. The token {comparison}."
        if token=="DRIFT":
            second="Even with Solana." if relative==0 else f"Relative to SOL, that's {gap} {'stronger' if relative>0 else 'weaker'}."
            return f"Drift's own token is {mtext} over the past day. {second}"
        raise Reject("comparison not available")
    if slot=="move":return MOVE_TEXT[token].format(move=move(m["return_24h_percent"]))
    if slot=="relative":
        rel=finite(m["snapshot_return_difference_vs_sol_pp"])
        return f"{n}'s return is level with Solana." if rel==0 else REL_TEXT[token].format(gap=f"{abs(rel):.2f} percentage points {'above' if rel>0 else 'below'}")
    if slot=="relative_signal":
        rel=finite(m["snapshot_return_difference_vs_sol_pp"])
        if abs(rel)<0.005:return f"{n}'s daily return is essentially even with Solana."
        return f"{n}'s daily return was {'ahead of' if rel>0 else 'behind'} Solana's."
    if slot=="market_volume":
        value=finite(m["volume_24h_usd"])
        amount=dollars(value)
        if value<0 or not amount:raise Reject("invalid reported token volume")
        if token=="ORCA":return f"CoinGecko reports roughly {amount} of trading in Orca’s token over that same period."
        return f"CoinGecko reported about {amount} in {n} token trading over the past day."
    if slot=="rank":
        r=m["return_rank_among_available_tokens"]
        if type(r) is not int or not 1<=r<=10:raise Reject("invalid rank")
        ordinal=("first","second","third","fourth","fifth","sixth","seventh","eighth","ninth","tenth")[r-1]
        return f"{n} came {ordinal} out of our ten tokens by daily return."
    if slot=="turnover":
        v=finite(m["volume_to_cap_percent"])
        if v<0:raise Reject("invalid turnover")
        if token=="JTO":return f"For every hundred dollars of Jito's circulating market value, reported daily token volume came to about {v:.2f} dollars."
        return f"{n}'s reported daily trading volume is equivalent to {v:.2f} percent of its market value."
    if slot=="breadth":
        up=sum(finite(x["return_24h_percent"])>0 for x in snapshot["markets"].values())
        if up==0:return "None of our ten tracked tokens are up over that period."
        return f"{up} of our ten tracked tokens {'is' if up==1 else 'are'} positive today."
    a=snapshot.get("onchain",{}).get("tokens",{}).get(token,{})
    if slot in ("dex","liquidity"):
        v=finite(a.get("dex_volume_24h_usd" if slot=="dex" else "liquidity_usd"))
        if v<0:raise Reject("negative on-chain fact")
        d=dollars(v)
        if not d:raise Reject("unavailable on-chain fact")
        label="Wrapped SOL" if token=="SOL" else n+"'s token"
        if slot=="dex" and token=="RAY":return f"CoinGecko tracked about {d} of Solana DEX trading in Raydium’s token over the same period."
        return f"{label} traded about {d} across CoinGecko-tracked Solana DEX pools in the past day." if slot=="dex" else f"{label} has about {d} of tracked Solana pool liquidity."
    if slot=="buy_share":
        v=finite(a.get("top_pool_buy_share_percent"))
        if not 0<=v<=100:raise Reject("invalid buy share")
        return f"Buys were {v:.0f} percent of {n}'s top pool trades, counted by trade rather than size."
    raise Reject("unknown fact")

def news_fingerprint(item):
    return digest({"token":item["token"],"primary":item["primary"]["url"]})

def render_v2(p,snapshot,prior_news):
    scripts={}
    seen=set(prior_news)
    for token,turns in p["stations"].items():
        dialogue=[]
        for turn in turns:
            text=[]
            for part in turn["segments"]:
                if "text" in part:text.append(part["text"])
                elif "fact" in part:text.append(fact(token,part["fact"],snapshot))
                else:
                    item=p["news"][part["news"]]
                    # Never reuse yesterday's story ID or both corroborating source URLs.
                    if part["news"] in seen or news_fingerprint(item) in seen:raise Reject("recent news repeated")
                    text.append(item["sentence"])
            dialogue.append({"speaker":turn["speaker"],"text":" ".join(text)})
        scripts[token]={"dialogue":dialogue}
    check_scripts(scripts,MAX_CHARS)
    return scripts

def require_fresh_facts(p,snapshot,now):
    fresh_snapshot(snapshot,now)
    for token,turns in p["stations"].items():
        if any(part.get("fact") in ("dex","liquidity","buy_share") for turn in turns for part in turn["segments"]):
            row=snapshot.get("onchain",{}).get("tokens",{}).get(token) or {}
            if not -60 <= (now-iso(row.get("retrieved_at"))).total_seconds() <= 900:raise Reject("stale on-chain fact")
    return snapshot

def select_v2(env,review,writer_key,review_key,snapshot,now,minimum,prior_news=()):
    if not writer_key or not review_key or writer_key.startswith("ed25519:")!=review_key.startswith("ed25519:"):raise Reject("separate keys required")
    p=validate_candidate(verify_envelope(env,writer_key),now,minimum)
    r=verify_review(review,review_key,p,now,writer_key)
    require_fresh_facts(p,snapshot,now)
    if digest(snapshot)!=r["snapshot_sha256"]:raise Reject("snapshot differs from exact independent review")
    scripts=render_v2(p,snapshot,prior_news)
    if digest(scripts)!=r["scripts_sha256"]:raise Reject("fresh rendering differs from exact independent review")
    sources={k:{"fingerprint":news_fingerprint(v),"token":v["token"],"claim_sha256":digest(v["sentence"]),
              "sources":[{"url":v[x]["url"],"sha256":v[x]["content_sha256"],"retrieved_at":v[x]["retrieved_at"]} for x in ("primary","corroboration")],
              "event_at":v["event_at"],"expires_at":v["expires_at"]} for k,v in p["news"].items()}
    return scripts,{"schema":SCHEMA_V2,"mode":"adaptive-v2","version":p["version"],"run_id":p["run_id"],
        "policy_sha256":digest(p),"review_sha256":digest(r),"reviewer":r["reviewer"],"facts_sha256":digest(snapshot),
        "scripts_sha256":digest(scripts),"reviewed_snapshot_sha256":r["snapshot_sha256"],"reviewed_scripts_sha256":r["scripts_sha256"],"reviewed_snapshot_at":r["snapshot_at"],"news":sources}

def previous_news(manifest):
    strict_keys(manifest,TOKENS)
    recent=set()
    for entry in manifest.values():
        n=entry.get("editorial",{}).get("news",{})
        for k,v in n.items():recent.add(k);recent.add(v["fingerprint"])
    return recent

def choose_v2(base,snapshot,now,*,candidate_path=None,review_path=None,writer_key=None,review_key=None,minimum=1,previous_manifest_path=None,enabled=False,reviewed_snapshot=None,require_reviewed_snapshot=False,v1_writer_key=None,**v1):
    from adaptive import choose
    if enabled and not v1.get("kill"):
        try:
            candidate=read_json(candidate_path,65536); review=read_json(review_path,32768)
            p=candidate["payload"]
            prior=()
            if p["news"]:
                prior=previous_news(read_json(previous_manifest_path,1024*1024))
            if require_reviewed_snapshot and reviewed_snapshot is None:raise Reject("reviewed snapshot unavailable")
            exact_snapshot=reviewed_snapshot if reviewed_snapshot is not None else snapshot
            return select_v2(candidate,review,writer_key,review_key,exact_snapshot,now,int(minimum),prior)
        except (OSError,ValueError,KeyError,TypeError,OverflowError,AttributeError):
            pass
    scripts,provenance=choose(base,snapshot,now,key=v1_writer_key if writer_key and writer_key.startswith("ed25519:") else writer_key,minimum=minimum,**v1)
    if enabled:provenance={**provenance,"v2_fallback":"candidate absent or rejected"}
    return scripts,provenance
