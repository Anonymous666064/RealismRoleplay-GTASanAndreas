import { replayFromHouse } from './ryder-replay.mjs';
import { toPursuit } from './og-loc-touch.mjs';

await replayFromHouse({ passes: 9, last: 'SWEET_6', bindings: { log: 'departure' } }, async ({ page, input, dir }) => {
  await toPursuit(page, input, dir);
  console.log('Verified passenger and both bikes');
});
