# Bicycle grip and the opening chase

[Audit index](README.md) · [Measurements](bicycle-slip.json) · [Earlier steering checks](bike-cornering.md) · [New Game and Load Game](entry-page.md)

## Reproduced problems

**Boarding a moving bike.** While waiting for the mounting animation, [the approach task](../../../src/simulation/BikeApproach.ts) accepted a bike that rolled out of reach. A [touch test in the opening alley](../../../tests/browser/opening-input.spec.ts) deliberately moved it 3.50 m from the player before releasing the clip. The old task started mounting at 3.45 m. The task now resumes walking beyond two metres and starts a fresh animation wait once close enough. The same test mounted at 1.67 m. [Unit cases](../../../tests/bike-approach.test.ts) cover the clip becoming available and the fallback after a failed stream.

**Turning and side impacts.** The old supported bicycle replaced lateral velocity with the forward direction each step. It also assigned a yaw rate from steering and a fixed wheelbase. An impact or spin could disappear in one frame. [WorldBike](../../../src/simulation/WorldBike.ts) now calculates contacts separately and feeds both kinds of bike through one front-to-rear [tyre solver](../../../src/simulation/nativeMotorcycleTires.ts). The front impulse changes the velocity sampled by the rear wheel. Grip, relative ground motion, braking and skidding govern how rapidly the bike changes direction. The rider still controls balance and pitch separately.

| BMX at 12 m/s, first 1/60 s | Earlier controller | Wheel contacts |
| --- | ---: | ---: |
| Side speed after a 4 m/s strike on a dry road | 0 | 3.458 m/s |
| Same strike on a wet road | 0 | 3.592 m/s |
| Yaw after a 3 rad/s spin | 0 | 2.654 rad/s |
| Yaw on first full right input | −0.436 rad/s | −0.192 rad/s |
| Side speed on first full right input | 0 | 0.182 m/s |

The [contact test](../../../tests/browser/bicycle-slip.spec.ts) repeats both directions on models 481, 509 and 510. A deck moving sideways at 4 m/s transfers 0.54 m/s to a stationary bicycle in one step. Placement back on solid terrain after an unloaded placement immediately enables physics. The [force tests](../../../tests/native-motorcycle-tires.test.ts) also exercise a tiny residual force whose squared length rounded to zero in float32. Dividing by that length had corrupted the stopped bike's motion.

**Pinned while turning.** Near the skate park the BMX pointed along the street with its front tyre against the raised pavement. The 16.4 cm lip beside the tyre escaped the forward probe. With full right and throttle the bike moved 0.004 m toward the turn in 2.2 s. Raising the frame alone gained only 0.083 m before gravity pushed it back. The steering check now tests the edge within the tyre radius and uses that support during the climb. In the [street test](../../../tests/browser/bicycle-restart.spec.ts) the rider crossed 2.62 m in 1.8 seconds. Mirrored fixtures check that a 16 cm step works on both sides and a 50 cm wall still blocks the bike. The 35 cm height limit and slope check are browser approximations.

**A companion could coast past the turn.** At 601 s in the no-skip ride, the companion steered hard right but slid along road08_lan2, then turned back into another rider. The kerb was about 18.5 cm high. The first fix depended on throttle. The bike now uses the same side support when rolling forward and steering without pedalling. With the recorded pose and velocity, the player bike advanced 2.25 m along X and 0.60 m along Z in 1.1 seconds before the change. Afterward it moved 1.49 m along X and 3.04 m along Z, rising 19.5 cm.

That player check missed a further problem. The player can steer in the air. A scripted bike lifted at the same edge could lose contact between the front tyre and the sloping surface. It kept sliding at 105 degrees despite full right input. The side probe now allows a further 4 cm of suspension travel on the lower side without adding lift. A separate test starts the computer-controlled bicycle at its recorded position and speed with the same destination. In 1.5 seconds it went from drifting 10.72 m east and 2.81 m south to turning back toward the destination, 2.92 m west and 6.53 m south.

