// Run from the repository root with a local Vite server, e.g. npm run dev -- --port 5298.
// node scripts/research/gameplay-audit.mjs [port]  (or --logic for non-browser checks, --update for offline upgrades)
// Diagnostic probes print both good and bad results. They do not assert that known bugs should persist.
// Browser state lives in a new temporary context, never in an existing Chrome profile.
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { withSources } from '../port/ts.mjs';
import { serviceWorkerSource } from '../serviceWorker.mjs';
import { strict as assert } from 'node:assert';

const checkpointsOnly = process.argv.includes('--checkpoints');
const updateOnly = process.argv.includes('--update');
const output = checkpointsOnly ? 'artifacts/gameplay-audit/rechecks' : 'artifacts/gameplay-audit';
mkdirSync(output, { recursive: true });

async function checkLogic() {
  await withSources(async (load) => {
    const { ScmRuntime } = await load('/src/engine/ScmRuntime.ts');
    const { restoreIntroCheckpoint, captureIntroCheckpoint } = await load('/src/simulation/introCheckpoint.ts');
    const { Progression } = await load('/src/simulation/Progression.ts'),
      { WeaponInventory } = await load('/src/weapons/Inventory.ts');
    const data = new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
    const keys = [448, 452, 453, 454, 455, 65];
    let n = 0;
    const smoke2 = [];
    for (let stage = 1; stage <= 9; stage++)
      for (let smoke = 0; smoke <= (stage >= 6 ? 4 : 0); smoke++)
        for (let ryder = 0; ryder <= (stage >= 7 ? 3 : 0); ryder++)
          for (let loc = 0; loc <= (smoke ? 5 : 0); loc++) {
            const { runtime: r } = ScmRuntime.load(data),
              { runtime: b } = ScmRuntime.load(data),
              vals = [Math.min(2, stage), Math.max(0, stage - 2), ryder, smoke, loc, 3];
            keys.forEach((k, i) => r.globals.setInt32(4 * k, vals[i], true));
            const passed = stage + ryder + smoke + loc - Number(loc >= 4);
            for (const [k, v] of [
              [147, passed],
              [0, passed],
              [224, 120],
            ])
              r.game.stats.set(k, v);
            // Optional follow-up condition set by SMOKE2. Exercise this independently of pass counts.
            const followUp = stage === 6 && smoke === 1 && !ryder && !loc;
            if (followUp) r.globals.setInt32(116, 1, true);
            const chk = captureIntroCheckpoint(r, true);
            assert.ok(chk);
            restoreIntroCheckpoint(b, chk);
            assert.deepEqual(
              keys.map((k) => b.globals.getInt32(4 * k, true)),
              vals,
            );
            n++;
            if (followUp) smoke2.push(r.globals.getInt32(116, true), b.globals.getInt32(116, true));
          }
    console.log('Validated six globals across', n, 'synthetic combinations');
    console.log('SMOKE2 global at byte 116, before and after', smoke2);
    for (const money of [-10000000, -9999999, 999999999, 1000000000]) {
      const store = new Map(),
        storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
      const save = new Progression(new WeaponInventory(), { money }, storage, false, true);
      const who = { money: 0 };
      const ok = save.save(
        { location: { x: 0, y: 0, z: 100, heading: 0, timeMinutes: 1 } },
        save.checkpointSlots()[0],
      );
      new Progression(new WeaponInventory(), who, storage, false, true);
      console.log({ money, ok, loaded: who.money });
    }
    const { ScmCamera } = await load('/src/engine/ScmCamera.ts');
    const cam = new ScmCamera();
    cam.addShakeSimple(20000, 1, 3, 100);
    console.log('INTRO shake', cam.shakeIntensity, cam.shakeLeft(1100));
  });
  // The previous shell is intentionally retained on activation. A global match searches it first.
  const scope = 'https://example.test/web-gta/',
    old = 'web-gta-shell-old',
    cache = new Map([[old, new Map([[scope + 'index.html', 'old']])]]);
  const storage = {
    keys: async () => [...cache.keys()],
    match: async (key, { cacheName } = {}) => {
      for (const [name, row] of cache) {
        if ((!cacheName || name === cacheName) && row.has(key)) return new Response(row.get(key));
      }
    },
    open: async (name) => {
      if (!cache.has(name)) cache.set(name, new Map());
      return {
        addAll: async (keys) => keys.forEach((k) => cache.get(name).set(k.url ?? k, 'new')),
        match: async (key) => new Response(cache.get(name).get(key)),
        put: async () => {},
      };
    },
  };
  const handlers = {};
  let network = 0;
  const self = {
    registration: { scope },
    location: new URL(scope),
    clients: { claim() {} },
    skipWaiting() {},
    addEventListener: (k, h) => (handlers[k] = h),
  };
  new Function('self', 'caches', 'fetch', serviceWorkerSource(['index.html', 'assets/new.js'], 'new'))(
    self,
    storage,
    () => {
      if (!network) throw Error('offline');
      return new Response('outage', { status: network });
    },
  );
  for (const k of ['install', 'activate'])
    await new Promise((res, rej) => handlers[k]({ waitUntil: (p) => p.then(res, rej) }));
  for (network of [0, 503]) {
    const nav = await new Promise((res) =>
      handlers.fetch({ request: { url: scope, mode: 'navigate', method: 'GET' }, respondWith: res }),
    );
    console.log('Network', network, '->', nav.status, await nav.text(), 'with cache keys', await storage.keys());
  }
}

