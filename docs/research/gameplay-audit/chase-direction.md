# Which rider is ahead?

[Audit index](README.md) · December 16, 2026

## Reading the chase warning

At 73.90 seconds in the [last steering replay](bike-cornering.md#following-the-group-on-a-small-screen), the separation was 81.9 m. The first report had the direction backwards. Projecting the offset onto the player's bicycle heading puts Sweet **80.5 m behind** the player. The player had overtaken him. During a different ride home, Ryder was 95.4 m ahead at the widest separation.

The mission at bytes 473921 and 474179 checks a box with 60-unit horizontal half extents. Both directions trigger the same warning. Touch players now see which way to look when the companion is clearly ahead or behind. [The cue](../../../src/ui/nativeRadar.ts) uses the bike heading even when the camera looks back. It keeps the script text when the companion is mostly to one side or the player has returned inside the horizontal limits. Desktop text and the [held-rider instruction](companion-recovery.md) stay in place.

A waypoint over a moving companion erased every blue pixel in both [map tests](../../../tests/browser/chase-map.spec.ts). The radar now keeps 256 blue pixels and the pause map keeps 400 at their test canvas resolutions. The change in drawing order applies to marked bicycles. The full map only changes its opening zoom for a held rider.

On the 667 × 375 touch replay, the [driver](../../../scripts/research/keyboard-ride.mjs) rode to the first straight and staged the player 82 m on either side of Sweet. Both cues appeared while the mission still had INTRO2G at the front of its queue. In the final run at 217.6 m separation the map opened with the marker 82.5 CSS pixels to the left. The game clock stayed at 61,716 ms until the map closed. Sweet resumed after the player returned. The final trace had 656 observations, zero skipped commands and no recorded faults or abandoned threads. Staging the separation tests recovery. The difficulty of an unaided ride remains open.

```sh
node scripts/research/keyboard-ride.mjs 5395 direction --touch --compact --stage-overtake --check-map
```

## When only one rider comes home

The script can print and clear the same direction in a single frame. One 667 × 375 touch ride had 215 samples with Ryder outside the 60-unit box, Smoke nearby and no active brief. Ryder was still moving. A second ride showed the warning on 302 samples when both were far away and no brief on 46 when Smoke was close.

In the installed INTRO1 script, byte 474211 issues INTRO2J for Ryder and 474562 clears it when Smoke is close. This matters when the player rides well ahead. The check at 475506 uses a larger 130-unit box. On leaving it, 475621 and 475632 freeze the rider and bicycle. The finish at 466766 still needs Ryder within the smaller box at 466807. Waiting at home cannot bring him back.

In a [staged retry](../../../tests/browser/intro-handoff.spec.ts), the player and Smoke reached home with Ryder held across town. Before the change the prompt was empty. After the change it read “Meet Ryder at the blue marker (1075 m).” The brief queue was empty in both runs. [The message queue](../../../src/engine/ScmMessages.ts) remembers the withdrawn key for that frame only. The HUD uses it for a held rider, leaves moving riders alone and [gives priority](../../../tests/browser/hud-big-message-styles.spec.ts) to loading and script prompts. The marker, release distance and mission checks are unchanged.

## When the escort catches the bicycle in a turn

The [PC function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarCtrl.cpp#L955-L958) forwards to the game. The [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) checks 0.5 at 0x10019cfc0 and 15 at 0x10019d03c. The [formation controller](../../../src/vehicle/nativeCarCtrl.ts) keeps those thresholds. A car very close to the bicycle can still request acceleration when its target moves ahead. The extra clearance for a turning bicycle is a [browser adjustment](../../../src/simulation/BicycleEscort.ts).

A compact touch ride stalled after the first long straight. The rider turned back across the car at 77.366 s. At 80.400 s the rider was passing the stopped car and turned into its side again. The car accelerated on seven samples with confirmed contact. We replayed the two situations separately at 60 Hz.

| Situation | Before | After |
| --- | --- | --- |
| [Passing the stopped car](../../../tests/browser/bike-escort.spec.ts), steps with forward power during contact, left and right | 40, 40 | 0, 0 |
| [Turning across the car](../../../tests/browser/bicycle-escort-turn.spec.ts), steps touching, recorded and mirrored | 31, 20 | 0, 0 |
| Closest centre separation during the turn | 1.86 m, 1.85 m | 2.90 m, 2.90 m |

In the first test, the rider steers into the car for a second. The car now yields while the bicycle is ahead and touching it. Physical contact still lasts about 1.5 s on each side. Both bicycles travelled over 56 m in five seconds. The second test replays the [bicycle track](../../../tests/fixtures/escort-switchback.json) with a free car. Its baseline already includes the first fix. A car gaining more than 3 m/s now brakes if the rider is just ahead, within a bicycle length of its side and less than a metre clear of the front bumper. In both directions it resumed driving after yielding.

### What the test rider did at the wall

The failed ride also exposed a mistake in the [test driver](../../../scripts/research/keyboard-ride.mjs). Near x 1386.75, y −1131.48 it repeatedly steered into a wall and reversed back into the same position. A lamp appeared in the overlap list, but the wall was the surface in contact. A replay without traffic covered 1.41 m west in three seconds on full right steering and 33.49 m straight ahead.

Starting with a fresh bicycle at that position, the old controller finished six seconds within a quarter metre of its starting point. The revised driver can pedal straight for up to 3.2 seconds before trying reverse. It rounded the corner and advanced three waypoints in nine seconds. This changes automated input only.

### Compact touch recheck

With 130% controls at 667 × 375 and live traffic, the new run crossed the junction in 4.434 seconds. In the box from x 1350 to 1395 and y −1156 to −1115, the closest sampled centre separation from the escort was 3.95 m. There were no contacts in 38 samples. The failed run stayed in that box for 100.2 seconds through loss of control. Traffic and inputs vary between rides. The controlled tests above isolate the changes.

The new ride cleared the skatepark but ended 180 m from the finish. The [health record](junction-health.tsv) shows 16 losses. The last seven took the player from 46.672 to zero in 3.267 seconds. Subtracting 6.6 from 7.072 leaves 0.472, below the [one-point cutoff](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PedDamageResponseCalculator.cpp#L226-L235). The [earlier thread-order check](bank-drive.md#health-on-the-final-approach) explains the two common amounts. The trace contains 1,646 observations with no reported script faults, abandoned threads or skipped commands. Difficulty on the final straight remains open.

The live test stages travel to the house and uses touch input for the chase. The separate staged retry tested the finish, the save, the reload and the transition to INTRO2.

```sh
node scripts/research/keyboard-ride.mjs 5396 single-junction --touch --compact --health --ryder --crossings --regroup
SWEEP_STAGED_INTRO1=1 SWEEP_SAVE_INTRO1=1 npx playwright test tests/browser/intro-handoff.spec.ts -g 'skipping PROLOG1' --workers=1 --retries=0
```

## Removing repeated work

[PC message processing](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Messages.cpp#L556-L565) submits the current brief to history every frame. The browser now checks for duplicates before copying caller data and shares immutable empty number slots. Repeating INTRO2G and processing the queue for 900 ticks at 60 Hz previously made 1,800 array copies for one history entry. The same loop made zero after the change. The warning still expired just after 6,000 ms from the last refresh. [Tests](../../../tests/scm-messages.test.ts) also check that caller changes cannot alter saved numbers.

The earlier [driver profile](boarding.md#work-per-frame) counted only lookups inside fleet getters. Stunt jumps, the radio, city audio and the radar still searched arrays outside those getters. A temporary counter in the [ride profile](../../../scripts/research/ride-profile.mjs) counted calls to Array.find on nonempty car lists matching the fleet size and first member, with a predicate reading occupancy. Both runs used a single browser at phone size and reached the first street on the BMX.

| Interval | Frames each run | Array searches before | Array searches after |
| --- | ---: | ---: | ---: |
| Starting alley | 271 | 1,355 | 0 |
| First ride | 602 | 3,011 | 0 |

The [seat tracker](../../../src/simulation/VehiclePool.ts) invalidates on boarding, exit and removal. Radio ownership follows the driver. Passengers share the vehicle's motion for radar and environmental audio. These checks measured avoided searches and copies. Both profiles ran at about 30 frames per second with the limiter on.

## Hearing the street from a bike or passenger seat

[FindPlayerVehicle](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/World_Helper.cpp#L21-L33) includes passengers. The [radar](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L1614-L1643) widens its range with speed. At 22 m/s in the [passenger test](../../../tests/browser/script-player-passenger.spec.ts), the radar had stayed at 180 and the ambient audio input reported zero velocity. With the shared body sample the range reached 219.9 and the velocity was 0.439 native units per step. City audio now also receives motion from bicycles and boats.

The [PC ambient sound calculation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEWeatherAudioEntity.cpp#L142-L187) and [mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) agree on six metres for the volume falloff. The mobile divisions follow −6.0 at 0x100170120 and 0x100170304. The old divisor was 0.6. Both loops also used the same channel. The browser uses the mobile pair at 0x10016f29c and 0x10016f308, half a loop apart. Positive X goes to the right in Web Audio. Each side can respond again after the wall leaves the probe.

The [physics adapter](../../../src/audio/native/worldVehicleAudio.ts) converts native north and height to Rapier's south and vertical axes. In the [street test](../../../tests/native-city-noise.test.ts), a ray south at height 23 finds the wall at Y = −1151, ignores a closer sensor and misses the wall at height 26. The audio checks use the shipped loop from bank 59. They measure channel placement, playback rate and gain. Moving obstacles remain outside this fixed-scenery test and the browser probe.
