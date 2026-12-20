// Normal on-screen inputs. Observations and navigation use the profiling hooks.
import { storyTouch } from './story-touch.mjs';

// Follow the contact reached by house-handoff.mjs. The progress checks
// use the running script. Movement, vehicle entry and shopping use touch.
export async function throughRyder(page, phone, dir) {
  const { wait, shot, dist, release, read, until, walk, walkStep, drive, settled, board } = storyTouch(
    page,
    phone,
    dir,
    {
      vehicle: 137,
      passenger: 132,
      coords: [678, 679, 680],
      log: 'story',
    },
  );
  let heard = false,
    cast = false;
  const first = await until(
    'ryder-opening',
    (s) => {
      if (s.scene === 'intro2a') {
        if (s.track === 705) heard = true;
        if (s.cast === 4 && s.time >= 33000) cast = true;
      }
      return s.mission === 'INTRO2' && s.target && settled(0)(s);
    },
    undefined,
    210000,
  );
  if (!heard || !cast) throw Error('Intro2 opening incomplete');
  await board();
  await outbound();
  await visit('barber');
  await visit('pizza');
  await home();
  const result = await read('ryder-complete');
  if (
    !result.sweet ||
    result.passes !== first.passes + 1 ||
    result.stage !== first.stage + 1 ||
    result.respect !== first.respect + 3
  )
    throw Error('Incorrect mission award');
  console.log('RYDER PASS', JSON.stringify(result));

  async function outbound() {
    const out = [
      [2464, -1657],
      [2430, -1657],
      [2252, -1657],
      [2228, -1654],
      [2218, -1691],
      [2214, -1730],
      [2184, -1730],
      [2180, -1749],
      [2091, -1750],
      [2078, -1792],
    ];
    await drive(
      'barber-drive',
      out,
      (s) => dist(s, [2077.84, -1792.59]) < 10 && (!s.control || s.help === 'INT2_8'),
    );
    const ready = await until(
      'barber-talk',
      (s) => s.help === 'INT2_8' && s.control && s.area === 0 && s.fade === 0,
      undefined,
      60000,
    );
    if (ready.ride) {
      if (ready.car.speed > 1) await phone.drive(['Space'], true);
      await wait(650);
      await release();
      await phone.tap('Exit');
      await until('get-out', (s) => !s.ride && settled(0)(s));
    }
  }

  async function visit(which) {
    const barber = which === 'barber',
      area = barber ? 2 : 5,
      shop = barber ? 'BARBERS' : 'FDPIZA';
    function door(s) {
      const list = s.doors
        .filter(([name]) => name === shop)
        .map(([, x, y]) => [x, y])
        .sort((a, b) => dist(s, a) - dist(s, b));
      if (!list.length) throw Error('Door beside ' + JSON.stringify(s));
      return list[0];
    }
    const init = await read(which + '-init');
    if (init.area !== area) {
      // The parked truck blocks the direct path to the restaurant.
      if (!barber && init.p.x < 2081) {
        await until(
          'around-truck',
          (s) => s.p.y < -1800.7,
          (s) => walkStep(s, [2075, -1801.5]),
        );
        await until(
          'across-road',
          (s) => s.p.x > 2098,
          (s) => walkStep(s, [2100, -1803]),
        );
      }
      await until(
        which + '-entrance',
        (s) => s.area === area || s.transition > 0,
        (s) => walkStep(s, door(s), 0.1),
      );
    }
    const inside = await until(
      which + '-inside',
      (s) => settled(area)(s) && s.counter[2] > 900,
      undefined,
      60000,
    );
    // The restaurant tables block a straight line from the door to the marker.
    if (!barber) {
      await walk('pizza-aisle', [370.8, -129]);
      await walk('pizza-past-tables', [370.8, -120.4]);
    }
    const target = inside.counter;
    const entered = await until(
      which + '-counter',
      (s) => s.labels.includes('Select'),
      (s) => walkStep(s, target, 0.48),
    );
    if (entered.prompt?.includes('Walk into the marker')) throw Error('Counter instruction overlaps store');
    let lastTap = -Infinity;
    await until(
      which + '-buy',
      (s) => s.money < inside.money,
      async (s) => {
        if (s.labels.includes('Select') && s.ms - lastTap > 1600) {
          await shot(which + '-choose-' + s.ms);
          await phone.tap('Select');
          lastTap = s.ms;
        }
      },
    );
    let pressed = false;
    await until(
      which + '-paid',
      (s) => s.control && !s.menu && !s.labels.includes('Select') && !s.fade,
      async (s) => {
        if (!pressed && s.labels.includes('Back')) {
          await phone.tap('Back');
          pressed = true;
        }
      },
      150000,
    );
    await until(
      which + '-leave',
      (s) => s.area !== area || s.transition !== 0,
      (s) => walkStep(s, door(s), 0.1),
    );
    const outside = await until(
      which + '-exit',
      (s) => settled(0)(s) && s.transition === 0,
      undefined,
      100000,
    );
    const stat = barber ? 'hair' : 'food';
    if (outside[stat] - inside[stat] !== inside.money - outside.money || outside.money >= inside.money)
      throw Error('Incorrect charge during ' + which);
  }

  async function home() {
    let s = await read('escape');
    if (!s.ride) await board();
    const back = [
      [2080, -1781],
      [2094, -1755],
      [2186, -1755],
      [2188, -1735],
      [2219, -1735],
      [2223, -1693],
      [2233, -1655],
      [2252, -1661],
      [2450, -1661],
      [2474, -1663],
      [2474, -1692],
    ];
    await drive(
      'return-drive',
      back,
      (s) => s.passes === 2 || (dist(s, [2474, -1692]) < 10 && !s.control),
      true,
    );
    await until(
      'homecoming',
      (s) => !s.mission && s.passes === 2 && s.control && !s.fade && s.sweet,
      undefined,
      90000,
    );
  }
}
