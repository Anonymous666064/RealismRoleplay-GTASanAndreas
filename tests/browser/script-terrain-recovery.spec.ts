import {expect,test,type Page} from '@playwright/test';
import {captureTerrainDeadlines,deadlineActive,expireDeadline,holdTerrainDependencies,installTerrainReplyGate} from './terrainReplyGate';

const destination={x:958.7,y:2117.2,z:1010.031,area:1};

async function start(page:Page,waitForFollowing=true){
 await page.addInitScript(()=>{
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:720}}));
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:45000});
 await expect.poll(()=>page.evaluate(waitForFollowing=>{
  const game=(window as any).__game,s=game.state(),scene=game.sceneForProfiling();
  return !!game.missionForProfiling()&&scene.area===0&&!scene.installingScene&&s.player.grounded&&(!waitForFollowing||s.following?.pending===null);
 },waitForFollowing),{timeout:45000}).toBe(true);
 await page.evaluate(({x,y,z,area})=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  for(const slot of [...runtime.active])if(slot.thread.base>0)runtime.terminateAllWithName(slot.thread.name);
  runtime.game.currentArea=area;
  runtime.world.setPedAreaVisible(1,area);
  runtime.world.setPedCoordinates(1,x,y,z);
 },destination);
}

const state=(page:Page)=>page.evaluate(()=>{
 const game=(window as any).__game,s=game.state(),scene=game.sceneForProfiling();
 return {area:scene.area,wanted:scene.wanted,grounded:s.player.grounded,paused:s.paused,
  position:s.player.position as {x:number;y:number;z:number},clock:game.gameTimeMs(),
  waiting:!!scene.savedTransfer||scene.savedTransferInstalling};
});
const replies=(page:Page)=>page.evaluate(()=>((window as any).terrainReplyGate.replies as {id:number}[]).map(reply=>reply.id).filter(id=>id<0));
const release=(page:Page)=>page.evaluate(()=>(window as any).terrainReplyGate.release());

async function expectArrival(page:Page,clock:number){
 await expect.poll(async()=>{
  const s=await state(page);
  return s.grounded&&!s.paused&&!s.waiting&&s.area===destination.area&&s.wanted===destination.area&&s.clock>clock;
 },{timeout:30000}).toBe(true);
 const {position}=await state(page);
 expect(Math.hypot(position.x-destination.x,position.z+destination.y)).toBeLessThan(.1);
 expect(Math.abs(position.y-destination.z)).toBeLessThan(1);
}

test('a lost script terrain reply retries without advancing the clock or accepting the expired reply',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await installTerrainReplyGate(page,{interiors:[destination.area]});
 await start(page);
 await expect.poll(async()=>(await replies(page)).length,{timeout:30000}).toBe(1);
 const before=await state(page);
 expect(before).toMatchObject({area:0,wanted:destination.area,waiting:true,paused:false});
 const thread=await page.evaluate(()=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  // WAIT 0, TERMINATE_THIS_SCRIPT. Neither instruction needs the clock to advance.
  return runtime.start(0,[],{space:Uint8Array.of(1,0,4,0,0x4e,0)}).id as number;
 });
 const threadIp=()=>page.evaluate(id=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  return runtime.active.find((slot:{id:number})=>slot.id===id)?.thread.ip as number|undefined;
 },thread);

 // Let the original reply exceed the production deadline and hold the replacement too.
 await expect.poll(async()=>(await replies(page)).length,{timeout:55000}).toBe(2);
 const [expired,current]=await replies(page);
 expect(current).toBeLessThan(expired);
 expect(await state(page)).toEqual(before);
 expect(await threadIp()).toBe(0);
 await release(page);
 expect(await state(page)).toEqual(before);
 await release(page);
 await expectArrival(page,before.clock);
 await expect.poll(threadIp).toBeUndefined();
 expect(errors).toEqual([]);
});

