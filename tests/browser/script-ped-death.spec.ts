import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('scripted rider deaths remain allocated and dead through CASINO1 detachment and an exploded-vehicle transfer',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.sim.player.position;return g.missionForProfiling().vehicles.create(400,{x:p.x-25,y:-p.z,z:p.y},0);});await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),car,{timeout:60000});
 const riders=await page.evaluate(car=>{const m=(window as any).__game.missionForProfiling();m.runtime.world.freezeVehiclePosition(car,true);return {attached:m.peds.createOnCar(4,'MALE01',car,{x:0,y:2,z:2}),driver:m.peds.createInCar(4,'MALE01',car,'driver'),passenger:m.peds.createInCar(4,'MALE01',car,0)};},car);
 await page.waitForFunction(hs=>Object.values(hs).every(h=>!!(window as any).__game.missionForProfiling().peds.entity(h)),riders,{timeout:60000});
 const immediate=await page.evaluate(async h=>{
  const path='/src/assets/scm.ts',{readScmHeader,decodeScmInstructions}=await import(/* @vite-ignore */ path),g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer()),block=readScmHeader(bytes).missions[84],ins=decodeScmInstructions(bytes,block.start,block.end),at=ins.findIndex((i:any)=>i.offset===2089642),pair=ins.slice(at,at+2),start=pair[0].offset,end=pair[1].end,code=new Uint8Array(end-start+2);code.set(bytes.subarray(start,end));code.set([0x4e,0],end-start);
  const origin=w.pedPosition(h),money=g.sim.money,slot=m.runtime.start(0,[],{space:code,mission:true});slot.thread.usesMissionCleanup=false;slot.thread.locals.setInt32(324*4,h,true);slot.thread.run(g.gameTimeMs(),100,1);
  return {names:pair.map((i:any)=>i.name),origin,money,health:m.peds.healthOf(h),exists:m.peds.exists(h),detached:!m.peds.rideOf(h)};
 },riders.attached);
 expect(immediate.names).toEqual(['TASK_DIE','DETACH_CHAR_FROM_CAR']);expect(immediate).toMatchObject({health:0,exists:true,detached:true});
 const corpse=(h:number)=>page.evaluate(h=>{const g=(window as any).__game,m=g.missionForProfiling(),p=m.peds.entity(h);return p&&!p.rider?{exists:m.peds.exists(h),health:p.health,down:p.down===Infinity,pose:p.view.reactionName,visible:p.view.root.visible,scorched:!!p.renderScorched,uniforms:p.view.owner.materialBindings.every((b:any)=>b.material.userData.nativeRenderScorched?.value===!!p.renderScorched),money:g.sim.money}:null;},h);
 await expect.poll(()=>corpse(riders.attached),{timeout:30000}).toMatchObject({exists:true,health:0,down:true,pose:'ko_shot_front',visible:true,scorched:false,uniforms:true,money:immediate.money});
 await page.evaluate(h=>(window as any).__game.missionForProfiling().peds.setHealth(h,0),riders.driver);
 const seated=await page.evaluate(h=>{const m=(window as any).__game.missionForProfiling();return {exists:m.peds.exists(h),dead:m.peds.isDead(h),ride:!!m.peds.rideOf(h),gone:m.peds.entity(h).gone};},riders.driver);expect(seated).toEqual({exists:true,dead:true,ride:true,gone:false});
 await page.waitForFunction(({h,car})=>{const g=(window as any).__game,m=g.missionForProfiling(),v=m.vehicles.entity(car);return g.occupants().views.get(`script:${v.car.body.handle}:driver`)?.view.vehicleClip==='car_dead_lhs';},{h:riders.driver,car},{timeout:30000});
 await page.evaluate(car=>(window as any).__game.missionForProfiling().vehicles.entity(car).blowUp(),car);
 await page.waitForFunction(h=>{const p=(window as any).__game.missionForProfiling().peds.entity(h);return p?.health===0&&p.renderScorched;},riders.passenger,{timeout:15000});
 await page.evaluate(h=>{const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,p=w.pedPosition(h);w.warpPedFromCarToCoord(h,p.x+4,p.y,p.z);},riders.passenger);
 await expect.poll(()=>corpse(riders.passenger),{timeout:30000}).toMatchObject({exists:true,health:0,down:true,pose:'ko_shot_front',visible:true,scorched:true,uniforms:true});
 const end=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();return {skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp};});expect(end).toEqual({skipped:[],gaveUp:[]});expect(errors).toEqual([]);
});

