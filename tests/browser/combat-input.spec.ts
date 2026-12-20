import { expect, test } from '@playwright/test';
import { endStoryMission } from './freeRoam';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 60000 });
  await endStoryMission(page);
  await page.waitForFunction(() => (window as any).__game.sim.player.grounded);
});

for (const { id, name, moving, last = false } of [
  { id: 16, name: 'a grenade thrown while standing', moving: false },
  { id: 18, name: 'a Molotov thrown while walking and releasing aim', moving: true },
  { id: 17, name: 'the last tear-gas canister thrown while walking', moving: true, last: true },
]) test(`${name} is charged and released from CJ’s hand`, async ({ page }, testInfo) => {
  await page.keyboard.press('Backquote');
  await page.locator(`[data-weapon="${id}"]`).click();
  await page.waitForFunction(() => (window as any).__game.weapons().ready);
  const pose = await page.evaluate(({ id, moving, last }) => {
    const g = (window as any).__game, w = g.weapons(), render = g.render(), view = render.nativeCharacter;
    if (last) w.inventory.setTotalAmmo(id, 1);
    const held = view.hand().children.find((node: any) => node.userData.nativeModelRoot);
    const throwTargets = view.reactions.get('weapon_throw').poseTargets;
    const hasArm = throwTargets.includes(view.hand(22));
    const hasLeg = [41, 42, 43, 51, 52, 53].some(bone => throwTargets.includes(view.hand(bone)));
    const afterRender = render.afterRender;
    const handoff = g.throwHandoff = { windup: null, release: null, recovered: null } as Record<string, boolean | null>;
    render.afterRender = () => {
      afterRender?.();
      if (w.throwing?.clip === 'weapon_start_throw') handoff.windup ??= held.visible;
      if (!g.throwSample) return;
      if (w.throwing?.fired) handoff.release ??= held.visible;
      if (!w.throwing) handoff.recovered ??= held.visible;
    };
    const launch = w.launchThrown, onClip = w.onThrowClip;
    if (moving) w.onThrowClip = (clip: string) => {
      onClip?.(clip);
      if (clip === 'weapon_start_throw') queueMicrotask(() => window.dispatchEvent(new MouseEvent('mouseup', { button: 2 })));
    };
    w.launchThrown = function (...args: any[]) {
      const { clip, elapsed } = w.throwState, duration = view.reactionDuration(clip), progress = view.reactionProgress;
      const result = launch.apply(this, args);
      const spawned = w.projectiles.filter((p: any) => p.weapon === id);
      view.setReactionProgress(clip, elapsed / duration);
      view.update(g.sim, 1);
      const hand = view.hand().position.clone().set(...w.inventory.info(id).fireOffset).applyMatrix4(view.boneMatrix(24));
      view.setReactionProgress(clip, progress);
      const { position: feet, heading, speed } = g.sim.player;
      const x = Math.sin(heading), z = Math.cos(heading), ahead = (hand.x - feet.x) * x + (hand.z - feet.z) * z;
      hand.x += x * Math.max(0, .3 - ahead);
      hand.z += z * Math.max(0, .3 - ahead);
      const actual = spawned.at(-1)?.position;
      g.throwSample = { heldMs: w.throwing.heldMs, force: w.lastThrowForce, projectiles: spawned.length, speed,
        expectedY: hand.y - feet.y, actualY: actual ? actual.y - feet.y : null,
        error: actual ? Math.hypot(actual.x - hand.x, actual.y - hand.y, actual.z - hand.z) : null };
      return result;
    };
    return { hasArm, hasLeg, initial: held.visible };
  }, { id, moving, last });
  expect.soft(pose).toEqual({ hasArm: true, hasLeg: false, initial: true });
  if (moving) {
    await page.keyboard.down('AltLeft');
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => (window as any).__game.sim.player.speed > .5);
    await page.mouse.move(720, 450);
    await page.mouse.down({ button: 'right' });
    await page.waitForFunction(() => (window as any).__game.weapons().aiming);
    await page.mouse.down();
  } else await page.keyboard.down('ControlLeft');
  try {
    await page.waitForFunction(() => (window as any).__game.throwHandoff.release !== null);
    const shot = await page.evaluate(() => (window as any).__game.throwSample);
    expect.soft(shot.heldMs, JSON.stringify(shot)).toBeGreaterThan(350);
    expect.soft(shot.force).toBeGreaterThan(.65);
    expect(shot.projectiles).toBe(1);
    if (moving) expect(shot.speed).toBeGreaterThan(.5);
    expect(shot.error, JSON.stringify(shot)).toBeLessThan(.025);
    await page.screenshot({ path: testInfo.outputPath('throw-release.png') });
  } finally {
    if (moving) {
      await page.mouse.up();
      await page.mouse.up({ button: 'right' });
      await page.keyboard.up('KeyW');
      await page.keyboard.up('AltLeft');
    } else await page.keyboard.up('ControlLeft');
  }
  await page.waitForFunction(() => (window as any).__game.throwHandoff.recovered !== null);
  expect(await page.evaluate(() => (window as any).__game.throwHandoff)).toEqual({ windup: true, release: false, recovered: !last });
  if (last) {
    await page.evaluate(id => (window as any).__game.weapons().inventory.give(id, 1), id);
    await expect.poll(() => page.evaluate(() => (window as any).__game.render().nativeCharacter.hand().children
      .find((node: any) => node.userData.nativeModelRoot)?.visible)).toBe(true);
  }
});

