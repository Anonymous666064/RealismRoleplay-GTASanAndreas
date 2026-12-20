import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, test, vi } from 'vitest';
import { Simulation } from '../src/simulation/Simulation';
import { WorldPedestrians } from '../src/simulation/WorldPedestrians';
import { WeaponSystem } from '../src/weapons/WeaponSystem';
import { meleeSphereContact, meleeStrikeProbes, groundMeleeTargetWithinReach } from '../src/combat/meleeContact';
import { NATIVE_MELEE_COMBOS } from '../src/simulation/nativeMelee';
import { readWeaponData } from '../src/weapons/weaponData';

const data = readWeaponData(new TextDecoder('windows-1252').decode(readFileSync('public/play/world/files/data/weapon.dat')));
const origin = { x: 0, y: 0, z: 0 };
const forward = { x: 0, y: 0, z: 1 };
const camera = { origin: { ...origin, y: 1.3 }, direction: forward };
beforeAll(async () => RAPIER.init());

test('the ground search uses the target axes and narrows along the forward axis for a ducking victim', () => {
  expect(groundMeleeTargetWithinReach(0, 1.4, 0, .4, true, false)).toBe(true);
  expect(groundMeleeTargetWithinReach(0, 1.4, Math.PI / 2, .4, true, false)).toBe(false);
  expect(groundMeleeTargetWithinReach(0, 1.2, 0, .4, false, true)).toBe(false);
  expect(groundMeleeTargetWithinReach(0, 1, 0, .4, false, true)).toBe(true);
  expect(groundMeleeTargetWithinReach(0, 1, 0, .4, false, false)).toBe(false);
});

test('the extended ground strike checks a second sphere along the attack direction', () => {
  const target = [{center: { x: 1.5, y: .16, z: 0 }, radius: .18, piece: 3}];
  const contact = (heading: number, stage: typeof NATIVE_MELEE_COMBOS.UNARMED.ground) =>
    meleeSphereContact(meleeStrikeProbes(origin, heading, stage), stage.radius, target);
  expect(contact(Math.PI / 2, NATIVE_MELEE_COMBOS.UNARMED.ground)).toBeUndefined();
  expect(contact(Math.PI / 2, NATIVE_MELEE_COMBOS.BBALLBAT.ground)).toEqual(target[0].center);
  expect(contact(0, NATIVE_MELEE_COMBOS.BBALLBAT.ground)).toBeUndefined();
});

test('a moving strike leads by the displacement of the current step', () => {
  const moving = NATIVE_MELEE_COMBOS.UNARMED.moving;
  const [first, second] = meleeStrikeProbes(origin, Math.PI / 2, moving, { x: .08, y: .02, z: -.04 });
  expect(first.x).toBeCloseTo(.78, 6);
  expect(first.y).toBeCloseTo(1.52, 6);
  expect(first.z).toBeCloseTo(-.04, 6);
  expect(second.x - first.x).toBeCloseTo(.6, 6);
});

test.each([30, 60, 120])('a buffered swing preserves the first contact at %i Hz', hz => {
  const sim = new Simulation();
  const damageCollider = vi.fn((_handle: number, _damage: number) => true);
  const weapons = new WeaponSystem(sim, () => ({ damageCollider, targets: () => [], frighten() {} }), () => undefined);
  try {
    sim.player.position = { ...origin };
    sim.player.heading = 0;
    const target = sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6, .3).setTranslation(0, .9, 1.2));
    sim.world.step();
    weapons.inventory.installNative(data);
    weapons.meleeClips = () => ({ durations: { attacks: [.1, .9, .9] } });
    expect(weapons.fire(camera)).toBe(true);
    expect(weapons.fire(camera)).toBe(false);
    for (let frame = 0; frame < hz / 2; frame++) weapons.tick(1 / hz);
    expect(damageCollider.mock.calls.map(([handle, amount]) => [handle, amount])).toEqual([[target.handle, 6], [target.handle, 9]]);
  } finally {
    weapons.dispose();
    sim.dispose();
  }
});

