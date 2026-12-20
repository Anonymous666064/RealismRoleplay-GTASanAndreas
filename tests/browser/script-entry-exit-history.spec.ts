import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('Cleaning the Hood assigns a door to a character through spawn, boarding and exit',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const p=w.pedPosition(1),at={x:p.x+3,y:p.y,z:p.z-1};
  const ped=m.peds.create(8,'FAM1',at),bike=m.vehicles.create(481,{...at,x:at.x+3},0);
  w.setPedHasUsedEntryExit(ped,2169.72,-1673.14,20);
  const pending={name:w.getNameOfEntryExitCharUsed(ped),area:w.pedAreaCode(ped)};
  w.setPedHasUsedEntryExit(1,2244.47,-1665.36,8);
  return {bike,ped,at,pending};
 });
 expect(made.pending).toEqual({name:'LACRAK',area:5});
 const {bike,ped,at}=made;
 const ready=()=>page.waitForFunction(({bike,ped})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.peds.entity(ped)&&!!m.vehicles.entity(bike);
 },{bike,ped},{timeout:30000});
 const read=()=>page.evaluate(ped=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const info=(id:number)=>({name:w.getNameOfEntryExitCharUsed(id),area:w.pedAreaCode(id),...w.getPositionOfEntryExitCharUsed(id)});
  return {player:info(1),npc:info(ped),body:m.peds.entity(ped).areaCode,stack:g.entryExits().stack.map((d:any)=>d.name)};
 },ped);
 await ready();
 const first=await read();
 expect(first.npc).toEqual({name:'LACRAK',area:5,x:expect.closeTo(2168.34),y:expect.closeTo(-1673.57),z:expect.closeTo(15.1977),heading:expect.closeTo(-135*Math.PI/180)});
 expect(first.body).toBe(5);
 expect(first.player).toMatchObject({name:'CSCHP',area:15});
 expect(first.stack).toEqual(['CSCHP']);
 await page.evaluate(({ped,bike})=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(ped,bike),{ped,bike});
 await ready();
 expect((await read()).npc).toEqual(first.npc);
 await page.evaluate(({ped,at})=>(window as any).__game.missionForProfiling().runtime.world.warpPedFromCarToCoord(ped,at.x,at.y,at.z),{ped,at});
 await ready();
 expect(await read()).toEqual(first);
 await page.evaluate(ped=>(window as any).__game.missionForProfiling().runtime.world.setPedHasUsedEntryExit(ped,2244.47,-1665.36,8),ped);
 expect((await read()).npc).toEqual(first.player);
 await page.evaluate(ped=>(window as any).__game.missionForProfiling().runtime.world.setPedHasUsedEntryExit(ped,9000,9000,1),ped);
 expect(await read()).toEqual({...first,body:0,npc:{area:0,name:'',x:0,y:0,z:0,heading:0}});
 expect(errors).toEqual([]);
});

test('an actor from another area cannot block a walk through the same coordinates',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 const h=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return m.peds.create(8,'FAM1',{x:p.x+2,y:p.y,z:p.z-1});
 });
 await page.waitForFunction(h=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(h);
  return p?.actor.player.grounded&&!p.collisionWait;
 },h);
 const state=()=>page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=m.peds.entity(h);
  const at=p.body.translation();
  const path=g.sim.world.castShape({x:at.x-2,y:at.y,z:at.z},{x:0,y:0,z:0,w:1},{x:4,y:0,z:0},
   new g.RAPIER.Capsule(.6,.3),0,1,true,undefined,undefined,undefined,undefined,(c:any)=>c.handle===p.collider.handle);
  return {area:m.runtime.world.pedAreaCode(h),visible:p.view.root.visible,blocks:!!path};
 },h);
 const area=(area:number)=>page.evaluate(({h,area})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.freezePedPosition(h,true);
  w.setPedAreaVisible(h,area);
 },{h,area});
 await area(0);
 await expect.poll(state).toEqual({area:0,visible:true,blocks:true});
 await area(5);
 await expect.poll(state).toEqual({area:5,visible:false,blocks:false});
 await area(13);
 await expect.poll(state).toEqual({area:13,visible:true,blocks:true});
 // A visibility change alone is separate from SET_CHAR_COLLISION.
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.setPedVisible(h,false),h);
 await expect.poll(state).toEqual({area:13,visible:false,blocks:true});
 await page.evaluate(h=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.setPedVisible(h,true);
  w.setPedCollision(h,false);
 },h);
 await area(5);
 await expect.poll(state).toEqual({area:5,visible:false,blocks:false});
 await area(0);
 await expect.poll(state).toEqual({area:0,visible:true,blocks:false});
});
