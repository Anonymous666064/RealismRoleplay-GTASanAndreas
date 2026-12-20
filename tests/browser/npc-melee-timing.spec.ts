import { expect, test, type Page } from '@playwright/test';
import { endStoryMission } from './freeRoam';

async function loadBrawlers(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 60000 });
  await endStoryMission(page);
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return g.sim.player.grounded && !g.state().terrainHold;
  });
  const handles = await page.evaluate(() => {
    const g = (window as any).__game, { peds } = g.missionForProfiling(), pos = g.sim.player.position;
    return {
      boxer: peds.create(4, 'MALE01', { x: pos.x + 2, y: -pos.z, z: pos.y }),
      foe: peds.create(5, 'MALE01', { x: pos.x + 3, y: -pos.z, z: pos.y }),
    };
  });
  await page.waitForFunction(ids => {
    const { peds } = (window as any).__game.missionForProfiling();
    return Object.values(ids).every(id => {
      const ped = peds.entity(id);
      return ped?.alpha > 240 && ped.view.hasHitSpheres && !ped.collisionWait;
    });
  }, handles, { timeout: 45000 });
  await page.evaluate(ids => {
    const { world } = (window as any).__game.missionForProfiling().runtime;
    world.freezePedPosition(ids.boxer, true);
    world.freezePedPosition(ids.foe, true);
    world.givePedMeleeAttack(ids.boxer, 5, 6);
  }, handles);
  await page.waitForFunction(id => (window as any).__game.missionForProfiling().peds.entity(id).view.hasReaction('fightb_3'), handles.boxer);
  return handles;
}

test('brawlers choose their opening strike and start a fresh swing when their target changes', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const handles = await loadBrawlers(page);
  const result = await page.evaluate(ids => {
    const g = (window as any).__game, m = g.missionForProfiling(), world = m.runtime.world, crowd = g.pedestrians(), sim = g.sim;
    const boxer = m.peds.entity(ids.boxer), foe = m.peds.entity(ids.foe), pos = sim.player.position;
    const reset = (style: number, command: number, sample: number, health = 100, wanted = 0) => {
      world.givePedMeleeAttack(ids.boxer, style, 1);
      world.givePedMeleeAttack(ids.boxer, style, command);
      crowd.law.setLevel(wanted);
      sim.player.health = health;
      sim.player.armour = 0;
      sim.knockdown = 0;
      Object.assign(boxer, { fight: undefined, meleeCooldown: 0, stagger: 0 });
      Object.assign(boxer.actor.player, { position: { ...pos, z: pos.z - 1 }, heading: 0 });
      crowd.meleeRandom = () => sample;
    };
    const tick = (count: number, victim?: typeof foe) => {
      for (let i = 0; i < count; i++) crowd.stepBrawl(boxer, victim, 1 / 60);
    };
    const open = (style: number, command: number, sample: number, health = 100, wanted = 0) => {
      reset(style, command, sample, health, wanted);
      tick(1);
      return boxer.view.reactionName;
    };
    const openers = {
      jab: open(4, 6, .25),
      second: open(4, 6, .65),
      heavy: open(4, 6, .95),
      maskedSecond: open(5, 3, .65),
      boxingSecond: open(5, 6, .65),
      boxingHeavy: open(5, 3, .95),
      wantedBoxing: open(5, 6, .95, 100, 1),
    };
    reset(4, 6, .25);
    foe.actor.player.position = { ...pos };
    const before = foe.health;
    tick(6);
    tick(6, foe);
    const whileWindingUp = foe.health;
    tick(6, foe);
    const afterContact = foe.health;

    reset(4, 6, .95);
    const clipDuration = boxer.view.reactionDuration('fighta_3');
    tick(41);
    const recovering = boxer.fight?.stage;
    tick(Math.ceil(clipDuration * 60));
    const finished = boxer.fight === undefined;
    return { openers, before, whileWindingUp, afterContact, recovering, finished };
  }, handles);

  await page.screenshot({ path: testInfo.outputPath('brawler.png') });
  expect.soft(result.openers).toEqual({
    jab: 'fighta_1', second: 'fighta_2', heavy: 'fighta_3', maskedSecond: 'fightb_1',
    boxingSecond: 'fightb_2', boxingHeavy: 'fightb_3', wantedBoxing: 'fightb_3',
  });
  expect.soft(result.whileWindingUp).toBe(result.before);
  expect.soft(result.afterContact).toBeLessThan(result.before);
  expect.soft(result.recovering).toBe(2);
  expect.soft(result.finished).toBe(true);
  expect(errors).toEqual([]);
});