**Shared skid state.** A motorcycle that skidded twice could change wheel grip for every motorcycle for the rest of the session. The browser kept the flag on the simulation. In a [two-bike test](../../../tests/browser/bike-steering.spec.ts), model 461 with 0.65 m/s lateral velocity rolled normally until a second motorcycle skidded six metres away. Then its front tyre skidded on the same surface and input. At 0.80 m/s the rear wheel also changed state. Each axle now checks its own previous state. This follows the [optional PC fix](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Vehicle.cpp#L3369-L3387). It is a deliberate handling choice for both kinds of bike.

**Escort crossing the turn.** On an early touch ride the escort accelerated as the rider braked, stopped across the turn and knocked the rider off at 183.33 s. The controller treated growing lateral distance as clearance. Later rides also showed it overtaking a pedalling rider on the way out and entering the lane too fast on the way home.

[ScriptCarMissions](../../../src/simulation/ScriptCarMissions.ts) checks relative speed in the car's direction and across its lane over the next 1.25 s. A side escort brakes for a predicted crossing. It can resume early when the vehicles face the same way and the rider is past the front or rear bumper. The existing one-second timeout after the last conflict prevents an indefinite wait.

The [mirrored test](../../../tests/browser/bicycle-escort-turn.spec.ts) replays recorded bike positions on a flat road with a simulated escort. The two counts in each cell are left and right approaches. Distances measure the closest centres. The stationary road fixture isolates the controller and cannot reproduce every collision in live traffic.

| Track | Contact frames before | Contact frames after | Closest distance before | Closest distance after |
| --- | ---: | ---: | ---: | ---: |
| Braking into the first turn | 0 / 0 | 0 / 0 | 3.72 m | 4.96 m |
| Pedalling into the first turn | 14 / 14 | 0 / 0 | 2.05 m | 4.50 m |
| Entering the turn on the way home | 82 / 90 | 0 / 0 | 0.79 / 0.31 m | 5.55 m |

The braking case caught premature throttle on both sides before the change. All six tests now confirm that the car resumes after the turn. The test supplies the rider's recorded path throughout, so the car cannot deflect the rider in the replay.

## Riding from the title to the next mission

Each ride used Chrome touch emulation at 667 × 375, 130% controls and the original mission triggers. The driver uses game state to steer, ride, brake and walk. It never awards credit or moves the player directly. Times are game seconds. The [data](bicycle-slip.json) gives the first and last sampled frame of each scene, plus the first controlled frame of each ride leg. The opening script calls PROLOG1 followed by PROLOG3. The [earlier investigation](bike-cornering.md) gives their script offsets.

* **slip-replay** used the earlier development menu and deliberately skipped cinematics. After the first kerb and escort fixes, the chase began at 145.22 s, the return at 218.07 s and the first pass appeared at 371.40 s. After the house visit INTRO2 was running at 418.00 s, still with one pass.
* **title-watch** started a new game and watched all four scenes. The rider reached home ahead of the group. The script froze the companion at 614.57 s. The driver stayed at the destination, where the mission was still waiting at 1197.57 s. This run failed. The [script's 130-unit separation check](opening-rechecks.md#further-chase-observations) requires the rider to return to the group. It remains intact.
* **title-coast** played all four scenes after the first coasting fix. Both chase legs began with zero passes. The escort caught the rider on the return turn around 659 s. The rider repeatedly tried to back out and health reached zero at 856.08 s. This failed run supplied the two additional car tracks and the companion's elevated pose.
* **coast-regroup** deliberately skipped the scenes and used the friendly marker to slow down when the group fell behind. There was one fall and remount on the first leg. On the way home the rider waited 7.5 s when the gap reached 92 m, then continued at 48 m. The pass appeared at 386.80 s. INTRO2 started at 433.62 s with 12.09 health. This run preceded the final two escort and companion changes.
* **coast-final** repeated the route after the changes to companion steering, shared skid state and both escort turns. The driver deliberately skipped the scenes. The first chase leg began at 147.88 s and the second at 218.65 s. The rider waited just under four seconds to regroup, stayed on the bike and earned one pass at 375.28 s. INTRO2 started at 421.88 s. There was one sample of contact with the escort.
* **chase-watch** started with New Game and let PROLOG1, PROLOG3, INTRO1A and INTRO1B finish. Both chase legs ran. There were no sampled escort contacts. The rider stopped for 19.20 s to let the companion catch up, hit a traffic light at 684.67 s and remounted by 690.38 s. The pass appeared at 758.78 s. The player entered the house, came back out and triggered INTRO2 at 805.35 s with 78.15 health and still one pass.

### Remaining issues and limits

The last two runs recorded no skipped commands, abandoned threads or script faults. They check the handoff to Ryder, ending before that mission's objectives. Their results include the final escort and wheel changes. The separate late-loading mount test covers the later reach check. One of the live rides already had its game code loaded before the keyboard change.

The test driver used the friendly marker to stop above 90 m separation and continued below 48 m. These thresholds are for the probe alone. On the uninterrupted ride the companion lost speed and turned around near the final junction. The [junction investigation](#why-ryder-turned-back-at-the-junction) below covers the 19 s wait. A single contact sample can miss a shorter collision. The number of contacts, health totals and crash locations vary with traffic and steering.

## Why Ryder turned back at the junction

The 19.2 s wait on **chase-watch** began before Ryder reached the turn. He was already behind. He then spent 13.83 s crossing a short stretch where another ride took 2.63 s. The active destination was still the house. As the next link became active, he braked into the turn and struck a pavement edge about 16 cm high. His heading went past east, then north, and his speed fell to 0.11 m/s. There was no script freeze at that point.

On level ground, steering into a similar turn at 8, 12, 15 and 18 m/s worked in both directions. The [street test](../../../tests/browser/bicycle-restart.spec.ts) starts at the recorded pose and velocity from 657.016 s, creates a fresh route to the same destination and lets the simulation drive for 3.9 s. The original bike moved 19.46 m east and briefly travelled west. Changing the path or the mission's distance rules proved unnecessary.

[WorldBike](../../../src/simulation/WorldBike.ts) now checks forward steps when coasting and braking. At the junction the horizontal ray passed between separate surfaces. The vertical sample previously reached 6 cm beyond the tyre, so a bike could collide with the higher surface before the next tick. Three runs with only the braking change still reversed direction. The sample now allows one step of forward travel, capped at one tyre radius. Five repeats with that extra reach covered 47.12 to 49.01 m east without reversing. The original wall, grade and height limits remain in place.

The [data](bicycle-slip.json) include each fixture result and four live crossings. The interval starts at the first return sample with Ryder at browser X ≥ 2040 and Z ≥ 1608, and ends at X ≥ 2080. Sampling is approximately every 100 ms.

| Run | Crossing | Lowest speed | Player waited to regroup | Player falls |
| --- | ---: | ---: | ---: | ---: |
| chase-watch, before | 13.83 s | 0.11 m/s | 19.20 s | 1 |
| coast-final, before | 2.63 s | 10.90 m/s | 3.93 s | 0 |
| route-patched, braking change | 2.50 s | 13.91 m/s | 0 s | 2 |
| route-sweep, both changes | 2.67 s | 12.33 m/s | 0 s | 0 |

The two new runs used touch input from New Game through the alley, both legs of the chase and the house. Both deliberately skipped cinematics. On **route-patched** the player fell near the plaza and at a traffic light, remounted twice and reached INTRO2 with 47.66 health. Ryder got far enough ahead for the script to hold him temporarily. The driver never had to stop for him. There were 16 samples of contact with the escort. On **route-sweep** the player stayed mounted, with no sampled escort contact. The first pass appeared at 363.67 s and INTRO2 started at 410.67 s. Health fell to 23.77 on the outward leg and 10.57 on the way home. Check survivability across more runs. Traffic and separation differed, and the faster baseline crossing shows why two full runs alone cannot isolate this fix.

## Parked bikes and vehicle contacts

The [parked bike test](../../../tests/browser/bike-kerb.spec.ts) counts calls into the physics engine over 60 steps. With the live prop lookup enabled, a sleeping BMX made 960 contact queries and 120 wheel animation probes. A scooter made 840 contact queries. The initial measurement also included one ground check per vehicle as the bike settled. After settling, both now make zero animation probes and zero prop scans while asleep. An impulse applied between the control and physics steps re-enabled all 16 BMX and 14 scooter collider checks immediately. The independent terrain streaming check still runs.

Cars, bikes and the fallback prop handler now [share a collision pair traversal](../../../src/simulation/vehiclePropContacts.ts). It reads the collider count once per scan, retains each collider's own contact and clears old pairs when a vehicle is disabled. [Unit tests](../../../tests/vehicle-prop-contacts.test.ts) cover this behavior. These are query counts. The effect on frame rate on a physical phone remains unmeasured.

## Finding a companion on a phone

The return leg sets a friendly character blip at INTRO1 offsets 10774 and 10782. The live radar used the same tiny size and distance fade as the desktop. At twelve times radar range, the coloured triangle was almost transparent. A [canvas test](../../../tests/browser/touch-radar-mode.spec.ts) measured a peak alpha of 1 out of 255 in blips-only mode. The touch renderer now gives friendly entity markers a minimum half-size of 2.5 radar units and a minimum draw opacity of 85%. The peak after compositing over the black border was 250. Desktop markers, ordinary targets, sprites and the full map retain their previous rules. These measurements use the 220 × 220 canvas before CSS scaling.

## Reference limits

The [PC BMX implementation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L77-L87) delegates to CBike. The [base control function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bike.cpp#L522-L526) still calls the original executable. The [mobile reference](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) supplies the missing wheel routine. The [probe](../../../scripts/research/bike-brake-reference.py) samples combined slip and pedal response in the ARM64 range 0x1004779dc to 0x100477cf8 using a fixed basis and two loaded wheels. It reproduced the 90 slip cases and 80 brake cases byte for byte. These checks cover the wheel calculation. They leave full native suspension, rider dynamics, traffic and route equivalence unproven.

At this revision W and S together travelled 10.29 m in 1.734 s. The pedals cancelled net gas while the separate straight-line boost still saw Accelerate. The [later recheck](pedals-and-door.md) covers the fix. W with Space still creeps slightly. Space alone held the bike.

## Reproduction

Run the reference commands with Unicorn installed and BINARY pointing at the pinned executable. The live command uses actual touch input with 130% controls on a 667 × 375 Chrome viewport. Leave the development server running on port 5391.

```sh
python3 scripts/research/bike-brake-reference.py "$BINARY" --slip | cmp - tests/fixtures/bike-slip.json
python3 scripts/research/bike-brake-reference.py "$BINARY" | cmp - tests/fixtures/bike-brake.json
npx playwright test tests/browser/opening-input.spec.ts -g 'rolls away'
npx playwright test tests/browser/{bicycle-restart,bike-kerb,bicycle-escort-turn,bicycle-slip,bike-escort,bike-steering,touch-radar-mode}.spec.ts --workers=1
node scripts/research/keyboard-ride.mjs 5391 chase-watch --touch --full --compact --watch --regroup --health --incidents --pass-traffic --ryder
node scripts/research/keyboard-ride.mjs 5391 coast-final --touch --full --compact --regroup --health --incidents --pass-traffic --ryder
```
