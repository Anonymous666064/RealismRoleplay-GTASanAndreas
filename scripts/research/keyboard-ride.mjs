// A fresh browser session, natural mission triggers and keyboard or touch input.
// --watch lets all prologue and chase cinematics run without Skip input.
// --subtitles-off checks which prompts survive with spoken lines hidden.
// --touch --compact uses a 667 × 375 viewport and maximum button size.
// --touch stages the trip to the house and uses touch for the chase.
// --touch --full rides from the alley to the house on the original BMX too.
// --touch --ryder continues on foot through the house to the next mission.
// --through-ryder also completes the drive, both purchases and return to Grove Street.
// --to-roof attempts all six tags, the roof and the drive home.
// --through-drive-thru saves to empty Slot 2, continues from the house and follows the other car.
// --through-range saves to Slot 3 and continues through the shooting lesson and drop-off.
// --through-drive-by adds Slot 4, the four groups, respray and return.
// --through-binco also visits the clothes store and purchases the black tank.
// --through-hood attempts the street encounter, interior and return with Ryder.
// --to-house-scene continues through the next call and the first two Cleaning the Hood scenes.
// --retry-opening fails both first-scene downloads, checks the hold and taps Retry.
// --save-reload walks to the disc, saves, reloads the page and chooses that slot before meeting Ryder.
// --street-scripts records the first script and pedestrian owners in the saved observations.
// --incidents records bicycle exits, damage to nearby and distant cars and changes to the wanted level.
// --pass-traffic compares early steering around oncoming and stopped cars with the usual fixed route.
// --crossings adds a brake check for moving cross traffic to --pass-traffic.
// --wait-for-group=52 stops on the first chase bike for 52 game seconds before attempting to catch up.
// --arrive-late brakes on the final straight until the marked rider stops inside the midpoint.
// --regroup brakes for a trailing companion before leaving radar range on the trip home.
// --stage-gap is a separate streaming check. Move only the player to
// the midpoint and observe the companion until the checkpoint advances.
// --stage-hold moves the player away and back after the distance check is armed.
// --stage-overtake places the player ahead of and behind Sweet before checking the hold.
// --stage-distant-hold uses the midpoint while the marked rider is still on the first street.
// --stage-return-hold repeats the separation check on the way home.
// --check-map adds a phone map pause during that hold and measures the rendered companion.
import { driveThru } from './drive-thru-touch.mjs';
import { toPursuit } from './og-loc-touch.mjs';
import { lowrider } from './lowrider-touch.mjs';
import { rescue } from './rescue-touch.mjs';
import { driveBy } from './drive-by-touch.mjs';
import { throughRange } from './range-touch.mjs';
import { toHouse } from './hood-touch.mjs';
import { toRoof } from './tags-touch.mjs';
import { throughRyder } from './ryder-touch.mjs';
import { storyWatch } from './story-watch.mjs';
import { startNewGame } from './start-game.mjs';
import { touchRideInput } from './touch-ride-input.mjs';
import { followToRyder } from './house-handoff.mjs';
import { chromium } from '@playwright/test';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { withSources } from '../port/ts.mjs';
const label = process.argv[3] ?? 'ride';
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Invalid label');
const mobile = process.argv.includes('--touch');
const compact = mobile && process.argv.includes('--compact');
const full = process.argv.includes('--full');
const watch = process.argv.includes('--watch');
const playback = watch ? storyWatch() : undefined;
const reachPursuit = process.argv.includes('--to-pursuit');
const finishLowrider = reachPursuit || process.argv.includes('--through-lowrider');
const finishRescue = finishLowrider || process.argv.includes('--through-rescue');
const finishDriveBy = finishRescue || process.argv.includes('--through-drive-by');
const finishBinco = finishDriveBy || process.argv.includes('--through-binco');
const finishRange = finishBinco || process.argv.includes('--through-range');
const finishDrive = finishRange || process.argv.includes('--through-drive-thru');
const finishHood = finishDrive || process.argv.includes('--through-hood');
const visitHouse = finishHood || process.argv.includes('--to-house-scene');
const reachRoof = visitHouse || process.argv.includes('--to-roof');
const completeRyder = reachRoof || process.argv.includes('--through-ryder');
if (completeRyder && !(watch && mobile && full)) throw Error('Use --through-ryder with --touch --full --watch');
const ryder = completeRyder || process.argv.includes('--ryder');
const retryOpening = process.argv.includes('--retry-opening');
if (retryOpening && !(watch && mobile && full)) throw Error('Use --retry-opening with --touch --full --watch');
const saveReload = process.argv.includes('--save-reload');
if (saveReload && !(watch && mobile && full && ryder)) throw Error('Use --save-reload with --touch --full --watch --ryder');
const follow = process.argv.includes('--follow');
const delayOption = process.argv.find(arg => arg.startsWith('--wait-for-group='));
const waitForGroup = !!delayOption || process.argv.includes('--wait-for-group');
const groupDelay = delayOption ? Number(delayOption.split('=')[1]) : 110;
if (!Number.isFinite(groupDelay) || groupDelay <= 0) throw Error('Expected a positive delay in game seconds');
const arriveLate = process.argv.includes('--arrive-late');
const regroup = process.argv.includes('--regroup');
const crossings = process.argv.includes('--crossings');
const passTraffic = crossings || process.argv.includes('--pass-traffic');
const stageGap = process.argv.includes('--stage-gap');
const returnHold = process.argv.includes('--stage-return-hold');
const distantHold = process.argv.includes('--stage-distant-hold');
const overtake = process.argv.includes('--stage-overtake');
if (overtake && (!mobile || returnHold || distantHold)) throw Error('Use --stage-overtake with --touch on the first straight');
const stageHold = overtake || returnHold || distantHold || process.argv.includes('--stage-hold');
if (waitForGroup && (!full || !watch || !mobile || stageGap || stageHold)) throw Error('Use --wait-for-group with --touch --full --watch and no staging');
const checkMap = process.argv.includes('--check-map');
if (checkMap && !(mobile && stageHold)) throw Error('Use --check-map with --touch --stage-hold');
if (stageHold && stageGap) throw Error('Choose one distance check');
if (ryder && (!mobile || stageHold || stageGap)) throw Error('Use --ryder with a touch chase without distance staging');
const dir = 'artifacts/gameplay-audit/' + (mobile ? 'touch-' : 'keys-') + label;
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/trace.jsonl', '');
if (passTraffic) writeFileSync(dir + '/passes.jsonl', '');
const { rideTutorialToJohnsonHouse, skipPrologueScene, pedTypes } = await withSources(async load => {
  const tutorial = await load('/tests/browser/introTutorial.ts');
  if (!process.argv.includes('--street-scripts')) return tutorial;
  const brains = await load('/src/engine/ScmScriptBrains.ts');
  const pedTypes = [brains.BRAIN_RANDOM_PED, brains.BRAIN_PED_GENERATOR, brains.BRAIN_CODE, brains.BRAIN_ATTRACTOR];
  return { ...tutorial, pedTypes };
});
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: 'chrome' },
);
const page = await browser.newPage(
  mobile
    ? { viewport: compact ? { width: 667, height: 375 } : { width: 844, height: 390 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 800 } },
);
if (pedTypes) await page.addInitScript(values => { window.ridePedTypes = new Set(values); }, pedTypes);
if (process.argv.includes('--subtitles-off')) {
  await page.addInitScript(() => {
    localStorage.setItem('grove-display-v1', JSON.stringify({ subtitles: false }));
  });
}
if (compact) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('grove-touch-v1')) localStorage.setItem('grove-touch-v1', JSON.stringify({ buttonScale: 1.3 }));
  });
}
const phone = mobile ? await touchRideInput(page, dir) : undefined;
const errors = [];
page.on('pageerror', (err) => errors.push(err.message));
const held = new Set();
// A test rider's choice of direction. Only change button presses, never physics or traffic.
function steerClear(s, keys) {
  if (!s.ride || !keys.length || keys.includes('KeyS')) return;
  const { x, y, fx, fy, speed } = s.ride;
  for (const c of s.nearby ?? []) {
    const ahead = (c.x - x) * fx + (c.y - y) * fy;
    const left = (c.y - y) * fx - (c.x - x) * fy;
    const alignment = c.fx * fx + c.fy * fy;
    // A stationary mission car can block the lane too. Give the moving
    // escort its usual space to take up position alongside the rider.
    const moving = Math.hypot(c.vx, c.vy) > 1;
    if (crossings && moving && !c.order && ahead > 1 && Math.abs(alignment) < 0.65 && speed > 2) {
      // A crossing car can stop in our lane. Brake early, then reconsider
      // on the next sample so a held reverse pedal cannot back into traffic.
      const approach = speed - c.vx * fx - c.vy * fy;
      const eta = ahead / Math.max(1, approach);
      const lateralSpeed = c.vy * fx - c.vx * fy;
      const cross = left + lateralSpeed * eta;
      if (eta < 1.25 && Math.abs(cross) < c.length + 1 && left * lateralSpeed <= 0) {
        keys.splice(0, keys.length, ...keys.filter(k => k.startsWith('Arrow')), 'KeyS');
        appendFileSync(dir + '/passes.jsonl', JSON.stringify({ ms: s.ms, crossing: c.id, ahead, cross, eta, keys }) + '\n');
        return;
      }
    }
    if (ahead < 1 || (moving && (c.order || alignment > -0.65))) continue;
    const eta = ahead / Math.max(1, speed - c.vx * fx - c.vy * fy);
    const cross = left + (c.vy * fx - c.vx * fy) * eta;
    const radius = c.width * Math.abs(alignment) + c.length * Math.abs(c.fy * fx - c.fx * fy);
    if (Math.abs(cross) > radius + 1 || (eta > 1.4 && ahead > 7)) continue;
    const turn = cross > -0.35 ? 'ArrowRight' : 'ArrowLeft';
    keys.splice(0, keys.length, turn, ...keys.filter((key) => !key.startsWith('Arrow')));
    appendFileSync(dir + '/passes.jsonl', JSON.stringify({ms:s.ms, model:c.id, ahead, cross, keys}) + '\n');
    return;
  }
}
async function drive(keys, mounted) {
  if (phone) return phone.drive(keys, mounted);
  for (const k of held)
    if (!keys.includes(k)) {
      await page.keyboard.up(k);
      held.delete(k);
    }
  for (const k of keys)
    if (!held.has(k)) {
      await page.keyboard.down(k);
      held.add(k);
    }
}
const outbound = [
  [962, -1128],
  [966, -1145],
  [986, -1148],
  [1335, -1149],
  [1363, -1146],
  [1365, -1123.75],
  [1365, -1097.625],
  [1365.25, -1078],
  [1368.125, -1060.125],
  [1368.375, -1036.375],
  [1391.75, -1035.625],
  [1432, -1033.75],
  [1515, -1039],
  [1587, -1040],
  [1644.773, -1051.334],
];
const home = [
  [1704, -1060],
  [1748, -1080],
  [1778, -1086],
  [1778, -1163],
  [1785, -1185],
  [1785, -1268],
  [1845, -1268],
  [1845, -1345],
  // The crew stays on the paved strips around the two bowls.
  [1892, -1346],
  [1901, -1364],
  [1919, -1375],
  [1926, -1390],
  [1947, -1399],
  [1968, -1417],
  [1967, -1435],
  // Follow the opening west of the fence at the skate park exit.
  [1959, -1447],
  [1959, -1459],
  [1976, -1502],
  [1989, -1514],
  [2015, -1525],
  [2029, -1542],
  [2042, -1572],
  [2044, -1616],
  [2111, -1618],
  [2183, -1643],
  [2262, -1663],
  [2464, -1663],
  [2493.82, -1669.91],
];
async function checkCompanionMap() {
  await page.screenshot({ path: dir + '/separated.png' });
  await page.locator('.minimap-button').tap();
  const canvas = page.locator('.world-map-panel canvas');
  await canvas.waitFor({ state: 'visible' });
  await page.screenshot({ path: dir + '/companion-map.png' });
  const measurement = await canvas.evaluate((c) => {
    const g = window.__game, player = g.sim.player.position;
    const companion = g.missionForProfiling().radarBlips().find((b) => b.friendly);
    if (!companion) throw Error('Missing friendly blip');
    const { width, height } = c.getBoundingClientRect(), side = Math.min(width, height);
    const dx = companion.x - player.x, dz = companion.z - player.z;
    const scale = side / c.width, pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let count = 0, x = 0, y = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] !== 20 || pixels[i+1] !== 25 || pixels[i+2] !== 200) continue;
      count++;
      x += (i / 4) % c.width + .5;
      y += Math.floor(i / 4 / c.width) + .5;
    }
    if (!count) throw Error('Missing blue pixels for companion');
    return {
      time: g.gameTimeMs(), side, dx, dz, height: companion.dz, viewport: innerHeight, blueArea: count * scale * scale,
      offsetX: (x / count - c.width / 2) * scale, offsetY: (y / count - c.height / 2) * scale,
    };
  });
  await page.waitForTimeout(750);
  const after = await page.evaluate(() => window.__game.gameTimeMs());
  writeFileSync(dir + '/map.json', JSON.stringify({ ...measurement, after }, null, 2));
  if (after !== measurement.time) throw Error('Chase advanced behind the map');
  // Near the edge the map frames both riders instead of clipping one.
  const extent = Math.max(Math.abs(measurement.dx),Math.abs(measurement.dz));
  const span = 6000 * 164 / 1100;
  const unit = extent > .4 * span ? measurement.side / (2 * Math.max(span,extent/.8)) : measurement.side / span;
  // Elevated traces are triangles, with the centroid a third of a half-height
  // towards the base. Only fully blue pixels count, excluding antialiased edges.
  const direction = measurement.height > 2 ? 1 : measurement.height < -4 ? -1 : 0;
  const line = measurement.viewport / 448;
  const radius = Math.max(3, line) + line;
  const centroid = direction * radius / 3;
  const minArea = direction ? 0.8 * 2 * radius ** 2 : 28;
  if (measurement.blueArea < minArea || Math.hypot(
    measurement.offsetX - measurement.dx * unit, measurement.offsetY - measurement.dz * unit - centroid,
  ) > 1) throw Error('Companion marker is too small or misplaced');
  await page.locator('.map-close').tap();
}
function observe(keepDamage = false) {
  const g = window.__game,
    m = g.missionForProfiling(),
    r = m.runtime,
    w = r.world,
    cs = r.game.cutscene;
  const slots = r.active;
  const t = slots.find((s) => s.thread.name === 'INTRO1' && s.thread.thisMustBeTheOnlyMissionRunning)?.thread;
  const local = (i) => t?.locals.getInt32(i * 4, true);
  const bike = local(37),
    b = g.fleet().occupiedBike;
  const station = document.querySelector('.radio-name');
  const mounting = g.bikeMount();
  const cameraBike = b ?? (mounting.phase === 'mount' ? mounting.bike : undefined);
  const state = g.state(), scene = g.cutscene();
  const row = {
    ms: g.gameTimeMs(),
    ip: t && t.ip - t.base,
    sceneSkipped: cs.wasSkipped, cast: scene?.cast.length, loadProblem: scene?.error,
    track: r.game.cutsceneTrack.trackId, audio: state.audio.trackPlaying,
    scene: cs.running && cs.time > 0 ? cs.name : null,
    sceneTime: cs.time,
    control: m.playerControl,
    passes: r.game.stats.get(147),
    stage: r.globals.getInt32(448 * 4, true),
    health: g.sim.player.health,
    damage: keepDamage ? undefined : window.rideDamage?.splice(0),
    player: w.pedPosition(1),
    yaw: state.camera.yaw,
    mountPhase: mounting.phase,
    viewErrorDeg: cameraBike && Math.acos(Math.cos(g.render().viewYaw - cameraBike.heading() + Math.PI)) * 180 / Math.PI,
    station: station && !station.hidden ? station.textContent : undefined,
    wanted: state.wanted.level,
    crimes: g.police()?.law.native.crimes.filter(Boolean),
    help: r.game.help.message,
    subtitle: r.game.showSubtitles,
    brief: r.game.messages.briefs[0]?.key,
    prompt: document.querySelector('.prompt')?.textContent,
    bike,
    vehicle: w.pedVehicle(1),
    mount: !!(g.bikeMount().active || g.bikeApproach()),
    down: g.sim.knockdown,
    faults: state.subsystemFaults,
    abandoned: m.gaveUp,
    skipped: [...m.skipped.values()],
  };
  if (window.ridePedTypes && !keepDamage) {
    row.head = r.headName;
    row.crowdScripts = [];
    const player = g.sim.player.position;
    for (const { thread } of slots) {
      if (!thread.isExternal || !window.ridePedTypes.has(thread.externalType)) continue;
      const handle = thread.locals.getInt32(0, true);
      const body = m.peds.entity(handle);
      const at = body?.actor?.player.position;
      const distance = at ? +Math.hypot(at.x - player.x, at.z - player.z).toFixed(2) : null;
      row.crowdScripts.push([thread.name, handle, body?.id, thread.externalType, distance]);
    }
  }
  // The cutscene releases its own pad lock before the chase setup
  // requests recording 201. Capture the browser hold independently.
  if (row.ip >= 2359 && row.ip < 2540) {
    const { loadingModels, controlsDisabled } = g.sceneForProfiling();
    row.chaseLoad = { loadingModels, controlsDisabled, ready: r.game.vehicleRecordings.hasRecordingFileBeenLoaded(201) };
  }
  // INTRO1 local 52 is the passenger in the pursuing car. A new pose
  // should keep the character visible and preserve the same skeleton.
  const passenger = local(52) > 0 && m.peds.entity(local(52));
  if (passenger?.car?.car && !passenger.gone) {
    const key = `script:${passenger.car.car.body.handle}:${passenger.seat}`;
    const view = g.occupants().views.get(key)?.view;
    row.passenger = {
      id: view?.root.id,
      clip: view?.vehicleClip,
      task: passenger.driveBy?.seconds,
      pose: passenger.driveBy?.poseSeconds,
      events: passenger.driveBy?.shots,
    };
  }
  if (bike > 0 && m.vehicles.entity(bike)) row.target = w.vehiclePosition(bike);
  if (b) {
    const p = b.body.translation(),
      v = b.body.linvel(),
      q = b.body.rotation();
    row.ride = {
      x: p.x,
      y: -p.z,
      fx: -2 * (q.x * q.z + q.w * q.y),
      fy: 1 - 2 * (q.x * q.x + q.y * q.y),
      yawRate: b.body.angvel().y,
      lean: b.lean,
      steer: b.steer,
      rawSteer: b.rawSteer,
      pitch: Math.asin(Math.max(-1, Math.min(1, 2 * (q.w * q.x - q.y * q.z)))),
      vertical: v.y,
      tyres: b.wheelContacts(),
      speed: Math.hypot(v.x, v.z),
      script: b.scriptDriven,
      boost: b.playerBoost,
      gas: b.gasPedal,
      pressures: b.pedalPressures,
      brake: b.brake,
    };
    row.contacts = [];
    for (let i = 0; i < b.body.numColliders(); i++)
      g.sim.world.contactPairsWith(b.body.collider(i), (other) => {
        if (!other.isSensor())
          row.contacts.push(
            g.terrainForProfiling()?.sources?.get(other.handle)?.modelName ??
              g.fleet().carByBody(other.parent()?.handle)?.modelId ??
              g.fleet().vehicleByBody(other.parent()?.handle)?.modelId ??
              'body',
          );
      });
  }
  if (row.contacts) row.contacts = [...new Set(row.contacts)];
  if (row.control) {
    row.nearby = [];
    const traffic = g.traffic();
    for (const c of g.fleet().cars) {
      if (c.disposed || !c.car.body.isEnabled()) continue;
      const body = c.car.body,
        p = body.translation(),
        v = body.linvel(),
        q = body.rotation();
      const distance = Math.hypot(row.player.x - p.x, row.player.y + p.z);
      if (distance > 16) continue;
      const ai = g.scriptCars().missions.get(c);
      const driver = traffic?.drivers.find((d) => d.car === c);
      row.nearby.push({
        id: c.modelId,
        body: body.handle,
        width: c.nativeBody.boundsMax.x,
        length: Math.max(c.nativeBody.boundsMax.y, -c.nativeBody.boundsMin.y),
        health: c.health,
        wrecked: c.wrecked,
        traffic: driver && {
          seed: c.randomSeed,
          avoids: driver.avoidCars,
          stopped: driver.stopped,
          elapsed: Math.floor(traffic.elapsed * 1000),
          sinceProgress: Math.floor(traffic.elapsed * 1000) - driver.timeToStartMission,
          lastRecovery: driver.lastRecovery,
          temporary: driver.temp,
          collisionAge: c.collisionAge,
          obstruction: c.obstructingEntity?.modelId,
        },
        x: p.x,
        y: -p.z,
        vx: v.x,
        vy: -v.z,
        distance,
        fx: -2 * (q.x * q.z + q.w * q.y),
        fy: 1 - 2 * (q.x * q.x + q.y * q.y),
        contact: !!b && c.hasBodyContact(b),
        order: ai?.kind,
        side: ai?.escort,
        cruise: ai?.cruise,
        temp: ai?.temp?.action,
        leader: ai?.target === b,
        block: ai?.bicycleEscort?.blockedRider,
        gas: c.gasPedal,
        brake: c.brakePedal,
        steer: c.steerAngle,
      });
    }
  }
  if (t && row.control) row.friendly = m.radarBlips().filter(b => b.friendly);
  row.friends = [65, 66, 67].map(local).map((h) => (h > 1 && w.pedExists(h) ? w.pedPosition(h) : null));
  if (t && row.control) row.convoy = row.friends.map((point, index) => {
    if (!point) return null;
    const handle = local(65 + index), vehicle = w.pedVehicle(handle);
    const bike = vehicle > 0 && m.vehicles.entity(vehicle);
    if (bike?.body) {
      const order = g.scriptCars().missions.get(bike);
      const contacts = new Set();
      if (bike.body.isEnabled())
        for (let i = 0; i < bike.body.numColliders(); i++)
          g.sim.world.contactPairsWith(bike.body.collider(i), (other) => {
            if (!other.isSensor()) contacts.add(g.terrainForProfiling()?.sources?.get(other.handle)?.modelName ??
              g.fleet().carByBody(other.parent()?.handle)?.modelId ??
              g.fleet().vehicleByBody(other.parent()?.handle)?.modelId ?? 'body');
          });
      return {
        handle, vehicle, inRange: local(58 + index), enabled: bike.body.isEnabled(), frozen: bike.frozen,
        contacts: [...contacts], sleeping: bike.body.isSleeping(), rotation: bike.body.rotation(),
        bodyType: bike.body.bodyType(), autopilot: bike.autopilot?.native, jammed: order?.jammed,
        waiting: order?.waitingForApproach, speedLimit: order?.cruise, brake: bike.brakePedal,
        route: order?.route?.length, stopped: bike.stoppedForLight, task: w.scriptTaskStatus(handle, 0x05d1),
        speed: bike.body.linvel(), position: bike.body.translation(), ghost: bike.scriptGhostRoad,
        loaded: bike.groundCheck?.loaded, order: order?.kind, link: !!order?.link, goal: order?.goal,
        gas: bike.gasPedal, temp: order?.temp?.action, wheels: bike.wheelContacts?.(),
      };
    }
    return {handle, vehicle};
  });
  row.rider = row.convoy?.[2]?.position ? row.convoy[2] : undefined;
  return row;
}
let route = outbound,
  lastRide,
  leg = 0,
  stalledAt,
  reverseUntil = 0,
  bowlLaunchUntil = 0,
  straightenUntil = 0,
  reverseTurn,
  pressed = -Infinity,
  tap = -Infinity,
  logged = -Infinity,
  previous = '';
