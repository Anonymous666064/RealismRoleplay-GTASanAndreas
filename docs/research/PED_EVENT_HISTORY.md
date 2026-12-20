# Pedestrian interruptions and group responses

Reference version `7beed6d04d` of gta-reversed. The work applies to shared pedestrian simulation and ambient gang parties.

## Event history

In `Events/EventHandlerHistory.cpp`, recording a temporary event suspends the previous persistent event. The two-second store timer starts, but the reversed tick restores the stored event when the temporary task clears, even after two seconds. The old browser path overwrote the original event. A pedestrian still fighting after a dodge could consequently reject an aimed gun on the strength of an expired collision response.

The browser now retains the previous response and its source through an evasive step, dive, horn gesture or short horn flight. A persistent event must outrank both responses. A replacement response can clear the temporary task. When the interrupted task expires, its event is discarded. The script-visible record is separate. For instance, a low aircraft can produce a danger report while a stronger fight continues. The tests exercise both priority checks and restoration after a three-second gesture.

## Group tasks

`PedGroupIntelligence.cpp` rejects a threat coming from another member and checks active response priority. The previous implementation skipped only the source member and gave the other members fresh orders. Repeated damage can interrupt. A player gunshot can displace an NPC gunshot. Script commands take precedence.

`Events/GroupEventHandler.cpp` measures the 64-unit flight limit from the leader in three dimensions. An eligible unarmed party now flees for ten seconds with a safe distance of 60 and one-second source checks. The former generic flee path used 1,000 seconds.

`TaskAllocatorKillThreatsBasic.cpp` pairs the closest remaining opponents in follower-slot order, with the leader last. Unpaired members target the opposing leader or first living follower. `TaskAllocatorKillThreatsBasicRandomGroup.cpp` splits a mixed party by active weapon. The browser uses the armed teammate as cover for an unarmed member. The seek point is 1.5 units behind that teammate. The member then faces the threat and stands for two seconds. A lost protector triggers the reference's FIX_BUGS branch and selects another armed teammate.

The host still handles movement, collision and animation. The full native event queue, task abort protocol, seek path recalculation and post-combat look-around sequence remain outside this pass. The browser fixture stages three members with the real path data and spawning routine. It does not test the probability of spontaneous group creation.

## Measurements

Median milliseconds per 30,000 operations on the same machine with four warmups and thirteen measured samples per tree. Each comparison used the source immediately preceding that change. These are isolated simulation costs.

| Workload | Before | After | Behavior |
|---|---:|---:|---|
| Interruption and next priority query | 2.561 | 3.122 | The resumed fight admits the aimed-gun event |
| Ordinary priority query | 0.272 | 0.419 | Same decisions |
| Alternating damage and shots, five members | 1.878 | 2.893 | 75,000 accepted member orders instead of 150,000 |
| Five members against five opponents | 3.868 | 14.690 | Five distinct initial targets instead of one |
| Pairing optimization alone | 25.519 | 14.690 | Same target assignments |

The initial pairing code allocated a matrix of arrays for each event. The synchronous selector now reuses an eight-by-eight float table and masks assigned slots. The paired workloads run from the repository root with source trees and dependencies available at the supplied paths.

```sh
node scripts/research/benchmark-event-history.mjs "$BEFORE_HISTORY" .
node scripts/research/benchmark-party-events.mjs "$BEFORE_GROUPS" "$BEFORE_PAIRING" .
```

Run the deterministic cases with `npx vitest run tests/ped-event-history.test.ts tests/native-party-response.test.ts`. Browser integration includes the highest-event record, civilian and police evasion, interruptions during a fight, gunshot perception, scripted aim responses, group formation, staring and mixed-party cover.
