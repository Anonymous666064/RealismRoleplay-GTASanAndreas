# Early shops and player progression

[Shop 01 and Shop 02 are fixed](food-menus.md#shop-01-and-shop-02-are-fixed). The recheck includes the first meal in Ryder and a health upgrade after reload.

[Compact phone rechecks](compact-controls.md) cover overlapping controls, two rides to Ryder and five barber visits. Shop 03 is fixed. [The Shop 04 recheck](barber-rendering.md) covers the new visual styles and the Ryder save.

These results describe the baseline web build in [the audit](README.md). [Selected observations](shops.json) include balances, health, hunger, spending, hair keys, resource digests and mobile counter values. The Chrome runs used a fresh profile for each condition and ended the opening mission through the test helper. They placed the player at an entrance or counter and staged health and money. They test individual shop interactions outside the story sequence.

## Shop 01 · A small meal restores health without delaying hunger

After advancing the clock to 47 hours without food, the $2 chicken meal debited the player and raised health from 50 to 70. The hunger clock remained at 47. Five more hourly steps left 125 fat, down from 200, matching the no-meal control. The $5 meal left 90 health and the same clock. A $10 meal that filled the health bar reset the clock and gave 10 fat.

[Web stat handling](../../../src/engine/ScmGameState.ts#L136-L142) only calls the hunger reset when the health gap is filled. The [PC reconstruction](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L569-L581) also computes a partial adjustment without storing it. For the same 20-point meal at 50 health, the isolated mobile routine recorded 36 hours. **This is a mobile difference.** Decide which behavior to target before changing partial meals.

## Shop 02 · Repeated healing never raises the maximum health stat

In two separate trials, health was set to 50 before each of 26 purchases worth 40 health apiece. These trials called the [shopping function](../../../src/engine/ScmShopping.ts#L198-L221) directly to isolate progression from the restaurant's overeating limit. The web stat stayed at 569 for both regular and healthy food. In the mobile routine, 25 meals gave 1,000 points of credit and the next increased stat 24 from 569 to 589, displayed a stat update and reset credit. A full-health meal gave no credit in that routine. The [PC counter](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Stats.cpp#L695-L703) also uses a strict greater-than comparison, although its caller passes the raw amount. Test overflow and fractional health separately before deciding how much to count.

## Shop 03 · Cancelled previews stayed equipped until the restore fix

The initial hair texture key was 338913607. Leaving before preview preserved it. Previewing and cancelling, or trying the same style without money, left 35494100 equipped without spending. Paying $50 produced that same key, and paying $100 produced 1164319867. The script stores the outfit at byte 2728, previews at 5150 and requests the model rebuild at 5164. The original [restore handler](../../../src/engine/ScmClothes.ts#L60-L80) only dropped the stored-state flag, consistent with [the PC function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Shopping.cpp#L713-L718). The [updated implementation and five replays](compact-controls.md#shop-03-is-fixed) show that cancellation now restores the saved keys.

## Shop 04 · Before the renderer update, only the ledger changed

All five visits had identical hashes of the mesh positions, UVs and indices (62,404 bytes) and sampled texture maps (475,136 bytes) from the player root. The old rebuild check compared fat and muscle, while [the PC rebuild](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Clothes.cpp#L194-L207) accounts for clothing. The later body-change control timed out in these runs. [The repeat test](compact-controls.md#shop-04-remains-visually-open) now detects body changes and still finds no visual change after buying a haircut. Treat the hash result as evidence about the sampled resources. A separate rendering check still needs to establish the final appearance across all player models.

## Reproduction

With the local game served on port 5331, use [food-gameplay.mjs](../../../scripts/research/food-gameplay.mjs) with arguments `5331 clockMeal`, then repeat with `clockControl`, `cursor`, `menuHealth`, `threshold` and `balanced`. Use [barber-preview.mjs](../../../scripts/research/barber-preview.mjs) with `5331 cancel` and repeat with `leave`, `poor`, `buy` and `other`. Use Node 24 for TypeScript imports.

[The mobile comparison](../../../scripts/research/food-reference.py) uses Unicorn and the existing verified reader with the [pinned mobile build](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a). Pass the local executable path and an output directory. It exercises the positive stat increment at `0x100260964` with synthetic player data and intercepts message calls. This checks the math in isolation. It does not run the original restaurant UI.
