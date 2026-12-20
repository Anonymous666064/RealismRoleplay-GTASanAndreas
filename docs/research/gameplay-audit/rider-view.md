# Opening bike chase and the conversation at home

December 15, 2026 · [Measured samples](rider-view.json) · [Previous chase audit](chase-rechecks.md)

## What the player sees

1. **A companion lay horizontally across an upright BMX.** This happened in three replays of the closing conversation. Five installed MISC gestures supply upper-body animation tracks without a root, pelvis or legs. Starting those clips as full-body animations restored the lower skeleton to its bind pose. The rider's head ended up level with the hips. The [shared occupant code](../../../src/render/VehicleOccupants.ts#L30) now samples the live riding motion for both ambient and scripted cyclists. [The character renderer](../../../src/render/NativeCharacter.ts#L935) applies the script's tracks over the seated pose. [The test](../../../tests/browser/bmx-script-pose.spec.ts) measures the head and foot relative to the hips and checks that a waving hand still moves away from the resting pose.
2. **The player could start pedalling while looking across the street.** The first mounted sample in the 844 × 390 phone replay was 103° off the direction of travel. The [camera](../../../src/render/Renderer.ts#L274) now turns during the mounting animation. The second replay measured 7.6° at handoff. A look during mounting survives the transition. [The tests](../../../tests/browser/opening-input.spec.ts) reproduce the side angle, drag the camera, and check wheel and touch-button visibility. The damping rate is a browser tuning decision.
3. **The close-up cropped both faces.** At INTRO1 offsets 16703 and 16735 the script puts the camera behind the riders and looks slightly downward. At a face-height probe of 13.9 the two riders projected to y = −12 and −14 on an 844 × 390 screen. At 693 × 390 they landed inside the top black bar. [The projection](../../../src/render/cameraProjection.ts) now preserves the vertical coverage of a 5∶4 frame by extending the sides on wider screens during letterboxed script shots. The [PC aspect calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Draw.cpp#L22-L28) selects 5∶4 for the camera's widescreen mode with the frontend widescreen option off. The browser adaptation leaves ordinary gameplay and separate fly-by cameras alone. [The regression](../../../tests/browser/script-camera-framing.spec.ts) checks resizing and leaving widescreen with the same camera position.
4. **A car's station label appeared on the BMX.** The car queued its station while the HUD was hidden. The [PC display function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Managers/AERadioTrackManager.cpp#L224-L240) checks for an active radio. The [host](../../../src/main.ts#L6923) now replaces or clears the pending label on every vehicle change. [The HUD test](../../../tests/browser/native-hud-names.spec.ts) switches from a widescreen car scene to a BMX, then returns to a car and verifies the station appears again.

## Replay scope

Both [touch replays](../../../scripts/research/keyboard-ride.mjs) staged the first trip to the house and tapped Skip on cutscenes. From there, automated steering and pedal input took the player through both chase rendezvous. Each run earned one pass. The second continued on foot through the save tutorial to the start of INTRO2. No health, mission pass or chase checkpoint was forced. Health differed across the runs and cannot be attributed to camera or HUD changes.

The second run began after the mount and radio changes, before the pose and framing changes. Separate staged runs used the original mission script with both travel segments shortened to verify the ending. The pose tests use installed animation tracks. The camera tests use Chromium viewport emulation. Player comfort, physical phones and continuity across other mission cameras need further playtesting.

## Verification

At the final close-up, the sampled companion head bones projected to y = 69.6–83.6, below the top bar's lower edge at y = 39.3. The screenshot confirmed that both foreground riders' faces fit. The wider frame shows more scenery at the sides. Other scripted camera angles may reveal objects that used to be offscreen.

Across the changes, 49 distinct browser cases passed without retries. The final unit run passed 19,803 cases with 51 skipped. TypeScript and the production build passed. Vite still warned about large chunks.

With the game served on port 5331, run the chase and house handoff using a fresh output label.

```sh
node scripts/research/keyboard-ride.mjs 5331 camera-replay --touch --health --follow --ryder
```