test('fatal hits choose the native vehicle exit or retained seat for scripted occupants',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.sim.player.grounded,undefined,{timeout:60000});
 const cases=[
  {name:'stopped driver',model:400,seat:'driver',exit:true},
  {name:'stopped passenger',model:400,seat:2,exit:true},
  {name:'forced driver',model:400,seat:'driver',force:true,exit:false},
  {name:'cleared override',model:400,seat:'driver',force:false,exit:true},
  {name:'explosion',model:400,seat:0,weapon:51,exit:false},
  {name:'moving passenger',model:400,seat:0,speed:9,exit:false},
  {name:'moving driver',model:400,seat:'driver',speed:9,exit:true},
  {name:'stopped motorcyclist',model:461,seat:'driver',exit:true},
  {name:'moving motorcyclist',model:461,seat:'driver',speed:9,exit:false},
  {name:'upright moving boat',model:473,seat:'driver',speed:9,exit:true},
  {name:'helicopter',model:487,seat:'driver',exit:false},
 ] as const;
 for(const scenario of cases){
  const vehicle=await page.evaluate(model=>{
   const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
   return m.vehicles.create(model,{x:p.x+14,y:-p.z,z:p.y+.4},90) as number;
  },scenario.model);
  await page.waitForFunction(vehicle=>(window as any).__game.missionForProfiling().vehicles.entity(vehicle)?.car.body.isEnabled(),vehicle,{timeout:15000});
  const handle=await page.evaluate(({vehicle,seat})=>{
   const m=(window as any).__game.missionForProfiling();
   return m.peds.createInCar(4,'MALE01',vehicle,seat) as number;
  },{vehicle,seat:scenario.seat});
  await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().peds.entity(handle),handle,{timeout:15000});
  const start=await page.evaluate(({handle,vehicle,scenario})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,car=m.vehicles.entity(vehicle),rider=m.peds.entity(handle);
   if('force' in scenario){w.setCharForceDieInCar(handle,true);if(!scenario.force)w.setCharForceDieInCar(handle,false);}
   const body=car.car.body;
   body.setLinvel({x:'speed' in scenario?scenario.speed:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
   const weapon='weapon' in scenario?scenario.weapon:22;
   const target=g.weapons().seatedPeds().find((t:any)=>t.rider===rider);
   if(!target)throw new Error('The scripted occupant is missing from the hit query.');
   if(scenario.name==='forced driver'){
    const occupants=g.occupants(),update=occupants.update,key=`script:${car.car.body.handle}:driver`,samples:number[]=[];
    (window as any).__forcedDriverPose={samples,restore:()=>{occupants.update=update;}};
    occupants.update=function(poses:any[]){
     const pose=poses.find(p=>p.key===key&&p.clip==='car_dead_lhs');if(pose)samples.push(pose.seconds);
     return update.call(this,poses);
    };
   }
   const result=g.weapons().onSeatedShot(target,1000,weapon,3,'ped');
   return {result,dead:m.peds.isDead(handle),time:g.gameTimeMs() as number};
  },{handle,vehicle,scenario});
  expect(start,scenario.name).toMatchObject({result:'killed',dead:true});
  const read=()=>page.evaluate(handle=>{
   const m=(window as any).__game.missionForProfiling(),ped=m.peds.entity(handle);
   return {seated:!!m.peds.rideOf(handle),dead:m.peds.isDead(handle),scorched:!!ped?.renderScorched,hasBody:!!ped&&!ped.rider,seatedDeath:!!ped?.diedInSeat};
  },handle);
  if(scenario.name==='moving driver'){
   await page.waitForFunction(time=>(window as any).__game.gameTimeMs()>=time,start.time+1250,{timeout:6000});
   expect(await read()).toMatchObject({seated:true,dead:true});
  }
  if(scenario.exit){
   await expect.poll(read,{message:scenario.name,timeout:7500}).toMatchObject({seated:false,dead:true,hasBody:true,scorched:false});
  }else{
   await page.waitForFunction(time=>(window as any).__game.gameTimeMs()>=time,start.time+2300,{timeout:6000});
   expect(await read(),scenario.name).toMatchObject({seated:true,dead:true,seatedDeath:true});
  }
  if(scenario.name==='forced driver'){
   const frames=await page.evaluate(()=>{const probe=(window as any).__forcedDriverPose;probe.restore();return probe.samples as number[];});
   expect(frames[0]).toBeLessThan(.2);expect(frames.at(-1)).toBeGreaterThan(1);
  }
  await page.evaluate(({handle,vehicle})=>{
   const w=(window as any).__game.missionForProfiling().runtime.world;w.deletePed(handle);w.deleteVehicle(vehicle);
  },{handle,vehicle});
 }
 expect(errors).toEqual([]);
});
