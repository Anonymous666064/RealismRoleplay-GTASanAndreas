import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('CASINO6’s original attractor queries follow live arrival, completion, task clearing and created users',async({page},testInfo)=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});await endStoryMission(page);
 const made=await page.evaluate(async()=>{
  const path='/src/assets/scm.ts',{readScmHeader,decodeScmInstructions}=await import(/* @vite-ignore */ path),g=(window as any).__game,m=g.missionForProfiling(),bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer()),block=readScmHeader(bytes).missions[90],sites=decodeScmInstructions(bytes,block.start,block.end).filter((i:any)=>i.opcode===0x642),p=g.sim.player.position;
  const target={x:p.x+7,y:-p.z,z:p.y+1};
  const sequence=m.runtime.game.sequences.open();m.runtime.game.sequences.addTaskToActiveSequence({kind:'standStill',time:2000});m.runtime.game.sequences.close(sequence);const attr=m.runtime.world.addAttractor(target.x,target.y,target.z,0,180,sequence),ped=m.peds.create(4,'MALE01',{x:p.x+3,y:-p.z,z:p.y});
  const contender=m.peds.create(4,'MALE01',{x:p.x+4,y:-p.z-2,z:p.y});
  (window as any).__attractorQuery=(ped:number)=>sites.map((site:any)=>{const code=new Uint8Array(site.end-site.offset+2);code.set(bytes.subarray(site.offset,site.end));code.set([0x4e,0],site.end-site.offset);const slot=m.runtime.start(0,[],{space:code,mission:true});slot.thread.usesMissionCleanup=false;slot.thread.locals.setInt32(39*4,ped,true);slot.thread.locals.setInt32(289*4,0,true);slot.thread.locals.setInt32(53*4,ped,true);slot.thread.locals.setInt32(205*4,attr,true);slot.thread.run(g.gameTimeMs(),100,1);return slot.thread.condition;});return {ped,attr,contender,target};
 });
 await page.waitForFunction(handles=>handles.every(h=>!!(window as any).__game.missionForProfiling().peds.entity(h)),[made.ped,made.contender],{timeout:60000});
 const query=(h=made.ped)=>page.evaluate(h=>(window as any).__attractorQuery(h),h);
 expect(await query()).toEqual([false,false]);
 const approach=await page.evaluate(({ped,attr,contender})=>{
  const world=(window as any).__game.missionForProfiling().runtime.world;
  world.taskUseAttractor(ped,attr);world.taskUseAttractor(contender,attr);
  return {arrived:(window as any).__attractorQuery(ped),contenderStep:world.pedSequenceProgress(contender)};
 },made);
 expect(approach).toEqual({arrived:[false,false],contenderStep:-1});
 await expect.poll(()=>query(),{timeout:30000}).toEqual([true,true]);expect(await query(-1)).toEqual([true,true]);
 await page.screenshot({path:testInfo.outputPath('attractor-single-user.png')});
 await expect.poll(()=>query(),{timeout:30000}).toEqual([false,false]);
 expect(await page.evaluate(({ped,contender,attr,target})=>{
  const world=(window as any).__game.missionForProfiling().runtime.world;
  world.setPedCoordinates(ped,target.x-4,target.y,target.z);
  world.setPedCoordinates(contender,target.x+.4,target.y,target.z);
  world.setCharHeading(contender,0);
  world.taskUseAttractor(contender,attr);
  return world.pedSequenceProgress(contender);
 },made)).toBe(0);
 const aligned=await page.waitForFunction(({contender,target})=>{
  if(!(window as any).__attractorQuery(contender).every(Boolean))return;
  const world=(window as any).__game.missionForProfiling().runtime.world,position=world.pedPosition(contender);
  world.clearPedTasks(contender);
  world.setPedCoordinates(contender,target.x,target.y+3,target.z);
  return Math.hypot(position.x-target.x,position.y-target.y);
 },made,{timeout:15000});
 expect(await aligned.jsonValue()).toBeLessThan(.1);
 await page.evaluate(({ped,attr})=>(window as any).__game.missionForProfiling().runtime.world.taskUseAttractor(ped,attr),made);await expect.poll(()=>query(),{timeout:15000}).toEqual([true,true]);
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.clearPedTasks(h),made.ped);expect(await query()).toEqual([false,false]);
 const created=await page.evaluate(attr=>(window as any).__game.missionForProfiling().runtime.world.createCharAtAttractor(4,'MALE01',attr,0x643),made.attr);
 await expect.poll(()=>query(created),{timeout:20000}).toEqual([true,true]);
 const result=await page.evaluate(({attr,ped})=>{const m=(window as any).__game.missionForProfiling();m.runtime.world.clearAttractor(attr);return {answer:(window as any).__attractorQuery(ped),skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp};},{attr:made.attr,ped:created});expect(result.answer).toEqual([false,false]);expect(result.skipped).toEqual([]);expect(result.gaveUp).toEqual([]);expect(errors).toEqual([]);
});

