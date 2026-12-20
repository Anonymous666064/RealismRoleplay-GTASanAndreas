import { storyTouch } from './story-touch.mjs';

// The borrowed car is local 71. The drive to the garage can use an ambient car.
export async function lowrider(page, input, dir) {
  const { read, walk, walkStep, until, saveAtHouse, getRide, drive, dist, watch, wait, shot } = storyTouch(
    page,
    input,
    dir,
    { vehicle: 71, passenger: 79, localSeats: true, coords: [462, 463, 464], log: 'lowrider' },
  );
  const start = await read('after-rescue');
  if (start.last !== 'SWEET_5' || start.passes !== 8 || start.ride)
    throw Error('Expected the eighth pass on foot');
  await saveAtHouse(6);
  await until(
    'start-nine',
    (s) => s.mission === 'SWEET6',
    (s) => walkStep(s, s.counter, 0.2),
    25000,
  );
  await watch(
    'SWEET6',
    'willowfield',
    'sweet6a',
    6,
    748,
    55000,
    (s) => !s.scene && s.control && s.mission === 'SWEET6' && s.area === 0 && !s.fade,
  );
  const initial = await getRide([405, 492, 600]);
  await drive(
    'shop',
    [
      [2481, -1659],
      [2355, -1659],
      [2343, -1659],
      [2343, -1732],
      [2414, -1732],
      [2414, -1834],
      [2414, -1932],
      [2568, -1932],
      [2709, -1932],
      [2714, -1941],
      [2714, -2004],
      [2676, -2004],
      [2653, -2009],
    ],
    (s) => dist(s, [2653, -2009]) < 6 && !s.control,
    false,
    true,
    initial.ride,
  );
  const demo = await until(
    'tutorial',
    (s) => s.control && s.ride && s.mission === 'SWEET6' && !s.fade,
    undefined,
    205000,
  );
  if (demo.ride !== demo.target?.id || !demo.labels.includes('Hydraulics'))
    throw Error('No lowrider controls');
  await drive(
    'modshop',
    [[2645, -2045.75]],
    (s) => !s.control || s.menu || (dist(s, [2645, -2045.75]) < 2 && s.car.speed < 1.2),
    true,
    false,
    demo.ride,
  );
  await until('upgrades', (s) => s.menu && !s.fade && s.labels.includes('Back'), undefined, 36000);
  await wait(1100);
  // Check both columns before leaving without buying a cosmetic upgrade.
  await input.tap('Select');
  await wait(850);
  await input.tap('Down');
  await wait(600);
  await input.tap('Select');
  await wait(1200);
  await shot('paintjob-two');
  const preview = await page.evaluate(() => {
    const m = window.__game
      .missionForProfiling()
      .runtime.game.menus.menus.find((m) => m?.rowTitles[0][0] === 'PJOB');
    return m && [m.numbers[0][0], m.numbers[1][0]];
  });
  if (preview?.[0] !== 2 || preview[1] !== 500) throw Error('Wrong paintjob or price: ' + preview);
  for (let i = 0; i < 3; i++) {
    await input.tap('Back');
    await wait(950);
  }
  const outside = await until(
    'outside-mod',
    (s) => s.control && !s.menu && s.ride && s.area === 0 && !s.fade,
    undefined,
    62000,
  );
  if (outside.money !== demo.money) throw Error('Charged for preview');
  await drive(
    'station',
    [
      [2644, -2009],
      [2653, -2006],
      [2676, -2004],
      [2714, -2004],
      [2714, -1940],
      [2709, -1932],
      [2568, -1932],
      [2414, -1932],
      [2414, -1824],
      [2414, -1732],
      [2290, -1732],
      [2185, -1732],
      [2185, -1742],
      [2179, -1752],
      [2092, -1752],
      [2082, -1790],
      [2082, -1894],
      [2082, -1927],
      [2077, -1932],
      [1939, -1932],
      [1823, -1929],
      [1821, -1889],
      [1799, -1891],
      [1793, -1896],
      [1793, -1904],
    ],
    (s) => dist(s, [1793, -1904]) < 7 && !s.control,
    false,
    true,
    outside.ride,
  );
  const wager = await until(
    'wager',
    (s) => s.help === 'S6_37' && s.labels.includes('Sprint'),
    undefined,
    90000,
  );
  if (wager.money !== outside.money - 50) throw Error('Wrong initial stake');
  await input.hold('Jump', () => wait(160));
  await wait(580);
  const raised = await read('raised');
  if (raised.money >= wager.money) throw Error('Jump did not raise stake');
  await input.hold('Fire', () => wait(210));
  await wait(500);
  const lowered = await read('lowered');
  if (lowered.money > wager.money || lowered.money <= raised.money) throw Error('Fire did not lower stake');
  await input.hold('Sprint', () => wait(180));
  await wait(1800);
  // LOWGAME samples the right stick. Observe the actual beat from its locals,
  // then drag the hydraulic widget. No score or input state is written.
  const session = await page.context().newCDPSession(page);
  const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const vectors = {
    9: [-1, 0],
    10: [1, 0],
    11: [1, -1],
    12: [-1, 1],
    13: [0, -1],
    14: [0, 1],
    15: [-1, -1],
    16: [1, 1],
  };
  let last = -1,
    started = false,
    lastlog = -1;
  try {
    for (let i = 0; i < 8000; i++) {
      const b = await page.evaluate(() => {
        const g = window.__game,
          r = g.missionForProfiling().runtime,
          t = r.active.find((a) => a.thread.name === 'LOWGAME')?.thread;
        if (!t) return null;
        const v = (i) => t.locals.getInt32(i * 4, true);
        return {
          time: v(20),
          key: v(21),
          num: v(22),
          input: v(18),
          ms: g.gameTimeMs(),
          points: [1018, 1019, 1020].map((i) => r.globals.getInt32(i * 4, true)),
          at: t.ip,
        };
      });
      if (!b) {
        if (started) break;
        if (i > 450) throw Error('Contest never started');
        await wait(100);
        continue;
      }
      started = true;
      if (b.ms - lastlog > 3200 || lastlog < 0) {
        console.log('rhythm', JSON.stringify(b));
        await read('dance');
        lastlog = b.ms;
      }
      if (b.num !== last && b.time <= 95 && b.time >= -130 && vectors[b.key]) {
        const box = await page
          .getByRole('button', { name: 'Hydraulics', exact: true })
          .boundingBox({ timeout: 900 });
        if (!box) throw Error('No hydraulic button');
        const [dx, dy] = vectors[b.key],
          x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        await touch('touchStart', [{ x, y, id: 8 }]);
        try {
          await touch('touchMove', [{ x: x + dx * box.width * 0.9, y: y + dy * box.width * 0.9, id: 8 }]);
          await wait(90);
        } finally {
          await touch('touchEnd', []);
        }
        last = b.num;
      }
      await wait(32);
    }
  } finally {
    await session.detach();
  }

  const end = await watch(
    undefined,
    'after-contest',
    'sweet6b',
    7,
    749,
    117000,
    (s) => !s.mission && s.control && !s.fade && !s.scene,
  );
  if (end.last !== 'SWEET_6' || end.passes !== 9) throw Error('Missing ninth pass');
  // Restored controls alone did not detect a persistent seated animation.
  await walk('leave-contest', [1796, -1894], 1.6, true);
  await until('cesar-phone', (s) => s.help === 'ANSWER' && s.labels.includes('Action'), undefined, 90000);
  await input.tap('Action');
  await until('cesar-start', (s) => s.brief === 'MCES01A');
  await until('cesar-end', (s) => s.brief === 'MCES01P', undefined, 75000);
  await until('cesar-hangup', (s) => !s.brief && s.control);
  console.log('Pass', end.ms, end.last, end.money, end.respect);
}
