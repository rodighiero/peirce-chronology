#!/usr/bin/env -S python3 -u
"""Download all files from a (restricted) Zenodo record into data/raw/,
then unzip any .zip archives into data/extracted/<name>/.

Reads ZENODO_RECORD and ZENODO_TOKEN from .env (or the environment).
Skips files already present with a matching MD5 checksum,
and archives already extracted.
Usage: python3 scripts/download.py [--no-unzip]
"""
import hashlib, json, os, sys, urllib.parse, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "raw"
EXTRACTED = ROOT / "data" / "extracted"


def load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def with_token(url, token):
    if not token:
        return url
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}token={urllib.parse.quote(token)}"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "peirce-chronology/0.1"})
    return urllib.request.urlopen(req, timeout=60)


def md5(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    load_env()
    record = os.environ.get("ZENODO_RECORD")
    token = os.environ.get("ZENODO_TOKEN", "")
    if not record:
        sys.exit("Set ZENODO_RECORD in .env")

    with get(with_token(f"https://zenodo.org/api/records/{record}", token)) as r:
        meta = json.load(r)
    print("Record:", meta.get("metadata", {}).get("title", record))

    files = meta.get("files", [])
    if isinstance(files, dict):  # InvenioRDM shape: {"entries": {...}}
        files = list(files.get("entries", {}).values())
    if not files:
        sys.exit("No files visible. Check the token.")

    OUT.mkdir(parents=True, exist_ok=True)
    for f in files:
        key = f["key"]
        dest = OUT / key
        checksum = (f.get("checksum") or "").removeprefix("md5:")
        if dest.exists() and checksum and md5(dest) == checksum:
            print(f"✓ {key} (up to date)")
            continue
        links = f.get("links", {})
        url = links.get("content") or links.get("self") or \
            f"https://zenodo.org/api/records/{record}/files/{urllib.parse.quote(key)}/content"
        if not url.endswith("/content"):
            url += "/content"
        print(f"↓ {key} ({f.get('size', '?')} bytes)")
        tmp = dest.with_suffix(dest.suffix + ".part")
        dest.parent.mkdir(parents=True, exist_ok=True)
        with get(with_token(url, token)) as r, open(tmp, "wb") as out:
            while chunk := r.read(1 << 20):
                out.write(chunk)
        if checksum and md5(tmp) != checksum:
            sys.exit(f"Checksum mismatch for {key}")
        tmp.replace(dest)
    print("Downloaded →", OUT)

    if "--no-unzip" not in sys.argv:
        for z in sorted(OUT.glob("*.zip")):
            unzip(z)


def unzip(archive):
    dest = EXTRACTED / archive.stem
    marker = dest / ".extracted"
    if marker.exists():
        print(f"✓ {archive.name} (already extracted)")
        return
    print(f"⇲ Extracting {archive.name} → {dest}")
    dest.mkdir(parents=True, exist_ok=True)
    root = dest.resolve()
    with zipfile.ZipFile(archive) as zf:
        members = zf.infolist()
        for i, m in enumerate(members, 1):
            target = (dest / m.filename).resolve()
            if root not in target.parents and target != root:
                sys.exit(f"Unsafe path in archive: {m.filename}")
            zf.extract(m, dest)
            if i % 1000 == 0 or i == len(members):
                print(f"  {i}/{len(members)} files", flush=True)
    marker.write_text(archive.name + "\n")
    print("Extracted →", dest)


if __name__ == "__main__":
    main()
