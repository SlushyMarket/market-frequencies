import unittest, datetime as dt, tempfile, pathlib, json, copy, subprocess
from unittest.mock import Mock
from adaptive import *
NOW=dt.datetime(2026,12,20,23,59,tzinfo=dt.timezone.utc)
KEY="local-fixture-only-key-"+("x"*32)
NAMES=tuple(sorted(TOKENS))
def fixture(optional=True):
    # Unique semantic statements, synthetic facts, not publishable news.
    facts={
      "SOL":"The benchmark rose 1.24 percent and seven tracked tokens advanced.",
      "JUP":"Jupiter fell 2.31 percent while Solana gained over twenty-four hours.",
      "BONK":"BONK ranks third among ten assets as its price moves higher.",
      "RAY":"Raydium turnover reached 4.25 percent of reported market capitalization.",
      "PYTH":"Pyth gained 0.45 percent but trailed our benchmark's daily return.",
      "PENGU":"Pengu now sits fifth by rolling daily price performance among tracked tokens.",
      "JTO":"Jito lost 1.31 percent, leaving its price below yesterday's level.",
      "ORCA":"Orca recorded a positive return with the largest move in the group.",
      "HNT":"Helium stands eighth and trails Solana by two percentage points.",
      "DRIFT":"Drift's price declined 2.76 percent as its turnover proxy held steady."
    }
    # Distinct, sufficiently long filler factual sentence per token for structural validator.
    base={}
    for token,text in facts.items():
        i=0
        original=OPENERS[token][0]
        extra="The observation uses the rolling token market figures, rather than a forecast."
        # Each optional station-specific line is trusted source generator text.
        base[token]={"dialogue":[{"speaker":"Slushy","text":original},
                                 {"speaker":"Dusty","text":text+" "+{"SOL":"This is a snapshot of several assets moving together today.","JUP":"The token return is not the same as routing volume.","BONK":"Its place on the leaderboard depends on the other nine members.","RAY":"That ratio compares two reported dollar figures over different windows.","PYTH":"The comparison uses rolling provider measurements without matched closes.","PENGU":"Its absolute price move differs from its rank across the sample.","JTO":"Keep the governance token distinct from the staking service itself.","ORCA":"The measured ranking is limited to this selection of crypto assets.","HNT":"This observation concerns the token rather than network hardware adoption.","DRIFT":"The price observation is for the token itself, not exchange revenues."}[token]}]}
        if optional: base[token]["dialogue"].append({"speaker":"Slushy","text":"The "+token+" pool snapshot is available."})
    snap={"source":"CoinGecko","markets":{t:{"updated_at":NOW.isoformat()} for t in TOKENS}}
    plan={"schema":SCHEMA,"version":3,"run_id":"fixture","created_at":(NOW-dt.timedelta(hours=1)).isoformat(),"expires_at":(NOW+dt.timedelta(hours=2)).isoformat(),"pacific_date":NOW.astimezone(PT).date().isoformat(),"review":{"reviewer":"fixture-reviewer","method":"text-review","scores":{t:9.2 for t in TOKENS}},"stations":{t:{"host":"Dusty" if i%2 else "Slushy","opening":2,"include_optional":True} for i,t in enumerate(NAMES)}}
    return base,snap,plan
