"""Mission Control worker CLI. Input is a reviewed data-only plan, not code.
Keep the HMAC secret in a protected worker credential, never the queue or repository.
The caller handles authorized publication of the result to a separate data repository.
"""
import argparse, datetime as dt, json, os, pathlib, tempfile
from adaptive import read_json, sign, verified, canonical, PT, SCHEMA
def main():
    p=argparse.ArgumentParser()
    p.add_argument("plan"); p.add_argument("output")
    p.add_argument("--approved-fallback",action="store_true")
    a=p.parse_args()
    now=dt.datetime.now(dt.timezone.utc)
    payload=read_json(a.plan)
    key=os.environ["SLUSHY_EDITORIAL_APPROVED_HMAC_KEY" if a.approved_fallback else "SLUSHY_EDITORIAL_HMAC_KEY"]
    envelope=sign(payload,key)
    verified(envelope,key,now,1,approved_fallback=a.approved_fallback)
    dest=pathlib.Path(a.output)
    dest.parent.mkdir(parents=True,exist_ok=True)
    # Atomic write; no upload or credentials printed.
    with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as f:
        f.write(canonical(envelope)+b"\n"); temp=f.name
    os.replace(temp,dest)
    print("Validated signed policy:",payload["run_id"],payload["version"])
if __name__=="__main__": main()
