import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';
import {TASK} from '../../src/ped/nativeDecisionMaker';

for(const kind of ['traffic','gang left','gang right'])test(`wounded ${kind} occupants retain health through animated carjacking and crew exit`,async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);await page.waitForFunction(()=>{const g=(window as any).__game;return g?.state().player.grounded&&g.pedestrians()?.snapshot().ready&&g.driveby()?.snapshot().ready&&g.traffic()?.snapshot().ready;},undefined,{timeout:60000});await page.evaluate(()=>(window as any).__game.sim.playerCanBeDamaged=false);
 if(kind==='traffic')await page.waitForFunction(()=>{const g=(window as any).__game;const d=g.traffic().drivers.find((d:any)=>!d.gone&&!d.dead&&!d.dying&&!d.fled&&!d.raged&&!d.car.occupied&&!d.car.driverOut&&!d.car.wrecked&&d.car.autopilot&&g.weapons().seatedPeds().some((t:any)=>t.kind==='traffic'&&t.car===d.car&&t.head));if(!d)return false;g.__exitWoundedCar=d.car;g.__exitWoundedDriver=d;return true;},undefined,{timeout:60000});
 await page.evaluate(async kind=>{const g=(window as any).__game,m=g.missionForProfiling(),at={x:2480,y:g.groundAt(2480,1668,40),z:1668};let car=g.__exitWoundedCar;
  if(kind!=='traffic'){car=await g.fleet().spawnTrafficCar(492,at,Math.PI/2);if(!car||!g.driveby().adoptAttackCar(car,0))throw Error('Native gang crew unavailable');g.__exitWoundedCar=car;}else if(!g.placeFleetCar(`handle:${car.car.body.handle}`,at.x,at.y+.7,at.z,Math.PI/2))throw Error('Traffic car unavailable');
  const handle=m.vehicles.handleFor(car,car.modelId);m.runtime.world.freezeVehiclePosition(handle,true);car.holdForEntry=true;g.__exitOldPedIds=g.pedestrians().people.map((p:any)=>p.id);g.placePlayer(2486,g.groundAt(2486,1662,40)+.05,1662);
 },kind);
 await page.waitForFunction(kind=>{const g=(window as any).__game,car=g.__exitWoundedCar;return g.weapons().seatedPeds().filter((t:any)=>t.car===car&&!!t.head).length===(kind==='traffic'?1:2);},kind,{timeout:45000});
 if(kind!=='traffic'){
  await page.evaluate(()=>{
   const g=(window as any).__game,gang=g.driveby(),car=g.__exitWoundedCar,shot=gang.seatedShot;
   const p=car.car.body.translation();
   g.placePlayer(p.x+7,g.groundAt(p.x+7,p.z+4,40)+.05,p.z+4);
   gang.seatedShot=(...args:any[])=>{
    if(args[3]===car)g.__exitGangSource=args[5]?.shooter;
    return shot(...args);
   };
  });
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,car=g.__exitWoundedCar,tracked=g.__exitGangSource?.mountedPosition(),seat=car.worldPoint(car.seat('right'));
   return !!tracked&&Math.hypot(tracked.x-seat.x,tracked.y-seat.y,tracked.z-seat.z)<.001;
  }),{timeout:15000}).toBe(true);
 }
 const wounded=await page.evaluate(kind=>{const g=(window as any).__game,car=g.__exitWoundedCar,w=g.weapons(),targets=w.seatedPeds().filter((t:any)=>t.car===car);for(const target of targets)w.damageSeated(target,target.seat?40:25,22,false,3,'ped');g.police().law.setLevel(0);const d=g.traffic().driverOf(car),gang=g.driveby().units.find((u:any)=>u.car===car),models=kind==='traffic'?[d.model]:[gang.driver,gang.shooter.model],health=kind==='traffic'?[d.vitals.health]:[gang.driverHealth,gang.shooterHealth];g.__exitExpectedModels=models.map((model:any)=>typeof model==='number'?g.pedestrians().catalog.modelNames[model]:model);return {models:g.__exitExpectedModels,health};},kind);
 expect(wounded.health.every((health:number)=>health>0&&health<100)).toBe(true);await page.locator('canvas.world').click({position:{x:400,y:300}});
 await page.evaluate(side=>{const g=(window as any).__game,car=g.__exitWoundedCar,t=car.car.body.translation(),h=car.heading(),k=side==='right'?-1:1;g.placePlayer(t.x+k*Math.cos(h)*2.6,t.y-.5,t.z-k*Math.sin(h)*2.6);},kind==='gang right'?'right':'left');await page.waitForTimeout(1200);await page.keyboard.press('KeyF');
 await page.waitForFunction(()=>{const g=(window as any).__game;return [...g.carEntry().populationExits()].some((p:any)=>p.car===g.__exitWoundedCar);},undefined,{timeout:15000});
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.carEntry().phase==='seated'&&g.carEntry().npcPoses().every((p:any)=>p.pose.car!==g.__exitWoundedCar);},undefined,{timeout:45000});
 await page.waitForFunction(count=>{const g=(window as any).__game,t=g.__exitWoundedCar.car.body.translation();const out=g.pedestrians().people.filter((p:any)=>!g.__exitOldPedIds.includes(p.id)&&g.__exitExpectedModels.some((model:string)=>model.toLowerCase()===(typeof p.modelRef==='number'?g.pedestrians().catalog.modelNames[p.modelRef]:p.modelRef).toLowerCase())&&Math.hypot(p.actor.player.position.x-t.x,p.actor.player.position.z-t.z)<16);g.__exitWoundedPeople=out;return out.length===count;},kind==='traffic'?1:2,{timeout:15000});
 const after=await page.evaluate(()=>{const g=(window as any).__game;return g.__exitWoundedPeople.map((p:any)=>({health:p.health,armour:p.armour,fallClip:p.fallClip??null}));});writeFileSync(`artifacts/occupant-exit-vitals-${kind.replace(' ','-')}.json`,JSON.stringify({wounded,after,errors},null,2));expect(after.map((p:any)=>p.health).sort((a:number,b:number)=>a-b)).toEqual([...wounded.health].sort((a:number,b:number)=>a-b));expect(after.every((p:any)=>p.armour===0)).toBe(true);expect(after.filter((p:any)=>p.fallClip?.includes('jacked'))).toHaveLength(1);expect(errors).toEqual([]);
 if(kind!=='traffic')expect(await page.evaluate(health=>{
  const g=(window as any).__game,shooter=g.__exitWoundedPeople.find((p:any)=>p.health===health);
  const at=shooter.body.translation(),tracked=g.__exitGangSource.mountedPosition();
  g.pedestrians().removeScripted(shooter);
  return {tracked:!!tracked&&Math.hypot(tracked.x-at.x,tracked.y-at.y,tracked.z-at.z)<.001,ended:g.__exitGangSource.mountedPosition()===undefined};
 },wounded.health[1])).toEqual({tracked:true,ended:true});
});

