import { storyTouch } from './story-touch.mjs';

// Keep the same browser and save as the opening and both shops.
export async function toRoof(page, phone, dir) {
  const { wait, shot, read, walk, walkStep, settled, until, dist, drive, board } = storyTouch(
    page,
    phone,
    dir,
    {
      vehicle: 136,
      passenger: 131,
      coords: [462, 463, 464],
      tags: true,
      log: 'tags',
    },
  );
  const start = await read('after-ryder');
  console.log('Start tags', start.counter, start.sweet, start.passes, start.money, start.p, start.ride);
  if (!start.sweet || start.passes !== 2 || start.respect !== 6)
    throw Error('Expected two passes and active contact');
  if (start.ride) {
    await phone.tap('Exit');
    await until('dismount-car', (s) => !s.ride && settled(0)(s));
  }
  await walk('into-road', [2473, -1675]);
  await walk('cross-culdesac', [2503, -1675]);
  await until(
    'reach-sweet',
    (s) => s.mission === 'SWEET1',
    (s) => walkStep(s, s.counter, 0.15),
  );
  let clip = false,
    track = false;
  const play = await until(
    'sweet-opening',
    (s) => {
      if (s.scene === 'sweet1a' && s.cast === 5) {
        if (s.track === 739) track = true;
        if (s.time > 31800) clip = true;
      }
      return s.mission === 'SWEET1' && s.target && s.offset > 3000 && settled(0)(s);
    },
    undefined,
    180000,
  );
  console.log('Tag mission', JSON.stringify(play));
  if (!clip || !track) throw Error('Missing scene');

  await board('sweet');
  const route = [
    [2498, -1656],
    [2452, -1657],
    [2252, -1657],
    [2232, -1650],
    [2110, -1612],
    [2080, -1611],
    [2080, -1635],
    [2089, -1649],
  ];
  await drive('drive-to-tags', route, (s) => dist(s, [2089, -1649]) < 14 && !s.control);
  const stop = await until('demo', (s) => s.offset > 6200 && settled(0)(s), undefined, 145000);

  if (!stop.tags.some((t) => t.alpha === 255 && Math.hypot(t.x - 2102, t.y + 1649) < 3))
    throw Error('Missing demonstration');
  try {
    await walk('cross-west', [2080, -1655]);
  } catch (error) {
    if (!error.message.startsWith('Walking stalled during cross-west ')) throw error;
    // Let passing cars clear, then cross south of the stopped vehicle.
    const { p } = await read('road-block');
    await walk('step-back', [p.x + 1.5, p.y], 0.5);
    await walk('south-of-traffic', [p.x + 1.5, -1660]);
    await walk('cross-behind', [2077, -1660]);
    await walk('west-sidewalk', [2077, -1655]);
  }
  await paint([2068.31, -1654]);
  // Stay on the sidewalk around the fenced yards.
  await walk('east-side', [2077, -1656]);
  await walk('north-sidewalk', [2075, -1628]);
  await walk('road-north', [2075, -1620]);
  await walk('road-west', [2045, -1620]);
  await walk('south', [2045, -1631]);
  await paint([2047.31, -1634.65]);
  await walk('north-again', [2045, -1620]);
  await walk('east-again', [2079, -1620]);
  // Traffic can push the parked car well past its original stop.
  const parked = (await read('locate-car')).target;
  if (!parked) throw Error('Lost the marked car');
  await board('after-tags');
  const east = [
    // Back into the junction before turning east. Switching to forward
    // beside the yard sends the car straight into the opposite curb.
    [2078, -1612],
    [2092, -1615],
    [2110, -1615],
    [2231, -1655],
    [2250, -1661],
    // Slow before the turn, even if the next input lands a frame late.
    [2328, -1661],
    [2342, -1661],
    [2345, -1560],
    [2339, -1500],
  ];
  await drive('next-tags', east, (s) => dist(s, [2339, -1500]) < 14 && !s.control, true);
  await until('second-briefing', (s) => settled(0)(s) && !s.ride, undefined, 95000);

  await walk('away-from-car', [2337, -1500]);
  await walk('cross-to-wall', [2348, -1504]);
  await paint([2353.22, -1506.54]);
  await walk('east-turn', [2350, -1475]);
  await until(
    'gang-tutorial',
    (s) => !s.control && s.help === 'SWE1_H',
    (s) => walkStep(s, [2386, -1473]),
  );
  await until('gang-resume', settled(0));
  await walk('wide-approach', [2394.1, -1477], 0.55, true);
  await face({ x: 2394.1, y: -1468.37 });
  await paint([2394.1, -1468.37], [2394.1, -1470.38]);
  await walk('leave-alley', [2391, -1475], 1.3, true);
  await walk('turn-back', [2350, -1475], 1.3, true);
  await walk('head-south', [2348, -1534], 1.3, true);
  await walk('roof-marker', [2374, -1534.1], 1, true);
  const alley = await read('alley-arrival');
  if (
    alley.mission !== 'SWEET1' ||
    alley.hp <= 0 ||
    alley.passes !== 2 ||
    alley.count.filter(([, alpha]) => alpha === 255).length < 5
  )
    throw Error('Missing guarded wall or inactive mission at the alley');
  console.log('Reached alley', alley.ms, alley.hp, alley.wanted);

  // Turn south into the passage, then hold Jump with the second thumb.
  await climb('first-fence', [2374, -1543], (s) => s.p.y < -1537 && s.ground);
  await walk('inside-passage', [2374, -1546]);
  await climb('second-fence', [2374, -1553], (s) => s.p.y < -1550 && s.ground);

  const mountLedge = async () => {
    await walk('ledge-base', [2376.55, -1554.68], 0.48);
    await climb('low-ledge', [2379.3, -1554.65], (s) => s.p.z > 25.5 && s.ground);
    await wait(450);
  };
  await mountLedge();
  // The jump animation advances about a metre before the grab test.
  // On a missed grab, step back along the normal of the diagonal wall.
  for (let attempt = 0; attempt < 3; attempt++) {
    const edge = await read('ledge');
    if (edge.p.z < 25.5 || !edge.ground) throw Error('Lost the low ledge');
    const room = (2379.35 - edge.p.x) * 0.46 + (-1554.18 - edge.p.y) * 0.89;
    if (room < 1.2) {
      // The ledge ends within one running stride. Stop a short walk by
      // position, since time spent holding the stick varies with frame rate.
      const step = Math.min(0.72, 1.42 - room);
      const back = [edge.p.x - 0.46 * step, edge.p.y - 0.89 * step];
      await until(
        'make-room',
        (s) => dist(s, back) < 0.21 || s.p.z < 25.5,
        (s) => phone.stick(-2.65 + s.camera, undefined, 19),
        2500,
      );
      await wait(600);
      if ((await read('balance')).p.z < 25.5) await mountLedge();
    }
    await face({ x: 2381, y: -1550 });
    // A short burst turns the body to match the camera without walking.
    await phone.hold('Fire', async () => await wait(550));
    await wait(900);
    const ready = await read('ready');
    if (ready.p.z < 25.5 || Math.cos(ready.heading - Math.atan2(2381 - ready.p.x, ready.p.y + 1550)) < 0.9)
      throw Error('Not facing roof on ledge');
    await phone.hold('Jump', async () => await wait(3200));
    const top = await read('on-roof');
    if (top.ground && top.p.z > 27.4) break;
    if (attempt === 2) throw Error('Missed roof');
  }
  await walk('along-roof', [2395, -1552]);
  await paint([2399.414, -1552], [2397.5, -1552.03]);
  await until('sweet-return', (s) => s.target && s.control && !s.fade && s.offset > 12000, undefined, 100000);
  await walk('roof-edge', [2392, -1550], 0.85);
  await walk('down-to-lot', [2392, -1544], 1);
  await walk('back-from-fence', [2392, -1538], 0.8);
  await climb('return-fence', [2392, -1529], (s) => s.p.y > -1533 && s.ground);
  await board('home');
  await drive(
    'home-drive',
    [
      [2342, -1525],
      [2342, -1648],
      [2342, -1660],
      [2445, -1661],
      [2475, -1671],
      [2505, -1672],
    ],
    (s) => (!s.control && dist(s, [2505, -1672]) < 8) || s.passes === 3,
    true,
  );
  const cleared = await until(
    'tag-finish',
    (s) => !s.mission && s.passes === 3 && s.control && !s.fade,
    undefined,
    90000,
  );
  if (
    cleared.last !== 'SWEET_1' ||
    cleared.respect !== start.respect + 3 ||
    cleared.money !== start.money + 200 ||
    cleared.count.filter(([, alpha]) => alpha === 255).length < 6
  )
    throw Error('Missing tags or award');
  console.log('Tagging passed', cleared.ms, cleared.hp, cleared.money, cleared.respect);

  async function climb(label, goal, done) {
    let nextJump = 0,
      releaseAt = 0;
    await until(
      label,
      done,
      async (s) => {
        if (!s.mission) throw Error('Mission lost at ' + label);
        if (!s.control || s.loading || s.fade) return phone.drive([], false);
        if (!nextJump) nextJump = s.ms + 300;
        const aligned = Math.cos(s.heading - Math.atan2(goal[0] - s.p.x, s.p.y - goal[1])) > 0.88;
        if (aligned && s.ms >= nextJump && s.ground && !s.climbing && s.labels.includes('Jump')) {
          releaseAt = s.ms + 1400;
          nextJump = releaseAt + 400;
        }
        const angle = Math.atan2(goal[0] - s.p.x, goal[1] - s.p.y) + s.camera;
        await phone.stick(
          angle,
          (s.climbing || s.ms < releaseAt) && s.labels.includes('Jump') ? 'Jump' : undefined,
        );
      },
      12000,
    );
  }

  async function face(tag) {
    let rate = -0.0048;
    for (let i = 0; i < 8; i++) {
      const s = await read('aim');
      const angle = Math.atan2(s.p.x - tag.x, tag.y - s.p.y) - s.camera;
      const yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
      if (Math.abs(yaw) < 0.09) return;
      const dx = Math.max(-250, Math.min(185, yaw / rate));
      await phone.look(dx);
      await wait(250);
      const measured = ((await read('after-look')).camera - s.camera) / dx;
      if (measured < -0.002 && measured > -0.01) rate = measured;
    }
    throw Error('Camera could not face the target');
  }

  async function paint(site, approach) {
    const near = async () => {
      const s = await read('paint');
      return [
        s,
        s.tags
          .slice()
          .sort(
            (a, b) => Math.hypot(a.x - site[0], a.y - site[1]) - Math.hypot(b.x - site[0], b.y - site[1]),
          )[0],
      ];
    };
    let [s, tag] = await near();
    if (!tag || Math.hypot(tag.x - site[0], tag.y - site[1]) > 5) throw Error('No nearby tag for ' + site);
    if (tag.alpha === 255) return;
    if (s.weapon !== 41) throw Error('Spray can is not selected');
    const distance = Math.abs(tag.forward[0]) > 0.9 ? 2 : 1.55;
    const stop = approach ?? [tag.x + tag.forward[0] * distance, tag.y + tag.forward[1] * distance];
    console.log('tag', tag, stop);
    await walk('face-wall', stop, 0.52);
    await wait(200);
    await face(tag);
    // The default downward camera angle can send the spray below high tags.
    const aimed = await read('vertical-aim');
    if (!Number.isFinite(aimed.pitch)) throw Error('Missing camera pitch at ' + site);
    const pitch = approach ? -0.075 : tag.z - aimed.p.z > 0.62 ? 0.028 : 0.19;
    await phone.look(0, Math.max(-100, Math.min(110, (pitch - aimed.pitch) / 0.0032)));
    await wait(250);
    try {
      await phone.hold('Fire', async () => {
        const deadline = Date.now() + 25000;
        let lastProgress = aimed.ms;
        const remaining = (state) => state.guards.reduce((sum, hp) => sum + hp, 0);
        let health = remaining(aimed);
        let coverage = tag.alpha;
        while (Date.now() < deadline) {
          [s, tag] = await near();
          if (!s.mission || s.hp <= 0) throw Error('Mission lost at ' + site);
          // A spray hitting a guard is spent before it can reach the wall.
          if (tag.alpha > coverage || (approach && remaining(s) < health)) {
            health = remaining(s);
            coverage = tag.alpha;
            lastProgress = s.ms;
          }
          if (tag.alpha === 255 || s.ms - lastProgress > 3000) break;
          await wait(80);
        }
      });
    } finally {
      await shot('wall-' + site[0]);
    }
    console.log('wall', tag.alpha, s.ammo, s.count);
    if (tag.alpha !== 255) throw Error('Paint did not reach tag');
  }
}
