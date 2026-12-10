#!/usr/bin/env python3
"""Build web/public/timeline.json: one record per unit with every date we have.

Scholarly dates (Irvine, Kloesel, Houghton catalogue) come from the parsed
assertions in transcriptions/unit_metadata.json; the Logic Notebook date from
annotations/date.json; the MAD-P prediction from prediction.json (undated only).
Usage: python3 scripts/build_timeline.py [dataset_root]
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET = ROOT / "data" / "extracted" / "dating-peirce" / "dating-peirce"
OUT = ROOT / "web" / "public" / "timeline.json"
SCHOLARS = {"Irvine": "irvine", "Kloesel": "kloesel", "Houghton catalogue": "houghton"}
LOGIC_NOTEBOOK = "Logic Notebook transcription mapping"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def scholar_dates(meta):
    """Distinct [start, end] ranges per scholar, in order of appearance."""
    dates = {}
    for a in meta["date_evidence"]["assertions"]:
        key = SCHOLARS.get(a.get("source"))
        if key and a.get("year_start") is not None:
            r = [a["year_start"], a["year_end"] or a["year_start"]]
            if r not in dates.setdefault(key, []):
                dates[key].append(r)
    return dates


def unit_record(folder, split):
    meta = read(folder / "transcriptions" / "unit_metadata.json")
    date = read(folder / "annotations" / "date.json")
    rec = {
        "id": meta["id"],
        "ms": meta["manuscript_id"],
        "title": meta["title"],
        "shelfmark": meta["shelfmark"],
        "catalogue": meta["catalogue_ids"],
        "pages": meta["selected_source_page_count"],
        "split": split,
        "assigned": None if date["year_start"] is None else
            {"start": date["year_start"], "end": date["year_end"], "source": date["source"]},
        "dates": scholar_dates(meta),
    }
    if date["source"] == LOGIC_NOTEBOOK:
        rec["dates"]["logic"] = [[date["year_start"], date["year_end"]]]
    pred = folder / "prediction.json"
    if pred.exists():
        p = read(pred)
        probs = p["probabilities"]
        rec["model"] = {
            "year": p["predicted_year"],
            "probability": p["probability"],
            "range": p["plausible_range"],
            "first": int(min(probs)),
            "probs": [probs[y] for y in sorted(probs, key=int)],
        }
    return rec


def main():
    dataset = Path(sys.argv[1]) if len(sys.argv) > 1 else DATASET
    units = [unit_record(f, split)
             for split in ("training", "undated")
             for f in sorted((dataset / split).iterdir()) if f.is_dir()]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"units": units}, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    counts = {k: sum(k in u["dates"] for u in units) for k in (*SCHOLARS.values(), "logic")}
    counts["model"] = sum("model" in u for u in units)
    print(f"{len(units)} units → {OUT.relative_to(ROOT)}", counts)


if __name__ == "__main__":
    main()
