# From New Game to the first ride · December 16

## One tap in the alley

In a 667 × 375 touch session, the starting BMX was 7.249 metres from the player. A single Enter tap started the walk and the mounting animation. After 2,333 ms of game time the player occupied the bicycle assigned by the mission. The [browser test](../../../tests/browser/vehicle-choice.spec.ts) checks the script handle as well as the visible Gas button. This test skips the prologue and leaves the player and the bicycle in their original positions.

The same test file stages a harder choice on a street in free roam. A car sits 3.081 metres behind the player, a BMX 4.027 metres to the side and another car 5.108 metres ahead. The old phone icon showed a car. Tapping it mounted the bike. The icon had used distance alone while the action ranked cars by facing first.

The [shared search](../../../src/simulation/nativeCarChoice.ts) now drives the prompt and the action. It ranks cars with a usable door, then compares the winner's distance with bikes, boats and aircraft that can be boarded. The [PC source](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlayerInfo.cpp#L158-L179) gives the car score. Its [sector search](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlayerInfo.cpp#L213-L216) calls the executable, so the comparison across vehicle types remains a browser implementation. The prompt refreshes every eight updates on foot. The action checks again on press, so moving traffic can still change the choice between updates.

Three repeats showed the bicycle icon and mounted the bike even when the script excluded it from the search during the animation and the player tapped again. No second walk to a car started. With a jetpack on, the button showed Drop, released the pack and returned to the nearby bicycle icon. [Unit checks](../../../tests/native-car-choice.test.ts) cover unavailable doors, rejected candidates and search boundaries.

## Dialogue across a scene change

The production preview showed a line from the prologue over the black transition to the alley. In a separate keyboard check the first spoken line gave way to the queued phone ringing caption after Skip. Testing only for a change of text missed this failure.

[Cutscene cleanup](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CutsceneMgr.cpp#L145-L178) calls [ClearMessages](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Messages.cpp#L260-L277). [The browser](../../../src/engine/ScmGameState.ts) now clears pending dialogue and large messages when a loaded scene ends or its owning script disappears. The player keeps brief history. [A second clear](../../../tests/scm-cutscene.test.ts) with no loaded scene leaves the next message intact. Two runs of the [skip check](../../../tests/browser/opening-input.spec.ts) found an empty queue and a blank caption before the tutorial.

The [prologue tests](../../../tests/browser/intro-handoff.spec.ts) deliberately skipped PROLOG1 and PROLOG3 on separate runs, then played the complete prologue in 3.3 minutes. All three returned control at the mission BMX with $350. The first test also retried INTRO1. The [dealer scene](../../../tests/browser/script-sweet1b-flags.spec.ts) returned both characters to the street on foot with and without a skip.

## Two builds

The [first-load check](../../../scripts/research/first-load.mjs) waits for the Enter button to reach 80% opacity through its parent layers. During the black transition the browser can report a full-sized button even though the player cannot see it.

In desktop Chrome with touch emulation, the development server and a production preview at `/web-gta/` matched on all nine logged menu and load records. The comparison includes button names, disabled states and rectangles for the initial and expanded campaign menus, steering choice, save list and four map layouts. Both builds started New Game without a reload or another terrain request. Both offered Stick, Arrows and Tilt after boarding, showed both steering arrows and Gas on selecting Arrows, and loaded the isolated save in slot 4 without a page error. On the production preview the first terrain response contained 9,459,895 bytes and revalidation returned 304. During ten seconds of the opening, Chrome reported 597 animation callbacks with a 17 ms 95th percentile interval. Callbacks include time between rendered frames. The local engine counted 301 drawn frames in its ten-second sample. The [entry page report](entry-page.md) gives the two-server setup. These checks do not cover a live deployment or physical phone sensors.

```sh
node scripts/research/first-load.mjs http://127.0.0.1:5394/web-gta/ --compare http://127.0.0.1:5392/
npx vitest run tests/{native-car-choice,scm-cutscene}.test.ts
npx playwright test tests/browser/vehicle-choice.spec.ts --workers=1 --retries=0
npx playwright test tests/browser/opening-input.spec.ts -g 'active subtitle' --repeat-each=2 --workers=1 --retries=0
SWEEP_FULL_PROLOGUE=1 npx playwright test tests/browser/intro-handoff.spec.ts --workers=1 --retries=0
```

## Return trip through the plaza

The [touch driver](../../../scripts/research/keyboard-ride.mjs) used 130% buttons on a 667 × 375 viewport. It skipped cinematics deliberately and rode from the alley. It reached the house with 100 health. The first chase leg began at 146.883 s with the mission pass counter still zero. At 213.450 s the player began the second leg with 28.85 health.

The driver cut a corner in a parking lot. Around 226 s the bike faced south at (1773.33, −1093.88). It took several attempts to back out and turn around the obstacle. At 240.616 s the bike was clear and moving at 9.23 m/s. A separate free-roam check at the same location showed a pillar and a short post. Fixed collision samples at 0.25 m intervals across the lane and 0.125 m along it showed the parking surface at elevation 23.08 m, a post up to 24.27 m and a pillar extending through the 25 m sampling plane. The rider passed to the east of the pillar. This recording gives no reason to make the wheels climb higher obstacles.

A second collision at 316.566 s put the rider on foot beside a lamp post. The player remounted by 321.350 s. At 328.650 s the game took control on Grove Street for the closing sequence. The game returned control with one pass at 387.316 s. After the house visit, the player walked into Ryder's marker and INTRO2 began at 433.950 s with one pass and 28.85 health. The tutorial, chase and house logs contained no reported script faults, abandoned threads or unsupported commands.

Across the vehicle, opening, touch, scene, menu, save and recovery runs, 93 distinct Playwright checks passed with retries disabled. The runs span both code commits. The [recovery checks](../../../tests/browser/opening-recovery.spec.ts) verified that the house marker remained available after a death before boarding and an arrest after the ride. Those two tests staged the return to the marker.

The route uses a test driver and live traffic, so the incidents and times will vary. Run against a development server on port 5398.

```sh
node scripts/research/keyboard-ride.mjs 5398 entry-ride --touch --full --health --incidents --ryder --pass-traffic --compact --regroup
```