try {
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] ?? 5331) + (mobile ? '/?touch=1' : '/'));
  let attempts = 0;
  if (retryOpening)
    await page.route('**/play/cuts/prolog1.csb', route =>
      ++attempts <= 2 ? route.fulfill({ status: 503, body: '' }) : route.continue(),
    );
  await startNewGame(page, mobile);
  if (retryOpening) {
    const dialog = page.getByRole('dialog', { name: 'Story paused' });
    await dialog.waitFor({ timeout: 90000 });
    await page.screenshot({ path: dir + '/recovery.jpg' });
    const clock = () => page.evaluate(() => window.__game.gameTimeMs());
    const held = await clock();
    await page.waitForTimeout(1500);
    if (held !== (await clock()) || attempts !== 2) throw Error('Failed to hold the opening scene');
    await dialog.getByRole('button', { name: 'Retry' }).tap();
    await dialog.waitFor({ state: 'hidden' });
  }
  if (watch) {
    const log = dir + '/prologue.jsonl';
    writeFileSync(log, '');
    const until = Date.now() + 420000;
    let last;
    for (;;) {
      if (Date.now() > until) throw Error('Prologue did not return control');
      const row = await page.evaluate(() => {
        const g = window.__game, m = g?.missionForProfiling();
        if (!m) return;
        const r = m.runtime, scene = r.game.cutscene, cast = g.cutscene(), state = g.state();
        const thread = r.active.find(({thread}) => thread.name === 'INTRO')?.thread;
        return {
          ms: g.gameTimeMs(), ip: thread?.ip, scene: scene.running ? scene.name : null,
          sceneSkipped: scene.wasSkipped, cast: cast?.cast.length, loadProblem: cast?.error,
          track: r.game.cutsceneTrack.trackId, audio: state.audio.trackPlaying,
          sceneTime: scene.time, control: m.playerControl, ready: r.game.displayAreaName &&
            g.sim.money === 350 && !!m.vehicles.entity(r.globals.getInt32(240, true))?.body.isEnabled(),
          stage: r.globals.getInt32(448 * 4, true), passes: r.game.stats.get(147),
          skipped: [...m.skipped.values()], faults: g.state().subsystemFaults, abandoned: m.gaveUp,
        };
      });
      if (row) {
        appendFileSync(log, JSON.stringify(row) + '\n');
        playback.record(row);
        if (row.scene !== last) {
          console.log('Prologue', row.ms, row.scene, row.ip, row.stage, row.passes);
          last = row.scene;
        }
        if (row.control && row.ready && !row.scene) break;
      }
      await page.waitForTimeout(200);
    }
    playback.verify(2);
    if (retryOpening && attempts !== 3) throw Error('Expected exactly one manual retry');
  } else if (phone) {
    await page.waitForFunction(
      () => window.__game?.missionForProfiling()?.runtime.game.cutscene.running,
      undefined,
      { timeout: 90000 },
    );
    await phone.tap('Skip');
  } else await skipPrologueScene(page, 'PROLOG1');
  const info = await page.waitForFunction(
    () => {
      const g = window.__game,
        m = g.missionForProfiling(),
        r = m.runtime,
        bike = r.globals.getInt32(240, true);
      if (
        m.playerControl &&
        r.game.displayAreaName &&
        g.sim.money === 350 &&
        m.vehicles.entity(bike)?.body.isEnabled() &&
        g.sim.player.grounded
      )
        return { bike, at: r.world.vehiclePosition(bike) };
    },
    undefined,
    { timeout: 90000 },
  );
  const { bike, at } = await info.jsonValue();
  console.log('Alley', bike, at);
  if (process.argv.includes('--incidents')) {
    const path = dir + '/incidents.jsonl';
    writeFileSync(path, '');
    await page.exposeFunction('recordRideIncident', event => appendFileSync(path, JSON.stringify(event) + '\n'));
    await page.evaluate(async () => {
      const g = window.__game, { WorldCar } = await import('/src/simulation/WorldCar.ts');
      const stack = () => new Error().stack.split('\n').slice(2, 7).map(line => line.trim().split(' (')[0]);
      // Rider exits may happen between two route samples, including on
      // frames where neither vehicle damage nor player health changes.
      const { WorldBike } = await import('/src/simulation/WorldBike.ts');
      const strongest = WorldBike.prototype.strongestCollision;
      WorldBike.prototype.strongestCollision = function (replacements, before) {
        const hit = strongest.call(this, replacements, before);
        if (this.occupied && hit && hit.intensity > 5) {
          const source = g.terrainForProfiling()?.sources?.get(hit.other.handle);
          const owner = hit.other.parent()?.handle;
          void window.recordRideIncident({
            ms: g.gameTimeMs(), key: 'bikeImpact', model: this.modelId, mass: this.assets.handling.values.mass,
            before, turn: this.stepTurn, speed: this.body.linvel(), position: this.body.translation(),
            rotation: this.body.rotation(), intensity: hit.intensity, normal: hit.normal, point: hit.point,
            object: source?.modelName ?? g.fleet().carByBody(owner)?.modelId ?? g.fleet().vehicleByBody(owner)?.modelId,
            tyre: this.isTyreCollider(hit.collider.handle),
          });
        }
        return hit;
      };
      const leave = WorldBike.prototype.leave;
      WorldBike.prototype.leave = function (...args) {
        if (this.occupied) {
          const contacts = new Set();
          for (const [, other] of this.contactPairs()) {
            const source = g.terrainForProfiling()?.sources?.get(other.handle);
            contacts.add(source?.modelName ?? other.parent()?.handle ?? other.handle);
          }
          void window.recordRideIncident({
            ms: g.gameTimeMs(), key: 'bikeExit', model: this.modelId, body: this.body.handle,
            position: this.body.translation(), speed: this.body.linvel(), rotation: this.body.rotation(),
            contacts: [...contacts], stack: stack(),
          });
        }
        return leave.apply(this, args);
      };
      const wanted = g.police().law.native, update = wanted.updateWantedLevel;
      wanted.updateWantedLevel = function (...args) {
        const before = this.level, result = update.apply(this, args);
        if (this.level !== before) void window.recordRideIncident({
          ms: g.gameTimeMs(), before, level: this.level, chaos: this.chaos,
          crimes: this.crimes.filter(Boolean), stack: stack(),
        });
        return result;
      };
      const register = wanted.registerCrime;
      wanted.registerCrime = function (type, victim, ...args) {
        const result = register.call(this, type, victim, ...args);
        void window.recordRideIncident({ ms: g.gameTimeMs(), key: 'registerCrime', type, victim, stack: stack() });
        return result;
      };
      const inverted = new WeakSet();
      for (const key of ['collisionDamage', 'damage', 'blowUp', 'upsideDownDamage']) {
        const original = WorldCar.prototype[key];
        WorldCar.prototype[key] = function (...args) {
          const before = this.health, wrecked = this.wrecked, burn = this.burnTimer;
          const result = original.apply(this, args);
          if (key === 'upsideDownDamage') {
            if (before === this.health) inverted.delete(this);
            else {
              if (inverted.has(this) && !(before >= 250 && this.health < 250)) return result;
              inverted.add(this);
            }
          }
          if (before !== this.health || wrecked !== this.wrecked) {
            const body = this.car.body, impact = key === 'collisionDamage' ? args[0] : undefined;
            const other = impact?.other.parent();
            void window.recordRideIncident({
              ms: g.gameTimeMs(), key, model: this.modelId, seed: this.randomSeed, body: body.handle,
              position: body.translation(), speed: body.linvel(), rotation: body.rotation(), before, after: this.health, burn,
              wrecked: this.wrecked, intensity: impact?.intensity, other: other?.handle,
              otherModel: other && g.fleet().vehicleByBody(other.handle)?.modelId, stack: stack(),
            });
          }
          return result;
        };
      }
    });
  }
  if (process.argv.includes('--health'))
    await page.evaluate(() => {
      const g = window.__game, sim = g.sim;
      const damage = sim.damagePlayer;
      window.rideDamage = [];
      sim.damagePlayer = function (...args) {
        const before = this.player.health;
        const result = damage.apply(this, args);
        window.rideDamage.push({
          ms: g.gameTimeMs(), before, after: this.player.health,
          head: this.headScriptName?.(), source: args[2]?.attackerHandle,
          caller: new Error().stack.split('\n')[2]?.trim().split(' (')[0],
        });
        return result;
      };
    });
  const approachLog = dir + '/approach.jsonl';
  writeFileSync(approachLog, '');
  const progress = setInterval(async () => {
    const s = await page.evaluate(observe).catch(() => null);
    if (!s) return;
    appendFileSync(approachLog, JSON.stringify(s) + '\n');
    if (s.damage?.length || s.wanted || Math.floor(s.ms / 1000) % 10 === 0)
      console.log('Tutorial', s.ms, Math.round(s.player.x), Math.round(s.player.y), s.contacts, s.health, s.wanted);
  }, 1000);
  try {
    if (phone && !full) await phone.house();
    else {
      let tutorial = phone;
      if (phone && passTraffic) {
        let stopped, backingUntil = 0, turn;
        tutorial = { ...phone, async drive(keys, mounted) {
          if (mounted && keys.length) {
            const row = await page.evaluate(observe, true);
            // The chase already backs out of obstacles. Use the same brake
            // button in the tutorial if the rider pedals in place for 1.5 s.
            if (row.ms >= backingUntil && keys.includes('KeyW') && row.ride?.speed < 0.5 && row.contacts.length) {
              stopped ??= row.ms;
              if (row.ms - stopped > 1500) {
                backingUntil = row.ms + 1200;
                turn = keys.includes('ArrowRight') ? 'ArrowLeft' : 'ArrowRight';
                stopped = undefined;
              }
            } else stopped = undefined;
            if (row.ms < backingUntil) {
              keys.splice(0, keys.length, 'KeyS', turn);
              appendFileSync(dir + '/passes.jsonl', JSON.stringify({ms:row.ms, keys}) + '\n');
            } else steerClear(row, keys);
          }
          return phone.drive(keys, mounted);
        } };
      }
      await rideTutorialToJohnsonHouse(page, bike, at, tutorial);
    }
  } finally {
    clearInterval(progress);
  }
  console.log('House');
  const deadline = Date.now() + (watch ? 1800000 : 480000) + (waitForGroup ? groupDelay * 1000 : 0);
  let brakingAt, stoppedAt, arrivedLate = false;
  let mountedAt, regroupPrompt = false;
  let stagedAt, awayAt, heldAt, heldPosition, returnedAt, waitingAt;
  for (;;) {
    const s = await page.evaluate(observe);
    playback?.record(s);
    const companion = returnHold ? s.convoy?.[1] : s.rider;
    if (stageHold && s.ip === (returnHold ? 11567 : 7319) && s.ride && companion?.inRange &&
        !awayAt && companion.position.x > (returnHold ? 1690 : 1050)) {
      await drive([]);
      if (overtake) {
        // Use the real warning, marker and bike heading. Only move the
        // player, leaving the riding orders and message queue untouched.
        for (const [offset, text] of [[82, 'Sweet is behind you. Stay close.'], [-82, 'Sweet is ahead. Catch up.']]) {
          const { rider } = await page.evaluate(observe, true);
          await page.evaluate(x => {
            const w = window.__game.missionForProfiling().runtime.world;
            w.setVehicleCoordinates(w.pedVehicle(1), x, -1148, 23.5);
          }, rider.position.x + offset);
          await page.waitForFunction(text => document.querySelector('.prompt')?.textContent === text, text, { timeout: 3000 });
          const check = await page.evaluate(observe);
          if (check.brief !== 'INTRO2G' || check.rider.frozen || check.prompt !== text)
            throw Error('Overtake cue did not match the live brief');
          appendFileSync(dir + '/trace.jsonl', JSON.stringify(check) + '\n');
          console.log('Overtake', check.ms, check.prompt);
          await page.screenshot({ path: dir + '/overtake-' + offset + '.jpg' });
        }
      }
      awayAt = s.ms;
      await page.evaluate(({homeward,far}) => {
        const w = window.__game.missionForProfiling().runtime.world;
        if (homeward) w.setVehicleCoordinates(w.pedVehicle(1), 1844, -1340, 13.3);
        else if (far) w.setVehicleCoordinates(w.pedVehicle(1), 1644.773, -1051.334, 22.898);
        else w.setVehicleCoordinates(w.pedVehicle(1), 1310, -1148, 23.5);
      }, {homeward:returnHold,far:distantHold});
      if (overtake) continue; // Both staged samples are newer than s.
    }
    if (awayAt) {
      appendFileSync(dir + '/trace.jsonl', JSON.stringify(s) + '\n');
      if (!companion || s.ms - awayAt > 27000 || Date.now() > deadline) throw Error('Distance check unfinished');
      const b = companion;
      if (b.frozen && !heldAt) {
        heldAt = s.ms;
        heldPosition = b.position;
        await page.screenshot({ path: dir + '/held.jpg' });
        console.log('Held', heldAt, heldPosition);
        if (checkMap) await checkCompanionMap();
      }
      if (heldAt && (!returnedAt || b.frozen)) {
        if (!b.frozen || b.inRange || b.jammed || ['x', 'y', 'z'].some((axis) => b.position[axis] !== heldPosition[axis]))
          throw Error('Held bike moved or entered jam recovery');
        if (!returnedAt && s.ms - heldAt >= 10000) {
          returnedAt = s.ms;
          const name = returnHold ? 'Ryder' : 'Sweet';
          const metres = Math.round(Math.hypot(b.position.x - s.player.x, b.position.z + s.player.y) / 5) * 5;
          if (s.prompt !== `Meet ${name} at the blue marker (${metres}\u00a0m).`) throw Error('Wrong regroup instruction: ' + s.prompt);
          await page.screenshot({ path: dir + '/regroup.jpg' });
          await page.evaluate(({x, z, homeward}) => {
            const w = window.__game.missionForProfiling().runtime.world;
            if (homeward) w.setVehicleCoordinates(w.pedVehicle(1), 1750, -1080, 23.6);
            else w.setVehicleCoordinates(w.pedVehicle(1), x + 60, -z, 23.5);
          }, {...heldPosition, homeward: returnHold});
        }
      }
      if (returnedAt && b.inRange && !b.frozen && b.position.x > heldPosition.x + 10) {
        if (s.prompt.startsWith('Meet ')) throw Error('Stale regroup instruction');
        console.log('Resumed', s.ms, b.position);
        break;
      }
      await page.waitForTimeout(90);
      continue;
    }
    if (stageGap && s.ip === 7319 && s.ride && s.rider && !stagedAt) {
      stagedAt = s.ms;
      leg = route.length - 1;
      await page.evaluate(() => {
        const w = window.__game.missionForProfiling().runtime.world;
        w.setVehicleCoordinates(w.pedVehicle(1), 1644.773, -1051.334, 22.898);
      });
      await drive([]);
      continue;
    }
    if (stagedAt && s.ms - stagedAt > 90000) throw Error('Companion did not reach the midpoint in 90 seconds');
    if (stagedAt && s.ip === 9256) {
      appendFileSync(dir + '/trace.jsonl', JSON.stringify({ ...s, leg, keys: [...held] }) + '\n');
      console.log('Staged checkpoint', s.ms, s.ip, s.friends[2]);
      break;
    }
    if (s.control && s.ip === 11567 && route !== home) {
      route = home;
      leg = 0;
    }
    const phase = [s.scene, s.control, route === home, leg, !!s.ride].join('/');
    appendFileSync(dir + '/trace.jsonl', JSON.stringify({ ...s, leg, keys: [...held] }) + '\n');
    if (phase !== previous || s.ms - logged >= 3000) {
      console.log(
        Math.round(s.ms),
        s.ip,
        phase,
        Math.round(s.player.x),
        Math.round(s.player.y),
        s.health,
        Math.round(s.ride?.speed ?? 0),
        s.contacts?.join(','),
        s.help,
      );
      previous = phase;
      logged = s.ms;
    }
    if (s.control && s.passes === 1 && s.stage === 1 && s.ip == null) {
      playback?.verify(4);
      console.log('PASS');
      if (ryder) await followToRyder(page, phone, dir, { saveReload });
      if (completeRyder) await throughRyder(page, phone, dir);
      if (reachRoof) await toRoof(page, phone, dir);
      if (visitHouse) await toHouse(page, phone, dir, finishHood);
      if (finishDrive) await driveThru(page, phone, dir);
      if (finishRange) await throughRange(page, phone, dir, finishBinco);
      if (finishDriveBy) await driveBy(page, phone, dir);
      if (finishRescue) await rescue(page, phone, dir);
      if (finishLowrider) await lowrider(page, phone, dir);
      if (reachPursuit) await toPursuit(page, phone, dir);
      break;
    }
    if (s.health <= 0 && full && watch) {
      // The loss still fails this pass. Keep the game running long enough to see the
      // actual cleanup and hospital tutorial, even when the mission thread exits first.
      await drive([]);
      await page.screenshot({path:dir+'/loss.jpg'});
      const limit = Date.now() + 120000;
      let lastHelp;
      while (Date.now()<limit) {
        const recovery=await page.evaluate(observe);
        appendFileSync(dir+'/trace.jsonl', JSON.stringify({...recovery, recovery:true})+'\n');
        if (lastHelp!==recovery.help) {
          lastHelp=recovery.help;
          await page.screenshot({path:dir+'/loss-'+recovery.ms+'.jpg'});
        }
        if (recovery.passes!==s.passes || recovery.stage!==s.stage) throw Error('Award on failure');
        if (recovery.health>0 && recovery.control && recovery.ip==null && !recovery.scene &&
            await page.evaluate(()=>{const g=window.__game;return !g.state().fadeAlpha && g.sim.player.grounded && !g.missionForProfiling().runtime.playerOnAMission();})) {
          console.log('Recovered after loss',recovery.ms,recovery.player,recovery.health);
          break;
        }
        await page.waitForTimeout(180);
      }
    }
    if (s.health <= 0 || s.ip == null || Date.now() > deadline) throw Error('Mission unfinished');
    if (waitForGroup && mountedAt===undefined && s.control && s.ip===7319 && s.ride) mountedAt=s.ms;
    if (mountedAt!==undefined && s.ms-mountedAt<groupDelay*1000) {
      await drive(s.ride?.speed>.3?['Space']:[],!!s.ride);
      if (!regroupPrompt && s.prompt.startsWith('Meet ')) {
        regroupPrompt=true;
        await page.screenshot({path:dir+'/wait-for-group.jpg'});
      }
      await page.waitForTimeout(120);
      continue;
    }
    const keys = [];
    let returning = false;
    const riding = s.control && !s.scene && s.ride && (s.ip === 7319 || s.ip === 11567);
    if (!riding) {
      stalledAt = undefined;
      reverseUntil = bowlLaunchUntil = straightenUntil = 0;
    }
    if (s.scene || !s.control || s.ip < 7000 || (s.ip >= 13684 && s.ip !== 22211)) {
      await drive([]);
      if (!watch && s.scene && s.ms - pressed > 1000) {
        pressed = s.ms;
        if (phone) await phone.tap('Skip');
        else await page.keyboard.press('Space', { delay: 150 });
      }
    } else if (!s.ride) {
      if (s.target && !s.mount && !s.down) {
        const dx = s.target.x - s.player.x,
          dz = s.player.y - s.target.y;
        if (Math.hypot(dx, dz) > 1.8) {
          const angle = Math.atan2(
            dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw),
            -dx * Math.sin(s.yaw) - dz * Math.cos(s.yaw),
          );
          keys.push(
            ...[
              ['KeyW'],
              ['KeyW', 'KeyD'],
              ['KeyD'],
              ['KeyS', 'KeyD'],
              ['KeyS'],
              ['KeyS', 'KeyA'],
              ['KeyA'],
              ['KeyW', 'KeyA'],
            ][(Math.round(angle / (Math.PI / 4)) + 8) % 8],
          );
        } else if (s.ms - pressed > 1300) {
          await drive([]);
          pressed = s.ms;
          if (phone) await phone.tap('Enter');
          else await page.keyboard.press('KeyF', { delay: 145 });
        }
      }
    } else {
      const { x, y, fx, fy, yawRate, speed } = s.ride;
      while (leg < route.length - 1) {
        // The fence exit is much narrower than the ordinary route tolerance.
        // A bike that has already cleared it should continue down the street.
        if (route === home && leg === 15) {
          if (y > -1451 && Math.hypot(x - 1959, y + 1447) > 1.85) break;
        } else if (
          Math.hypot(route[leg][0] - x, route[leg][1] - y) >=
          (route === outbound && [1, 4, 9].includes(leg)
            ? 3.2
            : route === home && (leg === 13 || leg === 14)
              ? 2.8
              : route === home && leg >= 8 && leg < 15
                ? 4
                : 7)
        )
          break;
        leg++;
      }
      const [tx, ty] = route[leg];
      // Both long eastbound straights need a local steering target. If
      // pushed off the road, face back into the lane before trying to pass
      // traffic again. Aiming at the distant end led straight into a fence.
      const straight = leg > 0 && tx - route[leg - 1][0] > 100 && Math.abs(ty - route[leg - 1][1]) < 2;
      const dy = ty - y;
      returning = straight && Math.abs(dy) > 6;
      const dx = straight ? Math.min(returning ? 3 : 28, tx - x) : tx - x;
      const distance = Math.hypot(tx - x, dy);
      const angle = Math.atan2(fx * dy - fy * dx, fx * dx + fy * dy),
        steer = angle - yawRate * 0.1;
      const next = route[leg + 1],
        turn = next
          ? Math.abs(
              Math.atan2(dx * (next[1] - ty) - dy * (next[0] - tx), dx * (next[0] - tx) + dy * (next[1] - ty)),
            )
          : Math.PI;
      let pace =
        Math.abs(angle) > 0.45 || (distance < 16 && turn > 0.65)
          ? 7
          : (route === outbound && leg < 3) || (route === home && leg >= 8 && leg <= 15)
            ? 14
            : route === outbound && leg === 3
              ? 17
              : 20;
      // Optional comparison with a rider who matches a slower companion's
      // pace instead of trying to pass through their rear wheel.
      if (follow && lastRide && s.ms > lastRide.ms && s.ms - lastRide.ms < 500) {
        s.friends.forEach((p, i) => {
          const prev = lastRide.friends[i];
          if (!p || !prev || Math.abs(p.z - s.player.z) > 2) return;
          const ahead = (p.x - x) * fx + (p.y - y) * fy;
          const offset = (p.y - y) * fx - (p.x - x) * fy;
          if (ahead < 0 || ahead > 16 || Math.abs(offset) > 2) return;
          const lead = ((p.x - prev.x) * fx + (p.y - prev.y) * fy) * 1000 / (s.ms - lastRide.ms);
          if (lead > 2) pace = Math.min(pace, Math.max(3, lead + (ahead - 7) * 0.6));
        });
      }
      lastRide = s;
      // Build up speed rolling back into the bowl, then pedal straight
      // up the opposite slope rather than braking on the approach.
      const inBowl = route === home && leg >= 10 && leg <= 15 && s.player.z < 12.7;
      // Resume steering as soon as the waypoint is alongside the bike.
      if (s.ms < straightenUntil && Math.abs(angle) >= 1.2) straightenUntil = s.ms;
      const launching = (inBowl && s.ms >= reverseUntil && s.ms < bowlLaunchUntil) || s.ms < straightenUntil;
      if (next || distance > (route === home ? 2.7 : 5)) {
        if (!launching && steer > 0.1) keys.push('ArrowLeft');
        else if (!launching && steer < -0.1) keys.push('ArrowRight');
        if (inBowl || speed < pace) keys.push('KeyW');
        else if (speed > pace + 2) keys.push('Space');
      } else if (speed > 1) keys.push('Space');
      if (keys.includes('KeyW') && s.ms - tap > 180) {
        keys.push('ShiftLeft');
        tap = s.ms;
      }
      // Any solid contact can block the rider, including poles and fences.
      // Give a stopped escort time to yield. No special obstacle model names.
      const waitingForCar = s.nearby?.some((car) => car.contact);
      if (riding && s.ms >= straightenUntil && s.ms >= reverseUntil && keys.includes('KeyW') && speed < 0.8 && s.contacts.length) {
        stalledAt ??= s.ms;
        if (s.ms - stalledAt > (waitingForCar ? 1800 : 900)) {
          // Pinned alongside a wall, reversing and turning back into it
          // can repeat forever. Try a straight pedal before backing up.
          if (!inBowl && !waitingForCar && Math.abs(angle) < 0.75 && Math.abs(steer) > 0.1 &&
              speed > 0.15 && s.ms - straightenUntil > 4000) {
            straightenUntil = s.ms + 3200;
          } else {
            // The curved bank reaches floor height before the bike has
            // room to accelerate. Back up fully and pedal straight at the lip.
            reverseUntil = s.ms + (inBowl ? 3700 : Math.min(2100, 1000 + Math.abs(angle) * 680));
            bowlLaunchUntil = inBowl ? reverseUntil + 3200 : 0;
            reverseTurn = angle < 0 ? 'ArrowLeft' : 'ArrowRight';
          }
          stalledAt = undefined;
        }
      } else stalledAt = undefined;
      if (s.ms < reverseUntil) keys.splice(0, keys.length, 'KeyS', ...(bowlLaunchUntil ? [] : [reverseTurn]));
    }
    if (passTraffic && riding && !returning) steerClear(s, keys);
    // Test the player arriving second. Keep the rider in streaming range,
    // but stay outside the gate until the bike has settled.
    // The script can briefly yield in its failure check (22211) here.
    if (arriveLate && route === outbound && !arrivedLate && s.control && s.ride && !s.scene &&
        (s.ip === 7319 || s.ip === 22211) && (brakingAt !== undefined || s.ride.x >= 1592)) {
      brakingAt ??= s.ms;
      const [x,y] = outbound.at(-1);
      const {position, speed} = s.rider ?? {};
      if (position && Math.abs(position.x-x)<10 && Math.abs(position.z+y)<12 && Math.hypot(speed.x,speed.z)<.5)
        stoppedAt ??= s.ms;
      else stoppedAt = undefined;
      if (s.ms-brakingAt > 30000) throw Error('Rider did not settle at the checkpoint');
      if (stoppedAt !== undefined && s.ms-stoppedAt >= 1500) {
        console.log('Rider stopped inside checkpoint',s.ms,position,'player',s.ride.x,s.ride.y);
        arrivedLate = true;
      } else {
        keys.splice(0,keys.length,...(s.ride.speed > .5 ? ['Space'] : []));
        stalledAt = undefined;
        reverseUntil = 0;
      }
    }
    // React to the friendly marker, leaving room to slow down before
    // the script freezes the companion. Never move either bike directly.
    if (regroup && riding && route === home) {
      const {x,y,speed} = s.ride;
      const [endX,endY] = home.at(-1);
      const behind = s.friendly.find(b => Math.hypot(b.x-endX,b.z+endY) > Math.hypot(x-endX,y-endY));
      const gap = behind ? Math.hypot(behind.x-x,behind.z+y) : 0;
      if (gap > (waitingAt === undefined ? 90 : 48)) {
        if (waitingAt === undefined) console.log('Waiting for companion',s.ms,leg,Math.round(gap));
        waitingAt ??= s.ms;
        keys.splice(0,keys.length,...(speed > 0.5 ? ['Space'] : []));
        stalledAt = undefined;
        reverseUntil = bowlLaunchUntil = straightenUntil = 0;
      } else if (waitingAt !== undefined) {
        console.log('Resumed after',s.ms-waitingAt,leg,Math.round(gap));
        waitingAt = undefined;
      }
    }
    const applied = await drive(keys, !!s.ride);
    if (phone) {
      held.clear();
      if (applied !== false) for (const key of keys) if (key !== 'ShiftLeft') held.add(key);
      await phone.capture(s, leg, route === home);
    }
    await page.waitForTimeout(90);
  }
  if (waitForGroup && !regroupPrompt) throw Error('Missing regroup prompt during delayed start');
  if (arriveLate && !arrivedLate) throw Error('Did not exercise delayed arrival');
  if (stageHold && !returnedAt) throw Error('Distance check never exercised a hold');
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await page.screenshot({ path: dir + '/end.jpg' }).catch(() => {});
  await browser.close();
}
