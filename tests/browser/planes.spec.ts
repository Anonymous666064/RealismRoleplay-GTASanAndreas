import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
test('map hangar launches an original plane into the continuous world',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().fleet!==null)).toBe(true);
 await endStoryMission(page);
 await page.keyboard.press('KeyM');await page.getByLabel('Aircraft',{exact:true}).selectOption('476');await page.getByRole('button',{name:'Fly from Verdant Meadows',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().aircraft?.occupied),{timeout:30000}).toBe(true).catch(async error=>{console.log(await page.locator('body').innerText());throw error;});
 await expect.poll(()=>page.evaluate(async()=>{
  const path='/src/world/nativeDayNight.ts',{nativeDayNightBalance}=await import(path);
  const game=(window as any).__game,plane=game.fleet().occupiedPlane;
  const light=game.render().lighting.nativeWorldAmbient,night=nativeDayNightBalance(game.state().timeMinutes);
  const contact=plane.contactBrightness(night),factor=(light.reduce((sum:number,n:number)=>sum+n,0)/3+contact)*.95+.05;
  return {directional:Math.abs(plane.ambient.directMultiplier.value-factor)<1e-6,
   reflection:Math.abs(plane.reflection.state.specIntensity.value-factor*1.85)<2e-6};
 })).toEqual({directional:true,reflection:true});
 expect(await page.evaluate(()=>(window as any).__game.pedestrians().gangResidencyBlocked())).toBe(true);
 await page.screenshot({path:'artifacts/plane-runway.png'});
 const before=await page.evaluate(()=>(window as any).__game.state().aircraft);
 expect(Math.hypot(before.position.x-321.52,before.position.z+2502.31)).toBeLessThan(2);
 expect(Math.abs(before.rotation.y)).toBeGreaterThan(.65);
 expect(before.rotation.y*before.rotation.w).toBeGreaterThan(0);
 // World streaming can pause simulation. Fly by the airspeed and altimeter.
 await page.keyboard.down('KeyW');
 await page.waitForFunction(()=>(window as any).__game.state().aircraft.airspeed>=26,undefined,{timeout:30000});
 await page.keyboard.down('ArrowDown');
 try{await page.waitForFunction(()=>(window as any).__game.state().aircraft.altitude>8,undefined,{timeout:15000});}
 finally{await page.keyboard.up('ArrowDown');}
 const after=await page.evaluate(()=>(window as any).__game.state().aircraft);console.log(JSON.stringify({before,after,state:await page.evaluate(()=>(window as any).__game.state().following)}));
 await page.screenshot({path:'artifacts/plane-flight.png'});
 expect(after.airspeed).toBeGreaterThan(15);expect(after.position.y-before.position.y).toBeGreaterThan(4);expect(after.grounded).toBe(false);
 const zones=await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet(),sim=g.sim;
  const original=sim.streamingFocus;
  const sample=(x:number,y:number,z:number)=>{
   sim.streamingFocus=()=>({x,y,z});fleet.updatePopulationZone();
   const zone=fleet.snapshot().zone;
   return {index:zone.zoneInfoIndex,type:zone.populationType,liveType:zone.livePopulationType,dealerStrength:zone.dealerStrength};
  };
  const runtimeZones=g.missionForProfiling().runtime.game.zones;
  try{
   const runway=sample(322,20,-2502),info=runtimeZones.at(runway.index);
   const oldStrength=info.dealerStrength,oldType=info.popType,oldNoCops=info.noCops;
   try{
    info.popType=4;info.noCops=false;
    const sampled=sample(322,20,-2502),before={caps:fleet.pedLimits(),cops:fleet.pedTargets().cops};
    info.dealerStrength=111;info.popType=8;
    const held=sample(2494,950,1678);
    const liveGroups=fleet.popRow(8).groups;
    const after={caps:fleet.pedLimits(),cops:fleet.pedTargets().cops,rosterType:fleet.pedZone().zoneType,
     scriptType:g.missionForProfiling().runtime.world.currentPopulationZoneType(),liveGroups:fleet.pedZone().groups===liveGroups};
    // Stage the population event without changing the flight or spawning a combat encounter.
    g.pedestrians().onKill({id:-1,officer:false,pedType:'DEALER',byPlayer:true});
    const heldAfterLoss=info.dealerStrength;
    const grove=sample(2494,14,1678);
    return {sampled,held,heldAfterLoss,grove,before,after};
   }finally{info.dealerStrength=oldStrength;info.popType=oldType;info.noCops=oldNoCops;}
  }finally{sim.streamingFocus=original;fleet.updatePopulationZone();}
 });
 expect(zones.held).toEqual({...zones.sampled,liveType:8,dealerStrength:111});
 expect(zones.before.cops).toBeGreaterThan(0);
 expect(zones.after).toEqual({caps:zones.before.caps,cops:0,rosterType:8,scriptType:4,liveGroups:true});
 expect(zones.heldAfterLoss).toBe(110);
 expect(zones.grove.index).not.toBe(zones.sampled.index);
 // CHud::DrawRadar: a plane shows the altimeter beside the radar, its mark above the bar's foot once airborne.
 await expect(page.locator('.radar-altimeter')).toBeVisible();await expect(page.locator('.radar-altimeter-mark')).toBeVisible();
 expect(Number(await page.locator('.radar-altimeter-mark').evaluate(e=>getComputedStyle(e).getPropertyValue('--height')))).toBeGreaterThan(0);
 await page.keyboard.press('KeyG');await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().aircraft.gearUp)).toBe(true);
 // CVehicle::CanPedJumpOutCar has no altitude rule for aircraft: F in flight (v2D² ≥ 0.1 units/frame) jumps out, and
 // without a parachute CJ falls with the plane's speed.
 // Leave enough clear air below the exit point for the following frame to still observe a fall.
 const climbDeadline=Date.now()+20000;
 let clearToExit=false,pullingUp=false;
 try{
  while(Date.now()<climbDeadline){
   const flight=await page.evaluate(()=>(window as any).__game.state().aircraft);
   if(flight.altitude>15&&Math.hypot(flight.velocity.x,flight.velocity.z)>18){clearToExit=true;break;}
   const q=flight.rotation,pitch=Math.asin(Math.max(-1,Math.min(1,2*(q.w*q.x-q.y*q.z))));
   if(pullingUp&&pitch>.32){await page.keyboard.up('ArrowDown');pullingUp=false;}
   else if(!pullingUp&&pitch<.2){await page.keyboard.down('ArrowDown');pullingUp=true;}
   await page.waitForTimeout(90);
  }
 }finally{if(pullingUp)await page.keyboard.up('ArrowDown');}
 expect(clearToExit).toBe(true);
 await page.keyboard.press('KeyF');await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().aircraft)).toBeNull();
 expect(await page.evaluate(()=>(window as any).__game.pedestrians().gangResidencyBlocked())).toBe(false);
 expect(await page.evaluate(()=>(window as any).__game.state().player.grounded)).toBe(false);await page.keyboard.up('KeyW');
 await page.keyboard.press('KeyM');await page.getByLabel('Map destination').selectOption('ls-airport');await expect(page.locator('.map-status')).toContainText('Waypoint');
 const paused=await page.evaluate(()=>(window as any).__game.state().player.position);await page.waitForTimeout(300);expect(await page.evaluate(()=>(window as any).__game.state().player.position)).toEqual(paused);
 expect(errors).toEqual([]);
});

