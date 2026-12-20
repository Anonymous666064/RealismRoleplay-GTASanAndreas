# Steering and wheel contact on the ride home

[Audit index](README.md) · [Previous ride](opening-scripts.md)

## When the escort turns around

The [PC steering entry](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarCtrl.cpp#L955-L958) forwards to the game. In the [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a), 0x100199430 places the car to one side, 0x1002cb450 converts the offset to world coordinates and 0x10019ce18 adds the leader's motion. Subtraction at 0x10019cec0 preserves either sign at half a turn. The comparison at 0x10019cfc4 selects the pedal response.

The browser [escort](../../../src/vehicle/nativeCarCtrl.ts) had a separate steering cap and used a different angle range from other road drivers. In the [first regression](../../../tests/native-car-ctrl.test.ts), an eastbound vehicle with its target directly west asked for +0.7 radians of steering. It now asks for −0.7, and the mirrored situation gives +0.7. This holds with and without a traffic scan. A [second check](../../../tests/native-car-ctrl.test.ts) puts the moving target at x = 2300.50006. At this world coordinate the difference rounds to half a metre. The old driver accelerated fully. The new one applied 0.1 brake and still accelerated for x = 2300.50013.

The recorded switchback and its mirror both passed with no contact and a minimum centre separation of 2.90 m. The controller still yields to a bicycle that [turns across the car](chase-direction.md#when-the-escort-catches-the-bicycle-in-a-turn).

### How much did steering change during play?

The first new touch run staged travel to the house. For each call to the side escort controller after its bicycle clearance checks, a temporary observer also computed the old response on the same state and cached traffic. Only the new response controlled the car. Across 1,863 calls the maximum absolute differences were 0.000041 radians of steering, 0.000040 accelerator and 0.000039 brake, rounded up. No change of direction exceeded 0.01 radians. The boundary tests establish a discrepancy, but the ride did not hit those cases.

The rider remounted after falling near x = 2352, finished with 75.118 health and got one pass. The touch driver walked through the house and reached INTRO2 at 323.65 seconds. No abandoned script, skipped command or subsystem fault appeared at handoff. This run preceded the pavement change below.

## A sudden turn with the steering released

At 290.383 seconds on the [previous full ride](opening-scripts.md), the BMX was moving east at 19.07 m/s near (2088.47, −1617.77). Within 100 ms it was turning at 6.98 radians per second with steering still zero. Both tyres were off the road. The closest sampled car was 7.53 m away. The on-screen direction changed from ahead to behind as the bicycle spun. The companion was still east of the rider.

The [PC bike](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bike.cpp#L138-L144) creates four suspension lines and [tracks each line's contact](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bike.cpp#L465-L498). The browser also has rigid round tyres. The front tyre caught a corner of the pavement roughly 17 cm above the street. There was no vertical face in front of the bike, and a probe along the axle path missed the corner.

[WorldBike](../../../src/simulation/WorldBike.ts) already checks for upward impulses at level joins. For a tyre hitting the side of an edge, it now checks for support at the same axle and tests the surface just inside the contact on that mesh. A low flat top can raise both axles from their supported pose. The initial correction raised only the front and the rear hit next. The final correction keeps the forward motion and steering command while discarding the twist from that collision. This is a workaround for the browser's tyre shape. A normal flat ride does not run the new probe.

Seven runs used the four street meshes from the recorded location with no traffic, an initial speed of 19.07 m/s and starting offsets from −0.16 m to +0.32 m. Over 48 physics steps the maximum turn rate ranged from 7.90 to 8.15 rad/s before the change and 0.40 to 0.50 afterward. Each run spent 11 steps in the air before the change and three afterward. The [simplified mirrored test](../../../tests/browser/bicycle-road-seam.spec.ts) covers five starting points on each side. Previously, all ten drifted at least four metres sideways. The regression allows less than 75 cm.

## Other turns on the way out

[The offline reader](../../../scripts/research/ride-turns.mjs) checks consecutive samples less than 280 ms apart. It looks for speeds over 5 m/s, steering magnitude under 0.2 and an increase in absolute turn rate from below 2 to at least 4 rad/s. It waits 1.2 seconds between reports. These thresholds flag events for inspection. They do not change the game. The steering and speed are from the first sample. The reported car contact and nearby surfaces are from the second.

```sh
node scripts/research/ride-turns.mjs artifacts/gameplay-audit/touch-*/trace.jsonl artifacts/gameplay-audit/keys-*/trace.jsonl
```

Of the 126 nonempty traces available before the final ride, 72 had consecutive measurements with both steering and turn rate. The reader found 52 events. Two had a sampled car contact. Of the remaining 50, 34 from different rides were near the northern car park, between x = 1525 and 1545 and y = −1045 and −1035. All 34 listed road03_lan2 and cpark04_lan2. A name in this list shows proximity. It does not prove which surface pushed the bike.

Three replays on the original street surfaces confirmed contact with the edge of road03_lan2. With seven starting offsets each and the new corner check disabled, 19 of the 21 runs exceeded 4 rad/s. With the check enabled none did.

### Replaying all 34 approaches

The [browser test](../../../tests/browser/bicycle-pavement.spec.ts) loads the city once and copies road03_lan2, cpark04_lan2 and freeway6_lan2 into a fresh simulation per approach. Each start uses the sampled position, orientation, speed, turn rate, vertical speed, lean and steering. The log lacks the direction of horizontal velocity, so the replay points that velocity along the initial heading. The rider pedals without new steering for 48 steps at 60 Hz. Both versions use identical inputs. These are selected failures in a single area. Their frequency does not measure a new player's chance of hitting the corner.

| Measurement over 0.8 seconds | Before (`e302efe1`) | After (`f69fe45f`) |
| --- | ---: | ---: |
| Runs reaching 4 rad/s | 34/34 | 0/34 |
| Median peak turn rate | 5.398 rad/s | 0.928 rad/s |
| Highest turn rate | 8.152 rad/s | 2.150 rad/s |
| Median forward distance | 11.889 m | 16.297 m |
| Median absolute sideways distance | 7.576 m | 0.244 m |
| Median steps airborne | 2 | 2 |
| Most steps airborne | 11 | 5 |
| Riders still mounted | 34/34 | 34/34 |

In the [paired measurements](../../../tests/fixtures/bmx-pavement.tsv), `early` is the peak absolute turn rate over the first 18 steps, `spin` covers all 48 steps, and `forward` and signed `side` are metres relative to the starting heading. The `air` column counts steps off the ground and `occupied` is 1 when mounted. In the first 0.3 seconds the median peak turn rate fell from 5.398 to 0.246 rad/s. Over the full run, median peak vertical speed rose from 1.597 to 3.725 m/s as the rider travelled farther along the road. The tests establish better directional control. Vertical comfort still needs separate evaluation.

```sh
node node_modules/.bin/playwright test tests/browser/bicycle-pavement.spec.ts --workers=1 --retries=0
```

## Full touch check

The final run used the committed game at `f69fe45f` on a local Playwright development server, with desktop Chrome emulating a 667 × 375 touch screen and 130% controls. The driver opened New Game, tapped Skip during scenes, rode from the alley and used touch throughout the chase. Travel to the house was part of this test. Live traffic varied, and the driver knew the route.

At x = 1525–1545 the largest sampled turn rate was 0.217 rad/s at a peak speed of 20.27 m/s. On the return leg, x = 2087–2099, it was 0.783 rad/s. The bicycle passed the original inbound corner about three metres farther north, so the isolated geometry checks above provide the direct comparison. Across 526 outbound and 784 return samples with control at mission offsets 7319 and 11567 the rider stayed mounted, with no reported contact with the escort. The finish sequence started with 32.416 health.

```sh
node scripts/research/keyboard-ride.mjs 5396 pavement-full --touch --full --compact --health --ryder --crossings --regroup --street-scripts
node scripts/research/ride-turns.mjs artifacts/gameplay-audit/touch-pavement-full/trace.jsonl
```

The script awarded one pass at 368.666 seconds. The driver walked through the house tutorial and reached the next marker. INTRO2 started at 414.733 seconds with one pass, story stage 1, tutorial state 3 and 32.416 health. The trace reported no abandoned scripts, skipped commands or faults. This checks the transition into INTRO2. It does not cover the rest of that mission or establish the difficulty across traffic patterns.

### A separate collision after the corner

At 198.050 seconds near (1553.55, −1038.43) the rider struck a near-vertical freeway support after landing. Turn rate reached −8.26 rad/s. Replays starting at 197.850 and 197.950 seconds with the city surfaces reached absolute peaks of 8.857 and 8.898 rad/s. Removing only freeway6_lan2 in those isolated runs reduced the peaks to 0.089 and 0.111 rad/s. The rider stayed mounted and recovered in the full run. The game retains the collision response against the column.

TypeScript, 3,959 targeted unit tests in 36 files, 55 browser checks and the separate 34-approach browser test passed. The production preview matched all nine [menu and load records](README.md#first-session-checks--december-16) from the development server. The browser checks ran with one worker and no retries.
