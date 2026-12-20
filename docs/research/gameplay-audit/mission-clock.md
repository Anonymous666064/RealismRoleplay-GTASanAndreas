# Mission timing and the first ride · December 16

## A display refresh used to wake a waiting script

The [browser regression](../../../tests/browser/fixed-clock.spec.ts) takes over the browser's animation callbacks after the player reaches solid ground. It runs a separate script containing a sequence of zero-duration waits. Each trial covers 200 ms with the frame limiter off. Physics completes twelve ticks and the game counts six frames throughout.

| Display rate | Waits before | Timer A before, ms | Waits after | Menu updates after | Timer A after, ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 120 Hz | 24 | 192 | 6 | 6 | 198 |
| 60 Hz | 12 | 192 | 6 | 6 | 198 |
| 30 Hz | 6 | 198 | 6 | 6 | 198 |
| 20 Hz | 4 | 200 | 6 | 6 | 198 |

A high refresh rate could advance a mission through several waits before the player moved. A slow display could combine several world states into one script observation. The intermediate fix left the menu processing 24, 12, 6 and 4 times respectively. The [main loop](../../../src/main.ts) now updates scripts, cutscenes, messages and menus at the end of every second [physics tick](../../../src/core/FixedClock.ts). It stops catch-up if a script needs a world transfer. The elapsed game clock retains its fractional time. The script timers take the integer part of each frame's duration, giving six increments of 33 ms.

A second fault occurred when a script terminated its saved successor. The old loop continued through the retired entry. A surviving thread advanced from 384 to 401 one pass early in the [scheduler regression](../../../tests/scm-missions.test.ts). The [scheduler](../../../src/engine/ScmRuntime.ts) now stops the pass at that point. Both the [PC source](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1433-L1451) and the [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) check the successor after processing the current thread. The ARM64 check is at 0x1001cdf54–0x1001cdf60. These tests isolate two causes of incorrect timing. They cannot attribute every reported scene skip to those causes.

## Quick touch presses

One virtual Gas press followed by redraws of 1, 1 and 48 ms yielded accelerator samples of 0, 0, 0. Another press followed by one 50 ms redraw yielded 1, 1, 1. In both cases physics ran three times. After [changing the input lifetime](../../../src/input/Input.ts) both sequences produce 1, 0, 0. A continuous hold stays down. Pausing discards completed taps. The [script pad](../../../src/input/nativePadState.ts) keeps a separate press until the next mission frame, even if gameplay consumed it. [Input tests](../../../tests/script-mouse-input.test.ts) also cover cancellation, losing focus and mouse motion accumulated across redraws.

## Local and production entry

The [first-load probe](../../../scripts/research/first-load.mjs) found the same labels, disabled states and rectangles for the campaign buttons and load list at 667 × 375. Both builds started New Game without a second terrain request, then loaded slot 4 from a prepared save. On the production preview the first 9,459,895-byte transfer was reused on refresh after a 304 response. In one 10-second opening sample, the 95th percentile browser callback interval was 17 ms in both builds. The largest intervals were 83 ms in preview and 50 ms in development. These are callback intervals on desktop Chrome with touch emulation. They do not measure a phone's rendered frame rate.

## Ride logs and limits

Two fresh 667 × 375 touch replays used 130% buttons, deliberately pressed Skip during cinematics and rode the alley route to the house. They used normal controls, including the on-screen gas pedal. Neither replay moved the player by script, awarded progress or restored health. Both ran with the mission clock change. They preceded the final adjustment to the lifetime of a short virtual press.

| Observation in game time | First replay | Follow-up |
| --- | ---: | ---: |
| Outbound control | 149.700 s | 146.850 s |
| Return control | Never reached | 213.116 s |
| Samples touching the escort during the chase | 467 | 0 |
| End of chase recording | 301.400 s | 366.000 s |
| Health | 0 | 49.71 |
| Pass count | 0 | 1 |

The first rider fell at 173.433 s, remounted and repeatedly steered into the corner of an escort whose front bumper was against a wall. The [test rider](../../../scripts/research/keyboard-ride.mjs) had excluded every mission vehicle from obstacle avoidance. It now treats stationary vehicles alike. Replaying the saved approach through both steering decisions produced zero avoidance requests before and four left-turn requests afterward, starting at 179.716 s.

A car can still get stuck against a wall. The [PC reconstruction](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarAI.cpp#L1109-L1128) and the mobile branch differ here. At 0x10018a6d8–0x10018a6f8 the mobile build excludes escort orders 29–32 from ordinary short reverse recovery. Reversing indiscriminately could push the rear bumper into the rider. This round left that rule and the game's collisions unchanged. The [wall recheck](escort-wall.md) later added a separate response to sustained contact with a fixed surface.

The second rider returned home, went through the house and started INTRO2 at 412.966 s with one pass. There were no reported script faults, unsupported command skips or abandoned threads. This replay passed the earlier trouble spot without falling, so it cannot establish that every post-fall approach is recoverable.

A separate assisted run started at stage 1. It completed Ryder with a $50 haircut and a $2 meal. The player went from $350 to $298, respect rose from 3 to 6 and the pass count advanced from 1 to 2. All 364 samples of the health indicator matched the expected phase. It cleared afterward. The navigation bot used internal destinations and made zero position corrections during Ryder.

The same [assisted run](../../../tests/browser/mission-sweep.spec.ts) entered SWEET1 at the contact, earned $200 and saved at the house. Reloading preserved $498, three passes, nine respect points, painted tags, the haircut and shop counters. The next contact started SWEET1B at offset 62297. Across both missions the runner reported zero position corrections, abandoned scripts, skipped commands, page errors or terrain warnings.

## Rechecks

The [uninterrupted prologue](../../../tests/browser/intro-handoff.spec.ts) reached the original bicycle tutorial with $350, the expected bike and player control. This desktop check ran after the input changes. The [phone controls](../../../tests/browser/touch-driving.spec.ts) also passed sustained and repeated pedal input, steering and multi-touch checks.

TypeScript and a production build passed. Vite still reports large bundles. Vitest reported 20,024 passes and 51 skips. A 44-case browser run covered opening missions, transfers, recovery, HUD and save data. The later 35-case run covered the clock, menus and touch controls. Both ran without retries and share some tests. The six [campaign checks](../../../tests/browser/new-game.spec.ts) passed, including load and delete lists with zero overflow at 667 and 390 pixels wide. The [entry page report](entry-page.md) has the two-server setup for the production preview comparison.

Run these checks from the repository root. The last command uses a development server listening on port 5398.

```sh
npx vitest run tests/{scm-missions,script-mouse-input,gamepad-input}.test.ts
npx playwright test tests/browser/{fixed-clock,touch-pointer-ownership,touch-driving,script-menus,opening-input,new-game}.spec.ts --workers=1 --retries=0
SWEEP_FULL_PROLOGUE=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'playing the full prologue' --retries=0
SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
node scripts/research/keyboard-ride.mjs 5398 mission-clock-final --touch --full --health --incidents --ryder --pass-traffic --compact --regroup
```
