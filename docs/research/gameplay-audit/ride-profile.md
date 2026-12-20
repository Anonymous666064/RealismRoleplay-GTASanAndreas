# Vehicle lookups during the first ride · December 16

The [touch run](../../../scripts/research/ride-profile.mjs) starts at the campaign menu in a fresh Chrome context, confirms New Game, deliberately taps Skip and waits for street control, money, ground contact and the enabled tutorial bike. It samples the alley for nine seconds after settling, walks to the bike and uses the [tutorial route](../../../tests/browser/introTutorial.ts) for twenty seconds of game time. The rider reached the first street on the original bike on all six recorded runs. No teleport, save injection or forced mission advance was used. This is desktop touch emulation at 667 × 375.

## Two errors in the car renderer

* Fitting a part brought its frame names and local indices into recursive searches on the car. A name unique to the part could pass a base-model check. A duplicate could resolve to the wrong index in the car's model. The [frame binding](../../../src/render/nativeCarFrames.ts) collects the car's nodes before upgrades, preserving the first matching base frame in traversal order. Wheel setup and animation share the same four validated nodes. Position queries still read the live transform when a caller asks for world space.
* The distance pass wrote visibility onto wheel meshes every frame and brought a detached wheel back on the very next pass. Detachment now hides the wheel's own frame. Child meshes retain their separate distance and replacement rules, including when repairing a culled car.

Both [regressions](../../../tests/native-car-install.test.ts) failed on the earlier implementation. A [separate test](../../../tests/native-wheel-rest-pose.test.ts) covers duplicate, missing and automatically composed wheel frames.

The PC reference [binds the model's frame array](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Automobile.cpp#L3440-L3448) and [accumulates parent transforms for dummy positions](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Models/VehicleModelInfo.cpp#L590-L607). The [archive check](../../../scripts/research/vehicle-frames.mjs) examined 938 seat, light, engine, exhaust and fuel cap locations from 159 models. Of those, 102 had intervening parent frames. No accumulated position differed from its stored local position by more than 0.001 world units. The existing coordinate repair pass was needed for caddy, buccanee and petrotr. Other attachment names and external models remain unverified.

## Measurements

[Samples](ride-profile.json) compare 6f6435b6 and a12c9666. Each counter run wraps Three.js methods in that page only. Nodes count calls to getObjectByProperty, including recursion. A zero means that particular search path went unused in those windows. The renderer still visits the scene for drawing and matrix updates.

| Calls per frame | Alley before | Alley after | Ride before | Ride after |
| --- | ---: | ---: | ---: | ---: |
| Name searches | 16.23 | 0 | 20.21 | 0 |
| Nodes searched | 675.08 | 0 | 896.13 | 0 |
| World matrix updates | 3649.57 | 3831.76 | 2998.16 | 3013.28 |

The following runs used only the game's existing timers. Costs are milliseconds per displayed frame. Simulation includes all fixed steps. Rendering includes preparation, shadows and drawing.

| First street | Frames | Elapsed seconds | Simulation | Rendering |
| --- | ---: | ---: | ---: | ---: |
| Before 1 | 603 | 20.117 | 3.371 | 4.112 |
| Before 2 | 602 | 20.081 | 3.335 | 4.410 |
| After 1 | 602 | 20.095 | 2.902 | 4.469 |
| After 2 | 602 | 20.080 | 3.023 | 4.529 |

All stayed near 30 frames per second. Simulation time fell and rendering time rose in these samples. The runs have different traffic and endpoints. Two trials per version cannot establish a speedup or regression. No terrain pauses or subsystem faults appeared during these windows. Loading, the complete chase and physical phone performance need separate measurements.

## Browser checks

The [uninterrupted prologue](../../../tests/browser/intro-handoff.spec.ts) now opens Start Game and New Game and confirms the choice. In 3.3 minutes it reached the original BMX tutorial with $350, full health and control enabled. The skip flag remained zero. The camera test counted 75 and 410 samples of motion in the short and long effects. The test stages travel to the house after those assertions.

The two intentional skip checks still use the direct fixture. Both reached the tutorial, and the first verified the failure and retry path. Those checks were part of 35 passing vehicle, escort and handoff cases. The uninterrupted case was enabled separately. All six [menu checks](../../../tests/browser/new-game.spec.ts) and eight selected [opening input cases](../../../tests/browser/opening-input.spec.ts) passed. Together these make 50 distinct passing cases with retries disabled. The production build passed with bundle warnings. Vitest reported 20,040 passes and 51 skips.

## Reproduce

Use a development server with the ordinary campaign menu, then run the probes from the repository root. For the earlier revision, use the same profiler from a12c9666 with that revision's server.

```sh
npm run dev -- --host 127.0.0.1 --port 5391 --strictPort
```

```sh
node scripts/research/ride-profile.mjs 5391 count --count
node scripts/research/ride-profile.mjs 5391 timed
node scripts/research/ride-profile.mjs 5391 sampled --cpu
node scripts/research/vehicle-frames.mjs
SWEEP_FULL_PROLOGUE=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'playing the full prologue' --retries=0
```

Each profile writes screenshots and measurements under `artifacts/gameplay-audit/profile-<label>`. The CPU option adds Chrome sampling profiles. Use a separate label for every run.
