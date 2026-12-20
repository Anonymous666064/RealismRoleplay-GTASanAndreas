import { storyTouch } from './story-touch.mjs';

// Touch only. Read the camera projection for the small manual target, then drag on screen.
export async function throughRange(page, input, dir, visitStore = false) {
  const { read, watch, wait, shot, until, walk, walkStep, settled, drive, dist, board, saveAtHouse } =
    storyTouch(page, input, dir, { vehicle: 135, passenger: 130, coords: [462, 463, 464], log: 'range' });
  const start = await read('after-gym');
  if (start.passes !== 5 || start.last !== 'SWEET_3') throw Error('Expected Drive-Thru pass');
  for (const [x, y] of [
    [2081, -1698],
    [2080, -1620],
    [2110, -1618],
    [2229, -1654],
    [2337, -1654],
    [2450, -1654],
    [2481, -1674],
    [2496, -1676],
  ])
    await walk('back-' + x + '-' + y, [x, y], 1.5, true);

  await saveAtHouse(3);
  await until(
    'start-range',
    (s) => s.mission === 'SWEET2',
    (s) => walkStep(s, s.counter, 0.2),
    35000,
  );
  await watch(
    'SWEET2',
    'range-opening',
    'sweet3a',
    16,
    744,
    50000,
    (s) => s.target && s.control && !s.fade && s.ground && s.area === 0 && !s.scene,
  );
  await board('practice');

  await drive(
    'to-practice',
    [
      [2491, -1658],
      [2355, -1657],
      [2340, -1657],
      [2340, -1719],
      [2340, -1730],
      [2414, -1730],
      [2413, -1805],
      [2413, -1917],
      [2412, -1969],
      [2412, -2004],
      [2453, -2004],
    ],
    (s) => dist(s, [2453, -2004]) < 7 && !s.control,
  );

  await watch(
    'SWEET2',
    'demonstration',
    'sweet3b',
    5,
    745,
    38500,
    (s) => s.control && !s.fade && s.help === 'HOOD2A',
  );
  const count = () =>
    page.evaluate(() => {
      const a = [];
      window.__game.weapons().appendObjectTargets(a);
      return a.length;
    });
  for (const [hint, drags] of [
    ['HOOD2A', [0]],
    ['HOOD2B', [0, 0, -94]],
    ['HOOD2F', [-59, 55, 0, 84, 66]],
    ['HOOD2C', []],
  ]) {
    await until(hint, (s) => s.control && !s.fade && s.help === hint, undefined, 150000);
    if (hint === 'HOOD2F') {
      await input.tap('Crouch');
      await wait(800);
    }
    if (!(await page.evaluate(() => window.__game.weapons().aiming))) await input.tap('Aim');
    await wait(2400);
    if ((await count()) !== drags.length) throw Error('Unexpected targets at ' + hint);
    for (const [i, dx] of drags.entries()) {
      if (dx) await input.look(dx, 0);
      await wait(2300);
      await shot(hint + '-' + i);
      await input.hold('Fire', () => wait(255));
      await wait(1500);
      await read(hint + '-shot');
      if ((await count()) !== drags.length - 1 - i) throw Error('Missed ' + hint + ' target ' + i);
    }
  }
  const cap = async () =>
    page.evaluate(() => {
      const g = window.__game,
        m = g.missionForProfiling(),
        cam = g.render().camera;
      const t = m.vehicles.handles
        .map((h) => m.vehicles.entity(h))
        .find((c) => c?.modelId === 549 && Math.abs(c.car.body.translation().x - 2446) < 9);
      if (!t) return null;
      const p = t.worldPoint(t.car.nativeFramePosition('petrolcap')),
        n = cam.position.clone().copy(p).project(cam);
      const u = Math.tan((cam.fov * Math.PI) / 360);
      return {
        p,
        x: n.x,
        y: n.y,
        dx: (Math.atan(n.x * u * cam.aspect) - Math.atan(0.06 * u * cam.aspect)) / 0.0048,
        dy: (Math.atan(0.2 * u) - Math.atan(n.y * u)) / 0.0032,
        depth: n.z,
        health: t.health,
        aim: g.weapons().aiming,
      };
    });
  for (let i = 0; i < 5; i++) {
    const c = await cap();
    if (!c || !c.aim || c.depth > 1) throw Error('Cannot see the manual target');
    if (Math.hypot(c.dx, c.dy) < 1.3) break;
    await input.look(c.dx, c.dy);
    await wait(820);
  }
  await shot('petrol');
  await input.hold('Fire', () => wait(230));
  await until(
    'after-practice',
    (s) => s.control && !s.fade && s.offset > 16600 && s.ride && s.passenger === s.ride,
    undefined,
    155000,
  );

  await drive(
    'take-home',
    [
      [2413, -2004],
      [2413, -1969],
      [2413, -1920],
      [2413, -1805],
      [2413, -1742],
      [2413, -1730],
      [2340, -1730],
      [2340, -1657],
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
  await until('clothes', (s) => s.control && !s.fade && s.offset > 19000, undefined, 160000);

  if (!visitStore) return;
  // Let the phone conversation play while walking. The mission enables the door at the marker.
  for (const [x, y] of [
    [2081, -1698],
    [2080, -1620],
    [2110, -1618],
    [2229, -1654],
    [2247, -1659],
  ])
    await walk('store-' + x, [x, y], 1.45, true);
  await until('store-tour', (s) => s.control && s.offset >= 19860 && !s.fade);
  await walk('binco-side', [2244.3, -1662.5], 0.75);
  await until(
    'enter-shop',
    (s) => s.area === 15,
    (s) => walkStep(s, [2244.46, -1665.3], 0.13),
  );
  const shop = await until('inside-binco', (s) => settled(15)(s) && s.help === 'HELWARD', undefined, 75000);
  await walk('aisle', [207.7, -103.35], 0.75);
  await walk('corner', [215, -103.35], 0.85);
  const menu = (key) => until(key, (s) => s.labels.includes('Select') && s.help === key);
  await until(
    'dressing',
    (s) => s.labels.includes('Select'),
    (s) => walkStep(s, [217.47, -98.18], 0.4),
    35000,
  );
  await menu('CLOTHA');
  await input.tap('Select');
  const item = await until('tops', (s) => s.menu && s.labels.includes('Select') && s.help !== 'CLOTHA');
  if (item.help === 'CLOTHC') throw Error('Expected top selection before purchase');
  // The menu opens on the first item the player does not own.
  await wait(650);
  await input.tap('Select');
  await menu('CLOTHC');
  const wardrobe = () =>
    page.evaluate(() => {
      const { clothes, stats } = window.__game.missionForProfiling().runtime.game;
      return { top: clothes.textureKeys[0], spent: stats.get(14) };
    });
  const preview = await wardrobe();
  if (preview.top !== 1142040938) throw Error('Expected the black tank preview');
  await input.tap('Select');
  await until('shirt-paid', (s) => s.money === shop.money - 10);
  await menu('CLOTHA');
  await input.tap('Back');
  await until('out-of-room', (s) => s.control && !s.fade && !s.menu && !s.labels.includes('Select'));
  await walk('aisle-back', [215, -103.35], 0.75);
  await walk('door-back', [207.74, -103.35], 0.75);
  await until(
    'leave-binco',
    (s) => s.area === 0,
    (s) => walkStep(s, [207.738, -111.42], 0.12),
  );
  const pass = await until('sixth', (s) => settled(0)(s) && s.passes === 6 && !s.mission, undefined, 60000);
  const bought = await wardrobe();
  if (
    pass.last !== 'SWEET_2' ||
    pass.money !== shop.money - 10 ||
    pass.respect !== start.respect + 4 ||
    bought.top !== preview.top ||
    bought.spent !== preview.spent + 10
  )
    throw Error('Purchase or story reward mismatch');
}
