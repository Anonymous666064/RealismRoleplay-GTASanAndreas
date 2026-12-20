# Collisions on the opening ride

[Audit index](README.md) · [Measurements](vehicle-impacts.json) · [Previous ride](bike-traffic.md)

## A brush with a bicycle could give the player a wanted star

The old check used vehicle speed alone. A BMX moving at 3 m/s knocked an officer down and registered a crime even though the officer lost no health or armour. A collision-proof pedestrian could trigger the same response. The [contact calculation](../../../src/simulation/vehiclePedContact.ts) now checks the actual normal and closing speed at each contact, including angular motion of the vehicle. The player and street pedestrians use the same calculation. Each vehicle contributes its strongest closing contact.

The [PC pedestrian function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Ped/Ped.cpp#L3571) calls retail code. The [mobile arm64 build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) calls it at 0x10024b574 and 0x10024b5f4. The decisions at 0x100333064–0x100333128 use single-precision impact intensity and the pedestrian's signed vertical normal recorded at 0x100248200–0x10024821c.

* [Impact thresholds](../../../src/combat/nativeCarPedHit.ts) use strict comparisons. For NPCs, over 12 selects the severe response. Otherwise over 6 causes ordinary damage. For the player the latter threshold is 10. Both use the lower threshold of 3 when the vertical normal is below −0.8. Lighter hits only push.
* The ordinary branch starts at 30 damage and the severe branch at 1,000. The player cannot enter the severe branch. The mobile player branch uses 150 for a train. The branch values and the 0.75 movement factor appear at 0x1003330e4–0x100333268, 0x1003336d8 and 0x100333494–0x1003334bc.
* The [street response](../../../src/simulation/WorldPedestrians.ts#L5561-L5607) accounts for defence and armour. [EventDamage](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Events/EventDamage.cpp#L209-L240) resolves a vehicle to its driver. A player-only target accepts the player driving and rejects an empty bike. Collision protection blocks either. The registration of a crime now depends on an accepted damage event.

The [browser test](../../../tests/browser/bike-strikes-ped.spec.ts) positions the BMX in small increments until first contact with a staged officer. The test imposes speed, defence 1, health 100 and armour 8. The speed needed to reach each threshold varies with the approach angle and geometry.

| Contact | Before | After |
| --- | --- | --- |
| 3 m/s | Down, one star, 100 health | Upright, zero stars, 100 health |
| 6.5 m/s | Down, one star, armour untouched | Down, one star, 78 health and no armour |
| 6.5 m/s with collision protection | Down, one star | Upright, zero stars, armour intact |
| 17 m/s | Down, 100 health | Severe hit, zero health |

The [player on foot](../../../src/simulation/playerCarHit.ts) still has a separate hit task whose injury threshold is approximate. NPC hit-side selection and airborne movement remain approximations. The tests do not establish complete train or pedestrian animation parity.

## A rider could pedal in place on an 18 cm kerb

In the second touch run, from 50.966 to 67.000 seconds, the rider stayed within 42 cm on the east-west axis and 17 cm on the north-south axis near (2347.52, −1391.86). Thirteen of 17 samples had power applied. Twelve showed no front tyre support. The only reported contact in those samples was `lae2_roads23`. Two cars had made contact nearby, but no car was holding the bike at the recorded sample times.

A road probe found a height change from 22.822 to 23.000 metres at the front wheel. The approach mattered. With a running start at 200° the rider crossed. From rest at 227° the frame repeatedly rose above the kerb, removing the collision that would have stopped its fall. Gravity continued to accumulate. A diagnostic run counted 56 lifts in under two seconds.

The [bicycle controller](../../../src/simulation/WorldBike.ts#L790-L795) now cancels downward velocity when it actually lifts the bike onto a low step. It leaves upward velocity, horizontal drive, walls and jumps alone. This is a correction to the browser's tyre approximation. The native bike uses suspension lines.

The [regression on the streamed road](../../../tests/browser/bike-kerb.spec.ts) stages the bicycle at the recorded angle and holds only the accelerator for 2.5 seconds. Before the change, both attempts ended 8 cm behind the start and the lowest sampled vertical velocity reached −9.91 m/s. Afterward the bike advanced over 6.7 m in three attempts, with the rider still aboard. The [bowl test](../../../tests/browser/bike-bowl.spec.ts) still checks the maximum vertical correction per step.

## Crash damage depended on how many contacts the solver generated

The [car controller](../../../src/simulation/WorldCar.ts#L1897-L1921) used the largest impulse assigned to an individual solver point. A bumper with several contacts could absorb the same crash with much less reported damage. Cars now retain both incoming velocities through the end of the step. The existing [two-body calculation](../../../src/simulation/nativeObjectDamage.ts#L139-L158) uses relative speed at each contact, including angular motion and the effective mass of each vehicle. The strongest closing contact sets damage. Rapier still moves both cars. The controller does not apply a second impulse.

For [models 426 and 492](../../../tests/browser/traffic-impact.spec.ts) approaching at 8 m/s each, the bumper produced six contacts. The largest solver value was 93.97. The strongest point in the [PC calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Physical.cpp#L3149-L3226) gives `1.05 × (0.133293 + 0.138600) / (1/1360.95 + 1/1588.41) ≈ 209.25`. The browser returned 209.25 for both vehicles in either update order. Stationary overlap caused no damage. At 20 m/s each the two cars retained 974.08 and 941.67 health. Towing and special bodies still use separate paths.

## Ordinary traffic resumed its route immediately after a hard frontal collision

[VehicleDamage](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Automobile.cpp#L2863-L2875) starts a four-second action. Mobile checks the normal against vehicle forward below −0.4 and impact intensity divided by mass above 0.1 at 0x10043f9f0–0x10043fa74. The action table at 0x100198d5c selects case 19 at 0x100198b08–0x100198b78 and 0x100198c88–0x100198cc8.

[Road drivers](../../../src/simulation/WorldTraffic.ts#L806-L814) and [script action 19](../../../src/simulation/ScriptCarMissions.ts#L237-L243) now use the [same steering rule](../../../src/vehicle/nativeCarCtrl.ts#L563-L570). Release the accelerator, turn further in the current direction by 0.05 radians per 20 ms and limit the angle to ±0.5 radians. Zero starts negative. Brake on the first step past expiry. The [traffic test](../../../tests/browser/traffic-driver-reactions.spec.ts) injects a collision record and checks rear contact, the exact threshold, mission ownership, steering and expiry. Police pursuit tactics are separate.

## The result and reward ran together on a phone

The title in the dismount screenshot occupied one line even though the published text specified two. The [HUD stylesheet](../../../src/style.css#L29-L37) keeps the game's explicit line breaks, with the title in gold and rewards in light text. The [layout check](../../../tests/browser/hud-big-message-styles.spec.ts) reads the published M_PASSR and M_PASSS strings, then verifies two and three distinct lines fit at 844 × 390, 320 × 568 and 1440 × 900.

## Fresh touch runs

Each run used a fresh Chrome session with emulated touch at 844 × 390. The test used the on-screen cinematic skip button, rode the original BMX from the alley, completed the chase, entered and exited the house and started Ryder. It did not set the rider's position, progress or health. The trace stops at the start of INTRO2. The kerb fix was tested separately after the last ride had launched.

| Trace | Changes loaded | First sample with one pass | Ryder started | Health |
| --- | --- | ---: | ---: | ---: |
| `touch-impact-source` | Before the impact changes | 357.733 s | 404.500 s | 71.55 |
| `touch-impact-final` | Contact changes and optional early steering by the test rider | 385.566 s | 432.066 s | 69.51 |
| `touch-impact-verified` | Contact changes, driver recovery, player-only rule and HUD | 369.400 s | 416.433 s | 69.51 |

The 8,807 sampled states contained no reported skipped commands, abandoned threads or subsystem faults. Each ride recorded one mission pass. Ambient traffic, route inputs and timing varied, so the differences in finish times are descriptive.

The second ride recorded a civilian impact at 87.733 s, an officer impact at 89.483 s and one star at 89.966 s. The civilian record carried the ignore flag. The star cleared at 127.700 s. The last ride recorded no wanted level changes. All three runs recorded one car explosion each, a scripted model 404 in the cutscene. These traces do not identify the cause of the [earlier pair of explosions](bike-traffic.md) or prove that every prior wanted star was valid.

## Repeat the checks

With the published world installed, launch the test server from the project root.

```sh
PLAYWRIGHT_TEST=5337 node node_modules/.bin/vite --host 127.0.0.1 --port 5337 --strictPort
```

From another terminal run the [touch driver](../../../scripts/research/keyboard-ride.mjs) with a fresh label. Add `--pass-traffic` to try the second run's early steering. This option changes only the test inputs. The `--incidents` switch records car damage changes, the start of inverted damage, explosions, crime registration and wanted level changes in `incidents.jsonl`.

```sh
node scripts/research/keyboard-ride.mjs 5337 impact-new --touch --full --health --ryder --incidents
PW_PORT=5372 node node_modules/.bin/playwright test tests/browser/{traffic-driver-reactions,bike-kerb,bike-bowl,traffic-impact,bike-strikes-ped,ped-removal,hud-big-message-styles}.spec.ts --workers=2 --retries=0
```

## Verification and remaining limits

TypeScript, the production build and 19,832 unit tests passed. The unit runner skipped 51 tests. Vite still warns about large chunks.

The wider 103-case browser run passed 102 cases. The ejected driver's reaction timed out. A separate 27-case bicycle run passed 26 cases. The kerb test had checked height after the rider had already crossed the pavement. The final focused run above passed all 27 cases without retries, including both earlier failures. The two affected cases each also passed five consecutive runs. The wider suites were not rerun in full after those fixture corrections.

* The driver test now loads both actors and waits for a stationary vehicle before starting. It observes the ejected driver's response while the car leaves. Waiting until the car had already travelled three metres could miss the response.
* The kerb test measures the change in road height along the bike's path and requires forward progress on both axes. The five runs each crossed a 17.76 cm rise.
* The [removal test](../../../tests/browser/ped-removal.spec.ts) now stages three civilian and two gang actors and releases them to normal population management. Its assertions cover removal and fading. It no longer depends on random population selection to supply all five actors.

The rides use browser touch emulation. Real-device frame pacing, interruptions and physical button reach still need device testing.