test('Resume retries a failed script terrain load and an interrupted installation preserves the hold',async({page})=>{
 test.setTimeout(95000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(area=>{
  const RealWorker=window.Worker,failedIds:number[]=[];
  (window as any).failedScriptTerrain=failedIds;
  window.Worker=class extends RealWorker{
   postMessage(message:any,options?:any){
    if(message.action==='region'&&message.id<0&&message.region?.interior===area&&failedIds.length<3){
     failedIds.push(message.id);
     queueMicrotask(()=>{
      if(failedIds.length===3)this.dispatchEvent(new ErrorEvent('error',{cancelable:true}));
      else this.dispatchEvent(new MessageEvent('message',{data:{type:'error',followId:message.id,message:'Script terrain test failure.'}}));
     });
     return;
    }
    super.postMessage(message,options??[]);
   }
  };
 },destination.area);
 await installTerrainReplyGate(page,{interiors:[destination.area]});
 await start(page);
 const resume=page.getByRole('button',{name:'Resume game',exact:true});
 await expect(resume).toBeVisible({timeout:15000});
 await expect(page.getByText('Resume to retry the destination.',{exact:false})).toBeVisible();
 const before=await state(page);
 expect(before).toMatchObject({area:0,wanted:destination.area,waiting:true,paused:true});
 const failed=await page.evaluate(()=>(window as any).failedScriptTerrain as number[]);
 expect(failed).toHaveLength(3);
 expect(new Set(failed).size).toBe(3);

 await resume.click();
 await expect.poll(async()=>(await replies(page)).length,{timeout:30000}).toBe(1);
 const [retry]=await replies(page);
 expect(retry).toBeLessThan(Math.min(...failed));
 expect(await state(page)).toEqual({...before,paused:false});
 await page.evaluate(()=>{
  const scene=(window as any).__game.terrainForProfiling(),replace=scene.replace;
  scene.replace=()=>{
   scene.replace=replace;
   throw new Error('Interrupted terrain installation fixture.');
  };
 });
 await release(page);
 await expect.poll(async()=>(await replies(page)).length,{timeout:30000}).toBe(1);
 expect((await replies(page))[0]).toBeLessThan(retry);
 expect(await state(page)).toEqual({...before,paused:false});
 await release(page);
 await expectArrival(page,before.clock);
 expect(errors).toEqual([]);
});

test('a stalled mission terrain installation retries without releasing the script hold',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await captureTerrainDeadlines(page);
 await holdTerrainDependencies(page);
 // Keep startup following out of the way so the mission transfer is the one that loads the dependency.
 await installTerrainReplyGate(page,{holdFollowing:true,interiors:[destination.area]});
 await start(page,false);
 await expect.poll(async()=>(await replies(page)).length,{timeout:30000}).toBe(1);
 const [expired]=await replies(page),before=await state(page);
 expect(before).toMatchObject({area:0,wanted:destination.area,waiting:true,paused:false});
 const thread=await page.evaluate(()=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  return runtime.start(0,[],{space:Uint8Array.of(1,0,4,0,0x4e,0)}).id as number;
 });
 const threadIp=()=>page.evaluate(id=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  return runtime.active.find((slot:{id:number})=>slot.id===id)?.thread.ip as number|undefined;
 },thread);
 const releaseTransfer=()=>page.evaluate(()=>{
  const gate=(window as any).terrainReplyGate;
  while(gate.replies[0]?.id>0)gate.release();
  gate.release();
 });
 await releaseTransfer();
 await page.waitForFunction(()=>{
  const host=window as any;
  return host.resumeTerrainHandoff&&host.__game.sceneForProfiling().installingScene;
 });
 expect(await expireDeadline(page,'install')).toBe(true);
 await expect.poll(async()=>(await replies(page)).length,{timeout:15000}).toBe(1);
 expect((await replies(page))[0]).toBeLessThan(expired);
 expect(await state(page)).toEqual(before);
 expect(await threadIp()).toBe(0);
 expect(await page.evaluate(()=>(window as any).__game.sceneForProfiling().installingScene)).toBe(false);

 await page.evaluate(()=>(window as any).resumeTerrainHandoff());
 expect(await state(page)).toEqual(before);
 await releaseTransfer();
 await expectArrival(page,before.clock);
 await expect.poll(threadIp).toBeUndefined();
 expect(await deadlineActive(page,'install')).toBe(false);
 expect(errors).toEqual([]);
});
