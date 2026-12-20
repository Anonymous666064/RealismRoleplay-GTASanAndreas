import {test,expect} from '@playwright/test';
import {installTerrainReplyGate} from './terrainReplyGate';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('scripted transfers preserve the authored height and release as soon as the destination collision is ready',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const state=(window as any).__game.state();
  return state.player.grounded&&!state.terrainHold&&state.following?.pending===null;
 },undefined,{timeout:45000});
 const spots=[
  {x:2165.185,y:1692.317,z:9.82}, // CASINO6, fractionally below the loaded pavement.
  {x:2091.2,y:-1788,z:17}, // An explicit drop above the Idlewood pavement.
 ];
 for(const spot of spots){
  const transfer=await page.evaluate(spot=>new Promise(resolve=>{
   const g=(window as any).__game,world=g.missionForProfiling().runtime.world;
   const before=g.state().following.supportOverrides;
   world.setPedCoordinates(1,spot.x,spot.y,spot.z);
   const initial={hold:g.sceneForProfiling().terrainPause,grounded:g.sim.player.grounded};
   let retried=false;
   const started=performance.now();
   const sample=()=>{
    const state=g.sceneForProfiling();
    retried||=state.pendingFollowing;
    if(state.terrainPause&&performance.now()-started<30000){requestAnimationFrame(sample);return;}
    resolve({initial,retried,held:state.terrainPause,releasedHeight:g.sim.player.position.y,
     floor:g.groundAt(spot.x,-spot.y,spot.z+1),overrides:g.state().following.supportOverrides-before});
   };
   requestAnimationFrame(sample);
  }),spot);
  expect(transfer).toMatchObject({initial:{hold:true,grounded:false},retried:false,held:false,overrides:0});
  const pose=transfer as {releasedHeight:number;floor:number|null};
  expect(pose.releasedHeight).toBeCloseTo(spot.z,2);
  expect(pose.floor).not.toBeNull();
  await page.waitForFunction(({spot,floor})=>{
   const g=(window as any).__game,s=g.state(),p=s.player.position;
   return s.player.grounded&&Math.hypot(p.x-spot.x,p.z+spot.y)<1&&Math.abs(p.y-floor)<.15;
  },{spot,floor:pose.floor!},{timeout:20000});
 }
 expect(errors).toEqual([]);
});

test('a no-offset teleport keeps the model origin at the resolved ground while collision loads',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.player.grounded&&!s.terrainHold&&s.following?.pending===null;
 },undefined,{timeout:45000});

 const target={x:2091.2,y:-1788};
 const transfer=await page.evaluate(async({x,y})=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  const before=g.groundAt(x,-y,1000);
  w.freezePedPosition(1,true);
  w.setPedCoordinatesNoOffset(1,x,y,-100);
  const held=g.sceneForProfiling().terrainPause,initial=w.pedPosition(1),deadline=performance.now()+30000;
  while(g.sceneForProfiling().terrainPause&&performance.now()<deadline)await new Promise(requestAnimationFrame);
  const released=w.pedPosition(1),floor=g.groundAt(x,-y,1000);
  return {before,held,initial,released,floor,feet:g.sim.player.position.y,stillHeld:g.sceneForProfiling().terrainPause};
 },target);
 expect(transfer).toMatchObject({before:null,held:true,initial:{...target,z:20},stillHeld:false});
 expect(transfer.floor).not.toBeNull();
 expect(transfer.released.z).toBeCloseTo(transfer.floor,3);
 expect(transfer.feet).toBeCloseTo(transfer.floor-1,3);

 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.freezePedPosition(1,false));
 await page.waitForFunction(({x,y,floor})=>{
  const s=(window as any).__game.state(),p=s.player.position;
  return s.player.grounded&&Math.hypot(p.x-x,p.z+y)<1&&Math.abs(p.y-floor)<.15;
 },{...target,floor:transfer.floor},{timeout:12000});
});

