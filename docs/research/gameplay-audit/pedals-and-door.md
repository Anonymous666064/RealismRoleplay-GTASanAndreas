# Braking on the first bicycle and returning from the house tutorial

[Audit index](README.md) · [Earlier cornering tests](bike-cornering.md) · [Entry and exit cameras](doors-and-vehicles.md)

## Overlapping pedals

From rest in the alley, two fingers holding Gas and Brake for 1.73 s moved the BMX 10.29 m and left it moving at 9.26 m/s. Net gas was zero. The sprint calculation still saw the accelerator and set the straight-line coefficient to 5.0001. Even after that branch was suppressed, stored sprint presses could drive the bike.

The [player adapter](../../../src/simulation/nativeBmxPedalControl.ts) now clears that memory and sends neutral sprint input while braking or when reverse pressure cancels or exceeds forward pressure. It leaves released-pedal coasting, the separate handbrake and scripted riders alone. The [two-finger test](../../../tests/browser/vehicle-pedals.spec.ts) starts a new game, mounts the tutorial bike, overlaps the buttons, releases Brake to accelerate, overlaps again at speed and releases Gas to brake and reverse. The first hold rolled 0.053 m with boost off and coefficient zero.

[Keyboard runs](../../../scripts/research/pedal-gameplay.mjs) used separate browser profiles on the same slope. Travel is the horizontal distance between the first and last samples. A negative speed means rolling backwards.

| Keys | Time in ms | Travel in m | End speed in m/s |
| --- | ---: | ---: | ---: |
| W + S | 1,733 | 0.053 | −0.062 |
| W | 1,734 | 17.936 | 18.471 |
| S | 1,734 | 3.318 | −2.500 |
| W + Space | 1,733 | 0.311 | 0.174 |

The [PC brake](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.cpp#L859-L873) and [accelerator](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pad.cpp#L953-L970) are separate inputs. The [mobile reference](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) also supplies independent pressures. Its bike code subtracts them while the [BMX decision](../BMX_PLAYER_PEDALS.md) can still use raw accelerator pressure. Regenerating the pedal and brake fixtures matched both checked-in captures. Prioritizing the service brake in the browser is a handling choice. Full native travel and slight creep with W + Space remain unverified.

## When the save lesson ends

A touch replay reached the house and the fixed tutorial shot played. On return, the player was only 16% opaque at the door. A direct entry test had missed this because the initial transfer already framed the player correctly. The scripted shot discarded that framing.

The [renderer](../../../src/render/Renderer.ts#L151-L192) now suspends the shoulder offset for the shot, then checks wall clearance again. Movement away from the door or manual camera rotation still ends the adjustment. In the [isolated reproduction](../../../tests/browser/native-entry-exit.spec.ts), opacity went from 0.156 to 1 at a follow distance of 0.89 m. The [scripted retry](../../../tests/browser/intro-handoff.spec.ts) also returned at full opacity, awarded one pass and reached Ryder after saving and loading. That retry staged the rendezvous.

## First rides on a compact screen

The [driver](../../../scripts/research/keyboard-ride.mjs) knows the route and deliberately taps Skip during supported scenes. It rides from the alley using touch controls at 667 × 375 with maximum button size. These runs measure browser behaviour in desktop Chrome with touch emulation. They cannot establish how easily a new player finds the route or the frame rate on a physical phone.

* Before the two fixes, the first ride earned one pass at 366.716 s of game time. Control returned at the door with opacity 0.159. The rider reached the next contact with 49.71 health.
* With the pedal fix, a collision with car model 412 preceded a detour into a yard. The rider repeatedly backed up, aimed at a waypoint about 170 m away and ran into the fence again. Health reached zero at 396.400 s with no pass. The [fence reproduction](../../../tests/browser/bike-kerb.spec.ts) staged the approach and backed away with the keyboard, then turned onto the street in four runs. For long eastbound straights the test driver now aims closer and steers back into lane before attempting to pass. Collision rules and mission difficulty are unchanged.
* With both fixes and the revised driver, a stop next to car model 492 left the friendly marker 180.9 m away. On the last street the contact log included a traffic light when the rider fell at 306.250 s. The rider remounted, earned one pass at 381.650 s and regained control in the house at 396.366 s. Opacity was 1 at the same 0.891 m distance as the first run. The next mission, INTRO2, began at 428.883 s with 17.17 health.

The 180.9 m gap is a diagonal distance. The marker held at (2056.22, −1618.05) from at least 274.850 to 278.616 s and moved again by 279.616 s as the player caught up. This is consistent with the [scripted distance check](chase-map.md). The traces recorded no abandoned threads, faults or skipped world commands. That cannot rule out partially implemented commands. With three different traffic encounters and changes to the driver, the runs do not establish a completion rate or an improvement in difficulty.

## Reproduction

Use the development server on port 5391 for the continuous ride. Keep the production preview mounted at the configured base path for the separate menu comparison.

```sh
node scripts/research/keyboard-ride.mjs 5391 check-ride --touch --full --compact --regroup --health --incidents --pass-traffic --ryder
npx playwright test tests/browser/vehicle-pedals.spec.ts tests/browser/native-entry-exit.spec.ts tests/browser/bike-kerb.spec.ts --workers=1 --retries=0
SWEEP_STAGED_INTRO1=1 SWEEP_SAVE_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'skipping PROLOG1' --retries=0
node scripts/research/first-load.mjs http://127.0.0.1:5394/web-gta/ --compare http://127.0.0.1:5391/
```

The production preview matched all nine local menu and load records including New Game, Load Game and a slot 4 restore. In one clean profile it was ready in 975 ms and 410 ms on refresh. The terrain request revalidated with a 304 on refresh. The opening had a 17 ms 95th percentile interval between animation callbacks but one 117 ms interval. These are local browser timings.
