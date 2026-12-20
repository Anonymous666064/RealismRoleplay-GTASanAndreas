import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('an unrequested model needs a resident asset or a live vehicle',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,fleet=g.fleet(),ped=g.pedestrians().catalog;
  const id=611,model=fleet.modelName(id),actor=287,name=ped.pedModelName(actor);
  const owner={},live=[...fleet.nativeVehicles()].find(({vehicle})=>!r.game.modelRequests.requested(vehicle.modelId));
  const loaded=(id:number|string)=>r.world.hasModelLoaded(id);
  const before={vehicle:loaded(id),byName:loaded(model),actor:loaded(actor),byActorName:loaded(name),live:live&&loaded(live.vehicle.modelId)};
  const read=fleet.catalog.retainModel(id,owner);
  const pending=loaded(id);
  await Promise.all([read,ped.character(name)]);
  const after={vehicle:loaded(id),byName:loaded(model),actor:loaded(actor),byActorName:loaded(name)};
  fleet.catalog.releaseModel(id,owner);
  return {before,pending,after,released:loaded(id)};
 });
 console.log('Residency',JSON.stringify(result));
 expect(result.before).toEqual({vehicle:false,byName:false,actor:false,byActorName:false,live:true});
 expect(result.pending).toBe(false);
 expect(result.after).toEqual({vehicle:true,byName:true,actor:true,byActorName:true});
 expect(result.released).toBe(false);
});

test('a direct numeric slot request can precede a named actor',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const result=await page.evaluate(async()=>{
  const r=(window as any).__game.missionForProfiling().runtime,slots=r.game.specialCharacters;
  slots.unload(1);
  const before=r.world.hasModelLoaded(290);
  r.world.requestModel(290);
  await r.game.modelRequests.flushRequested();
  const direct=r.world.hasModelLoaded(290),unassigned=!slots.loaded(1);
  slots.load(1,'SWEET');
  const pending=r.world.hasModelLoaded(290);
  await r.game.modelRequests.flushRequested();
  const bound=slots.loaded(1)&&r.world.hasModelLoaded(290);
  slots.unload(1);
  return {before,direct,unassigned,pending,bound,after:r.world.hasModelLoaded(290)};
 });
 expect(result).toEqual({before:false,direct:true,unassigned:true,pending:false,bound:true,after:false});
});
