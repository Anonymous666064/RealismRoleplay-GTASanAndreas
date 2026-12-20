# The first chase after a fall · December 16

The [earlier ride](mission-clock.md) ended with the rider pressing into the rear corner of a car facing a wall. Steering the test rider around stopped cars helped on later runs. It left a separate problem in the game. The car kept trying to drive through the wall.

## Replaying the approach

The [measurements](escort-wall.json) include both controlled trials and the touch run. The [fixture](../../../tests/fixtures/escort-wall.json) starts at 177.450 s in that ride, after the rider got back on. It follows the bicycle until 180.350 s, just before contact, then continues the final velocity for 1.2 s. The [browser test](../../../tests/browser/bicycle-escort-turn.spec.ts) moves the bicycle along the track while the controller drives the simulated car. The flat road and wall 3.52 m from the car's initial center approximate this junction. The mirrored trial reverses the lateral motion and escort side.

| Approach at 60 Hz | Ticks in contact before | Ticks in contact after | Closest center distance after |
| --- | ---: | ---: | ---: |
| Recorded | 26 | 0 | 4.10 m |
| Mirrored | 25 | 0 | 4.10 m |

Reversing under full steering lock still caught the bike for one tick on each side. With straight wheels, the car reached about 8.03 m behind its starting position. Peak longitudinal speed was 6.13 m/s. A barrier behind it from the start prevented reversing. Adding that barrier at tick 60 interrupted reverse power on both sides. These four barrier trials end at tick 115 before the rider arrives. They test the decision to stop. A rider can still run into a boxed-in car.

A [second simulation](../../../tests/browser/bike-escort.spec.ts) starts close to the bumper and lets physics move both vehicles. The old car applied power for 52 ticks while touching the bicycle. In the final trial the car gave zero throttle on all 86 ticks when the controller saw a wall ahead and the bike was touching. The rider still had to back up and steer. The rider stayed mounted and advanced 19.82 m along the test road.

## Which cars can back away

The [PC reconstruction](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarAI.cpp#L1109-L1128) and [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) differ on ordinary jam recovery. The mobile branch at 0x10018a6d8–0x10018a6f8 excludes escort orders 29–32. A stationary formation can be intentional. The browser retains that exemption.

The [bicycle escort controller](../../../src/simulation/BicycleEscort.ts) adds a browser-specific rule for a car alongside the player's bicycle. It needs a fixed surface opposing its nose and 0.35 s of requested acceleration at or below 0.6 m/s. [WorldCar](../../../src/simulation/WorldCar.ts) gets the normal from the existing collision pass. The driver checks the space behind the bumper before and during reverse, reserving room for a car length, a bike length and a metre of clearance. It brakes for an obstruction, bike contact, the stopping distance or a timeout. The check cannot predict where other traffic will move.

A separate regression had the car return to reverse (−0.8 throttle) after it had steered aside for a drifting bike. Braking or steering to let a bike through now cancels the old maneuver.

The [mission dispatcher](../../../src/simulation/ScriptCarMissions.ts) discards recovery state when the leader, order or station changes. Switching and steering now use the same positions within one tick. The [unit tests](../../../tests/script-car-missions.test.ts) measured two body position reads for the car and three for the player's bicycle before the change, then one each afterward. Moving the leader changes the next tick's output. A player in a separate vehicle still determines when the escort returns to the road network. These counts measure calls into physics. Frame rate was not measured.

## Touch replay

A fresh run of the wall behavior used desktop Chrome at 667 × 375 with touch emulation and 130% buttons. The driver used touch controls and deliberately skipped cinematics. It fell once at 198.700 s near scenery, with no escort among the recorded contacts at the fall. It remounted at 202.866 s. One later sample at 204.600 s recorded contact with the escort. Health stayed level and the rider kept moving. The rider reached the return leg at 218.016 s and registered one pass by 368.050 s with 73.07 health. After the house visit, Ryder started by 415.266 s. The trace recorded no abandoned missions, mission skips or script faults. This route did not reproduce the exact earlier wall approach. The controlled tests above isolate that case.

The ride preceded the final controller extraction, position reuse and drift fix. After those changes, the focused 35 browser checks passed with retries disabled. A production build under /web-gta/ and the full unit run passed with 20,034 passes and 51 skips. Physical phones remain untested.

Run from the repository root with the game data installed. The last command needs the development server on port 5398.

```sh
npx vitest run tests/script-car-missions.test.ts
npx playwright test tests/browser/{script-car-escort,script-car-drive,script-car-parking,script-car-freeze,bicycle-escort-turn,bike-escort,bike-following}.spec.ts --workers=1 --retries=0
node scripts/research/keyboard-ride.mjs 5398 wall-play --touch --full --health --incidents --ryder --compact --regroup
```

## A later mission exposed an unstable test

The broader browser run passed 90 of 91 tests. [CASINO6](../../../tests/browser/casino6-escort.spec.ts) timed out at the stockroom exit, and a second trace reproduced it. Placing the player at the center of the doorway overlapped solid geometry. The player settled at x 965.022, outside the trigger spanning 965.127 to 965.627. A collision probe found space on the approach at y 2159.02. Keyboard approaches from x 964.15 succeeded at both y 2159.02 and y 2159.33.

The test now waits for the script to enable the exit (local 309 equals 3), starts on the approach and walks forward with W. The revised test passed separately with retries disabled. It still stages the driving segments and checks the script's mission credit. Door geometry and runtime behavior are unchanged.
