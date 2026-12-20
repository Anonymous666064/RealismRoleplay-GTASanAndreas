import {test,expect,type Page} from '@playwright/test';
import {BLIP_CAR,BLIP_CHAR,type ScmRadarTrace} from '../../src/engine/ScmRadar';
import {endStoryMission} from './freeRoam';

const state=(page:Page)=>page.evaluate(()=>(window as any).__game.state());
const mission=(page:Page)=>page.evaluate(()=>{
 const g=(window as any).__game,m=g.missionForProfiling();
 return {threads:m.runtime.active.map((a:any)=>a.thread.name as string),gaveUp:m.snapshot().gaveUp,brief:m.runtime.game.messages.briefs[0]?.key as string|undefined,
  money:g.sim.money as number};
});
/** Free roam with CJ at the wheel of a script-made car of the model, standing on the open street outside his house. */
async function atTheWheel(page:Page,model:number){
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).pedestrians?.ready,{timeout:60000}).toBe(true);
 const car=await page.evaluate(m=>(window as any).__game.missionForProfiling().vehicles.create(m,{x:2482,y:-1666,z:-100},90),model);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),car,{timeout:60000});
 await page.waitForTimeout(1500);
 await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,car),car);
 await expect.poll(async()=>((await state(page)).fleet?.cars??[]).some((c:any)=>c.modelId===model&&c.occupied),{timeout:30000}).toBe(true);
 await page.waitForTimeout(2500);
 return car as number;
}
const moveCar=(page:Page,car:number,at:{x:number;y:number;z:number})=>page.evaluate(({car,at})=>{
 const w=(window as any).__game.missionForProfiling().runtime.world;w.setVehicleCoordinates(car,at.x,at.y,at.z<=-100?w.groundZForCoord(at.x,at.y):at.z);
},{car,at});

