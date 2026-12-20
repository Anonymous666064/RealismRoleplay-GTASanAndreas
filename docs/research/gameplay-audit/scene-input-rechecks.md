# Opening skips and scene visibility

[Mission retry checks](mission-retries.md) cover recovery during a wait, repeat scenes after loading, duplicate race credit and the two mobile Skip buttons.

December 15, 2026 · [Before and after samples](scene-input-rechecks.json) · [Opening audit](opening.md)

## Two ways to skip the opening by accident

Both failures ended PROLOG1 and set global 5353 to 1 before the intended skip. These are cutscene skips. Neither trace shows a mission pass or explains every report of a missing mission.

* **Phone tap.** On an emulated 844 × 390 phone the [cutscene layout](../../../src/style.css#L330) hides the steering and camera surfaces. Tapping the exposed canvas at (422, 195) generated a left mouse press and skipped the scene. [Canvas input](../../../src/input/Input.ts#L63) now cancels the browser's touch default. The scene advanced another second after the tap, then Skip worked. The [mobile configuration](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/TouchDefaultPhoneWidescreen.cfg#L16) assigns Skip its own widget. That layout alone cannot establish how native code handles a stray tap.
* **Held Cross.** Reconnecting with Cross down made the first controller sample look like a new press. [Controller input](../../../src/input/GamepadInput.ts#L60) now requires an observed release on the same slot and controller ID. Sprint and acceleration still respond to a held button. A replacement with the same ID in the same slot between polls is indistinguishable without a disconnect sample.

The [opening replay](../../../tests/browser/opening-input.spec.ts) checks real script progression with emulated touch and controller input, along with an ordinary mouse click and a short Space press. The [controller tests](../../../tests/gamepad-input.test.ts) cover switching pads without a gap. A physical phone and controller remain untested.

## Cleaning the Hood

The [earlier replay](hood-rechecks.md) left nine actors waiting on unloaded collision. In a staged replay, the script assigned those nine to area 5. Ryder left with the player. Each row below follows the original nine by identity.

| Phase | Live handles | In world | Visible roots before → after | Enabled colliders before → after |
|---|---:|---:|---:|---:|
| Inside | 9 | 9 | 9 → 9 | 9 → 9 |
| Outside | 9 | 9 | 9 → 0 | 9 → 0 |
| Pass | 0 | 9 | 9 → 0 | 9 → 0 |
| Five game seconds later | 0 | 0 | 0 → 0 | 0 → 0 |

The actors were far away. A visible root means the renderer could draw it, without establishing it was on screen. No persistent leak appeared. A [separate walk test](../../../tests/browser/script-entry-exit-history.spec.ts#L49) placed an actor in another area at the same coordinates. It blocked a swept player capsule before the fix. Hiding an actor in the same area still leaves collision under script control.

The [mission regression](../../../tests/browser/script-sweet1b-flags.spec.ts) uses `SWEEP_FULL_SWEET1B=1` with the skipping case. It stages the encounter and return positions, then checks script rewards, restored control and disposal. This checks the handoff and cleanup. It leaves the unaided route and encounter for playtesting.

## One area rule for map streaming and gameplay

The [PC area check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Entity.h#L428-L434) treats area 13 as shared. [Object initialization](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Object/Object.cpp#L851-L857) sets it explicitly. The [vehicle render check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Renderer.cpp#L573-L578) uses the current area. The web engine now shares [one predicate](../../../src/engine/areaCode.ts) with map streaming. Disabling out-of-area pedestrian and prop bodies is a browser physics decision. The reference lines alone do not establish equivalent collision behavior in the original.

* [Pedestrians](../../../src/simulation/WorldPedestrians.ts) apply area membership before early returns for waiting actors. The render loop checks area and script visibility before updating a pose that can make the model visible again. Actors without an assigned area keep their existing behavior.
* [Script props](../../../src/simulation/ScriptObjectViews.ts) were created in area 0. The renderer treated that as shared, while spatial searches treated 13 as shared. New [objects](../../../src/engine/ScmObjects.ts) start in 13. A script can still assign an outdoor-only prop to 0. The body of an inactive prop pauses independently of the script's collision flag.
* [Vehicle visibility](../../../src/simulation/vehicleVisibility.ts) combines script visibility, area and distance. Physics used to show a hidden car on the next step, and the script host ignored the commands for a BMX. The [browser regression](../../../tests/browser/script-area-visibility.spec.ts) waits 250 game milliseconds after each change and checks a car, a BMX, a prop, its body and a world query. The vehicle change controls drawing only. Vehicle collision across areas still needs separate investigation.

A static scan of the installed mission blocks found 383 character, 38 vehicle and 28 object area assignments, plus 24 character, 30 vehicle and 44 object visibility commands. These counts include alternate branches. They exclude main and external threads and do not establish how often a player encounters the failures.

## Verification

Across this pass, 72 distinct Chromium cases passed, counting overlapping suites once. After correcting the timing of remote vehicle visibility, all 26 selected vehicle and area cases passed again. The complete unit run had 19,802 passes and 51 skips. TypeScript, the production build and the audit checks passed. The build still warns about large bundles. Some trip-skip tests logged terrain support warnings despite reaching their assertions.
