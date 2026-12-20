import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Simulation } from '../src/simulation/Simulation';
import { PED_SOLVER_GROUPS } from '../src/simulation/solverGroups';
import { characterMovement, shiftedCharacterCenter } from '../src/simulation/characterMovement';
let sim: Simulation;
beforeAll(async () => RAPIER.init());
afterEach(() => sim?.dispose());
const controls = { x: 0, y: 0, cameraYaw: 0, sprint: false, jump: false, handbrake: false };
function setup(floor: 'mesh' | 'box' | 'heightfield' = 'mesh') {
  sim = new Simulation(); sim.respawn = { x: 0, y: .03, z: 0 }; sim.resetPlayer();
  const shape = floor === 'box' ? RAPIER.ColliderDesc.cuboid(20,.5,20).setTranslation(0,-.5,0)
    : floor === 'heightfield' ? RAPIER.ColliderDesc.heightfield(4,4,new Float32Array(25),{x:40,y:1,z:40})
    : RAPIER.ColliderDesc.trimesh(new Float32Array([-20,0,-20,-20,0,20,20,0,20,20,0,-20]),new Uint32Array([0,1,2,0,2,3]));
  sim.world.createCollider(shape); sim.world.step();
}
function advance(steps: number, x = 0, z = 2/60) {
  for (let i=0; i<steps; i++) sim.step(1/60, {...controls, animationMotion:{x,z}});
}
test.each(['mesh','box','heightfield'] as const)('preserves a six-meter diagonal root path on a %s floor', floor => {
  setup(floor); advance(180,1/60);
  expect(Math.abs(sim.player.position.x-3)).toBeLessThan(.02);
  expect(Math.abs(sim.player.position.z-6)).toBeLessThan(.02);
  expect(sim.player.grounded).toBe(true);
});
test('clears a low step and returns to the lower floor after the edge', () => {
  setup(); sim.world.createCollider(RAPIER.ColliderDesc.cuboid(2,.1,1).setTranslation(0,.1,2)); sim.world.step();
  advance(60); expect(sim.player.position.z).toBeGreaterThan(1.7); expect(sim.player.position.y).toBeGreaterThan(.15);
  advance(90); expect(sim.player.position.z).toBeGreaterThan(4.5); expect(sim.player.position.y).toBeCloseTo(0,1); expect(sim.player.grounded).toBe(true);
});
test('climbs and descends a walkable ramp while remaining supported', () => {
  setup();
  sim.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array([-2,0,1,-2,1,3,2,1,3,2,0,1]),new Uint32Array([0,1,2,0,2,3]))); sim.world.step();
  advance(70); expect(sim.player.position.z).toBeGreaterThan(1.7); expect(sim.player.position.y).toBeGreaterThan(.3); expect(sim.player.grounded).toBe(true);
  advance(70,0,-2/60); expect(sim.player.position.z).toBeLessThan(.5); expect(sim.player.position.y).toBeCloseTo(0,1); expect(sim.player.grounded).toBe(true);
});
test('jump rises and lands without losing horizontal travel', () => {
  setup(); advance(10,0,0);
  let highest = 0;
  for(let i=0;i<100;i++) { sim.step(1/60,{...controls,jump:i===0,animationMotion:{x:0,z:2/60}}); highest=Math.max(highest,sim.player.position.y); }
  // CTaskSimpleJump::Launch: 8.5 / 70 units per frame up against 0.008 gravity, about 0.87 above the start.
  expect(highest).toBeGreaterThan(.8); expect(highest).toBeLessThan(.95); expect(sim.player.grounded).toBe(true); expect(sim.player.position.z).toBeGreaterThan(3.2);
});
test('a ceiling within reach of the raised col spheres blocks the jump (CheckIfJumpBlocked)', () => {
  setup(); sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.1,10).setTranslation(0,2.4,0)); sim.world.step(); advance(10,0,0);
  let highest = 0;
  for(let i=0;i<60;i++) { sim.step(1/60,{...controls,jump:i===0}); highest=Math.max(highest,sim.player.position.y); }
  expect(highest).toBeLessThan(.05); expect(sim.player.grounded).toBe(true);
});
test('a ledge ahead at head height makes a climb jump that plays CLIMB_jump in the air until it ends', () => {
  setup(); sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1,.15,.3).setTranslation(0,1.85,.72)); sim.world.step(); advance(10,0,0); sim.player.heading = 0;
  sim.climbDurations = { CLIMB_jump: .5 } as typeof sim.climbDurations;
  sim.step(1/60,{...controls,jump:true});
  const seen: number[] = [];
  for(let i=0;i<45&&!sim.player.grounded;i++){ if(sim.climbJumpSeconds!==undefined) seen.push(sim.climbJumpSeconds); sim.step(1/60,controls); }
  expect(seen.length).toBeGreaterThan(20); expect(seen[0]).toBeLessThan(.05);
  expect(seen.every((t,i)=>i===0||t>seen[i-1])).toBe(true); expect(Math.max(...seen)).toBeLessThanOrEqual(.5);
});
test('a blocked jump runs CTaskSimpleHitHead: HIT_WALL plays and the player stands still until it ends', () => {
  setup(); sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.1,10).setTranslation(0,2.4,0)); sim.world.step(); advance(10,0,0);
  let played = 0; sim.onHitHead = () => { played++; return .5; };
  sim.step(1/60,{...controls,jump:true});
  expect(played).toBe(1); expect(sim.hitHead).toBeCloseTo(.5, 5);
  const start = { ...sim.player.position };
  for(let i=0;i<20;i++) sim.step(1/60,{...controls,y:-1});
  expect(Math.hypot(sim.player.position.x-start.x,sim.player.position.z-start.z)).toBeLessThan(.01);
  for(let i=0;i<30;i++) sim.step(1/60,{...controls,y:-1});
  expect(sim.hitHead).toBe(0); expect(Math.hypot(sim.player.position.x-start.x,sim.player.position.z-start.z)).toBeGreaterThan(.1);
});
test('a standing jump leaves along the heading at 0.1 units per frame', () => {
  setup(); advance(10,0,0); sim.player.heading = 0;
  for(let i=0;i<60&&(i===0||!sim.player.grounded);i++) sim.step(1/60,{...controls,jump:i===0});
  // 5 m/s for the ~0.6 s flight.
  expect(sim.player.position.z).toBeGreaterThan(2.6); expect(sim.player.position.z).toBeLessThan(3.2); expect(Math.abs(sim.player.position.x)).toBeLessThan(.01);
});
test('an open canopy glides toward the heading with a capped descent', () => {
  setup(); sim.step(1/60,{...controls,jump:true});
  sim.step(1/60,{x:0,y:-1,cameraYaw:0,sprint:false,jump:false,parachute:true});
  const z0=sim.player.position.z;
  for(let i=0;i<110;i++)sim.step(1/60,{x:0,y:-1,cameraYaw:0,sprint:false,jump:false,parachute:true});
  expect(sim.player.position.z-z0).toBeGreaterThan(2);
  expect(sim.player.verticalSpeed).toBeGreaterThanOrEqual(-3.01);
  expect(sim.player.health).toBe(100);
});
test('a steep hillside slides instead of sticking halfway up', () => {
  setup();
  // 56° ramp: rise 3 over a 2-unit run, far past the 45° climb limit.
  sim.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array([-2,0,1,-2,3,3,2,3,3,2,0,1]),new Uint32Array([0,1,2,0,2,3]))); sim.world.step();
  advance(60); expect(sim.player.position.z).toBeLessThan(1.5); expect(sim.player.position.y).toBeLessThan(1.0);
});
test('query restores collider and body transforms before the world integration', () => {
  setup(); const collider = sim.playerCollider.translation(), body = sim.playerBody.translation(), local = sim.playerCollider.translationWrtParent();
  const resolved = characterMovement(sim.character,sim.playerCollider,{x:.1,y:-.1,z:.2});
  expect(resolved.movement.x).toBeGreaterThan(.09);
  expect(sim.playerCollider.translation()).toEqual(collider); expect(sim.playerCollider.translationWrtParent()).toEqual(local); expect(sim.playerBody.translation()).toEqual(body);
});
test.each([[.1,0],[.58,4]])('grounded travel of %s m only queries collider poses between substeps', (x,poses) => {
  setup('box'); advance(10,0,0);
  const start=sim.playerCollider.translation();
  const translation=vi.spyOn(sim.playerCollider,'translation');
  const setTranslation=vi.spyOn(sim.playerCollider,'setTranslation');
  const result=characterMovement(sim.character,sim.playerCollider,{x,y:-.08,z:0},undefined,false);
  expect(result.grounded).toBe(true);
  expect(result.movement).toEqual({x:expect.closeTo(x,5),y:expect.closeTo(0,3),z:expect.closeTo(0,5)});
  expect(translation).toHaveBeenCalledTimes(poses);
  expect(setTranslation).toHaveBeenCalledTimes(poses);
  expect(sim.playerCollider.translation()).toEqual(start);
});

