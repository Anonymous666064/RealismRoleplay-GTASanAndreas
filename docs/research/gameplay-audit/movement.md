# First ride, stamina and controller input

The [ride rechecks](ride-replay.md) cover MVT01 through MVT03 after the fixes. The following results are the baseline.

Chrome on web revision `355ac3c`. The [probe](../../../scripts/research/pedal-gameplay.mjs) opened 29 fresh games and skipped PROLOG1. Across 480 samples it logged no page errors, subsystem faults or abandoned script instructions. The [trace summary](movement-traces.json) retains selected keyboard samples, all timer, radio and trip observations and six single-tick reference cases. Staged trials are identified below.

## A 20-second pickup lasts through an entire ride

**MVT01 · Confirmed timer bug.** Each trial created one adrenaline pickup at CJ's feet in the starting alley. The game collected it through the normal pickup path. CJ stood still, mounted the original BMX with F or entered a staged model 492 car by script. The 22 seconds below start after boarding. Each trial ended on foot, holding W and Shift for about 1.5 seconds. The final movement state was sprint in all three.

| Where CJ waited | Seconds left at start | After 10 game seconds | After 22 | Before sprint | Sprint energy at end, out of 450 |
|---|---:|---:|---:|---:|---:|
| On foot | 19.98 | 9.98 | 0 | 0 | 380.54 |
| Starting BMX | 18.62 | 18.62 | 18.62 | 17.18 | 450 |
| Car | 19.98 | 19.98 | 19.98 | 19.32 | 450 |

