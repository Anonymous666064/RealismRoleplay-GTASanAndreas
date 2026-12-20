# Combat and population corrections — September 16, 2026

## Observed runtime defects

- Police spawn scoring preferred behind-camera nodes but still accepted visible nodes. Model downloads could finish after the camera turned. Roadblocks had no view check.
- Civilians and foot police appeared on visible sidewalk nodes; traffic and population cleanup could remove entities while they were visible.
- Native vehicle LOD callbacks existed but gameplay never invoked them. Physics activation at 100 m also hid the entire car, defeating its distant model.
- Every officer used a wanted-level timer, pistol effects/audio, and guaranteed target damage, even when holding an automatic weapon. The damage did not come from the muzzle ray.
- Every bullet multiplied damage by the player's melee strength and knocked its victim down. Civilians fled from the player even when the incident was elsewhere. Punches triggered knockdown without reducing health.

## Changes

After an asynchronous model load, ambient foot spawns recheck the distance band against the current player or vehicle focus, current camera visibility, and current ground support. This does not apply to scripted actors or vehicle occupants stepping out.

Gang and dealer candidates use the same visible and hidden creation bands as other ambient pedestrians both before and after model loading. Previously their initial check rejected every visible position, even in the far visible band. `CPopulation::Update` supplies these bands upstream; `AddToPopulation` itself remains unreversed, so this is not a claim of exact category-specific placement.

Pedestrian range checks use `FindPlayerCentreOfWorld`: CJ's position on foot
or the occupied vehicle's origin while riding. Controlling an RC vehicle
from outside a vehicle moves the camera and terrain streaming focus but
does not move the pedestrian spawn or removal center away from CJ.

Stationary police and gang shooters turn toward the live target between shots, at their pedestrian heading rate. This follows `CTaskSimpleGunControl::ProcessPed`'s aiming rotation; weapon IK still controls where the hands and torso point. Scripted moving-fire tasks retain their travel heading. Sprint animation selection follows the requested gait, including scripted runs and follower sprints, rather than the flee timer alone.

The browser keeps a rate-based attack pause when an NPC briefly loses its firing line. Interrupting a partly fired burst also starts that pause, so breaking and regaining sight does not let the shooter fire fresh opening bursts back to back. Weapon accuracy and scripted burst commands are unchanged.

`CWanted::WorkOutPolicePresence` counts living cop-type pedestrians independently of their AI task. The browser now counts nearby scripted cops on foot or riding, even if they are not running ambient pursuit AI. A witnessed shot can raise the wanted floor to one star without hitting anyone; unobserved shots still do not raise it.

Population creation uses an expanded camera frustum test. Pedestrians use the visible and hidden creation bands; police vehicles and traffic wait off camera and repeat the test immediately before creating the car, after asset loading. Police also recheck proximity. Visible distant pedestrians fade, while generated-car, police and traffic cleanup waits off camera. Vehicle placement remains a conservative browser policy, not a port of the unreversed population generator. In the playable world, reinforcements arrive as police-car crews; the independent wanted-triggered sidewalk cop filler is disabled. Ambient foot patrols come from the zone's popcycle cop allowance. Car crews stepping out and carjack victims remain visible transitions, not ambient spawns.
Exterior attractor occupants must still be resident and acceptable in the
current popcycle zone after asynchronous character loading, just like
ordinary street spawns.
The civilian streaming roster starts at four models where available, fills
empty slots before replacing any model, and only replaces an unused model
once all eight slots are occupied. Live seated occupants, pending exits and
corpses still present in the world hold their model references.
Street, interior fallback and attractor placement check the first seven roster slots
in order. An eligible model's retained reference count must equal its
zero-based slot index; if no slot matches, no civilian is placed.
Police-station attractors can select an officer model, but selection does not
make the officer a queue user: `CEventAttractor::AffectsPed` admits cops only
to matching script triggers, and only when CJ has no wanted level.
The five named bar, club and casino entrances rewrite their authored slots;
unlisted doors and unused trailing slots leave the roster alone. Interior
selection ignores the exterior race mask, and returning outside clears the
five club-specific models without clearing the rest of the roster.
Civilian and gang residency advance on exterior game frames independently
of the browser's slower, asynchronous placement pass.
Civilian group draws use the native inclusive 0–99 integer buckets rather
than rescaling weights to the row total. An uncovered roll consumes a try;
a periodic pedestrian load that exhausts all ten tries retries on the next game frame.
For civilian cars, `LoadZoneVehicle` picks one group and
`ChooseCarModelToLoad` tries up to 16 models from it. The browser still uses
its existing fleet fallback when that draw finds no usable vehicle.
The script streaming switch and a camera at least 50 units above its
cached ground stop roster updates and new dealer model requests. These
gates do not themselves retire peds or prevent placement from resident models.
Any plane, or a helicopter moving faster than five horizontal units per second,
holds the current gang pedestrian and vehicle rosters' membership mask.
As in the original, this does not
stop the civilian roster or the periodic model rotation for already-loaded gangs.
A traffic lookup reads the resident gang car without changing the roster.
`CPopulation::AddPedInCar` uses `MALE01` when a gang-rated car's selected
gang model has no render object. The browser checks its decoded character
cache and keeps the selected driver's model and type when the roster changes
or the driver gets out. The car's traffic rating still describes the car,
not its occupant. Authored drive-by crews keep their explicit gang identity.
Both rosters read live script-zone gang strengths. The Gang Land cheat
requests the first eight gangs in addition to local gangs, and ordinary
on-foot gang selection under the cheat draws from all ten, still requiring
a resident member model.
Elvis Everywhere (`ASBHGRB`) writes `vhmyelv`, `vbmyelv`, and `vimyelv` into the
first three civilian slots and clears the remaining five. Like Gang Members
Everywhere, it holds normal pedestrian roster rotation and bypasses race and
driver-class restrictions without stopping live territorial gang demand.
Turning it off resumes normal rotation; it does not replace existing actors.
Beach Party (`CIKGCGX`) writes five beach models and clears three slots;
Countryside Invasion (`FVTMNBZ`) fills all eight with rural models. Activating
one disables the other without replacing existing pedestrians. Beach Party
also forces extra-sunny weather; the player outfit is not ported.
New civilian traffic draws from the original Beachfolk, Farmers, Cheap,
Fast, Ninja or Funhouse group while its theme is active. When themes overlap,
the later check in `StreamOneNewCar` wins. The browser applies this rule to
new spawns, not to a native resident vehicle pool; existing traffic remains,
and gang, patrol, parked and script-forced selection stay separate.
In the pinned source, Funhouse (`PRIEBJ`) and Ninja (`AFPHULTL`) pause
rotation while enabled but write their rosters when disabled. If activating
Beach Party turns off Funhouse, the nested Funhouse handler writes its own
roster last and also turns Beach Party off. Love Conquers All (`BEKKNQV`)
writes seven models and clears the last slot when enabled.
Village People (`BGLUAWML`) pauses roster rotation and turns Everyone Armed
off on activation. Deactivation writes `wmycon`, `cwmyfr`, `army`, `lapdm1`,
and `bikerb`, clears three slots, and enables Everyone Armed. Both edges
toggle the bounty cheat, rather than resetting NPC relationships. The pinned
handler does not give every NPC a rocket launcher; `ROCKETMAYHEM` is the
separate recruitment cheat.
Population zone lookup follows the world focus below 950 units. At 950
and above it keeps the previous zone and sampled population row for caps
and type weights. The held zone's live type still controls the police
percentage override and model-group streaming, and strengths and flags
remain live.
Dealer losses update the held population zone. While gang wars are active,
dealer strength can recover below 15 in zones where Ballas, Families or
Vagos strength exceeds 10. The original compares an unscaled 15-bit draw
against thresholds below one and skips frames crossing the minute boundary.
At gang-war provocation, `CGangWars::ClearTheStreets` sets the active wander
task to sprint for existing `CIVMALE` and `CIVFEMALE` peds only. It does not
change later arrivals or reset those wander tasks when the war ends.
During a riot, popcycle uses at most 20 as the base for pedestrian type
targets. The ambient gang-car and patrol draws use the native 0.75 vehicle
target multiplier; this does not reduce the wanted-response caps.
Gang Members Everywhere instead replaces the eight civilian slots on activation
and bypasses the outdoor race filter. It pauses ordinary civilian streaming
and periodic gang-pair rotation, but not updates to which gangs are needed.
Disabling it resumes streaming without immediately clearing the themed slots.
[Standard wanderers](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexWanderStandard.cpp)
check their vehicle scanner every 50 ms for vehicles
worth over $40,000 with more than 500 health. A vehicle must be in front,
strictly within five units, and unobstructed. The pedestrian stops and
looks for five seconds, then wanders again, with a 100-second scan cooldown.
Sight checks include buildings and fixed or movable objects, not other peds,
vehicles, or map dummies. The browser uses head-only IK and does not replace
an existing gaze. The prostitute wander subtype inherits these scans; a
successful chat holds the partner's scan only for the same wander subtype.
For a physical detour around another pedestrian, the stalled detour owns the
pause instead of sending the walker into its ordinary scratch-head reroute.
It waits 500–2,499 ms, then recomputes the route around the same pedestrian
without a second decision draw. Removing that pedestrian cancels the detour
even during the pause. The browser still approximates the trigger, route
geometry and recent-contact part of the native stall counter.
The detour obstacle grows only from overlapping entries in the walker's
cached pedestrian scanner, excluding its own group. Overlap is 3D (so peds
on separate levels do not form one obstacle); the cluster radius is planar.
This follows the source's intended accumulation: the pinned helper itself
clears a candidate pointer before inserting it, so it is not a literal port.
A group with followers strictly within five units of the raised next path
point and on the wanderer's side of it in 3D takes precedence over chats
and car watching. A lone wanderer quietly sprints until more than 60 units
from both its start and the tracked group member's last accepted position.
That position is checked once per second and updated on at least one unit
of movement in 3D. Tracked `SmartFleePoint` tasks choose an eight-way direction
on entry and on an accepted threat update, not whenever the runner rounds a
corner. The browser still approximates the unreversed next-node search.
When a tracked sprint reaches its safe distance or times out, its last and
next path nodes and sampled heading become the pedestrian's default wander
route. If the threat is removed, the sprint aborts without handing over the
path. Sprinting does not play the two-second tired sequence reserved for
the native run gait.
Gunshot decisions that choose `SmartFleeEntity` track the shooter for the
60-unit sprint. The explicit flee decision screams; the fallback from a
rejected kill decision does not.
Tracked entity flight starts a three-second glance at the threat if the
pedestrian is on foot and not already looking. The glance follows a
pedestrian's head when available and otherwise uses the entity position.
The pinned threat response uses the default sprint
despite its `SMART_FLEE_ENTITY_WALKING` label. Civilian chat takes precedence over
vehicle watching: friendly peds on pavement, facing one another within ten
units, approach and take turns gesturing. Neither participant can be a cop,
criminal, gangster, or player. The initiator's intended wander pace must be
walking or slower, regardless of the current animation blend. Riots and player vehicle speeds
over ten units per second suppress chat. The browser reuses the native task's
no-dialogue fallback. More than five pending character and vehicle model loads
also suppress new chats and ordinary police/dealer streaming and roster
rotation, but not car watching or territorial gang updates. This approximates
the native model-request counter; it does not include world geometry requests
or a separate renderer loading-priority flag. Ordinary police model requests
also share the roster's exterior, cutscene, script-disable, and 50-unit camera
height gates. These gates defer requests, not dispatch with resident assets.
The wanted helicopter now preloads POLMAV through that same pass before air
support can appear. The pinned helicopter generation routine is unreversed;
the orbit and placement remain browser approximations.
When a new district pair is ready, the old cruiser and officer models are
released separately. Seated, exiting, and on-foot peds (including corpses)
keep their referenced model resident. This is a reference-based approximation
of the native deletable list, not its general memory-pressure eviction.
An expensive-car reaction can redirect an existing glance at the car without
resetting the head blend; the five-second stand starts when the car is noticed.
Gang model selection scans the full gang group from a random offset, forward
or backward, stopping at the first resident model. The required pair rotates
only after the countdown has gone negative, and a delayed ambient spawn
rechecks that its selected model is still in the required pair.
Ordinary traffic chooses a resident driver allowed by the zone and vehicle
class in reference-count tiers zero through three, with roster order
breaking ties and `MALE01` as the fallback. A seat without a chosen driver
does not count as a model reference.
The player's response to a witnessed stealth death requests a half-second IK
look at the victim's head inside 0.75 horizontal units, unless fighting, using
a first-person weapon camera, or already looking. The native blend duration
also equals 500 ms, so the blend-out takes effect before any visible head turn.
`CEventGunShotWhizzedBy` (49) uses the squared length of a componentwise
product to choose a point, then a strict two-unit planar radius from that
point. This differs from ordinary shot hearing and camera whizz audio.
`FireSniper` supplies the active camera origin and an endpoint 640 units
along its forward vector, independently of the bullet's collision.
Other browser shot producers still use the same geometry, but the retail
instant-hit producer paths and stock duck decisions remain unverified.
NPC witnesses ignore submerged bodies. A witness who flees screams, while one
who investigates pauses its ordinary street and attractor scans. After the
approach, the investigator turns at half its usual heading-change rate toward
the bearing sampled at arrival, before starting the look and gesture.
The startup fill waits for five game frames while continuing to retire distant
pedestrians. Browser streaming can defer placement beyond that minimum, but
an empty band whose path areas are loaded or a full crowd ends the startup
fill rather than carrying batch spawning to the next street. The attractor
sweep follows the street attempts and uses the same startup band, even when
no street pedestrian was placed. At the San Fierro City Hall plaza
near native `(-2073, 250, 38)`, the closest eligible loaded pedestrian node
was about 59 units away in Chrome, outside the 50.5-unit on-foot maximum.
This explains why the browser's node-based placement found no candidates at
that spot. It does not establish what retail's unreversed street placement does.
`CPopCycle::GetCurrentPercOther_Peds` skips rain damping while CJ rides in a
Taxi or Cabbie on a mission, including as a passenger.
Street gangs keep their membership through knockdowns and temporary reactions.
When a leader dies or leaves, the first remaining follower takes over, even
when alone. `CPedGroupMembership::Process` drops unprotected followers beyond
the default 60-unit 3D separation range; departing members recover their
individual decision maker.

