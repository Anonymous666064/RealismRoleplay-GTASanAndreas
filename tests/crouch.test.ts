import { afterEach, beforeAll, expect, test } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Simulation, type Controls } from './helpers/groundedSimulation';
let sim: Simulation;
const idle: Controls = { x: 0, y: 0, sprint: false, jump: false, cameraYaw: 0 };
beforeAll(async () => { await RAPIER.init(); });
afterEach(() => sim?.dispose());
function advance(seconds: number, controls = idle) { for (let i = 0; i < seconds * 60; i++) sim.step(1 / 60, controls); }

test('crouching preserves foot height, limits movement and prevents sprint/jump', () => {
  sim = new Simulation(); advance(0.5); const start = { ...sim.player.position };
  sim.toggleCrouch(); advance(0.2);
  expect(sim.player.crouched).toBe(true); expect(Math.abs(sim.player.position.y - start.y)).toBeLessThan(0.025);
  advance(1, { ...idle, y: 1, sprint: true, jump: true });
  expect(sim.player.speed).toBeCloseTo(3.74, 1); expect(sim.player.stamina).toBe(sim.playerSprintCapacity());
  // Walking crouched uses up the character controller's 0.025 skin above the floor, and a few millimetres more.
  expect(Math.abs(sim.player.position.y - start.y)).toBeLessThan(0.03); expect(sim.player.grounded).toBe(true);
  sim.toggleCrouch(); advance(0.2); expect(sim.player.crouched).toBe(false);
  expect(Math.abs(sim.player.position.y - start.y)).toBeLessThan(0.03);
});

test('a low overhang permits crouched traversal but blocks standing until clear', () => {
  sim = new Simulation(); advance(0.5);
  const p = sim.player.position;
  // 1.4 m clearance above the floor surface (y = 0) admits the 1.3 m crouched capsule, but not standing.
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.15, 1).setTranslation(p.x, 1.55, p.z - 2));
  // Walk (Alt) for the standing check: native run (5.7 m/s) would slam the
  // wall harder than the authored 3.7 the original clearance was tuned for.
  advance(0.8, { ...idle, y: 1, walk: true });
  expect(sim.player.position.z).toBeGreaterThan(p.z - 1);
  sim.toggleCrouch(); advance(0.4, { ...idle, y: 1 }); advance(0.2);
  expect(sim.player.position.z).toBeLessThan(p.z - 1.0);
  expect(sim.toggleCrouch()).toContain('not enough room'); expect(sim.player.crouched).toBe(true);
  advance(1.7, { ...idle, y: 1 });
  expect(sim.toggleCrouch()).toBe(''); expect(sim.player.crouched).toBe(false);
});

test('stance changes update the query collider before the next movement sweep',()=>{
  sim=new Simulation();advance(.5);expect(sim.player.grounded).toBe(true);
  for(let i=0;i<10;i++){
    const feet=sim.player.position.y;
    sim.toggleCrouch();expect(sim.player.crouched).toBe(true);
    expect(sim.playerCollider.translation()).toEqual(sim.playerBody.translation());
    advance(1/60);expect(sim.player.grounded).toBe(true);
    sim.toggleCrouch();expect(sim.player.crouched).toBe(false);
    expect(sim.playerCollider.translation()).toEqual(sim.playerBody.translation());
    advance(1/60);expect(sim.player.grounded).toBe(true);expect(Math.abs(sim.player.position.y-feet)).toBeLessThan(.001);
  }
});

test('placing a player updates the current stance, next physics pose and interpolation origin together', () => {
  sim = new Simulation();
  for (const crouched of [false, true]) {
    if (crouched) expect(sim.setCrouched(true)).toBe(true);
    const y = crouched ? 4 : 6;
    sim.placePlayerFeet(12, y, -15);
    expect(sim.player.position).toEqual({ x: 12, y, z: -15 });
    expect(sim.player.previous).toEqual(sim.player.position);
    expect(sim.player.previous).not.toBe(sim.player.position);
    for (const p of [sim.playerBody.translation(), sim.playerBody.nextTranslation(), sim.playerCollider.translation()]) {
      expect(p.x).toBe(12);
      expect(p.y).toBeCloseTo(y + (crouched ? .65 : .9), 5);
      expect(p.z).toBe(-15);
    }
  }
});

test.each(['fixed','moving'])('CJ can stand through a %s trigger volume',kind=>{
 sim=new Simulation();advance(.5);
 expect(sim.setCrouched(true)).toBe(true);
 const p=sim.player.position;
 const body=sim.world.createRigidBody((kind==='fixed'?RAPIER.RigidBodyDesc.fixed():RAPIER.RigidBodyDesc.kinematicPositionBased()).setTranslation(p.x,p.y+1.6,p.z));
 sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1,.1,1).setSensor(true),body);
 advance(.1);
 expect(sim.setCrouched(false)).toBe(true);
});