test('Paramedic releases street recruits on start and restores recruitment on cancel',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await atTheWheel(page,416);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.stats.set(68,1000));
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.world.maxGroupMembers()>0);
 const initialRecruit=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),p=g.sim.player.position;
  const built=await crowd.spawnPassenger('fam1',{x:p.x+12,y:p.y,z:p.z},0,false,{health:100,gang:1});
  if(!built)throw new Error('The street recruit could not spawn.');
  const ped=crowd.people.at(-1);
  return crowd.groupControl('forward',{handle:ped.collider.handle,range:20});
 });
 expect(initialRecruit).toBe('joined');
 const groupSize=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.groupSize(0).members);
 expect(await groupSize()).toBe(1);
 const toggleParamedic=async()=>{
  await page.keyboard.down('Digit2');
  await page.waitForTimeout(600);
  await page.keyboard.up('Digit2');
 };
 const gangLimit=()=>page.evaluate(()=>(window as any).__game.pedestrians().scriptGangLimit);
 expect(await gangLimit()).toBe(99);
 await toggleParamedic();
 await expect.poll(async()=>(await mission(page)).threads,{timeout:30000}).toContain('AMBULAN');
 await expect.poll(gangLimit).toBe(0);
 expect(await groupSize()).toBe(0);
 await expect(page.locator('.mission-timers')).toBeVisible({timeout:15000});
 await toggleParamedic();
 await expect.poll(async()=>(await mission(page)).threads,{timeout:30000}).not.toContain('AMBULAN');
 await expect(page.locator('.mission-timers')).toBeHidden();
 expect(await gangLimit()).toBe(99);
 await page.keyboard.press('KeyF',{delay:150});
 await page.waitForFunction(()=>!(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1),undefined,{timeout:15000});
 const handle=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return m.peds.create(8,105,{x:p.x+3,y:-p.z,z:p.y});
 });
 await page.waitForFunction(h=>{
  const m=(window as any).__game.missionForProfiling();
  return m.runtime.world.maxGroupMembers()>0&&!!m.peds.entity(h);
 },handle,{timeout:30000});
 const join=await page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),ped=m.peds.entity(h);
  return g.pedestrians().groupControl('forward',{handle:ped.collider.handle,range:20});
 },handle);
 expect(join).toBe('joined');
 expect((await mission(page)).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

test('the Boxville burglary job opens only tagged doors and closes them when time runs out',async({page},testInfo)=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await atTheWheel(page,609);
 const {ENEX}=await import('../../src/world/nativeEntryExits');
 const readDoors=():Promise<{enabled:boolean;flags:number[]}>=>page.evaluate(()=>{
  const manager=(window as any).__game.entryExits();
  return {enabled:manager.burglaryHousesEnabled,flags:manager.pool.map((door:any)=>door.flags as number)};
 });
 const before=await readDoors();
 const tagged=before.flags.filter(flag=>(flag&ENEX.BURGLARY_ACCESS)!==0);
 expect(tagged.length).toBeGreaterThan(30);
 expect(tagged.every(flag=>(flag&ENEX.ENABLE_ACCESS)===0)).toBe(true);
 await page.evaluate(()=>{
  const game=(window as any).__game;
  game.sim.timeMinutes=22*60;
  game.missionForProfiling().runtime.game.clock.setGameClock(22,0,0,game.gameTimeMs());
 });
 await page.keyboard.down('Digit2');await page.waitForTimeout(600);await page.keyboard.up('Digit2');
 await expect.poll(async()=>(await mission(page)).threads,{timeout:30000}).toContain('BURGJB');
 await expect.poll(readDoors).toEqual({enabled:true,flags:before.flags.map(flag=>flag&ENEX.BURGLARY_ACCESS?flag|ENEX.ENABLE_ACCESS:flag)});
 await expect(page.locator('.mission-timers')).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('burglary-doors-open.png')});
 await page.evaluate(()=>{
  const {scriptSpace}=(window as any).__game.missionForProfiling().runtime;
  new DataView(scriptSpace.buffer,scriptSpace.byteOffset,scriptSpace.byteLength).setInt32(8235*4,0,true);
 });
 await expect.poll(readDoors,{timeout:15000}).toEqual(before);
 expect((await mission(page)).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

async function startSanFierroBurglary(page:Page){
 // A checkpoint near the real San Fierro house keeps the fixture out of the opening mission and the drive across town.
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,cityUnlocked:3,
  savedLocation:{x:-1747,y:1169,z:24.3,heading:0,timeMinutes:1320}})));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>{const s=(window as any).__game?.state();return s?.player.position.x < -1700&&s.player.grounded&&!s.terrainHold&&s.entryExits?.count===376;},undefined,{timeout:90000});
 const house=await page.evaluate(()=>{
  const manager=(window as any).__game.entryExits();
  const door=manager.pool.find((d:any)=>d.area===0&&d.name==='SFHSS1'&&Math.abs(d.exit[0]+1742.97)<.1);
  return {outside:door.index,inside:door.link.index,exit:door.exit as number[]};
 });
 const car=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  g.sim.timeMinutes=1320;m.runtime.game.clock.setGameClock(22,0,0,g.gameTimeMs());
  return m.vehicles.create(609,{x:-1747,y:1169,z:-100},90);
 });
 await page.waitForFunction(car=>{const g=(window as any).__game;return g.missionForProfiling().vehicles.entity(car)&&!g.state().terrainHold;},car,{timeout:60000});
 await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,car),car);
 await page.waitForFunction(()=>(window as any).__game.state().fleet?.cars.some((c:any)=>c.modelId===609&&c.occupied));
 await page.keyboard.down('Digit2');await page.waitForTimeout(650);await page.keyboard.up('Digit2');
 await page.waitForFunction(car=>(window as any).__game.missionForProfiling().runtime.active.find(({thread}:any)=>thread.name==='BURGJB')?.thread.locals.getInt32(50*4,true)===car,car,{timeout:25000});

 return {house,car};
}
async function touchBurglaryDoor(page:Page,index:number,leaveCar?:number){
 await page.waitForFunction(()=>(window as any).__game.entryExits().state===0);
 await page.evaluate(async({index,leaveCar})=>{
  const path='/src/world/nativeEntryExits.ts',{entryExitPosition}=await import(/* @vite-ignore */path);
  const g=(window as any).__game,[x,y,z]=entryExitPosition(g.entryExits().pool[index]);
  const floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw new Error('Burglary door has no streamed floor');
  if(leaveCar!==undefined)g.missionForProfiling().runtime.world.removePedFromCarMaintainPosition(1,leaveCar);
  g.placePlayer(x,floor,-y);
 },{index,leaveCar});
}

