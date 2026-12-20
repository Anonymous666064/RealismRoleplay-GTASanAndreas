# Street population, the opening film and the first ride

[Audit index](README.md) · [Mission clock](mission-clock.md) · [Previous ride](pedals-and-door.md)

## Disappearing pedestrians after a map pause

A [browser test](../../../tests/browser/fixed-clock.spec.ts) placed a civilian in view, moved him to 35 m out of view and opened the full map. It advanced the browser animation timestamp by 185 seconds while the map was open. Both baseline runs held the mission clock at the same time. On closing the map and drawing one more frame, game time advanced 33 ms while the pedestrian clock advanced 185,263 ms. The civilian vanished.

The host passed the display timestamp to pedestrians, traffic, parked vehicles, police and gang traffic. Their deadlines now use game time. In four runs the civilian survived the pause. Advancing only the removal check to one millisecond before and after the deadline confirmed that the original four-second grace period still expires. The [PC population manager](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Population.cpp#L735-L736) also uses game time.

## One world update per game frame

Switching clocks alone still left the population manager running on every redraw. The [world frame](../../../src/main.ts#L5341-L5395) now runs alongside the [mission scheduler](../../../src/main.ts#L6539-L6547). It observes each simulated position and timestamp as they occur. Physics continues at 60 Hz. Population, checkpoints, area checks and mission logic use the 30 Hz game frame. Audio zone selection precedes the script, as in [CGame::Process](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Game.cpp#L751-L784). A transfer can end the frame early to wait for collision data.

The browser test controlled animation timestamps for 200 ms per row. The old counts depend on the initial phase of the display callback. The six expected times come from the game frame number.

| Display rate | Pedestrian calls before | Fleet frame calls before | Calls per system after |
| ---: | ---: | ---: | ---: |
| 120 Hz | 24 | 7 | 6 |
| 60 Hz | 12 | 6 | 6 |
| 30 Hz | 6 | 5 | 6 |
| 20 Hz | 4 | 6 | 6 |

At 20 Hz the fleet received 1,766 ms twice and 1,866 ms twice. At 30 Hz the pedestrian manager ran about half a game frame early even though its count looked right. Both systems now receive all six expected timestamps in order. The 120 Hz test removed three out of four pedestrian management calls. The overall frame rate gain is unknown.

## Parked cars in the prologue

The test reopened the nearby spawn window during the opening film, as a teleport would. After 24 frames of film the window had fallen from 20 to zero. The renderer and mission reported a running cutscene while the separate script flag was false. The [fleet](../../../src/simulation/WorldFleet.ts#L556-L564) now keeps vehicle tracking and cleanup active while suspending parked-car generation and its countdown. Both repeat runs preserved 20 frames and saw zero generator calls during the observed shot.

The [PC generator loop](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TheCarGenerators.cpp#L78-L99) checks a given slot every fourth frame. The browser batches slots. It compared whole milliseconds to a 133.333 ms delay. The observed frames were 197, 201, 206, 210, 215, 219 and 224. The [whole millisecond threshold](../../../src/simulation/WorldFleet.ts#L1313-L1318) now accepts both 133 and 134 ms intervals. One recheck saw frames 195, 199, 203, 207, 211, 215 and 219.

## Riding out of the alley

The [bike test](../../../tests/browser/bmx-cadence.spec.ts) used New Game, Skip and the touch controls to board the original bike at 667 × 375. The test then held W for 1.5 seconds and S for half a second. At 20, 30, 60 and 120 Hz, each run completed 120 physics steps and 60 game frames, advancing pedestrians by two seconds. Travel was 14.36 m before braking and 20.23 m in total. Speed fell from 17.11 m/s to about 7.42 m/s. These results matched the run before moving population checks onto the game frame. The rates are simulated browser callback frequencies, not measured phone hardware performance.

## The chase still varies considerably

The [next two rides](passenger-and-escort.md) reproduced an escort stall and tracked the passenger separately from the car.

The continuous [touch run](../../../scripts/research/keyboard-ride.mjs) ran with the world scheduler at `8277a923`, before the parked-car adjustment. It used the normal buttons at 667 × 375, the known route and intentional Skip taps. The car was close for much of the first straight. Across the previous three rides and this one, the median separation was similar but the rider lost very different amounts of health.

| Run | Time on straight in seconds | Median distance to model 412 in m | Samples under 4 m | Health lost |
| --- | ---: | ---: | ---: | ---: |
| pedals-first | 11.97 | 3.79 | 76 / 105 | 20.33 |
| pedals-second | 11.60 | 3.81 | 75 / 101 | 50.82 |
| pedals-final | 11.67 | 3.81 | 71 / 98 | 25.41 |
| city-clock | 11.83 | 3.77 | 91 / 111 | 76.23 |

The comparison uses the first chase leg at script offset 7319 with a mounted rider between x 1200 and 1365 and y −1155 and −1135. It uses the nearest car of that model in each sample and subtracts the last sampled health from the first. No sampled car contact occurred on this stretch. The new ride lost 76.23 health between 167.166 and 174.483 game seconds. The rider fell later at a tree at 195.433 and a bin at 212.466, then remounted both times. These are uncontrolled traffic and mission encounters. They cannot isolate the cause of the difficulty spike. No difficulty values changed.

The first mission recorded one pass at 382.150 s. The [house camera](pedals-and-door.md) handed control back at full opacity at 396.300 s. Ryder (INTRO2) started at 428.766 s with 8.52 health remaining. The log reported no skipped world commands, abandoned threads or subsystem faults. The largest sampled distance to the friendly marker on the return ride was 60.8 m.

## Verification

The first population group passed 34 of 36 checks. A mock car was missing the value used when a civilian notices an expensive vehicle, and the Grove Street check waited for pedestrians during the opening film. The [updated fixtures](../../../tests/browser/street-life.spec.ts) passed twice. The final group passed all 46 cases with retries disabled, plus four separate BMX cadence checks. The production build passed and the new game and slot 4 load comparison matched all nine records across the local server and production preview.

```sh
npx playwright test tests/browser/{fixed-clock,bmx-cadence,street-life,grove-population,ped-removal,script-generators,fixed-world-cars}.spec.ts --workers=1 --retries=0
node scripts/research/keyboard-ride.mjs 5391 city-clock --touch --full --compact --regroup --health --incidents --pass-traffic --ryder
```
