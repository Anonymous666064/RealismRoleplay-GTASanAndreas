// Replay a ten-pass afternoon save through the ten catches. The optional getaway expects a bridge exit.
import { replayFromGrove } from './ryder-replay.mjs';

await replayFromGrove(
  {
    passes: 10,
    last: 'RYDER_1',
    mission: 'RYDER3',
    bindings: { vehicle: 108, passenger: 132, globalPassenger: true, log: 'rail' },
  },
  async ({
    page,
    input,
    before,
    read,
    walk,
    walkStep,
    settled,
    until,
    board,
    drive,
    dist,
    wait,
    shot,
    watch,
  }) => {
    await watch(
      'RYDER3',
      'catalyst',
      'ryder3a',
      9,
      720,
      85000,
      (s) => s.target && s.control && !s.fade && !s.scene,
    );
    await shot('picador');
    await board('picador');
    const route = [
      [2474, -1659],
      [2452, -1659],
      [2343, -1659],
      [2343, -1550],
      [2342, -1384],
      [2304, -1384],
      [2303, -1220],
      [2303, -1151],
      [2292, -1147],
    ];
    await drive('train', route, (s) => dist(s, [2292, -1147]) < 5 && s.car.speed < 1, false, true);
    await input.tap('Exit');
    await until('tracks', (s) => !s.ride && settled(0)(s), undefined, 22000);
    const checkWeapon = () => page.evaluate(() => window.__game.weapons().inventory.selected);
    if (await page.evaluate(() => window.__game.weapons().aiming)) await input.tap('Aim');
    for (let i = 0; i < 4 && (await checkWeapon()) !== 28; i++) {
      await page.locator('.weapon-slot').tap({ timeout: 2500 });
      await wait(520);
    }
    console.log('selected', await checkWeapon());
    const team = async () =>
      page.evaluate(() => {
        const g = window.__game,
          m = g.missionForProfiling(),
          r = m.runtime,
          t = r.active.find((a) => a.thread.name === 'RYDER3')?.thread,
          w = r.world;
        if (!t) return {};
        const v = (i) => t.locals.getInt32(i * 4, true);
        return {
          stage: v(89),
          weapon: g.weapons().inventory.selected,
          ammo: g.weapons().inventory.ammo.get(g.weapons().inventory.selected),
          group: [130, 131, 132, 133, 151, 152, 153, 154].map((i) => {
            const h = v(i);
            if (h <= 1 || !w.pedExists(h)) return;
            const { x, y, z } = w.pedPosition(h);
            return [i, h, Math.round(x), Math.round(y), z.toFixed(1), w.pedHealth(h), w.pedVehicle(h)];
          }),
        };
      });
    for (let i = 0; i < 85; i++) {
      const s = await read('rail'),
        t = await team();
      if (!t.group || s.hp <= 0 || s.ride || s.brief === 'RYD3_1' || t.stage >= 9) break;
      if (!s.control || s.fade || s.loading) {
        await wait(450);
        continue;
      }
      const foes = t.group
        .filter((a) => a && a[5] > 0)
        .sort((a, b) => dist(s, a.slice(2)) - dist(s, b.slice(2)));
      if (!foes.length || foes.every((f) => f[6])) {
        await wait(600);
        continue;
      }
      if (!t.ammo || t.ammo.clip + t.ammo.reserve === 0) {
        if (await page.evaluate(() => window.__game.weapons().aiming)) await input.tap('Aim');
        let found = false;
        for (let n = 0; n < 4; n++) {
          await page.locator('.weapon-slot').tap({ timeout: 2000 });
          await wait(400);
          if ((await checkWeapon()) === 22) {
            found = true;
            break;
          }
        }
        if (found) continue;
        break;
      }
      const obj = foes[0],
        to = obj.slice(2),
        d = dist(s, to);
      console.log('engage', s.hp, t.ammo, JSON.stringify(foes));
      if (d > 15) {
        if (await page.evaluate(() => window.__game.weapons().aiming)) await input.tap('Aim');
        await walkStep(s, to, 0.3, true);
        await wait(650);
        await input.drive([], false);
        continue;
      }
      if (!(await page.evaluate(() => window.__game.weapons().aiming))) {
        await input.tap('Aim');
        await wait(360);
      }
      for (let n = 0; n < 4; n++) {
        const a = await read('turn'),
          angle = Math.atan2(to[0] - a.p.x, to[1] - a.p.y) + a.camera;
        const diff = Math.atan2(Math.sin(angle), Math.cos(angle));
        if (Math.abs(diff) < 0.095) break;
        await input.look(Math.max(-240, Math.min(172, diff / 0.0048)), 0);
      }
      await wait(700);
      if (i % 2 === 0) await shot('aim11-' + i);
      await input.hold('Fire', () => wait(410));
      await wait(115);
      if (i % 2 === 1) {
        const again = await team();
        const target = again.group?.find((a) => a && a[1] === obj[1]);
        if (target && target[5] === obj[5]) {
          if (await page.evaluate(() => window.__game.weapons().aiming)) await input.tap('Aim');
          await walkStep(await read('closer'), to, 0.6);
          await wait(680);
          await input.drive([], false);
        }
      }
    }

    if (await page.evaluate(() => window.__game.weapons().aiming)) await input.tap('Aim');
    await shot('train');
    if ((await team()).stage !== 9) throw Error('Not at train');
    {
      await walk('rails', [2290, -1140], 0.6);
      await walk('north-end', [2290, -1122], 0.7);
      await until(
        'aboard',
        (s) => !s.control,
        (s) => walkStep(s, [2287.14, -1121.7], 0.21),
        18000,
      );
      await until('throw-ready', (s) => s.control && s.labels.includes('Fire') && !s.fade, undefined, 100000);
      const cargo = async () =>
        page.evaluate(async () => {
          const g = window.__game,
            m = g.missionForProfiling(),
            r = m.runtime,
            w = r.world,
            t = r.active.find((a) => a.thread.name === 'RYDER3')?.thread;
          if (!t) return {};
          const l = (n) => t.locals.getInt32(n * 4, true),
            v = (n) => r.globals.getInt32(n * 4, true),
            stage = l(89),
            me = {
              stage,
              ms: g.gameTimeMs(),
              caught: v(6871),
              charge: v(6874),
              left: v(6873),
              index: l(109),
              ctrl: m.playerControl,
              attached: w.isCharAttachedToAnyCar(1),
              yaw: g.render().yaw,
              pitch: g.render().pitch,
            };
          if (stage !== 10 || !me.attached) return me;
          const { ryder3CargoAim } = await import('/tests/browser/ryder3CargoAim.ts');
          const source = w.activeCameraSource(),
            ped = w.pedMatrix(v(132)),
            target = {};
          const truck = w.getCarSpeedVector(l(108)),
            train = w.getCarSpeedVector(l(163)),
            speed = {};
          for (const k of ['x', 'y', 'z']) {
            target[k] = ped.position[k] + ped.forward[k] + 0.5 * ped.up[k];
            speed[k] = truck[k] - train[k];
          }
          const aim = ryder3CargoAim(source, target, speed, 50, -g.sim.world.gravity.y),
            front = w.activeCameraFront();
          if (!aim) return me;
          const angle = Math.atan2(-aim.x, aim.y) - me.yaw;
          return {
            ...me,
            dx: Math.atan2(Math.sin(angle), Math.cos(angle)) / -0.0048,
            dy: (-Math.atan2(aim.z, Math.hypot(aim.x, aim.y)) - me.pitch) / 0.0032,
            alignment: aim.x * front.x + aim.y * front.y + aim.z * front.z,
            flight: aim.time,
          };
        });
      let last = 0;
      for (let i = 0; i < 420; i++) {
        let a = await cargo();
        if (i % 8 === 0) console.log('throw', JSON.stringify(a));
        if (a.stage !== 10 || a.caught >= 10 || a.left < 1000) break;
        if (!a.ctrl || !a.attached || !a.flight || last > a.ms) {
          await wait(105);
          continue;
        }
        if (a.alignment < 0.99965) {
          await input.look(Math.max(-245, Math.min(185, a.dx)), Math.max(-105, Math.min(187, a.dy)));
          await wait(78);
          continue;
        }
        await input.hold('Fire', async () => {
          for (let n = 0; n < 13; n++) {
            await wait(95);
            a = await cargo();
            if (a.charge >= 100 || a.stage !== 10) break;
          }
        });
        console.log('release', JSON.stringify(a));
        last = a.ms + Math.max(550, (a.flight || 0.42) * 1000 + 170);
        await wait(190);
        if (i % 4 === 0) await shot('throw-' + i);
      }
      const final = await cargo();
      console.log('last', final);
      if (final.caught !== 10) throw Error('Expected ten catches');
      await shot('ten-catches');
    }

    // The train keeps moving during the throws. Only try the measured bridge exit
    // when the last catch happens on this stretch of track.
    if (process.argv.includes('--through-getaway')) {
      const get = await until(
        'getaway',
        (s) =>
          s.control &&
          !s.fade &&
          s.ride &&
          s.ride === s.target?.id &&
          s.labels.includes('Gas') &&
          s.wanted === 3,
        undefined,
        65000,
      );
      const along = [
        [2233, -1589],
        [2221, -1618],
        [2211, -1647],
        [2202, -1686],
        [2199, -1710],
        [2199, -1732],
        [2186, -1733],
        [2178, -1752],
        [2092, -1752],
        [2082, -1794],
        [2082, -1829],
      ];
      if (get.p.y > -1559 || get.p.y < -1710)
        throw Error('Unmeasured train exit at ' + JSON.stringify(get.p));
      const startAt = along.findIndex(([, y]) => y < get.p.y - 5);
      const start = await read('spray-start');
      await drive(
        'repair',
        [...along.slice(startAt), [2072, -1831], [2065, -1831.4]],
        (s) => dist(s, [2066, -1831]) < 4 && (!s.control || s.wanted === 0 || s.car.speed < 0.45),
        false,
        true,
        start.ride,
      );
      await until(
        'fixed',
        (s) => s.control && s.ride && !s.wanted && !s.fade && s.car.health >= 970,
        undefined,
        37000,
      );
      const repaired = await read('garage-out');
      if (
        repaired.resprays !== get.resprays + 1 ||
        get.money - repaired.money !== 100 ||
        repaired.wanted !== 0
      )
        throw Error('Unexpected respray charge or stars');
      const back = await read('return');
      await drive(
        'home',
        [
          [2081, -1831],
          [2082, -1790],
          [2092, -1752],
          [2178, -1752],
          [2186, -1733],
          [2216, -1732],
          [2220, -1691],
          [2230, -1652],
          [2343, -1657],
          [2432, -1658],
          [2446.9, -1662],
        ],
        (s) => dist(s, [2446.9, -1662]) < 5 && !s.control,
        true,
        false,
        back.ride,
      );
      await until(
        'catalyst-pass',
        (s) => !s.mission && s.passes === 11 && s.control && !s.fade,
        undefined,
        130000,
      );
      const passed = await read('complete');
      if (
        passed.last !== 'RYDER_3' ||
        passed.respect !== before.respect + 7 ||
        passed.wanted ||
        passed.recoveries !== before.recoveries
      )
        throw Error('Unexpected Catalyst result');
      await shot('catalyst-complete');
    }
  },
);
