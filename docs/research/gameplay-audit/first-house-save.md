# What survives the first house save

[Audit index](README.md) · [First ride](pavement-corners.md) · [Purchases](shop-rechecks.md)

## Calendar and time skips

In a browser run at `83edfce8`, a save made on Sunday, May 31 at 22:37:45 put the player on Monday, June 1. Reloading put the player on Monday, January 2. The saved minute still contained 45 seconds and the mission's earlier `STORE_CLOCK` value disappeared. The weekday, visit count and days-passed stat had survived. Checking just those three missed the failure.

The [safehouse test](../../../tests/browser/safehouse-save-flow.spec.ts) stages the clock with the game paused at the first disc, confirms the save and reloads the page. At `a6e10f95` the slot recorded 04:37, Monday, June 1. Both the live session and the reload showed 12 days passed and three visits, up from 11 and two. The stored script time was May 16 at 08:12. In a separate daytime case, a rejected write left the calendar at February 29. Retrying advanced it to February 30 without changing the weekday or days-passed stat. This unusual date follows the game's 31-day rule for setting the clock.

The [PC save](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GenericGameStorage.cpp#L176-L185) passes 360 minutes. [PassTime](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L275-L298) counts crossed midnights. [SetGameClock](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Clock.cpp#L228-L240) advances the calendar date whenever a weekday is supplied, clears seconds and applies [the month carry](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Clock.cpp#L168-L178). Ordinary running time still uses its separate month table.

The [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) confirms the six-hour call at ARM64 address 0x1003a16ec. The loop at 0x1001ac29c increments stat 134 for each midnight and calls the clock setter at 0x10022f900. The setter increments the date at 0x10022f938, clears seconds at 0x10022f944 and compares the date with 31 at 0x10022fa3c. The mobile save and load functions at 0x1002fc218 and 0x1002fc68c use bytes 0xe8–0xf1 for the current calendar, hour, minute, weekday, stored calendar, stored hour and minute, and stored flag. The [PC save structure](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/SimpleVariablesSaveStructure.cpp#L50-L61) also omits stored seconds. The live stored clock keeps those seconds until a reload.

The [browser clock](../../../src/engine/ScmClock.ts) previews the date before writing the slot. [Saving and other time skips](../../../src/main.ts) now share the simulation clock, script clock and pickup timers. Only a successful write advances the live game. The slot already counted elapsed days, so the shared path skips that increment on save. The loading handoff restores the saved calendar after startup scripts have run. Older saves can still supply their existing time and weekday. Their missing historical date cannot be recovered.

## Stunt and garage history

On `a6e10f95` the browser kept the cash reward and ID of jump 212669 but reset both jump counters, wheelie time and distance, repair spending and respray count to zero. The test feeds a simulated takeoff, landing and collision through the first script jump and a 152-frame rear-wheel run through the wheel tracker. It seeds the two garage counters directly. It uses the real house save menu and reloads the page.

| Stat | Before save | Old reload | Fixed reload |
| --- | ---: | ---: | ---: |
| Jumps found / done | 1 / 1 | 0 / 0 | 1 / 1 |
| Longest wheelie | 5 s | 0 s | 5 s |
| Longest wheelie distance | 38 m | 0 m | 38 m |
| Repair and paint spending | $100 | $0 | $100 |
| Resprays | 1 | 0 | 1 |

[PC stats](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L714-L739) persist both numeric arrays. [Progression](../../../src/simulation/Progression.ts) now keeps the six permanent two-wheel records and both garage counters. The [wheel tracker](../../../src/simulation/nativeWheelStats.ts) still starts with no recent run for the script to consume. Restoring the jump totals from the existing sets also repairs older saves that kept the jump IDs. The same jump after reload paid zero and left the counters unchanged. The old slots have no data to recover lost wheel records or garage spending.

## The next visit to the gym

All eight `GET_CURRENT_DATE` instructions found in the 416,669 decoded instructions belong to the bench, exercise bike, dumbbell and treadmill scripts. Each checks a date when a workout begins and records another when the training total exceeds 200. In gymbike.scm these calls are at byte offsets 1187 and 6167. The tiny aaa.scm entry could not be decoded and is excluded. This search does not link the calendar fault to a skipped story mission.

The [original script save](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1262-L1276) writes the globals and [reloads them](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1115-L1129). The [workout record](../../../src/simulation/gymCheckpoint.ts) retains the five shared fields at byte offsets 21380–21396. Before this change the safehouse reload turned May 31, May 28 and 76.5 training points into two uninitialized dates and zero. The same reload at `fef4c362` restored all five values.

The [bench test](../../../tests/browser/interior-shops.spec.ts) supplies a separate saved workout at the daily limit. The live machine script refused another set with GYM1_1A. Advancing the world clock by a day allowed the weights menu to open. The ordinary bench test also completed two repetitions. The other three machines share the same globals and still need their own input checks.

## Ryder through the next contact

The [assisted mission run](../../../tests/browser/mission-sweep.spec.ts) started at INTRO2 with $350. The driver bought a $50 haircut and a $2 meal, returned home and earned INTRO_2. Across 520 samples the mission report counted no fallback teleports, skipped commands, abandoned commands, terrain warnings or page errors. The save check separately placed the player at the house entrance and the disc.

After saving at 12:29 on January 1, reloading showed 18:29 on January 2. The weekday stayed at 4, days passed stayed at zero and safehouse visits rose from zero to one. Cash was $298. Both purchase keys, the rendered haircut, $52 of spending, one meal, story stage 2 and the pass count survived. The restored contact launched SWEET1. This run used the clock and vehicle fixes before the separate gym change. It stages the start of Ryder and does not measure an uninterrupted player-controlled campaign.

## Verification

Across the changes, 29 distinct Chromium checks passed with one worker and no retries, including the assisted run, a campaign slot on a 667 × 375 touch viewport, older saves, the retry after a failed mission and shop unlocks. The final targeted unit run passed 325 checks across 26 files using the project's own data directory. TypeScript and the production build passed. The build still warns about chunks larger than 500 kB.

```sh
GTA_CONTENT_DIR="$PWD/public/play/world/files" npx vitest run tests/{progression,scm-clock-day-offset,native-cheats,native-game-logic,save-points,shopping-checkpoint,scm-missions,property,food-progression,scm-camera-fade,stunt-jumps,native-wheel-stats,scm-garages,scm-game-state,scm-runtime,clock,scm-shopping,native-train,verdant-save-disc,money-drops}.test.ts tests/*-save.test.ts --maxWorkers=1
npx playwright test tests/browser/{safehouse-save-flow,interior-shops}.spec.ts --workers=1 --retries=0 -g 'Sunday night|rejected checkpoint|first house reload|gym bench|eighth slot|loading after Ryder'
SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
```
