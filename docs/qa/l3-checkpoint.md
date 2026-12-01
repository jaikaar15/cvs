# L3 collision and repeatable shooting checkpoint

Baseline: aa9ac436. Core safety checkpoint: 96e3502. This checkpoint is for review; it is not release approval.

The user's “A brace that holds the L3 bar” maps to `field:wall-structure-A/B`. The old contact shape was a solid 6.4 × 1 × 7 inch box, while the rendered structure had individual sloping beams. It created contact in visually empty space. Both rendering and physics now use the same oriented boxes for two diagonal legs, a cross-brace, centre, foot and hub. No collision masks, tube heights or robot geometry were disabled or changed.

`npx vite-node scripts/probe-brace.ts` reproduces approaches through the actual runner, starting at x=-1 in, heading 0 and y=30/31 in; it raises the normal L3 preset and reverses with ordinary controls. At y=31 the old solid block contacts chassis outer rail 0 and slingshot rail 18. The new model removes the slingshot-rail contact but retains physical contact with the diagonal leg/outer drive rail. At y=30, the upright rear Brain (chassis 9) hits the real horizontal tube before and after. Logs are in `artifacts/l3/brace-{before,after}.log`.

This fixes the visual/physics mismatch, but does **not** establish that the brace's existing estimated dimensions and placement match the physical kit. Official field CAD/assembly downloads require three public reference hosts missing from this environment's allowlist. Automatic approval review rejected the network change pending explicit owner approval; no change executed. The requested hosts are content.vexrobotics.com, instructions.online and builds.vex.com. Until the reference check is complete, the user's claim that the real robot clears the brace remains an open QA item.

References: [official field resources](https://www.vexrobotics.com/iq/competition/viqc-current-game), [Appendix A](https://manuals.vex.com/iq/level-up/v2.1/appendix-a/). Rail centre and diameter remain 6.25 and 0.84 inches. L3 means a bag settled on the 8-inch pyramid tier, not a climbing robot.

## Shooting

Added `Practice → RoboHive → Manual catapult → L3`, alongside STM and L4. It starts with an actual floor bag, auto-intake, L3 arm/wind preset, then a normal X/E-Down release; Retry restores the field. No bag teleport after pickup and no score or goal override. `tests/practice.test.ts` exercises Shift-W pickup, X fire and six seconds of settling at 30/60/120 FPS, including a repeat at 60 FPS. All four new cases passed; an existing long cancellation test hit its wall-clock timeout while Chromium and another physics suite ran concurrently, so the full suite must be rerun without that contention.

Expanded `tests/robohive-match.test.ts` to include both A-frame and tube contacts, both field sides, 24/29-inch lanes, 30/60/120 FPS and additional turn inputs after physical pickup. Existing manual tests cover rear gaps 12–16 inches and ±5° shot-heading variations. These are supported scenarios, not a universal accuracy claim.

Exploratory complete-match probes also record aiming limits. At x=-40.5 in and an initial straight -90° heading, one shot settled on L2; centred x=-43 in passed. A larger -78° initial heading drifted off the lane and missed even from x=-43. These failures are preserved in the probe logs. Do not hide them or claim every arbitrary manual pose scores.

## Pending at this checkpoint

Expanded deterministic matrix, Chromium keyboard screenshots, full suite, build and isolated strict performance rerun are still being collected. Do not publish until the release gates and actual supported-version native upgrade checks pass. Existing 0.2.1 distribution configuration is unchanged.