const url = 'http://127.0.0.1:' + Number(process.argv[2] ?? 5298) + '/?direct-play';
// Let INITIAL finish and end INTRO as in tests/browser/freeRoam.ts.
async function start(page) {
  await page.goto(url);
  const play = () => page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click();
  await play();
  await page.waitForFunction(() =>
    window.__game?.missionForProfiling()?.runtime.active.some((a) => a.thread.name === 'INTRO'),
  );
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => {
    const r = window.__game.missionForProfiling().runtime;
    for (const slot of [...r.active]) if (slot.thread.base > 0) r.terminateAllWithName(slot.thread.name);
    r.game.alreadyRunningAMissionScript = false;
    if (r.game.onAMissionFlag) r.globals.setUint32(r.game.onAMissionFlag, 0, true);
    r.world.fade(1, 1, performance.now());
  });
  await page.waitForFunction(() => {
    const s = window.__game.state();
    return s.entryExits?.count === 376 && s.player.grounded && !s.terrainHold && s.fadeAlpha === 0;
  });
  const shot = (name) => page.screenshot({ path: output + '/' + name + '.jpg', quality: 77 });
  return { play, shot };
}

// Use a separate clean profile for the post-race progress flags.
async function raceCheckpoint(page, errors) {
  return checkpoint(page, errors, true);
}

async function pendingContact(page, errors) {
  return checkpoint(page, errors, 'invited');
}

