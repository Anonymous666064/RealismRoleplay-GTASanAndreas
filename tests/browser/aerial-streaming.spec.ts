import {test,expect} from '@playwright/test';
test('aerial and split-camera windows retain nearby scenery and collision within the model budget',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const collisionPath='/src/assets/sceneCollision.ts';const {planSceneCollision}=await import(collisionPath);
  const [{installNativeScene},{THREE,RAPIER}]=await Promise.all(['/src/simulation/nativeScene.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));await RAPIER.init();
  const worker=new Worker('/src/assets/staticWorld.worker.ts',{type:'module'});
  const receive=(type:string,id?:number)=>new Promise<any>((resolve,reject)=>{worker.onmessage=({data})=>{
   if(data.type==='error')reject(new Error(data.message));else if(data.type===type&&(id===undefined||data.followId===id))resolve(data);
  };worker.onerror=e=>reject(new Error(e.message));});
  const request=async(message:any)=>{const pending=receive(message.action==='initialize'?'ready':'terrain',message.id);worker.postMessage(message);try{return await pending;}catch(error){throw new Error(JSON.stringify(message)+' '+String(error));}};
  try{
   await request({action:'initialize',base:new URL('/play/world/',location.href).href});const results=[];
   const keys=(data:any)=>data.parts.flatMap((p:any)=>p.sourceRefs.map((r:any)=>`${r.sourceName.toLowerCase()}:${r.index}`));
   const collisions=(data:any)=>planSceneCollision(data.parts).indices.flatMap((indices:number[],i:number)=>indices.map(j=>{const r=data.parts[i].sourceRefs[j];return `${r.sourceName.toLowerCase()}:${r.index}`;})).sort();
   const verifyInstall=(data:any)=>{
    const world=new RAPIER.World({x:0,y:-9.81,z:0}),scene=new THREE.Scene();
    try{const installed=installNativeScene(world,scene,data.parts);installed.dispose();if(scene.children.length)throw new Error('Distant scene leaked render objects');}finally{world.free();}
   };
   for(const [x,y] of [[400,2500],[2495,-1687],[-2020,-100],[2020,1500]]){
    const region={x,y,radius:180,includeCollisionBounds:true};
    const near=await request({action:'region',id:1,region});
    const far=await request({action:'region',id:2,region:{...region,lodRadius:1000}});
    const nearKeys=new Set(keys(near)),farKeys=keys(far);
    verifyInstall(far);
    results.push({x,y,near:nearKeys.size,far:farKeys.length,added:farKeys.filter((k:string)=>!nearKeys.has(k)).length,missing:[...nearKeys].filter(k=>!farKeys.includes(k)),sameCollision:JSON.stringify(collisions(near))===JSON.stringify(collisions(far)),stats:far.stats});
   }
   // A mission teleports the player while its fixed camera still looks at Grove Street.
   const player={x:912.14,y:-1060.41,radius:180},camera={x:2498.95,y:-1690,radius:120};
   const nearby={includeCollisionBounds:true,scriptIpls:['crack']};
   const playerNear=await request({action:'region',id:3,region:{...player,...nearby}});
   const cameraNear=await request({action:'region',id:4,region:{...camera,...nearby}});
   const both=await request({action:'region',id:5,region:{...player,...nearby,lodRadius:1000,scriptView:{...camera,lodRadius:600}}});
   verifyInstall(both);
   const nearKeys=new Set([...keys(playerNear),...keys(cameraNear)]),bothKeys=new Set(keys(both));
   const nearCollision=[...new Set([...collisions(playerNear),...collisions(cameraNear)])].sort();
   return {results,split:{parts:both.parts.length,added:bothKeys.size-nearKeys.size,missing:[...nearKeys].filter(key=>!bothKeys.has(key)),
    sameCollision:JSON.stringify(nearCollision)===JSON.stringify(collisions(both))}};
  }finally{worker.terminate();}
 });
 console.log(JSON.stringify(result));for(const region of result.results){expect(region.added).toBeGreaterThan(0);expect(region.missing).toEqual([]);expect(region.sameCollision).toBe(true);expect(region.stats.retainedBytes).toBeLessThanOrEqual(64*1024*1024);}
 expect(result.split.parts).toBeLessThanOrEqual(1024);
 expect(result.split.added).toBeGreaterThan(0);
 expect(result.split.missing).toEqual([]);
 expect(result.split.sameCollision).toBe(true);
});

test('expired transfers are removed before the worker decodes their terrain',async({page,context})=>{
 test.setTimeout(60000);
 let release!:()=>void,requested=false;
 const manifest=new Promise<void>(resolve=>{release=resolve;});
 await context.route('**/play/world/manifest.json',async route=>{
  requested=true;await manifest;await route.continue();
 });
 const decoded:number[]=[];
 page.on('console',message=>{
  const match=/^\[world\] window (-?\d+) at /.exec(message.text());
  if(match)decoded.push(Number(match[1]));
 });
 await page.goto('/models.html');
 await page.evaluate(()=>{
  const worker=new Worker('/src/assets/staticWorld.worker.ts',{type:'module'});
  const replies:{id:number;type:string;message?:string}[]=[];
  (window as any).cancelTerrainProbe={worker,replies};
  worker.onmessage=({data})=>{
   if(data.followId!==undefined)replies.push({id:data.followId,type:data.type,message:data.message});
  };
  worker.postMessage({action:'initialize',base:new URL('/play/world/',location.href).href});
  const region={x:400,y:2500,radius:180,includeCollisionBounds:true};
  for(const id of [-1,-2])worker.postMessage({action:'region',id,region});
  for(const id of [-1,-2])worker.postMessage({action:'cancel-region',id});
  worker.postMessage({action:'region',id:-3,region});
 });
 try{
  await expect.poll(()=>requested).toBe(true);
 }finally{release();}
 await page.waitForFunction(()=>(window as any).cancelTerrainProbe.replies.some((reply:{id:number})=>reply.id===-3));
 const replies=await page.evaluate(()=>{
  const {worker,replies}=(window as any).cancelTerrainProbe;
  worker.terminate();return replies;
 });
 expect(replies).toEqual([{id:-3,type:'terrain',message:undefined}]);
 expect(decoded).toEqual([-3]);
});
