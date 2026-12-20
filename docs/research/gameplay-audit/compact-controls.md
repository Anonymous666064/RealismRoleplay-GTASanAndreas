# Phone controls, the first chase and the barber

December 15, 2026 · [Audit index](README.md) · [Measurements](compact-controls.json) · [Earlier shop findings](shops.md)

## A tap on Back could buy an item

In a three-row script menu on a 667 × 375 phone with button size at 130%, I moved down once and tapped six CSS pixels inside Back. Chromium hit Select and the script accepted row 1. After the fix the same tap left the accepted row at −99, the sentinel for no selection. A separate tap on Select accepted row 1.

| Neighbouring controls | Overlap before | Clearance after |
| --- | ---: | ---: |
| Gas and brake | 18.63 px | 2.02 px |
| Left and right steering | 18.64 px | 2.00 px |
| Select and Back | 12.38 px | 2.02 px |

The buttons used to grow around fixed centres. The [layout calculation](../../../src/input/touchRows.ts) now starts at each thumb's edge and keeps a slot for each hidden action. A newly available action can appear without moving a held pedal. The [touch controller](../../../src/input/TouchControls.ts) measures usable space inside the safe area. On short screens it limits enlargement to leave room for status information, with a 40 px minimum button diameter. Manual edits to individual buttons still take precedence and can reintroduce overlaps.

At 320 × 568 the same instruction went from a 52 × 146 px column across the player to a 296 × 42 px prompt below the controls. The [layout tests](../../../tests/touch-rows.test.ts) exercise 18 screen sizes, four scales and four modes. [Browser checks](../../../tests/browser/touch-pad-fit.spec.ts) include rotation, simulated display insets, shop hit testing and two simultaneous touches moving between steering and pedal controls.

## Two rides to Ryder

| Chromium touch replay | First pass, game time | Ryder starts, game time | Health at handoff |
| --- | ---: | ---: | ---: |
| 844 × 390, 100%, before layout change | 370.8 s | 417.8 s | 48.7 |
| 667 × 375, 130%, after layout change | 365.4 s | 412.4 s | 94.9 |

Both runs rode from the alley, recorded one INTRO1 pass and reached INTRO2. The sampled traces contained no skipped commands, abandoned tasks or script faults. The first run included a fall and remount. Different traffic and steering make the two health totals unsuitable for measuring difficulty.

The driver reads game state for navigation, sends touch events and uses on-screen Skip for cinematics. It does not move the player directly or award mission credit. This checks the handoff to Ryder. It cannot establish how the chase feels on a physical phone or rule out every accidental skip. The shop runs below are separate.

## The barber could trap the player at the price screen

The local BARBER script switches HAIRCHO from an interactive list at stage 6 to a passive price display at stage 7. The script keeps movement locked and polls buttons 15 and 16 itself. The web pad hid both actions. The [PC menu handler](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/MenuSystem.cpp#L454-L460) also separates display from menu input. [Script button handling](../../../src/input/scriptButtons.ts) now offers the decisions a locked script is reading, without adding directional navigation to a passive display.

The [mobile text](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/american.gxt) for BARB_H2 described another preview when the running script would take payment. The [text generator](../../../scripts/content/touch-text.mjs) now preserves the purchase instruction. Select means View in the list and Buy at the price.

### Shop 03 is fixed

The [PC restore function](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Shopping.cpp#L713-L718) reassigns a local pointer. Following that behaviour left unpaid previews equipped. The web [clothes state](../../../src/engine/ScmClothes.ts) deliberately restores the saved texture and model keys in place and consumes the snapshot. [Checkpoint loading](../../../src/simulation/shoppingCheckpoint.ts) clears any pending preview.

The local script stores the outfit at byte 2728, previews at 5139–5150 and requests a rebuild at 5164. On exit it restores at 3784, rebuilds at 3786 and stores at 3791. Payment at 5926 replaces the snapshot at 5959. WARDROBE and CLOTHES also restore before rebuilding at their exit paths. These offsets refer to the bundled scripts.

| Touch interaction | Starting cash | Final cash | New purchases | Final hair key |
| --- | ---: | ---: | ---: | ---: |
| Leave the list | $350 | $350 | 0 | 338913607 |
| Preview and cancel | $350 | $350 | 0 | 338913607 |
| Try to buy without funds | $0 | $0 | 0 | 338913607 |
| Buy first tested style | $350 | $300 | 1 | 35494100 |
| Buy second tested style | $350 | $250 | 1 | 1164319867 |

Control returned after all five visits. The browser setup ends the story mission and stages cash and position at the shop and chair. The shop script handles the decisions.

### Shop 04 before the rendering fix

The [later recheck](barber-rendering.md) covers visible previews, purchased styles and reloads.

The earlier body-change control failed because normalised fat and muscle ratios could round a shared bone's influence to 1.0000001192092896. That exceeded the renderer's valid range. A scan of all 1,002,001 integer stat pairs from 0 through 1,000 yielded 5,135 instances of this sum for a fully shared influence. This counts arithmetic cases. The [body blender](../../../src/assets/blendPlayerBody.ts) corrects that single float32 overshoot before remapping. Source validation remains intact.

After each shop visit the control with fat 1,000 and muscle 50 now causes one model swap and changes both geometry and texture hashes. The haircut alone still leaves those hashes unchanged. The [web rebuild](../../../src/main.ts#L1486-L1516) keys off body stats, and the bundled gameplay files contain only the base head and face. Completing the visual change requires resolving equipped parts during assembly and providing matching assets. The [PC clothing code](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Clothes.cpp#L194-L207) also checks clothing changes.

## Reproduce

Use Node 24 with the game running on port 5331. Omit `--compact` to run the larger phone configuration. The replay scripts write traces under `artifacts/gameplay-audit`.

```sh
node scripts/research/keyboard-ride.mjs 5331 compact-check --touch --full --health --incidents --ryder --pass-traffic --compact
for visit in leave cancel poor buy other; do
  node scripts/research/barber-preview.mjs 5331 "$visit" --compact
done
```