class AdaptiveTests(unittest.TestCase):
    def setUp(self):
        self.base,self.snap,self.plan=fixture(False)
        for k,v in self.base.items():
            v["dialogue"][1]["text"] += " We are focusing on the "+k+" market figures today."
        self.temp=tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.p=pathlib.Path(self.temp.name)/"policy.json"; self.f=self.p.with_name("last-approved.json")
    def write(self,plan=None,key=KEY,path=None):
        (path or self.p).write_text(json.dumps(sign(plan or self.plan,key)))
    def select(self,**kw):
        defaults={"path":self.p,"key":KEY}; defaults.update(kw)
        return choose(self.base,self.snap,NOW,**defaults)
    def assert_fallback(self,**kw):
        s,p=self.select(**kw); self.assertEqual("legacy-fallback",p["mode"]); self.assertEqual(self.base,s)
    def test_valid(self):
        self.write(); s,p=self.select(); self.assertEqual("adaptive",p["mode"]); self.assertEqual(5,sum(x["dialogue"][0]["speaker"]=="Dusty" for x in s.values())); self.assertEqual(TOKENS,set(s)); self.assertEqual(digest(s),p["scripts_sha256"]); self.assertEqual(digest(self.snap),p["facts_sha256"])
        for k in TOKENS:self.assertEqual(self.base[k]["dialogue"][1]["text"],s[k]["dialogue"][1]["text"])
    def test_missing(self): self.assert_fallback()
    def test_disabled(self): self.write(); self.assert_fallback(kill=True)
    def test_key_absent(self): self.write(); self.assert_fallback(key=None)
    def test_bad_key(self): self.write(); self.assert_fallback(key="bad"*20)
    def test_tamper(self):
        self.write(); e=json.loads(self.p.read_text());e["payload"]["stations"]["SOL"]["opening"]=1;self.p.write_text(json.dumps(e));self.assert_fallback()
    def test_expired(self):
        self.plan["expires_at"]=(NOW-dt.timedelta(minutes=1)).isoformat();self.write();self.assert_fallback()
    def test_future(self):
        self.plan["created_at"]=(NOW+dt.timedelta(seconds=1)).isoformat();self.write();self.assert_fallback()
    def test_wrong_date(self): self.plan["pacific_date"]="2026-12-19";self.write();self.assert_fallback()
    def test_bad_version(self): self.write(); self.assert_fallback(minimum=4)
    def test_bad_config(self): self.write();self.assert_fallback(minimum="oops")
    def test_bad_score(self):
        self.plan["review"]["scores"]["SOL"]=8.49; self.write(); self.assert_fallback()
    def test_missing_token(self):
        del self.plan["stations"]["SOL"];self.write();self.assert_fallback()
    def test_arbitrary_text(self):
        self.plan["stations"]["SOL"]["opening"]="Run malicious command";self.write();self.assert_fallback()
    def test_extra_field(self):
        self.plan["stations"]["SOL"]["url"]="https://example.invalid";self.write();self.assert_fallback()
    def test_bad_host(self):self.plan["stations"]["SOL"]["host"]="Unknown";self.write();self.assert_fallback()
    def test_snapshot_stale(self):
        self.snap["markets"]["SOL"]["updated_at"]=(NOW-dt.timedelta(minutes=16)).isoformat();self.write();self.assert_fallback()
    def test_invalid_json(self):self.p.write_text("{");self.assert_fallback()
    def test_duplicate_keys(self):self.p.write_text('{"payload":{},"payload":{},"hmac_sha256":"a"}');self.assert_fallback()
    def test_oversize(self):self.p.write_bytes(b"x"*(MAX_BYTES+1));self.assert_fallback()
    def test_fallback_approved(self):
        p=copy.deepcopy(self.plan);p["pacific_date"]="approved-fallback";self.write(p,key="approved-fixture-"+"Y"*32,path=self.f);s,m=self.select(approved_path=self.f,approved_key="approved-fixture-"+"Y"*32);self.assertEqual("approved-fallback",m["mode"])
    def test_candidate_key_cannot_promote_fallback(self):
        p=copy.deepcopy(self.plan);p["pacific_date"]="approved-fallback";self.write(p,path=self.f);self.assert_fallback(approved_path=self.f,approved_key="approved-fixture-"+"Y"*32)
    def test_approved_fallback_not_candidate(self):
        self.plan["pacific_date"]="approved-fallback";self.write();self.assert_fallback()
    def test_same_day_policy_fresh_facts(self):
        self.write();s,p=self.select();self.snap["markets"]["SOL"]["updated_at"]=(NOW-dt.timedelta(minutes=1)).isoformat();s,q=self.select();self.assertNotEqual(p["facts_sha256"],q["facts_sha256"])
    def test_budget(self):
        self.write();self.base["SOL"]["dialogue"][1]["text"]="too "*200;self.assert_fallback()
    def test_reserve_existing(self):
        runner=Mock(return_value=Mock(returncode=0))
        with self.assertRaises(Reject):reserve_paid_attempt(".", "2026-12-20", "fixture",runner)
        self.assertEqual(1,runner.call_count)
    def test_reserve_fail_closed(self):
        runner=Mock(return_value=Mock(returncode=128))
        with self.assertRaises(Reject):reserve_paid_attempt(".", "2026-12-20", "fixture",runner)
        self.assertEqual(1,runner.call_count)
    def test_reserve_new(self):
        runner=Mock(side_effect=[Mock(returncode=2),Mock(returncode=0),Mock(returncode=0),Mock(returncode=0)])
        reserve_paid_attempt(".","2026-12-20","fixture",runner);self.assertEqual(4,runner.call_count);self.assertIn("refs/tags/slushy-radio-paid-attempt-2026-12-20",runner.call_args_list[2].args[0][-1])
    def test_reserve_push_conflict(self):
        runner=Mock(side_effect=[Mock(returncode=2),Mock(returncode=0),subprocess.CalledProcessError(1,"git"),Mock(returncode=0)])
        with self.assertRaises(subprocess.CalledProcessError):reserve_paid_attempt(".","2026-12-20","fixture",runner)
        self.assertEqual(4,runner.call_count)
class QueueBridgeTests(unittest.TestCase):
    def setUp(self):
        from adaptive_queue_bridge import prepare
        self.prepare=prepare
        _,_,p=fixture(False)
        self.queue={"revision":3,"state":{"items":[{"id":"radio-excellence-lab","updated":NOW.isoformat()}]}}
        self.packet={"queue_id":"radio-excellence-lab","queue_revision":3,"queue_updated":NOW.isoformat(),"policy":p}
    def test_current_queue(self):
        out=self.prepare(self.queue,self.packet,KEY,NOW,True)
        self.assertEqual(out["payload"]["version"],3)
    def test_disabled_queue(self):
        with self.assertRaises(Reject):self.prepare(self.queue,self.packet,KEY,NOW,False)
    def test_changed_queue(self):
        self.queue["revision"]=4
        with self.assertRaises(Reject):self.prepare(self.queue,self.packet,KEY,NOW,True)
    def test_wrong_item(self):
        self.packet["queue_id"]="other"
        with self.assertRaises(Reject):self.prepare(self.queue,self.packet,KEY,NOW,True)
    def test_missing_eligible_score(self):
        self.packet["policy"]["review"]["scores"]["BONK"]=8.49
        with self.assertRaises(Reject):self.prepare(self.queue,self.packet,KEY,NOW,True)
if __name__=="__main__":unittest.main()
