"""Synthetic sources: never publish or confuse test scores with actual editorial review."""
import datetime as dt, hashlib, json, copy, pathlib, tempfile, unittest
from adaptive import digest, sign, PT, Reject, TOKENS
from adaptive_news_verify import review_candidate
from adaptive_v2 import *
NOW=dt.datetime(2026,12,20,23,59,tzinfo=dt.timezone.utc)
WKEY="writer-fixture-"+("w"*32)
RKEY="review-fixture-"+("r"*32)
OPEN={
 "SOL":"Let's set the tempo before we look across the board.",
 "JUP":"Slushy, take us from the routing desk to the token itself.",
 "BONK":"The meme corner is open; keep the scoreboard in view.",
 "RAY":"From the trading desk, let's focus on the token.",
 "PYTH":"Time to check the oracle corner without making predictions.",
 "PENGU":"No tuxedo required for this quick trip to the iceberg.",
 "JTO":"Let's separate the token from the infrastructure story.",
 "ORCA":"Dive in with me, but leave the trading advice on shore.",
 "HNT":"From the wireless desk, let's look at the market side.",
 "DRIFT":"Skip the weather metaphors and give us the token snapshot."
}
def fixture(news=True,now=NOW):
    tickers=list(NAME)
    snapshot={"source":"CoinGecko","markets":{k:{"updated_at":now.isoformat(),"return_24h_percent":0.8-i/10,"snapshot_return_difference_vs_sol_pp":-i/10,"return_rank_among_available_tokens":i+1,"volume_to_cap_percent":2+i} for i,k in enumerate(tickers)}}
    p={"schema":SCHEMA_V2,"version":10,"run_id":"fixture-v2","writer":"fixture-writer","created_at":(now-dt.timedelta(minutes=5)).isoformat(),"expires_at":(now+dt.timedelta(minutes=30)).isoformat(),"pacific_date":now.astimezone(PT).date().isoformat(),"stations":{},"news":{}}
    for i,k in enumerate(tickers):
        a="Dusty" if i%2 else "Slushy";b="Slushy" if a=="Dusty" else "Dusty"
        p["stations"][k]=[{"speaker":a,"segments":[{"text":OPEN[k]},{"text":{"SOL":"Our benchmark sets the scene for the other stations.","JUP":"The routing service and the token are distinct topics.","BONK":"Memes can make a remarkable radio backdrop.","RAY":"The pool desk handles a different question entirely.","PYTH":"Keep the actual market measure in focus.","PENGU":"Let's leave the costumes to the mascot.","JTO":"The distinction matters for today's conversation.","ORCA":"This dive is about the asset itself.","HNT":"The hardware story belongs in its own segment.","DRIFT":"The exchange story belongs on another desk."}[k]}]},
                         {"speaker":b,"segments":[{"fact":"move"},{"fact":"breadth" if k=="SOL" else ("relative" if k=="JUP" else ("rank" if k=="ORCA" else "relative_signal"))}]}]
    raw={}
    if news:
        nid="fictional-jupiter-news"
        e1="Synthetic fixture: Jupiter published a sample interface announcement for test purposes only."
        e2="Independent fixture text: a fictional report described the Jupiter sample interface announcement."
        def source(url,e):
            raw[url]=("<html><body>"+e+"</body></html>").encode()
            return {"url":url,"published_at":(now-dt.timedelta(hours=1)).isoformat(),"retrieved_at":now.isoformat(),"evidence":e,"content_sha256":hashlib.sha256(raw[url]).hexdigest()}
        p["news"][nid]={"token":"JUP","sentence":"In this fictional fixture, Jupiter announced a sample interface.","event_at":(now-dt.timedelta(hours=2)).isoformat(),"expires_at":(now+dt.timedelta(hours=1)).isoformat(),"primary":source("https://jup.ag/fictional-fixture",e1),"corroboration":source("https://decrypt.co/fictional-fixture",e2)}
        p["stations"]["JUP"][1]["segments"].append({"news":nid})
    assessment={"reviewer":"fixture-reviewer","scores":{k:9.2 for k in TOKENS},"claims_reviewed":True,"news_verified":True}
    return p,snapshot,raw,assessment
