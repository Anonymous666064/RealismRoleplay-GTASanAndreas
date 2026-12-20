import { expect, test } from '@playwright/test';

// The rider behind the player catches up at the first uphill turn.
// Both bicycles share a line of travel.
for (const leader of ['player', 'companion']) test(`a faster mission BMX brakes behind the ${leader} and follows without contact`, async ({ page }) => {
  await page.goto('/models.html');
  const result = await page.evaluate(async (leader) => {
    const [
      { openStaticWorld },
      { openStaticWorldVehicles },
      { loadFixedWorldBike },
      { WorldBike },
      { Simulation },
      { ScriptCarMissions },
      { roadVehicleView },
      { THREE, RAPIER },
    ] = await Promise.all(
      [
        '/src/assets/staticWorldArchive.ts',
        '/src/assets/staticWorldVehicles.ts',
        '/src/assets/fixedWorldBike.ts',
        '/src/simulation/WorldBike.ts',
        '/src/simulation/Simulation.ts',
        '/src/simulation/ScriptCarMissions.ts',
        '/src/simulation/roadTraffic.ts',
        '/tests/fixtures/native-render-dependencies.ts',
      ].map((p) => import(/* @vite-ignore */ p)),
    );
    await RAPIER.init();
    const catalog = await openStaticWorldVehicles(
      await openStaticWorld(new URL('/play/world/', location.href).href),
    );
    const assets = await loadFixedWorldBike(catalog, { modelId: 481, primaryColor: -1, secondaryColor: -1 });
    const sim = new Simulation(),
      scene = new THREE.Scene();
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    sim.respawn = { x: 1.5, y: 0.55, z: 2 };
    sim.resetPlayer();
    sim.world.step();
    sim.player.grounded = true;
    const player = new WorldBike(sim, scene, assets, { x: 0, y: 1, z: 0 }, 0);
    const rider = new WorldBike(sim, scene, assets, { x: 0, y: 1, z: 5 }, 0);
    const ai = new ScriptCarMissions(() => undefined);
    if (leader === 'player') ai.player = () => ({ position: player.body.translation(), vehicle: player, velocity: player.body.linvel() });
    ai.traffic = () => [roadVehicleView(player), roadVehicleView(rider)];
    WorldBike.hasDriverPed = (bike: unknown) => bike === rider || (leader === 'companion' && bike === player);
    const dt = 1 / 60;
    function step() {
      ai.step(dt);
      rider.beforeStep(dt, rider.autopilotInput());
      player.beforeStep(dt, leader === 'companion' ? player.autopilotInput() : { throttle: 0, steer: 0, brake: false });
      sim.world.step();
      rider.afterStep();
      player.afterStep();
    }
    try {
      for (let i = 0; i < 60; i++) step();
      if (leader === 'player' && !player.interact()) throw Error('BMX unavailable');
      for (let i = 0; i < 60; i++) step();
      ai.startCoordinateTask(
        rider,
        { x: 0, y: 0, z: -100 },
        { mode: 2, cruise: 30, style: 3, driverSeated: () => true },
      );
      if (leader === 'companion') ai.startCoordinateTask(
        player,
        { x: 0, y: 0, z: -100 },
        { mode: 2, cruise: 9, style: 2, driverSeated: () => true },
      );
      player.body.setLinvel({ x: 0, y: 0, z: -7.4 }, true);
      rider.body.setLinvel({ x: 0, y: 0, z: -15.7 }, true);
      let contacts = 0,
        braking = false,
        minGap = Infinity;
      for (let i = 0; i < 90; i++) {
        step();
        if (i === 0) braking = rider.autopilot?.native?.brake > 0;
        minGap = Math.min(minGap, rider.body.translation().z - player.body.translation().z);
        if (rider.hasBodyContact(player)) contacts++;
      }
      return { braking, minGap, contacts, progress: 5 - rider.body.translation().z };
    } finally {
      WorldBike.hasDriverPed = undefined;
      rider.dispose();
      player.dispose();
      sim.dispose();
    }
  }, leader);
  expect(result.contacts, JSON.stringify(result)).toBe(0);
  expect(result.braking).toBe(true);
  expect(result.minGap).toBeGreaterThan(1.5);
  expect(result.progress).toBeGreaterThan(5);
});
