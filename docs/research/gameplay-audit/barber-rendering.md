# Ryder and the barber · December 16

A purchase changed the price, receipt and equipped hair key while the on-screen player kept the same face and head. The [earlier checks](compact-controls.md) include that baseline. The browser's rebuild decision compared only fat and muscle. The assembler also always used the same head and face, and the cutscene cache reused an old appearance when the body ratios matched.

## What changed

The [PC rebuild](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Clothes.cpp#L194-L210) keeps the current animation associations. Its [clothing builder](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/ClothesBuilder.cpp#L520-L540) compares the equipped keys. The browser now reads the head texture key when a script asks for a rebuild, after transfers and on load. Each entry in the supplied haircut catalog has its own texture key. This works before the shop prices finish loading.

The supplied player files contain one face and a head for each of the two skeletons. [The styles](../../../src/assets/playerHair.ts) are original approximations. They use the existing UV layout for dyes, fades and facial hair. Styles with volume add a layer of 417 vertices bound to the crown, leaving the underlying facial geometry intact. An earlier attempt stretched the forehead when it raised the hair. The [catalog test](../../../tests/player-appearance.test.ts) checks all 33 choices including the default, preservation of the original head, valid indices, normals and distinct combinations of geometry and texture bytes. These checks cannot establish visual fidelity to the original game. Clothing, tattoos and workshop characters are outside this change.

[PlayerAppearance](../../../src/assets/playerAppearance.ts) caches one decoded body blend. A second style reuses that base. Canceling invalidates the pending request even if the previous look is already on screen. The [renderer](../../../src/render/NativeCharacter.ts) preserves the character, skeleton and ongoing animation. A haircut leaves the other four body parts alone. A new set of head buffers is needed when the vertex count changes. The production build emits the styling code as a separate 5.19 kB module (2.53 kB gzip). Both the gameplay and cutscene imports are conditional on a non-default hair key. Vite still warns about other chunks over 500 kB.

## Touch visits

The [replay](../../../scripts/research/barber-preview.mjs) used separate desktop Chrome contexts with touch emulation at 667 × 375 and 130% buttons. It ended the story mission, set the starting money and placed the player at the entrance and chair. The shop script handled selection, payment and exit. These are the first eight digits of the [texture and geometry hashes](barber-rendering.json) on return to play.

| Choice | Cash before | Cash after | Textures | Geometry |
| --- | ---: | ---: | --- | --- |
| Leave the list | $350 | $350 | fd2c3fd3 | e17c18c6 |
| Preview and cancel | $350 | $350 | fd2c3fd3 | e17c18c6 |
| Insufficient funds, then back | $0 | $0 | fd2c3fd3 | e17c18c6 |
| Moustache | $350 | $300 | 3a6e9b29 | e17c18c6 |
| Goatee | $350 | $250 | 2e051076 | e17c18c6 |
| Afro | $350 | $200 | b272c482 | 524859a7 |

All six visits returned control. Both canceled previews changed the face while selected, then restored the original texture and geometry. Each purchase kept its preview. The six visits preceded a final restriction on the shaved-line masks and an additional renderer validation check. Physical phones remain untested.

## Mission, save and scene checks

The [assisted Ryder replay](../../../tests/browser/mission-sweep.spec.ts) started the mission with the opening balance and progress seeded. It spent $50 at the barber and $2 on food, finished with $298 and registered one additional pass. The driver used scripted controls and the run recorded zero teleports during the mission. It reported no skipped commands, abandoned scripts, page errors or terrain warnings. A separate staged house visit saved at stage 2, reloaded, and compared the live face pixels and shopping record. The [checkpoint measurements](barber-rendering.json) include the receipt and counters.

A [delayed catalog test](../../../tests/browser/safehouse-save-flow.spec.ts) recovered the blue hair before shopping.dat arrived. A [live scene test](../../../tests/browser/player-hair.spec.ts) loaded the same scene twice with different hair. The cutscene head on the 61-bone skeleton matched the live face pixels and vertex count each time. A second test checked that a preview and its cancellation kept the same live mesh and skeleton and left the torso buffer untouched.

### Touch Skip test

One [phone test](../../../tests/browser/touch-cutscene.spec.ts) failed when it expected Skip to disappear. It renamed the script polling the button. The [mobile exception](../../../src/engine/iosMissionHacks.ts) reads the name at the head of the active list. Starting a waiting script before renaming the poller reproduced the failure. In a separate run the earlier label assertion failed. Its label belonged to an arbitrary ambient script that could finish while the test was running.

The test now uses dedicated waiting scripts for the label and the list head. It checks that the poller still offers Skip while ZERO1 heads the list, that the button is hidden then, and that starting a different head makes the same button usable. The revised test passed six consecutive runs without retries. Gameplay skip behavior was unchanged. The combined run of the six browser checks for body blending, hair, cutscenes, delayed prices, Skip and training saves passed with retries disabled.

## Reproduce

Run with Node 24 from the repository root. The touch loop needs a running development server on port 5396.

```sh
npx vitest run tests/player-appearance.test.ts
npx playwright test tests/browser/{player-hair,player-body-blend}.spec.ts --workers=1 --retries=0
SWEEP_VERIFY_INTRO2=1 SWEEP_SAVE_INTRO2=1 npx playwright test tests/browser/mission-sweep.spec.ts --workers=1 --retries=0
for mode in leave cancel poor buy other afro; do
  node scripts/research/barber-preview.mjs 5396 "$mode" --compact
done
```
