import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('quick set-piece cars launch in their assigned mission and blockers wait for an approaching suspect',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;return !!g.police()?.defaultPoliceCar()&&g.groundAt(2478,1666,60)!=null;
 });
 const launch=await page.evaluate(async()=>{
  const g=(window as any).__game,police=g.police(),fleet=g.fleet();
  g.traffic().update=()=>{};
  g.pedestrians().nextCheck=Infinity;
  g.pedestrians().clearPedsInArea({x:2478,z:1666},10);
  fleet.clearCarsInArea({x:2478,z:1666},10);
  police.canSpawn=()=>true;
  const car=await police.spawnSetPieceCar({spawn:[2478,-1666],target:[2490,-1666],mission:'ramPlayerClose',cruise:16,timeNeeded:10000,quick:true});
  if(!car)throw new Error('Quick set-piece car could not spawn');
  const u=police.units.find((u:any)=>u.car===car),v=car.car.body.linvel();
  return {speed:v.x,lateral:v.z,mission:u.mission,pursuit:u.pursuit,siren:u.siren,goForward:u.goForwardUntil};
 });
 expect(launch).toMatchObject({mission:'close',pursuit:'ram',siren:false,goForward:.1});
 expect(launch.lateral).toBeCloseTo(0);
 expect(launch.speed).toBeCloseTo(100/3);
 const blocking=await page.evaluate(async()=>{
  const g=(window as any).__game,police=g.police(),fleet=g.fleet();
  g.missionForProfiling().runtime.game.wanted.setMaximumWantedLevel(2);
  if(g.setWantedLevel(2)!==2)throw new Error('Blocking set-piece fixture requires two stars');
  const suspect=await fleet.spawnTrafficCar(492,{x:2490,y:g.groundAt(2490,1666,60),z:1666},0);
  const blocker=await police.spawnSetPieceCar({spawn:[2478,-1666],target:[2490,-1666],mission:'blockPlayerForwardAndBack',cruise:16,timeNeeded:10000,quick:true});
  if(!suspect||!blocker)throw new Error('Blocking set-piece cars could not spawn');
  const unit=police.units.find((u:any)=>u.car===blocker),p=blocker.car.body.translation(),initial=unit.mission;
  suspect.car.body.setTranslation({x:p.x+20,y:p.y,z:p.z},true);
  const step=(x:number,z=0)=>{
   suspect.car.body.setLinvel({x,y:0,z},true);police.beforeStep(1/60,suspect);
   return {mission:unit.mission,pursuit:unit.pursuit,siren:unit.siren,exiting:unit.leaving.length};
  };
  return {initial,away:step(10),lateral:step(0,10),boundary:step(-2.5),approaching:step(-2.51)};
 });
 expect(blocking.initial).toBe('forwardBack');
 const waiting={mission:'forwardBack',pursuit:'block',siren:false,exiting:0};
 expect(blocking.away).toEqual(waiting);
 expect(blocking.lateral).toEqual(waiting);
 expect(blocking.boundary).toEqual(waiting);
 expect(blocking.approaching).toEqual({...waiting,mission:'close'});
});

test('slow set-piece cars switch phases before ordering the crew out and stay stopped when wanted clears',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;return !!g.police()?.defaultPoliceCar()&&g.groundAt(2478,1666,60)!=null;
 });
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,police=g.police(),fleet=g.fleet();
  g.traffic().update=()=>{};
  g.pedestrians().nextCheck=Infinity;
  g.pedestrians().clearPedsInArea({x:2478,z:1666},10);
  fleet.clearCarsInArea({x:2478,z:1666},10);
  police.canSpawn=()=>true;
  g.missionForProfiling().runtime.game.wanted.setMaximumWantedLevel(2);
  if(g.setWantedLevel(2)!==2)throw new Error('Slow set-piece fixture requires two stars');
  const car=await police.spawnSetPieceCar({spawn:[2478,-1666],target:[2490,-1666],mission:'slowlyDriveTowardsPlayer',cruise:12,timeNeeded:25000,quick:false});
  if(!car)throw new Error('Slow set-piece car could not spawn');
  const unit=police.units.find((u:any)=>u.car===car),at=car.car.body.translation();
  g.placePlayer(2495,g.groundAt(2495,1666,60),1666);
  car.car.body.setTranslation({x:2488.49,y:at.y,z:1666},true);
  police.beforeStep(1/60);
  const enRoute=unit.mission;
  car.car.body.setTranslation({x:2488.5,y:at.y,z:1666},true);
  police.beforeStep(1/60);
  const arrival={mission:unit.mission,leaving:unit.leaving.length};
  police.beforeStep(1/60);
  const stop={mission:unit.mission,leaving:unit.leaving.map((entry:any)=>entry.seat),cruise:unit.cruise,
   driverDelay:unit.driverExitAt-unit.seconds};
  g.setWantedLevel(0);
  police.beforeStep(1/60);
  const clear={mission:unit.mission,throttle:car.autopilot?.throttle,handbrake:car.autopilot?.handbrake};
  for(let frame=0;frame<300&&unit.driverExitAt!==undefined;frame++)police.beforeStep(1/60);
  return {enRoute,arrival,stop,clear,driverLeaving:unit.leaving.some((entry:any)=>entry.seat===0)};
 });
 expect(result).toMatchObject({enRoute:'slowly1',arrival:{mission:'slowly2',leaving:0},
  stop:{mission:'stopForever',leaving:[1],cruise:0},clear:{mission:'stopForever',throttle:0,handbrake:true},driverLeaving:true});
 expect(result.stop.driverDelay).toBeGreaterThanOrEqual(3);
 expect(result.stop.driverDelay).toBeLessThan(5);
});

