import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('gang-war evacuation makes an existing civilian sprint but not a late arrival',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await stageGroveStreet(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return c.catalog&&c.nearestNode(g.sim.player.position);
 });
 const civilian=(offset:number)=>page.evaluate(async offset=>{
  const g=(window as any).__game,c=g.pedestrians(),q=g.sim.player.position;
  const roleModule='/src/ped/nativeAcquaintance.ts';
  const {nativePedType}=await import(/* @vite-ignore */ roleModule);
  const x=q.x+offset,y=g.groundAt(x,q.z,20);
  if(y===null)throw Error('No ground for the evacuation fixture');
  const p=await c.spawnScripted(0,{x,y:y+.025,z:q.z},0,false,nativePedType('CIVMALE'));
  if(!p)throw Error('Could not spawn civilian');
  c.giveOrder(p,{kind:'wander'});
  return p.id;
 },offset);
 const existing=await civilian(5);
 await page.waitForFunction(id=>{
  const c=(window as any).__game.pedestrians(),p=c.people.find((p:any)=>p.id===id);
  if(!p||!c.activeWanderer(p)||p.gait<p.walkSpeed*.5)return false;
  c.clearTheStreets();
  return true;
 },existing);
 const later=await civilian(-5);
 await expect.poll(()=>page.evaluate(({existing,later})=>{
  const c=(window as any).__game.pedestrians();
  const before=c.people.find((p:any)=>p.id===existing),after=c.people.find((p:any)=>p.id===later);
  return !!before&&!!after&&before.gait>before.runSpeed&&after.gait>after.walkSpeed*.5&&after.gait<=after.walkSpeed+.01;
 },{existing,later})).toBe(true);
});

test('a gang-war wave skips a blocked slot and rechecks the ground after loading weapons',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();
  const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
  const center={x:2490,y:12.55,z:1680};
  const block=(x:number)=>sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.7,1,.7).setTranslation(x,14.55,center.z));
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(300,.5,300).setTranslation(center.x,12,center.z));
  block(center.x+2.4);
  sim.respawn=center;sim.resetPlayer();sim.world.step();
  crowd.pedTargets=()=>({dealers:0,gangs:0,cops:0,other:0,gangStrengths:Array(10).fill(0)});
  const random=Math.random;
  try{
   for(let i=0;i<300&&!crowd.nearestNode(center);i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   if(!crowd.nearestNode(center))throw Error('No pedestrian path near the wave');
   const catalog=crowd.catalog,load=catalog.armedWith;
   const loads:number[]=[];
   catalog.armedWith=async function(type:number){
    loads.push(type);
    const weapon=await load.call(this,type);
    if(type===28){block(center.x);sim.world.step();}
    return weapon;
   };
   Math.random=()=>.5;
   const count=await crowd.spawnAttackWave(0,3,center,60,false,undefined,{player:{x:center.x,z:center.z+10}});
   return {count,loads,positions:crowd.people.filter((p:any)=>p.attackWave).map((p:any)=>p.actor.player.position)};
  }finally{Math.random=random;crowd.dispose();sim.dispose();}
 });
 expect(result.count).toBe(1);
 expect(result.loads).toEqual([28,25]);
 expect(result.positions).toHaveLength(1);
 expect(result.positions[0].x).toBeCloseTo(2487.6);
 expect(result.positions[0].y).toBeCloseTo(12.53);
 expect(result.positions[0].z).toBe(1680);
});

test('a gang war attack wave stands round a path node, armed and hostile, counts as overcome when down, and is released',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(300,.5,300).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1720};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
  crowd.pedTargets=()=>({dealers:0,gangs:0,cops:0,other:0,gangStrengths:Array(10).fill(0)});
  try{
   for(let i=0;i<300&&!crowd.snapshot().ready;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   for(let i=0;i<5;i++){crowd.update(performance.now());await new Promise(r=>setTimeout(r,60));}
   const before=crowd.people.length;
   const spawned=await crowd.spawnAttackWave(0,6,{x:2490,y:12.55,z:1680},60);
   const wave=crowd.people.filter((p:any)=>p.attackWave);
   const tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
   for(let i=0;i<10;i++)tick();
   const first={spawned,before,count:wave.length,gangs:[...new Set(wave.map((p:any)=>p.gang))],armed:wave.filter((p:any)=>p.weapon).length,accuracy:[...new Set(wave.map((p:any)=>p.gunAccuracy))],
    hostile:wave.filter((p:any)=>p.retaliate>0).length,spread:Math.max(...wave.map((p:any)=>Math.hypot(p.actor.player.position.x-2490,p.actor.player.position.z-1680))),overcome:crowd.attackWaveOvercome()};
   // Kill all but one and step him 50 units off: the wave counts as overcome.
   for(const p of wave.slice(1))crowd.damageCollider(p.collider.handle,1000,{x:0,z:1});
   for(let i=0;i<5;i++)tick();
   const last=wave[0];const far={x:2490,y:13.45,z:1780};last.actor.player.position={x:far.x,y:12.55,z:far.z};last.body.setTranslation(far,true);last.body.setNextKinematicTranslation(far);last.collider.setTranslation(far);
   const midway={living:wave.filter((p:any)=>p.health>0).length,overcome:crowd.attackWaveOvercome(),flags:wave.filter((p:any)=>p.attackWave).length};
   const released=crowd.releaseAttackWave(true);
   return {first,midway,released,after:{flags:crowd.people.filter((p:any)=>p.attackWave).length,retaliate:last.retaliate}};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.first.spawned).toBe(6);expect(result.first.count).toBe(6);expect(result.first.gangs).toEqual([0]);
 expect(result.first.armed).toBe(6);expect(result.first.accuracy).toEqual([60]);expect(result.first.hostile).toBe(6);
 expect(result.first.spread).toBeLessThan(12);expect(result.first.overcome).toBe(false);
 expect(result.midway.living).toBe(1);expect(result.midway.overcome).toBe(true);expect(result.midway.flags).toBe(1);
 expect(result.released).toBe(1);expect(result.after.flags).toBe(0);expect(result.after.retaliate).toBe(0);
});