test('a punch interrupts a bat swing before the contact frame and CJ can swing again after recovering', async ({ page }, testInfo) => {
  await page.keyboard.press('Backquote');
  await page.locator('[data-weapon="5"]').click();
  await page.waitForFunction(() => (window as any).__game.weapons().ready);
  await page.evaluate(() => {
    const g = (window as any).__game, w = g.weapons(), swing = w.onMeleeSwing, strike = w.resolveStrike;
    const sample = g.interruptedSwing = { swings: 0, contacts: 0 };
    w.resolveStrike = function (...args: any[]) {
      sample.contacts++;
      return strike.apply(this, args);
    };
    w.onMeleeSwing = (...args: any[]) => {
      swing?.(...args);
      if (++sample.swings !== 1) return;
      queueMicrotask(() => {
        const p = g.sim.player.position, h = g.sim.player.heading;
        g.sim.damagePlayer(6, false, { weapon: 0, from: { x: p.x + Math.sin(h), z: p.z + Math.cos(h) }, fight: { combo: 'UNARMED', move: 0 } });
      });
    };
  });
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => (window as any).__game.render().nativeCharacter.reactionName === 'hita_1');
  await page.screenshot({ path: testInfo.outputPath('interrupted-swing.png') });
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return !g.render().nativeCharacter.reactionName && g.weapons().inventory.cooldown <= 0;
  });
  expect(await page.evaluate(() => (window as any).__game.interruptedSwing)).toEqual({ swings: 1, contacts: 0 });
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => (window as any).__game.interruptedSwing.contacts === 1);
  expect(await page.evaluate(() => (window as any).__game.interruptedSwing.swings)).toBe(2);
});

for (const interruption of ['teleport', 'immediate task clear'] as const) test(`a scripted ${interruption} clears the active swing and its queued punch`, async ({ page }) => {
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return g.weapons().ready && !g.state().terrainHold;
  });
  await page.evaluate(interruption => {
    const g = (window as any).__game, w = g.weapons(), world = g.missionForProfiling().runtime.world;
    const view = g.render().nativeCharacter, swing = w.onMeleeSwing, strike = w.resolveStrike, fire = w.fire;
    const record = g.scriptedMeleeFlush = { moves: [] as number[], contacts: 0, before: '', after: '', at: -1 };
    w.onMeleeSwing = (weapon: unknown, move: { stage: number }, combo: unknown) => {
      swing?.(weapon, move, combo);
      record.moves.push(move.stage);
      if (record.moves.length !== 1) return;
      queueMicrotask(() => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft', bubbles: true }));
        document.body.dispatchEvent(new KeyboardEvent('keyup', { code: 'ControlLeft', bubbles: true }));
      });
    };
    w.fire = function (...args: unknown[]) {
      const result = fire.apply(this, args);
      if (record.at < 0 && this.meleeQueued !== undefined) {
        record.before = view.reactionName;
        if (interruption === 'teleport') {
          const p = world.pedPosition(1);
          world.setPedCoordinates(1, p.x + .4, p.y, p.z - 1);
        } else world.clearPedTasksImmediately(1);
        record.after = view.reactionName ?? '';
        record.at = this.nowMs;
      }
      return result;
    };
    w.resolveStrike = function (...args: unknown[]) {
      record.contacts++;
      return strike.apply(this, args);
    };
  }, interruption);
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => {
    const g = (window as any).__game, record = g.scriptedMeleeFlush;
    return record.at >= 0 && g.weapons().nowMs - record.at >= 700 && g.sim.player.grounded;
  });
  const { at, ...record } = await page.evaluate(() => (window as any).__game.scriptedMeleeFlush);
  expect(record).toEqual({ moves: [0], contacts: 0, before: 'fighta_1', after: '' });
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => (window as any).__game.scriptedMeleeFlush.contacts > 0);
  expect(await page.evaluate(() => (window as any).__game.scriptedMeleeFlush.moves)).toEqual([0, 0]);
});

test('an immediate task clear cancels a grenade windup before it spends ammunition', async ({ page }) => {
  await page.keyboard.press('Backquote');
  await page.locator('[data-weapon="16"]').click();
  await page.waitForFunction(() => (window as any).__game.weapons().ready);
  await page.evaluate(() => {
    const g = (window as any).__game, w = g.weapons(), world = g.missionForProfiling().runtime.world;
    const view = g.render().nativeCharacter, onClip = w.onThrowClip, launch = w.launchThrown;
    const ammo = w.inventory.ammo.get(16);
    const record = g.scriptedThrowFlush = { launches: 0, before: '', after: '', at: -1, ammo: ammo.reserve + ammo.clip };
    w.onThrowClip = (clip: string) => {
      onClip?.(clip);
      if (clip !== 'weapon_start_throw' || record.at >= 0) return;
      queueMicrotask(() => {
        record.before = view.reactionName;
        world.clearPedTasksImmediately(1);
        record.after = view.reactionName ?? '';
        record.at = w.nowMs;
      });
    };
    w.launchThrown = function (...args: unknown[]) {
      record.launches++;
      const result = launch.apply(this, args);
      const projectile = this.projectiles.findLast((shot: { weapon: number }) => shot.weapon === 16);
      queueMicrotask(() => {
        world.clearPedTasksImmediately(1);
        g.scriptedThrowReleased = { stillInWorld: !!projectile && w.projectiles.includes(projectile), recoveryEnded: w.throwing === null,
          roundsSpent: record.ammo - ammo.clip - ammo.reserve };
      });
      return result;
    };
  });
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => {
    const g = (window as any).__game, { at } = g.scriptedThrowFlush;
    return at >= 0 && g.weapons().nowMs - at >= 800;
  });
  const result = await page.evaluate(() => {
    const g = (window as any).__game, w = g.weapons(), { before, after, ammo, launches } = g.scriptedThrowFlush;
    const held = w.inventory.ammo.get(16);
    return { before, after, launches, roundsSpent: ammo - held.clip - held.reserve };
  });
  expect(result).toEqual({ before: 'weapon_start_throw', after: '', launches: 0, roundsSpent: 0 });
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => (window as any).__game.scriptedThrowReleased);
  expect(await page.evaluate(() => (window as any).__game.scriptedThrowReleased)).toEqual({ stillInWorld: true, recoveryEnded: true, roundsSpent: 1 });
});