test('a frozen mission pedestrian keeps the scripted origin and clears an overlapping floor on release',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 const target=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  const x=2502,y=-1687,floor=g.groundAt(x,-y,1000);
  const ped=m.peds.create(8,'FAM1',{x,y,z:floor});
  return {x,y,floor,ped};
 });
 expect(target.floor).not.toBeNull();
 await page.waitForFunction(handle=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(handle);
  return p&&!p.collisionWait;
 },target.ped,{timeout:30000});

 const initial=await page.evaluate(({x,y,floor,ped})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(ped,{kind:'standStill',time:10000},0x05ba);
  w.freezePedPosition(ped,true);
  w.setPedCoordinatesNoOffset(ped,x,y,floor);
  return w.pedPosition(ped);
 },target);
 expect(initial.z).toBeCloseTo(target.floor,4);
 await page.evaluate(async()=>{for(let frames=0;frames<5;frames++)await new Promise(requestAnimationFrame);});
 const held=await page.evaluate(handle=>{
  const m=(window as any).__game.missionForProfiling(),p=m.peds.entity(handle);
  return {origin:m.runtime.world.pedPosition(handle),frozen:p.frozen,order:p.order?.kind,usesDefaultOrder:p.order?.isDefault===true};
 },target.ped);
 expect(held).toMatchObject({frozen:true,order:'standStill',usesDefaultOrder:false});
 expect(held.origin.z).toBeCloseTo(target.floor,3);

 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.world.freezePedPosition(handle,false),target.ped);
 await expect.poll(()=>page.evaluate(({ped,floor})=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(ped);
  return Math.abs(p.actor.player.position.y-floor);
 },target),{timeout:6000}).toBeLessThan(.15);
 const retainedOrder=await page.evaluate(handle=>(window as any).__game.missionForProfiling().peds.entity(handle).order,target.ped);
 expect(retainedOrder.kind).toBe('standStill');
 expect(retainedOrder.isDefault).not.toBe(true);
});

test('a mission pedestrian resolves deferred ground at its new scene before settling',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.player.grounded&&!s.terrainHold&&s.following?.pending===null;
 },undefined,{timeout:45000});
 const ped=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return m.peds.create(8,'FAM1',{x:p.x+5,y:-p.z,z:p.y});
 });
 await page.waitForFunction(handle=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(handle);
  return p&&!p.collisionWait;
 },ped,{timeout:30000});

 const target={x:-2244.669,y:132.167};
 const pending=await page.evaluate(({ped,x,y})=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  const localGround=g.groundAt(x,-y,1000);
  w.freezePedPosition(ped,true);
  w.setPedCoordinatesNoOffset(ped,x,y,-100);
  w.setPedCoordinates(1,x+5,y,34.61828);
  return {localGround,origin:w.pedPosition(ped)};
 },{ped,...target});
 expect(pending).toEqual({localGround:null,origin:{...target,z:20}});
 await page.waitForFunction(({x,y})=>{
  const g=(window as any).__game;
  return !g.sceneForProfiling().terrainPause&&g.groundAt(x,-y,1000)>30;
 },target,{timeout:45000});
 const released=await page.evaluate(({ped,x,y})=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  const held=w.pedPosition(ped),floor=g.groundAt(x,-y,1000);
  w.freezePedPosition(ped,false);
  return {held,floor};
 },{ped,...target});
 expect(released.held.z).toBeCloseTo(20,3);
 await expect.poll(()=>page.evaluate(({ped,x,y,floor})=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(ped);
  const feet=p.actor.player.position;
  return !p.collisionWait&&Math.hypot(feet.x-x,feet.z+y)<.5&&Math.abs(feet.y-floor)<.15;
 },{ped,...target,floor:released.floor}),{timeout:12000}).toBe(true);

 // A later authored height replaces the previous destination even while the character is frozen.
 const replacement=await page.evaluate(async({ped,x,y,floor})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  w.freezePedPosition(ped,true);
  w.setPedCoordinatesNoOffset(ped,2502,-1687,-100);
  w.setPedCoordinates(ped,x,y,floor+.5);
  for(let frames=0;frames<5;frames++)await new Promise(requestAnimationFrame);
  return {origin:w.pedPosition(ped),waiting:!!m.peds.entity(ped).collisionWait};
 },{ped,...target,floor:released.floor});
 expect(replacement.waiting).toBe(false);
 expect(replacement.origin.z).toBeCloseTo(released.floor+1.5,3);
});

/** SET_CHAR_COORDINATES on the player to a place whose terrain is not streamed yet (INTRO2 and every mission warp):
 * the player waits where the script put him until the window comes in, and then stands on the ground there, rather
 * than falling for the jump allowance first and landing below it. */
