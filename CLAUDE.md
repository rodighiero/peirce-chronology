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
python3 scripts/build_timeline.py   # dataset → web/public/timeline.json and transcriptions/<unit id>.json (committed, so Git-based deploys include them)
npm install
npm run dev                         # local dev server with reload
npm run build                       # static site in dist/ (relative base, deployable anywhere)
python3 scripts/deploy.py           # rebuild data + site, force-push dist/ to gh-pages (GitHub Pages: rodighiero.github.io/peirce-chronology)
```

Every push to `main` also deploys: `.github/workflows/deploy.yml` builds the committed page and data and force-pushes `dist/` to `gh-pages`. CI has no dataset, so after changing the data run `build_timeline.py` locally and commit `web/public/`.

`web/src/main.js` holds the detail panel, which floats over the bottom of the chart in three zones with fixed lines (every unit uses the same lines in the same places, so values change in place while hovering): the unit (shelfmark and pages, MS number, the whole title in a fixed three-line slot, then the catalogue date, Robin's classification, box and microfilm reels, and token count), its dates (mirroring the left zone: a heading, the MAD-P year large in red with its probability and 80% interval on the line below, then one line per catalogue, "—" when absent; the swatches are the legend), and, under a "Distribution" heading like the other zones' headings, MAD-P's per-year probability chart (its probability axis is fixed for all units, up to the dataset's highest) with each catalogue date as a vertical colored line across the plot (a range gets a line at each end and a faint fill between). There is no home screen: the panel always shows a unit, the hovered one, and a click pins it. Enter opens the shown unit's Houghton finding-aid record (Harvard persistent link from its first catalogue ID) in a new tab; 0, 1 and 2 filter the chart's units (all, undated only, dated only; the active one's key cap is drawn dark; switching keeps the hovered unit if it is still shown, otherwise moves to the row closest to it in time). Space pins the shown unit, or unpins it if it is the pinned one; a click does the same for the row under the pointer, so clicking another row while one is pinned moves the pin there (the lens stays put). While a unit is pinned (by Space, a click or a bookmark) the view is locked where it was (the lens keeps its focus across the redraw, `lastFocus` in `rows.js`), and neither the pointer nor the arrow keys move the hover or the lens until it is unpinned. B bookmarks the shown unit or removes its bookmark (ids kept in `localStorage`); a bookmarked row gets a dark ribbon in the chart's right margin, which follows the lens, and a "Bookmarked" tag in the panel. Bookmarked units are listed in a panel at the top right (`#bookmarks`, hidden when empty; the chart is empty there, since late years sit low), in time order with MS number, title and date (MAD-P's year in red, else the catalogue date); its lines show a pointer cursor, the chart's hover ignores the pointer over it, and clicking a line pins the unit and moves the chart to it (switching to all units if the filter hides it). T opens or closes a transcription pane on the right (`#reader`; Escape closes it): the shown unit's pages, text only (transcriptions may be published, the microfilm images may not), following the shown unit while open (fetched from `transcriptions/<unit id>.json` after a 120 ms pause, cached); the chart's hover ignores it (`data-hold`), and the bookmarks panel moves to its left. The Robin panel (below) also has, at its top, a title field (`#title-filter`) that keeps units whose title contains the typed text (case and accents ignored, after a 150 ms pause; Escape clears it; the keys don't act while typing there), combined with the other filters. A Robin panel at the bottom left (`#robin`, above the key line, where the chart is empty) lists Robin's classification (`robin` codes such as `I.D` in `timeline.json`, labels in its top-level `robin` list), each with its number of units under the 0/1/2 filter; clicking categories adds or removes them from a second filter combined with that one ("All" clears it), keeping the same moment in time; jumping to a bookmark the filters hide drops the filter that hides it. A line of small key caps (`.keys` in `web/index.html`, `data-hold`) lists these keys; each can be clicked (a key, or the label of a line with one key), which sends the same key press (`data-key`, with Shift for `data-shift`), just above the panel, on the left, in the gap under the chart's last row; `rows.js` draws the chart as the page background, filling the window (its rows end above the bottom panel; no zoom or pan). Time is horizontal, with no axis: years run left to right, a light vertical line marks each decade with its year written at its top, one row per unit, spread evenly to fit the window height inside margins (`MARGIN` in `rows.js`; rows may be thinner than a pixel and overlap; the decade lines still span the whole window), sorted top to bottom by average dating. The focus is the model (MAD-P, red `--model`), which dates only the undated units: each such row shows its per-year probabilities as a red strip (opacity grows with √p) with a wider solid mark at the most likely year. Human-dated rows are context: each system keeps its own hue away from red, but lighter and less saturated (`--irvine` blue, `--kloesel` teal, `--houghton` violet, `--logic` gold), joined by a light gray (`--track`) hairline from first to last mark; year ranges get a mark at each end. Sizes are perceptual, not pixel-exact: marks fill their row's height (up to 3 px) and are at least 2 px wide (the model's 3 px). The mouse cursor is visible everywhere; the up/down arrows step the hovered row (Shift: by ten), sliding the lens along, and the next mouse move takes the hover back to the pointer (the lens glides there if it is far); the hover follows only the pointer's up–down position across the whole window width (in the top margin it picks the nearest row; over the bottom panel or outside the window the hover and lens stay at the pointer's last position; before the pointer has moved they start on the middle row; when the pointer comes back more than the lens's radius away, the lens glides to it over 350 ms, `GLIDE_MS` in `rows.js`; leaving the window through its top edge glides to the first row, through its bottom edge to the last). Near the pointer a sticky lens, a fifth of the chart's height (`LENS_SHARE`), spaces the rows inside it evenly (at least `LABEL_GAP` px apart), draws them taller (`LENS_MARK`) with a thicker line, and writes each one's MS number beside it in the left margin (6 px type), so the lens is exactly as tall as that list; the rows it pushes aside are squeezed into the rows next to it (over `LENS_SPREAD` times the room it takes), and every row always stays inside the chart: at the top and bottom the lens stops at the edge, the squeeze moves to the other side, and the pointer goes on to the first or last row; it is drawn as a pane of glass (one static SVG gradient plus thin edges, moved by a transform; avoid SVG filters there, they make it slow). Hovered and selected rows are redrawn on top in a highlight layer (soft band, dark line, larger white-outlined marks, MS number in the left margin); hovering an unselected row dims the rest to 0.7.

`common.js` defines the systems (colors) and date helpers. Colors are CSS variables named after the systems in `web/src/style.css` (light mode only, by choice).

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
