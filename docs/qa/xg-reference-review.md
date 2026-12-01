# XG first: reference review

The user prioritized XG over the unspecified Catapult and Six-bar entries and supplied these references on 2026-12-01:

- https://www.youtube.com/watch?v=EtRlHJUkInQ&t=2s
- https://www.youtube.com/shorts/2vPfvIlPwq0
- https://www.youtube.com/watch?v=A7_5pg-sAOI
- https://www.youtube.com/watch?v=Hx_1WIWP8GE

The creator's https://lemonvex.com/ links EtRlHJUkInQ as **XG Bot V2** and describes a differential PTO sharing motors between the claw and catapult using gears, without pneumatics. This establishes the intended mechanism family, but not its dimensions, gear ratios, joint travel or release geometry.

All four supplied video pages returned “Online fetch throttled” in the web tool; exact-ID searches on both search backends returned no results. Official YouTube oEmbed also returned throttling. No video frames or motion have been observed. The model must not be represented as matching these videos until they can be examined. No robot was substituted, renamed or enabled as a stub.

Next concrete work, once video/build references can be read: measure chassis/wheel envelope against known IQ parts; identify the differential PTO linkage and motor channels; implement separate claw and catapult degrees of freedom with matching render/physics geometry; calibrate pickup, transfer, release and hold from the reference; exercise manual control, both field sides, ordinary collisions, L3/L4 and repeated full-match runs. Capture the real menu selection → pickup → scoring workflow before enabling the button.

## Exact missing visual evidence

All four exact URLs were retried through the web tool during the performance follow-up on 2026-12-01; each again returned `Online fetch throttled`. No timestamps or dimensions are inferred from unseen frames. The following views are needed to make a faithful model:

- Side-on, stowed and fully raised: visible IQ hole spacing or a known wheel diameter for scale; chassis envelope, axle centres, pivot centres, catapult travel and stops.
- Top and underside: wheel arrangement, track width, intake opening, support rails and collision clearance. A single oblique exterior view cannot establish the hidden frame.
- Close-up of the differential/PTO while switching claw and catapult: motor count/placement, visible gear tooth counts or named gear sizes, output shafts, coupling and which output is locked in each state.
- One uninterrupted floor pickup → grip/transfer → wind → release → rearm sequence: claw opening, joint sequence, bag contact points, release pose and whether the latch is mechanical or controlled.
- Side-on L3 and L4 attempts with the field/robot approach visible: distance and heading, bag release/flight/settling, and any bar or brace contact. A scoring-only close-up cannot calibrate launch range.

These are source gaps, not requests to invent ratios or reuse RoboHive under another name. A public build guide with part inventory and linkage diagrams could resolve the hidden geometry even if video playback remains unavailable. XG stays ahead of the unidentified Catapult and Six-bar builds.

## V2 and later claw follow-up (2026-12-01)

