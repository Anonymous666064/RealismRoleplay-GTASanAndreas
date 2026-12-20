import {test,expect} from '@playwright/test';
test('overlapping flight windows reuse bounded geometry without changing decoded models',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const modelsPath='/src/assets/residentModels.ts';
  const {residentModelsOf,rehydrateResidentParts}=await import(modelsPath) as typeof import('../../src/assets/residentModels');
  const worker=new Worker('/src/assets/staticWorld.worker.ts',{type:'module'});
  const request=(message:any)=>new Promise<any>((resolve,reject)=>{worker.onmessage=({data})=>{
   if(data.type==='error')reject(new Error(data.message));
   else if(message.action==='initialize'?data.type==='ready':data.type==='terrain'&&data.followId===message.id)resolve(data);
  };worker.onerror=e=>reject(new Error(e.message));worker.postMessage(message);});
  const digest=async(bytes:BufferSource)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join(',');
  const hash=async(data:any)=>{
   const pixels=new Map<ArrayBuffer,Promise<string>>();
   const rows=[];
   for(const p of data.parts){
    const textures=[];
    for(const texture of p.textures){
     const mips=[];
     for(const mip of texture.mips){let hash=pixels.get(mip.data.buffer);if(!hash){hash=digest(mip.data);pixels.set(mip.data.buffer,hash);}mips.push({width:mip.width,height:mip.height,hash:await hash});}
     textures.push({...texture,mips});
    }
    rows.push({name:p.name,model:p.model,textures});
   }
   return digest(new TextEncoder().encode(JSON.stringify(rows)));
  };
  try{
   await request({action:'initialize',base:new URL('/play/world/',location.href).href});const region={x:400,y:2500,radius:180,lodRadius:1000,includeCollisionBounds:true};
   let time=performance.now();const cold=await request({action:'region',id:1,region}),coldMs=performance.now()-time,coldHash=await hash(cold);
   time=performance.now();const warm=await request({action:'region',id:2,region}),warmMs=performance.now()-time,warmHash=await hash(warm);
   const shifted=await request({action:'region',id:3,region:{...region,x:475}});
   const held=residentModelsOf(cold.parts),reused=await request({action:'region',id:4,region,resident:{datasetIdentity:cold.datasetIdentity,keys:[...held.keys()]}});
   const missing=rehydrateResidentParts(reused.parts,held),reusedHash=await hash(reused);
   return {coldMs,warmMs,coldHash,warmHash,reusedHash,missing,stripped:reused.stripped,cold:cold.stats.geometry,warm:warm.stats.geometry,shifted:shifted.stats.geometry,textures:[cold,warm,shifted].map(data=>data.stats.textures)};
  }finally{worker.terminate();}
 });
 console.log(JSON.stringify({...result,coldHash:undefined,warmHash:undefined,reusedHash:undefined}));
 for(const stats of result.textures){expect(stats.retainedBytes).toBeLessThanOrEqual(64*1024*1024);expect(stats.pending).toBe(0);}
 expect(result.warmHash).toBe(result.coldHash);expect(result.warm.decodes).toBe(result.cold.decodes);expect(result.warm.hits-result.cold.hits).toBe(result.cold.decodes);
 expect(result.missing).toEqual([]);expect(result.stripped).toBeGreaterThan(0);expect(result.reusedHash).toBe(result.coldHash);
 expect(result.shifted.hits).toBeGreaterThan(result.warm.hits);for(const stats of [result.cold,result.warm,result.shifted]){expect(stats.retainedBytes).toBeLessThanOrEqual(32*1024*1024);expect(stats.pending).toBe(0);}
});