test('a script teleport far away holds the player until the ground is in, and he stands on it',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 // In front of the Idlewood barber's, 430 units from Grove Street, at the door's step (12.66).
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2074,-1793.9,12.66));
 const player=()=>page.evaluate(()=>{const s=(window as any).__game.state();return {y:s.player.position.y,grounded:s.player.grounded,hold:s.terrainHold};});
 // Held where it was put while the window is on its way.
 expect((await player()).hold).toBe(true);expect((await player()).y).toBeCloseTo(12.66,2);
 const ground=()=>page.evaluate(()=>(window as any).__game.groundAt(2074,1793.9,20));
 await expect.poll(async()=>(await player()).hold===false&&(await ground())!==null,{timeout:200000,intervals:[1000]}).toBe(true);
 await page.waitForTimeout(3000);
 // On the ground under the point, not under it.
 const landed=await player(),under=await ground();
 expect(landed.grounded).toBe(true);expect(under).toBeGreaterThan(11.5);expect(Math.abs(landed.y-under)).toBeLessThan(.3);
 expect(errors).toEqual([]);
});

test('a mission car and bike settle on the actual terrain window after a remote CREATE_CAR',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const starts=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const spots=[{model:492,x:2074,y:-1793.9},{model:461,x:2070,y:-1793.9}];
  const handles=spots.map(({model,x,y})=>w.createCar(model,x,y,-100));
  await Promise.all(handles.map(handle=>m.vehicles.whenSettled(handle)));
  return spots.map(({x,y},i)=>({handle:handles[i],loaded:g.sim.collisionLoaded(x,-y),z:m.vehicles.positionOf(handles[i]).z,waiting:w.vehicleIsWaitingForWorldCollision(handles[i])}));
 });
 for(const vehicle of starts){expect(vehicle.loaded).toBe(false);expect(vehicle.waiting).toBe(true);expect(vehicle.z).toBeGreaterThanOrEqual(20);}
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2074,-1787,12.66));
 await page.waitForFunction(starts=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  return starts.every(({handle,z})=>{
   const p=m.vehicles.positionOf(handle),floor=g.groundAt(p.x,-p.y,1000);
   return g.sim.collisionLoaded(p.x,-p.y)&&!w.vehicleIsWaitingForWorldCollision(handle)&&floor!==null&&Math.abs(p.z-(floor+z-20))<1;
  });
 },starts,{timeout:90000});
 expect(errors).toEqual([]);
});

test('the rooftop tag corner releases a placed player before the SWEET1 camera window loads',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[],warnings:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.text().includes('installed without support confirmation'))warnings.push(m.text());});
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const target={x:2401.21,y:-1552.047,z:27.3};
 await page.evaluate(({x,y,z})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.freezePedPosition(1,true);w.setPedCoordinatesDontWarpGang(1,x,y,z);
 },target);
 await page.waitForFunction(()=>!(window as any).__game.sceneForProfiling().terrainPause);
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,s=g.sim,p=s.player.position,c=s.playerCollider;
  let depth=0;
  for(const [id,src] of g.terrainForProfiling().sources){
   if(src.modelName!=='blockk_lae2')continue;
   const hit=s.world.getCollider(id).contactShape(c.shape,s.playerBody.translation(),c.rotation(),0);
   if(hit)depth=Math.max(depth,-hit.distance);
  }
  return {x:p.x,y:-p.z,z:p.y,depth,grounded:s.player.grounded,tick:g.state().tick};
 });
 const frozen=await sample();
 expect(frozen.x).toBeCloseTo(target.x,3);expect(frozen.y).toBeCloseTo(target.y,3);
 expect(frozen.z).toBeCloseTo(target.z,3);expect(frozen.depth).toBeGreaterThan(.25);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.freezePedPosition(1,false));
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 // The first grounded step can still be descending. Check the corner
 // immediately, then allow one physics step for the feet to settle.
 const contact=await sample();
 expect(contact.depth).toBeLessThan(.02);
 expect(Math.hypot(contact.x-target.x,contact.y-target.y)).toBeLessThan(.6);
 await page.waitForFunction(tick=>(window as any).__game.state().tick>tick,contact.tick);
 const clear=await sample();
 expect(clear.grounded).toBe(true);
 expect(clear.depth).toBeLessThan(.02);expect(clear.z).toBeCloseTo(27.025,2);
 expect(Math.hypot(clear.x-target.x,clear.y-target.y)).toBeLessThan(.6);
 const loader=await page.evaluate(async()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const script=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  r.world.setPlayerControl(0,false);
  const code=Uint8Array.of(...script.subarray(506402,506424),1,0,1,0x60,0xea,0,0,0x4e,0);
  return r.start(0,[],{space:code}).id;
 });
 await page.waitForFunction(id=>(window as any).__game.missionForProfiling().runtime.active.find((s:any)=>s.id===id)?.thread.ip>22,loader);
 const after=await sample();
 expect(after.depth).toBeLessThan(.02);
 expect(Math.hypot(after.x-clear.x,after.y-clear.y,after.z-clear.z)).toBeLessThan(.05);
 expect(warnings).toEqual([]);expect(errors).toEqual([]);
});

