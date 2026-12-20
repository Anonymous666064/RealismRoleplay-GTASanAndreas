# Native motorcycle and bicycle fork steering

The thirteen supported motorcycles and bicycles now turn their imported front
fork around the model's steering axis. The wheel stays parented to the fork;
its rolling matrix composes beneath the steering transform. The quad remains
on its separate automobile path.

CFileLoader::LoadVehicleObject, PC 0x5B6F30, interprets vehicles.ide's integer misc
column as m_fBikeSteerAngle for BIKE and BMX models. It is a rake angle in degrees,
not a wheel model index for those types. The shipped models use 16 or 23 degrees.
Source: [FileLoader.cpp at the pinned PC reference](https://github.com/gta-reversed/gta-reversed/blob/4281f82d8af83e14935ac84a69dfd1ceebb9f256/source/game_sa/FileLoader.cpp).

The fork slice in ARM64 CBike::PreRender, 0x100455604–0x1004556f4, converts that
rake to radians and builds axis (0, sin(rake), -cos(rake)). It builds a quaternion
around this axis with angle -m_fSteerAngle, resets the fork matrix to identity,
applies the rotation and restores its original XYZ translation. This replaces
the imported rest orientation, including the six-degree resting rotation on
the Faggio and Pizzaboy forks. The host interpolates the previous and current
physics steering fractions and applies the handling steering lock.

Evidence uses the same pinned, hash-checked executable as the wheel-roll audit.
[The instruction and constant capture](bike-steering-capture.json) can be reproduced:

```
node scripts/content/capture-bike-steering.mjs [path-to-pinned-executable]
```

The live regression reproduced static fork matrices before this change. It now
loads all thirteen native models, supplies actual steering input, checks the
fork against its source rake/steering rotation, keeps its mounting translation
and wheel hierarchy, resets its native neutral basis, and checks interpolation
without repeated-update drift. Focused units cover the limiting upright and
horizontal axes, both steering directions, the real rake values, hierarchy and
mounting-point preservation. Existing wheel, riding, jump, knock-off and water
checks run alongside it.

This is the fork-transform integration. Native handlebar placement through the
rider's hand tasks, front/rear suspension articulation, mudguards,
quad steering geometry and original bike dynamics remain outside this change.
Pedal cranks were subsequently integrated in [the bicycle pedal slice](BICYCLE_PEDALS.md).
There are no matched retail PC steering captures yet.

The final full unit run passes 5,389 tests with 51 skipped. All nine live fleet,
slope parking, pick-up, player/NPC boarding, pillion and warp-out regressions pass,
and the production build passes. Logs: `artifacts/native-bike-final-unit.log`,
`artifacts/bike-animation-regressions.log`, `artifacts/bike-steering-build.log`.
The standard Playwright configuration also passes the full native-model fork
and wheel checks with `PW_CHROMIUM_EXECUTABLE=/usr/bin/chromium`, without a
separate cloud configuration (`artifacts/standard-browser-config.log`).

## Motorcycle steering under load

The iOS `CBike::ProcessControl` steering pass at `0x100452b14–0x100452d6c`
limits forward steering for the player while either front suspension line
retains contact. It divides the handling grip by forward speed squared and
converts the result to an angle. The grip uses wheelbase-to-tarmac adhesion
and `SpeedSteer`. The more compressed rear line supplies the material used
for the `SlipSteer` adjustment on loose ground and sand. Lean in the turn's
direction increases the available angle. At rest the fork returns towards
centre using the timestep-adjusted native decay.

The steering calculation matched all 1,800 sampled outputs from the pinned
iOS executable. The split-surface browser fixture varies each axle's surface
independently and measures four suspension casts per step. The resolved
angle feeds the rendered fork and the front wheel's contact basis. The
[shared tyre solver](gameplay-audit/bicycle-slip.md) now applies the
resulting forces to the chassis. Earlier yaw measurements used a separate
bicycle controller.

## Tire state under slip and braking

`CVehicle::ProcessBikeWheel` at `0x1004778bc` limits longitudinal and lateral
wheel response against the contact's adhesion. It reports rolling, spinning,
skidding, or locked for each axle. The browser now uses those states for tire
audio and wheel rotation. It reuses the existing suspension hits and feeds the
front tire's response into the rear tire's speed calculation. The caller
supplies the road material, wetness, handling biases, and pedal pressure.
The handling initializer at `0x1002f4ec8–0x1002f4ed0` sets wheel friction to
`0.9`. Bike base type 9 uses 0.6 times wheel friction divided by mass plus
200. Pedal bikes below 5 m/s use 0.5 instead and bypass rolling resistance
while accelerating. See the [wheel and lean checks](gameplay-audit/bike-cornering.md)
for the revised braking branch and the scope of the older tyre captures.

All 3,200 samples from the pinned iOS executable matched linear velocity,
angular velocity, and wheel state. Applying those velocity changes to the
browser chassis lowered the freeway ramp replay from two recorded traffic
timings completed to zero. The wheel state integration keeps the tested
chassis controller. The ramp again completes at both baseline timings and
with the four recorded vehicles removed.
