# G01 · Saving after Burning Desire and Gray Imports

[Territory and checkpoint checks](territory-checkpoints.md) cover the opening radar, mission cleanup and saves through Reuniting the Families.

The opening checkpoint discarded all story milestones whenever global slot 456 was nonzero. A simulated campaign with 13 passes, including Burning Desire, returned an undefined checkpoint. Money and location alone could still survive. This matters even if the player never finished Sweet's earlier branch. CRASH becomes available independently once the second Loc mission and the contact call have completed.

## Script evidence

Offsets refer to the installed main.scm file. Global offsets in the table are in bytes.

| Script offset | Behavior used on reload |
|---|---|
| 181353–181490 | Loc progress above 1 allows the first call. Answering sets 5372 and creates the CRASH contact. |
| 727149–727178 | Burning Desire advances 1824 to 1 and sets bit 0 of 1624. Save only that pending bit from the shared word. The tutorial flag at 204 prevents a repeat prompt. |
| 62883–63115 | The contact selects mission 22 at 0, mission 23 at 1, and retires at 2. |
| 747363–747390 | Gray Imports advances 1824 to 2 and removes the contact. |
| 181662–181828 | Once Sweet is above 6 and CRASH above 0, an answered call sets 5384, changes a door and moves the Sweet contact. |
| 62753–62876 | Sweet at 7 and the answered call enable mission 21 at the new marker. |

The [checkpoint reader and restoration](../../../src/simulation/introCheckpoint.ts) validate CRASH progress, require its prerequisites and count both passes without adding mission respect. Only the relevant event bit is merged into the new runtime. The call's door and contact are reconstructed from the original instructions after the old marker is removed. [Slot labels](../../../src/simulation/Progression.ts) now recognize both milestones. As with the other branches, the label identifies a saved milestone and cannot establish the order of every completed mission.

[Round-trip tests](../../../tests/progression.test.ts) cover both counts before and after the call. The [phone checks](../../../tests/browser/safehouse-save-flow.spec.ts) boot from prepared saves at 844 × 390. They place the player three units from the actual restored marker, then cross the boundary using touch input. After Burning Desire, DRUGS3 launches. After Gray Imports and the call, the previous contact is gone and CRASH4 launches. Both passed in the first street approach and three further runs each. A direct placement on the first marker had logged a terrain obstruction. The street approaches produced no such warning.

These checks exercise checkpoint encoding, decoding and the next mission launches. They do not establish a complete playthrough, preserve the entire relationship simulation or repair an old save that already omitted the story. The [later checkpoint extension](territory-checkpoints.md) handles Sweet progress 8 and 9.
