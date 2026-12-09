import json, os, pathlib, urllib.request
from validate import validate
root=pathlib.Path(__file__).resolve().parent.parent
from market_intelligence import collect
snapshot=collect()
facts=snapshot["markets"]
prompt=(root/"editorial/README.md").read_text()
turn={"type":"object","properties":{"speaker":{"type":"string","enum":["Slushy","Dusty"]},"text":{"type":"string"}},"required":["speaker","text"],"additionalProperties":False}
brief={"type":"object","properties":{"dialogue":{"type":"array","items":turn}},"required":["dialogue"],"additionalProperties":False}
schema={"type":"object","properties":{k:brief for k in facts},"required":list(facts),"additionalProperties":False}
prompt+="\nFor this test use only the fresh rolling market snapshot, not historical radar readings. SOL is the benchmark. Return differences are percentage points. Volume-to-cap is a turnover proxy, not liquidity, unique traders or historical anomaly. Rank is within the supplied ten assets only. Use natural asset names. Slushy is curious and occasionally dryly humorous; Dusty is calm, precise and willing to challenge assumptions. Vary openings, speaker order and turn counts. Use 30–120 words and 2–6 turns. Lead with distinct observations: breadth, relative performance, turnover contrasts, or quiet context. Avoid repeating the same story, price cheerleading, invented causes and predictions. Do not invent historical context. No disclaimer key."
payload={"model":"gpt-6.2-astra","instructions":prompt,"input":"Use only this timestamped snapshot. Return JSON object only. "+json.dumps(snapshot),"max_output_tokens":6000,"store":False,"text":{"format":{"type":"json_schema","name":"editorial_batch","strict":True,"schema":schema}}}
req=urllib.request.Request("https://api.openai.com/v1/responses",data=json.dumps(payload).encode(),headers={"Authorization":"Bearer "+os.environ["OPENAI_API_KEY"],"Content-Type":"application/json"})
with urllib.request.urlopen(req,timeout=120) as r:
    response=json.load(r)
if response.get("status")!="completed": raise SystemExit("Incomplete response")
output="".join(c["text"] for item in response.get("output",[]) for c in item.get("content",[]) if c.get("type")=="output_text")
data=json.loads(output)
out=root/"editorial-output"
out.mkdir(exist_ok=True)
(out/"scripts.json").write_text(json.dumps(data,indent=2))
(out/"facts.json").write_text(json.dumps(snapshot,indent=2))
(out/"usage.json").write_text(json.dumps(response.get("usage",{}),indent=2))
errors=validate(data)
(out/"validation.json").write_text(json.dumps(errors,indent=2))
print("Usage:",response.get("usage"))
print("Validation:",errors or "Passed structural checks; factual review required")
raise SystemExit(bool(errors))
