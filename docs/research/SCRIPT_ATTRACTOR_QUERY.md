# Scripted attractor occupancy

`IS_CHAR_AT_SCRIPTED_ATTRACTOR` (0642) now reads arrived ownership in the existing scripted-attractor
task path. CASINO6 (mission 90) calls it at SCM 2203347 with ped local 39 and attractor local 205,
and at 2205737 with ped array 53 indexed by local 289 and the same attractor variable.

## Native evidence

The pinned executable is identified in [AIRCRAFT_WEAPONS.md](AIRCRAFT_WEAPONS.md#source-observations).
Handler `0x1001eece8` resolves the attractor as script-thing type 6, rejecting an invalid slot, then
calls CPedAttractorManager::GetPedUsingEffect at `0x1003316ec`. The pinned reversed manager
(`PedAttractorManager.h`, PC `0x5EB740`/`0x5EBE50`) matches effect/entity identity and returns
GetHeadOfQueue. That function (`PedAttractor.cpp`, PC `0x5EB590`) returns the first arrived ped,
or null. Registration alone and proximity do not qualify. BroadcastArrival moves a ped into the
arrived list; the scripted subtype has one slot (`PedScriptedAttractor.h`, PC `0x5EEA30`).
RegisterPed at `0x10032dc2c` counts both lists against this limit. The explicit use task
at `0x1003c305c` asks for a subtask through GetTaskForPed (`0x10032d92c`), which returns null
when the pedestrian has no registration.

The approach in `CTaskComplexGoToAttractor::CreateFirstSubTask` (`0x10040b484`) first walks to the
position with a 0.5-unit radius and a 2-unit slowdown distance (`0x10040b554`). It then builds
`CTaskSimpleSlideToCoord` with the same position, the requested heading and a speed of 0.5
(`0x10040b5a4`–`0x10040b5b8`). `CreateNextSubTask` broadcasts arrival after those stages (`0x10040b428`).
The slide writes the animation displacement at `0x10040db00`. In this mode it has a two-second
deadline (`0x10040d9c0`) and otherwise ends when position and heading meet their tolerances.

Ambient pedestrians using a named map trigger now use the same walk and slide
before handing control to the brain. In the walking phase, contact with a
stationary pedestrian near the effect can cancel the approach and release the
reservation, as in `CTaskComplexUseEffect::MakeAbortable`. The explicit SCM
map-trigger command retains its separate approach.

At `0x1001f0844`, character -1 tests whether the returned pointer is non-null. A specific character
compares its resolved pointer with the result at `0x1001f0830`. The iOS invalid-character path at
`0x1001f082c` supplies null, so an invalid character compares equal when a valid attractor is empty.
An invalid attractor always answers false. These details differ from treating every null character
as the -1 wildcard in the reference command wrapper.

## Integration and checks

The direct use-attractor path for the player and NPCs runs approach, position and heading alignment, and the attractor's script
sequence. It keeps the first registered user's task-record identity and the sequence step that
marks arrival. Queries answer only after approach and alignment finish. Ownership ends when the
pedestrian's task finishes, is replaced or is cleared, or the pedestrian dies. Peds created
at an attractor use the corresponding heading/sequence path after their model is ready. No spatial
test is substituted for registration.

Direct and deferred tasks respect the same single slot from the start of the approach. A rejected
direct task replaces the previous primary task and finishes without approaching. A later request
can take the slot once the registered user finishes. Full native registration and arrival events,
queue timing and model readiness remain partially modeled.

Unit checks execute both original CASINO6 operand forms, including negation, approach/heading
steps, first-user identity, task completion/replacement, death, deletion and the iOS null-pointer
cases. The browser exercises a live NPC walking to the attractor, its natural sequence completion,
explicit task clearing and a newly created user, running both original query instructions throughout.
It also issues two requests during the same frame and checks that the second pedestrian can start
an approach once the first has finished. Starting the second pedestrian 0.4 units from the effect
checks that it moves into position before either original query reports arrival.
The player regression starts inside the approach radius and checks both position and heading when
arrival is first reported. The slide supplies a world-space movement request to the player's
existing collision controller, using the same displacement calculation as NPCs.

Both casino branches also record `TASK_USE_ATTRACTOR -1 205@` as part of an outer guard sequence.
The iOS handler at `0x1001f6178` resolves the effect before giving the task to the script dispatcher.
The browser records the fixed slot and runs it when the guard reaches that sequence step. The outer
progress stays at step 2 while the guard walks to the effect, lines up and performs the action.
Browser checks run both original sequence fragments and their arrival queries in the casino interior.

The iOS allocator at `0x10037134c` has 64 slots. `ADD_ATTRACTOR` returns `-1` when the table is full
and gives each occupied slot a versioned reference. `CLEAR_ATTRACTOR` releases the slot explicitly.
The mission allocator adds cleanup type 7 at `0x1001e8714`, and the cleanup case at `0x1001ca910`
releases mission-owned entries. The clear handler at `0x1001e8a9c` and the mission cleanup case
both update the activation flag. `GetTaskForPed` (`0x10032d92c`) reads the manager's pedestrian
task independently. Registration matches the fixed effect address and entity (`0x10032f20c`),
and `IS_CHAR_AT_SCRIPTED_ATTRACTOR` resolves each valid handle to that same slot address
(`0x1001eed24`). A task already using the slot continues through a clear. If the slot is issued
again, a query through the new handle can see its existing occupant. The old handle stays invalid.

`ADD_ATTRACTOR` resolves the action sequence handle to a sequence slot (`0x1001e860c` and
`0x1001e868c`). `CTaskComplexUsePairedAttractor` reads that slot at arrival (`0x1003c52d0`). The
browser resolves the action on the next script update after arrival. Reallocating an effect during its approach
preserves the original approach position and heading and supplies the replacement action. Once
the action starts, it runs to completion independently of a later reallocation.

Tests cover a queued task that starts after a clear, a queued task that starts after reallocation,
a casino guard that stays on its action across reallocation, and a guard whose three-second
replacement action is assigned while it is still approaching the original position. The player
check also reallocates the effect during approach and verifies the replacement action stays active
past the original deadline. A unit fixture reuses the separate sequence slot before arrival.

`ADD_PEDTYPE_AS_ATTRACTOR_USER` at `0x1001ee900` fills one of four entries. The scanner at `0x100354cac`
and the closest-free task at `0x1003c6fd0` consult the list. The explicit task at `0x1001f6178`
uses the effect named by its operand. The scanner checks every 1.5 seconds and limits scripted effects
to 15 units. Its approach requires a clear walk from the queue side (`0x100332048`). The scanner then
offers the event to the closest eligible pedestrian (`0x1003555e8`), whose decision maker can choose
`TASK_COMPLEX_USE_EFFECT`.

Each pedestrian starts a 1.5-second timer on its first scanner update. While its current task is
`TASK_COMPLEX_USE_EFFECT`, every update pushes its deadline three seconds ahead (`0x100354d00`–`0x100354da8`).
A scan first picks its nearest usable effect (`0x100355458`), then confirms that the effect nominates
that pedestrian. The browser advances the timer on pedestrian updates and checks scripted effects
when it expires. Nomination skips path checks for farther pedestrians and stops at the first closer
pedestrian with a clear approach. A scan offer runs the shared approach, alignment, and action as a
pedestrian event.
Browser checks run both CASINO6 registration instructions, check selection with several pedestrians,
and verify that the staged mission reaches `REGISTER_MISSION_PASSED` with the registration command handled.

For placed attractors, `CTaskComplexUseEffect::MakeAbortable` (`0x1003c2ed0`) marks a failed
approach on a collision with a standing pedestrian or player when both are within 1.5 units of the
slot. The browser checks character sweep contacts during the last 1.5 units of the approach. The
bus-stop test exercises two pedestrians moving up to neighbouring slots after the head departs.

Ambient spawning checks the building or object's origin against the outer 3D
search radius before sampling its effects. The draw includes out-of-band
siblings; only after the draw does the selected effect face its own spawn-band
check. The first 512 buildings and objects within the 3D radius count toward
the cap even when they have no effects. The query visits sectors Y then X,
with buildings before objects; within each list, loaded placement order
stands in for native insertion order. Only browser-published entities can
participate in the query.
`ChooseCivilianOccupation` ignores the effect's script name; the station's
default-officer selection still checks it separately.
Civilian models with beach-guy or beach-girl stats are ineligible once rain
reaches 0.1, indoors as well as outdoors. The browser rechecks after loading
the model so a weather change cannot publish a stale choice.
Seated glances use the closest eligible pedestrian's head bone, or a random
point in front at the sitter's native origin height rather than at floor level.

`CTaskSimpleWaitForBus` reads the pedestrian's cached vehicle scan rather than
searching anew. The browser shares the 16-entry, 17-tick scanner with other
target scans and includes all supported fleet vehicle types in the candidate
list. The bus flag, free passenger space and 3D stopped speed are checked live.
On the way to the door, `CTaskComplexGoToCarDoorAndStandStill` ends the
approach if the bus moves more than 50 units from the ped's origin in 3D.
Equal-distance scan order still follows the browser's fleet order rather than
native sector insertion. Boarding uses the vehicle animation group's right-front
alignment, opening, entry and closing clips where available, positioned against
the bus. The original bus plays `BUS_open_RHS` and `BUS_getin_RHS`; its
`noCloseAfterIn` flag closes the door without a separate clip. The fare and
queue departure happen on completion; losing the bus aborts without a fare.
Like `CTaskComplexWaitForBus`, a locked-door attempt still counts as complete
after the locked clip (where available) and the default stand-still task, even
though the rider never seats.
Multiple ambient passengers serialize at the right-front door even when they
come from different stops. Successful boarding takes the first free passenger
seat, disables collision, hides the rider, and trips a fitted alarm. The seat is freed when the
browser removes the rider at the end of the update, corresponding to the
original's deferred deletion by `CWorld::Process`.
