# G01 · Resuming at Angel Pine

[Audit index](README.md) · [Recorded states](angel-pine.json) · [Previous Los Santos checks](territory-checkpoints.md)

## Opening checks

The [BMX replay](../../../tests/browser/intro-handoff.spec.ts) failed the first rendezvous, verified that no pass was awarded, and staged the retry. After saving at the first house and reloading, the attempt count still included both attempts, INTRO_1 was the last pass, the tutorial remained at step 2 and Ryder started through the original contact. Deliberately skipping PROLOG1 or PROLOG3 reached the tutorial. Separate input checks covered dragging, short Space taps, reconnecting a controller and tapping outside Skip.

Two [assisted Ryder runs](../../../tests/browser/mission-sweep.spec.ts) returned control at Grove Street after paying $50 for the haircut and $2 for food. Both went from $350 to $298, one pass to two and 3 respect to 6. The cars stopped near (2228, −1669) at samples 420 and 440 on the return route. Both were moving east at over 18 m/s by sample 480. There was no forced player relocation during either drive. The [junction test](hood-rechecks.md) isolated a traffic light on the outbound route. These samples alone cannot establish the cause of the return delay.

One run saved at the house and reloaded. The last pass, attempts, shop ledger, equipped clothing keys, cash, respect and contact survived. The other run entered Tagging Up Turf directly. After 572 samples the mission returned control with no wanted level, $498, 9 respect and 3 total passes. The saved tags, pickup, last mission, attempt count and shop data survived reload. The original Sweet contact started Cleaning the Hood at offset 62297. The game reported no skipped instructions, abandoned scripts, terrain warnings or page errors in either assisted route.

The [production check](../../../scripts/verify-pages.mjs) also tested the two branch labels alongside a legacy slot, then saved to slot eight without changing the source slot.

## Two failures at one disc

On two runs the player stood on the unlocked Angel Pine disc for 15 seconds without a save menu. The script had created pickup 581, the player was grounded and free to move, and the script kept checking the discs. The [collection handler](../../../src/main.ts#L2332-L2348) returned before notifying PSAVE1 because it knew only the 13 startup locations.

The [save point reader](../../../src/assets/scmSavePoints.ts) now resolves all 18 rows from INITIAL's seven arrays. The [world loader](../../../src/assets/staticWorldSource.ts) supplies those locations to the handler. Pickup creation and availability still belong to the game script. With just this fix the menu worked, but the first reload fell from 27 passes and 33 attempts to zero, lost the next mission and returned to 13 discs.

The [checkpoint reader and loader](../../../src/simulation/introCheckpoint.ts) now track The Green Sabre and Badlands separately from Sweet's finished mission chain. They read the permanent changes from the installed script and rebuild the open contacts. They leave the original pass awards, pickup creation and pending calls to the game. The [territory loader](../../../src/simulation/territoryCheckpoint.ts) keeps district strengths, disables territory battles and retires Grove Street income even if the player saved before the income script's next 20-second update. A separate business pickup survives.

## Tests on touch screens

The [844 × 390 replay](../../../tests/browser/angel-pine-checkpoint.spec.ts) stages the prerequisites, runs the installed pass instructions, places the player on the disc, taps Save and reloads the page. It moves the player to each restored contact and checks the mission script that actually starts. All addresses below are byte offsets in the installed main.scm or its global space.

| Step | Result |
| --- | --- |
| The Green Sabre, 1188215–1188222 and 1188574–1190493 | After reload, 27 passes, 33 attempts, 27 progress, 14 discs, one BCRASH contact and no old finale or TCASH thread. Badlands started once. |
| Badlands, 1204380–1204449 | After reload, 28 passes and no premature Catalina marker. The phone rang after about 16 seconds of game time. |
| Tap Action and wait for the call to finish | One Catalina marker at 681.595, −478.791. A second save and reload kept that contact. CATALIN started once with the total still at 28. |
| Retry before passing Badlands | [The original branch at 1194866–1194906](../../../tests/story-territory.test.ts) offered a drive skip only when global 8832 was already set. Neither case advanced the mission. |

The [667 × 375 tests](../../../tests/browser/story-save-discs.spec.ts) start each later disc in a separate location-only profile with 13 active discs. Each test runs its own CREATE_PICKUP and count update. The disc was absent beforehand and saved the exact expected position and heading afterward. The player saw the story limitation before tapping Save. These isolated unlocks do not test a continuous campaign.

| Disc number | Unlock offset | Respawn X, Y, Z |
| --- | ---: | --- |
| 14 | 1188701 | −2039.78, −2529.10, 29.63 |
| 15 | 1318539 | 877.04, −30.16, 62.19 |
| 16 | 1347507 | −2021.04, 156.07, 27.65 |
| 17 | 184474 | −700.37, 966.09, 11.36 |
| 18 | 184981 | 2027.04, 996.06, 9.92 |

## Which mission did the player finish?

Two routes finishing with identical branch counters previously displayed Running Dog in both slots. [The regression test](../../../tests/progression.test.ts) executes the actual pass commands at 592400 and 895444, then records another attempt. The slots now show Drive-By and Running Dog respectively. Both reload with 11 attempts and 9 passes. The [slot list](../../../src/simulation/Progression.ts) uses the latest recognized mission key. Legacy saves without that key keep their previous labels. Unsupported story data now leaves a location-only warning on load.

The [PC stats save and load](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L713-L738) persist the stats tables, last mission name and attempts by mission. The [mobile arm64 executable](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) reads and copies an eight-byte pass label at 0x1001d6834–0x1001d6864 before incrementing stat 147. The web checkpoint keeps the aggregate attempt count. The [PC per-mission table](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L759-L775) uses −1 for completed entries. The port has no verified mapping from script mission numbers to this separate table.

## Limits

Campaign resume is verified through the first Catalina contact. Later story states can still save location and supported stats only. Older slots that lost the story cannot reconstruct it. A ringing call restarts its wait on reload. No test restored a conversation mid-sentence. These runs used Chromium touch emulation and staged mission completions. Full playthroughs and physical phones still need testing.

## Verification on December 15

Vitest reported 20,012 passed and 51 skipped. The 33 safehouse tests and 21 other save and startup cases all passed. Five input and BMX cases, both intentional prologue skip paths, the separate first-house save run and both assisted sweeps passed. TypeScript and the production browser checks passed. Build warnings remain for large chunks and modules imported both statically and dynamically.

## Reproduction

Run in the project checkout with the installed game files. The two mission sweeps use assisted driving and interaction. The opening test deliberately fails the first attempt and stages the rendezvous on the retry.

```sh
npx vitest run tests/{progression,save-points,story-territory}.test.ts
npx playwright test tests/browser/{angel-pine-checkpoint,story-save-discs,safehouse-save-flow,los-santos-contacts}.spec.ts --workers=1 --retries=0
SWEEP_STAGED_INTRO1=1 SWEEP_SAVE_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts --grep PROLOG1 --workers=1 --retries=0
SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
npm run test:production
```
