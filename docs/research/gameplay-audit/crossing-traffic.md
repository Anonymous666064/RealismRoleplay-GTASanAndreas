# Touch steering, crossing traffic and the skate bowl · December 16

The [next two rides](bicycle-gears.md#two-continuous-phone-rides) passed the skate park on the pavement. The deep bowl remains a separate recovery test.

## What a first-time player could feel

* **A thumb slide could brake and accelerate at once.** Sliding from Gas to Brake and left to right before physics ran left both pedals at 1, the steering neutral and all four buttons down in the script. In `182771d2` the old button relinquishes the pointer immediately. A genuine short tap is still buffered. Two fingers and an independent controller can still press different buttons together.
* **A tap could survive a change of controls.** Lifting a finger and hiding the controls before the next tick carried Gas onto foot and left a queued Skip behind. The next Skip tap also failed. [The browser regression](../../../tests/browser/touch-pointer-ownership.spec.ts) checks the lifetime of these presses. Pending taps now follow the button that supplied them. This demonstrates a way to deliver an unintended input. It does not identify the cause of every report of a skipped mission.
* **Tilt changed the bike’s direction while the mission saw a centred stick.** The [driving check](../../../tests/browser/touch-driving.spec.ts) now gets +127 with 30 degrees of right tilt and 0 after returning to centre. The [pad checks](../../../tests/native-pad-state.test.ts) cover left tilt, keyboard priority, analog input, lean and returning to foot.

## Pedestrians and traffic

The PC [warning event](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Events/EventPotentialGetRunOver.cpp#L10-L15) filters boats and seated or attached pedestrians. Its [handler](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Events/EventHandler.cpp#L3082-L3108) uses vehicle bounds and relative motion. See also the [iOS build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) at `0x1001941b8` and `0x1001949b0` and the [local response code](../../../src/ped/nativeGetRunOver.ts).

In the browser, bicycles entered the contact path but missed the advance warning. In `405c228c` ridden bicycles enter the warning check on game ticks. Four pedestrians stood 7 m ahead, offset from the rider by 0.2, 4, 8 and 12 m. With a fixed favourable response roll, nobody reacted before the fix. Now the first pedestrian starts dodging on the next game tick at 10 m/s. The others do not. An empty bicycle and a ridden bicycle at 1 m/s provoke no dodge. This gives people a chance to move. It cannot guarantee that they clear the bicycle.

The [contact test](../../../tests/browser/bike-strikes-ped.spec.ts) fixes the response roll separately to isolate damage. An officer’s [evasive dive](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskSimpleEvasiveDive.cpp#L66-L67) can produce events 8 and 9 before [damage](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Events/EventDamage.cpp#L224-L227) produces 11.

Two measurements isolate repeated work. Neither measures overall frame rate.

| Work measured | Before | After |
| --- | ---: | ---: |
| Bicycle position reads per step for those four pedestrians | 4 | 1 |
| Traversals of each fleet set over eight steps with two active drivers | 16 | 8 |

Pedestrians share body positions for proximity checks while contact velocities stay live. In `217f494b` [nearby drivers](../../../tests/browser/touch-traffic-physics.spec.ts) also share the fleet scan within each step. The driver test forces two drivers into physics range to avoid counting an idle step as a saving.

## Two different rides

The [earlier touch ride to Ryder](bike-object-contacts.md) encountered a car crossing from the right near (1958, −1464) at 261.816–262.716 s. The [crossing replay](../../../tests/browser/bmx-traffic.spec.ts) starts the BMX at 8.38 m/s on flat ground with a controlled model 566 car. Straight acceleration led to contact. Braking for the first 200 ms of a right turn and then countersteering avoided contact over two seconds with 28 or 30 ticks of turning. Forward progress was 12.18 and 11.64 m respectively. A 22-tick turn produced four contacts and 10.71 m of forward progress with the rider still mounted. These results are specific to the reconstructed approach.

The next continuous run used New Game, explicit scene skips, arrows and 1.3× buttons in a 667 × 375 touch viewport. It included the slide and fleet changes. It preceded the pedestrian warning change and the revised bowl recovery in the research driver.

```sh
node scripts/research/keyboard-ride.mjs 5391 cross-ride --touch --full --compact --regroup --health --incidents --crossings --ryder
```

* An officer contact on the bridge registered event 11 at 67.066 s. One star appeared at 68.066 s and cleared at 120.033 s. The rider reached the house at 115.833 s.
* The outbound chase took 58.3 s with a median speed of 16.6 m/s and a maximum companion gap of 63.4 m. The rider stayed mounted at the newsstand on the return.
* At about 258 s the bike stalled on the curved north side of the first bowl near (1913.25, −1381.24). By the time limit the clock read 594.133 s, health was 44.1 and the maximum gap had grown to 170.6 m. The chase was still active with zero passes. The trace recorded no abandoned threads, skipped world commands or script faults. The ride never reached the crossing or Ryder.

## Recovery and remaining uncertainty

The automated rider stopped reversing as soon as the height fell below 10.2 m. The bike already met that condition on the bank. The [driver](../../../scripts/research/keyboard-ride.mjs) now backs up for 3.7 s and holds a straight approach for up to 3.2 s while in the bowl. This changes the test inputs only.

The [bank replay](../../../tests/browser/bike-bowl.spec.ts) stages a stationary BMX at the recorded location. One second of steering left while pedalling leaves it near x = 1913.23. Reversing takes it to x = 1904.81. Straight acceleration with seven sprint taps gets it across x = 1921 at height 13.47 m, mounted and grounded. The test schedules inputs at physics boundaries and leaves the wheel contacts and rider energy live.

Four keyboard trials succeeded. Only two of four compact touch attempts with the same nominal timing and repeated Gas taps cleared the bank. The exact approach and timing matter. The staged result does not establish reliable phone recovery or a full mission pass with the revised driver.

A wider 93-case browser run had one timeout waiting for a driver to approach an occupied car door. Both related scenarios passed five instrumented repetitions each, and the unchanged tests passed in a 24-case rerun without retries. The intermittent approach timeout remains unexplained.

## Build and start menu verification

The production build under `/web-gta/` passed. Vitest reported 20,081 passes and 51 skips. All 17 focused browser tests for bicycle restarts, kerbs, hills and bowls passed with retries disabled.

On a fresh 667 × 375 browser profile for each build, the [startup comparison](../../../scripts/research/first-load.mjs) matched all nine menu and load records. Both the development server and local production preview offered New Game, disabled Load Game until a save existed, and restored slot 4 without page errors. The [previous public site observations](mobile-quality.md) remain separate. No deployment was performed.