test('BURGJB tracks a house across both doors and returns CJ outside when the indoor timer expires',async({page},testInfo)=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const {house,car}=await startSanFierroBurglary(page);
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,s=g.state(),m=g.missionForProfiling(),{runtime}=m;
  const burglary=runtime.active.find(({thread}:any)=>thread.name==='BURGJB')?.thread;
  const rooms=g.terrainForProfiling()?.activeInteriorRooms().map((room:any)=>{
   const {type,door,doorRanges,windowRanges}=room.definition;
   const {width,depth}=room;
   return {type,width,depth,entrance:room.tileAt(door-1,0),leftDoor:room.tileAt(0,doorRanges[0][0])??null,
    topWindow:room.tileAt(windowRanges[1][0],depth-1)??null};
  })??[];
  return {area:s.lighting.area,stack:s.entryExits.stack,fade:s.fadeAlpha,grounded:s.player.grounded,position:s.player.position,
   running:!!burglary,inside:burglary?.locals.getInt32(107*4,true),active:runtime.world.isProceduralInteriorActive(0),
   shopActive:runtime.world.isProceduralInteriorActive(1),control:m.playerControl,open:g.entryExits().burglaryHousesEnabled,rooms,
   skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp};
 });
 await expect.poll(read).toMatchObject({area:0,active:false});
 const waitInside=()=>expect.poll(read,{timeout:45000}).toMatchObject({area:8,stack:['SFHSS1'],fade:0,grounded:true,
  running:true,inside:1,active:true,shopActive:false,skipped:[],gaveUp:[],rooms:[
   {type:2,width:9,depth:7,entrance:7,leftDoor:8,topWindow:9},
   {type:4,width:8,depth:6,entrance:7,leftDoor:null,topWindow:9},
  ]});
 await touchBurglaryDoor(page,house.outside,car);await waitInside();
 await touchBurglaryDoor(page,house.inside);
 await expect.poll(read,{timeout:45000}).toMatchObject({area:0,stack:[],fade:0,grounded:true,running:true,inside:0,active:false,rooms:[]});
 const outside=(await read()).position;
 expect(Math.hypot(outside.x-house.exit[0],outside.z+house.exit[1])).toBeLessThan(1);
 await touchBurglaryDoor(page,house.outside);await waitInside();
 await page.screenshot({path:testInfo.outputPath('active-burglary-house.png')});
 await page.evaluate(()=>{
  const {scriptSpace}=(window as any).__game.missionForProfiling().runtime;
  new DataView(scriptSpace.buffer,scriptSpace.byteOffset,scriptSpace.byteLength).setInt32(8235*4,0,true);
 });
 await expect.poll(read,{timeout:55000}).toMatchObject({area:0,fade:0,grounded:true,running:false,active:false,control:true,open:false,skipped:[],gaveUp:[]});
 const expired=(await read()).position;
 expect(Math.hypot(expired.x-house.exit[0],expired.z+house.exit[1])).toBeLessThan(6);
 expect(errors).toEqual([]);
});

