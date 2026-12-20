# Failing the first ride and loading a checkpoint · December 16

## What the rider saw

I ran three 667 × 375 touch replays in desktop Chrome. I staged the trip to the house and the return to its marker, skipped scenes deliberately and rode the first leg with the touch controls. After the rider crossed x = 1180, I sent a window blur, released the controls, waited 2.15 seconds, tapped Resume and applied lethal fall damage. The timing of the damage was deliberate. These runs measure interruption and recovery. They leave the risk of a fatal crash in normal play unmeasured.

| Run | Paused game time | Objective line after mission failure while health was zero | Rider during the fade |
| --- | ---: | --- | --- |
| Original | 64.766 s | “Get on the bike” in 21 of 21 samples | At the bike |
| Scheduler correction | 65.066 s | Empty in 21 of 21 | On top of the frame |
| Scheduler and seat corrections | 64.733 s | Empty in 22 of 22 | On the road beside the bike |

Each pause held the script position, frame, simulation time, rider position, bike and health steady. All three runs showed the three hospital cards, charged $100, restored control and started a new INTRO1 attempt with $250, zero passes and story stage zero. No abandoned thread or subsystem error appeared in the recovery samples.

### Repeating the failure and retry

The automated scenario stages the two bike meeting points and the walk to each marker. It checks that failure gives no pass or respect, a retry awards one pass and three respect points, the house tutorial returns the camera, and INTRO2 starts at its own marker. Both runs passed with Playwright retries disabled. The second run saved in the house and reloaded before visiting the next marker. The saved attempt count, pass, story stage, tutorial state and respect all survived. To repeat that run from the project root, use the command below.

```sh
SWEEP_STAGED_INTRO1=1 SWEEP_SAVE_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g "skipping PROLOG1" --workers=1 --retries=0
```

### Why the instruction stayed on screen

The [reference death and arrest check](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/RunningScript.cpp#L375-L394) clears brief messages before resetting the mission. The browser passed this call to an empty world callback. A test counted calls to a replacement callback and never inspected the queue.

The [scheduler](../../../src/engine/ScmRuntime.ts#L192) now owns the clear. The [regression](../../../tests/scm-missions.test.ts#L76) checks the active and queued lines, previous briefs, large failure banner and disabled death check. [The browser test](../../../tests/browser/intro-handoff.spec.ts#L89) reads the first failure screen before hospital cleanup.

### Why the body lifted

Touch controls had already disappeared when the exit key could still start a dismount. An exit in progress could keep playing. The gameplay controls, touch presentation and mission eligibility now share a [recovery check](../../../src/main.ts#L2315). [BikeMount](../../../src/simulation/BikeMount.ts#L185) cancels an interrupted voluntary exit while the player is seated. A forced pull-off and a jump already clear of the bike keep their own motion.

The [seat release](../../../src/main.ts#L2721) also enabled the player capsule at the saddle. The collision solver lifted it onto the frame. In two stationary [tutorial tests](../../../tests/browser/recovery-state.spec.ts#L110) the player ended 1.19 and 1.13 m above the fixed ground. Both passed the 0.15 m tolerance after the change. The release uses the ordinary bike exit search and ignores the bike during separation if neither side has a clear landing. The fallback for a blocked exit still needs a dedicated street replay.

## Health after Load Game

The [save routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GenericGameStorage.cpp#L172-L186) fills health to the player's maximum up to 200. Browser slots carry training stats, so the health limit becomes reliable only after startup binds those stats. The [checkpoint handoff](../../../src/main.ts#L6899) now applies the same health rule as saving. It leaves time and other save effects alone. No save conversion is needed.

| Check | Before | After |
| --- | --- | --- |
| [House disc](../../../tests/browser/safehouse-save-flow.spec.ts#L676) with 25 health and 37 armour | Saved at 176, reloaded at 100 | Reloaded at 176 with 37 armour |
| [Load Game, slot 4](../../../tests/browser/new-game.spec.ts#L76) with trained health and stamina | 100/176 health, 3150/3150 energy | 176/176 health, 3150/3150 energy |

## Work in the vehicle loop

Running and jumping on foot sent full throttle and a brake press to an unrelated script aircraft. A grounded plane reads the brake even under autopilot. The [input loop](../../../src/main.ts#L6321) now reads the brake and control lock once per physics step for the fleet. It builds flight controls only while piloting. The [browser check](../../../tests/browser/script-plane-goto.spec.ts#L109) saw throttle change from 1 to 0 and brake from true to false. [Stick tests](../../../tests/stick-steering.test.ts) cover touch, keyboard and controller axes.

The [menu comparison](../../../scripts/research/first-load.mjs) matched nine records between development and the local production preview at /web-gta/. Both loaded slot 4 without a page error. In that sample the production title was ready in 601 ms on first visit and 358 ms after refresh. The opening had a 17 ms 95th percentile browser callback interval and a 50 ms maximum. This one desktop run cannot establish a phone speedup. The production build still warns about large chunks. Separate aircraft tests logged terrain support warnings during staged transfers.