async function checkpoint(page, errors, race = false) {
  const invited = race === 'invited';
  const { play, shot: capture } = await start(page);
  const shot = (name) => capture((invited ? 'invited-' : race ? 'race-' : '') + name);
  await shot('street');
  await page.evaluate(() => {
    const g = window.__game;
    g.placePlayer(2495.33, g.groundAt(2495.33, 1690.75, 16), 1690.75);
  });
  const inside = () =>
    page.waitForFunction(() => {
      const s = window.__game?.state();
      return (
        s?.lighting.area === 3 && !s.entryExits.loading && s.player.grounded && !s.terrainHold && s.fadeAlpha === 0
      );
    });
  await inside();
  console.log('inside');
  const read = () =>
    page.evaluate(() => {
      const g = window.__game,
        r = g.missionForProfiling().runtime,
        b = r.game,
        s = b.shopping;
      return {
        money: g.sim.money,
        // Decoded global operands are byte offsets. 1828 = 457 * 4.
        story: Object.fromEntries(
          [116, 1808, 1816, 1824, 1828, 5372, 5376, 5388, 5392, 5396].map((offset) => [
            offset,
            r.globals.getInt32(offset, true),
          ]),
        ),
        torso: b.clothes.textureKeys[0],
        hair: b.clothes.textureKeys[1],
        tattoo: b.clothes.textureKeys[4],
        bought: ['vestblack', 'hairblue', '4spider'].map((x, i) => s.hasPlayerBought(s.getKey(x, i + 4))),
        stats: Object.fromEntries([14, 30, 31, 62, 66, 80, 200].map((n) => [n, b.stats.get(n)])),
        neverTired: b.playerInfo.doesNotGetTired,
        fireProof: b.playerInfo.fireProof,
        taxi: b.cheats.isActive(91),
        pimp: b.cheats.isActive(90),
        armourCap: b.playerInfo.maxArmour,
        errors: g.state().subsystemFaults,
      };
    });
  await page.evaluate(async (race) => {
    const g = window.__game,
      r = g.missionForProfiling().runtime,
      b = r.game,
      s = b.shopping;
    const { STAT_MISSIONS_PASSED, STAT_PROGRESS_MADE, STAT_RESPECT_MISSION } = await import(
      '/src/engine/ScmGameState.ts'
    );
    for (const [id, value] of [
      [65, 3],
      [448, 2],
      [452, 5],
      [453, 1],
      [454, 2],
      [455, 1],
    ])
      r.globals.setInt32(id * 4, value, true);
    for (const [stat, value] of [
      [STAT_MISSIONS_PASSED, 11],
      [STAT_PROGRESS_MADE, 11],
      [STAT_RESPECT_MISSION, 41],
    ])
      b.stats.set(stat, value);
    if (race) {
      // After SWEET6 and the CESAR call, before or after CPRACE, before CRASH1.
      for (const [offset, val] of [
        [1808, 7],
        [1828, race === 'invited' ? 0 : 1],
        [1820, 2],
        [5372, 1],
        [5392, 1],
        [5376, 1],
        [5388, 1],
        [5396, 1],
      ])
        r.globals.setInt32(offset, val, true);
      for (const [stat, val] of [
        [STAT_MISSIONS_PASSED, race === 'invited' ? 14 : 15],
        [STAT_PROGRESS_MADE, race === 'invited' ? 14 : 15],
        [STAT_RESPECT_MISSION, 60],
      ])
        b.stats.set(stat, val);
    }
    r.globals.setInt32(116, 1, true);
    g.sim.money = 1000;
    for (const [i, x] of ['vestblack', 'hairblue', '4spider'].entries()) {
      s.loadPrices(['Clothes', 'Haircuts', 'Tattoos'][i]);
      s.buy(b, s.getKey(x, i + 4));
    }
    b.playerInfo.doesNotGetTired = b.playerInfo.fireProof = true;
    b.playerInfo.maxArmour = 150;
    b.cheats.set(90, true);
    b.cheats.set(91, true);
    b.stats.set(200, 11);
    const { readInitialSavePoints } = await import('/src/assets/scmSavePoints.ts');
    const [x, y, z] = readInitialSavePoints(
      new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer()),
    ).find((p) => p.slot === 0).pickup;
    r.world.setPedCoordinatesNoOffset(1, x, y, g.groundAt(x, -y, z + 1));
  }, race);
  const confirm = page.getByRole('button', { name: 'Save checkpoint' });
  await confirm.waitFor();
  const before = await read();
  console.log(
    'before',
    before,
    'story warning visible',
    await page.locator('[data-checkpoint-story-limit]').isVisible(),
  );
  await shot('save');
  await confirm.click();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('web-gta.progress.v1')).savedLocation);
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('web-gta.progress.v1')).savedLocation.intro,
  );
  await page.reload();
  await play();
  await inside();
  const sample = () =>
    page.evaluate(() => {
      const g = window.__game,
        p = g.state().player,
        { x, y, z } = p.position;
      return { y, ground: g.groundAt(x, z, y + 1.6), grounded: p.grounded };
    });
  const first = await sample();
  await shot('reload');
  const after = await read();
  console.log('after', after, saved, errors);
  const contacts = await page.evaluate(() => {
    const r = window.__game.missionForProfiling().runtime;
    const names = r.active.map(({ thread }) => thread.name);
    const radar = r.game.radar;
    function marker(offset) {
      const handle = r.globals.getInt32(offset, true);
      const trace = handle && radar.traces[radar.index(handle)];
      return trace?.tracking ? { sprite: trace.sprite, display: trace.display } : null;
    }
    return {
      cesar: names.filter((n) => n === 'CESAR').length,
      crash: names.filter((n) => n === 'CRASH').length,
      raceMarker: marker(1760),
      crashMarker: marker(1752),
      gyms: [488, 10520, 10524].map(marker),
    };
  });
  console.log('contacts', contacts);
  if (checkpointsOnly) {
    assert.deepEqual(after, before);
    assert.deepEqual(errors, []);
    assert.deepEqual(after.errors, []);
    assert.equal(contacts.cesar, Number(invited));
    assert.equal(contacts.crash, Number(!!race));
    if (race) {
      assert.equal(contacts.crashMarker?.display, 3);
      assert.deepEqual(contacts.gyms.map((marker) => marker?.sprite), [54, 54, 54]);
      if (invited) assert.equal(contacts.raceMarker?.display, 2);
      else assert.equal(contacts.raceMarker, null);
    }
  }
  await page.waitForTimeout(1500);
  const settled = await sample();
  await shot('settled');
  console.log({ first, settled });
  writeFileSync(
    output + (invited ? '/invited.json' : race ? '/race.json' : '/observed.json'),
    JSON.stringify({ before, saved, after, contacts, errors, first, settled }, null, 2),
  );
}

