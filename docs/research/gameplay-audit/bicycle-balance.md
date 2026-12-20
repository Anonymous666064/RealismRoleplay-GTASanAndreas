# Bicycle weight transfer and recovery

[Starting a game](entry-page.md) covers the campaign menu, loading a save and the first terrain download. [Bicycle grip and the opening chase](bicycle-slip.md) covers tyre slip, two street edges, the escort car and finding a companion on the phone radar.

[Opening ride and bike physics](bike-cornering.md) covers the uninterrupted prologue, boarding, wheel contact, braking and the escort car.

December 15, 2026 · [Gameplay audit](README.md) · [Measurements](bicycle-balance.json) · [Earlier phone runs](mobile-clock-rechecks.md)

## What changed for the player

On a BMX, hold Gas and pull back while moving to raise the front wheel. Press Brake and push forward at speed to raise the rear. Release the lean to settle the bike. On a keyboard use W/S for pedals and Up/Down for weight. With touch arrows, slide a thumb vertically in the left steering area above the arrows. In stick mode move the stick vertically. These inputs work independently of the pedals.

The old controller animated the rider and left the mass distribution unchanged. At 60 Hz, the same back or forward input on all three bicycles gave at most 0.02° of pitch on flat ground. Neither tyre lifted. The [body adapter](../../../src/simulation/nativeVehicleBody.ts) now uses the same mass and inertia calculation for spawning and shifting weight. [WorldBike](../../../src/simulation/WorldBike.ts) filters rider input, checks the two tyres separately during lean, applies pitch damping shared with motorcycles and restores the original centre of mass on release or exit.

