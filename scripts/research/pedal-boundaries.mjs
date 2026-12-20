// Compare pedal-boundaries.py output with the actual simulation modules.
import { readFileSync } from 'node:fs';
import { withSources } from '../port/ts.mjs';

const path = process.argv[2] ?? 'artifacts/gameplay-audit/pedal-boundaries/boundaries.jsonl';
const rows = readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse);
await withSources(async (load) => {
  const { controlNativeSprint } = await load('/src/simulation/nativePlayerSprint.ts');
  const { stepBmxPedalControl } = await load('/src/simulation/nativeBmxPedalControl.ts');
  const results = {};
  for (const [index, pair] of rows.entries()) {
    for (const [key, reference] of [
      ['sprint', pair[0]],
      ['bmx', pair[1]],
    ]) {
      if (!reference) continue;
      const { input: i, ...native } = reference;
      const web = Object.fromEntries(Object.keys(native).map((k) => [k, i[k]]));
      const common = { ...i, sprintDisabled: i.disabled };
      if (key === 'sprint') {
        web.factor = controlNativeSprint(
          web,
          i.mode,
          { ...common, moving: i.axisX !== 0 || i.axisY !== 0, inVehicle: i.vehicle },
          i.timeStep,
        );
      } else {
        stepBmxPedalControl(web, { ...common, fastBlend: i.fastBlend ?? undefined, capacity: 450 }, i.ts);
      }
      const report = (results[key] ??= { checked: 0, differing: 0, fields: {}, examples: [] });
      report.checked++;
      const fields = Object.keys(native).filter((k) => native[k] !== web[k]);
      if (fields.length) {
        report.differing++;
        for (const field of fields) {
          const entry = (report.fields[field] ??= { count: 0, maxDelta: 0 });
          entry.count++;
          const delta = Math.abs(native[field] - web[field]);
          if (delta > entry.maxDelta) {
            entry.maxDelta = delta;
            entry.worst = index;
          }
        }
        if (report.examples.length < 4) report.examples.push({ index, input: i, native, web });
      }
    }
  }
  console.log(JSON.stringify(results, null, 2));
});
