"""Compose an exact V2.3 candidate from immutable, writer-authored whole stations.
No scoring, signing, release, or network activity. The caller supplies real source
bytes and independent reviewer selections; the writer service rechecks provenance.
"""
import datetime as dt
import hashlib
import json
import pathlib
import re
import secrets
import sys
from adaptive import PT,TOKENS,Reject,canonical,iso,strict_keys
from adaptive_v2 import SCHEMA_V2,validate_candidate,require_fresh_facts,render_v2
from from_public_capture import normalize
VARIANT=re.compile(r"r[1-3]-(primary|alternate|reserve)\Z")
COMMIT=re.compile(r"[0-9a-f]{40}\Z")

def compose(records,choices,snapshot,now,version,run_id=None):
    date=now.astimezone(PT).date().isoformat()
    strict_keys(choices,TOKENS)
    if not isinstance(records,dict) or not 1<=len(records)<=9:raise Reject("plan collection")
    plans={}
    for variant,entry in records.items():
        if not VARIANT.fullmatch(variant):raise Reject("invalid variant")
        strict_keys(entry,("commit","record"))
        r=entry["record"]
        strict_keys(r,("schema","publishable","pacific_date","variant","plan_sha256","plan_json"))
        if not COMMIT.fullmatch(entry["commit"]) or r["schema"]!="unsigned-creative-plan-v2.3" or r["publishable"] is not False or r["pacific_date"]!=date or r["variant"]!=variant:raise Reject("plan binding")
        raw=r["plan_json"]
        if not isinstance(raw,str) or len(raw.encode())>12000 or hashlib.sha256(raw.encode()).hexdigest()!=r["plan_sha256"]:raise Reject("plan hash")
        p=json.loads(raw);strict_keys(p,("pacific_date","writer","created_at","stations","news"))
        if p["pacific_date"]!=date or p["writer"]!="radio-excellence-writer" or p["news"]!={} or not -60<=(now-iso(p["created_at"])).total_seconds()<=14400:raise Reject("plan freshness")
        strict_keys(p["stations"],TOKENS)
        plans[variant]=p
    selected={}
    refs={}
    for token in sorted(TOKENS):
        variant=choices[token]
        if variant not in plans:raise Reject("unknown selected variant")
        selected[token]=plans[variant]["stations"][token]
        refs[token]={"variant":variant,"commit":records[variant]["commit"],"plan_sha256":records[variant]["record"]["plan_sha256"]}
    candidate={"schema":SCHEMA_V2,"version":version,"run_id":run_id or "daily-"+secrets.token_hex(12),"writer":"radio-excellence-writer","created_at":now.isoformat(),"expires_at":(now+dt.timedelta(minutes=15)).isoformat(),"pacific_date":date,"stations":selected,"news":{}}
    validate_candidate(candidate,now)
    require_fresh_facts(candidate,snapshot,now)
    scripts=render_v2(candidate,snapshot,())
    return candidate,scripts,refs

def packet(records,choices,market_raw,radar_raw,now,version):
    snapshot=normalize(market_raw,now)
    p,s,refs=compose(records,choices,snapshot,now,version)
    return {"packet_json":canonical({"candidate_json":canonical(p).decode(),"snapshot_json":canonical(snapshot).decode(),"scripts_json":canonical(s).decode(),"market_capture_sha256":hashlib.sha256(market_raw).hexdigest(),"radar_capture_sha256":hashlib.sha256(radar_raw).hexdigest()}).decode(),"selection":refs}

if __name__=="__main__":
    records,choices,market,radar,out,version=sys.argv[1:]
    load=lambda x:json.loads(pathlib.Path(x).read_text())
    result=packet(load(records),load(choices),pathlib.Path(market).read_bytes(),pathlib.Path(radar).read_bytes(),dt.datetime.now(dt.timezone.utc),int(version))
    pathlib.Path(out).write_bytes(canonical(result))
    print("Exact writer-authored selection rendered; independent review still required; no synthesis.")
