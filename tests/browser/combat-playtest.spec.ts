import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

for(const force of [
 {stars:3,models:[596],helis:1},
 {stars:4,models:[596,427],helis:2},
 {stars:5,models:[490],helis:2},
 {stars:6,models:[432,433],helis:2},
])test(`${force.stars} stars dispatch the expected ground models and helicopter budget`,async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.police()?.paths);
 await page.keyboard.type('baguvix');
 const level=await page.evaluate(stars=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.game.wanted.setMaximumWantedLevel(6);
  return g.setWantedLevel(stars);
 },force.stars);
 expect(level).toBe(force.stars);
 const state=()=>page.evaluate(()=>(window as any).__game.state().police);
 await expect.poll(async()=>{
  const police=await state();
  return {ground:police.units.some((unit:any)=>force.models.includes(unit.modelId)),helis:police.helis.length};
 },{timeout:45000}).toEqual({ground:true,helis:force.helis});
 const police=await state();
 expect(police.error).toBeNull();
 for(const unit of police.units.filter((unit:any)=>force.models.includes(unit.modelId))){
  expect(unit.crew).toBe(unit.modelId===427||unit.modelId===490?4:unit.modelId===432?1:2);
 }
 if(force.stars===4||force.stars===6){
  const player=()=>page.evaluate(()=>(window as any).__game.sim.player.position as {x:number;z:number});
  const start=await player();
  await page.keyboard.down('KeyW');
  try{
   await expect.poll(async()=>{const p=await player();return Math.hypot(p.x-start.x,p.z-start.z);},{timeout:8000}).toBeGreaterThan(3);
  }finally{await page.keyboard.up('KeyW');}
  expect((await state()).helis).toHaveLength(force.helis);
  await page.evaluate(()=>(window as any).__game.setWantedLevel(0));
  await expect.poll(async()=>(await state()).helis.length).toBe(0);
 }
 expect(errors).toEqual([]);
});

test('five stars dispatch city police while the FBI officer streams, then can dispatch FBI',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.police()?.paths);
 await page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),load=p.loadResponseOfficer,dispatch=p.canDispatch.bind(p);
  let release:()=>void=()=>{},firstOnly=true;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  p.loadResponseOfficer=async(model:string)=>{if(model==='fbi')await gate;await load(model);};
  p.canDispatch=()=>dispatch()&&(!firstOnly||!p.units.some((u:{wanted:number;mission:string})=>u.wanted===5&&u.mission!=='cruise'));
  p.releaseTestFbi=()=>{firstOnly=false;release();};
  g.missionForProfiling().runtime.game.wanted.setMaximumWantedLevel(6);
  g.setWantedLevel(5);
 });

 await expect.poll(()=>page.evaluate(()=>{
  const p=(window as any).__game.police();
  return {vehicleReady:p.responseResident(490),fbiReady:p.responseResident('fbi'),
   dispatched:p.units.filter((u:{wanted:number})=>u.wanted===5).map((u:{car:{modelId:number}})=>u.car.modelId)};
 }),{timeout:30000}).toEqual({vehicleReady:true,fbiReady:false,dispatched:[596]});
 await page.evaluate(()=>(window as any).__game.police().releaseTestFbi());
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.police().units.some((u:{car:{modelId:number};seats:boolean[]})=>u.car.modelId===490&&u.seats.filter(Boolean).length===4)),{timeout:30000}).toBe(true);
});

