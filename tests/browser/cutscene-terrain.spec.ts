import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

for(const [model,passenger,scene] of [[400,false,'SMOKE1A'],[481,false,'SMOKE1A'],[400,true,'SMOKE1A'],
 [400,false,'INTRO1A'],[481,false,'INTRO1A']] as const)
test(`${scene} sets the ${passenger?'passenger':'driver'} out and keeps the ${model===481?'BMX':'car'} while the road is unloaded`,async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const car=await page.evaluate(async({model,passenger})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=w.pedPosition(1);
  const id=w.createCar(model,p.x+6,p.y+7,p.z);
  await m.vehicles.whenSettled(id);
  if(passenger)w.warpPedIntoCarAsPassenger(1,id,0);else w.warpPedIntoCar(1,id);
  return id;
 },{model,passenger});
 const state=()=>page.evaluate(id=>{
  const g=(window as any).__game,m=g.missionForProfiling(),s=g.state(),q=m.vehicles.entity(id),b=q.car.body;
  return {p:{...b.translation()},v:{...b.linvel()},player:{...g.sim.player.position},inSeat:m.runtime.world.pedVehicle(1)===id,
   collider:g.sim.playerCollider.isEnabled(),grounded:g.sim.player.grounded,area:s.lighting.area,held:g.sim.playerHeld,enabled:b.isEnabled(),region:s.following?.region,overrides:s.following?.supportOverrides,health:q.health};
 },car);
 // Let the suspension settle before comparing ride heights across the transfer.
 const advance=async(ms:number)=>{
  const until=await page.evaluate(ms=>(window as any).__game.gameTimeMs()+ms,ms);
  await page.waitForFunction(until=>(window as any).__game.gameTimeMs()>=until,until,{timeout:20000});
 };
 await advance(2000);
 await page.waitForFunction(id=>{
  const g=(window as any).__game,b=g.missionForProfiling().vehicles.entity(id).car.body;
  return b.isEnabled()&&Math.abs(b.linvel().y)<.05&&g.state().following?.pending===null;
 },car,{timeout:10000});
 const before=await state();
 await page.evaluate(scene=>{
  const m=(window as any).__game.missionForProfiling();
  if(scene==='INTRO1A')m.runtime.game.currentArea=3;
  m.world.loadCutscene(scene);
 },scene);
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().world.cutsceneState()?.state==='loaded');
 await page.evaluate(()=>(window as any).__game.missionForProfiling().world.startCutscene());
 const start=await state();
 await advance(1500);
 const held=await state();
 await page.evaluate(()=>{const g=(window as any).__game;g.skipCutscene();g.missionForProfiling().runtime.game.currentArea=0;g.missionForProfiling().world.clearCutscene();});
 await page.waitForFunction(()=>{const g=(window as any).__game,s=g.state();return !g.sim.playerHeld&&!s.terrainHold&&s.lighting.area===0&&s.following?.pending===null;});
 await advance(500);
 const after=await state();
 console.log('Remote scene',JSON.stringify({before,start,held,after}));
 if(scene==='INTRO1A')expect(held.area).toBe(3);
 else expect(Math.hypot(before.p.x-held.region.x,before.p.z+held.region.y)).toBeGreaterThan(held.region.radius);
 expect(held.held).toBe(true);
 expect(held.enabled).toBe(false);
 expect(held.p).toEqual(start.p);
 expect(before.inSeat).toBe(true);
 expect(start.inSeat).toBe(false);
 expect(held.inSeat).toBe(false);
 expect(held.p.y).toBeCloseTo(before.p.y,1);
 expect(after.inSeat).toBe(false);expect(after.enabled).toBe(true);
 expect(after.grounded).toBe(true);expect(after.collider).toBe(true);
 expect(Math.hypot(after.player.x-after.p.x,after.player.z-after.p.z)).toBeGreaterThan(.7);
 expect(after.p.y).toBeCloseTo(before.p.y,1);
 expect(after.overrides).toBe(before.overrides);
 expect(after.health).toBe(before.health);
 expect(errors).toEqual([]);
 if(passenger)return;
 await page.keyboard.press('KeyF',{delay:150});
 await expect.poll(async()=>(await state()).inSeat,{timeout:10000}).toBe(true);
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const {p,inSeat}=await state();
   return inSeat&&Math.hypot(p.x-after.p.x,p.z-after.p.z)>2;
  },{timeout:6000}).toBe(true);
 }finally{await page.keyboard.up('KeyW');}
 expect(errors).toEqual([]);
});