class V2Tests(unittest.TestCase):
    def setUp(self):self.p,self.s,self.raw,self.a=fixture()
    def make(self):
        validate_candidate(self.p,NOW)
        a={**self.a,"scripts_sha256":digest(render_v2(self.p,self.s,())),"snapshot_sha256":digest(self.s)}
        return review_candidate(sign(self.p,WKEY),a,RKEY,NOW,self.raw.__getitem__,snapshot=self.s)
    def select(self,r=None,prior=()):return select_v2(sign(self.p,WKEY),r or self.make(),WKEY,RKEY,self.s,NOW,1,prior)
    def test_freeform_and_news(self):
        s,meta=self.select()
        self.assertEqual(10,len(s));self.assertEqual(meta["mode"],"adaptive-v2")
        self.assertTrue(s["SOL"]["dialogue"][0]["text"].startswith(OPEN["SOL"]))
        self.assertIn("fictional fixture",s["JUP"]["dialogue"][1]["text"])
        self.assertEqual(meta["scripts_sha256"],digest(s)); self.assertEqual(1,len(meta["news"]))
    def test_fresh_market_values(self):
        r=self.make(); a,m=self.select(r);self.s["markets"]["SOL"]["return_24h_percent"]=-1.83
        with self.assertRaises(Reject):self.select(r)
        b,n=self.select();self.assertIn("down 1.83 percent",b["SOL"]["dialogue"][1]["text"]);self.assertNotEqual(m["scripts_sha256"],n["scripts_sha256"])
    def test_exact_review_hash_mismatch(self):
        a={**self.a,"scripts_sha256":"0"*64,"snapshot_sha256":digest(self.s)}
        with self.assertRaises(Reject):review_candidate(sign(self.p,WKEY),a,RKEY,NOW,self.raw.__getitem__,snapshot=self.s)
    def test_old_review_schema_rejected(self):
        r=self.make()["payload"];r["schema"]="slushy-radio-independent-review-v2"
        with self.assertRaises(Reject):self.select(sign(r,RKEY))
    def test_expired_exact_review(self):
        r=self.make();later=NOW+dt.timedelta(minutes=16)
        with self.assertRaisesRegex(Reject,"review stale"):verify_review(r,RKEY,self.p,later,WKEY)
    def test_no_news(self):
        self.p,self.s,self.raw,self.a=fixture(False);s,m=self.select();self.assertEqual({},m["news"])
    def test_source_collection_and_independent_refetch(self):
        from adaptive_news_collect import collect
        n=self.p["news"]["fictional-jupiter-news"];descriptor={**n}
        for role in ("primary","corroboration"):
            descriptor[role]={k:v for k,v in n[role].items() if k not in ("retrieved_at","content_sha256")}
        built=collect(descriptor,NOW,self.raw.__getitem__)
        self.assertEqual(n,built)
        count=[]
        def read(u):count.append(u);return self.raw[u]
        review_candidate(sign(self.p,WKEY),{**self.a,"scripts_sha256":digest(render_v2(self.p,self.s,())),"snapshot_sha256":digest(self.s)},RKEY,NOW,read,snapshot=self.s)
        self.assertEqual(2,len(count))
    def test_threshold_inclusive_eight_point_five(self):
        self.a["scores"]["SOL"]=8.5
        self.make()
    def test_compound_fact_coverage(self):
        self.p["stations"]["JUP"][1]["segments"]=[{"fact":"move_relative"},{"news":"fictional-jupiter-news"}]
        scripts,meta=self.select()
        self.assertIn("Solana's return was",scripts["JUP"]["dialogue"][1]["text"])
        self.assertIn("twenty-four hours",scripts["JUP"]["dialogue"][1]["text"])
    def test_duplicate_compound_rejected(self):
        self.p["stations"]["JUP"][1]["segments"]=[{"fact":"move_relative"},{"fact":"relative"},{"news":"fictional-jupiter-news"}]
        with self.assertRaises(Reject):self.make()
    def test_literal_number(self):
        self.p["stations"]["SOL"][0]["segments"][0]["text"]="SOL is up 99 percent."
        with self.assertRaises(Reject):self.make()
    def test_unsafe_text(self):
        self.p["stations"]["SOL"][0]["segments"][0]["text"]="Buy now."
        with self.assertRaises(Reject):self.make()
    def test_mutation_after_review(self):
        r=self.make();self.p["stations"]["SOL"][0]["segments"][0]["text"]="A new opening here."
        with self.assertRaises(Reject):self.select(r)
    def test_same_key(self):
        r=self.make()
        with self.assertRaises(Reject):select_v2(sign(self.p,WKEY),r,WKEY,WKEY,self.s,NOW,1)
    def test_same_identity(self):
        self.a["reviewer"]=self.p["writer"]
        with self.assertRaises(Reject):self.make()
    def test_missing_review(self):
        self.a["claims_reviewed"]=False
        with self.assertRaises(Reject):self.make()
    def test_low_station_score(self):
        self.a["scores"]["DRIFT"]=8.499
        with self.assertRaises(Reject):self.make()
    def test_source_tamper(self):
        u=next(iter(self.raw));self.raw[u]+=b" changed"
        with self.assertRaises(Reject):self.make()
    def test_missing_evidence(self):
        x=self.p["news"]["fictional-jupiter-news"]["primary"];x["evidence"]="This unrelated text is not present on the supplied page."
        with self.assertRaises(Reject):self.make()
    def test_hidden_evidence(self):
        x=self.p["news"]["fictional-jupiter-news"]["primary"];u=x["url"];self.raw[u]=("<script>"+x["evidence"]+"</script>").encode();x["content_sha256"]=hashlib.sha256(self.raw[u]).hexdigest()
        with self.assertRaises(Reject):self.make()
    def test_unapproved_host(self):
        self.p["news"]["fictional-jupiter-news"]["primary"]["url"]="https://127.0.0.1/private"
        with self.assertRaises(Reject):self.make()
    def test_same_source(self):
        n=self.p["news"]["fictional-jupiter-news"];n["corroboration"]=dict(n["primary"])
        with self.assertRaises(Reject):self.make()
    def test_stale_news(self):
        self.p["news"]["fictional-jupiter-news"]["expires_at"]=(NOW-dt.timedelta(seconds=1)).isoformat()
        with self.assertRaises(Reject):self.make()
    def test_daily_repetition(self):
        with self.assertRaises(Reject):self.select(prior=["fictional-jupiter-news"])
    def test_repeated_fingerprint(self):
        with self.assertRaises(Reject):self.select(prior=[news_fingerprint(self.p["news"]["fictional-jupiter-news"])])
    def test_missing_market(self):
        r=self.make();self.s["markets"]["JUP"]["return_24h_percent"]=None
        with self.assertRaises(Reject):self.select(r)
    def test_numeric_gap_budget(self):
        self.p["stations"]["BONK"][1]["segments"]=[{"fact":"move"},{"fact":"relative"}]
        with self.assertRaises(Reject):self.make()
    def test_rank_as_context(self):
        self.p["stations"]["BONK"][1]["segments"]=[{"fact":"move"},{"fact":"rank"}]
        self.select()
    def test_missing_non_sol_context(self):
        self.p["stations"]["BONK"][1]["segments"]=[{"fact":"move"}]
        with self.assertRaises(Reject):self.make()
    def test_relative_signal(self):
        self.p["stations"]["BONK"][1]["segments"]=[{"fact":"move"},{"fact":"relative_signal"}]
        scripts,_=self.select()
        self.assertIn("behind Solana",scripts["BONK"]["dialogue"][1]["text"])
        self.assertNotIn("percentage points",scripts["BONK"]["dialogue"][1]["text"])
    def test_market_volume_context(self):
        self.p["stations"]["BONK"][1]["segments"]=[{"fact":"move"},{"fact":"market_volume"}]
        self.s["markets"]["BONK"]["volume_24h_usd"]=1_230_000
        scripts,_=self.select()
        self.assertIn("1.2 million dollars",scripts["BONK"]["dialogue"][1]["text"])
    def test_stale_onchain(self):
        self.p["stations"]["BONK"][1]["segments"]=[{"fact":"move"},{"fact":"dex"}]
        self.s["onchain"]={"tokens":{"BONK":{"dex_volume_24h_usd":100000,"retrieved_at":(NOW-dt.timedelta(minutes=16)).isoformat()}}}
        with self.assertRaises(Reject):self.select()
        self.s["onchain"]["tokens"]["BONK"]["retrieved_at"]=NOW.isoformat()
        self.select()
    def test_small_move(self):
        self.assertEqual(move(0.001),"up by less than one hundredth of a percent")
    def test_missing_fact(self):
        self.p["stations"]["SOL"][1]["segments"].pop()
        with self.assertRaises(Reject):self.make()
    def test_unknown_fact(self):
        self.p["stations"]["SOL"][1]["segments"].append({"fact":"invented"})
        with self.assertRaises(Reject):self.make()
    def test_wrong_news_token(self):
        self.p["stations"]["JUP"][1]["segments"].pop();self.p["stations"]["SOL"][1]["segments"].append({"news":"fictional-jupiter-news"})
        with self.assertRaises(Reject):self.make()
    def test_unreviewed_news(self):
        self.a["news_verified"]=False
        with self.assertRaises(Reject):self.make()
    def test_unsigned_fake_review(self):
        r=self.make();r["payload"]["scores"]["SOL"]=10
        with self.assertRaises(Reject):self.select(r)
    def test_fallback(self):
        from test_adaptive import fixture as old_fixture
        base,_,_=old_fixture(False)
        s,m=choose_v2(base,self.s,NOW,enabled=True,writer_key=WKEY,review_key=RKEY,candidate_path="/no-file",review_path="/no-file")
        self.assertEqual(m["mode"],"legacy-fallback");self.assertEqual(s,base)
