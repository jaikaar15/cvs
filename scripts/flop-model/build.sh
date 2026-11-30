#!/bin/bash
# Regenerates src/robots/flopParts.ts from model.js (part placements read off VEX's Flop 3D build instructions).
# Edit model.js, then run: scripts/flop-model/build.sh
set -e
D="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$D/../.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.local/node/bin:$PATH"
TMP="$(mktemp -d)"
python3 -c "
import sys
s=open(sys.argv[1]).read(); m=open(sys.argv[2]).read()
open(sys.argv[3],'w').write(s.replace('//@MODEL@', m))" "$D/genflop.mjs" "$D/model.js" "$TMP/gen_built.mjs"
node "$TMP/gen_built.mjs" src/robots/flopParts.ts
rm -rf "$TMP"
npx tsc --noEmit -p . 2>&1 | grep -i flop | head || true
