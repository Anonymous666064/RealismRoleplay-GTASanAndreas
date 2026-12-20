import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a failed vehicle download leaves the saved car in its garage until a retry succeeds',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.fleet()&&g.sim.player.grounded;});
 await page.evaluate(async()=>{
  const g=(window as any).__game,garages=g.missionForProfiling().runtime.game.garages,fleet=g.fleet();
  const binary='/src/assets/binary.ts',{WorldDownloadError}=await import(binary) as typeof import('../../src/assets/binary');
  const original=fleet.restoreStoredVehicle.bind(fleet);
  let release!:()=>void;
  const retryGate=new Promise<void>(resolve=>{release=resolve;});
  const probe={attempts:0,failedAt:0,release};(window as any).__garageRestoreProbe=probe;
  fleet.restoreStoredVehicle=async(...args:any[])=>{
   if(args[0].model!==543)return original(...args);
   if(++probe.attempts===1){
    probe.failedAt=g.gameTimeMs();
    throw new WorldDownloadError('Simulated interrupted vehicle download');
   }
   await retryGate;
   return original(...args);
  };
  const x=2505.5,z=1695.2,ground=g.groundAt(x,z,15);
  if(ground===null)throw new Error('Missing garage floor.');
  garages.storedCars[0][0]={model:543,position:[x,-z,ground+1.2],forward:[0,100,0],colours:[1,3,0,0],flags:0,nitroBoosts:0};
  const doorZ=1702.36;g.placePlayer(x,g.groundAt(x,doorZ,20)+.05,doorZ);
 });
 await page.waitForFunction(()=>{
  const probe=(window as any).__garageRestoreProbe;
  return probe.attempts>0&&(window as any).__game.gameTimeMs()>=probe.failedAt+200;
 });
 const garage=()=>page.evaluate(()=>{
  const g=(window as any).__game,garages=g.missionForProfiling().runtime.game.garages,probe=(window as any).__garageRestoreProbe;
  const cars=[...g.fleet().cars].filter((car:any)=>{
   const p=car.car.body.translation();
   return car.modelId===543&&Math.hypot(p.x-2505.5,p.z-1695.2)<3;
  });
  return {state:garages.garages.find((x:any)=>x.name==='cjsafe').doorState,stored:garages.storedCars[0][0]?.model??null,
   attempts:probe.attempts,cars:cars.length,colours:cars[0]?.assets.colourIndices};
 });
 expect(await garage()).toMatchObject({state:0,stored:543,cars:0});
 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')??'{}').storedCars?.[0]?.[0]?.model);
 expect(saved).toBe(543);
 await expect.poll(async()=>(await garage()).attempts).toBe(2);
 expect(await garage()).toMatchObject({state:0,stored:543,cars:0});
 await page.evaluate(()=>(window as any).__garageRestoreProbe.release());
 await expect.poll(garage).toMatchObject({state:1,stored:null,cars:1,attempts:2,colours:[1,3,0,0]});
 expect(errors).toEqual([]);
});

