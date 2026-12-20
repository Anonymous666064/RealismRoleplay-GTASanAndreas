# Recovery after death or arrest

These are the baseline findings. [The latest D04 and D10 checks](opening-recovery.md) include eight hospital visits and a continuous walk back from the station. See [the recovery changes and eight replays](core-rechecks.md#death-arrest-and-saves) for current results.

[Audit overview](README.md) · [Opening missions](opening.md) · [Replay samples](recovery-traces.json) · [Browser probe](../../../scripts/research/restart-gameplay.mjs)

These Chrome runs use web revision `355ac3c` with the published world. They start in fresh contexts, skip PROLOG1 and use the original tutorial BMX unless noted. A staged event isolates the restart path. Timings are simulation milliseconds at sampled frames. A missing field means the run did not record it. PC comparisons use the pinned reconstruction, without executing the original game.

## D01 · CJ can pay the hospital bill and stay on the BMX

**High impact, reproduced under accelerated hunger.** Mount the tutorial BMX with F. Set health to two and both fat and muscle to zero. Advance the clock one hour at a time with a browser update between jumps. Leave the final two points of damage to the game's hunger logic. In this run health reached zero after 48 staged hour changes following the opening. Hunger depends on previous clock changes as well.

At 11,817 ms the game had recorded a hospital visit. At 16,750 ms it restored 100 health and charged $100. The restart coordinates pointed at the hospital near (2027.77, −1420.52), but CJ was still at (2246.51, −1263.09) on bike 1024. After pressing W he moved on the same bike. The threshold, clock and health were staged. The BMX, fee, recovery and movement used the normal game paths.

| Scenario | First recovered sample | Outcome |
|---|---:|---|
| Hunger on the BMX | 16,750 | Still mounted in the alley |
| Direct assignment of zero health on the BMX | 12,633 | Same symptom. A diagnostic shortcut used in some tests |
| Normal death routine on the BMX | 16,617 | Dismounted at the hospital |
| Hunger on foot | 17,450 | At the hospital |
| Hunger in a staged model 492 car | 18,383 | Out of the car at the hospital |
| Normal death routine in the same car model | 14,450 | Out of the car at the hospital |

Each charged $100 against the initial $350. The on-foot and car controls narrow the observed failure to the tested bike path. Other ride types need individual checks.

[Hunger damage](../../../src/main.ts#L5549) subtracts health directly, as in [the PC hunger routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlayerInfo.cpp#L452-L467). It does not start the four-second timer that [killPlayer](../../../src/simulation/Simulation.ts#L445) sets. In the browser, [the riding loop](../../../src/main.ts#L6022) releases the bike when [the timer expires](../../../src/simulation/Simulation.ts#L1101). A timer already at zero bypasses that callback. [The host restart](../../../src/main.ts#L2706) explicitly releases the bike for a scripted reset. [The PC restart](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L585-L603) detaches an occupied player during recovery.

**Regression check.** Release the rider on every recovery path, including one with a zero timer. Verify the rider handle, occupied flag, camera, terrain and actual player position after the fade. A check of the restart coordinates or restored health alone would pass this failure.

## D02 · Pending checkpoint credit survives both recovery paths

**Controlled state comparison.** After mounting and dismounting, set stat 176 to seven and career stat 177 to zero. Seven is a diagnostic value. For the hospital case set health to zero. For the arrest case stage a two-star arrest on foot. The hospital charged $100 and the police station charged $200. Both visits left seven pending, zero career. Calling the script's reset handler in the same initial state cleared the pending seven without charging a fee.

[The PC recovery routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L407-L415) resets the pending stat. [The script handler](../../../src/simulation/ScmMission.ts#L1665) does so in the web game, while [normal recovery](../../../src/main.ts#L2686) omits it. [The checkpoint writer](../../../src/simulation/Progression.ts#L377) adds pending credit to career totals. Verify that saving after recovery cannot count pre-restart progress.

## D03 · Shop and message cleanup depends on how the player returns

I loaded the BARBERS shop, queued a 60-second INTROB brief, set HELP21 as permanent help and set the two drunkenness fields to 65 and 34. This tests the state cleanup independently of whether a particular mission removes these values first.

| Field at first recovery sample | Hospital | Police station | Script reset |
|---|---|---|---|
| Loaded shop | BARBERS | BARBERS | BARBERS |
| Front script brief | INTROB | INTROB | Empty |
| Help buffer | HELP21 | HELP21 | HELP21 |
| Drunkenness and fade | 65 and 34 | 65 and 34 | 0 and 0 |

[The regular host callback](../../../src/main.ts#L2664) clears a HUD string. The [message queue](../../../src/engine/ScmMessages.ts#L67), [help buffer](../../../src/engine/ScmMessages.ts#L128) and [shop state](../../../src/engine/ScmShopping.ts#L174) have separate clear operations. [The PC death and arrest prelude](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L602-L616) clears messages and help. [The shared restoration](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L357-L415) resets intoxication and removes the loaded shop. [The PC script reset](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L315-L329) has a different prelude. The help comparison for that third column is a control.

These are confirmed residual values. The visible effect depends on subsequent scripts and the host renderer. For example, HELP42 later replaced HELP21. A test should check the state before new help overwrites it and separately verify the rendered text.

## D04 · Eight deaths leave the maximum-health stat unchanged

Using the normal death routine on foot, hospital visits increased to eight. Cash went from $350 to $250, $150, $50 and then zero, with no negative values. The maximum-health stat remained 569 and the player maximum remained 100.

[The PC death check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L357-L364) calls [UpdateStatsOnRespawn](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L682-L692). The published `data/ar_stats.dat` has threshold 5 and value 10. A counter starting at zero passes the strict greater-than check on death seven. The web host has no corresponding counter or call. The PC reconstruction adds a positive value through [IncrementStat](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L516-L530) while requesting a decrease message. Verify the signed change against retail before choosing a direction.

## D05 · Saving after recovery loses visit history and awards stale credit

**Confirmed through a menu save and reload.** In three fresh profiles I used [the free-roam setup](../../../tests/browser/freeRoam.ts#L5), staged seven pending points with career credit at zero, and set a one-use restart near the Johnson house. The override kept the porch within the loaded area. I placed CJ at the door and the disc, selected Save checkpoint and reloaded the page. The game ran its own recovery, entry transition, save and load code. These are isolated saves with the opening terminated, separate from the [story checkpoints after Ryder](opening.md#saving-after-ryder-and-after-tagging-up-turf).

| Replay | At the save menu | After loading the same slot |
|---|---|---|
| One death | 1 hospital visit | 0 hospital visits |
| One arrest | 1 arrest | 0 arrests |
| Prior history and another death | 3 arrests, 5 hospital visits, 17 days passed, 8 safehouse visits | 0 arrests, 0 hospital visits, 1 day passed, 0 safehouse visits |

The third profile began with 3 arrests, 4 hospital visits, 17 days and 8 safehouse visits set explicitly. It still showed the reset values two seconds after reload. All three saves advanced the clock six hours from weekday 4 to 5 across midnight. The last profile lost the accumulated days even though the weekday survived. In each run, pending credit went from seven to zero at confirmation and career credit went from zero to seven. **The seven survived reload in all three runs.** This verifies the consequence of D02, including after an arrest.

Two defects warrant separate tests.

* **Visit accounting.** Safehouse visits did not increase at confirmation. [The PC save prelude](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GenericGameStorage.cpp#L172-L185) increments stat 136 before passing time. Check [the web save effects](../../../src/simulation/nativeSaveEffects.ts#L5) and [the confirmed save path](../../../src/main.ts#L2211). Verify one increment on success and none on cancellation or failed writes.
* **History persistence.** [The PC stat save and load](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L714-L738) include the integer stat table. [The web record](../../../src/simulation/Progression.ts#L378) selects individual fields. Check IDs 133 through 136 together, including a save that crosses midnight. The [clock follower](../../../src/engine/ScmGameState.ts#L238) can increment days on a weekday change. A final value of one alone cannot establish that previous history was loaded.

## D06 · A script lock can survive recovery

**Isolated script sequence.** The `free-opcodes` run executed the original seven-byte instructions at 277448 (INTRO, control off) and 2210113 (CASINO6, set CJ's health to zero) with live game globals in a fresh free-roam session. These were combined for this test. Neither story mission was run through that sequence.

After recovery, the player had 100 health, normal game state, a clear screen and a grounded position. The pad still indicated a safe player, mission control was false and the script-side damageable flag was false. The simulation's own damageable flag had already become true. Holding W for 1.3 seconds moved CJ **zero units**. Executing the control-on instruction from 281601 and holding W for the same duration moved him 5.70 units. The unlocked control moved 5.70 units after the same death. A separate run setting only the world control switch moved zero before release and 5.50 after release.

[The command](../../../src/engine/ScmGameCommands.ts#L349) updates several layers at once. [The host reset](../../../src/main.ts#L2691) restores damageability but [the input gate](../../../src/main.ts#L2768) still reads [the mission switch](../../../src/simulation/ScmMission.ts#L2526). Compare the [PC control reset](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L615-L628). Verify the coordinated release before a new script takes control. The hospital tutorial below intentionally takes it again. No frequency estimate for unassisted play follows from these staged inputs.

## D07 · Two opening restrictions that can look like failures

* **Hospital tutorial.** After the first on-foot visit in `recovery`, the first samples with HOSP_1, HOSP_2 and HOSP_3 were at 21,800, 29,867 and 37,917 ms. Control returned by 45,983 ms. MAIN at 92312 disables control. It displays each help message for eight seconds at 92386, 92402 and 92418, sets global byte 476 to one and restores control at 92461. The three pauses match the script. Do not remove this sequence when testing D06.
* **Early house access.** INTRO disables CARLS at 283524. INTRO1 includes two enable calls at 473051 and 473561. In `save`, after the bike tutorial and an overridden restart near the house, CJ stayed in area zero through the five-second porch sample. In the free-roam controls the door admitted CJ. A preliminary long-distance placement was excluded because the ground lookup was unchecked and the host recorded invalid zone queries. Another setup entered INTRO1. The published probe checks the floor and uses a nearby override for the house controls.

## Source review and remaining comparisons

I reviewed [nativeGameLogic.ts](../../../src/simulation/nativeGameLogic.ts) lines 1–298, [nativeRestart.ts](../../../src/simulation/nativeRestart.ts) lines 1–99, [nativeHunger.ts](../../../src/simulation/nativeHunger.ts) lines 1–46 and [nativeSaveEffects.ts](../../../src/simulation/nativeSaveEffects.ts) lines 1–7. The host, simulation, scripts and checkpoint system were traced at the linked locations. The four files account for 450 lines. All 34 related unit tests passed across native restart, native game logic, save points, initial commands, trip skip and hunger. These tests do not cover the combined browser cases above. Manual inspection does not establish runtime parity on every branch.

* **D08 · Arrest dialogue selection is disconnected.** [The state machine](../../../src/simulation/nativeGameLogic.ts#L279) requires a random callback, which [the browser adapter](../../../src/main.ts#L2682) deliberately omits. [The PC implementation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L704-L711) chooses a generic or numbered line off mission. Check selection separately from sound availability. This is a source finding.
* **D09 · Trip skip timing differs between references.** At the exact three-second deadline [the web implementation](../../../src/simulation/nativeGameLogic.ts#L242) waits, as required by [the current test](../../../tests/native-trip-skip.test.ts#L25). [The PC reconstruction](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L843-L848) waits only while time is less than the deadline. The pinned [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa) compares time at 0x1001adab8 and skips the move on unsigned lower or equal at 0x1001adabc. Its SHA-256 matched [the pinned hash](../../../scripts/content/lib/ios-executable.mjs#L7). This is a one-tick reference difference when time lands exactly on the threshold. Confirm the retail PC behavior before changing the test.
* **Restart selection control.** The [web lookup](../../../src/simulation/nativeRestart.ts#L69) and [PC lookup](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Restart.cpp#L86-L178) prioritize a single-use override, then the mission query point and extra station radius before the city-gated search. D01 selected the same hospital as the successful control. The stale seat is the relevant difference.

## D10 · The station tutorial outlasts the walking test

A fresh [opening run](opening.md) ended with the driver trying to walk toward the old bike while the camera showed the precinct. The screen alone cannot establish an arrest. MAIN creates an information pickup at 56428 and checks it at 92686. That check asks about the pickup, without testing arrest history.

In the independent `precinct` run the [restart probe](../../../scripts/research/restart-gameplay.mjs) staged an arrest after riding and dismounting in the alley. The game counted one arrest and reduced cash from $350 to $150. CJ walked 5.50 units during a 1.3-second W press before the sequence began. The [samples](bmx-reverse.json) show the following sequence.

| Simulation time in ms | First observed state |
|---:|---|
| 21,617 | BUST_1, control off |
| 29,683 | BUST_2 |
| 37,767 | BUST_3 |
| 45,800 | BUST_4 |
| 53,867 | Help cleared, control on |
| 55,067 | A new W press moved CJ 4.91 units |

MAIN turns control off at 92714, waits 8,000 ms after each message, then turns it on at 92867. A [20-second walk timeout](../../../tests/browser/introTutorial.ts#L12-L30) can expire during that sequence. Treat this as a recovery case for the test driver. The staged run showed the game returning control as scripted. [Two additional station tests](collectibles.md) reproduced the full tutorial after reloading, with zero arrests.

## Reproduction

Run Vite on port 5331 with published assets. From another terminal run [the probe](../../../scripts/research/restart-gameplay.mjs) once per mode. The [sample index](recovery-traces.json) includes observations selected from 1,482 samples over 20 runs. The additional precinct run is recorded [separately](bmx-reverse.json). Two additional repeat checks with the final probe reproduced the retained BMX seat and the incorrect career credit after reload. Selected samples are under `repeatChecks`, outside the 1,482 count. The raw trace and screenshots for each new run go under `artifacts/gameplay-audit/restart-<mode>/`. The runner records outcomes for diagnosis. Its exit status alone cannot tell whether the game behaved correctly.

~~~sh
for mode in alley roam riding timed hunger drain car-timed car-hunger sentinels arrest script repeat recovery precinct save free-save free-arrest free-history free-locked free-unlocked free-opcodes
do
  node scripts/research/restart-gameplay.mjs 5331 "$mode"
done
~~~

The alley, roam, riding and sentinels modes assign zero health directly. Timed, car-timed, recovery, repeat and the death-based save controls use the simulation death routine. The hunger modes and drain advance the clock. The three free-roam control checks use a one-use restart location near Grove Street. The two arrest modes stage a wanted level, a knockdown and a nearby officer. Each run closes its isolated browser profile.
