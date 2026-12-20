# Opening chase and dropped driving orders

The [camera and rider follow-up](rider-view.md) covers the side view at takeoff, the returning riders and the phone close-up.

[Latest rechecks](mobile-clock-rechecks.md) cover the touch route from the alley to Ryder, O05, the ambient task switch in O09, the HUD in O11 and the player exit guard in O12.

December 15, 2026 · [Audit index](README.md) · [Replay measurements](chase-rechecks.json) · [Earlier traffic tests](traffic-rechecks.md)

The opening chase finished on keyboard and on an emulated phone. The game recorded a single pass, moved the story to stage 1, ended the mission thread and restored control. The fixes leave the player's starting health, the script's distance check and the success conditions unchanged.

## What stopped the rider

**Vehicle class.** The engine used motor power to decide whether a rider was on a bike. As a result a BMX received the car multiplier of 3 during a mission event. The [browser regression](../../../tests/browser/script-drive-by.spec.ts#L235) measured 2.999999999999998 before the fix. It now measures 1 for BMX 481 and motorcycle 461, and 3 for quad 471 and car 400. [WorldBike](../../../src/simulation/WorldBike.ts#L133-L137) exposes the base vehicle class separately from the pedal and motor controls. Script traffic, pedestrian interaction and rider events now use that distinction. [Unit tests](../../../tests/bike-passenger.test.ts) cover all three pedal bike models.

The PC reference sets the base type in [CBike](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bike.cpp#L72-L73). [CBmx](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L20-L24) changes only its subtype. [IsBike](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Vehicle.h#L719) reads the base type. [CQuadBike](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/QuadBike.cpp#L16) derives from the automobile class.

**Uphill kerb, O05.** A companion got stuck near (1363.914, −1135.260). The player got stuck at the same corner in a separate run. A downward probe measured a 0.172 m rise in the road mesh. Horizontal probes across that rise found no face. The wheel sphere still hit the exposed pavement edge. Replaying the stopped pose on that road left the front of the bike against the kerb after 2.5 seconds of pedalling.

[The bicycle controller](../../../src/simulation/WorldBike.ts#L938-L999) now checks the surface under and ahead of each wheel when the usual face check misses. It discounts the grade, limits the lift and accounts for the current height of the tyre. This is a browser physics workaround. The [corner test](../../../tests/browser/bike-kerb.spec.ts#L118) now clears the kerb, travels over three metres and regains tyre contact. Wall impacts, closed kerbs, both skatepark bowls, slopes and airborne momentum still pass their checks. The original vehicle contact and any later scripted hold are separate events.

## Recovering a driving order

**O08.** A driving task with vehicle −1 used to end immediately if its companion was on foot. The [new test](../../../tests/browser/script-bike-rider.spec.ts#L200) observed an undefined boarding target with a free BMX in the scan. [The scanner](../../../src/ped/nativePedScanner.ts) now compares live positions without reordering the saved scan. The [mission runner](../../../src/simulation/ScmMission.ts#L4237-L4262) keeps the destination while the actor walks to the seat, boards and starts the vehicle. The test checks that the rider drives over five metres toward the assigned point and that the player's closer bike stays occupied.

For a coordinate task with no requested model, the actor takes the existing walking route if there is no free vehicle or the seat is lost during the approach. Both tests check the original target and actual walking progress. The chosen browser behavior limits the search to usable, unoccupied driver seats. Creating a requested vehicle model when no seat is available, taking an occupied seat and recovering from a wrong passenger seat remain open. A temporary vehicle action alone does not start a vehicle search.

Reference paths include [first and subsequent driving subtasks](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexCarDrive.cpp#L68-L137), [nearest scanned vehicle](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexEnterAnyCarAsDriver.cpp#L18) and [the destination fallback](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexDriveToPoint.cpp#L17-L19).

An early test put the destination east of the cul-de-sac and required immediate eastward travel. The rider boarded, retained the destination and rode west along the road. The replacement test uses a destination on that street. Whether the initial detour ultimately reaches the eastern point is unverified.

## Chase replays

The [driver](../../../scripts/research/keyboard-ride.mjs) started fresh Chrome sessions. Keyboard input covered the trip from the alley. Touch runs staged travel to the house, then used touch controls at 844 × 390. The driver knows the route and deliberately skips supported scenes. It did not alter health or move the rider through a chase checkpoint. Traffic and input timing varied. These runs establish that completion is possible. They do not estimate the completion rate on a physical phone.

| Run | Changes present | Midpoint health | Last health | Result |
|---|---|---:|---:|---|
| keys-family | Vehicle class | 69.51 | 64.43 | Passed |
| touch-class | Vehicle class | — | 57.83 | Stopped the replay after the companion jammed for eight seconds and the distance hold left the player waiting at the checkpoint |
| touch-class2 | Vehicle class | — | 0 | Player trapped at the corner |
| touch-edge | Vehicle class and kerb | 49.18 | 49.18 | Passed |
| touch-edge2 | Vehicle class and kerb | 49.18 | 33.93 | Passed |
| touch-edge3 | Class, kerb and companion recovery before the scanner refactor | 34.46 | 6.02 | Passed after two falls on the outward leg |

No sampled subsystem faults or abandoned threads occurred in any of the six runs. All three touch runs after the kerb fix also recorded zero skipped world commands.

[The replay script](../../../scripts/research/keyboard-ride.mjs#L125-L127) now records skipped world commands alongside abandoned threads and subsystem faults. The first three rows predate this instrumentation. An empty list cannot rule out partially implemented commands. See the [initial mission checks](mission-rechecks.md) for scene transitions, interrupted missions and remaining gaps.

### What still needs work

The third phone replay fell twice before the midpoint and recovered both times. The final approach alone cost over 28 health. [The existing calculation](../../../src/simulation/Simulation.ts#L445-L450) depends on which script heads the active list, as in the [PC reference](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PedDamageResponseCalculator.cpp#L118). The replay observed both INTRO1 and DEALER there. I left that behavior intact. Traffic interactions, the pace of the pursuit and visibility of the companion when the group splits merit further testing.

### Verification

Across three overlapping runs, 71 distinct Playwright cases passed without retries. These covered terrain and bicycle movement, rider tasks, seat ownership, opening input, phone driving, interruption and vehicle class. The final scanner change was exercised in the last 23-case group. TypeScript and the production build passed. Vitest reported 19,775 passed and 51 skipped. The build still warns about large chunks and modules loaded both statically and dynamically. Some browser tests logged terrain warnings during repositioning.

Run from the repository root with the game served on port 5331. Choose fresh labels to retain earlier measurements.

```sh
node scripts/research/keyboard-ride.mjs 5331 fresh-keyboard --health
node scripts/research/keyboard-ride.mjs 5331 fresh-phone --touch --health
```
