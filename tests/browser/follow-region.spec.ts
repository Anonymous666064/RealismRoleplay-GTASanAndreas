import {test,expect,type Page} from '@playwright/test';
import type {Object3D} from 'three';
import {REGION_PAUSE_FRACTION,REGION_PREFETCH_FRACTION} from '../../src/assets/sceneRegionFollower';
import type {InstalledNativeScene,PrebuiltWindow} from '../../src/simulation/nativeScene';
import {captureTerrainDeadlines,deadlineActive,expireDeadline,holdTerrainDependencies,installTerrainReplyGate} from './terrainReplyGate';

const runway={x:321.52,y:2502.31,z:17.5};
const grove={x:2495,y:-1665,z:13.5};
const distance=(position:{x:number;z:number},region:{x:number;y:number})=>Math.hypot(position.x-region.x,position.z+region.y);

async function start(page:Page,location=runway,holdAtStartup=false,path='/'){
 await page.addInitScript(location=>{
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{...location,heading:Math.PI/2,timeMinutes:720}}));
 },location);
 await installTerrainReplyGate(page,{holdFollowing:holdAtStartup});
 await page.goto(path);
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
}

const state=(page:Page)=>page.evaluate(()=>{
 const game=(window as any).__game,s=game.state(),scene=game.sceneForProfiling();
 return {position:s.player.position as {x:number;y:number;z:number},grounded:s.player.grounded as boolean,following:s.following,
  paused:s.paused,held:s.terrainHold,instances:s.importedInstances,reused:s.importedReusedPlacements,colliders:s.importedReusedColliders,
  clock:game.gameTimeMs(),area:scene.area,installing:scene.installingScene,replies:(window as any).terrainReplyGate.replies.map((reply:{id:number})=>reply.id) as number[]};
});
const hold=(page:Page,on:boolean)=>page.evaluate(on=>{(window as any).terrainReplyGate.hold=on;},on);
const release=(page:Page)=>page.evaluate(()=>{(window as any).terrainReplyGate.release();});
const ready=async(page:Page)=>{
 await expect.poll(async()=>{
  const s=await state(page);
  return s.grounded&&s.area===0&&!s.installing&&!s.held&&s.following?.pending===null&&Math.abs(s.position.x-runway.x)<3;
 },{timeout:45000}).toBe(true);
};
const walk=async(page:Page)=>{
 await page.evaluate(()=>{(window as any).__game.turnPlayer(Math.PI/2);});
 await page.keyboard.down('Shift');await page.keyboard.down('KeyW');
};
const stop=async(page:Page)=>{await page.keyboard.up('KeyW');await page.keyboard.up('Shift');};

test('following terrain builds overlapping windows while the player keeps moving',async({page},testInfo)=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await start(page);await ready(page);
 const before=await state(page),url=page.url();
 await hold(page,true);
 await walk(page);
 try{
  await expect.poll(async()=>(await state(page)).replies.length,{timeout:45000}).toBe(1);
  const pending=await state(page);
  expect(pending.following.pending).toBe(pending.replies[0]);
  expect(pending.following.region).toEqual(before.following.region);
  expect(pending.held||pending.paused).toBe(false);
  // Lookahead can trigger before the player reaches the prefetch radius, while the old window remains installed.
  expect(distance(pending.position,before.following.region)).toBeLessThan(before.following.region.radius*REGION_PAUSE_FRACTION);
  await expect.poll(async()=>(await state(page)).position.x,{timeout:5000}).toBeGreaterThan(pending.position.x+.5);
  await hold(page,false);await release(page);
  await expect.poll(async()=>(await state(page)).following.region.x,{timeout:30000})
   .toBeGreaterThanOrEqual(before.following.region.x+before.following.region.radius*REGION_PREFETCH_FRACTION-1);
 }finally{await stop(page);}
 await expect.poll(async()=>{
  const s=await state(page);return s.following.pending===null&&s.grounded&&!s.paused&&!s.held;
 },{timeout:30000}).toBe(true);
 const after=await state(page);
 expect(after.following.enabled).toBe(true);expect(after.following.holds.count).toBe(before.following.holds.count);
 expect(after.reused).toBeGreaterThan(0);expect(after.colliders).toBeGreaterThan(0);
 expect(page.url()).toBe(url);expect(errors).toEqual([]);
 await page.screenshot({path:testInfo.outputPath('following-terrain.png')});
});

