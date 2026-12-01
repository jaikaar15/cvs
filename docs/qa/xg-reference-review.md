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