class V2Publisher(unittest.TestCase):
    def setUp(self):
        from unittest.mock import patch
        self.patch=patch;self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name);(self.root/"editorial").mkdir();(self.root/"briefings").mkdir()
        import shutil
        self.pub=self.root/"editorial/daily_radio.py";shutil.copyfile(pathlib.Path(__file__).with_name("daily_radio.py"),self.pub)
        now=dt.datetime.now(dt.timezone.utc)
        self.p,self.snap,self.raw,self.ass=fixture(True,now)
        for k,v in self.snap["markets"].items():v["name"]=NAME[k]
        candidate=sign(self.p,WKEY)
        review=review_candidate(candidate,{**self.ass,"scripts_sha256":digest(render_v2(self.p,self.snap,())),"snapshot_sha256":digest(self.snap)},RKEY,now,self.raw.__getitem__,snapshot=self.snap)
        self.c=self.root/"candidate.json";self.c.write_text(json.dumps(candidate))
        self.r=self.root/"review.json";self.r.write_text(json.dumps(review))
        self.f=self.root/"snapshot.json";self.f.write_text(json.dumps(self.snap))
        self.prior=self.root/"briefings/manifest.json";self.prior.write_text(json.dumps({k:{} for k in TOKENS}))
    def publisher(self,forbid_redundant_fetch=False,public_keys=None):
        import os, runpy, market_intelligence, onchain, adaptive
        env={"GENERATE_AUDIO":"false","SLUSHY_EDITORIAL_ENABLED":"true","SLUSHY_EDITORIAL_V2_ENABLED":"true","SLUSHY_EDITORIAL_V2_CANDIDATE_PATH":str(self.c),"SLUSHY_EDITORIAL_V2_REVIEW_PATH":str(self.r),"SLUSHY_EDITORIAL_V2_SNAPSHOT_PATH":str(self.f),"SLUSHY_EDITORIAL_HMAC_KEY":WKEY,"SLUSHY_EDITORIAL_REVIEW_HMAC_KEY":RKEY}
        # An empty PATH still finds /usr/bin/openssl on Linux, but nothing on Windows. Keep only what locating it needs.
        env.update({k:os.environ[k] for k in ("PATH","SYSTEMROOT") if k in os.environ})
        if public_keys:env.update({"SLUSHY_EDITORIAL_V2_REQUIRE_PUBLIC_KEYS":"true","SLUSHY_EDITORIAL_V2_WRITER_PUBLIC_KEY":public_keys[0],"SLUSHY_EDITORIAL_V2_REVIEWER_PUBLIC_KEY":public_keys[1]})
        with self.patch.dict(os.environ,env,clear=True),self.patch.object(market_intelligence,"collect",return_value=self.snap,side_effect=AssertionError("redundant market request") if forbid_redundant_fetch else None),self.patch.object(onchain,"collect_onchain",return_value=({},{}),side_effect=AssertionError("redundant onchain request") if forbid_redundant_fetch else None),self.patch("urllib.request.urlopen",side_effect=AssertionError("network blocked")),self.patch.object(adaptive,"reserve_paid_attempt",side_effect=AssertionError("paid reservation blocked")):
            with self.assertRaises(SystemExit) as ex:runpy.run_path(str(self.pub),run_name="__main__")
            self.assertEqual(0,ex.exception.code)
        out=self.root/"daily-output";self.assertFalse((out/"manifest.json").exists());self.assertEqual([],list(out.glob("*.mp3")))
        return json.loads((out/"adaptive-provenance.json").read_text()),json.loads((out/"scripts.json").read_text())
    def test_public_keys_require_real_signatures_and_accept_exact_snapshot(self):
        import base64, subprocess
        from adaptive import canonical
        keys=[]
        for i, path in enumerate((self.c,self.r)):
            private=self.root/f"fixture-{i}.pem"; data=self.root/f"fixture-{i}.json"
            subprocess.check_call(["openssl","genpkey","-algorithm","Ed25519","-out",str(private)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            pub=subprocess.check_output(["openssl","pkey","-in",str(private),"-pubout","-outform","DER"])
            payload=json.loads(path.read_text())["payload"];data.write_bytes(canonical(payload))
            signature=subprocess.check_output(["openssl","pkeyutl","-sign","-rawin","-inkey",str(private),"-in",str(data)])
            path.write_text(json.dumps({"payload":payload,"ed25519_signature":base64.b64encode(signature).decode()}))
            keys.append("ed25519:"+base64.b64encode(pub).decode())
        meta,scripts=self.publisher(forbid_redundant_fetch=True,public_keys=keys)
        self.assertEqual("adaptive-v2",meta["mode"]);self.assertEqual(10,len(scripts))
        bad=json.loads(self.r.read_text());bad["payload"]["scores"]["SOL"]=9.99;self.r.write_text(json.dumps(bad))
        meta,_=self.publisher(public_keys=keys);self.assertEqual("legacy-fallback",meta["mode"])
    def test_public_key_mode_rejects_hmac(self):
        meta,_=self.publisher(public_keys=["ed25519:missing","ed25519:invalid"])
        self.assertEqual("legacy-fallback",meta["mode"])
    def test_real_publisher_v2(self):
        meta,scripts=self.publisher();self.assertEqual("adaptive-v2",meta["mode"]);self.assertEqual(10,len(scripts));self.assertEqual(meta["scripts_sha256"],digest(scripts));self.assertEqual(1,len(meta["news"]))
    def test_reviewed_handoff_survives_provider_outage(self):
        meta,scripts=self.publisher(forbid_redundant_fetch=True);self.assertEqual("adaptive-v2",meta["mode"]);self.assertEqual(10,len(scripts))
    def test_changed_market_exact_review_actual_fallback(self):
        self.snap["markets"]["SOL"]["return_24h_percent"]=-1.23
        self.f.write_text(json.dumps(self.snap))
        meta,scripts=self.publisher();self.assertEqual("legacy-fallback",meta["mode"]);self.assertEqual(10,len(scripts))
    def test_separately_fetched_market_does_not_replace_reviewed_snapshot(self):
        self.snap["markets"]["SOL"]["return_24h_percent"]=-1.23
        meta,scripts=self.publisher();self.assertEqual("adaptive-v2",meta["mode"]);self.assertEqual(meta["facts_sha256"],meta["reviewed_snapshot_sha256"])
        self.assertEqual(digest(json.loads((self.root/"daily-output/facts.json").read_text())),meta["facts_sha256"])
    def test_missing_reviewed_snapshot_falls_back(self):
        self.f.unlink();meta,_=self.publisher();self.assertEqual("legacy-fallback",meta["mode"])
    def test_rejection_reason_is_logged_without_paths(self):
        import contextlib, io
        for change,reason in ((lambda:self.r.write_text("{}"),"schema mismatch"),(self.f.unlink,"FileNotFoundError")):
            change();log=io.StringIO()
            with contextlib.redirect_stdout(log):self.publisher()
            self.assertIn("V2.3 handoff not used: "+reason+"\n",log.getvalue());self.assertNotIn(str(self.root),log.getvalue())
    def test_unrendered_snapshot_change_falls_back(self):
        s=json.loads(self.f.read_text());s["unreviewed_extra"]="changed";self.f.write_text(json.dumps(s))
        meta,_=self.publisher();self.assertEqual("legacy-fallback",meta["mode"])
    def test_deeply_nested_handoff_files_fall_back(self):
        for path in (self.c,self.r,self.f):
            with self.subTest(path.name):
                keep=path.read_bytes();path.write_text("["*20000+"]"*20000)
                meta,scripts=self.publisher();self.assertEqual("legacy-fallback",meta["mode"]);self.assertEqual(10,len(scripts))
                path.write_bytes(keep)
    def test_reviewed_snapshot_with_null_onchain_publishes(self):
        now=dt.datetime.now(dt.timezone.utc);self.snap["onchain"]=None;candidate=json.loads(self.c.read_text())
        review=review_candidate(candidate,{**self.ass,"scripts_sha256":digest(render_v2(self.p,self.snap,())),"snapshot_sha256":digest(self.snap)},RKEY,now,self.raw.__getitem__,snapshot=self.snap)
        self.r.write_text(json.dumps(review));self.f.write_text(json.dumps(self.snap))
        meta,scripts=self.publisher(forbid_redundant_fetch=True);self.assertEqual("adaptive-v2",meta["mode"]);self.assertEqual(10,len(scripts))
    def test_bad_review_actual_fallback(self):
        self.r.write_text("{}");meta,s=self.publisher();self.assertEqual("legacy-fallback",meta["mode"]);self.assertEqual(10,len(s))
    def test_repeat_news_actual_fallback(self):
        prior={k:{"editorial":{"news":{"fictional-jupiter-news":{"fingerprint":news_fingerprint(self.p["news"]["fictional-jupiter-news"])}}}} for k in TOKENS};self.prior.write_text(json.dumps(prior))
        meta,_=self.publisher();self.assertEqual("legacy-fallback",meta["mode"])
    def test_missing_prior_manifest_fallback(self):
        self.prior.unlink();meta,_=self.publisher();self.assertEqual("legacy-fallback",meta["mode"])
if __name__=="__main__":unittest.main()
