import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';
test('complete static world resolves distant regions through one archive source',async({page,context})=>{
 test.setTimeout(180000);
 const deferred=['data/paths/carrec.img','text/american.gxt','scripts/script.img','models/txd/ld_rce1.txd'];
 const manifest=await (await page.request.get('/play/world/manifest.json')).json() as {resources:{path:string;packed?:{file:string}}[]};
 const deferredUrls=new Set(manifest.resources.filter(resource=>deferred.includes(resource.path))
  .map(resource=>`/play/world/${resource.packed?.file??`files/${resource.path}`}`));
 expect(deferredUrls.size).toBe(deferred.length);
 const unexpected:string[]=[];
 await context.route(url=>deferredUrls.has(url.pathname),async route=>{
  unexpected.push(route.request().url());
  await route.abort();
 });
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const path='/src/assets/staticWorld.worker.ts',worker=new Worker(path,{type:'module'});
  const receive=(type:string,followId?:number)=>new Promise<any>((resolve,reject)=>{
   worker.onmessage=({data})=>{
    if(data.type==='error')reject(new Error(data.message));
    else if(data.type===type&&(followId===undefined||data.followId===followId))resolve(data);
   };
   worker.onerror=event=>reject(new Error(event.message));
  });
  try{
   let pending=receive('ready');worker.postMessage({action:'initialize',base:new URL('/play/world/',location.href).href});const ready=await pending;/* 1,043 in gta3.img's placements and two more in gta_int.img's. */if(ready.carGenerators.length!==1045)throw new Error('Incomplete vehicle generator index: '+ready.carGenerators.length);if(ready.worldZones.navigation.length!==379||ready.worldZones.map.length!==7)throw new Error('Incomplete native spatial zones');
   const regions=[{x:2570,y:-1687,radius:180,includeCollisionBounds:true},{x:400,y:2500,radius:180,includeCollisionBounds:true},{x:-2020,y:-100,radius:160,includeCollisionBounds:true}];
   const results=[];
   for(const [i,region] of regions.entries()){
    pending=receive('terrain',i+1);worker.postMessage({action:'region',id:i+1,region});const data=await pending;
    results.push({generators:data.carGenerators.length,districts:data.sourceDistricts,models:data.parts.length,placements:data.parts.reduce((n:number,p:any)=>n+p.placements.length,0),identity:data.datasetIdentity,stats:data.stats});
   }
   return results;
  }finally{worker.terminate();}
 });
 expect(new Set(result.map(r=>r.identity)).size).toBe(1);expect(result.map(r=>r.generators)).toEqual([2,4,0]);
 for(const region of result){expect(region.models).toBeGreaterThan(10);expect(region.placements).toBeGreaterThan(30);expect(region.stats.retainedBytes).toBeLessThanOrEqual(64*1024*1024);expect(region.stats.pending).toBe(0);}
 expect(result[0].districts.some((d:string)=>d.startsWith('la/'))).toBe(true);expect(result[1].districts.some((d:string)=>d.startsWith('country/'))).toBe(true);expect(result[2].districts.some((d:string)=>d.startsWith('sf/'))).toBe(true);
 expect(unexpected).toEqual([]);
 console.log(JSON.stringify(result));
});