test('both CASINO6 guard sequences reach the card-reader attractor in the casino interior',async({page},testInfo)=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const state=(window as any).__game.state();return state.player.grounded&&!state.terrainHold&&state.following?.pending===null;
 },undefined,{timeout:60000});
 const transfer=await page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),world=mission.runtime.world;
  const before=game.state().following.requests;
  world.setPlayerControl(0,false);mission.runtime.game.currentArea=1;world.setPedAreaVisible(1,1);
  world.setPedCoordinates(1,953.6,2112.5,1010.031);
  const camera=mission.runtime.game.camera;
  camera.setCamPositionForFixedMode({x:951.5,y:2116.0,z:1012.2},{x:0,y:0,z:0});
  camera.takeControlNoEntity({x:950.95,y:2114.97,z:1011.1},2,1);
  const state=game.state();return {newOutdoorRequests:state.following.requests-before,terrainHold:state.terrainHold};
 });
 expect(transfer).toEqual({newOutdoorRequests:0,terrainHold:false});
 const arrived=await page.waitForFunction(()=>{
  const state=(window as any).__game.state();
  if(state.lighting.area===1&&state.player.grounded&&!state.terrainHold)return {loading:document.querySelector('.prompt')?.textContent==='Loading nearby terrain…'};
 },undefined,{timeout:90000});
 expect(await arrived.jsonValue()).toEqual({loading:false});
 const peds=await page.evaluate(async()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
  const script=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const variants=[{model:290,type:23,add:2203224,start:2203264,end:2203329,query:2203347,queryEnd:2203355},
   {model:126,type:25,add:2205560,start:2205600,end:2205673,query:2205737,queryEnd:2205749}];
  const run=(ranges:number[][],values:Record<number,number>)=>{
   const code=new Uint8Array(ranges.reduce((total,[start,end])=>total+end-start,2));
   let offset=0;for(const [start,end] of ranges){code.set(script.subarray(start,end),offset);offset+=end-start;}
   code.set([0x4e,0],offset);
   const {thread}=runtime.start(0,[],{space:code,mission:true});thread.usesMissionCleanup=false;
   for(const [index,value] of Object.entries(values))thread.locals.setInt32(Number(index)*4,value,true);
   thread.run(game.gameTimeMs(),100,1);return thread;
  };
  const decision=runtime.game.decisionMakers.load(0,false);
  const handles=variants.map((variant,index)=>mission.peds.create(variant.type,variant.model,{x:952.75+index,y:2116.8,z:1010.031}));
  (window as any).__casinoGuard=(index:number)=>{
   const {add,start,end,query,queryEnd}=variants[index],ped=handles[index],locals={34:decision,39:ped,53:ped,289:0};
   // Both branches execute the mission's ADD_ATTRACTOR, ambient-user registration, and explicit sequence.
   const thread=run([[2190474,2190500],[add,start],[start,end]],locals);
   const attractor=thread.locals.getInt32(205*4,true);
   const arrived=(handle:number)=>run([[query,queryEnd]],{...locals,205:handle}).condition;
   let replacement:number|undefined;
   return {
    arrived:()=>arrived(replacement??attractor),
    progress:()=>runtime.world.pedSequenceProgress(ped),
    order:()=>mission.peds.entity(ped).order?.kind,
    remaining:()=>mission.peds.entity(ped).order?.remaining,
    distanceToOriginal:()=>{const p=runtime.world.pedPosition(ped);return Math.hypot(p.x-950.9462,p.y-2114.9719);},
    replacePoint:(changeAction=false)=>{
     runtime.world.clearAttractor(attractor);
     const sequences=runtime.game.sequences;
     let action=thread.locals.getInt32(206*4,true);
     if(changeAction){action=sequences.open();sequences.addTaskToActiveSequence({kind:'standStill',time:3000});sequences.close(action);}
     const next=runtime.world.addAttractor(953.8,2112.5,1011.5,0,0,action);
     replacement=next;
     return {old:arrived(attractor),current:arrived(next),sameSlot:(next&0xffff)===(attractor&0xffff),newHandle:next!==attractor,clearedAt:game.gameTimeMs()};
    },
    clear:()=>{runtime.world.clearPedTasks(ped);runtime.world.clearAttractor(replacement??attractor);mission.peds.delete(ped);},
   };
  };
  const world=runtime.world;
  const sequence=run([[2190474,2190500]],{}).locals.getInt32(206*4,true);
  const ambient=world.addAttractor(953.8,2112.5,1011.5,0,0,sequence);
  (window as any).__casinoCleanup={
   start:()=>{
    const add=script.subarray(2203224,2203257),code=new Uint8Array(add.length+9);
    code.set(add);code.set([1,0,1,0x60,0xea,0,0,0x4e,0],add.length); // WAIT 60000, then terminate.
    const {thread}=runtime.start(0,[],{space:code,mission:true});thread.name='casinoat';
    thread.locals.setInt32(205*4,-1,true);thread.locals.setInt32(206*4,sequence,true);
    return thread;
   },
   exists:(handle:number)=>world.pedIsAtScriptedAttractor(999999,handle),
   stop:()=>runtime.terminateAllWithName('casinoat'),ambient,
  };
  (window as any).__casinoScanFixture=()=>{
   world.clearAttractor(ambient);
   const target={x:956,y:2110.5,z:1011.031};
   const responders=runtime.game.decisionMakers.load(0,false);
   world.clearPedDecisionMakerEventResponse(responders,48);
   world.addPedDecisionMakerEventResponse(responders,48,233,{respect:0,hate:0,like:0,dislike:100},false,true);
   const choices=[{type:25,x:956,y:2113},{type:24,x:956.8,y:2111.7},{type:25,x:955.8,y:2109.2}];
   const peds=choices.map(({type,x,y})=>mission.peds.create(type,126,{x,y,z:1010.031}));
   const scanTimes:number[]=[];
   return {
    start:()=>{
     const action=runtime.game.sequences.open();
     runtime.game.sequences.addTaskToActiveSequence({kind:'standStill',time:3500});runtime.game.sequences.close(action);
     for(const ped of peds)world.setPedDecisionMaker(ped,responders);
     const pedestrians=game.pedestrians(),user=mission.peds.entity(peds[0]),scan=pedestrians.onScriptAttractorScan;
     user.mission=false;user.loiter=true;user.order=undefined;
     // Ambient peds can retain a past event for script queries after they have finished answering it.
     pedestrians.noteEvent(user,62);
     pedestrians.onScriptAttractorScan=(ped:unknown)=>{
      if(ped===user)scanTimes.push(game.gameTimeMs());
      scan(ped);
     };
     const handle=world.addAttractor(target.x,target.y,target.z,180,15,action);
     run([[2205593,2205600]],{205:handle});
     return handle;
    },
    read:(handle:number)=>peds.map(ped=>world.pedIsAtScriptedAttractor(ped,handle)),peds,
    scanTimes:()=>({time:game.gameTimeMs(),scans:[...scanTimes]}),
    frameUser:()=>{
     const camera=runtime.game.camera;
     camera.setCamPositionForFixedMode({x:958,y:2109,z:1012.5},{x:0,y:0,z:0});
     camera.takeControlNoEntity(target,2,1);
    },
   };
  };
  return handles;
 });
 for(let index=0;index<peds.length;index++){
  await page.waitForFunction(ped=>!!(window as any).__game.missionForProfiling().peds.entity(ped),peds[index],{timeout:60000});
  const before=await page.evaluate(i=>{
   const guard=(window as any).__casinoGuard(i);(window as any).__activeCasinoGuard=guard;return guard.arrived();
  },index);
  expect(before).toBe(false);
  if(index===1){
   const replaced=await page.waitForFunction(()=>{
    const guard=(window as any).__activeCasinoGuard;
    return guard.progress()===2&&!guard.arrived()&&guard.order()==='goToPoint'?guard.replacePoint(true):undefined;
   });
   expect(await replaced.jsonValue()).toMatchObject({old:false,current:false,sameSlot:true,newHandle:true});
  }
  const read=()=>page.evaluate(()=>{
   const guard=(window as any).__activeCasinoGuard;return {arrived:guard.arrived(),progress:guard.progress()};
  });
  await expect.poll(read,{timeout:30000,intervals:[50,100,150]}).toEqual({arrived:true,progress:2});
  if(index===0){
   const reused=await page.evaluate(()=>(window as any).__activeCasinoGuard.replacePoint());
   expect(reused).toMatchObject({old:false,current:true,sameSlot:true,newHandle:true});
   const nextFrame=await page.waitForFunction(clearedAt=>{
    if((window as any).__game.gameTimeMs()<=clearedAt)return;
    return {progress:(window as any).__activeCasinoGuard.progress()};
   },reused.clearedAt);
   expect(await nextFrame.jsonValue()).toEqual({progress:2});
   await page.screenshot({path:testInfo.outputPath('casino-card-reader.png')});
  }else{
   const action=await page.evaluate(()=>{const guard=(window as any).__activeCasinoGuard;return {order:guard.order(),remaining:guard.remaining(),distance:guard.distanceToOriginal()};});
   expect(action.order).toBe('standStill');
   expect(action.remaining).toBeGreaterThan(2);
   expect(action.distance).toBeLessThan(.65);
  }
  await expect.poll(read,{timeout:10000}).toEqual({arrived:false,progress:-1});
  await page.evaluate(()=>{(window as any).__activeCasinoGuard.clear();});
 }
 const startAttempt=async()=>{
  await page.evaluate(()=>{const c=(window as any).__casinoCleanup;c.thread=c.start();});
  const ready=await page.waitForFunction(()=>{
   const c=(window as any).__casinoCleanup,handle=c.thread.locals.getInt32(205*4,true);
   return handle>0&&c.exists(handle)?handle:false;
  });
  return await ready.jsonValue() as number;
 };
 const first=await startAttempt();
 const afterClose=await page.evaluate(handle=>{
  const c=(window as any).__casinoCleanup;c.stop();return {mission:c.exists(handle),ambient:c.exists(c.ambient)};
 },first);
 expect(afterClose).toEqual({mission:false,ambient:true});
 const retried=await startAttempt();
 expect(retried&0xffff).toBe(first&0xffff);expect(retried).not.toBe(first);
 expect(await page.evaluate(handle=>(window as any).__casinoCleanup.exists(handle),first)).toBe(false);
 await page.evaluate(()=>(window as any).__casinoCleanup.stop());
 const scannerPeds=await page.evaluate(()=>{
  const scope=window as any;scope.__activeCasinoScan=scope.__casinoScanFixture();return scope.__activeCasinoScan.peds as number[];
 });
 await page.waitForFunction(handles=>handles.every(ped=>!!(window as any).__game.missionForProfiling().peds.entity(ped)),scannerPeds,{timeout:20000});
 const scannedEffect=await page.evaluate(()=>(window as any).__activeCasinoScan.start() as number);
 const scannedUsers=()=>page.evaluate(handle=>(window as any).__activeCasinoScan.read(handle),scannedEffect);
 await expect.poll(scannedUsers,{timeout:16000}).toEqual([true,false,false]);
 await page.evaluate(async()=>{
  (window as any).__activeCasinoScan.frameUser();
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 });
 await page.screenshot({path:testInfo.outputPath('casino-scanned-attractor-user.png')});
 await expect.poll(scannedUsers,{timeout:10000,intervals:[50,75,100]}).toEqual([false,false,false]);
 const finished=await page.evaluate(()=>(window as any).__activeCasinoScan.scanTimes() as {time:number;scans:number[]});
 await expect.poll(()=>page.evaluate(index=>(window as any).__activeCasinoScan.scanTimes().scans[index]??0,finished.scans.length),
  {timeout:8500,intervals:[75,100,150]}).toBeGreaterThanOrEqual(finished.time+2700);
 expect(await scannedUsers()).toEqual([false,false,false]);
 const snapshot=await page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot());
 expect(snapshot.gaveUp).toEqual([]);expect(snapshot.skipped).toEqual([]);expect(errors).toEqual([]);
});
