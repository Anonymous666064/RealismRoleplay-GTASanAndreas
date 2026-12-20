# Loading the first chase · December 16

## Moving while the screen was black

At `04857156`, holding W for about 1.5 seconds while the chase recording was delayed moved the player **6.37 m horizontally**. The screen stayed fully black. The mission waited at INTRO1 offset 2533 throughout. The game clock advanced from tick 1249 to 1341. The player moved from (910.780, −1075.260) to (907.953, −1069.554). This reproduces the input window seen in the [earlier rides](passenger-and-escort.md). It does not establish that a mission was awarded early.

The script clears INTRO1B at offset 2359. [Cutscene cleanup](../../../src/engine/ScmGameCommands.ts#L1388-L1403) returns control, which some other missions need. The script requests car path 201 and invokes `LOAD_ALL_MODELS_NOW` at offset 2448. It then polls the recording and three models before taking control away again. The browser had continued playing during that wait.

The [PC command](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/ObjectCommands.cpp#L126-L130) suspends the timer around [the streaming queue](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Streaming.cpp#L1031-L1053). The browser has to remain responsive while it waits for network I/O.

At `20704b8c`, [mission loading](../../../src/simulation/ScmMission.ts) suspends the script pass when requested [recordings](../../../src/simulation/scriptCarRecordings.ts) or [animation blocks](../../../src/engine/ScmAnimBlocks.ts) are still pending. [The main loop](../../../src/main.ts) holds simulation and sound, then keeps movement disabled until the next script step. The script retries the same instruction. Ready resources need no wait. This covers those two queues. General model streaming still has gaps.

* The [delayed download test](../../../tests/browser/intro-recording.spec.ts) stages the trip to the house and skips both films. During the delay the script stayed at 2448 and both position and tick were unchanged. Path 201 then played and was released before the bicycle handoff at 7051. An interrupted download also recovered via Resume.
* In a 667 × 375 emulated viewport a held load initially drew 56 world frames before the notice appeared. The redraw limit reduced this to three in each repeat. The notice now sits above the mission title and disappears after loading.
* The [combined load test](../../../tests/browser/script-load-scene.spec.ts) checks that another script stays suspended and that a player pause survives completion of both requests.

## Touch and save replays

The [touch driver](../../../scripts/research/keyboard-ride.mjs) ran with `--touch --full --compact --regroup --health --incidents --pass-traffic --ryder` and large controls at 667 × 375. It started New Game, used explicit Skip taps, rode the route, entered the house, left and activated Ryder at 425.6 seconds of game time. It earned one pass and started INTRO2 with 56.84 health. The trace reported no abandoned threads, skipped world commands or subsystem faults.

The ride still had two falls, at a newsstand and a traffic light. The driver remounted both times. The friendly marker got up to 124.4 m away on the return leg. This driver knows the route. A first-time player could lose the group.

[Replaying those two approaches](bike-object-contacts.md) reproduced the fall at the traffic light and exposed a camera problem. The newsstand replay left the rider mounted.

A separate [assisted replay](../../../tests/browser/mission-sweep.spec.ts) with `SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1` passed in 9.6 minutes. It completed INTRO2 and SWEET1, checked the saves and reloads, and launched SWEET1B from the original contact. Story progress, tags, respect, cash and the bedroom pickup survived the second reload. The mission driver can reposition the player. This run verifies progression independently of steering difficulty.

## Effects and startup

The [fixed clock check](../../../tests/browser/fixed-clock.spec.ts) caught world effects advancing by 100 ms after only 50 ms of simulated time. Effects now use completed simulation steps, including zero when there is no step.

At `d5e79f1b` the [pedestrian sample test](../../../tests/browser/walker-effects.spec.ts) with 32 pedestrians over 120 calls counted one list and 32 sample objects, down from 120 lists and 3,840 objects. Moving pedestrians still updated, removed pedestrians disappeared and the player sample survived. [Splash tracking](../../../src/simulation/fx/WorldFx.ts) also stopped allocating a set of live keys every frame. These are allocation measurements. Phone frame rate and battery impact remain unmeasured.

The build at `/web-gta/` passed with chunk size warnings. All nine [menu and load records](entry-page.md) matched between development and local production preview, including New Game and loading slot 4. The public deployment was not changed or tested. Vitest passed 20,072 checks with 51 skips. Focused browser runs passed 65, 28, seven and 14 checks respectively as changes landed. The sets overlap.