test('each link of an aimed combo uses the body heading when the link starts', () => {
  const sim = new Simulation();
  const standingMeleeHeading = vi.fn((_feet, heading: number) => heading - .7);
  const weapons = new WeaponSystem(sim, () => ({ damageCollider: () => false, targets: () => [], frighten() {}, standingMeleeHeading }), () => undefined);
  try {
    sim.player.position = { ...origin };
    sim.player.heading = 0;
    weapons.installNative(data);
    weapons.aiming = true;
    expect(weapons.fire(camera, Math.PI / 2)).toBe(true);
    expect(weapons.meleeFacing()).toBeCloseTo(-.7);
    expect(weapons.fire(camera, Math.PI / 2)).toBe(false);
    sim.player.heading = -.7;
    for (let frame = 0; frame < 60 && standingMeleeHeading.mock.calls.length < 2; frame++) weapons.tick(1 / 60);
    expect(standingMeleeHeading.mock.calls.map(([, heading]) => heading)).toEqual([0, -.7]);
    expect(weapons.meleeFacing()).toBeCloseTo(-1.4);
    weapons.interruptMelee();
    expect(weapons.meleeFacing()).toBeUndefined();
  } finally {
    weapons.dispose();
    sim.dispose();
  }
});

test('switching weapons cancels the old swing and its buffered follow-up', () => {
  const sim = new Simulation();
  const damageCollider = vi.fn(() => true);
  const weapons = new WeaponSystem(sim, () => ({ damageCollider, targets: () => [], frighten() {} }), () => undefined);
  try {
    sim.player.position = { ...origin };
    sim.player.heading = 0;
    sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6, .3).setTranslation(0, .9, 1.2));
    sim.world.step();
    weapons.inventory.installNative(data);
    weapons.inventory.give(5, 1, false);
    weapons.fire(camera);
    weapons.fire(camera);
    weapons.inventory.select(5);
    weapons.tick(.2);
    expect(damageCollider).not.toHaveBeenCalled();
    expect(weapons.fightStance).toBe(false);
  } finally {
    weapons.dispose();
    sim.dispose();
  }
});

test.each([true, false])('a walking punch uses the player position at contact (approaching: %s)', approaching => {
  const sim = new Simulation();
  const damageCollider = vi.fn(() => true);
  const weapons = new WeaponSystem(sim, () => ({ damageCollider, targets: () => [], frighten() {} }), () => undefined);
  try {
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10, .5, 10).setTranslation(0, -.5, 0));
    sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6, .3).setTranslation(0, .9, approaching ? 1.48 : 1.22));
    sim.respawn = { ...origin, y: .025 };
    sim.resetPlayer();
    sim.world.step();
    sim.player.grounded = true;
    sim.player.heading = 0;
    weapons.inventory.installNative(data);
    expect(weapons.fire(camera)).toBe(true);
    const step = 1 / 60;
    for (let frame = 0; frame < 12; frame++) {
      weapons.tick(step);
      sim.step(step, { x: 0, y: approaching ? 1 : -1, walk: true, sprint: false, jump: false, cameraYaw: Math.PI, facing: 0,
        animationMotionSpace: 'world', animationMotion: { x: 0, z: (approaching ? 1 : -1) * 1.55 * step } });
    }
    expect(sim.player.position.z).toBeCloseTo(approaching ? .31 : -.31, 2);
    expect(damageCollider).toHaveBeenCalledTimes(approaching ? 1 : 0);
  } finally {
    weapons.dispose();
    sim.dispose();
  }
});

test.each([0, 14])('a running attack with weapon %i lands on the standard moving hit frame', id => {
  const sim = new Simulation();
  const damage = vi.fn(() => true);
  const weapons = new WeaponSystem(sim, () => ({ damageCollider: damage, targets: () => [], frighten() {} }), () => undefined);
  try {
    sim.player.position = { ...origin };
    sim.player.previous = { ...origin };
    sim.player.heading = 0;
    sim.footMove = 'run';
    const target = sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6, .3).setTranslation(0, .9, 1.2));
    sim.world.step();
    weapons.installNative(data);
    weapons.inventory.select(id);
    expect(weapons.fire(camera)).toBe(true);
    for (let step = 0; step < 13; step++) weapons.tick(1 / 60);
    expect(damage).not.toHaveBeenCalled();
    weapons.tick(1 / 30);
    expect(damage).toHaveBeenCalledOnce();
    expect(damage).toHaveBeenCalledWith(target.handle, 5, forward, 'melee', expect.objectContaining({
      weapon: id, fight: expect.objectContaining({ move: 4, combo: 'UNARMED' })
    }));
  } finally {
    weapons.dispose();
    sim.dispose();
  }
});

