# Six-bar SG6 route investigation

Draft [PR #9](https://github.com/jaikaar15/cvs/pull/9), branch `feat/sixbar-app-prototype`. QA code is **7058162f871249bd6d0fb40f23674cc9f68ed312**. Production source and native files are unchanged from tested runtime **14bcdd2e4dcc41b3ecad69befab5d743a96b9e6d**. All 106 files in the newly built web bundle match the earlier build's SHA-256 manifest. This checkpoint changes driving/QA routes and adds observations; it does not change robot geometry, physics, rules, scoring or warnings.

## Official rule basis

Checked the official Level Up v2.1 [SG6 text](https://manuals.vex.com/iq/level-up/v2.1/game/), [definitions](https://manuals.vex.com/iq/level-up/v2.1/definitions/) and [Q&A 3201 and 3305](https://events.vex.com/faqs/50/printable) on December 1, 2026. Possession concerns full robot support or control maintained through movement in all directions. Plowing concerns intentional movement across the floor. The one-bag restriction includes simultaneous possession and plowing. Incidental bumps, driving over a bag, and short displacement of another bag are not automatically violations. Movement exceeding one tile is guidance for significant plowing; the official referee still judges the circumstances. Those criteria support distinguishing the observed routes below. No CAD or creator host was retried.

## What actually triggered the old warnings

`scripts/probe-sixbar-sg6.ts` runs the original MatchRunner layouts and ordinary mapped keyboard commands. It records simulator time, robot pose, every bag position, actual named contact pairs/normals, monitor distance history and active warnings at each monitor update. It never assigns a live body pose, bag velocity, score or clock. Traces are at approximately 0.25-second monitor intervals; they are not exhaustive substep contact recordings.

With the former 24-inch retreat:

| Side | Held bag | Other bag | First SG6 sample | Evidence |
| --- | --- | --- | --- | --- |
| A / Driving Skills | skills-yellow-4 | skills-red-7 | 26.667 s | The other bag travels from roughly (20.6, 32.1) toward (13.7, 11.3) inches during the loaded approach. It remains floor-level while the yellow bag is lifted. |
| B / Teamwork Solo | yellow-1 | blue-5 | 26.133 s | Named wheel contact with blue-5 accompanies yellow-1 on the scoop. One observed contact episode alone displaces blue-5 13.616 inches between 23.467 and 27.733 s; the later approach pushes it farther. |

The baseline therefore contains **real simultaneous carrying and significant floor-bag transport**, not merely a warning caused by touching a second bag. The B-side first flagged sample has `wheel:left-1` against `bag:blue-5:0`, while the scoop/roller contacts yellow-1 at about 0.344 m height. Full timestamped traces and episode summaries are in `artifacts/sixbar-sg6/`.

The monitor's `carried` distance map survives contact gaps despite its existing comment saying it resets. That is a known heuristic limitation, not sufficient evidence to dismiss these warnings. Naively resetting on every sampled gap would erase much of the real A-side plowing sequence because contacts bounce between samples. No rules correction or warning suppression is included. The old B-side 24-inch route remains a positive SG6 test.

## Earlier turn, same field

The revised route retreats to the **22-inch line**, rather than 24, before lifting/turning toward L4. Everything else uses the normal controls and original 29/38-bag match layouts. On the two instrumented 60 FPS runs, the incidental other-bag displacement stays below a tile: maximum displacement from its start is 7.559 inches (A) / 7.337 inches (B), and the existing monitor's accumulated distances stay at 8.697 / 8.005 inches. Both finish with physical L4 score 16 and no SG6 warning. This agrees with the incidental-contact guidance; it is not a claim that no contact occurred.

The deterministic acceptance matrix now checks the clean 22-inch route on both sides at 30/60/120 FPS, nearby 21.5- and 22.5-inch routes on both sides at 60 FPS, and the old plowing route as a positive warning control. Every case still requires physical carry, detached L4 score, retention through the full match and reset. Clean cases require an empty final warning list. Existing per-test deadlines and scoring assertions are unchanged.

On exact QA code **7058162f871249bd6d0fb40f23674cc9f68ed312**, **13/13 targeted tests pass** with one worker: ten clean complete matches, one positive SG6 match, and two linkage/control checks. None of the ten clean routes stalls or misses L4. The old 24-inch B route finishes but retains its SG6 warning. This samples a half-inch variation on each side of the chosen turn line; it does not prove the historical intermittent stall impossible.

**2/2 full Chromium keyboard matches pass** through the normal picker on the original 29/38-bag layouts. Both retain 16 points through 60.05 simulated seconds, report zero accumulated warnings, and reset to zero using the results button. The same fresh-profile run passes team save/reload/cancel edit → Practice/Retry, manual lift cancellation, pause/resume and normal six-bar Coding Skills run/pause/resume/stop. There are zero page errors. Carry, placement, both final results and the stopped autonomous screen were visually inspected. Screenshots and raw read-only telemetry are retained under `artifacts/sixbar-sg6/browser-clean/`.

Production TypeScript/build passes. The 106 rebuilt web files match the previous manifest exactly. The existing **328/328 full functional run** on unchanged runtime **14bcdd2** remains in the previous checkpoint; it has not been represented as a new full-suite run. Captured console logs only normalize trailing spaces/tabs. Machine-readable counts and trace summaries are in `artifacts/sixbar-sg6/checkpoint.json`.

## Reproduce

```sh
git worktree add /tmp/cvs-sixbar-sg6-qa 7058162f871249bd6d0fb40f23674cc9f68ed312
cd /tmp/cvs-sixbar-sg6-qa
npm ci
npm run build
npx vitest run tests/sixbar-app.test.ts --maxWorkers=1 --minWorkers=1
SIDE=-1 FPS=60 RETREAT_Y=24 npx vite-node scripts/probe-sixbar-sg6.ts > old-b.jsonl
SIDE=-1 FPS=60 RETREAT_Y=22 npx vite-node scripts/probe-sixbar-sg6.ts > clean-b.jsonl
SIDE=1 FPS=60 RETREAT_Y=22 npx vite-node scripts/probe-sixbar-sg6.ts > clean-a.jsonl
npx vite preview --host 127.0.0.1 --port 5191 --strictPort
# another terminal:
CVS_SOURCE_COMMIT=7058162f871249bd6d0fb40f23674cc9f68ed312 \
  CVS_ARTIFACTS=artifacts/sixbar-sg6/recheck node scripts/browser-sixbar-app.mjs
```

## Promotion limits

Keep PR #9 draft. These are bounded route checks, not proof that every approach avoids a stall. The historical stall remains recorded. The robot still has assumed dimensions, intake and motor budget; this work does not establish fidelity to a physical competition build. The focused update still requires its unchanged >3× gate, exact-candidate native storage/upgrade QA and the existing signed updater path. Official diagonal A-brace clearance remains unresolved. No Mac retry, reference-access retry, merge, version/feed edit, signing or publication occurred.
