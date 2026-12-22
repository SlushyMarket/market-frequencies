"""Live-data no-TTS ENGINE qualification, using throwaway signatures.
Not an independent assessment. Never write into the private handoff repository.
Run only on an isolated branch with contents:read and no ElevenLabs secret.
"""
import datetime as dt,json,os,pathlib,runpy,secrets,tempfile
from unittest.mock import patch
from adaptive import sign,TOKENS,canonical,digest
from adaptive_news_verify import review_candidate
from daily_editorial import snapshot,make_candidate,assessment_request,assessment_from_verdict
from pronunciation import dialogue_batch

def main():
    if os.getenv("GENERATE_AUDIO")!="false" or os.getenv("ELEVENLABS_API_KEY"):
        raise SystemExit("Qualification forbids synthesis and audio key")
    s=snapshot()
    now=dt.datetime.now(dt.timezone.utc)
    p,scripts=make_candidate(s,now,1,"disposable-engine-qualification")
    req=assessment_request(p,s,scripts)
    # Deliberately fictional PASS to exercise the state machine; never a real
    # editorial approval or production signature. No secrets persisted.
    verdict={k:req[k] for k in ("candidate_sha256","snapshot_sha256","scripts_sha256")} | {
        "scores":{k:9 for k in TOKENS},"hard_blockers":[],
        "claims_reviewed":True,"news_verified":True}
    w,r=secrets.token_hex(32),secrets.token_hex(32)
    candidate=sign(p,w)
    review=review_candidate(candidate,assessment_from_verdict(verdict,req,"fixture-only-review"),r,now,snapshot=s)
    with tempfile.TemporaryDirectory() as td:
        paths={}
        for k,v in (("CANDIDATE",candidate),("REVIEW",review),("SNAPSHOT",s)):
            file=pathlib.Path(td)/(k+".json");file.write_bytes(canonical(v))
            paths["SLUSHY_EDITORIAL_V2_"+k+"_PATH"]=str(file)
        env=paths|{"GENERATE_AUDIO":"false","SLUSHY_EDITORIAL_ENABLED":"true","SLUSHY_EDITORIAL_V2_ENABLED":"true","SLUSHY_EDITORIAL_HMAC_KEY":w,"SLUSHY_EDITORIAL_REVIEW_HMAC_KEY":r}
        with patch.dict(os.environ,env,clear=True),patch("urllib.request.urlopen",side_effect=AssertionError("No network or synthesis after snapshot")),patch("adaptive.reserve_paid_attempt",side_effect=AssertionError("No reservation")):
            try:runpy.run_path(str(pathlib.Path(__file__).with_name("daily_radio.py")),run_name="__main__")
            except SystemExit as e:
                if e.code!=0:raise
        out=pathlib.Path(__file__).resolve().parent.parent/"daily-output"
        result=json.loads((out/"scripts.json").read_text())
        provenance=json.loads((out/"adaptive-provenance.json").read_text())
        assert result==scripts and provenance["mode"]=="adaptive-v2"
        assert provenance["facts_sha256"]==digest(s) and provenance["scripts_sha256"]==digest(scripts)
        assert set(result)==TOKENS and not (out/"manifest.json").exists() and not list(out.glob("*.mp3"))
        print("PASS: real fresh snapshot, 10-station writer, exact snapshot and script binding, actual publisher no-TTS branch, zero network after capture.")
        print("REHEARSAL ONLY: disposable keys and fictional scores; no independent editorial approval, no production signing or publication.")
if __name__=="__main__":main()
