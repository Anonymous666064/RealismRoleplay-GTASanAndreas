import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
test('traffic follows its lane on rails and carries its velocity into physics',async({page},info)=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 // INTRO takes CJ away into the police car a few seconds in, leaving the traffic made round him behind.
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.state().traffic?.ready&&(window as any).__game.state().nativeCharacter,undefined,{timeout:60000});
 // Cars are made closing on the player 38 to 75 units off, so the 100-unit radius would see few leave it: a radius of
 // 40 (a phone's is 60) puts them on rails from the start.
 await page.evaluate(()=>{const g=(window as any).__game;g.traffic().physicsRadius=40;for(const c of g.fleet().cars)if(c.autopilot)c.activeRadius=40;});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 const railed=async()=>(await state()).traffic.cars.find((c:any)=>c.rails&&c.speed>2);
 await expect.poll(async()=>!!(await railed()),{timeout:90000}).toBe(true);
 const car=await railed();
 const before=car.position;await page.waitForTimeout(1000);
 const after=(await state()).traffic.cars.find((c:any)=>c.handle===car.handle&&c.rails);
 expect(after).toBeTruthy();
 expect(Math.hypot(after.position.x-before.x,after.position.z-before.z)).toBeGreaterThan(1.5);
 expect(after.alignment).toBeGreaterThan(.95);expect(after.laneError).toBeLessThan(1);
 await page.evaluate(handle=>{
  const w=window as any,driver=w.__game.traffic().drivers.find((d:any)=>d.car.car.body.handle===handle);
  if(!driver?.rails)throw new Error('The selected car left its rails before the render check.');
  const model=driver.car.car,place=model.placeOnRails,mark=model.markStepStart;
  type Position={x:number;y:number;z:number};
  let middle:Position|undefined;
  model.placeOnRails=function(position:Position,...args:unknown[]){
   const before=this.body.translation();
   place.call(this,position,...args);
   const after=this.body.translation();
   if(Math.hypot(after.x-before.x,after.y-before.y,after.z-before.z)>.01)
    middle={x:(before.x+after.x)*.5,y:(before.y+after.y)*.5,z:(before.z+after.z)*.5};
  };
  model.markStepStart=function(...args:unknown[]){
   mark.apply(this,args);
   if(!middle)return;
   this.update(.5);
   const {x,y,z}=this.root.position;
   w.__railInterpolationError=Math.hypot(x-middle.x,y-middle.y,z-middle.z);
   model.placeOnRails=place;model.markStepStart=mark;
  };
 },car.handle);
 const interpolation=await page.waitForFunction(()=>{
  const error=(window as any).__railInterpolationError;
  return typeof error==='number'?{error}:null;
 },undefined,{timeout:5000});
 expect((await interpolation.jsonValue())!.error).toBeLessThan(1e-6);
 await interpolation.dispose();
 await info.attach('Traffic moving on rails',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(handle=>{
  const w=window as any,traffic=w.__game.traffic(),driver=traffic.drivers.find((d:any)=>d.car.car.body.handle===handle);
  if(!driver?.rails)throw new Error('The selected car did not stay on rails before the handoff.');
  // Expand the range around the same live car and capture the velocity at the simulation's transition boundary.
  const leave=traffic.leaveRails;
  traffic.leaveRails=function(d:any,now:number){
   if(d!==driver)return leave.call(this,d,now);
   const before={...d.car.car.body.linvel()};
   leave.call(this,d,now);
   w.__railsHandoff={before,after:{...d.car.car.body.linvel()},onRails:!!d.rails};
   this.leaveRails=leave;
  };
  driver.car.activeRadius=140;
 },car.handle);
 const handoff=await page.waitForFunction(()=>(window as any).__railsHandoff,undefined,{timeout:5000}).then(value=>value.jsonValue());
 expect(handoff.onRails).toBe(false);
 expect(Math.hypot(handoff.before.x,handoff.before.z)).toBeGreaterThan(2);
 expect(handoff.after).toEqual(handoff.before);
 expect(errors).toEqual([]);
});
