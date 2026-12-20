// Summarize keyboard-ride.mjs --health output without launching a browser.
// Event time and the subsequent observation can differ by a render frame or more.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const path = process.argv[2];
if (!path) throw Error('Pass the path to a ride trace.jsonl recorded with --health');
const rows = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
let recorded = false;
for await (const line of rows) {
  if (!line.trim()) continue;
  const row = JSON.parse(line);
  if (!Array.isArray(row.damage)) continue;
  if (!recorded) {
    console.log('event_ms\tsampled_ms\thead_script\tbefore\tafter\ton_bike\tescort_distance_m\tescort_contact');
    recorded = true;
  }
  const escort = row.nearby?.find(car => car.order === 'escort' && car.leader);
  for (const event of row.damage) {
    if (event.after >= event.before) continue;
    console.log([
      event.ms, row.ms, event.head ?? '-', event.before.toFixed(3), event.after.toFixed(3),
      !!row.ride, escort?.distance.toFixed(2) ?? '-', escort?.contact ?? '-',
    ].join('\t'));
  }
}
if (!recorded) throw Error('No health observations found. Record the ride with --health.');
