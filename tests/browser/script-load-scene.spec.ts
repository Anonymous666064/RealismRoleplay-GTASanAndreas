import {expect,test,type Page} from '@playwright/test';
import {scmOpcode} from '../../src/engine/scmOpcodes';
import {installTerrainReplyGate} from './terrainReplyGate';

const scenePoint=[321,2502,17] as const;
const wait=[1,0,1,0x60,0xea,0,0]; // WAIT 60000
const street=[2495,-1665,13.5] as const,room=[958.7,2117.2,1010.031] as const;

async function start(page:Page,directional:boolean,point:readonly [number,number,number]=scenePoint,heading=0){
 await installTerrainReplyGate(page);
 await boot(page);
 return queueSceneLoad(page,directional,point,heading);
}

async function boot(page:Page){
 await page.addInitScript(()=>{
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:720}}));
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:45000});
 await expect.poll(()=>page.evaluate(()=>{
  const game=(window as any).__game,s=game.state();
  return !!game.missionForProfiling()&&s.player.grounded&&s.following?.pending===null;
 }),{timeout:45000}).toBe(true);
}

async function queueSceneLoad(page:Page,directional:boolean,point:readonly [number,number,number],heading:number,area?:number){
 const op=scmOpcode(directional?'LOAD_SCENE_IN_DIRECTION':'LOAD_SCENE');
 const args=directional?[...point,heading]:point;
 const code=Buffer.alloc(2+5*args.length+wait.length);
 code.writeUInt16LE(op);args.forEach((value,i)=>{code[2+5*i]=6;code.writeFloatLE(value,3+5*i);});
 code.set(wait,code.length-wait.length);
 return page.evaluate(({code,wait,area})=>{
  const game=(window as any).__game,runtime=game.missionForProfiling().runtime;
  for(const slot of [...runtime.active])if(slot.thread.base>0)runtime.terminateAllWithName(slot.thread.name);
  (window as any).terrainReplyGate.hold=area===undefined;
  if(area!==undefined)runtime.game.currentArea=area;
  const observer=runtime.start(0,[],{space:new Uint8Array(wait)}).id;
  const loader=runtime.start(0,[],{space:new Uint8Array(code)}).id;
  return {loader:loader as number,observer:observer as number};
 },{code:[...code],wait,area});
}

const state=(page:Page,ids:{loader:number;observer:number})=>page.evaluate(({loader,observer})=>{
 const game=(window as any).__game,runtime=game.missionForProfiling().runtime,s=game.state();
 const thread=(id:number)=>runtime.active.find((slot:{id:number})=>slot.id===id)?.thread;
 return {clock:game.gameTimeMs(),loaderIp:thread(loader)?.ip as number,observerIp:thread(observer)?.ip as number,
  x:s.player.position.x as number,y:s.player.position.y as number,z:s.player.position.z as number,held:s.terrainHold as boolean,paused:s.paused as boolean,
  grounded:s.player.grounded as boolean,area:game.sceneForProfiling().area as number,
  requests:s.following?.requests as number|undefined,
  replies:(window as any).terrainReplyGate.replies.map((reply:{id:number})=>reply.id) as number[]};
},ids);
const groundAt=(page:Page,{x,y,z}:{x:number;y:number;z:number})=>page.evaluate(({x,y,z})=>
 ((window as any).__game.groundAt(x,z,y+1) as number|null)??-Infinity,{x,y,z});

