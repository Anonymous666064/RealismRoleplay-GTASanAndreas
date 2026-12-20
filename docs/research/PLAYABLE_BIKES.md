# Playable bikes

## Source audit

- Fourteen `bike`/`bmx`/`quad` definitions resolve with models, textures, collision and car-like handling rows (`static-world-vehicle-audit` scope): Pizzaboy 448, PCJ-600 461, Faggio 462, Freeway 463, Sanchez 468, Quad 471, BMX 481, Chopper 509, Mountain Bike 510, FCR-900 521, NRG-500 522, HPV-1000 523, BF-400 581, Wayfarer 586. Handling-table IDs are the handling.cfg row indices (bike interval 162–174).
- The thirteen `!` BIKEH rows parse in `tBikeHandlingData::InitFromData` column order (COM/force pairs, MaxLean/FullAnimLean/DesLean caps, SpeedSteer/SlipSteer, wheelie/stoppie angles and multipliers).
- Rider animations live per class in the archive IFPs (`bmx_ride/pedal/still/left/right/fwd/back/jumponl/r/getofflhs/rhs/back/pushes/bunnyhop/driveby…`, same shape for `bikes/bikev/bikeh/biked/wayfarer/mtb/choppa/quad`), not in ped.ifp; entry/exit names match `aStdBikeAnimations…aQuadBikeAnimations` in the reversed assoc definitions, which supply the vehicle anim group tables 3–12 (align/kick/getoff fall back to the shared ped block `stdbike`, whose clips are in ped.ifp).
- gta-reversed `CBike::CalculateLeanMatrix` (roll about the forward axis, dropping `(1-cos) × bbox min`) and `CBike::DamageKnockOffRider` (mass-scaled force, player/NPC skill resistance, per-axis weights, Sanchez/quad weighting, upside-down branch, 75 threshold) are fully reversed. Lean-angle dynamics (`ProcessRiderAnims`), wheelie/stoppie, drive acceleration and `CBike::BlowUpCar` are not, so those stay authored.

## Slices

1. Bike handling (`readBikeHandling`): ID plus 15 floats per `!` row. Covered by `tests/bike-handling.test.ts` (all 13 rows, BMX values, malformed/duplicate rejection).
2. Entry groups (`vehicleAnimGroups` 3–12): jumpon/geton/getoff/kick names per class with ped-block align/elbow/fall fallback through the real `^` flag rows. Covered by `tests/bike-anim-groups.test.ts`. The jumpon/getoff sequence itself is now wired by `src/simulation/BikeMount.ts` (jump-on, get-off and the get-off-back tumble at speed); boarding stays immediate only until the bike's clips have loaded.
3. Fixed loader (`loadFixedWorldBike`): bike/bmx/quad validation, handling-table ID, per-axle wheel frames (single pair, car-style quad set), first-variant paint, prepared handling plus the BIKEH row. Covered by `tests/browser/bike-assets.spec.ts` (BMX/Faggio/Sanchez/Quad models, handling, seats, wheels).
4. Lean and knock-off (`nativeBikeLean`, `nativeBikeKnockOff`): lean-into-the-turn target capped by BIKEH MaxLean with an authored DesLean rate, the reversed lean-matrix drop, rider blend toward FullAnimLean, and the reversed knock-off force/threshold (stairs exemption and knock-off flags skipped). Covered by `tests/native-bike-lean.test.ts`.
5. Rideable bikes (`WorldBike`): COL rigid body with minimal contact friction under an arcade velocity controller (prepared per-step magnitudes at 50 Hz, authored variable-ratio steering from SpeedSteer, manual gravity, upright body with visual-only lean roll), immediate F boarding, slow-only exit, rider poses from the class IFP (ride/pedal/still idle, left/right lean overlay at ped_frontseat), knock-off and tip-over ejection, collision-aware knock-off via contact Δv, 1000-health damage with burn-out and explosion hook. Covered by `tests/browser/bike-ride.spec.ts` (pedal away, steer with lean and rider overlay, wall-stop knock-off).
6. Fleet and HUD: one bike parked on flat ground near the player (BMX first), F enter/exit beside cars/boats/planes, W/S/A/D/Space drive, rider pose through the shared vehicle-pose path, knock-off messages, explosion hook. Covered by `tests/browser/bike-fleet.spec.ts`. Since then the jumpon/getoff sequence (`src/simulation/BikeMount.ts`), bike drive-bys (`fireDrivebyBike`), pillion passengers on the rear seat, engine audio (the bike and BMX branches of `src/audio/native/NativeVehicleAudio.ts`) and STAT_BIKE_SKILL (`WorldBike.ridingSkill`) have landed. Wheel spin now follows travel and rear braking ([source and scope](BIKE_WHEEL_ROLL.md)); bicycle cranks follow the rider clip with level pedal treads ([source and scope](BICYCLE_PEDALS.md)). Wheelie/stoppie control is still absent from `WorldBike` (`src/simulation/nativeWheelStats.ts` only records wheelie and stoppie stats).

