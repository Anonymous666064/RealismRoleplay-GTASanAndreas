import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('script visibility survives physics and shared props agree with scene queries',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const ids=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  const car=m.vehicles.create(400,{...p,x:p.x+10},0);
  const bike=m.vehicles.create(481,{...p,x:p.x+6},0);
  const prop=m.runtime.game.objects.create('AB_CARCASS',{...p,x:p.x+4},{external:false,missionCleanup:false});
  return {car,bike,prop:prop.handle};
 });
 await page.waitForFunction(({car,bike,prop})=>{
  const g=(window as any).__game;
  return !!g.missionForProfiling().vehicles.entity(car)&&!!g.missionForProfiling().vehicles.entity(bike)&&!!g.scriptObjectViews()?.bodyOf(prop);
 },ids,{timeout:30000});
 const sample=async(area:number|null,visible:boolean)=>{
  const start=await page.evaluate(({ids,area,visible})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
   for(const id of [ids.car,ids.bike])r.world.setVehicleVisible(id,visible);
   if(area!==null){
    for(const id of [ids.car,ids.bike])r.world.setVehicleAreaVisible(id,area);
    r.game.objects.setAreaVisible(ids.prop,area);
   }
   r.game.objects.at(ids.prop).visible=visible;
   return g.gameTimeMs();
  },{ids,area,visible});
  await page.waitForFunction(start=>(window as any).__game.gameTimeMs()>=start+250,start);
  return page.evaluate(({car,bike,prop})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),views=g.scriptObjectViews();
   const object=m.runtime.game.objects.at(prop);
   return {car:m.vehicles.entity(car).car.root.visible,bike:m.vehicles.entity(bike).root.visible,
    prop:views.views.get(prop).group.visible,
    area:object.areaCode,active:views.bodyOf(prop).isEnabled(),queried:[...views.roadblockObjectOrigins([object])].length===1};
  },ids);
 };
 expect.soft(await sample(null,false)).toEqual({car:false,bike:false,prop:false,area:13,active:true,queried:true});
 expect.soft(await sample(5,true)).toEqual({car:false,bike:false,prop:false,area:5,active:false,queried:false});
 expect.soft(await sample(13,true)).toEqual({car:true,bike:true,prop:true,area:13,active:true,queried:true});
 expect(await sample(0,true)).toEqual({car:true,bike:true,prop:true,area:0,active:true,queried:true});
});
