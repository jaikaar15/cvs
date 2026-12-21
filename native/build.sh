#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/node/bin:$PATH"
export CLANG_MODULE_CACHE_PATH="${TMPDIR:-/tmp}/cvs-swift-module-cache"
app="${1:-$PWD/CVS.app}"
./native/fetch-sparkle.sh
sparkle="$PWD/native/vendor/Sparkle"
mkdir -p "$(dirname "$app")"
identifier=local.cvs.simulator
if [[ "${CVS_LOCAL_PREVIEW:-0}" == 1 ]]; then identifier=local.cvs.simulator.preview; fi
if [[ -e "$app" ]] && [[ "$(plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist" 2>/dev/null || true)" != "$identifier" ]]; then
  echo "Destination already contains another file or application." >&2
  exit 1
fi
scratch="$(mktemp -d "$(dirname "$app")/.cvs-build.XXXXXX")"
stage="$scratch/CVS.app"
trap 'if [[ -d "$scratch/previous" && ! -e "$app" ]]; then mv "$scratch/previous" "$app"; fi; rm -rf "$scratch"' EXIT
mac="$stage/Contents/MacOS"
res="$stage/Contents/Resources"
mkdir -p "$mac" "$res" "$stage/Contents/Frameworks"
if [[ ! -f public/level-up-intro.mp4 || ! -d public/models/parts ]]; then
  echo "Restore the CVS media with native/restore-media.sh before building." >&2
  exit 1
fi
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --outDir "$res/site"
cp native/App.swift "$scratch/main.swift"
xcrun swiftc -O "$scratch/main.swift" native/IQController.swift -F "$sparkle" -framework Sparkle -Xlinker -rpath -Xlinker @executable_path/../Frameworks -o "$mac/CVS"
xcrun swiftc -O native/Tracer.swift -o "$mac/Tracer"
cp "$(command -v node)" "$mac/node"
cp native/{FieldLight.metal,server.mjs} lan-discovery.ts online-signaling.ts "$res/"
cp native/Info.plist "$stage/Contents/"
ditto "$sparkle/Sparkle.framework" "$stage/Contents/Frameworks/Sparkle.framework"
python3 - "$stage/Contents/Info.plist" <<'PYCONF'
import json, os, plistlib, sys
from pathlib import Path
config = json.loads(Path("native/updates.json").read_text())
file = Path(sys.argv[1])
plist = plistlib.loads(file.read_bytes())
plist["CFBundleVersion"] = os.environ.get("CVS_BUILD", str(config["build"]))
plist["CFBundleShortVersionString"] = os.environ.get("CVS_VERSION", config["version"])
feed = os.environ.get("CVS_UPDATE_FEED") or (
    f'https://github.com/{config["repository"]}/releases/latest/download/appcast.xml' if config["repository"] else "")
if os.environ.get("CVS_LOCAL_PREVIEW") == "1":
    plist["CFBundleIdentifier"] = "local.cvs.simulator.preview"
    plist["CFBundleName"] = "CVS Revamp"
    feed = ""
if feed:
    plist["SUFeedURL"] = feed
plist["SUPublicEDKey"] = config["publicKey"]
plist["SUEnableAutomaticChecks"] = bool(feed)
plist["SUAutomaticallyUpdate"] = False
plist["SUVerifyUpdateBeforeExtraction"] = True
plist["LSMinimumSystemVersion"] = "13.0"
file.write_bytes(plistlib.dumps(plist))
PYCONF
codesign --force --deep --sign - "$stage"
codesign --verify --deep "$stage"
if [[ -e "$app" ]]; then mv "$app" "$scratch/previous"; fi
mv "$stage" "$app"
echo "$app"
