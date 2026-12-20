# Pausing during the opening ride · December 16

## Getting off the BMX without pressing Enter Vehicle again

Hold F through boarding, pause, click Resume and keep holding F long enough for keyboard repeat. With a controller, hold Triangle through the same sequence. Both [browser cases](../../../tests/browser/opening-input.spec.ts) used to leave the player standing next to the bike. The keyboard test sends another keydown for the held key, which Chromium marks as repeat. The controller test supplies standard Gamepad API samples.

The [keyboard](../../../src/input/Input.ts) lost its key history when the menu cleared the controls. Auto-repeat then queued another action. The [controller](../../../src/input/GamepadInput.ts) still had its physical button history but derived new presses from the mapped keys, which the menu had emptied. It now maps the held state and the press separately using the physical buttons. The PC [pad queries](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.cpp#L876-L905) also distinguish a held control from a new press.

The first reproduction placed the player two metres from the tutorial bike. The committed tests use New Game and the original starting positions. Both devices passed twice. Two seconds after Resume the player still occupied the BMX, and a fresh press dismounted. [Controller tests](../../../tests/gamepad-input.test.ts) also check the accelerator and sprint when changing controls.

## Resume while the next street is loading

The [transfer test](../../../tests/browser/script-teleport-terrain.spec.ts) isolates a scripted move to the Idlewood barber after ending the story mission. It queues the real worker reply and delays presentation for 125 ms after Resume. Without that delay a fast display sometimes reached the streaming check before the first physics tick.

| While waiting for the reply | Before, two runs | After, three runs |
| --- | ---: | ---: |
| Physics ticks spent | 6 | 0 |
| Game time spent | 100 ms | 0 ms |
| Mission runtime spent | 100 ms | 0 ms |
| Foot height from a starting 12.66 m | 12.5434 m | 12.66 m |
| Streaming holds counted | 2 | 1 |

The [game loop](../../../src/main.ts) cleared the hold on Resume. Physics spent the delayed frame before the streaming check could restore the hold. The menu now releases only its own pause. The streaming pass refreshes collision queries and settles the player before releasing the world. A legacy auto-resume branch had no path that set its flag to true and has been removed. The PC [timer](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Timer.cpp#L86-L127) also handles user pause separately from suspending the clock.

## Rooftop landing

One of 24 terrain checks failed at the [SWEET1 corner](tagging-rechecks.md#the-rooftop-warning). Three physics traces reproduced first contact on tick nine at 27.05015 m, then 27.02498 m one tick later. The old check expected the first displayed grounded frame to be within 5 cm of 27 m. Which tick it saw depended on the display. The test now checks lateral clearance at contact and requires a grounded height within 5 mm of 27.025 m after settling. Six repeats passed. This was a test correction. The collision code is unchanged.

## Campaign and recovery checks

An [uninterrupted prologue](../../../tests/browser/intro-handoff.spec.ts) reached the alley with full health, $350, the original BMX and the skip flag clear. That test assists travel after the tutorial appears. A separate run deliberately skipped PROLOG1, failed INTRO1 and retried with staged rendezvous. Failure kept the previous rewards. Success recorded one pass, three respect points and the Ryder contact. The house save and reload passed. These checks do not measure how difficult the chase is to ride unassisted.

All eleven tests in the transfer file passed together on recheck. The other thirteen terrain cases covered streaming, timeouts and offline recovery. A separate thirteen browser tests covered touch input, controller play, audio recovery, the map and pause. All eight focused opening input checks passed, including a held camera drag, a quick Space tap, a controller reconnect and a touch outside Skip. The [first-load comparison](../../../scripts/research/first-load.mjs) matched nine records between the local server and the production preview under /web-gta/, including New Game, Load Game, slot four and the steering choice. Testing used desktop Chrome with touch emulation for the phone cases.

## Reproduction

```sh
npx playwright test tests/browser/opening-input.spec.ts -g 'across pause' --workers=1 --retries=0
npx playwright test tests/browser/script-teleport-terrain.spec.ts -g 'Resume during|rooftop tag' --workers=1 --retries=0
SWEEP_FULL_PROLOGUE=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'playing the full prologue' --workers=1 --retries=0
SWEEP_STAGED_INTRO1=1 SWEEP_SAVE_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'skipping PROLOG1' --workers=1 --retries=0
```