test('an FBI override dispatches at two stars and retires assets after the last Rancher leaves',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  await page.waitForFunction(()=>(window as any).__game.police()?.paths);
  await page.evaluate(()=>{
   const g=(window as any).__game,p=g.police(),dispatch=p.canDispatch.bind(p);
   p.canDispatch=()=>p.responseResident(490)&&p.responseResident('fbi')&&dispatch();
   g.missionForProfiling().runtime.game.wanted.forceFbi=true;
   g.setWantedLevel(2);
  });
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,p=g.police();
   return {stars:g.state().wanted.level,
    crew:p.units.find((u:any)=>u.car.modelId===490&&u.wanted===2)?.seats.filter(Boolean).length??0};
  }),{timeout:30000}).toEqual({stars:2,crew:4});
  await page.evaluate(()=>{
   const g=(window as any).__game,p=g.police(),wanted=g.missionForProfiling().runtime.game.wanted;
   wanted.forceFbi=false;
   g.setWantedLevel(0);
   p.streamResponseModels();
   if(!p.responseResident(490)||!p.responseResident('fbi'))throw new Error('FBI assets released while a Rancher is still live');
   for(const unit of p.units)if(unit.car.modelId===490)p.fleet.removeTrafficCar(unit.car);
  });
  await expect.poll(()=>page.evaluate(()=>{
   const p=(window as any).__game.police();
   return [p.responseResident(490),p.responseResident('fbi')];
  })).toEqual([false,false]);
});

 test('patrols keep using the resident district pair until the next district finishes streaming',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  const models=()=>page.evaluate(()=>{
   const p=(window as any).__game.police();
   return {car:p?.defaultPoliceCar(),officer:p?.defaultOfficerModel(),la:p?.responseResident(596),laOfficer:p?.responseResident('lapd1'),sfCar:p?.responseResident(597)};
  });
  await expect.poll(models,{timeout:30000}).toMatchObject({car:596,officer:'lapd1'});
  const oldOfficer=await page.evaluate(async()=>{
   const g=(window as any).__game,p=g.police(),load=p.loadResponseOfficer;
   g.traffic().update=()=>{};
   for(const unit of p.units)p.fleet.removeTrafficCar(unit.car);
   const officer=await g.pedestrians().spawnScripted('lapd1',g.sim.player.position,0);
   if(!officer)throw new Error('Expected an existing Los Santos officer');
   let finish!:()=>void;const gate=new Promise<void>(resolve=>{finish=resolve;});
   p.loadResponseOfficer=async(model:string)=>{if(model==='sfpd1')await gate;await load(model);};
   p.releaseTestDistrict=finish;
   p.level=()=>2;
   return officer.id;
  });
  await expect.poll(models,{timeout:15000}).toEqual({car:596,officer:'lapd1',la:true,laOfficer:true,sfCar:true});
  const patrol=()=>page.evaluate(async()=>{
   const g=(window as any).__game,p=g.police(),x=2480,z=1668,y=g.groundAt(x,z,40);
   if(typeof y!=='number')throw new Error('Patrol road is not streamed');
   p.canSpawn=()=>true;
   const car=await p.spawnPatrol({x,y,z},Math.PI/2);
   if(!car)return null;
   const officer=p.units.find((u:any)=>u.car===car)?.member.model;
   p.fleet.removeTrafficCar(car);
   return {car:car.modelId,officer};
  });
  await expect.poll(patrol,{timeout:12000}).toEqual({car:596,officer:'lapd1'});
  await page.evaluate(()=>(window as any).__game.police().releaseTestDistrict());
  await expect.poll(models,{timeout:15000}).toEqual({car:597,officer:'sfpd1',la:false,laOfficer:true,sfCar:true});
  await expect.poll(patrol,{timeout:12000}).toEqual({car:597,officer:'sfpd1'});
  await page.evaluate(id=>{
   const crowd=(window as any).__game.pedestrians(),officer=crowd.scanPeds.find((p:any)=>p.id===id);
   if(!officer)throw new Error('Expected the old district officer to remain');
   crowd.removeScripted(officer);
  },oldOfficer);
  await expect.poll(async()=>(await models()).laOfficer).toBe(false);
  const position=()=>page.evaluate(()=>(window as any).__game.sim.player.position as {x:number;z:number});
  const start=await position();
  await page.keyboard.down('KeyW');
  try{await expect.poll(async()=>{const p=await position();return Math.hypot(p.x-start.x,p.z-start.z);}).toBeGreaterThan(1);}
  finally{await page.keyboard.up('KeyW');}
 });