test.each([.12,.36])('skipping contact details preserves a blocked %s meter movement', x => {
  setup('box');
  const wall = sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.1,2,2).setTranslation(.45,1,0));
  sim.world.step();
  const desired = {x,y:-.1,z:0};
  const inspect = vi.spyOn(sim.character, 'numComputedCollisions');
  const withHits = characterMovement(sim.character,sim.playerCollider,desired);
  expect(withHits.hits.has(wall.handle)).toBe(true);
  inspect.mockClear();
  const withoutHits = characterMovement(sim.character,sim.playerCollider,desired,undefined,false);
  expect(withoutHits).toEqual({...withHits,hits:new Set()});
  expect(inspect).not.toHaveBeenCalled();
});

test('restores the temporary collider pose even when the vertical query fails', () => {
  setup(); const start = sim.playerCollider.translation();
  const compute = sim.character.computeColliderMovement.bind(sim.character);
  vi.spyOn(sim.character, 'computeColliderMovement').mockImplementationOnce(compute).mockImplementationOnce(() => { throw new Error('query failed'); });
  expect(() => characterMovement(sim.character,sim.playerCollider,{x:.1,y:-.1,z:.2})).toThrow('query failed');
  expect(sim.playerCollider.translation()).toEqual(start);
});
test('adrenaline keeps a sprint from spending stamina for 20 s (HandleSprintEnergy)', () => {
  setup(); sim.world.createCollider(RAPIER.ColliderDesc.cuboid(400,.5,400).setTranslation(0,-.5,0)); sim.world.step(); advance(10,0,0);
  sim.player.adrenaline = 20;
  for(let i=0;i<60*5;i++) sim.step(1/60,{...controls,y:-1,sprint:true});
  expect(sim.player.stamina).toBe(sim.playerSprintCapacity()); expect(sim.player.adrenaline).toBeCloseTo(15, 3);
  for(let i=0;i<60*16;i++) sim.step(1/60,{...controls,y:-1,sprint:true});
  expect(sim.player.adrenaline).toBe(0); expect(sim.player.stamina).toBeLessThan(sim.playerSprintCapacity());
});

