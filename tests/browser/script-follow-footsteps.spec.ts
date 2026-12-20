import {expect,test,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {deniseLowerHall} from './missionBot';

async function walkTo(page:Page,point:{x:number;y:number;z:number},precision=false){
 await page.evaluate(({point,precision})=>{
  const m=(window as any).__game.missionForProfiling();
  if(precision)m.world.givePlayerOrders([{kind:'goToPoint',...point,moveState:4,radius:.15,moveStateRadius:2,seconds:Infinity}],false,false,0);
  else m.runtime.world.givePedScriptedTask(1,{kind:'goStraightToCoord',...point,speed:4,time:-1},0);
 },{point,precision});
 await expect.poll(()=>page.evaluate(point=>{
  const {world}=(window as any).__game.missionForProfiling().runtime,p=world.pedPosition(1);
  return Math.hypot(p.x-point.x,p.y-point.y,p.z-point.z);
 },point),{timeout:15000,message:`Walk to ${point.x}, ${point.y}, ${point.z}`}).toBeLessThan(precision ? .25 : .8);
}

test('a scripted follower advances its sequence when the player dies',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const handle=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return m.peds.create(5,195,{...p,x:p.x+3});
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),handle);
 await page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians(),ped=m.peds.entity(h);
  crowd.giveSequence(ped,[
   {kind:'gotoPed',target:1,radius:1.4,seconds:Infinity,follow:true,footsteps:true},
   {kind:'standStill',seconds:Infinity},
  ],false);
 },handle);
 const progress=()=>page.evaluate(h=>{
  const g=(window as any).__game;
  return g.pedestrians().sequenceProgress(g.missionForProfiling().peds.entity(h));
 },handle);
 expect(await progress()).toBe(0);
 await page.evaluate(()=>{(window as any).__game.sim.player.health=0;});
 await expect.poll(progress,{timeout:2000}).toBe(1);
});

for(const obstacle of ['fixed wall','script object'] as const)test(`a scripted follower takes the leader’s route around a ${obstacle}`,async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async obstacle=>{
  const crowdPath='/src/simulation/WorldPedestrians.ts',simPath='/src/simulation/Simulation.ts',
   taskPath='/src/simulation/nativeScriptedPedTasks.ts',renderPath='/tests/fixtures/native-render-dependencies.ts';
  const [{WorldPedestrians},{Simulation},{scriptedPedOrder},{THREE,RAPIER}]=await Promise.all([
   import(/* @vite-ignore */crowdPath) as Promise<typeof import('../../src/simulation/WorldPedestrians')>,
   import(/* @vite-ignore */simPath) as Promise<typeof import('../../src/simulation/Simulation')>,
   import(/* @vite-ignore */taskPath) as Promise<typeof import('../../src/simulation/nativeScriptedPedTasks')>,
   import(/* @vite-ignore */renderPath) as Promise<typeof import('../fixtures/native-render-dependencies')>,
  ]);
  await RAPIER.init();
  const sim=new Simulation(),scene=new THREE.Scene();
  const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined);
  try{
   const x=2490,z=1680,feet=12.55;
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(20,.5,20).setTranslation(x,12,z));
   const wall=RAPIER.ColliderDesc.cuboid(.2,1.5,2);
   if(obstacle==='script object'){
    const body=sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x+1.5,14,z+2));
    const collider=sim.world.createCollider(wall,body);
    crowd.isScriptObjectCollider=handle=>handle===collider.handle;
   }else sim.world.createCollider(wall.setTranslation(x+1.5,14,z+2));
   sim.respawn={x,y:feet,z:z-8};sim.resetPlayer();
   const lead=(dx:number,dz:number)=>{sim.player.position={x:x+dx,y:feet,z:z+dz};};
   const follower=await crowd.spawnScripted('MALE01',{x,y:feet,z},0);
   if(!follower)throw new Error('Could not spawn the scripted follower');
   follower.areaCode=5;
   crowd.resolveScriptPed=handle=>handle===1?'player':undefined;
   const next=scriptedPedOrder({kind:'followFootsteps',target:1},{self:()=>({x,y:-z,z:feet}),ped:()=>({x,y:-z,z:feet})});
   if(!next)throw new Error('Could not build TASK_FOLLOW_FOOTSTEPS');
   const step=(frames:number)=>{for(let i=0;i<frames;i++){crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();}};
   lead(0,6);step(10);
   crowd.giveOrder(follower,next);step(153);
   // Give the follower a clear approach to the corner before sight of the leader is lost.
   lead(2.5,6);step(2);
   lead(3,2.5);step(360);
   const at=follower.actor.player.position;
   return {x:at.x-x,z:at.z-z};
  }finally{crowd.dispose();sim.dispose();}
 },obstacle);
 expect(result.x,JSON.stringify(result)).toBeGreaterThan(2);
 expect(result.z).toBeLessThan(4);
});

