# Mobile graphics and the live menu · December 16

## Graphics changes during the first ride

A phone measures how well it runs on foot, driving and flying. Automatic preset changes normally stay off in browser automation. The [phone tests](../../../tests/browser/touch-quality.spec.ts) enabled this path in isolated Chrome profiles and supplied a slow verdict during play. Real timing windows were exercised separately in the [controller tests](../../../tests/auto-quality.test.ts).

* Choosing High resolution on Display before starting the game set all three completion flags. Before the fix, the pending measurement changed effects to Medium and cleared those flags. A second slowdown could then override the chosen resolution.
* A graphics change overwrote the riding instruction. It also pointed to Controls. Graphics settings are under Display. The [HUD](../../../src/ui/Hud.ts) now puts graphics advice below gameplay messages in priority. If a brief clears while the six-second notice is still current, the advice can appear for the remaining time. The script sees no active brief from graphics advice.
* A first version of the new controller saved an old steering choice. A touch test skipped the opening, tapped Enter at the BMX, chose Arrows and triggered the slower preset. It observed Stick and a cleared choice flag. The corrected version keeps Arrows in storage and on the active controls.

At `29ffe012`, [TouchQuality](../../../src/core/autoQuality.ts) combines measurements with the live settings and stops automatic presets once the user chooses graphics. It discards measurements from a previous preset and resets adaptive resolution when switched off. The tests cover a phone returning with measurements from an earlier visit, a slow vehicle run and a change of settings midway through a sample.

The build passed with chunk size warnings. Vitest passed 20,075 tests and skipped 51. The combined Playwright run passed all 38 checks without retries across opening input, steering, driving, touch menus, layout, adjustments and graphics. These tests do not measure sustained frame rate on a physical device.

## Public site and local build

The [live site](https://teozeng.dev/web-gta/) was checked on December 16 in separate clean Chrome profiles with touch emulation at 667 × 375. The [local comparison](entry-page.md) matched all nine records between the development server and the production preview under `/web-gta/`. The public version differed in three places.

| Check | Public site | Local production preview |
| --- | --- | --- |
| Start Game and expanded menu | Same visible controls, enabled states and bounds as preview | New Game enabled, Load Game disabled until a save exists |
| New Game confirmation | New page time origin | Same page, no second terrain request |
| First refresh | Worker fetched 9,439,488 bytes with status 200 | Worker revalidated with status 304 and zero response body bytes |
| Load Game with a test record in slot 4 | Two columns. Back extended below the visible part of the dialog. | Four columns. Back ended at 297.7 px within the 375 px viewport. |
| Slot 4 confirmation | Restored the expected cash with no page errors | Same result |

The [startup probe](../../../scripts/research/first-load.mjs) stopped on the live refresh assertion. A separate run logged the refresh result and stopped at the New Game navigation check. A third check went directly to the slot flow and verified the restored amount on the HUD. All test saves were confined to disposable browser storage. These checks did not deploy the local changes.
