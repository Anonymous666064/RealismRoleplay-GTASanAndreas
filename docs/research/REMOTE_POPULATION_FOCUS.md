# Population and vehicle lifetime around remote control

The remote vehicle already owned streaming and active vehicle physics, but
population updates still measured from CJ. Released bikes, boats and aircraft
beside a remote Baron were deleted because CJ stood 500 units away. Traffic
loaded roads and checked completed spawns around CJ, while pedestrian creation
and retirement used the same stale centre. ZERO2's high frozen van also made
ordinary street peds fail the vertical population band.

Fleet retirement and traffic road loading/creation/retention use the existing
`Simulation.worldFocus`. Pedestrian population instead follows the pinned PC
helper as described below. Generator and
traffic asset-load completion checks read the current focus again, so an earlier
load does not retain CJ's old location. The existing range budgets, visibility
tests, mission ownership, occupied-vehicle protection and timers remain in use.
Direct interactions and pursuit targets continue to use actual player/entity
positions rather than the population centre.

## Native selection evidence

The pinned PC `FindPlayerCentreOfWorld` (`0x56E250`) first checks the camera
generation flag, then calls `FindPlayerVehicle(..., true)`. That helper returns
null before checking the remote vehicle if CJ is not in a vehicle.
`CPopulation::ManagePopulation` and the attractor passes use this variant, not
`FindPlayerCentreOfWorld_NoSniperShift` (`0x56E320`), which checks the remote
vehicle independently of CJ's occupancy. The browser pedestrian population
follows the pinned PC variant with camera generation disabled; browser traffic
and vehicle lifetime retain their existing streaming-focus behavior.

`scripts/research/native-world-centre.py` executes complete iOS helpers at
`0x10025680c` and `0x1002568c0` in Unicorn 2.1.4 with no intercepted calls. It
verifies SHA-256
`9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78`.
Sixteen captures vary remote presence, occupancy and matrix/simple pose storage.
They establish iOS entity/position priority with player index zero and
camera generation disabled. Unlike the pinned PC `0x56E250` implementation, both
captured iOS helpers prefer the remote vehicle even when CJ is on foot.
Camera-generated population policy and other player indices are outside these
captures.

The tests compare Simulation focus against every iOS capture, exercise fleet
retirement and traffic path loading with that focus, and separately exercise
pedestrian retirement against the pinned PC lookup order.

The baseline browser releases a bicycle, boat and helicopter beside a held RC
Baron. All three were disposed within 2.2 seconds, while CJ remained at his
original coordinates. Baseline: `artifacts/remote-population-focus-before.json`.
The regression also checks retirement after the original remote hand-back.

The staged browser regression requires released vehicles and ordinary traffic
near a distant RC Baron but no ambient pedestrians there. It also checks that the
released vehicles retire after hand-back and CJ stays at his original location,
within a 0.1-unit solver tolerance once grounded. The older
`artifacts/remote-population-focus.json` trace predates the PC pedestrian change.

The ordinary Las Venturas car-park regression, scripted generator/suppression
regression and ZERO2's complete controlled combat/result/reward/cleanup also
pass on the same production code. Historical mission sweep bytes and census
classifications are unchanged.

This corrects centre ownership within existing population and streaming models.
It does not establish complete native population scheduling, range budgets,
camera policy, generation placement or reference lifetimes. See also
[bike/boat collision focus](REMOTE_VEHICLE_FOCUS.md) and
[remote-control integration](REMOTE_CONTROL.md).
