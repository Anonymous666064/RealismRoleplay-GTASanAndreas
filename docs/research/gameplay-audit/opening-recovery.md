# Opening interruptions and character state

December 15, 2026. [Selected samples](opening-recovery.json) cover the interrupting tutorials, the full walk back, the health threshold and the doors used in the script test. All times are simulation time. Browser touch emulation leaves physical device handling unverified.

## Return to the first story marker

The [previous alley4 run](mobile-clock-rechecks.md) timed out while the station tutorial controlled the camera. Its original cause remains unknown. In a separate 844 × 390 replay I tapped Skip for the prologue, mounted the tutorial bike, dismounted and staged a two-star arrest with an officer nearby. The game deducted $200 and counted one arrest. All four BUST cards appeared. I used [a touch driver](../../../scripts/research/return-from-station.mjs) to follow a 189-node pedestrian route back to the house. The planned path measured 1,813.91 game units. No position, health or mission state was set on the way back.

| Observation | Result |
|---|---|
| First walking sample | 54.516 s at the station, $150, 100 health |
| First control change near the contact | 394.816 s |
| INTRO1 active | 395.416 s at the house, $150, 90.10 health, zero passes, story stage zero |
| Across 2,224 walking samples | No skipped world commands, abandoned threads, subsystem faults, hospital visits or second arrest |

The [short browser checks](../../../tests/browser/opening-recovery.spec.ts) stage the return at the marker after checking that control, the contact and radar have recovered. Death before boarding showed three hospital cards over 24 seconds. Arrest after dismount showed four station cards over 32 seconds. Both started INTRO1 with zero credit. This explains how a 20-second walk check can fail during the tutorial. Other reports of skipping still need their own traces.

## First frame of touch controls

