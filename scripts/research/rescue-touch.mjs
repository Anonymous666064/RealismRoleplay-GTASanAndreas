import { storyTouch } from './story-touch.mjs';
export async function rescue(page, input, dir) {
  const { read, collectPistol, walk, walkStep, getRide, dist, saveAtHouse, until, shot, drive, watch, wait } =
    storyTouch(page, input, dir, {
      vehicle: 59,
      passenger: 75,
      localSeats: true,
      localStage: 127,
      coords: [462, 463, 464],
      log: 'rescue',
    });
  const start = await read('home-after-driveby');
  if (start.last !== 'SWEET_4' || start.passes !== 7 || start.ride)
    throw Error('Expected seventh pass on foot');
  await saveAtHouse(5);
  await collectPistol();
  await until(
    'start-eight',
    (s) => s.mission === 'HOODS5',
    (s) => walkStep(s, s.counter, 0.2),
    25000,
  );
  await watch(
    'HOODS5',
    'rescue-call',
    'sweet5a',
    2,
    747,
    21000,
    (s) => !s.scene && !s.fade && s.control && s.area === 0 && s.mission === 'HOODS5',
  );
  await getRide([492]);
  const startRide = (await read('go-east')).ride;
  if (!startRide) throw Error('no ride');
  await drive(
    'rescue-drive',
    [
      [2481, -1659],
      [2355, -1659],
      [2342, -1659],
      [2342, -1729],
      [2414, -1732],
      [2526, -1732],
      [2628, -1732],
      [2643, -1732],
      [2644, -1816],
      [2655, -1850],
      [2679, -1876],
      [2711, -1889],
      [2769, -1891],
      [2769, -1933],
      [2766, -1941],
    ],
    (s) => dist(s, [2766, -1941]) < 4 && s.car.speed < 1.8,
    false,
    true,
    startRide,
  );
  const arr = await read('arrive');
  if (arr.ride && dist(arr, [2767, -1971]) < 36) {
    await input.tap('Exit');
    await until('combat-start', (s) => !s.ride && s.control && s.ground && !s.fade);
    await wait(1350);
    const out = await read('out');
    await walk('clear-door', [out.p.x, -1946], 1.1, true);
  }
  const team = async () =>
    page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        t = r.active.find((a) => a.thread.name === 'HOODS5')?.thread,
        w = r.world;
      if (!t) return {};
      const v = (i) => t.locals.getInt32(i * 4, true);
      return {
        stage: v(127),
        hp: r.globals.getInt32(6681 * 4, true),
        car: v(59),
        weapon: g.weapons().inventory.selected,
        ammo: g.weapons().inventory.ammo.get(22),
        group: [75, 43, 37, 38, 39, 40, 41].map((i) => {
          const h = v(i);
          if (!w.pedExists(h)) return;
          const { x, y, z } = w.pedPosition(h);
          return [i, h, Math.round(x), Math.round(y), z.toFixed(1), w.pedHealth(h), w.pedVehicle(h)];
        }),
      };
    });
  // An existing pistol skips the pickup, and exiting a vehicle can leave
  // CJ unarmed. Select it through the same HUD control used during Catalyst.
  for (let i = 0; i < 13 && (await team()).weapon !== 22; i++) {
    await page.locator('.weapon-slot').tap({ timeout: 2500 });
    await wait(300);
  }
  if ((await team()).weapon !== 22) throw Error('Pistol unavailable during rescue');
  console.log('team', JSON.stringify(await team()));
  for (let i = 0; i < 34; i++) {
    const s = await read('defense'),
      t = await team();
    if (t.stage !== 2 || s.hp <= 0 || s.ride || !s.control) break;
    const foes = t.group
      .slice(2)
      .filter((a) => a && a[5] > 0)
      .sort((a, b) => dist(s, a.slice(2)) - dist(s, b.slice(2)));
    if (!foes.length || !t.ammo || t.ammo.clip + t.ammo.reserve <= 0) break;
    const obj = foes[0],
      to = obj.slice(2),
      d = dist(s, to);
    console.log('engage', s.ms, s.hp, t.hp, t.ammo, JSON.stringify(foes));
    // Move past the low wall before aiming at the landing.
    if (obj[0] === 41 && s.p.y > -1978 && foes.length === 1) {
      if (await page.evaluate(() => window.__game.weapons().aiming)) await input.tap('Aim');
      await walk('east-stairs', [2761, -1980], 1.1, true);
      continue;
    }
    if (d > 18) {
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
    await wait(500);
    if (i % 2 === 0) await shot('aim8-' + i);
    await input.hold('Fire', () => wait(1280));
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

  if (![3, 4].includes((await team()).stage)) throw Error('Defense incomplete');
  if (await page.evaluate(() => window.__game.weapons().aiming)) await input.tap('Aim');
  await wait(300);
  // Control can already be enabled while the phone is ringing.
  await until(
    'rescue-call-back',
    (s) => s.missionStage === 4 && s.control && !s.fade && s.ground,
    undefined,
    45000,
  );

  const foot = await read('return-car');
  if (foot.p.y < -1950) {
    await walk('sidewalk', [2761, -1965], 1.6, true);
    await walk('return-north', [2762, -1945], 1.1, true);
  }
  const seated = await getRide([492]);
  const spot = [2764.27, -1979.49],
    reverse = (spot[0] - seated.p.x) * seated.car.fx + (spot[1] - seated.p.y) * seated.car.fy < 0;
  await drive('collect', [spot], (s) => !s.control && dist(s, spot) < 6, reverse, false, seated.ride);
  const handoff = await until(
    'return-start',
    (s) => s.control && s.ride && !s.fade && s.mission === 'HOODS5',
    undefined,
    95000,
  );
  if (handoff.car?.scriptDriven) throw Error('Scene handbrake still active after pickup');
  const crew = await team();
  if (!crew.group.slice(0, 2).every((a) => a && a[6] === seated.ride)) throw Error('Incomplete crew');
  const id8 = (await read('which-car')).ride;
  if (!id8) throw Error('on foot');
  await drive(
    'seville-return',
    [
      [2770, -1943],
      [2770, -1900],
      [2770, -1891],
      [2711, -1889],
      [2679, -1876],
      [2655, -1850],
      [2644, -1816],
      [2643, -1732],
      [2625, -1732],
      [2440, -1732],
      [2343, -1732],
      [2343, -1659],
      [2366, -1659],
      [2475, -1659],
      [2509, -1672],
    ],
    (s) => dist(s, [2509, -1672]) < 4 && !s.control,
    false,
    true,
    id8,
  );
  await until('pass-eight', (s) => s.passes === 8 && s.control && !s.mission && !s.fade, undefined, 160000);
  const result = await read('return');
  if (result.last !== 'SWEET_5' || result.respect !== start.respect + 7 || result.wanted !== 0)
    throw Error('Incorrect rescue result');
  console.log(
    'Pass',
    result.ms,
    result.last,
    result.money,
    result.respect,
    result.recoveries - start.recoveries,
  );
}
