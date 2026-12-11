#!/usr/bin/env python3
"""Build web/public/timeline.json: one record per unit with every date we have.

Scholarly dates (Irvine, Kloesel, Houghton catalogue) come from the parsed
assertions in transcriptions/unit_metadata.json; the Logic Notebook date from
annotations/date.json; the MAD-P prediction from prediction.json (undated only).
Also writes each unit's page transcriptions to web/public/transcriptions/<unit id>.json
(text only: the microfilm images are not published).
Usage: python3 scripts/build_timeline.py [dataset_root]
"""
import json, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET = ROOT / "data" / "extracted" / "dating-peirce" / "dating-peirce"
OUT = ROOT / "web" / "public" / "timeline.json"
TEXTS = ROOT / "web" / "public" / "transcriptions"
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


def robin_code(meta):
    """Robin's classification as a code, e.g. "I.D" for "I. Manuscripts" / "D. Logic"."""
    c = meta.get("category") or {}
    if not c.get("level_1") or not c.get("level_2"):
        return None
    return f'{c["level_1"].split(".")[0]}.{c["level_2"].split(".")[0]}'


def robin_labels(dataset):
    """Each Robin code's label (the level-2 name; correspondence gets its own), and its place in Houghton's
    finding aid: the series and subseries (e.g. "I. Manuscripts", "E. Metaphysics")."""
    labels = {}
    for f in dataset.glob("*/*/transcriptions/unit_metadata.json"):
        c = read(f).get("category") or {}
        code = robin_code(read(f))
        if code and code not in labels:
            name = c["level_2"].split(". ", 1)[1]
            labels[code] = {"label": "Correspondence" if c["level_1"].startswith("II.") else name,
                            "series": c["level_1"], "subseries": c["level_2"]}
    return labels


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
        "robin": robin_code(meta),
        "box": meta["folder"].get("container"),
        "reels": sorted({r["reel"] for r in meta["representations"] if r.get("reel")}),
        "words": None,  # filled in by write_transcription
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
            # Years MAD-P found written in the manuscript: in a dateline, and in the prose.
            "written": {k: sorted(set(v)) for k, v in p["inputs"]["written_years"].items()},
        }
    return rec


def write_transcription(folder, unit_id):
    """The unit's pages in order, as [page id, text] pairs (e.g. ["R-1:0007", "..."]). Returns its
    number of words (runs of non-space characters)."""
    pages = [read(f) for f in sorted((folder / "transcriptions").glob("[0-9]*__*.json"))]
    (TEXTS / f"{unit_id}.json").write_text(
        json.dumps([[p["id"], p["text"]] for p in pages], ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8")
    return sum(len((p["text"] or "").split()) for p in pages)


def main():
    dataset = Path(sys.argv[1]) if len(sys.argv) > 1 else DATASET
    folders = [(f, split) for split in ("training", "undated")
               for f in sorted((dataset / split).iterdir()) if f.is_dir()]
    units = [unit_record(f, split) for f, split in folders]
    shutil.rmtree(TEXTS, ignore_errors=True)  # no stale units
    TEXTS.mkdir(parents=True)
    for (f, _), u in zip(folders, units):
        u["words"] = write_transcription(f, u["id"])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    labels = robin_labels(dataset)
    robin = [{"code": k, **labels[k]} for k in sorted(labels, key=lambda k: (len(k.split(".")[0]), k))]
    OUT.write_text(json.dumps({"robin": robin, "units": units}, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    counts = {k: sum(k in u["dates"] for u in units) for k in (*SCHOLARS.values(), "logic")}
    counts["model"] = sum("model" in u for u in units)
    print(f"{len(units)} units → {OUT.relative_to(ROOT)}", counts)


if __name__ == "__main__":
    main()