test('BURGJB finds a furnished kitchen, keeps stolen loot out on re-entry, and pays at the San Fierro lockup',async({page},testInfo)=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const {house,car}=await startSanFierroBurglary(page);
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{runtime}=m;
  const t=runtime.active.find(({thread}:any)=>thread.name==='BURGJB')?.thread;
  const local=(i:number)=>t?.locals.getInt32(i*4,true),real=(i:number)=>t?.locals.getFloat32(i*4,true);
  return {area:runtime.game.currentArea,inside:local(107),carrying:local(94),loot:local(49),loaded:local(48),garage:local(35),
   nearVan:[real(66),real(67),real(68)] as [number,number,number],money:g.sim.money,control:m.playerControl,
   itemsStolen:runtime.game.stats.get(194),gaveUp:m.snapshot().gaveUp,skipped:m.snapshot().skipped,enabled:g.entryExits().burglaryHousesEnabled};
 });
 const start=await read();
 await touchBurglaryDoor(page,house.outside,car);
 await expect.poll(read,{timeout:45000}).toMatchObject({area:8,inside:1});
 const furnishings=()=>page.evaluate(()=>{
  const g=(window as any).__game,objects=g.missionForProfiling().runtime.game.objects.all,views=g.scriptObjectViews();
  return objects.filter((o:any)=>o.model==='cj_kitch2_m'||o.model==='cj_microwave1').map((o:any)=>({
   handle:o.handle as number,model:o.model as string,area:o.areaCode,type:o.objectType,fixture:!!o.interiorFixture,
   stealable:!!o.stealable,position:o.position as {x:number;y:number;z:number},view:!!views.groupFor(o.handle),solid:!!views.bodyOf(o.handle)?.numColliders(),
  }));
 });
 await expect.poll(furnishings,{timeout:45000}).toMatchObject([
  {model:'cj_kitch2_m',area:8,fixture:true,stealable:false,view:true,solid:true},
  {model:'cj_microwave1',area:8,type:5,fixture:false,stealable:true,view:true,solid:true},
 ]);
 const lounge=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),views=g.scriptObjectViews();
  return m.runtime.game.objects.all.filter((o:any)=>['cj_tv_table1','med_tv_1','med_couch_1'].includes(o.model))
   .map((o:any)=>({model:o.model,solid:!!views.bodyOf(o.handle)?.numColliders(),visible:!!views.groupFor(o.handle),stealable:!!o.stealable}));
 });
 await expect.poll(lounge,{timeout:12000}).toEqual([
  {model:'cj_tv_table1',solid:true,visible:true,stealable:false},
  {model:'med_tv_1',solid:true,visible:true,stealable:true},
  {model:'med_couch_1',solid:true,visible:true,stealable:false},
 ]);
 const [counter,appliance]=await furnishings(),loot=appliance.handle;
 const baseError=await page.evaluate(loot=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{world,game}=m.runtime,o=game.objects.at(loot);
  const kitchen=g.terrainForProfiling().activeInteriorRooms().find((room:any)=>room.definition.type===4);
  const centre=kitchen.pointAt(kitchen.width/2,kitchen.depth/2,0);
  const dx=centre.x-o.position.x,dy=centre.y-o.position.y,distance=Math.hypot(dx,dy);
  const x=o.position.x+dx/distance*1.05,y=o.position.y+dy/distance*1.05;
  const floor=g.groundAt(x,-y,o.position.z+.75);
  if(floor===null)throw new Error('No floor next to the counter.');
  g.placePlayer(x,floor,-y);
  world.setCharHeading(1,Math.atan2(x-o.position.x,o.position.y-y)*180/Math.PI);
  g.render().yaw=g.sim.player.heading+Math.PI;
  const cabinet=game.objects.all.find((object:any)=>object.interiorFixture&&object.model==='cj_kitch2_m');
  return o.position.z+g.scriptObjectViews().modelBounds(o.model).min.z-
   cabinet.position.z-g.scriptObjectViews().modelBounds(cabinet.model).max.z;
 },loot);
 expect(baseError).toBeCloseTo(0,5);
 await expect.poll(read,{timeout:15000}).toMatchObject({loot,carrying:0});
 await page.waitForFunction(({x,y})=>{
  const g=(window as any).__game,camera=g.render().camera.position;
  return g.state().fadeAlpha===0&&Math.hypot(camera.x-x,camera.z+y)<5;
 },appliance.position);
 await expect.poll(()=>page.evaluate(({counter,loot})=>{
  const g=(window as any).__game,{lighting,nativeCharacter}=g.render(),views=g.scriptObjectViews();
  const readLight=(ambient:any)=>{
   const extras=ambient?.extraLights;
   return {ambient:ambient?.color.value.toArray(),
    blue:extras?.colors.value.slice(0,extras.count.value).some((color:any)=>color.z>0&&color.z>color.x)};
  };
  return {timecycle:lighting.nativeObjectAmbient,character:readLight(nativeCharacter?.ambient),
   microwave:readLight(views.views.get(loot)?.ambient),fixtureHasEntityLights:!!views.views.get(counter)?.ambient};
 },{counter:counter.handle,loot})).toEqual({timecycle:[0,0,0],character:{ambient:Array(3).fill(Math.fround(.2)),blue:true},
  microwave:{ambient:Array(3).fill(Math.fround(.2)),blue:true},fixtureHasEntityLights:false});
 await page.screenshot({path:testInfo.outputPath('burglary-furnished-kitchen.png')});
 await page.keyboard.press('KeyF');
 await expect.poll(read,{timeout:15000}).toMatchObject({loot,carrying:1});
 await page.screenshot({path:testInfo.outputPath('carrying-burglary-loot.png')});
 await touchBurglaryDoor(page,house.inside);
 await expect.poll(read,{timeout:45000}).toMatchObject({area:0,inside:0,carrying:1});
 await expect.poll(()=>page.evaluate(({loot,counter})=>{
  const objects=(window as any).__game.missionForProfiling().runtime.game.objects;
  return {area:objects.at(loot).areaCode,type:objects.at(loot).objectType,counter:objects.exists(counter)};
 },{loot,counter:counter.handle})).toEqual({area:0,type:3,counter:false});
 const {nearVan}=await read();
 await page.evaluate(([x,y,z])=>{
  const g=(window as any).__game,ground=g.groundAt(x,-y,z+2);
  if(ground===null)throw new Error('No floor behind the Boxville.');
  g.placePlayer(x,ground,-y);
 },nearVan);
 await page.keyboard.down('KeyF');
 try{await expect.poll(read,{timeout:12000}).toMatchObject({loaded:1,carrying:0});}finally{await page.keyboard.up('KeyF');}
 await expect.poll(()=>page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.game.objects.exists(handle),loot)).toBe(false);
 await touchBurglaryDoor(page,house.outside);
 await expect.poll(read,{timeout:45000}).toMatchObject({area:8,inside:1,loaded:1});
 await expect.poll(furnishings,{timeout:45000}).toMatchObject([
  {model:'cj_kitch2_m',area:8,position:counter.position,fixture:true,view:true,solid:true},
 ]);
 expect((await furnishings())[0].handle).toBeGreaterThan(loot);
 await page.screenshot({path:testInfo.outputPath('burglary-house-revisited.png')});
 await touchBurglaryDoor(page,house.inside);
 await expect.poll(read,{timeout:45000}).toMatchObject({area:0,inside:0,loaded:1});
 await page.evaluate(car=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.warpPedIntoCar(1,car);
  w.setCarCoordinatesNoOffset(car,-2109.320,-15.797,34.320);
 },car);
 await expect.poll(read,{timeout:70000}).toMatchObject({money:start.money+20,itemsStolen:start.itemsStolen+1,garage:1,gaveUp:[],skipped:[]});
 await expect(page.getByText('This load: 1 item $20',{exact:true})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('burglary-lockup-payout.png')});
 await expect.poll(read,{timeout:20000}).toMatchObject({money:start.money+20,loaded:0,control:true,enabled:true});
 expect(errors).toEqual([]);
});

