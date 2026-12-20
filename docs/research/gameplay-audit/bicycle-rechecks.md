# Bicycle physics, chase traffic and the phone camera

See [mount and rider checks](rider-view.md) for follow-up work on the camera and seated animation.

December 15, 2026 · [Gameplay audit](README.md) · [Frame and route samples](bicycle-replays.json) · [Earlier ride with steering assistance](ride-replay.md)

[Follow-up runs](slope-checks.md) include a completed touch chase and four more deaths. The replay table below records the earlier attempts.

## Reproduced defects

These measurements use the local game and assets in Chrome. The changes to steering, camera distance and collision response are browser adaptations. The numerical thresholds are tuning choices. They have not been verified as retail constants.

| Player experience | Evidence before the fix | Change and result |
| --- | --- | --- |
| A small kerb launches the BMX | A 15 cm kerb lifted the bike 1.017 m. Each tick added the detected height again. | [WorldBike](../../../src/simulation/WorldBike.ts) now lifts the lowest tyre just enough to reach the top. [The same run](../../../tests/browser/bike-kerb.spec.ts) peaked 0.274 m above the starting height. The player stayed mounted on bumps and still fell off in a high-speed wall collision. |
| Turning in the air bends the jump | With sideways velocity 5 and forward velocity 10, the horizontal velocity ratio drifted from −0.5 to −0.518 in 18 frames. The old ground ray also reported contact during low jumps. | The bicycle uses the actual wheel positions and radii. With both tyres clear it keeps the horizontal velocity after drag while the frame spins. The direction held to four decimal places while coasting, accelerating and braking. [Script rider checks](../../../tests/browser/bmx-script-pedals.spec.ts) separately measure normal drive and the extra burst on the ground. |
| A loose car part catches a wheel | In the stopped escort test the vehicle had already moved away. A detached component remained wedged under the bike. The old collision type alone allowed the pair through. | [Shared vehicle collision groups](../../../src/simulation/solverGroups.ts) exclude debris from car and bike contacts and wheel queries. A [bumper test](../../../tests/vehicle-debris.test.ts) checks that the bumper lands on the road, the wheel ray sees the road and the moving wheel makes contact only with the road. |
| The escort moves forward and blocks the same path again | One repeat ended in a fall after 153 frames of contact. | A parallel side escort [clears the wheel and then steers toward its assigned side](../../../src/simulation/ScriptCarMissions.ts). Twelve consecutive [stopped escort checks](../../../tests/browser/bike-escort.spec.ts) passed. |
| The car blocks a rider turning across its lane | The parallel escort slowed too late. The [turn test](../../../tests/browser/bike-escort.spec.ts) reproduced 28 frames of contact, all at low speed. Reacting only while the brake was down still produced 20 frames of contact. | [Escort steering](../../../src/simulation/ScriptCarMissions.ts) now leaves space as the rider releases the brake and starts turning. It resumes when clear, when the rider slows to 3 m/s or less, or after at most one second without another qualifying press. Both left and right turns completed with zero contact frames in four repeated pairs. |
| A faster companion runs into the player | In the uphill turn trace two companions converged on the player around 161.7 seconds. The player was still in bicycle contact around 175.8 seconds. In an isolated straight approach at 15.7 and 7.4 m/s the bikes touched for 71 of 90 frames. | A scripted bicycle on a coordinate task now checks the predicted gap to a moving player on another bicycle. In the [two-bike test](../../../tests/browser/bike-following.spec.ts), the rider braked, travelled 10.10 m and stayed at least 2.45 m behind with zero contact frames. [Control cases](../../../tests/script-car-missions.test.ts) cover parallel, separating, parked, oncoming and vertically separated traffic. |
| The rear tyre disappears during the first mount | The walking camera started at 3.04 m on a wide phone. A delayed check of the bike centre missed the clipped tyre. | [Automatic follow](../../../src/render/Renderer.ts) starts both distance values at a riding distance constrained by zoom, field of view and wall clearance. [The opening test](../../../tests/browser/opening-input.spec.ts) samples both tyres during the first 20 frames. |

## Phone framing

The [mount probe](../../../scripts/research/mount-camera.mjs) projects the bottom of each wheel. The lower edge is −1 in normalized device coordinates. The portrait run selected Play anyway. These are emulated viewports.

| Viewport | Build | Frames clipped / sampled | Lowest point |
| --- | --- | ---: | ---: |
| 844 × 390 | Before | 18 / 153 | −1.491 |
| 844 × 390 | Revised | 0 / 153 | −0.813 |
| 568 × 320 | Revised | 0 / 153 | −0.776 |
| 390 × 844 | Revised | 0 / 153 | −0.807 |

## What happened during the ride

