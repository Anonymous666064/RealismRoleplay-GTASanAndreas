# Opening ride, mission switches and the game clock

December 15, 2026 · [Audit index](README.md) · [Recorded samples](mobile-clock-rechecks.json) · [Earlier chase work](chase-rechecks.md)

## Can the opening be played through?

Twice, touch input took the player from the starting alley to the original bicycle, through the Johnson house marker, both legs of the chase, the house interior and back outside to Ryder. Both runs ended with INTRO2 running, one credited pass and story stage 1. No skipped world commands, abandoned threads or subsystem faults were recorded on either chase or walk. The driver deliberately tapped Skip during scenes. The script still had to start and finish each gameplay stage.

Each row starts in a fresh Chrome profile with mobile emulation at 844 × 390. These are separate trials, with different traffic. All times are sampled game milliseconds since launch. No player placements, forced mission starts, health edits or synthetic mission completions were used on these routes.

| Trial | First INTRO1 | Control after pass | Health at pass | What happened next |
|---|---:|---:|---:|---|
| alley1 | 133116 | 387966 | 49.71 | Stopped at the pass |
| alley2 | 116966 | 366416 | 39.54 | Entered and left the house. The driver walked into a fence on the way to Ryder. |
| alley3 | 204683 | 457100 | 94.92 | Went around the fence and started INTRO2 at 505050 |
| alley4 | — | — | — | Police station tutorial interrupted the walk to the first marker |
| alley5 | 112400 | 354250 | 84.75 | Went inside at stage 1, returned to the street and started INTRO2 at 401116 |
| alley6 | 111416 | — | — | Stopped at INTRO1 to check the updated controls and weight instruction. Health was 100 and wanted level was zero. |

Trials 1–3 preceded the clock change. Trials 4–5 used it. Trial 6 also used the new BMX input and ambient task changes. The doorway fade was checked separately. These samples do not establish a completion rate or prove that every report of a skipped mission has been resolved.

**Traffic and steering.** On the first street in alley3 the driver held Gas against one vehicle for nearly 64 seconds and later against another for about 25. Aiming directly at the far junction let the rider drift across the centre line. The [test driver](../../../tests/browser/introTutorial.ts) now aims 18 metres ahead along the street and enters the southbound lane earlier. During alley5, the one continuous sampled vehicle contact lasted 367 ms and the rider stayed above 7.9 m/s. Vehicle contact rows in the JSON give model, first and last sample in ms, and minimum speed in m/s. The driver change gives a more useful playtest. Head-on recovery by a player remains a separate question.

**Arrest.** In alley4 health fell from 100 to 51.49 and then 11.23 before the station sequence. The reason for the arrest was not captured. The replay now starts logging wanted level and damage in the alley. [A new staged arrest and full return](opening-recovery.md) reached the contact using touch controls.

## What changed in the engine

- **Game time.** A touch test advanced six physics steps on a slow frame. It also reported 1199 ms at tick 72. [FixedClock](../../../src/core/FixedClock.ts) now derives elapsed milliseconds and the 30 Hz frame number from the integer 60 Hz tick. The host dropped its separate weather and stat accumulators. Gameplay updates, HUD bars, radar and wanted stars share the frame count. All touch sessions now clamp incoming time to 60 ms. A remainder can bring a frame to four steps. Desktop retains 100 ms. The [browser test](../../../tests/browser/fixed-clock.spec.ts) includes a deliberate foreground stall. [Unit tests](../../../tests/clock.test.ts) cover holds and irregular input over more than 9,000 ticks. Graphics settings still have separate automation branches.
- **BMX controls.** The prompt pointed to a hidden stick with arrow steering. With stick steering, pushing forward could apply gas while the rider controller always got zero forward lean. [The control binding](../../../src/input/Input.ts) separates pedal input from weight shift. W/S and Gas/Brake operate the pedals. Up/Down and the vertical stick shift weight. With arrow steering, slide vertically in the left thumb area above the arrows. [Touch handling](../../../src/input/TouchControls.ts) keeps that gesture independent of steering and releases it on cancellation. [WorldBike](../../../src/simulation/WorldBike.ts) now feeds filtered input into the bicycle rider pose and pedalling decision. The mobile [reference](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) at arm64 0x1004563f0–0x100456420 applies the same gain to forward lean and steering. [Two opening tests](../../../tests/browser/opening-input.spec.ts) use Chrome touch events in both layouts. The [balance recheck](bicycle-balance.md) covers physical weight transfer, wheelies, stoppies and recovery. Motorbike forward lean is still separate.
- **House exit.** A wall stopped the follow camera about 0.935 m away, leaving the player's torso over the centre of the view. [The renderer](../../../src/render/Renderer.ts) now fades the character between the existing 0.75 m body clearance and 1.5 m close zoom. The fade uses horizontal separation from the rendered character. This is a presentation choice. Two walks starting from a staged stage-1 save measured opacity 1 before and 0.216 after the change at the exit, then 1 on the street in both. Both reached Ryder. [The regression](../../../tests/browser/on-foot-camera.spec.ts) also checks the fully obstructed case and recovery.

