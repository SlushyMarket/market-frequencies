"""Strict mode: the direct editorial trigger publishes an accepted V2.3 handoff or stops before any payment.
Runs the real publisher with throwaway keys. Every request, reservation and decoder call is a recorded fake."""
import base64, contextlib, datetime as dt, io, json, os, pathlib, runpy, shutil, subprocess, tempfile, types, unittest, urllib.error
from unittest.mock import patch
import adaptive, adaptive_v2, market_intelligence, onchain
import test_adaptive_v2 as v2
from adaptive import PT, Reject, TOKENS, canonical, digest, sign

SECRET_TEXT="A private opening line that must never reach the public log."

def openssl(*args): return subprocess.run(["openssl",*args],check=True,capture_output=True).stdout

class Audio(io.BytesIO):
    headers={"character-cost":"100","Content-Type":"audio/mpeg"}

class StrictMode(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.keys=tempfile.TemporaryDirectory();cls.addClassCleanup(cls.keys.cleanup);cls.public={}
        for role in ("writer","reviewer","stranger"):
            pem=pathlib.Path(cls.keys.name)/role;openssl("genpkey","-algorithm","Ed25519","-out",str(pem))
            cls.public[role]="ed25519:"+base64.b64encode(openssl("pkey","-in",str(pem),"-pubout","-outform","DER")).decode()

    def signed(self,payload,role):
        data=pathlib.Path(self.keys.name)/"payload";data.write_bytes(canonical(payload))
        raw=openssl("pkeyutl","-sign","-rawin","-inkey",str(pathlib.Path(self.keys.name)/role),"-in",str(data))
        return {"payload":payload,"ed25519_signature":base64.b64encode(raw).decode()}

    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);self.root=pathlib.Path(tmp.name)
        (self.root/"editorial").mkdir();(self.root/"briefings").mkdir()
        self.publisher=self.root/"editorial/daily_radio.py"
        shutil.copyfile(pathlib.Path(__file__).with_name("daily_radio.py"),self.publisher)
        (self.root/"briefings/manifest.json").write_text(json.dumps({k:{} for k in TOKENS}))
        (self.root/"briefings/sol.mp3").write_bytes(b"previous audio")
        self.handoff()

    def handoff(self,age=0,**change):
        """Write a handoff that was completed `age` seconds ago. `change` edits a payload before signing."""
        now=dt.datetime.now(dt.timezone.utc)-dt.timedelta(seconds=age)
        p,snapshot,raw,a=v2.fixture(False,now)
        for k,row in snapshot["markets"].items():row["name"]=v2.NAME[k]
        p["stations"]["SOL"][0]["segments"][0]["text"]=SECRET_TEXT
        a.update(scripts_sha256=digest(v2.render_v2(p,snapshot,())),snapshot_sha256=digest(snapshot))
        r=v2.review_candidate(sign(p,v2.WKEY),a,v2.RKEY,now,raw.__getitem__,snapshot=snapshot)["payload"]
        for name,payload in (("candidate",p),("review",r),("snapshot",snapshot)):
            if name in change:change[name](payload)
        self.write(candidate=self.signed(p,"writer"),review=self.signed(r,"reviewer"),snapshot=snapshot)
        self.payloads={"candidate":p,"review":r}

    def write(self,**files):
        for name,value in files.items():(self.root/(name+".json")).write_text(json.dumps(value))

    def run_publisher(self,audio="true",reserve=None,fail_at=None,**env):
        """Exit code, public log, and every paid, reservation and market data call."""
        seen=types.SimpleNamespace(paid=0,reserved=[],market=0)
        def request(req,timeout=None):
            self.assertTrue(req.full_url.startswith("https://api.elevenlabs.io/"));seen.paid+=1
            if seen.paid==fail_at:raise urllib.error.URLError("simulated outage")
            return Audio(b"x"*2000)
        def claim(root,date,run_id):
            seen.reserved.append(date)
            if reserve:raise reserve
        def market():
            seen.market+=1
            return {"source":"CoinGecko","markets":{k:{"name":v2.NAME[k],"updated_at":dt.datetime.now(dt.timezone.utc).isoformat(),"return_24h_percent":i-3.14,"snapshot_return_difference_vs_sol_pp":i-3.14 if i else 0,"volume_to_cap_percent":i+3.54,"return_rank_among_available_tokens":10-i} for i,k in enumerate(v2.NAME)}}
        real=subprocess.run
        def decoder(args,**kwargs):return types.SimpleNamespace(returncode=0) if args[0]=="ffmpeg" else real(args,**kwargs)
        settings={"GENERATE_AUDIO":audio,"ELEVENLABS_API_KEY":"fixture-not-a-key","SLUSHY_EDITORIAL_STRICT":"true",
            "SLUSHY_EDITORIAL_ENABLED":"true","SLUSHY_EDITORIAL_V2_ENABLED":"true",
            "SLUSHY_EDITORIAL_V2_WRITER_PUBLIC_KEY":self.public["writer"],"SLUSHY_EDITORIAL_V2_REVIEWER_PUBLIC_KEY":self.public["reviewer"],
            **{"SLUSHY_EDITORIAL_V2_"+n.upper()+"_PATH":str(self.root/(n+".json")) for n in ("candidate","review","snapshot")},
            **{k:os.environ[k] for k in ("PATH","SYSTEMROOT","TEMP") if k in os.environ},**env}
        log=io.StringIO();code=0
        shutil.rmtree(self.root/"daily-output",ignore_errors=True)
        with patch.dict(os.environ,settings,clear=True),patch("urllib.request.urlopen",request),patch.object(adaptive,"reserve_paid_attempt",claim),\
             patch.object(market_intelligence,"collect",market),patch.object(onchain,"collect_onchain",return_value=({},{})),\
             patch("shutil.which",return_value="ffmpeg"),patch("subprocess.run",decoder),contextlib.redirect_stdout(log):
            try:runpy.run_path(str(self.publisher),run_name="__main__")
            except SystemExit as e:code=e.code
        manifest=self.root/"daily-output/manifest.json"
        seen.code,seen.log=code,log.getvalue();seen.manifest=json.loads(manifest.read_text()) if manifest.exists() else None
        return seen

    def assertStoppedUnpaid(self,seen,reason):
        self.assertEqual(1,seen.code);self.assertEqual(0,seen.paid);self.assertEqual([],seen.reserved);self.assertEqual(0,seen.market)
        self.assertIsNone(seen.manifest);self.assertEqual([],list((self.root/"daily-output").iterdir()))
        self.assertEqual(b"previous audio",(self.root/"briefings/sol.mp3").read_bytes())
        self.assertIn("::error title=Strict mode stopped before payment::V2.3 handoff not accepted: "+reason+"\n",seen.log)
        self.assertNotIn("legacy-fallback",seen.log);self.assertNotIn(SECRET_TEXT,seen.log);self.assertNotIn(str(self.root),seen.log)

    def test_accepted_handoff_publishes_all_ten_with_one_reservation(self):
        seen=self.run_publisher();today=dt.datetime.now(PT).date().isoformat()
        self.assertEqual((0,10,[today],0),(seen.code,seen.paid,seen.reserved,seen.market))
        self.assertEqual(TOKENS,set(seen.manifest));self.assertEqual({"adaptive-v2"},{x["editorial"]["mode"] for x in seen.manifest.values()})
        for name in ("adaptive-provenance","facts","scripts"):self.assertTrue((self.root/"daily-output"/(name+".json")).exists())

    def test_every_rejection_stops_before_payment(self):
        def hours_ago(p,key,n):p[key]=(dt.datetime.now(dt.timezone.utc)-dt.timedelta(hours=n)).isoformat()
        def expire(p):hours_ago(p,"created_at",3);hours_ago(p,"expires_at",1)
        def swap(p):p["stations"]["WIF"]=p["stations"].pop("BONK")
        cases={
            "expired candidate":(dict(candidate=expire),"candidate freshness/date"),
            "processed 16 minutes after review":(dict(age=960),"review stale"),
            "other Pacific date":(dict(candidate=lambda p:p.update(pacific_date="2026-01-01")),"candidate freshness/date"),
            "writer reviews own work":(dict(review=lambda r:r.update(reviewer="fixture-writer")),"review binding"),
            "review of another candidate":(dict(review=lambda r:r.update(candidate_sha256="0"*64)),"review binding"),
            "snapshot changed after review":(dict(snapshot=lambda s:s["markets"]["SOL"].update(return_24h_percent=-1.23)),"snapshot differs from exact independent review"),
            "scripts differ from review":(dict(review=lambda r:r.update(scripts_sha256="0"*64)),"fresh rendering differs from exact independent review"),
            "candidate has another token":(dict(candidate=swap),"schema mismatch"),
            "snapshot misses a token":(dict(snapshot=lambda s:s["markets"].pop("DRIFT")),"schema mismatch"),
            "review misses a token":(dict(review=lambda r:r["scores"].pop("HNT")),"schema mismatch"),
            "one station below the minimum score":(dict(review=lambda r:r["scores"].update(DRIFT=8.49)),"station score"),
            "one station without a usable price move":(dict(snapshot=lambda s:s["markets"]["JTO"].update(return_24h_percent=None)),"snapshot differs from exact independent review"),
            "one station without a script":(dict(candidate=lambda p:p["stations"].update(ORCA=[])),"turn count"),
        }
        for name,(change,reason) in cases.items():
            with self.subTest(name):
                self.handoff(**change);self.assertStoppedUnpaid(self.run_publisher(),reason)

    def test_one_unusable_station_stops_even_when_the_review_covers_it(self):
        self.handoff(snapshot=lambda s:s["markets"]["JTO"].update(return_24h_percent=None))
        r=self.payloads["review"];r["snapshot_sha256"]=digest(json.loads((self.root/"snapshot.json").read_text()))
        self.write(review=self.signed(r,"reviewer"))
        self.assertStoppedUnpaid(self.run_publisher(),"unavailable fact")

    def test_missing_damaged_or_wrongly_signed_files_stop_before_payment(self):
        p,r=self.payloads["candidate"],self.payloads["review"]
        cases=[(name+" missing",lambda name=name:(self.root/(name+".json")).unlink(),"FileNotFoundError") for name in ("candidate","review","snapshot")]
        cases+=[
            ("damaged JSON",lambda:(self.root/"review.json").write_text('{"payload":'),"JSONDecodeError"),
            ("deep nesting",lambda:(self.root/"snapshot.json").write_text("["*20000+"]"*20000),"nesting"),
            ("candidate signed by a stranger",lambda:self.write(candidate=self.signed(p,"stranger")),"signature"),
            ("review signed by the writer",lambda:self.write(review=self.signed(r,"writer")),"signature"),
            ("candidate edited after signing",lambda:self.write(candidate={**self.signed(p,"writer"),"payload":{**p,"version":99}}),"signature"),
            ("shared key instead of Ed25519",lambda:self.write(candidate=sign(p,v2.WKEY),review=sign(r,v2.RKEY)),"schema mismatch"),
        ]
        for name,change,reason in cases:
            with self.subTest(name):
                self.handoff();change();self.assertStoppedUnpaid(self.run_publisher(),reason)

    def test_configuration_cannot_weaken_strict_mode(self):
        writer=self.public["writer"]
        for name,env,reason in (("kill switch",{"SLUSHY_EDITORIAL_ENABLED":"false"},"editorial switches are off"),
                                ("V2.3 switch off",{"SLUSHY_EDITORIAL_V2_ENABLED":""},"editorial switches are off"),
                                ("one key for both roles",{"SLUSHY_EDITORIAL_V2_REVIEWER_PUBLIC_KEY":writer},"reviewer credential not independent"),
                                ("public keys missing, shared keys present",{"SLUSHY_EDITORIAL_V2_WRITER_PUBLIC_KEY":"","SLUSHY_EDITORIAL_V2_REVIEWER_PUBLIC_KEY":"","SLUSHY_EDITORIAL_HMAC_KEY":v2.WKEY,"SLUSHY_EDITORIAL_REVIEW_HMAC_KEY":v2.RKEY},"signature")):
            with self.subTest(name):self.assertStoppedUnpaid(self.run_publisher(**env),reason)
        self.handoff(age=960)
        for value in ("True","1","yes"):
            with self.subTest(value):self.assertStoppedUnpaid(self.run_publisher(SLUSHY_EDITORIAL_STRICT=value),"review stale")

    def test_handoff_that_expires_before_payment_is_not_paid(self):
        real=adaptive_v2.select_v2
        for name,delay,reason in (("too old",dt.timedelta(minutes=16),"review stale"),("next Pacific day",dt.timedelta(days=1),"candidate freshness/date")):
            with self.subTest(name):
                calls=[]
                def later(env,review,wk,rk,snapshot,now,*rest):
                    calls.append(now);return real(env,review,wk,rk,snapshot,now+(delay if len(calls)>1 else dt.timedelta()),*rest)
                with patch.object(adaptive_v2,"select_v2",later):seen=self.run_publisher()
                self.assertEqual(2,len(calls));self.assertStoppedUnpaid(seen,reason)

    def test_day_already_reserved_is_not_paid_again(self):
        with self.assertRaises(Reject):self.run_publisher(reserve=Reject("paid attempt exists or remote unavailable"))
        self.assertEqual([],list((self.root/"daily-output").iterdir()))

    def test_failure_during_synthesis_leaves_no_manifest_to_publish(self):
        with self.assertRaises(urllib.error.URLError):self.run_publisher(fail_at=5)
        self.assertFalse((self.root/"daily-output/manifest.json").exists());self.assertEqual(4,len(list((self.root/"daily-output").glob("*.mp3"))))

    def test_check_without_audio_never_pays_or_reserves(self):
        seen=self.run_publisher(audio="false")
        self.assertEqual((0,0,[],0),(seen.code,seen.paid,seen.reserved,seen.market));self.assertIn("Editorial mode: adaptive-v2",seen.log)
        self.assertEqual([],list((self.root/"daily-output").iterdir()))
        self.handoff(age=960);self.assertStoppedUnpaid(self.run_publisher(audio="false"),"review stale")

    def test_schedule_keeps_its_fallback(self):
        self.handoff(age=960)
        for value in ("","false"):
            with self.subTest(repr(value)):
                seen=self.run_publisher(SLUSHY_EDITORIAL_STRICT=value)
                self.assertEqual((0,10,1,1),(seen.code,seen.paid,len(seen.reserved),seen.market))
                self.assertEqual({"legacy-fallback"},{x["editorial"]["mode"] for x in seen.manifest.values()})
                self.assertIn("V2.3 handoff not used: review stale\n",seen.log)
if __name__=="__main__":unittest.main()
