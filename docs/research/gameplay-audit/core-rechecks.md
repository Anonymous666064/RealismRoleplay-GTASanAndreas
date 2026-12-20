# Core gameplay fixes and remaining blockers

December 15, 2026 · [Audit](README.md) · [Recorded samples](core-rechecks.json) · [Earlier chase results](opening-rechecks.md)

A [later keyboard ride](ride-replay.md#keyboard-ride) completed both legs after the changes to escort control.

## First chase

An assisted run completed the chase, including the ride back to Grove Street. The script recorded INTRO_1, one pass, stage 1 and control returned. The driver used keyboard steering from the bicycles to the first rendezvous and automated following for the return. It staged the earlier house visit and explicitly skipped scenes. There were 1,141 driver samples, zero travel teleports, no skipped instructions, no failed threads and no page errors. The player finished with 18.69 health. This is one successful run. Difficulty, manual completion and reliability across different traffic remain open.

A [controlled knockdown](../../../tests/browser/script-bike-rider.spec.ts) on the same slope left the companion with 7.98 seconds of fleeing after he stood up. His active task still pointed at the bicycle. The generic impact response had overridden his direction. [Pedestrian movement](../../../src/simulation/WorldPedestrians.ts) now applies the same panic eligibility check to the person who fell and to nearby pedestrians. The task survives the fall and the companion boards the stationary bike. This reproduces a mechanism consistent with the old trace. That earlier run did not record the flee timer.

The vehicle entry code now handles an explicit script deadline during a collision wait. Ordinary walking remains suspended without ground. A rider given no deadline still has to reach the bike. [The boarding test](../../../tests/browser/script-enter-car.spec.ts) also checks a busy door and verifies that the passenger cannot appear in the car early.

## Death, arrest and saves

Eight fresh Chrome profiles used the [recovery probe](../../../scripts/research/restart-gameplay.mjs). See the [baseline](recovery.md) for D01 through D06.

| Case | Result after the changes |
| --- | --- |
| Hunger, direct health loss and timed death on the tutorial BMX | All three reached the hospital on foot near (2027.77, −1420.52) and paid $100. The [browser regression](../../../tests/browser/recovery-state.spec.ts) checks the vehicle handle, occupancy, camera exclusion and player collider. The first hospital tutorial can still take control temporarily. |
| Script control disabled before death | The first walk moved 5.5 units during a 1.3 second key hold, before the diagnostic command to release control. Previously the player stayed in place. |
| Hospital, police and script reset | The pending seven points cleared. The old shop, brief, help label and drunkenness values were removed. |
| Confirmed save after recovery | Three arrests, five hospital visits, 18 days and nine safehouse visits survived reload. The [save test](../../../tests/progression.test.ts) verifies that a failed write adds no visit and an autosave adds no second visit. Older saves cannot supply counters they never stored. |

[The host](../../../src/main.ts) releases the occupied seat through its normal exit methods. [The mission engine](../../../src/simulation/ScmMission.ts) restores script controls, camera, messages and pending credit after placement. The death timer is no longer the only way to get off the bike. [Later recovery tests](opening-recovery.md) cover the D04 health change and phone layout during the station tutorial.

## Movement, terrain and mission instructions

* **M01.** At world position (1595.215, 348.791, 784.426) the walk requested about 1.8 units per second and moved zero. Repeated floor contacts occurred at time zero. A diagnostic sweep 2 mm higher recovered roughly 3 cm of forward travel in one frame. The [controller](../../../src/simulation/characterMovement.ts) retries a stalled grounded sweep only on repeated flat contacts. It retains collision filtering, requires support, limits vertical change and restores the temporary pose. [Tests](../../../tests/character-movement.test.ts) cover a wall, ceiling and open floor. In two fresh mission 102 runs the walk reached sequence step four and started the phone call without editing position, mission variables or the instruction pointer.
* **M02.** The 125-second replay ran beyond both NPC velocity instructions at relative offsets 5349 and 5474. It reported zero thread errors, skipped commands, travel teleports or page errors. The previous replay retired both the parachute script and the mission. The new run reached a later wait at 5583. Mission 102 did not complete. Seated pedestrians remain carried by their vehicles. A pedestrian velocity command does not move the vehicle.
* **M03.** [The isolated script test](../../../tests/browser/mission-ped-tasks.spec.ts) runs the original CAT4 instruction and both original velocity instructions with a live test actor. CAT4 now holds the crouch for three seconds. [Task tests](../../../tests/player-script-tasks.test.ts) check expiry, replacement and cancellation. The complete CAT4 mission remains unverified.
* **Terrain.** [Candidate checks](../../../src/simulation/nativeSceneDestination.ts) can now resolve small overlaps with a newly loaded walkable floor under a grounded player. The full capsule is checked again for headroom before the body moves. [Tests](../../../tests/native-scene.test.ts) reject walls, old geometry and insufficient clearance. Unsupported terrain warnings still occur during large scene transfers. The warning seen in Tagging Up Turf has not been traced to a particular surface.

## Mission 102 after the parachute change

In the run that stopped at 5583 both pedestrians had collision data. The ordinary falling animation took over while their scripts were opening parachutes. Their descent passed 21 units per second and the scene counter went to −1. The pedestrian controller now respects the non-interruptible animation flag during flight and landing. The [browser test](../../../tests/browser/mission-ped-tasks.spec.ts) checks the assigned pose through a complete fall and landing. Ordinary falls are tested separately.

On the next run both actors reached PARA_LAND with 100 health. The scene counter reached 8 and control returned at offset 6394. The sweep then reached the player's jump at 6893 and recorded M_FAIL. The final sampled height was below the map. This whole run used four harness teleports. It logged no script retirements, skipped commands or page errors. The player's descent needs a separate replay with automatic repositioning disabled before attributing that failure to the engine.

## Verification scope

TypeScript and the production build passed. Vite reported large chunks and modules imported both statically and dynamically. The full unit run passed 19,748 tests and skipped 51. Across the targeted runs, 55 distinct browser tests passed. The assisted chase and recovery captures preceded the later floor and animation changes. The final browser runs included the opening controls, recovery, bike boarding and scripted movement. Physical phone performance and a complete unassisted opening remain unverified.

## Repeat

Use published local assets. Start Vite on port 5331 for the first two commands. The Playwright tests start a separate server.

```sh
STAGE_HOUSE=1 node scripts/research/first-ride.mjs 5331 roads verify-chase
for mode in hunger timed riding free-opcodes sentinels script arrest free-history; do node scripts/research/restart-gameplay.mjs 5331 "$mode"; done
PW_PORT=5372 SWEEP=102 SWEEP_SECONDS=125 SWEEP_WATCH=101,102 SWEEP_LOCALS=107 SWEEP_REPORT_PATH=artifacts/gameplay-audit/repeat-102.json npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
PW_PORT=5372 npx playwright test tests/browser/{script-bike-rider,script-enter-car,mission-ped-tasks,recovery-state,script-car-drag-and-models}.spec.ts --workers=1 --retries=0
```

The sweep can finish normally when its time budget runs out. Check the mission pass field in the JSON. The browser runner's green check alone cannot establish completion.
