# Starting a game and returning to a save

[Audit index](README.md) · [Opening missions](opening.md) · [Measured startup](entry-page.json)

[December 16 live site comparison](mobile-quality.md#public-site-and-local-build) covers differences that remain on the deployed version.

## What players see in this build

The development server and the production build now open the same campaign menu. Start Game offers New Game, Load Game, Delete Game and Back. Empty saves cannot be selected. A new game keeps all eight slots, including an existing single save in slot 1. The local texture and model tools are under Controls. The [PC front end](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Frontend/FrontendScreensPC.h#L25-L33) lists the three campaign actions and its [slot table](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Frontend/FrontendScreensPC.h#L142-L149) uses eight slots. The browser keeps its own presentation.

| Problem | Change and evidence |
| --- | --- |
| Development auto-resumed the first checkpoint. This could bypass the prologue and hid the published slot UI. | The title starts with clean state and applies progress only for an explicit load. A seeded save stayed unchanged while New Game entered PROLOG1. Loading slot 4 restored its money instead of slot 1's. |
| The old development reset erased progress. | Removed the destructive New Game path. Only confirmed deletion resets a slot. Another tab changing a record makes the original confirmation fail. |
| The published New Game navigated to a second copy of the page. | Confirming a normal new game uses the existing clean session. The browser time origin stays unchanged and no further start pack request is made. Explicit loads still navigate to initialize selected save state. |
| First refresh downloaded the terrain again. | The first download predates service worker installation. The page now saves the decoded pack's original compressed response and validators in the worker's data cache. Service worker registration waits for that write to settle. Play and streaming remain independent of it. The preview's first refresh went from HTTP 200 with 9,459,895 bytes to HTTP 304 with zero response body bytes. |
| Holding Enter repeatedly opened and dismissed the confirmation as focus moved. | Each press activates one menu button. Keyboard tests reach Start Game with Tab and return through both levels with Escape. |
| The last row or Back could be out of view in landscape. | The slot list overflowed by 91 px at 568 × 320, 43 px at 667 × 375 and 28 px at 844 × 390. Two rows now fit all three, while 390 × 844 keeps four rows. All nine buttons fit and measure at least 44 × 44 px in those cases. |

## Idle menu and opening movies

In Chrome at 667 × 375 with touch emulation, a MutationObserver on the campaign page counted 80 changes in two seconds after 3.5 seconds of settling. All 80 rewrote the same visibility states on four HUD elements. Repeating the measurement at `8317485e` counted zero. The game still polls menu input while waiting for the next title redraw. The [idle test](../../../tests/browser/touch-paused-redraw.spec.ts) at 844 × 390 in both Chrome and WebKit counted two redraws, two HUD updates and zero visibility changes in four seconds. These are counts of browser operations. Battery use was not measured.

The initial movie timeout used to stop on the first playback event. A later network stall could leave the movie covering the menu until the player chose Skip. At `f4ed03ad` the [movie player](../../../src/ui/titleIntro.ts) checks playback time every ten seconds. One interval without progress advances to the next movie or the campaign menu. Chrome and WebKit passed the [simulated stall](../../../tests/browser/title-start.spec.ts) and the skip and error paths. See the [asset notes](../../ASSETS.md#startup-movies-and-music) for the available music and missing original videos.

## How this was measured

Chrome ran on a desktop with touch emulation. At 667 × 375 the eight visible buttons on the expanded fresh campaign menu matched in text, bounds and enabled state between development and production. The same comparison passed for all eight slots and Back with only slot 4 occupied. Both builds loaded that slot, consumed the request and left the record unchanged. Development also exposed the restored balance of 5,678 dollars. A separate touch test staged a trip to the Johnson house, used the in-game disc and saved to slot 8. After reload, Load Game restored the interior and 523 dollars with slot 1 still empty. That fixture ends INTRO to isolate saving. The [opening ride](bicycle-slip.md) exercises normal triggers.

Opening an imported scene used to pull in the mission command table through checkpoint restoration. The running script now handles checkpoint decoding, so an imported scene can wait for a file without downloading the campaign modules. The browser checks cover both the import and the saved campaign.

The production preview served the game under /web-gta/ on loopback. The [probe](../../../scripts/research/first-load.mjs) enables service worker registration in an isolated Chrome context. It records the network response separately from the cached body delivered to the page. The sample clock stops when the Start Game button is enabled. The ten-second opening interval begins after the menu hides. Browser animation callbacks measure opportunities to draw. The development engine counter measures rendered frames. Neither predicts physical phone frame rates or wide-area download times. Revalidation depends on host validators and available browser storage. The service worker is production-only.

Run each server in its own terminal after building.

```sh
BASE_PATH=/web-gta/ npm run build
BASE_PATH=/web-gta/ npm run preview -- --port 5394 --strictPort
npm run dev -- --port 5392 --strictPort
```

```sh
node scripts/research/first-load.mjs http://127.0.0.1:5394/web-gta/ --compare http://127.0.0.1:5392/
npx playwright test tests/browser/new-game.spec.ts --workers=1
npx playwright test tests/browser/safehouse-save-flow.spec.ts -g 'eighth slot'
```

The comparison opens each site in a fresh browser profile. It checks the initial menu, the expanded campaign menu, the [first steering choice](vehicle-choice.md), the save slots, map controls after rotation and the loaded slot. A difference in a recorded label, enabled state or button rectangle fails the command.

The Playwright server explicitly enables a development shortcut for existing simulation fixtures. The campaign tests bypass that shortcut with ?campaign. Four historical probes that require automatic saves opt in with ?direct-play. Use an isolated browser profile for these fixtures. They share the development origin's storage.