test('a long fall below the spawn height lands; leaving the world puts him back over the nearest path node', () => {
  setup('box');
  // Spawned 100 m up with the floor at 0: the old rule (30 m under the spawn) would have sent him back up mid-fall.
  sim.respawn = { x: 0, y: 100, z: 0 }; sim.resetPlayer();
  // Safe (MAKE_PLAYER_SAFE): the landing past 0.6 units a frame is 500 damage (landingDamage), and Wasted would respawn
  // him up there.
  sim.playerCanBeDamaged = false;
  let lowest = 100;
  for (let i = 0; i < 400; i++) { sim.step(1 / 50, controls); lowest = Math.min(lowest, sim.player.position.y); }
  sim.playerCanBeDamaged = true;
  expect(lowest).toBeLessThan(70);
  expect(sim.player.position.y).toBeLessThan(1);
  expect(sim.player.grounded).toBe(true);
  // Through the floor and out of the world: CWorld::RemoveFallenPeds puts him 2 units over the nearest pedestrian
  // node, speed reset, health and armour as they were.
  sim.nearestPedNode = () => ({ x: 3, y: 0, z: 4 });
  sim.player.health = 40; sim.player.armour = 20;
  sim.playerBody.setTranslation({ x: 0, y: -150, z: 0 }, true); sim.playerBody.setNextKinematicTranslation({ x: 0, y: -150, z: 0 }); sim.playerCollider.setTranslation({ x: 0, y: -150, z: 0 });
  sim.step(1 / 50, controls);
  expect(sim.player.position).toMatchObject({ x: 3, y: 2, z: 4 });
  expect([sim.player.health, sim.player.armour, sim.player.verticalSpeed]).toEqual([40, 20, 0]);
  // With no node loaded he waits at -95.
  sim.nearestPedNode = () => undefined;
  sim.playerBody.setTranslation({ x: 0, y: -150, z: 0 }, true); sim.playerBody.setNextKinematicTranslation({ x: 0, y: -150, z: 0 }); sim.playerCollider.setTranslation({ x: 0, y: -150, z: 0 });
  sim.step(1 / 50, controls);
  expect(sim.player.position.y).toBe(-95);
});

