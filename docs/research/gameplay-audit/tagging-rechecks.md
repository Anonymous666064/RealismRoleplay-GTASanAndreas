# Tagging Up Turf and scripted wall contacts

December 15, 2026 · [Measurements](tagging-rechecks.json) · [Earlier warning](shop-rechecks.md) · [Opening findings](opening.md)

## O15 and O16

At the Ganton wall the old paint query rejected a hit exactly 0.5 units from the tag and accepted a hit after the player moved across the city and the street had unloaded. Both faults are reproduced in the [boundary and streaming test](../../../tests/browser/native-tags.spec.ts). After the fix, successive probes at distances 0.501, 0.5 and 0 changed the alpha from 0 to 16. Repeating the probe in another neighborhood left it at 16. Returning to Ganton raised it to 32.

The [PC paint routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L1269-L1305) tests tags after gathering up to 15 buildings. The [range search](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L287-L313) scans sectors and the [list scan](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L895-L918) tests distance. The [web search](../../../src/simulation/nativeObjectSearch.ts) now serves both population and paint queries. [Painting](../../../src/world/nativeTagManager.ts) uses installed buildings and an inclusive single-precision distance test. The persistent table preserves progress while streets unload. Web ordering within a sector uses scene insertion order as an approximation.

The [location probe](../../../scripts/research/tag-search.mjs) moved between terrain windows in one fresh profile. At each of the 100 tag centers there was exactly one matching building at radius 0.5 and at 1.001. Every loaded wall advanced from 0 to 8 on a direct paint callback. A [synthetic fixture](../../../tests/native-tag-manager.test.ts) verifies the cutoff with 14 and 15 preceding buildings. The tour found no instance where that cutoff changed an actual wall. It tests the scene and lookup only. The Ganton browser test also fires from the player.

O16 is unchanged. Alpha 232 counts for progress and the last step to 255 triggers completion. The replay checks cleanup and saved state separately.

## The rooftop warning

The assisted driver's [short position changes](../../../tests/browser/missionBot.ts) can land inside the corner by the rooftop tag. The old player controller settled vertically onto the roof while remaining inside two boxes of the same building. The subsequent camera change at script byte 506402 installed another terrain window over the same contact. The [browser regression](../../../tests/browser/script-teleport-terrain.spec.ts) executes the 22-byte instruction from the local game script.

| Trial | Position or approach | Before and after camera change | Support warnings |
|---|---|---|---:|
| Old scripted placement | (2401.21, −1552.047, 27.3) | 29.45 and 29.71 cm inside the two wall boxes | 2 |
| Old keyboard approach | Start at (2401.21, −1549.5, 27.3) and hold S | 2.50 cm clear of the wall | 0 |
| Corrected placement | Same scripted point, immediately movable | Feet at (2401.487, −1551.589, 27.025), both wall contacts cleared | 0 |

The [PC shift routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L2061-L2122) combines contact normals and scales the result by the deepest penetration. The [shared controller](../../../src/simulation/characterMovement.ts) uses that rule for shallow sideways overlaps with fixed terrain on release from scripted placement. The correction is limited to a capsule radius of penetration. It rejects a blocked exit, leaves sensors and ignored pairs out, and preserves the authored pose while frozen. [Incoming terrain](../../../src/simulation/nativeSceneDestination.ts) checks the same candidate before retiring the old terrain. Ordinary walking and deep intersections fall outside this correction. The keyboard trial did not reproduce the scripted overlap.

## Replay checks

The assisted Ryder → Tagging Up Turf run used the updated tag search before the wall correction. Both missions passed without a skipped objective, abandoned task or page error. The replay launched Sweet from the original contact at 62245, raised cash from $298 to $498 and respect from 6 to 9, retained the paint on reload and launched the next contact at 62297. The terrain warning recurred once. The driver uses short scripted placements on foot and assisted driving. Its results establish mission progression under those conditions.

Two fresh assisted Tagging Up Turf runs with the wall correction used separate profiles and the same mission driver. Both cleared the roof without a support warning. The [sweep](../../../tests/browser/mission-sweep.spec.ts) now records any future support warning with the last sample number in the result.

| Run | Samples | Return to car | Result | Tag alpha after cleanup |
|---|---:|---|---|---:|
| First | 439 | Arrested with one wanted star, 91.75 health | Failure, no pass or cash awarded | 0 |
| Repeat | 584 | Reached Grove Street, 90.10 health | One pass, $200, 3 respect, control returned and wanted level zero | 255 |

The first run reached the mission failure message with the arrest flag set and the player alive. Both recorded zero skipped objectives, abandoned tasks and page errors. These samples do not establish why the wanted level changed differently between runs or how a player using only touch input would fare.

The focused browser suite passed all 28 cases on the first attempt, including release of a frozen pedestrian, scripted vehicle transfers and both branches of the dealer cutscene. The unit suite passed 19,796 tests with 51 skipped. Type checking and the production build passed. Vite reported bundles over 500 kB.

## Repeat

Use the local game content and a running development server on port 5331 for the location probe. The Playwright commands run separately with the repository test server.

```sh
node scripts/research/tag-search.mjs 5331
npx vitest run tests/{character-movement,native-scene,native-tag-manager}.test.ts
npx playwright test tests/browser/{native-tags,script-teleport-terrain,spray-aim-strafe}.spec.ts --workers=1 --retries=0
SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
SWEEP_VERIFY_SWEET1=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
```