CJ can also be warped into a motorcycle or quad's rear passenger seat by the
original script commands while its driver keeps control. Models without a rear
dummy reject the seat. See [player passenger implementation and remaining scope](PLAYER_BIKE_PASSENGERS.md).

The thirteen motorcycle and bicycle front forks also follow their native rake
axes with interpolated steering ([source and live model checks](BIKE_STEERING.md)).
Handlebar hand tasks and complete suspension articulation remain separate work.

All three bicycles now layer their original bunny-hop clip over the rider while
charging and releasing, with crank ownership and a fade back to the riding pose
([timing, descriptor evidence and limits](BICYCLE_HOP_POSES.md)).

Script motorcycle/bicycle drivers and pillions also take direct bullets against
their twelve native bone-bound spheres, independently of a vehicle-body hit
([collision evidence and remaining scope](BIKER_BULLET_COLLISION.md)).

Stationary quad riders use QUAD_ride in both native ride/still association slots;
there is no QUAD_still in the shipped block. Scripted quad drivers now remain
drawn at rest. Seated script offset commands also use the real lean/seat matrix,
while coordinate and heading commands retain the native vehicle shortcut
([source and verification](SEATED_PED_MATRICES.md)).

## Motorcycle suspension

Motorcycles with front and rear wheel dummies use four suspension lines from
the model and handling data. Each line samples the collision surface and the
ground velocity at the contact. The existing COL body primitives handle solid
impacts. The iOS `CBike::ProcessControl` spring pass at `0x10045238c` applies all
four springs, takes a snapshot of relative contact speeds, then applies the
dampers in wheel order. The browser reuses the body pose for all four queries
and commits the resulting linear and angular velocities once per step.

The calculation matched 1,680 frames executed from the original iOS binary,
including moving ground, tilted bikes and timestep limits. The capture used
`gta3sa.app` at `67f70cb72eb207aeca650ea9e8c10b0e7dda166a`, ARM64 executable
SHA-256 `4b7891fffee7380f2f892348f1cea5c201e316945dae4e80b727c49ab4435e9b`,
and stepped the spring pass through `0x100452780`. The browser test
holds the accelerator from the TWAR7 motorcycle spawn on the real map and
checks that the bike clears the ground seam with its rider aboard. Additional
browser checks cover the wall collision, pillion knock-off and reboarding, and
the normal pickup animation, which preserves the motorcycle's heading.

The pillion's collision with the crashed bike stays disabled until the two
bodies' bounds separate, matching the `CEventKnockOffBike` and `CPhysical`
handoff. A passenger who stands up close to the bike can walk out of the
overlap and reach its boarding point.

The comparison covers the spring and damper forces. The browser uses Rapier
for contact queries, the iOS motorcycle transmission and
[steering limit](BIKE_STEERING.md#motorcycle-steering-under-load) for player
controls, and authored chassis yaw and rider balance. Bicycles and quads use
their own controllers.

The same four ray hits now provide instantaneous compression and the remembered
contact count. The iOS pass at `0x1004528e0` refreshes a hit line to four native
time steps and decrements a missed line until it reaches zero. All 1,200 captured
timer frames matched, including the rear contact flag and the total line count.
The motorcycle reuses these results for wheel control, audio and riding skill,
and uses the raw compression for airborne checks and wheelie/stoppie statistics.
The browser checks separate a one-line hit from an airborne bike with a
remaining contact timer and drive out of TWAR7's yard using the gamepad input
path.

An isolated 120-step ride on flat ground made 494 ray queries after sharing
the contact state, down from 1,574 on the previous implementation. The same
bike, input sequence, terrain and query instrumentation produced identical
final positions and speeds in both runs.

A longer TWAR7 replay completed both opening drives with the normal traffic
signals. A separate staged replay used gamepad driving through recordings
31–34 and reached the fifth segment. An isolated replay identified the ramp
crash near `(1718, -1081)` as contact with the oncoming PCJ-600 running
recording 52. The same ramp run cleared with ambient traffic alone. It also
cleared at two tested entry times with the four recorded vehicles on that stretch.
