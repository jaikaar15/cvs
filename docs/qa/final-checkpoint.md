# Review checkpoint — 2026-12-01

This records the first core/feature checkpoint. The subsequent measured controller optimization, repeated profiling and native handoff are tracked in [performance-review.md](performance-review.md); its strict performance gate remains red.

Core implementation: e182c6d on `feat/field-safety-team-practice`, draft https://github.com/jaikaar15/cvs/pull/2. Separate features: 5280276 on `feat/local-team-and-planned-modes`, stacked draft https://github.com/jaikaar15/cvs/pull/3. Current main was rechecked and remains aa9ac436.

## Verified

- Core bounds/library/pickup: strict X ±48 / Y ±36 inch limits derived from the shared field dimensions at typing, pointer capture, import, model compilation and execution. Legacy invalid drafts remain editable; saves preserve unrelated/unknown entries. Actual 80 ms held + 10 ms lost + 50 ms held runner regression requires another continuous 100 ms before success.
- Final combined runtime: **268/268 functional tests, 26 files**, in an isolated serial run. Both core and feature TypeScript/production builds pass. `artifacts/core-final/combined-functional.log` and `artifacts/final/` on the feature branch.
- Core e182c6d also passes the existing macos-15 CI: TypeScript, downloader-installer build, functional suite. https://github.com/jaikaar15/cvs/actions/runs/46571489047 . This is not a new CVS.app package or native upgrade test.
- L3/field subset: 24 match tests (12 STM approach cases on both sides, 12 manual/rearm cases), nine practice tests, 14 field tests. Includes 30/60/120 FPS, 24/29-inch lanes, ±5-degree turning variations, physical pickup, legitimate rail/brace contacts and L4. Additional 11 manual pickup-timing probes pass. No universal accuracy claim: off-lane/large-angle misses remain recorded.
- Manual fire queues a tap until the flexible tray bag has settled for 0.75 continuous seconds; winding, losing the tray contact or starting STM cancels the queue. The panel reports queued/settling/ready. STM retains its tested moving release sequence: its brief contact-loss tolerance is separate from the strict 100 ms pickup confirmation.
- Final e182c6d production Chromium replay passes both L3 workflows (2/2): Shift-W physical pickup then C for STM; Shift-W pickup then an early X tap for manual fire. The manual test releases X while the panel says queued, verifies exactly one subsequent shot, and both shots remain on L3 for three additional simulated seconds. `artifacts/l3/browser-l3.json`, screenshots and `artifacts/core-final/browser-l3.log`.
- Chromium production menu/keyboard checks pass for team create/save/reload/practice/drive/Retry, local two-player W/I controls, and Skills edit/apply/save/reload/run/pause/reset/Stop Time. All five original Coming Soon entries are inventoried; two modes are implemented. Three robot entries remain unavailable, with XG first priority.
- Final production Autonomous Lab → STM example → Run passes through keyboard controls: 7.67 simulated seconds, 12 new L3 points; `artifacts/core-final/autonomous-stm.json` and screenshot.
- Final e182c6d Strategy Board browser regression preserves all four entries through save and reload, rejects out-of-bounds typing/import, clamps an off-canvas captured pointer and successfully generates/tests the repaired legacy plan. `artifacts/core-final/board/`.
- Same-origin browser replacement of the verified 0.2.1/build 3 web bundle with final e182c6d preserves four seeded entries and repairs/generates/runs the legacy plan. 0.2.1 had no strategy/autonomous editor, so those entries were seeded, not created in an old editor. See `artifacts/update/`.

## Strict performance: failed, threshold unchanged

Sequential isolated runs, with Chromium and other test work finished:

| Workload | Main aa9ac436 | Core e182c6d |
| --- | ---: | ---: |
| RoboHive, full field + 20 bags | 2.204761×; 0.907 ms/step | 2.090904×; 0.957 ms/step |
| Flop, full field + 20 bags | 3.1× | 2.9× |
| 38-bag pile | 1.3× | 1.4× |

Both `npm run test:perf` commands exit 1 on the unchanged **>3×** RoboHive threshold. The core sample is about 5% slower than main; no performance improvement is claimed. Therefore the complete `npm test` gate is not green even though functional tests pass. Raw logs: `artifacts/core-final/perf-{main,core}.log`.

## Open blockers / unverified limits

The A-frame solid-box/visible-open-frame mismatch is repaired, but remaining beam placement/dimensions are still estimated. An outer drive rail still touches a modeled diagonal leg at y=31 inches; the actual user's physical-brace clearance is not closed without official CAD/assembly verification. The user-approved three-host allowlist request remains pending environment-save confirmation; exact handoff details are in `update-staging.md`.

All four user-supplied XG video URLs returned throttling. The creator confirms the geared differential PTO claw/catapult concept, but no frames, measurements or motion have been observed. No substituted robot or disconnected stub was enabled. Catapult/Six-bar build identities remain unspecified; the user prioritized XG first.

No signed app update, native installation/Sparkle upgrade, persistent WebKit migration or USB-controller verification was completed. Linux has no publishing Mac/Keychain. The existing 0.2.1 distribution files/channel remain unchanged. A checked web payload is staged, explicitly not an installer: see `update-staging.md` and `artifacts/update/staged-web-payload.json`. No merge, release or production deployment occurred.

## Reproduce

```sh
npm ci --cache /tmp/cvs-npm-cache
npx vitest run --no-file-parallelism
npm run test:perf
npm run build
npm exec vite preview -- --host 127.0.0.1 --port 5182
# Another terminal; CHROMIUM_PATH can select an installed browser.
CVS_URL=http://127.0.0.1:5182 node scripts/browser-regression.mjs
CVS_SOURCE_COMMIT=$(git rev-parse HEAD) CVS_URL=http://127.0.0.1:5182 node scripts/browser-l3.mjs
CVS_SOURCE_COMMIT=$(git rev-parse HEAD) CVS_URL=http://127.0.0.1:5182 node scripts/browser-autonomous-stm.mjs
node scripts/browser-upgrade.mjs
```

Feature branch demo commands and routes are in `feature-preview.md`. Earlier concurrent failures are retained as historical evidence; the isolated final suite supersedes them. Final keyboard replay evidence is recorded separately by source commit in the JSON artifacts.
