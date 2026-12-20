// Run after gameplay-index.mjs, with a development server serving the same world.
// Read the literal requests through the browser's own decoders, without spawning entities.
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const output = process.argv[2] ?? 'artifacts/gameplay-audit';
const port = Number(process.argv[3] ?? 5189);
const rows = readFileSync(join(output, 'request-sites.tsv'), 'utf8').trimEnd().split('\n').slice(1);
const entries = new Map();
let other = 0, dynamic = 0;
for (const row of rows) {
  const [script, offset, kind, value] = row.split('\t');
  if (!value) { dynamic++; continue; }
  if (kind === 'other') { other++; continue; }
  const key = kind + '/' + value;
  if (!entries.has(key)) entries.set(key, { kind, value, scripts: new Set(), count: 0, first: script + '@' + offset });
  const item = entries.get(key);
  item.scripts.add(script);
  item.count++;
}
const browser = await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
  : { channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + port + '/models.html');
  const results = await page.evaluate(async (items) => {
    const [{ openWorldPedestrians }, { openStaticWorldVehicles }, { loadWorldAnimationBlock }] =
      await Promise.all(['worldPedestrians', 'staticWorldVehicles', 'worldPedAnimations']
        .map(name => import('/src/assets/' + name + '.ts')));
    const url = new URL('/play/world/', location.href).href;
    const [{ openStaticWorldSource }, { ScriptObjectViews }, { THREE }] = await Promise.all(
      ['/src/assets/staticWorldSource.ts', '/src/simulation/ScriptObjectViews.ts', '/tests/fixtures/native-render-dependencies.ts']
        .map(path => import(path)));
    const { source, ideRecords } = await openStaticWorldSource(url);
    const views = new ScriptObjectViews(new THREE.Scene(), url, ideRecords);
    const pedestrians = await openWorldPedestrians(url);
    const vehicles = await openStaticWorldVehicles(source);
    for (const item of items) {
      const {kind, value} = item;
      try {
        if (kind === 'animation') {
          if (!await loadWorldAnimationBlock(source, value)) throw Error('No archive entry');
        } else if (kind === 'object') {
          const model = views.scriptObjectModel(value);
          if (!model) throw Error('No scene model');
          try {
            await model.retain(item);
            if (!model.resident()) throw Error('No resident scene model');
          } finally { model.release(item); }
        } else if (kind === 'vehicle') {
          const id = Number(value);
          try { await vehicles.retainModel(id, item); }
          finally { vehicles.releaseModel(id, item); }
        } else {
          const name = kind === 'actor' ? value : pedestrians.pedModelName(Number(value));
          if (!name) throw Error('No pedestrian definition');
          try { await pedestrians.retainCharacter(name, item); }
          finally { pedestrians.releaseCharacter(name, item); }
        }
        item.result = 'decoded';
      } catch (error) {
        item.result = String(error).replace(/[\t\n\r]/g, ' ');
      }
    }
    views.dispose();
    return items;
  }, [...entries.values()].map(item => ({ ...item, scripts: item.scripts.size })));
  const columns = ['kind', 'value', 'count', 'scripts', 'first', 'result'];
  const table = [columns, ...results.map(item => columns.map(key => item[key]))];
  writeFileSync(join(output, 'mission-assets.tsv'), table.map(row => row.join('\t')).join('\n') + '\n');
  const failures = results.filter(item => item.result !== 'decoded');
  console.log({ sites: rows.length, dynamic, other, unique: results.length, failures });
} finally {
  await browser.close();
}
