# Script state, ped tasks and fire audio

The reference for this pass is gta-reversed `7beed6d04d`. The [engine census](../port/ENGINE_CENSUS.md) now recognizes both spellings of the disabled-hook flag. That removed 333 entries from the reversed count, from 8,476 to 8,143. This checkout cited 1,735 of those hooks before the changes and 1,745 afterward. Of 767 classes with reversed hooks, 445 have no cited reversed hooks. The attached audit reported 1,783 citations. The scanner matches comments and addresses, so the totals depend on both source trees and cannot establish behavior.

The [script scan](../port/CENSUS.md) initially queued 36 commands, eight with reference handlers. Its comment heuristic missed the zoom and zone differences. The new scan queues 33 commands, five with handlers. The sole silent command is `MANAGE_ALL_POPULATION`. The decoder excluded `aaa.scm` at byte zero. The [status table](../port/STATUS.md) retains the earlier sweep and replay results.

## Differences exercised

| Reference | Change and remaining limits |
|---|---|
| PlayerCommands.cpp, AEPedSpeechAudioEntity.cpp | `SET_PLAYER_MOOD` used to hit the missing-adapter exception. The game now stores the timed override and resolves voice variants using wanted level, mission time, stats and a supplied gang-speech flag. The browser still lacks ambient CJ voice-bank selection and automatic gang-speech input. |
| CameraCommands.cpp, Camera.cpp, Cam.cpp | Debug coordinates and point-at now read a separate third slot. Zoom writes the script flags and float values, including the on-rails appearance table. The adapter still uses the requested mode during camera transitions. The renderer does not yet reproduce the original follow distance or interactive debug flight. |
| ZoneCommands.cpp, PopCycle.cpp | The script reads the population sample retained at altitude 950 and above. The civilian roster continues to use the live type. |
| CharacterCommands.cpp, PedAttractorManager.cpp | Map registration now includes scripted approaches. Arrival still requires the head to reach the effect. Native multi-user queues remain partial. |
| TaskSimpleGangDriveBy.cpp, Vehicle.cpp | Non-instant weapons, health below one and forbidden handling groups or van seats terminate the car or bike task before a target lookup. |
| TaskSimpleGetUp.cpp | The timing helper uses the float32 three-quarter comparison. The standing probe exempts quads alongside bikes. This pass does not model every IK or collision-ignore state. |
| AEFireAudioEntity.cpp | Active layers track their owner after playback starts. The crackle can start while the low bank loads. The original pitch table and hydrant branches remain outside this implementation. |

## Paired simulation timings

Node 24.22.3, four warmups followed by 13 timed samples alternating checkout order. Values are median milliseconds per batch. The baseline was a copy of the working source immediately before this pass, including earlier engine changes.

| Workload | Steps | Before | After |
|---|---:|---:|---:|
| Attractor registration, empty registry | 12,000 | 0.067 | 0.077 |
| Zone command | 12,000 | 5.830 | 5.180 |
| Mood command | 12,000 | 24.846 | 3.252 |
| Zoom and debug point | 12,000 | 7.579 | 7.182 |
| Moving fire | 30,000 | 1.083 | 0.906 |
| Drive-by waiting for a target | 30,000 | 0.427 | 0.726 |
| Get-up timing predicate | 30,000 | 0.217 | 0.212 |

The drive-by guards cost about 10 ns per step in this workload. The mood comparison includes the old exception path. The moving-fire checksum changed from 60,000 to 1,515,000 because the sound now follows the owner. Short timings vary across runs. The workloads exclude rendering and do not predict game FPS.

To repeat, point `BASE` at a pre-change checkout with dependencies available and run from the current tree.

```sh
node scripts/research/benchmark-script-state.mjs "$BASE" .
node scripts/research/benchmark-ped-audio.mjs "$BASE" .
```

The browser integration checks exercised the Rustler launch and zone hold, knockdown recovery with the stick held, and both original CASINO6 attractor queries. No campaign sweep was run.
