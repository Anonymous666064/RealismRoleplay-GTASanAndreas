import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {checkFenceApproach} from './fenceApproach';
/** SWEET1B's and INTRO2's switches: LISTEN_TO_PLAYER_GROUP_COMMANDS keeps a follower through the player's dismissal,
 * ENABLE_ENTRY_EXIT_PLAYER_GROUP_WARPING sets ACCEPT_NPC_GROUP on the entrances near a point, ATTACH_FX_SYSTEM_TO_CHAR_BONE
 * hangs a system from the player's hand, and the say, signal, head and interior-ped commands answer. */
test('the group, entrance, effect and speech switches the early story sets',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const ped=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().peds.create(8,'FAM1',{x:p.x+2,y:-p.z,z:p.y});});
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),ped,{timeout:60000});
 const out=await page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,e=m.peds.entity(h);
  w.setPedListensToPlayerGroupCommands(h,false);
  const r:Record<string,unknown>={ignores:e.ignoresGroupCommands};
  w.pedSignalAfterKill(h,false);r.head=w.pedHeadIsMissing(h);r.say=w.pedSayContext(h,3);
  w.activateInteriorPeds(false);r.interior=m.runtime.game.interiorPedsActive;
  // A system the effects host has made takes the bone; the attach itself is the check.
  const fx=w.createFxSystem?.('prt_smoke',0,0,0,1);try{w.attachFxSystemToPedBone(fx,1,24);r.fx=true;}catch{r.fx='not made';}
  return r;
 },ped);
 expect(out).toMatchObject({ignores:true,head:false,say:-1,interior:false});
 expect(errors).toEqual([]);
});

async function waitForScene(page:Page,name:string){
 await page.waitForFunction(name=>{
  const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
  return scene.name===name&&scene.running&&scene.time>0;
 },name,{timeout:35000});
}

async function startRyderRide(page:Page){
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.loadAndLaunchMission(14));
 await waitForScene(page,'SWEET1B');
 await page.keyboard.press('Space',{delay:150});
 await page.waitForFunction(()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime;
  return m.playerControl&&r.game.currentArea===0&&!!m.vehicles.entity(r.globals.getInt32(136*4,true));
 });
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  r.world.warpPedIntoCar(1,r.globals.getInt32(136*4,true));
 });
 const ride=await page.waitForFunction(()=>{
  const {runtime:r}=(window as any).__game.missionForProfiling();
  const car:number=r.globals.getInt32(136*4,true),ryder:number=r.globals.getInt32(132*4,true);
  return r.world.pedVehicle(1)===car&&r.world.pedVehicle(ryder)===car&&{car,ryder};
 },undefined,{timeout:25000});
 const boarded=await ride.jsonValue();
 if(!boarded)throw new Error('CJ and Ryder did not board the original Greenwood.');
 return boarded;
}

