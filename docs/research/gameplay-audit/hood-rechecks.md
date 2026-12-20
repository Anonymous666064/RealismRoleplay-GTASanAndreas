# Cleaning the Hood and opening controls

December 15, 2026 · [Selected observations](hood-rechecks.json) · [Opening audit](opening.md)

## O18 and the fence

A direct launch of Cleaning the Hood with every cutscene enabled exhausted a 650 second budget. At sample 1,273 the script was still waiting at relative offset 8081. The player kept going back for Ryder on the way to the den. No command had been skipped or abandoned. The pass counter, story stage and respect were all still zero.

The [earlier fix](ride-replay.md) made the forced follow order at byte 512588 work. It also matters **which task receives that order**. [Issuing an order](../../../src/simulation/WorldPedestrians.ts#L5463) selects the gang follower. The limited formation task could plan a route around a barrier, but the gang follower steered straight at its formation slot. In the staged mission, Ryder ran into the wooden fence at (2274.56, −1648.50). Collision reports named `dyn_f_wood_2`. Ryder stayed there as the player moved away.

The mission itself then changes the objective. At 527201 it checks whether the pair are within 30 units on each horizontal axis and 8 vertically. Outside that box, the script removes Ryder from the group, clears his tasks and directs the player back. The tighter check at 527391 requires 10, 10 and 8 to regroup. The dealer scene can set local 47 at 518346 even when the two characters are close. The [mission regression](../../../tests/browser/script-sweet1b-flags.spec.ts) waits for that initial regroup to finish before it tests the walk.

[Gang followers](../../../src/simulation/WorldPedestrians.ts#L7986) now use the [shared pedestrian route](../../../src/simulation/WorldPedestrians.ts#L6306). Intermediate waypoints steer the actor around obstacles. On the last leg the actor aims at the current slot, so a small movement by the player doesn't leave a stale endpoint. Slot selection, pace, stay orders and both script thresholds are unchanged. The [PC hooks](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexGangFollower.cpp#L5-L18) leave this task unreversed. The web route is an implementation choice.

In an isolated before and after comparison, both runs started the companion at (2283.27, −1645.80), advanced only the player west at 5.8 units per second and kept the always-follow order. Previously the companion was still at the fence after 16 seconds. With routing, he passed south of it and caught up within five units. The [normal browser test](../../../tests/browser/script-group-follow.spec.ts) and the longer mission fixture share a [42-unit walk](../../../tests/browser/fenceApproach.ts) with a check for losing the group en route. The fixture additionally stages the dealer and den encounters, enters the interior, returns outdoors and checks the reward.

## O19 and the solid door

The next direct launch got through the fence and into area 5. At sample 1,472 the thread still waited at byte 524838. CJ stood near (311.50, 1119.81) and Ryder at (315.90, 1119.77). Both door histories recorded LACRAK, but neither the reward nor the story increment had occurred. The sweep said the player was at the exit while still 8.4 units from it.

There were three distinct problems.

1. **The player could not push the back-room door open.** The wall around x = 311.98 includes a gap filled by `gen_doorint04`. The game data assigns this door collision response 6. [PC object setup](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/ObjectData.cpp#L196-L210) disables translation and distinguishes a free hinge from the initially locked response 7. [Script doors](../LOCKED_SCRIPT_DOORS.md) already had hinges. Placed doors still used fixed scenery collision.
2. **A follower could miss a narrow opening.** The route planned around the wall but the seek advanced to the next point a unit early. A second failure appeared immediately after spawning. One trace measured the feet at 1083.777 during planning, then 1082.908 after settling. A cached straight path survived because the leader stood still. [The shared seek](../../../src/simulation/WorldPedestrians.ts#L6306) now honors the interior planner's 0.18-unit waypoint radius and rechecks a route after an area change or a change in floor height. In the staged approach the companion crossed x = 316 in 3.5 game seconds.
3. **The test driver guessed the wrong route.** Before checking the exit it tried walking toward an outdoor objective from indoor coordinates. The straight line from the back room to the exit also crossed a gap in the floor. [The driver](../../../tests/browser/missionBot.ts) and its [regression test](../../../tests/mission-sweep-targets.test.ts) now use the shared interior route for the exit and report blocked steps separately. A replay from the precise stall point returned outdoors after six short steps and the assisted marker placement.

The [scene](../../../src/simulation/nativeScene.ts) keeps the placement's original colliders and visual together. [The controller](../../../src/simulation/characterMovement.ts) applies a turn only after a sweep hits a registered swing door. [Script and map hinges](../../../src/simulation/doorHinge.ts) share travel stops, spring and sleep logic based on the existing adapter and [PC object processing](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Object/Object.cpp#L296-L334). The map door cannot receive a loose prop's linear push. Its own frame mesh previously caught the panel near 32 degrees. The solver now excludes world mesh forces on these hinges, retaining character collision and the angular stops. This approximation could let a panel clip another nearby mesh. The controller pressure is authored. Automatic activation is limited to interior response 6 placements.

[The browser regression](../../../tests/browser/interior-swing-door.spec.ts) places the player on either side in turn, uses W to cross, verifies rotation, a stationary pivot and return toward the closed angle, then waits for a companion to follow from the back room. This passed three times in fresh profiles after the floor change fix. [Scene checks](../../../tests/native-scene.test.ts) cover idle hinges and the distinction between response 6, response 7, ordinary scenery and outdoor placements. This is independent of the [ambient occupant switch](opening-recovery.md#o19-and-room-occupants), which remains open.

## Full replay

**Pass confirmed.** The next run finished at sample 1,031. The mission registered `SWEET1B`, raised respect by three, advanced the pass counter and story stage once each, left cash unchanged and restored control outdoors with zero wanted stars. The report recorded zero skipped or abandoned commands, terrain warnings, page errors or fallback teleports.

| Run | Last sample | Script result |
|---|---:|---|
| Before gang routing | 1,273 | Still running on the walk to the den |
| With gang routing | 1,472 | Still running inside the back room |
| With working map hinges and the bot exit correction | 1,031 | Passed with the scripted reward |

Ryder and the player were both in area 5 with LACRAK recorded at 407,433 game ms. Both were back outdoors and grouped at 449,133 ms. This time the player finished the encounter near the front door. The independent back-room runs demonstrate the more difficult exit. The full replay began before the final waypoint radius and floor change corrections, which passed the separate three-run browser test. Nine script peds still had collision waits in the return-trip log. [Tracking those nine actors](scene-input-rechecks.md) confirmed they were removed within five game seconds of passing and exposed an area filtering bug while they waited.

The strict sweep launches mission 14 directly and keeps cutscenes. Its bot assists movement and encounters, including short on-foot placements and the last step at the door. The teleport count covers a separate fallback. This run cannot establish continuous play from the previous mission or unassisted completion on a phone.

## Opening controls

* **First chase.** On a touch BMX, the instruction at 464177 (`INTRO2D`) named Fire while the available control was Bunny hop. [Control names](../../../src/assets/gxt.ts) now use the same bicycle check as the button list. [The phone test](../../../tests/browser/touch-bmx.spec.ts) runs the original instruction, switches input devices and performs the hop. The other seven [A11](basics.md#a11--several-early-prompts-still-use-the-desktop-control-scheme) fallbacks resolve to touch names or arrows. Their presence in the fallback table alone doesn't establish a gameplay failure.
* **Ryder.** The stats lesson at 484694 (`FUDHLP3`) asked for a hold, but the HUD never read the display switch. Hold Tab, the controller's left shoulder or the lesson's Action button while on foot. After the touch lesson, hold the clock or cash display. Releasing or cancelling the hold restores the radar. The readout has its own touch binding so it cannot trigger a pickup.
* [PC input](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.cpp#L1051-L1067) separates a held display from a pickup press. [PC HUD](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Hud.cpp#L346-L356) alternates stats and radar on foot. The [web panel](../../../src/ui/VitalStats.ts) uses six stored attributes and the current aiming state. Its appearance and the calculations behind individual attributes have not been matched against a native capture.
* [Browser checks](../../../tests/browser/vital-stats.spec.ts) run the original lesson, disable and restore the switch with the seven-byte commands at 798357 and 803244, change stamina, mount a BMX, disconnect a controller and cancel a touch. Chromium phone viewports were 568 × 320 and 844 × 390. A physical device remains untested.

## Westbound junction

The Ryder and Tagging Up Turf sweeps sometimes paused near (2239, −1651). The [junction probe](../../../scripts/research/ganton-junction.mjs) placed the same model in fresh sessions. It never changed traffic light timing.

| Setup | Observation |
|---|---|
| Lane heading 75°, hold W | Crossed x = 2205 in 3.60 game seconds without a contact. |
| Same lane, normal scripted driving | At x = 2242.99 the driver braked at a red light. Speed was zero and the brake was fully applied. The car resumed on green and crossed in 13.07 seconds without a contact. |
| Heading 90° from (2272, −1651.4), hold W | The first contact was a lamp post after 2.12 seconds. The car left the lane and stopped against scenery while gas remained at 1. |

[PC traffic light checks](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TrafficLights.cpp#L26-L108) depend on the navigation link and light direction. Timing and nearby traffic vary. These cases distinguish three behaviors at the same junction. They can't explain every earlier pause. No traffic rule changed.

## Reproduce

Run from the repository root with installed game data and the project's Node version. The last command needs a running local game server on the indicated port.

```sh
npx playwright test tests/browser/{interior-swing-door,script-group-follow,touch-bmx,vital-stats}.spec.ts --workers=1 --retries=0
SWEEP_FULL_SWEET1B=1 npx playwright test tests/browser/script-sweet1b-flags.spec.ts -g skipping --workers=1 --retries=0
SWEEP=14 SWEEP_REQUIRE_SWEET1B_PASS=1 SWEEP_FULL_CUTSCENES=1 SWEEP_SECONDS=750 SWEEP_ACTIONS=1 SWEEP_REPORT_PATH=artifacts/hood-replay.json npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
node scripts/research/ganton-junction.mjs 5331
```
