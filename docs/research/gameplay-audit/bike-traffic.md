# Steering and traffic on the first two bike rides

[Starting a game](entry-page.md) covers the campaign menu, loading a save and the first terrain download. [Bicycle grip and the opening chase](bicycle-slip.md) covers tyre slip, two street edges, the escort car and finding a companion on the phone radar.

[Opening ride and bike physics](bike-cornering.md) covers the uninterrupted prologue, boarding, wheel contact, braking and the escort car.

[Two touch replays](compact-controls.md) cover the ride to Ryder and the controls that overlapped on small screens.

[Vehicle impact checks](vehicle-impacts.md) cover unwanted stars on light contact, crash damage, traffic reactions and the mission reward on small screens.

[Audit index](README.md) · [Measurements](bike-traffic.json) · [Previous ride](first-ride.md)

## Why the rider oversteered

At 17 m/s on the first chase straight, full steering taps could send the bike to the browser's 2.5 rad/s turning cap. The old bicycle calculation multiplied steering lock by a blend based on speed. It bypassed the grip and lean calculation that motorcycles used. In the first fixed-speed check, seven identical steer inputs gave the BMX the same steering fraction at 3 and 17 m/s.

The [PC bicycle controller](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bmx.cpp#L77-L87) calls the base bike controller. The [mobile arm64 build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) does the same at 0x100458c3c. At 0x100452bec–0x100452d68 the controller limits steering using speed, tyre contact, grip and lean.

A second defect appeared once the test stepped physics between inputs. The mobile handler negates the pad axis at 0x1004563b0. The wheel angle is positive left. The [lean matrix](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Bike.cpp#L553-L563) rotates about [positive Y](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Core/Matrix.cpp#L189-L197), so a positive lean moves the top to the right. At 0x100452d18–0x100452d44 matching signed values double the allowance. This helps a rider steer out of a lean. The browser passed both values as positive right and gave extra lock into a turn.

[WorldBike](../../../src/simulation/WorldBike.ts#L734-L760) now converts at the boundary of the [shared bike calculation](../../../src/simulation/nativeBikeControls.ts#L6-L24). The [running physics test](../../../tests/browser/bike-steering.spec.ts) starts the bike upright at a prescribed speed and applies seven frames of steering at 60 Hz on a flat surface. Both directions on models 481, 509 and 510 are checked. The BMX at 17 m/s went from 2.50 rad/s with the incorrect sign to 1.35 rad/s in either direction. At 3 m/s the wheel kept the full smoothed input. The wheelbase, lean response and mapping from wheel angle to body rotation remain browser approximations.

## The 23-second delay

The [earlier recording](first-ride.md#touch-replay) showed repeated contact with a model 405 at the return junction. The [controlled replay](../../../tests/browser/bmx-traffic.spec.ts) uses the original car positions and headings from 229066–229866 ms. It places them in the rider's starting frame, plays the car's braking path and holds its final position. A physics-driven BMX starts at 8.15 m/s and pedals for two seconds. Three repetitions produced the same results.

| Steering right then left, time each way | Contact frames out of 120 | Forward travel | Still seated |
| --- | ---: | ---: | --- |
| Straight | 87 | 6.28 m | No |
| 0.233 s | 6 | 22.96 m | Yes |
| 0.300 s | 0 | 23.25 m | Yes |
| 0.367 s | 0 | 22.13 m | Yes |

Early steering clears the recorded approach. Traffic, road slope and other riders vary in the live game. The fixed path cannot reproduce the stopped driver's later decisions or explain all 23 seconds. The original recording did not capture the driver's seed. New [ride traces](../../../scripts/research/keyboard-ride.mjs) record the vehicle identity, health, recovery clock, driver action and reason for stopping.

## Three traffic and mission defects

* The browser assigned a new seed when giving a driver a fresh order. Sending the same mission twice flipped one car's steering from −0.588 to +0.588 radians in the [regression](../../../tests/script-car-missions.test.ts). Mobile reads the vehicle seed at 0x1001999d8 for mission 60 and 0x100199c2c for the close pursuit offset. [Scripted drivers](../../../src/simulation/ScriptCarMissions.ts), [ambient traffic](../../../src/simulation/WorldTraffic.ts) and [patrols](../../../src/simulation/WorldPolice.ts) now read the car's own seed. These steering branches are separate from the opening car's escort order.
* Distant traffic refreshed its hazard limit every fourth physics step with a second random seed. The [PC loop](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarCtrl.cpp#L904-L920) uses the game frame and vehicle seed. The [browser](../../../src/simulation/WorldTraffic.ts#L733-L737) now reads the [game clock](../../../src/main.ts#L5899) and suppresses duplicate checks within one frame. In the [road test](../../../tests/browser/traffic.spec.ts) seed 15 retains speed limit 16 between frames 41 and 45, then sees the new barrier. The previous loop applied zero on the second step of frame 41. Nearby vehicles still check every physics step. Mobile recovery at 0x10018a73c–0x10018a750 uses 20,000 plus 500 times the seed's low four bits in milliseconds. The test also checks the 27.5 s boundary.
* Assigning an [escort or wander task](../../../src/simulation/ScriptCarMissions.ts#L489-L498) to a driver could leave a functional engine switched off and reuse the short wait from a previous order. Setup now follows the [mission task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexCarDriveMission.cpp#L32-L47), [wander task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexCarDriveWander.cpp#L13-L27) and [autopilot timer](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/AutoPilot.cpp#L55-L58). The [browser test](../../../tests/browser/script-car-drive.spec.ts) switches the engine off before both commands, checks that a requested speed of 10.75 becomes 10, and verifies movement. Unit tests cover the broken engine case.

The installed INTRO1 script gives the driver in local 50 a left escort order for car 51 at offsets 463065, 463522, 465076, 467249 and 467722. The task at 468294 switches to wandering. The stopped-engine test deliberately sets up the conflict. These script sites establish where the setup runs, without proving a prior stall at every site.

## Touch runs

Each trip started in a fresh Chrome session at 844 × 390 with emulated touch. The driver used the on-screen Skip control for cinematics and rode from the alley. No checkpoint, position or health was set by the test. The optional traffic avoidance changes the automated rider's input only. It does not add steering assistance to the game. The measurements use game time from each session.

| Recording | Outcome |
| --- | --- |
| `opening` | The fixed route ran into a model 517, then a 596. The first wanted level appeared at 83.85 s. Health reached zero at 168.98 s. The test timed out trying to remount after respawn. The reason for the wanted level is unresolved. |
| `steer` | Earlier steering avoided the first blockage. A development server reload interrupted the outbound chase. Excluded from completion results. |
| `replay` | After contact with a crossing model 426 the rider fell between two wrecks, took damage, remounted and failed to ride clear before dying. The cause of the explosions remains unresolved. |
| `steering` | With the shared grip limit and the old lean sign, the rider clipped a 566 and repeatedly touched a traffic post over 45.68 s. The mission passed at 403.52 s. Ryder started at 450.25 s with 54.26 health. |
| `actual` | With the corrected lean sign, the player rode both legs, passed at 367.40 s and entered and left the house. Ryder started at 413.63 s with 51.23 health. No extra steering or reversing was requested by the optional traffic avoidance code. |

Both successful runs retained one mission pass at the [Ryder trigger](../../../scripts/research/house-handoff.mjs). No skipped script commands, abandoned threads or subsystem faults appeared in their samples. This verifies the start of INTRO2. The ride test stops there.

On the last two rides the time between first and last samples within 15 m of the earlier return blockage was 3.83 s and 2.90 s respectively. Those intervals measure time near the junction, not contact duration. Traffic and test inputs varied across builds. The controlled tests above isolate the steering change. The rides show which mission paths are playable and where the test rider can still get stuck. Physical phone performance and comfort remain untested.

## Reproduce

With the local game data installed, start the server in one terminal. Disabling live reload keeps source edits from resetting the route.

```sh
PLAYWRIGHT_TEST=5333 npm run dev -- --port 5333 --strictPort
```

In a second terminal run the full ride. Use a fresh label for each run. Omitting `--pass-traffic` keeps the usual fixed route. The `--health` switch records incoming damage.

```sh
node scripts/research/keyboard-ride.mjs 5333 test-flow --touch --full --health --ryder --pass-traffic
```

Run the focused regressions independently.

```sh
npx vitest run tests/script-car-missions.test.ts tests/native-car-ctrl.test.ts tests/native-bike-controls.test.ts tests/road-traffic.test.ts
PW_PORT=5372 npx playwright test tests/browser/{bike-steering,bmx-traffic,traffic,police,script-car-drive,opening-input}.spec.ts --workers=1 --retries=0
```

The broader run passed 88 browser cases with one worker and no retries. The additional recorded car test passed three times. The unit suite passed 19,828 tests with 51 skipped. TypeScript and the production build passed. Vite still warns about large chunks.
