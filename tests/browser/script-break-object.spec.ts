import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** BREAK_OBJECT (SWEET2's bottles, DECON's portakabins, WUZI5's padlock): the object goes to g_breakMan in pieces from its model's
 * breakable plugin and is hidden without collision, so HAS_OBJECT_BEEN_DAMAGED holds. The pieces come from any
 * break of a script object, which used to only hide it. */
test('BREAK_OBJECT shatters a script bottle into pieces and hides it',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.state().player.position,x=p.x+6,z=p.z,ground=g.groundAt(x,z,p.y+20)??p.y;
  const objects=g.missionForProfiling().runtime.game.objects;
  const bottle=objects.create('dyn_wine_big',{x,y:-z,z:ground+.5},{external:false,missionCleanup:false});
  const cabin=objects.create('portakabin',{x:x+12,y:-z,z:ground+1.5},{external:false,missionCleanup:false});
  const lock=objects.create('cj_padlock',{x:x-6,y:-z,z:ground+1},{external:false,missionCleanup:false});
  return {bottle:bottle.handle,cabin:cabin.handle,lock:lock.handle,effects:[bottle.colDamageEffect,cabin.colDamageEffect,lock.colDamageEffect],x,z,top:ground+20};
 });
 // The padlock's row has no damage effect, and the command breaks it all the same.
 expect(made.effects).toEqual([200,200,0]);
 await expect.poll(()=>page.evaluate(m=>(window as any).__game.rayDown(m.x,m.z,m.top)?.scriptObject??null,made),{timeout:60000}).toBe(made.bottle);
 await expect.poll(()=>page.evaluate(m=>(window as any).__game.rayDown(m.x+12,m.z,m.top)?.scriptObject??null,made),{timeout:60000}).toBe(made.cabin);
 expect(await page.evaluate(()=>(window as any).__game.state().breakObjects.active)).toBe(0);
 await page.evaluate(m=>{const w=(window as any).__game.missionForProfiling().runtime.world;w.breakObject(m.bottle,1);w.breakObject(m.cabin,0);w.breakObject(m.lock,1);},made);
 const damaged=()=>page.evaluate(m=>{const o=(window as any).__game.missionForProfiling().runtime.game.objects;return [o.hasBeenDamaged(m.bottle),o.hasBeenDamaged(m.cabin),o.hasBeenDamaged(m.lock)];},made);
 expect(await damaged()).toEqual([true,true,true]);
 // The bottle's faces and the cabin's parts fly apart; both lose their collision.
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().breakObjects.groups.flat().length),{timeout:10000}).toBeGreaterThan(4);
 await expect.poll(()=>page.evaluate(m=>[(window as any).__game.rayDown(m.x,m.z,m.top)?.scriptObject??null,(window as any).__game.rayDown(m.x+12,m.z,m.top)?.scriptObject??null],made),{timeout:10000}).toEqual([null,null]);
 expect(errors).toEqual([]);
});

test('Gray Imports keypad only reports damage after a player bullet breaks it',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const keypad=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.state().player.position,r=g.missionForProfiling().runtime;
  const {objects}=r.game,point={x:p.x+4,y:p.y+1.15,z:p.z};
  const object=objects.create('sec_keypad',{x:point.x,y:-point.z,z:point.y},{external:false,missionCleanup:false});
  objects.freezePosition(object.handle,true);
  r.world.setObjectHealth(object.handle,10);
  r.world.setObjectOnlyDamagedByPlayer(object.handle,true);
  r.world.givePedWeapon(1,31,120);
  r.world.setPedCurrentWeapon(1,31);
  return {point,handle:object.handle,effect:object.colDamageEffect,damaged:objects.hasBeenDamaged(object.handle)};
 });
 expect(keypad).toMatchObject({effect:200,damaged:false});
 await expect.poll(()=>page.evaluate(({point})=>{
  const g=(window as any).__game,from=g.state().player.position;
  return g.rayBetween({...from,y:from.y+1.3},point)?.scriptObject??null;
 },keypad),{timeout:30000}).toBe(keypad.handle);
 await expect.poll(()=>page.evaluate(({point,handle})=>{
  const g=(window as any).__game,{objects}=g.missionForProfiling().runtime.game;
  if(!objects.hasBeenDamaged(handle))g.fireAt(point.x,point.y,point.z);
  const object=objects.at(handle);
  return {damaged:objects.hasBeenDamaged(handle),visible:object.visible,lastWeapon:object.lastWeaponDamage};
 },keypad),{timeout:15000}).toEqual({damaged:true,visible:false,lastWeapon:31});
 expect(errors).toEqual([]);
});

test('Gray Imports keypad can be hit at the original warehouse',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const keypad=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,{objects}=r.game;
  r.world.setPedCoordinates(1,2179.29,-2254.30,13.795);
  const point={x:2174.896,y:15.208,z:2258.914};
  const object=objects.create('sec_keypad',{x:point.x,y:-point.z,z:point.y},{external:false,missionCleanup:false});
  objects.freezePosition(object.handle,true);
  objects.setHeading(object.handle,35.23);
  r.world.setObjectHealth(object.handle,10);
  r.world.setObjectOnlyDamagedByPlayer(object.handle,true);
  r.world.givePedWeapon(1,31,120);
  r.world.setPedCurrentWeapon(1,31);
  return {point,handle:object.handle};
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.sim.player.position.x>2174&&g.sim.player.position.x<2184;
 },undefined,{timeout:45000});
 const sight=()=>page.evaluate(({point})=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.rayBetween({...p,y:p.y+1.3},point);
 },keypad);
 await expect.poll(sight,{timeout:15000}).toMatchObject({model:'imrancomp1_las2',scriptObject:null});
 await page.evaluate(()=>{
  const g=(window as any).__game,x=2179.3154,z=2254.4946;
  const y=g.groundAt(x,z,16.208);
  if(y===null)throw new Error('Warehouse approach has no loaded floor');
  g.missionForProfiling().runtime.world.setPedCoordinates(1,x,-z,y);
 });
 await expect.poll(()=>page.evaluate(({point,handle})=>{
  const g=(window as any).__game,{objects}=g.missionForProfiling().runtime.game,p=g.sim.player.position;
  const sight=g.rayBetween({...p,y:p.y+1.3},point);
  if(!objects.hasBeenDamaged(handle)&&sight?.scriptObject===handle)g.fireAt(point.x,point.y,point.z);
  return {damage:objects.hasBeenDamaged(handle),sight,p};
 },keypad),{timeout:12000}).toMatchObject({damage:true});
});
