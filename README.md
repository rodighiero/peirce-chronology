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

## Folder structure

```
peirce-chronology/
├── scripts/
│   └── download.py      download and unzip the Zenodo data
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
- Requires Python 3.9+ and no external packages.

## Citation

Dataset:

Zangari, Lorenzo. 2026. "Dataset for Dating Peirce's Manuscripts." Zenodo. https://doi.org/10.5281/zenodo.24821677.

Project:

Peirce Interprets Peirce. n.d. "Peirce Interprets Peirce: A Digital Humanities Project on Charles S. Peirce's Manuscripts." Accessed December 5, 2026. https://peirce-team.github.io/website/.

The DOI 10.5281/zenodo.24821677 identifies this version of the dataset; 10.5281/zenodo.24821676 always resolves to the latest version.
