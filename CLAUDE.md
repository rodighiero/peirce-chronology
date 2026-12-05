# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Dating Charles S. Peirce's manuscripts, part of the Peirce Interprets Peirce project. The repo holds code only; the source data is a restricted Zenodo record (10.5281/zenodo.24821677, a single `dating-peirce.zip`, 15+ GB) fetched locally into `data/` (git-ignored).

## Commands

```
cp .env.example .env              # then set ZENODO_TOKEN (the ?token= part of the share link)
python3 scripts/download.py       # download, MD5-verify, and unzip; idempotent
python3 scripts/download.py --no-unzip
```

Python 3.9+, standard library only (no dependencies, no tests or linter yet).

Timeline web page (Vite + D3, static output, no framework):

```
python3 scripts/build_timeline.py   # dataset → web/public/timeline.json (git-ignored, derived from restricted data)
cd web && npm install
npm run dev                         # local dev server with reload
npm run build                       # static site in web/dist/ (relative base, deployable anywhere)
```

Two views share state in `web/src/main.js` (controls, search, tooltip, detail panel, table):
- `rows.js` ("By unit", default): one row per unit: a colored vertical tick (2×3 px) per dating system, joined by a gray line from first to last mark (Irvine, Kloesel, Houghton, Logic Notebook, MAD-P); year ranges get a dot at each end; sort by first, last, or average dating, or by one dating system; plus filter controls.
- `lanes.js` ("By system"): one lane per system with dots stacked by year.

`common.js` defines the systems (colors) and date helpers. Colors are the validated categorical slots in `web/src/style.css` (light mode only, by choice).

## Download pipeline (`scripts/download.py`)

- Reads `ZENODO_RECORD` / `ZENODO_TOKEN` from `.env` (env vars take precedence) and appends the token as a `?token=` query param.
- Handles both legacy Zenodo (`files` as a list) and InvenioRDM (`files.entries` dict) API shapes.
- Downloads to `data/raw/<key>.part`, verifies MD5, then renames. Existing files with matching checksums are skipped.
- Extracts each zip into `data/extracted/<zip-stem>/`, rejects path-traversal entries, and writes a `.extracted` marker to skip re-extraction. Delete the marker to force a re-extract.

`.env` contains a live access token: never print, commit, or send it anywhere.

## Dataset layout

The dataset root is `data/extracted/dating-peirce/dating-peirce/` (the name is nested twice) and has its own `README.md`.

- `training/`: 990 dated units (~40k pages). `undated/`: 631 undated units (~7.4k pages). Each split has an `index.csv` with one row per unit: `folder, unit_id, manuscript_id, shelfmark, title, unit_type, year_start, year_end, date_source, pages, images, tokens`.
- Unit folder name: `<manuscript>__<title>__<unit_id>`, where `unit_id` ends with `--<year_start>-<year_end>` or `--undated`. The middle segment describes how the unit was built (`single-folder`, `ms-fallback`, `dated-block-...`).
- Inside each unit:
  - `transcriptions/unit_metadata.json`: unit metadata.
  - `transcriptions/NNNN__<page>.json`: transcription for one page.
  - `images/NNNN__<page>.jpg`: the page image. It has the same base name as its transcription.
  - `annotations/date.json`: the assigned date and its source.
  - `prediction.json` (in `undated/` only): MAD-P's most likely year and its probability, the 80% credible years, and per-year probabilities for 1849–1914.
- Date precedence: Irvine > Kloesel > Houghton catalog, plus page-level dates for the Logic Notebook (MS 339). Some units have year ranges (`year_start != year_end`). When Irvine and Houghton disagree, Irvine's date is used and Houghton's is kept in the metadata.
- The dataset excludes units with fewer than 50 tokens and units by authors other than Peirce.