test('NPC ground kicks contact the prone pose and a high punch misses it', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const handles = await loadBrawlers(page);
  const samples = await page.evaluate(ids => {
    const g = (window as any).__game, m = g.missionForProfiling(), crowd = g.pedestrians(), sim = g.sim;
    const boxer = m.peds.entity(ids.boxer), foe = m.peds.entity(ids.foe);
    const base = sim.player.position;
    const prep = (sample: number) => {
      boxer.fight = undefined;
      boxer.stagger = boxer.meleeCooldown = 0;
      boxer.attackMult = foe.defendMult = 1;
      foe.down = foe.stagger = foe.armour = 0;
      foe.health = 100;
      Object.assign(boxer.actor.player, { position: { ...base }, heading: 0 });
      Object.assign(foe.actor.player, { position: { ...base, z: base.z + .82 }, heading: Math.PI / 2 });
      crowd.scriptFall(foe, 'ko_skid_front', 3000);
      foe.view.setReactionProgress('ko_skid_front', 1);
      foe.view.update(foe.actor, 1);
      crowd.meleeRandom = () => sample;
    };
    const step = () => crowd.stepBrawl(boxer, foe, 1 / 60);
    const samples: Record<string, unknown> = {};
    for (const [name, sample, outOfReach] of [['prone', .25, false], ['punch', .95, false], ['moved', .25, true]] as const) {
      prep(sample);
      step();
      const clip = boxer.view.reactionName;
      for (let frame = 1; frame < 23; frame++) step();
      const windupHealth = foe.health;
      if (outOfReach) foe.actor.player.position = { ...base, z: base.z + 2.3 };
      for (let frame = 23; frame < 27; frame++) step();
      samples[name] = { clip, windupHealth, health: foe.health, victimClip: foe.view.reactionName };
    }
    prep(.25);
    foe.view.setReactionProgress('ko_skid_front', .75);
    step();
    samples.falling = boxer.view.reactionName;

    const player = g.render().nativeCharacter;
    const playerCase = (gettingUp: boolean) => {
      prep(.25);
      boxer.actor.player.position = { ...base, z: base.z - .82 };
      sim.player.heading = Math.PI / 2;
      sim.player.health = 100;
      sim.player.armour = 0;
      sim.damageEvents.length = 0;
      sim.knockdownGetUp = player.reactionDuration('getup_front');
      sim.knockdown = sim.knockdownGetUp + 3;
      player.playReaction('ko_skid_front', player.reactionDuration('ko_skid_front') + 3);
      player.setReactionProgress('ko_skid_front', 1);
      const tick = () => crowd.stepBrawl(boxer, undefined, 1 / 60);
      tick();
      const clip = boxer.view.reactionName;
      for (let frame = 1; frame < 23; frame++) tick();
      if (gettingUp) {
        sim.knockdown = sim.knockdownGetUp * .75;
        player.playReaction('getup_front');
        player.setReactionProgress('getup_front', .25);
      }
      for (let frame = 23; frame < 27; frame++) tick();
      return { clip, hurt: sim.player.health < 100, move: sim.damageEvents[0]?.fight?.move ?? null };
    };
    samples.playerProne = playerCase(false);
    samples.playerGettingUp = playerCase(true);
    return samples;
  }, handles);
  await page.screenshot({ path: testInfo.outputPath('ground-combat.png') });
  expect.soft(samples.prone).toEqual({ clip: 'fightb_g', windupHealth: 100, health: 75, victimClip: 'ko_skid_front' });
  expect.soft(samples.punch).toEqual({ clip: 'fightb_3', windupHealth: 100, health: 100, victimClip: 'ko_skid_front' });
  expect.soft(samples.moved).toEqual({ clip: 'fightb_g', windupHealth: 100, health: 100, victimClip: 'ko_skid_front' });
  expect.soft(samples.falling).toBe('fightb_1');
  expect.soft(samples.playerProne).toEqual({ clip: 'fightb_g', hurt: true, move: 3 });
  expect.soft(samples.playerGettingUp).toEqual({ clip: 'fightb_g', hurt: false, move: null });
  expect(errors).toEqual([]);
});

