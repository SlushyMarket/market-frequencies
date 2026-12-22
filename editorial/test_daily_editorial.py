import copy,datetime as dt,json,os,pathlib,runpy,secrets,unittest
from unittest.mock import patch
import adaptive, adaptive_v2, market_intelligence, onchain
from adaptive_news_verify import review_candidate
from daily_editorial import make_candidate,assessment_request,assessment_from_verdict
from test_adaptive_integration import PublisherDryRun

FIXTURE=pathlib.Path(__file__).parent/"fixtures"/"dec22_2026_facts.json"

def fixture(now=None):
    s=json.loads(FIXTURE.read_text())
    original=dt.datetime.fromisoformat(s["retrieved_at"])
    if now is None:return s,original
    # Synthetic clock shift for regression only, never live source evidence.
    s["retrieved_at"]=now.isoformat()
    for r in s["markets"].values():r["updated_at"]=now.isoformat()
    for r in s["onchain"]["tokens"].values():
        if r:r["retrieved_at"]=now.isoformat()
    return s,now

def test_verdict(request):
    # Structural fixture only. No independent rating, no release authorization.
    return {k:request[k] for k in ("candidate_sha256","snapshot_sha256","scripts_sha256")} | {
       "scores":{k:9 for k in adaptive.TOKENS},"hard_blockers":[],
       "claims_reviewed":True,"news_verified":True}

class DailyWriterTests(unittest.TestCase):
    def test_dec22_exact_replay(self):
        s,now=fixture(); p,rendered=make_candidate(s,now,1,"fixture")
        self.assertEqual(set(rendered),adaptive.TOKENS)
        self.assertEqual(rendered,adaptive_v2.render_v2(p,s,()))
        self.assertLessEqual(adaptive.char_count(rendered),adaptive.MAX_CHARS)
        self.assertEqual({len(x["dialogue"]) for x in rendered.values()},{2,3})
        self.assertTrue(all(k in p["stations"] for k in adaptive.TOKENS))
    def test_daily_format_rotation(self):
        _,t=fixture(); seen=set()
        for i in range(4):
            s,now=fixture(t+dt.timedelta(days=i));p,rendered=make_candidate(s,now,i+1)
            seen.add(adaptive.digest(p["stations"]))
        self.assertEqual(len(seen),4)
    def test_missing_chain_never_invents_chain_claim(self):
        s,t=fixture();s.pop("onchain");p,_=make_candidate(s,t,1)
        self.assertFalse(any(seg.get("fact") in ("dex","liquidity","buy_share") for x in p["stations"].values() for turn in x for seg in turn["segments"]))
    def test_stale_source_is_rejected(self):
        s,t=fixture()
        with self.assertRaises(adaptive.Reject):make_candidate(s,t+dt.timedelta(minutes=20),1)
    def test_exact_independent_verdict_boundary(self):
        s,t=fixture();p,scripts=make_candidate(s,t,1);req=assessment_request(p,s,scripts)
        v=test_verdict(req)
        for mutation in ("low","hash","blocker","claims","news","missing","same_role"):
            x=copy.deepcopy(v);reviewer="fixture-independent-review"
            if mutation=="low":x["scores"]["SOL"]=8.499
            if mutation=="hash":x["snapshot_sha256"]="0"*64
            if mutation=="blocker":x["hard_blockers"]=["unsupported claim"]
            if mutation=="claims":x["claims_reviewed"]=False
            if mutation=="news":x["news_verified"]=False
            if mutation=="missing":del x["scores"]["SOL"]
            if mutation=="same_role":reviewer=p["writer"]
            with self.subTest(mutation=mutation),self.assertRaises(adaptive.Reject):
                assessment_from_verdict(x,req,reviewer)
        a=assessment_from_verdict(v,req,"fixture-independent-review")
        self.assertEqual(a["scores"]["SOL"],9)
    def test_reviewed_snapshot_bypasses_second_provider_call(self):
        h=PublisherDryRun();h.setUp();self.addCleanup(h.doCleanups)
        s,t=fixture(dt.datetime.now(dt.timezone.utc))
        p,scripts=make_candidate(s,t,1)
        w,r=secrets.token_hex(32),secrets.token_hex(32)
        signed=adaptive.sign(p,w)
        req=assessment_request(p,s,scripts)
        review=review_candidate(signed,assessment_from_verdict(test_verdict(req),req,"fixture-review"),r,t,snapshot=s)
        paths={}
        for k,v in (("CANDIDATE",signed),("REVIEW",review),("SNAPSHOT",s)):
            f=h.root/(k+".json");f.write_text(json.dumps(v));paths["SLUSHY_EDITORIAL_V2_"+k+"_PATH"]=str(f)
        env=paths|{"GENERATE_AUDIO":"false","SLUSHY_EDITORIAL_ENABLED":"true","SLUSHY_EDITORIAL_V2_ENABLED":"true","SLUSHY_EDITORIAL_HMAC_KEY":w,"SLUSHY_EDITORIAL_REVIEW_HMAC_KEY":r}
        with patch.dict(os.environ,env,clear=True),patch.object(market_intelligence,"collect",side_effect=AssertionError("redundant market call")),patch.object(onchain,"collect_onchain",side_effect=AssertionError("redundant chain call")),patch("urllib.request.urlopen",side_effect=AssertionError("network forbidden")),patch.object(adaptive,"reserve_paid_attempt",side_effect=AssertionError("reservation forbidden")):
            with self.assertRaises(SystemExit) as e:runpy.run_path(str(h.publisher),run_name="__main__")
        self.assertEqual(e.exception.code,0)
        out=h.root/"daily-output"
        self.assertEqual(json.loads((out/"scripts.json").read_text()),scripts)
        self.assertEqual(json.loads((out/"adaptive-provenance.json").read_text())["mode"],"adaptive-v2")
        self.assertFalse((out/"manifest.json").exists())
        self.assertFalse(list(out.glob("*.mp3")))
if __name__=="__main__":unittest.main()
