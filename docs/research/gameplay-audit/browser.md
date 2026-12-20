# Browser regressions and controls

Chrome with the repository's Playwright setup on the audited checkout. The main run used three workers for the parallel project. Isolated and modified replays below are additional evidence. A retry is another attempt at the same scenario. Several specs can fail for a single cause.

## Scope of the browser run

[The per-test results](browser-results.tsv) match every project, location and title in the Playwright listing for this checkout. The 45 skips have no gameplay verdict. The 27 cases that failed twice include shared setup defects.

| Project | Listed | First pass | Passed on retry | Failed twice | Skipped | Reported results including retries and skips |
|---|---:|---:|---:|---:|---:|---:|
| Parallel | 1,348 | 1,269 | 12 | 22 | 45 | 1,382 |
| Quiet | 65 | 60 | 0 | 5 | 0 | 70 |
| Total | 1,413 | 1,329 | 12 | 27 | 45 | 1,452 |

The first run stopped under heavy load after 914 results to isolate the opening replays. The remaining 434 parallel cases ran in batches of 198 and 236. The index uses the completed runs for three interrupted cases. A separate one-worker replay passed those three and both related parameter variants, covering the [Unity Station train](../../../tests/browser/script-mission-train.spec.ts#L462), [loader component](../../../tests/browser/script-moving-component.spec.ts#L4) and [three forklift configurations](../../../tests/browser/script-moving-component.spec.ts#L54).

The quiet project ran with one worker. A separate Ryder probe overlapped part of it, so timing-sensitive results deserve standalone controls. The [opening mission walkthrough](opening.md), [basic gameplay probes](basics.md) and temporary test variants below are outside these counts.

## Shared causes reproduced

### B01 · Developer lighting tools are hidden

Open the development build, enter the world and press Escape. The pause dialog exposes Map, Controls, Display and Audio. The Lighting button is inaccessible. This also blocks the imported-scene object definition workflow.

[The developer menu](../../../src/ui/developerMenu.ts#L3) appends the button to the first `.menu-options` element. [The first group](../../../index.html#L39) now belongs to hidden campaign actions. The ordinary menu is its next sibling at line 45. [local-lighting](../../../tests/browser/local-lighting.spec.ts#L14) and [models](../../../tests/browser/models.spec.ts#L451) both time out waiting for the same button, including on retry. Verify the button's parent and visibility on desktop and in an imported scene. Both failed scenarios passed with only the menu insertion target changed to `.menu-options:not(#campaign-actions)` in a temporary browser run. The developer tools are exclusive to development builds.

### B02 · Population fixtures cannot create their expected actors

[The roster setup](../../../src/simulation/WorldPedestrians.ts#L1997) requires zone data. [The creation gate](../../../src/simulation/WorldPedestrians.ts#L2034) also requires a populated roster when the zone exists. [Gang selection](../../../src/simulation/WorldPedestrians.ts#L3056) needs a resident model. The tests provide turf and a residency mask without the normal host initialization.

| Case | Reproduction | Temporary control |
|---|---|---|
| [gang-weapons](../../../tests/browser/gang-weapons.spec.ts#L3) | Expected at least three members. Received zero twice. | Provide `crowd.pedZone=()=>({zoneType:0,city:0,groups:[100]})` before updates. The rest of the spec passed twice. |
| [everyone-armed, themed case](../../../tests/browser/everyone-armed.spec.ts#L29) | Expected a nonempty group. Received zero twice and an instrumented replay found an empty population with no error. | Zone alone still failed twice. Also call `await crowd.applyPopulationTheme('ninja')` as the [host](../../../src/main.ts#L4579) does. Three of three passed. |

This establishes a setup problem before either test reaches its subject. Providing zone data also let the two recruitment cases, gang stare, passengers and pedestrian conversation pass in temporary copies. The gang hangout and pedestrian removal variants still failed. The hangout fixture supplies its own roster. The removal fixture waits for one civilian and needs at least three. Investigate those separately. Existing specs were left unchanged.

### B03 · Immediate culling after ambulance seat handoff

[The emergency crew spec](../../../tests/browser/emergency-fire-truck.spec.ts#L7) expects two matching medics at the exit positions in the ignition and wrecked-warning cases. Each failed twice with a count of one. The ignition case could also run long enough for the vehicle to become wrecked.

* An instrumented replay logged two exit callbacks. One sample saw both actors, then just one. A removal trace reached [the population filter](../../../src/simulation/WorldPedestrians.ts#L1980) with dead time zero. The removed actor was near (2478.04, 1667.56) and the player near (2495, 1687), about 25.8 units apart.
* [New actors](../../../src/simulation/WorldPedestrians.ts#L3147) start with zero retention time. Beyond the 25-unit threshold an offscreen actor can be removed immediately. Compare [PC population management](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Population.cpp#L715-L748) and [initial timer](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/Ped.cpp#L279).
* With the player moved to (2491, 1683) before dispatch and the same crew placement, both cases passed twice each. Separate the seat handoff assertion from retention testing. The threshold itself has reference support. Whether a transferred actor should inherit retention from its earlier state remains open.

## Cases needing a more specific assertion or trace

| ID | Case | Evidence and next check |
|---|---|---|
| B04 | [Pedestrian reaction](../../../tests/browser/combat-behavior.spec.ts#L11) | Expected flee, saw walk twice. Eight instrumented repeats found health 90, flee timer zero and retaliation timer 10 on the first sample. [The snapshot](../../../src/simulation/WorldPedestrians.ts#L1461) labels unmatched states walk. [The decision path](../../../src/simulation/WorldPedestrians.ts#L1010) allows retaliation. Pin the decision inputs and assert the selected reaction before inferring a gameplay regression. |
| B05 | [Stowaway](../../../tests/browser/desert9-opening.spec.ts#L184) | Both five-second waits for local 173 equal to 2 and selected item 46 expired. An instrumented repeat of the full spec passed in about 1.6 minutes. Record which half of the condition lags. A permanent mission block is unproven. |
| B06 | [Ambulance treatment](../../../tests/browser/emergency-ambulance.spec.ts#L45) | Initial attempt timed out after 150 seconds waiting for treatment. Retry reached it but the target was 0.773 units from the posed treatment point against a 0.5 limit. Trace the chosen target and moving pose on the same simulation step and follow through to recovery. |
| B07 | [Impound](../../../tests/browser/impound.spec.ts#L15) | Entry state remained null instead of seated for 60 seconds. Retry passed. Inspect the approach and cancellation reason. |
| B08 | [Gym](../../../tests/browser/interior-shops.spec.ts#L130) | No ambient interior walker was observed in 30 seconds. Retry passed. Log interior population readiness separately from the bench interaction. |

### B09 · Street character lifetime

The original [two tests](../../../tests/browser/ped-brains.spec.ts) failed before the script started. Both omitted the loaded model expected by [spawnDealer](../../../src/simulation/WorldPedestrians.ts#L3054). At `92f94a17` the [shared setup](../../../tests/browser/streetDealer.ts) uses a resident model and an eligible pedestrian path node. It also replaces an artificial circle of points in the [regional model test](../../../tests/browser/dealer-population.spec.ts). That test once found no actor on the circle. The output does not establish which placement check rejected the points.

A new test starts the real DEALER thread, then removes its character through the population manager. In the first run the script ended and the existence query returned false, but after six seconds the script pool still retained the character object. The script's own cleanup at 3913 clears its conversation and releases its buyer. It does not release the character in local 0.

The [mission adapter](../../../src/simulation/ScmMission.ts) now registers the reference for the same 1.5 second cleanup sweep as other street characters. The area query GET_RANDOM_CHAR_IN_AREA_OFFSET_NO_SAVE follows the same path. Neither query transfers ownership to the mission. At mission end [the pool](../../../src/simulation/ScmPedPool.ts) also drops failed spawns and missing actors without handing their bodies back to the world a second time. The [pool tests](../../../tests/scm-ped-pool.test.ts) cover a missing driver and a still-loading character.

Chrome passed all four checks together, including both releases, idle behavior, the reply prompt and the regional model selection. The test follows the created character's handle through the conversation. An earlier attempt with the first conversation in the table stayed inactive. The two [script attractor tests](../../../tests/browser/script-attractor-query.spec.ts) passed separately. These checks account for script references, not total browser heap size. They do not establish that a street character stayed active too long on the [opening ride](bank-drive.md#health-on-the-final-approach).

### B10 · Other retry-only failures

* [3D marker](../../../tests/browser/native-3d-markers.spec.ts#L6) measured 65 against a required value above 70.
* Two [motorcycle patrol cases](../../../tests/browser/patrol-car.spec.ts#L265) timed out waiting for a boolean transition in ten seconds.
* [Walking around a building](../../../tests/browser/ped-walk-round-building.spec.ts#L8) stopped at 1125.529 against a target below 1125.
* [Fire duration](../../../tests/browser/player-fire-five-seconds.spec.ts#L5) measured 6000.000000000043 ms against a strict upper bound below 6000. Track simulation ticks and wall time separately.

### B11 · Streaming can install a window after its support check fails

Across the first partial run the Vite log had 45 warnings about installing without confirmed support. Eight reported missing player support, nine missing vehicle support, 22 player obstructions and six vehicle obstructions. The separate staged INTRO1 replay also logged an occupied-vehicle obstruction. [The clearance check](../../../src/simulation/nativeSceneDestination.ts#L134) can reject a candidate. [The installer](../../../src/main.ts#L7637) intentionally keeps the current position and lets physics settle after retry limits. These warnings identify exposure. There is no same-frame evidence that a window change caused the BMX trap. Check displacement and grounded state over the next five frames before counting a warning as a defect.

### B12 · A roster change need not make a specific pedestrian visible

[Script zones](../../../tests/browser/script-zones.spec.ts#L205) failed twice at the final visibility poll. All the earlier roster writes were accepted and CJ moved over three units. The clock stayed at the expected 260 on the retry, but no visible `bmypimp` appeared within 30 seconds. The last assertion requires one specific model out of seven eligible ones. Isolate slot selection, model availability, spawning and visibility separately before assigning this to the roster logic.

### B13 · Six NPC car-entry tests can fail before entry starts

All six [traffic driver cases](../../../tests/browser/traffic-driver-reactions.spec.ts#L130) failed twice. Ten attempts timed out waiting for the first door check. Two failed while staging the existing driver. The initial condition matters for interpreting all six.

* [The fixture](../../../tests/browser/traffic-driver-reactions.spec.ts#L146) selects a road node at least 30 units away, creates a pedestrian near it and removes mission protection. In an instrumented empty-car repeat the pedestrian was offscreen 38.291 units away, population distance multiplier 1, retention timestamp zero, population clock 3.244 s. The approach was eligible. A removal trace reached [the population filter](../../../src/simulation/WorldPedestrians.ts#L1987) immediately with those same values and the 12-second door poll expired. This is also the mechanism in B03.
* In the occupied-car repeat [the seat operation](../../../src/simulation/WorldTraffic.ts#L219) saw a free seat but [canStepOut](../../../src/simulation/WorldCar.ts#L823) was false. Vertical speed was 3.723 against a maximum magnitude of 2.5. The fixture restores the car's sampled velocity after explicitly testing a moving vehicle. Loading the car and clips does not guarantee that the car has settled.

| Temporary change in a test copy | Result |
|---|---|
| Set the incoming pedestrian's `neededUntil` to the crowd clock plus 60 seconds | Empty-car entry passed. The occupied-car setup still failed. |
| Retain that pedestrian and wait up to six seconds for `car.canStepOut()` before staging a seated driver | Empty, locked and moving-away passed. All three cases involving an existing driver failed. The occupied case progressed through entry but could no longer find the former driver. |
| Keep the settling check and use `crowd.cameraKeepsPeds = () => true` instead of retaining only the incoming pedestrian | All three existing-driver cases passed, including the door locking mid-animation and a driver returning to the car. |

These controls change the test environment. They support separating offscreen retention and initial vehicle motion from seat transfer. The camera override affects the whole crowd and cannot prove that every failure had the same cause. Keep a separate test for how long a former driver remains in the world.

### B14 · Interrupted asset recovery reports no visible status

[The interrupted download case](../../../tests/browser/weapons.spec.ts#L6) received a null value in its 15-second status poll on both attempts. This leaves the recovery path unverified. Record request completion and status publication separately. The failed UI assertion alone cannot establish whether the asset was unavailable.

### B15 · Additional retries that passed

Two [respray arrivals](../../../tests/browser/sweet4-respray.spec.ts#L13) failed on their first attempt during severe machine load. Both passed on retry. [SYN6](../../../tests/browser/syn6-rpg.spec.ts#L17) exceeded a 120-second wait, [parallel parking](../../../tests/browser/traffic-parking.spec.ts#L11) failed to create the test car and [the seated traffic case](../../../tests/browser/traffic-seated-kills.spec.ts#L5) failed to establish its initial test geometry. All three passed on retry.

### B16 · Grove Street population test waits during the opening

**Rechecked December 16.** The [Grove Street test](../../../tests/browser/street-life.spec.ts) now enters free roam and moves to the street before looking for civilians. It passed twice alongside the isolated pedestrian test, which also needed a vehicle value for the new scanner. See [population timing](population-clock.md). The following describes the original sweep.

[The test](../../../tests/browser/street-life.spec.ts#L62) launches the story, then waits 45 seconds for at least three pedestrians. Both attempts reported zero. Neither reached the pause check. A temporary copy that called [endStoryMission](../../../tests/browser/freeRoam.ts#L5) immediately after clicking Explore passed in 5.4 seconds, including the pause and resume checks. This changes the starting scenario. Use explicit free roam to test normal civilian activity and keep a separate assertion for [INTRO population](opening.md).

The other three population failures in the quiet project, [passengers](../../../tests/browser/passengers.spec.ts#L3) and both [recruitment cases](../../../tests/browser/recruit.spec.ts#L4), also failed in a standalone run with one worker. The temporary zone controls in B02 passed all three.

### B17 · A stationary pedestrian can still report a walk state

The [channel drive test](../../../tests/browser/player-interactions.spec.ts#L36) flagged pedestrian 9 and then 10 on retry. Each track had eight samples a second apart at the same rounded position, (2437.12, 1589.49) or (2439.75, 1591.20) in browser x and z. Both shared the path target (2438.8, −1607.5, 25.5). Their gait and blocked timers fell to zero. The first track ended with a talking animation. An unmodified standalone rerun passed, as did two with additional group logging.

[The snapshot](../../../src/simulation/WorldPedestrians.ts#L1461) labels several activities as walking. [The group logic](../../../src/simulation/WorldPedestrians.ts#L7151) deliberately sets speed to zero while standing or facing a member. [The recorded tracks](pedestrian-traces.json) include the two original failures under `quiet`. In `phase2`, a group leader in the wander phase stayed still for a head scratch and resumed walking. The existing check correctly excluded this period.

**Confirmed false positive under controlled group behavior.** In `phase3`, a temporary copy set `window.__game.pedestrians().hangoutRandom = () => 0.6` after free-roam setup. This selects [the normal stand branch](../../../src/simulation/WorldPedestrians.ts#L2819) for a group of three. The unchanged stall assertion flagged all three members, IDs 7, 8 and 9. In all eight samples per person, the leader phase was stand, the snapshot said walk and the test marked them free of other activity. The group was following its task.

Record party ID, leader phase and movement intent alongside position. Exclude intentional stand and face phases, then verify that the group can resume walking. Keep a test for a blocked walker with positive movement intent. The original samples lack the leader phase, so the cause of those two failures remains open.

## Reproduction

~~~sh
PW_PORT=5298 PW_WORKERS=3 npm run test:browser -- --output=artifacts/gameplay-audit/playwright --reporter=list
PW_PORT=5313 SWEEP=102 SWEEP_SECONDS=140 SWEEP_REPORT_PATH=artifacts/gameplay-audit/mansion.json npx playwright test tests/browser/mission-sweep.spec.ts --project=parallel --workers=1 --retries=0
~~~

Use the first command on a free port, separately from the targeted probes. The sweep launches the mission with the repository's test harness. Inspect the JSON outcome even when Playwright reports a pass. [The main audit](README.md) distinguishes reached instructions from mission completion.
