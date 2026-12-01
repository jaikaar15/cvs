#!/bin/bash
# Separate local QA target; deliberately not called by native/build.sh or release.py.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "$(uname -s)" != Darwin ]]; then echo 'Storage QA requires macOS/WebKit.' >&2; exit 78; fi
app="${1:?Usage: native/qa/build-storage-qa.sh /absolute/new/path/CVS-Storage-QA.app}"
if [[ "$app" != /* || -e "$app" ]]; then echo 'Choose a new absolute QA bundle path; existing paths are never replaced.' >&2; exit 1; fi
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then echo 'Tracked source is dirty; build the exact clean review commit.' >&2; exit 1; fi
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
xcrun swiftc -swift-version 5 -target "$(uname -m)-apple-macosx13.0" -O native/qa/StorageHarness.swift -o "$app/Contents/MacOS/CVS"
cp "$(command -v node)" "$app/Contents/MacOS/node"
cp native/qa/{storage-ops.js,server.mjs} "$app/Contents/Resources/"
python3 - "$app/Contents/Info.plist" "$(git rev-parse HEAD)" <<'PY'
import plistlib,sys
from pathlib import Path
Path(sys.argv[1]).write_bytes(plistlib.dumps({
 'CFBundleIdentifier':'local.cvs.simulator','CFBundleName':'CVS',
 'CFBundleDisplayName':'CVS Storage QA — disposable accounts only','CFBundleExecutable':'CVS',
 'CFBundlePackageType':'APPL','CFBundleVersion':'0','CFBundleShortVersionString':'0.0.0',
 'CVSStorageQA':True,'CVSQACommit':sys.argv[2], 'LSMinimumSystemVersion':'13.0',
 'NSAppTransportSecurity':{'NSAllowsLocalNetworking':True}}))
PY
"$app/Contents/MacOS/CVS" --self-test
printf '%s\n' "$app"
