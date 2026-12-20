// Run against a PLAYWRIGHT_TEST Vite server. Pass a port and optional trial count.
// The exit rate is an observation. Timing varies with input and render frames.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withSources } from '../port/ts.mjs';
import { startNewGame } from './start-game.mjs';
import { touchRideInput } from './touch-ride-input.mjs';

const landing = process.argv[3] === '--landing';
const pedal = process.argv[3] === '--pedal';
const port = Number(process.argv[2]),
  trials = landing ? 3 : Number(process.argv[pedal ? 4 : 3] ?? 8);
if (!Number.isInteger(port) || port < 1 || port > 65535 || !Number.isInteger(trials) || trials < 1)
  throw Error('Expected port [trials | --pedal [trials] | --landing]');
const { endStoryMission } = await withSources((load) => load('/tests/browser/freeRoam.ts'));
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
try {
  for (let i = 0; i < trials; i++) {
    const page = await browser.newPage({
      baseURL: 'http://127.0.0.1:' + port,
      hasTouch: true,
      isMobile: true,
      viewport: { width: 667, height: 375 },
    });
    try {
      const omit = landing ? [null, 0, 15][i] : null;
      const trial = landing ? 'landing-' + (omit ?? 'both') : pedal ? 'pedal-' + i : i;
      const dir = 'artifacts/gameplay-audit/bowl-hops/' + trial;
      mkdirSync(dir, { recursive: true });
      await stage(page);
      if (landing) await replayLanding(page, dir, omit);
      else await ride(page, dir, pedal ? null : 1909 + (i % 4));
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

async function stage(page) {
  await page.addInitScript(() =>
    localStorage.setItem(
      'grove-touch-v1',
      JSON.stringify({ steering: 'arrows', steeringChosen: true, buttonScale: 1.3 }),
    ),
  );
  await page.goto('/?touch=1');
  await startNewGame(page, true);
  await endStoryMission(page);
  await page.evaluate(() =>
    window.__game.missionForProfiling().runtime.world.setPedCoordinates(1, 1914, -1389, 10),
  );
  await page.waitForFunction(() => {
    const g = window.__game;
    return Math.abs(g.sim.player.position.x - 1914) < 1 && g.sim.player.grounded;
  });
  // The north side of the first bowl at 278 s in the cross-ride trace.
  const id = await page.evaluate(() =>
    window.__game.missionForProfiling().vehicles.create(481, { x: 1913.25, y: -1381.24, z: -100 }, 270),
  );
  await page.waitForFunction(
    (id) => window.__game.missionForProfiling().vehicles.entity(id)?.body.isEnabled(),
    id,
  );
  await page.evaluate((id) => window.__game.missionForProfiling().runtime.world.warpPedIntoCar(1, id), id);
  await page.waitForFunction((id) => window.__game.missionForProfiling().runtime.world.pedVehicle(1) === id, id);
}
async function ride(page, dir, takeoff) {
  const phone = await touchRideInput(page, dir);
  const press = async (...keys) => {
    if ((await phone.drive(keys, true)) === false) throw Error('Missing touch button');
  };
  await page.evaluate(() => {
    const g = window.__game,
      b = g.fleet().occupiedBike,
      orig = b.beforeStep,
      rows = (window.bankRows = []);
    let launch, drive;
    const contact = b.rearPedalContact;
    b.rearPedalContact = function (...args) {
      drive = contact.apply(this, args);
      return drive;
    };
    const hop = b.launchBunnyHop;
    b.launchBunnyHop = function (charge) {
      const wheels = b.wheelContacts(),
        v = b.body.linvel(),
        p = b.body.translation();
      hop.call(this, charge);
      launch = { charge, wheels, front: b.hopFront, rear: b.hopRear, p, v, after: b.body.linvel() };
    };
    b.beforeStep = function (...args) {
      const [dt, input] = args,
        p = b.body.translation(),
        v = b.body.linvel(),
        av = b.body.angvel(),
        q = b.body.rotation();
      drive = undefined;
      const r = orig.apply(this, args);
      rows.push({
        launch,
        drive,
        axles: b.wheelContacts(),
        p,
        v,
        q,
        av,
        dt,
        t: g.gameTimeMs(),
        steer: input.steer,
        gas: input.pedals.accelerate,
        brake: input.pedals.reverse,
        press: input.sprintJustPressed,
        sprint: input.sprint,
        force: b.gasPedal,
        pedal: b.pedalCoefficient,
        boost: b.playerBoost,
        speed: g.sim.player.sprintButtonSpeed,
        hop: b.controlJump,
        air: b.airborne,
        after: b.body.linvel(),
        turn: b.body.angvel(),
      });
      launch = undefined;
      return r;
    };
  });
  const wait = async (ms) => {
    const start = await page.evaluate(() => window.__game.gameTimeMs());
    await page.waitForFunction((until) => window.__game.gameTimeMs() >= until, start + ms);
  };
  const position = () => page.evaluate(() => window.__game.fleet().occupiedBike?.body.translation());
  await page.getByRole('button', { name: 'Steer left', exact: true }).waitFor();
  await press('ArrowLeft', 'KeyW');
  await wait(1000);
  const bank = await position();
  await press('KeyS');
  await wait(3700);
  const floor = await position();
  // The pedal-only comparison holds Gas through the same approach.
  await press('KeyW');
  if (takeoff !== null) {
    await page.waitForFunction((x) => window.__game.fleet().occupiedBike.body.translation().x >= x, takeoff, {
      timeout: 4000,
    });
    await press('KeyW', 'ControlLeft');
    await wait(340);
    await press('KeyW');
  }
  const exit = await page.evaluate(async () => {
    const g = window.__game,
      start = g.gameTimeMs(),
      bike = g.fleet().occupiedBike;
    while (bike.occupied && g.gameTimeMs() - start < 5000) {
      const at = bike.body.translation();
      if (at.x > 1921 && at.y > 12.8 && !bike.airborne && Math.abs(bike.body.linvel().y) < 4) break;
      await new Promise(requestAnimationFrame);
    }
    return { at: bike.body.translation(), mounted: bike.occupied, airborne: bike.airborne };
  });
  await page.screenshot({ path: dir + '/exit.jpg' });
  const rows = await page.evaluate(() => window.bankRows);
  await press();
  writeFileSync(dir + '/data.json', JSON.stringify(rows));
  const launch = rows.find((row) => row.launch)?.launch;
  if (!launch && takeoff !== null) throw Error('Hop callback never ran');
  if (launch && takeoff === null) throw Error('Unexpected hop during pedal-only approach');
  const impulse = launch
    ? Math.hypot(launch.after.x - launch.v.x, launch.after.y - launch.v.y, launch.after.z - launch.v.z)
    : 0;
  const cleared = exit.at.x > 1921 && exit.at.y > 12.8 && exit.mounted && !exit.airborne;
  const summary = { takeoff, bank, floor, launch, impulse, exit, cleared };
  writeFileSync(dir + '/result.json', JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
}

// Replay the measured pose 40 steps after launch, four steps before impact.
// Omit one contact at a time in separate pages. Physics and controller
// velocities are sampled on either side of beforeStep, before integration.
async function replayLanding(page, dir, omit) {
  const rows = await page.evaluate(async (omit) => {
    const g = window.__game,
      b = g.fleet().occupiedBike,
      before = b.beforeStep,
      world = g.sim.world,
      body = b.body,
      rows = [];
    const sources = g.terrainForProfiling()?.sources;
    if (body.numColliders() !== 16 || !b.isTyreCollider(body.collider(15).handle))
      throw Error('Unexpected BMX shapes');
    b.beforeStep = function (dt, input, ...rest) {
      if (!rows.length) {
        if (omit !== null) body.collider(omit).setEnabled(false);
        body.setTranslation({ x: 1915.599609375, y: 12.3773775100708, z: 1379.882568359375 }, true);
        body.setRotation(
          { x: -0.1408701092004776, y: 0.8558880686759949, z: -0.39145028591156006, w: -0.3072100877761841 },
          true,
        );
        body.setLinvel({ x: 0.4005390703678131, y: -5.660318374633789, z: 0.5899899005889893 }, true);
        body.setAngvel({ x: -0.012892991304397583, y: -1.0183131694793701, z: 0.011003434658050537 }, true);
      }
      const hits = [];
      // The first frame still has contacts from the old staging position.
      for (let i = 0; rows.length && i < body.numColliders(); i++) {
        const c = body.collider(i);
        world.contactPairsWith(c, (other) =>
          world.contactPair(c, other, (m) => {
            for (let j = 0; j < m.numContacts(); j++) {
              hits.push({
                i,
                wheel: b.isTyreCollider(c.handle),
                model: sources?.get(other.handle)?.modelName,
                normal: m.normal(),
                distance: m.contactDist(j),
              });
            }
          }),
        );
      }
      const pre = body.angvel(),
        v = body.linvel(),
        p = body.translation(),
        q = body.rotation();
      const result = before.call(
        this,
        dt,
        { ...input, throttle: 1, pedals: { accelerate: 1, reverse: 0 }, brake: false, steer: 0 },
        ...rest,
      );
      rows.push({ hits, p, q, v, pre, post: body.angvel(), mounted: b.occupied });
      return result;
    };
    try {
      for (let i = 0; i < 180 && rows.length < 45; i++) await new Promise(requestAnimationFrame);
      return rows.slice(0, 45);
    } finally {
      b.beforeStep = before;
    }
  }, omit);
  writeFileSync(dir + '/contacts.json', JSON.stringify(rows));
  const hit = rows.findIndex((r) => r.hits.some((h) => h.model === 'laeskateparkla'));
  if (rows.length !== 45 || hit < 1) throw Error('Did not capture the bank landing');
  const heading = ({ x, y, z, w }) => Math.atan2(-2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
  let turn = 0;
  for (let i = hit; i < rows.length; i++) {
    const delta = heading(rows[i].q) - heading(rows[i - 1].q);
    turn += Math.atan2(Math.sin(delta), Math.cos(delta));
  }
  console.log(
    JSON.stringify({
      omit,
      hit,
      mounted: rows.every((r) => r.mounted),
      beforeControl: Math.hypot(...Object.values(rows[hit].pre)),
      afterControl: Math.hypot(...Object.values(rows[hit].post)),
      peakYaw: Math.max(...rows.map((r) => Math.abs(r.pre.y))),
      turnDegrees: (turn * 180) / Math.PI,
      exit: rows.at(-1).p,
    }),
  );
}
