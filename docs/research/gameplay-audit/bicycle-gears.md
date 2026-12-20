# Bicycle gears and the first road join · December 16

## The first turn

The browser selected gears for sound and the rider’s pose. The [bicycle physics](../../../src/simulation/WorldBike.ts) applied a fixed acceleration and stopped supplying power at the flat speed limit. That was especially noticeable while turning from a standstill, when the extra straight-line pedal impulse is absent.

In `c4c3292c` bicycles and motorcycles share the [bike transmission](../../../src/simulation/nativeTransmission.ts). The rear tyre receives the shifted drive increment. Brakes, grip, rear contact and the separate pedal impulse still determine the result. Gear selection left the audio update, including an exception handler that silently kept a stale gear. Quads and the simplified off-screen road retain their speed controllers.

The [PC bicycle control](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L77-L85) calls the ordinary bike controller. The [gear calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/cTransmission.cpp#L93-L155) scales drive by gear and handling flags. In the [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a), the call at `0x10045286c` supplies two null inertia pointers. The [capture script](../../../scripts/research/bicycle-transmission.py) executes `0x100475608` with the browser’s prepared gear tables. The [27 comparisons](../../../tests/native-transmission.test.ts) cover three bicycle models, including downshifts, partial throttle, reverse and overspeed. They verify the drive calculation independently of the browser’s contact solver. The input gear tables are shared.

The [browser test](../../../tests/browser/bicycle-transmission.spec.ts) turns the fork on a level road and records the request to the rear wheel. Values below are the change in speed requested over one 1/60 s step, converted to m/s. The launch also checks actual speed change.

| BMX input | Previous drive | Geared drive |
| --- | ---: | ---: |
| At rest, full forward | 0.060 | 0.096 |
| At rest, 6/255 forward | 0 | 0.00226 |
| 19.75 m/s forward, full forward | 0 | 0.024 |
| 1.15 m/s backwards, full reverse | −0.060 | −0.108 |

## Braking on the alley road

The new gearing changed where the front tyre met the road at the end of a physics step. In all four [display-rate checks](../../../tests/browser/bmx-cadence.spec.ts), the bicycle unexpectedly took off just before braking. At 60 Hz its upward speed jumped from 0.027 to 3.21 m/s. For several steps the brakes had no ground contact. After half a second of braking it still travelled at 10.56 m/s.

The two road meshes overlap from x = 2260.906 to 2260.914 at the same height, 22.977 m. The front tyre reported both a level support and a slanted contact against the next mesh’s edge. Applying Rapier’s internal edge treatment globally interfered with grounding at spawn. The two faces also belong to separate meshes. That experiment was discarded.

In `c4a0dcf1` a bicycle that receives an unexpected upward impulse while riding level checks the contact pairs already collected for that step. A second ray must confirm a flat surface on the approaching mesh within 1 cm of the previous tyre bottom. The same wheel must have flat support. The check rejects frame, vehicle, steep face and raised surface impacts. On a confirmed join the controller retains the incoming horizontal velocity and angular motion, including this step’s braking. The body position stays with the solver.

The [two-mesh test](../../../tests/browser/bicycle-road-seam.spec.ts) varied the starting position in twelfths of a physics step at 10, 16 and 20 m/s. With the correction disabled, five of 36 runs went airborne. The largest rise was 50.4 cm and the longest loss of contact was 21 steps. With the correction active, all 36 kept contact. The largest rise was 5.54 cm, so a small bump remains possible.

| Display rate | Travel after 1.5 s of Gas | Speed then | Total travel after braking for 0.5 s | Final speed |
| --- | ---: | ---: | ---: | ---: |
| 20 Hz | 14.53 m | 16.29 m/s | 20.17 m | 7.12 m/s |
| 30 Hz | 14.52 m | 16.29 m/s | 20.16 m | 7.13 m/s |
| 60 Hz | 14.52 m | 16.29 m/s | 20.16 m | 7.13 m/s |
| 120 Hz | 14.52 m | 16.29 m/s | 20.16 m | 7.13 m/s |

## Giving a squeezed rider room

The [side escort](../../../src/simulation/BicycleEscort.ts) sometimes moved at 0.7–0.9 m/s alongside a wedged bicycle. Each time the car exceeded 0.6 m/s it lost the accumulated wait. A side escort can now count sustained pedal pressure and contact while both vehicles creep below 1.25 m/s. It keeps braking until the car slows to 0.6 m/s or less before pulling away. The existing one-second delay remains.

In the [left-side replay](../../../tests/browser/bike-escort.spec.ts) the longest stretch of low-speed contact fell from 102 to 72 physics steps in the first comparison. The mirrored case fell from 68 to 40. In the pinned-car replay, the original 43 steps of countersteering cleared the car on the outside, missing the old test’s lateral target. A 25-step turn cleared the rear bumper on the intended side. Both inputs remain in the suite with an additional check against touching the car again after reversing. Four repetitions of both turns, both side contacts and the road join passed without retries.

## Two continuous phone rides

Both runs began with New Game at 667 × 375 with the arrow controls at 130%. The automated rider deliberately tapped Skip for scenes, pedalled from the starting alley to the house and rode the chase without teleporting. The first run had geared drive. The second also had the road and escort corrections. The browser emulated touch while other tests ran. These runs measure game time and mission order, not frame rates on a physical phone.

| Run | Median speed out / back | Maximum distance to nearest friendly marker out / back | Game time at pass | Health |
| --- | ---: | ---: | ---: | ---: |
| gear-ride | 15.4 / 13.9 m/s | 65.6 / 105.0 m | 368.72 s | 84.75 |
| gear-level | 15.6 / 14.1 m/s | 66.9 / 44.0 m | 368.48 s | 56.31 |

Each controllable sample of both chase legs had a mounted rider. The distances are to map markers and can change with traffic and steering. Two runs cannot establish a typical gap or damage rate. Both riders stayed on the pavement past the skate park. The lowest sampled heights there were 13.02 m and 13.03 m.

The [previous stall](crossing-traffic.md) remains relevant. At the recorded bank position, holding left and pressing Gas for three of every eleven physics steps for four seconds moved the bike from x = 1913.25 to 1914.06 with gearing, compared with 1913.86 previously. Neither input cleared the bank. Reversing and taking a straight run at the slope still worked in the staged check. The continuous runs did not test a recovery from deep in the bowl.

In both traces the pass count changed from zero to one. The rider dismounted, entered and left the house, reached tutorial stage 3 and walked to the next marker. Ryder (INTRO2) started at 415.35 s and 415.75 s respectively, still with one pass and no recorded subsystem faults, skipped commands or abandoned threads.

To repeat the second ride, start Vite with `npm run dev -- --port 5391 --strictPort` and run the following from the repository root.

```sh
node scripts/research/keyboard-ride.mjs 5391 gear-level --touch --full --health --incidents --ryder --crossings --regroup --compact
```

## First street and menu checks

The [ride profiler](../../../scripts/research/ride-profile.mjs) with `--count --fleet` recorded 603 frames in 20.114 seconds on the first street, or 30.0 fps in desktop Chrome with touch emulation. The measured simulation steps averaged 1.98 ms per frame and rendering averaged 3.62 ms per frame. No recursive Three.js name searches were recorded. Driver queries averaged 410.3 per frame across the four vehicle pools with no full scans observed. World matrix updates still averaged 3,005 calls per frame. These counts can guide further profiling. The run used instrumentation and shared the machine with the opening tests, so it cannot establish a speedup.

[First load](../../../scripts/research/first-load.mjs) matched nine menu and save records between Vite development at `/` and a local production preview at `/web-gta/`. Both provided New Game, disabled Load Game until a save existed and restored slot 4 without page errors. The [public site comparison](mobile-quality.md#public-site-and-local-build) records the differences still seen on the earlier deployment. This check did not deploy a build.

TypeScript and the production build passed. Vite still warned about chunks larger than 500 kB. Vitest reported 20,083 passes and 51 skips. All 134 focused bicycle and control cases passed without retries. A separate group passed 15 cases covering scene skips, recording delays, retries, loading a save and trip skips.

The [uninterrupted prologue](../../../tests/browser/intro-handoff.spec.ts) also passed separately with `SWEEP_FULL_PROLOGUE=1`. Without a Skip press the branch flag stayed zero. Both camera motion sequences played, control returned in the alley at full health with the original BMX and the opening mission was still active. The test stages the trip to the house after that check. The two continuous rides above cover the actual trip.

The terrain installer [proceeded after a support check failed](../../../src/main.ts#L7833-L7839) once for a player position in the bicycle suite and three times for occupied vehicles during the trip tests. Running the [three underpass cases](../../../tests/browser/trip-skip.spec.ts#L33-L92) alone repeated the vehicle warnings. The test adds a synthetic 12% slope beneath a second deck. The motorcycle, BMX and quad all arrived at the expected height and velocity with full vehicle health. The player warning did not repeat in a serial run of the two pickup tests and the passenger crash. Its cause remains uncertain.
