# Pickups and progress after Tagging Up Turf

[Audit overview](README.md) · [Opening missions](opening.md) · [Fourteen profiles and street pickup samples](collectible-traces.json)

[Opening mission cleanup](opening.md#o21--money-left-behind-by-mission-cleanup) leaves both script-created money and dropped cash collectible after an area clear.

**December 15 update** · See [rechecks for C01–C06](collectible-rechecks.md). The findings below describe the original build.

**One location can pay twice.** In two separate runs, I visited all 50 horseshoes and all 50 oysters, starting each collection empty. Both times the game credited completion at 25 locations and paid a total of $210,000 by location 50. The [PC pickup routines](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L598-L632) give $100 per item and $100,000 at completion, or $105,000 for 50.

The browser ran revision `355ac3c` with the story checkpoint staged after Tagging Up Turf. Each profile began with $498, three passes, three progress points and nine mission respect. The probe moved the player to the actual items. The game handled contact, cash, stats, script checks and saving. The runs test pickup and checkpoint behavior. They skip travel and do not establish when a player could reach every location unaided.

## C01 · High · Two live pickups at each location

Both tours produced these numbers. The world count is the number of collected locations still represented in the pickup list. The script reads a separate stat, 241 for horseshoes or 243 for oysters.

| Sample | World count | Script count | Balance | Progress | Horseshoe luck |
|---|---:|---:|---:|---:|---:|
| Before visiting | 0 | 0 | $498 | 3 | 0 |
| First location | 1 | 2 | $698 | 3 | 40 |
| Location 25, immediately | 25 | 50 | $5,498 | 3 | 1,000 |
| After waiting at 25 | 25 | 50 | $5,498 | 4 | 1,000 |
| Location 49 | 49 | 98 | $10,298 | 4 | 1,000 |
| Location 50 | 50 | 100 | $210,498 | 4 | 1,000 |
| After saving and reloading | 50 | 0 | $210,498 | 4 | 0 |

The [script index](sites.tsv) contains exactly 50 creation instructions for each set in INITIAL. [The asset reader](../../../src/assets/scmPickups.ts#L37-L69) loads those positions in advance. [Startup](../../../src/main.ts#L8894-L8896) installs them, then [live script processing](../../../src/main.ts#L6713-L6742) generates them again as handles. [WorldPickups.generate](../../../src/simulation/WorldPickups.ts#L211-L242) merges matching snapshots and handles some other special cases. It appends another row for horseshoes and oysters. Before collecting anything the probe found **50 enabled pairs per set**, each pair sharing the same category and exact position.

[Collection](../../../src/simulation/WorldPickups.ts#L375-L381) pays for each row, increments the script stat and checks whether the world count has reached or exceeded 50. The [generated row disappears](../../../src/simulation/WorldPickups.ts#L449-L464) after payment. At location 50, both payments included the completion bonus in these runs. This outcome can depend on the order of the two pickup updates.

MAIN waits three seconds between checks. At file offsets 85629–85659 and 85893–85923 it tests for **exactly** 50, then increments progress. Both tours waited after site 25. Both completion flags changed to 1 there. If the counter exceeds 50 before the check, the equality can be missed. That timing risk needs a separate replay.

## C02 · High · Reloading restores cash and reopens collected sites

| Setup, tested separately for each set | First visit | Reload and revisit the same spot | Distinct sites after revisit |
|---|---:|---:|---:|
| Empty | +$200 | +$100 | 1 |
| 49 saved location IDs, last site open | +$200,200 | +$100,100 | 50 |

The short runs used the nearest site to the starting checkpoint in each set. They reloaded the page after the automatic save, then revisited the identical coordinates. They also completed two Johnson house save and reload cycles. The last-site tests seeded the 49 IDs only. The independent tours above earned every location.

[Save and load](../../../src/simulation/Progression.ts#L188-L194) preserve placement IDs. [The pickup constructor](../../../src/simulation/WorldPickups.ts#L90-L108) discards temporary script IDs, as required when handles can be reused. The static row remains disabled. The new live row starts enabled. In both tours the slot held 100 IDs after the first save and 50 after the second, with all 50 distinct locations still counted.

[Startup restores snapshot counts](../../../src/main.ts#L6713-L6719). On both completed tours, the equivalent horseshoe or oyster stat reset to zero. Total stats 242 and 244 stayed zero even with 50 known locations. Horseshoe luck also fell from 1,000 to zero. The [PC stats implementation](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L714-L739) saves and reloads both stat arrays.

**Acceptance check.** Link live handles to stable placement IDs. Require one count and $100 at site 1, 500 luck and no award at site 25 for horseshoes, and one $100,000 bonus at site 50. Verify 50/50 in both counters and no new payment after a reload. Keep temporary handles out of durable saves.

## C03 · High · Completed tags and snapshots earn progress again

| Profile | Before first save | First reload | Second reload |
|---|---:|---:|---:|
| Zero tags | 3 | 3 | 3 |
| 50 tags at alpha 228 and 50 at 229 | 3 | 3 | 3 |
| 99 complete and one at 224 | 3 | 3 | 3 |
| Same 99, then finish the last tag with the area callback | 4 | 5 | 6 |
| Same 99, one paint increment from 224 to 232 | 4 | 5 | 6 |
| Same 99, four paint increments from 224 to 255 | 4 | 5 | 6 |
| All 100 preset | 4 | 5 | 6 |
| All 50 snapshot IDs preset | 4 | 5 | 6 |

Values are progress points. Passes stayed at three and mission respect stayed at nine. The 228/229 control consistently counted 50, matching the [strict paint threshold](../../../src/world/nativeTagManager.ts#L1-L3). In the area test near (2422.9, −1682.3), the probe used the [area callback](../../../src/simulation/ScmMission.ts#L2618-L2624) used by SWEET1. It did not write a reward or completion flag. The snapshot setup tests restoration only. No camera input was staged.

The two paint runs used the [live paint callback](../../../src/main.ts#L3911-L3916) at one tag. At 224, its small test rectangle returned 0%. At 232, 240 and 248, the rectangle returned 100% and the callback returned `discovered`. At 255 it returned `painted`. Stopping at 232 and saving preserved that exact value through both reloads. This confirms the [PC area rule](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TagManager.cpp#L96-L107). Neither probe tested aiming or sound playback.

After each reload, the loaded progress value was correct. The completion flag was initially zero. Within five simulation seconds MAIN set it back to one and added a point. The help text repeated as `TAG_100` or `FOTO100`. The script checks at 86059 and 86239 use global indices 1518 and 1519. The increments occur at 86103 and 86280. Both route through [PLAYER_MADE_PROGRESS](../../../src/engine/ScmGameCommands.ts#L3131).

[The checkpoint](../../../src/simulation/introCheckpoint.ts#L45-L56) keeps accumulated progress. [Restoration](../../../src/simulation/introCheckpoint.ts#L118-L126) does not restore these two flags. The PC reference saves [paint levels](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/TagManager.cpp#L231-L254) separately from the script globals it [writes](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1262-L1275) and [reads](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Scripts/TheScripts.cpp#L1115-L1129).

**Acceptance check.** Save immediately before the first award and immediately after it. The former must still grant once. The latter must retain the award without repeating the progress increment or help. Preserve persistent benefits independently. Inferring completion solely from a count of 100 would skip an earned but pending award.

## C04 · Medium · A second armour refill before the cooldown expires

At (2543, −1625, 12) near the Johnson house, both INITIAL and script handle 457 had a visible type 15 pickup. The first visit gave 100 armour and left the second copy visible. After moving away and setting armour to zero to simulate loss, the second visit restored 100 again. The two cooldown deadlines were 41.300 and 43.733 seconds. A third visit at 12.467 seconds gave zero. The [web timer](../../../src/simulation/WorldPickups.ts#L17) agrees with the [PC 36-second delay](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickup.cpp#L479-L494). The copies keep separate timers.

All 47 armour placements had a matching enabled pair. Only the nearest site was tested for payment. Four information icons also had duplicate rows. The station icon is tested below. The other three still need individual checks. The same check found zero pairs for save discs, revenue and both property categories. A regression should assert one rendered pickup, one refill and a shared cooldown after the first visit.

## C05 · Medium · The station tutorial returns after saving

In [two independent profiles](station-tutorial.json), visit the information icon at (1550.625, −1675.375, 15). Let all four messages finish. In one profile revisit before reloading, then reload the automatically saved state. In the second, use the Johnson house disc, reload indoors and leave through the front door. Both profiles had zero arrests throughout.

| Point in the test | Script global 126 | Enabled rows at the icon |
|---|---:|---|
| New profile | 0 | Two |
| Tutorial complete | 1 | None |
| Same session revisit | 1 | None |
| Reload, before returning to the icon | 0 | One script row |
| After returning and waiting | 1 | None |

The original placement ID survived both reloads. The explicit save already showed the lost flag before CJ left the house. MAIN recreates the pickup at 56428 and reads its collection report at 92686. It disables control at 92714 and sets the completion flag at 92878. The [shared save helper](../../../scripts/research/audit-safehouse.mjs) changes the player's position to reach the disc and door. It does not write tutorial state.

In the disc replay after reload, movement was disabled at the 14.766-second sample and had returned by 46.949 seconds. [The recovery comparison](recovery.md) verifies the expected 32-second first viewing. The defect is having to watch it again. Retain the completed flag and prevent the live script from recreating a used one-time icon. Test the other information icons separately.

**Prompt conflict.** In both profiles, before and after reloading, each of the four tutorial messages was replaced by `ANSWER` while movement was disabled. In the disc replay after reload, the first BUST_4 sample was at 39.050 seconds and the phone prompt was already active at 39.649. MAIN uses the same help channel for the tutorial and its phone requests at 191991 and 192388. [Both handlers](../../../src/engine/ScmGameCommands.ts#L459-L469) write [one message](../../../src/engine/ScmMessages.ts#L128-L155). These are sampled HUD keys. A [shared PC help slot](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Hud.cpp#L208-L232) also exists, so whether this interruption differs from PC play is still open.

## C06 · Script event history differs at two boundaries

[An isolated probe](../../../scripts/research/pickup-reports.mjs) runs the actual five-byte MAIN query at 92686 against the web pickup pool. It feeds collection events directly, without waiting for item regeneration. It then asks about the first handle three times. [Recorded results](pickup-reports.json) cover the following histories.

| Events before the first read | Web replies | Expected from PC storage |
|---|---|---|
| One collection | Yes, no, no | Yes, no, no |
| 20 distinct handles | Yes, no, no | Yes, no, no |
| 21 distinct handles | Yes, no, no | No, no, no |
| Two reports for one regenerating handle | Yes, no, no | Yes, yes, no |

[ScmPickups](../../../src/engine/ScmPickups.ts#L72-L82) stores a single unread flag on each record. The PC implementation uses [20 entries](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.h#L19), [wraps the write index](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L94-L97) and [clears one match on read](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Pickups.cpp#L561-L568). These expectations are source-derived. The game has 47 query sites. No specific mission failure has been traced to the differing histories.

## Reproduce

Start Vite with the project's local game assets available. Each command opens a fresh browser profile. The [collection probe](../../../scripts/research/collectible-checkpoint.mjs) uses the normal save dialog twice. The [street probe](../../../scripts/research/street-pickup.mjs) changes armour between contacts in its default mode. Its two information-icon modes only stage travel. Both inspect the live pickup list only during synchronous samples and restore the original method immediately.

~~~sh
for mode in zero partial one-short finish paint paint-full all snapshot horseshoe oyster
do
  node scripts/research/collectible-checkpoint.mjs 5331 "$mode"
done
for mode in horseshoe oyster
do
  node scripts/research/collectible-checkpoint.mjs 5331 "$mode" fresh
  node scripts/research/collectible-checkpoint.mjs 5331 "$mode" tour
done
node scripts/research/street-pickup.mjs 5331
node scripts/research/street-pickup.mjs 5331 info
node scripts/research/street-pickup.mjs 5331 disc
node scripts/research/pickup-reports.mjs
~~~

Use port 5331 or replace it with the server's port. Full samples go to `artifacts/gameplay-audit/`. In the [published evidence](collectible-traces.json), `stored` counts serialized IDs, `count` is the world count, `stat` is the script count and `dupes` counts enabled pairs. `slot` is saved progress. Street summaries give enabled rows followed by pairs. Each page has its own clock.