// CSetPieces: with one star on foot inside the set piece at (2295–2302, −1772 to −1761), two cops appear at its spawn
// points (2263, −1780) and (2327, −1821).
test('a foot set piece starts at zero stars and sends both cops after a failed pair retries',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await expect.poll(async()=>(await state()).setPieces?.count,{timeout:30000}).toBe(209);
 // Walk the streaming over first (a far teleport into unloaded collision pauses the game), then stand in the area.
 for(const [x,z] of [[2400,1740],[2330,1760]]){
  await page.evaluate(({x,z})=>{const g=(window as any).__game;const y=g.groundAt(x,z,60);if(y!==null)g.placePlayer(x,y,z);},{x,z});
  await page.waitForTimeout(2500);
 }
 const officers=async()=>(await state()).pedestrians.people.filter((p:any)=>p.officer&&p.health>0).map((p:any)=>[Math.round(p.position.x),Math.round(-p.position.z)]);
 const before=(await officers()).length;
 await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),original=crowd.spawnOfficer;
  g.__pair={first:null,failed:false};
  crowd.spawnOfficer=async function(...args:any[]){
   const at=args[2];
   if(args[6]&&Math.hypot(at.x-2327,at.z-1821)<2){g.__pair.failed=true;g.__pair.wanted=g.state().wanted.level;return false;}
   const id=await original.apply(this,args);
   if(typeof id==='number'&&args[6]&&Math.hypot(at.x-2263,at.z-1780)<2){
    const cop=crowd.people.find((p:any)=>p.id===id);
    g.__pair.first={id,grace:cop.neededUntil-crowd.clock};g.__pair.restore=()=>{crowd.spawnOfficer=original;};
   }
   return id;
  };
 });
 await page.evaluate(()=>{const g=(window as any).__game;g.setWantedLevel(0);g.placePlayer(2298.5,g.groundAt(2298.5,1766.5,60),1766.5);});
 await page.waitForTimeout(1500);
 // A region swap near the alley fence can pause on its obstruction check; the previous terrain stays usable.
 if((await state()).paused)await page.getByRole('button',{name:'Resume game',exact:true}).click();
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.__pair.failed&&g.setPieces().lastGeneration.some((t:number)=>t>0);});
 const failed=await page.evaluate(()=>{
  const g=(window as any).__game,{first,failed,restore,wanted}=g.__pair;
  const remains=g.pedestrians().people.some((p:any)=>p.id===first?.id);
  restore?.();
  g.setWantedLevel(1);
  return {grace:first?.grace,failed,remains,wanted};
 });
 expect(failed).toMatchObject({failed:true,remains:false,wanted:0});
 expect(failed.grace).toBeCloseTo(10);
 await expect.poll(async()=>(await officers()).length,{timeout:30000}).toBeGreaterThanOrEqual(before+2);
 const cops=await officers();expect(cops.length).toBeGreaterThanOrEqual(before+2);
 const near=(x:number,y:number)=>cops.some(([cx,cy]:number[])=>Math.hypot(cx-x,cy-y)<25);
 expect(near(2263,-1780)||near(2327,-1821)).toBe(true);
 expect(errors).toEqual([]);
});
