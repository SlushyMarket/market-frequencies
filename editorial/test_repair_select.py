"""December 22 historical repair replay, no genuine editorial scores or audio."""
import copy,datetime as dt,hashlib,json,pathlib,unittest
from adaptive import PT,TOKENS,Reject,canonical
from repair_select import compose
from test_adaptive_v2 import fixture
class RepairReplay(unittest.TestCase):
    def setUp(self):
        self.snapshot=json.loads((pathlib.Path(__file__).parent/"fixtures/dec22_2026_facts.json").read_text())
        self.now=dt.datetime.fromisoformat(self.snapshot["retrieved_at"])
        p,*_=fixture(False,self.now)
        plan={"pacific_date":self.now.astimezone(PT).date().isoformat(),"writer":"radio-excellence-writer","created_at":(self.now-dt.timedelta(hours=2)).isoformat(),"stations":p["stations"],"news":{}}
        bad=copy.deepcopy(plan)
        bad["stations"]["RAY"][0]["segments"].append({"text":"It moved 99 percent."})
        def entry(plan,variant,commit):
            raw=canonical(plan).decode()
            return {"commit":commit*40,"record":{"schema":"unsigned-creative-plan-v2.3","publishable":False,"pacific_date":plan["pacific_date"],"variant":variant,"plan_sha256":hashlib.sha256(raw.encode()).hexdigest(),"plan_json":raw}}
        self.records={"r1-primary":entry(bad,"r1-primary","a"),"r2-alternate":entry(plan,"r2-alternate","b")}
        self.choices={k:"r1-primary" for k in TOKENS}
    def test_rejected_station_replaced_without_editor_rewrite(self):
        with self.assertRaises(Reject):compose(self.records,self.choices,self.snapshot,self.now,42)
        choices={**self.choices,"RAY":"r2-alternate"}
        p,s,refs=compose(self.records,choices,self.snapshot,self.now,42)
        self.assertEqual(len(s),10)
        self.assertEqual(p["stations"]["RAY"],json.loads(self.records["r2-alternate"]["record"]["plan_json"])["stations"]["RAY"])
        self.assertEqual(refs["RAY"]["variant"],"r2-alternate")
        self.assertTrue(all(refs[k]["variant"]=="r1-primary" for k in TOKENS if k!="RAY"))
    def test_stale_replay_cannot_release(self):
        with self.assertRaises(Reject):compose(self.records,{k:"r2-alternate" for k in TOKENS},self.snapshot,self.now+dt.timedelta(minutes=16),42)
    def test_tampered_plan_hash_rejected(self):
        broken=copy.deepcopy(self.records);broken["r2-alternate"]["record"]["plan_sha256"]="0"*64
        with self.assertRaises(Reject):compose(broken,{k:"r2-alternate" for k in TOKENS},self.snapshot,self.now,42)
    def test_missing_variant_rejected(self):
        with self.assertRaises(Reject):compose(self.records,{**self.choices,"RAY":"r3-reserve"},self.snapshot,self.now,42)
