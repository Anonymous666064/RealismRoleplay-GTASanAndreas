# Uncommanded bicycle turns and bunny hops · December 16

## Why the bike turned with steering released

A [north bank replay](crossing-traffic.md) missed its eastward exit. One trace showed a change from +43° to −92° while steering input stayed at zero. The rider still reached the pavement and left in the wrong direction. Other attempts really did stall below the lip. The terrain can also turn a wheel on contact, so I tested the upright correction by itself.

The [original roll test](../../../tests/bike-upright.test.ts) only applies rotation about the forward axis. On a slope that axis has a vertical component. The [physics loop](../../../src/simulation/WorldBike.ts) used the total vertical rotation as the next step's heading rate and then added another upright correction. The first correction was effectively steering the next frame.

The [full physics test](../../../tests/browser/bicycle-roll.spec.ts) mounts each of the three bicycles, places it in clear air with zero spin, ±0.55 radians of pitch and ±0.2 radians of roll, and advances 30 steps without steering. In all twelve combinations the original forward vector drifted by 86.17° in half a second. At `281f5602` the maximum drift was 0.000077°. The right side of the frame still returned toward level.

The [heading calculation](../../../src/simulation/nativeBicycleBalance.ts) differentiates the horizontal direction of the frame using its angular velocity. This removes rotation about forward while carrying actual spin through the turn. When the nose is nearly vertical the projection becomes poorly conditioned. The denominator floor bounds amplification to twice the angular speed. This is a browser physics choice. [Unit checks](../../../tests/bicycle-balance.test.ts) cover genuine spin in either direction and the vertical limit.

## Escaping the bowl

The phone probe staged the [same bank start](../../../tests/browser/bike-bowl.spec.ts) at (1913.25, −1381.24), with a 667 × 375 viewport, arrow steering and buttons at 130%. It held left and Gas for one second, then Brake for 3.7 seconds, then used seven Gas presses and held the last one. It checked for a mounted rider past x = 1921 above 12.8 m with ground contact. The input times varied by frame.

| Controls after reversing | Cleared the east lip |
| --- | ---: |
| Before the heading correction, long presses | 7 of 12 |
| With the heading correction, long presses | 6 of 8 |
| With the heading correction, short taps | 3 of 8 |

Long presses typically began 14 physics steps apart with two steps released. The first six short taps were released immediately, with roughly ten steps between presses. Short taps reached a peak pedal coefficient of 10 compared with 5.0001 for long presses. Peak power alone did not predict a clean exit. Some attempts reached street height and stayed stuck with the rear wheel on the bank. These are timing-sensitive trials, not evidence that the bowl is fixed.

## New Game through the next marker

One [continuous touch ride](../../../scripts/research/keyboard-ride.mjs) with the heading change used `5391 roll-ride --touch --full --health --incidents --ryder --crossings --regroup --compact`. It used Skip for scenes and rode from the alley without staging the trip. The median speeds were 15.6 and 13.7 m/s on the two chase legs. The nearest friendly marker got as far away as 100.6 and 108.1 m respectively. No controllable sample on either leg lacked a mounted bicycle. The route passed the bowl on the pavement at a minimum sampled height of 13.03 m.

The player received one pass, walked through the house lesson and reached Ryder at 419.93 s with tutorial stage 3, 66.47 health and one pass. No skipped commands, script faults or abandoned threads were recorded. This ride preceded the hop changes below.

## Measuring a kerb before hitting it

Two of 136 browser cases failed during a broader run. The [restart and coasting checks](../../../tests/browser/bicycle-restart.spec.ts) took the initial measurement after sending steering. Delaying that measurement by two animation frames reproduced both failures. The measured rise was zero and −1.0 cm even though both bikes crossed the kerb. Sampling before input in `2aca1e84` measured 17.85 cm and 19.55 cm with the same delay. The original height and movement limits remain.


## Charging and releasing a hop

The old charge cleared the rider's input before processing the pedals. Sprint could put drive straight back to 1 and the service brake went to 0. The [PC charge](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L201-L211) cuts gas once the blend exceeds half. The [launch](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L113-L129) includes a turning force. The [physical calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L729-L746) takes the lever arm from the centre of mass.

