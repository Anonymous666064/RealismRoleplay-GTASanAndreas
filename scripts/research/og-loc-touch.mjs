import { storyTouch } from './story-touch.mjs';

// From Unity Station after the call, or the sidewalk outside the house after
// saving. Travel over the street with touch input even on a retry.
export async function toPursuit(page, input, dir) {
  const { read, walk, walkStep, until, watch, drive, dist, wait } = storyTouch(page, input, dir, {
    vehicle: 37,
    passenger: 130,
    globalPassenger: true,
    localSeats: true,
    coords: [462, 463, 464],
    log: 'loc',
  });
  const start = await read('after-contest');
  if (start.passes !== 9 || start.last !== 'SWEET_6' || start.ride)
    throw Error('Expected nine passes on foot');
  if (dist(start, [2495, -1676]) < 10) {
    for (const pt of [
      [2481, -1674],
      [2450, -1654],
      [2337, -1654],
      [2229, -1654],
      [2110, -1618],
      [2076, -1620],
      [2076, -1699],
    ])
      await walk('smoke-' + pt.join('_'), pt, 1.55, true);
  } else if (dist(start, [1796, -1894]) < 10) {
    for (const pt of [
      [1822, -1889],
      [1822, -1752],
      [1950, -1752],
      [2082, -1752],
      [2082, -1697],
    ])
      await walk('street-' + pt.join('_'), pt, 1.7, true);
  } else throw Error('Expected Unity Station or home');
  await until(
    'contact10',
    (s) => s.mission === 'TWAR7',
    (s) => walkStep(s, [2070.87, -1703.01], 0.2),
    35000,
  );
  await watch(
    'TWAR7',
    'meeting',
    'smoke1a',
    3,
    723,
    28400,
    (s) => s.control && !s.fade && !s.scene && s.ride && s.ride === s.target?.id && s.passenger === s.ride,
  );
  if (await page.getByRole('button', { name: 'Arrows', exact: true }).isVisible()) await input.tap('Arrows');
  await wait(800);
  const west = [
    [2082, -1654],
    [2082, -1612],
    [2042, -1612],
    [2041, -1585],
    [2034, -1549],
    [2020, -1530],
    [1986, -1515],
    [1920, -1515],
    [1894, -1530],
    [1861, -1540],
    [1841, -1555],
    [1825, -1571],
    [1822, -1612],
    [1793, -1611],
    [1721, -1594],
    [1640, -1592],
    [1530, -1592],
    [1530, -1628],
    [1533, -1673],
  ];
  await drive('to-station', west, (s) => !s.control && dist(s, [1533, -1673]) < 8, false, true);
  await watch(
    'TWAR7',
    'collection',
    'smoke1b',
    6,
    724,
    52700,
    (s) => s.control && !s.fade && !s.scene && s.ride && s.ride === s.target?.id && s.passenger === s.ride,
  );
  const crew = await page.evaluate(() => {
    const m = window.__game.missionForProfiling(),
      r = m.runtime,
      w = r.world;
    return [1, ...[130, 131, 134].map((i) => r.globals.getInt32(i * 4, true))].map((h) => [
      h,
      w.pedExists(h) && w.pedVehicle(h),
      w.pedExists(h) && w.pedHealth?.(h),
    ]);
  });
  console.log('crew10', JSON.stringify(crew));
  if (!crew[0][1] || !crew.every((row) => row[1] === crew[0][1])) throw Error('Lost passenger');
  const east = [
    [1530, -1732],
    [1660, -1732],
    [1822, -1732],
    [1822, -1612],
    [1822, -1584],
    [1829, -1556],
    [1849, -1503],
    [1849, -1463],
    [1987, -1463],
    [1987, -1341],
    [2069, -1341],
    [2069, -1374],
    [2082, -1384],
    [2242, -1384],
    [2371, -1384],
    [2371, -1256],
    [2451, -1256],
    [2454, -1284],
  ];
  await drive('to-house10', east, (s) => dist(s, [2454, -1284]) < 8 && !s.control, false, true);
  await until('house10-out', (s) => s.control && !s.ride && !s.fade && s.ground, undefined, 120000);
  await walk('firststep', [2463.9, -1287.5], 0.52);
  await walk('stairs10', [2464.1, -1278.4], 0.45);
  await walk('bell10', [2468.8, -1278.2], 0.58);
  const bike = storyTouch(page, input, dir, {
    vehicle: 36,
    pursuitVehicle: 35,
    localStage: 67,
    passenger: 134,
    globalPassenger: true,
    localSeats: true,
    coords: [462, 463, 464],
    log: 'pursuit',
  });
  const mounted = await bike.until(
    'mount10',
    (s) => s.control && s.ride && s.car && s.labels.includes('Gas') && !s.fade && s.target?.id === s.ride,
    undefined,
    169000,
  );
  if (mounted.passenger !== mounted.ride || !mounted.pursued)
    throw Error('Check both bikes and the passenger');
  return bike;
}
