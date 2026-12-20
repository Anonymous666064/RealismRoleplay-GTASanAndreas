import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});

test('the mod shop grid previews both paint slots on a live car by touch',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap();
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 const car=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return m.vehicles.create(567,{x:p.x+5,y:p.y,z:p.z},0);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),car);
 const id=await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),{game,world}=m.runtime;
  world.changeVehicleColour(h,3,1);
  // CARMOD1's CREATE_MENU_GRID arguments, at streamed byte 15326.
  return game.menus.create(1,'CARM1',29,145,25.7,8,true,true,1);
 },car);
 const cells=page.locator('.script-menu-cell');
 await expect(cells).toHaveCount(65); // highlight plus 64 swatches
 const colours=await cells.evaluateAll(nodes=>nodes.slice(1).map(node=>getComputedStyle(node).backgroundColor));
 expect.soft(new Set(colours).size).toBe(63);
 expect.soft(colours[2]).toBe('rgb(42, 119, 161)');
 const tap=async(row:number)=>{
  const box=(await page.locator('.script-menus').boundingBox())!;
  await page.touchscreen.tap(box.x+box.width*(29+25.7*(row%8+.5))/640,box.y+box.height*(145+25.7*(Math.floor(row/8)+.5))/448);
 };
 const apply=(slot:number)=>page.evaluate(({car,id,slot})=>{
  const m=(window as any).__game.missionForProfiling(),{game,world,active}=m.runtime;
  // Use the actual SCM interpreter for CHANGE_CAR_COLOUR_FROM_MENU, then WAIT 0.
  const selected=game.menus.checkForSelected(id),bytes=new Uint8Array(26),view=new DataView(bytes.buffer);
  view.setUint16(0,0xa22,true);
  [id,car,slot,selected].forEach((v,i)=>{bytes[2+i*5]=1;view.setInt32(3+i*5,v,true);});
  bytes.set([1,0,4,0],22);
  const Thread=active[0].thread.constructor;
  new Thread(bytes,0,0,undefined,{game,world}).run(1000,2);
  const vehicle=m.vehicles.entity(car);
  const bindings=vehicle.car.materialBindings();
  const paint=[[60,255,0],[255,0,175]].map(marker=>{
   const binding=bindings.find((b:any)=>(b.geometryFlags&64)&&marker.every((v,i)=>b.source.color[i]===v));
   return binding?.material.color.toArray().map((v:number)=>Math.round(v*255));
  });
  return {selected,...world.vehicleColours(car),rgb:vehicle.assets.colors.slice(0,2),paint};
 },{car,id,slot});
 await tap(2);
 const first=await apply(1);
 expect(first).toMatchObject({selected:2,primary:2,secondary:1,rgb:[[42,119,161],[245,245,245]]});
 expect(first.paint).toEqual(first.rgb);
 await tap(52);
 const second=await apply(2);
 expect(second).toMatchObject({selected:52,primary:2,secondary:98,rgb:[[42,119,161],[77,0,0]]});
 expect(second.paint).toEqual(second.rgb);
 await tap(63);
 expect(await apply(2)).toMatchObject({selected:63,primary:2,secondary:127,rgb:[[42,119,161],[0,0,0]]});
 expect(errors).toEqual([]);
});
