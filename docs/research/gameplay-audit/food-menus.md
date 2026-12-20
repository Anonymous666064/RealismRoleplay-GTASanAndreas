# Ryder, meals and shop controls

December 15, 2026 · [Gameplay audit](README.md) · [Measurements](food-menus.json) · [Earlier counter issue](counter-rechecks.md) · [Earlier mobile controls](compact-controls.md)

## The street under the player on the way out of the pizza shop

A pass could hide a bad landing. An assisted Ryder replay logged an obstruction at sample 353, immediately before the driver went back to the car at sample 354. The script changes the visible area at byte 11072, sets player coordinates at 11083, switches the character to the street at 11120 and requests directional streaming at 11633.

In an isolated run I bought food, left the menu, issued the placement commands and sampled the first observed grounded pose against a ray cast onto the fixed pavement. I repeated the measurement 1.8 game seconds later. The controller normally keeps about 25 mm between the feet and the ground.

| Engine state | Initial feet relative to pavement | Later feet relative to pavement | Horizontal movement after arrival |
| --- | ---: | ---: | ---: |
| Original transition | −188 mm | +25 mm | 0.34 m |
| Hold during the area change | −160 mm | +25 mm | 0.34 m |
| Hold and refresh collision queries, three trials | +25 mm | +25 mm | 0.00 m |