test('a slow terrain reply holds motion at the old safety boundary and play resumes in place',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await start(page);await ready(page);
 const before=await state(page);
 await hold(page,true);await walk(page);
 try{
  await expect.poll(async()=>(await state(page)).held,{timeout:50000}).toBe(true);
  const waiting=await state(page),boundary=before.following.region.radius*REGION_PAUSE_FRACTION;
  expect(waiting.following.pending).toBe(waiting.replies[0]);
  expect(waiting.paused).toBe(false);expect(waiting.instances).toBe(before.instances);
  expect(distance(waiting.position,before.following.region)).toBeGreaterThanOrEqual(boundary);
  expect(distance(waiting.position,before.following.region)).toBeLessThan(boundary+2);
  await expect(page.getByText('Loading nearby terrain…',{exact:true})).toBeVisible();
  await page.evaluate(()=>new Promise<void>(resolve=>{
   let frames=0;const tick=()=>{if(++frames===8)resolve();else requestAnimationFrame(tick);};requestAnimationFrame(tick);
  }));
  const still=await state(page);expect(still.position).toEqual(waiting.position);expect(still.clock).toBe(waiting.clock);
  await release(page);
  await expect.poll(async()=>{
   const s=await state(page);return {playing:!s.paused&&!s.held,grounded:s.grounded,moving:s.position.x>waiting.position.x+.4};
  },{timeout:30000}).toEqual({playing:true,grounded:true,moving:true});
  expect((await state(page)).following.holds.count).toBe(before.following.holds.count+1);
 }finally{await stop(page);}
 expect(errors).toEqual([]);
});

test('a delayed exterior reply cannot replace the terrain after a mission interior transfer',async({page})=>{
 test.setTimeout(105000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await start(page,grove,true);
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:40000}).toBe(1);
 const sendPlayer=async(area:number,position:{x:number;y:number;z:number})=>page.evaluate(({area,position})=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  for(const slot of [...runtime.active])if(slot.thread.base>0)runtime.terminateAllWithName(slot.thread.name);
  runtime.game.currentArea=area;runtime.world.setPedAreaVisible(1,area);
  runtime.world.setPedCoordinates(1,position.x,position.y,position.z);
 },{area,position});
 await sendPlayer(1,{x:958.7,y:2117.2,z:1010.031});
 await expect.poll(async()=>{
  const s=await state(page);return s.area===1&&s.grounded&&!s.installing;
 },{timeout:45000}).toBe(true);
 await sendPlayer(0,runway);await ready(page);
 await page.evaluate(()=>{
  const game=(window as any).__game,x=400,z=-2502.31;
  game.placePlayer(x,game.groundAt(x,z,40)+.04,z);
 });
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:30000}).toBe(2);
 const before=await state(page);
 await page.evaluate(()=>{(window as any).originalRunwayWindow=(window as any).__game.terrainForProfiling();});
 await release(page);
 // The app has time to prebuild a wrongly accepted reply before the correct one is delivered.
 await expect.poll(async()=>{
  const s=await state(page);
  const retained=await page.evaluate(()=>(window as any).originalRunwayWindow===(window as any).__game.terrainForProfiling());
  return {processed:s.clock-before.clock>=1000,retained,grounded:s.grounded,pending:s.following.pending};
 },{timeout:5000}).toEqual({processed:true,retained:true,grounded:true,pending:before.replies[1]});
 expect(before.replies[1]).not.toBe(before.replies[0]);
 await release(page);
 await expect.poll(async()=>{
  const s=await state(page);return s.grounded&&!s.installing&&s.following.pending===null&&s.following.region.x>runway.x+50;
 },{timeout:30000}).toBe(true);
 expect(errors).toEqual([]);
});

