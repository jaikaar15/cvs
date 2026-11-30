#!/bin/bash
# Restore the large intro video from an existing CVS app or a GitHub release.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f public/level-up-intro.mp4 ]]; then exit 0; fi
existing="${1:-$PWD/CVS.app}"
if [[ -f "$existing/Contents/Resources/site/level-up-intro.mp4" ]]; then
  cp "$existing/Contents/Resources/site/level-up-intro.mp4" public/
  exit 0
fi
repo="$(python3 -c 'import json; print(json.load(open("native/updates.json"))["repository"])')"
test -n "$repo"
gh="$PWD/native/vendor/gh"
if [[ ! -x "$gh" ]]; then gh=gh; fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
"$gh" release download --repo "$repo" --pattern 'CVS-*.zip' --dir "$tmp"
ditto -xk "$tmp"/CVS-*.zip "$tmp/unpacked"
cp "$tmp/unpacked/CVS.app/Contents/Resources/site/level-up-intro.mp4" public/
