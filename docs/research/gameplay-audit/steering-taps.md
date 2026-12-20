# Short pedal taps and vehicle rendering on the opening ride

## What happened to a short press

In the original [input layer](../../../src/input/Input.ts), keyboard movement used a set of held keys. A key pressed and released between redraws disappeared before physics sampled it. The mission could still see a press. Touch and controller taps had the opposite problem. Physics retained them long enough to sample, but a second tap on the next tick could look like a continuation of the first. Repeating a hold also reset its start tick.

At `b50d2f10`, the same code records the beginning of a hold on each device. Releasing WASD, an arrow or a virtual button before the first sample keeps it for one physics tick. The next press checks which devices are still physically holding the action. Joining a hold or restoring one after a pause cannot start another tap. Scene skip and other action keys keep their separate consumers.

* Eleven new [input checks](../../../tests/script-mouse-input.test.ts) failed before the change. The [touch check](../../../tests/browser/touch-pointer-ownership.spec.ts) now sees two consecutive Gas presses with the second finger steering continuously. A separate pointer capture test caught an intermediate regression where releasing W after losing the touch left the pedal down for an extra tick.
* The [alley test](../../../tests/browser/bmx-cadence.spec.ts) mounted the tutorial BMX, accelerated, braked and tapped right between draws. At 20, 30, 60 and 120 Hz the steering value 100 ms later was 0.066980. This corresponds to one 60 Hz steering step and five steps returning to centre.

## Through the first mission

The [touch driver](../../../scripts/research/keyboard-ride.mjs) started a fresh game in Chrome at 667 × 375 with arrow steering and 130% buttons. It tapped Skip for scenes, rode from the alley, completed both legs of the chase, dismounted, entered the house and walked to the next contact. The driver could adjust for traffic and slow down for a trailing companion. This run used the input commit before the car rendering change.

| Game time | Observation |
| ---: | --- |
| 146.05 s | Mounted for the chase |
| 207.10 s | Midpoint sequence started |
| 306.72 s | Final sequence started back at the house |
| 365.42 s | Control returned with one mission pass and 38.55 health |
| 411.62 s | INTRO2 started with the same pass count and health |

There were 2,374 chase samples and 484 [house and contact samples](../../../scripts/research/house-handoff.mjs). None reported an abandoned thread, a skipped command or a subsystem fault. Scene skips were deliberate. This run ended at the start of Ryder.

### Steering variance remains

Between x = 1000 and x = 1340 on the outbound straight, two earlier trials took 28.5 and 30.0 seconds. Steering was held in 34% and 40% of the samples. The driver made decisions every 143 and 155 ms on average. In one earlier fast run those figures were 20.4 seconds, 5% and 110 ms. This run took 20.8 seconds with steering in 8% of the samples and 108 ms between decisions. In slower trials the driver alternated left and right even before traffic reached the bike. The controller timing, traffic and host load varied. These runs do not isolate a speed improvement from the input fix. Steering gain, damage and the mission's distance checks stayed unchanged.

## Second visits to cars

At `6dce7981`, [car assembly](../../../src/simulation/installNativeCar.ts) records changes to wheels, doors, moving components and newly installed parts. The [wheel animation](../../../src/render/nativeWheelAnimation.ts) checks the resulting local matrix before marking a wheel as changed. After the chassis and its children have been positioned, a clean car can skip the renderer's second traversal. A forced update still visits the whole car. The [assembly test](../../../tests/native-car-install.test.ts) checks a window after a door moves and a frame query updates only the door.

The [profile](../../../scripts/research/ride-profile.mjs) counted visits to each car's visual model during scene updates, divided by the number of car roots attached during those updates. The comparisons cover about nine seconds standing in the alley and 20 seconds riding in separate browser sessions.

| Segment | Before | After |
| --- | ---: | ---: |
| Alley | 2,430 / 2,430 | 542 / 2,168 |
| Riding | 5,206 / 5,206 | 1,129 / 4,658 |

The car population varied. Both runs held near 30 fps. Mean render times while riding were 3.35 and 3.41 ms. The counts demonstrate fewer repeated traversals. The timings do not establish a frame rate gain. A separate verification run forced a full update after each scene pass and found zero differences across 178,998 alley and 399,493 road matrix comparisons.

## Reproduction

With the playtest server running on port 5391, use a different label for each run. The verification probe performs extra work and should be timed separately.

```sh
node scripts/research/keyboard-ride.mjs 5391 opening --touch --compact --full --crossings --health --incidents --regroup --ryder
node scripts/research/ride-profile.mjs 5391 visits --cars
node scripts/research/ride-profile.mjs 5391 matrices --verify-cars
```

## Entry and browser checks

The development server and a production build served at /web-gta/ matched on all nine [entry records](../../../scripts/research/first-load.mjs), including loading slot 4. The [live site comparison](mobile-quality.md#public-site-and-local-build) is separate. No deployment was made during this pass.

The first three Chrome groups had 26, 21 and 24 passes. The one opt-in case, the [uninterrupted prologue](../../../tests/browser/intro-handoff.spec.ts), passed separately in 3.3 minutes. It checked that the skip flag remained zero, the player had 100 health and the original bike was available. The test uses a staged trip to the next mission after those checks. Separate tests took the PROLOG1 and PROLOG3 skip branches and retried an interrupted recording before handing back control.

WebKit passed seven cases covering [campaign entry and saves](../../../tests/browser/new-game.spec.ts), the phone layout at two button scales and quick pedal taps. Load and Delete each fit all eight slots and Back at 568 × 320, 667 × 375, 844 × 390 and 390 × 844. The [control test](../../../tests/browser/touch-pad-fit.spec.ts) checks the inner edges of the Gas and steering buttons with individual WebKit taps. Chrome also checks simultaneous touches and simulated safe-area changes. The 14 Chrome control and pointer cases overlap earlier groups. These are desktop browser runs with touch emulation.

```sh
PW_WEBKIT=1 npx playwright test tests/browser/{new-game,touch-pad-fit,touch-pointer-ownership}.spec.ts --workers=1 --retries=0 -g 'first visit|every slot|two quick Gas|phone controls leave|restores only|enters the prologue'
SWEEP_FULL_PROLOGUE=1 npx playwright test tests/browser/intro-handoff.spec.ts --retries=0 -g 'playing the full prologue'
```
