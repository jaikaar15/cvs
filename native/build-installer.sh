#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export CLANG_MODULE_CACHE_PATH="${TMPDIR:-/tmp}/cvs-swift-module-cache"
destination="${1:-$PWD/.releases/CVS Installer.app}"
mkdir -p "$(dirname "$destination")"
stage="$(mktemp -d "$(dirname "$destination")/.cvs-installer.XXXXXX")"
trap 'if [[ -d "$stage/previous.app" && ! -e "$destination" ]]; then mv "$stage/previous.app" "$destination"; fi; rm -rf "$stage"' EXIT
app="$stage/CVS Installer.app"
mkdir -p "$app/Contents/MacOS"
python3 - "$stage/InstallerConfig.swift" "$app/Contents/Info.plist" <<'PY'
import json, plistlib, re, sys
from pathlib import Path
config = json.loads(Path('native/updates.json').read_text())
repo = config['repository']
assert re.fullmatch(r'[\w.-]+/[\w.-]+', repo)
Path(sys.argv[1]).write_text('import Foundation\nenum InstallerConfig {\n'
    + '    static let repository = ' + json.dumps(repo) + '\n'
    + '    static let publicKey = ' + json.dumps(config['publicKey']) + '\n'
    + '    static let feed = URL(string: "https://github.com/" + repository + "/releases/latest/download/appcast.xml")!\n}\n')
Path(sys.argv[2]).write_bytes(plistlib.dumps({
    'CFBundleIdentifier': 'local.cvs.installer', 'CFBundleName': 'CVS Installer',
    'CFBundleDisplayName': 'CVS Installer', 'CFBundleExecutable': 'CVS Installer',
    'CFBundlePackageType': 'APPL', 'CFBundleVersion': '1',
    'CFBundleShortVersionString': '1.0', 'LSMinimumSystemVersion': '13.0',
    'NSHighResolutionCapable': True
}))
PY
xcrun swiftc -O -target arm64-apple-macos13.0 native/installer/main.swift native/installer/InstallCore.swift "$stage/InstallerConfig.swift" -o "$app/Contents/MacOS/CVS Installer"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
if [[ -e "$destination" ]]; then
  test "$(plutil -extract CFBundleIdentifier raw -o - "$destination/Contents/Info.plist")" = local.cvs.installer
  mv "$destination" "$stage/previous.app"
fi
mv "$app" "$destination"
archive="$(dirname "$destination")/CVS-Installer.zip"
ditto -c -k --keepParent "$destination" "$archive"
echo "$archive"
