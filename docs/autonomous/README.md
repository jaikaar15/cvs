# CVS Strategy Board and Autonomous Lab

Open **Strategy & autonomous** from the main menu. The workspace controls one simulated Flop or RoboHive.

## Plan a route

1. Choose a robot, starting scenario, and success condition. The map uses the CVS field geometry and shows each scenario's floor bags.
2. Click the field to add a waypoint. Drag a point to reposition it. Use **Insert waypoint** or Shift-click to insert after the selected point. With the keyboard, use **Insert waypoint**, select a waypoint in the list, and adjust its X and Y coordinates.
3. Select a waypoint and add actions in the order they should run after arrival.
4. Choose **Test plan** to generate a routine and run it, or **Generate routine** to inspect it first. Dashed yellow shows the intended route. Mint shows the robot's measured path.

Coordinates are relative to field center. X increases right and Y increases up on the map. The editor displays inches and degrees. Heading 0° faces +X and positive heading is counterclockwise. Route warnings use an approximate stowed footprint projected against the field and obstacle outlines. They may flag a route under a passable rail. Check raised mechanisms, traction, and bag behavior in a test run.

## Run and inspect a routine

Use the command cards to add, configure, reorder, or remove commands. Positive drive distance is forward. Negative is reverse. Slingshot commands require RoboHive. **Fire slingshot** winds as needed and requires a loaded bag. **Reverse and shoot (STM)** uses the CVS assist from a load zone after the arm and bag are ready.

- **Run** starts a fresh scenario, or **Resume** continues a paused routine. **Pause** freezes physics and all command clocks.
- **Execute next command** runs one complete command and pauses again. If paused mid-command, it finishes that command first. After the last command, resume to evaluate the outcome.
- **Stop** clears the drive, intake, arm movement and slingshot requests, and freezes the scene for inspection. The next Run starts from the same scenario. **Reset scenario** prepares that start and waits for a new Run.
- **Show 3D field** renders the same physics state using CVS's detailed models. Switch back to the map to compare the intended route and actual path.

The sandbox owns robot controls throughout the session. Keyboard and gamepad input are kept out of its physics. Leaving through **Main menu** stops and disposes the run. Normal matches have their usual manual controls.

A route and its generated routine are separate drafts. Edits in the Lab stay in the routine. The Strategy Board retains its original waypoints. Generating over an edited routine saves that draft as a separate local copy.

## Outcomes and reliability

The built-in examples include drive/turn/reverse, a physical bag pickup, RoboHive's L3 shot, and RoboHive's yellow-bag L4 placement. Success checks measured motion, sustained lifted-bag contact, or new referee points. The L3 and L4 scenarios check their respective goal levels. The score check waits briefly for bags to settle. Commands that depend on reaching a target time out, and runs are bounded to 90 simulation seconds.

Open **Reliability test** to run one to five trials. Each trial rebuilds and settles the same scenario. **Vary starts** applies seeded position offsets up to 0.4 in per axis and a heading offset up to 2°. Reusing the seed and configuration reproduces the starts. **Cancel batch** stops the active trial. The result lists each trial's elapsed simulation time and outcome.

## Save and share

**Save** stores the current plan or routine locally under its name. **Duplicate** makes a named copy. Use the local library to load a saved item. **Export JSON** and **Import JSON** share schema-versioned files. The workspace accepts up to 32 waypoints, 8 actions per waypoint, 128 commands per routine, and 64 KB per file.

This is a CVS browser simulator sandbox for one robot. JSON files run inside CVS.

## Browser captures

- [Strategy Board](strategy-board.png)
- [Autonomous Lab](autonomous-lab.png)
- [Verified pickup](verified-pickup.png)
- [3D physics view](physics-view.png)

## Field limits and legacy drafts

Waypoint centers must be inside the centered field (currently X ±48 in, Y ±36 in). These are hard limits for import and generation; footprint/obstacle warnings remain advisory. Dragging beyond the map clamps to the edge. Typed invalid coordinates stay visible and disable Generate/Test until corrected. Compilation and execution validate independently of the editor.

Saved version-1 plans that used the older, wider coordinate range still load for editing. Saving another project does not discard them. Unrecognized saved entries are retained unchanged; a corrupt library container blocks writes instead of replacing it.

**Wait for bag** requires 100 continuous milliseconds of lifted-bag contact, measured on the physics loop. Any lost detection resets the timer to zero; sensor jitter is not tolerated during this confirmation window. This establishes that a pickup happened, rather than requiring the bag to stay held after later shooting commands.