for (const { name, phase, lead, rounds } of [
  { name: 'a boxing hit can finish the grenade windup and hand over to the throw', phase: 'weapon_start_throw', lead: 0, rounds: 1 },
  { name: 'a boxing hit early in the throw leaves the grenade in CJ’s hand', phase: 'weapon_throw', lead: .22, rounds: 0 },
  { name: 'a boxing hit just before release still lets the grenade leave CJ’s hand', phase: 'weapon_throw', lead: .06, rounds: 1 },
]) test(name, async ({ page }, testInfo) => {
  const trainer = await page.evaluate(() => {
    const g = (window as any).__game, { position: p, heading: h } = g.sim.player;
    return g.missionForProfiling().peds.create(4, 'MALE01', { x: p.x + Math.sin(h), y: -p.z - Math.cos(h), z: p.y });
  });
  await page.waitForFunction(id => {
    const p = (window as any).__game.missionForProfiling().peds.entity(id);
    return p?.alpha > 240 && p.view.hasHitSpheres && !p.collisionWait;
  }, trainer);
  await page.evaluate(id => {
    const { world } = (window as any).__game.missionForProfiling().runtime;
    world.freezePedPosition(id, true);
    world.givePedMeleeAttack(id, 5, 6);
  }, trainer);
  await page.keyboard.press('Backquote');
  await page.locator('[data-weapon="16"]').click();
  await page.waitForFunction(id => {
    const g = (window as any).__game;
    return g.weapons().ready && g.missionForProfiling().peds.entity(id).view.hasReaction('fightb_1');
  }, trainer);
  await page.evaluate(({ trainer, phase, lead }) => {
    const g = (window as any).__game, player = g.sim.player, w = g.weapons(), crowd = g.pedestrians();
    const p = g.missionForProfiling().peds.entity(trainer), view = g.render().nativeCharacter;
    const fireTime = w.inventory.info().loop2.fire, ammo = w.inventory.ammo.get(16), tick = w.tick, launch = w.launchThrown;
    const trigger = phase === 'weapon_throw' ? fireTime - lead : .04;
    const result = g.throwUnderHit = { damage: 0, lead: 0, launches: 0, releaseClip: '', handError: null as number | null, ammo: ammo.clip + ammo.reserve };
    w.tick = function (...args: unknown[]) {
      tick.apply(this, args);
      const s = w.throwState;
      if (result.damage || s?.clip !== phase || s.fired || s.elapsed < trigger) return;
      const { x, y, z } = player.position, h = player.heading, health = player.health;
      crowd.placeScriptedPed(p, { x: x + Math.sin(h), y, z: z + Math.cos(h), groundPending: false });
      p.actor.player.heading = h + Math.PI;
      const random = crowd.meleeRandom;
      crowd.meleeRandom = () => .25;
      try {
        for (let frame = 0; frame < 30 && player.health === health; frame++) crowd.stepBrawl(p, undefined, 1 / 60);
      } finally {
        crowd.meleeRandom = random;
      }
      result.damage = health - player.health;
      result.lead = fireTime - s.elapsed;
    };
    w.launchThrown = function (...args: unknown[]) {
      result.launches++;
      result.releaseClip = view.reactionName;
      const origin = args[1] as { x: number; y: number; z: number } | undefined;
      if (origin && view.gettingHit) {
        view.update(g.sim, 1);
        const hand = view.hand().position.clone().set(...w.inventory.info(16).fireOffset).applyMatrix4(view.boneMatrix(24));
        result.handError = Math.hypot(origin.x - hand.x, origin.y - hand.y, origin.z - hand.z);
      }
      return launch.apply(this, args);
    };
  }, { trainer, phase, lead });
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => (window as any).__game.render().nativeCharacter.reactionName === 'hitb_1');
  await page.screenshot({ path: testInfo.outputPath('boxing-hit-during-throw.png') });
  await page.waitForFunction(() => (window as any).__game.weapons().throwing === null);
  const result = await page.evaluate(() => {
    const g = (window as any).__game, result = g.throwUnderHit, ammo = g.weapons().inventory.ammo.get(16);
    return { ...result, spent: result.ammo - ammo.clip - ammo.reserve };
  });
  expect(result.damage).toBeGreaterThan(0);
  expect(result.lead).toBeGreaterThan(lead - .025);
  expect(result.launches).toBe(rounds);
  expect(result.spent).toBe(rounds);
  if (phase === 'weapon_start_throw') expect(result.releaseClip).toBe('weapon_throw');
  else if (rounds) {
    expect(result.releaseClip).toBe('hitb_1');
    expect(result.handError).not.toBeNull();
    expect(result.handError).toBeLessThan(.025);
  }
});

