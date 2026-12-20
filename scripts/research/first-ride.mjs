// The default ride watches both INTRO1 scenes. The shorter comparison runs skip them explicitly.
// Use a distinct output label when repeating a route across revisions.
// Preserve an incremental timeline even if the route never reaches the next checkpoint.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const port = Number(process.argv[2] ?? 5331);
const mode = process.argv[3] ?? 'ride';
if (!['ride', 'full', 'short', 'north', 'recovery', 'roads'].includes(mode)) throw Error('Unknown ride');
const label = process.argv[4] ?? mode;
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Invalid output label');
const root = 'artifacts/gameplay-audit/first-' + label;
mkdirSync(root, { recursive: true });
function observe() {
  const keys = new Set();
  window.addEventListener('keydown', (e) => keys.add(e.code), true);
  window.addEventListener('keyup', (e) => keys.delete(e.code), true);
  let sent = 0,
    previous = '';
  setInterval(() => {
    const g = window.__game,
      m = g?.missionForProfiling?.(),
      r = m?.runtime;
    if (!r) return;
    const t = r.active.find((s) => s.thread.base > 0 && s.thread.thisMustBeTheOnlyMissionRunning)?.thread;
    const cs = r.game.cutscene,
      clock = g.gameTimeMs(),
      signature = [t?.name, cs.name, cs.running, m.playerControl].join('/');
    if (signature === previous && clock - sent < (m.playerControl ? 140 : 500)) return;
    previous = signature;
    sent = clock;
    const w = r.world,
      cam = g.render().camera,
      player = w.pedPosition(1),
      ride = g.fleet()?.occupiedBike;
    const row = {
      clock,
      wall: Math.round(performance.now()),
      mission: t?.name,
      ip: t && t.ip - t.base,
      scene: cs.running ? cs.name : null,
      sceneMs: cs.time,
      wide: r.game.widescreenOn,
      control: m.playerControl,
      help: r.game.help.message,
      keys: [...keys],
      player,
      health: g.sim.player.health,
      vehicle: w.pedVehicle(1),
      camera: cam.position,
      fov: cam.fov,
      passes: r.game.stats.get(147),
      stage: r.globals.getInt32(448 * 4, true),
    };
    if (ride) {
      const at = ride.body.translation(),
        q = ride.body.rotation();
      row.bike = {
        at,
        speed: ride.speed(),
        gas: ride.gasPedal,
        brake: ride.brakePedal,
        steer: ride.steer,
        boost: ride.playerBoost,
        forward: [-2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)],
      };
      row.nearby = [];
      for (const c of g.fleet().cars) {
        if (c.disposed || !c.car.body.isEnabled()) continue;
        const p = c.car.body.translation(),
          distance = Math.hypot(at.x - p.x, at.z - p.z);
        if (distance < 15 || (c.modelId === 412 && distance < 100)) {
          const ai = g.scriptCars().missions.get(c);
          row.nearby.push({
            id: c.modelId,
            distance,
            p,
            v: c.car.body.linvel(),
            mission: c.missionCar,
            kind: ai?.kind,
            release: ai?.bicycleEscort?.blockedRider?.release,
            blocked: ai?.bicycleEscort?.blockedRider?.since,
            side: ai?.escort,
            leader: ai?.target === ride,
            temp: ai?.temp?.action,
            cruise: ai?.cruise,
            gas: c.gasPedal,
            steer: c.steerAngle,
            contact: c.hasBodyContact(ride),
          });
        }
      }
    }
    if (t?.name === 'INTRO1') {
      row.group = [];
      for (const i of [65, 66, 67]) {
        const h = t.locals.getInt32(4 * i, true);
        if (h <= 1 || !w.pedExists(h)) continue;
        const ped = m.peds.entity(h);
        const vehicle = w.pedVehicle(h);
        const bike = vehicle > 0 && m.vehicles.entity(vehicle);
        const body = bike?.car?.body;
        const ai = bike && g.scriptCars().missions.get(bike);
        const v = body?.linvel();
        row.group.push({
          i,
          h,
          p: w.pedPosition(h),
          vehicle,
          walk:
            !vehicle && ped
              ? {
                  heading: ped.actor.player.heading,
                  speed: ped.actor.player.speed,
                  task: ped.order?.kind,
                  seek: ped.order?.seek,
                  approach: ped.order?.approach?.point,
                  blocked: ped.blocked,
                  waiting: !!ped.collisionWait,
                  impulse: ped.impulse,
                  flee: ped.flee,
                  angry: ped.retaliate,
                  avoid: !!ped.avoid,
                  detour: !!ped.walkRound,
                  reaction: ped.view.reactionName,
                  down: ped.down,
                }
              : undefined,
          ride: body && {
            enabled: body.isEnabled(),
            dynamic: body.isDynamic(),
            frozen: bike.frozen,
            loaded: g.scriptCars().paths()?.hasArea?.(body.translation().x, body.translation().z),
            mission: bike.missionCar,
            ghost: bike.onGhostRoad,
            road: bike.scriptGhostRoad,
            playersVehicle: bike.playersVehicle,
            waiting: bike.waitingForCollision,
            link: !!ai?.link,
            kind: ai?.kind,
            goal: ai?.goal,
            throttle: bike.autopilot?.throttle,
            gas: bike.gasPedal,
            steer: bike.steer,
            speed: Math.hypot(v.x, v.z),
          },
        });
      }
    }
    window.sendSnapshot(row);
  }, 70);
}
const anchor = "  await page.goto('/');await page.getByRole";
const spec = readFileSync('tests/browser/mission-sweep.spec.ts', 'utf8').replaceAll(
  "from './",
  "from '../../../tests/browser/",
);
if (!spec.includes(anchor)) throw Error('Sweep start changed');
writeFileSync(
  root + '/audit.spec.ts',
  spec
    .replace(
      anchor,
      `  const output=await import('node:fs');
  output.writeFileSync('${root}/trace.jsonl','');
  await page.exposeFunction('sendSnapshot',(r:any)=>output.appendFileSync('${root}/trace.jsonl',JSON.stringify(r)+'\\n'));
  await page.addInitScript(${observe.toString()});
` + anchor,
    )
    .replace(
      "await skipPrologueScene(page,'PROLOG1');",
      mode === 'full' ? '' : "await skipPrologueScene(page,'PROLOG1');",
    )
    .replace('},undefined,{timeout:60000});\n  }else{', '},undefined,{timeout:380000});\n  }else{')
    .replace('keyboardTutorial?120000', 'keyboardTutorial?480000'),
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
      SWEEP_REPORT_PATH: root + '/report.json',
      SWEEP_SECONDS: '420',
      SWEEP_ACTIONS: '1',
      SWEEP_FRESH_INTRO1: '1',
      SWEEP_FULL_CUTSCENES: ['short', 'recovery', 'roads'].includes(mode) ? '0' : '1',
      SWEEP_TUTORIAL_KEYBOARD: process.env.STAGE_HOUSE === '1' ? '0' : '1',
      SWEEP_INTRO1_KEYBOARD: '1',
      SWEEP_INTRO1_WIDE_TURN: '1',
      SWEEP_INTRO1_NORTH_ROUTE: mode === 'north' ? 'early' : mode === 'roads' ? 'road-centers' : '',
      SWEEP_INTRO1_PEDAL_TAPS: '1',
      SWEEP_WATCH: '65,66,67',
      SWEEP_GLOBALS: '448,65',
      SWEEP_LOCALS: '45',
    },
  },
);
process.exitCode = run.status ?? 1;
