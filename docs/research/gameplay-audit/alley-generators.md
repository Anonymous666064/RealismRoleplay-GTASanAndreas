# The parked car that kept returning · December 16

## Nine seconds in the opening alley

The [previous profile](bicycle-roll.md#work-before-the-first-frame-of-a-new-car) counted 67 forced scene updates. Removing that work still left an unexpectedly high number of vehicle installations. A second probe recorded the call sites for scene validation, adding cars to the fleet and disposal. It ran in Chrome with touch emulation at 667 × 375, after New Game and skipping the prologue.

At (2239.37, −1261.94) the player was **159.94 m** from a parked model 549 at (2134.79, −1140.93). The parked car was out of view. The [original generator](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarGenerator.cpp#L62-L99) allows cars in the 140–160 m approach band when stationary. The browser retired them beyond 140 m. Every fourth frame it removed and rebuilt the same car, including physics, materials and the fade from invisible.

| Nine-second stationary sample | Frames | Parked car installations | Parked car disposals | Other new cars |
| --- | ---: | ---: | ---: | ---: |
| Original lifetime | 271 | 68 | 68 | 1 |
| After the range correction | 270 | 0 | 0 | 2 |
| After sharing generator state | 270 | 0 | 0 | 0 |

At `9830d0b8` publication and retirement use the same horizontal and vertical bounds. The browser keeps a 5 m allowance for movement during asset loading. Entry into the generation band is unchanged. The [replay](../../../tests/browser/generator-lifetime.spec.ts) holds the same spot through 12 checks after the opening window closes. Before the change all 12 replaced the car. Now it survives the approach and a retreat to the edge, stays while visible and retires when far away off screen. Coming back produces a new car. The original script adapter never decremented a finite count. A temporary test callback counted creations, and was removed with the unused callback in the generator interface.

The [profiler](../../../scripts/research/ride-profile.mjs) now reports parked spawns and repeated generator IDs with `--fleet`. The last replay recorded zero parked spawns in the alley and one on the road, with zero repeated IDs in either sample. The counters include every generated vehicle type and remember IDs seen in the warmup. Reuse after travelling away and back can be legitimate. The useful signal here is repeated creation while stationary. Frame rate held near 30 fps and the time spent rendering varied in both directions. This is evidence of reduced allocation, with no measured gain in device frame rate.

## When a mission clears a driveway

At `a9a58c33` the [fleet](../../../src/simulation/WorldFleet.ts) tracks one pending record per load and one live record per parked vehicle. Previously the aircraft remained in the pending list as well as the active list. It used two parking slots and kept the fleet busy. The other vehicle types had separate rules for active records, pickup and cancellation. The [original process](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarGenerator.cpp#L352-L383) releases the generator when the player takes the vehicle and makes it wait.

The test clears a pending BMX with a radius, clears a second with a box in reversed corner order and switches off a third. The radius and box replays each recorded a late arrival before their respective fixes. All three now leave the area clear. A visible boat at 200 m also survives the final loading check, which previously discarded it despite the 240 m visible range. A boat, an aircraft and a bicycle leave room for two cars under the daytime limit of five. Taking the bicycle after the near-spawn window releases one more slot. A separate run of the revised clearance path checked garage protection and the impound.

## Subtitles and chase instructions

The [PC text commands](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/TextCommands.cpp#L45-L60) inspect the raw text before displaying a line. The browser exposed the setting to scripts but never provided the lookup the command needed. The [phone test](../../../tests/browser/touch-subtitles.spec.ts) runs the actual INTRO1 reminder at byte 474211 and dialogue at 476328. With subtitles off the spoken line still replaced the reminder and appeared in Briefs. At `7324c640` the player keeps the reminder and the spoken line stays out of history. With subtitles on the same pair still shows both in order.

A missing audio file uses a duration estimate from the line. The [timing tests](../../../tests/scm-messages.test.ts) cover queued and instant lines on both sides of PLAY. When the line was hidden, the fallback used the objective's 900 ms in the fixture. It now uses the spoken line's 2,400 ms. The cue expires before a second sample on the next frame.

## Phone runs

* A staged gap on the first leg showed the Sweet warning. The script stopped the distant companion, held him for ten seconds and released him when the player returned. INTRO1 checks one companion at a time at byte 475416. The 130 m check uses separate horizontal axes. A gap can exceed 130 m before the next check. I kept the mission's timing.
* A touch run with subtitles on staged the trip to the house, rode both chase legs and started INTRO2 at 309.83 s. The Ryder reminder appeared when the rider crossed the 60 m limit.
* A fresh touch run with subtitles off rode from the alley, deliberately skipped scenes, passed the house tutorial and reached INTRO2 at 418.90 s. The chase trace recorded 2,365 samples with the setting off. Its only briefs were INTRO2J and INTRO2K. The maximum return marker gap was 65.3 m. Eleven damage events during the first pursuit from 170.10 to 179.63 s reduced health to 44.10. The rider stayed mounted and finished with one pass. The trace showed no skipped commands, faults or abandoned threads. This run tested the dialogue change before the vehicle refactor. The damage events need separate investigation.

To repeat with a development server on 5391, run the following from the project root.

```sh
node scripts/research/ride-profile.mjs 5391 park-current --count --fleet
node scripts/research/keyboard-ride.mjs 5391 close-final --touch --compact --subtitles-off --stage-hold
node scripts/research/keyboard-ride.mjs 5391 silent-ride --touch --compact --subtitles-off --full --health --incidents --ryder --crossings --regroup
```

The production build and type check passed, with the existing bundle size warning. Vitest reported 20,093 passes and 51 skips. Focused browser runs covered dialogue and recovery (10 passes and one opt-in skip), fleet and population (33 passes) and the last changes to clearing vehicles (16 passes). The sets overlap. Development and the local production preview matched on all nine [menu and loading checks](entry-page.md), including restoring slot 4. The live site was unchanged.
