# Source map

See [the checkpoint report](../../docs/qa/waypoint-input-checkpoint.md) for interpretation and reproduction commands.

- Baseline production build/browser/contact traces: `bc629f3aed9d6155926980a2b2129edf56ec9c2d` (PR #10).
- `input-before.log`, `arm-before.log`: new regression tests against baseline runtime; failures are expected reproductions, not accepted results.
- `input-after.log`, `arm-after.log`, `fixed-build.log`: intermediate local checks before committing the runtime fixes. The intermediate build contains the keyboard fix only; it is not the final candidate bundle.
- `final-build.log`, `functional.log`, `performance-fixed.log`, `waypoint-arm-fixed/`, `fixed-browser/`, `browser-regression/`: runtime **`bafbdbfaaf4c6bd52509757e0cb67011764e9a0a`**.
- `performance-baseline.log`: the unchanged PR #10 baseline on the same quiet Linux host, sequentially after the fixed strict run. Both RoboHive >3× assertions fail.
- `contact-fixed/results.json.gz`: keyboard/arm patch collected before its commit; source-state note identifies the equivalent runtime checkpoint. Contacts/physics were unchanged.
- `loaded-motion{,-edge}/results.json.gz`, `landing/results.json.gz`: diagnostic scenarios on `bafbdbf`; extra diagnostic options were added afterward without changing runtime. The damping-2 landing experiment is XML-only and rejected.

Long physical traces are losslessly gzip-compressed. Browser diagnostics record failures as well as successes; exit zero alone is not scoring acceptance. The baseline browser JSON's `bag.z` is spawn metadata, not current physical height. The fixed browser JSON uses actual `bagXYZ` body positions.

No Mac, WebKit, native saved-plan upgrade, Sparkle installation or USB result is implied by these Linux/Chromium records. No real saved plans were read or changed.
