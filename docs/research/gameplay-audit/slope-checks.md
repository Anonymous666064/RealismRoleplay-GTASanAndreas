# Opening input, bicycle handling and chase replays

December 15, 2026 · [Gameplay audit](README.md) · [Slope measurements and replay events](slope-checks.json) · [Earlier route attempts](bicycle-rechecks.md)

One phone-sized replay completed both legs, the save tutorial and the handoff back to play. Four others ended with health at zero. A sixth stopped waiting for a companion at the midpoint. The completed replay used the first set of physics fixes. The three later replays with the revised escort steering did not complete the chase. This remains a playability issue.

## Skipping scenes and camera motion

* A complete Space tap between two game frames left the opening skip flag at zero for ten seconds. The game also read Space through the current controller mapping. That let Square become skip on foot or R1 become skip while driving, while Cross did nothing. The [PC input check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CutsceneMgr.cpp#L313-L320) distinguishes the physical controller button from keyboard input.
* [Keyboard and mouse](../../../src/input/Input.ts), [touch](../../../src/input/TouchControls.ts) and [controller](../../../src/input/GamepadInput.ts) now queue a separate scene press. The game drains it even while paused. A fresh Cross/A press works after a change of context. A held accelerator, jump, brake or camera drag does not skip. The new [phone controller test](../../../tests/browser/gamepad.spec.ts) holds Cross going into the prologue, switches to Square and then deliberately presses Cross. The [keyboard test](../../../tests/browser/opening-input.spec.ts) sends both halves of a tap inside one browser task.
* An intermediate version rejected presses immediately after the script offered Skip, before the first camera update. The yard wall and temporary cash checks timed out waiting for the tutorial. Both passed once the extra check was removed.
* **O04.** The original renderer ignored timed angular motion. With a 20-second command active, the maximum change after the fly-by's own orientation was set was 0.00000003 radians across 15 samples. [The browser test](../../../tests/browser/script-camera-motion.spec.ts) now requires measurable rotation, zero positional force and cleared timing after a skip.
* [ScriptCameraShake](../../../src/engine/ScriptCameraShake.ts) uses the [camera presets](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Camera.cpp#L1654-L1704) and [bounded angular motion](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/HandShaker.cpp#L29-L62) as references. The browser uses a separate random sequence, interpolates at a 30 Hz simulation rate and applies rotation in the camera's local frame to preserve the authored roll. These are implementation choices. Exact agreement with the original camera has not been measured.

## The bicycle controller

[WorldBike](../../../src/simulation/WorldBike.ts) used to rebuild horizontal velocity from the pitched bike's forward speed while preserving vertical velocity. That applied part of gravity twice and omitted the vertical component of pedal and brake forces. It now removes sideways slip and applies the speed change along the frame. Both the script and player controllers use this correction. [Vehicle classification](../../../src/vehicle/nativeVehicleAppearance.ts) now supplies the same three pedal-bike models to garages, controls, traffic and the bike simulation.

| Check | Before | After |
| --- | --- | --- |
| [Coast at 12 m/s for 0.4 seconds](../../../tests/browser/bike-slope.spec.ts) | 2.84 m/s uphill and 19.51 m/s downhill at 45° | 5.04 m/s uphill and 16.17 m/s downhill. The test compares each result with flat coasting plus the component of gravity along the bank. |
| Tyre contact on a 55° bank | Both wheels reported airborne for all 24 frames. | Zero airborne frames. The support query follows the frame while upright. |
| [Skate park](../../../tests/browser/bike-bowl.spec.ts) | At the first lip the kerb helper lifted the frame four times by 55–60 cm. Limiting the lift stopped the bounce but the rider stalled at x = 1919.83. | The frame retains damped pitch only when that brings it closer to the road angle. A held accelerator carried the rider out of both bowls and onto the next surface. These are staged rides with a run-up. |
| [Small kerb](../../../tests/browser/bike-kerb.spec.ts) | Keeping pitch unconditionally raised the bike 33.7 cm on a 15 cm kerb. | The original 30 cm ceiling still passes. |
| [Side-by-side drift](../../../tests/browser/bike-escort.spec.ts) | With the escort 2.2 m to one side and converging at 2.8 m/s the vehicles touched for eight frames from the left and seven from the right. | Zero contact in both directions. [Escort steering](../../../src/simulation/ScriptCarMissions.ts) corrects the approach before the near corner reaches the rider. The half-second lookahead and steering limit are browser tuning. |

## What the phone driver saw

All six Chrome sessions used 844 × 390 touch emulation. Travel to the house was staged. The [driver](../../../scripts/research/keyboard-ride.mjs) knew the route and used [screen controls](../../../scripts/research/touch-ride-input.mjs) throughout the chase. No player placement, progress edits, traffic removal or health override occurred during the chase. No run reported abandoned scripts or subsystem faults. The data file lists measurements in before/after order and uses the game's clock for event times.

| Local trace | Outcome |
| --- | --- |
| touch-slope | Before the slope fixes. Twenty health changes in 5.83 seconds, no repeated timestamp and no sampled escort contact. |
| touch-bank | After the gravity and tyre changes. Reached the second leg at 107.58 s, cleared the fence, fell near x = 2455, remounted and reached the house. The game recorded one pass and stage 1 at 270.45 s with 82.28 health. One touch combination was unavailable for the first sample of the camera transition. Gas and steer were active 233 ms later. |
| touch-landing | After the bowl changes. The car drifted into the player at 64.8 s. Speed dropped from 16 to 6 m/s and the trace contained 71 samples of escort contact. Health reached zero at 72.63 s. |
| touch-clearance | After the drift correction. Five escort contact samples, then contact with another bicycle around x = 1500. The driver hit a lamppost, remounted and reversed. Health reached zero at 101.07 s. |
| touch-spacing | With optional companion speed matching. Health reached zero at 71.90 s with no sampled escort contact. |
| touch-input | With the new scene input and camera effects. The player reached the midpoint at 18.69 health. The third companion stopped at (1419.68, −1037.77, 23.16) at 94.25 s. The position was unchanged when I stopped the run at 200.42 s. |

### The stalled rider

**Follow-up.** [The mission distance check and staged release](traffic-rechecks.md) explain how a companion can stop at speed and why moving directly to the checkpoint did not reproduce the hold.

INTRO1 was waiting for the rider in local 67. The player stopped about 2.75 m from the checkpoint centre. The required rider was more than 220 m away. No script fault was reported. The original trace lacks the rider’s task and collision state, so it does not identify what stopped the bike. Subsequent traces now record the order, road link, body position and speed, collision loading, wheel contacts and throttle.

In a separate staged check I moved the player directly to the checkpoint after boarding. The third rider continued from more than 600 m away, using road heights while its collision body was disabled. The body was active again at x = 1422, and the checkpoint advanced at 95.35 s. The [isolated mobile test](../../../tests/browser/bike-distance.spec.ts) starts a rider near the location of the stall and checks that the seated rider moves with the bike as tyre contact resumes. These checks show that the transition can work. The stall during the actual chase remains unresolved.

No two recorded health events in a run shared a timestamp. Close vehicle contact explains some stalls. It cannot account for every rapid health loss. No damage or difficulty settings were changed. The number of runs and varying traffic do not support a completion-rate estimate. Physical phone testing, sustained following in traffic and repeated mission completion remain open.

## Verification

The [uninterrupted opening](../../../tests/browser/intro-handoff.spec.ts) supplied nonzero angular offsets to the renderer on 410 frames during the 20-second command and 74 frames during the 2.5-second command. The scripted offset was inactive when the player received the bicycle tutorial. Deliberate skips of PROLOG1 and PROLOG3 also reached that tutorial. The full opening ran with the camera changes before the new input mapping. Both deliberate skips were repeated with the new input mapping.

Across focused batches 80 distinct browser cases passed at least once. All 36 cases in the three-repeat physics run passed. The last 18-case input batch included the opening camera, touch gestures and controller checks. The unit suite passed 19,766 tests and skipped 51. TypeScript and the production build passed. Vite reported large chunks and mixed static and dynamic imports. The full browser suite was not repeated.

## Reproduction

With a local game server on port 5331, use a fresh label per replay. The optional health trace forwards calls unchanged and records their results. The follow option changes the test driver only.

```sh
node scripts/research/keyboard-ride.mjs 5331 recheck-bank --touch --health
node scripts/research/keyboard-ride.mjs 5331 recheck-spacing --touch --health --follow
node scripts/research/keyboard-ride.mjs 5331 recheck-distance --touch --stage-gap
PW_PORT=5373 npx playwright test tests/browser/{bike-bowl,bike-slope,bike-escort,bike-following,bike-hill,bike-kerb}.spec.ts --repeat-each=3 --workers=1 --retries=0
SWEEP_FULL_PROLOGUE=1 PW_PORT=5374 npx playwright test tests/browser/intro-handoff.spec.ts --workers=1 --retries=0
```
