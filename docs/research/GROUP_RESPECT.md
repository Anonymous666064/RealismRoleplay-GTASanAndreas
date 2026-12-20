# Recruitment capacity from native total respect

The browser kept an independent respect value starting at 40 out of 100. Group
capacity multiplied it by ten, giving five available followers regardless of
the native stat. Rival kills and turf rewards changed that separate value;
script writes, native kill penalties and restored stat storage did not.

CStats::FindMaxNumberOfGroupMembers (PC 0x559A50) reads STAT_TOTAL_RESPECT (64)
directly. It is distinct from STAT_RESPECT (68). Its thresholds are:

| Total respect | Maximum followers |
| --- | --- |
| Below 10 | 0 |
| 10 to below 60 | 2 |
| 60 to below 160 | 3 |
| 160 to below 330 | 4 |
| 330 to below 540 | 5 |
| 540 to below 800 | 6 |
| 800 and above | 7 |

Source: [Stats.cpp](https://github.com/gta-reversed/gta-reversed/blob/4281f82d8af83e14935ac84a69dfd1ceebb9f256/source/game_sa/Stats.cpp),
revision 4281f82d8af83e14935ac84a69dfd1ceebb9f256.
DisplayScriptStatUpdateMessage (0x55B980) also derives its gang-strength bar's
maximum from this function, capped by m_nScriptLimitToGangSize.

The existing threshold function now requires an explicit total-respect value.
Recruitment and making room for mission peds read the current SCM stat store
through WorldPedestrians.totalRespect. FIND_MAX_NUMBER_OF_GROUP_MEMBERS and
the gang-strength HUD bar read the same stat. No second respect store remains.
Without a stat provider an isolated crowd has zero total respect; recruitment
fixtures that need followers supply their own explicit value.

The recruitment adapter retains its script gang-size limit, city-unlocked
restriction and Recruit Anyone cheat handling. The script query returns the
respect-based capacity itself, before those recruitment restrictions. Kill
and turf callbacks still change native STAT_RESPECT through their existing
paths. This does not establish complete original recruitment tasks, group
scheduling or PC input/pose equivalence.

The PC handlers for `SET_MISSION_RESPECT_TOTAL` (0x478EA4) and
`AWARD_PLAYER_MISSION_RESPECT` (0x478ECB) write `STAT_RESPECT_MISSION_TOTAL`
(228) and increment `STAT_RESPECT_MISSION` (224), respectively. Both now use
the shared stat store, so `GET_INT_STAT` reads the configured total and earned
points.
[Handler reference](https://github.com/pedrokilo/ReSA/blob/d9b2031e99aaaa4ba991c63fdaa2c3c2117bb2e7/source/game_sa/Scripts/RunningScriptCommands2400To2499.cpp#L666-L676).

`CGameLogic::Update` now derives stat 64 each game frame from raw respect,
the earned share of mission respect, girlfriend and clothing respect, muscle,
cash, controlled turf above 20%, and the percentage of tags painted. The
calculation follows the PC float operation order, floors the mission divisor
at one, caps the cash contribution, and forces 1000 while Max Respect is on.
It writes the shared stat only when its whole-point value changes. The
notification tracker starts unset on a new runtime and uses the original
40-point threshold and near-zero cases; the HUD still suppresses notices
when updates are disabled, the pad just returned from the menu, widescreen
is on, or another help message or script menu is showing.

The territory fraction refreshes when the game frame's low byte is 56,
outside cutscenes. It excludes the root and zones without these gangs, and
counts the Families as controlling a zone when their strength ties the
combined rivals. Whole-world tag percentage rounds before truncating, so
29 of the 100 tags contribute 29%, not 28%.

PC references: [`CStats::UpdateRespectStat`](https://github.com/pedrokilo/ReSA/blob/d9b2031e99aaaa4ba991c63fdaa2c3c2117bb2e7/source/game_sa/Stats.cpp#L1738-L1796),
[arithmetic](https://github.com/pedrokilo/ReSA/blob/d9b2031e99aaaa4ba991c63fdaa2c3c2117bb2e7/source/game_sa/X87Math.cpp#L13408-L13457),
and [territory refresh and count](https://github.com/pedrokilo/ReSA/blob/d9b2031e99aaaa4ba991c63fdaa2c3c2117bb2e7/source/game_sa/GangWars.cpp#L999-L1006).
This does not add native stat-achievement messages or save fields for the
respect inputs that the browser's save format does not yet retain.

Unit checks cover the threshold boundaries, live ScmStats changes, the
distinction between stats 64 and 68, script/city limits and making room while
retaining mission members. The browser regression supplies eight loaded actors
as street candidates, retains actual recruitment/group callbacks and compares
the script query with recruit attempts at every boundary, after reducing
respect, with a script limit and away from Los Santos. A keyboard recruitment
test also raises mission respect and waits for the running game to derive the
script's capacity before recruiting.
