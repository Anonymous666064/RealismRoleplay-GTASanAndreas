# Save points

The PICKUPSAVE discs from the original script now save the game (`src/assets/scmSavePoints.ts`, the pickup and save flow in `src/simulation/WorldPickups.ts` and `src/main.ts`).

## Sources

- `public/play/world/files/scripts/main.scm`: the INITIAL mission creates thirteen `CREATE_PICKUP` discs (object −43, type ONCE) from the globals `$886`/`$904`/`$922`, and the `PSAVE1` thread re-creates the same set, adding five more as `$885` rises past 13. The respawn spot and heading for each slot are the globals `$940`/`$958`/`$976` and `$994`.
- `PSAVE1`'s collected branch disables player control, opens the save menu, waits for the save and fades to black. `REMOVE_PICKUP` and `CREATE_PICKUP` are consecutive in both script versions. The branch clears the area, restores the respawn position and heading, fades in and returns control. The [pinned iOS mainV1.scm](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm) assigns `pickupsave` object −45 and starts the same arrays at `$885` instead of `$886`.
- gta-reversed revision `0076f9017b4aeef7433957ac2bd8b6988e9df166`: `GenericGameStorage.cpp` (`DoGameSpecificStuffBeforeSave`) and `GameLogic.cpp` (`PassTime`).
- The pinned iOS executable (`67f70cb72eb207aeca650ea9e8c10b0e7dda166a`, executable SHA-256 `9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78`) constructs the 428-byte simple variables block at ARM64 address `0x1002fc218` and extracts it at `0x1002fc68c`. Weather endpoints, forced type, interpolation, list index and rain are stored at offsets `0x10c`–`0x11c`. The extra-colour row, enable flag, fade factor and extra weather table are at `0x130`–`0x13c`. [The reversed PC fields corroborate this layout's semantics](https://github.com/gta-reversed/gta-reversed/blob/master/source/game_sa/SimpleVariablesSaveStructure.cpp#L61-L70).

## Behaviour

- Walking into a disc (never from a vehicle: the pickup reach only applies on foot) saves: health rises to `min(200, max health)`, six hours pass on the clock with pickup regeneration moved forward with it, the wanted level clears and sprint energy is restored. The screen fades to black for a second, the player is put back on the disc's respawn spot facing its heading, the camera goes behind the player and the screen fades back in.
- The disc is not consumed: the script removes and immediately re-creates it, so walking back in saves again.
- The save keeps the browser's own progress (money, weapons, ammo, practice, collected pickups, stunt jumps) and now the location and clock, so a reload starts at the last save point. Loading a save outside the starting region streams that region first, as the flight transfer does.
- The safehouse checkpoint also captures CWeather's two weather types, force, hourly list position, interpolation and rain, and CTimeCycle's extra-colour row and fade. The browser applies them after MAIN and terrain initialization and before handing control back. The gameplay timer phase for wind and rain carries across sessions. Weather effects and wet-road grip resume from the restored blend. Older checkpoints with no extra-colour row use the door's extra colour for interiors. The live check runs the original rain and lighting opcodes, saves at CJ's house and checks the restored weather timer, rain, water, ambient light and post-effect colours.
- The Verdant Meadows disc is in the underground area 10 safehouse. The exterior `DESHOUS` entrance at `(423.985, 2536.49, 15.19)` leads to that interior, which has the `airfieldhus1` floor at Z=9 under the original disc and respawn point. The paired interior doorway leads back to the strip. Both entrance records match the [pinned iOS countn2.ipl](https://raw.githubusercontent.com/Google61/gta3sa.app/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/countn2.ipl).
- Property purchases are saved by their position. On reload, the browser restores the door and garage access, purchase spending, and follow-up scripts described by the 32 `BUYPRO1` branches. The Verdant Meadows branch opens `DESHOUS`, activates `CN2GAR2` and `DHANGAR`, and starts `PSCH`. [Pinned iOS mainV1.scm](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm)
- Story offers from `BUY1`, `BUY2`, and `BUY3` survive a reload before payment. The airstrip retains the story counter that `DESERT4` increments and the flying-school trigger reads. The for-sale marker stays on the original radar handle and disappears once the property is purchased. [Pinned iOS mainV1.scm](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm)
- Flying-school graduation saves the country story stage and the active story marker. Resuming reinstates the school completion flag and stat, the school marker, and the `DESERT` contact thread. An older save with a purchased airstrip can resume training, and an older save with passing grades in all ten exercises recovers the graduation unlock. [Pinned iOS mainV1.scm](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm)

## Gaps

- The browser tests cover CJ's house, Verdant Meadows, and the takeoff, landing, and final skydive lessons. The three missions preceding `DESERT4`, the intervening flying-school exercises, and purchase flows at the other properties still need live coverage.
- The browser implements [ACTIVATE_SAVE_MENU and HAS_SAVE_GAME_FINISHED](../../src/engine/ScmGameCommands.ts#L2728-L2729) through the [save dialog](../../src/main.ts#L10886-L10890). The [first house save](gameplay-audit/first-house-save.md) also restores calendar fields, safehouse visits, jump totals and vehicle records. Checkpoints reconstruct selected story milestones. They do not persist every running script or the entire world.

## Verification

- `tests/save-points.test.ts` checks the thirteen new-game discs, their respawn spots and headings, the 200 health cap and the six-hour clock roll.
- `tests/verdant-save-disc.test.ts` checks pickup reach from the safehouse floor and from the strip about six metres above it.
- `tests/browser/safehouse-save-flow.spec.ts` seeds an exterior checkpoint and the preceding story counter, then launches `DESERT4` and skips its cutscene once it runs. The original mission creates the offer. The test reloads before and after buying, exercises the real disc and reloads inside, then returns to the airstrip and enters the flying-school trigger.
- `tests/browser/flying-school.spec.ts` passes all three takeoff checkpoints through keyboard flight controls, reloads the grade and skill award, and completes the unlocked landing exercise. The second score must preserve the first and unlock the circle exercise.
- The graduation test resumes a purchased airstrip with nine passing grades, flies the final skydive, reloads, and enters the restored contact marker to start `DESERT6`.
- `tests/browser/pickups.spec.ts`: a save disc reports the save on foot but not from a car, stays active for a repeat save, and its effects match.
- `node scripts/research/verdant-save-support.mjs` probes both world areas offline and writes `artifacts/verdant-save-support.json`. Passing the local path to the pinned `mainV1.scm` as an argument also verifies that all thirteen initial save points match across builds. Native [pickup position captures](PICKUP_POSITION_STORAGE.md) establish the disc's stored position.

## Live house disc and primary-task ownership (October 27, 2026)

The new full-world check enters CJ's house through CARLS and retains its entry
stack. It reads slot 0 from the original MAIN initialization, approaches from
the original respawn spot and walks into the actual disc with W. Pickup
contact and the existing Simulation.passTime call are observed; no save
callback is invoked and no saved location is seeded. One six-hour advance
occurs, health 25 rises to 100, sprint energy resets to capacity 450, and the
player returns to the exact original XY with the script's respawn Z saved.
A normal reload restores area 3 and the CARLS entry stack, on its floor.

The first approach incorrectly started inside the west wall; observations
showed no pickup contacts and physical blockage. The repaired route uses the
script's respawn point. The test releases W at collection so held input does
not move the player after the return. Neither investigation changed game
collision or original pickup/respawn coordinates.

A second regression exposes a gameplay bug: standing at the disc under a real
TASK_STAND_STILL still saves, healing 25→100 and advancing 360 minutes while
the task remains associated. Pinned gta-reversed
`4281f82d8af83e14935ac84a69dfd1ceebb9f256` reverses
CPlayerPed::CanPlayerStartMission (`0x609590`): an existing primary task must
be TASK_SIMPLE_CAR_DRIVE, and CPickup::Update applies the predicate to the save
disc. The browser's on-foot save predicate now rejects PlayerScriptTasks
ownership, as its existing door-transition predicate already does. The same
predicate is checked before the fade and again before applying the delayed
save. This is a source-backed ownership repair, not an independently captured
original-PC trace or a complete task-manager port.

All 62 focused save/player-task/stat checks and TypeScript validation pass.
Before-repair evidence is `artifacts/safehouse-save-task-before.json` and
`artifacts/safehouse-save-task-before.log`.

After repair the real task stays associated, health remains 25, no six-hour
pass occurs and no saved location is created. Both new save checks and the
existing player-task regression pass (three checks, 2.5 minutes) without page
errors. Evidence is `artifacts/safehouse-save-flow.json`,
`artifacts/safehouse-save-task.json` and `artifacts/safehouse-save-browser-final.log`.
The last complete unit baseline is 8,874 passed/51 skipped at the preceding
terrain checkpoint; the single-condition host repair is verified by the 62
focused checks and live ownership regression.
Final TypeScript validation and the production build pass.
Production smoke passes save resume, walking, car entry, map waypoint,
pause/resume, aircraft takeoff and landing gear without page errors or failed requests.
