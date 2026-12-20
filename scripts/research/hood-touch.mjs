import { storyTouch } from './story-touch.mjs';

export async function toHouse(page, phone, dir, finish = false) {
  const { read, walk, walkStep, settled, until, board, drive, dist } = storyTouch(page, phone, dir, {
    vehicle: 136,
    passenger: 132,
    coords: [462, 463, 464],
    log: 'hood',
  });
  const start = await read('after-tagging');
  if (start.last !== 'SWEET_1' || start.passes !== 3 || !start.sweet) throw Error('Missing tagging pass');
  await until('tag-phone', (s) => s.help === 'ANSWER' && s.labels.includes('Action'), undefined, 90000);
  await phone.tap('Action');
  // Brief gaps between lines can look like the end of the call.
  await until('call-first', (s) => s.brief === 'MHRZ01A');
  await until('call-last', (s) => s.brief === 'MHRZ01N');
  await until(
    'reach-hood',
    (s) => s.mission === 'SWEET1B',
    (s) => walkStep(s, s.counter, 0.15),
  );
  async function scene(label, name, count, audio, duration, ready) {
    let heard = false,
      played = false;
    const end = await until(
      label,
      (s) => {
        if (s.scene === name && s.cast === count) {
          heard ||= s.track === audio;
          played ||= s.time >= duration;
        }
        return ready(s) && settled(0)(s);
      },
      undefined,
      180000,
    );
    if (!heard || !played || end.mission !== 'SWEET1B') throw Error('Incomplete ' + name);
  }
  await scene('hood-open', 'sweet1b', 11, 740, 59500, (s) => s.offset > 2000 && s.target);
  await board('hood');
  await drive(
    'to-house',
    [
      [2490, -1658],
      [2450, -1657],
      [2350, -1657],
      [2340, -1657],
      [2340, -1745],
      [2339, -1751],
      [2301, -1754],
    ],
    (s) => dist(s, [2301, -1754]) < 8 && !s.control,
  );
  await scene('house-scene', 'sweet1c', 6, 741, 82000, (s) => s.offset > 3000);
  if (!finish) return;
  await walk('out-to-road', [2300, -1749], 1.2);
  await walk('main-street', [2340, -1749], 1.4);
  await walk('up-main', [2340, -1658], 1.2);
  await walk('north-block', [2293, -1658], 1.2);

  // Locals refer only to current mission opponents. The game handles targeting,
  // damage and rewards. Tap for melee and hold for continuous spray.
  const engage = async (phase, locals, done) => {
    let last = 0,
      attackEnd = 0,
      restart = 0;
    await until(
      phase,
      done,
      async (s) => {
        if (!s.control || s.fade || s.loading || !s.mission) return phone.drive([], false);
        const { foes, weapon, companion } = await page.evaluate((locals) => {
          const g = window.__game,
            m = g.missionForProfiling(),
            r = m.runtime,
            w = r.world,
            t = r.active.find((a) => a.thread.thisMustBeTheOnlyMissionRunning)?.thread;
          const actor = (id) =>
            id > 0 && w.pedExists(id) ? { ...w.pedPosition(id), hp: m.peds.entity(id)?.health } : null;
          return {
            foes: locals.map((i) => actor(t?.locals.getInt32(4 * i, true))),
            weapon: g.weapons().inventory.weapon?.id,
            companion: actor(r.globals.getInt32(132 * 4, true)),
          };
        }, locals);
        const enemies = foes
          .filter((e) => e?.hp > 0)
          .map((e) => ({ ...e, d: dist(s, [e.x, e.y]) }))
          .sort((a, b) => a.d - b.d);
        if (s.ms > last) {
          console.log(
            phase,
            weapon,
            s.hp,
            companion?.hp,
            enemies.map((e) => [e.hp, e.d.toFixed(1)]),
          );
          last = s.ms + 1500;
        }
        if (!enemies.length) return phone.drive([], false);
        const { x, y, d } = enemies[0];
        if (d < 2.4 && s.ms >= restart) {
          attackEnd = s.ms + 430;
          restart = s.ms + 640;
        }
        const fire = s.labels.includes('Fire') && (weapon === 41 ? d < 3.3 : s.ms < attackEnd);
        await phone.stick(Math.atan2(x - s.p.x, y - s.p.y) + s.camera, fire ? 'Fire' : undefined);
      },
      50000,
    );
  };
  await walk('at-curb', [2285, -1657], 0.95);
  await walk('south-of-fence', [2285, -1653.3], 0.8);
  await until(
    'over-gate',
    (s) => s.p.y > -1648.5 && s.ground,
    async (s) => {
      const angle = Math.atan2(2285 - s.p.x, -1646 - s.p.y) + s.camera;
      await phone.stick(angle, s.p.y > -1652 && Math.cos(s.heading) < -0.85 ? 'Jump' : undefined);
    },
    7500,
  );
  await engage('street-fight', [35], (s) => s.offset > 5500);
  await until('after-street', (s) => s.offset > 7500 && settled(0)(s), undefined, 85000);
  await until(
    'yard-exit',
    (s) => s.p.y < -1649.5 && s.ground,
    async (s) => {
      const angle = Math.atan2(2285 - s.p.x, -1654 - s.p.y) + s.camera;
      await phone.stick(angle, s.p.y < -1646.4 && Math.cos(s.heading) > 0.85 ? 'Jump' : undefined);
    },
    9500,
  );
  await walk('cross-yard', [2285, -1659]);
  await walk('west-to-shop', [2240, -1659]);
  await walk('west-turn', [2205, -1646]);
  await walk('south-turn', [2201, -1676]);

  await walk('back-from-gate', [2182, -1678], 0.8);
  await until(
    'over-mesh',
    (s) => s.p.x < 2177 && s.ground,
    async (s) => {
      const angle = Math.atan2(2173 - s.p.x, -1677 - s.p.y) + s.camera;
      await phone.stick(angle, s.p.x < 2181 && Math.sin(s.heading) < -0.85 ? 'Jump' : undefined);
    },
    10000,
  );
  await walk('yard-marker', [2172, -1677], 1.5);

  await until(
    'enter-den',
    (s) => s.area === 5,
    (s) => walkStep(s, [2166.2, -1671.47], 0.12),
    18000,
  );
  await until('den-briefing', (s) => s.area === 5 && !s.control && s.brief === 'SWE1_YY', undefined, 65000);
  await until('den-ready', (s) => settled(5)(s), undefined, 65000);
  await engage('den-fight', [37, 62, 64], (s) => s.brief === 'SW1B_F' || s.offset >= 13700);
  await until(
    'return-to-street',
    (s) => settled(0)(s),
    (s) => walkStep(s, [318.565, 1115.21], 0.12),
    20000,
  );
  await walk('gate-approach', [2175, -1677.6], 0.8);
  await until(
    'over-mesh-east',
    (s) => s.p.x > 2179.4 && s.ground,
    async (s) => {
      const angle = Math.atan2(2183 - s.p.x, -1677.5 - s.p.y) + s.camera;
      await phone.stick(angle, s.p.x > 2176 && Math.sin(s.heading) > 0.85 ? 'Jump' : undefined);
    },
    11000,
  );

  const rider = async () =>
    page.evaluate(() => {
      const m = window.__game.missionForProfiling(),
        r = m.runtime,
        h = r.globals.getInt32(132 * 4, true),
        p = m.peds.entity(h);
      return p && { ...r.world.pedPosition(h), follow: p.follow, hp: p.health };
    });
  for (const [x, y] of [
    [2190, -1677],
    [2201, -1677],
    [2203, -1646],
    [2241, -1658],
    [2338, -1658],
    [2450, -1658],
    [2481, -1674],
    [2504, -1678],
    [2513, -1672],
  ]) {
    let lag = 0;
    await until(
      'with-ryder-' + x,
      (s) => dist(s, [x, y]) < 1.15 || s.passes === 4 || (!s.control && dist(s, [2513, -1672]) < 6),
      async (s) => {
        const r = await rider();
        if (!r || r.hp <= 0) throw Error('Ryder missing');
        const d = dist(s, [r.x, r.y]);
        if (d > 10) {
          if (!lag) {
            lag = s.ms;
            console.log('catching up', s.p, r);
          }
          if (s.ms - lag > 6500) throw Error('Ryder blocked ' + JSON.stringify(r));
          return phone.drive([], false);
        }
        lag = 0;
        return walkStep(s, [x, y]);
      },
      37000,
    );
  }
  await until(
    'wait-for-ryder',
    (s) => !s.control && dist(s, [2513, -1672]) < 6,
    (s) => walkStep(s, [2513, -1672], 0.95),
    30000,
  );
  const victory = await until(
    'hood-victory',
    (s) => s.passes === 4 && !s.mission && settled(0)(s),
    undefined,
    100000,
  );
  if (victory.last !== 'SWEET1B' || victory.respect !== start.respect + 3)
    throw Error('Missing house mission award');
  console.log('Cleaning the Hood passed', victory.ms, victory.money, victory.hp, victory.respect);
}