test('the game weekday starts on Thursday and rolls over at midnight like CClock', () => {
  setup(); const clock = sim;
  expect(clock.weekDay).toBe(4);
  clock.timeMinutes = 23 * 60 + 50;
  clock.advanceClock(5);
  expect(clock.weekDay).toBe(4);
  clock.advanceClock(10);
  expect(clock.timeMinutes).toBe(5);
  expect(clock.weekDay).toBe(5);
  clock.advanceClock(3 * 1440);
  expect(clock.weekDay).toBe(1);
  clock.advanceClock(1440 * 7);
  expect(clock.weekDay).toBe(1);
});
test('a dead CJ in the water floats just under the surface instead of sinking (CPed::ProcessBuoyancy)', () => {
  setup('box');
  // A deep pool: water at 10 over the floor at 0, the body put in at 5.
  sim.player.position = { x: 0, y: 5, z: 0 }; sim.playerBody.setTranslation({ x: 0, y: 5.9, z: 0 }, true); sim.player.health = 0;
  for (let i = 0; i < 240; i++) sim.step(1/60, { ...controls, swimWater: 10 });
  const origin = sim.player.position.y + 1;
  // pedFloatDepth(false) = 1.9 / 1.8 - 1: the origin rests 0.056 under the surface.
  expect(origin).toBeGreaterThan(9.8); expect(origin).toBeLessThan(10);
});
test('a canopy opened after a long freefall lands with no FALL_COLLAPSE or knockdown', () => {
  setup('box');
  // Dropped from 200 units: past the knockdown speed within a couple of seconds.
  sim.player.position = { x: 0, y: 200, z: 0 }; sim.playerBody.setTranslation({ x: 0, y: 200.9, z: 0 }, true); sim.player.grounded = false;
  for (let i = 0; i < 150; i++) sim.step(1/60, { ...controls });
  expect(sim.fall.falling).toBe(true); expect(sim.fall.minVz).toBeLessThan(-.4 * 50);
  let landing: string | undefined;
  for (let i = 0; i < 6000 && !sim.player.grounded; i++) { sim.step(1/60, { ...controls, parachute: true }); landing ??= sim.fallLanding; }
  expect(sim.player.grounded).toBe(true); expect(landing).toBeUndefined();
});
test('a teleport lands no fall speed, jump momentum or knockdown with CJ (CPed::Teleport)', () => {
  setup('box');
  sim.player.verticalSpeed = -40; sim.player.jumpMomentum = { x: 5, z: 3 }; sim.collisionPush = { x: 2, z: 0 }; sim.knockdown = 2; sim.knockdownGetUp = 1;
  let flushed = 0; sim.onFlushPlayerTasks = () => flushed++;
  sim.flushPlayerTasks();
  sim.player.position = { x: 0, y: .03, z: 0 }; sim.playerBody.setTranslation({ x: 0, y: .93, z: 0 }, true);
  for (let i = 0; i < 10; i++) sim.step(1/60, { ...controls });
  expect(sim.player.health).toBe(100); expect(sim.knockdown).toBe(0); expect(flushed).toBe(1);
  expect(Math.abs(sim.player.position.x) + Math.abs(sim.player.position.z)).toBeLessThan(.05);
});
test('CJ rides a moving body he stands on, and a jump from it keeps its speed (CTaskSimpleJump::Launch)', () => {
  setup('box');
  // A floating deck (a truck bed) moving at 5 m/s along +x, its top at 1.
  const deck = sim.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, .75, 0).setGravityScale(0).setLinvel(5, 0, 0).lockRotations());
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(6, .25, 3).setDensity(1000), deck);
  sim.player.position = { x: 0, y: 1.02, z: 0 }; sim.playerBody.setTranslation({ x: 0, y: 1.92, z: 0 }, true);
  for (let i = 0; i < 10; i++) { deck.setLinvel({ x: 5, y: 0, z: 0 }, true); sim.step(1/60, { ...controls }); }
  const x0 = sim.player.position.x, d0 = deck.translation().x;
  for (let i = 0; i < 30; i++) { deck.setLinvel({ x: 5, y: 0, z: 0 }, true); sim.step(1/60, { ...controls }); }
  // Half a second at 5 m/s: he keeps his place on the deck.
  expect(sim.player.position.x - x0).toBeGreaterThan(2); expect(Math.abs((sim.player.position.x - x0) - (deck.translation().x - d0))).toBeLessThan(.3);
  deck.setLinvel({ x: 5, y: 0, z: 0 }, true); sim.step(1/60, { ...controls, jump: true });
  expect(sim.player.jumpMomentum.x).toBeGreaterThan(4);
});