test('the cutscene safe pad blocks movement and new punches until control returns', async ({ page }) => {
  await page.waitForFunction(() => (window as any).__game.weapons().ready);
  const from = await page.evaluate(() => {
    const g = (window as any).__game, runtime = g.missionForProfiling().runtime, w = g.weapons();
    // MAKE_PLAYER_SAFE_FOR_CUTSCENE sets its own pad flag without calling SET_PLAYER_CONTROL.
    runtime.game.pads.setSafeForCutscene(0, true);
    runtime.game.pads.setPlayerSafe(0, true);
    runtime.world.makePlayerSafe(0, true, 10000);
    const swing = w.onMeleeSwing;
    g.cutsceneSwings = 0;
    w.onMeleeSwing = (...args: unknown[]) => { g.cutsceneSwings++; swing?.(...args); };
    return { ...g.sim.player.position, time: w.nowMs };
  });
  await page.keyboard.down('KeyW');
  try {
    await page.keyboard.press('ControlLeft');
    await page.waitForFunction(time => (window as any).__game.weapons().nowMs - time > 550, from.time);
    const blocked = await page.evaluate(from => {
      const g = (window as any).__game, p = g.sim.player.position;
      return { distance: Math.hypot(p.x - from.x, p.z - from.z), swings: g.cutsceneSwings };
    }, from);
    expect.soft(blocked.distance).toBeLessThan(.05);
    expect(blocked.swings).toBe(0);
  } finally {
    await page.keyboard.up('KeyW');
    await page.evaluate(() => {
      const runtime = (window as any).__game.missionForProfiling().runtime;
      runtime.game.pads.setSafeForCutscene(0, false);
      runtime.game.pads.setPlayerSafe(0, false);
      runtime.world.makePlayerSafe(0, false, 10000);
    });
  }
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(() => (window as any).__game.cutsceneSwings === 1);
});

test('a stealth takedown closes to a moving target and a task clear stops CJ aligning', async ({ page }, testInfo) => {
  await page.keyboard.press('Backquote');
  await page.locator('[data-weapon="4"]').click();
  const id = await page.evaluate(() => {
    const g = (window as any).__game, m = g.missionForProfiling();
    m.runtime.world.setPedCoordinates(1, 2494, -1678, -100);
    return m.peds.create(4, 'MALE01', { x: 2494, y: -1676, z: -100 });
  });
  await page.waitForFunction(id => {
    const g = (window as any).__game, p = g.missionForProfiling().peds.entity(id);
    return g.weapons().ready && !g.state().terrainHold && g.sim.player.grounded && p?.alpha > 240 && !p.collisionWait;
  }, id);
  await page.mouse.move(720, 450);
  await page.mouse.down({ button: 'right' });
  try {
    await page.evaluate(id => {
      const g = (window as any).__game, m = g.missionForProfiling(), p = m.peds.entity(id), w = g.weapons();
      g.render().yaw = 0;
      g.sim.player.heading = Math.PI;
      m.runtime.world.freezePedPosition(id, true);
      Object.assign(p, { health: 100, armour: 0, down: 0, flee: 0, retaliate: 0, decisionMaker: 6 });
      const place = (side: number, ahead: number) => {
        const from = g.sim.player.position, position = { x: from.x + side, y: from.y, z: from.z - ahead };
        Object.assign(p.actor.player, { position, previous: { ...position }, heading: Math.PI });
        const center = { ...position, y: position.y + .9 };
        p.body.setTranslation(center, true);
        p.body.setNextKinematicTranslation(center);
        p.collider.setTranslation(center);
      };
      place(0, 1.85);
      const task = g.stealthSample = { at: -1, place, gap: () => {
        const a = g.sim.player.position, b = p.actor.player.position;
        return Math.hypot(b.x - a.x, b.z - a.z);
      } };
      const start = w.onStealth;
      w.onStealth = (seconds: number) => { start?.(seconds); task.at = w.nowMs; };
    }, id);
    await page.waitForFunction(id => {
      const g = (window as any).__game, w = g.weapons();
      return w.stealthReady > 1 / 16 && w.stealthTarget()?.id === g.missionForProfiling().peds.entity(id).id;
    }, id, { timeout: 6500 });
    await page.keyboard.press('ControlLeft');
    const waitFromAttack = (ms: number) => page.waitForFunction(ms => {
      const g = (window as any).__game, { at } = g.stealthSample;
      return at >= 0 && g.weapons().nowMs - at >= ms;
    }, ms, { timeout: 6500 });
    await waitFromAttack(520);
    const read = () => page.evaluate(id => {
      const g = (window as any).__game, p = g.missionForProfiling().peds.entity(id);
      return { gap: g.stealthSample.gap(), health: p.health, clip: p.view.reactionName };
    }, id);
    const first = await read();
    expect.soft(first.gap).toBeCloseTo(1, 1);
    expect(first.health).toBe(100);
    expect(first.clip).toBe('kill_knife_ped_damage');
    await page.evaluate(() => (window as any).__game.stealthSample.place(.85, 1.65));
    await waitFromAttack(1200);
    expect.soft((await read()).gap).toBeCloseTo(1, 1);
    await page.screenshot({ path: testInfo.outputPath('stealth-alignment.png') });
    await page.mouse.up({ button: 'right' });
    const cleared = await page.evaluate(() => {
      const g = (window as any).__game;
      g.missionForProfiling().runtime.world.clearPedTasksImmediately(1);
      return { active: !!g.weapons().stealth, reaction: g.render().nativeCharacter.reactionName ?? '' };
    });
    expect.soft(cleared).toEqual({ active: false, reaction: '' });
    await page.waitForFunction(id => (window as any).__game.missionForProfiling().peds.entity(id).health === 0, id);
  } finally {
    await page.mouse.up({ button: 'right' });
  }
});

