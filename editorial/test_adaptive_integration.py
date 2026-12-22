"""Execute the real publisher in dry-run mode with fixture-only imports."""
import datetime as dt, json, os, pathlib, runpy, shutil, subprocess, tempfile, unittest
from unittest.mock import patch
import market_intelligence, onchain, adaptive
from adaptive import TOKENS, PT, SCHEMA, sign
class PublisherDryRun(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name); (self.root/"editorial").mkdir()
        self.publisher=self.root/"editorial/daily_radio.py"
        shutil.copyfile(pathlib.Path(__file__).with_name("daily_radio.py"),self.publisher)
        self.now=dt.datetime.now(dt.timezone.utc)
        self.key="fixture-not-a-real-secret-"+"x"*32
        names={"SOL":"Solana","JUP":"Jupiter","BONK":"BONK","RAY":"Raydium","PYTH":"Pyth","PENGU":"Pengu","JTO":"Jito","ORCA":"Orca","HNT":"Helium","DRIFT":"Drift"}
        self.markets={k:{"name":names[k],"updated_at":self.now.isoformat(),"return_24h_percent":i-3.14,"snapshot_return_difference_vs_sol_pp":i-3.14,"volume_to_cap_percent":i+3.54,"return_rank_among_available_tokens":10-i} for i,k in enumerate(names)}
        self.markets["SOL"]["snapshot_return_difference_vs_sol_pp"]=0
        self.snapshot={"source":"CoinGecko","markets":self.markets}
        self.activity={k:{"dex_volume_24h_usd":(i+2)*134529,"liquidity_usd":(i+1)*398100,"top_pool_buy_share_percent":52+i if k!="SOL" else None} for i,k in enumerate(names)}
        self.policy={"schema":SCHEMA,"version":1,"run_id":"integration-fixture","created_at":(self.now-dt.timedelta(minutes=1)).isoformat(),"expires_at":(self.now+dt.timedelta(minutes=30)).isoformat(),"pacific_date":self.now.astimezone(PT).date().isoformat(),"review":{"reviewer":"fixture","method":"text-review","scores":{t:9 for t in TOKENS}},"stations":{k:{"host":"Dusty" if i%2 else "Slushy","opening":2,"include_optional":True} for i,k in enumerate(names)}}
        self.path=self.root/"policy.json"; self.path.write_text(json.dumps(sign(self.policy,self.key)))
    def run_publisher(self,activity,enabled=True):
        env={"GENERATE_AUDIO":"false","SLUSHY_EDITORIAL_ENABLED":"true" if enabled else "false","SLUSHY_EDITORIAL_POLICY_PATH":str(self.path),"SLUSHY_EDITORIAL_HMAC_KEY":self.key,"SLUSHY_RADIO_RESERVE_PAID_ATTEMPT":"true"}
        with patch.dict(os.environ,env,clear=True),patch.object(market_intelligence,"collect",return_value=self.snapshot),patch.object(onchain,"collect_onchain",return_value=(activity,{})),patch("urllib.request.urlopen",side_effect=AssertionError("network forbidden")),patch.object(adaptive,"reserve_paid_attempt",side_effect=AssertionError("paid claim forbidden")):
            with self.assertRaises(SystemExit) as ex:runpy.run_path(str(self.publisher),run_name="__main__")
            self.assertEqual(ex.exception.code,0)
        out=self.root/"daily-output"; self.assertFalse((out/"manifest.json").exists());self.assertEqual([],list(out.glob("*.mp3")))
        return json.loads((out/"adaptive-provenance.json").read_text()),json.loads((out/"scripts.json").read_text())
    def test_all_chain_dry_run(self):
        p,s=self.run_publisher(self.activity);self.assertEqual(p["mode"],"adaptive");self.assertEqual(len(s),10);self.assertEqual(5,sum(x["dialogue"][0]["speaker"]=="Dusty" for x in s.values()))
    def test_disable_dry_run(self):
        p,s=self.run_publisher(self.activity,False);self.assertEqual(p["mode"],"legacy-fallback");self.assertEqual(len(s),10)
    def test_mixed_chain_dry_run(self):
        p,s=self.run_publisher({k:v for k,v in self.activity.items() if k not in ("SOL","BONK","PENGU")});self.assertEqual(len(s),10);self.assertIn(p["mode"],("adaptive","legacy-fallback"))
    def test_absent_chain_dry_run(self):
        p,s=self.run_publisher({});self.assertEqual(len(s),10);self.assertIn(p["mode"],("adaptive","legacy-fallback"))
class LocalGitReservation(unittest.TestCase):
    def test_real_duplicate_reservation(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d); bare=root/"remote.git"; repo=root/"repo"
            def git(*args,cwd=root):return subprocess.run(["git",*args],cwd=cwd,check=True,capture_output=True)
            git("init","--bare",str(bare));git("clone",str(bare),str(repo))
            git("-c","user.name=fixture","-c","user.email=fixture@example.invalid","commit","--allow-empty","-m","fixture",cwd=repo)
            adaptive.reserve_paid_attempt(repo,"2026-12-20","fixture1")
            with self.assertRaises(adaptive.Reject):adaptive.reserve_paid_attempt(repo,"2026-12-20","fixture2")
            self.assertTrue(git("show-ref","--tags",cwd=bare).stdout.endswith(b"refs/tags/slushy-radio-paid-attempt-2026-12-20\n"))
    def test_actual_race_reservation(self):
        import threading, concurrent.futures
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d); bare=root/"r.git"; a=root/"a"; b=root/"b"
            def git(*args,cwd=root):return subprocess.run(["git",*args],cwd=cwd,check=True,capture_output=True)
            git("init","--bare",str(bare));git("clone",str(bare),str(a))
            git("-c","user.name=fixture","-c","user.email=fixture@example.invalid","commit","--allow-empty","-m","fixture",cwd=a)
            git("push","origin","HEAD:main",cwd=a);git("clone","-b","main",str(bare),str(b))
            barrier=threading.Barrier(2)
            def runner(args,**kwargs):
                result=subprocess.run(args,**kwargs)
                if args[:2]==["git","ls-remote"]: barrier.wait(timeout=10)
                return result
            def claim(repo):
                try: adaptive.reserve_paid_attempt(repo,"2026-12-20",repo.name,runner);return True
                except (adaptive.Reject,subprocess.CalledProcessError):return False
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                result=list(pool.map(claim,(a,b)))
            self.assertEqual(result.count(True),1)
if __name__=="__main__":unittest.main()