test('an interrupted terrain prebuild releases its resources and retries the same area',async({page})=>{
 test.setTimeout(105000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await start(page);await ready(page);
 const before=await state(page);
 await hold(page,true);
 await page.evaluate(()=>{
  const game=(window as any).__game,scene=game.terrainForProfiling(),prebuild=scene.prebuild.bind(scene);
  const diagnostic={failed:false,prepared:0,released:0};(window as any).terrainPrebuildFault=diagnostic;
  scene.prebuild=(...args:unknown[])=>{
   const job=prebuild(...args);
   if(!job||diagnostic.failed)return job;
   const dispose=job.dispose.bind(job),step=job.step.bind(job);
   job.step=()=>{
    step(0);diagnostic.prepared=job.progress.partsDone;diagnostic.failed=true;
    throw new Error('Interrupted terrain prebuild fixture');
   };
   job.dispose=()=>{diagnostic.released++;dispose();};
   return job;
  };
  const x=400,z=-2502.31;game.placePlayer(x,game.groundAt(x,z,40)+.04,z);
 });
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:30000}).toBe(1);
 const first=await state(page);await release(page);
 await expect.poll(async()=>{
  const s=await state(page),fault=await page.evaluate(()=>(window as any).terrainPrebuildFault);
  return {enabled:s.following.enabled,failures:s.following.failures,grounded:s.grounded,prepared:fault.prepared>0,
   released:fault.released,region:s.following.region.x};
 },{timeout:10000}).toEqual({enabled:true,failures:1,grounded:true,prepared:true,released:1,region:before.following.region.x});
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:30000}).toBe(1);
 const retry=await state(page);expect(retry.replies[0]).toBeGreaterThan(first.replies[0]);await release(page);
 await expect.poll(async()=>{
  const s=await state(page);
  return s.grounded&&!s.held&&!s.paused&&s.following.pending===null&&s.following.failures===0&&s.following.region.x>runway.x+50;
 },{timeout:30000}).toBe(true);
 expect(errors).toEqual([]);
});

test('a missing following reply still times out and the expired reply is ignored',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await captureTerrainDeadlines(page);
 await start(page,grove,true);
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:45000}).toBe(1);
 const before=await state(page);
 expect(await expireDeadline(page,'reply')).toBe(true);
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:15000}).toBe(2);
 const retried=await state(page);
 expect(retried.following).toMatchObject({pending:retried.replies[1],failures:1,requests:before.following.requests+1});
 expect(retried.replies[1]).toBeGreaterThan(retried.replies[0]);
 await release(page);
 expect((await state(page)).following.pending).toBe(retried.replies[1]);
 expect(await deadlineActive(page,'reply')).toBe(true);
 await release(page);
 await expect.poll(async()=>(await state(page)).following,{timeout:15000})
  .toMatchObject({pending:null,failures:0,requests:retried.following.requests});
 expect(errors).toEqual([]);
});

test('a stalled terrain install releases its prebuild and retries',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await captureTerrainDeadlines(page);
 await holdTerrainDependencies(page);
 await start(page,grove,true);
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:45000}).toBe(1);
 await page.evaluate(()=>{
  const host=window as any,live:InstalledNativeScene=host.__game.terrainForProfiling(),prebuild=live.prebuild.bind(live);
  const probe={live,handles:[] as number[],disposed:false};host.stalledTerrainProbe=probe;
  live.prebuild=(parts,datasetIdentity)=>{
   const job=prebuild(parts,datasetIdentity);if(!job||probe.disposed)return job;
   const result=job.result.bind(job);
   job.result=()=>{
    const prepared=result();
    if(prepared){
     probe.handles=[...prepared.physical.values()].flatMap(object=>[...object.sources.keys()]);
     const dispose=prepared.dispose;prepared.dispose=()=>{dispose();probe.disposed=true;};
    }
    return prepared;
   };
   return job;
  };
 });
 const before=await state(page);
 await release(page);
 await page.waitForFunction(()=>{
  const host=window as any;
  return host.resumeTerrainHandoff&&host.__game.sceneForProfiling().installingScene&&host.stalledTerrainProbe.handles.length>0;
 });
 expect(await deadlineActive(page,'reply')).toBe(false);
 expect(await expireDeadline(page,'install')).toBe(true);
 await expect.poll(()=>page.evaluate(()=>{
  const host=window as any,game=host.__game,probe=host.stalledTerrainProbe;
  return {oldWindow:game.terrainForProfiling()===probe.live,installing:game.sceneForProfiling().installingScene,
   disposed:probe.disposed,removed:probe.handles.every((handle:number)=>!game.sim.world.getCollider(handle)?.isValid()),
   failures:game.state().following.failures};
 })).toEqual({oldWindow:true,installing:false,disposed:true,removed:true,failures:1});

 await page.evaluate(()=>(window as any).resumeTerrainHandoff());
 await expect.poll(async()=>(await state(page)).replies.length,{timeout:15000}).toBe(1);
 expect((await state(page)).replies[0]).toBeGreaterThan(before.replies[0]);
 expect(await page.evaluate(()=>{
  const host=window as any;
  return host.__game.terrainForProfiling()===host.stalledTerrainProbe.live&&!host.__game.sceneForProfiling().installingScene;
 })).toBe(true);
 await release(page);
 await expect.poll(async()=>(await state(page)).following,{timeout:15000})
  .toMatchObject({pending:null,failures:0,requests:before.following.requests+1});
 expect(await deadlineActive(page,'install')).toBe(false);
 expect(errors).toEqual([]);
});