test('an aimed punch turns toward the closest angle and hits that pedestrian', async ({ page }, testInfo) => {
  const ids = await page.evaluate(() => {
    const g = (window as any).__game, m = g.missionForProfiling(), p = g.sim.player.position;
    return [m.peds.create(4, 'MALE01', { x: p.x + 2, y: -p.z, z: p.y }),
      m.peds.create(5, 'MALE01', { x: p.x + 3, y: -p.z, z: p.y })];
  });
  await page.waitForFunction(ids => {
    const g = (window as any).__game, m = g.missionForProfiling();
    return g.weapons().ready && !g.state().terrainHold && ids.every(id => {
      const p = m.peds.entity(id);
      return p?.alpha > 240 && p.view.hasHitSpheres && !p.collisionWait;
    });
  }, ids);
  await page.mouse.move(700, 450);
  await page.mouse.down({ button: 'right' });
  try {
    await page.waitForFunction(() => (window as any).__game.weapons().aiming);
    const expected = await page.evaluate(ids => {
      const g = (window as any).__game, m = g.missionForProfiling(), crowd = g.pedestrians(), w = g.weapons();
      const at = g.sim.player.position, facing = Math.PI;
      g.render().yaw = 0;
      g.sim.player.heading = facing;
      for (const [index, angle, distance] of [[0, -.84, 1.03], [1, 1.18, .83]]) {
        const ped = m.peds.entity(ids[index]), heading = facing + angle;
        const position = { x: at.x + Math.sin(heading) * distance, y: at.y, z: at.z + Math.cos(heading) * distance };
        m.runtime.world.freezePedPosition(ids[index], true);
        Object.assign(ped, { health: 100, armour: 0, defendMult: 1, decisionMaker: 6, down: 0, stagger: 0 });
        Object.assign(ped.actor.player, { position, previous: { ...position }, heading: heading + Math.PI });
        const center = { ...position, y: position.y + .9 };
        ped.body.setTranslation(center, true);
        ped.body.setNextKinematicTranslation(center);
      }
      const turn = (heading: number) => Math.atan2(Math.sin(heading - facing), Math.cos(heading - facing));
      const swing = w.onMeleeSwing, strike = w.resolveStrike, damage = crowd.damageCollider, step = g.sim.step;
      const record: { start: number | null; impact: number | null; followThrough: number | null; hits: number[] } =
        g.aimedPunch = { start: null, impact: null, followThrough: null, hits: [] };
      w.onMeleeSwing = (...args: unknown[]) => {
        record.start = turn(g.sim.player.heading);
        swing?.(...args);
      };
      w.resolveStrike = function (...args: unknown[]) {
        record.impact = turn(g.sim.player.heading);
        return strike.apply(this, args);
      };
      g.sim.step = function (...args: unknown[]) {
        const result = step.apply(this, args);
        if (record.impact !== null && record.followThrough === null) record.followThrough = turn(g.sim.player.heading);
        return result;
      };
      crowd.damageCollider = function (...args: unknown[]) {
        const result = damage.apply(this, args);
        if (result) record.hits.push(args[0] as number);
        return result;
      };
      return { handle: m.peds.entity(ids[0]).collider.handle };
    }, ids);
    await page.waitForFunction(ids => {
      const g = (window as any).__game, m = g.missionForProfiling();
      const cached = g.pedestrians().playerPedScanner.entities;
      return ids.every(id => cached.includes(m.peds.entity(id)));
    }, ids);
    await page.keyboard.press('ControlLeft');
    await page.waitForFunction(() => (window as any).__game.aimedPunch.followThrough !== null);
    const record = await page.evaluate(() => (window as any).__game.aimedPunch);
    expect.soft(Math.abs(record.start)).toBeLessThan(.05);
    expect.soft(record.impact).toBeCloseTo(-.84, 2);
    expect.soft(record.followThrough).toBeCloseTo(-.84, 2);
    expect(record.hits).toEqual([expected.handle]);
    await page.screenshot({ path: testInfo.outputPath('aimed-punch-contact.png') });
  } finally {
    await page.mouse.up({ button: 'right' });
  }
});