test('a walker cannot carry a stationary player away from a scripted counter', () => {
  setup('box'); advance(10,0,0);
  const walker = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(.65,.92,0));
  sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6,.3).setSolverGroups(PED_SOLVER_GROUPS),walker);
  const start = sim.player.position.x;
  const pedBodies = new Set([walker.handle]);
  for (let i = 1; i <= 30; i++) {
    walker.setNextKinematicTranslation({x:.65-i/60,y:.92,z:0});
    sim.step(1/60,{...controls,pedBodies});
  }
  expect(sim.player.position.x).toBeCloseTo(start,4);
  expect(sim.player.grounded).toBe(true);
});

test('a scripted walk still collides with the person ahead during an interaction', () => {
  setup('box'); advance(10,0,0);
  const walker = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(1,.92,0));
  sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6,.3).setSolverGroups(PED_SOLVER_GROUPS),walker);
  const pedBodies = new Set([walker.handle]);
  for (let i = 0; i < 30; i++) {
    sim.step(1/60,{...controls,pedBodies,animationMotion:{x:2/60,z:0}});
  }
  expect(sim.player.position.x).toBeGreaterThan(.25);
  expect(sim.player.position.x).toBeLessThan(.42);
  expect(sim.player.grounded).toBe(true);
});

test('a streamed floor correction keeps the player, collider and velocity in sync',()=>{
 setup('box');advance(20,0,0);
 const before=sim.playerVelocity(),floor=sim.player.position.y+.075;
 sim.world.createCollider(RAPIER.ColliderDesc.cuboid(5,.25,5).setTranslation(0,floor-.25,0));
 sim.alignToStreamedFloor(floor);
 expect(sim.playerVelocity().y).toBeCloseTo(before.y,6);
 expect(sim.playerBody.translation().y).toBeCloseTo(floor+.9,5);
 expect(sim.playerCollider.translation().y).toBeCloseTo(floor+.9,5);
 expect(sim.player.position.y).toBe(floor);
 advance(20);
 expect(sim.player.grounded).toBe(true);
 expect(sim.player.position.y).toBeCloseTo(floor,1);
 expect(sim.player.position.z).toBeGreaterThan(.5);
});

