"""Private worker adapter for the existing radio-excellence-lab queue.

Consumes a fresh Mission Control read export plus an explicitly structured candidate packet.
Does NOT trust or extract approval from prose, commit anything, or provision credentials.
"""
import argparse, datetime as dt, os, pathlib, tempfile
from adaptive import read_json, strict_keys, sign, verified, canonical, iso, Reject

def prepare(queue, packet, key, now, enabled=False):
    if not enabled: raise Reject("worker release not authorized")
    strict_keys(packet,("queue_id","queue_revision","queue_updated","policy"))
    if packet["queue_id"]!="radio-excellence-lab": raise Reject("wrong queue")
    if type(queue.get("revision")) is not int or packet["queue_revision"]!=queue["revision"]: raise Reject("stale queue revision")
    items=[i for i in queue["state"]["items"] if i.get("id")==packet["queue_id"]]
    if len(items)!=1 or items[0]["updated"]!=packet["queue_updated"]: raise Reject("queue item changed or missing")
    if not 0<=(now-iso(items[0]["updated"])).total_seconds()<=86400: raise Reject("queue read stale")
    if packet["policy"]["version"]!=queue["revision"]: raise Reject("version must match queue revision")
    env=sign(packet["policy"],key)
    from adaptive_v2 import SCHEMA_V2, validate_candidate
    if packet["policy"].get("schema")==SCHEMA_V2: validate_candidate(packet["policy"],now,1)
    else: verified(env,key,now,1)
    return env

def main():
    p=argparse.ArgumentParser();p.add_argument("queue_export");p.add_argument("packet");p.add_argument("output")
    a=p.parse_args()
    env=prepare(read_json(a.queue_export,4*1024*1024),read_json(a.packet),
                os.environ["SLUSHY_EDITORIAL_HMAC_KEY"],dt.datetime.now(dt.timezone.utc),
                enabled=os.getenv("SLUSHY_MC_EDITORIAL_RELEASE_AUTHORIZED")=="true")
    dest=pathlib.Path(a.output);dest.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as f:
        f.write(canonical(env)+b"\n");temp=f.name
    os.replace(temp,dest)
    print("Validated candidate handoff:",env["payload"]["run_id"])
if __name__=="__main__":main()