## Script switches that had no effect

**O09, partial.** INTRO1 disables ambient crime at 456580 and restores it at 473769. Cleaning the Hood uses the same switch. [WorldPedestrians](../../../src/simulation/WorldPedestrians.ts) now stops existing NPC criminal tasks through normal cleanup and defers new assignments while disabled. The [opcode test](../../../tests/browser/cop-wander-scan.spec.ts) reproduced a surviving task before the fix. The test uses temporary actors and checks that the player's wanted level stays unchanged. The [PC task sketch](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexKillCriminal.cpp#L342-L359) is commented out upstream. This implementation is an interpretation of that sketch. Other ambient events and the separate vehicle collision-loading instruction remain open.

**O11.** Ryder selects health at byte 484354 and clears the selection at 484413. The [PC item IDs](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Enums/eHud.h#L15-L21) and [bar drawing](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Hud.cpp#L1602-L1650) informed the change. Previously the field changed but every sampled bar remained visible. [The touch test](../../../tests/browser/script-hud-flash.spec.ts) now exercises health, armour, breath, radar and clearing the cue. The script and low-health warning share the game clock. Bar values and the map touch area survive a blink.

**O12.** The player could still be forced out of a car after applying the protection used between bytes 488996 and 492723. [CarEntry](../../../src/simulation/CarEntry.ts) checks the live player flag, following the [PC entry task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexEnterCar.cpp#L436-L440). [The regression](../../../tests/browser/native-dragged-out.spec.ts) calls the forced-exit test hook before and after clearing the flag. No ordinary gameplay caller of this hook was established.

## Ryder purchases and reload

The [assisted mission sweep](../../../tests/browser/mission-sweep.spec.ts) started from prepared stage 1. It used a navigation bot, bought a $50 haircut and a $2 meal, and returned to the neighbourhood. It recorded zero position corrections during Ryder, zero skipped commands, zero abandoned scripts and zero page errors. The bot reads internal destinations. A manual journey using only the visible radar remains unverified.

After the clock change the health bar appeared in 188 samples and disappeared in 176. All 364 matched the frame phase. The cue cleared, cash fell from $350 to $298, respect rose from 3 to 6, and stage and pass count both advanced from 1 to 2. The sweep also checked the checkpoint after reload and started SWEET1.

## Verification

64 distinct Playwright cases passed across seven overlapping runs with retries disabled, including the assisted sweep. These runs span successive changes. The last camera group passed all 14 tests. TypeScript, script syntax checks and a Vite production build passed. Vitest reported 19,779 passed and 51 skipped. Build warnings include large chunks, mixed static and dynamic imports, and plugin timings. Physical devices and the full browser suite were not tested in this round.

For an end-to-end touch run, serve the game on port 5331, then run the first command. Choose a fresh label in place of phone-check for subsequent runs. The second command runs the assisted campaign check separately.

```sh
node scripts/research/keyboard-ride.mjs 5331 phone-check --touch --full --health --ryder
SWEEP_ACTIONS=1 SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 \
  node node_modules/.bin/playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
```
