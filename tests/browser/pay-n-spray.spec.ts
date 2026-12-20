import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

const state=(page:Page)=>page.evaluate(()=>(window as any).__game.state());
/** Idlewood's Pay 'n' Spray: the first sprLAe grge row (2056.6, -1835.9) to (2071.3, -1826.97), door flag 0x1. */
const spray=(page:Page)=>page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),garage=m.runtime.game.garages.garages.find((x:any)=>x.name==='sprLAe'&&x.box.base[0]>2000);
 return {doorState:garage.doorState,doorPosition:garage.doorPosition,usedRespray:garage.usedRespray,doors:m.garageDoorsSnapshot().filter((d:any)=>d.garage==='sprLAe')};});
const bay={x:2066,z:1831.43};
async function parkForSpray(page:Page,model:number,free:boolean,health?:number){
 await page.waitForFunction(({x,z})=>{
  const y=(window as any).__game.groundAt(x,z,15.5);return y!==null&&y>12&&y<14;
 },bay,{timeout:60000});
 return page.evaluate(async({bay:{x,z},model,free,health})=>{
  const g=(window as any).__game,game=g.missionForProfiling().runtime.game;
  const car=await g.fleet().spawnScriptCar(model,{x,y:g.groundAt(x,z,15.5),z},Math.PI/2);
  if(!car)throw new Error(`Could not stage car model ${model}`);
  if(health!==undefined)car.health=health;
  // Start at the parked-car checkpoint so police cannot interrupt the approach or car entry.
  g.carEntry().warpIn(car);
  if(!free)game.money=1000;
  game.freeResprays=free;game.wanted.setWantedLevelNoDrop(2);
  return {money:game.money,resprays:game.stats.get(138),evaded:game.stats.get(132),wanted:game.wanted.level,car:car.car.body.handle,paint:[...car.assets.colourIndices]};
 },{bay,model,free,health});
}

// CGarage::Update's PAYNSPRAY case: CJ wanted, his car parked still inside; the door shuts, two
// seconds later the car is fixed and repainted, the stars go, $100 is taken with GA_2, and the door opens again.
test('the Idlewood Pay \'n\' Spray resprays a wanted car: door down, stars off, $100, new paint, door up',async({page})=>{
 test.setTimeout(420000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:60000}).toBe(true);
 await expect.poll(async()=>(await state(page)).nativeCar!=null,{timeout:30000}).toBe(true);
 // CJ beside the garage first, so the window around it streams in and the door is found.
 await page.evaluate(()=>{(window as any).__game.placePlayer(2064,14,1845);});
 await expect.poll(async()=>{const s=await state(page);return !s.terrainHold&&s.player.grounded;},{timeout:120000}).toBe(true);
 await expect.poll(async()=>(await spray(page)).doors.length,{timeout:120000,intervals:[2000]}).toBeGreaterThan(0);
 // The door starts up: the map's copy is out and the object stands raised and turned.
 await expect.poll(async()=>(await spray(page)).doors[0].taken,{timeout:30000}).toBe(true);
 const raised=(await spray(page)).doors[0];
 expect(raised.model.toLowerCase()).toBe('laespraydoor1');
 expect(Math.abs(raised.up.z)).toBeLessThan(.01);
 // Seen from ten units out in front of it, the camera turned onto it.
 await page.evaluate(d=>{const g=(window as any).__game,cx=2063.95,cy=-1831.435,dx=d.position.x-cx,dy=d.position.y-cy,l=Math.hypot(dx,dy),x=d.position.x+dx/l*10,y=d.position.y+dy/l*10;
  g.placePlayer(x,g.groundAt(x,-y,d.position.z+3)+.05,-y);g.render().yaw=Math.atan2(d.position.x-x,-d.position.y+y)+Math.PI;},raised);
 await expect.poll(async()=>{const s=await state(page);return !s.terrainHold&&s.player.grounded;},{timeout:30000}).toBe(true);
 await page.waitForTimeout(1500);
 await page.screenshot({path:'artifacts/pay-n-spray-open.png'});
 // A Landstalker is sprayable; the starter police car is not.
 const before=await parkForSpray(page,400,false);
 expect(before.wanted).toBe(2);
 // The door comes down on him.
 await expect.poll(async()=>(await spray(page)).doorState,{timeout:30000,intervals:[200]}).toBe(0);
 const shut=(await spray(page)).doors[0];expect(Math.abs(shut.up.z-1)).toBeLessThan(.01);
 // SlideDoorClosed told the garage's door audio it was closing, every step, and then closed (at the door).
 const told=await page.evaluate(()=>(window as any).__game.state().audio.native?.garageDoors?.sprLAe);
 expect(told?.[161]).toBeGreaterThan(10);expect(told?.[162]).toBe(1);
 await page.screenshot({path:'artifacts/pay-n-spray-shut.png'});
 // Two seconds later it opens on the resprayed car.
 await expect.poll(async()=>(await spray(page)).usedRespray,{timeout:30000,intervals:[200]}).toBe(true);
 const after=await state(page);
 expect(after.wanted.level).toBe(0);
 expect(after.money).toBe(before.money-100);
 // ChooseVehicleColour again until the two main colours differ.
 const paint=await page.evaluate(()=>[...(window as any).__game.carEntry().car.assets.colourIndices]);
 expect(paint.slice(0,2)).not.toEqual(before.paint.slice(0,2));
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.garageMessage.id)).toBe('GA_2');
 await expect.poll(async()=>(await spray(page)).doorState,{timeout:30000}).toBe(4);
 await page.screenshot({path:'artifacts/pay-n-spray-done.png'});
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot().gaveUp)).toEqual([]);
 expect(errors).toEqual([]);
});

test('the SWEET4 respray bay fixes a wanted Greenwood for free and puts CJ on parole',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 // Stage the car after the pursuit at the Idlewood bay. Leave damage, wanted level and garage updates running.
 await page.evaluate(({x,z})=>(window as any).__game.placePlayer(x,14,z+14),bay);
 const before=await parkForSpray(page,492,true,610);
 expect(before.wanted).toBe(2);
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,game=g.missionForProfiling().runtime.game,car=g.carEntry().car;
  const garage=game.garages.garages.find((a:any)=>a.name==='sprLAe'&&a.box.base[0]>2000);
  return {state:garage.doorState,used:garage.usedRespray,money:game.money,resprays:game.stats.get(138),evaded:game.stats.get(132),
   wanted:game.wanted.level,parole:game.wanted.levelBeforeParole,held:game.wanted.policeBackOffGarage,
   health:car?.health,car:car?.car.body.handle,occupied:car?.occupied};
 });
 await expect.poll(read,{timeout:15000}).toMatchObject({state:0,wanted:2,held:true,resprays:before.resprays});
 await expect.poll(read,{timeout:15000}).toMatchObject({
  wanted:0,car:before.car,occupied:true,used:true,held:false,health:1000,money:before.money,resprays:before.resprays+1,
 });
 expect(await read()).toMatchObject({parole:2,evaded:before.evaded+2});
 // A no-drop call while on parole restores the pending stars rather than treating CJ as fully clear.
 expect(await page.evaluate(()=>{
  const wanted=(window as any).__game.missionForProfiling().runtime.game.wanted;
  wanted.setWantedLevelNoDrop(0);return wanted.level;
 })).toBe(2);
 expect(errors).toEqual([]);
});