async function vehicles(page, errors) {
  await start(page);
  await page.waitForFunction(() => window.__game.state().nativeCar != null);
  await page.evaluate(() => {
    const g = window.__game,
      c = g.state().nativeCar.position;
    g.placePlayer(c.x - 2.5, c.y - 0.5, c.z);
    g.turnPlayer(Math.PI / 2);
  });
  await page.waitForTimeout(600);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__game.state().carEntry.phase === 'open');
  const carUse = () =>
    page.evaluate(() => {
      const g = window.__game;
      return [g.state().carEntry.phase, g.missionForProfiling().runtime.world.pedCarInUse(1)];
    });
  console.log('target', await carUse());
  await page.waitForFunction(() => window.__game.state().carEntry.phase === 'seated');
  console.log('target', await carUse());
  const fixture = await page.evaluate(async () => {
    const g = window.__game,
      r = g.missionForProfiling().runtime,
      w = r.world;
    const car = await g.fleet().spawnScriptCar(596, { x: 2481, y: g.groundAt(2481, 1666, 40), z: 1666 }, 0);
    car.lawEnforcer = true;
    const speed = () => car.car.body.linvel().x;
    car.car.body.setLinvel({ x: 5, y: 0, z: 0 }, true);
    const before = speed();
    r.game.playerInfo.policeBackOff = true;
    w.stopAllLawEnforcers();
    const after = speed();
    r.game.playerInfo.policeBackOff = false;
    const slots = [
      'hudItemToFlash',
      'radarShowBlipOnAllLevels',
      'drawSubtitlesBeforeFade',
      'messageFormatting',
      'enableAmbientCrime',
      'playerForceInteriorLighting',
      'interiorPedsActive',
      'ambientPlanes',
      'playerGangVisible',
    ];
    const reads = (window.__auditReads = {});
    for (const key of slots) {
      let v = r.game[key];
      reads[key] = 0;
      Object.defineProperty(r.game, key, {
        configurable: true,
        get() {
          reads[key]++;
          return v;
        },
        set(n) {
          v = n;
        },
      });
    }
    r.game.hudItemToFlash = 10;
    r.game.playerForceInteriorLighting = true;
    return { before, after, law: car.lawEnforcer, loadedUnrequestedModel: w.hasModelLoaded(420) };
  });
  console.log('police', fixture);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__game.state().carEntry.phase === null);
  await page.evaluate(async () => {
    const g = window.__game,
      r = g.missionForProfiling().runtime;
    const taxi = await g
      .fleet()
      .spawnScriptCar(420, { x: 2487, y: g.groundAt(2487, 1666, 40), z: 1666 }, Math.PI / 2);
    r.game.cheats.set(91, true);
    g.carEntry().warpIn(taxi);
    window.__probeTaxi = taxi;
    window.__startTime = g.missionForProfiling().elapsed;
  });
  await page.waitForFunction(() => window.__game.missionForProfiling().elapsed > window.__startTime + 2000);
  console.log(
    'taxi',
    await page.evaluate(() => {
      const g = window.__game,
        r = g.missionForProfiling().runtime,
        c = window.__probeTaxi;
      return {
        id: c.modelId,
        reward: r.game.cheats.isActive(91),
        occupied: c.occupied,
        phase: g.state().carEntry.phase,
        nitro: c.car.nitro.installed,
        elapsed: g.missionForProfiling().elapsed - window.__startTime,
        reads: window.__auditReads,
        faults: g.state().subsystemFaults,
      };
    }),
    errors,
  );
}