At `ed1f1fe4` the [bike](../../../src/simulation/WorldBike.ts) cuts the resulting drive during the charge and preserves the brake. Takeoff applies both lift and pitch when both axles have contact. The [launch test](../../../tests/browser/bicycle-hop-launch.spec.ts) exercises all three bicycles. At full charge the initial pitch rate rose from 0–0.0024 to 0.87–0.88 rad/s. The front rose about 7.7° and the bike climbed 0.84 m. The rider landed upright and mounted on each bike. Measured drive during the charge fell to zero and braking during a separate rolling charge reached 1. [Press](../../../tests/bmx-hop-press.test.ts) and [large hop](../../../tests/bmx-huge-hop.test.ts) checks cover the input and impulse rules.

The bowl still resists escape. In eight more touch trials the rider held Gas and began charging near x = 1909, 1910, 1911 or 1912, twice each, then released after roughly 340 ms. Only three attempts cleared the lip.

## Takeoff at the bank

At `b2394122` the player’s cycling skill and fat affect lift and pitch together. The [PC launch callback](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L113-L129) uses stat modifier 6. The [mobile probe](../../../scripts/research/emulate-bmx-hop.py) executes the corresponding arm64 callback at `0x10045a2e0` through the mode 6 call, stopping just before the force calculation. It requires a locally supplied [pinned executable](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) and Unicorn 2.1.4. The [browser calculation](../../../src/simulation/nativeBicycleHop.ts) reproduced all 13 [measurements](../../../tests/fixtures/bmx-hop-reference.json) exactly. At full charge, fat 200 and skill 0 still give a 6 m/s impulse. At fat 1000, the [mounted player test](../../../tests/browser/bmx-hop-controls.spec.ts) measured 3 m/s with zero skill and 9 m/s with maximum skill.

The callback checks the contact timers on both axles. Previously the browser repeated two ground queries at launch and rejected the jump if either wheel had just left the road. The [physics step](../../../src/simulation/WorldBike.ts) now reuses the existing tyre samples and the [suspension timer](../../../src/simulation/nativeBikeSuspension.ts). A hit lasts four native time steps, or 80 ms. A test that withholds both contacts at 60 Hz still gets lift after four frames and zero after five. This memory only affects hop eligibility. The bicycle still samples one support per axle, unlike the four separate suspension lines in the reference.

| Touch approaches to the north bank | Impulse applied | Crossed the east rim mounted |
| --- | ---: | ---: |
| Before | 5 of 8 | 3 of 8 |
| With the contact timers and stat modifier | 6 of 8 | 4 of 8 |

The runs used the same four charge thresholds twice each. Touch events reached slightly different physics frames. These small samples do not establish an improved success rate. In one run the front tyre had just lost support. Its timer still read 3.17 and the rider received a 5.3 m/s impulse. The bike landed on the bank, reversed spin and left on the other side. With steering at zero, vertical angular velocity went from about −1 rad/s before landing to +7.5 rad/s ten frames later. Two other attempts had at least one expired timer and correctly received no impulse.

The [replay](../../../scripts/research/bowl-hops.mjs) starts a new game, ends the introduction for this experiment, places a rider at the bank and sends touch input. Run it against the development server in a separate terminal. Each trial writes the frame data, endpoint, launch and screenshot to `artifacts/gameplay-audit/bowl-hops/`. Two separate one-trial checks of this script crossed the east rim. They are excluded from the table.

```sh
PLAYWRIGHT_TEST=5391 npm run dev -- --port 5391 --strictPort
node scripts/research/bowl-hops.mjs 5391 8
```

## Spin on landing with no steering

Run `node scripts/research/bowl-hops.mjs 5391 --landing` with that server. This experiment restores the recorded position, orientation and velocities 40 physics steps after takeoff, on a newly mounted BMX. It holds the accelerator with steering at zero. It does not restore every rider or wheel state. Each of the three pages records 45 steps. The first reported contact with `laeskateparkla` was at step 4 in all three. The turn is the absolute net heading change from the last pre-contact pose through step 44.

