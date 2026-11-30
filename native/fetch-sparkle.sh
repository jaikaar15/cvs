#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
sparkle="$PWD/native/vendor/Sparkle"
if [[ -x "$sparkle/bin/generate_appcast" && -f "$sparkle/Sparkle.framework/Versions/B/Sparkle" ]]; then exit 0; fi
mkdir -p native/vendor
tmp="$(mktemp -d native/vendor/.sparkle.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT
curl --fail --location --retry 3 --output "$tmp/sdk.tar.xz" https://github.com/sparkle-project/Sparkle/releases/download/2.10.1/Sparkle-2.10.1.tar.xz
test "$(shasum -a 256 "$tmp/sdk.tar.xz" | cut -d ' ' -f1)" = 1a856d2a9edb8e628de88121d7be04cf0e2167f8641650b78fca00b14244cf27
mkdir "$tmp/sdk"
tar -xJf "$tmp/sdk.tar.xz" -C "$tmp/sdk"
mv "$tmp/sdk" "$sparkle"