for(const directional of [false,true]){
 test(`${directional?'LOAD_SCENE_IN_DIRECTION':'LOAD_SCENE'} waits for off-screen terrain before the camera and script advance`,async({page})=>{
  test.setTimeout(105000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const ids=await start(page,directional);
  const get=()=>state(page,ids);
  await expect.poll(async()=>(await get()).replies.length,{timeout:30000}).toBe(1);
  let before=await get();
  expect(before).toMatchObject({area:0,loaderIp:0,observerIp:0,held:true,paused:false,grounded:true});
  const clock=before.clock;
  const floor=await groundAt(page,before);

  if(directional){
   const requests:number[]=[];
   for(let attempt=0;attempt<3;attempt++){
    requests.push(before.replies[0]);
    await page.evaluate(()=>(window as any).terrainReplyGate.release('Off-screen scene download failed.'));
    if(attempt<2){
     await expect.poll(async()=>(await get()).replies.length,{timeout:12000}).toBe(1);
     before=await get();
     expect(before).toMatchObject({clock,loaderIp:0,observerIp:0,held:true,paused:false});
    }
   }
   const resume=page.getByRole('button',{name:'Resume game',exact:true});
   await expect(resume).toBeVisible();
   expect(await get()).toMatchObject({clock,loaderIp:0,observerIp:0,paused:true});
   await resume.click();
   await expect.poll(async()=>(await get()).replies.length,{timeout:30000}).toBe(1);
   before=await get();
   expect(before.replies[0]).toBeGreaterThan(Math.max(...requests));
   expect(before).toMatchObject({clock,loaderIp:0,observerIp:0,held:true,paused:false});
  }

  await page.evaluate(()=>{const gate=(window as any).terrainReplyGate;gate.hold=false;gate.release();});
  await expect.poll(async()=>{
   const s=await get();return s.area===0&&s.loaderIp>0&&s.observerIp>0&&s.grounded&&!s.held&&s.clock>clock;
  },{timeout:30000}).toBe(true);
  const after=await get();
  expect(Math.hypot(after.x-before.x,after.z-before.z)).toBeLessThan(.25);
  expect(await groundAt(page,before)).toBeCloseTo(floor,3);
  expect(errors).toEqual([]);
 });
}

test('opposite scene headings load different exterior placements and reuse an equivalent heading',async({page})=>{
 test.setTimeout(105000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const point=[-1704,637,23.896] as const;
 const release=()=>page.evaluate(()=>{const gate=(window as any).terrainReplyGate;gate.hold=false;gate.release();});
 const placements=()=>page.evaluate(([x,y])=>{
  const game=(window as any).__game;
  const parts=game.terrainForProfiling().parts as {name:string;placements:{position:number[]}[]}[];
  return parts.flatMap(part=>part.placements.filter(({position:[px,py]})=>{
   const distance=Math.hypot(px-x,py-y);return distance>150&&distance<300;
  }).map(({position})=>({key:[part.name,...position].join(':'),y:position[1]})));
 },point);
 const loaded=async(ids:{loader:number;observer:number})=>{
  await expect.poll(async()=>(await state(page,ids)).replies.length,{timeout:30000}).toBe(1);
  expect(await state(page,ids)).toMatchObject({held:true,loaderIp:0,grounded:true,area:0});
  await release();
  await expect.poll(async()=>{const s=await state(page,ids);return s.grounded&&!s.held&&s.loaderIp>0;},{timeout:30000}).toBe(true);
  return placements();
 };

 const northIds=await start(page,true,point,0),north=await loaded(northIds);
 const northState=await state(page,northIds);
 const floor=await groundAt(page,northState);
 const southIds=await queueSceneLoad(page,true,point,180),south=await loaded(southIds);
 const southState=await state(page,southIds);
 const northKeys=new Set(north.map(p=>p.key)),southKeys=new Set(south.map(p=>p.key));
 expect(north.some(p=>p.y>point[1]&&!southKeys.has(p.key))).toBe(true);
 expect(south.some(p=>p.y<point[1]&&!northKeys.has(p.key))).toBe(true);
 expect(Math.hypot(northState.x-southState.x,northState.z-southState.z)).toBeLessThan(.25);
 expect(await groundAt(page,northState)).toBeCloseTo(floor,3);

 const sameIds=await queueSceneLoad(page,true,point,540);
 await expect.poll(async()=>(await state(page,sameIds)).loaderIp).toBeGreaterThan(0);
 expect(await state(page,sameIds)).toMatchObject({held:false,requests:southState.requests,replies:[]});
 expect(errors).toEqual([]);
});

test('scripts prepare an interior and a return to the street while standing in the current area',async({page})=>{
 test.setTimeout(145000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await installTerrainReplyGate(page,{interiors:[0,1]});
 await boot(page);
 const requests=()=>page.evaluate(()=>(window as any).terrainReplyGate.transfers as {id:number;area:number;x:number;y:number;heading?:number}[]);
 const release=(error?:string)=>page.evaluate(error=>(window as any).terrainReplyGate.release(error),error);
 const arrive=(point:readonly [number,number,number],area:number)=>page.evaluate(({point,area})=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  runtime.world.setPedAreaVisible(1,area);
  runtime.world.setPedCoordinates(1,...point);
 },{point,area});

 for(const area of [1,0]){
  const point=area?room:street;
  const ids=await queueSceneLoad(page,area===1,point,135,area);
  const get=()=>state(page,ids);
  await expect.poll(async()=>(await get()).replies.length,{timeout:30000}).toBe(1);
  const before=await get(),floor=await groundAt(page,before);
  expect(before).toMatchObject({area:1-area,held:true,paused:false,grounded:true,loaderIp:0,observerIp:0});
  expect(await groundAt(page,{x:point[0],y:point[2],z:-point[1]})).toBeLessThan(point[2]-2);
  const first=await requests();
  expect(first.at(-1)).toMatchObject({area,heading:area===1?135:undefined});
  if(area===1){
   let previous=before.replies[0];
   for(let attempt=0;attempt<3;attempt++){
    await release('Prepared interior download failed.');
    if(attempt===2){
     const resume=page.getByRole('button',{name:'Resume game',exact:true});
     await expect(resume).toBeVisible();
     expect(await get()).toMatchObject({clock:before.clock,area:0,paused:true,loaderIp:0,observerIp:0});
     await resume.click();
    }
    await expect.poll(async()=>(await get()).replies.length,{timeout:12000}).toBe(1);
    const retry=await get();
    expect(retry.replies[0]).toBeLessThan(previous);
    expect(retry).toMatchObject({clock:before.clock,area:0,held:true,paused:false,loaderIp:0,observerIp:0});
    previous=retry.replies[0];
   }
  }
  const downloaded=(await requests()).length;
  await release();
  await expect.poll(async()=>{
   const s=await get();return s.area===before.area&&!s.held&&s.grounded&&s.loaderIp>0&&s.observerIp>0&&s.clock>before.clock;
  },{timeout:30000}).toBe(true);
  const after=await get();
  expect(Math.hypot(after.x-before.x,after.z-before.z)).toBeLessThan(.25);
  expect(await groundAt(page,before)).toBeCloseTo(floor,3);
  expect(await groundAt(page,{x:point[0],y:point[2],z:-point[1]})).toBeLessThan(point[2]-2);

  await arrive(point,area);
  await expect.poll(get,{timeout:30000,message:`Arrived in area ${area}`}).toMatchObject({area,held:false,grounded:true});
  const arrived=await get();
  expect(Math.hypot(arrived.x-point[0],arrived.z+point[1])).toBeLessThan(.25);
  expect(arrived.y).toBeCloseTo(await groundAt(page,arrived),0);
  expect(Math.abs(arrived.y-point[2])).toBeLessThan(2);
  expect(await requests()).toHaveLength(downloaded);

  if(area===1){
   // Revisit the same opcode, as a loop in the thread would, with a different visible area.
   await page.evaluate(id=>{
    const runtime=(window as any).__game.missionForProfiling().runtime;
    const loader=runtime.active.find((slot:{id:number})=>slot.id===id).thread;
    runtime.game.currentArea=0;
    loader.ip=0;
    loader.wakeTime=0;
   },ids.loader);
   await expect.poll(async()=>(await get()).replies.length,{timeout:12000}).toBe(1);
   expect((await requests()).at(-1)).toMatchObject({x:Math.fround(room[0]),y:Math.fround(room[1]),area:0,heading:135});
   expect(await get()).toMatchObject({area:1,held:true,loaderIp:0});
   await release();
   await expect.poll(async()=>(await get()).loaderIp).toBeGreaterThan(0);
  }
 }
 expect(errors).toEqual([]);
});

test('a blocking load waits for the recording and animation together and respects a manual pause',async({page})=>{
 test.setTimeout(90000);
 await boot(page);
 const op=scmOpcode('LOAD_ALL_MODELS_NOW');
 const ids=await page.evaluate(({op,wait})=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const store=g.carRecordings(),open=store.fetchArchive.bind(store);
  store.fetchArchive=async()=>{
   await new Promise<void>(resolve=>g.finishArchive=resolve);
   return open();
  };
  r.game.vehicleRecordings.requestRecordingFile(201);
  r.game.animBlocks.requestModelAnimation(481,'bmx',()=>new Promise(resolve=>{
   g.finishAnimation=()=>resolve(true);
  }));
  const observer=r.start(0,[],{space:new Uint8Array(wait)}).id;
  const loader=r.start(0,[],{space:Uint8Array.of(op&255,op>>8,...wait)}).id;
  return {loader:loader as number,observer:observer as number};
 },{op,wait});
 const read=()=>page.evaluate(({loader,observer})=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const ip=(id:number)=>r.active.find((s:any)=>s.id===id)?.thread.ip;
  return {tick:g.state().tick,held:g.sceneForProfiling().loadingModels,paused:g.state().paused,
   animation:r.game.animBlocks.modelAnimationReady(481),path:r.game.vehicleRecordings.hasRecordingFileBeenLoaded(201),
   loader:ip(loader),observer:ip(observer)};
 },ids);
 await expect.poll(read).toMatchObject({held:true,loader:0,observer:0,path:false,animation:false});
 const {tick}=await read();
 await page.evaluate(()=>(window as any).__game.finishArchive());
 await expect.poll(read,{timeout:15000}).toMatchObject({tick,held:true,loader:0,observer:0,path:true,animation:false});
 await page.keyboard.press('Escape');
 const resume=page.getByRole('button',{name:'Resume game',exact:true});
 await expect(resume).toBeVisible();
 await page.evaluate(()=>(window as any).__game.finishAnimation());
 await expect.poll(read).toMatchObject({tick,held:false,paused:true,loader:0,observer:0,path:true,animation:true});
 await resume.click();
 await expect.poll(read).toMatchObject({held:false,paused:false,loader:wait.length+2,observer:wait.length});
 expect((await read()).tick).toBeGreaterThan(tick);
});
