# Local practice features checkpoint

Branch: `feat/local-team-and-planned-modes`. Built on the separately reviewable core checkpoint. These features are not part of the focused signed app update.

Start with `npm ci`, `npm run build`, then `npm exec vite preview -- --host 127.0.0.1 --port 5185`.

- Main menu → Create team → enter a name, choose RoboHive or Flop and a practice start → Save team. Reload, then Practice with team. Drive using the normal controls; Retry restores the starting field. Edit team changes the saved robot/drill.
- Main menu → Teamwork – 2 players → choose two robots → Start match. Existing keyboard maps (WASD and IJKL) or two controllers independently control robots in a shared overview. The menu's Controls table lists both sets of bindings.
- Main menu → Autonomous Coding Skills → Start → edit commands or open Edit code. Apply code before running; Save/Load uses the existing local library. Run starts a real 60-second Skills attempt; Pause/Resume, load zone, RSC5 robot reset and Stop Time operate on that attempt. Commands cannot drive past the clock. Results use the existing local Skills record.

Browser evidence from the **production** bundle, using actual Chromium keyboard input:

```sh
CVS_URL=http://127.0.0.1:5185 node scripts/browser-team.mjs
CVS_URL=http://127.0.0.1:5185 node scripts/browser-skills.mjs
```

Both pass with no page errors. Screenshots and machine-readable assertions are under `artifacts/team/` and `artifacts/skills/`. The Skills test includes Stop while paused. A development-only WASM load failure from a symlinked node_modules worktree was resolved by testing the built bundle; its screenshot is explicitly labelled as that earlier failure.

Deterministic checks: `tests/team.test.ts`, `tests/local-teamwork.test.ts`, `tests/autonomous-code.test.ts`, `tests/autonomous-skills.test.ts`. On the final combined runtime at 5280276 (core e182c6d), the isolated full suite passes 268/268 across 26 files; TypeScript and production build pass. Logs: `artifacts/final/`. Earlier concurrent runs and pre-fix failures are retained in a separately labelled log. The strict performance gate is still failing in the core checkpoint and is not bypassed. USB controllers, macOS/WebKit and native upgrades are not verified here.

All five original Coming Soon entries are tracked in `planned-buttons.md`. Two modes have working implementations. Three robot builds remain unavailable; XG is the user's first priority among them. Supplied video references and the exact access limitation are recorded in `xg-reference-review.md`.

Performance follow-up: this branch incorporates core runtime 3b827e9 and blue-side manual tests 159b1e2 at feature source ee19d54. The core's existing 261 tests plus three new blue-side manual cases pass in separate runs; this branch's seven feature-specific tests and production build pass after integration. Logs are in `artifacts/performance-followup/`. The core performance gate still fails, and no native app update is published. The XG reference review now lists the precise missing views/gear and mechanism details; all four supplied video URLs remain throttled.
