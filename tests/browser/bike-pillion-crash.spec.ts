import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a hard motorcycle crash throws the scripted pillion clear and he can reboard',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:30000});
 await endStoryMission(page);
 const start={x:2483,y:1682,height:30};
 const bike=await page.evaluate(({x,y,height})=>{
  const g=(window as any).__game,{world}=g.sim,R=g.RAPIER;
  // Keep the physical impact and recovery clear of parked vehicles in the start neighborhood.
  world.createCollider(R.ColliderDesc.cuboid(22,.3,8).setTranslation(x+3,height-.3,y));
  (window as any).__pillionCrashWall=world.createCollider(R.ColliderDesc.cuboid(.2,1.3,2).setTranslation(x+6,height+1.3,y));
  return g.missionForProfiling().vehicles.create(468,{x,y:-y,z:height+.55},270) as number;
 },start);
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().vehicles.entity(h)?.body.isEnabled(),bike,{timeout:20000});
 const smoke=await page.evaluate(h=>(window as any).__game.missionForProfiling().peds.createInCar(23,290,h,0) as number,bike);
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().peds.entity(h),smoke,{timeout:20000});
 await page.evaluate(({bike,smoke})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  w.warpPedIntoCar(1,bike);
  w.setGroupMember(0,smoke);w.setGroupFollowStatus(0,true);
  w.setPedHealth(smoke,135);m.peds.setArmour(smoke,25);w.givePedWeapon(smoke,32,90);
  w.setPedCanBeKnockedOffBike(smoke,true);
 },{bike,smoke});
 const crash=(keepUpright=false)=>page.evaluate(({bike,start,keepUpright})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),ride=m.vehicles.entity(bike);
  // Keep the first impact upright so it exercises the passenger flag independently of overturning.
  ride.body.setEnabledRotations(!keepUpright,true,!keepUpright,true);
  ride.body.setTranslation({x:start.x,y:start.height+.55,z:start.y},true);
  ride.body.setRotation({x:0,y:-Math.SQRT1_2,z:0,w:Math.SQRT1_2},true);
  ride.body.setAngvel({x:0,y:0,z:0},true);
  ride.body.setLinvel({x:27,y:0,z:0},true);
 },{bike,start,keepUpright});
 const read=()=>page.evaluate(({bike,smoke})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,ride=m.vehicles.entity(bike);
  const p=m.peds.entity(smoke);
  return {player:w.pedVehicle(1)??null,smoke:w.pedVehicle(smoke)??null,exists:m.peds.exists(smoke),group:m.groups.get(0).isFollower(smoke),
   down:p?.down??0,clip:p?.view?.reactionName??null,time:g.gameTimeMs(),health:m.peds.healthOf(smoke),armour:m.peds.armourOf(smoke),
   weapon:p?w.pedActiveWeapon(smoke).type:null,x:ride.body.translation().x,speed:Math.abs(ride.body.linvel().x)};
 },{bike,smoke});
 await crash(true);
 await expect.poll(async()=>{const s=await read();return s.x>start.x+3&&s.speed<2;}).toBe(true);
 expect(await read()).toMatchObject({player:bike,smoke:bike});

 await page.evaluate(smoke=>(window as any).__game.missionForProfiling().runtime.world.setPedCanBeKnockedOffBike(smoke,false),smoke);
 await crash();
 await expect.poll(read).toMatchObject({player:null,smoke:null,exists:true,group:true,health:135,armour:25,weapon:32});
 const thrown=await read();expect(thrown.down).toBeGreaterThan(0);
 expect(thrown.clip).toMatch(/^(ko_skid_back|ko_skid_front|kd_left|kd_right)$/);

 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.sim.world.removeCollider((window as any).__pillionCrashWall,true);
 });
 const recovered=await page.waitForFunction(h=>{
  const g=(window as any).__game,p=g.missionForProfiling().peds.entity(h);
  return p?.down===0?g.gameTimeMs():false;
 },smoke,{timeout:20000}).then(result=>result.jsonValue());
 expect(recovered-thrown.time).toBeLessThanOrEqual(8000);
 // Use the normal pickup and mount path when the impact has left the bike on its side.
 await page.waitForFunction(h=>{
  const g=(window as any).__game,ride=g.missionForProfiling().vehicles.entity(h);
  return g.sim.knockdown<=0&&g.sim.player.grounded&&!ride.enterCheck()&&g.bikeMount().ready(ride);
 },bike,{timeout:10000});
 await page.keyboard.press('KeyF');
 await expect.poll(read,{timeout:20000}).toMatchObject({player:bike,smoke:bike,exists:true,group:true,health:135,armour:25,weapon:32});
 expect(errors).toEqual([]);
});
