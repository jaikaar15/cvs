#!/bin/bash
# Regenerates src/robots/robohiveParts.ts from genrobohive.mjs (RoboHive part placements read off its CAD instructions).
# Edit genrobohive.mjs, then run: scripts/robohive-model/build.sh
set -e
D="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$D/../.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.local/node/bin:$PATH"
node "$D/genrobohive.mjs" src/robots/robohiveParts.ts
npx tsc --noEmit -p . 2>&1 | grep -i robohive | head || true