test('a helicopter refreshes gang rosters while hovering but holds them in forward flight',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.keyboard.press('KeyM');await page.getByLabel('Aircraft',{exact:true}).selectOption('487');
 await page.getByRole('button',{name:'Fly from Verdant Meadows',exact:true}).click();
 await page.waitForFunction(()=>{
  const g=(window as any).__game;return g.fleet()?.occupiedPlane?.helicopter&&g.fleet().occupiedPlane.grounded&&g.pedestrians()?.gangRoster;
 });
 await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  crowd.gangsNeeded=()=>1;
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,heli=g.fleet().occupiedPlane,crowd=g.pedestrians(),v=heli.body.linvel();
  return {grounded:heli.grounded,up:v.y,speed:Math.hypot(v.x,v.z),blocked:crowd.gangResidencyBlocked(),time:g.gameTimeMs(),
   pedMask:crowd.gangRoster.loaded,carGangs:g.fleet().snapshot().gangCars.map(([gang]:[number,number])=>gang)};
 });
 await expect.poll(read).toMatchObject({grounded:true,blocked:false,pedMask:1,carGangs:[0]});
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const s=await read();return !s.grounded&&s.up>5&&s.speed<=5&&s.blocked===false;
  },{timeout:18000}).toBe(true);
  await page.evaluate(()=>{(window as any).__game.pedestrians().gangsNeeded=()=>2;});
  await expect.poll(read).toMatchObject({grounded:false,blocked:false,pedMask:2,carGangs:[1]});
  await page.keyboard.down('ArrowUp');
  try{
   await expect.poll(async()=>{
    const s=await read();return s.speed>5&&s.blocked===true&&s.pedMask===2&&s.carGangs.join()==='1';
   },{timeout:12000}).toBe(true);
   const switchedAt=await page.evaluate(()=>{
    const g=(window as any).__game;g.pedestrians().gangsNeeded=()=>1;return g.gameTimeMs();
   });
   await expect.poll(async()=>(await read()).time).toBeGreaterThan(switchedAt+250);
   expect(await page.evaluate(()=>typeof (window as any).__game.fleet().gangCarModel(0))).toBe('undefined');
   expect(await read()).toMatchObject({blocked:true,pedMask:2,carGangs:[1]});
  }finally{await page.keyboard.up('ArrowUp');}
 }finally{await page.keyboard.up('KeyW');}
});

