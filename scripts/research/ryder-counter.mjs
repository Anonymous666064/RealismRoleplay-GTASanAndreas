// Make a temporary, instrumented copy of the repository sweep. Tests and runtime sources stay unchanged.
// Run against an existing local Vite server after the game assets have been published.
// node scripts/research/ryder-counter.mjs 5331 observe|edge|budget|radar
// At this revision budget ($50) and radar ($51) can exit with a cash assertion failure after a mission pass.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const port = Number(process.argv[2] ?? 5331);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Expected a local server port');
const mode = process.argv[3] ?? 'edge';
if (!['edge', 'observe', 'budget', 'radar'].includes(mode)) throw Error('Use edge, observe, budget or radar');
const dir = 'artifacts/counter-' + mode;
mkdirSync(dir, { recursive: true });
const source = readFileSync('tests/browser/mission-sweep.spec.ts', 'utf8').replaceAll(
  "from './",
  "from '../../tests/browser/",
);
const anchor = '   // Triangle is the enter-car key.';
if (source.split(anchor).length !== 2) throw Error('Check the current sweep menu-back hook');
async function counter(page, mode, path) {
  const read = () =>
    page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        w = r.world,
        b = r.game;
      const t = r.active.find((a) => a.thread.name === 'INTRO2')?.thread;
      const p = w.pedPosition(1);
      const [x, y, z] = [678, 679, 680].map((i) => r.globals.getFloat32(i * 4, true));
      return {
        time: Math.round(m.elapsed),
        player: [p.x, p.y, p.z],
        target: [x, y, z],
        inside: Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1 && Math.abs(p.z - z) <= 3,
        stopped: w.pedIsStopped(1),
        ground: g.sim.player.grounded,
        speed: g.sim.player.speed,
        area: b.currentArea,
        control: m.playerControl,
        menu: b.menus.inUse.some(Boolean),
        cash: g.sim.money,
        hair: b.stats.get(31),
        meal: b.stats.get(20),
        state: r.globals.getInt32(352, true),
        offset: t && t.ip - t.base,
        gaveUp: m.gaveUp,
      };
    });
  const first = await read();
  if (first.area !== 5 || !first.meal) return false;
  const trace = [first];
  const log = async (label) => {
    const v = { label, ...(await read()) };
    trace.push(v);
    console.log('counter', JSON.stringify(v));
    return v;
  };
  const move = (dy) =>
    page.evaluate(
      ({ target, dy }) => {
        const g = window.__game;
        const [x, y, z] = target;
        g.placePlayer(x, z - 1, -y + dy);
      },
      { target: first.target, dy },
    );
  if (mode === 'edge') {
    await move(1.4);
    await page.waitForTimeout(180);
    await log('offset player');
  }
  await page.keyboard.press('KeyF', { delay: 150 });
  for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(500);
    const s = await log('after back');
    if (s.menu && i === 2) await page.keyboard.press('KeyF', { delay: 150 });
    if (s.offset !== 6774) break;
  }
  const last = trace.at(-1);
  if (mode === 'edge' && !last.menu && last.offset === 6774 && last.state === 3 && !last.inside) {
    await page.screenshot({ path: path + '/locked.jpg' });
    await move(0);
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(270);
      const s = await log('return to target');
      if (s.offset !== 6774) break;
    }
  }
  return trace;
}
// Observe the list passed to NativeMap, with its actual player position and door association.
// Keep the sweep's original inputs, including its own shop exit handling.
async function radarSample(page) {
  return page.evaluate(async () => {
    const g = window.__game,
      m = g.missionForProfiling(),
      r = m.runtime,
      b = r.game;
    if (!window.auditMap) {
      const { NativeMap } = await import('/src/ui/NativeMap.ts');
      const set = NativeMap.prototype.setLiveBlips;
      window.auditMap = { seen: [], balances: [] };
      NativeMap.prototype.setLiveBlips = function (blips) {
        window.auditMap.blips = blips;
        return set.call(this, blips);
      };
    }
    const log = window.auditMap;
    if (log.balances.at(-1) !== g.sim.money) {
      log.balances.push(g.sim.money);
      console.log('shop balance', log.balances);
    }
    for (const t of b.radar.traces) {
      if (!t.tracking || t.entryExit == null || t.position.z < 900) continue;
      const key = t.entryExit + '-' + b.currentArea;
      if (log.seen.includes(key)) continue;
      const door = g.entryExitEntrance(t.entryExit);
      const entry = g.entryExits().pool[t.entryExit];
      const dest = entry?.link ?? entry;
      if (!door || !dest) continue;
      const point =
        b.currentArea === 0 && dest.area !== 0
          ? {
              x: t.position.x + door.x - dest.exit[0],
              y: t.position.y + door.y - dest.exit[1],
            }
          : t.position;
      const blip =
        log.blips?.find((v) => Math.abs(v.x - point.x) < 0.01 && Math.abs(v.z + point.y) < 0.01) ??
        log.blips?.find((v) => Math.abs(v.x - t.position.x) < 0.01 && Math.abs(v.z + t.position.y) < 0.01);
      if (!door || !blip) continue;
      log.seen.push(key);
      const p = r.world.pedPosition(1);
      return {
        key,
        ms: Math.round(m.elapsed),
        area: b.currentArea,
        control: m.playerControl,
        position: p,
        door,
        raw: t.position,
        blip,
        distanceToDoor: Math.hypot(p.x - door.x, p.y - door.y),
        distanceToBlip: Math.hypot(p.x - blip.x, p.y + blip.z),
        doorToBlip: Math.hypot(door.x - blip.x, door.y + blip.z),
      };
    }
    return null;
  });
}
const injected =
  mode === 'radar'
    ? `
   if(id===12){
     const radarSample = ${radarSample.toString()}
     const sample=await radarSample(page)
     if(sample){
       console.log('LIVE MAP',JSON.stringify(sample))
       writeFileSync('${dir}/map-'+sample.key+'.json',JSON.stringify(sample,null,2))
       await page.screenshot({path:'${dir}/map-'+sample.key+'.jpg'})
     }
   }
`
    : `
   if(id===12&&'${mode}'==='budget'){
     const balance=await page.evaluate(()=>{const g=window.__game,b=g.missionForProfiling().runtime.game;return {cash:g.sim.money,hair:b.stats.get(31),food:b.stats.get(20)}})
     if(balance.hair&&balance.cash<=2)console.log('balance',JSON.stringify(balance))
   }
   if((s.bot as {action?:string}|null)?.action==='menu back'&&id===12){
    const counter = ${counter.toString()}
    const trace=await counter(page,'${mode}','${dir}')
    if(trace){writeFileSync('${dir}/counter.json',JSON.stringify(trace,null,2));s.bot=undefined}
   }
`;
writeFileSync(dir + '/audit.spec.ts', source.replace(anchor, injected + '\n' + anchor));
writeFileSync(
  dir + '/playwright.config.ts',
  `import base from '../../playwright.config'
export default {testDir:'.',testMatch:'audit.spec.ts',workers:1,use:{...base.use,baseURL:'http://127.0.0.1:${port}'}}`,
);
const run = spawnSync(
  process.execPath,
  [
    'node_modules/@playwright/test/cli.js',
    'test',
    '--config',
    dir + '/playwright.config.ts',
    '--output',
    dir + '/pw-out',
    '--reporter=list',
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      SWEEP_VERIFY_INTRO2: '1',
      SWEEP_CASH: mode === 'budget' ? '50' : mode === 'radar' ? (process.env.SWEEP_CASH ?? '51') : '350',
      SWEEP_ACTIONS: '1',
      SWEEP_REPORT_PATH: dir + '/mission.json',
    },
  },
);
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
