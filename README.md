# Peirce Chronology

Dating the Peirce manuscripts. Part of the [Peirce Interprets Peirce](https://peirce-team.github.io/website/) project.

**Timeline:** https://rodighiero.github.io/peirce-chronology/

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

The page is online at https://rodighiero.github.io/peirce-chronology/.

A web page that compares the dating systems for every unit in the dataset. Each unit is a row, years run left to right, and rows are sorted by average date. MAD-P's estimates for the undated units are shown in red, as a strip of per-year probabilities with a mark at the most likely year. The human catalogue dates (Irvine, Kloesel, Houghton, Logic Notebook) are shown in quieter colors.

Moving the pointer up and down hovers a unit. A lens magnifies the rows around the pointer and labels each with its MS number; at the top and bottom of the chart it stops at the edge. When the pointer leaves the window, the lens and the hovered unit stay where they were. The panel at the bottom always shows a unit: its title, its catalogue dates, the MAD-P estimate and the full probability distribution, on the same scale for every unit. The up and down arrows move to the previous or next unit (with Shift, ten at a time). Click to pin a unit. Type an MS number or part of a title to find units, and press Esc to clear.

Build the data, then run the page:

```
python3 scripts/build_timeline.py
npm install
npm run dev
```

`build_timeline.py` reads the extracted dataset and writes `web/public/timeline.json`: the dates, titles and MAD-P probabilities the page shows (under 1 MB). It is a build product, so it is not committed to `main`. `npm run build` writes a static site to `dist/` that can be served from any folder.

### Deploy

To publish a new version online:

```
python3 scripts/deploy.py
```

The script rebuilds `timeline.json` from the local dataset, builds the site, and force-pushes `dist/` to the `gh-pages` branch, which GitHub Pages serves (it updates in about a minute). Only the page and its `timeline.json` are published, not the dataset, which anyone can download from Zenodo. The dataset is only on your machine, so deploying is done locally, not by GitHub Actions. Use `--no-data` to reuse the existing `timeline.json`.

## Folder structure

```
peirce-chronology/
├── scripts/
│   ├── download.py         download and unzip the Zenodo data
│   ├── build_timeline.py   extract every unit's dates for the timeline
│   └── deploy.py           publish the timeline on GitHub Pages
├── web/                    timeline page (Vite + D3)
│   ├── src/                page code and styles
│   └── public/             timeline.json (ignored by git)
├── dist/                   built site (ignored by git, published to gh-pages)
├── data/                   ignored by git
│   ├── raw/                downloaded archive
│   └── extracted/          unzipped contents
├── .env                    record ID and token (ignored by git)
├── .env.example            template for .env
├── package.json            npm scripts (dev, build)
├── vite.config.js          serves and builds web/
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