test('an ambient aircraft receives the changing three-axis wind in a sandstorm',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().fleet!==null)).toBe(true);
 await endStoryMission(page);
 await page.keyboard.press('KeyM');await page.getByLabel('Aircraft',{exact:true}).selectOption('476');
 await page.getByRole('button',{name:'Fly from Verdant Meadows',exact:true}).click();
 await page.waitForFunction(()=>(window as any).__game.fleet()?.occupiedPlane?.grounded);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.forceWeatherNow(19));
 await page.waitForFunction(()=>{
  const {weather}=(window as any).__game.state();return weather.wind===1.5&&Math.abs(weather.windDir.z)>.01;
 });
 const read=()=>page.evaluate(()=>{
  const game=(window as any).__game,{windDir}=game.state().weather,plane=game.fleet().occupiedPlane;
  return {wind:[windDir.x,windDir.y,windDir.z],flight:plane.flightWind(1),occupied:plane.occupied};
 });
 const first=await read();expect(first.occupied).toBe(true);expect(first.flight).toEqual(first.wind.map((value:number)=>-value));
 await page.waitForFunction(previous=>{
  const {windDir}=(window as any).__game.state().weather;return Math.abs(windDir.z-previous)>.01;
 },first.wind[2]);
 const next=await read();expect(next.flight).toEqual(next.wind.map((value:number)=>-value));
});

test('all supported aircraft assemble and dispose their original assets',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{WorldPlane,PLAYABLE_PLANES},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/simulation/WorldPlane.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href)),sim=new Simulation(),scene=new THREE.Scene(),models=[];
  try{for(const id of Object.keys(PLAYABLE_PLANES)){const assets=await catalog.load(Number(id));const p=new WorldPlane(sim,scene,assets,{x:0,y:100,z:0});p.update(1);models.push(p.snapshot());p.dispose();}return {models,children:scene.children.length};}finally{sim.dispose();}
 });
 expect(result.models).toHaveLength(21);expect(result.models.map(p=>p.modelId)).toEqual(expect.arrayContaining([464,465,501,592]));expect(result.children).toBe(0);
});