test('a wounded traffic driver keeps his health at the burning-car exit handoff',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);await page.waitForFunction(leaveTask=>{const g=(window as any).__game,t=g?.traffic();if(!g?.pedestrians()?.snapshot().ready||!t)return false;const d=t.drivers.find((d:any)=>!d.gone&&!d.dead&&!d.dying&&!d.fled&&!d.raged&&!d.car.occupied&&!d.car.driverOut&&!d.car.wrecked&&d.car.autopilot&&t.driverFireTask(d.car)===leaveTask&&g.weapons().seatedPeds().some((t:any)=>t.car===d.car&&t.kind==='traffic'));if(!d)return false;g.__burnExitDriver=d;return true;},TASK.leaveCarAndFlee,{timeout:60000});
 const before=await page.evaluate(()=>{const g=(window as any).__game,d=g.__burnExitDriver,car=d.car,p=g.sim.player.position;g.sim.playerCanBeDamaged=false;g.placeFleetCar(`handle:${car.car.body.handle}`,p.x+10,p.y+.5,p.z,0);car.holdForEntry=true;const target=g.weapons().seatedPeds().find((t:any)=>t.car===car);g.weapons().damageSeated(target,25,22,false,3,'ped');g.police().law.setLevel(0);const crowd=g.pedestrians(),old=crowd.fleeCar;crowd.fleeCar=function(ped:any,flee:any){const result=old.call(this,ped,flee),at=car.car.body.translation();if(flee?.safe===15&&Math.hypot(flee.from.x-at.x,flee.from.z-at.z)<1)g.__burnExitVitals={health:ped.health,armour:ped.armour,model:ped.modelRef,safe:ped.fleePlayer?.safe};return result;};car.health=200;return {health:d.health,model:g.occupants().driverModel(car)};});
 await page.waitForFunction(()=>!!(window as any).__game.__burnExitVitals,undefined,{timeout:30000});const after=await page.evaluate(()=>{const g=(window as any).__game;return {...g.__burnExitVitals,driverOut:g.__burnExitDriver.car.driverOut};});writeFileSync('artifacts/occupant-exit-vitals-fire.json',JSON.stringify({before,after,errors},null,2));expect(before.health).toBeGreaterThan(0);expect(before.health).toBeLessThan(100);expect(after).toEqual({health:before.health,armour:0,model:before.model,safe:15,driverOut:true});expect(errors).toEqual([]);
});
