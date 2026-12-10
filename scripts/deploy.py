"""Publish the timeline page on GitHub Pages.

Rebuilds web/public/timeline.json from the local dataset, builds the static site, and force-pushes
dist/ to the gh-pages branch, which GitHub Pages serves. Only the site is published (the page, its
timeline.json, and the page transcriptions as text), never the rest of the dataset (no microfilm images).

    python3 scripts/deploy.py              # rebuild the data, build, publish
    python3 scripts/deploy.py --no-data    # reuse the existing timeline.json
"""

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DIST = ROOT / "dist"


def run(cmd, cwd=ROOT):
    print("$", " ".join(cmd))
    subprocess.run(cmd, cwd=cwd, check=True)


def output(cmd, cwd=ROOT):
    return subprocess.run(cmd, cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--no-data", action="store_true", help="skip rebuilding web/public/timeline.json")
    args = parser.parse_args()

    if not args.no_data:
        run([sys.executable, "scripts/build_timeline.py"])
    if not (WEB / "public" / "timeline.json").exists():
        sys.exit("web/public/timeline.json is missing: run without --no-data (needs the dataset in data/).")
    if not (ROOT / "node_modules").exists():
        run(["npm", "install"])
    run(["npm", "run", "build"])

    remote = output(["git", "remote", "get-url", "origin"])
    commit = output(["git", "rev-parse", "--short", "HEAD"])
    dirty = " (with uncommitted changes)" if output(["git", "status", "--porcelain"]) else ""

    # A fresh one-commit branch each time, so gh-pages never accumulates old builds.
    with tempfile.TemporaryDirectory() as tmp:
        site = Path(tmp) / "site"
        shutil.copytree(DIST, site)
        (site / ".nojekyll").touch()  # serve files as they are, without Jekyll
        run(["git", "init", "-q", "-b", "gh-pages"], cwd=site)
        run(["git", "add", "-A"], cwd=site)
        run(["git", "commit", "-q", "-m", f"Publish timeline site from {commit}{dirty}"], cwd=site)
        run(["git", "push", "-q", "-f", remote, "gh-pages"], cwd=site)

    owner_repo = remote.rstrip("/").removesuffix(".git").split("github.com")[-1].lstrip(":/")
    owner, repo = owner_repo.split("/", 1)
    print(f"Published: https://{owner}.github.io/{repo}/ (GitHub Pages takes about a minute to update)")


if __name__ == "__main__":
    main()