test('a regular scripted pedestrian placement keeps body and collider together and exits the same corner',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2401.21,-1549.5,27.3));
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return !g.sceneForProfiling().terrainPause&&g.sim.player.grounded;
 });
 const ped=await page.evaluate(()=>(window as any).__game.missionForProfiling().peds.create(8,'FAM1',{x:2404,y:-1549.5,z:27.3}));
 await page.waitForFunction(id=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(id);
  return p&&!p.collisionWait;
 },ped);
 const held=await page.evaluate(id=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,p=m.peds.entity(id);
  w.freezePedPosition(id,true);w.setPedCoordinates(id,2401.21,-1552.047,27.3);
  return [p.body.translation(),p.body.nextTranslation(),p.collider.translation()].map(({x,y,z})=>[x,y,z]);
 },ped);
 expect(held[0][0]).toBeCloseTo(2401.21,3);
 expect(held[0][2]).toBeCloseTo(1552.047,3);
 expect(held[1]).toEqual(held[0]);expect(held[2]).toEqual(held[0]);
 await page.evaluate(id=>(window as any).__game.missionForProfiling().runtime.world.freezePedPosition(id,false),ped);
 await page.waitForFunction(id=>{
  const g=(window as any).__game,p=g.missionForProfiling().peds.entity(id),c=p.collider;
  const pos=p.body.translation();
  if(Math.hypot(pos.x-2401.21,pos.z-1552.047)>.6||Math.abs(pos.y-27.925)>.08)return false;
  for(const [h,src] of g.terrainForProfiling().sources){
   if(src.modelName!=='blockk_lae2')continue;
   if(g.sim.world.getCollider(h).contactShape(c.shape,pos,c.rotation(),0)?.distance<-.02)return false;
  }
  return true;
 },ped,{timeout:8000});
});

test('a mission actor that opts out of loading collision stays put when the road unloads',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);await stageGroveStreet(page);
 const handles=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return [2481,2485].map(x=>m.peds.create(4,'MALE01',{x,y:-1666,z:g.groundAt(x,1666,40)})) as number[];
 });
 await page.waitForFunction(h=>h.every(id=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(id);
  return p&&!p.collisionWait&&p.actor.player.grounded;
 }),handles);
 const read=()=>page.evaluate(handles=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return {time:g.gameTimeMs(),rows:handles.map(h=>{
   const p=m.peds.entity(h),{x,y,z}=p.actor.player.position;
   return {x,y,z,health:p.health,loaded:g.sim.collisionLoaded(x,z),waiting:!!p.collisionWait};
  })};
 },handles);
 const before=await read();
 await page.evaluate(h=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.setPedLoadsCollision(h,false);w.setPedCoordinates(1,321.52,2502.31,17.5);
 },handles[0]);
 await expect.poll(async()=>(await read()).rows[0].loaded,{timeout:30000}).toBe(false);
 const unloaded=await read();
 await expect.poll(async()=>(await read()).time,{timeout:20000}).toBeGreaterThan(unloaded.time+3000);
 const after=await read();

 for(let i=0;i<handles.length;i++){
  expect(after.rows[i]).toEqual({...before.rows[i],waiting:true,loaded:false});
 }
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2510,-1680,13.5));
 await expect.poll(async()=>(await read()).rows.every(p=>p.loaded&&!p.waiting),{timeout:30000}).toBe(true);
 const returned=await read();
 for(let i=0;i<handles.length;i++){
  expect(returned.rows[i].x).toBeCloseTo(before.rows[i].x,1);
  expect(returned.rows[i].z).toBeCloseTo(before.rows[i].z,1);
  expect(returned.rows[i].y).toBeCloseTo(before.rows[i].y,1);
 }
});