test('standing punches require contact with the victim’s pose for CJ and opponents', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const handles = await loadBrawlers(page);
  await page.waitForFunction(() => (window as any).__game.weapons().ready);
  const rows = await page.evaluate(ids => {
    const g = (window as any).__game, m = g.missionForProfiling(), crowd = g.pedestrians(), sim = g.sim, weapons = g.weapons();
    const boxer = m.peds.entity(ids.boxer), foe = m.peds.entity(ids.foe);
    const base = { ...sim.player.position };
    const stand = (ped: typeof foe, distance: number) => {
      const position = { ...base, z: base.z - distance };
      ped.health = 100;
      ped.down = ped.stagger = ped.flee = ped.retaliate = 0;
      ped.defendMult = ped.attackMult = 1;
      ped.fight = undefined;
      ped.meleeCooldown = 0;
      ped.view.clearReaction();
      Object.assign(ped.actor.player, { position, heading: 0 });
      const center = { ...position, y: position.y + .9 };
      ped.body.setTranslation(center, true);
      ped.body.setNextKinematicTranslation(center);
      ped.view.update(ped.actor, 1);
    };
    const playerStrike = (distance: number) => {
      stand(boxer, 4);
      stand(foe, distance);
      sim.world.step();
      sim.player.heading = Math.PI;
      sim.footMove = 'still';
      weapons.interruptMelee();
      weapons.inventory.cooldown = 0;
      const swung = weapons.fire({ origin: base, direction: { x: 0, y: 0, z: -1 } });
      for (let i = 0; i < 18; i++) weapons.tick(1 / 60);
      return { swung, hit: foe.health < 100 };
    };
    const npcStrike = (distance: number) => {
      stand(foe, 4);
      stand(boxer, distance);
      sim.player.heading = Math.PI;
      sim.player.health = 100;
      sim.player.armour = 0;
      g.render().nativeCharacter.clearReaction();
      sim.damageEvents.length = 0;
      crowd.meleeRandom = () => .25;
      for (let i = 0; i < 18; i++) crowd.stepBrawl(boxer, undefined, 1 / 60);
      return { clip: boxer.view.reactionName, hit: sim.player.health < 100 };
    };
    return {
      playerFar: playerStrike(1.75), playerNear: playerStrike(.84),
      npcFar: npcStrike(1.48), npcNear: npcStrike(.84),
    };
  }, handles);
  await page.screenshot({ path: testInfo.outputPath('standing-combat.png') });
  expect(rows).toEqual({
    playerFar: { swung: true, hit: false }, playerNear: { swung: true, hit: true },
    npcFar: { clip: 'fightb_1', hit: false }, npcNear: { clip: 'fightb_1', hit: true },
  });
});

test('a scripted brawler closes the gap before throwing a punch', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const { boxer, foe } = await loadBrawlers(page);
  const before = await page.evaluate(({ boxer, foe }) => {
    const g = (window as any).__game, m = g.missionForProfiling(), world = m.runtime.world, ped = m.peds.entity(boxer);
    const { position } = g.sim.player, feet = { ...position, z: position.z - 1.48 };
    world.deletePed(foe);
    world.freezePedPosition(boxer, false);
    Object.assign(ped.actor.player, { position: feet, previous: { ...feet }, heading: 0 });
    const center = { ...feet, y: feet.y + .9 };
    ped.body.setTranslation(center, true);
    ped.body.setNextKinematicTranslation(center);
    g.pedestrians().meleeRandom = () => .25;
    world.givePedScriptedTask(boxer, { kind: 'killPedOnFoot', target: 1, time: -1, flags: 0,
      actionDelay: 0, actionChance: 0, mustBeOnFoot: true }, 0x05be);
    return g.sim.player.health;
  }, { boxer, foe });
  const state = () => page.evaluate(id => {
    const g = (window as any).__game, player = g.sim.player, npc = g.missionForProfiling().peds.entity(id).actor.player.position;
    return { health: player.health, distance: Math.hypot(player.position.x - npc.x, player.position.z - npc.z) };
  }, boxer);
  await expect.poll(async () => (await state()).distance).toBeLessThan(1.1);
  await expect.poll(async () => (await state()).health).toBeLessThan(before);
  await page.screenshot({ path: testInfo.outputPath('brawler-closes-distance.png') });
});