Street pedestrian candidates need a floor below the spawn probe and room for a standing capsule. Beside the storm drain, a gang formation offset can put the probe's origin inside the `hydro3_lae` collision volume. Rapier reports zero travel from inside the volume, so that offset is discarded. Gang members, civilians, dealers, and both sides of a gang war check support and clearance again after their assets load.

Ambient gang leaders can recruit game-created pedestrians of the same native type from their cached on-foot scan. On roll 20 out of 100 the first eligible candidate consumes the scan for ten seconds even when already in another group or when all seven follower slots are occupied. Recruits fill the first vacant follower slot; when the leader leaves, the lowest occupied follower slot supplies the new leader and becomes vacant. The retail five-second join gate applies to the leader's current gang-wander task. The scan cooldown belongs to the leader task, so changing its stand/face/walk subtask preserves the cooldown, but replacing the task or promoting another member does not.

On rolls 0–4, `ComputeLeanOnVehicleResponse` assigns only the leader a task: pick the current side of an eligible abandoned car, walk to the collision-box edge plus 0.5 units, face away, then play `LEANIN`, `LEANIDLE` for 10–25 seconds, and `LEANOUT`. The last matching vehicle in the cached scan wins because retail replaces an equal-priority pending event. The browser reserves the car for that task, ignores its colliders during the animations, and releases it on cleanup. The approach can abort if a driver takes over, the car moves, the target shifts, or contact stalls progress; during playback, vehicle motion requests lean-out. Ground navigation and animation streaming remain approximations.

The partner event draws a deal or one of six greetings when the nearest other member is 4–10 units away in 3D. Partner events are not simulated; the deal sequence and the shared partner positioning and subtask control still delegate to retail at the pin.

Gameplay now calls the existing native car LOD adapter with camera-to-clump distance. Physics activation and visual visibility are separate. The original high-detail / low-detail thresholds and outer cull are retained; damage-frame visibility composes with atomic LOD selection. This still lacks native alpha ordering, component-facing culling and fades.

Officers load their actual weapon's native skill/animation group (including `colt_cop`), damage, range, magazine, fire marker, loop and reload timing. Effects and sound use that weapon ID. Firing waits for a clear target and a stationary firing stance. A ray from the gunflash/hand determines the actual impact, including cover, cars, the player and other pedestrians. Target position is captured for a firing cycle, allowing motion to escape the aim rather than assigning damage directly. Each muzzle ray then disperses inside the native weapon.dat crosshair radius (the same GetWeaponRadiusOnScreen row the player crosshair uses), so officers miss at range instead of landing perfect rays. Muzzle flashes, reload reactions and fire animation loops follow the state. Pursuing officers now use the run animation at their running speed, fixing the walk-animation slide. Exact native NPC burst-command selection remains unfinished; dispersion beyond the weapon radius is still not represented.

At one star an unarmed player draws nightstick pursuit rather than gunfire, including the three-stage `BBALLBAT` combo. The native pursuit code selects the nightstick unless the player's weapon is instant-hit/projectile (with further state exceptions). Armed one-star and higher-star pursuits can use guns.

Surviving ordinary bullet hits use a native hit reaction without forcing a knockdown. Explosions, melee and lethal hits retain knockdown/death behavior. Gun damage uses weapon damage without the unsupported universal ×3 multiplier; the existing melee multiplier remains. Civilians flee the remembered incident location. Punches now reduce health using the existing browser unarmed damage value (15), which remains approximate.

## References and limits

Pinned gta-reversed revision `0076f9017b4aeef7433957ac2bd8b6988e9df166`:

- [CTaskSimpleUseGun](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/Tasks/TaskTypes/TaskSimpleUseGun.cpp): weapon-aware aiming/firing task, animation groups, hand-based gun firing. Parts of ProcessPed remain unreversed/commented.
- [CTaskComplexPolicePursuit](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/Tasks/TaskTypes/TaskComplexPolicePursuit.cpp): SetWeapon's one-star distinction.
- [CCopPed](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/Entity/Ped/CopPed.cpp): pistol, SWAT, FBI and army loadouts with shooting accuracies 60/68/76/84; the browser scales the weapon.dat cone by 60/accuracy (street cops unscaled), since the executable mapping is not reversed.
- [CTaskSimpleGunControl](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/Tasks/TaskTypes/TaskSimpleGunControl.cpp): burst and attack-period rules. The default period is an executable-memory reference, so this pass does not claim to have ported it.
- [CPedDamageResponseCalculator](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/PedDamageResponseCalculator.cpp): damage/death/armour interfaces. AccountForPedDamageStats is an executable call, not evidence for a universal multiplier.
- Local `weapon.dat`, `ped.ifp` and weapon IFPs supply the loaded numbers and poses. See [car LOD](CAR_LOD.md) for VisibilityPlugins thresholds.

The browser still approximates combat decision-making, pedestrian event responses, navigation, arrest and population scheduling. These fixes address the observed shortcuts, not complete original-game equivalence.

Pursuit destination selection now includes the player's height. The previous XY-only nearest-node query could select an overpass instead of the closer street in 3D. A two-level graph regression covers this distinction; A* remains the browser route adapter, not native CPathFind.

## NPC spawning and behavior alignment