test('the OG Loc street clears the scripted player and pedestrian from the pavement on release',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const target={x:Math.fround(2072.9),y:Math.fround(-1690.6),z:12.5};
 await page.evaluate(async()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const file=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  // TWAR7's SET_CHAR_COORDINATES, ending before the heading and walk task.
  r.world.freezePedPosition(1,true);
  r.start(0,[],{space:Uint8Array.of(...file.subarray(852802,852822),0x4e,0)});
 });
 await page.waitForFunction(({x,y})=>{
  const g=(window as any).__game,s=g.state(),p=g.sim.player.position;
  return !s.terrainHold&&s.following.pending===null&&Math.hypot(p.x-x,p.z+y)<.01;
 },target,{timeout:30000});
 const sample=async(id:number)=>page.evaluate(async id=>{
  const g=(window as any).__game,m=g.missionForProfiling(),ped=id===1?undefined:m.peds.entity(id);
  const body=ped?.body??g.sim.playerBody,collider=ped?.collider??g.sim.playerCollider;
  const at=body.translation(),floor=g.groundAt(at.x,at.z,at.y+.5);
  m.runtime.world.freezePedPosition(id,false);
  const start=g.gameTimeMs(),heights=[];
  while(g.gameTimeMs()-start<500){
   await new Promise(requestAnimationFrame);
   if(g.gameTimeMs()>start)heights.push(body.translation().y-.9-floor);
  }
  return {authored:at.y-.9,floor,low:Math.min(...heights),high:Math.max(...heights),
   colliderDelta:Math.abs(body.translation().y-collider.translation().y)};
 },id);
 const player=await sample(1);
 const id=await page.evaluate(({x,y,z})=>{
  const m=(window as any).__game.missionForProfiling();
  m.runtime.world.setPedCoordinates(1,x+4,y,z);
  return m.peds.create(8,'FAM1',{x:x+2,y,z});
 },target);
 await page.waitForFunction(id=>{
  const ped=(window as any).__game.missionForProfiling().peds.entity(id);
  return ped&&!ped.collisionWait;
 },id);
 await page.evaluate(({id,target:{x,y,z}})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.freezePedPosition(id,true);w.setPedCoordinates(id,x,y,z);
 },{id,target});
 const actor=await sample(id);
 console.log('TWAR7 pavement',JSON.stringify({player,actor}));
 for(const result of [player,actor]){
  expect(result.authored).toBeCloseTo(target.z,3);
  expect(result.floor-result.authored).toBeGreaterThan(.04);
  expect(result.low).toBeGreaterThan(0);
  expect(result.high).toBeLessThan(.08);
  expect(result.colliderDelta).toBeLessThan(.001);
 }
});

test('Resume during a delayed transfer to the barber keeps both physics and mission time held',async({page},info)=>{
 test.setTimeout(100000);
 await installTerrainReplyGate(page);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const state=(window as any).__game.state();
  return state.player.grounded&&!state.terrainHold&&state.following?.pending===null;
 });
 await page.evaluate(()=>{
  const host=window as any;
  host.terrainReplyGate.hold=true;
  host.__game.missionForProfiling().runtime.world.setPedCoordinates(1,2074,-1793.9,12.66);
 });
 await page.waitForFunction(()=>(window as any).terrainReplyGate.replies.length===1);
 const state=()=>page.evaluate(()=>{
  const g=(window as any).__game,s=g.state();
  return {held:s.terrainHold,tick:s.tick,time:g.gameTimeMs(),height:s.player.position.y,holds:s.following.holds.count,mission:g.missionForProfiling().elapsed};
 });
 const before=await state();
 expect(before.held).toBe(true);
 await page.keyboard.press('Escape');
 // Delay presentation for 125 ms after the click, as on a busy phone.
 await page.getByRole('button',{name:'Resume game'}).evaluate(async button=>{
  const request=window.requestAnimationFrame;
  const pending:FrameRequestCallback[]=[];
  window.requestAnimationFrame=callback=>-pending.push(callback);
  try{
   await new Promise(request.bind(window));
   (button as HTMLButtonElement).click();
   await new Promise(resolve=>setTimeout(resolve,125));
  }finally{
   window.requestAnimationFrame=request;
   for(const callback of pending)requestAnimationFrame(callback);
  }
 });
 await page.screenshot({path:info.outputPath('waiting.png')});
 await page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);});
 const after=await state();
 console.log('Pending terrain at Resume',{before,after});
 expect(after).toEqual(before);
 await page.evaluate(()=>{
  const gate=(window as any).terrainReplyGate;
  gate.hold=false;gate.release();
 });
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return !s.terrainHold&&s.player.grounded;
 });
 const landed=await state();
 expect(landed.time).toBeGreaterThan(before.time);
 expect(landed.height).toBeGreaterThan(11.5);
});
