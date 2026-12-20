# Police crews returning to their cars

Police units (`src/simulation/WorldPolice.ts`) chase the player with the CCarAI missions, stop beside a player on foot or in a stopped car, and send their crew out through the native get-out clips. Crew members become armed street officers (`src/simulation/WorldPedestrians.ts`) that remember which unit and seat they left.

## Sources

- gta-reversed revision `0076f9017b4aeef7433957ac2bd8b6988e9df166`: `Tasks/TaskTypes/TaskComplexCopInCar.cpp` (fully reversed: `CreateSubTask`, `CreateFirstSubTask`, `CreateNextSubTask`, `ControlSubTask`, `MakeAbortable`), `TaskComplexPolicePursuit.cpp` (`GetNextSubTaskType`, `PersistPursuit`), `TaskComplexGoToCarDoorAndStandStill.cpp` and `TaskComplexEnterCar.cpp` (the go-to-door task's 0.5 radius, 4-unit slow-down distance, 50-unit and 30-second limits), `Entity/Vehicle/Vehicle.cpp` (`IsOnItsSide`).

## Behaviour

Ambient patrols use their sampled clean-wanted cruise speed (12–15)
before road-link and traffic limits, rather than all driving at 12.
In `CCarAI::UpdateCarAI`, close RAM/BLOCK missions keep their wanted-level
cruise inside the switch distance. Their branch calls `MellowOutChaseSpeed`
only beyond that distance; the APPROACH mission used by cop bikes is separate.
On that close approach, the bike uses the pedestrian suspect's actual
three-dimensional movement speed. The stationary slowdown applies at or
inside 30 units and strictly below 0.07 native movement units.

- Wanted presence counts a living cruiser crew separately from its vehicle,
  and likewise counts a mounted HPV-1000 officer and their motorcycle.
  Riding in a police vehicle excludes the vehicle itself, not the officers
  inside it. The distance check uses the occupied vehicle's origin when CJ rides.
  Officers entering or leaving a cruiser count once at the door anchor during
  the seat handoff, rather than disappearing until the new representation exists.
  A Police Maverick can count even outside the police dispatch list; an empty
  script-spawned one does not count merely because of its model.
- A patrol automobile checks a sounding alarm within 20 units in 3D if it's
  an active law enforcer and not forced to stop by an arrest. A police model
  alone does not qualify. CJ can be the driver or a
  passenger of the sounding car. The foot patrol's stolen-car scan likewise
  checks the law-enforcer flag rather than the body style.
- A foot patrol's incidental chase is distinct from wanted pursuit. At pin
  `7beed6d04dc4a113dcce06e096c1d432882896de`, `TaskComplexWanderCop.cpp`
  considers cached gangsters and criminals whose active task is
  `TASK_COMPLEX_WANDER`, not those answering another event (such as ducking
  after gunfire). It takes the first eligible candidate within 10 units in
  front and in clear sight. Only a successful scan starts the 30-second
  criminal-scan cooldown.
- NPC gunfire is ignored by officers already in CJ's pursuit or eligible to
  join it while CJ is wanted. An officer excluded by the pursuit cap can
  still respond to the shooter. CJ's shots pass this filter even during
  pursuit, and another officer's shots are not automatically inaudible.
  Hearing a shot does not itself make CJ or another officer a criminal
  target. The hearing check does not change the pursuit roster.
- `CTaskComplexKillCriminal` rejects mission-created targets and the
  native `COP`, `MEDIC`, `FIREMAN`, and `MISSION1` roles. A script's assigned
  ped type takes precedence over the model's type for this check.
  An idle officer’s damage decision uses the attacker's relationship:
  `Cop.ped` selects this task for threats and neutral NPCs, not for friends.
  An already active criminal task handles damage through its suspect queue.
  Before creating this task for damage or gunfire, the event handler
  checks active weapons: a non-mission officer without a gun drawn
  quietly flees an armed NPC, tracking them with a 60-unit safe distance.
  While fighting a criminal on foot, the officer can queue five additional
  suspects. New entries are marked wanted by police, begin with a 300-second keep deadline, use the
  extended cull threshold, and scale planar removal distance by 0.3.
  Hearing a shot does not immediately switch targets; damage from another
  queued suspect can switch targets if the current one is within 25 units
  and the new suspect is not in slot zero (the unpatched PC behavior).
  After a target is lost, the closest live queued suspect takes over. When
  the officer leaves the task, its retention returns to normal; that does
  not clear the suspects' wanted flags. `SET_CHAR_WANTED_BY_POLICE` writes
  that same flag on an NPC, and it follows the NPC between seated and on-foot
  bodies without affecting CJ's wanted stars. The flag's flee-by-any-means
  responses, partner propagation, vehicle retention, and initial task setup remain
  separate from this on-foot response.
- Exterior exit ambushes reject spots within one horizontal unit of a
  pedestrian or vehicle origin. Buildings, objects and vehicles can block
  sight from the door; a pedestrian merely crossing that line does not.
- A foot officer who returns to patrol after CJ loses his wanted level waits
  three seconds before accepting a new pursuit. This is separate from the
  retry delay when a fast-moving car passes a would-be pursuer.
- Dismounted officers use the normal pedestrian distance and grace rules,
  even while their cruiser is still tracked. A reference to their cruiser
  does not make them vehicle occupants. The resolved door or bike dismount
  position is sufficient to publish an existing officer even when no
  pedestrian path node is loaded; ambient foot patrol placement still
  requires a node.
- Foot officers do not join a new pursuit if the player's vehicle speed
  squared, in native units, times the squared 3D distance to the officer is
  at least 16. This also applies when the player is a passenger; it does not
  drop officers already in pursuit. A full roster rejects an officer that
  cannot displace a farther pursuer before attempting the speed test, so
  lack of a slot does not start the three-second retry delay. Displaced
  browser pursuers wait three seconds before trying to rejoin; native
  pursuit subtasks may continue before returning control to the wander task.
- During an active pursuit, only crews given `CTaskComplexCopInCar` reboard when the player drives off. That task is assigned to district police cars and Barracks crewed above one star, not Enforcers, FBI Ranchers or Rhinos. The officer must be within 4 units of the car, and the suspect must drive a different vehicle that is not crawling (`|m_vecMoveSpeed|² × TimeStep × 50 ≤ 1`, 5.5 m/s at 30 fps) within 10 units of the officer. The police car must have health left, not be burning and not lie on its side (right vector within 0.8 of vertical).
- At one star or more, `CCarAI::UpdateCarAI` orders police-car occupants
  out when the player's cull flags include `CAM_CLOSE_IN`, regardless of
  pursuit distance. The camera's position alone does not trigger this.
  HPV-1000 riders obey the same order, without the normal low-wanted
  dismount's siren toggle.
- The Rhino has no siren in pursuit or at a roadblock. Its ordinary close
  pursuit dismount checks the vehicle's original seed, strictly above 10,000.
  The 20-unit approach and 10-unit dismount boundaries are inclusive.
- Once the wanted level is clear, `CTaskComplexPolicePursuit` sends cops back to their vehicles (the entry is limited to the go-to-door task's 50 units).
- The cop runs to the door point and walks inside 4 units, then the car's anim group plays align, open (unless the door is already open or missing, or the group never opens doors), get in, and close from inside (unless the group skips it). The door follows `CVehicle::ProcessOpenDoor`'s windows.
- A driver back in the seat takes `CTaskComplexCarDriveMission` at once: the unit resumes its far/close chase (or cruises when the wanted level is clear), even if a partner is still outside.
- `CTaskComplexCopInCar::CreateNextSubTask` restores the active law-enforcer
  flag after a successful driver or passenger re-entry, not while the officer
  is still approaching the car.
- A seated driver waiting to get out measures a crawling suspect vehicle
  using its full 3D speed and distance from the driver's seat, not the
  distance between the two car centers in the road plane.
- If the suspect dies, `CTaskComplexCopInCar` ends once its current task can
  abort. The browser cancels pending door approaches without interrupting
  boarding animations already in progress.
- A cruiser loses its active law-enforcer flag when a slow pull-out removes
  the officer from the driver's seat, even before CJ takes the wheel
  (`CTaskSimpleCarSetPedSlowDraggedOut::ProcessPed`). Pulling out the front
  passenger does not clear it.

## Reconstructions

- The partner can interrupt active foot pursuit to re-enter from `ControlSubTask`; the original driver cannot. A displaced officer can keep the arrest subtask without taking a roster slot while wanted and more than five units (3D) from the former vehicle. At or inside five units the officer seeks the former car, refreshing the target about once a second and turning to face it within its planar collision radius plus one unit. The seek times out after 50 seconds. The existing crew recall handles boarding after the seek; it does not model every parent-task transition. When both officers are eligible, the one nearest the driver's door takes the wheel and the other takes a passenger seat rather than jacking the driver.
- `PersistPursuit` does not drop a foot officer just because the player enters a `NoPolice` cull zone. An actual collision on the preceding step can move the officer out of the roster into a stationary pistol response. Leaving the zone clears that temporary post without changing ordinary roadblock officers. The browser uses blocked lateral sweeps as its collision signal and its existing stationary combat for the response, not the full native arrest task.
- The on-foot arrest branch looks for `FallAndGetUp`, not `EvasiveDiveAndGetUp`. The browser distinguishes these even though they share a recovery timer. A dive is not grounds for an on-foot bust; a genuine knockdown still is.
- The published IPLs contain no `POLICES_DONT_GO` attribute rows, so the foot transition is exercised with a test zone rather than claimed as an unmodified-map playthrough. The separate `CAM_CLOSE_IN` attribute does have an exterior row on the San Fierro waterfront. `CCarAI::UpdateCarAI` uses the player's flags, not the camera's, to stop active law-enforcement vehicles and order their crews out.
- A cop that cannot reach the door within 30 seconds or strays beyond 50 units resumes the pursuit.

## Verification

- `tests/cop-in-car.test.ts`: the 4-unit, crawling-vehicle, 10-unit and unusable-car rules, and the clear-wanted return range.
- `tests/browser/police.spec.ts`: an LAPD car stops beside the player on foot and both officers climb out; while the player sits in a car next to them nobody returns; once the player drives off at 12 m/s both officers walk back, the driver climbs in through the door it left open (align, get in, close from inside), the partner takes the passenger seat, the door ends closed and the car resumes the chase.

## Wanted helicopters

At three stars, the wanted state requests one helicopter; at four through
six it requests two. At lower levels or with police backed off,
`CWanted::UpdateEachFrame` enables the news helicopter for the next response.
`CStreaming::StreamVehiclesAndPeds` requests the VCN Maverick only when two
airframes are needed and that flag is enabled. `CAutomobile::BlowUpCar` clears
the flag when a VCN Maverick is destroyed.

The browser uses a Police Maverick first, then a VCN Maverick in the second
slot when eligible and available. News aircraft orbit but do not contribute to
police presence, project a police searchlight, or deploy SWAT. A destroyed news
helicopter is replaced by a Police Maverick while two aircraft are still
required. Slot assignment, placement, flight, and SWAT descent are browser
reconstructions: `CHeli::GenerateHeli`, `UpdateHelis`, and `SendDownSwat` at
revision `7beed6d04dc4a113dcce06e096c1d432882896de` delegate to the executable.

## Officers outside interior exits

[`CreateWaitingCoppers`](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Population.cpp)
requests up to 1/2/4/5/6/7 officers and 0/0/1/1/2/2 abandoned cars at one through six
stars. Placement can fall short when road nodes or clear ground are unavailable.
The officers face the exit and attack on foot without using ordinary pursuit
slots. Above one star they start with a drawn pistol. The browser uses the
resident district car and officer selectors, and cancels delayed placement
when a new entrance transfer begins or the wanted level changes.

## Officers on foot

Wandering officers scan nearby pedestrians in scanner order and look for an
eligible wanderer in front of them within 10 units. A script-created
gangster or criminal with the default stand-still task is not a wanderer.
Buildings and objects
block that sight check; vehicles, other pedestrians, and map dummies do not.
An accepted scan records event 25 (priority 1) for the officer and event 26
(priority 2) for the suspect, so scripts can observe both responses.
The chase response replaces the wander task, so the officer does not scan
for alarms, stolen police vehicles, or other criminals until the chase ends.
Acquiring a wanted star does not cancel that seek or count the officer
towards CJ's pursuit cap; a free officer can still join it.
The 30-second wait after spotting a criminal still runs on game time.
The seek follows a node route toward the last sampled target position,
refreshing it about once per second. The officer turns to face the target
after reaching it, or stops for a one-second tired animation when the seek
times out, before becoming available for player pursuit again.
The chased NPC's `CEventPedToFlee` starts an untimed sprint, separate from the
cop's seek timer. The NPC checks the cop's position once a second and retargets
after one unit of movement in 3D. Unless the cop is removed, the NPC flees until
more than 100 units from both the accepted cop position and its own starting point.
A wandering cop only checks the
player's current automobile, including when riding as a passenger, for an active alarm and raises the wanted floor to
one star strictly inside 20 units in three dimensions. Alarms in unattended
cars do not divert dismounted pursuit crews (`CTaskComplexWanderCop`).

## Roadblocks

Dynamic blocks use the shipped `roadblox.dat` node table. Eligible vehicle
pursuits roll as the player enters a node's 90-unit range. Scripted blocks
activate within 90 units without requiring a vehicle or any wanted stars;
clearing a script registration or leaving its range cancels queued placement.

[`CreateRoadBlockBetween2Points`](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/RoadBlocks.cpp)
fits up to five abandoned cars using collision dimensions. Across-parked cars
face the player's side and open their front doors for cover; Barracks always
park along the line. Rows laid out with up to three cars allocate two guards per
car, while longer rows allocate one. Guards spawn beside the cars once the
player is within 54.5 units in 3D, with offsets scaled by the collision-sphere
radius relative to the city's default police car.
Guards start with ten seconds of population grace and the extended 65-unit
hard removal distance; their link to a car does not exempt them from culling.
The browser uses a terrain-normal check for the native steep-slope rejection.
Police blocks also place up to eight physical `DYN_ROADBARRIER_6` props (the
native `MI_ROADWORKBARRIER1` index), spaced
by their collision width plus half a unit, five units toward the player.
They are replaced when a nearby block rebuilds and expire after ten minutes of
simulation time. Scripted gang blocks park along the line with extra half-unit
spacing, can use burning wreck props or damaged cars, and skip the police
barrier row. Non-law cars get standing, armed guards whose appearance comes
from a locally represented gang but whose ped type and weapon pool are GANG1.
Wrecked cars are scorched without a blast. The fire manager uses the native
entity-specific timers: about 60 seconds on a wreck prop and 3–4 seconds on
a vehicle. The script opcode's gang flag
interpretation, civilian resident fallback pool, and static wreck physics are
browser adaptations. Terrain
alignment, asset residency, clearance, and cleanup of other temporary objects
also differ. At high wanted levels the roadblock chooses a special
car only after its vehicle asset has loaded. If the matching officer is not
ready when guards are created, the city officer substitutes for it.

SWAT, FBI, and army overrides can request those assets without changing the
wanted level. Pursuit dispatch rolls for ready SWAT first, then considers FBI
and army only when SWAT is not required or not ready. Roadblocks pick army,
FBI, then SWAT, falling back to the district vehicle if the selected model is
unavailable. The flags reset with wanted state; no script setter is exposed.
Decoded special-response vehicles are retained while required or in use. The
officer remains resident until its vehicles and tracked crews are gone. The
browser releases these assets then rather than waiting for native memory pressure.

Default city and rural police cars need both their vehicle and officer models
resident. While a new district streams, car creation searches the other
resident pairs in native district order; ambient foot cops can use a loaded
officer even before that district's car arrives. The browser keeps the
departing pair until the replacement is ready and its tracked units are gone.
The native streamer marks old models deletable instead of evicting them on
that exact tick. City motorcycle patrols alternate on the native 30–50 second
timer below three stars and honor `SWITCH_COPS_ON_BIKES`. A patrol needs both
the HPV-1000 and `lapdm1` rider models. The rider is a cop in the seat and
after dismounting; a police roadblock skips creation if only the selected
motorcycle would be used. The browser keeps a car pair ready in parallel;
mounted patrols can join a pursuit and count against subsequent ground dispatch.
They follow road links until they get within 20 units, then approach directly,
returning to route following beyond 50 units. Within 10 units the rider
dismounts for a suspect on foot, in an overturned vehicle, or in a vehicle
stationary for at least 2.5 seconds. The browser brakes and requires clear
ground before releasing the rider. While the mount is in close pursuit and
has not been ordered to stop, its officer can fire a silenced pistol using
the shared NPC drive-by task (50-unit abort range, frequency 50, all
directions). The officer uses the four directional `cop_dvbyz` clips and
shows the silenced pistol while aiming. The motorcycle siren starts on the
close approach and stops on return to the far route, return to patrol, or a
dismount at one star or below. Exact native shot timing, dedicated
motorcycle dispatch, and some set-piece behavior remain open.

Foot-police set pieces give their officers ten seconds of removal grace and
the extended cull distance. If a required second officer fails to spawn,
the first is removed, but the setup still starts the native four-second
cooldown.
The native foot-officer and quick-car-pair triggers reject a below-threshold
player only when the player is in a vehicle. A foot-officer set piece can
therefore spawn at zero stars without turning into a wanted pursuit. Set-piece
cars get their own distance-cleanup grace: 25 seconds for slow or medium
pairs and ten seconds for quick cars.

Slow set-piece cars switch from their fixed destination to the player within
1.5 units. On a later update, phase two orders the crew out within 13 units,
at 70 units or farther, or when the law backs off. `MISSION_STOP_FOREVER`
zeros cruise and prevents automatic patrol resumption; a driver who reboards
can still take a new driving task. A driver with `CTaskComplexCopInCar` waits
before getting out and can take a new pursuit mission if the suspect drives off.
Quick cars start in the mission assigned by the set piece, without a forced
siren. Forward-and-back blockers enter close blocking if the suspect leaves
the vehicle or moves toward the blocker faster than 0.05 native movement
units per frame along the direction to the blocker. Only the unreversed
steering within the forward-and-back phase uses the ram intercept as a proxy.

Cars and barriers query their rotated collision bounds before placement. A
slot can clear up to two overlapping ambient entities, but not the player
or mission entities. Buildings and dummies are excluded from the clearance
query; game objects still block it. Roadblock cars whose guards are still
pending are kept. More than two overlaps reject a slot without removals.
Otherwise, earlier removals remain if a later protected entity blocks the slot.
Vehicles, pedestrians, loaded script objects, uprooted map props, and temporary roadblock props use their native collision radius
around the entity origin against the inverse-rotated cube corners. Matches are
processed by the first repeat sector visited, then vehicle, pedestrian, and object.
Provider order approximates insertion order within a list; other props still use
Rapier overlaps.
Roadblock cars use the front and rear wheel-line road placement before the
native `up.z > 0.94` slope check. Ordinary distance cleanup gives a newly
placed roadblock car seven seconds before it can be removed.
Guards activate strictly within 54.5 units of the remote vehicle, occupied vehicle,
or CJ's ped origin, in that order. They use the higher of two ground probes and
start with the native fixed heading. Camera-specific centre overrides are not modelled.
A guard whose model finishes loading after its roadblock was removed is not published.
The roadblock's scripted attack applies even at zero stars and does not consume an
ordinary foot-pursuit slot. Unlike door ambushes, roadblock guards receive the
default `CTaskComplexKillPedOnFoot` without `waitForPlayerToBeSafe`. An
everybody-back-off interruption puts both police and gang guards on a
two-second pause and ends that scripted attack rather than resuming it
when protection clears. Gang guards return to standing when no other
event gives them a task.
Once on foot, the guards are deletable even if their car is still registered.
Scripted area clearing removes only those inside its bounds, without removing
the vehicle or exempting a guard because of its crew record.
Spawn clearance uses the same actor ownership check as area clearing:
active gang-war fighters and player-group members are not disposable
obstructions, even when a group allocator is not issuing a follow task.
Barriers trace down from two units above their placement point to world
height −1000, matching the endpoints of `FindGroundZFor3DCoord`; the browser
uses fixed, non-sensor colliders excluding known objects for that ground query.

## End of a far-mission route

- A police car on a FAR mission routes over the car paths to the node nearest
  the player. Before this fix, a car that reached the end of that route took
  the longest road leading on and drove away, then re-routed back three
  seconds later. Near a player on foot it could circle for as long as the
  wanted level lasted.
- Now, with the route used up and the player within 60 units, the car stays on
  its last link and drives at the player. The existing close switch (20 units,
  or 40 head-on) and the crew exit at 10 units then take over.
- This is authored: the native car AI stops at the route's end, but when its
  crew leaves the car there is set in stubbed code.

## High-wanted crews

New district cruisers in ambient traffic use CJ's wanted level when the
crew is created: a partner is guaranteed from two stars, and from three
stars the driver and then (if needed) the partner get the shotgun roll.
Existing crews do not gain new occupants when the wanted level changes.
An already cruising car flagged as an active law enforcer orders its crew out, rather than starting a driving
pursuit, when a wanted CJ is strictly less than 10 units away along each
horizontal axis. Both that transition and the close-pursuit crew stop set
cruise speed to zero. A driver assigned `CTaskComplexCopInCar` still uses the
driver delay; the ambient cruise-speed roll is independent of that crew
assignment.
Close-pursuit cruisers use the occupied vehicle's speed and orientation,
including when CJ rides as a passenger, instead of treating him as a pedestrian. They switch from
ramming to blocking a bike and do not dismount beside an upright, moving
bike merely because it is within 10 units.
The default foot-officer model can fall back to a resident motorcycle
officer after the four district models; car-only dispatch still requires a
district cruiser and its officer to be resident as a pair.

An Enforcer carries four SWAT officers; a Rhino carries one Army soldier;
a Barracks carries an Army driver and partner at six stars. The Barracks
uses the district cars' optional shotgun allocation, but
`CTaskComplexPolicePursuit::SetWeapon` keeps a soldier's active M4.
The script seat and exit paths now report the same active weapon.
The free-roam scenarios type the wanted cheats and move CJ with the normal
controls. They select specific dispatch draws after asset streaming, so they
verify vehicle and crew composition, not natural dispatch frequencies.

Door-exit ambush officers need a clear grounded placement, not a pedestrian
path node. Their `CTaskComplexKillPedOnFoot` is independent of the normal
pursuit roster: the everybody-back-off flag pauses their attack for up to
ten seconds. They resume if the flag clears while waiting.
## Aiming at an officer

`CEventGunAimedAt::AffectsPed` reports `CRIME_AIM_GUN` when an eligible officer
sees CJ aiming, then admits the event. Reporting does not replace the officer's
response: the on-foot handler still checks event priority, active flight,
weapon state and the applicable decision maker. A scripted decision can
therefore select a response even though the crime has already been reported.
