# Command review

[Character and animation loading](character-loads.md) updates HAS_MODEL_LOADED, REQUEST_MODEL and the blocking load findings. The browser now checks vehicle and character availability and waits for explicit animation reads. [Object checks](scene-loading.md) cover the used-object table, script-created models and variable shop requests.

[Loading the first chase](blocking-loads.md) updates the baseline LOAD_ALL_MODELS_NOW finding. The animation and vehicle recording queues now hold the simulation while requested files are pending. General mesh readiness remains partial.

[Restaurant speech](restaurant-speech.md) updates the baseline SET_CHAR_SAY_CONTEXT and SET_CHAR_SAY_CONTEXT_IMPORTANT rows. Scripted reactions with matching voice banks are now supported. Conversational lines remain incomplete.

[Door camera and vehicle checks](doors-and-vehicles.md) cover the house exit, V02 and V03, and collision queries immediately after a vehicle moves.

[Territory and checkpoint checks](territory-checkpoints.md) cover the opening radar, mission cleanup and saves through Reuniting the Families.

[Speech and facial animation](dialogue.md) update the baseline IS_CHAR_TALKING and START/STOP_CHAR_FACIAL_TALK rows.

[Vehicle and pedestrian loading checks](mission-ground.md) update the baseline collision-loading finding below.

[The follow and HUD rechecks](hood-rechecks.md) update the baseline group order and stats switch rows below. [Clock and phone rechecks](mobile-clock-rechecks.md) cover the touch route from the alley to Ryder, O05, the ambient task switch in O09, the HUD in O11 and the player exit guard in O12.

