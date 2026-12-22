"""Map actual public app /api/markets provider capture to the editorial schema."""
import json,math,datetime as dt,hashlib,pathlib,sys
from adaptive import canonical, iso, Reject, fresh_snapshot
from market_intelligence import IDS
from daily_editorial import make_candidate

def normalize(raw,now):
    data=json.loads(raw)
    if data.get("source")!="CoinGecko" or data.get("missing") != [] or len(data.get("markets",[]))!=10:
        raise Reject("incomplete public provider capture")
    retrieved=iso(data["retrievedAt"])
    if not -60<=(now-retrieved).total_seconds()<=900:raise Reject("public provider capture stale")
    by_id={r["id"]:r for r in data["markets"]}
    if set(by_id)!=set(IDS.values()):raise Reject("incorrect market IDs")
    rows={}
    for k,id in IDS.items():
        x=by_id[id]
        n=lambda field:x[field] if type(x.get(field)) in (float,int) and math.isfinite(x[field]) else (_ for _ in ()).throw(Reject("invalid market number"))
        cap=n("cap");volume=n("volume");change=n("change")
        if cap<=0 or volume<0:raise Reject("invalid market denominator")
        rows[k]={"name":x["name"],"updated_at":iso(x["updated"]).isoformat(),"price_usd":n("price"),
                 "market_cap_usd":cap,"volume_24h_usd":volume,"return_24h_percent":change,"volume_to_cap_percent":100*volume/cap}
    for k,x in rows.items():
        change=x["return_24h_percent"];x["snapshot_return_difference_vs_sol_pp"]=change-rows["SOL"]["return_24h_percent"]
        x["return_rank_among_available_tokens"]=1+sum(y["return_24h_percent"]>change for y in rows.values())
    s={"source":"CoinGecko","retrieved_at":retrieved.isoformat(),"rank_universe_size":10,"markets":rows,
       "notes":"Public Market Frequencies CoinGecko proxy; rolling 24h snapshot; no on-chain claims in this packet."}
    fresh_snapshot(s,now)
    return s
def packet(market_raw,radar_raw,now,version):
    s=normalize(market_raw,now)
    p,script=make_candidate(s,now,version)
    return {"candidate_json":canonical(p).decode(),"snapshot_json":canonical(s).decode(),
            "scripts_json":canonical(script).decode(),
            "market_capture_sha256":hashlib.sha256(market_raw).hexdigest(),
            "radar_capture_sha256":hashlib.sha256(radar_raw).hexdigest()}
if __name__=="__main__":
    m,r,o,version=sys.argv[1:]
    output=packet(pathlib.Path(m).read_bytes(),pathlib.Path(r).read_bytes(),dt.datetime.now(dt.timezone.utc),int(version))
    pathlib.Path(o).write_bytes(canonical(output))
    print("Ten current stations, exact canonical packet generated; no editorial approval or synthesis.")
