# Interrupted boarding and driver lookup · December 16

## The first BMX

The [browser regression](../../../tests/browser/entry-interruption.spec.ts) starts a fresh campaign, skips the prologue and waits for the player to stand in the alley with $350. It leaves the starting positions and bicycle unchanged.

| Reproduction | Before | After |
| --- | --- | --- |
| End the player's life during the jump onto the BMX and inspect the next 1.1 seconds | Health was zero but the player occupied bike 1024 with collision disabled | No mount, occupied bike or script seat. The on-foot collider is enabled |
| Hold the left thumb 40% backward while pressing Enter with the other thumb | The walk ended and the player turned away | The player walks up and boards |
| Hold the stick fully backward while pressing Enter | Even a small push could cancel immediately | The initial press starts the walk. A sustained pull cancels it and the next tap works |
| Touch 21 pixels from the left and bottom edges at 667 × 375 | The ring crossed both edges by 43 pixels | The ring and knob stay in view and the script sees neutral input |
| Enable portrait play, hold forward and turn the phone upright | The previous stick remained active | The stick releases and both script axes return to zero |

[The PC entry task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexEnterCar.cpp#L596-L615) rechecks health while entering. [The input routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarEnterExit.cpp#L633-L698) checks elapsed time, stick travel and direction. The [shared browser rule](../../../src/vehicle/entry.ts) permits a steering cancellation while walking after 500 ms, above 75% travel and beyond 45 degrees from the player's current heading. At an opening door the player can turn away immediately. The car's animation download counts toward the input delay separately from the path timeout. Jump and explicit cancellation remain independent.

The [bike task](../../../src/simulation/BikeMount.ts) also releases an interrupted pickup or mount on knockdown or arrest. The death test covers the mount. It does not inject every interruption during every clip.

[Touch input](../../../src/input/TouchControls.ts) measures movement from the real contact point. [The drawing](../../../src/style.css) reserves room for the moving knob at the screen edges. A second check at 844 × 390 simulated 47-pixel side insets and a 21-pixel bottom inset. At both sizes a 16-pixel height change preserved movement and a turn released it. The tests use Chrome touch emulation.

## Work per frame

[The profile](../../../scripts/research/ride-profile.mjs) counts loop iterations inside the four driver getters during nine seconds in the alley and twenty seconds riding. It excludes normal traffic updates. Each result below is an average per rendered frame.

| Sample | Frames | Car lookups | Cars visited | Bike lookups | Bikes visited |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alley before | 271 | 122.7 | 1,198.8 | 139.7 | 139.7 |
| Alley after | 270 | 123.1 | 0 | 144.9 | 0 |
| First street before | 602 | 152.9 | 1,353.2 | 179.5 | 207.2 |
| First street after | 603 | 154.1 | 0 | 186.0 | 0 |

The [vehicle pools](../../../src/simulation/VehiclePool.ts) remember the driver or the absence of one. A seat change, addition of an occupied vehicle or removal of the current ride triggers a fresh search on the next lookup. The sampled intervals had stable occupancy. A [separate test](../../../tests/vehicle-pool.test.ts) changes seats within one step, checks insertion order and transfers a vehicle to a different pool. The vehicle sets remain available for ordinary iteration. Driver lookup excludes passengers and remote control.

Both runs held about 30 FPS. Instrumentation adds work per iteration and traffic differed, so the counts establish avoided searches. They cannot measure an uninstrumented frame-time gain.

## Campaign recheck

The [staged retry](../../../tests/browser/intro-handoff.spec.ts) failed INTRO1 and verified unchanged respect, passes and stage. The retry staged the chase rendezvous. It awarded three respect points and one pass, then opened the Ryder contact after the house tutorial. The [earlier continuous touch ride](vehicle-choice.md#return-trip-through-the-plaza) records the actual street route. The [menu comparison](entry-page.md) matched all nine records on the final local server and production preview.

Run the profile against a development server on port 5379. A separate run without the flag omits the extra counters.

```sh
node scripts/research/ride-profile.mjs 5379 driver-check --fleet
npx vitest run tests/{bike-approach,vehicle-entry,vehicle-pool}.test.ts
npx playwright test tests/browser/{entry-interruption,car-entry,car-entry-quit,touch-pad-fit,touch-pointer-ownership}.spec.ts --workers=1 --retries=0
SWEEP_STAGED_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'skipping PROLOG1' --workers=1 --retries=0
```
