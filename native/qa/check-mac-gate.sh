#!/bin/bash
# Canonical CPU/game/build gates only: no native/release.py, codesign, Keychain, feed or upload.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "$(uname -s)" != Darwin ]]; then echo 'Run this gate on the actual publishing Mac.' >&2; exit 78; fi
out="${1:?Usage: native/qa/check-mac-gate.sh /absolute/new/evidence-directory}"
if [[ "$out" != /* || -e "$out" ]]; then echo 'Choose a new absolute evidence directory.' >&2; exit 1; fi
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then echo 'Tracked source is dirty; use the exact clean review commit.' >&2; exit 1; fi
mkdir -p "$out"
stage=environment
trap 'status=$?; if [[ "$status" != 0 ]]; then printf "FAIL: %s (exit %s); no publication attempted.\n" "$stage" "$status" > "$out/result.txt"; fi' EXIT
{ git rev-parse HEAD; sw_vers; uname -m; node --version; npm --version; } > "$out/environment.txt"
stage=npm-ci
npm ci > "$out/npm-ci.log" 2>&1
stage=qa-tests
node --test native/qa/check-storage.mjs native/qa/check-server.mjs > "$out/qa-tests.log" 2>&1
python3 native/qa/check-bundle-checker.py >> "$out/qa-tests.log" 2>&1
# This is the same strict command native/release.py invokes. No threshold override.
stage=canonical-npm-test
npm test > "$out/npm-test.log" 2>&1
stage=production-web-build
npm run build > "$out/web-build.log" 2>&1
printf 'PASS: canonical test/build gates only; no native install, signing or publication performed.\n' | tee "$out/result.txt"
