import json, re, sys, itertools
from difflib import SequenceMatcher
TOKENS=set("SOL JUP BONK RAY PYTH PENGU JTO ORCA HNT DRIFT".split())
def validate(data):
    errors=[]
    if not isinstance(data,dict) or set(data)!=TOKENS:
        return ["Expected exactly ten token keys"]
    lines=[]
    for token, item in data.items():
        turns=item.get("dialogue",[]) if isinstance(item,dict) else []
        if not isinstance(turns,list) or not 2<=len(turns)<=6:
            errors.append(f"{token}: expected 2–6 turns"); continue
        speakers=set()
        words=0
        for turn in turns:
            if not isinstance(turn,dict) or turn.get("speaker") not in ("Slushy","Dusty") or not isinstance(turn.get("text"),str):
                errors.append(f"{token}: invalid turn"); continue
            speakers.add(turn["speaker"])
            t=turn["text"].strip()
            words+=len(t.split())
            if not t or "[" in t: errors.append(f"{token}: empty text or voice tags")
            normalized=re.sub(r"[^a-z ]"," ",t.lower())
            normalized=" ".join(normalized.split())
            lines.append((token,normalized))
        if len(speakers)!=2: errors.append(f"{token}: both presenters required")
        if not 30<=words<=120: errors.append(f"{token}: {words} words outside 30–120")
    for (a,x),(b,y) in itertools.combinations(lines,2):
        if a!=b and x and y and (x==y or (min(len(x),len(y))>=45 and SequenceMatcher(None,x,y).ratio()>=0.82)):
            errors.append(f"{a}/{b}: repeated or near-identical dialogue")
    return errors
if __name__=="__main__":
    data=json.load(open(sys.argv[1]))
    errors=validate(data)
    print("\n".join(errors) if errors else "Structural checks passed; human factual review still required.")
    sys.exit(bool(errors))