for (const { name, armed, opener, clip } of [
  { name: 'a street NPC tracks a moving boxer during a frontal hit', armed: false, opener: .42, clip: 'hitb_1' },
  { name: 'an armed NPC tracks a moving boxer and resumes shooting after the hit', armed: true, opener: .42, clip: 'hitb_1' },
  { name: 'a side hit holds an armed NPC without turning them toward the boxer', armed: true, opener: Math.PI / 2, clip: 'hit_l' },
]) test(name, async ({ page }, testInfo) => {
  const handles = await loadBrawlers(page);
  if (armed) {
    await page.evaluate(id => (window as any).__game.missionForProfiling().runtime.world.givePedWeapon(id, 22, 90), handles.foe);
    await page.waitForFunction(id => (window as any).__game.missionForProfiling().peds.entity(id).weapon?.info.type === 22, handles.foe);
  }
  const impact = await page.evaluate(({ ids, armed, opener, clip }) => {
    const g = (window as any).__game, { peds } = g.missionForProfiling(), crowd = g.pedestrians();
    const boxer = peds.entity(ids.boxer), foe = peds.entity(ids.foe), feet = { ...g.sim.player.position };
    feet.x += 2;
    crowd.placeScriptedPed(foe, { ...feet, groundPending: false });
    foe.actor.player.heading = 0;
    const target = -.9, expectedHeading = clip === 'hitb_1' ? target : 0;
    const placeBoxer = (heading: number, distance: number) => crowd.placeScriptedPed(boxer, {
      x: feet.x + Math.sin(heading) * distance, y: feet.y, z: feet.z + Math.cos(heading) * distance, groundPending: false,
    });
    placeBoxer(opener, .84);
    boxer.actor.player.heading = opener - Math.PI;
    boxer.attackMult = foe.defendMult = 1;
    if (armed) {
      crowd.giveOrder(foe, { kind: 'gunAt', target: boxer, fire: true, seconds: 10 });
      Object.assign(foe.gunState, { active: true, time: foe.weapon.info.loop.fire, burstLeft: 1 });
    }
    crowd.meleeRandom = () => .25;
    const health = foe.health;
    for (let frame = 0; frame < 30 && foe.health === health; frame++) crowd.stepBrawl(boxer, foe, 1 / 60);

    const atContact = { clip: foe.view.reactionName, healthLost: health - foe.health, heading: foe.actor.player.heading, ammo: foe.totalAmmo };
    const beforeStep = crowd.beforeStep;
    const observed = g.pedHitTurn = { relocated: false, headingError: null as number | null, exceededRate: false, fired: false, finished: false };
    crowd.beforeStep = function (dt: number, cars: unknown) {
      const tracking = foe.view.reactionName === clip;
      if (tracking && !observed.relocated) {
        placeBoxer(target, 2);
        observed.relocated = true;
      }
      const heading = foe.actor.player.heading;
      beforeStep.call(this, dt, cars);
      if (tracking) {
        const delta = foe.actor.player.heading - expectedHeading, error = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
        observed.headingError = clip === 'hitb_1' ? Math.min(observed.headingError ?? Math.PI, error) : Math.max(observed.headingError ?? 0, error);
        const turn = foe.actor.player.heading - heading;
        const limit = foe.headingChange * Math.PI / 180 * 50 * dt;
        observed.exceededRate ||= Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > limit + 1e-5;
        observed.fired ||= foe.totalAmmo !== atContact.ammo;
      } else if (observed.relocated) {
        observed.finished = true;
        crowd.beforeStep = beforeStep;
      }
    };
    return atContact;
  }, { ids: handles, armed, opener, clip });

  expect(impact.clip).toBe(clip);
  expect(impact.healthLost).toBeGreaterThan(0);
  expect.soft(impact.heading).toBeCloseTo(0);
  await page.waitForFunction(() => (window as any).__game.pedHitTurn.relocated);
  await page.screenshot({ path: testInfo.outputPath('npc-boxing-hit.png') });
  await page.waitForFunction(() => (window as any).__game.pedHitTurn.finished);
  const observed = await page.evaluate(() => (window as any).__game.pedHitTurn);
  expect.soft(observed.exceededRate).toBe(false);
  expect.soft(observed.fired).toBe(false);
  expect(observed.headingError, JSON.stringify(observed)).toBeLessThan(clip === 'hitb_1' ? .12 : .005);
  if (armed) {
    await expect.poll(() => page.evaluate(id => (window as any).__game.missionForProfiling().peds.entity(id).totalAmmo, handles.foe)).toBeLessThan(impact.ammo);
  }
});

