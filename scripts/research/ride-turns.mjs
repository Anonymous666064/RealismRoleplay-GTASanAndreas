// Screen keyboard-ride traces for abrupt turns after a mostly straight
// sample. These are candidates for a geometry replay, not proof of a bug.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const paths = process.argv.slice(2);
if (!paths.length) throw Error('Pass one or more paths to keyboard-ride trace.jsonl files');
console.log('trace\tbefore_ms\tafter_ms\tx\ty\tz\tforward_x\tforward_y\tspeed_m_s\tsteer\tyaw_before_rad_s\tyaw_after_rad_s\tcar_contact\tcontacts');
let eligible = 0;
for (const path of paths) {
  const rows = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let previous, last = -Infinity, measured = false;
  for await (const line of rows) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    const before = previous;
    previous = row;
    const a = before?.ride, b = row.ride;
    if (!a || !b || !Number.isFinite(a.steer) || !Number.isFinite(a.yawRate) || !Number.isFinite(b.yawRate)) continue;
    measured = true;
    // Avoid treating two separate manoeuvres as a single physics step
    // and count a cluster of oscillations only once.
    const elapsed = row.ms - before.ms;
    if (elapsed <= 0 || elapsed >= 280 || row.ms - last <= 1200) continue;
    if (a.speed <= 5 || Math.abs(a.steer) >= .2 || Math.abs(a.yawRate) >= 2 || Math.abs(b.yawRate) < 4) continue;
    last = row.ms;
    const contact = row.nearby?.find(vehicle => vehicle.contact);
    console.log([
      path, before.ms, row.ms, a.x, a.y, before.player?.z, a.fx, a.fy, a.speed,
      a.steer, a.yawRate, b.yawRate, contact?.id ?? '-', row.contacts?.join(',') || '-',
    ].join('\t'));
  }
  if (measured) eligible++;
}
if (!eligible) throw Error('No consecutive samples with bike steering and yaw rate');
console.error(`Measured ${eligible} of ${paths.length} traces`);
