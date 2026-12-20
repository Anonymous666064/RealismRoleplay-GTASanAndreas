import {expect,test} from '@playwright/test';

test('ambient traffic draws motorcycles without a forced model near the beach',async({page},testInfo)=>{
 test.setTimeout(120000);
 await page.addInitScript(()=>{
  let seed=89107;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000);
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({
   version:1,savedLocation:{x:640,y:-1700,z:14,heading:1,timeMinutes:720},
  }));
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.traffic()?.snapshot().ready&&g.fleet()?.snapshot().zone&&g.sim.player.grounded;
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,traffic=g.traffic().snapshot(),fleet=g.fleet();
  return {location:g.sim.player.position,zone:fleet.snapshot().zone,forced:fleet.forceRandomCarModel(),
   movingBikes:traffic.motorcycles.filter((d:any)=>d.distance>4),faults:g.state().subsystemFaults};
 });
 await expect.poll(async()=>(await read()).movingBikes.length,{timeout:75000}).toBeGreaterThan(0);
 const sample=await read();
 expect(sample.forced).toBe(-1);
 expect(sample.faults).toEqual([]);
 await testInfo.attach('unforced motorcycle traffic',{body:JSON.stringify(sample),contentType:'application/json'});
});

test('zone motorcycle models appear in moving traffic and can be taken over by the player',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{x:2510,y:-1680,z:13.2,heading:1,timeMinutes:720}})));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>{const g=(window as any).__game;return g?.traffic()?.snapshot().ready&&g.fleet()?.snapshot().zone&&g.sim.player.grounded;},undefined,{timeout:60000});
 const catalogModels=await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet(),zone=fleet.currentZone,random=Math.random;
  let seed=89107;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/0x100000000);
  try{
   // Select from the real BEACH roster using the civilian path and its normal eligibility filter.
   fleet.currentZone={...zone,populationType:8,livePopulationType:8};
   return [...new Set(Array.from({length:2000},()=>fleet.civilianModelInMemory()).filter(id=>fleet.isTrafficMotorcycle(id)))];
  }finally{fleet.currentZone=zone;Math.random=random;}
 });
 expect(catalogModels).toContain(461);
 expect(catalogModels).toContain(462);

 await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet();
  // Use a repeatable model on the live street so the test does not wait for a random roster draw.
  fleet.forceRandomCarModel=()=>461;
  for(const car of fleet.cars)if(car.trafficOrigin)fleet.removeTrafficCar(car);
 });
 const rider=await page.waitForFunction(()=>{
  const g=(window as any).__game,row=g.traffic().snapshot().motorcycles.find((d:any)=>d.modelId===461&&d.distance>4);
  if(!row)return false;
  const pose=g.occupants().positionOf(`motorcyclist:${row.handle}`);
  return pose&&Math.hypot(pose.x-row.position.x,pose.z-row.position.z)<1?row.handle:false;
 },undefined,{timeout:45000});
 const handle=await rider.jsonValue();
 const flee=await page.evaluate(handle=>{
  const g=(window as any).__game,traffic=g.traffic();
  const bike=[...g.fleet().bikes].find((b:any)=>b.body.handle===handle) as any;
  const read=()=>traffic.snapshot().motorcycles.find((d:any)=>d.handle===handle);
  const shot=(distance:number,silent:boolean)=>{
   const p=bike.worldPoint(bike.seat()),h=bike.heading();
   const origin={x:p.x+distance*Math.sin(h),y:p.y,z:p.z+distance*Math.cos(h)};
   traffic.gunShot({origin,muzzle:origin,silent,byPlayer:true});
   return read().mission;
  };
  const maker=traffic.driverDecisionMaker;
  traffic.driverDecisionMaker=(vehicle:any)=>vehicle===bike?3:maker?.(vehicle);
  try{
   const far=shot(46,false),behind=shot(-8,true),near=shot(8,false);
   return {far,behind,near,cruiseSpeed:read().cruiseSpeed};
  }finally{traffic.driverDecisionMaker=maker;}
 },handle);
 expect(flee).toEqual({far:'cruise',behind:'cruise',near:'fleeScene',cruiseSpeed:40});
 const shot=await page.evaluate(handle=>{
  const weapons=(window as any).__game.weapons(),target=weapons.seatedPeds(true,handle).find((seat:any)=>seat.kind==='motorcyclist');
  return target?.hitSpheres?.().length?weapons.onSeatedShot(target,1,22,3,'ped'):null;
 },handle);
 expect(shot).toBe('hit');
 await page.evaluate(async handle=>{
  const g=(window as any).__game,traffic=g.traffic(),bike=[...g.fleet().bikes].find((b:any)=>b.body.handle===handle) as any;
  traffic.holdMotorcycle=(b:any)=>b===bike;
  const path='/tests/fixtures/native-render-dependencies.ts',{THREE}=await import(path);
  const p=bike.body.translation(),heading=bike.heading();
  bike.body.setLinvel({x:0,y:0,z:0},true);
  g.placePlayer(p.x+Math.cos(heading)*1.1,p.y,p.z-Math.sin(heading)*1.1);
  g.render().fixedCamera={position:new THREE.Vector3(p.x+4,p.y+2,p.z+3),target:()=>new THREE.Vector3(p.x,p.y+.7,p.z),nativeMode:0};
 },handle);
 await page.waitForFunction(()=>{const r=(window as any).__game.render();return r.fixedCamera&&r.camera.position.distanceTo(r.fixedCamera.position)<.1;});
 await page.screenshot({path:test.info().outputPath('civilian-motorcycle.png')});
 await page.keyboard.press('KeyF');
 await expect.poll(()=>page.evaluate(()=>((window as any).__game.fleet().occupiedBike?.body.handle??null)),{timeout:12000}).toBe(handle);
 const after=await page.evaluate(handle=>{
  const g=(window as any).__game,bike=g.fleet().occupiedBike;
  return {id:bike.modelId,autopilot:!!bike.autopilot,riding:bike.ambientRider,drawn:!!g.occupants().positionOf(`motorcyclist:${handle}`),faults:g.state().subsystemFaults};
 },handle);
 expect(after).toEqual({id:461,autopilot:false,riding:false,drawn:false,faults:[]});
 expect(errors).toEqual([]);
});
