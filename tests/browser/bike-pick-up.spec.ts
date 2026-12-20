import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CTaskComplexEnterCar on an abandoned bike lying on its side runs CTaskSimplePickUpBike (CAR_ALIGN(HI)_LHS/RHS) before
 * the jump-on: CJ stands the bike up and rides it, instead of mounting it on its side or being thrown off at once. */
for(const onEnd of [false,true])test(onEnd?'a BMX resting on its front wheel is picked up and ridden':'a bike lying on its side is picked up and ridden',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 const model=onEnd?481:522;
 await page.evaluate(id=>(window as any).__game.spawnVehicle(id),model);
 await page.waitForFunction(id=>[...(window as any).__game.fleet().bikes].some(b=>b.modelId===id),model);
 await page.waitForTimeout(1500);
 // Reproduce the nearly vertical resting pose after a sustained stoppie, or the ordinary side pickup.
 await page.evaluate(({model,onEnd})=>{
  const g=(window as any).__game,bike=[...g.fleet().bikes].find(b=>b.modelId===model),b=bike.body,t=b.translation();
  g.testFallenBike=bike;
  const yaw=bike.heading()/2,y=Math.sin(yaw),w=Math.cos(yaw),angle=onEnd?-84.7*Math.PI/360:Math.PI/4;
  const c=Math.cos(angle),s=Math.sin(angle);
  b.setRotation(onEnd?{w:w*c,x:w*s,y:y*c,z:-y*s}:{w:w*c,x:y*s,y:y*c,z:w*s},true);
  b.setTranslation({x:t.x,y:t.y+(onEnd?.4:-.2),z:t.z},true);
  b.setLinvel({x:0,y:0,z:0},true);b.setAngvel({x:0,y:0,z:0},true);
 },{model,onEnd});
 await page.waitForTimeout(1500);
 const lying=await page.evaluate(onEnd=>{
  const b=(window as any).__game.testFallenBike,q=b.body.rotation();
  return onEnd?b.overBalanced():Math.abs(2*(q.x*q.y+q.w*q.z))>.5;
 },onEnd);
 expect(lying).toBe(true);
 // The bike group's clips (the jump-on and the pick-up) loaded, and CJ beside it.
 await expect.poll(()=>page.evaluate(()=>{const g=(window as any).__game;return g.bikeMount().ready(g.testFallenBike);}),{timeout:30000}).toBe(true);
 await page.evaluate(()=>{const g=(window as any).__game,t=g.testFallenBike.body.translation();g.placePlayer(t.x+1.5,g.groundAt(t.x+1.5,t.z,t.y+5)+.05,t.z);});
 await expect.poll(()=>page.evaluate(()=>{const s=(window as any).__game.state();return !s.terrainHold&&s.player.grounded;}),{timeout:30000}).toBe(true);
 await page.waitForTimeout(500);
 const heading=await page.evaluate(()=>(window as any).__game.testFallenBike.heading());
 await page.keyboard.press('KeyF');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.bikeMount().phase??null),{timeout:10000}).toBe('pickUp');
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.fleet().occupiedBike),{timeout:90000}).toBe(true);
 await page.waitForTimeout(1500);
 const after=await page.evaluate(()=>{const g=(window as any).__game,bike=g.testFallenBike,q=bike.body.rotation();return {rightY:2*(q.x*q.y+q.w*q.z),heading:bike.heading(),riding:g.fleet().occupiedBike===bike,upY:1-2*(q.x*q.x+q.z*q.z)};});
 expect(Math.abs(after.rightY)).toBeLessThan(.5);
 expect(Math.cos(after.heading-heading)).toBeGreaterThan(.95);
 expect(after.upY).toBeGreaterThan(.9);
 expect(after.riding).toBe(true);
 expect(errors).toEqual([]);
});
