// Compare INTRO1 keyboard-ride.mjs captures offline. The script marker moves
// from local 67 to 66 at the split. Distances use the horizontal map plane.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const paths = process.argv.slice(2);
if (!paths.length) throw Error('Pass one or more paths to keyboard-ride trace.jsonl files');
const lock = 35 * Math.PI / 180; // BMX in handling.cfg
for (const path of paths) {
  const legs = new Map([
    [7319, { leg: 'outbound', index: 2 }],
    [11567, { leg: 'return', index: 1 }],
  ]);
  for (const leg of legs.values()) {
    Object.assign(leg, { samples: 0, overLock: 0, maxGap: 0, maxJam: 0, warningMs: 0, offBikeMs: 0 });
  }
  let previous;
  // Bracket the return turn at Y = -1191.3 and the building at Y = -1209.
  // Measure the first and last observed samples inside the street segment.
  let first, last, slowest = Infinity;
  const rows = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rows) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    const leg = legs.get(row.ip);
    const rider = leg && row.friends?.[leg.index];
    const bike = leg && row.convoy?.[leg.index];
    if (!row.control || !rider || !bike?.position) {
      previous = undefined;
      continue;
    }
    // Count only observed intervals, excluding pauses and script transitions.
    if (previous?.ip === row.ip) {
      const dt = row.ms - previous.ms;
      if (dt > 0 && dt < 500) {
        if (!previous.ride) leg.offBikeMs += dt;
        if (previous.brief === 'INTRO2G' || previous.brief === 'INTRO2J') leg.warningMs += dt;
      }
    }
    if (row.ip === 11567 && bike.position.z > 1170 && bike.position.z < 1240 && bike.speed) {
      first ??= row.ms;
      last = row.ms;
      slowest = Math.min(slowest, Math.hypot(bike.speed.x, bike.speed.y, bike.speed.z));
    }
    previous = row;
    leg.samples++;
    // A held rider can retain a stale command for minutes.
    if (!bike.frozen && bike.enabled && Math.abs(bike.autopilot?.steerAngle ?? 0) > lock) leg.overLock++;
    leg.maxGap = Math.max(leg.maxGap, Math.hypot(row.player.x - rider.x, row.player.y - rider.y));
    if (bike.jammed > leg.maxJam) {
      leg.maxJam = bike.jammed;
      leg.at = [rider.x, rider.y].map(Math.round);
    }
  }
  if (![...legs.values()].some(leg => leg.samples)) throw Error(`No INTRO1 companion observations in ${path}`);
  for (const { leg, samples, overLock, maxGap, maxJam, at, warningMs, offBikeMs } of legs.values()) {
    if (samples) console.log(JSON.stringify({
      path, leg, samples, overLock, peakGapM: +maxGap.toFixed(1), longestJamS: +maxJam.toFixed(2),
      at, warningMs, offBikeMs,
      turn: leg === 'return' && last > first ? { observedMs: last - first, minMps: +slowest.toFixed(2) } : undefined,
    }));
  }
}