The next research pass keeps each source revision separate. The [creator page](https://lemonvex.com/) is readable and labels **XG Bot V2**; its visible description confirms the **gear-only differential PTO between claw and catapult**, without pneumatics. That is the only newly source-verified mechanical fact. The page links the supplied still, but its image pixels could not be retrieved. No dimensions, topology, motion, motor count, gear ratio or scoring capability are inferred from a filename or description.

| Source | Revision / provenance | Observed result | Permitted use now |
| --- | --- | --- | --- |
| [EtRlHJUkInQ, original at 2s](https://www.youtube.com/watch?v=EtRlHJUkInQ&t=2s) | Ajit's original; creator labels the linked video XG Bot V2 | Video fetch throttled in earlier review; creator's label/description readable | Identify V2 and the mechanism family only |
| [2vPfvIlPwq0](https://www.youtube.com/shorts/2vPfvIlPwq0) | Ajit's original short; revision not verified | Video fetch throttled in earlier review | Keep separate until frames establish the revision |
| [A7_5pg-sAOI](https://www.youtube.com/watch?v=A7_5pg-sAOI) | Ajit's original; revision not verified | Video fetch throttled in earlier review | No dimensions or kinematics assumed |
| [Hx_1WIWP8GE](https://www.youtube.com/watch?v=Hx_1WIWP8GE) | Ajit's original; revision not verified | Video fetch throttled in earlier review | No dimensions or kinematics assumed |
| [Creator V2 still](https://lemonvex.com/yt/EtRlHJUkInQ.webp) | Separate image linked from the creator's V2 card | Web open could not return image pixels; one direct download returned HTTP 403 | Source located, **not visually inspected**; no silhouette or hole counting |
| [8KnXB_VAYQs](https://www.youtube.com/watch?v=8KnXB_VAYQs) | Newly supplied V2 companion, separate from the four originals | Web open returned `Online fetch throttled` | Pending comparison against V2 still/video; no inferred match of hidden mechanisms |
| [_jAgc1rxhoM](https://www.youtube.com/watch?v=_jAgc1rxhoM) | Newly supplied **later refined-claw tutorial** | Web open returned `Online fetch throttled` | Keep as a later revision; do not transplant its claw measurements into V2 |

No still-download retry, alternate proxy, image substitution or permission workaround followed the 403. This is a different blocker from the pending environment-save confirmation for the official VEX field-reference hosts. The VEX downloads were not retried.

### Minimum evidence for the next implementation checkpoint

1. **V2 envelope:** a readable original-resolution V2 side and top view with visible IQ holes or named wheels for scale. Record wheel centres, chassis corners, catapult/claw pivot centres and frame supports. The supplied oblique still, even once available, may not resolve hidden widths or pivots; mark each unmeasurable value explicitly.
2. **V2 PTO:** a view of both output shafts, the differential gears and the switching/holding arrangement. Confirm tooth counts or named parts, motor-to-output routing and which output is restrained during grip, wind and release. “Gear-only differential PTO” does not specify a ratio or state machine.
3. **V2 motion:** one continuous floor pickup → grip → wind → release → reset sequence with the robot visible. Measure travel endpoints and contact/release poses from this revision. Use its companion only after matching the visible chassis and mechanism.
4. **Later claw delta:** inspect the refined-claw tutorial independently and list exactly which links, pivots, gears or contacts differ from V2. Do not combine its dimensions with the V2 frame until compatibility is source-established. This is a future variant or a documented change, not a silent measurement substitute.
5. **Acceptance:** build synchronized render/collision geometry from those measurements, test the real mechanism/control sequence, then validate pickup and L3/L4 on both field sides and complete matches. Enable XG only after the normal menu → robot → pickup → scoring workflow works and has visual evidence.

The smallest honest checkpoint remains this reference/measurement plan with the XG menu entry disabled. A movable research robot would currently require invented geometry and would not narrow the key uncertainties. Catapult and Six-bar remain separate unidentified builds; neither is treated as an XG variant. No new robot completion is claimed.

## Checkpoint verification

Research source/evidence commit: `eae7041a2f32665f8167f522839d8c24a3f838c7`. This changes only documentation and access evidence; app/test/native sources match the previous feature checkpoint. [macOS CI run 46580548774](https://github.com/jaikaar15/cvs/actions/runs/46580548774), job 142413700120, passed TypeScript, the existing downloader-installer build, and **271/271 functional tests across 27 files** (362.26 seconds). CI checked temporary test merge `f00abccbb2c092d3548359257e45a1c27aba2b57` into core `963f154`; no PR was merged. Selected lines are in `artifacts/xg/macos-functional.log`.

This is a new complete functional-suite invocation, not a new Team/Skills browser demo or an XG mechanics test. Its parallel RoboHive diagnostic was 0.945 ms/step / 2.1×; strict >3× was not enforced by that CI invocation and remains a separate release gate. No XG button or prototype was enabled.
