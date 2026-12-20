# Door cameras and vehicle state in the opening missions

[Audit index](README.md) · [Before and after measurements](doors-and-vehicles.json) · [The original touch ride](first-ride.md)

## House camera

In the opening ride the character faded after leaving the house. Stopping at each end of the same door showed that the effect persisted until the player moved. The normal follow camera was 0.89 m away indoors and 0.94 m away outside. Character opacity was 16% and 22% respectively.

A second test left a scripted shot in the room while walking out. The player had control on the street with only sky and HUD visible. The camera was 1,000.93 m from its intended target and still used the script's near plane. This was a deliberately staged camera conflict. The earlier touch replay only reproduced the fade.

* [The transfer](../../../src/main.ts#L8049-L8054) now returns camera control when the move succeeds. The [PC transition](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/EntryExit.cpp#L421-L422) also calls [RestoreWithJumpCut](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Camera.cpp#L657-L681).
* [The follow camera](../../../src/render/Renderer.ts#L151-L192) checks for room to the side when the door is too close. It keeps the direction of forward movement, pulls back as the player moves and yields to manual look. This framing is a browser adaptation. The normal fade remains available in confined spaces.
* [The touch test](../../../tests/browser/native-entry-exit.spec.ts) waits at both sides of the house and checks screen position, collision clearance, heading and camera ownership. Both views were fully opaque. The exit worked at 844 × 390, 568 × 320 and 390 × 844. A forward drag carried the player over three metres down the porch with less than 0.35 m sideways displacement.

The [save lesson recheck](pedals-and-door.md) caught a second fade when a scripted camera interrupted this framing after arrival. The renderer now restores the door view on return to player control.

## V02 · What the script can see during entry

MAIN at 66905 asks for the car in use, then for its class. In the [parked car test](../../../tests/browser/car-entry-quit.spec.ts), the old lookup returned −1 while the door opened. The old boarding flag also remained true when seated and getting out. [The mission adapter](../../../src/simulation/ScmMission.ts) now distinguishes the entry target, the occupied car and the boarding phase.

| Phase | Car in use | Seated vehicle | Getting in |
| --- | --- | --- | --- |
| Walk to door | 1024 | None | No |
| Opening door | 1024 | None | Yes |
| Cancelled | None | None | No |
| Seated on retry | 1024 | 1024 | No |
| Early exit | 1024 | 1024 | No |

The handle in the table belongs to this run. [BMX checks](../../../tests/browser/opening-input.spec.ts) and [passenger checks](../../../tests/browser/script-world-queries.spec.ts) cover separate entry paths. Some scripted passengers still go straight from the approach to the seat without a full entry animation.

The [PC lookup](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/CharacterCommands.cpp#L3184-L3195) and [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) check occupancy before the driver and passenger tasks. In the arm64 slice command 2065 at 0x1001fbbb0 checks tasks 701 and 700 and loads their target at 0x1001fbc28. The empty result at 0x1001fcdec is −1.

The [PC boarding predicate](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/CharacterCommands.cpp#L3357-L3363) includes the walk to the door. Mobile command 2526 requires a driver or passenger entry and excludes task 800 at 0x100206a2c–0x100206a68 and 0x100206ca8. This port follows the mobile check. HOODS5 at 598170 uses the negated condition before the phone task at 598189. Mission 89 at 2173581 uses it next to a separate occupancy check. These are decoded script sites. The full phone sequence remains to be played.

## V03 · The missing stop

[The Doberman regression](../../../tests/browser/mission-vehicle-stop.spec.ts) executes the installed commands at 679289 and 679296 separately. Both set the policy flags. The empty world hook left both cars moving. [The fleet](../../../src/simulation/WorldFleet.ts#L190-L196) now clears linear velocity on the flagged car in the calling frame, preserving angular velocity and the other car's movement. Both cars use the same model.

[The PC loop](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L1630-L1636) checks the per-vehicle flag. The arm64 handlers at 0x1001d46a8 and 0x1001d9804 call 0x100276f48. That loop checks the flag and clears the three movement components at 0x100276f9c and 0x100276fa4. The browser currently models that flag on cars.

## Same-frame vehicle queries

An intermittent miss in the script query suite led to a [two-move test](../../../tests/browser/script-area-occupied.spec.ts). It moves a car twice before the next physics step. Originally the ray, sphere and occupied-area checks all missed both new positions. The [vehicle queries](../../../src/simulation/WorldFleet.ts#L150-L189) now read the live pool. Ray and sphere tests propagate current collider poses. The area check uses the model radius on each axis at the vehicle origin as in [FindObjectsIntersectingCubeSectorList](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World.cpp#L1020-L1047).

All three checks found both destinations, cleared the previous location and left the object-only check false with zero elapsed game time. Other entity types still use their previous spatial queries. This check establishes the stale vehicle issue. It cannot identify the cause of every earlier intermittent miss.

## Reproduce

```sh
PW_PORT=5372 npx playwright test tests/browser/{native-entry-exit,on-foot-camera,script-camera,script-camera-framing,script-entry-exits,script-entry-exit-history}.spec.ts --workers=1 --retries=0
PW_PORT=5374 npx playwright test tests/browser/{car-entry-quit,mission-vehicle-stop,script-world-queries,script-area-occupied,script-player-car,script-world-adapters,opening-input}.spec.ts --workers=1 --retries=0
```