| Setup | Peak vertical angular speed (rad/s) | Turn |
| --- | ---: | ---: |
| All shapes enabled | 6.68 | 96.0° |
| Omit frame shape 0 | 7.78 | 184.9° |
| Omit rear wheel shape 15 | 5.71 | 60.5° |

The two surfaces at the rear wheel had different slopes. Both the frame and tyre could turn the rider independently. On the first contact with all shapes enabled, angular speed rose from 3.04 to 4.16 rad/s during the controller update, before the next physics integration. Projecting angular velocity into a heading rate is sensitive to pitch. Four experimental variations on the heading calculation and airborne rotation limits lowered peak yaw but still ended on the bowl floor, below 10.3 m. At `71b5ab9c` the gameplay code still used both shapes and the original heading calculation. The reference uses suspension lines where this bike uses solid tyre spheres. The comparison leaves open how much turn a matching landing should produce.

## Separating a new impact from the existing turn

The heading calculation divides by the squared horizontal length of the forward vector. That preserves an existing turn when the rider pitches up. Applying the same division to a new contact impulse can substantially increase the spin. At `b46413c5`, [WorldBike](../../../src/simulation/WorldBike.ts) supplies the angular velocity from immediately before a recorded collision. The [calculation](../../../src/simulation/nativeBicycleBalance.ts) preserves the old turn and adds the vertical part of the impulse after removing rotation about the frame's forward axis. The collision solver, both contact shapes, damage and normal steering are unchanged. This is a browser correction. There is no matched mobile landing trace.

The [browser regression](../../../tests/browser/bicycle-roll.spec.ts) drops the BMX onto one flat patch at the recorded angle of the north bank. The first impact occurred at step 2 with angular speed 2.954 rad/s. The old controller increased that to 3.871. The changed controller reduced it to 1.352. The rider stayed mounted. The [unit tests](../../../tests/bicycle-balance.test.ts) check level ground, steep positive and negative pitches, impacts along the roll axis and the limit near vertical.

In the city replay a second baseline with all shapes turned 177.7° and peaked at 7.53 rad/s around vertical. The staging pose can leave different contacts in the solver. The [probe](../../../scripts/research/bowl-hops.mjs) now ignores contacts reported before the first integration at the new position. It records total angular speed on either side of the controller update and whether the rider stays mounted.

Four consecutive attempts with all shapes turned 70.49° and peaked at 4.24 rad/s around vertical. On contact the controller reduced angular speed from 3.224 to 1.661 rad/s. A further three-way check measured 70.49° with both shapes, 76.58° without the frame sphere and 34.23° without the rear tyre sphere. The rider remained mounted in all three. The all-shapes endpoint was at 10.28 m, **still inside the bowl**. This fixes the extra rotation during the impact. A reliably successful jump over the lip remains open.

The focused Chrome run passed 76 bicycle, traffic, escort and touch checks with retries disabled. The nine checks repeated after clearing old turns on vehicle placement included the new landing regression, braking on the way home, backing away from the curved bank and pedalling out of both bowls. These runs overlap.

## Work before the first frame of a new car

[Car installation](../../../src/simulation/installNativeCar.ts) forced an update of every city object's world transform just to check the root. This also missed a changed parent above the scene. At `6cd886ce` the check updates the ancestor path and root only. The [regression test](../../../tests/native-car-install.test.ts) checks both traversal and transformed parents.

[Head tracking](../../../src/render/NativeCharacter.ts) walked the skeleton before publishing the current pose and used the actor's previous world transform. Moving the actor and target together by (−12, 0, 9) changed the head direction by 50.93°. At `ac07deb0` the neck transform comes from the current actor and local bone chain. The [translation replay](../../../tests/browser/head-look.spec.ts) showed zero drift in four repetitions.

The [profiler](../../../scripts/research/ride-profile.mjs) with `--count` counts nested `updateMatrixWorld` visits. The comparison used the same probe with the two render paths from `ed1f1fe4` and then the changes through `ac07deb0`. Each sample covers about 9 s in the alley and 20 s riding in Chrome with touch emulation.

