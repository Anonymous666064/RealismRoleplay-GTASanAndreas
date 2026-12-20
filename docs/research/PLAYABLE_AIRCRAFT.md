# Playable aircraft

The original seven fixed-wing models are supported: Rustler 476, Beagle 511, Cropduster 512, Stuntplane 513, Shamal 519, Nevada 553 and Dodo 593. Nine helicopters (Leviathan, Hunter, Seasparrow, Sparrow, Maverick, News Maverick, Police Maverick, Cargobob and Raindance) and Hydra 520 bring the hangar total to seventeen. Scripts additionally support RC Baron 464, RC Raider 465, RC Goblin 501 and Andromada 592, for twenty-one assembled aircraft models. DFF geometry, TXD textures, COL collision, IDE wheel sizes, CARCOLS paint, base handling mass/inertia and flying-handling coefficients come from the existing hash-verified static archive and resource lock.

The map hangar places the selected model at browser coordinates (321.52, ground height, -2502.31) on Verdant Meadows, facing west. The shortcut uses the runway center and heading from the iOS takeoff lesson. The script sets X and the runway bounds at offsets 2092869–2092979, then creates and points the Rustler at offset 2096719. From the former mid-runway eastbound start, a failed climb ran into the aircraft boneyard. The shortcut now uses the longer westbound runway and settles each selectable model on the terrain. [Pinned iOS script](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm)

