# What survives a save in the opening missions

[Territory and checkpoint checks](territory-checkpoints.md) cover the opening radar, mission cleanup and saves through Reuniting the Families.

[The CRASH recheck](crash-checkpoints.md) extends the opening checkpoint through Burning Desire and Gray Imports.

December 15, 2026 · [Original findings](README.md) · [Before and after values](shop-rechecks.json) · [Opening replays](opening-rechecks.md)

## Ryder and Tagging Up Turf

The original [O14 comparison](opening.md#saving-after-ryder-and-after-tagging-up-turf) showed the player paying for a haircut and losing it after reload. Both paths now retain the purchase, equipped style and spending counters. The next mission also starts from its contact.

| Saved after | Balance | Passes | Mission respect | Next mission launched |
|---|---:|---:|---:|---|
| Ryder | $298 | 2 | 6 | Tagging Up Turf |
| Tagging Up Turf | $498 | 3 | 9 | Cleaning the Hood |

Both profiles started at Ryder with $350 and the prior story milestone supplied. The [browser sweep](../../../tests/browser/mission-sweep.spec.ts#L213-L252) drives and selects the menu choices, positions the player at the house and save disc, and checks state after the page reloads. The mission reports recorded zero travel teleports and no omitted instructions. The driver can skip scenes. These runs do not establish that a player can finish the entire opening unassisted.

In both saves, hair texture 35494100, both owned keys, $50 for hair, $2 for food, $52 total, one meal and 50 clothing respect survived. On the longer run the driver veered into the drainage channel on the first trip to the tags. It got back to street level on its own. A pass can still conceal a poor driving route. A manual replay is needed to separate steering by the test driver from car physics and route selection.

### S01–S03 · Keeping the receipt separate from the outfit

The [shop checkpoint](../../../src/simulation/shoppingCheckpoint.ts) stores purchased keys, equipped textures and models, price changes and cumulative counters. [The catalog](../../../src/engine/ScmShopping.ts#L86-L129) resolves owned keys after the price file arrives. Loading never buys the items again. Earlier saves remain readable. Items already lost by an older save cannot be recovered from the cash balance.

* A [late catalog test](../../../tests/browser/safehouse-save-flow.spec.ts#L722) held the data request through reload. The game kept $730 from a staged $1,000, all three owned items, the equipped keys and seven counters. After release the vest appeared in the wardrobe with the modified price of $23.
* [Separate unit cases](../../../tests/shopping-checkpoint.test.ts) cover buying a meal twice, owning two shirts while wearing one, another save before the catalog arrives and malformed optional data.
* Visual appearance is still incomplete. [Player rebuilding](../../../src/main.ts#L1477-L1496) uses the classic appearance and body proportions. Persisted hair, tattoo and clothing keys do not prove that the corresponding models render.

## Calls, race and rewards

The [checkpoint probe](../../../scripts/research/gameplay-audit.mjs) used three clean browser profiles. It set specific mission counters, purchases and reward flags, then saved at the house and reloaded. The staged results test the save boundary. They do not certify earning every reward or finishing the race.

| Finding | Observed after the changes |
|---|---|
| S04 and S05 | Both player abilities, 150 armour capacity and the two side job flags survived. [Mission rewards](../../../src/simulation/Progression.ts#L246-L263) also preserve fast reload. A separate test left a temporary cheat off after loading. |
| S06 | The Running Dog failure flag at byte 116 stayed set, including in an isolated case at Smoke progress 1. Receipt of a later call still depends on the other script conditions. |
| S07 | On all three loads the first sampled height was within 0.001 of the local floor. [The delayed interior test](../../../tests/browser/interior-save.spec.ts) separately checks the first fully visible frame and the unavailable interior fallback. |
| S08 | The writer rejects balances outside the existing reader range of −9,999,999 through 999,999,999 before replacing a slot. Both endpoints round-trip. The extreme values are synthetic. |
| S09 | Before the race, the invitation restored one César thread and a sprite 13 map icon. After the win, it restored neither. Both saves retained the CRASH contact, its sprite 16 icon, and three short-range gym markers. |
| V01 | [Two taxi models](../../../tests/browser/taxi-reward.spec.ts) received 101 boosts with the earned flag active and the player driving. Empty cars, driving with the flag off and a regular car with it on received none. The horn jump uses the same eligibility test. Jump feel and the gameplay effect of the other side job flag still need verification. |

[Opening checkpoint reconstruction](../../../src/simulation/introCheckpoint.ts) saves named one-time events. MAIN normally starts contacts and creates markers as calls are answered. Restoring the flag alone would suppress that work. The loader now creates fresh handles for open contacts, restores gym access and keeps the winning branch closed. [The tests](../../../tests/progression.test.ts) include the lost race, an unanswered call and a premature flag on an earlier save. The separate check of six story globals still passes across 330 synthetic combinations. A nonzero CRASH counter or Sweet progress above seven still exceeds this checkpoint format.

The PC implementation saves [player abilities](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/PlayerInfo.h#L150-L208) and [two job flags](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/SimpleVariablesSaveStructure.cpp#L95-L99). [Vehicle control](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Entity/Vehicle/Automobile.cpp#L420-L430) applies the reward to a player driving a Taxi or Cabbie. Script byte offsets refer to this project's local script, independent of the PC source line numbers.

## Repeat after the mission start changes

The [second pair of replays](shop-rechecks.json) passed the same purchase, reload and next-contact checks. Both reached the expected pass counts and balances. The two Ryder runs took 582 and 496 driver samples respectively. These checks used the same assisted setup described above.

**Terrain issue reproduced.** [The scripted rooftop placement](tagging-rechecks.md#the-rooftop-warning) overlapped two walls. The keyboard approach cleared both. During Tagging Up Turf, between samples 452 and 460, the player was on foot near (2401, −1552, 28) with input disabled. The terrain loader reported that the new terrain obstructed the player and installed it without confirming support. The mission continued. This warning alone does not establish visible clipping or explain the earlier BMX obstruction.

## Run the checks

Run the browser probes with the local assets available. The audit script expects a development server on the given port. Playwright starts a separate server. The assisted sweeps take several minutes each.

```sh
node scripts/research/gameplay-audit.mjs --logic
node scripts/research/gameplay-audit.mjs 5331 --checkpoints
PW_PORT=5360 npx playwright test tests/browser/{interior-save,taxi-reward,safehouse-save-flow}.spec.ts --workers=1 --retries=0
PW_PORT=5358 SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
PW_PORT=5357 SWEEP_VERIFY_EARLY_SWEET_CHAIN=1 SWEEP_SAVE_SWEET1=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
```
