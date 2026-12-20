import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** PLANE_GOTO_COORDS (iOS 0x1001e3a9c, CAutomobile::TellPlaneToGoToCoors 0x100440934) and the AI plane it sets flying
 * (FlyAIPlaneInCertainDirection, iOS 0x10019f1c4): ZERO1's and CPRACE's planes fly to their points. The command was
 * skipped, so a script plane flew nowhere (and fell). A plane over the sea heading north, sent to a point west of it,
 * banks round toward the point and holds its height. */
test('a script plane told to fly to a point turns toward it and keeps its height',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 // Santa Maria Beach, the sea to the south.
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,370,-1880,6));
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold;},undefined,{timeout:90000});
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 // A Rustler made in the air over the sea, facing north at speed.
 const plane=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(476,{x:370,y:-2300,z:120},0) as number);
 await page.waitForFunction((h:number)=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),plane,{timeout:60000});
 await w('planeStartsInAir',plane);
 await w('setVehicleForwardSpeed',plane,40);
 const target={x:-300,y:-2300,z:120};
 await w('planeGotoCoords',plane,target.x,target.y,target.z,20,100);
 const at=()=>page.evaluate((h:number)=>{const m=(window as any).__game.missionForProfiling(),p=m.vehicles.positionOf(h);return {x:p.x as number,y:p.y as number,z:p.z as number};},plane);
 const start=await at();
 const gap=(p:{x:number;y:number})=>Math.hypot(p.x-target.x,p.y-target.y);
 // It comes round to the west: much nearer the point within 25 seconds, still flying well over the sea.
 await expect.poll(async()=>gap(await at()),{timeout:25000,intervals:[1000]}).toBeLessThan(gap(start)-250);
 const now=await at();
 expect(now.z).toBeGreaterThan(40);
 const turnOff=await page.evaluate(handle=>{
  const g=(window as any).__game,m=g.missionForProfiling(),aircraft=m.vehicles.entity(handle);
  m.runtime.world.setVehicleEngineOn(handle,false);
  return {clock:g.gameTimeMs(),propeller:aircraft.propSpeed,position:aircraft.body.translation()};
 },plane);
 await page.waitForFunction(clock=>(window as any).__game.gameTimeMs()>clock+650,turnOff.clock);
 const falling=await page.evaluate(async handle=>{
  const source='/src/audio/native/worldVehicleAudio.ts';
  const {worldPlaneAudioInput}=await import(source);
  const aircraft=(window as any).__game.missionForProfiling().vehicles.entity(handle);
  return {position:aircraft.body.translation(),throttle:aircraft.throttle,propeller:aircraft.propSpeed,engineOn:worldPlaneAudioInput(aircraft,true,{accelerate:0,brake:0}).engineOn};
 },plane);
 expect(falling).toMatchObject({throttle:0,engineOn:false});
 expect(falling.position.y).toBeLessThan(turnOff.position.y-.4);
 expect(falling.propeller).toBeGreaterThan(0);
 await w('setVehicleEngineOn',plane,true);
 await expect.poll(()=>page.evaluate(handle=>(window as any).__game.missionForProfiling().vehicles.entity(handle).throttle,plane)).toBeGreaterThan(0);
 expect(errors).toEqual([]);
});

/** PLANE_FOLLOW_ENTITY (iOS 0x1001f6440): MISSION_PLANE_FOLLOW_ENTITY heads for the entity at its height (MANSIO2's jets
 * after the player's Hydra). The command was skipped. A plane over the sea heading east, told to follow the player on
 * the beach to its north, comes round to him. */
test('a script plane told to follow the player comes round toward him',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,370,-1880,6));
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold;},undefined,{timeout:90000});
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 // Facing east (heading 270) over the sea, 500 south of the player.
 const plane=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(476,{x:370,y:-2380,z:120},270) as number);
 await page.waitForFunction((h:number)=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),plane,{timeout:60000});
 await w('planeStartsInAir',plane);await w('setVehicleForwardSpeed',plane,40);
 await w('planeFollowEntity',plane,1,-1,30);
 const gap=()=>page.evaluate((h:number)=>{const m=(window as any).__game.missionForProfiling(),p=m.vehicles.positionOf(h),me=m.runtime.world.pedPosition(1);return Math.hypot(p.x-me.x,p.y-me.y);},plane);
 const start=await gap();
 await expect.poll(gap,{timeout:25000,intervals:[1000]}).toBeLessThan(start-250);
 expect(errors).toEqual([]);
});

/** PLANE_ATTACK_PLAYER (iOS 0x1001f63d0, GetAIPlaneToAttackPlayer 0x10019d134): DESERT6's plane comes at where the
 * player will be. The command was skipped. Weapon fire is covered by script-plane-weapons.spec.ts. */
for(const command of ['planeAttackPlayer','planeAttackPlayerUsingDogFight'])test(`a script plane told to ${command} comes round toward the player`,async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,370,-1880,6));
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold;},undefined,{timeout:90000});
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 // Facing east (heading 270) over the sea, 500 south of the player.
 const plane=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(476,{x:370,y:-2380,z:120},270) as number);
 await page.waitForFunction((h:number)=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),plane,{timeout:60000});
 await w('planeStartsInAir',plane);await w('setVehicleForwardSpeed',plane,40);
 if(command==='planeAttackPlayerUsingDogFight'){
  const crash=await page.evaluate((h:number)=>{
   const m=(window as any).__game.missionForProfiling(),v=m.vehicles.entity(h);
   // Breakaway transitions have deterministic unit coverage; keep this flight on its pursuit leg.
   v.random=()=>0;
   // A crashing plane keeps its mission, but the native handler still writes its minimum altitude.
   v.tellPlaneToAttackPlayer(10);v.planePilot.mission=57;
   m.runtime.world.planeAttackPlayerUsingDogFight(h,0,45);
   const kept={mission:v.planePilot.mission,altitude:v.planePilot.ai.minAltitude};
   v.planePilot.mission=0;return kept;
  },plane);
  expect(crash).toEqual({mission:57,altitude:45});
 }
 await w(command,plane,0,30);
 const gap=()=>page.evaluate((h:number)=>{const m=(window as any).__game.missionForProfiling(),p=m.vehicles.positionOf(h),me=m.runtime.world.pedPosition(1);return Math.hypot(p.x-me.x,p.y-me.y);},plane);
 const start=await gap();
 await expect.poll(gap,{timeout:25000,intervals:[1000]}).toBeLessThan(start-250);
 expect(errors).toEqual([]);
});

test('running and jumping on foot never apply throttle or brakes to script aircraft',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const plane=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().vehicles.create(476,{x:p.x+24,y:-p.z,z:p.y+2},0);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),plane);
 await page.keyboard.down('KeyW');
 await page.keyboard.down('Space');
 try{
  const received=await page.evaluate(h=>new Promise(resolve=>{
   const aircraft=(window as any).__game.missionForProfiling().vehicles.entity(h);
   const step=aircraft.beforeStep;
   aircraft.beforeStep=function(dt:number,pad:unknown,light:unknown){
    this.beforeStep=step;
    resolve(pad);
    return step.call(this,dt,pad,light);
   };
  }),plane);
  expect(received).toEqual({throttle:0,pitch:0,roll:0,rudder:0,brake:false});
 }finally{await page.keyboard.up('Space');await page.keyboard.up('KeyW');}
});