This audit uses gta-reversed revision
[`7beed6d04dc4a113dcce06e096c1d432882896de`](https://github.com/gta-reversed/gta-reversed/tree/7beed6d04dc4a113dcce06e096c1d432882896de).
The relevant routines are
[`CPopulation::Update` and `GeneratePedsAtAttractors`](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Population.cpp),
[`CPopCycle::FindNewPedType`](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PopCycle.cpp),
[`CWanted::UpdateWantedLevel`](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Wanted.cpp), and
[`CCarAI::AddPoliceCarOccupants`](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/CarAI.cpp).

### Publication rules

Recruited passengers and script riders stay in the native-type census when their seat record
ends and the on-foot model is still loading. The temporary entry is released
before the restored pedestrian is registered, or removed if loading fails.
Random scripted riders keep their selected model and its native ped type on
exit; explicitly typed riders keep their script type.

A regular game frame starts at most one successful street placement (a gang
party is one placement), followed by one attractor pass. Startup still fills
in a batch and then runs the attractor pass. Browser model work is serialized;
an unsuccessful search backs off for 250 ms to avoid repeatedly scanning an
unchanged band. The retail placement internals remain unreversed.

The 2dfx stream keeps existing-ped interest, glance chance, and effect flags
in separate fields. Automatic population skips disabled map attractors unless
a live script object owns the placement and enables them. Loaded script-created
props contribute their own transformed effects; their ownership, flag and
position are rechecked after the pedestrian model loads.
Ambient attractors also reject `MALE01`, the native failed-selection fallback,
without reserving a queue slot.
The spawn band checks the effect's position, not the eventual queue slot.
The raw effect position is also checked for overlap with the player, on-foot
pedestrians, or tracked occupied vehicle seats before applying the placement
offset. New occupants wait
until the only occupant is using the effect or the tail reaches its queue slot.
If streaming removes the effect while a model loads, no pedestrian is placed.
Taking a map placement out of the scene also removes its effects from selection
until the placement is restored.
Outdoor attractor spawns use decision maker 2, independently of model stats.
Ambient fill makes up to 12 sweeps, drawing one of the first 32 free effects
per placed entity before checking flags, time and spawn band, even when an
owner has only one free effect or none pass those later checks. An outdoor
sweep stops at its first successful placement, then the next sweep starts from the
first owner again. Population limits still apply before each placement.
Outdoor effects do not require a nearby pedestrian path node: the effect
determines placement, and any available node is only used for later wandering.
For passing pedestrians, shelters are eligible at `CWeather::IsRainy`'s rain
threshold of 0.2. A dry scan does not consume the browser's one interest roll
for that effect. An active shelter user's one-second pause renews while rain
is at or above 0.2. A broken owner expires the current pause on each update,
so people already under cover stay in the rain but leave as soon as it dries.

An ambient candidate must still be legal when streaming finishes, not just when
streaming starts. Civilians, dealers, gangs and ambient cops now recheck the
current population allowance and zone readiness. Gang and cop suppression, gang
war restrictions and no-police zones also apply at publication. Filling the
civilian allowance no longer prevents a cop from filling its separate allowance.
This does not cancel scripted actors, emergency crews or vehicle occupants.

Attractor-generated pedestrians use that same civilian allowance. After their
model loads they recheck the current daytime rule, the actual queue slot's
camera/distance band, and supporting ground. A missing floor no longer produces
a pedestrian at the raw effect height. Seats retain attractor-specific placement
rather than requiring standing-capsule clearance. As in
`CTaskComplexUseAttractor`, the seated idle duration is chosen at task entry:
40% of users get an integer duration from 15,000 through 59,999 ms; the
rest use the native 9,999,999 ms default. Bench `SEAT_IDLE` and step
`STEPSIT_LOOP` both repeat until the idle task ends. A seated glance at another
pedestrian tracks that pedestrian's head until the glance ends or the target
is removed; it does not switch to CJ when the target dies.
`CTaskComplexSitDownThenIdleThenStandUp` skips the sit-down clip for
stay-in-place pedestrians after the initial pause. Seated idle glances use the
closest scanned pedestrian or a point ahead, with a 750 ms blend
(`CTaskSimpleSitIdle`). If the seat breaks while the pedestrian is sitting
down, the sit task clears the idle duration and stands back up.
Bus-stop pedestrians use their cached vehicle scan
to find a stopped bus and enter through the right-front door. Reaching a busy
door ends the timed approach; the passenger waits for that door to clear.
The right-front door is shared with animated player entry and exit and
animated NPC exits; using a different door does not block boarding.
Scripted NPCs that reach a busy door also wait there. The separate scripted
entry deadline can still warp a pedestrian into a free seat.
The right-side alignment slot switches to the high variant only when the
door is more than 4.4 units above the pedestrian's origin. Stock bus and coach
animation groups may omit alignment clips; the browser skips those clips.
If a bus exceeds 0.1 native units per frame horizontally after alignment or
opening the door, the entering NPC releases the door and falls to the right.
The fare task finishes after they get up; it can still credit five fares if
CJ rides that bus, even though no passenger seat was taken.

Wandering pedestrians can also use a named map trigger when its attractor
brain is already loaded. The passer-by registers an event-driven approach,
not an SCM task. A patrol officer only considers triggers suited to the
cop model type and only while CJ has no wanted level. The browser still
uses its own nearby-effect scanner and requires a published map placement.
Population-created users of a loaded trigger start at its use point and
pass the native instant-use argument to the script brain instead of walking
there as a passer-by would. An unloaded script does not prevent population
placement: the pedestrian keeps its default behavior instead of starting a
trigger task.

Equal positive population deficits choose dealer, gang, cop, then civilian,
matching the native branches without changing random-draw order. Police vehicle
dispatch rechecks wanted level, back-off, no-police zones, exterior state and
capacity after path streaming and immediately before vehicle publication.
If stars or city change while the selected model streams, that dispatch
is discarded so the next attempt can choose the correct vehicle and crew.
Pedestrian creation distances now also use the speed of bikes and other
non-car player rides, with physics metres/second converted to native units/frame.

The first supported population pass now uses
`GeneratePedsAtStartOfGame`'s 10 to `50.5 * PCDM` band for both visible and hidden
positions, with up to 100 node candidates and one attractor attempt afterward.
Subsequent passes return to the ordinary visible/hidden bands. The browser
retries this initial fill while streamed collision or zone data is unavailable.
Only pedestrians published by that fill count toward completing it; car exits
and other concurrent spawns do not.
Native street zones also skip civilian creation when the resident roster has
no eligible model. `FindNewPedType` rejects `MALE01`; bundled fallback models
are reserved for play without a native population zone.
After asynchronous model loading, civilian spawns recheck the zone type,
city and race mask, and gang spawns recheck the current zone's streaming mask.

Attractor range checks include height, as the reversed routine's
`SquaredMagnitude` does, rather than treating an upstairs effect as if it were
at street level. A queue whose new tail is still approaching is also rechecked
after streaming. Sensor volumes cannot serve as supporting floors.

Camera, sniper and look-aside modes protect nearby pedestrians whose grace timer
has expired. They do not protect off-screen pedestrians beyond the hard removal
distance; visible pedestrians at that distance still fade out.

Wanted reinforcements no longer share the authored 12-car fleet cutoff:
ambient traffic can itself reach 14 drivers before parked/scripted cars are
counted. Dispatch still observes the native wanted-specific pursuit-car budget.
A live-world scenario retains twelve actual civilian cars and raises the wanted
level through keyboard input, verifying that a police crew can still arrive.

Pursuit selection now follows the pinned `FindPoliceCarMissionForWantedLevel`:
blocking at zero/one star; otherwise a handbrake stop on the highest quarter,
half, or three quarters of rolls at two, three, or four-plus stars. The old
selector substituted ramming for that stop. Both initial dispatch and a driver
resuming pursuit use the corrected selection. The existing blocking-steering
adapter resumes when the suspect moves away; distant responders return to road
pursuit instead of remaining parked. Explicit ram missions still use their
existing collision/reverse handling.

### Population types and encounters

For the stealth-death witness event, an NPC already looking at the body does
not start a second response. A decision maker that chooses `DUCK_FOREVER`
starts the native 57.599-second standalone crouch rather than a three-second
gunshot reaction.

| Type | Runtime source and behavior |
|---|---|
| Ordinary civilians | Zone/time/weather roster and pedstats decision maker; not a universal flee-or-fight response. Normal/weak/tough tables distinguish hearing gunfire, taking damage and having a gun aimed at them. |
| Gang members | Zone gang strength and resident gang models; gang decision maker while grouped, acquaintance-dependent reactions and hangout tasks. Visible gangs start talk gestures while standing or walking when streaming is not busy and the player's 3D vehicle speed is at most 0.2 native units per frame. Eligible leaders can pause and use an original `GHANDS` sign, with a left-hand clip when armed. Separate finger models and held-prop gestures are not simulated. After 15–30 seconds and a nearby path node in 3D, the native RANDOM allocator refreshes the leader and follower tasks; the browser restarts its hangout behavior without dissolving the party. |
| Dealers | Dealer population deficit and the native regional streaming slot (demand above 0.03, zone population flags, San Fierro override). Eligible streaming frames request that slot independently of the pedestrian spawn timer. Outside interiors, creation scans loaded dealer models in reverse roster order. The browser keeps old decoded models in its shared LRU cache instead of using native streaming memory pressure. |
| Ambient cops | Zone cop deficit and city cop model; wander a beat before joining pursuit, subject to random-cop and no-police restrictions. |
| Pursuit crews | Wanted-dependent vehicle/loadout/crew; approach, stop, exit and pursue on foot, then reboard when the suspect escapes in a vehicle. |
| Attractor users | Supported, available queue slots and eligible models; queue, shuffle forward and play the effect's seat/steps/other task. |
| Emergency crews | Separate emergency dispatch and tasks, not replacements drawn from ordinary civilian deficits. Pending vehicles recheck the call, district, dispatch gates, and fleet capacity before they enter the world. |

The eight shipped default decision-maker files are loaded by the normal world
catalog. The browser encounter check now uses those loaded tables directly,
without injecting files from `GTA_CONTENT_DIR` or silently skipping the scenario.
It exercises tough civilians fighting back at fists but fleeing gun damage,
weak civilians fleeing, gun-aim reactions, and the Families' friend response.
On foot, the native damage handler's smart-flee response and rejected
kill-on-foot response use quiet tracked flight from the attacker with a
60-unit safe distance. The separate run-from-fight dialogue is unavailable.
Explicit flee-by-any-means decisions from damage or gun aim now start the
on-foot smart-flee-and-shoot task. Damage flight also selects it for a
wanted-by-police NPC facing a cop, not one facing CJ. An arm-aimable weapon
can fire while the pedestrian flees, in a four-second command window
followed by four seconds of recovery. Three-round `FIREBURST` commands
use the weapon's animation markers. Recovery stops queuing new bursts;
an uninterrupted burst can finish, but won't resume after a reload
once recovery has started. Before attempting a vehicle switch, the attacking
branch warns the driver of the cached nearest vehicle only if it is ahead of
the runner and the threat is strictly more than 20 units away in 3D.
The browser delivers this non-damaging `VehicleDamageWeapon` event to ambient
automobile drivers and suppresses duplicate draws while that candidate stays
eligible. For interruptible non-officers, the automobile approach now targets
the position captured at selection, while arm-aimable weapons track the car
itself. The approach runs, slows to a walk within two units, and goes back to
flight if the car is lost or wrecked. The browser also ends the approach at
the car's collision envelope or on timeout rather than getting stuck at a
solid car's center. An ambient pedestrian can then walk around an empty
automobile to its driver door and take the seat within the native ten-second
entry limit. The browser waits out door contention, reserves the left-front
door for the native align, open, climb-in and close clips, and releases it
if entry is interrupted. An in-progress entry is protected from ambient
population removal. The pedestrian transfers only if the stopped car is
still available and has a road route.
Traffic takes over at cruise speed 40 with car avoidance (the native
`StealCar` flee-scene child), preserving the driver identity and vitals. A
criminal becomes wanted by police on transfer; this does not change CJ's
wanted level. A stopped car with an ordinary living traffic driver plays both
the left-side pull-out and the victim's dragged-out clip before the escapee
enters. The victim returns to the street with their health and armour and
evaluates the relationship to the NPC jacker rather than CJ. If the victim
turns to shake a fist, they face that NPC, including after the NPC starts
driving. Coach victims use the native 60-unit safe distance. A victim who
selects steal-back can reclaim a stopped NPC-driven traffic car using the
same door and occupant transfer, with a 10-second entry window after the
gesture or pause. Player-owned seats still support only the approach. Fast entries, protected
vehicles, other seat owners, and stationary gun control are not covered.
If a car pulls away above 0.1 native horizontal speed (5 m/s) by the
end of alignment or door opening, the NPC releases the left-front door,
leaves it open, and plays `KO_SPIN_L` with two seconds on the ground.
The parent selects plough-through only after the initial
`StealCar` task finishes. The pinned `TaskSimpleCarDrive::ProcessPed` still
delegates to retail code, so there is no verified timed switch while driving.
When the damage handler weighs retaliation against flight, it checks both
peds' active weapon fire modes. A delayed gun hit is not proof that the
attacker is still armed; the damage weapon still governs the physical hit.
Damage decisions can also start a stationary crouch: `TASK_SIMPLE_DUCK`
keeps an existing duck task or samples 2–5 seconds, while
`TASK_SIMPLE_DUCK_FOREVER` uses the native 57,599 ms timeout. The browser
holds the wander route during the crouch.
When CJ aims at a pedestrian, `Indoors.ped` can choose five seconds of
hands up or a 38,527 ms standalone crouch; `Fireman.ped` can also select
hands up. The hands-up task stops movement without replacing the indoor
route, and continued aim does not restart it.
A plain flee response to CJ's gun starts quietly and tracks a three-second
look at him unless the pedestrian is already looking at something. It
sprints toward successive `FleePoint` targets instead of choosing path
nodes, and checks for a one-unit change in CJ's 3D position each second.
The reversed sphere test compares the pedestrian with the newly sampled
hop target, not with CJ. The default 60-unit radius therefore admits
another short hop even after the pedestrian has run 60 units from him.
On timeout the pedestrian looks around, then rests for two seconds.
An accepted threat retarget from direct or tracked sprint flight queues
`SeenPanickedPed` for the next AI frame. Another on-foot ped strictly within
10 units in 3D can register the event or glance at the runner according to
its decision table, provided the runner is still answering a recognized
source-bearing event. Low-aircraft `Danger` counts while the aircraft exists,
including an aircraft with no pilot. Witnesses do not flee from the runner or inherit the
runner's threat: the native primary response needs a lower-priority,
source-bearing current event on the witness. When that condition holds, the selected
task is a 57.599-second duck, a screaming direct flee, or a quiet smart flee. Both
flee tasks target the earlier event's entity at a safe distance of 45. Idle
witnesses do not start a flee task. A configured quiet-sound investigation can
supply that earlier event: it faces the live source, then goes to the sound's
original position for the road-crossing look and scratch-head animations.
The stock decision files do not select this response. Investigation speech,
full seek routing, unmaterialized seated sound sources, and seated/group panic
delivery are still outside this implementation.

An active rival-gang fight keeps its `AcquaintancePedHate` response (priority
26) over a low-aircraft `Danger` event (priority 20). A higher-priority threat
such as a potential vehicle strike can still interrupt it.

A decision maker that selects standalone cower plays `HANDSCOWER` once
without starting the complex reaction's subsequent sprint.

CJ's blocked jump emits one quiet sound at level 45; finishing a climb or
vault emits one at level 50. A normal jump and an aborted climb emit neither.
These reach NPC hearing and the script's sound query alongside footsteps.
An ordinary automobile door moved by CJ's entry or exit task also emits a
sound on each actual opening or closing transition (levels 60 and 120).
Animated doors for identified riders, bus boarding, patrol and emergency
crews, and officers making an arrest use the acting NPC as their source.
Direct door adjustments and source-less animation finish callbacks are not
attributed to a ped.

Heard gunfire uses a different duration: the shipped `Indoors.ped` table
selects a 38,527 ms standalone crouch. The short gunfire choice requires
an existing secondary duck task in the original; the browser has no NPC
secondary duck slot and no longer starts a fresh 3-second crouch for it.
For the heard-gunfire turn decision, the observer stands and updates its
heading toward the shooter at half the normal turn rate until facing them,
instead of turning toward the original muzzle position for a fixed time.
The separate editable gunshot look response tracks the shooter's head for
two seconds without replacing the primary task. The browser samples the
loaded row's relative weights for this separate response; the native
decision maker's task-to-seek selection is not reversed at the pin.
CJ's gunshot event can replace an active reaction to an NPC gunshot.
Repeat shots from the same source category and NPC shots during a response
to CJ do not replace that primary response.

Wanted force limits already matched upstream and were retained:

| Stars | Pursuit cops | Pursuit cars | Required helicopters |
|---|---|---|---|
| 1 | 1 | 1 | 0 |
| 2 | 3 | 2 | 0 |
| 3 | 4 | 2 | 1 |
| 4 | 6 | 2 | 2 |
| 5 | 8 | 3 | 2 |
| 6 | 10 | 3 | 2 |

These are pursuit budgets, not a cap on every cop visible in the world. Native
vehicle crews can contain four officers in an Enforcer/FBI Rancher, one in a
Rhino, or one/two in city cars and Barracks (always two above one star).
Foot cops now keep their pursuit slots instead of being re-ranked every frame.
`CWanted::ComputePursuitCopToDisplace` gives a full roster's farthest slot to a
strictly closer eligible cop, using 3D distance and protecting incumbents within
one unit. The moving-vehicle admission test still applies to new pursuers only.
If the cap drops with all incumbents inside one unit, the browser keeps the
earliest admissions rather than reproducing a removal loop with no candidate.
Existing city patrols are not replaced wholesale when the wanted level rises.
Special response models are requested independently of dispatch. The Enforcer
and FBI Rancher require their own vehicle and officer assets; the army requires
both Rhino and Barracks plus the army officer. While those assets are loading,
the selector can dispatch a normal city unit without consuming the special
vehicle roll. The browser retains special models while required or in use
and releases them without waiting for native memory pressure. City motorcycle
patrols follow the native streaming cycle; see [Native police](NATIVE_POLICE.md)
for the mounted behavior and remaining differences.
The script's maximum wanted level also applies: requesting five or six stars
under a four-star story ceiling still produces four-star dispatch.
`CWanted::CheatWantedLevel` raises that ceiling before applying a higher level;
the browser's wanted cheats retain this behavior.

Separate live-world automated encounters now check three-through-six-star
ground models, seated crew counts and one/two-helicopter budgets. Those fixtures
explicitly lift the story ceiling and assert the resulting wanted level, rather
than accidentally testing four stars when requesting five or six. They allow
older city patrols to coexist with newly dispatched FBI/army units. These checks
do not establish every random model/loadout branch or the helicopters' full
native mission behavior.

### Scope and remaining differences

`CPopulation::ManagePed` measures pedestrian removal on the horizontal
plane. Elevation alone no longer deletes street pedestrians, and the
30-unit gang allowance follows the effective native ped type.
Retirement visibility tests the one-unit stock pedestrian collision sphere
centered at the ped origin, not the larger feet-centered spawn safety sphere.
Timed fading waits for the dead state, even if the death age has already
passed 30 seconds normally or eight seconds during a gang war.

Drivers, passengers, and emergency crews stepping out of an existing vehicle
use the resolved exit position even when no pedestrian path node is loaded.
The node is optional for the handoff and is picked up for wandering when
paths become available; its absence no longer removes the exiting occupant.

Wandering pedestrians observe a pedestrian signal whenever the path link has
the light flag, even if the separate road-crossing flag is clear.
Both path areas must be loaded, and rerouting around a blocked node does not
start a crossing task. If both routes are blocked, the walker scratches its
head when its go-to task ends instead of selecting another crossing.
When its next link returns to the previous node, it pauses for half a
second, looks across the road, and scratches its head before taking that
same return link. A pedestrian signal does not gate this turnback sequence.
The block check uses the nearest entries from the cached 3D pedestrian and
vehicle scans, including CJ, then checks their horizontal clearance at the node.
The crossing task holds the current link and stops walking
immediately while turning, looking, or waiting instead of carrying momentum
into the crosswalk.
Patrol cops keep their crossing task at a wanted level unless a pursuit or
another assignment actually interrupts the patrol.

Door transitions now use the linked IPL entry's pedestrian count for a one-shot
interior fill. `CPopulation::PopulateInterior` targets
`count * 19 / 20` people in one batch of up to 12 sweeps, sampling each owner
once per sweep inside a 150-unit sphere, including other floors in the loaded
interior. Like `AddPedAtAttractor`, the browser keeps a default wander task
under the effect task. After finishing, visitors walk on the same floor
instead of standing still. Reaching the target stops only that sweep; later sweeps can exceed
it. A nonzero remainder, including an overfill, allows up to 25 fallback
attempts. Fallback selection requires a current population zone, including
for the station's 70% officer override. Otherwise it requires a positive
civilian deficit; gangs, ordinary cops, and dealers are excluded. The dealer
deficit still consumes a random draw when below two before it is discarded.
The on-foot occupation flag is required for attractor-selected civilians, not
for ordinary fallback spawns or a police-station officer selected directly.
Browser
pedestrians are area-scoped and removed on the next doorway transition. The
Ganton gym uses this flow, while interiors authored with zero ambient people
still rely on scripts for their occupants.
Door transitions also remove ambient police already on foot, even if they
still reference their cruiser. Cops still seated are not part of that sweep.

The pinned reversal delegates interior path sampling to the executable. The
browser substitutes nearby collision-checked floor positions and short grounded
walking legs for the original interior path nodes. A fallback jogger keeps its model but uses the normal `man`
walkcycle. On supported effects, named attractors filter by the original
model rules, including the station's 70% officer roll. A successful officer
selection sets decision maker 1 for the remainder of that batch, as in the
pinned routine. Scripted attractor spawning and exact interior node selection
remain separate gaps.
Ambient discovery uses a short 3D range for both ordinary and named effects,
separate from the population fill's 150-unit owner search.
At buses and ATMs, approaching pedestrians aim for the same next slot until
one arrives. Only pedestrians already in line get the staggered shuffle
delays when someone ahead leaves.
The native 10-second `WaitAtAttractor` standstill does not expire the queue
reservation. `UseEffect::CreateNextSubTask` retrieves the same registered task
and `TaskManager::AddSubTasks` starts another standstill unless the attractor
has assigned a different task.

Hands-on play rode the opening BMX to the street, observed civilians and traffic,
and raised the wanted level through normal cheat-key input. At two stars, police
arrived, left their car, fired and killed CJ. Four- and six-star escalation was
activated after the hospital restart; this did not establish the full unit/model
mix or helicopter count at those levels. The desktop locked before the playtest
cheats could be cleared and its window closed. Repeatable browser encounters
cover street punches, gun reactions, gang hangouts, porch seating, bus-stop
queues, pursuit crews exiting/reboarding, police back-off and ambulance revival.
An ambulance's passenger medic exits only at the first accident stop, as in
`CTaskComplexMedicTreatInjuredPed`. Medics choose the nearest casualty from
their seat or standing position, not from the vehicle center or door.
After returning to the wheel, the driver waits for the partner to be aboard
before restarting patrol. A missing partner does not count as a passenger.
New approaches use a 0.125-unit arrival radius. At the five-unit handoff,
the medic walks toward the refreshed thigh midpoint with a 0.5-unit radius,
or resumes the running approach with that radius if a vehicle blocks the
first casualty and another is available. Running approaches slow inside
two planar units. The browser reissues the route order at a handoff rather
than modeling the native child task's unchanged-target check.
If a medic disappears or their unit is
removed, their unfinished casualty becomes available to other medics. Reusing
one of the 16 registry slots cannot redirect a pending CPR animation to the
replacement casualty.
At treatment start the medic looks at the casualty's head for five seconds.
As CPR begins, the medic aligns to the current midpoint between the
casualty's head and pelvis (`CTaskComplexTreatAccident`).
This is not an exhaustive manual playthrough of every NPC type.

`AddToPopulation` is still an executable call upstream. The browser retains its
own node scheduling, vehicle spawn scoring and route adapter. Ordinary
pedestrian creation pauses during cutscene processing, including when a
model is still loading, without suspending management of existing peds.
Management uses the same world focus for culling and renewing the four-second
pedestrian or ten-second cop grace period, and does not renew it past the hard
removal boundary.
Tracked peds contribute to type deficits until removal, including mission peds
and corpses. The civilian deficit counts civilians, criminals and prostitutes,
not every non-police pedestrian. Ambient car drivers, motorcycle riders,
police and gang crews, scripted occupants and recruited passengers contribute
while represented by their vehicles. Animated car exits and asynchronous
traffic and police model loads keep a census entry until the on-foot actor is
published. Separate scripted and recruit exit paths do not all use that bridge.
Ambient traffic and unscripted emergency generation pause during a running
cutscene, and in-flight patrol cars honor the ambient traffic publication gate.
`CCarCtrl::GenerateOneRandomCar` is also unreversed, so removing the browser's
12-car cutoff is not a reconstruction of every original vehicle-pool constraint.
The pursuit selector follows the reversal rather than the older browser
ram/block claim, for which the previous change recorded no executable capture.
The close blocking/stop steering still uses the existing re3-derived adapter
because SA's steering routine is unreversed. Helicopter generation and SWAT
rappelling also remain authored: `CHeli::GenerateHeli`, `UpdateHelis` and
`SendDownSwat` are executable calls in this revision.
These changes close concrete inconsistencies; they do not establish complete
NPC parity.

## Verification

Targeted browser scenarios cover off-camera population blocking, canceling a car spawn after an asynchronous load, low-detail car rendering beyond the physics radius, nonfatal bullet reactions, one-star nightstick combos, two-star shooting, cover, surrender, car crews exiting and returning, traffic, weapons, and a live Grove pursuit. The live capture is `artifacts/combat-pursuit-playtest.png`. The normal shipped pedestrian decision tables are exercised directly; this does not establish exact equivalence for every event/task combination or burst interval.

## Cars striking pedestrians

Before this change, a car touching an upright pedestrian only knocked it down for a fixed time. Pedestrians took no damage from cars, and because their bodies are kinematic, the physics solver treated each one as an immovable wall that stopped the car.

Car and pedestrian colliders now share no solver contact (`simulation/solverGroups.ts`). The impact follows two reversed routines, ported in `combat/nativeCarPedHit.ts`:

- **`CPhysical::ApplyCollision`, ped branch.** The struck ped has `bDisableTurnForce`, so the vehicle's mass and turn mass count ten times. The common normal speed, mean elasticity of 0.05 and the two intensities follow the source. The ped's force never points down, and it is halved when the car is nearly still. The car's force is divided by ten again, so a car barely slows.
- **`CTaskSimpleKillPedWithCar::ProcessPed`.** Sides beyond 99 percent of the car's half-width are left or right hits, and run-overs when the ped is within 85 percent of the leading half-length. A ped above the car's origin is thrown onto the bonnet with the source's speed formula. Anything else is dragged under the front. The ped takes 1000 damage as `WEAPON_RAMMEDBYCAR` or `WEAPON_RUNOVERBYCAR` on the arm or seat, with the ported death animation choice. The car is pushed back by 100 scaled by `min(1, mass / 1400)`, and run-overs play `AE_PED_CRUNCH`.

- The [mobile impact recheck](gameplay-audit/vehicle-impacts.md) covers `CPed::KillPedWithCar`. Player and NPC contacts use the normal and point of the strongest closing contact. Light contact only pushes. The ordinary damage branch checks the pedestrian's defence, armour and collision protection.

Known differences

- The browser estimates the hit side from the vehicle's approach because `CPedGeometryAnalyser::ComputePedHitSide` is a stub in the PC source.
- The reversed task maps the ped into the car's frame with `TransformPoint`, which would give world coordinates. The inverse rotation is used, since the bounding-box tests need model space.
- Pedestrians are kinematic, so thrown and bonnet speeds only slide the body along the ground. Bonnet damage and the full hit task for a player on foot remain incomplete.

Verification: ten unit tests cover the impact maths, the kill gate crossing, the clamp and each branch of the kill task. A browser test stands a civilian in front of the Grove Street car at 12 m/s: the pedestrian dies, and the car keeps more than 60 percent of its speed.

## Melee input, combo swings and hit reactions

- **Left click attacks.** SA's left button fires or swings. The browser also uses a left drag to turn the camera when the pointer is not locked, and a left press only attacked while aiming, so fists and melee weapons could not be used from the mouse at all. A short, nearly still left click (under 6 px and 350 ms) now attacks; under pointer lock the held left button fires.
- **Combo swings.** Each swing plays its stage's clip from the native melee group tables (`aMelee_1Animations` and the rest in `Animation/AnimAssocAnimations.h`): FightA_1 to FightA_3 for fists, Bat_1 to Bat_3 for bats and clubs, and likewise for knives, swords, chainsaws, dildos and flowers. Before this, every swing replayed the first clip.
- **Chaining.** An attack press buffers into the next link at the chain frame. The combo's attack flags set the last link, and the gym styles also apply the player's script-supplied move mask. The terminal attack finishes its clip before a buffered press starts a new combo. The mask and link decisions come from `ChooseAttackPlayer` in the iOS executable (`0x1003aa554–0x1003aa770`).
- **Scripted interruption.** `CLEAR_CHAR_TASKS_IMMEDIATELY` and `CPed::Teleport` flush CJ's tasks, including his swing, its contact frame, and any queued combo command. The fight task's immediate abort clears its animation (`0x1003a91ac–0x1003a92f4`). `CTaskSimpleThrowProjectile::MakeAbortable` ends the throw animation and cancels a release that has yet to occur. A projectile already released belongs to the world. The cutscene pad flag blocks gameplay input while `MakePlayerSafe` holds the player (`0x100256c00`). Script reads of raw buttons still work.
- **Hits during a throw.** A standing physical hit fades the active throw association over 125 ms (`CTaskSimpleBeHit::StartAnim` and `CAnimManager::BlendAnimation`). `UpdateBlend` removes the association before its time can advance again and calls its finish callback. A fading windup can hand over to the throw clip. A fading throw only spends the round if it reaches the release frame in time, and the projectile starts from CJ's blended right-hand pose.
- **Turning during a swing.** With no explicit target, `ChooseAttackPlayer` scans the nearby ped list for a living ped within two units who needs the smallest turn from CJ's current body heading. It writes the desired heading to `m_fAimingRotation` (`0x1003aa574–0x1003aa684`). CJ turns at his normal rate, holds that heading through the swing, and chooses again when a buffered link starts.
- **Stealth takedowns.** `TestForStealthKill` rejects seated or crouching targets and checks that the head is at or above the root. The browser's crosshair selection requires a clear path to the target. `CTaskSimpleStealthKill::ProcessPed` reads the target's live position and brings CJ to one unit with local animation motion. An immediate task clear ends CJ's side of the sequence. The victim's first clip finishes before `ManageAnim` requests damage. A melee-proof victim plays the final clip and recovers without taking damage.
- **Gun-butt strikes.** `RequirePistolWhip` checks the locked pedestrian or the nearby scanner within one unit and the frontal 60 degrees, using the pedestrian's animated head height. Both standing and ducking `PISTOL_WHIP` rows strike on frame 7. The iOS gun task calls `FightStrike` with that combo (`0x1003ada20–0x1003ada5c`), so contact is tested against the pedestrians in reach at that frame. With a live lock, CJ turns at his usual rate toward the target's current position (`0x1003ada6c–0x1003adab4`). The transition aborts aiming IK and waits for a reload already playing (`0x1003ad8a4–0x1003ad8e4`). The strike never fires the muzzle flash. Holding the trigger through recovery proceeds to gunfire. A fresh press after recovery can start another strike without spending a round.
- **Gym moves.** `GIVE_MELEE_ATTACK_TO_CHAR` resets the previous style's mask when the style changes. Command 1 clears the extra moves, 2 through 5 grant the second strike, third strike, ground move and running move respectively, and 6 grants all four. The command handler and its jump table are at `0x1001fcb18–0x1001fcb50` and `0x1001fd054–0x1001fd0b4` in the iOS executable. Earlier browser saves stored the latest command, which now converts to its effective mask on load.
- **NPC openers.** `ChooseAttackAI` (iOS `0x1003aa818–0x1003aa944`) samples once at the start of a fight. It chooses the third move above 0.8 when available, then checks for a ground target when the third move was unavailable or the roll was lower. Otherwise it chooses the second move above 0.5 when available, or the first. It applies the script move mask to the three gym styles. Against wanted CJ with more than 20 HP, a third move that carries `FALL_3` in the effective mask falls back to the first or second opener. Follow-up moves advance at the chain frame (`0x1003a9b00–0x1003a9cac`). In the browser, changing targets restarts the swing and the last move holds through its clip.
- **Contact.** Player and NPC attacks on foot test the move's `START_LEVELS` offset and radius against the victim's animated collision spheres. `AMOVING` adds the attacker's displacement for the step. Extended hit levels get a second ped probe 1.5 strike radii farther forward (iOS `0x1003a9950–0x1003a99dc`, `0x1003aac64–0x1003aadc8`). A player swing can reach multiple overlapping peds. `FightHitPed` reads damage from the chosen move and skips damage to CJ during his get-up task (`0x1003ab310–0x1003ab458`). Street brawlers and nightstick officers use the one-unit separation from `CTaskComplexKillPedOnFootMelee::CreateSubTask` when closing on a target.
- **Ground targeting.** For a named ped, `FindTargetOnGround` checks head height relative to the attacker, narrows the forward distance for a ducking target, and checks distance along the target's right and forward axes. A fall animation still playing delays the NPC's choice of ground attack (iOS `0x1003ac0dc–0x1003ac2b8`). The player's nearby search checks the frontal 60 degrees for candidates with a low head and includes corpses (`0x1003ac2d8–0x1003ac4ac`).
- **Running and ground attacks.** Free running and sprinting use `AMOVING`. Walking and the aimed shuffle use the standing combo. `CTaskSimplePlayerOnFoot::ProcessPed` updates movement before processing the weapon. Releasing the movement input or switching to walking on the attack frame makes CJ use a standing move. A downed ped in reach takes `AGROUND`. When the current weapon or style lacks the selected special move, `ChooseAttackPlayer` uses the standard fist combo's corresponding animation and timing (`0x1003aa6a4–0x1003aa798`). The held weapon stays equipped.
- **Movement through a swing.** `aWeaponDescs4/5` enable forward velocity extraction for the three standing attacks and for kung fu's moving attack. `CTaskSimpleFight` starts the swing's blend at 8 per second (iOS `0x1003aa038–0x1003aa078`). The browser blends the authored step with walking or shuffling, then sweeps the fighter's capsule. Hit probes use the resulting position on the contact frame, including when a wall stops the step.
- **Bumping pedestrians.** A movement sweep contact or touching capsules raises the bump response. Nearby pedestrians keep their heading until contact, so a boxing step preserves the side of the punch when the strike lands before the bodies meet.
- **Hit reactions.** Player and NPC combo hits go through `CEventDamage::ComputeDamageAnim` with the attacker's combo and current move. Frontal hits play the combo group's reaction. Each move's `FALL_*` flag controls whether that reaction floors the victim. `NOFALL_1..3` lets a frontal hit use its combo reaction when low health would ordinarily cause a fall. These flag tests come from the iOS damage animation routine (`0x10028bdc8–0x10028bf28`). `FightHitPed` measures attack direction from the attacker's position at contact (iOS `0x1003ab4cc–0x1003ab50c`). Side and rear hits use directional reactions, and an NPC's flinch lasts through its hit animation.

Player strikes against cars use overlapping browser collision shapes. NPC attacks on vehicles and direct melee collision on seated riders still use separate browser approximations.

A physical hit reaction, knockdown or death owns CJ's pose over the gun animations. In the original, `CTaskSimpleBeHit::StartAnim` blends in the punch reaction and `CAnimManager::BlendAnimation` fades the reload association in the same animation category. `CWeapon::Update` can complete a timed reload without an active reload association.

`CTaskSimpleBeHit::ProcessPed` (PC `0x620A20`) updates the aiming rotation each frame during a frontal physical hit from an NPC. CJ and pedestrians on foot turn toward the attacker's current position at their own heading change rate. The reaction keeps its original contact direction when the attacker moves. A full hit interrupts an armed pedestrian's burst, and the gun can fire again after recovery. Reload timers keep running through the hit.

`FrameUpdateCallBackSkinnedWithVelocityExtraction` (PC `0x4D1680`) extracts the weighted forward motion of `HIT_FRONT`, `HIT_WALK` and the combo hit clips. The browser feeds that shift into the character sweeps for CJ and pedestrians, so a boxer can drive a victim backward until their capsule reaches a wall. Lateral motion stays in the pose for these clips.

Browser tests chain both standard fists and boxing against a civilian, follow the boxing knockdown with a ground kick, and move the trainer during a frontal hit to check that CJ follows the trainer's new position. The side and rear hits exercise their directional reactions.

## Bullets on props and tyres

`CWeapon::DoBulletImpact` (0x73B550) is reversed even though `FireInstantHit`, the hitscan itself, is not. Two of its branches are now ported.

- **Exposed motorcycle riders.** Third-person crosshair aim checks the rider's skinned hit spheres before the first world hit, then points the gun from its actual muzzle toward that contact. The muzzle ray still checks nearer cover, vehicle parts, and shot spread. Without rider collision in the crosshair pass, the muzzle aimed at the background and could miss an officer visibly under the crosshair.
- **Props.** Props below the breakable damage effects are pushed, not damaged. A static prop with no uproot limit unfreezes, and a moving prop takes `ApplyForce(normal x -2)` at the hit point, a fifth of that for shotgun pellets. Breakables take `ObjectDamage` by their OBJECT.DAT gun-break mode: 50, 151, or 151 times the smash multiplier. Props of 99998 kg or more, and those with a damage multiplier of 99.9 or more, ignore bullets. So a pistol round knocks a cardboard box off the kerb, one shot breaks a road barrier, and a lamppost needs twenty.
- **Tyres.** `FireInstantHit` sets `CWorld::bIncludeCarTyres`, so shots also test the wheel spheres `CAutomobile::SetUpWheelColModel` builds: half the IDE wheel size at each wheel frame. A hit runs `CAutomobile::BurstTyre`: the Rhino is immune, a tyre bursts once, `AE_TYRE_BURST` plays, and the car takes a random sideways nudge and yaw of up to 0.03 of its mass and turn mass. The existing wheel port then applies the burst: random suspension drops from `DoBurstAndSoftGroundRatios`, the lateral noise of `fBurstTyreMod` 0.13, and the automobile damage manager's wheel damage effect of 0.5 on grip, which had been passed as 1.
- **Seated damage events.** Scripts can read direct hits on their riders and borrowed traffic, police, emergency and gang seats as `Damage` (65). Scripted riders and street recruits who survive a hit during an active drive-by still take damage but skip event delivery, matching `CWeapon::GenerateDamageEvent`. Traffic drivers also record accepted weapon or collision warnings as `VehicleDamage` (49). A hit from the player on foot or an identified NPC can reach other script-tracked riders when the victim is a scripted rider, an ambient traffic driver, a seated street recruit, or a member of a police, emergency or gang crew. Identified NPC hits on the seated player can also propagate. Witnesses must pass damage eligibility and select a seated response; NPC hits check whether the shooter and witness share a script group. Like `CEventEditableResponse::InformVehicleOccupants` and `CEventHandler::ComputeDamageResponse`, this does not copy health or armour loss. When an idle scripted automobile occupant selects `FleeEntity` or `SmartFleeEntity`, `CTaskComplexSmartFleePoint` starts by leaving the car, then the ped runs from the tracked attacker with a 60-unit safe distance. The port uses its existing seat exit and tracked flee for that branch; other personality responses, borrowed witnesses, group notification, and non-automobile exits are not covered by it.
- **Mounted attackers.** The tracked point for an ambient gang shooter, police motorcyclist, or recruited drive-by shooter starts at the individual seat rather than the vehicle center. These shooters retain their identity across a living dismount: tracking follows the gang passenger's exit animation when present, uses the exit point during asynchronous actor creation, and then follows the same pedestrian on foot until they die or leave the population. Chrome exercised both motorcycle dismount variants, the street recruit's transition from passenger to follower, and both sides of a gang-car jack.
- **Motorcycle witnesses.** Accepted player and identified NPC hits on an ambient motorcycle driver can reach a script-tracked pillion through the same non-wounding event as a car passenger. The driver is excluded from the witness copy. A surviving hit during the police bike's active drive-by still wounds the driver but does not relay. A pillion on a stopped bike who selects foot flee tries the left side first, as requested by `CTaskComplexLeaveAnyCar`, and runs from the tracked attacker after reaching clear ground. This uses the browser's existing clearance-checked bike exit placement, not a dedicated exit animation. Moving bike exits and other non-automobile departure reactions remain open.
- **Ambient gang passenger witnesses.** A living drive-by passenger rolls the seated `GangMbr.ped` damage decision against the attacker's relationship when someone else in the car is wounded. If the selected response is foot flee, the passenger stops firing, leaves through the existing crew exit, retains health, and then runs from the attacker. The staged Chrome case selects this response explicitly; it does not establish its frequency under retail decision tables.
- **Scripted rider vests.** `CEventDamage::AffectsPed` rejects instant-hit torso and buttock contacts for a ped wearing a vest, including copied vehicle witness events with the original hit piece. Scripted riders retain the vest flag across the seat-to-street transfer. A limb contact remains eligible, and the copied event still does not spend armour.

- **Seated flight and pursuit by car.** `CTaskComplexFleeAnyMeans::CreateFirstSubTask` selects `MISSION_CRUISE`, `PLOUGH_THROUGH`, and cruise speed 40 for a seated ped. `ComputePersonalityResponseToDamage` instead maps both explicit `CarDriveMissionKillPed` and `CarDriveMissionFleeScene` selections to `MISSION_KILLPED_FARAWAY`, targeting the attacker ped. The PC far and close missions both switch at `distance >= FindSwitchDistanceFar`, so they can alternate outside the boundary. The port preserves that comparison and tracks the ped across scripted seat changes. `SteerAICarWithPhysics_OnlyMission` delegates to retail; the port approximates its steering with the existing road and direct-target controllers. A passenger can set up the shared car mission. The port limits this to idle scripted automobile occupants with an available scripted driver: it does not take over CJ's controls or an active script driving task. The vehicle restores its previous settings when the response ends unless another mission has already taken over.

- **Ambient driver damage responses.** A traffic driver can receive an eligible passenger's copied damage event without a script borrowing the driver first. Nearby drivers who survive a direct hit from an identified attacker use the same seated decision, with the real attacker's relationship rather than always using the player column. A `FleeEntity` or `SmartFleeEntity` decision releases the driver through the normal traffic exit and starts a 60-unit tracked flee on foot. A nearby car can also hand over steering to the seated pursuit or `FleeAnyMeans` cruise response, then rejoin ordinary traffic when the response ends. An unarmed driver's unsuitable `KillPedOnFoot` selection against a gunman can fall back to the native avoid-cars cruise. Actual on-foot retaliation, offscreen driving responses, and the legacy fallback for unidentified attacks are not aligned by this change. These reactions do not replace an existing emergency, chase, parking or script driving task. Borrowed driver handles survive the handoff without copying the passenger's health or armour loss.

- **Vehicle push.** A round into a vehicle's body applies `ApplyForce(normal x k x min(1, mass / 1000))` at the hit point, with k of -20 for the Desert Eagle and minigun, -4 for the shotgun and SPAS-12, and -10 otherwise.

Known differences: `Fx_c::AddTyreBurst` is a retail stub, so no burst effect plays. `CVehicle::InflictDamage` is a stub too, so non-wheel hits keep the existing vehicle damage. Every instant-hit shooter tests tyres and pushes the car it hits: the player (on foot and in drive-bys), armed pedestrians and cops, and gang drive-bys, which skip their own car's wheels (`src/weapons/bulletVehicle.ts`).

Verification: unit tests cover each branch of the object rule. Browser tests knock the Grove Street cardboard box loose with a pistol, burst the Greenwood's front-left tyre with one round, and drive the car afterwards.

## Explosions

Explosions used authored radii and damage (7 to 12 units, 140 to 220 health) with a line-of-sight check. They now follow the reversed `CExplosion::AddExplosion` and `CWorld::TriggerExplosionSectorList` (`combat/nativeExplosion.ts`).

- **Parameters.** Radius and force per type: grenades, rockets and cars 9 or 10 units with force 300, boats and aircraft 25 with 600, objects, mines and tank shells 10 with 150, small blasts 3 with 90. Weak rockets deal a fifth of vehicle damage. Molotovs have no blast force, so they do no blast damage or push; their fire does the harm.
- **Falloff.** Everything whose position lies inside the radius is hit once, when the explosion is added, at strength min(1, 2 (radius - distance) / radius): full strength inside half the radius. Walls do not shield anything.
- **Peds.** 250 damage at full strength. The push is mass / 1400 x falloff x force, capped at a quarter of the ped's mass, less the speed it already has away from the blast, plus a lift of 4 for a standing ped. The player takes the same damage.
- **Vehicles.** 1100 damage at full strength, so a car inside half a grenade's radius is destroyed and can set off its neighbours. The push is only a turn force at the nearest point of the vehicle's bounding box, scaled by min(1, mass / 3000); the exploding vehicle itself takes a fifth.
- **Props.** A static prop unfreezes when the force exceeds its uproot limit; otherwise it takes a token ObjectDamage of the falloff. Moving props are pushed and spun about half their bounding radius above their centre, and take ObjectDamage of 300 x falloff. Causes-explosion props such as petrol pumps set off an object explosion of their own.

Known differences: the pedestrian push slides the kinematic ped rather than launching it, and the player is not pushed. `CVehicle::InflictDamage` is a stub, so vehicles take the damage through the existing damage path. Radius growth, point lights, creeping fires and the bomb timer are not reproduced. Hydrant and glass responses are not wired.

Verification: unit tests cover the parameters, falloff, and the ped, object and vehicle responses. A browser test sets off a grenade beside the Greenwood: the car is wrecked, a civilian three metres away dies, and a black bag by the house is thrown loose and smashed. The weapon, aircraft, FX, combat audio and vehicle life browser tests pass.

## Fire

Flame hazards were authored: a fixed radius that dealt 12 health every half second to anything inside, with a separate seven-second burn list. Fires now follow the reversed `CFire` and `CFireManager` (`combat/nativeFire.ts`).

- **Pool and lifetime.** Up to 60 fires, each at a world position or on a ped, the player, or a vehicle. World fires burn their time times 1 to 1.3; peds burn 7 to 8 seconds, the player 2.333 seconds and vehicles 3 to 4. When the time runs out a fire loses one strength step and gains 7 more seconds, going out at strength 1. Fires beyond 60 units of the camera go out.
- **Farm objects.** The iOS `CFire::ProcessFire` path at `0x10023ca30` rolls once in four updates, then applies `24 × timeStep` damage within three units. `CObject::ObjectFireDamage` at `0x1002d9820` handles grass plants and greenhouses. TRUTH2 requests `TRUTHSFARM.ipl`, and the game streams the original 44 plants. At zero health the plant shows its damaged atomic, which the mission reads to remove its radar marker. Plant damage follows the placement across streamed windows and clears when the farm is unloaded.
- **Spread.** A fire sets the player alight within the square root of 1.2 units, and one frame in 32 it lights vehicles within 2 units. A fire at strength 2 or less absorbs a random weak fire within 3.5 units, gaining a strength step. Effects follow strength: `fire`, `fire_med` and `fire_large`, and move with a burning target.
- **Damage.** Burning peds and the player lose 0.5 health per native frame (`CTaskComplexOnFire::ComputeFireDamage`); burning vehicles take 1.2 per frame. A ped that burns to death keeps its fire, a unit lower, until the fire burns out or the body is removed.
- **Bystanders.** An automobile broadcasts `CEventVehicleOnFire` once per ignition, even without a driver. `AffectsPed` measures 10 units in 3D from the vehicle origin to the pedestrian origin, so a bystander on a higher level can be outside that range even when directly above the car. The on-foot decision uses the neutral column. A supported choice is recorded for scripts at priority 54, above quiet sounds and below damage. Smart flee tracks the reacting ped's former vehicle with a 15-unit safe distance; the drive-flee choice falls back to that same vehicle with a 60-unit safe distance on foot. Neither starts without a former vehicle. Direct flee instead uses the burning vehicle itself and a 15-unit safe distance, following the vehicle if it moves. Traffic drivers, emergency crews, ambient motorcycle riders and scripted car or bike occupants retain the reference on their represented exits. Drivers leaving a burning car still flee the burning car.
- **Patrol occupants.** The neutral in-vehicle `Cop.ped` response is `LeaveCarAndFlee`: living driver and partner exit, then run from their cruiser to the native 15-unit safe distance. They do not restart pursuit or reboard while that escape is active. Dead occupants do not receive the task. Patrol and emergency crew borrowed by scripts keep their group membership for this check: seated nonleaders are excluded even if another occupant receives the warning.
- **Ambulance occupants.** Seated medics use the same leave-and-flee response through `STAT_MEDIC`'s `R_Norm.ped`. Departing crew release any casualty claim attached to the interrupted drive; a medic already treating a casualty on foot is unaffected. Returning medics cannot board while it burns.
- **Fire engine occupants.** `STAT_FIREMAN` uses `Fireman.ped`, which also selects `LeaveCarAndFlee` for the crew's own burning vehicle. A fleeing driver stops the response route and cannon; the passenger can leave independently without taking control from CJ or interrupting a dead driver's coast. Fire engines preload their exit clips. If a door clip is unavailable, the firefighter is placed outside that side of the cab, not inside the burning chassis.
- **Boat ignition.** `CBoat::ProcessControl` broadcasts the warning when its fire FX starts below 250 health, within a 200-unit camera square. A partial repair through 460 health retains the FX and does not broadcast again. Boat and automobile warnings are queued until the next simulation step, read the source's current position and status on delivery, and are discarded if the vehicle was removed.
- **Scripted seats.** Living car and boat occupants use the neutral in-vehicle column of their script or model decision maker. An accepted warning is visible through `GET_CHAR_HIGHEST_PRIORITY_EVENT` on the same SCM handle until the script pass clears it. `LeaveCarAndFlee` preserves that handle across the exit and makes the ped run from that vehicle. Seated group followers and attached actors do not receive this seated warning. If a scripted occupant accepts an ignition warning from its own wrecked or zero-health vehicle, the death branch takes precedence over escape without triggering a second blast. An actual vehicle destruction instead records `VehicleDied` (35) on living scripted occupants, including seated group followers. It takes precedence over a queued ignition and uses the existing scorched wreck response.
- **Ambient drivers.** The automobile ignition event, not a separate health poll, starts evacuation if the neutral in-vehicle decision selects `LeaveCarAndFlee`. A driver still in the seat can leave even if the car has no active driving task. At zero vehicle health or if the car is already wrecked when the warning arrives, a living traffic driver who accepts the warning instead dies: a forced death stays seated, a stopped driver exits dead, and a moving driver starts the existing two-second death task. The warning does not consume armor, scorch the driver, or trigger a blast. An actual blast uses the independent wreck response even if the driver has no driving task.
- **Patrol crews.** At zero vehicle health before a wreck, each eligible officer leaves dead if the cruiser is still enough to step out. A moving driver's death uses the two-second coast task; a moving passenger or an officer forced to die in the car stays seated. A seated group follower still ignores this warning.
- **Emergency crews.** The same zero-health split applies to fire engines and ambulances, including the ambulance's rear-left medic. Terminal exits release any active casualty claim and publish a corpse rather than starting a flee or treatment task. A seated group follower still ignores this warning.
- **Gang crews.** At zero vehicle health, an eligible driver or shooter who can step out exits dead instead of fleeing. A forced driver or a passenger who cannot step out stays seated; a moving driver starts the two-second death task. An affected shooter stops firing immediately.
- **Patrol explosions.** `CVehicle::KillPedsInVehicle` sends `VehicleDied` (priority 72, above ignition's 54). The patrol wreck kills and scorches living occupants still aboard, replaces any pending live exit, and preserves borrowed handles during the death task. Forced occupants and moving passengers stay seated; stopped occupants leave to die, and a moving driver checks again after two seconds. A queued ignition delivered after a patrol, ambulance, fire engine or gang car becomes wrecked can still reach living seats; it records ignition rather than scorching or producing a second blast.
- **Emergency vehicle explosions.** The ambulance's rear-left medic and the fire engine's front passenger use the same wreck death task as the driver. Stopped occupants exit as scorched bodies; forced occupants and moving passengers stay seated, and a moving driver checks again after two seconds. Casualty claims are released without killing medics already on foot. A borrowed driver handle follows the body if the driver exits.
- **Gang vehicle explosions.** The gang car stops driving and shooting when it explodes, drops the living-driver wave blip, and no longer blocks new ambient gang cars. Stopped occupants exit as scorched bodies; a moving shooter stays seated and the driver checks again after two seconds unless forced to stay. A borrowed driver handle follows the body through an exit or stays with the seated driver until the wreck is removed.
- **Traffic explosions.** A driver still aboard keeps the same model and borrowed script handle. A stopped driver exits as a scorched corpse; a moving driver checks again after two seconds, and a forced occupant stays seated. A driver already killed by another event is not scorched or credited again. Drivers already handed to an exit task still use that task's ownership.
- **Gang drive-by crews.** Both living seats use the neutral in-vehicle `GangMbr.ped` response. The driver drops the driving mission and the shooter stops firing when they begin their own exits. Evacuation retains gang membership, health and any borrowed driver handle.
- **Borrowed ambient seats.** A script handle for a patrol officer, emergency driver, traffic driver or gang driver reports accepted ignition as event 79 and an actual wreck of the occupied seat as `VehicleDied` (event 35). The wreck's priority 72 replaces an already-recorded ignition at priority 54. A dead or vacated seat does not produce a new wreck event. The report follows the script handle for that script pass rather than waiting for a new on-foot body.
- **Occupant wreck credit.** The automobile wreck path mirrors `KillPedsInVehicle` for represented traffic drivers, patrol officers, ambulance and fire crews, gang car crews, and street recruits: it registers each occupant still aboard by ped model and type, even a seated corpse and regardless of a borrowed script handle. It does not credit a vacated seat. A live recruit still waiting to exit is scorched and either leaves dead with the same identity or stays seated if the car is moving too fast. Ignition alone does not use wreck accounting. Native co-op and frenzy-specific accounting are not covered by this path.
- **Weapon-damaged traffic.** When the driver's decision is to leave and flee, `CTaskComplexLeaveCarAndFlee` uses the driver's seated position at the event as a fixed point, not the moving car. The driver runs until more than 60 units from both that point and the start of the on-foot task.
- **Sources.** A molotov is an `EXPLOSION_MOLOTOV`: 0 to 3 fires within 4 units, then for 3 seconds it sets peds within a 6-unit box alight, starts a world fire unless one burns within 2 units, and lights cars at the point. Rocket and object explosions add 0 to 3 fires. Flamethrower shots light the peds they reach, set cars within 4 units alight every fourth frame, and start world fires where they touch geometry. Extinguisher shots remove 2 strength per second from fires within their radius.

A responding fire engine reroutes when its target is being extinguished, not
when it has already gone out. It reaches the old drive target, skips spraying,
then looks for another active fire.

Known differences: `CCreepingFire` is not ported because its status table starts at zero, so it never starts a fire; the flamethrower's one-in-three creeping attempt therefore does nothing, as natively. A water shot that reaches a burning ped puts its fire out, standing in for the retail damage response. Fire shadows, coronas and point lights are not reproduced. The removal distance uses the player as the camera.

Verification: unit tests cover start times, the pool limit, burn-out and strength steps, player and vehicle ignition, merging, water and the blast fire count. A browser test sets off a molotov at CJ's feet: world fires start, a civilian four metres away burns, and CJ loses health standing in the fire. The weapon, FX, combat audio, explosion and vehicle life browser tests pass.

## Player damage reactions

CJ had no reaction to damage at all: no flinch when shot or punched, no knockdown from blasts, and no death pose, because health zero only returned the locomotion to idle.

- **Damage events.** NPC gunfire, punches, nightsticks, gang drive-bys and explosions now pass their weapon and source position with the damage, as `CEventDamage` does. Each hit runs the ported `CEventDamage::ComputeDamageAnim` for a player victim, including the player's 2500 ms hit-animation delay for guns.
- **Knockdowns.** A damage choice that falls, or any surviving blast, floors CJ: the fall clip plays, he lies a second, and `getup_front` plays, with input ignored throughout, as in `CTaskComplexFallAndGetUp`. Explosions floor through the blast's lift (`bIsStanding` cleared and 4 up in `TriggerExplosionSectorList`), using the explosion knockout clip for the hit direction.
- **Death.** A killing hit plays the ported `ComputeDeathAnim` clip and holds it until respawn. Deaths without a damage event, such as fire or a wrecked car, hold `ko_shot_front`.

Known differences: the lie-down time is authored at one second, since `CTaskComplexFallAndGetUp`'s timings are not wired. The player is kinematic, so blasts do not throw him through the air. Fire and falls do not pass a damage event.

Verification: a browser test floors CJ with a small blast, returns control after the get-up, and holds a death clip when a grenade kills him. The combat, police, wanted, drive-by, fade, character and progression browser tests pass.

## Cars striking the player

Pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166, with the Vice City
reimplementation (reVC, `src/peds/PedFight.cpp`) for the retail stubs.

- `CPhysical::ProcessCollisionSectorList` (Entity/Physical.cpp) calls
  `KillPedWithCar` for a player only when the player is stuck and the car moves
  faster than 0.05 units per frame. Every other contact is the ped branch of
  `ApplyCollision`, which the browser already ports as `carHitsPed`, plus a
  `CEventVehicleCollision`.
- `CEventHandler::ComputeVehicleCollisionResponse` (0x4BD6A0) answers the event
  for the player:
  - A car at 0.5 units per frame (25 m/s) or more starts
    `CTaskComplexHitPedWithCar`. The intensity loses the player's own forward
    walk into the car times its mass, and is capped at 20.
  - A slower car makes a grounded player look at it. A standing player whose car
    has a driver is annoyed instead, and shakes a fist with no weapon, knuckles,
    a golf club or a knife (`CTaskSimpleShakeFist`, the `fucku` clip).
  - A player in the air takes the hit task with the raw intensity.
- The hit task's `CreateFirstSubTask` and `HitHurtsPed` and `KillPedWithCar`
  (0x5F0360) are retail stubs. The Vice City `KillPedWithCar` gives the player
  a non-lethal branch above an impulse of 10: 30 damage as `WEAPON_RAMMEDBYCAR`,
  a fall away from the car, 0.75 of the car's speed unless the ped hit a wall,
  and `ApplyMoveForce(-60 x min(1, mass / 1400))` on the car. The browser uses
  that outcome for both the stuck case and the hit task.
- Car and player colliders skip each other in the solver, like pedestrians, so
  the car no longer meets a kinematic wall. The impulse stays in the player's
  move speed on top of the walk animation and decays like pedestrian impulses.
  The part of the impulse that only cancels the player's own walk into the car
  is dropped, because the animation sets that speed again every frame.

Known differences:

- `m_bIsStuck` is approximated as a push the character controller could not
  carry out.
- The damage passes through the existing player damage scaling, so CJ loses 12
  health rather than 30.
- The look-at is an IK request and is not drawn.

## Police on foot: weapon choice, nightstick and arrest

Pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166.

- `CTaskComplexPolicePursuit::SetWeapon` (0x68BAD0) runs while the pursuit's
  subtask is the arrest. A street cop starts unarmed, carrying a nightstick and
  a pistol (`CCopPed` constructor). At one star it draws the nightstick unless
  the player's active weapon fires instant hits or projectiles, in which case
  it draws the pistol. Above one star it keeps whatever is already in hand and
  otherwise draws the pistol, so a cop who drew the nightstick keeps it.
- `CTaskComplexArrestPed::ControlSubTask` (0x68D350) still calls the retail
  code upstream, but its decompiled body is kept in the file. On foot the cop
  runs `CTaskComplexKillPedOnFoot`. Once the suspect's fall-and-get-up task is
  in its fall, within 3 units and 2 units vertically, the cop sets a 100 s down
  time and switches to `CTaskSimpleArrestPed`. That task gives a melee-armed cop
  its pistol, plays `ARRESTgun` and puts the suspect in `PEDSTATE_ARRESTED`,
  which `CGameLogic::Update` turns into the busted sequence. The other cops seek
  the suspect to 4 units.
- The nightstick uses weapon.dat's `BBALLBAT` combo. Its melee.dat FLAGS
  (0x64f) set `FALL_3`, so the third swing knocks the victim down.
  `CTaskSimpleFight` is mostly a retail stub, so the browser swings on the
  melee.dat hit frames, chains on the chain frames while the player stays in
  reach, and scales the move damage by the cop's pedstats attack.
- `CPlayerInfo::ArrestPlayer` keeps the wanted level, which sets the busted fee,
  until resurrection clears it.

The previous browser build arrested a suspect who stood still or held H to
surrender for 1.2 s, and cleared the wanted level at once. Neither exists in
the original game, and both are removed.

The [upright-car path](NATIVE_ARREST_TASK.md#upright-car-arrest-in-the-browser)
now runs alongside the on-foot path. The cop's fight idle, blocking and the
gap between combos are still browser choices.

## Guns aimed at pedestrians

Pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166.

- `CTaskSimplePlayerOnFoot` raises `CEventGunAimedAt` on the locked-on ped
  while the player's weapon fires instant hits.
- `CEventGunAimedAt::AffectsPed` needs the ped alive and not already reacting.
  The aimer must be inside the ped's seeing range, 15 units by default, and in
  front of it. The ped must not be in the player's group or riding in a driven
  vehicle. An affected cop reports `CRIME_AIM_GUN`.
- `CEventHandler::ComputeGunAimedAtResponse`:
  - A fleeing ped keeps fleeing.
  - A street ped on foot holding a gun turns on an unfriendly player with
    `CTaskComplexKillPedOnFoot`.
  - Everyone else takes the task its decision maker lists.
- `CTaskComplexReactToGunAimedAt` turns to face the aimer. With pedstats flag
  0x80 the ped cowers, then sprints without screaming and tracks the aimer's
  3D position until more than 60 units from both the aimer and its own
  starting point. Otherwise it says the "gun cool" line,
  raises its hands for 3 to 5 s, and walks off for 10 s. It chooses its
  initial walk direction away from the aimer's position when its hands
  come down, not where the aimer was when the reaction began.
  `CPedStats::LoadPedStats` fills the flags from the shooting-rate column,
  whose values of 35 to 60 never set 0x80. So every ped raises its hands.

Known differences:

- Cops report the crime and use pursuit logic rather than running every
  branch of the aimed-gun event-response task.
- The "gun cool" and "pull gun" lines are not voiced.

## Gunshots heard by pedestrians

- `CEventGunShot::AffectsPed` reaches street peds within 45 units of the
  shooter, player or ped, except the shooter and its group. Mission-created
  peds use their sight range or the active Riot2 override instead.
- A silenced shot only reaches peds facing its muzzle with a clear line of
  sight. The browser tests solid colliders, including kinematic bystanders,
  while ignoring the shooter and listener at the endpoints. Pedestrian
  collision shapes remain a browser approximation.
- Traffic drivers use their seat position for the same range and sight checks.
  Their own vehicle collider is excluded to avoid blocking every ray from the
  seat; this does not model separate cabin and window visibility. Passengers
  of driven vehicles are not added to this response path.
- Hearing a shot does not guarantee flight: the role's decision table and the
  active event determine the response. Traffic drivers use the shooter's
  assigned ped type and their relationship to it, not a blanket neutral
  result for NPC gunfire. A selected kill response to the driver's own type
  is discarded before it could turn into a flee-scene drive.
- A civilian motorcyclist can take the same flee-scene task: cruise at 40
  with traffic avoidance instead of ordinary stop-for-cars behavior.
  Police motorcycles still use their separate mounted pursuit logic.
- If a decision selects the driving flee-scene task for a listener already
  on foot, the listener instead flees 60 units from its own former vehicle,
  not the shooter. Without that vehicle reference there is no flee task to run.

## Burning pedestrians

Pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166, `CTaskComplexOnFire`
(Tasks/TaskTypes/TaskComplexOnFire.cpp), fully reversed.

- A ped set alight runs `CTaskComplexSmartFleeEntity` away from the player with
  a 1000-unit safe distance, whoever lit the fire.
- `ComputeFireDamage` takes `0.5 x timeStep x m_fireDmgMult` health per frame
  through `CPedDamageResponseCalculator` alone. No `CEventDamage` is raised, so
  a burning ped never flinches.
- It says `CTX_GLOBAL_PAIN_ON_FIRE` with a tenth probability each frame.
- At zero health it runs `CTaskComplexDie` with `KO_SHOT_FRONT_0`.
- Spray can and extinguisher hits no longer count as fire damage. They are
  spray hits, so a doused ped does not start the fleeing task.

Known differences:

- The pain line uses the substitute combat vocals, and a two-second gap stands
  in for the speech entity's one-line-at-a-time rule.
- The task ends a quarter second after the fire manager stops burning the ped.

## Pedestrians in the path of a vehicle

Pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166, with the Vice City
reimplementation (reVC, `src/control/CarCtrl.cpp`) for the stubbed scan.

- `CEventHandler::ComputeVehiclePotentialCollisionResponse` (0x4C0C80) is fully
  reversed and needs no decision maker. For a vehicle faster than 0.05 units
  per frame, with the ped within 2 s of travel of its leading edge:
  - Level with or behind the vehicle's middle and outside its width, less a
    margin: an evasive step, or now and then a turn and a shaken fist.
  - Inside its width there: hands up for 3 s (10 or 20 percent), else a dive.
  - Ahead of it: nothing unless the horn sounds or a 5 to 10 percent roll
    passes, then mostly an evasive step and sometimes a dive.
  - Beyond 2 s, a honking player sends 2.5 percent of street peds running
    (not cops), 7.5 percent turn and shake a fist, and 10 percent turn to look.
- `CTaskComplexEvasiveStep` turns to face against the avoid direction and plays
  `EV_step`, which backs about a unit away. `CTaskComplexEvasiveDiveAndGetUp`
  turns to the dive direction, plays `EV_dive` (about 6.8 units forward, a
  front animation), turns a quarter and gets up with `GETUP_FRONT`.
- `CVehiclePotentialCollisionScanner` (0x603720) is a retail stub. The browser
  raises the event every frame with the test of its Vice City ancestor,
  `CCarCtrl::SlowCarDownForPedsSectorList`: inside an 11-unit box, within
  4 units of height, ahead of the leading edge, due to be reached within 4 s,
  and no further aside than half the width plus 0.5.
- `CPedGeometryAnalyser::ComputeMoveDirToAvoidEntity` is a stub too. The avoid
  direction points straight out of the path, on the ped's side.

Known differences:

- The scanner's interval is unknown, so the per-frame rolls may make peds
  react more often than the original.
- The clips' root motion is applied at a constant speed over the clip.
- Cops are left out, so they neither dodge nor register the speeding and
  vehicle damage crimes that `CTaskSimpleEvasiveDive` reports for them. The
  dodge line is not voiced.

## Dragged out of a car and seeking a fallen suspect

- The explicit drag-out task still uses `CTaskComplexCarSlowBeDraggedOut`:
  `CAR_jackedLHS` plays
  through the door, and `CTaskSimpleCarSetPedSlowDraggedOut` sets the player
  out at the clip's end offset, on the ground. The fall-and-get-up that follows
  is the window in which a cop can arrest, as on foot.
- `CTaskComplexArrestPed::ControlSubTask` replaces the attack with
  `CTaskComplexSeekEntity` when the suspect is falling but out of reach. A cop
  now runs in to arrest a fallen suspect instead of shooting him.
- A stopped unit's crew pulling a suspect off a bike still uses a browser
  proximity timer. It is not the upright-car arrest task.
