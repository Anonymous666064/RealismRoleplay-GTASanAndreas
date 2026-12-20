# Captured arrest-task choices and reach

The on-foot and upright-car police arrest paths use these captures for the task transitions.
`TASK_CHAR_ARREST_CHAR` also uses them for MUSIC3's arrest of the player and TRUTH2's arrest of an NPC driver.

## Reproduction

`scripts/research/native-arrest-task.py` runs the pinned arm64 iOS executable under Unicorn
2.1.4. It verifies SHA-256
`9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78`, maps its Mach-O
segments and invokes the actual task selectors on synthetic object records. It intercepts
allocations, task constructors/factory requests, fall/weapon/clearance queries and down-time
writes. Unknown native calls fail the run. No executable bytes are published.

```
PYTHONPATH=/path/to/unicorn python3 scripts/research/native-arrest-task.py /path/to/executable
```

The checked-in `tests/fixtures/native-arrest-task.json` contains 44 captures, the executable
hash and function addresses. The functions are initial subtask `10042ABE4`, next subtask
`10042A1E8` and control `10042ADD8`. The command's inspected handler is `1001F0E94` with its
constructor tail at `1001F24D8`; task constructor `10042A0A4` installs vtable `1005BF478`.
Source/reference identities are recorded in [BUILDING_MODEL_SWAPS.md](BUILDING_MODEL_SWAPS.md).

## Initial tasks

A missing target yields no task. An on-foot target starts KillPedOnFoot with arguments
(−1, 0, 0, 0, 1). A bike or quad target starts DragPedFromCar with a 100,000 ms timeout.
An upright ordinary car starts OpenDriverDoor; an overturned/on-side car starts DestroyCar.
A boat starts DestroyCar after selecting an actual firearm when the actor holds a melee weapon:
prefer an owned shotgun (25), otherwise an owned pistol (22), or give a pistol with ten rounds.

The packaged PC sites are MUSIC3 at 1016025 (array-selected actor, CJ target) and TRUTH2 at
1346098 (actor local 37, NPC target global byte offset 584, while the NPC is in a vehicle).
The iOS `mainV1.scm` has the same command in mission 33 (`STRAP3`, offset 1075735) and
mission 47 (`TRUTH2`, offset 1405208), with different local and global indices. The browser
uses the script-task queue and retains opcode 1764 for `GET_SCRIPT_TASK_STATUS`.

## Reach correction

Control at `10042AF28..10042AF6C` computes float32 XY squared distance and absolute Z
difference separately. A falling suspect qualifies when XY² ≤ 9 and |Z| ≤ 2. The native
point (3, 0, 2) therefore qualifies, even though its full 3D distance exceeds three. An X
input of 3.00000001 rounds to 3 in native float storage and qualifies too; 3.0001 fails.
A height of 2.0001 fails. The next-subtask path uses the same horizontal/height limits.

The older gta-reversed `ControlSubTask` candidate follows a retail-call return and uses a full
3D radius; that candidate is not evidence for the observed executable's reach. `copCanArrest` follows
the captured float32 test in both renderer Y-up and native Z-up frames. Eleven captured
eligibility cases compare against real SetDownTime(100000) calls, including rejection and
float boundaries. The down-time call occurs before the current task's abort check: a task
that refuses to abort can still receive the down-time update while retaining its current task.

## Other captured transitions and limits

The control method finishes for dead/missing targets, retains combat when the target is
getting up, seeks a falling target out of reach, and seeks a target another officer is already
arresting. The arresting task itself is retained. Vehicle-door clearance can switch sides;
a target entering a car or bike switches the current task accordingly. Successful driver or
passenger door next-subtask cases select ArrestPed; a failed driver-door case resumes combat.

Captures describe isolated method inputs. For example, the next method alone can select an
arrest task for a zero-health input, while the control method finishes that target first.
This does not establish that the isolated next-method input occurs during normal gameplay.
Separate probes invoke the opcode handler and the simple arrest's animation start and processing
methods. The opcode resolves a live target or passes a null target to the constructor, and assigns
the task under 1764 in either case. `StartAnim` at `100429E7C` requests animation 139 (`ARRESTgun`),
sets the actor's state to 49 and sets the suspect's state to 63 when the suspect allows that state change.
`ProcessPed` at `100429F74` still returns false after its animation callback. The browser holds the
arrest task and pose until the target or actor goes away or a script clears the task.

## Upright-car arrest in the browser

The PC reference is `pedrokilo/ReSA@d9b2031e99aaaa4ba991c63fdaa2c3c2117bb2e7`,
under `source/game_sa`. `TaskComplexArrestPed` selects the door and transitions
to `TaskSimpleArrestPed` after a successful opening. `TaskComplexEnterCar`
provides a 0.5-unit approach radius and checks the NPC speed threshold, 0.1
native units/frame (5 units/s), after alignment and after the opening.
`TaskSimpleArrestPed` plays `ARRESTgun`; `CAutomobile::ProcessAI` applies zero
gas, full brake and handbrake in `STATUS_FORCED_STOP` with an arrested driver.

The browser uses the actual front-door anchors, alignment and outside-open IFP
clips and timed door articulation. It holds CJ in the driver's seat until
the busted restart, without applying the on-foot fall task. This path does not
port the complete native door reservation, clearance geometry, line-up motion,
body reaction when the car escapes, or destroy-car fallback. The script adapter shares the same
door approach and animation code with the ambient police path, and applies the forced-stop inputs
to a script driver while that driver is arrested. Player passengers, non-upright cars, bikes and boats
still need the scripted arrest branches selected by the original task.

## Validation

The browser regressions exercise the original MUSIC3 and TRUTH2 instruction bytes with staged actors.
They check a zero-wanted player arrest, the NPC driver door and forced stop, the actor's held animation,
and release of the driver on task cleanup. The ambient regressions cover arrest after a nightstick fall,
a bike pull-off, an upright driver door, a blocked driver side, and a locked door. These are controlled
task checks within the live game. Uninterrupted playthroughs of MUSIC3 and TRUTH2 are still unverified.