test('Denise follows CJ around the upstairs partition to the second escort box',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const ped=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),w=m.adapterRef;
  m.runtime.game.currentArea=5;
  w.setPedAreaVisible(1,5);
  w.setPedCoordinates(1,2344.54,-1176.87,1030.977);
  return m.peds.create(5,195,{x:2343.04,y:-1176.87,z:1032});
 });
 await page.waitForFunction(h=>{
  const g=(window as any).__game;
  return g.state().lighting.area===5&&g.sim.player.grounded&&g.missionForProfiling().peds.entity(h);
 },ped,{timeout:45000});
 await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling();
  m.adapterRef.setPedAreaVisible(h,5);
  m.runtime.world.givePedScriptedTask(h,{kind:'followFootsteps',target:1},0x0850);
 },ped);
 await walkTo(page,{x:2344.54,y:-1182.93,z:1032});
 await walkTo(page,{x:2344.29,y:-1183.18,z:1032});
 await walkTo(page,{x:2342.79,y:-1183.18,z:1032});
 await walkTo(page,{x:2342.795,y:-1184.971,z:1032});
 await expect.poll(()=>page.evaluate(h=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  const {x,y,z}=world.pedPosition(h);
  return Math.abs(x-2342.795)<=2&&Math.abs(y+1184.971)<=2&&z>=1030.469&&z<=1032.469;
 },ped),{timeout:15000}).toBe(true);
});

test('Denise follows CJ down the Burning Desire ramp and into the downstairs exit box',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const ped=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),w=m.adapterRef;
  m.runtime.game.currentArea=5;
  w.setPedAreaVisible(1,5);
  w.setPedCoordinates(1,2334.445,-1181.463,1030.98);
  return m.peds.create(5,195,{x:2336,y:-1182.65,z:1031.98});
 });
 await page.waitForFunction(h=>{
  const g=(window as any).__game;
  return g.state().lighting.area===5&&g.sim.player.grounded&&g.missionForProfiling().peds.entity(h);
 },ped,{timeout:45000});
 await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),world=m.runtime.world;
  m.adapterRef.setPedAreaVisible(h,5);
  world.givePedScriptedTask(h,{kind:'followFootsteps',target:1},0x0850);
 },ped);
 const walls=await page.evaluate(()=>{
  const {game}=(window as any).__game.missionForProfiling().runtime;
  return [
   game.objects.create('BREAK_WALL_2B',{x:2330.402,y:-1179.150,z:1030.550},{external:false,missionCleanup:false}).handle,
   game.objects.create('BREAK_WALL_3B',{x:2340.293,y:-1182.294,z:1026.957},{external:false,missionCleanup:false}).handle,
  ];
 });
 await page.waitForFunction(handles=>handles.every(h=>{
  const body=(window as any).__game.scriptObjectViews().bodyOf(h);
  return body?.isEnabled()&&body.numColliders()>0&&body.collider(0).isEnabled();
 }),walls,{timeout:45000});
 await walkTo(page,{x:2331.4,y:-1180.6,z:1032});
 await walkTo(page,{x:2331.4,y:-1178.55,z:1032});
 await walkTo(page,{x:2319.71,y:-1178.55,z:1032});
 await walkTo(page,{x:2319.71,y:-1187.2,z:1028.18});
 await expect.poll(()=>page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{world}=m.runtime;
  const cj=world.pedPosition(1),denise=world.pedPosition(h);
  const downhill=({x,y,z}:{x:number;y:number;z:number})=>Math.hypot(x-2319.71,y+1186.61)<1.8&&z<1028.9&&z>1027.5;
  return downhill(cj)&&downhill(denise)?'descended':JSON.stringify({cj,denise,blocked:m.peds.entity(h)?.blocked});
 },ped),{timeout:15000}).toBe('descended');
 await walkTo(page,{x:2325.71,y:-1187.2,z:1028.18});
 await walkTo(page,{x:2325.854,y:-1182.636,z:1027.98});
 await expect.poll(()=>page.evaluate(h=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  const {x,y,z}=world.pedPosition(h);
  return Math.abs(x-2325.854)<=2.5&&Math.abs(y+1182.636)<=2.5&&z>=1026.484&&z<=1028.484;
 },ped),{timeout:15000}).toBe(true);
 for(const point of deniseLowerHall)await walkTo(page,point,true);
 await expect.poll(()=>page.evaluate(h=>{
  const {world}=(window as any).__game.missionForProfiling().runtime,denise=world.pedPosition(h);
  return denise.x>=2344.220&&denise.x<=2349.831&&denise.y>=-1179.892&&denise.y<=-1171.664&&denise.z>=1025.577&&denise.z<=1028.184
   ?'exit box':JSON.stringify(denise);
 },ped),{timeout:15000}).toBe('exit box');
});

