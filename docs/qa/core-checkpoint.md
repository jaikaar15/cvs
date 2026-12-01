# Core safety checkpoint — 2026-12-01

Base: `aa9ac436f9116859d7c078a6f76ffcf68c389557` (fetched current `origin/main`). Branch: `feat/field-safety-team-practice`.

## Reproduced on main

- X=60 inches imports and directly compiles to turn 0°, drive 60 inches, despite the centered 96-inch field.
- Four boundary regression tests fail at X ±48.1 / Y ±36.1 inches.
- Actual `MatchRunner.frame` + physics `beforeStep` with only the possession sensor substituted: 80 ms held, 10 ms lost, 50 ms held advances the command prematurely. The regression fails on main and passes after resetting the timer on loss.
- Main functional suite: 239/239 pass; production build passes.

## Fixed behavior and evidence

- Limits derive from `FIELD.length / 2` and `FIELD.width / 2`. CVS currently has one shared field, not selectable field dimensions.
- Strict import/compile and direct runner/Execution validation; editable parsing keeps legacy version-1 drafts repairable.
- Per-entry library parsing preserves unrecognized raw entries and never overwrites a corrupt container. Save reads the current storage before writing.
- Keyboard typing retains invalid input visibly and disables Generate/Test. Pointer capture outside the canvas clamps to the field edges.
- Chromium regression seeds valid plan + invalid legacy plan + valid routine, reloads, saves another valid plan, reloads again, asserts all four remain, repairs the legacy plan, generates and runs it successfully. Also covers typing X 48.1 / Y -36.1, off-canvas drag, and rejected JSON import.
- Core functional suite: **250/250 pass**, including real pickup, L3 (12 points), L4 (16 points), full matches on both field sides and existing frame-rate cases. TypeScript + production build pass.

## Performance (strict threshold retained)

`npm test` runs functional tests followed by strict performance checks. It exits **1** because RoboHive does not exceed **3× real time** on this Linux Cloud machine. The threshold was not weakened. Sequential, isolated `npm run test:perf` runs after the functional/browser workloads:

| Workload | Main | Core branch |
|---|---:|---:|
| RoboHive, full field, 20 bags | 2.207× (0.906 ms/step) | 2.275× (0.879 ms/step) |
| Flop, full field, 20 bags | 2.7× | 2.9× |
| 38-bag pile | 1.3× | 1.2× |

RoboHive's isolated result is about 3% faster in this sample, but both miss 3×; this is not evidence of a reliable speed improvement. Raw logs are in `artifacts/core/`.

## Reproduce

```sh
npm ci --cache /tmp/cvs-npm-cache
npx vitest run
npm run test:perf
npm run build
npm run dev
# In a second terminal; uses installed /usr/bin/chromium by default
npm run test:browser
# Override CHROMIUM_PATH, CVS_URL, CVS_ARTIFACTS as needed.
```

Screenshots and machine-readable browser assertions: `artifacts/qa/`. Browser tests use actual Chromium keyboard events and pointer actions at 1440×1050, with Low graphics in the test profile. They enter from the normal main menu.

## Limits and release boundaries

No macOS app/WebKit, Apple GPU, physical VEX USB controller, native installation/update, signing, or release verification was possible on Linux. The shared visible Chromium stayed at the loading screen; its DOM-control service was unavailable and DevTools was blocked by browser policy. That desktop flow is not claimed as passing. The separate Playwright Chromium flow passes with no page errors.

No native/install/Sparkle/update-feed files, version tags, or release assets changed. Existing 0.2.1 distribution behavior remains untouched. No merge, release, production deploy, signing, or external notification performed.

The same browser regression also passes against the built production bundle served by `vite preview` on port 5182. Evidence: `artifacts/core-production/`.
