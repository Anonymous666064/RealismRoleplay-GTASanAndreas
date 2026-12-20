# When the second rider reaches the checkpoint

## One player could wait forever

On a fresh start in Chrome at 667 × 375, the touch driver rode the tutorial BMX to the house, mounted the next bike and reached the blue marker. The game stayed at INTRO1 offset 7319 through 593.58 seconds of game time. The player was stationary around (1641, −1051) with 8.52 health. The other rider had passed through the destination before the player got there.

The script gives that rider four drive orders. The last one at 6456 aims at (1644.773, −1051.334, 22.898). Offsets 7234 and 7271 require both riders to be inside an area with half-widths of 10, 12 and 20 at the same time. The trace showed the rider moving at 20.68 m/s just before reaching the destination, switching to the idle brake and coming to rest at x = 1655.861. That left the rider 1.09 m beyond the eastern limit. The script had no reason to send the rider back.

The [sequence runner](../../../src/simulation/ScmMission.ts) now identifies another driving order for the same vehicle, including the next point of a route or a repeat. The [vehicle controller](../../../src/simulation/ScriptCarMissions.ts) keeps speed through these points. On a final straight the controller compares the speed toward the target with the speed that permits braking over the remaining distance. The 10 m/s² allowance is a browser tuning choice. The mission bounds and the player's brakes are unchanged.

The [flat road replay](../../../tests/browser/bicycle-arrival.spec.ts) uses the game's bike, tires and physics at 60 ticks per second. It starts 15 m from the target on a level road. Signed offsets were measured after four seconds.

| Approach | Before | After |
| --- | ---: | ---: |
| 20.68 m/s, last point | +11.53 m | +0.84 m |
| 8 m/s, last point | +6.49 m | +0.02 m |
| 20.68 m/s, continuing route, speed at handoff | 20.49 m/s | 20.49 m/s |

On the full touch ride at `45f1538f`, the player reached the midpoint first. The companion braked from 18.9 m/s to 10.4 m/s before the scene began at 212.13 s. The player fell near home at 341.18 s, remounted at 346.65 s, saw the three save prompts and registered one pass at 410.35 s. The driver used Skip for cinematics and rode both legs with touch arrows and 130% controls. No mission trigger or position was injected. Traffic and player speed varied across rides, so this run alone cannot establish a fix for arriving second.

For the opposite order, the [touch driver](../../../scripts/research/keyboard-ride.mjs) staged the trip to the house, then used the controls for the chase. With `--touch --compact --arrive-late --crossings --health --incidents --regroup`, the marked rider entered the last 24 m at 20.23 m/s. The brake came on at 19.73 m from the target. The bike settled at (1643.46, −1052.76), 1.94 m from the destination in the horizontal plane. The player was still outside at x = 1615.41. The rider stayed in place and the script advanced to 9256 at 112.57 seconds as the player arrived. The player later ran out of health at x = 2321.58 on the way home at 207.77 s. This was a checkpoint pass and a mission loss.

After extending the driver's braking input through the script's brief excursion to 22211, another ride stopped the player farther back at x = 1603.74. This time the rider settled at (1645.00, −1050.25), 1.10 m from the destination. The script advanced at 110.27 s. The player reached the home trigger at 216.62 s with 93.4 health, saw all three save prompts and registered one mission pass.

## Steering between redraws

The [cadence test](../../../tests/browser/bmx-cadence.spec.ts) holds left between 19 ms and 69 ms. A redraw used to send the most recent key state to every physics tick in its batch. At 100 ms the filtered steering values were −0.221374 at 20 Hz, −0.337115 at 30 Hz and −0.270136 at both 60 and 120 Hz. At `47a578dd`, [the clock](../../../src/core/FixedClock.ts) exposes the remaining simulated time in the batch. [Input](../../../src/input/Input.ts) consumes the keyboard and touch transitions up to each tick. All four rates produced −0.270136 in both Chrome and WebKit.

