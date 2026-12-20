# Rendering the opening alley and first street

December 16 · [Pedestrian checks](pedestrian-draws.md) · [First ride](ride-profile.md)

## What was being submitted

The [PC renderer](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Renderer.cpp#L474-L512) tests whether an entity is on screen. [PlantMgr](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlantMgr.cpp#L416-L435) checks the sphere around a ground triangle before selecting the cover. Both broad checks still run. A road or building reaching across the camera can include a wall behind the player. Before this change, all of its material groups reached the graphics driver. A visible corner of a triangle could also keep a patch of grass behind the camera drawing.

[TerrainGroups](../../../src/render/terrainGroups.ts) computes a local box from the indexed vertices for each material slot. Repeated spans contribute to the same box. Placements share those boxes and test them against their own camera planes. Only the main terrain draw sees the filtered material array. The original array returns even if drawing fails. Selection, collision, material fades, pre-render lighting, shadows and animation remain independent. [Tests](../../../tests/terrain-groups.test.ts) cover a shared source facing opposite directions, a moving placement, a camera cut and interrupted rendering.

[Grass](../../../src/render/NativeGrassPass.ts) already retained the positions, random samples and scales of each allocation. The [camera](../../../src/world/WalkingVegetation.ts) now supplies its planes in native coordinates. Each plant's bounds include the sheared top in the current wind. Off-screen plants drop out of the active matrix list without changing the retained samples or the drawing order. Both filters allow 0.025 local units for rounding. The conservative boxes can still touch the view when all triangles miss it.

## Checking the images

The [browser comparisons](../../../tests/browser/terrain-groups.spec.ts) read the full 320 × 180 terrain image after each of 24 camera directions, with both paths using the same streamed geometry. The camera turns in steps of 15 degrees after New Game and a deliberate skip of PROLOG1. The second sweep uses the installed grass and textures on a test triangle with varying wind, comparing 320 × 160 renders. It includes views where the whole patch leaves the screen.

The last two sweeps each submitted 13,685 terrain draws in place of 16,170, a reduction of 15.4%. The grass scene submitted 24,960 triangles in place of 80,640. All 48 pairs matched on each run. Across 24 views the CPU spent 24.6 and 35.8 ms submitting filtered terrain, compared with 23.6 and 33.1 ms without filtering. That adds roughly 0.04 to 0.11 ms per view in those two runs. The measurements exclude readback and cannot show a frame rate gain.

## Missing grass on the approach to the first junction

An early street profile still reported 45 of 69 grass batches wholly outside the camera after the tighter test. The camera expected the planted triangle in native coordinates. Newly streamed meshes sometimes retained an identity transform instead of inheriting the parent's quarter turn. A new mesh with automatic local updates disabled missed the transform when its parent had already updated.

The original isolated sweep recomputed the whole hierarchy on every frame. Matching a reference draw in that setup left this defect undetected. With the actual static scene setting, 39 visible mesh samples had the wrong world transform, and only six of 24 directions showed any grass. Marking each new batch for its first world update brought the stale count to zero and 15 directions showed grass. The other nine faced away from the patch.

A separate check keeps the player in the alley and moves the camera to the first street. Over 50 camera and wind updates near (2268, 25.4, 1377) in browser coordinates the original check found 6,103 of 6,103 active plant samples with boxes outside the actual render frustum. Two runs after the fix each found zero misplaced samples out of 6,103. The test builds the full box using the instance and world matrices independently of the faster interval calculations.

## First ride

The [profiler](../../../scripts/research/ride-profile.mjs) takes one frame in the starting alley and one after twenty seconds of riding on a 667 × 375 touch viewport. It counts a submission as definitely outside if all indexed vertices lie beyond the same clip plane. For grass it tests the combined model and instance transform for each plant. An initial probe omitted those instance transforms, so its street counts were discarded.

[Recorded frames and camera sweeps](terrain-draws.json) include the sampled positions and timings. The control was collected before the late batch transform repair. It disabled both extra visibility checks. The last run used the repaired renderer. Both started from New Game, skipped the movie on purpose and used touch input for the ride.

| Sample | Non-instanced draws | Wholly outside | Triangles | Grass batches | Plants |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alley control | 517 | 102 | 24,049 | 0 | 0 |
| Alley after | 429 | 14 | 20,325 | 0 | 0 |
| Street control | 509 | 76 | 25,484 | 4 | 48 |
| Street after | 424 | 14 | 19,424 | 68 | 547 |

Triangles and wholly outside counts in the table exclude grass. The street endpoints were about 51 metres apart, so those rows describe different views. In the final street view three individual plants remained outside by the vertex test, and no whole grass batch was outside. No faults or additional terrain holds appeared during either measurement interval. Both runs stayed near 30 FPS on desktop Chrome with touch emulation. Other tests ran concurrently. Neither the CPU times nor these views establish faster play on a physical phone.

The 17 focused terrain and renderer tests, the separate grass asset check, and the uninterrupted prologue passed before the final batch transform repair. That prologue reached the BMX with the skip flag clear. After the repair both paired sweeps passed twice, as did six targeted checks covering terrain streaming, grass, pedestrian bounds and building alpha. The full unit run passed 20,049 tests with 51 skips. A separate run with installed grass files passed all 38 selected cases.

## Reproduction

Start the development server on port 5391 for the first two commands. The control flag disables the two extra visibility checks. On the current revision it retains the late batch transform repair.

```sh
node scripts/research/ride-profile.mjs 5391 groups-stock --draws --all-groups
node scripts/research/ride-profile.mjs 5391 groups-fixed --draws
GTA_CONTENT_DIR="$PWD/public/play/world/files" npx vitest run tests/{terrain-groups,native-grass-pass,native-grass-instance,scene-visibility,placement-fade}.test.ts
npx playwright test tests/browser/terrain-groups.spec.ts --workers=1 --retries=0
SWEEP_FULL_PROLOGUE=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'playing the full prologue' --workers=1 --retries=0
```
