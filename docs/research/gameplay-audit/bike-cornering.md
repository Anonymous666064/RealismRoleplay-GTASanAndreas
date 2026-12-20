# Opening ride, cornering and braking

[Starting a game](entry-page.md) covers the campaign menu, loading a save and the first terrain download. [Bicycle grip and the opening chase](bicycle-slip.md) covers tyre slip, two street edges, the escort car and finding a companion on the phone radar.

December 15, 2026 · [Audit index](README.md) · [Measurements](bike-cornering.json) · [Earlier chase checks](bike-traffic.md)

## What happened to the opening missions

A fresh 844 × 390 touch run played through the opening without pressing Skip. The stock script names the first two movies PROLOG1 and PROLOG3 at byte offsets 275202 and 275705 in main.scm. The change in numbering follows the script. INTRO1A and INTRO1B appear at offsets 456458 and 457533.

| Movie | First sampled game time | Last sampled game time | Highest scene clock |
|---|---:|---:|---:|
| PROLOG1 | 3.816 s | 26.083 s | 22 s |
| PROLOG3 | 26.216 s | 106.216 s | 80 s |
| INTRO1A | 301.083 s | 400.716 s | 100 s |
| INTRO1B | 411.383 s | 490.866 s | 80 s |

The alley was playable at 193.483 s. The first INTRO1 sample was at 299.950 s. The pass counter advanced from zero to one at 727.250 s. After the house visit, Ryder started at 774.716 s with the counter still at one. This run used the revised lean and axle checks before the final braking changes. It covers the opening through the start of INTRO2. For separately reproduced causes of unintended skips see [scene input](scene-input-rechecks.md).

The compact 667 × 375 run used 130% controls, the revised brakes and deliberate cinematic skips. Both rides used fresh profiles, live traffic and an automated rider that reads game state and presses touch controls. Neither ride moved the player by script or forced a mission result. Both reached Ryder with zero recorded script faults, abandoned commands or entries in the unimplemented command log. The latter log measures script execution independently of the Skip button. Health on arrival was 73.07 and 59.34 respectively. The compact run included a fall and remount near the skate park. These are Chromium simulations. Touch timing on physical phones remains unverified.

At 272.716 s near the skate park the rider was upright, moving at 11.60 m/s. At 272.816 s the rider was down with unchanged health. Two staged runs started from the sampled positions and velocities at 272.383 and 272.716 s with traffic spawning disabled. Neither reproduced the fall. The cause remains open. The [replay tool](../../../scripts/research/keyboard-ride.mjs) now records the exit caller and the bike's contact list with `--incidents` even if health stays unchanged. The contact list is a set of candidates. It cannot establish which object supplied an impulse.

An earlier compact ride timed out after a fall near the hedge on the way home. A 1.65 s gap in the input samples complicates attribution. A [separate staged check](../../../scripts/research/bmx-hedge.mjs) starts at the obstacle with traffic spawns disabled. The solid hedge stopped the bicycle at x 2313.95, y −1669.54. Backing up and turning left cleared it in 3.6 s. Its collision geometry stays intact.

## Boarding and the escort car

The [row of bikes test](../../../tests/browser/bike-beside-ridden.spec.ts) failed twice. A companion occupied the nearer bicycle. The game correctly targeted the free saddle 3.24 m away, then cancelled the walk at elapsed time zero. A canvas click and the Enter action had arrived between two frames. The game processed them in reverse order.

[Input](../../../src/input/Input.ts) now preserves the order of the latest pending taps. When a vehicle approach starts, [the game loop](../../../src/main.ts) consumes a short canvas click that predates Enter. A later click still cancels the walk. The original boarding test passed three times. A [same-frame check](../../../tests/browser/opening-input.spec.ts) repeated the two actions in a single browser task and then cancelled with a fresh click.

With the new coasting response the side escort accelerated as the rider slowed through 3 m/s, making contact for 13 frames in a turn. [Escort logic](../../../src/simulation/ScriptCarMissions.ts) now checks clearance along the car's lane. A slow turn keeps the existing brake hold until clearance, a change of target or side, or the one-second timeout. [Left and right turns](../../../tests/browser/bike-escort.spec.ts) finished without contact. A [separate test](../../../tests/script-car-missions.test.ts) checks release after the rider clears the lane.

## Which forces changed

[WorldBike](../../../src/simulation/WorldBike.ts) samples the two bicycle wheels separately even when the rider is sitting upright. The contacts govern transmission thrust, braking, steering, balance, lean and wheel state. The extra sprint impulse still requires contact at the rear pedal probe. The [flat road and ledge tests](../../../tests/browser/bike-cornering.spec.ts) cover models 481, 509 and 510, plus motorcycle 461 for lean. These are BMX samples from the first 1/60 s step.