test('aircraft retain the native packed wheel lighting through missing contact and gear retraction',async({page})=>{
 await page.goto('/models.html');
 const results=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{WorldPlane},{Simulation},{THREE,RAPIER},{aircraftSuspensionProbes},{nativeCollisionSurface},{PED_SOLVER_GROUPS}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/simulation/WorldPlane.ts','/src/simulation/Simulation.ts',
   '/tests/fixtures/native-render-dependencies.ts','/src/simulation/nativeAircraftBase.ts','/src/simulation/nativeWheelSurface.ts','/src/simulation/solverGroups.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const results=[];
  for(const id of [520,487]){
   const sim=new Simulation(),assets=await catalog.load(id),position={x:0,y:30,z:0};
   const plane=new WorldPlane(sim,new THREE.Scene(),assets,position);
   plane.remoteControlled=true;
   plane.setGear(true);
   const {suspensionUpperLimit:upper,suspensionLowerLimit:lower}=plane.handling.values;
   const {type,frontWheelSize,rearWheelSize}=assets.vehicle;
   const lines=aircraftSuspensionProbes(assets.model.frames,type==='plane',upper,lower,frontWheelSize,rearWheelSize);
   const sources=new Map(),samples=()=>[0,1,2,3].map(wheel=>plane.collisionLightForWheel(wheel));
   const input={throttle:0,pitch:0,roll:0,rudder:0,brake:false};
   const vehicle=sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
   const patch=(line:any,fraction:number,brightness:number,body?:any)=>{
    const {start,lineLength}=line,x=start.x,y=position.y+start.z-lineLength*fraction,z=-start.y;
    const desc=RAPIER.ColliderDesc.cuboid(.08,.025,.08).setTranslation(x,y-.025,z);
    const collider=sim.world.createCollider(desc,body);
    sources.set(collider.handle,{kind:'box',surface:{material:0,brightness}});
    return collider;
   };
   try{
    const initial=plane.contactBrightness(0);
    patch(lines[0],.40,0x2c);patch(lines[2],.50,0x60);patch(lines[3],.60,0xff);
    patch(lines[0],.20,0xee).setSensor(true);
    patch(lines[1],.20,0xdd).setSolverGroups(PED_SOLVER_GROUPS);
    const lightAt=(hit:any,wheel:number)=>{
     if(hit.collider.parent()?.handle===vehicle.handle)return [0xff,0x07,0x1a,0x2c][wheel];
     const source=sources.get(hit.collider.handle);
     return source&&nativeCollisionSurface(source,hit)?.light;
    };
    sim.world.step();plane.body.setTranslation(position,true);
    plane.beforeStep(1/60,input,lightAt);
    const ground=samples(),brightness=[0,.25,1].map(night=>plane.contactBrightness(night));
    plane.body.setTranslation({...position,y:position.y+5},true);
    plane.beforeStep(1/60,input,lightAt);
    const miss=samples();
    patch(lines[1],.50,0x10,vehicle);sim.world.step();plane.body.setTranslation(position,true);
    plane.beforeStep(1/60,input,lightAt);
    results.push({initial,ground,brightness,miss,vehicle:samples(),vehicleBrightness:plane.contactBrightness(.25)});
   }finally{plane.dispose();sim.dispose();}
  }
  return results;
 });
 const captured={initial:0.2666666805744171,ground:[44,72,96,255],brightness:[0.2916666865348816,0.27500003576278687,0.22500000894069672],
  miss:[44,72,96,255],vehicle:[44,7,96,255],vehicleBrightness:0.2604166865348816};
 expect(results).toEqual([captured,captured]);
});

