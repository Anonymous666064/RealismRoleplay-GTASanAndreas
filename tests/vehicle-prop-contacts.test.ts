import RAPIER from '@dimforge/rapier3d-compat';
import {beforeAll,expect,test,vi} from 'vitest';
import {readVehiclePairs,resolveVehicleProps} from '../src/simulation/vehiclePropContacts';
import {newObjectState} from '../src/simulation/nativeObjectDamage';
beforeAll(async()=>{await RAPIER.init();});

/** A car at `speed` m/s into a loose prop of `mass`; the ObjectDamage calls resolveVehicleProps makes. */
function ram(speed:number,mass:number){
 const world=new RAPIER.World({x:0,y:0,z:0});
 const car=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,0,0));world.createCollider(RAPIER.ColliderDesc.cuboid(1,.5,.5).setMass(1500),car);
 const box=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(1.45,0,0));const boxCollider=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,.5,.5).setMass(mass),box);
 car.setLinvel({x:speed,y:0,z:0},true);world.step();
 const hits:number[]=[],prop={effect:20,colDamageMultiplier:1,uprootLimit:0,mass,turnMass:mass,elasticity:.1,state:newObjectState(),damaged:({damage}:{damage:number})=>{hits.push(damage);},uproot:()=>true};
 resolveVehicleProps({world,body:car,playerColliderHandle:-1,pre:{x:speed,y:0,z:0},preTurn:{x:0,y:0,z:0},mass:1500,turnMass:3000,occupied:false,wrecked:false,
  propFor:c=>c.handle===boxCollider.handle?prop as any:undefined});
 return hits;
}
test('a car running into a prop already knocked loose damages it past an intensity of 20 (ProcessCollisionSectorList)',()=>{
 // 100 mass at 30 m/s (0.6 units a frame): about 60 of impulse.
 const heavy=ram(30,100);expect(heavy).toHaveLength(1);expect(heavy[0]).toBeGreaterThan(20);
 // 10 mass at 20 m/s is about 4: below the gate, no damage.
 expect(ram(20,10)).toEqual([]);
});
import {carRollsOverProp,propSizePoint,vehicleOverPoint,resolveVehicleProps as resolve} from '../src/simulation/vehiclePropContacts';
// ProcessCollisionSectorList: a smashable prop the vehicle is over (its origin above the prop's size point, or the
// point under the vehicle's plane) takes a flat 50 when the contact itself did not pass the 20 gate.
test('a car resting on a smashable prop crushes it for a flat 50 a frame',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 const car=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,0,0));world.createCollider(RAPIER.ColliderDesc.cuboid(1,.5,.5).setMass(1500),car);
 const cone=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,-1,0));const coneCollider=world.createCollider(RAPIER.ColliderDesc.cuboid(.3,.5,.3).setMass(25),cone);
 world.step();
 const hits:number[]=[];
 const make=(boundsSize?:readonly [number,number,number])=>({effect:20,colDamageMultiplier:1,uprootLimit:0,mass:25,turnMass:50,elasticity:.1,state:newObjectState(),damaged:({damage}:{damage:number})=>{hits.push(damage);},uproot:()=>true,boundsSize});
 // The size taken as a point: 0.6 wide, 0.6 long and 0.5 tall from the cone's origin a unit under the car lands under the car's plane.
 const prop=make([.6,.6,.5]);
 resolve({world,body:car,playerColliderHandle:-1,pre:{x:0,y:0,z:0},preTurn:{x:0,y:0,z:0},mass:1500,turnMass:3000,occupied:false,wrecked:false,propFor:c=>c.handle===coneCollider.handle?prop as any:undefined});
 expect(hits).toEqual([50]);
 // A prop whose size point rises above the car (a tall one): no crush.
 hits.length=0;const tall=make([.6,.6,3]);
 resolve({world,body:car,playerColliderHandle:-1,pre:{x:0,y:0,z:0},preTurn:{x:0,y:0,z:0},mass:1500,turnMass:3000,occupied:false,wrecked:false,propFor:c=>c.handle===coneCollider.handle?tall as any:undefined});
 expect(hits).toEqual([]);
});
test('SpecialEntityPreCollisionStuff: a car over a small loose unsmashable prop ignores it; a bike or a smashable prop does not',()=>{
 const flat={x:0,y:0,z:0,w:1};
 // Native size (0.5, 0.5, 0.8) at a prop lying a unit under the car's origin: the size point is under the car.
 const point=propSizePoint({x:0,y:-1,z:0},flat,[.5,.5,.8]);expect(point.x).toBeCloseTo(.5,9);expect(point.y).toBeCloseTo(-.2,9);expect(point.z).toBeCloseTo(-.5,9);
 expect(vehicleOverPoint({x:0,y:0,z:0},flat,{x:.5,y:-.2,z:-.5})).toBe(true);
 expect(vehicleOverPoint({x:0,y:0,z:0},flat,{x:.5,y:.4,z:-.5})).toBe(false);
 const prop={position:{x:0,y:-1,z:0},rotation:flat,effect:1,boundsMax:[.25,.25,.8] as const,boundsSize:[.5,.5,.8] as const};
 expect(carRollsOverProp({position:{x:0,y:0,z:0},rotation:flat},prop)).toBe(true);
 expect(carRollsOverProp({position:{x:0,y:0,z:0},rotation:flat,bike:true},prop)).toBe(false);
 expect(carRollsOverProp({position:{x:0,y:0,z:0},rotation:flat},{...prop,effect:20})).toBe(false);
 expect(carRollsOverProp({position:{x:0,y:0,z:0},rotation:flat},{...prop,boundsMax:[.25,1.2,.8]})).toBe(false);
});
// The end of ApplyCollision's static-object branch: a smashed prop's impulse takes the car's speed, unless the car also
// hit something else closing (a wall), whose solver response stands. The other contacts are only read once a prop has
// gone, so a car on the road does not read every ground triangle's manifold each step.
test('a smashed prop takes the car\'s speed unless the car also hit a wall this step',()=>{
 const crash=(wall:boolean|'standalone')=>{
  const world=new RAPIER.World({x:0,y:-9.8,z:0});
  const ground=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,-1,0));world.createCollider(RAPIER.ColliderDesc.cuboid(20,.5,20),ground);
  const car=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());world.createCollider(RAPIER.ColliderDesc.cuboid(1,.5,.5).setMass(1500),car);
  const post=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(1.38,0,.6));const postCollider=world.createCollider(RAPIER.ColliderDesc.cuboid(.4,.4,.3).setMass(10),post);
  if(wall==='standalone')world.createCollider(RAPIER.ColliderDesc.cuboid(.4,.5,.3).setTranslation(1.38,0,-.6));
  else if(wall)world.createCollider(RAPIER.ColliderDesc.cuboid(.4,.5,.3),world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(1.38,0,-.6)));
  car.setLinvel({x:30,y:0,z:0},true);world.step();
  const solver={...car.linvel()},prop={effect:20,colDamageMultiplier:1,uprootLimit:0,mass:10,turnMass:10,elasticity:.1,state:newObjectState(),damaged:()=>{},uproot:()=>true};
  const out=resolveVehicleProps({world,body:car,playerColliderHandle:-1,pre:{x:30,y:0,z:0},preTurn:{x:0,y:0,z:0},mass:1500,turnMass:3000,occupied:false,wrecked:false,propFor:c=>c.handle===postCollider.handle?prop as any:undefined});
  const after={...car.linvel()};world.free();return {out,solver,after};
 };
 const alone=crash(false),walled=crash(true);
 expect(alone.out.smashed).toBe(1);expect(walled.out.smashed).toBe(1);
 expect([...alone.out.impactOverrides?.values()??[]]).toEqual([null]);
 expect([...walled.out.impactOverrides?.values()??[]]).toEqual([null]);
 expect(alone.after).not.toEqual(alone.solver);
 expect(walled.after).toEqual(walled.solver);
 const separate=crash('standalone');
 expect(separate.out.smashed).toBe(1);
 expect(separate.after).toEqual(separate.solver);
});

