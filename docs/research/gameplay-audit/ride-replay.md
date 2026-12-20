# Opening ride, group orders and mission cleanup

December 15, 2026 · [Audit](README.md) · [Pickup, controller and cleanup samples](ride-replay.json) · [Earlier assisted ride](core-rechecks.md)

**The first chase passed from a fresh launch with keyboard input.** I corrected the test driver’s steering at the skate park. The game awarded one pass and returned control with 80.2 health. [The route and remaining collisions](#keyboard-ride) explain the limits of this result.

## What changed for the player

* **O18, companions.** A mission can now call a waiting companion back and keep a conflicting Stay command from stranding them. Both the [scripted group](../../../src/ped/nativePedGroup.ts) and [street recruits](../../../src/simulation/WorldPedestrians.ts) receive the order. The phone stops offering a forbidden order. Disabling the restriction leaves the last order in place, as in the [PC command implementation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/PlayerPed.cpp#L902-L913). The [car test](../../../tests/browser/script-group-car.spec.ts) made a companion wait outside a vehicle and then called them aboard with the driver already seated. The [keyboard test](../../../tests/browser/group-controls.spec.ts) checked the opposite command with a street recruit. Completing all of Cleaning the Hood remains a separate check.
* **O21, money.** MAIN and INTRO used to bypass area clearing. Later missions cleared cars and pedestrians but left money behind. All scripts now use the [same area cleanup as recovery](../../../src/main.ts). The [script pool](../../../src/engine/ScmPickups.ts) drops temporary handles before the next instruction can query them, including handles created in the same frame. The world removes matching items and loose cash. Permanent money and dedicated mission pickups survive. The type and radius rules come from [PC pickup cleanup](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L729-L741).
* **MVT01, elapsed time.** The [riding and walking paths](../../../src/simulation/Simulation.ts) now age active pickups on the same simulation step. The time-of-day multiplier and collision refreshes cannot change the remaining seconds. Cycling retains its own stamina behavior. The [unit check](../../../tests/health.test.ts) crosses modes during one pickup.
* **MVT02 and MVT03, controller.** In a car, [D-pad Down](../../../src/input/GamepadInput.ts) steps back a station and Right accepts an offered trip. Xbox and DualSense mappings each went from station 6 to 7 and back to 6. All five trip trials read 255 on Right and closed the offer. Four reached 4.43 horizontal units from the target. The fifth, where a script must finish the fade, was 23.25 units away at sampling. This staged trial had no script to finish it. These were simulated Gamepad API inputs.

## Browser measurements

The [cleanup probe](../../../scripts/research/clear-cash.mjs) inserted a $19 drop inside each of nine live script requests in INTRO, INTRO1, INTRO2, SWEET1 and SWEET1B. All nine disappeared, including the 500-unit opening clear. With five staged drops in SWEET1B, the extra payout went from $38 to $0. The no-drop control also stayed at $350. Two separate walk-over checks found no money at the cleared locations. The first mission after the tutorial and the three subsequent missions were launched directly to test these calls.

The [pickup probe](../../../scripts/research/pedal-gameplay.mjs) measured these values in game seconds. Movement after dismount cost sprint energy in every case.

| Waiting mode | At start | After 10 s | After 22 s | Final sprint energy out of 450 |
| --- | ---: | ---: | ---: | ---: |
| On foot | 20.00 | 10.00 | 0 | 375.54 |
| Tutorial BMX | 17.15 | 7.15 | 0 | 378.87 |
| Car | 18.58 | 8.58 | 0 | 378.87 |

## Keyboard ride

The [keyboard driver](../../../scripts/research/keyboard-ride.mjs) launches a fresh game, deliberately skips the prologue scene and two opening cutscenes with Space, rides the tutorial BMX and walks to the contact. Both chase legs use steering, pedal and brake keys. The driver reads game state to follow a fixed route. It can walk back and mount again after a fall. It does not assign vehicle tasks, move actors, heal anyone or change mission state. This is an automated test with knowledge of the route. It cannot assess how easily a new player finds the turns.

Two fresh runs before the escort changes failed in different ways.

* In `clean` the rider came off at 143.55 and 168.22 game seconds. Both remounts succeeded. Health reached zero at 191.42 seconds, near (1379, −1036).
* In `traffic` the rider reached (1486, −1043) and lost forward movement. The last 70 seconds of the captured ride showed repeated contact with the model 412 car while W was held. The rider had 28.85 health. The probe was stopped at the obstruction. A separate earlier run interrupted by restarting the server is excluded.

[Escort control](../../../src/simulation/ScriptCarMissions.ts) now predicts a side crossing from the relative motion and vehicle dimensions. When the paths overlap in time, the car can brake before its nose enters the bicycle's path. Once stopped in contact, the controller checks forward pedal input directly. A change in wheel torque or a brief loss of contact no longer necessarily resets the entire waiting period. These are browser handling changes. The precise crossing thresholds are tuning choices. They do not establish equivalent behavior in the original engine.

[Controller regressions](../../../tests/script-car-missions.test.ts) replay two measured approach speeds. On the first sample the old car requested full throttle and zero brake. The revised car brakes. [Browser physics checks](../../../tests/browser/bike-escort.spec.ts) exercise two real vehicles on level ground. On the crossing course there was no contact over 90 frames. In the stopped case the car moved away, the rider stayed seated and advanced more than four units.

In `yield`, brief contact still occurred near the first junction. At the hillside turn, the driver began measuring a blockage at 163.93 game seconds and applied throttle at 164.93. The pair had separated by 166.0. The player reached the first rendezvous at 193.0 with 100 health and regained control for the return at 200.72.

On the return, the driver kept pressing W into a skate bowl and then a fence. I changed the test driver's keys to S and Left three times and adjusted the exit waypoint while the run was live. This was steering assistance. The game received ordinary input throughout, with no game-state edits. I added a timed reversing maneuver and moved the waypoint for subsequent tests. A replay of recorded samples produced the intended 2.3-second reversal. The revised automatic maneuver has yet to complete a fresh end-to-end run.

Near (2055, −1613) the car blocked the bicycle again. The controller moved it twice, starting at 375.38 and 377.73 seconds. By 379.08 the rider was moving at 9.1 units per second. The rider entered the home marker at 411.18. Control returned at 463.88 during the save tutorial. At 469.88 the mission thread had ended, the pass counter read 1, the story stage was 1 and health was 80.2. No sampled frame from the house to completion reported an abandoned script or a subsystem fault. This demonstrates a playable route. It leaves open how often the car still clips the rider and whether players can follow the route comfortably on a phone.

## Verification and repeat instructions

TypeScript, the production build and 19,754 unit tests passed. The unit runner skipped 51 tests. Vite warned about large chunks and redundant dynamic imports. Fifty distinct browser checks passed across the targeted runs. The optional uninterrupted prologue was skipped in this batch. The [passenger test](../../../tests/browser/passengers.spec.ts) initially ran out of time waiting for an eligible random pedestrian. It now loads one eligible recruit into the test scene and passed three consecutive times. Some trip transitions still logged warnings about terrain support. Physical phones and controllers were not used.

Run with published local assets and a Vite server on port 5331. The probes keep the earlier baseline samples separate.

```sh
node scripts/research/keyboard-ride.mjs 5331 repeat
for mode in timerBike timerCar timerFoot radio radioPS skip skipPS skipAfter skipSpecific skipScript; do
  node scripts/research/pedal-gameplay.mjs 5331 "$mode" --recheck
done
for mode in intro 11 12 13 14 14base money wad control; do
  node scripts/research/clear-cash.mjs 5331 "$mode" --recheck
done
PW_PORT=5372 npx playwright test tests/browser/{bike-escort,script-group-car,group-controls,opening-input,passengers}.spec.ts --workers=1 --retries=0
```
