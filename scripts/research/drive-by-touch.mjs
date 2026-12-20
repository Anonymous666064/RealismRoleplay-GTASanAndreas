import { storyTouch } from './story-touch.mjs';

// SWEET4 keeps the Greenwood, the riders and the four groups in mission locals.
// Capture the game's own vehicle recovery count independently from test inputs.
export async function driveBy(page, input, dir) {
  const { read, wait, walk, walkStep, saveAtHouse, board, watch, drive, until, dist, settled } = storyTouch(
    page,
    input,
    dir,
    { vehicle: 543, passenger: 394, localSeats: true, coords: [462, 463, 464], log: 'drive-by' },
  );
  const start = await read('binco-exit');
  if (start.passes !== 6 || start.last !== 'SWEET_2') throw Error('Expected sixth pass');
  for (const point of [
    [2247, -1656],
    [2337, -1654],
    [2450, -1654],
    [2481, -1674],
    [2496, -1676],
  ])
    await walk('home-' + point[0], point, 1.5, true);
  await saveAtHouse(4);
  await until(
    'start-seven',
    (s) => s.mission === 'SWEET4',
    (s) => walkStep(s, s.counter, 0.2),
    35000,
  );
  await watch(
    'SWEET4',
    'driveby-opening',
    'sweet4a',
    4,
    746,
    39000,
    (s) => s.target && settled(0)(s) && s.offset > 7000,
  );
  await board('driveby');
  const party = async () =>
    page.evaluate(() => {
      const m = window.__game.missionForProfiling(),
        r = m.runtime,
        w = r.world,
        t = r.active.find((a) => a.thread.name === 'SWEET4')?.thread;
      if (!t) return null;
      const p = (i) => {
        const h = t.locals.getInt32(i * 4, true);
        if (!w.pedExists(h)) return;
        const { x, y, z } = w.pedPosition(h) ?? {};
        return [
          i,
          h,
          w.pedVehicle(h),
          Math.round(m.peds.entity(h)?.health),
          Math.round(x),
          Math.round(y),
          z?.toFixed(1),
        ];
      };
      return {
        recoveries: window.__game.scriptCars().unstuck,
        group: t.locals.getInt32(34 * 4, true),
        crew: [394, 401, 408].map(p),
        groups: Array.from({ length: 16 }, (_, i) => p(i + 415)).filter(Boolean),
      };
    });
  const id = (await read('seated')).ride;
  async function check(label) {
    const p = await party();
    console.log(label, p);
    if (!p || p.crew.some((member) => member?.[2] !== id || member[3] <= 0))
      throw Error('Missing passenger during ' + label);
    return p;
  }
  await check('departure');
  await drive(
    'roll-up',
    [
      [2491, -1658],
      [2356, -1657],
      [2343, -1658],
      [2343, -1510],
      [2343, -1484],
      [2224, -1484],
      [2213, -1484],
      [2213, -1396],
      [2213, -1384],
      [2150, -1384],
      [2132, -1380],
    ],
    (s) => !s.control && dist(s, [2132, -1380]) < 12,
  );
  await until('take-control', (s) => s.control && !s.fade && s.ride && !s.scene, undefined, 145000);
  async function approach(label, route, reverse = false) {
    await drive(label, route, (s) => dist(s, route.at(-1)) < 4 && s.car.speed < 2, reverse);
    await wait(2700);
    return check(label);
  }
  await approach('first', [
    [2092, -1383],
    [2077, -1383],
    [2069, -1376],
    [2070, -1364],
  ]);
  const second = await approach('second', [
    [2069, -1314],
    [2070, -1301],
    [2097, -1300],
  ]);
  // Runners can cross the next junction while the crew is firing.
  if (second.group === 2) {
    const east = await approach('east', [[2146, -1301]]);
    if (east.group === 2) throw Error('Check the remaining second group on the map');
  }
  await approach('third', [
    [2154, -1301],
    [2167, -1301],
    [2168, -1264],
  ]);
  const west = await approach('west', [
    [2156, -1261],
    [2113, -1260],
  ]);
  if (west.group !== 4) throw Error('Check the remaining third group on the map');
  const bridge = await approach('bridge', [
    [2070, -1260],
    [1989, -1260],
    [1976, -1261],
    [1976, -1236],
  ]);
  await approach(
    'park',
    [
      [1976, -1260],
      [2012, -1261],
      [2036, -1260],
    ],
    true,
  );
  const park = await check('park-edge');
  // Approach the open lawn from the east. Only use the arch when the remaining
  // group is on the west side. The pond is just north of this path.
  if (bridge.groups.length && park.group === 4 && park.groups.some((p) => p[4] < 1975)) {
    await approach('lawn', [
      [2069, -1261],
      [2069, -1221],
      [2046, -1224],
      [2005, -1235],
      [1992, -1234],
    ]);
    await drive(
      'arch',
      [
        [1986, -1234.4],
        [1961, -1235],
        [1953, -1240],
        [1926, -1239],
      ],
      (s) => dist(s, [1926, -1239]) < 5,
    );
    await drive(
      'park-exit',
      [
        [1910, -1246],
        [1910, -1261],
        [1946, -1261],
        [2034, -1261],
      ],
      (s) => dist(s, [2034, -1261]) < 5,
      false,
      true,
    );
  }
  await until('wanted', (s) => s.wanted >= 2, undefined, 36000);
  await drive(
    'respray',
    [
      [2069, -1261],
      [2069, -1366],
      [2075, -1383],
      [2112, -1384],
      [2111, -1607],
      [2109, -1697],
      [2091, -1752],
      [2080, -1792],
      [2083, -1828],
      [2072, -1831],
      [2065, -1831.4],
    ],
    (s) => dist(s, [2066, -1831]) < 4 && (!s.control || s.wanted === 0 || s.car.speed < 0.45),
    false,
    true,
  );
  const fixed = await until(
    'garage-out',
    (s) => s.control && s.ride && s.wanted === 0 && !s.fade && s.car.health >= 970,
    undefined,
    37000,
  );
  if (fixed.resprays !== start.resprays + 1 || fixed.repairBudget !== start.repairBudget)
    throw Error('Expected one free respray');
  await check('garage');
  await drive(
    'drive-by-return',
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
      [2478, -1657],
      [2493, -1665],
      [2508, -1666],
    ],
    (s) => dist(s, [2508, -1666]) < 9 && !s.control,
    true,
  );
  const passed = await until(
    'pass-seven',
    (s) => s.passes === 7 && !s.mission && s.control && !s.fade,
    undefined,
    125000,
  );
  if (
    passed.last !== 'SWEET_4' ||
    passed.money !== fixed.money + 500 ||
    passed.respect !== start.respect + 6 ||
    passed.wanted !== 0
  )
    throw Error('Wrong mission passed');
  console.log(
    'Pass',
    passed.ms,
    passed.last,
    passed.money,
    passed.respect,
    passed.recoveries - start.recoveries,
  );
}