test('the Rustler renders its propeller at the simulated phase during an engine cut',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{WorldPlane},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/simulation/WorldPlane.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href)),sim=new Simulation();
  const aircraft=new WorldPlane(sim,new THREE.Scene(),await catalog.load(476),{x:0,y:100,z:0});
  try{
   sim.player.position={x:0,y:100,z:0};aircraft.remoteControlled=true;aircraft.frozen=true;
   aircraft.engineRunning=false;aircraft.propSpeed=Math.fround(.18);
   const prop=aircraft.root.getObjectByName('static_prop'),start=prop.matrix.elements.slice(12,15);
   aircraft.beforeStep(1/60,{throttle:0,pitch:0,roll:0,rudder:0,brake:false});aircraft.update(1);
   return {start,pivot:prop.matrix.elements.slice(12,15),rotation:prop.matrix.elements[8],engineOn:aircraft.engineOn};
  }finally{aircraft.dispose();sim.dispose();}
 });
 expect(result.engineOn).toBe(false);
 expect(result.pivot).toEqual(result.start);
 expect(result.rotation).toBeCloseTo(Math.sin(Math.fround(Math.fround(.18)*Math.fround(50/60))*2),7);
});

test('Dodo can land, brake to a stop and exit on clear ground',async({page})=>{
 await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{WorldPlane},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/simulation/WorldPlane.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const c=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href)),sim=new Simulation(),scene=new THREE.Scene();
  // Test fixture floor isolates landing dynamics from streaming timing.
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(2000,1,2000).setTranslation(0,-1,0));
  const plane=new WorldPlane(sim,scene,await c.load(593),{x:0,y:20,z:0});sim.player.position={x:0,y:20,z:0};plane.interact();plane.body.setLinvel({x:0,y:0,z:-25},true);
  try{for(let i=0;i<3600;i++){plane.beforeStep(1/60,{throttle:0,pitch:0,roll:0,rudder:0,brake:true});sim.world.step();plane.afterStep();}const landed=plane.snapshot(),message=plane.interact();return {landed,message,occupied:plane.occupied,collider:sim.playerCollider.isEnabled(),gear:plane.toggleGear()};}finally{plane.dispose();sim.dispose();}
 });
 console.log(JSON.stringify(result));expect(result.landed.grounded).toBe(true);expect(Math.hypot(result.landed.velocity.x,result.landed.velocity.z)).toBeLessThan(2);expect(result.occupied).toBe(false);expect(result.collider).toBe(true);expect(result.gear).toContain('fixed');
});

test('original aircraft wheels roll without changing their centers or accumulating render drift',async({page})=>{
 await page.goto('/models.html');
 const results=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{WorldPlane,PLAYABLE_PLANES},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/simulation/WorldPlane.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const c=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href)),sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,1,100).setTranslation(0,-1,0));sim.world.step();
  try{const results=[];for(const id of Object.keys(PLAYABLE_PLANES)){
   const plane=new WorldPlane(sim,scene,await c.load(Number(id)),{x:0,y:1,z:0});
   try{
    const wheels:any[]=[];plane.root.traverse((o:any)=>{if(/^wheel_.*_dummy$/.test(o.name))wheels.push(o);});
    if(!wheels.length)continue; // Skid-equipped helicopters have no rolling wheels.
    const matrices=()=>wheels.map(o=>[...o.matrix.elements]);const before=matrices();
    plane.body.setLinvel({x:0,y:0,z:-12},true);plane.beforeStep(1/60,{throttle:0,pitch:0,roll:0,rudder:0,brake:false});plane.update(1);
    const after=matrices();plane.update(1);const repeated=matrices();plane.update(0);const previous=matrices();
    results.push({id,before,after,repeated,previous});
   }finally{plane.dispose();}
  }return results;}finally{sim.dispose();}
 });
 expect(results.length).toBeGreaterThanOrEqual(7);
 expect(results.map(r=>Number(r.id))).toEqual(expect.arrayContaining([476,511,512,513,519,553,593]));
 for(const result of results){
  expect(result.before.length,`model ${result.id} wheel frames`).toBeGreaterThan(0);
  expect(result.after).not.toEqual(result.before);expect(result.repeated).toEqual(result.after);expect(result.previous).toEqual(result.before);
  result.after.forEach((matrix:number[],i:number)=>expect(matrix.slice(12,15)).toEqual(result.before[i].slice(12,15)));
 }
});