// MAIN's R3 thread starts the taxi mission on the sub-mission key under `IF NOT IS_PLAYER_IN_SHORTCUT_TAXI`, a cut
// command that still has to answer. The fare is a street ped GET_RANDOM_CHAR_IN_ZONE hands the script.
test('the sub-mission key starts the taxi job: a fare boards, is driven to his stop and pays',async({page})=>{
 test.setTimeout(420000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const car=await atTheWheel(page,420);
 await page.keyboard.down('Digit2');await page.waitForTimeout(600);await page.keyboard.up('Digit2');
 await expect.poll(async()=>(await mission(page)).threads,{timeout:30000}).toContain('TAXIODD');
 // The mission blip names the actual fare. Other scripts may already have pedestrians in the pool.
 const fare=()=>page.evaluate(type=>{
  const m=(window as any).__game.missionForProfiling();
  return m.runtime.game.radar.traces.find((trace:ScmRadarTrace)=>trace.tracking&&trace.type===type&&m.peds.exists(trace.entityHandle))?.entityHandle as number|undefined;
 },BLIP_CHAR);
 await expect.poll(fare,{timeout:90000}).not.toBeUndefined();
 const before=await mission(page);
 const handle=(await fare())!;
 const fareAt=await page.evaluate(h=>(window as any).__game.missionForProfiling().peds.positionOf(h),handle);
 await moveCar(page,car,{x:fareAt.x+3,y:fareAt.y,z:fareAt.z});
 await expect.poll(()=>page.evaluate(({handle,car})=>(window as any).__game.missionForProfiling().peds.rideOf(handle)?.vehicle===car,{handle,car}),{timeout:60000}).toBe(true);
 // The destination is the mission's own coordinate blip (no sprite, long range).
 const dest=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.radar.traces.find((t:any)=>t.tracking&&t.position&&!(t.entityHandle>0)&&!t.sprite&&!t.shortRange)?.position);
 expect(dest).toBeTruthy();
 await moveCar(page,car,dest);
 await expect.poll(async()=>(await mission(page)).money,{timeout:120000}).toBeGreaterThan(before.money);
 const after=await mission(page);
 expect(after.threads).toContain('TAXIODD');expect(after.gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

// FIRETRU: START_CAR_FIRE puts a script fire on the burning car, GET_CLOSEST_STRAIGHT_ROAD finds it a road, the zone's
// name goes into the "burning vehicle reported in ..." line, and the truck's water cannon puts the fire out.
test('the fire truck job names a burning car and pays when the cannon puts it out',async({page})=>{
 test.setTimeout(420000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const truck=await atTheWheel(page,407);
 await page.keyboard.down('Digit2');await page.waitForTimeout(600);await page.keyboard.up('Digit2');
 await expect.poll(async()=>(await mission(page)).threads,{timeout:30000}).toContain('FIRETRU');
 await expect.poll(async()=>(await mission(page)).brief,{timeout:60000}).toBe('F_START');
 const fire=()=>page.evaluate(type=>{
  const g=(window as any).__game,m=g.missionForProfiling(),t=m.runtime.game.radar.traces.find((trace:ScmRadarTrace)=>trace.tracking&&trace.type===type&&m.vehicles.exists(trace.entityHandle));
  return t&&m.vehicles.exists(t.entityHandle)?{at:m.vehicles.positionOf(t.entityHandle),fires:m.scriptFires().length as number}:null;
 },BLIP_CAR);
 await expect.poll(fire,{timeout:60000}).not.toBeNull();
 const burning=(await fire())!;expect(burning.fires).toBeGreaterThan(0);
 const before=await mission(page);
 // The reported car may be uphill. Keep the truck parked and aim above the fire to allow for the water's drop.
 const aim=()=>page.evaluate(car=>{
  const g=(window as any).__game,m=g.missionForProfiling(),fire=m.scriptFires()[0]?.position;
  const nozzle=m.vehicles.entity(car)?.car.frameWorldPosition('misc_a');
  if(!fire||!nozzle)return;
  const view=g.render(),distance=Math.hypot(nozzle.x-fire.x,nozzle.z+fire.y);
  view.yaw=Math.atan2(nozzle.x-fire.x,nozzle.z+fire.y);
  view.pitch=Math.PI/12-Math.atan2(fire.z-nozzle.y+.5,distance);
  view.lastLook=Infinity;
 },truck);
 await page.keyboard.down('Space');
 try{
  await page.evaluate(({car,p})=>{const w=(window as any).__game.missionForProfiling().runtime.world;w.setVehicleCoordinates(car,p.x,p.y-10,p.z);w.setVehicleHeading?.(car,0);},{car:truck,p:burning.at});
  await page.waitForTimeout(1200);
  await aim();
  await page.keyboard.down('ControlLeft');
  try{
   await expect.poll(async()=>{await aim();return (await mission(page)).money;},{timeout:30000}).toBeGreaterThan(before.money);
  }finally{await page.keyboard.up('ControlLeft');}
 }finally{await page.keyboard.up('Space');}
 const after=await mission(page);expect(after.threads).toContain('FIRETRU');expect(after.gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

// AMBULAN and COPCAR start from their vehicles and run on without stopping on a command (their patients and
// criminals are made hundreds of units off, where they wait for their collision as a mission entity does).
for(const [model,thread] of [[416,'AMBULAN'],[596,'COPCAR']] as const){
 test(`the sub-mission key starts ${thread} and it keeps running`,async({page})=>{
  test.setTimeout(300000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await atTheWheel(page,model);
  await page.keyboard.down('Digit2');await page.waitForTimeout(600);await page.keyboard.up('Digit2');
  await expect.poll(async()=>(await mission(page)).threads,{timeout:30000}).toContain(thread);
  await page.waitForTimeout(12000);
  const s=await mission(page);expect(s.gaveUp).toEqual([]);expect(s.threads).toContain(thread);
  expect(errors).toEqual([]);
 });
}

test('Vigilante awards the armour upgrade once across a browser reload',async({page})=>{
 test.setTimeout(240000);
 const reward=()=>page.evaluate(()=>{
  const g=(window as any).__game,{runtime}=g.missionForProfiling(),space=runtime.scriptSpace;
  return {maxArmour:runtime.game.playerInfo.maxArmour,armour:g.sim.player.armour,money:g.sim.money,kills:runtime.game.stats.get(152),highestLevel:runtime.game.stats.get(157),
   completed:new DataView(space.buffer,space.byteOffset,space.byteLength).getInt32(1488*4,true)};
 });
 const finishWave12=async()=>{
  await page.keyboard.press('Digit2',{delay:600});
  await page.waitForFunction(()=>{
   const {runtime}=(window as any).__game.missionForProfiling();
   return runtime.active.some(({thread}:any)=>thread.name==='COPCAR'&&thread.locals.getInt32(266*4,true)===604);
  });
  await page.evaluate(()=>{
   const {runtime}=(window as any).__game.missionForProfiling(),space=runtime.scriptSpace;
   const {thread}=runtime.active.find(({thread}:any)=>thread.name==='COPCAR');
   // Enter the original wave payout branch after staging twelve completed waves.
   thread.locals.setInt32(51*4,11,true);
   new DataView(space.buffer,space.byteOffset,space.byteLength).setInt32(8227*4,12,true);
   runtime.game.stats.increment(152,78);
   thread.ip=thread.base+(2935734-2921766);
  });
 };

 await atTheWheel(page,596);
 const initial=await reward();
 expect(initial).toMatchObject({maxArmour:100,completed:0});
 await finishWave12();
 await expect.poll(reward).toEqual({maxArmour:150,armour:150,completed:1,money:initial.money+7200,kills:78,highestLevel:12});

 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 await atTheWheel(page,596);
 await expect.poll(reward).toMatchObject({maxArmour:150,completed:1,money:initial.money+7200,kills:78,highestLevel:12});
 await finishWave12();
 await expect.poll(reward).toMatchObject({maxArmour:150,completed:1,money:initial.money+14400,kills:156,highestLevel:12});
});

test('a later Vigilante wave gives both suspect cars the same route seed and convoy flag',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const policeCar=await atTheWheel(page,596);
 const staged=page.waitForFunction(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='COPCAR')?.thread;
  // Wait for the car model table to finish initializing before setting the wave number.
  if(!thread||thread.locals.getInt32(266*4,true)!==604)return false;
  if(thread.locals.getInt32(35*4,true)!==0)throw new Error('Suspect generation started before the wave was staged.');
  thread.locals.setInt32(51*4,4,true);
  return true;
 },undefined,{timeout:30000});
 await page.keyboard.press('Digit2',{delay:600});
 await staged;

 const suspects=()=>page.evaluate(()=>{
  const {runtime,vehicles}=(window as any).__game.missionForProfiling();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='COPCAR')?.thread;
  if(!thread)return null;
  const [lead,follower]=[35,40].map(index=>{
   const handle=thread.locals.getInt32(index*4,true),car=vehicles.entity(handle);
   return car?{at:vehicles.positionOf(handle) as {x:number;y:number;z:number},waiting:runtime.world.vehicleIsWaitingForWorldCollision(handle),
    marked:car.partOfConvoy===true,seed:car.forcedRandomRouteSeed as number|undefined}:null;
  });
  return {lead,follower,wave:thread.locals.getInt32(51*4,true)};
 });
 await expect.poll(suspects,{timeout:60000}).toMatchObject({wave:4,lead:{marked:true,seed:expect.any(Number)}});
 const lead=(await suspects())!.lead!;
 if(lead.waiting)await moveCar(page,policeCar,{...lead.at,x:lead.at.x+24});
 expect(lead.seed).toBeGreaterThan(0);
 await expect.poll(suspects,{timeout:60000}).toMatchObject({wave:4,follower:{marked:true,seed:lead.seed}});
 expect((await mission(page)).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

// food_vendor.scm, started by the object brain on a street cart: the vendor is made beside it out of sight, and a
// dollar at the counter side buys fifty health.
test('a chilli dog cart on the beach front sells CJ a snack',async({page})=>{
 test.setTimeout(420000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 // Santa Maria Beach: the cart stands at (389, -2072). CJ is set down forty units off, where its brain's radius (70)
 // reaches him and the vendor's spot is off screen behind him.
 const stand=async(x:number,y:number)=>{
  await page.evaluate(([x,y])=>{const g=(window as any).__game;if(g.groundAt(x,-y,400)===null)g.placePlayer(x,60,-y);},[x,y]);
  await expect.poll(()=>page.evaluate(([x,y])=>(window as any).__game.groundAt(x,-y,400)??null,[x,y]),{timeout:120000}).not.toBeNull();
  await page.evaluate(([x,y])=>{const g=(window as any).__game;g.placePlayer(x,g.groundAt(x,-y,400),-y);},[x,y]);
 };
 await stand(389,-2032);
 await expect.poll(async()=>(await state(page)).player.grounded).toBe(true);
 const cart=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().brainObjectsSnapshot().find((b:any)=>b.model==='CHILLIDOGCART')??null);
 await expect.poll(cart,{timeout:120000}).not.toBeNull();
 await expect.poll(async()=>(await mission(page)).threads,{timeout:60000}).toContain('FODVEND');
 // The vendor (a script ped) appears once his spot is clear and unseen.
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().peds.handles[0]),{timeout:120000}).not.toBeUndefined();
 const c=(await cart())!;
 await page.evaluate(()=>{const g=(window as any).__game;g.sim.money=10;g.sim.player.health=40;});
 // The counter side: one unit along the cart's right (GET_OFFSET_FROM_OBJECT_IN_WORLD_COORDS 1 0 0).
 const h=c.heading*Math.PI/180;
 await stand(c.position.x+Math.cos(h),c.position.y+Math.sin(h));
 await expect.poll(async()=>(await mission(page)).money,{timeout:60000}).toBe(9);
 expect(await page.evaluate(()=>(window as any).__game.sim.player.health)).toBeGreaterThanOrEqual(90);
 expect((await mission(page)).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});
