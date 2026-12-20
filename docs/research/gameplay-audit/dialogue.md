# Speech and facial animation in the opening missions

December 15 recheck of O07, O13 and O17. [Measurements](dialogue.json) include two sampled models and three points in the return home. The early [checkpoint recheck](crash-checkpoints.md) covers a separate cause of lost story progress.

## O07 · Standing and cycling

The script sent start and stop requests. The browser dropped the player requests and stored an unread timer on foot. In Chrome, the jaw matrix stayed fixed for all 96 standing frames on both characters and all 108 cycling frames on the companion. The first four missions contain 26 starts and 41 stops across their branches. A stop can also be part of cleanup.

The [mission](../../../src/simulation/ScmMission.ts) tracks start, stop and expiry by character handle in game time. [Rendering](../../../src/main.ts) resolves the current character or [vehicle occupant](../../../src/render/VehicleOccupants.ts) after the body pose. [The jaw layer](../../../src/render/NativeCharacter.ts) samples the installed FACTALK track on bone 8, saves the underlying local transform and restores it before the next pose. This keeps the mouth independent of the pedalling, steering and seated gesture clips.

[The regression](../../../tests/browser/script-facial-talk.spec.ts) measures a jaw-weighted vertex relative to the parent bone. Movement is the greatest displacement from the first sample in that interval. This excludes camera motion, travelling and head turns.

| Sample | Frames | Player | Companion |
|---|---:|---:|---:|
| At rest | 29 | <0.01 mm | <0.01 mm |
| Both standing and speaking | 96 | 14.06 mm | 16.79 mm |
| Player stopped, companion now on a BMX | 108 | <0.01 mm | 15.00 mm |
| Player started again, companion stopped | 58 | 8.57 mm | <0.01 mm |
| After expiry | 54 | <0.01 mm | <0.01 mm |

The [PC facial task](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskSimpleFacial.cpp#L36-L88) blends at four per second and varies playback speed. The browser uses the clip's normal speed. This is gesture animation without phoneme timing.

At 844 × 390, the [opening handoff](../../../tests/browser/intro-handoff.spec.ts) was staged to the last rendezvous after skipping PROLOG1. A temporary probe captured the conversation 850 game milliseconds after reaching each offset. At relative offsets 16279, 16442 and 16783 the active jaw layers were respectively riders 77 and 78, the player and rider 77, and rider 76. The final speaker also had the seated left-turn gesture. These are script locals for the bikes. Overlapping layers reflect active commands and fades. This replay checks the conversation after the ride, without testing the full chase route.

## O13 and O17 · Speech playback

The global switch was never read. A muted player and a muted pedestrian still produced two cries in the [browser test](../../../tests/browser/script-speech-gates.spec.ts). The regular and scripted switches shared a single pedestrian field. Releasing one could allow interruptions while the other was held. Ryder uses the scripted switch for the player at bytes 494302 and 494354, with releases at 494545 and 494594.

The three switches now independently gate ordinary character speech. The [PC speech checks](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEPedSpeechAudioEntity.cpp#L1229-L1259) separate the switches and [disable](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEPedSpeechAudioEntity.cpp#L782-L800) can also stop the current line. The [audio engine](../../../src/audio/native/NativeAudioEngine.ts) tracks voice ownership separately from movement sounds. IS_CHAR_TALKING observes active native voice playback. Pending loads, facial gestures and the separate recorded mission audio stream do not count.

* Both muted cases now produce zero new cries. After release, the pedestrian and player each speak once. [Reverse-order loads](../../../tests/pain-speech.test.ts) verify that a cancelled line cannot reclaim a reused slot.
* [Normal termination and a forced script error](../../../tests/browser/mission-interruption.spec.ts) both release the simulated mission's mute and facial animation without a pass.
* [Partner chat](../../../tests/browser/script-chat.spec.ts) checks alternating gestures and the player's turn with controls disabled, following the [PC chat association](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Tasks/TaskTypes/TaskComplexFacial.cpp#L78-L87). The [recorded speech test](../../../tests/browser/script-speech.spec.ts) still recovers after a failed manifest fetch. Generic script voice contexts and spoken partner conversations remain incomplete.