The [keyboard driver](../../../scripts/research/keyboard-ride.mjs) rode from the opening alley. The [phone driver](../../../scripts/research/touch-ride-input.mjs) used touch to start and skip scenes, board the bike, choose Arrows and dismount. It moved the player to the house contact to shorten setup. The chase used screen controls through Chrome touch events. Neither driver changes mission counters, health, traffic or world geometry during the chase. Both know the route. Traffic varies, and the test driver changed during the investigation. The table records individual outcomes and cannot establish a completion rate.

| Run | Observation |
| --- | --- |
| keys-automatic | Cleared the skate park. Health reached zero near (2337, −1668) on the way home. |
| touch-chase-baseline | Held Gas and steering reached the bike. A stopped car blocked it near (1361, −1127). Health reached zero at 89.12 s. |
| touch-traction | Got through the uphill traffic. Health reached zero before the midpoint at 92.75 s. |
| keys-traction | The rider regained control after the midpoint with 8.52 health. The driver repeatedly missed the fence gap by about 7 m. I stopped the run after a minute of retries. |
| keys-gate and touch-framing | Reached the return leg. I stopped both after the driver cycled inside the first skate bowl. |
| touch-following | Reached the return leg at 117.73 s with 86.8 health. The driver followed the pavement around the first bowl, then cycled inside the second until I stopped the test. One requested steering and pedal combination was unavailable during the camera handoff. Subsequent attempts succeeded. |
| touch-sprint | Health fell from 100 at 66.48 s to zero at 70.92 s while moving toward the turn. The test observed 20 separate drops. The reason for this variability is still open. |
| touch-sprint2 | At 70.249 s the player had started braking. The escort was about 1 m behind and nearly 4 m to the side. At 71.983 s the bike was in contact with the stationary car. Health reached zero at 73.08 s. This supplied the parallel approach used in the isolated steering test. |
| touch-lane | Took a wider turn and got through the junction. Health reached zero near (1512, −1038) at 92.70 s. |
| touch-turn | The rider dismounted near (1171, −1154), remounted, and pedalled into a traffic light until health reached zero at 87.43 s. The driver now tries to back up after sustained low speed against any solid object. |
| touch-recover | Cleared the junction with 18.69 health and got past a car on the hill. Health reached zero at 95.08 s near (1503, −1039), before the midpoint. |

Across the 12 sampled routes, the trace recorded no abandoned mission scripts or subsystem faults. Two of the nine touch runs reached the return leg. Neither completed it. Seven touch runs ended with zero health. Three of those deaths were within ten metres of (1507, −1039). Review that stretch and the second skate bowl before calling this chase reliable. The ride probes stop at death, so they do not measure the subsequent retry.

The [earlier completed keyboard ride](ride-replay.md) required steering assistance. This follow-up distinguishes a mission script failing to advance from a driver failing to reach a checkpoint. Remaining work includes repeated traffic encounters, getting out of the bowls, and testing on a physical phone.

## Verification

The [opening checks](../../../tests/browser/intro-handoff.spec.ts) passed with the full prologue and staged completion enabled. Both deliberate skip points and uninterrupted playback reached the BMX tutorial. The retry test staged actors at checkpoints, checked the pass and save tutorial, and reached the next mission. A terrain support warning appeared during the staged run. A successful transition does not resolve that warning.

The earlier 69-test browser batch passed 67 checks and skipped uninterrupted playback. The [parking test](../../../tests/browser/car-park.spec.ts) timed out counting two cars. Its old query omitted motorcycles. I removed the duplicate car-only flag and now check the fleet's shared car park collection. Three repeats passed. The missing bay's vehicle type in the first run was not recorded. The separate prologue run covered the skipped test.

Across all batches, 76 distinct browser checks passed at least once. The last 14-check run included mission interruption, start and recovery, the opening controls, the car park and bicycle traffic. The final repeated physics batch passed 28 checks across the kerb, airborne motion, rider following and four escort scenarios. The final TypeScript check and production build passed. The unit suite passed 19,759 tests and skipped 51. Vite warned about large chunks and overlapping imports.

## Repeating the checks

Use a Vite server on port 5331 with published local assets. The probes save local output under `artifacts/gameplay-audit`. Choose fresh labels to retain earlier runs.

```sh
node scripts/research/mount-camera.mjs 5331 repeat 844 390
node scripts/research/mount-camera.mjs 5331 repeat 390 844
node scripts/research/keyboard-ride.mjs 5331 repeat
node scripts/research/keyboard-ride.mjs 5331 repeat --touch
PW_PORT=5372 npx playwright test tests/browser/{bike-kerb,bike-escort,bike-following,bmx-script-pedals,opening-input,car-park}.spec.ts --workers=1 --retries=0
SWEEP_FULL_PROLOGUE=1 SWEEP_STAGED_INTRO1=1 PW_PORT=5374 npx playwright test tests/browser/intro-handoff.spec.ts --workers=1 --retries=0
```
