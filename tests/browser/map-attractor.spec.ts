import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';
test('an original PCHAIR handoff walks a ped to a published shop effect and starts PCUSTOM',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});await page.waitForFunction(()=>(window as any).__game?.state()?.entryExits?.count===376,undefined,{timeout:90000});await endStoryMission(page);await page.waitForFunction(()=>(window as any).__game.state().player.grounded===true);
 const door=await page.evaluate(()=>{const e=(window as any).__game.entryExits().pool.find((e:any)=>e.name==='FDCHICK'&&e.area===0);return{x:(e.rect[0]+e.rect[2])/2,y:(e.rect[1]+e.rect[3])/2,z:e.entranceZ};});await page.evaluate(p=>(window as any).__game.placePlayer(p.x,p.z-1,-p.y),door);await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.lighting.area!==0&&!s.entryExits.loading&&s.player.grounded;},undefined,{timeout:120000});
 await page.evaluate(()=>(window as any).__game.pedestrians().removeAllRandomPeds());
 const effects=await page.evaluate(()=>{const g=(window as any).__game,p=g.sim.player.position;return g.terrainForProfiling().mapAttractorsNear(p.x,-p.z,p.y,100).filter((e:any)=>e.type===5);});console.log('SHOP_EFFECTS',JSON.stringify(effects.map((e:any)=>({key:e.key,name:e.scriptName,position:e.position,queue:e.queueDir}))));expect(effects.some((e:any)=>e.scriptName==='PCUSTOM')).toBe(true);
 const handle=await page.evaluate(effects=>{const g=(window as any).__game,m=g.missionForProfiling(),e=effects.find((e:any)=>e.scriptName==='PCUSTOM'),[x,y,z]=e.position;return m.peds.create(4,'MALE01',{x:x+e.queueDir[0]*2,y:y+e.queueDir[1]*2,z:z+.5});},effects);await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),handle,{timeout:60000});
 const before=await page.evaluate(h=>{const m=(window as any).__game.missionForProfiling();return m.peds.positionOf(h);},handle);
 const condition=await page.evaluate(async handle=>{
  const [scm,img]=await Promise.all(['/src/assets/scm.ts','/src/assets/img.ts'].map(p=>import(/* @vite-ignore */ p))),g=(window as any).__game,m=g.missionForProfiling(),blob=new Blob([await(await fetch('/play/world/files/scripts/script.img')).arrayBuffer()]),entry=(await img.readImgIndex(blob)).find((e:any)=>e.name==='pchair.scm'),bytes=await img.readImgEntry(blob,entry),main=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer()),size=scm.readScmHeader(main).streamed.find((s:any)=>s.name==='PCHAIR').size,site=scm.decodeScmInstructions(bytes,0,size).find((i:any)=>i.opcode===0x8a0),code=new Uint8Array(site.end-site.offset+2);code.set(bytes.subarray(site.offset,site.end));code.set([78,0],code.length-2);const slot=m.runtime.start(0,[],{space:code,mission:true});slot.thread.usesMissionCleanup=false;slot.thread.locals.setInt32(0,handle,true);slot.thread.run(g.gameTimeMs(),100,1);return slot.thread.condition;
 },handle);expect(condition).toBe(true);
 const state=()=>page.evaluate(h=>{const g=(window as any).__game,m=g.missionForProfiling(),p=m.peds.entity(h);return{use:m.mapAttractorsSnapshot().find((u:any)=>u.ped===h),position:m.peds.positionOf(h),order:p.order?.kind,reaction:p.view.reactionName,skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp,threads:m.runtime.active.map((s:any)=>s.thread.name)};},handle);
 await expect.poll(async()=>{const s=await state();return s.use?.arrived&&s.use?.brain==='PCUSTOM';},{timeout:30000}).toBe(true).catch(async error=>{console.log('HANDOFF_FAILURE',JSON.stringify({before,current:await state()}));throw error;});const arrived=await state();expect(Math.hypot(arrived.position.x-before.x,arrived.position.y-before.y)).toBeGreaterThan(.5);await expect.poll(async()=>(await state()).reaction?.toLowerCase(),{timeout:15000}).toBe('idle_chat');await page.screenshot({path:'artifacts/map-attractor-shop-handoff.png'});
 const pixels=await page.evaluate(h=>{const g=(window as any).__game,p=g.missionForProfiling().peds.entity(h),r=g.render(),camera=r.camera,oldPosition=camera.position.clone(),oldRotation=camera.quaternion.clone(),root=p.view.root,visible=root.visible,at=p.actor.player.position,gl=r.renderer.getContext(),width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;try{camera.position.set(at.x+2,at.y+2.2,at.z+2.5);camera.lookAt(at.x,at.y+1,at.z);camera.updateMatrixWorld(true);const read=()=>{r.renderer.render(r.scene,camera);const data=new Uint8Array(width*height*4);gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;},withPed=read(),png=r.renderer.domElement.toDataURL('image/png');root.visible=false;const without=read();let changed=0;for(let i=0;i<withPed.length;i+=4)if(withPed[i]!==without[i]||withPed[i+1]!==without[i+1]||withPed[i+2]!==without[i+2])changed++;return{changed,visible,png};}finally{root.visible=visible;camera.position.copy(oldPosition);camera.quaternion.copy(oldRotation);camera.updateMatrixWorld(true);r.renderer.render(r.scene,camera);}},handle);expect(pixels.visible).toBe(true);expect(pixels.changed).toBeGreaterThan(100);writeFileSync('artifacts/map-attractor-shop-customer.png',Buffer.from(pixels.png.split(',')[1],'base64'));
 const ending=await page.evaluate(h=>{const g=(window as any).__game,m=g.missionForProfiling(),u=m.mapAttractorsSnapshot().find((u:any)=>u.ped===h),p=m.peds.positionOf(h),user=m.runtime.world.closestMapAttractorUser(p.x,p.y,p.z,100,0,'PCUSTOM'),registered=m.runtime.world.pedUsesMapAttractor(h);m.runtime.world.clearPedTasks(h);return{user,registered,cleared:!m.runtime.world.pedUsesMapAttractor(h),use:u};},handle);expect(ending.user).toBe(handle);expect(ending.registered).toBe(true);expect(ending.cleared).toBe(true);expect(arrived.skipped).toEqual([]);expect(arrived.gaveUp).toEqual([]);expect(errors).toEqual([]);console.log('HANDOFF',JSON.stringify({before,arrived,ending}));
 const noticed=await page.evaluate(async({effects,handle})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians();
  crowd.removeScripted(m.peds.entity(handle));
  const effect=effects.find((e:any)=>e.scriptName==='PCUSTOM'&&m.world.mapAttractorExists?.(e.key));
  if(!effect)throw new Error('Could not resolve the loaded customer effect');
  const [x,y,z]=effect.position,ped=await crowd.spawnScripted('bmycr',{x:x+1,y:z,z:-y},0);
  if(!ped)throw new Error('Could not stage the ambient customer');
   const blocker=await crowd.spawnScripted('bmycr',{x:x+.45,y:z,z:-y},0);
   if(!blocker)throw new Error('Could not stage the standing customer');
   // Direct spawns bypass the script pool that assigns the active interior.
   // Both bodies must participate in the shop's collision sweep.
   ped.areaCode=blocker.areaCode=g.state().lighting.area;
   ped.collisionWait=blocker.collisionWait=undefined;
  const saved={attractorsNear:crowd.attractorsNear,decide:crowd.decide};
   const notice=()=>{ped.order=undefined;crowd.noticeAttractor(ped);return m.peds.handleOf(ped);};
  try{
   crowd.attractorsNear=()=>[{...effect,probability:100,lookProbability:0}];
   crowd.decide=()=>undefined;
    const ref=notice();
    const initiallyReserved=m.mapAttractorOccupied(effect.key);
    for(let step=0;step<120&&m.mapAttractorOccupied(effect.key);step++){
     await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    }
    if(m.mapAttractorOccupied(effect.key))throw new Error('Standing customer did not block the approach');
    crowd.removeScripted(blocker);
    notice();
    return {ref,initiallyReserved,order:ped.order?.kind,radius:ped.order?.radius,use:m.mapAttractorsSnapshot().find((u:any)=>u.ped===ref),record:m.taskRecords.has(ref)};
  }finally{Object.assign(crowd,saved);}
 },{effects,handle});
 expect(noticed).toMatchObject({initiallyReserved:true,order:'goToPoint',radius:.5,use:{name:'PCUSTOM',arrived:false},record:false});
 await expect.poll(()=>page.evaluate(ref=>(window as any).__game.missionForProfiling().mapAttractorsSnapshot().find((u:any)=>u.ped===ref)?.brain,noticed.ref),{timeout:30000}).toBe('PCUSTOM');
 const instant=await page.evaluate(async({effects,ref})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians();
  const previous=m.peds.entity(ref);
  m.runtime.world.clearPedTasks(ref);
  if(previous)crowd.removeScripted(previous);
  const effect=effects.find((e:any)=>e.scriptName==='PCUSTOM'&&m.world.mapAttractorExists?.(e.key));
  if(!effect)throw new Error('Could not resolve the loaded customer effect');
  const [x,y,z]=effect.position,area=g.state().lighting.area;
  const near=crowd.spawnAttractorsNear;
  try{
   crowd.spawnAttractorsNear=()=>[effect];
   const created=await crowd.spawnAttractorBatch({x,y:z+5,z:-y},1,{area,policeStation:false,canPublish:()=>true});
   m.processMapAttractors();
   const handle=m.mapAttractorsSnapshot().find((u:any)=>u.key===effect.key)?.ped;
   const use=m.mapAttractorUses.get(handle),ped=m.peds.entity(handle);
   return {created,handle,arrived:use?.arrived,instantArgument:use?.brain?.locals.getInt32(4,true),order:ped?.order?.kind,queued:crowd.attractorQueues.has(effect.key)};
  }finally{crowd.spawnAttractorsNear=near;}
 },{effects,ref:noticed.ref});
 expect(instant).toEqual({created:1,handle:expect.any(Number),arrived:true,instantArgument:1,order:undefined,queued:false});
 await expect.poll(()=>page.evaluate(h=>(window as any).__game.missionForProfiling().mapAttractorsSnapshot().find((u:any)=>u.ped===h)?.brain,instant.handle),{timeout:30000}).toBe('PCUSTOM');
 const released=await page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),use=m.mapAttractorUses.get(h),ped=m.peds.entity(h);
  if(!use?.brain)throw new Error('Missing instant customer brain');
  use.brain.terminated=true;
  m.processMapAttractors();
  const ready=!m.runtime.world.pedUsesMapAttractor(h)&&m.mapAttractorReady(use.effect);
  if(ped)g.pedestrians().removeScripted(ped);
  return ready;
 },instant.handle);
 expect(released).toBe(true);
 const unavailable=await page.evaluate(async effects=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians();
  const effect=effects.find((e:any)=>e.scriptName==='PCUSTOM'&&m.world.mapAttractorExists?.(e.key));
  if(!effect)throw new Error('Could not resolve the loaded customer effect');
  const scripts=m.runtime.game.streamedScripts,index=m.mapAttractorBrainIndex(effect);
  const slot=scripts.at(index),memory=slot.memory;
  if(!memory)throw new Error('Customer script was not loaded before the fixture');
  const [x,y,z]=effect.position,area=g.state().lighting.area;
  const near=crowd.spawnAttractorsNear,notice=crowd.onMapAttractorNotice;
  const attempts:{ped:any;accepted:boolean}[]=[];
  try{
   crowd.spawnAttractorsNear=()=>[effect];
   crowd.onMapAttractorNotice=(spawn:any,a:any,instant:boolean)=>{
    const accepted=notice(spawn,a,instant);
    if(instant)attempts.push({ped:spawn,accepted});
    return accepted;
   };
   slot.memory=undefined;
   const created=await crowd.spawnAttractorBatch({x,y:z,z:-y},1,{area,policeStation:false,canPublish:()=>true});
   return {created,attempted:attempts.length,accepted:attempts.some(a=>a.accepted),hasTask:attempts.some(a=>!!a.ped.order),
    queued:crowd.attractorQueues.has(effect.key),occupied:m.mapAttractorOccupied(effect.key),present:attempts.every(a=>crowd.people.includes(a.ped))};
  }finally{slot.memory=memory;crowd.spawnAttractorsNear=near;crowd.onMapAttractorNotice=notice;}
 },effects);
 expect(unavailable.created).toBeGreaterThan(0);
 expect(unavailable).toEqual({created:unavailable.created,attempted:unavailable.created,accepted:false,hasTask:false,queued:false,occupied:false,present:true});
});