for(const skipDealer of [true,false])test(`SWEET1B puts Ryder on foot after ${skipDealer?'skipping':'playing'} the dealer cutscene`,async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await startRyderRide(page);
 // Only move CJ's occupied car. The original SCM handles both exits and Ryder's placement.
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2301.07,-1754.4,12.54));
 await waitForScene(page,'SWEET1C');
 if(skipDealer)await page.keyboard.press('Space',{delay:150});
 else await test.step('Ryder stays on the street while the interior has no road collision',async()=>{
  const sample=()=>page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
   const p=m.peds.entity(r.globals.getInt32(132*4,true));
   return {time:g.gameTimeMs(),area:r.game.currentArea,street:p.areaCode,enabled:p.body.isEnabled(),
    feet:p.actor.player.position,health:p.health,falling:!!p.air};
  });
  const start=await sample();
  expect(start).toMatchObject({area:3,street:0,enabled:false,health:500,falling:false});
  expect(start.feet.y).toBeGreaterThan(10);
  await page.waitForFunction(time=>(window as any).__game.gameTimeMs()>=time+5000,start.time);
  const {time,...later}=await sample();
  expect(start).toMatchObject(later);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const thread=r.active.find(({thread}:any)=>thread.name==='SWEET1B')?.thread;
  return m.playerControl&&r.game.currentArea===0&&r.game.cutscene.name!=='SWEET1C'&&
   thread?.locals.getInt32(102*4,true)===1&&g.state().fadeAlpha===0&&!g.state().terrainHold;
 },undefined,{timeout:skipDealer?35000:150000});
 const state=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,ryder=r.globals.getInt32(132*4,true);
  const cj=r.world.pedPosition(1),position=r.world.pedPosition(ryder);
  return {playerVehicle:r.world.pedVehicle(1)??null,ryderVehicle:r.world.pedVehicle(ryder)??null,
   closeEnough:Math.abs(position.x-cj.x)<30&&Math.abs(position.y-cj.y)<30&&Math.abs(position.z-cj.z)<8,
   gaveUp:m.snapshot().gaveUp};
 });
 expect(state).toEqual({playerVehicle:null,ryderVehicle:null,closeEnough:true,gaveUp:[]});
 if(skipDealer)await test.step('leaving Ryder behind temporarily replaces the dealer objective',async()=>{
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const thread=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread;
   return r.game.radar.index(thread.locals.getInt32(44*4,true))>=0;
  });
  await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const p=r.world.pedPosition(r.globals.getInt32(132*4,true));
   r.world.setPedCoordinatesDontWarpGang(1,p.x,p.y+42,-100);
  });
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const thread=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread,local=(index:number)=>thread.locals.getInt32(index*4,true);
   const radar=r.game.radar,marker=radar.traces[radar.index(local(39))];
   return local(47)===1&&radar.index(local(44))===-1&&marker?.friendly&&marker.entityHandle===r.globals.getInt32(132*4,true);
  });
  await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const p=r.world.pedPosition(r.globals.getInt32(132*4,true));
   r.world.setPedCoordinatesDontWarpGang(1,p.x+3,p.y,-100);
  });
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const thread=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread,local=(index:number)=>thread.locals.getInt32(index*4,true);
   const radar=r.game.radar,marker=radar.traces[radar.index(local(44))];
   return local(47)===0&&radar.index(local(39))===-1&&marker?.entityHandle===local(35);
  });
 });
 if(skipDealer)await test.step('the outdoor melee tutorial starts only inside the dealer gate',async()=>{
  const approach=async(distance:number)=>page.evaluate(distance=>{
   const m=(window as any).__game.missionForProfiling(),r=m.runtime;
   const t=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread;
   const dealer=t.locals.getInt32(35*4,true),p=r.world.pedPosition(dealer);
   r.world.setPedCoordinates(1,p.x,p.y-distance,-100);
  },distance);
  await approach(12);
  await page.waitForFunction(()=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime;
   const t=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread;
   return t.locals.getInt32(52*4,true)===1&&g.sim.player.grounded;
  });
  await approach(3.5);
  await page.waitForFunction(()=>{
   const m=(window as any).__game.missionForProfiling(),r=m.runtime;
   const t=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread;
   return t.locals.getInt32(52*4,true)===2&&t.locals.getInt32(105*4,true)>=1&&m.playerControl&&r.game.currentArea===0;
  },undefined,{timeout:20000});
  const state=await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const t=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread;
   const dealer=t.locals.getInt32(35*4,true);
   return {pass:t.registeredMissionPass??null,dealerAlive:r.world.pedExists(dealer)&&!r.world.pedIsDeadForScript(dealer)};
  });
  expect(state).toEqual({pass:null,dealerAlive:true});
 });
 if(skipDealer&&process.env.SWEEP_FULL_SWEET1B==='1'){
  test.setTimeout(360000);
  const rewardState=()=>page.evaluate(()=>{
   const m=(window as any).__game.missionForProfiling(),r=m.runtime;
   return {cash:r.game.money,passes:r.game.stats.get(147),respect:r.game.stats.get(224),stage:r.globals.getInt32(452*4,true),
    area:r.game.currentArea,control:m.playerControl,running:r.game.alreadyRunningAMissionScript};
  });
  const before=await rewardState();
  await test.step('the original den entrance opens after the staged dealer defeat',async()=>{
   await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    const t=r.active.find(({thread}:any)=>thread.name==='SWEET1B').thread;
    g.sweet1bAttempt=t;
    r.world.killPed(t.locals.getInt32(35*4,true));
   });
   await page.waitForFunction(()=>{
    const m=(window as any).__game.missionForProfiling(),r=m.runtime;
    const t=r.active.find(({thread}:any)=>thread.name==='SWEET1B')?.thread;
    // The dealer scene itself sets 47 at 518346. Wait for the script to
    // finish its initial regroup before testing whether travel triggers another.
    return t?.locals.getInt32(102*4,true)===2&&m.playerControl&&t.locals.getInt32(47*4,true)===0
     &&m.groups.get(0)?.isFollower(r.globals.getInt32(132*4,true));
   },undefined,{timeout:90000});
   await test.step('the follow order keeps Ryder with CJ past the fence after the meeting',async()=>{
    await checkFenceApproach(page);
   });
   await page.evaluate(()=>{
    const r=(window as any).__game.missionForProfiling().runtime;
    r.world.setPedCoordinates(1,2171.781,-1676.78,-100);
    r.world.setPedCoordinates(r.globals.getInt32(132*4,true),2173,-1678,-100);
   });
   await page.waitForFunction(()=>{
    const m=(window as any).__game.missionForProfiling(),r=m.runtime;
    const t=r.active.find(({thread}:any)=>thread.name==='SWEET1B')?.thread;
    return t?.locals.getInt32(102*4,true)===3&&m.playerControl;
   },undefined,{timeout:50000});
  });
  const useDenDoor=()=>page.evaluate(()=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime,p=r.world.pedPosition(1);
   const door=g.interiorExitNear(p.x,p.y,p.z,true);
   if(!door||Math.hypot(door.x-p.x,door.y-p.y)>15)throw new Error('SWEET1B den door is not available.');
   r.world.setPedCoordinates(1,door.x,door.y,door.z);
  });
  const denActors=await test.step('the den uses its own area, actors, and return objective',async()=>{
   await useDenDoor();
   // Track the same nine script actors through release, even after their handles disappear.
   const actors=await page.waitForFunction(()=>{
    const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
    if(r.game.currentArea!==5||!m.playerControl)return false;
    const actors=[61,36,54,49,62,64,65,59,37].map(i=>{
     const handle=g.sweet1bAttempt.locals.getInt32(i*4,true);
     return {handle,ped:m.peds.entity(handle)};
    });
    return new Set(actors.map(a=>a.handle)).size===9&&actors.every(({ped})=>
     ped?.areaCode===5&&ped.body.isEnabled()&&ped.view.root.visible)&&actors;
   },undefined,{timeout:90000});
   expect((await rewardState()).passes).toBe(before.passes);
   await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    for(const i of [37,62,64])r.world.killPed(g.sweet1bAttempt.locals.getInt32(i*4,true));
   });
   await page.waitForFunction(()=>{
    const g=(window as any).__game;
    return g.sweet1bAttempt.locals.getInt32(102*4,true)===4&&g.missionForProfiling().playerControl;
   },undefined,{timeout:25000});
   return actors;
  });
  await test.step('returning outside with Ryder registers the script pass and rewards',async()=>{
   await useDenDoor();
   await page.waitForFunction(()=>{const g=(window as any).__game;return g.missionForProfiling().runtime.game.currentArea===0&&g.state().fadeAlpha===0;},
    undefined,{timeout:35000});
   await expect.poll(()=>denActors.evaluate(actors=>{
    const m=(window as any).__game.missionForProfiling();
    const ryder=m.peds.entity(m.runtime.globals.getInt32(132*4,true));
    return actors&&ryder?.areaCode===0&&ryder.body.isEnabled()&&actors.every(({handle,ped})=>
     m.peds.entity(handle)===ped&&!ped.body.isEnabled()&&!ped.view.root.visible);
   })).toBe(true);
   await page.evaluate(()=>{
    const r=(window as any).__game.missionForProfiling().runtime;
    r.world.setPedCoordinates(1,2513.3,-1671.9,-100);
    r.world.setPedCoordinates(r.globals.getInt32(132*4,true),2512,-1670,-100);
   });
   await page.waitForFunction(()=>{
    const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
    return !r.active.some(({thread}:any)=>thread===g.sweet1bAttempt)&&m.playerControl&&!r.game.alreadyRunningAMissionScript;
   },undefined,{timeout:50000});
   expect(await page.evaluate(()=>(window as any).__game.sweet1bAttempt.registeredMissionPass)).toBe('SWEET1B');
   expect(await rewardState()).toEqual({cash:before.cash,passes:before.passes+1,respect:before.respect+3,stage:before.stage+1,area:0,control:true,running:false});
   await expect.poll(()=>denActors.evaluate(actors=>{
    const g=(window as any).__game,m=g.missionForProfiling();
    return actors&&actors.every(({handle,ped})=>!m.peds.exists(handle)&&!g.pedestrians().people.includes(ped)&&!ped.body.isValid());
   }),{timeout:15000}).toBe(true);
   await denActors.dispose();
  });
 }
 expect(errors).toEqual([]);
});

