# Surviving wounds through traffic and gang exits

Traffic and gang occupants previously retained death descriptions when leaving
their vehicle, but omitted surviving health. The foot-body reconstruction
therefore used its constructor defaults. A wounded driver or gunner could
recover to 100 HP when dragged out or when leaving after CJ took the car.
Traffic fire/flee and road-rage exits used the same default-body path.

## Native contract

CTaskSimpleCarSetPedSlowDraggedOut::ProcessPed (PC `0x64C220`, gta-reversed
revision `4281f82d8af83e14935ac84a69dfd1ceebb9f256`) operates on the existing
CPed. It removes vehicle membership, chooses the default task, restores
collision and weapon selection, positions the ped and resets movement state.
It does not create a new pedestrian or reset health/armour. The browser's
separate seat and foot representations therefore need to copy those fields.

LeavingDriver now has optional generic vitals. Traffic drivers, gang drivers,
gang front passengers and the undragged gang passenger's exit description
supply their current health and zero armour. Existing police descriptions
retain their officer-specific vitals route. The main host forwards live wounds
through jacking, the passenger's delayed automatic exit and traffic fire,
leave-and-flee and road-rage callbacks.

The common spawnFromCar path restores supplied vitals before after-spawn
callbacks, dragged-out/get-up reactions or flee responses. This copies an
existing state: it applies no damage factor, threshold, kill event or revival.
Positive fractional health produced by direct scripted damage remains positive.
Calls with no retained vitals keep the constructor defaults. Counted corpses
continue through the existing separate corpse-restoration path.

## Verification and scope

The regression tests expose nine failures before the change. They cover named
native models and packaged roster indices, all three foot spawn routes, default
construction, fractional health, callback ordering and seat descriptions.
The surrounding focused checks cover cop armour and seated kill accounting.
The live trial wounds real generated traffic and native adopted gang crews,
then uses CJ's ordinary door entry to check the dragged-out and undragged
occupants from both gang-car doors.

All three door trials pass: the traffic driver retains 72.5 HP, and each gang
occupant retains its own 75/60 HP from either door, including when both models
are identical. A separate burning-car trial observes the restored driver at
the actual flee handoff: the same model, 75 HP, zero armour and the native
15-unit flee target. The build and 52 focused tests pass.

The full suite passes 5,741 tests (51 skipped). Existing burning-driver,
previously counted dead-cop drag-out and fatal traffic-driver coast checks
also pass, alongside the wounded fire handoff: seven live browser checks.
Production walking, driving, map, takeoff and gear checks pass. The first
production takeoff collided near the boneyard after a low hop; the dedicated
plane case and an instrumented reproduction pass. Production verification
then passes with the same speed/height criteria at a regular 100 ms control
cadence; the initial failure capture remains available for flight investigation.

This preserves health/armour for the named transitions. Other CPed fields,
complete emergency-crew damage and native task/render identity remain open.

## Mission occupants

Mission 33 in the [iOS script](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/mainV1.scm)
checks the original driver in the convoy car before it checks CJ in the same car.
At mission-relative offsets 2541 and 2809, the iOS script uses locals 84 and 81
for the driver and car. The packaged PC script calls the mission `MUSIC3` and
uses locals 76 and 73. The normal door-entry task now puts the original script
occupant on foot at the native animation endpoint. The script retains the
original handle, body state and carried weapon. The occupant's former driving
task stops as the exit begins.

`SET_CHAR_CANT_BE_DRAGGED_OUT` follows the ped across seat changes. Ordinary
entry at a protected occupant's door finishes on foot. Clearing the flag lets
the native pull-out sequence run again.

The browser regression enters a scripted Elegant with `F` at each front door.
It verifies the appropriate pull-out clip, cleared seats, and the same driver
and passenger handles and vitals on foot. The native-state mission replay uses
the normal entry task and advances to the respray branch, which the reference
requests when the car is visibly damaged or its health is at most 700. A
separate test verifies parking at Santa Maria, the $100 charge, repair with the
original paint, and return to the street. The longer replay reached the late
rendezvous scene and waited for an NPC to enter a car. Its `LOAD_SCENE` request
could show the camera position without loading the terrain there. The world
streamer now keeps CJ's terrain and adds the fixed-camera scene. A staged
replay verifies the distant driver boards while CJ stays in place, and the
extra terrain unloads when the scene ends. A live replay that missed the
appointment also passed the boarding check and reached the original mission
failure screen after the scene.

The on-time branch exposed two later failures. `GENERATE_RANDOM_FLOAT_IN_RANGE`
uses `-1122.3` followed by `-1133.7` in both scripts, at PC offset `1016560`
and iOS offset `1076270`. The runtime accepts descending float endpoints
and interpolates in the supplied order. The photographers also use weapon
type `43` with `TASK_KILL_CHAR_ON_FOOT_TIMED` to take photos. Their camera
shots now play the flash without raising `CEventGunShot`. In the browser
regression, both drivers board, all 20 photographers survive the cutscene,
and the script gives the player control of the convoy car again.

## Scripted walking around vehicles

TRUTH2 waits for player task `1491` at PC offset `1343788` before handing CJ
the rocket launcher. The preceding `TASK_GO_STRAIGHT_TO_COORD` at `1343739`
leads to a point beside the parked camper. The browser's straight-line player
task could keep walking into the camper. It now shares the NPCs' native
vehicle-corner routing and still uses the original arrival and timeout rules.
The browser test stages the post-field checkpoint and verifies that the
mission restores control with ten rockets. It brings down the helicopter
with the issued launcher, observes Truth entering the camper, and stages the
end of the drive. The original closing sequence registers `TRUTH_2` and
restores player control at Doherty.
