// Isolated test of the return marker. Both rendezvous use explicit vehicle placement.
// This does not measure ordinary riding or the difficulty of either leg.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const port = Number(process.argv[2] ?? 5331);
const stopped = process.argv[3] !== 'moving';
const root = 'artifacts/gameplay-audit/ride-arrival' + (stopped ? '-stopped' : '');
mkdirSync(root, { recursive: true });
const src = readFileSync('tests/browser/mission-sweep.spec.ts', 'utf8').replaceAll(
  "from './",
  "from '../../../tests/browser/",
);
const anchor = '    if(sweep.stageIntro1First&&!sweep.intro1FirstPlacement';
if (!src.includes(anchor)) throw Error('Sweep changed');
writeFileSync(
  root + '/audit.spec.ts',
  src.replace(
    anchor,
    `
    if(id===11&&fileOffset===466843&&m.playerControl&&!sweep.stagedReturn){
      const bike=t.locals.getInt32(37*4,true);
      const friend=t.locals.getInt32(66*4,true);
      const other=r.world.pedVehicle(friend);
      if(other>0&&r.world.pedVehicle(1)===bike){
        sweep.stagedReturn=true;
        r.world.clearPedTasks(1);
        // Reproduce the stopped leader. The moving control leaves his original drive task running.
        ${stopped ? 'r.world.clearPedTasks(friend);' : ''}
        for(const [handle,x,y] of [[bike,2498.606,-1663.321],[other,2500,-1663]]){
          r.world.setVehicleCoordinates(handle,x,y,12.86);
          r.world.setVehicleForwardSpeed(handle,0);
        }
        r.world.setVehicleHeading(bike,144);
        botAction={action:'stage return outside the home marker'};
      }
    }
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
      SWEEP: '11',
      SWEEP_NATIVE_STATE: '1',
      SWEEP_BOT: '1',
      SWEEP_STAGE_INTRO1_FIRST: '1',
      SWEEP_ACTIONS: '1',
      SWEEP_SECONDS: '165',
      SWEEP_REPORT_PATH: root + '/report.json',
    },
  },
);
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;

if (run.status === 0) {
  const result = JSON.parse(readFileSync(root + '/report.json', 'utf8')).results[0];
  assert(
    result.timeline.some((t) => JSON.stringify(t).includes('stage return outside')),
    'Return placement never ran',
  );
  if (stopped)
    assert(
      result.timeline.some((t) => t.decision.includes('drive to marked area')),
      'Driver missed marker',
    );
  assert.equal(result.passed, 'INTRO_1');
}
