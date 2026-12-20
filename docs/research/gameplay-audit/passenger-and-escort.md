# Passenger animation, bicycle stalls and game time · December 16

## Why the passenger kept moving

The [PC task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskSimpleGangDriveBy.cpp#L6-L8) defines a short interval inside the animation and [holds the pose when waiting](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskSimpleGangDriveBy.cpp#L432-L453). The browser played the whole clip repeatedly, including the return to the seat. Changing a handheld prop could also replace the entire character. In two [INTRO1 passenger tests](../../../tests/browser/driveby-foot-source.spec.ts) with the passenger waiting, the character changed and the pose ranged from approximately 0 to 0.800 seconds over 52 samples.

At `76610caf`, the [occupant renderer](../../../src/render/VehicleOccupants.ts) keeps the existing skeleton when the prop changes. The [shared timer](../../../src/simulation/scriptDriveBy.ts) advances to 0.2667 seconds, holds, then follows the existing task event through the short action and back to the hold. The test lets the entry finish before measuring the hold. Four browser runs kept one character and stayed at 0.2667 for 34–54 samples each. Three sets of vehicle animations were long enough for the interval. The change removes a source of character construction during play. The tests did not measure a frame rate gain.

## Why the car would not make room

As in the [earlier wall replay](escort-wall.md), the [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) excludes escort orders from general jam recovery. The browser adds a separate rule for sustained contact with a pedaling rider.

The first continuous touch run reached the bend with 71.55 health. At 201.416 seconds the bike was alongside the left escort, about 0.4 m ahead of center and 1.57 m across. The automated rider was pedaling and steering left into the car. The driver had started yielding at 201.217 seconds. As the formation target crossed the half-metre threshold, the driver applied power again. At 201.850 seconds the car was moving at about 1.57 m/s. The recovery timer reset even though the bike was still stuck against the side. The rider ran out of health at 203.016 seconds.

At `6fe8e2c0`, [BicycleEscort](../../../src/simulation/BicycleEscort.ts) holds the brake during an established stall when a change in steering alone would restart the car. The existing speed, contact, pedal and one-second release rules still apply. [Controller tests](../../../tests/script-car-missions.test.ts) move the target back and forth across the threshold at 30, 60 and 120 Hz.

The [physics tests](../../../tests/browser/bike-escort.spec.ts) approximate the side contact on level ground, with the rider steering towards the car for two seconds, then straightening. Both vehicles run under physics for five seconds. A stop counts consecutive ticks in contact below 1 m/s at 60 Hz.

| Car position | Longest stop before | Longest stop after | Total contact ticks before → after | Forward travel after |
| --- | ---: | ---: | ---: | ---: |
| Left | 101 ticks | 85 ticks | 123 → 97 | 37.14 m |
| Right | 102 ticks | 85 ticks | 122 → 103 | 37.60 m |

Both riders stayed mounted. Across eight additional trials per side, the longest consecutive stop was 78–85 ticks on the left and 85 ticks on the right. All 16 reached at least 37.13 m forward. The replay omits mission scripts, traffic and the road divider. It measures how long separation takes. The earlier ride cannot establish that every death at this turn comes from the controller.

## When the browser draws more time than the game simulates

At `6a37c54e`, recovery damage, mission objects, ropes, idle time and the opening hints use completed game time. Previously a 100 ms redraw could advance mission objects by 100 ms while the phone ran only three physics steps (50 ms). A character trapped under a car lost 3.30 health across twelve browser callbacks while the tick counter stayed at 249.

* The [clock test](../../../tests/browser/fixed-clock.spec.ts) checks the object interval after long frames and short redraws against the number of completed steps.
* The [recovery test](../../../tests/browser/get-up-under-car.spec.ts) verifies unchanged health at zero time scale, followed by recovery when the car leaves.
* The [idle tests](../../../tests/browser/native-player-idles.spec.ts) check 21 seconds of redraws with the simulation held, plus the normal idle and cancellation on input.

## Riding from New Game


Both rides used Chrome touch emulation at 667 × 375, large buttons, the known route and explicit Skip taps for cinematics. They rode from the alley using the original bicycle. The second run started with the escort change, before the later timing change. The [earlier comparison](population-clock.md) defines the first straight.

| Ride | First straight, median separation | Health lost there | First leg samples with one passenger model | Samples at the hold |
| --- | ---: | ---: | ---: | ---: |
| passenger-clock | 5.33 m | 15.25 | 506 / 506 | 374 |
| passenger-pin | 3.80 m | 15.25 | 523 / 523 | 400 |

The second ride took a different line through the junction. It reached the midpoint scene at 206.500 s with 84.75 health. On the return ride the rider fell against vehicle model 543 at 278.300 s and a lamppost at 315.900 s, remounting both times. At 386.416 s the mission recorded one pass. The house tutorial returned control at 400.766 s with full player opacity. Ryder (INTRO2) started at the contact at 433.316 s with 34.99 health. There were no reported abandoned threads, skipped world commands or subsystem faults. The driver knew the route. A first-time player may have more trouble finding the group, which got as far as 99.2 m from the rider on the return leg by the friendly marker measurement.

**Second cutscene follow-up.** Five traces (coast-final, passenger-pin, title-coast, title-watch and traffic-actual) each caught one sample with player control enabled at INTRO1 offset 2533. In passenger-pin this was at 124.516 s. The next sample at 124.533 s had control off. The script clears INTRO1B, waits for models and recording 201, then disables control. [Cutscene cleanup](../../../src/engine/ScmGameCommands.ts#L1388-L1403) restores control for missions that depend on it. The samples do not establish how many ticks the window lasted or whether input moved the player during the fade. A [delayed recording test](blocking-loads.md) later reproduced invisible movement and verified the fix in the streaming code. The cutscene cleanup rule remains unchanged.

## Verification

The passenger and vehicle runs passed 39 and seven browser checks. The bicycle run passed 30. After the timing change 18 timing, recovery and object checks passed, as did the separate held-idle test. All 30 [menu](../../../tests/browser/new-game.spec.ts), [input](../../../tests/browser/opening-input.spec.ts) and [opening recovery](../../../tests/browser/opening-recovery.spec.ts) checks passed without retries. After the first death or arrest, the house marker returned. Staging only the return trip then triggered INTRO1 with zero passes. The production build succeeded with bundle size warnings. Vitest passed 20,069 tests and skipped 51.

The [entry comparison](entry-page.md) matched all nine menu and load records between the development server and a local production preview at `/web-gta/`. Both started New Game without a second terrain request and loaded slot 4. On refresh the preview revalidated the 9,459,895-byte scene with a 304 response. Development fetched the scene again. No live deployment or physical phone measurements were involved.

Run the ride against a development server on port 5391. The controller tests run independently of the long ride.

```sh
node scripts/research/keyboard-ride.mjs 5391 passenger-pin --touch --full --compact --regroup --health --incidents --pass-traffic --ryder
npx playwright test tests/browser/{bike-escort,bicycle-escort-turn,driveby-foot-source,fixed-clock,get-up-under-car,native-player-idles}.spec.ts --workers=1 --retries=0
```
