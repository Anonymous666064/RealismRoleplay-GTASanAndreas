# What happens to the street during a cutscene

[Restaurant exit checks](food-menus.md) cover collision queries in the first physics step after a scripted area change.

December 15, 2026 · [Opening missions](opening.md) · [Measurements](cutscene-terrain.json) · [Earlier terrain tests](mission-ground.md)

## The road could disappear from under a vehicle

Loading another part of town for a cutscene replaced the road while physics kept running on the old street. We reproduced the fall twice. The second case survived a fix that only checked the distance across the map. The house in INTRO1A shares street coordinates with the player, but its floor is roughly 1,000 metres higher.

| Staged scene and seat | Vehicle height before loading | During the scene | After returning |
| --- | ---: | ---: | ---: |
| SMOKE1A, driver before fixes | 13.494 m | −5.885 m | −16.135 m |
| INTRO1A, driver after the horizontal check alone | 13.494 m | −9.039 m | −30.143 m |
| SMOKE1A, driver and passenger in separate corrected runs | 13.494 m | 13.494 m | 13.494 m |
| INTRO1A, driver after checking height | 13.494 m | 13.494 m | 13.494 m |
| SMOKE1A and INTRO1A, BMX in separate corrected runs | 12.877 m | 12.877 m | 12.877 m |

The [browser test](../../../tests/browser/cutscene-terrain.spec.ts) seats the player near Grove Street and loads each actual scene directly. This isolates a streaming fault. It does not imply that normal play starts either scene in those seats. The first failing exterior run used about 1.7 seconds of wall time. The final runs settle the suspension for at least two game seconds and measure the held vehicle after 1.5 game seconds. The heights show the failure and recovery, not comparable rates of descent.

The [scene loader](../../../src/main.ts#L9179) now clears the seat before replacing the street when the definition contains an offset. An explicit zero counts. Missing offsets keep the existing scene. The [PC source](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CutsceneMgr.cpp#L609-L625) processes the exit task before loading the new scene. The [iOS executable](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) checks the player at 0x1002e765c, constructs and processes the task at 0x1002e7684 and 0x1002e7694, and loads the scene at 0x1002e76d8.

While the player is held, [cars](../../../src/simulation/WorldCar.ts#L1391) and [bikes](../../../src/simulation/WorldBike.ts#L605) suspend simulation when their collision is unavailable. The [interior check](../../../src/main.ts#L7271) uses both distance and height. These thresholds are specific to this engine. A distant camera window also no longer validates the held player against an unrelated street or replaces the return point. The five tests check that the player returns on foot with collision enabled and the vehicle retains health and height. Each driver and rider then boards again and travels over two metres using ordinary controls.

## A character could sink while reporting ground contact

In OG Loc, the TWAR7 instruction at script byte 852802 places the player's feet at 12.50 m. The pavement is at 12.546875 m. A controlled physics case starting 47 mm inside a flat box sank to 198 mm below the surface in half a second while still reporting ground contact. Beside a wall, floor overlap could also prevent the sideways correction.

The [placement calculation](../../../src/simulation/characterMovement.ts#L50) now clears shallow walkable floors before resolving a wall. It preserves the scripted position while frozen. On release, it respects the standing and crouching step limits, excludes sensors and ignored colliders, and rejects a correction into a ceiling. [Scene validation](../../../src/simulation/nativeSceneDestination.ts#L136), the player and mission pedestrians use the same calculation.

The [physics tests](../../../tests/character-movement.test.ts#L334) cover three surface types, feet and origin placement, eight depths and a wall present or absent. All 96 combinations reached a 25 mm floor gap at steps 1, 7 and 30 at 60 Hz to the nearest millimetre. The [real street test](../../../tests/browser/script-teleport-terrain.spec.ts#L353) executes the placement instruction and separately stages a pedestrian at the same point. Both stayed 24.8–25.1 mm above the pavement over the first 500 game milliseconds, with no body and collider separation. The [boarding and fade test](../../../tests/browser/trip-skip.spec.ts#L178) also saw no new terrain support overrides.

## Exiting before animations load

[CarEntry](../../../src/simulation/CarEntry.ts#L496) used to check clearance only at a door point derived from an animation. When the clip was missing, both checks failed and the driver defaulted to the left even against a wall. The [regression test](../../../tests/vehicle-entry.test.ts) reproduced an exit at −1.2 m instead of the open side at +1.2 m. Clearance now uses the same position as the exit, including the seat fallback.

Removed a duplicate phase list and a transition table whose result was discarded on every transition. The [browser checks](../../../tests/browser/car-entry.spec.ts) exercise the actual phase order for empty and occupied cars, entry from either side, animation delays and interrupted approaches.

## Verification and limits

Across this pass, 58 distinct browser scenarios passed, counting reruns once. The uninterrupted opening and both deliberate prologue skips reached the BMX tutorial. The unit suite passed 19,950 tests with 51 skipped. Type checking, the production build and the audit checks passed. The build warned about chunks over 500 kB. Touch checks covered the BMX and both Skip controls in browser emulation. Physical phones, moving floors, deep penetrations and every possible vehicle and mission combination remain unverified. The upper-deck trip tests still issue terrain warnings for a ramp created by the test outside the map data. The rides passed their position checks. The warning remains enabled.