On the 568 × 320 run, the first hospital card appeared at 26,366 ms. The old touch layer still showed foot controls until 26,400 ms and took an extra frame to restore them at the end. The prologue showed the same delay. [Input presentation](../../../src/main.ts#L5230) now reads the updated script and HUD state once per frame. The first and last frames agreed with the cinematic state in the second recording. [The help box](../../../src/style.css#L374) uses the same top inset as the cinematic border and reclaims space from hidden HUD elements. The first hospital card used two lines in place of four.

## D04 and repeated recovery

[PC recovery](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L357-L369) runs [the stat reaction](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L682-L692) on death. In the [mobile executable](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) ARM64 code at 0x1001ac36c calls 0x10026622c for nonpositive health. The comparison uses the previous counter and a strict greater-than threshold of five. Above stat 400 the code adds the positive row 25 value, 10, capped at 1,000, while the HUD direction indicates a decrease. The [shared recovery path](../../../src/main.ts#L2725) now calls [that reaction](../../../src/simulation/nativeStatReactions.ts#L40). Living resets leave the counter alone.

| Hospital visit | Stat 24 | Health ceiling | Refilled health |
|---|---:|---:|---:|
| 1–6 | 569 | 100 | 100 |
| 7 | 579 | 101 | 100 |
| 8 | 579 | 101 | 101 |

The seventh refill still uses the previous limit. The next recovery uses the new limit. [Stat tests](../../../tests/training-stats-save.test.ts) cover a second cycle, cutoff, cap and saved gain. The in-progress counter belongs to the session. [Browser coverage](../../../tests/browser/recovery-state.spec.ts) mixes scripted resets with timed recovery.

## O13 and sequence timing

The initial Ryder pickup at byte 482075 attaches a CIGAR prop created at 482053. Both pickup animation strings are NULL. The next instruction at 482116 separately requests SMOKE_RYD from SHOP. There is no named lift clip in this pickup to restore. The [speech context](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Enums/PedSpeechContexts.h#L367) at 486204 is the player's vomiting sound. Its return goes into the global at byte 10252. No later read of that global appeared in the remainder checked through byte 493500. The camera sequence includes a 4,500 ms wait. Missing audio is confirmed at the handler, but this site provides no evidence of an early pass.

A separate bug involved preparing task sequences. The [script adapter](../../../src/engine/ScmGameCommands.ts#L278) queues a pickup when the actor operand is −1. [13 of the 73 sites](opening-recovery.json) do so. The old adapter took the object while building orders. In the failing browser check, starting directly at step 2 had already given the player the object and disabled collision in skipped step 1.

[The sequence](../../../src/simulation/ScmMission.ts) now defers ownership and collision changes to the actual step. The player and NPC paths map a pickup and its optional clip to the same script step. A vehicle sequence also executes the pickup after exit. Compare the [PC step selection](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskComplexSequence.cpp#L103-L121). [Browser checks](../../../tests/browser/script-held-object.spec.ts) cover starting past the pickup, waiting 900 ms before it, leaving a vehicle and dropping the object. The [vending machine](../../../tests/browser/interior-shops.spec.ts#L106) still charged $1 and increased health from 50 to at least 80. Standalone pickup animation timing and exact hand contact within a clip remain open.

## O19 and assigned doors

At byte 521209 of Cleaning the Hood, the script supplies a point and a radius. The former NPC branch discarded both and needed the model to exist. A direct test before spawning completed raised ScmEntityPending. The former player query also used the entrance centre and angle for paired doors.

The [mobile handlers](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) at 0x100200a7c and 0x100200c9c resolve the nearest door and link the return side. The character receives the destination area and retains the original entrance when inside. Only the player resets the stack and applies the destination sky. The name comes from that record at 0x1002028c8. A paired door reports its own exit and heading in radians at 0x1002018bc. An unpaired door reports the entrance centre and zero heading at 0x1002029b8. A missing lookup safely yields empty history and zeroes in the browser. Native behavior on invalid input is uncertain.

The [door manager](../../../src/world/nativeEntryExits.ts) resolves the records. The [pedestrian pool](../../../src/simulation/ScmPedPool.ts#L153) keeps each area and door on the script handle while models load or change. [Ordinary transitions](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/EntryExit.cpp#L405-L411) clear the remembered door outdoors. [Followers](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/EntryExit.cpp#L550-L578) inherit it when successfully moved.

The [browser test](../../../tests/browser/script-entry-exit-history.spec.ts) used a stand-in NPC and the mission's coordinates. LACRAK led to area 5 and the player's CSCHP to area 15. The first record survived boarding and leaving a BMX, could be replaced and could be cleared independently. [Map tests](../../../tests/native-entry-exits.test.ts) cover multiple entrances to a shared interior. Playing the entire mission with Ryder and verifying ACTIVATE_INTERIOR_PEDS remain open.

## O19 and room occupants

The [mobile reference](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) dispatches command 0x084D at 0x1001fe5cc. The setter at 0x1002c688c stores one byte at manager offset 0x533a. The reads at 0x1002c25ec and 0x1002c2654 gate group setup and updates. The group needs an entrance and a completed path setup. Disabling the switch leaves the existing group intact and skips the occupant update. The [PC group layout](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Interior/InteriorGroup_c.h#L14-L35) identifies the house, shop and office branches. [Doorway population](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/EntryExit.cpp#L96-L110) has its own count.

The [door probe](../../../scripts/research/interior-occupants.mjs) ran with four fresh browser profiles. It placed the player at the indicated door after ending the opening script. In each profile the switch was off during entry, then turned on and off again. Samples were 3.3 seconds apart. The [recorded states](tagging-rechecks.json) count pedestrians with an explicit area matching the destination. The test house used the night access switch.

| Door | Area | Requested doorway count | Active procedural rooms | Area-matched pedestrians across all three samples |
|---|---:|---:|---:|---:|
| LACRAK | 5 | 2 | 0 | 0 |
| BARBERS | 2 | 0 | 0 | 0 |
| CARLS | 3 | 0 | 0 | 0 |
| SFHSS1 near (−1743, 1174) | 8 | 0 | 2, house | 0 |

The [web group manager](../../../src/simulation/nativeInteriorGroups.ts) tracks rooms and visibility. It lacks group occupant setup and updates. LACRAK's doorway request also did not result in two observed occupants in this run. Its spawn attempts can fail independently. No evidence here supports clearing all pedestrians or silencing the doorway fill with the room switch. A full Cleaning the Hood playthrough and comparison of room occupants with native play remain open.

## O20 and clearing the time scale

The [PC command](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/PlayerCommands.cpp#L293-L299) and [recovery](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L372-L374) both call [ClearDrunkBlur](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/MBlur.cpp#L45-L53), which [restores normal time](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Timer.h#L79-L80). The old browser wrote only the intensity and fade bytes. A previous speed change could persist into the next scene.

Both paths now use [the same setter](../../../src/engine/ScmPlayerInfo.ts#L57). The [mission test](../../../tests/script-resurrection-reset.test.ts) runs the instructions at 516726, 518363 and 526902. Starting at intensity 100 leaves speed alone. Both cleanup branches request normal time once. The [hospital check](../../../tests/browser/recovery-state.spec.ts#L36) starts at 0.75× speed and confirms a return to 1× after recovery. The [reference render function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/MBlur.cpp#L22-L30) has an empty implementation. The visual effect and decay remain unverified.

## A false failure at the restaurant

The [Cluckin’ Bell purchase](../../../tests/browser/interior-shops.spec.ts#L90) timed out twice before entering area 9. Door 11 spans X 2397.6394 to 2398.0208. The test placed the feet at Z 12.7131 over an unloaded doorstep. The player fell to Z 12.2003 before the world arrived. Collision recovery moved X from 2397.8301 to 2398.1831, beyond the marker. With the street already loaded, a walk from three units away entered the restaurant. The doorstep floor was Z 12.5469.

[The testing hook](../../../src/main.ts#L4981) now requests a collision hold for remote placements as mission teleports do. The unchanged restaurant test completed three consecutive purchases in 11.1, 11.8 and 12.0 seconds of wall time. The [shared placement method](../../../src/simulation/Simulation.ts#L358) synchronizes current and previous foot positions, the body, its next pose and the collider. The [stance test](../../../tests/crouch.test.ts) checks both the standing offset of 0.90 and the crouching offset of 0.65. These changes leave the map and trigger bounds intact.

## Verification scope

Type checking and the production build passed. Vite warned about chunk sizes and mixed static and dynamic imports. The full unit run passed 19,792 tests and skipped 51. Across targeted runs during these edits, 87 distinct browser cases passed. One unavailable-interior check was inapplicable with the published interior archive. The restaurant timeout above was reproduced independently and rechecked after correction. The opening mission retry used staged rendezvous. The two dealer scene checks exercised both skipping and playing that scene. This was a set of targeted runs across revisions, with no full browser sweep or hardware phone test.

## Reproduction

With the published world and Vite on port 5331, run the following from the project root.

```sh
node scripts/research/return-from-station.mjs 5331
node scripts/research/restart-gameplay.mjs 5331 repeat
npx playwright test tests/browser/{opening-recovery,recovery-state,script-entry-exit-history,script-held-object}.spec.ts --workers=1 --retries=0
```
