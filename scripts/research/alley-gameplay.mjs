// Start from a fresh prologue. Movement tests use real keyboard/touch input.
// Staged modes place CJ, add a vehicle, or assign an NPC to the tutorial bike before testing entry.
import { startNewGame } from './start-game.mjs';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const mode = process.argv[3] ?? 'mount';
const inputs = [
  'mount',
  'auto',
  'cancel',
  'early-away',
  'late-away',
  'crouch',
  'idle',
  'walkoff',
  'actions',
  'phone',
  'phone-repeat',
  'climb',
  'climb-repeat',
  'climb-hold',
  'air',
  'pause-entry',
];
const staged = [
  'behind',
  'wall',
  'range',
  'car',
  'car-open',
  'car-wall',
  'motor',
  'motor-wall',
  'phone-corner',
  'phone-rider',
  'contact-free',
  'contact-walk',
  'contact-return',
  'contact-veto',
];
if (!inputs.includes(mode) && !staged.includes(mode)) throw Error('Choose ' + [...inputs, ...staged].join(', '));
const touch = mode.startsWith('phone');
const dir = (process.argv.includes('--recheck') ? 'artifacts/gameplay-audit/rechecks/' : 'artifacts/gameplay-audit/') + 'alley-' + mode;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const samples = [],
  errors = [],
  keys = [];