The [PC handling fields](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/tBikeHandlingData.h) specify separate forward and backward offsets. [The PC unit conversion](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/cHandlingDataMgr.cpp#L356-L361) stores wheelie and stoppie angles as sines. The [mobile reference](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) supplied the other inputs to [the balance calculations](../../../src/simulation/nativeBicycleBalance.ts).

| ARM64 location | Observed behaviour |
|---|---|
| 0x1004563f0–0x100456420 | The pad smooths longitudinal lean like steering. |
| 0x100458e98 and 0x100459228–0x100459338 | Rider weight moves the longitudinal centre of mass. Speed, throttle, lean, brakes and ground contact affect the turning impulse. |
| 0x100453fd8–0x100454310 | Single-axle correction uses the vertical component of the forward vector, the bike's angle targets, stability and steering. |
| 0x100266624 | The riding skill multiplier increases up to 1.3. |

The road tangent, braking moment at the front tyre and fall threshold are adaptations to browser physics. The existing tyres are solid spheres that provide almost no longitudinal friction. These measurements show the browser response. Matching the original game's exact pitch curve remains unverified.

## Tests on a level surface

The [Chrome simulation](../../../tests/browser/bicycle-balance.spec.ts) loads each vehicle from the game, settles it on a flat collider, then mounts the rider. It starts the rearward trial at 8 m/s with acceleration and sprint, and the forward trial at 15 m/s with braking. Each holds full lean for 60 ticks and releases for 120. Counts below include the return to the road.

| Model | Peak nose up | Ticks on rear only | Peak nose down | Ticks on front only |
|---|---:|---:|---:|---:|
| BMX (481) | 44.09° | 72 | 49.89° | 86 |
| Bike (509) | 36.62° | 65 | 19.53° | 54 |
| Mountain Bike (510) | 60.99° | 100 | 43.18° | 85 |

All six runs ended with the rider seated, both tyres in contact and the original mass and centre of mass. Separate checks covered neutral pedal and brake runs, steering both ways during a wheelie, leaning in flight, a stationary rider and overbalancing. The [opening touch test](../../../tests/browser/opening-input.spec.ts) reads the actual body's centre of mass and checks that cancelling the gesture resets it in both layouts.

**A second problem appeared after falls.** The controller applied coasting resistance along the tilted frame. With the bike nearly on end, that removed very little road speed. In a ten-second trial holding rearward lean until the fall, models 509 and 510 were still moving along the track at 12.39 and 11.88 m/s. Applying resistance along the road brought both to rest within the same trial. The [pickup check](../../../tests/browser/bike-pick-up.spec.ts) starts a BMX at the observed 84.7° nose-down angle and uses the normal enter action to lift it and remount. It also checks an ordinary motorcycle on its side.

## Opening missions

A fresh 844 × 390 Chrome touch run used the starting bicycle and the normal house marker. It tapped Skip during cutscenes. No travel, mission starts, health, or rewards were forced. The driver used the pedals and steering without performing stunts. This run exercised the chase while the balance work was in progress, before the final change to abandoned bike drag.

| Sample | Game time in ms | Health | Stage | Passes |
|---|---:|---:|---:|---:|
| First INTRO1 sample | 114200 | 100 | 0 | 0 |
| Return ride | 210016 | 64.43 | 0 | 0 |
| Control after the pass | 356250 | 26.34 | 1 | 1 |
| Ryder starts after entering and leaving the house | 403933 | 26.34 | 1 | 1 |

The chase and walk logged no skipped world commands, abandoned threads or subsystem faults. A separate [staged retry](../../../tests/browser/intro-handoff.spec.ts) forced death at the first meeting, checked that the failed attempt earned no pass, then advanced through the two rider checks and the house tutorial on the retry. The second attempt earned one pass. [A separate touch run](opening-recovery.md) returned to the house after an arrest. Physical phone handling and uneven ground during stunts remain open.

## Why terrain streaming warned during a retry

The staged retry moved the occupied BMX to the first meeting point at the same game time as the terrain obstruction warning, 81,050 ms. The rider had zero velocity. This ties one warning to the test's scripted placement. It does not explain independent pedestrian warnings or establish that normal travel triggers it.

The placement used the bottom of the frame, 0.29828 m below the body origin. The lowest solid tyre extends 0.50878 m down. At the requested elevation of 22.898 the old body height was 23.19628. The corrected body height was 23.40678. On the repeat, the retry completed with no support warning at either meeting point. The [before and after trace](bicycle-balance.json) includes the requested coordinates and actual positions.

The first fix to the vehicle command alone missed a second code path. A [frozen BMX check](../../../tests/browser/script-player-vehicle-teleport.spec.ts) moved its seated rider to elevation 34.32 and immediately deleted the vehicle. The body was still at 34.61828. After consolidating the placement logic it was at 34.82878, before any settling step. Both coordinate commands are now checked against measured wheel geometry. Commands that deliberately omit a vehicle offset retain their own path.

[Spawning and the bike body](../../../src/vehicle/nativeBikeWheels.ts) share the tyre calculation. [The host](../../../src/main.ts) uses a common base offset for a vehicle, a seated player and a ground lookup that finishes after the new terrain arrives. A [separate check](../../../tests/browser/script-plane-freeze.spec.ts) verifies that moving a frozen aircraft or its seated pilot uses the same landing gear clearance. [The impound](../../../src/simulation/WorldFleet.ts) uses the same bike height. The change preserves the terrain obstruction check. The tests do not establish clearance on every bank or ramp.

## Verification

Across the overlapping browser batches, 63 distinct checks passed with retries disabled. The last placement run covered 27 cases, including a companion boarding on the opening slope after a knockdown. The final staged retry completed without the earlier support warning. TypeScript and the production build passed. Vitest reported 19,785 passed and 51 skipped. Vite still reports large chunks and modules with both static and dynamic imports.

## Reproduction

With the published world installed, run the isolated and staged checks from the repository root.

```sh
npx vitest run tests/bicycle-balance.test.ts
PW_PORT=5372 npx playwright test tests/browser/{bicycle-balance,bike-pick-up,opening-input,script-player-vehicle-teleport,script-plane-freeze}.spec.ts --workers=1 --retries=0
SWEEP_STAGED_INTRO1=1 PW_PORT=5374 npx playwright test tests/browser/intro-handoff.spec.ts -g PROLOG1 --workers=1 --retries=0
```

For a separate run with Vite serving the game on port 5331, use `node scripts/research/keyboard-ride.mjs 5331 balance-check --touch --full --health --ryder`. Traffic and damage vary.