test.each(['open', 'wall', 'out of reach', 'held trigger', 'reload'] as const)('a gun butt uses the aimed facing and rechecks contact (%s)', scenario => {
  const sim = new Simulation();
  const position = { x: .8, y: .9, z: 0 };
  const feet = { ...position, y: 0 };
  const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(position.x, position.y, position.z));
  const collider = sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6, .3), body);
  const ped = { health: 100, down: 0, body, collider, actor: { player: { position: feet } }, view: {
    update() {}, headPosition: () => ({ ...position, y: position.y + .75 }),
    hitSpheres: () => [{ center: { ...position, y: position.y + .16 }, radius: .22, piece: 3 }],
  } };
  const damageCollider = vi.fn((handle: number) => handle === collider.handle);
  const crowd = Object.assign(Object.create(WorldPedestrians.prototype), {
    sim, people: [ped], playerPedScanner: { entities: [ped] }, bodyHandles: new Set([body.handle]),
    damageCollider, playerView: () => undefined, targets: () => [], frighten() {},
  });
  const weapons = new WeaponSystem(sim, () => crowd, () => undefined);
  const swing = vi.fn();
  weapons.onPistolWhip = swing;
  try {
    sim.player.position = { ...origin };
    sim.player.heading = 0;
    sim.world.step();
    weapons.installNative(data);
    weapons.inventory.give(22, 20);
    weapons.aiming = true;
    const reloading = scenario === 'reload';
    if (reloading) {
      weapons.inventory.ammo.get(22)!.clip = 1;
      expect(weapons.fire(camera)).toBe(true);
      weapons.tick(weapons.inventory.cooldown + 1 / 60);
      expect(weapons.inventory.reloading).toBeGreaterThan(0);
      expect(weapons.fire(camera, Math.PI / 2)).toBe(false);
      expect(swing).not.toHaveBeenCalled();
      weapons.tick(weapons.inventory.reloading + 1 / 60);
    }
    weapons.fireHeld = scenario === 'held trigger';
    expect(weapons.fire(camera, Math.PI / 2)).toBe(true);
    expect(swing).toHaveBeenCalledOnce();
    expect(weapons.inventory.shots).toBe(reloading ? 1 : 0);
    sim.player.heading = Math.PI / 2;
    if (scenario === 'wall') sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.05, 2, 2).setTranslation(.4, 1, 0));
    if (scenario === 'out of reach') {
      position.y = 3;
      feet.y = 2.1;
      body.setTranslation(position, true);
      body.setNextKinematicTranslation(position);
    }
    sim.world.step();
    weapons.tick(.25);
    const pedHits = damageCollider.mock.calls.filter(([handle]) => handle === collider.handle);
    expect(pedHits).toHaveLength(scenario === 'open' || scenario === 'held trigger' || reloading ? 1 : 0);
    if (scenario === 'held trigger') {
      weapons.tick(.25);
      expect(weapons.fire(camera, Math.PI / 2)).toBe(true);
      expect(weapons.inventory.shots).toBe(1);
      expect(swing).toHaveBeenCalledOnce();
    }
  } finally {
    weapons.dispose();
    sim.dispose();
  }
});

test.each(['open', 'wall', 'above', 'behind'] as const)('NPC punches use hit-frame contact (%s)', scenario => {
  const sim = new Simulation();
  const crowd = Object.assign(Object.create(WorldPedestrians.prototype), { sim, meleeRandom: () => .25 }) as any;
  const attacker = {
    actor: { player: { position: { ...origin }, heading: 0 } },
    meleeCooldown: 0,
    headingChange: 7.5,
    view: { playMeleeReaction: vi.fn(), reactionDuration: () => 1 },
  };
  const target = { x: 0, y: 0, z: 1.2 };
  const hit = vi.fn();
  try {
    sim.world.step();
    const step = () => crowd.stepFight(attacker, 'UNARMED', ['jab', 'cross', 'hook', 'stomp'], { position: target, body: sim.playerBody, reachable: true }, 1 / 60, hit);
    step();
    if (scenario === 'wall') {
      sim.world.createCollider(RAPIER.ColliderDesc.cuboid(2, 2, .08).setTranslation(0, 1, .6));
      sim.world.step();
    }
    if (scenario === 'above') target.y = 2.4;
    for (let frame = 0; frame < 8; frame++) step();
    if (scenario === 'behind') target.z = -1.2;
    for (let frame = 0; frame < 3; frame++) step();
    expect(hit).toHaveBeenCalledTimes(scenario === 'open' ? 1 : 0);
  } finally {
    sim.dispose();
  }
});