test('uprooting a light prop replaces the static hit with its two-body intensity',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const car=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
  const nose=world.createCollider(RAPIER.ColliderDesc.ball(1).setMass(1500),car);
  const post=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(1.25,0,0));
  const postCollider=world.createCollider(RAPIER.ColliderDesc.ball(.3),post);
  const pre={x:30,y:0,z:0};
  car.setLinvel(pre,true);world.step();
  let solverIntensity=0;world.contactPair(nose,postCollider,m=>{solverIntensity=m.contactImpulse(0)/50;});
  const prop={effect:0,colDamageMultiplier:1,uprootLimit:100,mass:10,turnMass:10,elasticity:.1,state:newObjectState(),damaged:()=>{},
   uproot:(move:RAPIER.Vector,turn:RAPIER.Vector)=>{
    post.setBodyType(RAPIER.RigidBodyType.Dynamic,true);post.setLinvel(move,true);post.setAngvel(turn,true);return true;
   }};
  const out=resolve({world,body:car,playerColliderHandle:-1,pre,preTurn:{x:0,y:0,z:0},mass:1500,turnMass:3000,occupied:false,wrecked:false,
   propFor:c=>c.handle===postCollider.handle?prop:undefined});
  expect(out.uprooted).toBe(1);
  expect(solverIntensity).toBeGreaterThan(100);
  const impact=out.impactOverrides?.get(post.handle);
  expect(impact?.other).toBe(postCollider);
  expect(impact?.collider).toBe(nose);
  expect(impact?.normal.x).toBeCloseTo(-1);
  expect(impact?.intensity).toBeGreaterThan(0);
  expect(impact?.intensity).toBeLessThan(25);
  expect(car.linvel().x).toBeGreaterThan(29);
 }finally{world.free();}
});