The game clock advanced from 10,416 to 32,416 ms on the bicycle. Only the effect stopped aging. [Collection](../../../src/simulation/WorldPickups.ts#L441-L442) awards 20 seconds and resets sprint energy. [The on-foot update](../../../src/simulation/Simulation.ts#L325) decrements the timer. [The riding branch](../../../src/main.ts#L6009-L6022) advances the clock and calls [stepWorld](../../../src/simulation/Simulation.ts#L254), which runs physics without aging the effect. After exit, [sprint energy](../../../src/simulation/nativePlayerSprint.ts#L24-L31) still treats the player as protected.

The PC [pickup handler](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L491-L495) records an absolute deadline on the game clock. [Sprint consumption](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/PlayerPed.cpp#L652-L658) exempts active adrenaline. The PC expiry routine was not independently verified. The [animation and time-scale work](../../../src/animation/nativeMoveAnims.ts#L19) has separate limits.

**Regression check.** At 20 seconds of elapsed game time the pickup should expire even if the player is riding. Pause should preserve the remaining duration. Dismount before and after expiry and check the first paid sprint tick.

## Two missing controller actions in a car

The probe supplied standard Gamepad API buttons with Xbox and DualSense identifiers. Both use the game's normal poller. These tests cover the software mappings. No physical controller was used. A staged car in the alley kept the station and road position consistent.

**MVT02 · Radio Down advances the station.** Each controller started at station 6, Radio Los Santos. Up selected 7, Radio X. Down selected 8, CSR 103.9. Keyboard N selected 9 and Shift+N correctly went back to 8. Reversing the order of Down and Up advanced twice again. The trace records calls forwarded to the real [tuner](../../../src/audio/native/NativeAudioEngine.ts#L316-L321) and the visible station text. Sound output was not measured.

[Vehicle mapping](../../../src/input/GamepadInput.ts#L17-L21) emits KeyN for both buttons. [The radio reader](../../../src/main.ts#L5272-L5274) needs Shift or RadioBack to reverse. The PC [controller definitions](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/ControllerState.h#L18-L19) distinguish next and previous. Test that Up then Down returns to the original station and that holding either button produces one step per press.

**MVT03 · D-pad Right cannot accept Trip Skip while driving.** With the icon visible, the probe held standard button 15 for 1.4 seconds, released it and waited another 3.6 seconds. The browser reported Right pressed while the game read zero. The offer stayed open and the car remained 238 units from the target. Holding Y on that same offer produced 255, hid the icon, displayed SKIP and moved the car.

| World callback exercised | Profiles | Distance from target after Right | Distance after Y |
|---|---|---:|---:|
| Ordinary | Xbox and DualSense | 238.00 | 4.43 |
| After mission | Xbox | 238.00 | 4.43 |
| Specific vehicle, matching handle | Xbox | 238.00 | 4.43 |
| Script finishes the fade | Xbox | 238.00 | 28.40 |

Distances are horizontal samples five seconds after releasing Y. The last case has no live mission script to finish the fade. These values show travel and cannot establish landing accuracy. No swimming trial used a pad.

The [foot mapping](../../../src/input/GamepadInput.ts#L15-L21) includes Right → Y. The vehicle mapping drops Right. [The script pad](../../../src/input/nativePadState.ts#L40) supplies [the edge detector](../../../src/main.ts#L5563), which feeds [the common activation test](../../../src/simulation/nativeGameLogic.ts#L230-L239). The PC [activation code](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/GameLogic.cpp#L817-L841) checks Right even though a controller comment labels Left as skip.

[All four setup forms](commands.md#trip-skip-and-controller-input) share this failure. The [script index](sites.tsv) lists 18 instructions in 15 blocks, starting at `23-DRUGS3@728803`. None occur in INTRO, INTRO1, INTRO2, SWEET1 or SWEET1B. The trials called the [world callbacks](../../../src/simulation/ScmMission.ts#L2311-L2317) directly. They do not establish that every mission reaches its offer. A regression should check the Right edge on an eligible car alongside [keyboard Y](../../../tests/browser/trip-skip.spec.ts#L21-L30) and [touch](../../../tests/browser/touch-trip-skip.spec.ts#L7), then reject a different vehicle.

## Starting BMX and sprint controls

These trials begin at the fresh handoff. F mounts the original model 481. Each hold spans 14 samples over 1.70–1.77 game seconds. Travel is horizontal displacement from the ready position. Speed is signed along the bike. Only the exhaustion and control-lock trials alter player state.

| Input | Boost samples / 14 | Travel | End speed | End energy |
|---|---:|---:|---:|---:|
| W | 14 | 17.70 | 17.15 | 450 |
| Up arrow | 14 | 18.28 | 17.13 | 450 |
| S | 0 | 3.26 | −2.50 | 450 |
| W and S together | 14 | 10.20 | 10.79 | 450 |
| Space alone | 0 | 0 | ≈0 | 450 |
| W and Space | 14 | 0.32 | 0.17 | 450 |
| Left Shift alone | 0 | 5.12 | 5.92 | 450 |
| W and Left arrow | 0 | 4.09 | 5.27 | 450 |
| W, starting exhausted at −150 | 14 | 17.71 | 17.15 | −150 |
| W and Left arrow, exhausted | 0 | 4.08 | 5.24 | −128.75 |
| Left Shift alone, exhausted | 0 | 0 | ≈0 | −107.50 |

**MVT04 · Partially resolved.** The [brake trials](bike-cornering.md) found 11.24 m of travel in 1.80 s while holding W and S. The [player pedal correction](pedals-and-door.md) reduced this to 0.053 m in 1.73 s. Slight creep with W and the separate handbrake remains open.

**Controls that worked.** Disabling player control before W kept the bike still. Turning control off after sample four stopped boost at four samples. On foot, Alt+W, W and Shift+W produced walk, run and sprint, covering 2.69, 7.79 and 12.58 units. With energy forced to −150, Shift+W ended in a run and recovered to −132.04. The tap trial alternates W at roughly 115 ms intervals for the first eight samples, a different cadence from the [frame-driven test](../../../tests/browser/bmx-player-energy.spec.ts).

## Reference checks and reproduction

The PC reconstruction delegates [BMX AI](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L218-L220) and [sprint control](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/PlayerPed.cpp#L691-L700) to executable functions. For an independent check, the project’s [verified executable reader](../../../scripts/content/lib/ios-executable.mjs) identified the [pinned mobile bundle](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a). Regenerating the player sprint, BMX pedal and ground sprint playback fixtures with Unicorn 2.1.4 produced byte-identical files.

The [additional cases](../../../scripts/research/pedal-boundaries.py) use seed 355 and the existing emulators. The [comparison](../../../scripts/research/pedal-boundaries.mjs) found zero unequal output fields across 6,000 sprint calls, 6,000 BMX calls and six directed BMX cases. Inputs include energy thresholds, steering near zero, blend around 0.5, all four sprint modes and different time steps. Some combinations isolate a branch and may never arise in play. The emulation covers these routines with controlled dependencies. It does not test the PC executable, keyboard routing, wheel physics or full missions.

With local game assets ready, start Vite on 127.0.0.1 port 5331. Run each desired mode from the repository root. The probe writes full samples to `artifacts/gameplay-audit/pedals-<mode>/trace.json`. Keyboard captures use wall-time waits, so expect small differences across runs.

```sh
for mode in forward arrow shift reverse idle tap both brake heldBrake locked cut turn tired tiredTurn tiredShift foot walk run footTired timerFoot timerBike timerCar radio radioPS skip skipPS skipAfter skipSpecific skipScript
do
  node scripts/research/pedal-gameplay.mjs 5331 "$mode"
done
```

With Unicorn installed and `IOS_BINARY` pointing to the verified executable, run the independent comparisons locally.

```sh
out=artifacts/gameplay-audit/pedal-boundaries
python3 scripts/research/pedal-boundaries.py "$IOS_BINARY" "$out"
node scripts/research/pedal-boundaries.mjs "$out/boundaries.jsonl"
node scripts/research/pedal-boundaries.mjs "$out/directed.jsonl"
```

The following focused checks passed, 1,905 unit tests and 14 browser tests without retries. The controller tests in this set do not assert the in-car directions above. The browser run logged terrain support warnings during travel.

```sh
npx vitest run tests/{player-sprint-reference,player-sprint-integration,ground-sprint-playback-reference,bmx-pedal-control-reference,stamina,gamepad-input,native-trip-skip,bmx-rider-controller-reference}.test.ts
PW_PORT=5333 npx playwright test tests/browser/{trip-skip,touch-trip-skip,gamepad,bmx-player-energy,player-sprint-energy,ground-sprint-playback}.spec.ts --workers=2 --retries=0
```
