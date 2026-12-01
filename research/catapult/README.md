# Catapult mechanism reference checkpoint

The production `Catapult bot` entry remains unavailable. This is source research, not an implemented robot, completed button, or replacement for RoboHive/XG. No application, physics, registry or release code changes are included.

## Distinct mechanism found

VEX's [Introduction to Fling](https://kb.vex.com/hc/en-us/articles/4402677603476-An-Introduction-to-Fling-the-VIQRC-Pitching-In-Hero-Bot), accessed 2026-12-01, documents an over-center crank catapult for the older Pitching In ball game:

- An eccentric pin on a 60-tooth gear drives an articulated tensioning arm.
- A bushing on the opposite side temporarily supports that linkage. When it passes over center, contact is lost and the stretched rubber bands fire the catapult arm.
- The motor drives 12→36 and 12→60 stages, giving 15:1 overall reduction; the intermediate idlers do not change that ratio.
- A bumper switch stops the winding cycle before release so the intake can load a ball.

This is a useful distinct mechanical starting point. CVS's existing RoboHive specification instead models its string-wound spring carriage with a movable one-way stop. Fling is not evidence of a Level Up bag-handling competition build, nor does its description identify which build the original unspecified Catapult button intended.

## Access and missing geometry

The article text and figure labels are accessible. Its linked [crank diagram](https://kb.vex.com/hc/article_attachments/4402669432084) was tried once directly on 2026-12-01 and returned HTTP 403 (`curl --fail`, exit 22). It was not retried or fetched through another route. No visual inspection or dimensions are claimed. Previously blocked field-CAD hosts and the offline publishing Mac were not accessed.

Before a useful physical release bench can be implemented, the missing views are precise:

1. An unobstructed side view through the complete crank rotation, showing gear center, eccentric pin, bushing, both tension-link pivots, and catapult pivot. This determines the contact-release topology and its over-center order.
2. A scale or known hole spacing for crank eccentricity, link lengths, pivot offsets and bushing diameter. None should be inferred from the accessible labels alone.
3. Side/top views of the band anchors and arm stops, plus unloaded/loaded travel. Spring strength can be declared an estimate, but its line of action must be explicit.
4. For an eventual Level Up adaptation, a separately documented bag tray/intake. An old ball cup must not be presented as a verified bag mechanism.

A force/trajectory prototype is deferred rather than inventing the missing catch geometry. A test of the arithmetic 15:1 ratio alone would not establish a physical catapult and is not counted as progress toward availability.

## Next bounded implementation

Once the catch geometry is visible, start with a disabled single-arm bench: a motor-limited crank, actual articulated links and unilateral bushing contact, passive band spring, and ordinary bag contact. Verify winding against the spring, holding before release, loss of bushing contact, spring-driven acceleration, and repeated reset without setting arm/bag poses or score. Only then add a separate chassis/intake, normal controls and full-field L3/L4 tests. Label all unmeasured dimensions and calibration as simulator assumptions. Keep it out of the production picker until normal UI and complete-match QA pass.
