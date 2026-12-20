# Mission vehicles and pedestrians waiting for terrain

[Cutscene and terrain checks](cutscene-terrain.md) cover vehicles falling through the street, characters sinking into pavement and blocked exits before animations load.

December 15, 2026 · [Opening audit](opening.md) · [Ryder purchase and movement checks](counter-rechecks.md) · [Measurements](mission-ground.json)

## What changed for players

| Regression | Before | After |
|---|---|---|
| A script waits for a distant car with controls off | Enabling ground loading produced zero requests in seven seconds. The car could wait indefinitely if the player stayed in place. | One request. The script waited through a deliberately delayed reply. It returned control once the car reached its ground height. The player's scene stayed in place. |
| A mission actor opts out of terrain requests | After the street unloaded, the actor moved 14.73 metres horizontally in 3.87 game seconds. A second actor four metres away stayed in place. | Both retained their coordinates and health. They resumed when the player returned. |
| A script places a pedestrian on an unloaded floor | A second wait erased the low-height placement instruction. Even after enabling streaming the actor stopped at height 19.92, near the fallback of 20. | The actor settled between 14 and 17 on the remote runway. The supplemental terrain was released and the request count stayed at one. |

The [car and pedestrian tests](../../../tests/browser/script-request-collision.spec.ts) launch short scripts with controlled terrain replies. The [street test](../../../tests/browser/script-teleport-terrain.spec.ts#L310) moves the player far enough to unload Grove Street, then brings the player back. The phone case uses 844 × 390 Chrome touch emulation. A frozen car and a car in another area made no requests. A reply delivered after release left no ground in the active scene.

## Where the opening uses these paths

**O09, bike chase.** INTRO1 creates model 412 at byte 457894 and disables collision loading on local 51 at 457931. The vehicle now opts out of background terrain requests. The script can still use terrain already present. This switch did not establish a cause for the [hill contact problem](chase-rechecks.md).

**Ryder, after the haircut.** INTRO2 disables control at 481722 and checks the vehicle in global byte 548 at 481853. While the car is waiting the script loops with the screen faded out. The test forces a remote wait to exercise this path. The [pizza counter issue](counter-rechecks.md) occurred later and involved player movement.

The installed numbered blocks contain 137 vehicle loading switches, 41 off and 96 on. Two more are in streamed scripts. They also contain 86 pedestrian loading switches, 46 off and 40 on. These are call sites including alternative branches. A count does not measure how often the defect appears.

## Engine behavior and limits

The [PC collision store](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Collision/ColStore.cpp#L297-L318) checks the mission cleanup list, skips dead, wrecked, frozen and opted-out entities, and uses each entity's area. The [pedestrian command](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/CharacterCommands.cpp#L2733-L2744) sets the physical flag. The browser uses that policy for unresolved placement waits.

* [Mission state](../../../src/simulation/ScmMission.ts#L4011-L4029) tracks the car's opt-out by vehicle identity. Driving tasks can change independently. [The game loop](../../../src/main.ts#L7819-L7840) gathers waiting vehicles and pedestrians after each script pass so the next command can cancel loading before a request starts.
* [The terrain loader](../../../src/simulation/RequestedSceneCollision.ts) shares nearby requests, keeps four slots for explicit script requests, and allows two additional mission regions at a time. Two is a browser resource limit chosen here. It does not come from the PC game. [Queue tests](../../../tests/requested-scene-collision.test.ts) cover overlap, capacity, cancellation, retry exhaustion and changes to map placements.
* [Pedestrian physics](../../../src/simulation/WorldPedestrians.ts#L6620-L6630) holds an actor whose road unloaded. A new placement can request terrain. An already settled actor stays dormant outside the scene, preventing a download loop. [Reasserting a wait](../../../src/simulation/WorldPedestrians.ts#L4773-L4779) preserves the original floor lookup.

This does not run full physics everywhere. A missing map, an empty reply or exhausted retries can still leave a script waiting. The engine does not advance the objective without the requested ground.

## Verification

Two direct Ryder replays finished with INTRO_2 credited, control restored, stage 2 and Sweet available. Both spent $50 at the barber and $2 at the pizza shop, leaving $298. Neither recorded a skipped command, abandoned thread, terrain warning, page error or travel teleport. The first run used the vehicle fix and the second included pedestrian changes. The car was already ready on the first check in both, at 110,150 and 142,866 game milliseconds respectively. The forced remote test establishes the failure mode. Neither replay proves it caused an earlier stall.

The [staged opening check](../../../tests/browser/intro-handoff.spec.ts#L61-L166) deliberately skipped scenes and triggered a death before the first ride. It awarded no pass and left progression at zero. The game offered a retry. On the retry the test moved the player and companions to each rendezvous separately. Both gates waited for the required companion. Completing them awarded one pass, three respect points and stage 1, then the house tutorial led to the Ryder contact. This checks progression and cleanup. It shortens the travel between gates.

The [two-storey ambulance test](../../../tests/browser/script-enter-car.spec.ts#L185-L219) passed with a terrain support warning. That fixture adds artificial platforms to the physics world at heights 19 and 24. The warning concerns the replacement scene's support check. It was not suppressed.

The final run passed 47 focused browser checks plus the staged opening and the separate Ryder replay. The unit suite passed 19,808 tests with 51 skipped. TypeScript and the production build passed. Vite reported large chunks.

## Reproduce

With the game served on port 5331, the first command records the car checks in `artifacts/gameplay-audit/counter-ground/trace.jsonl` and the mission result in `report.json`. The replay starts directly at Ryder with $350 and stage 1. It uses the existing automated driver and shop inputs.

```sh
node scripts/research/ryder-walk.mjs 5331 ground --vehicle-wait
npx playwright test tests/browser/{script-request-collision,script-teleport-terrain}.spec.ts --workers=1 --retries=0
SWEEP_STAGED_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g "skipping PROLOG1" --workers=1 --retries=0
npx vitest run tests/{requested-scene-collision,ped-collision-arrival}.test.ts
```
