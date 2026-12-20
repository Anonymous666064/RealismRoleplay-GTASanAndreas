// Run MAIN's information-pickup query against isolated live pickup histories.
import { readFileSync } from 'node:fs';
import { withSources } from '../port/ts.mjs';

await withSources(async (load) => {
  const { ScmThread } = await load('/src/engine/ScmThread.ts');
  const { ScmGameState } = await load('/src/engine/ScmGameState.ts');
  const { PICKUP_TYPE } = await load('/src/assets/pickupTypes.ts');
  const source = readFileSync('public/play/world/files/scripts/main.scm');
  const offset = 92686;
  const bytes = new Uint8Array(7);
  bytes.set(source.subarray(offset, offset + 5));
  bytes[5] = 0x4e;
  const globals = new Uint8Array(4096);
  function query(game, handle) {
    new DataView(globals.buffer).setInt32(2684, handle, true);
    const t = new ScmThread(bytes, 0, 0, new DataView(new ArrayBuffer(136)), { game }, globals);
    if (t.run(0) !== 'terminated') throw Error('Pickup reader did not terminate');
    return t.condition;
  }
  function history(distinct, repeats = 1) {
    const game = new ScmGameState(),
      pool = game.pickups;
    const handles = Array.from({ length: distinct }, (_, i) =>
      pool.createPickup(1242, PICKUP_TYPE.onStreetSlow, { x: 3 * i, y: 0, z: 1 }),
    );
    for (const handle of handles) for (let n = 0; n < repeats; n++) pool.collect(handle);
    const first = handles[0];
    return {
      distinct,
      repeats,
      firstReads: [query(game, first), query(game, first), query(game, first)],
      remainingTrue: handles.slice(1).filter((h) => query(game, h)).length,
    };
  }
  console.log(
    JSON.stringify(
      { offset, globalByte: 2684, observations: [history(1), history(20), history(21), history(1, 2)] },
      null,
      2,
    ),
  );
});
