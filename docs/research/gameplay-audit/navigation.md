# Ryder and shop navigation

This report describes the baseline build. See [opening rechecks](opening-rechecks.md) and [the phone map replays](chase-map.md) for subsequent changes and unresolved cases.

[Audit overview](README.md) · [Opening missions](opening.md) · [Map captures and isolated cases](interior-radar.json)

## R01 · Both Ryder objectives give the wrong directions outdoors

**High impact for a first playthrough.** In a live assisted run of mission 12 with control enabled, the map received the barber target 2,431 units from CJ when he was already within eight units of the door. The pizza shop was southeast of CJ. Its marker pointed northwest. Both heights indicated a destination far above street level.

| Objective | Sample time | CJ to door | CJ to map target | Height above CJ | Door to map target | Door to target using PC formula |
|---|---:|---:|---:|---:|---:|---:|
| Barber, door 19 | 89.05 s | 7.57 | 2,431.04 | 987.68 | 2,427.57 | 2.51 |
| Pizza, door 21 | 144.77 s | 28.26 | 2,393.07 | 987.00 | 2,418.59 | 12.86 |

Distances are horizontal world units except the height column. Times are sampled simulation time. The last column applies the reference calculation to the same assets, without running a PC executable. Inside the shops the live distances to the corresponding raw targets were 0.57 and 9.36 units. Both were within one unit of CJ vertically. The captured data are the actual inputs to the map. The drawing behavior follows from the renderer.

1. In INTRO2 the barber marker is added at file byte 481134 and associated at 481154. The pizza pair is at 484522 and 484542. [The command](../../../src/engine/ScmGameCommands.ts#L1527) and [world lookup](../../../src/simulation/ScmMission.ts#L2567) retain the right entrance index in [the radar trace](../../../src/engine/ScmRadar.ts#L86).
2. [The web radar list](../../../src/simulation/ScmMission.ts#L5355) uses [the original point](../../../src/simulation/ScmMission.ts#L5409) without applying the entrance. [The host](../../../src/main.ts#L6959) forwards the list. The [full map](../../../src/ui/NativeMap.ts#L190) projects that position. The [minimap](../../../src/ui/NativeMap.ts#L306) limits it to the rim and uses an upward triangle above two units.
3. The [PC trace](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L2177-L2196) applies the [entrance transform](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/EntryExit.cpp#L130-L139) before projection. When the linked destination is an interior, add the entrance center and subtract the linked exit from the target. [Height](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L1697-L1709) also uses the transformed point. The two outdoor targets become approximately (2072.874, −1792.346, 12.673) and (2105.868, −1793.639, 12.814).
4. [The sweep bot](../../../tests/browser/missionBot.ts#L1073) uses [the door when outside](../../../tests/browser/missionBot.ts#L1488). It can complete both visits without following the player's map.

**Scope.** Of 100 calls to `SET_BLIP_ENTRY_EXIT`, six are in MAIN and 94 are in numbered blocks. A separate probe loaded 376 entrances, used a fresh mission per case and ran 45 adjacent instruction pairs with matching handles. These covered 34 literal coordinate targets, two CRASH1 targets set by the preceding local assignments and nine contact targets initialized from MAIN and INITIAL. All 45 returned the raw position and differed from the PC projection. At the door, 42 differed in elevation from the player by over 500 units. Six had over 1,000 units of horizontal error against the PC formula, two in Ryder and four in mission 96. These are call sites, not independent defects. The remaining 55 are indexed under `other`. In 39 cases the prior command was a character marker or its display change, including three in Cleaning the Hood at 520560, 520693 and 521067. Another 12 followed pickup, object or vehicle markers. Four followed other instructions. [Entity drawing in the PC reference](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L160) is unreversed. These 55 need separate checks.

**Regression check.** Keep the raw script target intact. Compare the point and height sent to both maps outdoors, inside the destination, in another interior and after exiting. Include a linked door, an unlinked one and a normal exterior coordinate. Preserve each target's offset from the door. Have a player follow the visible directions without the bot's door lookup.

## R02 · Contact markers survive the mission flag in the map list

**Isolated reproduction.** All nine contact pairs, using sprite IDs 25, 44 or 52, yielded one 2D blip and one 3D cylinder before setting the declared mission flag. With the flag set, the cylinder count went to zero and the map list still contained one item in every case. The [3D check](../../../src/simulation/ScmMission.ts#L5402) has no counterpart in [the 2D list](../../../src/simulation/ScmMission.ts#L5355). The [PC drawing routine](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Radar.cpp#L1664-L1677) skips contact points while on a mission.

Test starting and finishing an unrelated mission with a contact in a revealed zone. Verify that the contact disappears from both maps and the world, then returns if still active. Check that ordinary objective blips remain. Script cleanup and sprite filters can independently hide contacts. This probe does not establish that every one of those icons is visible during a full mission.

## Reproduction

Use the audited checkout with published assets. Run the isolated probe from the repository root. For the live run start Vite on port 5331, then run the second command.

~~~sh
node scripts/research/interior-radar.mjs
SWEEP_SECONDS=470 node scripts/research/ryder-counter.mjs 5331 radar
~~~

[The isolated probe](../../../scripts/research/interior-radar.mjs) saves `artifacts/gameplay-audit/interior-radar.json`. [The live probe](../../../scripts/research/ryder-counter.mjs) forwards the map setter, records matches to raw targets and writes screenshots and samples under `artifacts/counter-radar/`. The linked evidence combines the isolated output with the four live samples. In the live samples native north is the negative of the map's z coordinate. Matching on raw coordinates detects this specific bug. A missing capture alone cannot prove a correction. The live probe also checks the [$51 purchase boundary](basics.md) independently of marker placement.