// Reproduce the zero-distance flat-floor contacts observed in the MANSIO1 walk.
// Only the stalled result is injected. The second sweep goes through live Rapier geometry.
test.each(['floor','wall','ceiling'])('retrying a stalled walk keeps real %s collision', obstacle=>{
 setup('box');advance(10,0,0);
 if(obstacle==='wall')sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.1,2,2).setTranslation(.425,1,0));
 if(obstacle==='ceiling')sim.world.createCollider(RAPIER.ColliderDesc.cuboid(2,.1,2).setTranslation(0,1.951,0));
 sim.world.step();
 const k=sim.character,c=sim.playerCollider,start=c.translation(),body=sim.playerBody.translation();
 const original=k.computeColliderMovement.bind(k);
 vi.spyOn(k,'computeColliderMovement').mockImplementationOnce(()=>{}).mockImplementation(original);
 vi.spyOn(k,'computedMovement').mockReturnValueOnce({x:0,y:0,z:0});
 vi.spyOn(k,'computedGrounded').mockReturnValueOnce(true);
 vi.spyOn(k,'numComputedCollisions').mockReturnValueOnce(2);
 const floor={toi:0,normal1:{x:0,y:1,z:0}} as RAPIER.CharacterCollision;
 vi.spyOn(k,'computedCollision').mockReturnValueOnce(floor).mockReturnValueOnce(floor);
 const result=characterMovement(k,c,{x:.03,y:-.08,z:0},undefined,false);
 expect(result.grounded).toBe(true);
 if(obstacle==='wall')expect(result.movement.x).toBeLessThan(.001);
 else expect(result.movement.x).toBeCloseTo(.03,4);
 expect(Math.abs(result.movement.y)).toBeLessThan(.002);
 expect(c.translation()).toEqual(start);expect(sim.playerBody.translation()).toEqual(body);
});

test('a scripted corner placement stays exact while frozen and clears both faces on release',()=>{
  setup('box');
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.5,2,3).setTranslation(.6,1,0));
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(3,2,.5).setTranslation(0,1,.6));
  sim.world.step();
  sim.placePlayerFeet(0,.025,0);
  sim.playerFrozen=true;
  sim.pendingPedPlacement='feet';
  advance(3,0,0);
  expect(sim.player.position.x).toBe(0);
  expect(sim.player.position.z).toBe(0);
  sim.playerFrozen=false;
  advance(1,0,0);
  expect(sim.pendingPedPlacement).toBeUndefined();
  const {x,y,z}=sim.player.position;
  expect(x).toBeLessThan(-.2);
  expect(z).toBeCloseTo(x,3);
  expect(y).toBeCloseTo(.025,2);
  expect(Math.hypot(x,z)).toBeLessThan(.4);
  advance(8,0,0);
  expect(sim.player.grounded).toBe(true);
  expect(sim.player.position.x).toBeCloseTo(x,3);
});

test('scripted sideways recovery respects solid exits, ignored pairs, sensors and deep overlaps',()=>{
  setup('box');
  sim.placePlayerFeet(0,.025,0);
  const wall=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.5,2,3).setTranslation(.6,1,0));
  const exit=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.5,2,3).setTranslation(-.95,1,0));
  sim.world.step();
  const center=sim.playerBody.translation();
  const shift=(...ignored:number[])=>shiftedCharacterCenter(sim.world,sim.playerCollider,center,new Set(ignored));
  expect(shift()).toBeUndefined();
  expect(shift(exit.handle)?.x).toBeLessThan(-.2);
  expect(shift(wall.handle)).toBeUndefined();
  exit.setSensor(true);
  sim.world.step();
  expect(shift()?.x).toBeLessThan(-.2);
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1,2,1));
  sim.world.step();
  expect(shift()).toBeUndefined();
});

for(const floor of ['box','mesh','heightfield'] as const)for(const wall of [false,true])for(const mode of ['feet','origin'] as const){
 test.each([0,.002,.015,.021,.047,.12,.19,.3])(`a scripted ${mode} placement on ${floor} with wall=${wall} clears %s m of floor overlap on release`,depth=>{
  setup(floor);
  if(wall)sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.5,2,3).setTranslation(.6,1,0));
  sim.world.step();
  sim.placePlayerFeet(0,-depth,0);
  sim.pendingPedPlacement=mode;
  sim.playerFrozen=true;
  advance(3,0,0);
  expect(sim.player.position.y).toBeCloseTo(-depth,5);
  sim.playerFrozen=false;
  for(let i=0;i<30;i++){
   advance(1,0,0);
   expect(sim.player.position.y).toBeCloseTo(.025,2);
   expect(sim.player.position.x).toBeCloseTo(wall?-.3:0,2);
  }
  expect(sim.player.grounded).toBe(true);
 });
}