| Mean per rendered frame | Alley before | Alley after | Road before | Road after |
| --- | ---: | ---: | ---: | ---: |
| Visits inside forced scene updates | 1,277.95 | 0 | 26.37 | 0 |
| Visits inside head tracking | 54.26 | 0 | 18.95 | 0 |
| Head tracking calls | 6.01 | 6.42 | 3.99 | 5.95 |
| All matrix visits | 3,819 | 2,671 | 2,898 | 3,020 |
| Render time in ms | 3.31 | 3.99 | 4.43 | 3.77 |

The original alley sample had 67 forced scene updates over 271 frames. Those traversals disappeared. Actor counts and other work varied between runs, with more total visits on the road in the second sample. Both ran near 30 fps. This comparison establishes that two sources of redundant work are gone. It does not establish a frame rate gain on a phone.

## Watching the opening through to the house

The second continuous run added `--watch` to the first ride's options, used a fresh profile and sent no scene skips. It used the heading and hop changes before the final raw throttle guard and the two render changes. It used Chrome at 667 × 375 with arrow steering and 130% buttons. The prologue trace included PROLOG1 and PROLOG3, and returned control at 193.43 s. INTRO1A appeared from 305.98 to 405.65 s and INTRO1B from 416.35 to 495.88 s. These are sampled game times.

| While riding with control | First leg | Return |
| --- | ---: | ---: |
| Median speed in m/s | 15.0 | 13.5 |
| Median distance to nearest friendly marker in m | 35.5 | 70.0 |
| Maximum distance to nearest friendly marker in m | 92.8 | 151.1 |

The lowest sampled player height by the skate park was 13.03 m. The largest marker gap occurred at 660.78 s, before the crash. At 679.97 s the bicycle hit `trafficlight1` near (2352, −1664) at about 18.8 m/s. The incident log recorded an exit at the same step. The player was riding again at 684.78 s and arrived at the house at 695.95 s. The first save instructions followed. Marker distance alone cannot tell which rider was ahead.

The actual group was closer than the marker at both peaks. Comparing the player to script locals 65–67 on the map, the nearest companion at the two marker peaks was 10.6 and 33.3 m away. Median distances to the nearest companion were 23.6 and 23.0 m. At the widest separation on the return, the nearest active companion was 133.1 m away at 686.58 s, just after remounting. This excludes the parked third companion. INTRO1 at byte 466173 puts bike 78 below the map and at 466253 and 466260 freezes character 67 and that bike. The recorded height of −49.84 for that companion is consistent with deliberate script staging.

At 802.65 s the rider reached Ryder on foot and INTRO2 started. The tutorial was at 3, the mission stage was 1, health was 68.02 and the pass count was still one. There were no recorded skipped commands, abandoned threads or subsystem faults. The run ended at mission start. A successful handoff still leaves a long gap to close after a crash.

## Verification and limits

* TypeScript and the production build under `/web-gta/` passed. The build still warned about chunks over 500 kB. Vitest reported 20,089 passes and 51 skips.
* All 138 bicycle and related browser cases passed with retries off before the final throttle guard and rendering work. A later set covering the changed paths, opening scenes, pedestrians and traffic produced 64 passes, two skips and one failure setting up a conversation.
* The [conversation replay](../../../tests/browser/ped-converse.spec.ts) exhausted 400 population attempts without a speaker in its flat test world. It now creates two ordinary pedestrians at known positions and checks the original reactions. It passed five repetitions. The [storm drain placement test](../../../tests/browser/gang-hangout.spec.ts) also had a mismatch between a forced model roster and the live district mask. The mask was 2 or 4 across two runs, while the forced model required 4. The fixture now supplies the matching mask until loading finishes. All 11 follow-up cases passed, including live district and Grove Street population. These runs overlap.
* All nine [entry and load checks](entry-page.md) matched between the development server and local production preview, including New Game and restoring slot 4. This did not update the [public deployment](mobile-quality.md#public-site-and-local-build).
