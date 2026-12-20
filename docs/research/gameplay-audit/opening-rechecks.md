# Opening gameplay rechecks

December 15, 2026 · [Baseline audit](README.md) · [Measurements](opening-rechecks.json) · [Remaining opening problems](opening.md)

**A pedestrian could push the player out of the pizza interaction.** The [counter rechecks](counter-rechecks.md) reproduce the movement and verify the fix. The first chase still has intermittent problems, including a companion stranded on foot. A separate assisted launch reached the first rendezvous.

## What changed

| Player experience | Change | Recheck |
|---|---|---|
| A held camera drag could skip the prologue before the first visible scene. | The [mouse handler](../../../src/input/Input.ts#L60-L64) queues a distinct press for [scene input](../../../src/main.ts#L6594-L6630). The browser deliberately differs from the held-button behavior of the PC game here. | A mouse held before loading previously led to $350 by 5.85 seconds. After the change, PROLOG1 still played at 15.27 seconds. A fresh click, Space and touch Skip all worked. |
| Dropping from a ledge next to a vehicle could also board it. | [Vehicle input](../../../src/main.ts#L5374-L5378) consumes the press during climbing. The climb task still reads the held level. | One press at 12.58 s. The player remained grounded and on foot, with no approach at 15.12 s. |
| The Enter icon offered a bike that a companion was riding, and a wall did not prevent boarding. | [Bike selection and boarding](../../../src/main.ts#L1528-L1544) now share a driver-seat check and a torso-to-saddle collision query with the [touch hint](../../../src/main.ts#L6352-L6366). A second press [cancels the approach](../../../src/main.ts#L5411-L5414), matching car entry. | With a reserved seat and no other nearby ride the button hid. At 3.50 and 5.20 units through a wall the rider stayed on foot. At 3.85 units on the open side the rider mounted. A second press at 0.40 s stopped the approach. Normal mounting, dismounting and remounting succeeded. |
| The host forced normal traffic and reported free roam while the opening script was active. | Removed both INTRO exceptions from [ScmMission](../../../src/simulation/ScmMission.ts#L5376-L5382). | The uninterrupted opening handed back control at 193.17 s. Five seconds later both sides reported the mission active and traffic density zero. Existing vehicles can still be present. Both intentional skip paths and the failure/retry test also passed. |
| Tapping Enter in response to the on-screen mount prompt could immediately dismount the rider. | The [tutorial help update](../../../src/main.ts#L6942-L6952) clears HELP21 once the bike is occupied. | The prompt disappeared on mounting. The steering choice, pedaling help and intentional dismount control remain available. |
| The BMX was below the screen in the opening alley. | The [bike follow camera](../../../src/render/cameraLook.ts#L23-L41) checks the previous angle and a short arc when an obstacle would hide the rider. It checks every candidate for collision. The [renderer](../../../src/render/Renderer.ts#L286-L300) excludes scripted views, manual look, aiming, glances and bumper view. | At 844 × 390, parked clearance rose from 1.46 to 8.16 world units. The projected lower wheel sample went from 198% of viewport height to 82%. |
| Small displays clipped controls and placed thumb actions on top of one another. | [Safe-area layout](../../../src/style.css#L294-L369) keeps button columns anchored to the relevant thumb and gives portrait help and steering choices room. | Four clipped controls and six help overflows in 33 baseline captures. Zero of either in the repeat. The 320 × 568 pairs Fire/Aim, Jump/Enter, Jump/Crouch, Gas/Brake and Bunny hop/H-brake also separated. |
| Ryder sent the player toward the interior's map coordinates from the street. | The [entrance transform](../../../src/world/nativeEntryExits.ts#L140-L149) applies to the [outdoor radar list](../../../src/simulation/ScmMission.ts#L5355-L5376) without changing script coordinates, indoor navigation or 3D markers. Contact blips now respect the mission flag. | All 45 isolated placements matched the expected outdoor projection. All nine mission contact cases hid. Both actual shop coordinates reached the live map indoors and outdoors. |

### What looked like a skip

There are several independent paths. The [sweep driver](../../../tests/browser/mission-sweep.spec.ts#L109) normally skips scenes. The new-game replay intentionally skipped PROLOG1 once and allowed both subsequent scenes to play. INTRO1A appeared from 97.2 to 197.6 seconds and INTRO1B from 207.5 to 287.6 seconds. It reached the first ride. That run provides no evidence that either mission completed automatically. Loading a checkpoint also has a separate path. A scene disappearing, an attempted mission failing, a thread giving up and a checkpoint restoring progress require separate tests.

### The first ride

**Later result.** The [core rechecks](core-rechecks.md#first-chase) include an assisted pass through both legs and a regression test for boarding after a knockdown. The observations below describe earlier runs.

The [keyboard replay](../../../scripts/research/first-ride.mjs) starts a fresh profile, uses the existing tutorial driver and records incremental samples. It is automated and uses the sweep's task handling. It does not establish what a human can complete. The recorded runs used no waypoint teleports for this opening leg. Times vary with traffic, loading and input timing.

* **Before recovery.** On the unskipped INTRO1 run the rider stayed in the small box around (1362, −1153) for 25.4 seconds. A second run logged 221 samples of contact with the escort in that box. It was stopped after that repeated obstruction. The [formation controller](../../../src/vehicle/nativeCarCtrl.ts#L618-L624) applies the brake near the desired station. The [jam recovery exclusions](../../../src/simulation/ScriptCarMissions.ts#L88) keep an escort waiting there. Ordinary braking is expected while forming up.
* **Controlled change.** The [escort now moves away](../../../src/simulation/ScriptCarMissions.ts#L611-L643) after sustained blocking contact with the player's bicycle while the player tries to pedal. This is an authored browser accommodation. It uses a short pedal input and maintains the escort order. Ordinary formation waits and scripted temporary actions take precedence.
* **Observed result.** At 166.77 s the stopped pair met the conditions. The car applied 0.65 throttle at 167.77 s. At 168.55 s there was no contact. The rider reached (1378, −1057) at 179.55 s. The bike then lost speed while the rider steered toward increasing x. From 180.38 to 182.68 s, x remained near 1378.3 and speed stayed below 1.7, despite positive pedal input. The escort was no longer touching the bike. Health reached zero before the rendezvous. Inspect static collision at that turn and test both steering directions before changing hill acceleration.
* **Second route.** The road-centre replay also failed. Repeated brief releases between pedal strokes reset the contact timer. A regression test reproduced this with 200 ms of pedaling followed by 80 ms off. The updated logic allows up to 250 ms between strokes while contact and low speed persist. A longer release cancels the request.
* **Final road-centre replay.** The rider got around the hill and reached (1519, −1039) before dying. The mission ended at its normal death check at file byte 455298 with zero teleports, no skipped opcodes and no retired threads. The new recovery did not trigger in this replay. Differences in traffic and contact mean the improvement in distance cannot be attributed to the timing adjustment.
* **Why a companion can stop.** At 149.18 s in the `taps` run, rider 65 was near (1020, −1149), about 137 units behind. The earlier capture showed disabled physics but omitted the script freeze state. The follow-up below identifies a scripted reason for that pattern.

### Further chase observations

* **Stranded before boarding.** On the keyboard tutorial run named `stream`, rider 65 was still on foot after getting up. At 158.07 s his approach point was near (971.53, −1109.56). His distance to the bike increased to over 31 units. At 167.73 s he was at (954.81, −1137.28), waiting for collision data, with 20.13 seconds remaining in the door search. At 206.33 s both the position and timer were unchanged. The [collision check](../../../src/simulation/WorldPedestrians.ts#L6504-L6512) can suspend processing before the [entry timer](../../../src/simulation/WorldPedestrians.ts#L6925-L6936) runs. Why he first moved away from the bike is unresolved. The player died, so this does not establish a permanent mission block.
* **A misleading remount error.** The `boarding` run left the BMX around (2282, −1384). Health fell to zero at 33.00 s and recovered at 38.52 s near the hospital. The [walking test](../../../tests/browser/introTutorial.ts#L12-L30) continued to target the old bike position. It reported a walking timeout at (2044, −1418). The telemetry establishes a death before the timeout. It does not identify the damage source.
* **Partial success.** In `approach`, the harness staged the trip to the house and explicitly skipped scenes. It used steering keys for the first leg. The escort started releasing contact at 69.78 s near (1362, −1143). At 103.75 s the player reached the five-unit arrival radius around (1644.77, −1051.33) with 100 health. The first check at byte 462584 succeeded at 108.85 s with both riders in position. The sweep also issued follow commands during the handoff and drove the return leg. This is an assisted test.
* **Script freeze confirmed.** The first and return legs call the same subroutine at bytes 462341, 462644 and 466850 in the local mission data. At 475506 it checks the player against a box extending 130 units per horizontal axis. Outside it, the script can freeze the companion and bike at 475621 and 475632. Inside it, 475559 and 475570 release them. The [locate handler](../../../src/engine/ScmGameCommands.ts#L167-L176) tests that box. In `approach`, rider 65 was frozen at 125.97 s with an x gap of 150.31 and released at 130.03 s with an x gap of 107.00. The road link was present. This explains that stop and is consistent with the earlier capture, which omitted the freeze state. It does not explain the unmounted companion.
* **A disabled body can still move.** In a separate [engine check](../../../scripts/research/remote-ride.mjs), a staged mission BMX starting at (1020, −1149) acquired a road link, moved over 14 units with physics disabled and completed the straight drive. The physics flag alone cannot establish the reason for the earlier freeze.

[Selected samples](ride-rechecks.json) include the recorded targets, positions, control state and task timers. Rerun the staged comparison with `STAGE_HOUSE=1 node scripts/research/first-ride.mjs 5331 roads assisted`. Omit the environment setting to ride from the alley.

**Terrain warning, partially isolated.** A [later paired retry](bicycle-balance.md#why-terrain-streaming-warned-during-a-retry) reproduced and resolved a BMX placement warning. Other terrain reports remain open. The [streaming fallback](../../../src/main.ts#L7659) logged installations with unconfirmed support and an obstructed player position or occupied vehicle. Some tests placed vehicles directly, and several profiles shared the server. The warning cannot be attributed to a particular collision or a normal chase without a time-aligned trace.

### Ryder and the first shop visits

The [PC radar calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L2177-L2196) uses the [linked exit](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/EntryExit.cpp#L130-L139). The old and new positions below were sampled at similar points on separate assisted visits. Each distance is from the player to the marker in horizontal world units.

| Visit | Outdoor baseline | Outdoor recheck | Indoor recheck |
|---|---:|---:|---:|
| Barber | 2,431.04 | 5.22 | 0.57 |
| Pizza | 2,393.07 | 27.52 | 9.36 |

The earlier $350 replay reached the pizza interior and reported INTRO2 at offset 6774 with controls disabled from samples 300 through 420. It was stopped after the marker observations. [The counter checks](opening.md#ryder--intro2) document a position mismatch that can prevent progress. The map sampler alone cannot identify which of the script's conditions failed on this run. The subsequent [counter investigation](counter-rechecks.md) recorded the missing movement and contact information.

### The return to Grove Street

The check at byte 466770 highlights (2493.82, −1669.91, 12.80), with horizontal half-widths of 4 and 3.5. The companion check at 466807 allows 60 on each horizontal axis. In the assisted `approach` return the rider stopped at (2498.61, −1663.32), outside both marker limits. The original driver kept choosing “join stopped friend” while mounted. This is a sweep failure. It does not establish that the game skipped a mission or refused a valid finish.

The [updated driver](../../../tests/browser/missionBot.ts#L1689-L1702) chooses a nearby highlighted area after the companion stops. It still drives the vehicle and waits for the actual script checks. [Regression tests](../../../tests/mission-sweep-marker.test.ts) use the recorded arrival position and cover moving companions, unrelated spheres, distant targets and different elevations.

The next assisted attempt reached the first checkpoint at 99.10 s with 94.92 health. The player died on the return ride near (2317, −1663) at 280.58 s. The script registered death with the bike intact and ended the mission with no pass. There were no skipped commands, retired threads or page errors. This attempt never reached the revised driver’s finish check.

**Isolated return checks.** The [arrival probe](../../../scripts/research/ride-arrival.mjs) stages both rendezvous, including the recorded stop outside the final marker. In the moving control the companion kept driving and the old follow behavior took the player inside. In the stopped case the probe cleared the companion’s drive task. At sample 96 the updated driver chose the marked area. Two samples later the rider was at approximately (2496, −1667), with the script taking control to play the ending. Both staged runs ended with INTRO_1, stage 1, one pass, +3 respect and control restored. These tests exercise marker selection and script completion. They bypass travel and do not validate the difficulty of the chase.

## Verification scope

[Later checks](mission-rechecks.md) cover the real Big Smoke start condition, jumps at Sweet’s mission check, a stopped foreground mission and rotating a phone during a mission result. See also [saves](shop-rechecks.md) and [collections](collectible-rechecks.md).

For the first round of opening changes, the TypeScript check and Vite production build passed. The build reported large chunks and overlapping static and dynamic imports. That Vitest run passed 19,729 tests and skipped 51. Seven browser checks passed for saved-location startup, New Game, held mouse input, touch riding and the yard wall. Two earlier overlapping Playwright selections each passed 18 tests with retries disabled. The later selection covered the revised bike search, the wall, another rider, bike pickup, riding, hill traction, the tutorial handoff and retry. Both omitted the optional full prologue. A separate fresh-profile probe played it through to the BMX handoff.

These results do not supersede the [full baseline browser inventory](browser.md). The complete browser suite has not been rerun on the edited checkout. The exploratory chase and restaurant replays above are separate from the passing regression tests.

## Repeat the checks

Serve the project locally on port 5331 with published assets. The probes write logs under `artifacts/`. The ride assertion requires a mission pass, so its partial traces can be useful after a nonzero exit. The map probe uses the assisted mission driver. The pulse test in [script-car-missions.test.ts](../../../tests/script-car-missions.test.ts) isolates the escort from the rest of the mission.

~~~sh
node scripts/research/opening-gameplay.mjs 5331 full
node scripts/research/phone-opening.mjs 5331 fixed
node scripts/research/ride-view.mjs 5331 fixed 844 390
for mode in wall behind range phone-rider cancel mount climb
do
  node scripts/research/alley-gameplay.mjs 5331 "$mode"
done
node scripts/research/first-ride.mjs 5331 ride
node scripts/research/first-ride.mjs 5331 roads taps
STAGE_HOUSE=1 node scripts/research/first-ride.mjs 5331 roads return
node scripts/research/remote-ride.mjs 5331
node scripts/research/ride-arrival.mjs 5331 moving
node scripts/research/ride-arrival.mjs 5331
node scripts/research/interior-radar.mjs
SWEEP_CASH=350 SWEEP_SECONDS=470 node scripts/research/ryder-counter.mjs 5331 radar
~~~

The [touch and mouse regression tests](../../../tests/browser/opening-input.spec.ts) cover the real handoff. The mobile checks used Chrome touch emulation. They do not test physical safe-area insets, Bluetooth controllers, mobile browser suspension or prolonged thermal load.
