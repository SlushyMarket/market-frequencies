"""Data-only adaptive editorial handoff. No network, execution, secrets in output."""
import datetime as dt, hashlib, hmac, json, math, pathlib, re
from zoneinfo import ZoneInfo
from validate import TOKENS, validate
from pronunciation import spoken_text

SCHEMA = "slushy-radio-editorial-v1"
PT = ZoneInfo("America/Los_Angeles")
MAX_BYTES = 32768
MAX_CHARS = 3800
MAX_CREDITS = 3000
# Trusted, non-assertive openers. A signed instruction only selects these IDs.
OPENERS = {
    "SOL": ("Dusty, give us the benchmark picture.", "Where's Solana setting the pace today?"),
    "JUP": ("Let's put Jupiter next to Solana.", "What does Jupiter's token snapshot show?"),
    "BONK": ("How is BONK doing in the pack?", "Let's hear BONK's market snapshot."),
    "RAY": ("What's moving on Raydium's token scoreboard?", "How does Raydium's token look today?"),
    "PYTH": ("Let's check Pyth's position on the board.", "Where is Pyth relative to Solana?"),
    "PENGU": ("Where does Pengu land today?", "Let's take a look at Pengu's numbers."),
    "JTO": ("What's Jito's token telling us today?", "Give us the Jito market snapshot."),
    "ORCA": ("Let's dive into Orca's token snapshot.", "Where is Orca on the scoreboard?"),
    "HNT": ("How is Helium's token keeping up?", "Let's tune in to Helium's numbers."),
    "DRIFT": ("What's the read on Drift's token?", "Where does Drift sit in the lineup?"),
}
# Avoid arbitrary editorial claims, HTML, shell, URLs and external news in V1.
class Reject(ValueError):
    pass

def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()

def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()

def unique(pairs):
    result = {}
    for k,v in pairs:
        if k in result: raise Reject("duplicate JSON key")
        result[k] = v
    return result

def read_json(path, maximum=MAX_BYTES):
    with pathlib.Path(path).open("rb") as f:
        raw=f.read(maximum+1)
    if len(raw)>maximum: raise Reject("oversize")
    try:
        return json.loads(raw, object_pairs_hook=unique, parse_constant=lambda _: (_ for _ in ()).throw(Reject("nonfinite")))
    except RecursionError as e: # Not a ValueError, so callers would stop the daily batch instead of falling back.
        raise Reject("nesting") from e

def iso(s):
    if not isinstance(s,str): raise Reject("timestamp type")
    value=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
    if value.tzinfo is None: raise Reject("timestamp missing zone")
    return value

def sign(payload, key):
    if not isinstance(key,str) or len(key)<32: raise Reject("signing key unavailable")
    return {"payload":payload,"hmac_sha256":hmac.new(key.encode(),canonical(payload),hashlib.sha256).hexdigest()}

def strict_keys(value, keys):
    if type(value) is not dict or set(value)!=set(keys): raise Reject("schema mismatch")

def verified(envelope,key,now,minimum,*,approved_fallback=False):
    strict_keys(envelope,("payload","hmac_sha256"))
    p=envelope["payload"]
    if not isinstance(envelope["hmac_sha256"],str) or not hmac.compare_digest(sign(p,key)["hmac_sha256"],envelope["hmac_sha256"]):
        raise Reject("signature invalid")
    strict_keys(p,("schema","version","run_id","created_at","expires_at","pacific_date","review","stations"))
    if p["schema"]!=SCHEMA or type(p["version"]) is not int or p["version"]<max(1,minimum): raise Reject("unsupported or rollback version")
    if not isinstance(p["run_id"],str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}",p["run_id"]): raise Reject("bad run id")
    created,expires=iso(p["created_at"]),iso(p["expires_at"])
    if not created<=now<=expires or expires-created>(dt.timedelta(days=30) if approved_fallback else dt.timedelta(hours=36)): raise Reject("policy time window")
    if p["pacific_date"]!=("approved-fallback" if approved_fallback else now.astimezone(PT).date().isoformat()): raise Reject("policy date")
    strict_keys(p["stations"],TOKENS)
    strict_keys(p["review"],("reviewer","scores","method"))
    # This is an attestation from the trusted signer, not an independently proven rating.
    rv=p["review"]
    if rv["method"]!="text-review" or not isinstance(rv["reviewer"],str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}",rv["reviewer"]): raise Reject("review metadata")
    strict_keys(rv["scores"],TOKENS)
    for token,rule in p["stations"].items():
        strict_keys(rule,("host","opening","include_optional"))
        if rule["host"] not in ("Slushy","Dusty") or type(rule["opening"]) is not int or rule["opening"] not in (0,1,2) or type(rule["include_optional"]) is not bool: raise Reject("rule domain")
        score=rv["scores"][token]
        if type(score) not in (int,float) or not math.isfinite(score) or not 8.5<=score<=10: raise Reject("station review below 8.5")
    return p

