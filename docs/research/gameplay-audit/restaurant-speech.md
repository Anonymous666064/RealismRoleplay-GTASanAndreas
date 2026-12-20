# Player reactions in Ryder and the restaurant · December 16

The original [command review](commands.md) found that both SET_CHAR_SAY_CONTEXT and SET_CHAR_SAY_CONTEXT_IMPORTANT always returned −1. [The dispatcher](../../../src/simulation/ScmMission.ts) now checks speech permissions and passes the request to the [audio engine](../../../src/audio/native/NativeAudioEngine.ts). This is a partial implementation. The [supported contexts](../../../src/audio/native/painSpeech.ts) use the existing [PAIN_A banks](../../../public/play/audio/pain/pain.json) from the pinned [mobile package](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a).

| Request | Script locations | Coverage |
| --- | --- | --- |
| Player sick after eating, 353 | INTRO2 at 486204, junkfud.scm at 7620 | Original instruction and live shop replay |
| Strain and exhale, 354 and 355 | gymbench.scm at 3818 and 5987, gymdumb.scm at 4015 and 6111 | Bank ranges and queue tested, gym playthrough outstanding |
| High, low and on fire, 344–346 | AMBULAN at 2909503, WUZI1 at 1450324, MUSIC3 at 1010148 and 1010184 | Queue and voice selection checked separately from these missions |

The PC reference [selects a phrase relative to the context's first sound](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEPedSpeechAudioEntity.cpp#L889-L912). It [sets the next play time after finding a slot](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEPedSpeechAudioEntity.cpp#L1304-L1325) and [indexes timers by speaker and context](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEPedSpeechAudioEntity.h#L235-L240). The prior web timer suppressed unrelated reactions. The [queue test](../../../tests/pain-speech.test.ts) checks a pending request, immediate reuse after stopping, and the original context's cooldown.

## What ran

The [Ryder browser fixture](../../../tests/browser/ryder-context.spec.ts) stages Grove Street after clearing the opening mission, then executes the exact instruction at byte 486204 once. The baseline returned −1. During development the fixture looped after a wait, allowing a rejection on the second call to overwrite the first result. It now terminates immediately after the instruction. Five fresh runs returned 6, 3, 2, 5 and 1. SHA-256 checks against Chrome's audio decoder input confirmed bank 144 clips 140, 137, 136, 139 and 135 respectively. This isolates the instruction. It does not verify every condition of the full restaurant scene.

The [shop replay](../../../scripts/research/food-gameplay.mjs) staged the store visit, cash and health, then made 11 purchases through the real menu. At 29.6 seconds the player requested 353, received offset 8 and the engine counted one cry. Health ended at 15 and cash at $4,978. Control returned with no remaining menu, abandoned script or subsystem fault. Requests for cashier contexts 333, 323, 322 and 325 still returned −1. The conversational banks are outside the [published audio set](../../ASSETS.md). Exact phrase history, streaming priority, interruptions and moving sound positions remain incomplete.

Run the last command with the campaign development server on port 5397.

```sh
npx vitest run tests/pain-speech.test.ts
npx playwright test tests/browser/ryder-context.spec.ts --workers=1 --repeat-each=5 --retries=0
node scripts/research/food-gameplay.mjs 5397 overeat
```