for (const { walk, weapon, clip, damage } of [
  { walk: true, weapon: 0, clip: 'fighta_1', damage: 6 },
  { walk: false, weapon: 0, clip: 'fighta_m', damage: 5 },
  { walk: false, weapon: 14, clip: 'fighta_m', damage: 5 },
]) test(`${walk ? 'walking' : 'running'} with weapon ${weapon} uses ${clip}`, async ({ page }, testInfo) => {
  if (weapon) {
    await page.keyboard.press('Backquote');
    await page.locator(`[data-weapon="${weapon}"]`).click();
  }
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return g.weapons().ready && !g.state().terrainHold;
  });
  if (walk) await page.keyboard.down('AltLeft');
  await page.keyboard.down('KeyW');
  try {
    await page.waitForFunction(walk => {
      const sim = (window as any).__game.sim;
      return walk ? sim.player.speed > .8 && sim.footMove === 'still' : sim.footMove === 'run';
    }, walk);
    await page.keyboard.press('ControlLeft');
    await page.waitForFunction(() => (window as any).__game.weapons().strike);
    const swing = await page.evaluate(() => {
      const g = (window as any).__game, { strike } = g.weapons();
      return { clip: g.render().nativeCharacter.reactionName, weapon: strike.weapon, damage: strike.damage };
    });
    await page.screenshot({ path: testInfo.outputPath('melee-in-motion.png') });
    expect(swing).toEqual({ clip, weapon, damage });
  } finally {
    await page.keyboard.up('KeyW');
    if (walk) await page.keyboard.up('AltLeft');
  }
});

for (const transition of ['stops', 'switches to walking'] as const) test(`a punch is a jab when CJ ${transition} in the same frame`, async ({ page }) => {
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return g.weapons().ready && !g.state().terrainHold;
  });
  await page.keyboard.down('KeyW');
  try {
    await page.waitForFunction(() => (window as any).__game.sim.footMove === 'run');
    await page.evaluate(transition => {
      const g = (window as any).__game, w = g.weapons(), swing = w.onMeleeSwing;
      w.onMeleeSwing = (weapon: unknown, move: unknown, combo: unknown) => {
        g.transitionPunch = { previousStep: g.sim.footMove, move };
        swing?.(weapon, move, combo);
      };
      // Deliver the movement change and attack in one input sample.
      const send = (type: string, code: string) => document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
      if (transition === 'stops') send('keyup', 'KeyW');
      else send('keydown', 'AltLeft');
      send('keydown', 'ControlLeft');
      send('keyup', 'ControlLeft');
    }, transition);
    await page.waitForFunction(() => (window as any).__game.transitionPunch);
    expect(await page.evaluate(() => (window as any).__game.transitionPunch)).toEqual({ previousStep: 'run', move: { kind: 'attack', stage: 0 } });
  } finally {
    await page.keyboard.up('KeyW');
    if (transition === 'switches to walking') await page.keyboard.up('AltLeft');
  }
});

test('flowers use the standard kick on a downed pedestrian and stay equipped', async ({ page }, testInfo) => {
  await page.keyboard.press('Backquote');
  await page.locator('[data-weapon="14"]').click();
  await page.waitForFunction(() => (window as any).__game.weapons().ready);
  const id = await page.evaluate(() => {
    const g = (window as any).__game, { position, heading } = g.sim.player;
    return g.missionForProfiling().peds.create(4, 'MALE01', { x: position.x + Math.sin(heading) * 1.1,
      y: -position.z - Math.cos(heading) * 1.1, z: position.y });
  });
  await page.waitForFunction(id => {
    const p = (window as any).__game.missionForProfiling().peds.entity(id);
    return p?.alpha > 240 && !p.collisionWait;
  }, id);
  await page.evaluate(id => {
    const g = (window as any).__game, m = g.missionForProfiling(), target = m.peds.entity(id);
    m.runtime.world.freezePedPosition(id, true);
    target.defendMult = 1;
    const {position,heading}=g.sim.player;
    const feet={...position,x:position.x+Math.sin(heading)*.82,z:position.z+Math.cos(heading)*.82};
    Object.assign(target.actor.player,{position:feet,heading:heading+Math.PI/2});
    g.pedestrians().scriptFall(target, 'ko_skid_front', 5000);
    const center={...feet,y:feet.y+.3};
    target.body.setTranslation(center,true);
    target.body.setNextKinematicTranslation(center);
    const weapons=g.weapons(), view=g.render().nativeCharacter, onSwing=weapons.onMeleeSwing;
    weapons.onMeleeSwing=(weapon:unknown,swing:unknown,combo:string)=>{
      onSwing?.(weapon,swing,combo);
      g.groundKick={clip:view.reactionName, selected:weapons.inventory.selected, combo,
        held:view.hand().children.some((object:any)=>object.userData.nativeModelRoot&&object.visible)};
    };
  }, id);
  await page.waitForFunction(id => {
    const g = (window as any).__game, target = g.missionForProfiling().peds.entity(id);
    const view = g.render().nativeCharacter;
    return !g.state().terrainHold && g.sim.player.grounded && !view.gettingHit
      && target.down > 0 && target.view.reactionName === 'ko_skid_front' && target.view.reactionProgress >= .99
      && view.hand().children.some((object: any) => object.userData.nativeModelRoot && object.visible);
  }, id);
  await page.keyboard.press('ControlLeft');
  await expect.poll(() => page.evaluate(() => (window as any).__game.groundKick), { timeout: 5000 })
    .toEqual({ clip: 'fighta_g', selected: 14, combo: 'UNARMED', held: true });
  await expect.poll(() => page.evaluate(id => (window as any).__game.missionForProfiling().peds.entity(id).health, id),
    { timeout: 5000 }).toBe(25);
  await page.screenshot({ path: testInfo.outputPath('standard-ground-kick.png') });
});