test('one vehicle scan keeps each contact on its own collider and clears disabled bodies',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
  const pairs:(readonly [RAPIER.Collider,RAPIER.Collider])[]=[];
  const expected=[-1,1].map(x=>{
   const wheel=world.createCollider(RAPIER.ColliderDesc.ball(.5).setTranslation(x,0,0),body);
   const ground=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,.5,.5).setTranslation(x,-.95,0));
   return [wheel.handle,ground.handle];
  });
  world.step();
  let reads=0;
  const count=body.numColliders.bind(body);
  body.numColliders=()=>{reads++;return count();};
  readVehiclePairs(world,body,pairs);
  expect(reads).toBe(1);
  expect(pairs.map(([wheel,ground])=>[wheel.handle,ground.handle])).toEqual(expected);
  body.setEnabled(false);
  readVehiclePairs(world,body,pairs);
  expect(pairs).toEqual([]);
  expect(reads).toBe(1);
 }finally{world.free();}
});

test('ordinary road contacts do not read the body pose again to resolve absent props',()=>{
 const world=new RAPIER.World({x:0,y:-9.8,z:0});
 try{
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
  const base=world.createCollider(RAPIER.ColliderDesc.cuboid(1,.5,.5).setMass(100),body);
  const road=world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10),world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,-1,0)));
  world.step();
  const reads=[vi.spyOn(body,'translation'),vi.spyOn(body,'rotation'),vi.spyOn(body,'worldCom')];
  const input={world,body,playerColliderHandle:-1,pre:{x:8,y:0,z:0},preTurn:{x:0,y:0,z:0},mass:100,turnMass:50,occupied:true,wrecked:false,
   pairs:[[base,road]] as const,propFor:()=>undefined};
  for(let i=0;i<120;i++)resolveVehicleProps(input);
  for(const read of reads)expect(read).not.toHaveBeenCalled();
 }finally{world.free();}
});

test.each([10,100])('a %i kg prop that comes loose uses its own two-body intensity for follow-up damage',mass=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const car=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
  world.createCollider(RAPIER.ColliderDesc.ball(1).setMass(1500),car);
  const post=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(1.25,0,0));
  world.createCollider(RAPIER.ColliderDesc.ball(.3).setMass(mass),post);
  const pre={x:30,y:0,z:0};
  car.setLinvel(pre,true);world.step();
  let lookups=0;
  const hits:number[]=[];
  const prop={effect:1,colDamageMultiplier:.01,uprootLimit:100,mass,turnMass:mass,elasticity:.05,state:newObjectState(),
   damaged:({damage}:{damage:number})=>hits.push(damage),
   uproot:()=>{post.setBodyType(RAPIER.RigidBodyType.Dynamic,true);return true;}};
  const out=resolveVehicleProps({world,body:car,playerColliderHandle:-1,pre,preTurn:{x:0,y:0,z:0},mass:1500,turnMass:3000,occupied:true,wrecked:false,
   propFor:()=>{lookups++;return prop;}});
  expect(out.uprooted).toBe(1);
  expect(hits[0]).toBeCloseTo(945,2);
  expect.soft(hits).toHaveLength(mass===10?1:2);
  if(mass===100)expect.soft(hits[1]).toBeCloseTo(1.05*.6*1500*mass/(1500+mass),2);
  expect(lookups).toBe(1);
 }finally{world.free();}
});