test('placement clearance follows a ramp normal and respects crouching, ignored pairs and ceilings',()=>{
 setup('box');
 const rotation=Math.atan(.25),normalY=Math.cos(rotation);
 const ramp=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(4,.5,4)
  .setTranslation(0,2-.5/normalY,0).setRotation({x:0,y:0,z:Math.sin(rotation/2),w:Math.cos(rotation/2)}));
 sim.world.step();
 sim.placePlayerFeet(0,1.95,0);
 const shift=(...ignore:number[])=>shiftedCharacterCenter(sim.world,sim.playerCollider,sim.playerBody.translation(),new Set(ignore));
 const standing=shift()!;
 expect(standing.y).toBeCloseTo(2+.6+.325/normalY,4);
 expect(shift(ramp.handle)).toBeUndefined();
 const ceiling=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(3,.2,3).setTranslation(0,3.95,0));
 sim.world.step();
 expect(shift()).toBeUndefined();
 ceiling.setSensor(true);
 expect(shift()).toEqual(standing);
 expect(sim.setCrouched(true)).toBe(true);
 expect(shift()!.y).toBeCloseTo(2+.35+.325/normalY,4);
 sim.placePlayerFeet(0,1.85,0);
 expect(shift()).toBeUndefined();
});

test('a stationary spray stance resists a closing pedestrian but still accepts a hit impulse', () => {
  setup('box'); advance(10,0,0);
  const walker = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(.65,.92,0));
  sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6,.3).setSolverGroups(PED_SOLVER_GROUPS),walker);
  const stance = {...controls,pedBodies:new Set([walker.handle]),animationMotion:{x:0,z:0}};
  const start = sim.player.position.x;
  for (let i=1;i<=20;i++) {
    walker.setNextKinematicTranslation({x:.65-i/60,y:.92,z:0});
    sim.step(1/60,stance);
  }
  expect(sim.player.position.x).toBeCloseTo(start,4);
  walker.setEnabled(false);
  sim.collisionPush={x:-2,z:0};
  sim.step(1/60,stance);
  expect(sim.player.position.x).toBeLessThan(start-.02);
});

test('a fallen pedestrian cannot trap the player against a doorway wall', () => {
  setup('box'); advance(10,0,0);
  // Separation measured at the interior exit after the street mission fight.
  const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(.072,.3,-.618));
  const fallen = sim.world.createCollider(RAPIER.ColliderDesc.capsule(.6,.3).setSolverGroups(PED_SOLVER_GROUPS),body);
  fallen.setShape(new RAPIER.Ball(.3));
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.1,2,3).setTranslation(-.425,1,0));
  sim.world.step();
  const pedBodies = new Set([body.handle]);
  for (let i=0;i<45;i++) sim.step(1/60,{...controls,pedBodies,animationMotion:{x:0,z:-2/60}});
  expect(sim.player.position.z).toBeLessThan(-1.4);
  expect(sim.player.grounded).toBe(true);
  expect(fallen.isEnabled()).toBe(true);
});

test('a jump against the closed Ocean Docks gate falls back to the pavement', () => {
  setup('box');
  // Gate transform and airborne capsule recorded at the RYDER2 entrance.
  const x = 2720.22119140625, z = 2404.01904296875;
  const gate = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(2720.623046875,13.98900032043457,2405.431884765625));
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.0777588039636612,4.213685989379883,1.3217685222625732)
    .setTranslation(.000732421875,.015358924865723,-.007080078125)
    .setRotation({x:-Math.SQRT1_2,y:0,z:0,w:Math.SQRT1_2}),gate);
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(x,11.96,z));
  sim.placePlayerFeet(x,13.918591499328613-.9,z);
  sim.player.grounded = false;
  sim.world.step();
  advance(45,0,0);
  expect(sim.player.grounded).toBe(true);
  expect(sim.player.position.y).toBeCloseTo(12.46,1);
  expect(sim.player.position.x).toBeCloseTo(x,2);
  advance(30,.04,0);
  expect(sim.player.position.x).toBeLessThan(x+.005);
  advance(30,-.04,0);
  expect(sim.player.position.x).toBeLessThan(x-1);
});
