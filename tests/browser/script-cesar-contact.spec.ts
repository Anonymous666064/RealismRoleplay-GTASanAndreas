import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('CESAR requires a lowrider and hands off to the race at the original staging point',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const marker=await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime,{globals}=r;
  globals.setInt32(409*4,0,true);
  globals.setInt32(457*4,0,true);
  globals.setInt32(2336*4,0,true);
  if(!r.active.some(({thread}:any)=>thread.name==='CESAR'&&thread.base===0))r.start(64441);
  const [x,y,z]=[480,481,482].map(i=>globals.getFloat32(i*4,true));
  r.world.setPedCoordinates(1,x,y,z);
  return {x,y,z};
 });
 expect(Math.hypot(marker.x,marker.y)).toBeGreaterThan(100);
 const expectRejected=(vehicle=0)=>page.waitForFunction(vehicle=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return (r.world.pedVehicle(1)??0)===vehicle&&!r.playerOnAMission()&&r.game.messages.briefs[0]?.key==='CES_CK1';
 },vehicle,{timeout:20000});
 await expectRejected();

 const board=async(model:number,dx:number)=>{
  const handle=await page.evaluate(({marker,model,dx})=>{
   const m=(window as any).__game.missionForProfiling();
   return m.vehicles.create(model,{...marker,x:marker.x+dx},0);
  },{marker,model,dx});
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),handle,{timeout:20000});
  await page.evaluate(({handle,marker})=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   if(r.world.pedVehicle(1))r.world.warpPedFromCarToCoord(1,marker.x,marker.y,marker.z);
   r.game.messages.clearMessages(false);
   r.world.warpPedIntoCar(1,handle);
  },{handle,marker});
  return handle;
 };
 await expectRejected(await board(400,-2));
 const lowrider=await board(536,2);
 await page.waitForFunction(h=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.globals.getInt32(2197*4,true)===h&&r.active.some(({thread}:any)=>thread.name==='CESAR1'&&thread.base>0);
 },lowrider,{timeout:20000});
 await page.waitForFunction(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  if(r.game.cutscene.running){g.skipCutscene();return false;}
  const t=r.active.find(({thread}:any)=>thread.name==='CESAR1'&&thread.base>0)?.thread;
  if(!t||t.locals.getInt32(34*4,true)!==1)return false;
  const lead=t.locals.getInt32(125*4,true),driver=t.locals.getInt32(123*4,true);
  return m.playerControl&&r.world.pedVehicle(1)===h&&lead!==h&&r.world.pedVehicle(driver)===lead;
 },lowrider,{timeout:70000});
 // Stage the drive, not the handoff: CESAR1 and MAIN must still advance their own state.
 const before=await page.evaluate(h=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  const t=r.active.find(({thread}:any)=>thread.name==='CESAR1'&&thread.base>0).thread;
  const stage=(car:number,local:number)=>{
   const [x,y,z]=[0,1,2].map(i=>t.locals.getFloat32((local+i)*4,true));
   r.world.setVehicleCoordinates(car,x,y,z);
  };
  stage(t.locals.getInt32(125*4,true),53);
  stage(h,56);
  return {passes:r.game.stats.get(147),race:r.globals.getInt32(2336*4,true)};
 },lowrider);
 expect(before.race).toBe(0);
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.globals.getInt32(2336*4,true)===2&&r.active.some(({thread}:any)=>thread.name==='CPRACE'&&thread.base>0)&&
   !r.active.some(({thread}:any)=>thread.name==='CESAR1'&&thread.base>0);
 },undefined,{timeout:20000});
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.stats.get(147))).toBe(before.passes);
 expect(errors).toEqual([]);
});