[The room occupancy check](opening-recovery.md#o19-and-room-occupants) identifies the two mobile readers of ACTIVATE_INTERIOR_PEDS. [Later driving task checks](chase-rechecks.md#recovering-a-driving-order) update the original vehicle search findings below. Temporary actions still require a vehicle.

The 126 rows cover all 37 commands flagged by the original census and 89 additional handlers traced through the game. They span 11,829 decoded instructions. Several commands share one cause. Counts include all branches, including controls and operands that never trigger a limitation. For example, just 8 of the 90 drag protection calls directly name the player. Of 122 entry and exit calls, 94 do not directly name the player.

* **Observed** means the targeted probe reproduced the behavior in the underlying path. The two back-off commands share one tested callback.
* **Missing** means a constant result, absent callback, discarded argument or stored field with no live reader found. These are source findings. Dynamic property lookup or a different subsystem can affect the result.
* **Partial** means an approximation, platform or implementation limit. Specific mission impact needs a replay.
* **Check** means the reference or desired behavior remains uncertain.
* **Control** means evidence against treating a flagged handler as a current script failure.

The first location follows [index order](sites.tsv). MAIN comes first, followed by numbered blocks and then streamed scripts in filename order.

The links open handlers in [ScmGameCommands.ts](../../../src/engine/ScmGameCommands.ts) (G). Related locations use M for [ScmMission.ts](../../../src/simulation/ScmMission.ts), H for [main.ts](../../../src/main.ts), P for [WorldPedestrians.ts](../../../src/simulation/WorldPedestrians.ts) and T for [nativeScriptedPedTasks.ts](../../../src/simulation/nativeScriptedPedTasks.ts). Numbers are source lines at web revision `355ac3c`. See the [script index](sites.tsv) for every offset and the [main report](README.md) for probes and reference sources.

## Mission logic, population and groups

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Observed | [`CAN_PLAYER_START_MISSION`](../../../src/engine/ScmGameCommands.ts#L2898) | 72 | `MAIN@61886` | M2519, M5807–18, H10422–30 | [The first story contact](basics.md#mission-checks) launched while CJ had an active scripted walk. The host ignores this primary task and always clears the event flag. Test pending, active and finished tasks separately. |
| Observed | [`GET_CAR_CHAR_IS_USING`](../../../src/engine/ScmGameCommands.ts#L1046) | 43 | `MAIN@66905` | M1869, M4528 | While the player opens a door this returns −1. The PC lookup also resolves the entry task. [The new lookup keeps the handle through entry](doors-and-vehicles.md#v02--what-the-script-can-see-during-entry). |
| Observed | [`SET_POLICE_IGNORE_PLAYER`](../../../src/engine/ScmGameCommands.ts#L909) | 59 | `10-ZERO5@453641` | M3289, H10521–36 | Both enable paths request an immediate stop. The baseline host left the flagged car moving. [The Doberman check now passes](doors-and-vehicles.md#v03--the-missing-stop). |
| Observed | [`SET_EVERYONE_IGNORE_PLAYER`](../../../src/engine/ScmGameCommands.ts#L913) | 131 | `MAIN@192674` | M3289, H10521–36 | Both enable paths request an immediate stop. The baseline host left the flagged car moving. [The Doberman check now passes](doors-and-vehicles.md#v03--the-missing-stop). |
| Missing | [`MANAGE_ALL_POPULATION`](../../../src/engine/ScmGameCommands.ts#L2604) | 1 | `carmod1.scm@9869` | G2602–04 | The optional population upkeep callback is absent. Check object and dummy conversion after leaving a mod shop. No demonstrated stall. |
| Missing | [`SET_PLAYER_MOOD`](../../../src/engine/ScmGameCommands.ts#L2711) | 2 | `110-FINALEA@2631950` | G2711 | Explicitly skipped. Both finales request mood 7 for 360000 ms. Check subsequent player speech selection. |
| Missing | [`GET_RANDOM_CHAR_IN_SPHERE_NO_BRAIN`](../../../src/engine/ScmGameCommands.ts#L3327) | 6 | `bar_ambience.scm@2080` | G3327 | Always writes −1. Six ambient scripts cannot recruit a matching interior pedestrian via this call even with a candidate nearby. |
| Missing | [`ACTIVATE_INTERIOR_PEDS`](../../../src/engine/ScmGameCommands.ts#L2635) | 2 | `14-SWEET1B@519573` | M2013 | Writes interiorPedsActive. No population reader found. Compare a busy interior with the bit on and off. |
| Missing | [`ENABLE_AMBIENT_CRIME`](../../../src/engine/ScmGameCommands.ts#L1863) | 20 | `11-INTRO1@456580` | G1863 | No reader found for enableAmbientCrime. Compare ambient events before, during and after a scripted suppression. |
| Missing | [`SWITCH_AMBIENT_PLANES`](../../../src/engine/ScmGameCommands.ts#L2116) | 10 | `79-DESERT6@1980837` | G2116 | No spawn or removal path reads ambientPlanes. Compare the sky during a scripted toggle. |
| Missing | [`SET_PLAYER_GROUP_TO_FOLLOW_ALWAYS`](../../../src/engine/ScmGameCommands.ts#L1094) | 31 | `14-SWEET1B@512588` | M2996, M3015–17, M5602–39 | State is stored and reset. The group allocator does not use these overrides. Test a stay order followed by forced follow and the inverse. |
| Missing | [`SET_PLAYER_GROUP_TO_FOLLOW_NEVER`](../../../src/engine/ScmGameCommands.ts#L2240) | 7 | `24-GUNS1@753833` | M2996, M3015–17, M5602–39 | State is stored and reset. The group allocator does not use these overrides. Test a stay order followed by forced follow and the inverse. |
| Missing | [`MAKE_PLAYER_GANG_DISAPPEAR`](../../../src/engine/ScmGameCommands.ts#L1532) | 79 | `8-POOL2@363694` | G1532–33 | No reader for playerGangVisible. Recruit followers before the scene and check visibility throughout. |
| Missing | [`MAKE_PLAYER_GANG_REAPPEAR`](../../../src/engine/ScmGameCommands.ts#L1533) | 83 | `8-POOL2@423394` | G1532–33 | No reader for playerGangVisible. Recruit followers before the scene and check visibility throughout. |
| Partial | [`SET_GROUP_DECISION_MAKER`](../../../src/engine/ScmGameCommands.ts#L1838) | 21 | `24-GUNS1@748269` | M1677–78 | The group type is stored. No group event selection from this type was found. Individual decisions have a separate path. |
| Missing | [`GET_RID_OF_PLAYER_PROSTITUTE`](../../../src/engine/ScmGameCommands.ts#L1274) | 1 | `MAIN@142789` | M1648 | Empty cleanup because the solicitation task is missing. Verify the full interaction before testing termination. |
| Partial | [`RESET_STUFF_UPON_RESURRECTION`](../../../src/engine/ScmGameCommands.ts#L2840) | 1 | `90-CASINO6@2216991` | M1662–71 | Player control, messages and camera reset. Reference invalidation, population restart, blur and shop cleanup remain incomplete. Check a second death near an active store. |
| Partial | [`IS_PLAYER_IN_POSITION_FOR_CONVERSATION`](../../../src/engine/ScmGameCommands.ts#L1230) | 6 | `dealer.scm@998` | M3602–15 | Only part of the activity checks are represented. Compare prompts during fast movement, fighting and recent damage. |
| Partial | [`SET_CHAR_HAS_USED_ENTRY_EXIT`](../../../src/engine/ScmGameCommands.ts#L1491) | 122 | `10-ZERO5@453739` | M2596, H10135 | [Player and NPC door assignments](opening-recovery.md#o19-and-assigned-doors) now track the specific door and area. Full mission replay pending. |
| Missing | [`IS_CHAR_HEAD_MISSING`](../../../src/engine/ScmGameCommands.ts#L2364) | 5 | `14-SWEET1B@516638` | M2010 | Constant false. No corresponding character state for the script to query. |
| Missing | [`SET_CHAR_SIGNAL_AFTER_KILL`](../../../src/engine/ScmGameCommands.ts#L1065) | 14 | `14-SWEET1B@512637` | M2008 | Flag stored without a matching event reaction. Compare an actor with and without the requested signal. |
| Check | [`SET_CHAR_DRUGGED_UP`](../../../src/engine/ScmGameCommands.ts#L2423) | 1 | `dealer.scm@2599` | M2431 | State only. PC registration is unclear. Verify against the matching mobile path before treating as a visible defect. |
| Partial | [`SET_CHAR_KINDA_STAY_IN_SAME_PLACE`](../../../src/engine/ScmGameCommands.ts#L1548) | 87 | `18-HOODS5@597416` | M1832, P3905, P6740, P7448 | The weaker restriction is stored. Movement checks the stronger stayInSamePlace state. Compare displacement under both orders. |
| Partial | [`TASK_KINDA_STAY_IN_SAME_PLACE`](../../../src/engine/ScmGameCommands.ts#L1608) | 57 | `20-SWEET7@667470` | M1832, P3905, P6740, P7448 | The weaker restriction is stored. Movement checks the stronger stayInSamePlace state. Compare displacement under both orders. |
| Partial | [`IGNORE_HEIGHT_DIFFERENCE_FOLLOWING_NODES`](../../../src/engine/ScmGameCommands.ts#L1255) | 1 | `27-TWAR7@869319` | M2416 | The route follower lacks the height test this bit bypasses. Check two nodes stacked vertically with the flag clear and set. |

## Vehicles and streaming

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Missing | [`SET_CAR_STATUS`](../../../src/engine/ScmGameCommands.ts#L1638) | 46 | `9-LOWR@427779` | M3143 | scriptStatus is stored without a vehicle update reader. Compare AI and physics transitions on an already moving car. |
| Partial | [`SET_CHAR_CANT_BE_DRAGGED_OUT`](../../../src/engine/ScmGameCommands.ts#L799) | 90 | `11-INTRO1@458550` | M2118, H4015, CarEntry.ts 967 | Player branch writes an unused playerCantBeDraggedOut. NPCs have separate handling. Check the player as occupant. |
| Missing | [`SET_LOAD_COLLISION_FOR_CAR_FLAG`](../../../src/engine/ScmGameCommands.ts#L1476) | 139 | `10-ZERO5@453608` | M2600, H9342 | The vehicle value stops at the autopilot field store. Check streaming into an unloaded area. The pedestrian path differs. |
| Missing | [`SET_CAR_ALWAYS_CREATE_SKIDS`](../../../src/engine/ScmGameCommands.ts#L1258) | 4 | `27-TWAR7@857755` | M2426–29 | Normal offscreen processing does not implement the PC forced rear marks. Compare ordinary rolling with the bit set and clear. |
| Missing | [`VEHICLE_DOES_PROVIDE_COVER`](../../../src/engine/ScmGameCommands.ts#L2638) | 2 | `26-RYDER2@813073` | M2430 | The stored flag is absent from the decision path. Test whether the same parked vehicle is selected in both states. |
| Check | [`SET_CAR_CAN_GO_AGAINST_TRAFFIC`](../../../src/engine/ScmGameCommands.ts#L1958) | 19 | `18-HOODS5@599343` | M1380–87 | Inverse flag stored. No conclusive PC reader found. Do not assume a routing difference. |
| Check | [`SET_CAR_AVOID_LEVEL_TRANSITIONS`](../../../src/engine/ScmGameCommands.ts#L2584) | 3 | `124-COPCAR@2925477` | M2363 | Stored bit. Current evidence does not establish changed PC routing. Retain the existing junction control. |
| Control | [`SET_VEHICLE_IS_CONSIDERED_BY_PLAYER`](../../../src/engine/ScmGameCommands.ts#L2307) | 6 | `26-RYDER2@823191` | M1382, H5408, H6345–50, H9906 | Census flag looks stale. Keyboard and touch paths explicitly filter the vehicle. Check separate vehicle classes if regressing. |
| Missing | [`HAS_TRAIN_DERAILED`](../../../src/engine/ScmGameCommands.ts#L2616) | 2 | `MAIN@79344` | M2265, nativeTrain.ts 12–13 | Always false. The rail simulation omits derailment. A script cannot observe the off-rail state. |
| Partial | [`REQUEST_MODEL`](../../../src/engine/ScmGameCommands.ts#L3360) | 1603 | `MAIN@126560` | M2601–14, H10503–11 | Mesh requests do not provide a real load barrier. Readiness mostly covers animation dependencies. Probe returned true for 420 without an explicit request. Cache residency was uncontrolled. |
| Partial | [`LOAD_ALL_MODELS_NOW`](../../../src/engine/ScmGameCommands.ts#L3363) | 201 | `MAIN@155269` | M2601–14, H10503–11 | Mesh requests do not provide a real load barrier. Readiness mostly covers animation dependencies. Probe returned true for 420 without an explicit request. Cache residency was uncontrolled. |
| Partial | [`HAS_MODEL_LOADED`](../../../src/engine/ScmGameCommands.ts#L3361) | 1388 | `MAIN@103007` | M2601–14, H10503–11 | Mesh requests do not provide a real load barrier. Readiness mostly covers animation dependencies. Probe returned true for 420 without an explicit request. Cache residency was uncontrolled. |
| Missing | [`ATTACH_ANIMS_TO_MODEL`](../../../src/engine/ScmGameCommands.ts#L619) | 4 | `MAIN@59394` | G619, H10503–11 | Mapping is recorded without a matching load lookup. The host uses IDE dependencies. Test a model with a script override different from its IDE record. |
| Partial | [`FREEZE_CAR_POSITION`](../../../src/engine/ScmGameCommands.ts#L721) | 277 | `MAIN@122085` | M2501 | Physics holds the body with collision. Test streaming removal and state restoration while frozen. |
| Partial | [`SET_VEHICLE_QUATERNION`](../../../src/engine/ScmGameCommands.ts#L2787) | 1 | `50-DECON@1394919` | M2492 | Raw basis is exposed for immediate queries. Physics reorthogonalizes it. Compare same-frame and next-step results for a non-unit input. |
| Partial | [`CONTROL_MOVABLE_VEHICLE_PART`](../../../src/engine/ScmGameCommands.ts#L2341) | 6 | `50-DECON@1395134` | M2495–97 | Limited family coverage and incomplete moving contacts and shared collision pool. Compare displayed position, returned offset and contact response. |
| Partial | [`GET_CAR_MOVING_COMPONENT_OFFSET`](../../../src/engine/ScmGameCommands.ts#L2526) | 4 | `101-HEIST9@2393978` | M2495–97 | Limited family coverage and incomplete moving contacts and shared collision pool. Compare displayed position, returned offset and contact response. |
| Partial | [`ATTACH_TRAILER_TO_CAB`](../../../src/engine/ScmGameCommands.ts#L2453) | 5 | `76-TORENO2@1928478` | nativeTowLink.ts 106 | Hoist assumed down. Compare attachment during a partial lift. |
| Partial | [`SET_VEHICLE_CAN_BE_TARGETTED`](../../../src/engine/ScmGameCommands.ts#L2802) | 1 | `62-SYN6@1637887` | M1883 | The touch selector reads the flag. Full native selection priorities remain incomplete. |
| Partial | [`TASK_EVERYONE_LEAVE_CAR`](../../../src/engine/ScmGameCommands.ts#L2022) | 10 | `25-RYDER3@797432` | M2834–46 | Rider delays depend on seats. The player always gets driver timing even as a passenger. Check simultaneous exit through adjacent doors. |
| Partial | [`TASK_SHUFFLE_TO_NEXT_CAR_SEAT`](../../../src/engine/ScmGameCommands.ts#L1700) | 36 | `17-SWEET4@588696` | M2856 | Seat transfer omits the matching transition clip. Compare occupant position and task completion time. |

## Character tasks and speech

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Missing | [`SET_CHAR_SAY_CONTEXT`](../../../src/engine/ScmGameCommands.ts#L1868) | 92 | `12-INTRO2@486204` | M2016–17 | Returns −1 instead of scheduling context speech. Check the return value as well as audio. |
| Missing | [`SET_CHAR_SAY_CONTEXT_IMPORTANT`](../../../src/engine/ScmGameCommands.ts#L1343) | 64 | `53-WUZI1@1450324` | M2016–17 | Returns −1 instead of scheduling context speech. Check the return value as well as audio. |
| Missing | [`SET_CHAR_SAY_SCRIPT`](../../../src/engine/ScmGameCommands.ts#L1341) | 179 | `blackj.scm@1787` | M2020, M2226 | Validates the actor without dispatching the requested speech. Mission audio streams are separate. |
| Missing | [`TASK_SAY`](../../../src/engine/ScmGameCommands.ts#L2560) | 3 | `51-SCRASH3@1405436` | M2020, M2226 | Validates the actor without dispatching the requested speech. Mission audio streams are separate. |
| Missing | [`RANDOM_PASSENGER_SAY`](../../../src/engine/ScmGameCommands.ts#L2743) | 1 | `MAIN@161323` | M3164 | Empty passenger dialogue path. Compare a full vehicle with an empty one. |
| Missing | [`IS_CHAR_TALKING`](../../../src/engine/ScmGameCommands.ts#L2092) | 27 | `MAIN@117786` | M1847 | Always false. A wait on speech may end early. Check the next script branch with an active speaker. |
| Missing | [`START_CHAR_FACIAL_TALK`](../../../src/engine/ScmGameCommands.ts#L1486) | 298 | `MAIN@117824` | M1871–72, H9579, P229 | Records facialTalk without a face animation reader. Check the face through the requested interval. |
| Missing | [`STOP_CHAR_FACIAL_TALK`](../../../src/engine/ScmGameCommands.ts#L1487) | 324 | `MAIN@118078` | M1871–72, H9579, P229 | Records facialTalk without a face animation reader. Check the face through the requested interval. |
| Partial | [`TASK_CHAT_WITH_CHAR`](../../../src/engine/ScmGameCommands.ts#L1590) | 92 | `9-LOWR@430133` | T245–47 | Facing and partner logic lack a voice context. Check audible turns separately from orientation. |
| Partial | [`TASK_PLAY_ANIM`](../../../src/engine/ScmGameCommands.ts#L2964) | 1147 | `9-LOWR@429423` | T232–35 | The clip starts immediately without blend delta or independent root-axis locks. Check transitions at a nonzero blend. |
| Partial | [`TASK_PLAY_ANIM_NON_INTERRUPTABLE`](../../../src/engine/ScmGameCommands.ts#L2965) | 560 | `MAIN@107158` | T232–35 | The clip starts immediately without blend delta or independent root-axis locks. Check transitions at a nonzero blend. |
| Partial | [`TASK_PLAY_ANIM_SECONDARY`](../../../src/engine/ScmGameCommands.ts#L2579) | 6 | `121-TAXIODD@2882363` | M2773 | Secondary clip shares the main order slot. Check that walking continues during an upper-body animation. |
| Partial | [`TASK_KILL_CHAR_ON_FOOT_WHILE_DUCKING`](../../../src/engine/ScmGameCommands.ts#L2931) | 26 | `11-INTRO1@459971` | G2931–33, T228–30 | The order conversion keeps target and time but discards the variant flags and animation choices. Check task identity. |
| Partial | [`TASK_GO_TO_COORD_ANY_MEANS`](../../../src/engine/ScmGameCommands.ts#L1452) | 117 | `11-INTRO1@475670` | T244, T255–60 | On-foot conversion uses node following or a direct point. No long-distance vehicle acquisition in this path. |
| Partial | [`TASK_WALK_ALONGSIDE_CHAR`](../../../src/engine/ScmGameCommands.ts#L2164) | 1 | `home_brains.scm@448` | T264–67 | Seek and stand proxy lacks complete side alignment and matched clip speeds. Check paired turns. |
| Partial | [`TASK_GREET_PARTNER`](../../../src/engine/ScmGameCommands.ts#L2804) | 1 | `64-SYN5@1671665` | M2940 | Paired on-foot stages lack full alignment and hand signals. Check completion with uneven terrain. |
| Partial | [`TASK_COMPLEX_PICKUP_OBJECT`](../../../src/engine/ScmGameCommands.ts#L2565) | 3 | `80-DESERT9@1987144` | G2565, M4172–77 | The task rejects seated actors and objects without collision bounds. Check object ownership at animation start, contact and interruption. |
| Partial | [`TASK_DIVE_FROM_ATTACHMENT_AND_GET_UP`](../../../src/engine/ScmGameCommands.ts#L2836) | 1 | `84-CASINO1@2089844` | G2836, M2827, M4183 | NPC vehicle detachment has a path. Test the actor and attachment variants separately before assuming support. |
| Control | [`TASK_JETPACK`](../../../src/engine/ScmGameCommands.ts#L2691) | 2 | `81-MAF4@2029496` | G2690 | NPC task unsupported. Both decoded sites target the player who has a controller. No demonstrated mission failure here. |
| Partial | [`GET_USER_OF_CLOSEST_MAP_ATTRACTOR`](../../../src/engine/ScmGameCommands.ts#L3324) | 11 | `bar_staff.scm@781` | M2718–27 | Reservations and direct approach exist. Test contention, queue advancement and interruption for two users. |
| Partial | [`IS_CHAR_USING_MAP_ATTRACTOR`](../../../src/engine/ScmGameCommands.ts#L3325) | 20 | `barguy.scm@160` | M2718–27 | Reservations and direct approach exist. Test contention, queue advancement and interruption for two users. |
| Partial | [`TASK_USE_CLOSEST_MAP_ATTRACTOR`](../../../src/engine/ScmGameCommands.ts#L3323) | 7 | `dancer.scm@1385` | M2718–27 | Reservations and direct approach exist. Test contention, queue advancement and interruption for two users. |
| Partial | [`IS_CHAR_AT_SCRIPTED_ATTRACTOR`](../../../src/engine/ScmGameCommands.ts#L1362) | 2 | `90-CASINO6@2203347` | M2728 | First registered arrival is exposed. Compare later users at the same attraction. |
| Partial | [`TASK_USE_ATM`](../../../src/engine/ScmGameCommands.ts#L2847) | 1 | `98-HEIST2@2337284` | G2846, T188 | Existing clip runner lacks the complete blend and event sequence. Check cancellation and release. |
| Partial | [`CAN_CHAR_SEE_DEAD_CHAR`](../../../src/engine/ScmGameCommands.ts#L1253) | 3 | `103-MANSIO2@2495410` | M2559, H9405 | Cached on-foot scanner has limited occupant and camera handling. Probe a seated observer and inspect thread errors. |

## Camera, interface and rendering

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Observed | [`CAMERA_SET_SHAKE_SIMULATION_SIMPLE`](../../../src/engine/ScmGameCommands.ts#L3053) | 5 | `2-INTRO@281153` | ScmCamera.ts 153–76, H4288 | Simple shake stores intensity 3 but the renderer reads zero remaining force at one second in the INTRO example. |
| Missing | [`ADD_EXPLOSION_VARIABLE_SHAKE`](../../../src/engine/ScmGameCommands.ts#L1765) | 33 | `85-CASINO2@2107687` | M2238 | Effect is created without passing through the shake argument. Compare the camera trace at two intensities. |
| Missing | [`SET_CAMERA_ZOOM`](../../../src/engine/ScmGameCommands.ts#L1278) | 2 | `10-ZERO5@453881` | ScmCamera.ts 51–53 | Script zoom fields have no reader in the follow cameras. Manual zoom is separate. |
| Missing | [`SET_INTERPOLATION_PARAMETERS`](../../../src/engine/ScmGameCommands.ts#L1859) | 25 | `30-DRUGS1@933048` | G1860, ScmCamera.ts 120–22 | The camera stores timing and percentage parameters without using them to drive interpolation. |
| Missing | [`ALLOW_FIXED_CAMERA_COLLISION`](../../../src/engine/ScmGameCommands.ts#L1281) | 3 | `71-DSKOOL@1835349` | G1281 | No fixed-camera obstruction check reads this switch. Compare a camera near a wall. |
| Partial | [`GET_DEBUG_CAMERA_COORDINATES`](../../../src/engine/ScmGameCommands.ts#L1294) | 6 | `8-POOL2@424028` | M1906 | Uses the regular camera. Verify differences only where an independent debug view is expected. |
| Partial | [`GET_DEBUG_CAMERA_POINT_AT`](../../../src/engine/ScmGameCommands.ts#L1298) | 5 | `8-POOL2@424378` | M1906 | Uses the regular camera. Verify differences only where an independent debug view is expected. |
| Missing | [`FLASH_HUD_OBJECT`](../../../src/engine/ScmGameCommands.ts#L471) | 11 | `MAIN@93308` | G471 | hudItemToFlash has no HUD reader. Check the named item across multiple blink intervals. |
| Observed | [`SET_BLIP_ENTRY_EXIT`](../../../src/engine/ScmGameCommands.ts#L1527) | 100 | `MAIN@185051` | M2567, M5355–68, H6959 | [Ryder’s two shop markers](navigation.md) use interior coordinates outdoors. Verify the entrance transform, heading and height before and after going inside. |
| Observed | [`ADD_SPRITE_BLIP_FOR_CONTACT_POINT`](../../../src/engine/ScmGameCommands.ts#L498) | 103 | `MAIN@56816` | M5355–68, M5402 | [Nine isolated contact markers](navigation.md) remain in the map list when the mission flag hides the corresponding cylinders. Check visibility on the map and radar across a mission start and finish. |
| Missing | [`SHOW_BLIPS_ON_ALL_LEVELS`](../../../src/engine/ScmGameCommands.ts#L508) | 4 | `22-CRASH1@724630` | G508 | No radar reader for radarShowBlipOnAllLevels. Compare markers on different floors. |
| Missing | [`DRAW_SUBTITLES_BEFORE_FADE`](../../../src/engine/ScmGameCommands.ts#L1275) | 2 | `70-STEAL5@1802785` | G1275 | No compositor reader for drawSubtitlesBeforeFade. Check subtitle visibility halfway through a fade. |
| Missing | [`SET_MESSAGE_FORMATTING`](../../../src/engine/ScmGameCommands.ts#L2316) | 6 | `35-CPRACE@1044673` | G2318 | The margin and width record has no text layout reader. Check wrap points with long messages. |
| Missing | [`FORCE_BIG_MESSAGE_AND_COUNTER`](../../../src/engine/ScmGameCommands.ts#L2275) | 8 | `MAIN@107917` | M2358 | No HUD reader for the force flag. Check counter visibility during a big message. |
| Missing | [`SET_PLAYER_DISPLAY_VITAL_STATS_BUTTON`](../../../src/engine/ScmGameCommands.ts#L2542) | 3 | `25-RYDER3@798357` | M2421 | No UI reader for displayVitalStatsButton. Check whether the prompt can be suppressed. |
| Partial | [`GET_STRING_WIDTH`](../../../src/engine/ScmGameCommands.ts#L2530) | 3 | `7-OTB@352038` | M1813–14 | Metrics and script styles exist. Compare returned width with actual rendered controls, substitutions and localized glyphs. |
| Partial | [`GET_STRING_WIDTH_WITH_NUMBER`](../../../src/engine/ScmGameCommands.ts#L2746) | 1 | `8-POOL2@418612` | M1813–14 | Metrics and script styles exist. Compare returned width with actual rendered controls, substitutions and localized glyphs. |
| Control | [`ARE_MEASUREMENTS_IN_METRES`](../../../src/engine/ScmGameCommands.ts#L2273) | 6 | `MAIN@103276` | M1879 | Fixed false matches the shipped American text. Language choice would require revisiting it. |
| Missing | [`SET_PLAYER_DRUNKENNESS`](../../../src/engine/ScmGameCommands.ts#L896) | 12 | `14-SWEET1B@516726` | G896, ScmPlayerInfo.ts 61 | Active blur and decay remain open. [Clock reset verified](opening-recovery.md#o20-and-clearing-the-time-scale) on both cleanup branches. |
| Check | [`SET_DRUNK_INPUT_DELAY`](../../../src/engine/ScmGameCommands.ts#L2503) | 4 | `47-TRUTH2@1344179` | ScmPads.ts 91–95 | Platform difference. Verify the intended PC pad delay separately from the mobile implementation. |
| Missing | [`SET_SEARCHLIGHT_CLIP_IF_COLLIDING`](../../../src/engine/ScmGameCommands.ts#L2323) | 6 | `37-DRUGS4@1144054` | ScmSearchlights.ts 119, M4788 | Stored clip flag is missing from beam rendering. Put a wall between the origin and endpoint. |
| Missing | [`FORCE_INTERIOR_LIGHTING_FOR_PLAYER`](../../../src/engine/ScmGameCommands.ts#L2520) | 4 | `81-MAF4@2006017` | G2520 | No lighting reader for playerForceInteriorLighting. Compare player shading across a doorway. |
| Partial | [`SWAP_NEAREST_BUILDING_MODEL`](../../../src/engine/ScmGameCommands.ts#L2559) | 3 | `50-DECON@1384334` | M1815 | Loaded geometry and collision swap. Check sector ordering, unload and return, undo and save persistence. |
| Partial | [`ROTATE_OBJECT`](../../../src/engine/ScmGameCommands.ts#L3238) | 41 | `MAIN@96250` | G3236–48 | Collision-stop behavior is omitted. No decoded call requests the collision flag. No known active impact. |
| Partial | [`LOCK_DOOR`](../../../src/engine/ScmGameCommands.ts#L2842) | 3 | `96-HEIST1@2281986` | M1972 | Rapier hinge approximates the door and spring. Check lock during motion and contact at the closed angle. |
| Partial | [`SET_POOL_TABLE_COORDS`](../../../src/engine/ScmGameCommands.ts#L2628) | 2 | `8-POOL2@368265` | M1974 | Custom cushion and pocket integration. Compare corner rebounds and pocket capture to a reference trace. |
| Partial | [`SET_OBJECT_DRAW_LAST`](../../../src/engine/ScmGameCommands.ts#L2629) | 2 | `8-POOL2@375146` | M1976 | Later rendering pass approximates draw order. Compare overlapping translucent objects. |
| Partial | [`DRAW_SHADOW`](../../../src/engine/ScmGameCommands.ts#L2876) | 1 | `133-STUNT@3072885` | M2204 | Scripts share 48 slots independently of vehicle and pedestrian shadows. Saturate both together to compare eviction. |

## Actor-specific failures and extra limits

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Observed | [`SET_CHAR_VELOCITY`](../../../src/engine/ScmGameCommands.ts#L1166) | 13 | `80-DESERT9@1994037` | M1793–97, M3422, ScmRuntime.ts 227–37 | Retires a mission thread for a live NPC. MANSIO1 creates locals 101 and 102 and passes them at 2437432 and 2437557. Six more calls target local 8 in parachute.scm. Five explicit player calls have a separate supported path. |
| Partial | [`TASK_CHAR_SLIDE_TO_COORD_AND_PLAY_ANIM`](../../../src/engine/ScmGameCommands.ts#L1873) | 25 | `22-CRASH1@697337` | M4964–86 | The pose is applied after walking and turning. Compare the actor during the slide when the animation should already be playing. |
| Partial | [`TASK_PICK_UP_OBJECT`](../../../src/engine/ScmGameCommands.ts#L1626) | 73 | `8-POOL2@393344` | M2833, M4187, M5023 | [Queued pickup ordering corrected](opening-recovery.md#o13-and-sequence-timing). Standalone pickups still transfer immediately. Check the exact contact frame for named clips. |
| Partial | [`TASK_CAR_DRIVE_TO_COORD`](../../../src/engine/ScmGameCommands.ts#L2975) | 343 | `2-INTRO@280853` | M4216–22 | A vehicle operand of −1 with the actor on foot ends the task instead of acquiring a vehicle. Across these commands 50, 11 and 5 sites respectively use literal −1. Confirm the actor is on foot before assigning impact. |
| Partial | [`TASK_CAR_TEMP_ACTION`](../../../src/engine/ScmGameCommands.ts#L1597) | 83 | `9-LOWR@434501` | M4216–22 | A vehicle operand of −1 with the actor on foot ends the task instead of acquiring a vehicle. Across these commands 50, 11 and 5 sites respectively use literal −1. Confirm the actor is on foot before assigning impact. |
| Partial | [`TASK_CAR_DRIVE_WANDER`](../../../src/engine/ScmGameCommands.ts#L1617) | 60 | `11-INTRO1@468294` | M4216–22 | A vehicle operand of −1 with the actor on foot ends the task instead of acquiring a vehicle. Across these commands 50, 11 and 5 sites respectively use literal −1. Confirm the actor is on foot before assigning impact. |
| Control | [`IS_LINE_OF_SIGHT_CLEAR`](../../../src/engine/ScmGameCommands.ts#L2104) | 13 | `39-BCRASH1@1201383` | M1853–55, H9347–63 | The host tests buildings, vehicles, pedestrians and objects. All 13 decoded calls leave the fifth category clear. No active dummy-filter discrepancy established. |
| Control | [`LOAD_PATH_NODES_IN_AREA`](../../../src/engine/ScmGameCommands.ts#L2819) | 1 | `76-TORENO2@1926960` | M1453–60 | Empty requests reflect a different lifetime policy. The port retains path nodes. Verify residency under pressure before calling this a mission bug. |
| Control | [`RELEASE_PATH_NODES`](../../../src/engine/ScmGameCommands.ts#L2676) | 2 | `76-TORENO2@1932966` | M1453–60 | Empty requests reflect a different lifetime policy. The port retains path nodes. Verify residency under pressure before calling this a mission bug. |
| Observed | [`TASK_GO_STRAIGHT_TO_COORD`](../../../src/engine/ScmGameCommands.ts#L2955) | 983 | `MAIN@66214` | playerScriptTasks.ts 437–52, T344 | MANSIO1 at 2435052 uses an untimed walk. The player stalled 2.84–3.05 units short. Trace contact and pose before changing the arrival test. No evidence that every use stalls. |
| Observed | [`GET_SEQUENCE_PROGRESS`](../../../src/engine/ScmGameCommands.ts#L1315) | 51 | `13-SWEET1@499351` | M2944, M4951–62, H9323 | MANSIO1 at 2435560 remains at step 1 while the script needs step 4. This is the symptom of the preceding movement stall. The reported step itself appears consistent with the task. |

## Opening and player control

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Observed | [`SET_CAR_DENSITY_MULTIPLIER`](../../../src/engine/ScmGameCommands.ts#L723) | 245 | `MAIN@107000` | M5375–79, H8326 | The full prologue hands over the BMX with density 0 in the script and 1 at the fleet boundary. Both tested skips restored 1. Compare the traffic gate before and after the handoff. |
| Observed | [`CLEAR_AREA`](../../../src/engine/ScmGameCommands.ts#L694) | 1013 | `MAIN@66190` | G693–94, M2538–41 | INTRO counts the clear without calling the host. [Nine sampled instructions](opening.md#o21--money-left-behind-by-mission-cleanup) left staged cash in place. Check actual collection after a clear. |
| Observed | [`TASK_DUCK`](../../../src/engine/ScmGameCommands.ts#L1704) | 58 | `29-SMOKE3@907795` | M4438, T321, playerScriptTasks.ts 160 | Replaying the CAT4 instruction at 1310329 for the player stops its isolated thread. Verify a timed crouch and release after 3000 ms. |

## Collectibles and progress

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Observed | [`CREATE_HORSESHOE_PICKUP`](../../../src/engine/ScmGameCommands.ts#L659) | 50 | `0-INITIAL@240464` | H6735–40, WorldPickups.ts 211–41, 375–81 | All 50 sites have two live copies. [The first visit](collectibles.md) added $200 and 40 luck. Require a single payment, one saved ID and 20 luck. |
| Observed | [`CREATE_OYSTER_PICKUP`](../../../src/engine/ScmGameCommands.ts#L660) | 50 | `0-INITIAL@242464` | H6735–40, WorldPickups.ts 211–41, 375–81 | [One oyster](collectibles.md) advanced stat 243 by two. Reloading enabled another payment at the same location. Test a revisit before and after saving. |
| Control | [`CREATE_SNAPSHOT_PICKUP`](../../../src/engine/ScmGameCommands.ts#L658) | 50 | `0-INITIAL@241464` | H6715–17, WorldPickups.ts 211–20 | A matching script snapshot uses the preloaded row. Check the separate [completion award](collectibles.md) when loading all 50. |
| Control | [`FIND_NUMBER_TAGS_TAGGED`](../../../src/engine/ScmGameCommands.ts#L2726) | 1 | `MAIN@86253` | M2618–24, nativeTagManager.ts 1–32 | The [threshold control](collectibles.md) reported 50 for 50 tags at alpha 228 and 50 at 229. Retain the strict comparison when fixing repeated awards. |
| Control | [`SET_TAG_STATUS_IN_AREA`](../../../src/engine/ScmGameCommands.ts#L1989) | 14 | `13-SWEET1@496282` | H10476–79, nativeTagManager.ts 64–68 | The loaded-area callback [finished one test tag](collectibles.md) at 224 and left 99 others complete. Unloaded sites and clearing during the mission need separate checks. |
| Observed | [`PLAYER_MADE_PROGRESS`](../../../src/engine/ScmGameCommands.ts#L3131) | 187 | `MAIN@85659` | introCheckpoint.ts 45–56, 118–21 | [Two saves](collectibles.md) after earning all tags repeated the increment at MAIN 86280. The checkpoint retained stat 0 and lost the script guard. Check the caller before changing the shared increment. |
| Observed | [`CREATE_PICKUP`](../../../src/engine/ScmGameCommands.ts#L652) | 335 | `MAIN@56380` | H6735–40, WorldPickups.ts 211–41 | [The armour refill](collectibles.md) and station icon had both a preloaded row and an active script copy. Verify one instance per matching placement and type. |
| Observed | [`HAS_PICKUP_BEEN_COLLECTED`](../../../src/engine/ScmGameCommands.ts#L661) | 47 | `MAIN@83067` | ScmPickups.ts 72–81 | [Isolated reads](pickup-reports.json) remember a stale 21st report and merge two collections of a single regenerating pickup. Test both event histories before changing the storage model. |
| Control | [`GET_PERCENTAGE_TAGGED_IN_AREA`](../../../src/engine/ScmGameCommands.ts#L1992) | 13 | `13-SWEET1@496346` | M2619, nativeTagManager.ts 60–63 | A single loaded tag crossing from 224 to 232 [changed its area percentage](collectibles.md) from 0 to 100. The painted state at 255 is a separate threshold. |

## Trip Skip and controller input

[Vehicle input trials](movement.md) exercise the world callbacks after a staged car entry. All four offers share the same button reader. The site counts describe possible uses. None occur in the first five opening blocks.

| Evidence | Command and handler | Sites | First location | Related code | Finding and check |
|---|---|---:|---|---|---|
| Observed | [`SET_UP_SKIP`](../../../src/engine/ScmGameCommands.ts#L2127) | 12 | `23-DRUGS3@728803` | M2311, H5563 | D-pad Right leaves the offer open on both controller profiles. Y moves the car. |
| Observed | [`SET_UP_SKIP_AFTER_MISSION`](../../../src/engine/ScmGameCommands.ts#L2572) | 3 | `91-CASINO9@2230115` | M2312, H9764 | Check the right button while driving. The separate swimming case uses another input context. |
| Observed | [`SET_UP_SKIP_FOR_SPECIFIC_VEHICLE`](../../../src/engine/ScmGameCommands.ts#L2639) | 2 | `27-TWAR7@853516` | M2316, H5563 | Check acceptance using the actual allowed vehicle. Keep the restriction on other cars. |
| Observed | [`SET_UP_SKIP_FOR_VEHICLE_FINISHED_BY_SCRIPT`](../../../src/engine/ScmGameCommands.ts#L2771) | 1 | `27-TWAR7@853611` | M2317, H9764 | Check the initial button press separately from the script’s later fade. |