for (const reloading of [false, true]) test(reloading ? 'a boxing trainer hits CJ during a reload' : 'CJ tracks the boxing trainer during a frontal hit', async ({ page }, testInfo) => {
  const trainer = await page.evaluate(reloading => {
    const g = (window as any).__game, player = g.sim.player, p = player.position, h = player.heading;
    const side = reloading ? 3 : 0;
    return g.missionForProfiling().peds.create(4, 'MALE01', {
      x: p.x + Math.sin(h) + Math.cos(h) * side, y: -p.z - Math.cos(h) + Math.sin(h) * side, z: p.y,
    });
  }, reloading);
  await page.waitForFunction(h => (window as any).__game.missionForProfiling().peds.entity(h)?.view.hasHitSpheres, trainer);
  await page.evaluate(h => {
    const host = (window as any).__game.missionForProfiling().runtime.world;
    host.freezePedPosition(h, true);
    host.givePedMeleeAttack(h, 5, 6);
  }, trainer);
  await page.waitForFunction(h => {
    const g = (window as any).__game, ped = g.missionForProfiling().peds.entity(h);
    return ped.alpha > 240 && ped.view.hasReaction('fightb_1') && !g.state().terrainHold;
  }, trainer);
  if (reloading) {
    await page.keyboard.press('Backquote');
    await page.locator('[data-weapon="31"]').click();
    await page.waitForFunction(() => (window as any).__game.weapons().ready);
    await page.evaluate(() => { (window as any).__game.weapons().inventory.ammo.get(31).clip = 1; });
    await page.keyboard.press('ControlLeft');
    await page.waitForFunction(() => (window as any).__game.state().nativeCharacter.reload?.name === 'rifle_load');
  }
  const hit = await page.evaluate(({ h, reloading }) => {
    const g = (window as any).__game, crowd = g.pedestrians(), p = g.missionForProfiling().peds.entity(h), player = g.sim.player;
    if (reloading) {
      const view = g.render().nativeCharacter, binding = view.reactions.get('rifle_load');
      const sample = binding.sample, afterRender = g.render().afterRender;
      const observed = g.boxingReload = { hitFrames: 0, reloadSamplesDuringHit: 0 };
      binding.sample = function (...args: unknown[]) {
        if (view.gettingHit) observed.reloadSamplesDuringHit++;
        return sample.apply(this, args);
      };
      g.render().afterRender = () => {
        afterRender?.();
        if (view.reactionName === 'hitb_1') observed.hitFrames++;
      };
    } else {
      const render = g.render(), view = render.nativeCharacter, afterRender = render.afterRender;
      const target = player.heading + .9;
      const observed = g.boxingTracking = { relocated: false, closest: Math.PI, target };
      render.afterRender = () => {
        afterRender?.();
        if (view.reactionName !== 'hitb_1') return;
        if (!observed.relocated) {
          const { x, y, z } = player.position;
          crowd.placeScriptedPed(p, { x: x + 2 * Math.sin(target), y, z: z + 2 * Math.cos(target), groundPending: false });
          observed.relocated = true;
        }
        const delta = player.heading - target;
        observed.closest = Math.min(observed.closest, Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))));
      };
    }
    const x = Math.sin(player.heading), z = Math.cos(player.heading), health = player.health;
    p.actor.player.position = { x: player.position.x + x, y: player.position.y, z: player.position.z + z };
    p.actor.player.heading = Math.atan2(-x, -z);
    const meleeRandom = crowd.meleeRandom;
    crowd.meleeRandom = () => .25;
    try {
      for (let step = 0; step < 30 && player.health === health; step++) crowd.stepBrawl(p, undefined, 1 / 60);
    } finally {
      crowd.meleeRandom = meleeRandom;
    }
    return { attack: p.view.reactionName, damage: health - player.health, reloadLeft: g.weapons().inventory.reloading };
  }, { h: trainer, reloading });
  expect(hit.attack).toBe('fightb_1');
  expect(hit.damage).toBeGreaterThan(0);
  await page.waitForFunction(() => (window as any).__game.render().nativeCharacter.reactionName?.startsWith('hit'));
  expect(await page.evaluate(() => (window as any).__game.render().nativeCharacter.reactionName)).toBe('hitb_1');
  await page.screenshot({ path: testInfo.outputPath('boxing-hit.png') });
  if (reloading) {
    expect(hit.reloadLeft).toBeGreaterThan(0);
    await page.waitForFunction(() => {
      const g = (window as any).__game;
      return g.boxingReload.hitFrames > 0 && !g.render().nativeCharacter.gettingHit && g.weapons().inventory.reloading === 0;
    });
    expect.soft(await page.evaluate(() => (window as any).__game.boxingReload.reloadSamplesDuringHit)).toBe(0);
    expect(await page.evaluate(() => (window as any).__game.weapons().inventory.ammo.get(31).clip)).toBe(50);
  } else {
    await page.waitForFunction(() => (window as any).__game.boxingTracking.relocated);
    await page.waitForFunction(() => !(window as any).__game.render().nativeCharacter.gettingHit);
    const tracking = await page.evaluate(() => (window as any).__game.boxingTracking);
    expect(tracking.closest, JSON.stringify(tracking)).toBeLessThan(.12);
  }
});

