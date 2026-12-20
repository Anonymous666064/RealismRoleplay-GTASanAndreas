import { storyTouch } from './story-touch.mjs';

export async function driveThru(page, input, dir) {
  const { read, watch, saveAtHouse, until, walk, walkStep, drive, settled, dist, board } = storyTouch(
    page,
    input,
    dir,
    { vehicle: 136, passenger: 130, coords: [462, 463, 464], log: 'drive-thru' },
  );
  const start = await read('after-house');
  if (start.passes !== 4 || start.last !== 'SWEET1B') throw Error('Expected the fourth mission pass');
  await walk('home-street', [2508, -1677], 1);
  await saveAtHouse(2);
  await until(
    'start-five',
    (s) => s.mission === 'SWEET3',
    (s) => walkStep(s, s.counter, 0.2),
    35000,
  );
  await watch(
    'SWEET3',
    'meal-opening',
    'sweet2a',
    6,
    742,
    31000,
    (s) => s.target && settled(0)(s) && s.offset > 3000,
  );
  await board('meal');
  const crew = async () =>
    page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        w = r.world,
        t = r.active.find((a) => a.thread.thisMustBeTheOnlyMissionRunning)?.thread;
      const h = t?.locals.getInt32(40 * 4, true),
        vehicle = m.vehicles.entity(h);
      return {
        wanted: g.state().wanted.level,
        team: [130, 131, 132].map((i) => {
          const id = r.globals.getInt32(i * 4, true);
          return [w.pedVehicle(id), m.peds.entity(id)?.health];
        }),
        enemy: vehicle && {
          id: h,
          ...w.vehiclePosition(h),
          hp: vehicle.health,
          occupants: [89, 90].map((i) => m.peds.entity(t.locals.getInt32(i * 4, true))?.health),
        },
      };
    });
  const car = await read('drive-crew');
  console.log('in-car', car.car, car.ride, JSON.stringify(await crew()));
  if (!car.ride || (await crew()).team.some(([v]) => v !== car.ride)) throw Error('crew not seated');
  await drive(
    'to-food',
    [
      [2491, -1658],
      [2355, -1657],
      [2340, -1657],
      [2340, -1719],
      [2340, -1730],
      [2414, -1730],
      [2413, -1805],
      [2413, -1877],
      [2404, -1891],
    ],
    (s) => dist(s, [2404, -1891]) < 7 && !s.control,
  );
  console.log('arrival', JSON.stringify(await crew()));
  const arrival = await read('check');
  if (arrival.mission !== 'SWEET3' || arrival.offset < 3600) throw Error('Not ordering');
  await watch(
    'SWEET3',
    'order',
    'sweet2b',
    9,
    743,
    82500,
    (s) => s.offset > 6300 && s.control && !s.fade && s.ride,
  );
  // Stay in range so the two armed passengers can engage the other car.
  // Follow the streets the target actually drove. Steering at its current
  // position cuts through buildings when it rounds a corner ahead of us.
  const trail = [];
  const gap = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  let at = 0, stuck, reverseUntil = 0;
  await until(
    'pursuit',
    (s) => (s.offset >= 9366 && s.offset < 10900) || s.brief === 'TW2_Z' || !s.mission || !s.ride,
    async (s) => {
      const p = await crew();
      if (s.ms > at) {
        console.log('follow', s.hp, s.car?.health, JSON.stringify(p));
        at = s.ms + 2000;
      }
      if (!p.enemy || !s.car || !s.control) return input.drive([], false);
      const e = p.enemy,
        { fx, fy, speed, rate } = s.car;
      if (!trail.length || gap(trail.at(-1), e) > 3) trail.push(e);
      while (trail.length && gap(trail[0], s.p) < 10) trail.shift();
      const goal = trail[0] ?? e;
      const dx = goal.x - s.p.x,
        dy = goal.y - s.p.y,
        d = gap(e, s.p);
      const angle = Math.atan2(fx * dy - fy * dx, fx * dx + fy * dy);
      const steer = angle - rate * 0.32;
      const keys = steer > 0.12 ? ['ArrowLeft'] : steer < -0.12 ? ['ArrowRight'] : [];
      const limit = Math.min(
        22,
        Math.max(0, (d - 6) * 1.6),
        Math.abs(angle) > 0.8 ? 5 : Math.abs(angle) > 0.35 ? 11 : 25,
      );
      if (speed > limit + 1.3) keys.push('Space');
      else if (speed < limit) keys.push('KeyW');
      if (speed < 0.6 && d > 10) stuck ??= s.ms;
      else stuck = undefined;
      if (stuck !== undefined && s.ms - stuck > 1200) {
        reverseUntil = s.ms + 950;
        stuck = undefined;
      }
      await input.drive(
        s.ms < reverseUntil ? ['KeyS', steer > 0 ? 'ArrowRight' : 'ArrowLeft'] : keys,
        true,
      );
    },
    120000,
  );
  const result = await read('chase-end');
  if (!result.ride || result.mission !== 'SWEET3' || result.passes !== 4)
    throw Error('Lost the mission during pursuit');
  // The chase can finish on either of two streets. Use the same northbound road after the intersection.
  const south = result.p.y < -1940;
  if (!south && Math.abs(result.p.y + 1892) > 22) throw Error('Unexpected street after pursuit');
  const first = south
    ? [
        [2311, -1969],
        [2311, -1892],
      ]
    : [];
  const reverse = !south && (2219 - result.p.x) * result.car.fx < 0;
  await drive(
    'drop-family',
    [
      ...first,
      [2219, -1892],
      [2217, -1748],
      [2217, -1730],
      [2226, -1689],
      [2231, -1660],
      [2340, -1661],
      [2445, -1661],
      [2488, -1672],
      [2513, -1672],
    ],
    (s) => dist(s, [2513, -1672]) < 7 && !s.control,
    reverse,
  );
  await until('see-off', (s) => s.offset > 11100 && s.control && !s.fade && s.ride, undefined, 95000);
  const on = await read('start-smoke');
  if (!on.ride || on.offset < 11000 || on.passenger !== on.ride) throw Error('Expected Smoke in car');
  await drive(
    'drive-smoke',
    [
      [2491, -1658],
      [2445, -1657],
      [2242, -1657],
      [2232, -1650],
      [2110, -1612],
      [2080, -1611],
      [2080, -1682],
      [2081, -1697],
      [2066, -1695],
    ],
    (s) => !s.control && dist(s, [2066, -1695]) < 9,
  );
  const passed = await until(
    'meal-pass',
    (s) => s.passes === 5 && !s.mission && s.control && !s.fade,
    undefined,
    100000,
  );
  if (passed.last !== 'SWEET_3' || passed.respect !== start.respect + 5 || passed.money < start.money + 200)
    throw Error('Missing Drive-Thru reward');
  console.log('Drive-Thru passed', passed.ms, passed.money, passed.hp, passed.respect);
  await input.tap('Exit');
  await until('leave-greenwood', (s) => !s.ride && settled(0)(s));
  await until('answer-gym', (s) => s.help === 'ANSWER' && s.labels.includes('Action'), undefined, 90000);
  await input.tap('Action');
  await until('gym-call', (s) => s.brief === 'MSWE06L', undefined, 90000);
  await until('gym-camera', (s) => s.help === 'GYMHELP' && !s.control);
  await until('gym-equipment', (s) => s.help === 'DUMBELL' && !s.control);
  await until('back-outside', (s) => settled(0)(s) && dist(s, [2070, -1697]) < 8);
}