for (const victim of ['CJ', 'pedestrian']) for (const wall of [false, true]) {
  test(`boxing recoil moves ${victim}${wall ? ' up to a wall' : ' in open space'}`, async ({ page }, testInfo) => {
    const handles = await loadBrawlers(page);
    await page.evaluate(() => (window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1, 2495, -1679, -100));
    await page.waitForFunction(() => {
      const g = (window as any).__game, p = g.sim.player;
      return p.grounded && !g.state().terrainHold && Math.hypot(p.position.x - 2495, p.position.z - 1679) < .5;
    });
    const impact = await page.evaluate(async ({ handles, victim, wall }) => {
      const dep = '/tests/fixtures/native-render-dependencies.ts', { RAPIER } = await import(/* @vite-ignore */ dep);
      const g = (window as any).__game, { peds, runtime } = g.missionForProfiling(), crowd = g.pedestrians(), sim = g.sim;
      const boxer = peds.entity(handles.boxer), foe = victim === 'pedestrian' ? peds.entity(handles.foe) : undefined;
      const feet = { ...sim.player.position }, body = foe?.actor.player ?? sim.player, view = foe?.view ?? g.render().nativeCharacter;
      if (foe) {
        feet.x += 2;
        crowd.placeScriptedPed(foe, { ...feet, groundPending: false });
        runtime.world.freezePedPosition(handles.foe, false);
      } else runtime.world.deletePed(handles.foe);
      body.heading = 0;
      crowd.placeScriptedPed(boxer, { ...feet, z: feet.z + .84, groundPending: false });
      boxer.actor.player.heading = Math.PI;
      boxer.attackMult = 1;
      if (foe) foe.defendMult = 1;
      if (wall) sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.7, 1.5, .05).setTranslation(feet.x, feet.y + 1, feet.z - .42));
      sim.world.step();
      const readHealth = () => foe?.health ?? sim.player.health;
      const health = readHealth();
      crowd.meleeRandom = () => .25;
      for (let frame = 0; frame < 30 && readHealth() === health; frame++) crowd.stepBrawl(boxer, foe, 1 / 60);

      const render = g.render(), afterRender = render.afterRender;
      const observed = g.boxingRecoil = { started: false, finished: false, travel: 0, lateral: 0, expected: 0, root: null as { x: number; y: number } | null };
      render.afterRender = () => {
        afterRender?.();
        if (view.reactionName === 'hitb_1') {
          if (!observed.started) {
            observed.started = true;
            const duration = view.reactionDuration('hitb_1');
            const { x, y } = view.reactionClipMotion('hitb_1', 0, duration);
            observed.root = { x, y };
            let travel = 0;
            for (let frame = 1; (frame - 1) / 60 < duration; frame++) {
              const to = frame / 60;
              travel -= view.reactionClipMotion('hitb_1', (frame - 1) / 60, Math.min(to, duration)).y * Math.min(1, to * 8);
              observed.expected = Math.max(observed.expected, travel);
            }
          }
          observed.travel = Math.max(observed.travel, feet.z - body.position.z);
          observed.lateral = Math.max(observed.lateral, Math.abs(feet.x - body.position.x));
        } else if (observed.started) {
          observed.finished = true;
          render.afterRender = afterRender;
        }
      };
      return { damage: health - readHealth() };
    }, { handles, victim, wall });
    expect(impact.damage).toBeGreaterThan(0);
    await page.waitForFunction(() => (window as any).__game.boxingRecoil.started);
    await page.screenshot({ path: testInfo.outputPath('boxing-recoil.png') });
    await page.waitForFunction(() => (window as any).__game.boxingRecoil.finished);
    const recoil = await page.evaluate(() => (window as any).__game.boxingRecoil);
    expect(recoil.root.x).toBe(0);
    expect(recoil.root.y, JSON.stringify(recoil)).toBeLessThan(-.12);
    if (wall) {
      expect(recoil.travel, JSON.stringify(recoil)).toBeGreaterThan(.015);
      expect(recoil.travel, JSON.stringify(recoil)).toBeLessThan(.12);
    } else expect(Math.abs(recoil.travel - recoil.expected), JSON.stringify(recoil)).toBeLessThan(.08);
    expect(recoil.lateral, JSON.stringify(recoil)).toBeLessThan(.06);
  });
}

