"""Experimental text preview. Never synthesizes or publishes audio."""
import json, pathlib, hashlib, datetime
from deep_history import collect_history

def select_line(token, row):
    # Stable daily editorial rotation; ordinary days may omit historical context.
    day=row["as_of_utc"][:10]
    slot=int(hashlib.sha256((day+":"+token).encode()).hexdigest()[:8],16)%100
    ratio=row.get("volume_vs_prior_30d_mean")
    rel=row.get("relative_7d_pp")
    notable=(ratio is not None and ratio>=2.5) or (token!="SOL" and rel is not None and abs(rel)>=10)
    if slot<60 and not notable:
        return None
    ratio=row.get("volume_vs_prior_30d_mean")
    rel=row.get("relative_7d_pp")
    if ratio is not None and ratio>=1.5:
        return f"{token}'s latest daily volume reading is {ratio:.1f} times its previous thirty-day average."
    if token!="SOL" and rel is not None and abs(rel)>=3:
        return f"Over seven days, {token}'s return was {abs(rel):.1f} percentage points {'ahead of' if rel>0 else 'behind'} Solana."
    dd=row["distance_from_30d_sample_high_pct"]
    if dd<=-10:
        return f"{token} sits {abs(dd):.1f} percent below its highest daily price reading in the past thirty days."
    if slot<80 and not notable:
        return None
    change=row["return_30d_pct"]
    return f"Looking back thirty days, {token} is {'up' if change>0 else 'down'} {abs(change):.1f} percent." if change else f"{token}'s thirty-day price return is flat."

if __name__=="__main__":
    history=collect_history()
    out=pathlib.Path("deep-preview-output")
    out.mkdir(exist_ok=True)
    report={"history":history,"candidate_lines":{k:select_line(k,v) for k,v in history["tokens"].items()}}
    (out/"preview.json").write_text(json.dumps(report,indent=2,allow_nan=False))
    print(json.dumps(report,indent=2,allow_nan=False))
