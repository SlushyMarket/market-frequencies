"""Collect preliminary evidence hashes; no signing, news eligibility or publishing."""
import argparse, datetime as dt, os, pathlib, tempfile
from adaptive import read_json, canonical, strict_keys, Reject, TOKENS
from adaptive_news_verify import capture_source
def collect(descriptor,now,fetcher=None):
    strict_keys(descriptor,("token","sentence","event_at","expires_at","primary","corroboration"))
    if descriptor["token"] not in TOKENS:raise Reject("unknown token")
    result=dict(descriptor)
    for role in ("primary","corroboration"):
        args=(descriptor["token"],role,descriptor[role],now)
        result[role]=capture_source(*args) if fetcher is None else capture_source(*args,fetcher)
    return result
def main():
    p=argparse.ArgumentParser();p.add_argument("descriptor");p.add_argument("output");a=p.parse_args()
    result=collect(read_json(a.descriptor),dt.datetime.now(dt.timezone.utc))
    dest=pathlib.Path(a.output);dest.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as f:f.write(canonical(result)+b"\n");temp=f.name
    os.replace(temp,dest)
    print("Preliminary evidence captured; independent review still required")
if __name__=="__main__":main()