test('a restarted footsteps task reaches the player through the crack den doorway',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().player.grounded);
 const ped=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),w=m.adapterRef;
  m.runtime.game.currentArea=5;
  w.setPedAreaVisible(1,5);
  w.setPedCoordinates(1,325,1121,1082.9);
  return m.peds.create(25,'BALLAS1',{x:321.6,y:1126.3,z:1082.883});
 });
 await page.waitForFunction(h=>{
  const g=(window as any).__game,s=g.state();
  return s.lighting.area===5&&s.player.grounded&&g.missionForProfiling().peds.entity(h);
 },ped,{timeout:60000});
 await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling();
  m.adapterRef.setPedAreaVisible(h,5);
  m.runtime.world.givePedScriptedTask(h,{kind:'followFootsteps',target:1},0x0850);
 },ped);
 await expect.poll(()=>page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),at=m.adapterRef.pedPosition(h);
  return Math.hypot(at.x-325,at.y-1121);
 },ped),{timeout:30000}).toBeLessThan(2);
});

 test('a footsteps follower catches up on the Burning Desire upper landing',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  const ped=await page.evaluate(()=>{
   const m=(window as any).__game.missionForProfiling(),w=m.adapterRef;
   m.runtime.game.currentArea=5;
   w.setPedAreaVisible(1,5);
   w.setPedCoordinates(1,2340.8,-1181.2,1030.98);
   return m.peds.create(5,195,{x:2336.266,y:-1181.611,z:1032.327});
  });
  await page.waitForFunction(h=>{
   const g=(window as any).__game;
   return g.state().lighting.area===5&&g.sim.player.grounded&&g.missionForProfiling().peds.entity(h);
  },ped,{timeout:45000});
  await page.evaluate(h=>{
   const m=(window as any).__game.missionForProfiling();
   m.adapterRef.setPedAreaVisible(h,5);
   m.runtime.world.givePedScriptedTask(h,{kind:'followFootsteps',target:1},0x0850);
  },ped);
  await expect.poll(()=>page.evaluate(h=>{
   const g=(window as any).__game,m=g.missionForProfiling(),p=m.peds.entity(h);
   const from=p.actor.player.position,to=g.sim.player.position;
   return {near:Math.hypot(from.x-to.x,from.y-to.y,from.z-to.z)<2,
    from,to,blocked:p.blocked,sight:g.rayBetween({...from,y:from.y+1},{...to,y:to.y+1})};
  },ped),{timeout:15000}).toMatchObject({near:true});
 });