| Situation | Earlier result | Revised result |
|---|---:|---:|
| Steer before sideways force | 0.00372 rad lean | 0 |
| Correct a 2 m/s sideways slide with centred bars | 0 | ±0.05623 rad |
| Front tyre damaged during the same correction | 0 | 0.02026 rad |
| Front wheel alone grounded, pedal at 8 m/s | 8.05626 m/s | 7.99626 m/s |
| Front wheel alone grounded, handbrake at 8 m/s | 7.67960 m/s | 7.95126 m/s |
| Rear wheel alone grounded, steer on a level frame | −0.58352 rad/s | 0 |
| Accelerate with handbrake from rest | 0.21228 m/s | 0.10614 m/s |

The [lean calculation](../../../src/simulation/nativeBikeLean.ts) uses lateral change in velocity along the road, normalized by the gravity impulse. The limit comes from the sine of the handling angle. A damaged front tyre cuts the limit to 40%. Airborne riders use steering. A stationary rider with the foot down settles at about ten degrees. Wheelie steering adds a temporary visual tilt that clears on release. Moving a bike by script also clears its previous tyre lock and wheel audio state.

[Bicycle and motorcycle wheel response](../../../src/simulation/nativeMotorcycleTires.ts) shares coasting, pressure limits and loss of traction. Coasting above the low speed threshold uses 0.9 × 0.6 / (mass + 200) per wheel. Below 5 m/s a bicycle uses 0.5 in place of 0.6, and a rider holding Accelerate bypasses this rolling resistance. The browser divides coasting across the two physics steps of a 30 Hz frame and shares service brake force between the two bicycle axles. Applying a full impulse twice caused contacts in the follower replay. Applying the full vehicle brake load to each axle disrupted the balance test.

**Later pedal check.** W and S together travelled 11.24 m in 1.80 s in the alley here. The [player pedal correction](pedals-and-door.md) now cancels straight-line boost too. Holding W with the handbrake moved 0.32 m in 1.77 s here and 0.31 m in 1.73 s on the recheck. The handbrake alone held position. Sustained creep, lateral response and yaw still need a whole-vehicle comparison.

## Reference checks and reproduction

