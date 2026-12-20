# Rendering the first chase · December 16

## Characters behind the camera

[Animation binding](../../../src/animation/bind.ts) uses a sorting sphere with an infinite radius to avoid scanning every animated vertex each frame. In two sampled frames the renderer submitted every pedestrian, including eight fully behind the camera in the street frame.

[Character bounds](../../../src/render/characterBounds.ts) now measure each bone's reach once for a pedestrian mesh. Each frame, after all bones have moved, the renderer bounds their contributions around the original sorting center. With normalized nonnegative weights the final vertex is a weighted average of those points and lies in the same sphere. The renderer still animates off-screen pedestrians. It can now skip drawing their bodies. This keeps bone queries, seat poses, shadows and scripting independent of the camera. The player keeps the earlier behavior because the model changes at the barber and clothing shops.

The [camera sweep](../../../tests/browser/pedestrian-frustum.spec.ts) poses six characters alternately walking and seated around the camera, rotates in 15 degree steps and compares every pixel against the same frame with skin culling disabled. All 24 pairs matched. All animated vertices stayed inside their bounds. The isolated scene used 68 draw calls with culling and 216 without. The [unit test](../../../tests/native-character.test.ts) checks a 180 degree camera cut, moving and scaling a bone, then sampling another pose.

## New Game and the first chase

The [measurements](pedestrian-draws.json) include one frame per location per version. Counts below are skinned meshes. Traffic and rider positions vary. The fixed camera sweep above isolates the change.

| Location | Before, drawn / eligible | After, drawn / eligible | Fully behind camera, drawn before / after |
| --- | ---: | ---: | ---: |
| Alley | 13 / 13 | 11 / 13 | 2 / 0 |
| Street | 15 / 15 | 6 / 12 | 8 / 0 |

No sampled mesh with a vertex inside the camera view was lost. The map still took 517 submissions in the alley. Of those, 56 repeated an opaque geometry group and material. The [subsequent camera sweep](terrain-draws.md) measured which map groups were off screen. This check establishes a reduction in unnecessary character draws. It cannot establish an FPS gain.

A separate touch replay started at New Game and deliberately skipped cinematics. Chrome emulated a 667 × 375 phone with controls at 130%. The input driver rode the original BMX to the house, followed the chase and walked to the next contact. It registered one pass at 367.216 seconds of game time with 93.4 health. After entering and exiting the house it reached INTRO2 at 413.433 seconds. The chase and house samples recorded no abandoned threads, skipped commands or script faults. This run used 46f90f1e, before the subsequent speech changes. The 32 focused browser checks included passenger cameras, escort contact, recruitment and seated drivers.

## Reproduce

Start the normal development server on port 5391, then run from the repository root.

```sh
node scripts/research/ride-profile.mjs 5391 camera --draws
npx playwright test tests/browser/pedestrian-frustum.spec.ts --workers=1 --retries=0
node scripts/research/keyboard-ride.mjs 5391 camera --touch --full --health --incidents --ryder --compact --regroup
```