## Vehicle availability before the chase

The opening script requests the BMX at 2419, flushes requests at 2448, creates four bikes at 2809 through 2967 and releases the model at 3022. Before the change, holding the BMX download produced zero reads and a positive readiness result. The flush could wait for an animation or recorded path while ignoring the requested vehicle.

The [PC model commands](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/Commands/ObjectCommands.cpp#L110-L130) associate requests with the script and suspend the timer during a blocking load. The [browser implementation](../../../src/engine/ScmModelRequests.ts) uses the [vehicle ID range](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Enums/eModelID.h#L393-L605) and the fleet's vehicle definitions. Scripts share a catalog reference until the final release or script shutdown. A police streaming request can keep a separate reference. The spawner captures the decoded asset before the script can release it and each instance gets independent geometry.

At `1ec93595` the [browser check](../../../tests/browser/intro-vehicle-streaming.spec.ts) stages the trip to the house and delays the real fleet request. With the request held, the script stayed at 2448, the simulation tick did not advance and the interface showed the loading notice. Releasing the download produced four spawns, one release and no extra vehicle reads. A separate run interrupted the first read. Both Chrome and WebKit showed the retry message and held the same simulation tick through the pause. Resume made a second attempt and produced exactly four bikes. The [unit cases](../../../tests/scm-vehicle-models.test.ts) cover shutdown, cancelled reads, shared ownership and retry timing. This change covers requested vehicles. [The follow-up](character-loads.md) covers pedestrians and animation blocks. [Scene loading](scene-loading.md) covers named objects and shop requests.

## Portrait map and first load

The [phone campaign test](../../../tests/browser/new-game.spec.ts) used a Chromium-only command to press and hold before opening the map. On WebKit it now sends touch pointer events for that hold. The remaining taps and rotations use browser automation on both engines.

* Before the [layout change](../../../src/style.css), WebKit rendered the destination list at 21 px tall in both orientations. At 390 × 844, an 812 px tall map canvas started at y = 59.45 inside the toolbar area. All three controls returned the map canvas when hit-tested at their centers. The Close tap could set a waypoint.
* At `075289c6` the canvas stretches inside the middle grid row from y = 148 to y = 782.91. The select keeps its native option list with an explicit 44 px closed height. The map now fits 667 × 375, 568 × 320, 390 × 844, 320 × 480 and 844 × 390. The checks cover rotation, tapping Close and returning focus to the pause menu.
* The [first load comparison](../../../scripts/research/first-load.mjs) matched nine menu and save records on the development server and a local production preview under `/web-gta/`. Load Game was disabled in an empty profile. Both restored slot four and showed the expected balance. Neither reported page errors.
* Over ten seconds of opening playback the final preview measured a 17 ms 95th percentile browser callback interval and a 67 ms maximum. An earlier preview under concurrent test load reached 117 ms. The development build recorded 301 draws in ten seconds. Browser callbacks include frames the game's limiter skips. These timings do not establish a frame rate improvement on a physical phone.

## Repeating the checks

Run the touch driver with the Playwright development server on the indicated port. Its replay stages the trip to the house unless `--full` is supplied. The traces record traffic, health and arrival times. Results can vary with traffic and the time between control decisions.

```sh
node scripts/research/keyboard-ride.mjs 5391 late --touch --compact --arrive-late --crossings --health --incidents --regroup
PW_WEBKIT=1 npx playwright test tests/browser/{new-game,intro-vehicle-streaming,bicycle-arrival}.spec.ts --workers=1 --retries=0
npx playwright test tests/browser/{new-game,touch-pad-fit}.spec.ts --workers=1 --retries=0
```

The final WebKit group passed 11 cases, and the Chrome menu and touch group passed 10. Chrome also passed the three vehicle streaming checks and the bicycle replay. These runs used browser touch emulation. No physical handset was measured. The source inventory is automated and the mission traces cover the opening, leaving other gameplay paths to be tested.
