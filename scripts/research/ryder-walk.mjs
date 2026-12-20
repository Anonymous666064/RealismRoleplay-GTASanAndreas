// Observe the live player's trajectory and script state without changing sweep decisions.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const port = Number(process.argv[2] ?? 5331),
  label = process.argv[3] ?? 'baseline';
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Invalid label');
const root = 'artifacts/gameplay-audit/counter-' + label;
mkdirSync(root, { recursive: true });
import { monitor, monitorVehicleWait } from './counter-monitor.mjs';
const observe = process.argv.includes('--vehicle-wait') ? monitorVehicleWait : monitor;
const anchor = "  await page.goto('/');await page.getByRole";
const src = readFileSync('tests/browser/mission-sweep.spec.ts', 'utf8').replaceAll(
  "from './",
  "from '../../../tests/browser/",
);
if (!src.includes(anchor)) throw Error('Sweep changed');
writeFileSync(root + '/trace.jsonl', '');
writeFileSync(
  root + '/audit.spec.ts',
  src.replace(
    anchor,
    `  const io=await import('node:fs');
  await page.exposeFunction('counterTick',(v:any)=>io.appendFileSync('${root}/trace.jsonl',JSON.stringify(v)+'\\n'));
  await page.addInitScript(${observe.toString()});
` + anchor,
  ),
);
writeFileSync(
  root + '/playwright.config.ts',
  `import base from '../../../playwright.config'
export default {testDir:'.',testMatch:'audit.spec.ts',workers:1,use:{...base.use,baseURL:'http://127.0.0.1:${port}'}}`,
);
const run = spawnSync(
  process.execPath,
  [
    'node_modules/@playwright/test/cli.js',
    'test',
    '--config',
    root + '/playwright.config.ts',
    '--output',
    root + '/pw-out',
    '--reporter=list',
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      SWEEP_VERIFY_INTRO2: '1',
      SWEEP_ACTIONS: '1',
      SWEEP_SECONDS: '430',
      SWEEP_REPORT_PATH: root + '/report.json',
    },
  },
);
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