try {
  const page = await browser.newPage(
    touch
      ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 800 } },
  );
  await page.exposeFunction('recordAuditInput', (v) => keys.push(v));
  await page.addInitScript(() => {
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(
        type,
        (event) => {
          if (event.code !== 'KeyF') return;
          const g = window.__game;
          window.recordAuditInput({
            type,
            code: event.code,
            repeat: event.repeat,
            ms: Math.round(g.missionForProfiling().elapsed),
            climbing: g.sim.climbing,
          });
        },
        true,
      );
    }
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] ?? 5331) + '/' + (touch ? '?touch=1' : ''));
  await startNewGame(page, touch);
  await page.waitForFunction(
    () => {
      const cs = window.__game?.missionForProfiling()?.runtime.game.cutscene;
      return cs?.running && cs.name === 'PROLOG1' && cs.time > 0;
    },
    undefined,
    { timeout: 90000 },
  );
  const tapButton = async (name) => page.getByRole('button', { name, exact: true }).tap({ timeout: 15000 });
  if (touch) await tapButton('Skip');
  else await page.keyboard.press('Space', { delay: 150 });
  await page.waitForFunction(
    () => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime;
      return (
        m.playerControl &&
        r.game.displayAreaName &&
        g.sim.money === 350 &&
        m.vehicles.entity(r.globals.getInt32(240, true))?.body.isEnabled() &&
        g.sim.player.grounded
      );
    },
    undefined,
    { timeout: 90000 },
  );
  const wait = (ms) => page.waitForTimeout(ms);
  const capture = async (label, shot = false) => {
    const s = await page.evaluate((label) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        b = r.game,
        h = r.globals.getInt32(240, true),
        p = g.sim.player,
        w = r.world,
        state = g.state(),
        v = m.vehicles.entity(h),
        f = g.fleet(),
        bike = f?.occupiedBike;
      const msg = b.messages,
        help = b.help.message,
        brief = msg.briefs?.[0]?.key;
      const at = w.pedPosition(1);
      return {
        label,
        ms: Math.round(m.elapsed),
        position: [at.x, at.y, at.z],
        bike: h,
        bikePos: v ? [v.body.translation().x, -v.body.translation().z, v.body.translation().y] : null,
        riding: w.pedVehicle(1),
        mountPhase: g.bikeMount().phase,
        climbing: g.sim.climbing,
        carPhase: g.carEntry().phase,
        approach: g.bikeApproach(),
        occupied: bike?.modelId ?? null,
        throttle: bike?.throttle,
        brake: bike?.brake,
        steer: bike?.steer,
        charge: bike?.controlJump,
        speed: bike ? Math.hypot(bike.body.linvel().x, bike.body.linvel().z) : p.speed,
        crouched: p.crouched,
        grounded: p.grounded,
        health: p.health,
        playerControl: m.playerControl,
        paused: state.paused,
        cameraDistance: state.camera.distance,
        yaw: state.camera.yaw,
        focus: document.activeElement?.tagName,
        help,
        brief,
        briefText: brief && g.text?.(brief),
        mission: r.playerOnAMission(),
        intro: r.active.find((a) => a.thread.name === 'INTRO')?.thread.ip,
        hud: document.querySelector('.prompt')?.innerText,
        buttons: Array.from(document.querySelectorAll('button'))
          .filter((x) => x.getClientRects().length)
          .map((x) => x.ariaLabel || x.innerText)
          .filter(Boolean),
        active: r.active
          .filter((a) => ['INTRO', 'INTROST', 'INTRO1', 'INT'].includes(a.thread.name))
          .map((a) => a.thread.name),
        gaveUp: m.gaveUp,
        faults: state.subsystemFaults,
      };
    }, label);
    samples.push(s);
    console.log(
      s.ms,
      label,
      s.position.map((n) => n.toFixed(2)).join(','),
      s.speed.toFixed(2),
      s.crouched,
      s.grounded,
      s.riding,
      s.occupied,
      s.mission,
      s.help,
      s.brief,
      s.hud,
      s.active.join(),
    );
    if (shot) await page.screenshot({ path: dir + '/' + label + '.jpg', quality: 83 });
    return s;
  };
  const hold = async (keys, ms) => {
    try {
      for (const key of keys) await page.keyboard.down(key);
      await wait(ms);
    } finally {
      for (const key of keys) await page.keyboard.up(key);
    }
  };
  const press = async (key) => page.keyboard.press(key, { delay: 100 });
  const walk = async () => {
    for (let i = 0; i < 32; i++) {
      const p = await capture('approach-' + i);
      if (!p.bikePos) return false;
      const dx = p.bikePos[0] - p.position[0],
        dz = p.position[1] - p.bikePos[1];
      if (Math.hypot(dx, dz) < 1.5) return true;
      const angle = Math.atan2(
        dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw),
        -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw),
      );
      const key = ['W', 'WD', 'D', 'SD', 'S', 'SA', 'A', 'WA'][(Math.round(angle / (Math.PI / 4)) + 8) % 8];
      await hold(
        [...key].map((k) => 'Key' + k),
        125,
      );
    }
    return false;
  };
  await wait(1650);
  await capture('handoff', true);
  if (mode.startsWith('contact-')) {
    // Use the actual dispatch thread, leaving the original story globals untouched.
    await press('KeyF');
    await page.waitForFunction(
      () => {
        const r = window.__game.missionForProfiling().runtime;
        return r.world.pedVehicle(1) != null && !r.playerOnAMission() && !r.game.alreadyRunningAMissionScript;
      },
      undefined,
      { timeout: 45000 },
    );
    await wait(1000);
    await press('KeyF');
    await page.waitForFunction(
      () => {
        const g = window.__game;
        return (
          g.missionForProfiling().runtime.world.pedVehicle(1) == null &&
          g.sim.player.grounded &&
          !g.bikeMount().active
        );
      },
      undefined,
      { timeout: 30000 },
    );
    await page.evaluate((mode) => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        w = r.world;
      const [x, y, z] = [459, 460, 461].map((i) => r.globals.getFloat32(i * 4, true));
      const original = w.playerMissionGates.bind(w);
      const record = (window.auditGate = { target: [x, y, z], calls: [], released: false });
      // Only contact-veto modifies the returned gates, for a counterfactual control.
      w.playerMissionGates = (...args) => {
        const gates = original(...args),
          active = m.hasActiveScriptTask(1);
        if (r.currentThread?.name !== 'INT') return gates;
        const veto = mode === 'contact-veto' && !record.released;
        if (record.calls.length < 3 || (record.released && (record.calls.at(-1)?.veto || record.calls.at(-1)?.active))) {
          record.calls.push({
            ms: Math.round(m.elapsed),
            position: w.pedPosition(1),
            active,
            taskStatus: w.scriptTaskStatus(1, 0x05d3),
            thread: r.currentThread?.name,
            ip: r.currentThread?.ip,
            gates,
            veto,
          });
        }
        return veto ? { ...gates, nonDrivePrimaryTask: true } : gates;
      };
      w.setPedCoordinates(1, x, y, z);
      if (mode !== 'contact-free')
        w.givePedScriptedTask(1, { kind: 'goStraightToCoord', x: x - 8, y, z, speed: 4, time: -1 }, 0x05d3);
    }, mode);
    if (mode === 'contact-return') {
      // Let the real walk finish. Re-enter the marker without forcing an eligibility result.
      await page.waitForFunction(() => {
        const m = window.__game.missionForProfiling();
        return window.auditGate.calls.length && !m.hasActiveScriptTask(1);
      }, undefined, { timeout: 30000 });
      await capture('walk finished');
      await page.evaluate(() => {
        const m = window.__game.missionForProfiling(), r = m.runtime;
        if (r.game.alreadyRunningAMissionScript || r.active.some((a) => a.thread.name === 'INTRO1'))
          throw Error('The walk triggered the mission');
        if (!window.auditGate.calls.some((call) => call.active && call.gates.nonDrivePrimaryTask))
          throw Error('The contact never saw the walk');
        window.auditGate.released = true;
        r.world.setPedCoordinates(1, ...window.auditGate.target);
      });
    }
    if (mode === 'contact-veto') {
      await page.waitForFunction(() => window.auditGate.calls.length >= 2, undefined, { timeout: 15000 });
      await capture('vetoed');
      await page.evaluate(() => {
        window.auditGate.released = true;
      });
    }
    await page
      .waitForFunction(
        () => window.__game.missionForProfiling().runtime.active.some((a) => a.thread.name === 'INTRO1'),
        undefined,
        { timeout: 18000 },
      )
      .catch((err) => {
        if (err.name !== 'TimeoutError') throw err;
      });
    samples.push({ label: 'gate', ...(await page.evaluate(() => window.auditGate)) });
    await capture('dispatch', true);
    if (mode === 'contact-return' || mode === 'contact-free') {
      const launched = await page.evaluate(() =>
        window.__game.missionForProfiling().runtime.active.some((a) => a.thread.name === 'INTRO1'),
      );
      if (!launched) throw Error('Free contact failed to start INTRO1');
    }
  } else if (['car', 'motor', 'car-open', 'car-wall', 'motor-wall'].includes(mode)) {
    const handle = await page.evaluate((mode) => {
      const g = window.__game,
        m = g.missionForProfiling();
      g.placePlayer(2232, 22.99, 1261.8);
      return m.vehicles.create(
        mode.startsWith('motor') ? 461 : 492,
        { x: mode.endsWith('-wall') ? 2252.5 : 2239.37, y: -1261.78, z: -100 },
        90,
      );
    }, mode);
    await page.waitForFunction(
      (h) => {
        const v = window.__game.missionForProfiling().vehicles.entity(h);
        return (v?.body ?? v?.car?.body)?.isEnabled();
      },
      handle,
      { timeout: 45000 },
    );
    await wait(1250);
    const fixture = await page.evaluate(
      async ({ handle, mode }) => {
        const g = window.__game,
          m = g.missionForProfiling(),
          v = m.vehicles.entity(handle);
        const { RAPIER } = await import('/tests/fixtures/native-render-dependencies.ts');
        const p = (v.body ?? v.car.body).translation(),
          dz = mode === 'car-open' ? -1 : 1;
        const target = { x: p.x, z: p.z + 3.68 * dz };
        const ground = g.groundAt(target.x, target.z, 25.65);
        if (ground == null) throw Error('No floor for entry test');
        g.placePlayer(target.x, ground + 0.03, target.z);
        const h = g.sim.world.castRay(
          new RAPIER.Ray({ x: p.x, y: ground + 0.65, z: target.z }, { x: 0, y: 0, z: -dz }),
          3.68,
          true,
          RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        );
        return {
          target,
          ground,
          vehiclePosition: { x: p.x, y: p.y, z: p.z },
          model: v.modelId,
          handle,
          hit: h && {
            distance: h.timeOfImpact,
            model: g.terrainForProfiling()?.sources?.get(h.collider.handle)?.modelName,
          },
        };
      },
      { handle, mode },
    );
    console.log('FIXTURE', JSON.stringify(fixture));
    samples.push({ label: 'fixture', ...fixture });
    await wait(650);
    await capture('before', true);
    await press('KeyF');
    for (let i = 0; i < 35; i++) {
      await wait(325);
      const s = await capture('vehicle-' + i, i === 2 || i === 24);
      if (s.riding === handle && i > 6) break;
    }
  } else if (mode === 'phone-corner' || mode === 'phone-rider') {
    if (mode === 'phone-rider') {
      const testPed = await page.evaluate(() => {
        const g = window.__game,
          m = g.missionForProfiling();
        return m.peds.create(4, 'MALE01', { x: 2244, y: -1262, z: 23 });
      });
      await page.waitForFunction((h) => !!window.__game.missionForProfiling().peds.entity(h), testPed, {
        timeout: 30000,
      });
      await page.evaluate((h) => {
        const g = window.__game,
          m = g.missionForProfiling(),
          r = m.runtime;
        r.world.givePedScriptedTask(
          h,
          { kind: 'enterCarAsDriver', vehicle: r.globals.getInt32(240, true), time: -1 },
          0x05cb,
        );
      }, testPed);
      await page.waitForFunction(
        (h) => {
          const m = window.__game.missionForProfiling(),
            r = m.runtime;
          return r.world.pedVehicle(h) === r.globals.getInt32(240, true);
        },
        testPed,
        { timeout: 30000 },
      );
    } else {
      const pos = await page.evaluate(() => {
        const g = window.__game,
          m = g.missionForProfiling(),
          v = m.vehicles.entity(m.runtime.globals.getInt32(240, true)),
          p = v.body.translation();
        const x = p.x + 7.72,
          z = p.z + 7.72,
          y = g.groundAt(x, z, 25.75);
        if (y == null) throw Error('No ground');
        g.placePlayer(x, y + 0.03, z);
        return { x, y, z };
      });
      console.log('CORNER', pos);
    }
    await wait(1300);
    const near = await page.evaluate(() => {
      const g = window.__game,
        f = g.fleet(),
        m = g.missionForProfiling();
      return {
        d: f.nearestBike(true)?.distance(),
        seatTaken: m.peds.seatTaken(m.runtime.globals.getInt32(240, true), 'driver'),
        car: f.nearest?.()?.distance?.(),
        nearestCars: Array.from(f.cars, (c) => c.distance())
          .sort((a, b) => a - b)
          .slice(0, 3),
      };
    });
    console.log('NEAR', near);
    samples.push({ label: 'nearby', ...near });
    await capture('before', true);
    if (await page.getByRole('button', { name: 'Enter', exact: true }).isVisible()) await tapButton('Enter');
    await wait(420);
    await capture('attempt', true);
    await wait(3700);
    await capture('after', true);
  } else if (mode === 'wall' || mode === 'behind' || mode === 'range') {
    // Place only CJ at a ground point. The original script still owns the original bike.
    const setup = await page.evaluate(async (mode) => {
      const { RAPIER } = await import('/tests/fixtures/native-render-dependencies.ts');
      const g = window.__game,
        m = g.missionForProfiling(),
        b = m.vehicles.entity(m.runtime.globals.getInt32(240, true)),
        p = b.body.translation();
      const world = g.sim.world,
        fixed = RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
      const rays = [];
      for (let i = 0; i < 48; i++) {
        const dx = Math.cos((i * Math.PI) / 24),
          dz = Math.sin((i * Math.PI) / 24);
        const ray = new RAPIER.Ray({ x: p.x, y: p.y + 0.35, z: p.z }, { x: dx, y: 0, z: dz });
        const hit = world.castRay(ray, 4, true, fixed);
        const length = mode === 'range' ? 3.85 : mode === 'behind' ? 5.2 : 3.5;
        const x = p.x + dx * length,
          z = p.z + dz * length,
          floor = g.groundAt(x, z, p.y + 1);
        if (floor == null || Math.abs(floor - p.y) > 1.2) continue;
        const obstruction = world.intersectionWithShape(
          { x, y: floor + 1, z },
          { x: 0, y: 0, z: 0, w: 1 },
          new RAPIER.Capsule(0.45, 0.35),
          fixed,
        );
        if (obstruction) continue;
        rays.push({
          x,
          z,
          floor,
          i,
          hit: hit && {
            distance: hit.timeOfImpact,
            model: g.terrainForProfiling()?.sources?.get(hit.collider.handle)?.modelName,
          },
        });
      }
      const possible = rays.filter((r) =>
        mode === 'range' ? !r.hit : r.hit && r.hit.distance < 2.95 && r.hit.distance > 0.3,
      );
      const pick = possible.sort((a, b) => Math.abs(a.i - 12) - Math.abs(b.i - 12))[0];
      if (pick) g.placePlayer(pick.x, pick.floor + 0.03, pick.z);
      return { pick, count: possible.length, example: rays.filter((r) => r.hit).slice(0, 3) };
    }, mode);
    console.log('SETUP', JSON.stringify(setup));
    samples.push({ label: 'setup', ...setup });
    if (!setup.pick) throw Error('no suitable position');
    await wait(1050);
    const line = await page.evaluate(async () => {
      const { RAPIER } = await import('/tests/fixtures/native-render-dependencies.ts');
      const g = window.__game,
        m = g.missionForProfiling(),
        b = m.vehicles.entity(m.runtime.globals.getInt32(240, true)),
        p = b.body.translation(),
        from = g.sim.player.position;
      const dx = p.x - from.x,
        dz = p.z - from.z,
        d = Math.hypot(dx, dz);
      const hits = [0.35, 0.8, 1.25].map((rise) => {
        const h = g.sim.world.castRay(
          new RAPIER.Ray({ x: from.x, y: from.y + rise, z: from.z }, { x: dx / d, y: 0, z: dz / d }),
          d,
          true,
          RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        );
        return (
          h && {
            distance: h.timeOfImpact,
            model: g.terrainForProfiling()?.sources?.get(h.collider.handle)?.modelName,
          }
        );
      });
      return { hits, d, check: b.enterCheck() };
    });
    console.log('LINE', JSON.stringify(line));
    samples.push({ label: 'line', ...line });
    await capture('before', true);
    await press('KeyF');
    for (let i = 0; i < 16; i++) {
      await wait(135);
      await capture('cross-' + i, i === 1 || i === 9);
    }
  } else if (mode.startsWith('climb') || mode === 'air') {
    if (mode.startsWith('climb')) {
      await hold(['KeyW'], 650);
      await wait(250);
      await page.keyboard.down('KeyD');
      await wait(200);
    }
    await capture('launch');
    await press('Space');
    if (mode === 'air') await wait(405);
    else {
      for (let i = 0; i < 14; i++) {
        await wait(215);
        await capture('climb-' + i);
      }
      await page.keyboard.up('KeyD');
      await wait(250);
    }
    const before = await capture('before');
    if (mode.startsWith('climb') && !before.climbing) throw Error('Did not catch the ledge');
    if (mode !== 'climb-hold') await press('KeyF');
    for (let i = 0; i < 15; i++) {
      await wait(150);
      await capture('seat-' + i, i === 0 || i === 10);
    }
  } else if (mode === 'walkoff') {
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 21; i++) {
      await wait(390);
      await capture('sprint-' + i, i === 7 || i === 20);
    }
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await wait(3200);
    await capture('walked-away', true);
  } else {
    if (mode === 'actions') {
      await press('KeyC');
      await wait(650);
      await capture('crouch', true);
      await press('Space');
      await wait(180);
      await capture('stand');
      await wait(950);
      await press('Space');
      for (let i = 0; i < 7; i++) {
        await wait(160);
        await capture('jump-' + i);
      }
      await press('KeyM');
      await wait(700);
      await capture('map', true);
      await press('Escape');
      await wait(600);
      await capture('close-map', true);
      await press('Escape');
      await wait(500);
      await capture('pause', true);
      await press('Escape');
      await wait(500);
      await capture('resume', true);
    }
    if (mode === 'idle') {
      for (let i = 0; i < 15; i++) {
        await wait(900);
        await capture('idle-' + i, [3, 8, 14].includes(i));
      }
    }
    if (
      !['pause-entry', 'auto', 'cancel', 'phone', 'phone-repeat', 'early-away', 'late-away'].includes(mode) &&
      !(await walk())
    )
      throw Error('approach did not converge');
    await wait(550);
    await capture('beside', true);
    if (mode === 'crouch') {
      await press('KeyC');
      await wait(920);
      await capture('crouch-beside', true);
    }
    if (touch) await tapButton('Enter');
    else await press('KeyF');
    if (mode.endsWith('-away')) {
      await wait(mode === 'early-away' ? 40 : 585);
      await capture('pre-turn');
      await hold(['KeyS'], mode === 'early-away' ? 120 : 350);
      await capture('post-turn');
    }
    if (mode === 'pause-entry') {
      await wait(210);
      await capture('approaching');
      await press('Escape');
      await wait(1200);
      await capture('paused', true);
      await press('Escape');
      await wait(150);
      await capture('resumed');
    }
    if (mode === 'cancel') {
      await wait(270);
      await capture('before-second-F');
      await press('KeyF');
      await wait(100);
      await capture('after-second-F');
    }
    for (let i = 0; i < 15; i++) {
      await wait(340);
      const sample = await capture('mount-' + i, i === 4 || i === 11);
      if (mode === 'phone-repeat' && sample.riding && sample.help === 'HELP21') {
        await capture('advice', true);
        await tapButton('Exit');
        for (let j = 0; j < 10; j++) {
          await wait(250);
          await capture('after-advice-' + j, j === 4 || j === 9);
        }
        break;
      }
    }
    if (mode === 'phone-repeat') {
      if (!samples.some((s) => s.riding)) throw Error('Did not mount the tutorial bike');
      if (samples.some((s) => s.label === 'advice')) throw Error('Stale mount prompt while riding');
    } else if (touch) {
      const choice = page.locator('.touch-steering-choice [data-steering=stick]');
      if (await choice.isVisible()) {
        await choice.tap();
        await wait(380);
      }
      const cdp = await page.context().newCDPSession(page);
      const holdTouch = async (name, ms) => {
        const b = await page.getByRole('button', { name, exact: true }).boundingBox({ timeout: 4500 });
        if (!b) throw Error('Missing ' + name);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }],
        });
        await wait(ms);
        await capture('holding-' + name, true);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      await holdTouch('Gas', 1200);
      await holdTouch('H-brake', 1150);
      await tapButton('Exit');
      await wait(2200);
      await capture('exit', true);
    } else {
      if (!mode.endsWith('-away')) {
        await page.keyboard.down('KeyW');
        await wait(895);
        await capture('go', true);
        await page.keyboard.up('KeyW');
        await hold(['Space'], 1250);
        await capture('braked', true);
        await wait(850);
        await press('KeyF');
        await wait(2300);
        await capture('exit', true);
        await press('KeyF');
        await wait(2800);
        await capture('remount', true);
      }
    }
  }
} finally {
  writeFileSync(
    dir + '/samples.json',
    JSON.stringify({ mode, staged: staged.includes(mode), keys, errors, samples }, null, 2) + '\n',
  );
  await browser.close();
}