test('a full civilian fleet does not prevent wanted police crews arriving',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.police()?.paths);
 const parked=await page.evaluate(async()=>{
  const g=(window as any).__game,fleet=g.fleet(),police=g.police(),p=g.sim.player.position;
  g.traffic().noSpawn=()=>true;
  await police.paths.loadAround(p.x,p.z);
  const nodes=[...police.paths.areas.values()].flatMap((area:any)=>area.nodes).filter((node:any)=>{
   const distance=Math.hypot(node.position[0]-p.x,-node.position[1]-p.z);
   return node.kind==='vehicle'&&distance>10&&distance<80;
  });
  const handles:number[]=[];
  for(const node of nodes.slice(0,200)){
   const car=await fleet.spawnTrafficCar(400,{x:node.position[0],y:node.position[2],z:-node.position[1]},0);
   if(car)handles.push(car.car.body.handle);
   if(handles.length===12)break;
  }
  return handles;
 });
 expect(parked).toHaveLength(12);
 await page.keyboard.type('turnuptheheat');
 await expect.poll(()=>page.evaluate(handles=>{
  const g=(window as any).__game,cars=[...g.fleet().cars];
  return {parked:handles.filter(handle=>cars.some(car=>car.car.body.handle===handle)).length,
   pursuit:g.police().snapshot().units.some((unit:any)=>unit.mission!=='cruise')};
 },parked),{timeout:20000}).toEqual({parked:12,pursuit:true});
 expect(await page.evaluate(()=>(window as any).__game.state().police.error)).toBeNull();
});

test('live pursuit populates off camera and remains playable while shooting and turning',async({page})=>{
 test.setTimeout(90000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await page.keyboard.type('turnuptheheat');await expect.poll(async()=>(await state()).wanted.level).toBe(2);
 await expect.poll(async()=>(await state()).police?.units.length??0,{timeout:20000}).toBeGreaterThan(0);
 await page.keyboard.down('KeyW');await page.waitForTimeout(1800);await page.keyboard.up('KeyW');
 await page.keyboard.press('Backquote');await page.locator('[data-weapon="22"]').click();await expect.poll(async()=>(await state()).weapons.ready).toBe(true);
 await page.mouse.move(400,400);await page.mouse.down();await page.mouse.move(1250,400,{steps:20});await page.mouse.up();
 await page.mouse.down({button:'right'});await page.keyboard.press('ControlLeft');await page.mouse.up({button:'right'});
 await page.waitForTimeout(6000);await page.screenshot({path:'artifacts/combat-pursuit-playtest.png'});
 const s=await state();expect(s.police.error).toBeNull();expect(s.pedestrians.error).toBeNull();expect(s.weapons.error).toBeNull();expect(errors).toEqual([]);
 console.log(JSON.stringify({wanted:s.wanted.level,officers:s.pedestrians.people.filter((p:any)=>p.officer),police:s.police,draws:s.draws}));
});

test('patrols pursue a BMX ridden with keyboard input',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.sim.player.grounded);
 const bike=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().vehicles.create(481,{x:p.x+6,y:-p.z,z:p.y+.5},90);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),bike);
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,h),bike);
 await page.waitForFunction(()=>(window as any).__game.fleet().occupiedBike?.modelId===481);
 await page.keyboard.type('turnuptheheat');
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.wanted.level===2&&s.police?.units.some((u:any)=>u.mission==='far'||u.mission==='close');
 },undefined,{timeout:20000});
 const start=await page.evaluate(()=>{
  const {x,z}=(window as any).__game.fleet().occupiedBike.body.translation();
  return {x,z};
 });
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(start=>{
   const g=(window as any).__game,bike=g.fleet().occupiedBike;
   if(!bike||bike.wrecked)return false;
   const p=bike.body.translation(),v=bike.body.linvel();
   return Math.hypot(p.x-start.x,p.z-start.z)>5&&Math.hypot(v.x,v.z)>2&&g.state().police.units.some((u:any)=>
    (u.mission==='far'||u.mission==='close')&&u.crew>0&&u.speed>1);
  },start,{timeout:12000});
 }finally{await page.keyboard.up('KeyW');}
 const state=await page.evaluate(()=>(window as any).__game.state());
 expect(state.wanted.level).toBe(2);
 expect(state.police.error).toBeNull();
 expect(errors).toEqual([]);
});