The PC reconstruction sets [bike type in the constructor](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bike.cpp#L62-L74). [CBmx changes the subtype](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L18-L25) and [delegates control to CBike](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L77-L87). [Handling preparation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/cHandlingDataMgr.cpp#L357) takes the sine of maximum lean. Default pad modes read [brake](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.cpp#L859-L871) and [accelerator](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.cpp#L953-L965) separately.

The [mobile reference](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) supplies the branches missing from the PC reconstruction. The bicycle has base type 9 and subtype 10. At 0x100456458–0x10045653c equal pad pressures subtract to zero and subtype 10 bypasses the motorcycle burnout. The separate [boost calculation](../BMX_PLAYER_PEDALS.md) can still request extra force. CBmx applies it at 0x100459698 before the rear wheel brake in CBike at 0x1004530c4–0x1004532e8.

The [lean probe](../../../scripts/research/bike-lean-reference.py) executes the ARM64 calculation through 0x1004539f0 with normalized axes and host math imports. The [wheel probe](../../../scripts/research/bike-brake-reference.py) runs 0x100477a94–0x100477cf8 with supplied speed, grip and pad readings, zero side slip and no prior skid. Regenerating both fixtures reproduced the files byte for byte. The [lean tests](../../../tests/native-bike-lean.test.ts) cover 55 frames and the [tyre tests](../../../tests/native-motorcycle-tires.test.ts) compare 80 wheel responses. These checks isolate component calculations. The browser's contact geometry, timestep adaptation and traffic decisions require separate driving tests.

With Unicorn installed and the pinned executable available locally, run the following from the project root.

```sh
python3 scripts/research/bike-lean-reference.py "$BINARY" | cmp - tests/fixtures/bike-lean.json
python3 scripts/research/bike-brake-reference.py "$BINARY" | cmp - tests/fixtures/bike-brake.json
npx playwright test tests/browser/{bike-cornering,bike-escort,bike-following,bike-beside-ridden,opening-input}.spec.ts --workers=1
PLAYWRIGHT_TEST=5386 npm run dev -- --port 5386 --strictPort
```

Use another terminal for the two live routes and the isolated obstacle check. The scripts record under artifacts/gameplay-audit. The [measurements](bike-cornering.json) also retain two earlier successful compact rides after the lean and axle changes. All times in the JSON are game milliseconds. The alley profiles record samples after fourteen input intervals and six release intervals. The cut profile disables player control after four intervals.

```sh
node scripts/research/keyboard-ride.mjs 5386 opening-watch --touch --full --health --incidents --ryder --pass-traffic --watch
node scripts/research/keyboard-ride.mjs 5386 opening-compact --touch --full --health --incidents --ryder --pass-traffic --compact
node scripts/research/bmx-hedge.mjs 5386
```

## Validation

The full unit run finished with 20,004 passing and 51 skipped. The production build succeeded with a warning for chunks over 500 kB. Across the targeted browser groups, 113 distinct cases passed after reruns. One opt-in full prologue test remained disabled. The independent uninterrupted ride above used its own recorder. The opening group initially reported one failure in the bike row test. Its three subsequent passes and the two same-frame checks used the input fix.

Phone checks included 568 × 320 and 844 × 390 landscape, 320 × 568 and 390 × 844 portrait, plus [button size and inset checks](../../../tests/browser/touch-pad-fit.spec.ts). The death and arrest [recovery checks](../../../tests/browser/opening-recovery.spec.ts) both restored access to the first house mission at zero passes. The [scripted rider checks](../../../tests/browser/script-bike-rider.spec.ts) included boarding on a slope, an interrupted boarding task, loss of the last available seat and continuing on foot.

## Steering the marked rider

On December 16, a [wheel test](../../../tests/browser/bike-steering.spec.ts) reproduced two errors on both the BMX (481) and FCR-900 (521). After six 60 Hz steps at +0.08 radians and a starting speed of 9 m/s, the route changed direction. The old [bike controller](../../../src/simulation/WorldBike.ts) fed the wheel angle through the same filter as a thumbstick. The rider kept turning the wrong way and the player's first neutral input still turned the wheel.

| Wheel command | Before | Corrected |
| --- | ---: | ---: |
| Change direction to −0.08 rad | +0.03101 | −0.08000 |
| Straighten next step | +0.02584 | 0 |
| Turn to +0.70 rad after removing the input filter | +0.61087 | +0.70000 |
| Player takes over after a +0.08 command | +0.02905 | 0 |

The [PC steering entry](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarCtrl.cpp#L961-L963) delegates to the executable. The [PC steering limit](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarCtrl.cpp#L1129-L1131) allows up to 0.70 radians. Both handling rows give the player 35° (0.611 rad).

In the [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a), CBike and CBmx call the route controller at `0x10045449c` and `0x100458ff0`. It writes the angle at `0x1001986bc`. For a moving AI rider the multiplier at `0x100452d58` is 1. The pad blends input at `0x1004563c4` and applies handling lock at `0x100456558`. The browser now clears pad history when a bike receives a native steering command and preserves the commanded angle. Player control, quad steering and recovery actions that send pad input retain their filters.

### Following the group on a small screen

The [touch replay](../../../scripts/research/keyboard-ride.mjs) ran in desktop Chrome at 667 × 375 with the largest controls. Both new runs used the Skip buttons and staged travel to the house. The driver used touch and advance knowledge of street waypoints for both chase legs, then walked through the house to Ryder. Traffic and timing vary. These observations cannot establish a typical completion time or a change in difficulty.

| Return leg | Time in the bend | Lowest speed there | Longest stall timer | Time off the bike | Distance warning |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earlier ride with pad filtering | 5.70 s | 7.56 m/s | 0.10 s | 0 | 23.00 s |
| Direct steering with pad limit, `49e399e5` | 13.13 s | 0.11 m/s | 7.93 s | 3.77 s | 34.63 s |
| Full route angle, `d99f0c7a` | 5.57 s | 9.38 m/s | 0 | 0 | 0 |

The bend includes the target at Y = −1191.3 and the building at (1782, −1209). With the pad limit, Ryder stayed against the building until the [eight-second recovery](../../../src/simulation/ScriptCarMissions.ts) moved him along the road. In the last run he kept moving. His return route requested more than 35° in 39 of 818 observations. The peak separation on the way back was 93.7 m.

**Still open.** The [direction check](chase-direction.md) shows the player 81.9 m from Sweet after overtaking him on the outbound leg. The warning appeared for 15.43 s, up from zero in the previous run. Health fell to 39.02 on the way out and 32.42 on the way back. The steering fixes make the physical response match the command. Following the group and surviving the ride can still be difficult.

The [offline comparison](../../../scripts/research/ride-companions.mjs) reads the marked rider at offsets 7319 and 11567. It measures the interval between the first and last samples inside −1240 < Y < −1170. Warning and dismount totals exclude gaps of 500 ms or more and script transitions. Run the first command against a test server on port 5395. The second accepts multiple saved traces.

```sh
node scripts/research/keyboard-ride.mjs 5395 turns --touch --compact --health --ryder --crossings --regroup
node scripts/research/ride-companions.mjs artifacts/gameplay-audit/touch-turns/trace.jsonl
```

### Can Skip send the rider home?

At byte 462599 in the installed script, INTRO1 tests PS2 keyboard key 83. The branch at 462610 would move the player home. [PC registers the keyboard command as unused](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/UnusedCommands.cpp#L150). The [mission test](../../../tests/scm-missions.test.ts) starts at the original WAIT with a true condition and Skip held. It replaces the first instruction at 462637 with a stop to detect a normal continuation. The interpreter reached that stop. This rules out this particular shortcut in the test. Other skip paths need separate checks.

The final run recorded one pass and started INTRO2 with no skipped commands, abandoned threads or faults in the handoff report. With retries disabled, 30 Chrome checks and six WebKit steering checks passed. All 36 tests in the mission, cutscene and unsupported-command suites passed.