// Two minimal builds at a new loopback origin. Never touch a user's installed app or caches.
async function checkUpdate(browser) {
  let version = 'A',
    outage = false;
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/sw.js') {
      res.setHeader('Content-Type', 'application/javascript');
      res.end(serviceWorkerSource(['index.html', 'assets/' + version + '.js', 'manifest.webmanifest'], version));
      return;
    }
    if (outage) {
      res.statusCode = 503;
      res.end('unavailable');
      return;
    }
    res.setHeader('Content-Type', req.url.startsWith('/assets/') ? 'application/javascript' : 'text/html');
    res.end(req.url.startsWith('/assets/') ? '// asset ' + version : 'build ' + version);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(base);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    version = 'B';
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const change = new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true }),
      );
      await reg.update();
      return change;
    });
    await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active.state === 'activated');
    console.log(
      'actual CacheStorage',
      await page.evaluate(async () =>
        Promise.all(
          (await caches.keys()).map(async (k) => [
            k,
            await (await (await caches.open(k)).match('index.html')).text(),
          ]),
        ),
      ),
    );
    // Keep the old page open so its deferred imports cross the upgrade.
    const next = await page.context().newPage();
    outage = true;
    const res = await next.goto(base);
    console.log('outage', res.status(), await res.text());
    outage = false;
    await page.context().setOffline(true);
    const offline = await next.goto(base + '?touch=1');
    const result = {
      offline: await offline.text(),
      worker: offline.fromServiceWorker(),
      manifest: await next.evaluate(async () => (await fetch('manifest.webmanifest')).text()),
      previous: await page.evaluate(async () => (await fetch('assets/A.js')).text()),
      current: await next.evaluate(async () => (await fetch('assets/B.js')).text()),
    };
    console.log('offline', offline.status(), result);
    assert.deepEqual(result, {
      offline: 'build B', worker: true, manifest: 'build B', previous: '// asset A', current: '// asset B',
    });
  } finally {
    await context.close();
    server.close();
  }
}

// Run each original instruction alone in a disposable mission thread. Keep the file offset and
// operands, replacing only the next opcode in memory with MAIN's TERMINATE_THIS_SCRIPT.
async function missionInstruction(page, site) {
  await start(page);
  let handle;
  if (site.local !== undefined) {
    handle = await page.evaluate(() => {
      const g = window.__game,
        p = g.state().player.position;
      return g.missionForProfiling().peds.create(4, 'MALE01', { x: p.x + 4, y: -p.z - 3, z: p.y });
    });
    await page.waitForFunction((h) => !!window.__game.missionForProfiling().peds.entity(h), handle);
  }
  await page.evaluate(
    async ({ site, handle }) => {
      const { offset, next, command, local } = site;
      const r = window.__game.missionForProfiling().runtime;
      const space = new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
      const { decodeScmInstructions } = await import('/src/assets/scm.ts');
      const [instruction] = decodeScmInstructions(space, offset, next);
      const [end] = decodeScmInstructions(space, 64474, 64476);
      const actor = instruction.parameters[0];
      if (
        instruction.name !== command ||
        actor.type !== (local === undefined ? 2 : 3) ||
        actor.value !== (local ?? 12) ||
        end.name !== 'TERMINATE_THIS_SCRIPT'
      )
        throw Error('Mission bytecode changed. Verify offsets before running this probe.');
      if (local === undefined && r.globals.getInt32(12, true) !== 1)
        throw Error('Expected the live player in global slot 3');
      space.set(space.slice(64474, 64476), next);
      const { thread } = r.start(offset, [], { mission: true, space });
      if (local !== undefined) thread.locals.setInt32(local * 4, handle, true);
      thread.name = 'AUDIT';
      window.__auditThread = thread;
    },
    { site, handle },
  );
  await page.waitForFunction(
    () => !window.__game.missionForProfiling().runtime.active.some((a) => a.thread === window.__auditThread),
  );
  console.log(
    'Isolated mission instruction',
    site,
    await page.evaluate(() => {
      const m = window.__game.missionForProfiling();
      return {
        gaveUp: m.gaveUp.filter((e) => e.thread === 'AUDIT'),
        skipped: Array.from(m.skipped.values()).filter((e) => e.thread === 'AUDIT'),
      };
    }),
  );
}

const missionChecks = [
  { mission: 'MANSIO1', offset: 2437432, next: 2437452, command: 'SET_CHAR_VELOCITY', local: 101 },
  { mission: 'MANSIO1', offset: 2437557, next: 2437577, command: 'SET_CHAR_VELOCITY', local: 102 },
  { mission: 'CAT4', offset: 1310329, next: 1310337, command: 'TASK_DUCK' },
].map((site) => (page) => missionInstruction(page, site));

if (!checkpointsOnly && !updateOnly) await checkLogic();
if (process.argv[2] !== '--logic') {
  const browser = await chromium.launch(
    process.env.PW_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
      : { channel: 'chrome' },
  );
  try {
    if (!checkpointsOnly) await checkUpdate(browser);
    for (const probe of updateOnly ? [] : checkpointsOnly ? [checkpoint, pendingContact, raceCheckpoint] : [...missionChecks, checkpoint, raceCheckpoint, vehicles]) {
      const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.setDefaultTimeout(90000);
      try {
        await probe(page, errors);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