The [area change](../../../src/main.ts#L7646-L7656) now holds the next physics step in both directions. The script can move the player after the frame's scene check. Without the hold the controller may use up the placement correction in the old area. [Scripted transfers](../../../src/main.ts#L7966-L7973) now also register the installed colliders in Rapier's spatial index before resuming physics. Doors and the outdoor terrain loader already did this. The [regression test](../../../tests/browser/interior-shops.spec.ts) checks height, movement, support warnings and the saved health capacity.

Directly placing a test player at the exterior door also caused a separate warning before entry. Four return trips from inside the restaurant reached solid ground, but the first approach with the direct placement helper produced a warning at x 2105.32. Four more trips via the script command produced no such warning. The shop test now uses that command at the entrance. The earlier full-mission warning had no coordinate capture, so its exact origin remains uncertain.

## What the first meal does

The [Ryder replay](../../../tests/browser/mission-sweep.spec.ts) starts at INTRO2 with $350 and the preceding story milestones supplied. It uses an automated driver, skips scenes, and stages the house and save marker after the return trip. It checks the next contact after reload. The purchase observer reads both sides of BUY_ITEM without setting health.

The first two passes reached the counter with 83.58 and 83.74 health. Both paid $50 for the haircut and $2 for the meal, restored 16 health points, added 2 fat points and recorded 16 health points toward the next upgrade. Cash ended at $298. Both runs restored control, advanced the story to stage 2 and launched SWEET1 after the checkpoint. One of these runs produced the terrain warning above.

After the terrain fix, a third replay went from 83.57 to 99.57 health at the counter. It ended with $298, two passes and control restored on the street. The save retained the purchases and the Sweet contact launched SWEET1 after reload. The replay logged no terrain warnings, skipped script commands, abandoned tasks or page errors. The driver used no teleports on the drive. One clean mission replay cannot rule out an intermittent fault.

### Shop 01 and Shop 02 are fixed

[Food stat handling](../../../src/engine/ScmGameState.ts#L132-L169) now uses the [mobile reference](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) where it differs from the [PC reconstruction](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L569-L581). The mobile code stores the partial hunger reduction and takes the whole-number health gap before healing. At 60.75 health a 40-point meal gives 39 health, ending at 99.75. Excess calories become fat at half value. A healthy meal skips that conversion.

| Starting with 50 health, 200 fat and 47 hours without food | Health after | Hours after | Hours five steps later | Fat five steps later |
| --- | ---: | ---: | ---: | ---: |
| No purchase | 50 | 47 | 52 | 125 |
| $2 meal before fix | 70 | 47 | 52 | 125 |
| $2 meal after fix | 70 | 36 | 41 | 200 |
| $5 meal after fix | 90 | 27 | 32 | 200 |
| $10 large meal after fix | 100 | 0 | 5 | 210 |

With health reset to 50 before each isolated purchase, 25 regular or healthy 40-point meals earned 1,000 points of healing credit. The 26th raised stat 24 from 569 to 589, increasing capacity from 100 to 103. A separate visit staged exactly 1,000 points through stat calls, bought a $2 pizza through the normal menu, then checked 103 on the HUD after reload. The [PC counter](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L695-L703) also requires strictly more than the configured threshold. Earned capacity persists. Partial credit is session state, consistent with the [save fields](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L714-L745).

A $1 drink at 50 health ended at 85 and gave 5 credit. The vending script applies 5 calories at byte 1257 and a separate direct 30-point health change at 1264–1279. At full health the same drink gave no credit and 2.5 fat. Counting every direct change as a meal would overcount this and other scripted healing.

The [hunger test](../../../tests/browser/hunger-clock.spec.ts) started the warning at hour 49 and advanced two clock hours with either a script menu open or a remote car under control. Previously both cases lost 50 fat while blocked. The clock now waits at 49 and counts one change on return, matching the [player update](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlayerInfo.cpp#L400-L474).

## Running into a shop could accept the first row

The menu only saw input while visible. When a player held sprint before a script opened a menu, it saw the held button as a new confirm press. The [browser test](../../../tests/browser/script-menus.spec.ts) read selection 0 immediately. It now reads −99 (no selection) until the player releases and presses again, then reads 0.

[Menu input](../../../src/engine/ScmMenus.ts) retains a single previous controller sample across frames, including when menus are hidden, covered or disabled. This also replaces the separate stick history. Compare the reference [pad state](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.h#L41) and [menu handling](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/MenuSystem.cpp#L145-L155). This reproduces an unintended choice. It does not establish that a whole mission was skipped.

## The paint shop had 64 black cells and ignored taps

Three things went wrong. The grid had no palette, touch depended on the disabled rows of a 12-row text menu and the command treated the two paint slots as 0 and 1. CARMOD1 creates grids at bytes 15326–15574. It reads the highlighted cell at 11309 and uses slots 1 and 2 for previews at 11387–11440.

The [PC grid routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/MenuSystem.cpp#L605-L608) is incomplete. The [reference probe](../../../scripts/research/paint-grid-reference.py) executes the mobile routine at 0x1002b5104. The [palette builder](../../../src/assets/carColors.ts) matches all 64 stock indices, including a final black entry at 127. It filters a shade when each channel differs by less than 15 from an accepted shade or the next empty black cell. The mobile command at 0x100206b04 writes the first paint channel for slot 1 and the second otherwise.

The [844 × 390 touch test](../../../tests/browser/paint-grid.spec.ts) uses a spawned model 567, the grid arguments from the script and a short command sequence in the real interpreter. It found 63 distinct colours. Cells 2 and 52 updated palette entries 2 and 98 respectively, including both rendered materials. Cell 63 selected entry 127. The preview and ordinary paint changes now share the [vehicle paint update](../../../src/simulation/WorldFleet.ts). Paying for a modification and saving the garage are outside this check.

## A gym check depended on random visitors

One of 23 initial browser checks failed while waiting for the bench visitor. Across eight fresh visits, six loaded bmyst and two loaded bmycr. The latter supplied no eligible pedestrian for this check under the [population rules](../COMBAT_AND_POPULATION.md). The bench and door tests now use the [same visitor setup](../../../tests/browser/freeRoam.ts) before entry. Both passed three consecutive times. Gameplay population rules are unchanged. The test verifies the interaction and cleanup given a visitor, without measuring how often visitors appear.

## Verification

All 37 selected Chromium cases passed without retries, including delayed and interrupted terrain loads, touch controls, the gym, the paint grid and the third isolated pizza exit. The assisted Ryder replay ran separately. The full unit suite passed 19,998 tests and skipped 51. Type checking and the production build passed with warnings for large bundles and mixed static and dynamic imports. I regenerated the food fixture and all three palette digests from the pinned mobile executable and compared them with the recorded results.

## Repeat the checks

Run from the repository root with the local assets and a Chromium installation for Playwright. The mission run takes several minutes.

```sh
npx vitest run tests/{food-progression,hunger-freebies,shopping-checkpoint,paint-grid,scm-menus,scm-vehicle-commands}.test.ts
npx playwright test tests/browser/{script-area-transfer,script-teleport-terrain,script-terrain-recovery,script-player-vehicle-teleport,cutscene-terrain,interior-shops,paint-grid,hunger-clock,script-menus,touch-pad-fit}.spec.ts --workers=1 --retries=0 --grep-invert 'Ammu-Nation|pistol'
SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
```

For the isolated purchase traces start Vite with `npx vite --host 127.0.0.1 --port 5331 --strictPort`. Run the following in a second terminal using Node 24.

```sh
for profile in threshold balanced fractional clockMeal clockControl cursor menuHealth drinkLong drinkNear drinkMax
do
  node scripts/research/food-gameplay.mjs 5331 "$profile"
done
```

The [food probe](../../../scripts/research/food-reference.py) and paint probe need the pinned local mobile executable and Unicorn. The [20 food profiles](../../../tests/fixtures/food-reference.json) and [palette checks](../../../tests/paint-grid.test.ts) run without the executable.
