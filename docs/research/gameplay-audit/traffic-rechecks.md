# Opening chase, companion pauses and road traffic

[Steering and traffic checks](bike-traffic.md) cover the BMX turning too sharply at speed, driver orders and the ride through to Ryder.

December 15, 2026 · [Audit](README.md) · [Recorded events](traffic-rechecks.json) · [Earlier replays](slope-checks.md)

The first checkpoint can wait indefinitely if the player rides too far ahead. Returning to the marked companion lets the script release the bike. Steering and spacing now pass the isolated tests. **All five full chase attempts in this round ended with zero health.** Three reached the return leg. The last rider got to x = 2311, about 183 metres short of home.

The [next investigation](chase-rechecks.md) found two further issues with vehicle classification and pavement geometry. It includes the later keyboard and touch passes.

## Why the companion stopped

The local mission file places INTRO1 at byte 455276. Offsets below are relative to that base. The loop at 7230 checks the player and the rider in local 67 against the same destination. The route home uses the rider in local 66. The game tells the player to stay close beyond 60 units on either horizontal axis.

At 20140 the mission checks one companion at a time, rotating through the array when the timer exceeds one second. At 20230 the script compares the distance along **each axis** with 130. An in-range flag at locals 58–60 arms the hold. A companion who leaves the box can have both body and bicycle frozen at 20345 and 20356. The next check inside the box releases them at 20283 and 20294.

That explains two apparently contradictory observations.

* In the earlier `touch-input` trace the player was 133.41 units ahead when the rider stopped. At the destination the player was still outside the box. That trace did not capture the flag, so the cause of that particular stop is inferred.
* Moving straight to the checkpoint as soon as the player boards can miss the transition from inside to outside. The original streaming check alone could not rule out a scripted hold.

The [new replay](../../../scripts/research/keyboard-ride.mjs) records orders, in-range flags, contacts and motion for all three companions. With `--stage-hold`, only the player's vehicle is repositioned, first ahead and then back within 60 units along the road. The last check observed 130 frozen samples with unchanged position at x = 1051.61. The freeze started at 54.383 s, released at 66.699 s and the bike passed x = 1062 by 69.199 s. All three staged runs resumed.

## Core fixes

| Observed failure | Change and check |
|---|---|
| A stationary scripted vehicle could be relocated after eight seconds or get a reverse order while its position was deliberately held. | [Mission driving](../../../src/simulation/ScriptCarMissions.ts) resets jam recovery during holds, collision waits and travel without physical contact on a synthetic road. Script tasks and normal steering continue. [Tests](../../../tests/script-car-missions.test.ts) also verify genuine blockages still recover. An early change paused all steering and broke the [obstacle test](../../../tests/browser/script-car-drive.spec.ts). The narrower fix passed it. |
| Traffic scans used different vehicle lists. A physically active mission bicycle was absent from the scripted scan. The faster of two mission bicycles made contact in 70 of 90 physics frames. | [Shared road geometry](../../../src/simulation/roadTraffic.ts) feeds ambient, patrol and script traffic. [The distance test](../../../tests/browser/bike-distance.spec.ts) checks exclusion while the bike is outside physical simulation and inclusion when it returns. [The following test](../../../tests/browser/bike-following.spec.ts) now records zero contact behind the player and a second companion. The 0.65 s lookahead remains browser tuning. |
| G05. A 12.016 m bus spawned through a post four metres ahead. The fleet reserved five metres and drew a second speed for long cars after loading. | [Model dimensions](../../../src/assets/staticWorldVehicles.ts) are cached without loading textures for a candidate. [Traffic](../../../src/simulation/WorldTraffic.ts) uses [one placement and speed calculation](../../../src/vehicle/nativeRandomCarSpawn.ts). [Fleet clearance](../../../src/simulation/WorldFleet.ts) checks the rotated box again after loading. A [10 m link](../../../tests/browser/traffic-clearance.spec.ts) put the bus at its midpoint and a 4.670 m compact 3.335 m from the node. The same random draw gave cruise values of 15 and 20. Only the bus facing the post was blocked. |
| A landscape instruction covered the rider at 844 × 390. Its top edge was at y = 261 and the lower tyre reached y = 338. At 568 × 320 the same edges were 214 and 256. | [Vehicle prompts](../../../src/style.css) use the lower safe area on short landscape touch screens. The [mounted test](../../../tests/browser/opening-input.spec.ts) checks the bottom of both wheels against the prompt and verifies no control overlaps. Reviewed both screenshots. Long instructions, browser insets on hardware and custom layouts need more testing. |

The [PC creation function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarCtrl.cpp#L470) calls into the executable. The project's existing parameter calculations identify the [mobile executable](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) routine at 0x10018dfa4. The changed browser integration uses those calculations. The highway population mix remains open.

## Touch replays

Each Chrome session used an 844 × 390 emulated touch screen. The [phone driver](../../../scripts/research/touch-ride-input.mjs) staged travel to the house and used the screen controls during the chase. It knew the route. No one changed player health, traffic or mission progress in these five runs. No abandoned script or subsystem fault appeared. Random traffic and input timing differed, so these results do not establish a change in completion rate.

| Replay | Midpoint health | Last location | Health decreases | Sampled escort contacts |
|---|---:|---|---:|---:|
| convoy, before changes | 24.83 | Return, x = 2294 | 17 | 1 |
| convoy2, before changes | Unreached | Outbound, x = 1511 | 20 | 1 |
| roadscan, shared traffic views | 3.97 | Return, x = 2207 | 19 | 0 |
| bounds, changed spacing and spawn checks, driver pacing enabled | Unreached | Outbound, x = 1326 | 20 | 0 |
| road-final, revised recovery and placement | 44.10 | Return, x = 2311 | 18 | 0 |

The [earlier completed ride](slope-checks.md) was on a different revision. The last three replays lost all health without sampled contact with the escort. Sampling may miss short contacts. No damage or mission thresholds were changed. Recheck the final approach and touch input gaps under controlled traffic before treating the chase as reliable.

## Verification

Across the focused suites 62 distinct browser tests passed, including the recheck of steering during a hold. The full unit run passed 19,769 tests with 51 skipped. Type checking, the production build and the audit evidence checks passed. The build still warns about chunks over 500 kB. Chrome touch emulation does not measure physical phone performance. The [baseline browser inventory](browser.md) has separate results for the wider suite.

With the local game served on port 5331, use distinct labels to retain the traces.

```sh
node scripts/research/keyboard-ride.mjs 5331 pause-check --touch --stage-hold
node scripts/research/keyboard-ride.mjs 5331 full-check --touch --health
```