test('a scripted passenger exit is not undone while CJ stays in the Greenwood',async({page})=>{
 test.setTimeout(150000);
 const ride=await startRyderRide(page);
 await page.evaluate(ryder=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(ryder,{kind:'leaveAnyCar'},0x0633),ride.ryder);
 const exited=await page.waitForFunction(ryder=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  if(!m.peds.rideOf(ryder)&&m.peds.entity(ryder)?.actor)return g.gameTimeMs();
 },ride.ryder);
 const start=await exited.jsonValue();
 const state=await page.waitForFunction(({start,car,ryder})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const reboarding=m.peds.entity(ryder)?.order?.kind==='enterCar'||w.pedVehicle(ryder)===car;
  if(reboarding||g.gameTimeMs()-start>=4500)return {reboarding,leader:w.pedVehicle(1),
   keepsLastVehicle:m.peds.entity(ryder)?.lastVehicle===m.vehicles.entity(car)};
 },{...ride,start});
 expect(await state.jsonValue()).toEqual({reboarding:false,leader:ride.car,keepsLastVehicle:true});
 await page.evaluate(car=>{
  const w=(window as any).__game.missionForProfiling().runtime.world,p=w.vehiclePosition(car);
  w.warpPedFromCarToCoord(1,p.x-3,p.y,-100);
 },ride.car);
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().groupCar===undefined);
 await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,car),ride.car);
 await page.waitForFunction(({car,ryder})=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(ryder)===car,ride);
});