test('complete world source audits every vehicle and reports unresolved source data',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const paths=['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts'];
  const [{openStaticWorld},{openStaticWorldVehicles}]=await Promise.all(paths.map(p=>import(p)));
  const source=await openStaticWorld(new URL('/play/world/',location.href).href),catalog=await openStaticWorldVehicles(source),results=[];
  const failures=[];
  for(const id of catalog.definitions.map((v:any)=>v.id)){
   try{const asset=await catalog.load(id);results.push({id,type:asset.vehicle.type,name:asset.vehicle.model,textures:asset.textures.length,missing:asset.missingTextures,collision:!!asset.collision,handling:asset.handling.name,supplements:asset.supplements.length,flyingHandling:asset.flyingHandling,repaired:asset.repaired??[]});}catch(error){failures.push({id,name:catalog.definitions.find((v:any)=>v.id===id).model,error:(error as Error).message});}
  }
  return {populationRows:catalog.populationCycle.length,nightBuffalo:catalog.populationCarModelsAt(0,2,0).has(402),dayBuffalo:catalog.populationCarModelsAt(0,2,8).has(402),carGroups:catalog.carGroups.map((g:any)=>({index:g.index,models:g.models,unresolved:g.unresolved,ignored:g.ignored})),failures,count:catalog.definitions.length,available:catalog.definitions.every((v:any)=>source.entries.some((e:any)=>e.name===v.model+'.dff')&&source.entries.some((e:any)=>e.name===v.dictionary+'.txd')),results};
 });
 expect(result.populationRows).toBe(480);expect(result.nightBuffalo).toBe(true);expect(result.dayBuffalo).toBe(false);
 expect(result.carGroups).toHaveLength(34);expect(result.carGroups.flatMap((g:{unresolved:string[]})=>g.unresolved)).toEqual([]);expect(result.carGroups[19].models).toEqual([492,567,412]);
 expect(result.failures).toEqual([]);
 expect(result.results).toHaveLength(212);expect(result.count).toBe(212);expect(result.available).toBe(true);
 for(const asset of result.results){expect(asset.textures).toBeGreaterThan(0);expect(asset.missing).toEqual([]);expect(asset.collision).toBe(true);}
 // The four corrupt depot sources resolve through the repair pass (coordinate sanitize + box-collision fallback).
 const repaired=result.results.filter((a:any)=>[457,518,584,594].includes(a.id));
 expect(repaired).toHaveLength(4);
 console.log(JSON.stringify({decoded:result.results.length,unresolved:result.failures,repaired}));
 const aircraft=result.results.filter(a=>a.type==='plane'||a.type==='heli');expect(aircraft).toHaveLength(24);
 for(const aircraftAsset of aircraft){expect(aircraftAsset.flyingHandling?.name).toBe(aircraftAsset.handling);expect(aircraftAsset.flyingHandling?.handlingId).toBeGreaterThanOrEqual(186);expect(Object.keys(aircraftAsset.flyingHandling!.values)).toHaveLength(21);}
 console.log(JSON.stringify({decoded:result.results.length,unresolved:result.failures}));
});

test('a changed world chunk is rejected before native decoding',async({page})=>{
 await page.route('**/play/world/chunks/*.bin',async route=>{const response=await route.fetch(),bytes=await response.body();bytes[0]^=1;await route.fulfill({response,body:bytes});});
 await page.goto('/models.html');
 const message=await page.evaluate(async()=>{
  const paths=['/src/assets/staticWorldArchive.ts','/src/assets/img.ts'];const [{openStaticWorld},{readImgEntry}]=await Promise.all(paths.map(p=>import(p)));
  const source=await openStaticWorld(new URL('/play/world/',location.href).href);
  try{await readImgEntry(source.file,source.entries.find((e:any)=>e.name==='greenwoo.dff'));return 'unexpected success';}catch(error){return (error as Error).message;}
 });
 expect(message).toContain('World content checksum mismatch:');
});

test('a loose resource transferred from the bytes worker can be loaded from cache after a reload',async({page,context})=>{
 const path='/play/world/cache-test.bin',text='world bytes worker\n';
 const resource={bytes:Buffer.byteLength(text),sha256:createHash('sha256').update(text).digest('hex')};
 let requests=0,offline=false;
 await context.route(url=>url.pathname===path,async route=>{
  requests++;
  if(offline)await route.abort('internetdisconnected');
  else await route.fulfill({body:text});
 });
 const read=()=>page.evaluate(async({path,resource})=>{
  const module='/src/assets/staticWorldArchive.ts',{fetchStaticWorldBytes}=await import(module);
  return new TextDecoder().decode(await fetchStaticWorldBytes(new URL(path,location.href),resource));
 },{path,resource});
 await page.goto('/models.html');
 expect(await read()).toBe(text);
 await expect.poll(()=>page.evaluate(async sha256=>{
  const module='/src/assets/staticWorldArchive.ts',{WORLD_CACHE,worldCacheKey}=await import(module);
  const cached=await (await caches.open(WORLD_CACHE)).match(worldCacheKey(sha256));
  return cached?.text();
 },resource.sha256)).toBe(text);
 offline=true;
 await page.reload();
 expect(await read()).toBe(text);
 expect(requests).toBe(1);
});

test('temporary hosting errors retry the same world chunk before decoding',async({page})=>{
 let attempts=0;
 await page.route('**/play/world/chunks/*.bin',async route=>{attempts++;if(attempts===1)await route.fulfill({status:503,body:'Temporary hosting error'});else await route.continue();});
 await page.goto('/models.html');
 const size=await page.evaluate(async()=>{
  const paths=['/src/assets/staticWorldArchive.ts','/src/assets/img.ts'];const [{openStaticWorld},{readImgEntry}]=await Promise.all(paths.map(p=>import(p)));
  const source=await openStaticWorld(new URL('/play/world/',location.href).href);return (await readImgEntry(source.file,source.entries.find((e:any)=>e.name==='greenwoo.dff'))).length;
 });
 expect(size).toBe(251904);expect(attempts).toBe(2);
});
