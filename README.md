# Peirce Chronology

Dating the Peirce manuscripts. Part of the [Peirce Interprets Peirce](https://peirce-team.github.io/website/) project.

## Data

The source data is the Zenodo dataset [10.5281/zenodo.24821677](https://doi.org/10.5281/zenodo.24821677) (CC BY 4.0, currently restricted, access via share link). It is a single archive, `dating-peirce.zip`, larger than 15 GB. It is not stored in this repository.

## Setup

1. Copy `.env.example` to `.env`.
2. Paste the token from the Zenodo share link (the part after `?token=`) into `ZENODO_TOKEN`.
3. Run:

```
python3 scripts/download.py
```

The script downloads every file in the record, checks it against Zenodo's MD5 checksum, and unzips it. Running it again skips what is already done.

Use `--no-unzip` to download only.

## Timeline

A web page that compares the dating systems for every unit in the dataset. Each unit is a row, years run left to right, and rows are sorted by average date. MAD-P's estimates for the undated units are shown in red, as a strip of per-year probabilities with a mark at the most likely year. The human catalogue dates (Irvine, Kloesel, Houghton, Logic Notebook) are shown in quieter colors.

Moving the pointer up and down hovers a unit. A lens magnifies the rows around the pointer and labels each with its MS number. The panel at the bottom shows the hovered unit's title, its catalogue dates, the MAD-P estimate and the full probability distribution. Click to pin a unit. Type an MS number or part of a title to find units, and press Esc to clear.

Build the data, then run the page:

```
python3 scripts/build_timeline.py
cd web
npm install
npm run dev
```

`build_timeline.py` reads the extracted dataset and writes `web/public/timeline.json`. That file is derived from the restricted data, so it is ignored by git. `npm run build` writes a static site to `web/dist/` that can be served from any folder.

The page is online at https://rodighiero.github.io/peirce-chronology/. To publish a new version:

```
python3 scripts/deploy.py
```

The script rebuilds `timeline.json` from the local dataset, builds the site, and force-pushes `web/dist/` to the `gh-pages` branch, which GitHub Pages serves. Only the page and its `timeline.json` (under 1 MB) are published, not the dataset. Use `--no-data` to reuse the existing `timeline.json`.

## Folder structure

```
peirce-chronology/
├── scripts/
│   ├── download.py         download and unzip the Zenodo data
│   ├── build_timeline.py   extract every unit's dates for the timeline
│   └── deploy.py           publish the timeline on GitHub Pages
├── web/                 timeline page (Vite + D3)
│   ├── src/             page code and styles
│   └── public/          timeline.json (ignored by git)
├── data/                ignored by git
│   ├── raw/             downloaded archive
│   └── extracted/       unzipped contents
├── .env                 record ID and token (ignored by git)
├── .env.example         template for .env
└── README.md
```

## Notes

- Keep `.env` private: the token grants access to the restricted record.
- Extraction needs free disk space at least equal to the unzipped size, on top of the archive itself.
- The scripts require Python 3.9+ and no external packages. The timeline page requires Node.js.

## Citation

Dataset:

Zangari, Lorenzo. 2026. "Dataset for Dating Peirce's Manuscripts." Zenodo. https://doi.org/10.5281/zenodo.24821677.

Project:

Peirce Interprets Peirce. n.d. "Peirce Interprets Peirce: A Digital Humanities Project on Charles S. Peirce's Manuscripts." Accessed December 5, 2026. https://peirce-team.github.io/website/.

The DOI 10.5281/zenodo.24821677 identifies this version of the dataset; 10.5281/zenodo.24821676 always resolves to the latest version.