for (const { style, swing, angle, clip, floored } of [
  { style: 4, swing: 'fighta_3', angle: 0, clip: 'hita_3', floored: false },
  { style: 5, swing: 'fightb_3', angle: 0, clip: 'hitb_3', floored: true },
  { style: 5, swing: 'fightb_3', angle: Math.PI / 2, clip: 'hit_l', floored: false },
  { style: 5, swing: 'fightb_3', angle: Math.PI, clip: 'hit_behind', floored: false },
]) test(`NPC combo finishes with ${clip}`, async ({ page }, testInfo) => {
  const trainer = await page.evaluate(() => {
    const g = (window as any).__game, p = g.sim.player.position;
    return g.missionForProfiling().peds.create(4, 'MALE01', { x: p.x, y: -p.z - 1, z: p.y });
  });
  await page.waitForFunction(h => (window as any).__game.missionForProfiling().peds.entity(h)?.view.hasHitSpheres, trainer);
  await page.evaluate(({ trainer, style }) => {
    const host = (window as any).__game.missionForProfiling().runtime.world;
    host.freezePedPosition(trainer, true);
    host.givePedMeleeAttack(trainer, style, 6);
  }, { trainer, style });
  await page.waitForFunction(({ trainer, swing }) => {
    const g = (window as any).__game, p = g.missionForProfiling().peds.entity(trainer);
    return p.alpha > 240 && p.view.hasReaction(swing) && !g.state().terrainHold;
  }, { trainer, swing });
  const blows = await page.evaluate(({ trainer, angle }) => {
    const g = (window as any).__game, crowd = g.pedestrians(), p = g.missionForProfiling().peds.entity(trainer), player = g.sim.player;
    const x = Math.sin(player.heading + angle), z = Math.cos(player.heading + angle);
    crowd.placeScriptedPed(p, { x: player.position.x + x, y: player.position.y, z: player.position.z + z, groundPending: false });
    p.actor.player.heading = Math.atan2(-x, -z);
    p.attackMult = 1;
    const meleeRandom = crowd.meleeRandom;
    crowd.meleeRandom = () => .25;
    try {
      for (let frame = 0; frame < 180 && g.sim.damageEvents.length < 3; frame++) crowd.stepBrawl(p, undefined, 1 / 60);
    } finally {
      crowd.meleeRandom = meleeRandom;
    }
    return { moves: g.sim.damageEvents.map((event: any) => event.fight?.move), heading: player.heading };
  }, { trainer, angle });
  expect(blows.moves).toEqual([0, 1, 2]);
  await page.waitForFunction(() => !(window as any).__game.sim.damageEvents.length);
  const response = await page.evaluate(() => {
    const g = (window as any).__game;
    return { clip: g.render().nativeCharacter.reactionName, floored: g.sim.knockdown > 0 };
  });
  await page.screenshot({ path: testInfo.outputPath('boxing-finisher.png') });
  expect(response).toEqual({ clip, floored });
  if (angle !== 0) {
    await page.waitForFunction(() => !(window as any).__game.render().nativeCharacter.gettingHit);
    const heading = await page.evaluate(() => (window as any).__game.sim.player.heading);
    expect(heading).toBeCloseTo(blows.heading);
  }
});

for (const { side, clip } of [{ side: 1, clip: 'hit_l' }, { side: -1, clip: 'hit_r' }]) {
  test(`an off-center player punch makes the pedestrian play ${clip}`, async ({ page }, testInfo) => {
    await page.waitForFunction(() => (window as any).__game.weapons().ready);
    const id = await page.evaluate(side => {
      const g = (window as any).__game, { position, heading } = g.sim.player;
      const x = position.x + Math.sin(heading) * 1.1 + Math.cos(heading) * .46 * side;
      const z = position.z + Math.cos(heading) * 1.1 - Math.sin(heading) * .46 * side;
      return g.missionForProfiling().peds.create(4, 'MALE01', { x, y: -z, z: position.y });
    }, side);
    await page.waitForFunction(id => {
      const target = (window as any).__game.missionForProfiling().peds.entity(id);
      return target?.alpha > 240 && !target.collisionWait;
    }, id);
    await page.evaluate(({ id, side }) => {
      const g = (window as any).__game, mission = g.missionForProfiling(), target = mission.peds.entity(id);
      mission.runtime.world.freezePedPosition(id, true);
      target.actor.player.heading = g.sim.player.heading + Math.PI - .6 * side;
      target.decisionMaker = 6;
      target.defendMult = 1;
      const crowd = g.pedestrians(), damage = crowd.damageCollider;
      crowd.damageCollider = function (handle: number, ...args: unknown[]) {
        if (handle === target.collider.handle) {
          const from = g.sim.player.position, victim = target.actor.player, at = victim.position;
          const yaw = Math.atan2(from.x - at.x, from.z - at.z), delta = yaw - victim.heading;
          g.offCenterPunch = { angle: Math.atan2(Math.sin(delta), Math.cos(delta)), attacker: { ...from }, victim: { ...at }, facing: victim.heading };
        }
        return damage.call(this, handle, ...args);
      };
    }, { id, side });
    await page.keyboard.press('ControlLeft');
    await page.waitForFunction(id => (window as any).__game.missionForProfiling().peds.entity(id)?.health < 100, id);
    const hit = await page.evaluate(id => {
      const g = (window as any).__game;
      return { clip: g.missionForProfiling().peds.entity(id).view.reactionName, contact: g.offCenterPunch };
    }, id);
    await page.screenshot({ path: testInfo.outputPath('off-center-punch.png') });
    expect(Math.abs(hit.contact.angle), JSON.stringify(hit.contact)).toBeGreaterThan(Math.PI / 4);
    expect(hit.clip, JSON.stringify(hit.contact)).toBe(clip);
  });
}
