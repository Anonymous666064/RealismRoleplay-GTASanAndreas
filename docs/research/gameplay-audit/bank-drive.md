# When the first bicycle stops at the skatepark

## Two ways to lose pedal power

The north bank in the [return ride](crossing-traffic.md) exposed two different failures in the wheel queries. The [impact correction](bicycle-roll.md#separating-a-new-impact-from-the-existing-turn) had already reduced the turn on landing.

* **Across the slope** the front and rear probes reported ground. On one approach the additional pedal force was refused for 123 physics steps while the rear sphere was within 2 mm of the mesh. The 27 cm BMX wheel holds its axle a radius away from the bank along the surface normal. Along the bike's suspension axis, the two probes needed about 58–61 cm to reach this surface. Both ended at 57 cm.
* **At the rim** the centre probe missed while the leading rear suspension line hit. The frame rested on top. The centre probe alone prevented the engine from even trying the pedal check. With steady Gas, the bike started at x = 1918.79 and ended at x = 1918.77 after four seconds. It never reached the pavement.

The [wheel geometry](../../../src/vehicle/nativeBikeWheels.ts) comes from the mobile suspension layout. The [pedal calculation](../BMX_PLAYER_PEDALS.md) uses either of the rear lines. The browser also has solid spherical wheels. That difference matters when the rider crosses a slope.

## Contact and motion

At `782085d0`, [WorldBike](../../../src/simulation/WorldBike.ts) checks the two suspension lines of a bicycle wheel when the centre probe misses. It uses the hit point for moving surfaces and keeps the surface material, drive and hop checks consistent. The pedal check reuses a confirmed contact. A centre probe alone can still detect ground in the small gap below a tyre, so it does not by itself enable the additional force.

When the lines miss on a bank, the controller can verify contact along the ground normal. If the centre probe also missed, the wheel's previous collision supplies only the direction to test. The current axle must be within one tyre radius plus 2 mm of the surface. The upward component of the bank normal must exceed 0.35. These tolerances are browser choices. The bicycle still uses solid wheels. A full comparison against mobile spring motion remains open.

The first implementation raised the peak number of collider pair queries per BMX step from 16 to 22. The final version invalidates the existing pair list immediately after integration, ahead of wheel animation. Damage and controls share that list. The [kerb and sleep checks](../../../tests/browser/bike-kerb.spec.ts) verify one read per collider when active and no wheel probes or pair reads during 60 sleeping steps.

## Reproduction

The [cross-slope test](../../../tests/browser/bicycle-bank-drive.spec.ts) reads forward velocity after one 60 Hz control step from rest. The road rises across the bike, so movement along the bike is level. On the first bank the axle is 12.5 cm above the height at which the tread would touch a level road. The second bank has an upward normal component of 0.58. The centre probe misses there.

| Bike | Flat, m/s | First bank before | First bank after | Steeper bank after |
| --- | ---: | ---: | ---: | ---: |
| BMX 481 | 0.308 | 0.096 | 0.308 | 0.308 |
| 509 | 0.308 | 0.096 | 0.308 | 0.308 |
| Mountain bike 510 | 0.379 | 0.167 | 0.379 | 0.379 |

On the first bank a 1 cm gap retained the smaller transmission increment alone. On the steeper bank moving the wheel 1 cm away after establishing contact resulted in zero drive. The airborne and wall controls also measured zero on all three bikes.

Two [city tests](../../../tests/browser/bike-bowl.spec.ts) place a mounted BMX at recorded resting positions, then run the ordinary controller and collision solver. The first clears x = 1921 with Gas alone after about 1.2 seconds. At the second position the rider reverses for 80 steps to get off the lip, then accelerates. The bike descends to about 9.95 m before crossing the rim after about 4.3 seconds total. Both checks require the rider to remain mounted and land above 12.8 m.

## Touch approaches

From a development server with the profiling hooks enabled, run the [probe](../../../scripts/research/bowl-hops.mjs) once with hop input and once with Gas alone. The latter writes separate `pedal-*` directories. In the recorded frames `drive` is omitted when the extra pedal check did not run.

```sh
PLAYWRIGHT_TEST=5391 npm run dev -- --port 5391 --strictPort
# Run these in a second terminal.
node scripts/research/bowl-hops.mjs 5391 4
node scripts/research/bowl-hops.mjs 5391 --pedal 4
```

A diagnostic version also logged contact distances on the actual skatepark mesh. Each set used 667 × 375 touch controls, maximum button size and four different charge positions. The second set ran after the contact changes and before sharing the pair list.

| Input | Before | After |
| --- | ---: | ---: |
| Attempted hop | 2 of 4 | 4 of 4 |
| Hold Gas | 4 of 4 | 3 of 4 |

All eight riders remained mounted in the second set. One requested hop applied no impulse and still cleared the edge. In the failed Gas run, the rider turned back into the bowl and finished near x = 1898.59 at 10.02 m. Input timing and contact order vary. The small samples establish that a failed approach is still possible. They do not establish a change in the overall success rate.

## Opening ride

Use a fresh browser profile and the same development server as above. The [ride script](../../../scripts/research/keyboard-ride.mjs) starts New Game, taps Skip for cinematics, rides from the alley and follows the moving riders with touch controls. It can brake for traffic and wait for a companion. It does not place the player at a checkpoint.

```sh
node scripts/research/keyboard-ride.mjs 5391 lip-replay --touch --full --compact --health --incidents --ryder --crossings --regroup
```

An initial run before sharing the collision list reached home with 11.1 health. The last five reductions came at 306.53–307.87 seconds. The health log records the head of the script list, which does not establish the cause. The browser stopped responding during the closing dialogue at 344.9 seconds. This attempt gave no evidence of a mission pass.

Both this attempt and the replay at `782085d0` crossed the north approach to the first bowl. In the region 1890 < x < 1922 and −1430 < y < −1360 the lowest sampled height on each ride was 13.02 m. Neither ride reproduced the two resting poses there. The route descends past the second bowl onto a lower street. The two recovery tests above use staged poses to cover the stalls directly.

The first retry ended when the test session was interrupted during the closing scene at 322.85 seconds, with 12.6 health. A separate fresh run (`lip-handoff`) then reached the following states on the committed physics changes.

| Event | Game time | Result |
| --- | ---: | --- |
| Outbound riding with control | 148.98–208.93 s | Median speed 16.20 m/s |
| Return riding with control | 216.78–312.03 s | Median speed 14.14 m/s |
| Closing dialogue and tutorial complete | 372.18 s | One pass, stage 1, control back, 13.67 health |
| After visiting the house and walking to Ryder | 418.93 s | INTRO2 active, one pass, stage 1 |

The 2,374 chase observations reported no subsystem faults, abandoned threads or skipped commands. The final handoff also reported none. The low health on arrival is still a concern. The run exercised the inputs and mission triggers with advance knowledge of the route, so it cannot establish how often new players will finish.

Of 89 bicycle checks in Chrome, 88 passed together. During a terrain timeout the diagonal kerb case stopped responding. It passed in a fresh browser and climbed 17.7 cm with the rider still mounted. WebKit passed all five bank and bowl cases in one run. Both engines cleared the two recorded rim positions at steps 74 and 260.

## Health on the final approach

The [14 health losses](ride-health.tsv) in the completed touch run above account for the full change from 100 to 13.672. The last nine occurred between 298.600 and 301.600 seconds, costing 59.4 health. The car following the bike was 2.82–4.33 m away at those nine observations. Each observation showed a mounted player and no contact with the car. The samples came up to 133 ms after a loss, so they cannot rule out contact between samples.

| Recording | Losses with INTRO1 first | Losses with DEALER first | Final health | Progress |
| --- | ---: | ---: | ---: | --- |
| lip-handoff | 4 | 10 | 13.672 | Reached Ryder |
| [city-clock](population-clock.md) | 18 | 0 | 8.524 | Reached Ryder |
| [pulse-full](arrival.md) | 18 | 0 | 8.524 | Stopped at the midpoint before the arrival fix |

[StartNewScript](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1034-L1044) [inserts the new thread first](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/RunningScript.cpp#L181-L187). The [PC health calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PedDamageResponseCalculator.cpp#L118-L120) and the [mobile calculation at 0x10028a1b8](../../../tests/intro1-player-damage.test.ts) check that first thread. Its name alone says nothing about the cause of the loss.

The observed losses were 5.082 with INTRO1 first and 6.6 with DEALER first. Applying 5.082 to all 14 events would leave 28.852 health. This arithmetic holds event count fixed. These runs used different builds and do not isolate one gameplay change. The low health with INTRO1 first throughout the losses in city-clock shows that the script order alone cannot explain the difficulty. The [street reference fix](browser.md#b09--street-character-lifetime) changes cleanup after a character disappears. It leaves the health calculation intact.

To summarize another recording made with `--health`, pass its trace to the [offline reader](../../../scripts/research/ride-health.mjs). The event time comes from the health callback. The bike and escort fields come from the following sample.

```sh
node scripts/research/ride-health.mjs artifacts/gameplay-audit/touch-lip-replay/trace.jsonl
```
