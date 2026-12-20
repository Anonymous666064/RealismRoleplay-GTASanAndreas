# One reward per location

December 15, 2026 · [Original failures](collectibles.md) · [Checked results](collectible-rechecks.json) · [Validation script](../../../scripts/research/check-collectibles.mjs)

After Tagging Up Turf, the old game could award completion halfway through a collection and pay for the same location again after a reload. The world loaded a row for each location before the script created another one there. [WorldPickups](../../../src/simulation/WorldPickups.ts#L208-L222) now associates the live handle with the existing location when category, type, model and position agree. The stable location ID owns the save and the cooldown. Collection reports still refer to the live handle.

## C01 and C02 · Two complete tours

Each Chrome profile started at the Tagging Up Turf milestone with $498, three passes and three progress points. The test placed the player at each original site and waited for the normal pickup update. It did not drive between locations. All 50 positions in each set were checked against the world count, script count and balance.

| Sample in each tour | Script count | Cash | Progress | Horseshoe luck |
|---|---:|---:|---:|---:|
| First location | 1/50 | $598 | 3 | 20 |
| Wait at 25 | 25/50 | $2,998 | 3 | 500 |
| Location 49 | 49/50 | $5,398 | 3 | 980 |
| Location 50, before MAIN polled | 50/50 | $105,498 | 3 | 1,000 |
| After MAIN polled | 50/50 | $105,498 | 4 | 1,000 |
| After two disc saves and reloads | 50/50 | $105,498 | 4 | 1,000 |

[PC pickup handling](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L598-L634) awards $100 at each site and $100,000 when count equals total. [The startup bridge](../../../src/main.ts#L6739-L6758) restores totals, counts and luck from the saved locations.

Four shorter profiles tested a first or last site, then an ordinary reload, a return to the same coordinates and two disc saves. Starting empty left $598 through every revisit. Starting with 49 saved IDs left $100,598. The last-site setup deliberately supplied the IDs without prior cash. No additional payment occurred.

## C03 · Completion after a reload

The last tag was painted from 224 to 232 with the original paint callback while 99 others were complete. A separate profile supplied all 50 snapshot IDs. Both moved from three progress points to four and stayed at four across two saves. Passes stayed at three and mission respect at nine.

The [opening save](../../../src/simulation/introCheckpoint.ts) records the script award separately from the item count. It recreates persistent rewards from MAIN without replaying the celebration or adding progress. The unit check exercises each flag independently. A complete set saved with no award flag can still earn its first point. Old saves that already contain excess money or progress lack reliable evidence of the correct amount and are left as recorded. Full restoration of relationship changes from oyster completion remains unverified.

## C04–C06 · Street pickups and script reports

* The street profile counted 47 active armour placements and four active information icons with no matching duplicate rows. The nearest armour pickup gave 100 once. After clearing armour away from the site, two immediate returns gave zero. The [cooldown test](../../../tests/pickup-collect.test.ts) also checks that the location can be used again after the delay.
* The player finished the station tutorial, saved inside the house, reloaded, used the exit and returned to the icon. Global 126 stayed set, no active icon remained and movement stayed enabled. On the initial visit, ANSWER still interrupted BUST messages while control was disabled. This prompt conflict remains open.
* [Script pickup reports](../../../src/engine/ScmPickups.ts#L70-L92) use a ring of 20 handles. MAIN's actual query at byte 92686 returned true once at 20 distinct events, false for the first handle at 21 and true twice for two reports of one regenerating pickup. Reinstating a previously collected location adds no event. Compare [PC capacity](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.h), [insertion](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L94-L97) and [consumption](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L561-L568).

## Reproduce

Use the local game assets and a fresh Vite process on port 5331. The measurement code temporarily observes the pickup class, so restarting Vite after edits avoids observing a stale module.

```sh
for kind in horseshoe oyster
do
  node scripts/research/collectible-checkpoint.mjs 5331 "$kind" tour --recheck
  node scripts/research/collectible-checkpoint.mjs 5331 "$kind" fresh --recheck
  node scripts/research/collectible-checkpoint.mjs 5331 "$kind" --recheck
done
node scripts/research/collectible-checkpoint.mjs 5331 paint --recheck
node scripts/research/collectible-checkpoint.mjs 5331 snapshot --recheck
node scripts/research/street-pickup.mjs 5331 armour --recheck
node scripts/research/street-pickup.mjs 5331 disc --recheck
node scripts/research/pickup-reports.mjs > artifacts/gameplay-audit/rechecks/reports.json
node scripts/research/check-collectibles.mjs
```