test('a workshop terrain reply retires its reply deadline before installation completes',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await captureTerrainDeadlines(page);
 await holdTerrainDependencies(page);
 const token=crypto.randomUUID();
 await page.addInitScript(token=>{
  const host=window as any,channel=new BroadcastChannel(`scene-test-${token}`);
  channel.onmessage=async({data})=>{
   if(data.type==='region-request'){host.workshopFollowRequest=data.id;return;}
   if(data.type!=='ready')return;
   const path=new URL('/src/assets/dff.ts',window.location.href).href,{readDff}=await import(path);
   const model=readDff(new Uint8Array(await(await fetch('/tests/fixtures/dragonff-model.dff')).arrayBuffer()));
   const mesh={positions:new Float32Array([-50,-50,0,50,-50,0,50,50,0,-50,50,0]),indices:new Uint32Array([0,1,2,0,2,3]),materials:new Uint8Array([0,0]),lights:new Uint8Array([187,187])};
   const collision={name:'floor',id:0,version:3,flags:2,bounds:{min:[-50,-50,0],max:[50,50,0],center:[0,0,0],radius:71},spheres:[],boxes:[],mesh,shadow:null,faceGroups:[],warnings:[]};
   const placement={modelId:1,modelName:'floor',instanceType:0,interior:0,position:[0,0,0],rotation:[0,0,0,1],lodIndex:-1};
   const part={name:'floor',model,collision,textures:[],dictionaryNames:[],notices:[],placements:[placement]};
   channel.postMessage({type:'scene',parts:[part],preferredSpawn:{x:0,z:0},followRegion:{x:0,y:0,radius:50}});
   host.releaseWorkshopTerrain=()=>channel.postMessage({type:'replace-terrain',followId:host.workshopFollowRequest,
    preservePosition:true,parts:[{...part,placements:[placement,{...placement,position:[100,0,0]}]}]});
  };
 },token);
 await page.goto(`/?sceneTest=${token}`);
 await page.getByRole('button',{name:'Walk imported scene',exact:true}).click();
 await page.waitForFunction(()=>(window as any).__game.state().player.grounded);
 await page.evaluate(()=>(window as any).__game.placePlayer(20,.05,0));
 await page.waitForFunction(()=>(window as any).workshopFollowRequest);
 const before=await page.evaluate(()=>(window as any).__game.state().following);
 expect(await deadlineActive(page,'reply')).toBe(true);
 await page.evaluate(()=>(window as any).releaseWorkshopTerrain());
 await page.waitForFunction(()=>(window as any).resumeTerrainHandoff&&(window as any).__game.sceneForProfiling().installingScene);
 expect(await expireDeadline(page,'reply')).toBe(false);
 expect(await deadlineActive(page,'install')).toBe(true);
 await page.evaluate(()=>(window as any).resumeTerrainHandoff());
 await expect.poll(()=>page.evaluate(()=>{
  const s=(window as any).__game.state();return {instances:s.importedInstances,following:s.following};
 }),{timeout:15000}).toMatchObject({instances:2,following:{pending:null,failures:0,requests:before.requests}});
 expect(errors).toEqual([]);
});