// CGarage::Update's hideout case (the iOS executable's): the Johnson house garage (cjsafe) opens for CJ walking up to
// it and shuts once he walks away. Before, a safehouse garage's door never moved.
test('the Johnson house garage opens for CJ on foot and shuts when he walks off',async({page})=>{
 test.setTimeout(150000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:90000}).toBe(true);
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.missionForProfiling()?.runtime),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const garage=()=>page.evaluate(()=>{const g=(window as any).__game.missionForProfiling().runtime.game.garages.garages.find((x:any)=>x.name==='cjsafe');return g&&{state:g.doorState,position:+g.doorPosition.toFixed(3)};});
 await expect.poll(garage,{timeout:30000}).toMatchObject({state:0,position:0});
 // The garage's box runs from native y -1699.36 north; CJ stands 3 units south of its door (browser z = -native y).
 const stand=(southOfDoor:number)=>page.evaluate(d=>{const g=(window as any).__game,z=1699.36+d;g.placePlayer(2505.5,g.groundAt(2505.5,z,20)+.05,z);},southOfDoor);
 await stand(3);
 await expect.poll(async()=>(await garage())?.state,{timeout:30000}).toBe(1);
 expect((await garage())?.position).toBe(1);
 // Fifteen units off on foot (past four), the door comes down and the garage is shut.
 await stand(15);
 await expect.poll(async()=>(await garage())?.state,{timeout:30000}).toBe(0);
 expect((await garage())?.position).toBe(0);
 expect(errors).toEqual([]);
});
// CStoredCar: a car left in the Johnson house garage is kept when the door comes down (taken out of the world and
// into the save) and stands there again, in its paint, when CJ comes back and the door goes up.
test('the Johnson house garage keeps a car parked in it while shut and puts it back on opening',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:90000}).toBe(true);
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.missionForProfiling()?.runtime&&!!(window as any).__game.fleet()),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const garage=()=>page.evaluate(()=>{const garages=(window as any).__game.missionForProfiling().runtime.game.garages,g=garages.garages.find((x:any)=>x.name==='cjsafe');
  return g&&{state:g.doorState,kept:garages.storedCars[0].filter(Boolean).map((c:any)=>c.model)};});
 await expect.poll(garage,{timeout:30000}).toMatchObject({state:0,kept:[]});
 const stand=(southOfDoor:number)=>page.evaluate(d=>{const g=(window as any).__game,z=1699.36+d;g.placePlayer(2505.5,g.groundAt(2505.5,z,20)+.05,z);},southOfDoor);
 await stand(3);
 await expect.poll(async()=>(await garage())?.state,{timeout:30000}).toBe(1);
 // A Sadler from the cheat, set down in the middle of the garage facing in. (Other Sadlers may be about: the one
 // looked for is the one within a few units of the garage's middle, or of CJ just after the cheat.)
 const sadler=(x=2505.5,z=1695.2)=>page.evaluate(([x,z])=>{const car=[...(window as any).__game.fleet().cars].find((c:any)=>{if(c.assets.vehicle.id!==543||c.disposed)return false;const t=c.car.body.translation();return Math.hypot(t.x-x,t.z-z)<8;});
  if(!car)return null;const t=car.car.body.translation(),q=car.car.body.rotation();
  // The model's forward (the renderer's -z) turned by the body.
  const forward=[-2*(q.x*q.z+q.w*q.y),-2*(q.y*q.z-q.w*q.x),-(1-2*(q.x*q.x+q.y*q.y))];
  return {handle:car.car.body.handle,x:t.x,y:t.y,z:t.z,forward,colours:[...car.assets.colourIndices],components:car.car.components,abandoned:car.abandoned};},[x,z]);
 await page.evaluate(()=>(window as any).__game.spawnVehicle(543));
 const cj=(await state()).player.position;
 await expect.poll(()=>sadler(cj.x,cj.z),{timeout:30000}).not.toBeNull();
 const parked=await sadler(cj.x,cj.z);
 // Turned a little off the garage's line, so a turn lost on the way would show.
 await page.evaluate(handle=>{const g=(window as any).__game;g.placeFleetCar(`handle:${handle}`,2505.5,g.groundAt(2505.5,1695.2,15)+1.2,1695.2,.3);},parked!.handle);
 await page.waitForTimeout(2000);
 // (The ground is found from under the garage roof.)
 const settled=(await sadler())!;expect(settled.handle).toBe(parked!.handle);expect(Math.abs(settled.z-1695.2)).toBeLessThan(.5);expect(settled.y).toBeLessThan(15);
 // CJ walks off: the door comes down, and the Sadler is kept and gone from the street.
 await stand(15);
 await expect.poll(garage,{timeout:30000}).toMatchObject({state:0,kept:[543]});
 expect(await sadler()).toBeNull();
 // The periodic save carries it.
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')??'{}').storedCars?.[0]?.filter(Boolean).map((c:any)=>({model:c.model,components:c.components}))),{timeout:15000}).toEqual([{model:543,components:settled.components}]);
 await page.reload();await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(garage,{timeout:30000}).toMatchObject({state:0,kept:[543]});
 // Back to the door: the Sadler stands where it was, in its paint, before the door goes up.
 await stand(3);
 await expect.poll(async()=>(await garage())?.state,{timeout:30000}).toBe(1);
 expect((await garage())?.kept).toEqual([]);
 const back=(await sadler())!;
 expect(back).not.toBeNull();expect(Math.hypot(back.x-settled.x,back.y-settled.y,back.z-settled.z)).toBeLessThan(.2);
 expect(back.colours).toEqual(settled.colours);
 expect(back.components).toEqual(settled.components);
 // Facing as it was (the forward is kept to hundredths), and abandoned, as RestoreCar leaves it.
 for(let i=0;i<3;i++)expect(Math.abs(back.forward[i]-settled.forward[i])).toBeLessThan(.03);
 expect(Math.abs(settled.forward[0])).toBeGreaterThan(.2);expect(back.abandoned).toBe(true);
 expect(errors).toEqual([]);
});