for (const { attacker, wall } of [{ attacker: 'CJ', wall: false }, { attacker: 'CJ', wall: true }, { attacker: 'NPC', wall: false }]) {
  test(`a boxing jab drives ${attacker} forward ${wall ? 'up to a wall' : 'into reach before contact'}`, async ({ page }, testInfo) => {
    const ids = await loadBrawlers(page);
    await page.evaluate(() => {
      const { world } = (window as any).__game.missionForProfiling().runtime;
      world.givePedMeleeAttack(1, 5, 6);
      world.setPedCoordinates(1, 2495, -1679, -100);
    });
    await page.waitForFunction(() => {
      const g = (window as any).__game, p = g.sim.player;
      return p.grounded && !g.state().terrainHold && g.weapons().ready && g.render().nativeCharacter.hasReaction('fightb_1') && Math.hypot(p.position.x - 2495, p.position.z - 1679) < .5;
    });
    await page.evaluate(async ({ ids, attacker, wall }) => {
      const dep = '/tests/fixtures/native-render-dependencies.ts', { RAPIER } = await import(/* @vite-ignore */ dep);
      const g = (window as any).__game, { peds, runtime } = g.missionForProfiling(), crowd = g.pedestrians(), sim = g.sim;
      const foe = peds.entity(ids.foe), npc = attacker === 'NPC' ? peds.entity(ids.boxer) : undefined;
      const feet = { ...sim.player.position }, actor = npc?.actor.player ?? sim.player, view = npc?.view ?? g.render().nativeCharacter;
      if (npc) {
        feet.x += 2;
        crowd.placeScriptedPed(npc, { ...feet, groundPending: false });
        runtime.world.freezePedPosition(ids.boxer, false);
        npc.attackMult = 1;
      } else runtime.world.deletePed(ids.boxer);
      actor.heading = 0;
      g.render().yaw = Math.PI / 2;
      crowd.placeScriptedPed(foe, { ...feet, z: feet.z + 1.42, groundPending: false });
      foe.actor.player.heading = Math.PI;
      foe.health = 100;
      foe.armour = 0;
      foe.defendMult = 1;
      if (wall) sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.7, 1.5, .05).setTranslation(feet.x, feet.y + 1, feet.z + .42));
      sim.world.step();
      const render = g.render(), afterRender = render.afterRender;
      const observed = g.boxingAdvance = { started: false, finished: false, travel: 0, impact: null as number | null, lateral: 0 };
      render.afterRender = () => {
        afterRender?.();
        if (view.reactionName === 'fightb_1') {
          observed.started = true;
          const travel = actor.position.z - feet.z;
          observed.travel = Math.max(observed.travel, travel);
          observed.lateral = Math.max(observed.lateral, Math.abs(actor.position.x - feet.x));
          if (foe.health < 100) observed.impact ??= travel;
        } else if (observed.started) {
          observed.finished = true;
          render.afterRender = afterRender;
        }
      };
      if (npc) {
        npc.foe = foe;
        npc.retaliate = 4;
        crowd.meleeRandom = () => .25;
        crowd.stepBrawl(npc, foe, 1 / 60);
      }
    }, { ids, attacker, wall });
    if (attacker === 'CJ') await page.keyboard.press('ControlLeft');
    await page.waitForFunction(wall => {
      const sample = (window as any).__game.boxingAdvance;
      return sample.finished || (wall ? sample.travel > .02 : sample.impact !== null);
    }, wall);
    await page.screenshot({ path: testInfo.outputPath('boxing-advance.png') });
    await page.waitForFunction(() => (window as any).__game.boxingAdvance.finished);
    const advance = await page.evaluate(() => (window as any).__game.boxingAdvance);
    if (wall) {
      expect(advance.travel, JSON.stringify(advance)).toBeGreaterThan(.015);
      expect(advance.travel, JSON.stringify(advance)).toBeLessThan(.12);
      expect(advance.impact).toBeNull();
    } else {
      expect(advance.travel, JSON.stringify(advance)).toBeGreaterThan(.42);
      expect(advance.impact, JSON.stringify(advance)).toBeGreaterThan(.25);
    }
    expect(advance.lateral).toBeLessThan(.06);
  });
}
