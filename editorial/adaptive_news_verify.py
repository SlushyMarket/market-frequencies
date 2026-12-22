"""Independent reviewer worker; retrieves exact approved HTTPS articles, extracts
visible text, verifies evidence passages/content hashes, and signs exact V2 payload.
Never execute source text. Semantic claim/source independence still requires reviewer.
"""
import argparse, datetime as dt, hashlib, json, os, pathlib, re, tempfile, urllib.request
from html.parser import HTMLParser
from adaptive import read_json, digest, sign, strict_keys, canonical, Reject, iso
from adaptive_v2 import verify_envelope, validate_candidate, verify_review, PRIMARY, SECONDARY, allowed_domain, render_v2, require_fresh_facts
LIMIT=2*1024*1024
class Visible(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","template","noscript"):self.skip+=1
    def handle_endtag(self,tag):
        if tag in ("script","style","template","noscript") and self.skip:self.skip-=1
    def handle_data(self,data):
        if not self.skip:self.parts.append(data)
def normalized(t):return " ".join(t.split()).casefold()
def visible(raw):
    parser=Visible();parser.feed(raw.decode("utf-8",errors="replace"));return normalized(" ".join(parser.parts))
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def fetch(url):
    # Caller checks trusted source whitelist first. No redirects or proxies configured.
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
    req=urllib.request.Request(url,headers={"User-Agent":"SlushyMarkets-Editorial-Source-Check/2","Accept":"text/html,text/plain","Accept-Encoding":"identity"})
    with opener.open(req,timeout=12) as r:
        if r.geturl()!=url or r.status!=200 or r.headers.get_content_type() not in ("text/html","text/plain"):raise Reject("source response")
        raw=r.read(LIMIT+1)
    if len(raw)>LIMIT or not raw:raise Reject("source size")
    return raw
def capture_source(token, role, descriptor, now, fetcher=fetch):
    """Writer's initial evidence pass; the reviewer later fetches independently."""
    strict_keys(descriptor,("url","published_at","evidence"))
    allowed_domain(descriptor["url"],PRIMARY[token] if role=="primary" else SECONDARY)
    raw=fetcher(descriptor["url"])
    if type(raw) is not bytes or not 0<len(raw)<=LIMIT:raise Reject("source size")
    if normalized(descriptor["evidence"]) not in visible(raw):raise Reject("evidence not present")
    return {**descriptor,"retrieved_at":now.isoformat(),"content_sha256":hashlib.sha256(raw).hexdigest()}

def check_sources(p,fetcher=fetch):
    for item in p["news"].values():
        for typ,hosts in (("primary",PRIMARY[item["token"]]),("corroboration",SECONDARY)):
            s=item[typ];allowed_domain(s["url"],hosts)
            raw=fetcher(s["url"])
            if type(raw) is not bytes or not 0<len(raw)<=LIMIT or hashlib.sha256(raw).hexdigest()!=s["content_sha256"]:raise Reject("source content changed or hash mismatch")
            if normalized(s["evidence"]) not in visible(raw):raise Reject("evidence not present in visible source")
def review_candidate(writer_env,assessment,review_key,now,fetcher=fetch,*,snapshot):
    # Reviewer needs no candidate signing key. Publisher verifies both independent envelopes.
    strict_keys(writer_env,("payload","hmac_sha256"))
    p=validate_candidate(writer_env["payload"],now)
    strict_keys(assessment,("reviewer","scores","claims_reviewed","news_verified","scripts_sha256","snapshot_sha256"))
    require_fresh_facts(p,snapshot,now)
    scripts=render_v2(p,snapshot,())
    if digest(scripts)!=assessment["scripts_sha256"] or digest(snapshot)!=assessment["snapshot_sha256"]:raise Reject("review evidence changed")
    evidence_times=[iso(m["updated_at"]) for m in snapshot["markets"].values()]
    for token,turns in p["stations"].items():
        if any(part.get("fact") in ("dex","liquidity","buy_share") for turn in turns for part in turn["segments"]):
            evidence_times.append(iso(snapshot["onchain"]["tokens"][token]["retrieved_at"]))
    snapshot_at=min(evidence_times).isoformat()
    # independent reviewer must actually review meaning, sponsorship/syndication, event date and text.
    check_sources(p,fetcher)
    r={"schema":"slushy-radio-independent-exact-review-v2.3","candidate_sha256":digest(p),"snapshot_sha256":assessment["snapshot_sha256"],"snapshot_at":snapshot_at,"scripts_sha256":assessment["scripts_sha256"],"reviewer":assessment["reviewer"],
       "method":"independent-text-and-source-review","reviewed_at":now.isoformat(),"scores":assessment["scores"],
       "news_sha256":{k:digest(v) for k,v in p["news"].items()},"claims_reviewed":assessment["claims_reviewed"],"news_verified":assessment["news_verified"]}
    env=sign(r,review_key)
    verify_review(env,review_key,p,now,None)
    return env
def main():
    p=argparse.ArgumentParser();p.add_argument("candidate");p.add_argument("assessment");p.add_argument("snapshot");p.add_argument("output");a=p.parse_args()
    if os.getenv("SLUSHY_INDEPENDENT_REVIEW_AUTHORIZED")!="true":raise Reject("review worker not authorized")
    env=review_candidate(read_json(a.candidate,65536),read_json(a.assessment),os.environ["SLUSHY_EDITORIAL_REVIEW_HMAC_KEY"],dt.datetime.now(dt.timezone.utc),snapshot=read_json(a.snapshot,65536))
    dest=pathlib.Path(a.output);dest.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as f:f.write(canonical(env)+b"\n");temp=f.name
    os.replace(temp,dest)
    print("Independent review envelope generated; no upload or synthesis")
if __name__=="__main__":main()
