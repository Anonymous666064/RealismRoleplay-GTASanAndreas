# When neighborhood speech overlaps the opening mission

The first script to speak on the way home is INTROST. At offsets 94545 and 94554 it requests 43205 and 43206. On a fast arrival or a slow download, the first lines of INTRO1 could already need those slots.

The [phone test](../../../tests/browser/intro-speech.spec.ts) starts New Game at 667 × 375, skips PROLOG1, stages the short trip and holds bank 353 until INTRO1A is running. It skips that scene and samples the audio links at each play command. Before the fix, three sounds started for the first visible subtitle. Both neighborhood lines were still active. At `b3a41632` there was one voice. The sequence before INTRO1B was 20001, 20002, 20016 and 20000 with subtitles INT1_AB, INT1_AC, INT1_AR and INT1_AA. The house tutorial advanced to 1.

A separate Chrome replay rode the alley BMX to the house with keyboard input. The neighborhood lines finished well before the house on this trip. It skipped the two scenes, let the speech play, then staged two rendezvous to finish the mission. On the same sequence of 24 events, the script signalled completion while the sound was still live eight times before the change and zero times after it. This measures the engine links, not sound at the speakers. An assisted INTRO2 replay also completed both purchases and the trip home, loaded the save and launched the following mission.

## What changed

* The [slot controller](../../../src/engine/ScmMissionAudio.ts) follows the specific voice that started. On missing audio the subtitle timer keeps the mission moving. A stalled voice gets one extra second of game time after its estimated duration. Clearing a slot removes its position and attachment. A busy slot rejects another preload and duplicate playback.
* The [reference slot code](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEScriptAudioEntity.cpp#L58-L104) checks sound or bank activity and treats a slot without a bank as ready. [Preload](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEScriptAudioEntity.cpp#L239-L256) refuses a playing slot. The watchdog and giving a story cutscene priority over unfinished background dialogue in slots 1 and 2 are browser choices. The interruption leaves mission lines, custom events, whole banks and effect slots alone.
* At `3a24853a` the [shared lookup](../../../src/audio/scriptAudioEvents.ts) handles 65535 using [the reference slot number](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/AEAudioUtility.cpp#L139-L156). Previously the native path looked for bank 464, sound 135. The four links now select 0, 2, 0 and 2 from bank 291 at −100 dB. The direct listener fallback excludes these. INTRO2 requests slot 2 at byte 483332 and clears it without playing it on the observed branch. It is not a missing spoken line. Chrome and WebKit both passed the three phone checks including a single bank request across all four links.

## Repeated sound requests at a vending machine

The VENDING script requests sound 42600 or 42601 in slot 4 at offsets 343 or 316. While waiting for the button it repeats that request at 512 or 496. It requests the sound once more at 1076 or 1060 before placing it at the machine.

In the [command test](../../../tests/scm-mission-audio.test.ts), 60 requests during loading and 60 after loading made 120 calls to the host before `0c0a59f7` and one afterward. Both versions made just one read. The change avoids repeated bank lookups and callback setup. A repeat preserves the loading deadline and clears a previous speaker or position, following the reference preload above. A playing voice keeps its speaker.

Chrome passed the [drink purchase](../../../tests/browser/interior-shops.spec.ts) from 50 health for one dollar, reaching at least 80 health. The three opening speech tests passed in the same run. This checks recovery at a staged shop. The [low health at the end of the chase](bank-drive.md) still needs investigation.

## Checking the pack

After the [offline census](README.md), run the following from the project root with Chrome installed. Supply the census directory as the first argument.

```sh
node scripts/research/gameplay-index.mjs artifacts/gameplay-audit --decode-speech
```

The [indexer](../../../scripts/research/gameplay-index.mjs) writes every LOAD_MISSION_AUDIO site to `mission-speech.tsv`. The optional decode pass writes `decoded-speech.tsv` using the game downloader, checksum checks and Chrome's offline audio decoder. All 843 distinct directly named clips from 89 banks and both custom placeholders decoded with positive duration.

| Request | Sites |
| --- | ---: |
| Direct line | 926 |
| Variable, including conversation tables | 246 |
| Whole bank | 45 |
| Custom event | 2 |
| Unknown | 1 |

The unknown is HEIST4 at 2350466, event 1096 in slot 3, below the reference loader's minimum of 1800. Its runtime effect remains unverified. The scan excludes the undecodable eight-byte aaa.scm. It does not resolve variable operands or establish that each clip plays at the intended moment.