test.describe('touch terrain handoffs',()=>{
 test.use({hasTouch:true,viewport:{width:844,height:390}});
 test('a worker reply received during the pause menu stays queued past the reply deadline',async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await captureTerrainDeadlines(page);
  await start(page,grove,true,'/?touch=1');
  await expect.poll(async()=>{
   const s=await state(page);return s.grounded&&!s.paused&&!s.held&&s.replies.length===1;
  },{timeout:45000}).toBe(true);
  expect(await deadlineActive(page,'reply')).toBe(true);
  await page.getByRole('button',{name:'Pause',exact:true}).tap();
  const paused=await state(page);expect(paused.paused).toBe(true);
  await page.evaluate(()=>{
   const host=window as any,gate=host.terrainReplyGate,live:InstalledNativeScene=host.__game.terrainForProfiling(),prebuild=live.prebuild.bind(live);
   host.pausePrebuildCount=0;
   live.prebuild=(parts,datasetIdentity)=>{host.pausePrebuildCount++;return prebuild(parts,datasetIdentity);};
   const reply=gate.replies[0];gate.release();reply.deliver();
  });
  await page.waitForFunction(()=>(window as any).__game.sceneForProfiling().pendingPrebuild);
  expect(await page.evaluate(()=>(window as any).pausePrebuildCount)).toBe(1);
  expect(await expireDeadline(page,'reply')).toBe(false);
  expect(await deadlineActive(page,'install')).toBe(false);
  const waiting=await state(page);
  expect(waiting.clock).toBe(paused.clock);
  expect(waiting.following).toMatchObject({pending:paused.following.pending,failures:0,requests:paused.following.requests});

  await page.getByRole('button',{name:'Resume game',exact:true}).tap();
  await expect.poll(async()=>{
   const s=await state(page);return {paused:s.paused,pending:s.following.pending,failures:s.following.failures,
    requests:s.following.requests,reused:s.reused>0};
  },{timeout:15000}).toEqual({paused:false,pending:null,failures:0,requests:paused.following.requests,reused:true});
  expect(errors).toEqual([]);
 });

 test('a jump during a pending terrain install keeps the prepared window for the handoff',async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  // Finish loading the dependency graph, then let the real import complete after the jump starts.
  await holdTerrainDependencies(page);
  await start(page,grove,true,'/?touch=1');
  await expect.poll(async()=>{
   const waiting=await state(page);
   return waiting.grounded&&!waiting.held&&!waiting.paused&&waiting.replies.length===1;
  },{timeout:45000}).toBe(true);
  await page.evaluate(()=>{
   const host=window as any,live:InstalledNativeScene=host.__game.terrainForProfiling(),prebuild=live.prebuild.bind(live);
   const probe={live,prepared:undefined as PrebuiltWindow|undefined,roots:[] as Object3D[],handles:[] as number[],deferred:undefined};
   host.terrainHandoffProbe=probe;
   live.prebuild=(parts,datasetIdentity)=>{
    const job=prebuild(parts,datasetIdentity);if(!job)return job;
    const result=job.result.bind(job);
    job.result=()=>{
     const candidate=result();
     if(candidate&&!probe.prepared){
      probe.prepared=candidate;
      probe.roots=[...candidate.visuals.values()].map(visual=>visual.root);
      probe.handles=[...candidate.physical.values()].flatMap(object=>[...object.sources.keys()]);
     }
     return candidate;
    };
    return job;
   };
  });
  await release(page);
  await page.waitForFunction(()=>{
   const host=window as any,probe=host.terrainHandoffProbe;
   return host.resumeTerrainHandoff&&probe.roots.length>0&&probe.handles.length>0;
  });
  await page.evaluate(()=>{
   const host=window as any,game=host.__game,probe=host.terrainHandoffProbe;
   let resumed=false;
   const watch=()=>{
    if(!resumed&&!game.sim.player.grounded&&game.sim.player.verticalSpeed>0){resumed=true;host.resumeTerrainHandoff();}
    const scene=game.sceneForProfiling();
    if(resumed&&scene.pendingFollowing&&!scene.installingScene){
     probe.deferred={airborne:!game.sim.player.grounded,oldWindow:game.terrainForProfiling()===probe.live,
      kept:probe.prepared.visuals.size===probe.roots.length&&probe.handles.every((handle:number)=>game.sim.world.getCollider(handle)?.isEnabled()===false)};
    }else requestAnimationFrame(watch);
   };
   requestAnimationFrame(watch);
  });
  await page.locator('.touch-button.jump:not([hidden])').tap();
  await expect.poll(()=>page.evaluate(()=>(window as any).terrainHandoffProbe.deferred)).toEqual({airborne:true,oldWindow:true,kept:true});

  await expect.poll(()=>page.evaluate(()=>{
   const host=window as any,game=host.__game,probe=host.terrainHandoffProbe,current=game.terrainForProfiling(),s=game.state();
   return {landed:s.player.grounded&&!s.terrainHold,replaced:current!==probe.live,pending:s.following.pending,
    reused:probe.roots.every((root:Object3D)=>current.root.children.includes(root))&&probe.handles.every((handle:number)=>current.sources.has(handle))};
  }),{timeout:15000}).toEqual({landed:true,replaced:true,pending:null,reused:true});
  expect(errors).toEqual([]);
 });
});