def fresh_snapshot(snapshot,now):
    strict_keys(snapshot["markets"],TOKENS)
    if snapshot.get("source")!="CoinGecko": raise Reject("market source")
    for token,m in snapshot["markets"].items():
        age=(now-iso(m["updated_at"])).total_seconds()
        if not -60<=age<=900: raise Reject("stale or future snapshot")

def char_count(scripts):
    return sum(len(spoken_text(t["text"])) for item in scripts.values() for t in item["dialogue"])

def check_scripts(scripts,limit=MAX_CHARS):
    errs=validate(scripts)
    if errs: raise Reject("structural validation")
    for item in scripts.values():
        turns=item["dialogue"]
        if any(a["speaker"]==b["speaker"] for a,b in zip(turns,turns[1:])): raise Reject("nonalternating hosts")
        if any(re.search(r"\b(?:need(?:s|ed)?|require(?:s|d)?|must be measured)\b[^.!?]{0,90}\b(?:data|measurements?|independently|statistics|figures)\b",t["text"],re.I) for t in turns): raise Reject("editorial regression")
    if char_count(scripts)>limit: raise Reject("character budget")

def render(base,p):
    # Reuse trusted publisher's factual text byte-for-byte. New openers contain no factual claims.
    result={}
    for token,item in base.items():
        rule=p["stations"][token]; first,second,*extra=item["dialogue"]
        host=rule["host"]; other="Dusty" if host=="Slushy" else "Slushy"
        opening=first["text"] if rule["opening"]==0 else OPENERS[token][rule["opening"]-1]
        # SOL opener explicitly names Dusty; don't allow Dusty addressing himself.
        if token=="SOL" and host=="Dusty" and rule["opening"]==1: raise Reject("self-address")
        turns=[{"speaker":host,"text":opening},{"speaker":other,"text":second["text"]}]
        if rule["include_optional"]:
            turns.extend({"speaker":host if i%2==0 else other,"text":t["text"]} for i,t in enumerate(extra))
        result[token]={"dialogue":turns}
    check_scripts(result)
    return result

def choose(base,snapshot,now,*,path=None,key=None,minimum=1,kill=False,approved_path=None,approved_key=None):
    """Any bad/missing handoff falls back to deployed generator, with no stale script reuse."""
    facts_sha=digest(snapshot)
    def fallback(reason):
        return base,{"schema":SCHEMA,"mode":"legacy-fallback","reason":reason,"facts_sha256":facts_sha,"scripts_sha256":digest(base)}
    if kill: return fallback("disabled")
    if not key and not approved_key: return fallback("no configured signed policy")
    try:
        minimum=int(minimum)
        fresh_snapshot(snapshot,now)
    except (ValueError,TypeError,KeyError,OverflowError):
        return fallback("invalid configuration or snapshot")
    for mode, filename, verification_key in (("adaptive",path,key),("approved-fallback",approved_path,approved_key)):
        if not filename or not verification_key: continue
        try:
            policy=verified(read_json(filename),verification_key,now,minimum,approved_fallback=(mode=="approved-fallback"))
            candidate=render(base,policy)
            return candidate,{"schema":SCHEMA,"mode":mode,"version":policy["version"],"run_id":policy["run_id"],"policy_sha256":digest(policy),"facts_sha256":facts_sha,"scripts_sha256":digest(candidate),"review_method":"signed text-review attestation"}
        except (OSError,ValueError,TypeError,KeyError,OverflowError):
            continue
    return fallback("no valid signed policy")

def reserve_paid_attempt(root,date,run_id,runner=None):
    """Atomic, persistent Git tag claim (only invoked in explicitly enabled real publish).
    Unique annotated object means a concurrent same-commit attempt cannot be idempotent.
    """
    import subprocess, uuid
    run=runner or subprocess.run
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",date): raise Reject("invalid date")
    ref="refs/tags/slushy-radio-paid-attempt-"+date
    pre=run(["git","ls-remote","--exit-code","origin",ref],cwd=root,capture_output=True,text=True)
    if pre.returncode!=2: raise Reject("paid attempt exists or remote unavailable")
    unique_tag="slushy-radio-local-"+uuid.uuid4().hex
    run(["git","-c","user.name=github-actions[bot]","-c","user.email=41898282+github-actions[bot]@users.noreply.github.com","tag","-a",unique_tag,"-m","radio attempt "+str(run_id)[:100]],cwd=root,check=True,capture_output=True)
    try:
        # Non-forced tag creation: conflicts fail closed.
        run(["git","push","origin","refs/tags/"+unique_tag+":"+ref],cwd=root,check=True,capture_output=True)
    finally:
        run(["git","tag","-d",unique_tag],cwd=root,capture_output=True)
