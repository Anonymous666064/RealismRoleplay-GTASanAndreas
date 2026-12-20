import { test, expect } from '@playwright/test';

// Replay INTRO1 contact geometries on a flat road with the actual vehicles,
// controller, brake forces and Rapier contacts. No camera or mission scripts.
for (const [scenario, title] of [
  ['pinned', 'a rider can back away from a pinned escort and steer past its rear bumper'],
  ['wide', 'holding the countersteer longer clears the pinned escort on the outside'],
  ['crossing', 'a joining escort yields at the BMX crossing'],
  ['overlap', 'a rider can pedal out of an initial overlap with a stopped escort'],
  ['sideLeft', 'an escort releases a rider turning into its left station'],
  ['sideRight', 'an escort releases a rider turning into its right station'],
  ['passLeft', 'the left escort yields to a bicycle passing close to its side'],
  ['passRight', 'the right escort yields to a bicycle passing close to its side'],
  ['stopped', 'a stopped escort gives a pedalling BMX room to move'],
  ['turn', 'a parallel escort leaves the braking rider room to turn left'],
  ['mirror', 'a parallel escort leaves the braking rider room to turn right'],
  ['drift', 'an escort drifting in from the left stays clear of a moving BMX'],
  ['driftRight', 'an escort drifting in from the right stays clear of a moving BMX'],
] as const)
  test(title, async ({ page }) => {
    await page.goto('/models.html');
    const result = await page.evaluate(async (scenario) => {
      const pinned = scenario === 'pinned' || scenario === 'wide',
        crossing = scenario === 'crossing',
        turn = scenario === 'turn' || scenario === 'mirror',
        drift = scenario === 'drift' || scenario === 'driftRight',
        passing = scenario === 'passLeft' || scenario === 'passRight',
        wedged = scenario === 'sideLeft' || scenario === 'sideRight',
        side = scenario === 'sideRight' || scenario === 'mirror' || scenario === 'driftRight' || scenario === 'passRight' ? -1 : 1;
      const [
        { openStaticWorld },
        { openStaticWorldVehicles },
        { loadFixedWorldBike },
        { loadFixedWorldCar },
        { loadWorldRoadMaterials },
        { WorldBike },
        { WorldCar },
        { Simulation },
        { ScriptCarMissions },
        { THREE, RAPIER },
      ] = await Promise.all(
        [
          '/src/assets/staticWorldArchive.ts',
          '/src/assets/staticWorldVehicles.ts',
          '/src/assets/fixedWorldBike.ts',
          '/src/assets/fixedWorldCar.ts',
          '/src/assets/worldRoadMaterials.ts',
          '/src/simulation/WorldBike.ts',
          '/src/simulation/WorldCar.ts',
          '/src/simulation/Simulation.ts',
          '/src/simulation/ScriptCarMissions.ts',
          '/tests/fixtures/native-render-dependencies.ts',
        ].map((p) => import(/* @vite-ignore */ p)),
      );
      await RAPIER.init();
      const base = new URL('/play/world/', location.href).href;
      const catalog = await openStaticWorldVehicles(await openStaticWorld(base));
      const sim = new Simulation(),
        scene = new THREE.Scene();
      sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
      // At 180.516 s in the remount recording, place the bike and
      // car once. Both run on their actual physics from here on.
      if (pinned) sim.world.createCollider(RAPIER.ColliderDesc.cuboid(30, 3, .5).setTranslation(0, 2, 6.67));
      sim.respawn = { x: 1.5, y: 0.55, z: 2 };
      sim.resetPlayer();
      sim.world.step();
      sim.player.grounded = true;
      const bike = new WorldBike(
        sim,
        scene,
        await loadFixedWorldBike(catalog, { modelId: 481, primaryColor: -1, secondaryColor: -1 }),
        { x: 0, y: 1.5, z: 0 },
        pinned ? -1.213 : wedged ? -.05 * side : passing ? .13 * side : 0,
      );
      const car = new WorldCar(
        sim,
        scene,
        await loadFixedWorldCar(catalog, { modelId: 412, primaryColor: 53, secondaryColor: 0 }),
        pinned ? { x: 1.54, y: 1.3, z: 3.31 } : wedged
          ? { x: -1.57 * side, y: 1.3, z: .4 }
          : passing
          ? { x: -1.76 * side, y: 1.3, z: .66 }
          : crossing
          ? { x: -11, y: 1.3, z: -15.5 }
          : drift
            ? { x: -2.2 * side, y: 1.3, z: 0.2 }
          : turn
            ? { x: -3.96 * side, y: 1.3, z: 1.01 }
            : { x: 0, y: 1.3, z: scenario === 'stopped' ? -4.25 : -3.7 },
        await loadWorldRoadMaterials(base),
        pinned ? 3.018 : crossing ? -Math.PI / 2 : drift ? -0.17 * side : turn ? 0.02 * side : 0,
      );
      const ai = new ScriptCarMissions(() => undefined);
      ai.player = () => ({ position: bike.body.translation(), vehicle: bike, velocity: bike.body.linvel() });
      const dt = 1 / 60;
      function step(gas: number, steer = 0, brake = false) {
        ai.step(dt);
        car.beforeStep(dt, { x: 0, y: 0 }, false);
        bike.beforeStep(dt, { throttle: gas, steer, brake });
        sim.world.step();
        car.afterStep(dt);
        bike.afterStep();
        bike.update(1);
      }
      try {
        for (let i = 0; i < 60; i++) step(0);
        if (!bike.interact()) throw Error('BMX unavailable');
        for (let i = 0; i < 60; i++) step(0);
        // At 201.416 s in the touch run the rider is 0.4 m ahead of
        // center, steering towards the car with both wheels down.
        if (wedged) bike.body.setLinvel({ x: 0, y: 0, z: -.4 }, true);
        // 80.400 s in the compact touch ride. The bike is passing a
        // stopped escort and turning into its side at the first junction.
        if (passing) bike.body.setLinvel({ x: -.56 * side, y: 0, z: -4.26 }, true);
        if (pinned) bike.body.setLinvel({ x: 0.38, y: 0, z: -0.14 }, true);
        if (crossing) {
          bike.body.setLinvel({ x: 0, y: 0, z: -19.9 }, true);
          car.car.body.setLinvel({ x: 12.7, y: 0, z: -4.3 }, true);
        }
        // Recorded relative positions and speeds at 70.249 s in touch-sprint2,
        // rotated into the test road. Approximate the brake and turn with pad inputs.
        if (turn) {
          bike.body.setLinvel({ x: 0, y: 0, z: -15.2 }, true);
          car.car.body.setLinvel({ x: 1.01 * side, y: 0, z: -16.84 }, true);
        }
        // touch-landing at 64.466 s, in the bike's frame. Both are
        // travelling forward at 16 m/s, with no player brake input.
        if (drift) {
          bike.body.setLinvel({ x: 0, y: 0, z: -16.1 }, true);
          car.car.body.setLinvel({ x: 2.8 * side, y: 0, z: -16 }, true);
        }
        // In the overlap replay the falling car can rotate the bike
        // before the rider mounts. Measure departure along the rider's
        // heading and keep the separate street-aligned trial below.
        const start = bike.body.translation(), heading = bike.heading();
        const touchingAtStart = car.hasBodyContact(bike);
        ai.carMission(car, { mission: side === 1 ? 29 : 30, target: bike, cruise: 30, style: 3 });
        let gasAgainstWall = 0,
          poweredContacts = 0,
          wallContacts = 0,
          contactFrames = 0,
          recontacts = 0,
          maxStop = 0,
          stop = 0,
          braking = false,
          released = false;
        for (let i = 0; i < (crossing ? 90 : turn ? 140 : pinned ? 390 : 300); i++) {
          const blocked=car.frontBlocked;
          const touching = passing && car.hasBodyContact(bike);
          if (wedged) step(1, i < 120 ? -.9 * side : 0);
          else if (passing) step(1, i < 60 ? -side : 0);
          else if (turn) step(i >= 70 ? 1 : 0, i >= 72 && i < 112 ? -side : 0, i < 31);
          else if (pinned) {
            if (i < 145) step(1, 1);
            else if (i < 215) step(-1, i >= 180 ? 1 : 0);
            // The geared BMX turns sooner under power. Test the short
            // turn across the rear bumper and the original wider exit.
            else step(1, i < (scenario === 'wide' ? 258 : 240) ? -1 : 0);
          } else step(1);
          const contact = car.hasBodyContact(bike);
          if (touching && car.autopilot?.native?.gas > 0) poweredContacts++;
          if (contact) contactFrames++;
          if (pinned && i >= 215 && contact) recontacts++;
          if (contact && blocked) {
            wallContacts++;
            if (car.autopilot?.native?.gas !== 0) gasAgainstWall++;
          }
          if (contact && Math.abs(bike.speed()) < 1) maxStop = Math.max(maxStop, ++stop);
          else stop = 0;
          if (i === (turn ? 2 : 0)) braking = car.autopilot?.native?.brake === 1;
          if (contactFrames && car.autopilot?.native?.gas > 0) released = true;
        }
        return {
          heading, touchingAtStart, gasAgainstWall, wallContacts, recontacts, poweredContacts,
          ahead: (bike.body.translation().x - start.x) * Math.sin(heading) +
                 (bike.body.translation().z - start.z) * Math.cos(heading),
          across: -side * bike.body.translation().x,
          contactFrames,
          maxStop,
          braking,
          released,
          travel: -bike.body.translation().z,
          mounted: bike.occupied,
        };
      } finally {
        car.dispose();
        bike.dispose();
        sim.dispose();
      }
    }, scenario);
    if (scenario === 'stopped' || scenario === 'overlap') console.log('Escort start',scenario,JSON.stringify(result));
    expect(result.mounted, JSON.stringify(result)).toBe(true);
    if (scenario === 'pinned' || scenario === 'wide') {
      console.log('Pinned recovery', JSON.stringify(result));
      expect(result.maxStop).toBeGreaterThan(60);
      expect(result.wallContacts).toBeGreaterThan(60);
      expect(result.gasAgainstWall).toBe(0);
      expect(result.recontacts).toBe(0);
      if (scenario === 'wide') {
        expect(result.ahead).toBeGreaterThan(4);
        expect(result.travel).toBeGreaterThan(15);
      } else expect(-result.across).toBeGreaterThan(2);
      expect(result.travel).toBeGreaterThan(4);
    } else if (scenario === 'passLeft' || scenario === 'passRight') {
      console.log('Passing contact', scenario, JSON.stringify(result));
      expect(result.contactFrames).toBeGreaterThan(0);
      expect(result.poweredContacts).toBe(0);
      expect(result.travel).toBeGreaterThan(20);
    } else if (scenario === 'sideLeft' || scenario === 'sideRight') {
      console.log('Side contact', scenario, JSON.stringify(result));
      expect(result.contactFrames).toBeGreaterThan(0);
      expect(result.maxStop).toBeLessThan(90);
      expect(result.travel).toBeGreaterThan(20);
    } else if (scenario === 'drift' || scenario === 'driftRight') {
      expect(result.contactFrames, JSON.stringify(result)).toBe(0);
      expect(result.travel).toBeGreaterThan(65);
    } else if (scenario === 'turn' || scenario === 'mirror') {
      expect(result.contactFrames, JSON.stringify(result)).toBe(0);
      expect(result.braking).toBe(true);
      expect(result.across).toBeGreaterThan(3);
    } else if (scenario === 'crossing') {
      expect(result.braking, JSON.stringify(result)).toBe(true);
      expect(result.contactFrames, JSON.stringify(result)).toBe(0);
      expect(result.travel).toBeGreaterThan(20);
    } else {
      expect(result.contactFrames, JSON.stringify(result)).toBeGreaterThan(0);
      expect(result.released, JSON.stringify(result)).toBe(true);
      expect(result.maxStop).toBeLessThan(120);
      expect(result.ahead).toBeGreaterThan(4);
      if (scenario === 'stopped') {
        expect(result.touchingAtStart).toBe(false);
        expect(Math.cos(result.heading)).toBeLessThan(-.99);
        expect(result.travel).toBeGreaterThan(4);
      } else expect(result.touchingAtStart).toBe(true);
    }
  });
