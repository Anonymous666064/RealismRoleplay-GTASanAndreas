import {test,expect} from '@playwright/test';
/** CPlayerInfo::StreamParachuteWeapon arms the parachute while the aircraft is over 50 units up, and
 * GivePlayerParachute hands it over as CJ bails out. */
test('bailing out of a high helicopter hands CJ a parachute',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await page.waitForFunction(()=>!!(window as any).__game.fleet(),undefined,{timeout:60000});
 const ok=await page.evaluate(async()=>{const g=(window as any).__game,p=g.state().player;const heli=await g.fleet().spawnCheatVehicle(487,p.position,p.heading);if(!heli)return false;
  heli.finishEnter();const t=heli.body.translation();heli.body.setTranslation({x:t.x,y:t.y+120,z:t.z},true);return true;});
 expect(ok).toBe(true);
 await page.waitForTimeout(1500);
 const before=await page.evaluate(()=>(window as any).__game.weapons().snapshot().id);
 await page.evaluate(()=>{const heli=[...(window as any).__game.fleet().planes].find((p:any)=>p.occupied);heli.exitAir();});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.weapons().snapshot().id),{timeout:5000}).toBe(46);
 expect(before).not.toBe(46);
 expect(errors).toEqual([]);
});

test('an airborne passenger can bail out, deploy the issued parachute and land',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:480},
 })));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
 const handle=await page.evaluate(()=>{
  const game=(window as any).__game;
  game.weapons().inventory.clearWeapon(46);
  return game.missionForProfiling().vehicles.create(417,{x:2506,y:-1662,z:13.5},0);
 });
 await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().vehicles.entity(handle),handle,{timeout:60000});
 await page.evaluate(handle=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.freezeVehiclePosition(handle,true);
  world.warpPedIntoCarAsPassenger(1,handle,0);
 },handle);
 await page.waitForFunction(handle=>{
  const mission=(window as any).__game.missionForProfiling();
  return mission.runtime.world.pedVehicle(1)===handle&&mission.vehicles.entity(handle).body.isKinematic();
 },handle);
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.world.setVehicleCoordinates(handle,2506,-1662,80),handle);
 await page.waitForFunction(handle=>{
  const game=(window as any).__game,air=game.missionForProfiling().vehicles.entity(handle);
  return air.altitude>55&&!air.grounded&&!game.state().terrainHold;
 },handle);
 const read=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),player=game.sim.player;
  return {vehicle:mission.runtime.world.pedVehicle(1)??null,weapon:game.weapons().inventory.selected,
   hasChute:game.weapons().inventory.owned.has(46),stage:mission.runtime.globals.getInt32(1513*4,true),
   reaction:game.render().nativeCharacter?.reactionName??null,grounded:player.grounded,health:player.health,
   knockdown:game.sim.knockdown};
 });
 expect(await read()).toMatchObject({vehicle:handle,hasChute:false});
 await page.keyboard.press('KeyF');
 await expect.poll(read,{timeout:5000}).toMatchObject({vehicle:null,weapon:46,hasChute:true,grounded:false,knockdown:0});
 await expect.poll(read,{timeout:10000}).toMatchObject({stage:1,reaction:'fall_skydive',knockdown:0});
 await page.keyboard.down('ControlLeft');
 try{
  await expect.poll(read,{timeout:8000}).toMatchObject({stage:3,grounded:false});
 }finally{
  await page.keyboard.up('ControlLeft');
 }
 await expect.poll(read,{timeout:40000}).toMatchObject({grounded:true,hasChute:false,health:100,knockdown:0});
 expect(errors).toEqual([]);
});
