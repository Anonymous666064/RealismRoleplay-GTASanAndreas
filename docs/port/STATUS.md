# Port status

The 2026-12-19 [static census](CENSUS.md) against gta-reversed `7beed6d04d` covers 1,570 commands at 416,669 sites.
It flags 27 authored commands, zero silent commands, zero skipped commands and zero stops.
The decoder excluded `aaa.scm` after an unknown opcode at offset zero.
The [engine scan](ENGINE_CENSUS.md) counts 1,759 cited functions among 8,143 reversed hooks.
[Script state](../research/SCRIPT_STATE.md), [campaign and world tests](../research/CAMPAIGN_AND_WORLD.md) and [pedestrian event history](../research/PED_EVENT_HISTORY.md) describe the scope of the fixes.

The gameplay sweep ran on 2026-10-11 with 480 seconds per mission.
INTRO2 and SWEET4 were refreshed on 2026-12-03 with the [assisted replays](README.md).
The SWEET4 row uses the run without health or wanted overrides. A later
[staged pursuit-to-finale pass](ROADMAP.md#sweet4-verified-pursuit-to-finale-checkpoint) does not replace that sweep result.

On 2026-12-05, the browser connected both save-menu commands in MAIN to the
checkpoint dialog. The pinned iOS executable opens the frontend at
`0x1001dabbc` and checks both the queued and active screens at `0x1001da3fc`.
The browser holds `PSAVE1` while the dialog is open. Confirming writes the
selected production slot and applies the save effects after the write succeeds.
Production has eight manual slots. Early story snapshots retain the supported
Sweet, Smoke and Loc branch counters independently. Later free-roam saves
can resume MAIN threads and globals using a versioned snapshot. The menu
still warns when only location and stats can be saved.
Closing the dialog releases the script to recreate the pickup and restore
the player and camera.
[Pinned iOS package](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a).

The iOS burglary access routine at `0x1001a9814` uses bit 12 to select doors
and sets or clears bit 14 on those doors. BURGJB now opens its 37 tagged doors
and closes them when time runs out. The browser regression starts the job
with the sub-mission key in a Boxville and checks all 376 door records.
POOL2's three co-op flag instructions now run in shared script state.
[Pool command evidence](../research/POOL_MATCH.md).

The published IDE room definitions now reach the streamed interior scene.
BURGJB's active-group query runs during entry, exit, and the indoor timer
expiry.
[Interior activation evidence](../research/CLOSEST_STEALABLE_OBJECT.md#burglary-interior-activation).

Per mission: what the static census flags, and what the headless sweep saw. **Reached** is the furthest instruction the mission thread was seen at, as a share of its block; **Skipped** counts the commands the census finds with no world member yet, which the game skips (a mission runs on without them); **Stops** counts those with no handler at all, where the thread would give up; **Stopped** names a command a mission thread gave up on or a page error; **Outcome** is the big message the mission printed (M_PASS* passed, M_FAIL failed); **Waiting** is where the autopilot could not take it further (a chase, a fight, a menu). See [the census](CENSUS.md) for every command and [README](README.md) for the pipeline.

| # | Mission | Authored | Silent | Skipped | Stops | Swept | Reached | Ended | Outcome | Stopped | Waiting on |
|---|---|---|---|---|---|---|---|---|---|---|---|
| MAIN | MAIN | 20 | 0 | 0 | 0 |  |  |  |  |  |  |
| player_parachute.scm | player_parachute.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| parachute.scm | parachute.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| bcesar2.scm | bcesar2.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| bcesar3.scm | bcesar3.scm | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| slot_machine.scm | slot_machine.scm | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| roulette.scm | roulette.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| otb_script.scm | otb_script.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| arcade.scm | arcade.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| vending_machine.scm | vending_machine.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| food_vendor.scm | food_vendor.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| gates_script.scm | gates_script.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| gymbike.scm | gymbike.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| gymbench.scm | gymbench.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| gymtread.scm | gymtread.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| gymdumb.scm | gymdumb.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| basketb.scm | basketb.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| vidpok.scm | vidpok.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| blackj.scm | blackj.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| wheelo.scm | wheelo.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| dealer.scm | dealer.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| home_brains.scm | home_brains.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| pool_script.scm | pool_script.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| lowr_cont.scm | lowr_cont.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| burg_brains.scm | burg_brains.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| gf_meeting.scm | gf_meeting.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| gf_date.scm | gf_date.scm | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| gf_sex.scm | gf_sex.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| casino_ambience.scm | casino_ambience.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| bar_ambience.scm | bar_ambience.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| foodbrains.scm | foodbrains.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| otb_ambience.scm | otb_ambience.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| strip_ambience.scm | strip_ambience.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| planes.scm | planes.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| trains.scm | trains.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| zero_ambience.scm | zero_ambience.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| dance.scm | dance.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| shopkeeper.scm | shopkeeper.scm | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| customer_panic.scm | customer_panic.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| bar_staff.scm | bar_staff.scm | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| bouncer.scm | bouncer.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| otb_staff.scm | otb_staff.scm | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| pchair.scm | pchair.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| pcustom.scm | pcustom.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| otbwtch.scm | otbwtch.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| otbslp.scm | otbslp.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| otbtill.scm | otbtill.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| fboothr.scm | fboothr.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| fboothl.scm | fboothl.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| barguy.scm | barguy.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| pedroul.scm | pedroul.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| pedcard.scm | pedcard.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| pedslot.scm | pedslot.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| dancer.scm | dancer.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| stripw.scm | stripw.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| stripm.scm | stripm.scm | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| browse.scm | browse.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| copsit.scm | copsit.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| coplook.scm | coplook.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| ticket.scm | ticket.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| shopper.scm | shopper.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| ammu.scm | ammu.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| tattoo.scm | tattoo.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| barber.scm | barber.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| wardrobe.scm | wardrobe.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| clothes.scm | clothes.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| junkfud.scm | junkfud.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| carmod1.scm | carmod1.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| crane1.scm | crane1.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| crane2.scm | crane2.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| crane3.scm | crane3.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| carpark1.scm | carpark1.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| impound.scm | impound.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| valet.scm | valet.scm | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| photo.scm | photo.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| prisonr.scm | prisonr.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| camera.scm | camera.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| debt.scm | debt.scm | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| hotdog.scm | hotdog.scm | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 0 | INITIAL | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 1 | INITIL2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 2 | INTRO | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 3 | NONE | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 4 | DUAL | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 5 | SHTR | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 6 | GRAV | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 7 | OTB | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 8 | POOL2 | 5 | 0 | 0 | 0 |  |  |  |  |  |  |
| 9 | LOWR | 5 | 0 | 0 | 0 |  |  |  |  |  |  |
| 10 | ZERO5 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 11 | INTRO1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 12 | INTRO2 | 0 | 0 | 0 | 0 | yes | 81.4% | yes | passed |  |  |
| 13 | SWEET1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 14 | SWEET1B | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 15 | SWEET3 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 16 | SWEET2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 17 | SWEET4 | 0 | 0 | 0 | 0 | yes | 43.4% | yes | failed |  |  |
| 18 | HOODS5 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 19 | SWEET6 | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| 20 | SWEET7 | 8 | 0 | 0 | 0 |  |  |  |  |  |  |
| 21 | CRASH4 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 22 | CRASH1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 23 | DRUGS3 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 24 | GUNS1 | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 25 | RYDER3 | 5 | 0 | 0 | 0 |  |  |  |  |  |  |
| 26 | RYDER2 | 15 | 0 | 0 | 0 |  |  |  |  |  |  |
| 27 | TWAR7 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 28 | SMOKE2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 29 | SMOKE3 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 30 | DRUGS1 | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 31 | MUSIC1 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 32 | MUSIC2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 33 | MUSIC3 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 34 | MUSIC5 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 35 | CPRACE | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 36 | CESAR1 | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| 37 | DRUGS4 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 38 | LA1FIN2 | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| 39 | BCRASH1 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 40 | CATALIN | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 41 | CAT1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 42 | CAT2 | 10 | 0 | 0 | 0 |  |  |  |  |  |  |
| 43 | CAT3 | 7 | 0 | 0 | 0 |  |  |  |  |  |  |
| 44 | CAT4 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 45 | CATCUT | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 46 | TRUTH1 | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 47 | TRUTH2 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 48 | BCESAR4 | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| 49 | GARAG1 | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| 50 | DECON | 7 | 0 | 0 | 0 |  |  |  |  |  |  |
| 51 | SCRASH3 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 52 | SCRASH2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 53 | WUZI1 | 5 | 0 | 0 | 0 |  |  |  |  |  |  |
| 54 | FARLIE4 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 55 | DRIV6 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 56 | WUZI2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 57 | WUZI5 | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 58 | SYN1 | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 59 | SYN2 | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| 60 | SYN3 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 61 | SYND4 | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 62 | SYN6 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 63 | SYN7 | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| 64 | SYN5 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 65 | DRIV2 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 66 | DRIV3 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 67 | STEAL1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 68 | STEAL2 | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| 69 | STEAL4 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 70 | STEAL5 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 71 | DSKOOL | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| 72 | ZERO1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 73 | ZERO2 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 74 | ZERO4 | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| 75 | TORENO1 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 76 | TORENO2 | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| 77 | DES3 | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| 78 | DESERT4 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 79 | DESERT6 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 80 | DESERT9 | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 81 | MAF4 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 82 | DES10 | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 83 | DESERT5 | 16 | 0 | 0 | 0 |  |  |  |  |  |  |
| 84 | CASINO1 | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 85 | CASINO2 | 9 | 0 | 0 | 0 |  |  |  |  |  |  |
| 86 | CASINO3 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 87 | CASINO7 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 88 | CASINO4 | 8 | 0 | 0 | 0 |  |  |  |  |  |  |
| 89 | CASINO5 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 90 | CASINO6 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 91 | CASINO9 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 92 | CASIN10 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 93 | VCRASH1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 94 | VCR2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 95 | DOC2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 96 | HEIST1 | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 97 | HEIST3 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 98 | HEIST2 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 99 | HEIST4 | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 100 | HEIST5 | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 101 | HEIST9 | 12 | 0 | 0 | 0 |  |  |  |  |  |  |
| 102 | MANSIO1 | 1 | 0 | 0 | 0 |  |  |  |  |  |  |
| 103 | MANSIO2 | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 104 | MANSIO3 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 105 | MANSON5 | 12 | 0 | 0 | 0 |  |  |  |  |  |  |
| 106 | GROVE1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 107 | GROVE2 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 108 | RIOT1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 109 | RIOT2 | 14 | 0 | 0 | 0 |  |  |  |  |  |  |
| 110 | FINALEA | 4 | 0 | 0 | 0 |  |  |  |  |  |  |
| 111 | FINALEB | 31 | 0 | 0 | 0 |  |  |  |  |  |  |
| 112 | FINALEC | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 113 | SHRANGE | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 114 | GYMLS | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 115 | GYMSF | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 116 | GYMLV | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 117 | TRUCK | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 118 | QUARRY | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 119 | BOAT | 6 | 0 | 0 | 0 |  |  |  |  |  |  |
| 120 | BSKOOL | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 121 | TAXIODD | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 122 | AMBULAN | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 123 | FIRETRU | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 124 | COPCAR | 3 | 0 | 0 | 0 |  |  |  |  |  |  |
| 125 | BURGJB | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 126 | FREIGHT | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 127 | PIMP | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 128 | BLOOD | 2 | 0 | 0 | 0 |  |  |  |  |  |  |
| 129 | KICKSTA | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 130 | TRIA | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 131 | BCOUR | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 132 | MTBIKER | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 133 | STUNT | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| 134 | BUYPRO1 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |

## Next up

The [static queue](CENSUS.md) has no remaining commands with reversed handlers.
Exercise real late-game saves with persistent entity references, additional
population object classes and train passengers. Check the remaining 27 authored
handlers against executable evidence as it becomes available.