The hangar loads a 180-metre detailed window plus original distant LODs out to 1,000 metres in the same world and enters the aircraft. The original fixed-model IPL plane spawns also load nearby. RC models are controlled through the mission remote-control path. Andromada is available to scripts, including its [moving cargo ramp](MOVABLE_VEHICLE_PARTS.md#andromada-cargo-ramp-and-aircraft-host). Skimmer and airliners remain unsupported.

## Simulation and presentation

Flight runs `CVehicle::FlyingControl` as the iOS executable has it (`src/simulation/nativeFlyingControl.ts`), in native units, replacing the earlier fixed-step browser flight adapter: `CPhysical`'s gravity and air resistance (`fDragMult / 2000`, times `fGearUpR` with the gear up), the plane branch with its stall timer, and `CPlane::ProcessControlInputs`' input smoothing and propeller speed. The pinned [CVehicle::FlyingControl reference](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/Entity/Vehicle/Vehicle.cpp) has only a fragment of that routine. Side grip, brakes and nose-wheel steering on the ground remain the browser's (`src/simulation/WorldPlane.ts`).

Rapier uses the original COL body plus support spheres at native wheel frames. Shared wheel atomics are replicated onto empty wheel frames. Damaged and low-detail alternatives are hidden, and propellers and control surfaces animate. Pilot-controlled landing gear takes about one second to move, then switches the wheel colliders and drag. Script commands can set either endpoint immediately. Pose interpolation remains in the renderer while the controller owns simulation state.

The aircraft follows the player camera and minimap, hides the on-foot character and disables its collider while occupied. Leaving requires low speed, ground contact and a clear capsule-sized exit beside a wing. Airborne terrain replacements preserve the aircraft's physical pose/velocity instead of requiring pedestrian ground support. Original terminal LODs load out to 1,000 metres around every exterior window, flying or not, while nearby detail and collision keep a 180-metre window. Existing loading pauses protect its edge. See [aerial streaming](AERIAL_WORLD_STREAMING.md) for memory policy, active IPL selection and remaining limits.

## Controls and limits

W/S controls throttle and braking, down/up arrows raise/lower the nose, A/D banks, and Q/E operates the rudder and ground steering. Use 2, numpad plus, or G to toggle supported gear. Space brakes on the ground, F enters/exits, and M opens the map. Flight telemetry reports local forward airspeed, height above the raycast ground, throttle, gear and low-speed stall warning.

Helicopters fly `FlyingControl`'s heli branch (`heliFlyingControl`): the collective comes from the throttle, the rotor must spin up before it lifts, and holding Space brakes the drift as `CHeli`'s hover button does (`heliHoverInputs`). T swings the Hydra's nozzle; past the VTOL angle the Hydra flies the heli model on the Hunter's flying handling (`hydraThrustAxis`). Native rotor frames rotate. Rustler, Hunter and Hydra have mounted guns (Ctrl); Hunter and Hydra have rockets (B), with bounded ammunition and self-collision exclusion. Weapon hits and hard impacts reduce aircraft health; destruction releases occupancy and damages the player.

Missions, autopilot and exact flight dynamics remain unfinished. Source aircraft carry no `_dam` visual variants (audited Rustler/Maverick against Greenwood), so damage reads through the smoke/fire bands and stopped rotors. The project remains a recreation in progress.

### Flying school

`DESERT5` checks `IS_CAR_IN_AIR_PROPER` once the Rustler climbs above 25 units in the takeoff lesson. Both the mission vehicle handle and the player vehicle alias now account for aircraft wheel support and solid building or vehicle contacts. The mission's keyboard gear instruction uses 2. [Pinned iOS script](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm) · [Native collision check](https://github.com/gta-reversed/gta-reversed/blob/4281f82d8af83e14935ac84a69dfd1ceebb9f256/source/game_sa/Scripts/Commands/VehicleCommands.cpp#L86-L93)

The browser saves the ten best grades, lesson availability and selection, the introduction and licence notice flags, and the flying skill stat. `INITIAL` sets the defaults first. The loaded script determines the address of the school globals, which differs between desktop and iOS.

The final skydive records its passing grade before closing the results. After `DESERT5` awards the pass, the browser saves the country mission stage and whether its story marker is active. On reload the saved stage and completion flag let the original `DESERT` contact thread open the next mission. Loading a save does not issue another graduation reward. [Pinned iOS script](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm)

Graduation fades back in before mission cleanup, so the browser's fade-out cleanup branch cannot give control back. The browser releases the player's controls at `MISSION_HAS_FINISHED` when that run of `DESERT5` has registered the pass. The same contact starts `DESERT6` immediately after graduation and after a reload.

### Entry and exit clips

Entry/exit clips resolve through each model's handling anim group (`AssocGroupId 88+n`), verified against the shipped `handling.cfg` rows: Rustler/Hunter/Cropduster/Stuntplane align and climb from `animations/rustler.ifp` (`Plane_align_LHS/getin/getout`); Hydra aligns from ped and climbs from the rustler block; Shamal uses `animations/shamal.ifp` throughout; Nevada aligns from ped and climbs from `animations/nevada.ifp`; helicopters, Beagle and Dodo use ped `CAR_*` clips throughout. F starts the align (where one resolves) and getin clips at the door with controls locked and occupies the seat when the sequence completes; F after landing starts the getout clip at the cleared side spot and restores collision when it completes. Death or arrest cancels the phase (exiting lands on foot). Door-only open/close phases have no aircraft equivalent and are skipped, as is the native approach/door task sequence.

### Pilot seating

The player sits at the aircraft's `ped_frontseat` dummy, mirrored to the driver's side as `GetSeatPositionInVehicle` does, with the ride set that `CVehicle::ProcessDrivingAnims` picks for every vehicle type (gta-reversed `Vehicle.cpp`, 0x6DF4A0): the weak, standard or pro set by driving skill (the new-game skill selects the weak set), its `_slow` look clips at `|m_vecMoveSpeed| ≤ 0.4`, and the look-left/right blend `|m_fSteerAngle / 0.61|`. The aircraft's steer angle is the bank input times the handling steering lock. The reverse-gear look-back is skipped for helicopters and planes, as in the native test. Verified in a Maverick at Verdant Meadows: the pilot's `CAR_sit_weak` pose shows through the left cabin window.

### Flight refinement

The two refinements below were made to the earlier browser flight adapter, which `nativeFlyingControl.ts` has since replaced; there, gear-up drag is `ApplyAirResistance` times `fGearUpR`.

Bank-induced yaw measures wing tilt against the aircraft's horizontal heading, so equivalent banks turn consistently in all compass directions. Exactly vertical attitudes omit the undefined horizontal bank correction.

Gear-up drag now multiplies the browser's base quadratic drag by the original `gearUpResistance`, matching the multiplier used by the verified native gear endpoint. This replaces the universal 0.75 factor: Rustler uses 0.2, Shamal/Nevada 0.3, and the supported fixed-gear profiles 1.0. The base aerodynamic force remains an approximation; this does not import the native force integration or gear animation.

Original wheel frames roll about their native X axle using signed local forward travel and the existing tire radius. They coast down in the air, interpolate between simulation steps, and preserve their authored frame centers. Contact still uses the aircraft's ground estimate, not individual tire slip or native plane suspension; the exponential spin decay is a presentation approximation.

## Verification

Browser tests assemble and dispose all twenty-one supported aircraft models, take a Rustler off from Verdant Meadows through real keyboard input, check map navigation and airborne gear, and reject an in-flight exit. A Dodo landing/braking/exit test uses an isolated test floor to verify physical settling and restored player collision. `tests/plane-entry.test.ts` covers the model-to-clip mapping, phase completion timing and that every mapped clip exists in the packaged IFPs. Car and map regression scenarios remain enabled. Production verification repeats hangar takeoff and gear operation through visible controls without development hooks.

Production takeoff decisions now sample the visible speed/AGL at a regular
100 ms cadence and use the sample that crossed the threshold. Playwright's
default polling backs off to one second, enough to travel another 28 metres
at 100 km/h before pulling up; another read before the key press adds delay.
That cadence change initially retained rotation above 100 km/h and continuous
elevator through 15 m AGL, with key release in finally. A captured production
failure reached 108 km/h and 8 m AGL before a collision near the boneyard.
The dedicated takeoff/gear/airborne-exit case and an instrumented reproduction
pass; production also passes with the regular cadence. The failure and native
control/position samples are retained in artifacts/occupant-exit-vitals-flight-*
for further investigation of flight behavior.


The October 21 RC integration adds separate control/camera/streaming focus and delayed hand-back without seating CJ; see [remote control](REMOTE_CONTROL.md). Script aircraft placement includes the suspension-adjusted native base height, and [SET_HELI_STABILISER](HELICOPTER_STABILISER.md) reaches the rotor-axis and stick branches.

### Production takeoff piloting follow-up (October 26, 2026)

Regular polling alone did not resolve the intermittent check. A later
production trace rotated at 101 km/h, peaked at 15 m and lost forward speed
to 58 km/h while full elevator stayed held. An instrumented development run
showed the same continuous input driving pitch to about 45 degrees and forward
speed to 57 km/h; that run barely cleared 16 m. Roll/rudder were zero, throttle
was full and terrain hold was false. Releasing at 5 m with the original rotation
speed still peaked at 15 m in another production trial.

The verifier now builds speed past 115 km/h before rotation and releases the
elevator at 5 m AGL, then lets the aircraft climb. It still requires more than
15 m AGL within the same 20-second climb deadline and checks airborne gear
operation. This is an authored test-pilot choice; flight forces, input smoothing,
controls, terrain and vehicle data are unchanged.

The corrected production run rotates at 116 km/h, releases at 108 km/h and
5 m AGL, and clears 16 m 2.846 wall seconds after rotation. Walking, native car
entry, map waypoint, pause/resume, saved-game return and gear checks also pass,
with no page errors or failed requests. Successful samples are retained in
artifacts/aircraft-rotation-margin-production.json; the original and 5 m-release
failures remain in artifacts/npc-ambient-seats-flight-failure.* and
artifacts/aircraft-release-5m-failure.json. These trials do not establish matched
retail PC flight dynamics or resolve all aircraft/streaming behavior.

### Gear-check throttle follow-up (October 26, 2026)

A later production run cleared takeoff and reached 21 m AGL, but its gear check
failed with throttle at zero. The failure capture briefly showed Gear UP
afterward. Native ProcessControlInputs (`0x100469930`, already used by
WorldPlane.stepGear) automatically lowers fully retracted gear within 30 units
of the ground when acceleration is released. The verifier released W before
pressing G, making Gear UP a transient state. It now keeps climb power through
the gear check and screenshot, then releases W. The native gear algorithm,
transition timing, altitude/speed thresholds and aircraft dynamics are unchanged.
The failure HUD and samples remain in artifacts/player-float-gear-failure*.

A subsequent run rotated at 116 km/h while already in a 12 m hop. Releasing
as soon as AGL was at least 5 m cancelled that rotation immediately, and the
climb peaked at 15 m. The release target is now max(5, rotation AGL + 3), so an
existing hop still receives a short measured pull. The original greater-than-
15-m requirement and 20-second deadline are retained. Production passes with
this relative-climb release and throttle held through gear retraction, without
page errors or failed requests. Verified samples are retained in
artifacts/player-float-production-verified.json; the initial-hop failure remains
in artifacts/player-float-takeoff-115-failure.*.

The map shortcut now starts the Rustler on the westbound lesson heading. Production
smoke checks a settled start, builds to 112 km/h, and eases off the elevator once
the aircraft has gained at least three metres or drops below 100 km/h. It
still verifies climb and gear retraction using the visible HUD and keyboard.
