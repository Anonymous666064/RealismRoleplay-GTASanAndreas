import {expect,test} from '@playwright/test';

test('uncollected airstrip revenue survives reload and is paid once',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  if(localStorage.getItem('web-gta.progress.v1'))return;
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({
   version:1,money:20000,cityUnlocked:3,ownedProperties:[['3411,20245',80000]],
   savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:720},
   flightSchoolStory:{stage:9,hasStoryMarker:false},
  }));
 });
 const enter=async()=>{
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state(),runtime=g?.missionForProfiling()?.runtime;
   return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&Math.abs(s.player.position.x-429)<2&&
    runtime?.game.pickups.at(runtime.globals.getInt32(7512*4,true))?.model==='bigdollar';
  });
 };
 await page.goto('/?area=verdant-meadows');
 await enter();

 const place=async(offset:number)=>page.evaluate(offset=>{
  const g=(window as any).__game,{world,game,globals}=g.missionForProfiling().runtime;
  const {x,y,z}=game.pickups.at(globals.getInt32(7512*4,true)).position;
  const floor=g.groundAt(x+offset,-y,z+6);
  if(floor===null)throw new Error('Airstrip revenue has no supporting ground.');
  world.setPedCoordinatesNoOffset(1,x+offset,y,floor);
  return g.gameTimeMs();
 },offset);
 const start=await place(32);
 await page.waitForFunction(start=>(window as any).__game.gameTimeMs()>=start+4200,start);
 await place(5);
 const key='3364,20261,128';
 const save=()=>page.evaluate(key=>{
  window.dispatchEvent(new Event('pagehide'));
  const data=JSON.parse(localStorage.getItem('web-gta.progress.v1')!);
  return {balance:data.assetRevenue?.find(([id]:[string,number])=>id===key)?.[1]??0,money:data.money};
 },key);
 const earned=await save();
 expect(earned.money).toBe(20000);
 expect(earned.balance).toBeGreaterThan(25);
 expect(earned.balance).toBeLessThan(35);

 await page.reload();
 await enter();
 expect(await save()).toEqual(earned);
 await place(0);
 const paid=20000+Math.floor(earned.balance);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.sim.money)).toBe(paid);
 expect(await save()).toEqual({balance:0,money:paid});
 await page.reload();
 await enter();
 await place(0);
 expect(await save()).toEqual({balance:0,money:paid});
 expect(errors).toEqual([]);
});

test('a script-created business reward restores its pickup and script handle after reload',async({page})=>{
 test.setTimeout(90000);
 await page.addInitScript(()=>{
  if(localStorage.getItem('web-gta.progress.v1'))return;
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({
   version:1,cityUnlocked:3,savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:720},
  }));
 });
 const enter=async()=>{
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state();
   return g?.missionForProfiling()&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&Math.abs(s.player.position.x-429)<2;
  });
 };
 const asset=()=>page.evaluate(()=>{
  const {globals,game}=((window as any).__game).missionForProfiling().runtime;
  const p=game.pickups.at(globals.getInt32(7632,true));
  return p?.type===16?{handle:p.handle,model:p.model,cap:p.price,rate:p.moneyPerDay}:null;
 });
 await page.goto('/?area=verdant-meadows');
 await enter();
 expect(await asset()).toBeNull();
 await page.evaluate(async()=>{
  const runtime=((window as any).__game).missionForProfiling().runtime;
  const response=await fetch('/play/world/files/scripts/main.scm');
  if(!response.ok)throw new Error('Missing native script.');
  const script=new Uint8Array(await response.arrayBuffer());
  // Run ZERO4's actual reward instruction. An unused money pickup shifts the session's handles.
  runtime.game.pickups.createMoneyPickup({x:5000,y:5000,z:20},0);
  runtime.globals.setInt32(7628,5000,true);
  runtime.start(0,[],{space:Uint8Array.from([...script.subarray(1911120,1911146),0x4e,0])});
 });
 await expect.poll(asset).toMatchObject({model:'bigdollar',cap:5000,rate:5000});
 const before=(await asset())!;
 await page.evaluate(()=>{
  const {globals,world}=((window as any).__game).missionForProfiling().runtime;
  world.updatePickupMoneyPerDay(globals.getInt32(7632,true),2400);
  window.dispatchEvent(new Event('pagehide'));
 });
 await page.reload();
 await enter();
 const restored=await asset();
 expect(restored).toMatchObject({model:'bigdollar',cap:5000,rate:2400});
 expect(restored?.handle).not.toBe(before.handle);
 await page.evaluate(()=>{
  const {globals,game}=((window as any).__game).missionForProfiling().runtime;
  game.pickups.remove(globals.getInt32(7632,true));
 });
 await expect.poll(asset).toBeNull();
 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 await page.reload();
 await enter();
 expect(await asset()).toBeNull();
});
