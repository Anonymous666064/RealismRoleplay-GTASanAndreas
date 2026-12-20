import {openStaticWorldSource,readRequestedCollision,readStaticWorldRegion} from './staticWorldSource';
import {pruneWorldCache,setChunkCacheBudget} from './staticWorldArchive';
import {NoDistrictOverlapError} from './discoverDistricts';
import {NoScenePlacementsError} from './scene';
import type {ResidentWorldModels} from './StaticWorldProvider';
import type {SceneRegion} from './sceneRegion';
import type {CollisionRequestPoint} from './requestedCollision';
let ready:ReturnType<typeof openStaticWorldSource>|undefined;
/** The archive's base URL, once initialized. */
let base:string|undefined;
/** Opens the world source and announces it. An opening that failed (a download error at startup) is forgotten, so the
 * next terrain request opens it again instead of failing the same way for the rest of the session. */
function open(){
 const opening=openStaticWorldSource(base!);ready=opening;
 return opening.then(world=>{
  // Old chunks of a republished world leave the persistent cache once the first windows have had the network.
  setTimeout(()=>{void pruneWorldCache(world.source.hashes());},60000);
  self.postMessage({type:'ready',datasetIdentity:world.datasetIdentity,carGenerators:world.carGenerators,occluders:world.occluders,pickups:world.pickups,stuntJumps:world.stuntJumps,savePoints:world.savePoints,radarBlips:world.radarBlips,restartPoints:world.restartPoints,flightSchool:world.flightSchool,garages:world.garages,audioZones:world.audioZones,cullZones:world.cullZones,entryExits:{...world.entryExits,archives:world.source.archives},tags:world.tags,setPieces:world.setPieces,ideRecords:world.ideRecords,worldZones:world.worldZones,zoneInitialization:{...world.zoneInitialization,population:undefined},script:world.scriptBytes});
  void world.planner.permanentObjects().then(sources=>{
   self.postMessage({type:'permanentObjects',datasetIdentity:world.datasetIdentity,sources},{transfer:sources.map(source=>source.records.buffer)});
  },()=>self.postMessage({type:'permanentObjects',datasetIdentity:world.datasetIdentity}));
  // Reuse the collision-bounded index without delaying the initial ready message.
  void world.planner.interiorBounds().then(bounds=>self.postMessage({type:'interiorBounds',bounds}),error=>self.postMessage({type:'error',message:error instanceof Error?error.message:'Interior source indexing failed.'}));
 },error=>{if(ready===opening)ready=undefined;throw error;});
}
/** Coalesce overlapping follow requests instead of failing: only the latest follow region matters for streaming
 * (CStreaming-style: camera position wins). Transfer requests (negative ids: a save point, a hangar flight, an
 * interior) are never dropped; they queue in order behind whatever is being read. */
type QueuedRequest={id:number;cancelled?:boolean}&(
 {kind:'terrain';region:SceneRegion;resident?:ResidentWorldModels;allowEmptyExterior?:boolean}|
 {kind:'collision';point:CollisionRequestPoint;scriptIpls?:readonly string[]});
interface RequestLane {queue:QueuedRequest[];busy:boolean;active?:QueuedRequest}
const terrain:RequestLane={queue:[],busy:false},collision:RequestLane={queue:[],busy:false};
// An optional collision read must not hold up a required terrain transfer while its IPL is being fetched.
function enqueue({queue}:RequestLane,request:QueuedRequest){
 if(request.id>0){for(let i=queue.length-1;i>=0;i--)if(queue[i].id>0)queue.splice(i,1);}
 queue.push(request);
}
self.onmessage=async({data})=>{
 try{
   if(data.action==='initialize'){
    if(base!==undefined)throw new Error('World source is already initialized.');
    base=data.base;if(typeof data.chunkCacheBytes==='number')setChunkCacheBudget(data.chunkCacheBytes);await open();return;
   }
   if(data.action==='effects'&&ready){
    // 2d effects for models a prebuilt scene package carried without them, per geometry.
    const {source,geometryCache}=await ready;
    const effects:Record<string,unknown[][]>={};
    for(const name of new Set<string>((data.names as string[]).map(n=>String(n).toLowerCase()))){
     const entry=source.entry(name+'.dff');if(!entry)continue;
     try{const model=await geometryCache.read(entry);if(model.geometries.some(g=>g.effects))effects[name]=model.geometries.map(g=>g.effects??[]);}catch{}
    }
    self.postMessage({type:'effects',effects});return;
   }
   if(data.action==='cancel-region'){
    for(const {active,queue} of [terrain,collision]){
     if(active&&active.id===data.id)active.cancelled=true;
     const index=queue.findIndex(request=>request.id===data.id);
     if(index!==-1)queue.splice(index,1);
    }
    return;
   }
   if(base===undefined)throw new Error('World source is unavailable.');
   const lane=data.action==='collision-region'?collision:terrain;
   if(data.action==='region')enqueue(lane,{kind:'terrain',id:data.id,region:data.region,resident:data.resident,allowEmptyExterior:data.allowEmptyExterior});
   else if(data.action==='collision-region')enqueue(lane,{kind:'collision',id:data.id,point:data.point,scriptIpls:data.scriptIpls});
   else throw new Error('Invalid world terrain request.');
   if(lane.busy)return;
   lane.busy=true;
   try{
    const {queue}=lane;
    while(queue.length){
     const current=lane.active=queue.shift()!;
     const superseded=()=>current.cancelled||current.id>0&&queue.some(request=>request.id>0);
     try{
      if(!ready)void open().catch(()=>{});
      const world=await ready!;
      if(superseded())continue;
      if(current.kind==='collision'){
       const window=await readRequestedCollision(world,current.point,current.scriptIpls);
       if(!superseded())self.postMessage({type:'collisionRegion',followId:current.id,...window});
       continue;
      }
      const resident=current.resident?.datasetIdentity===world.datasetIdentity&&Array.isArray(current.resident.keys)?current.resident.keys:[];
      const started=performance.now();console.debug(`[world] window ${current.id} at ${Math.round(current.region.x)},${Math.round(current.region.y)} (${resident.length} resident)`);
      const window=await readStaticWorldRegion(world,current.region,resident);
      if(superseded())continue;
      console.debug(`[world] window ${current.id} read in ${Math.round(performance.now()-started)} ms, ${window.parts.length} parts; posting`);
      self.postMessage({type:'terrain',followId:current.id,...window});
      console.debug(`[world] window ${current.id} posted after ${Math.round(performance.now()-started)} ms`);
     }catch(error){
      if(superseded())continue;
      // Published exterior terrain can leave the indexed map behind, including its active script IPLs.
      if(current.kind==='terrain'&&(current.id>0||current.allowEmptyExterior)&&!current.region.interior&&(error instanceof NoDistrictOverlapError||error instanceof NoScenePlacementsError)){
       self.postMessage({type:'emptyTerrain',followId:current.id});continue;
      }
      self.postMessage({type:'error',followId:current.id,message:error instanceof Error?error.message:'World streaming failed.'});
     }
    }
   }finally{lane.active=undefined;lane.busy=false;}
  }catch(error){
    self.postMessage({type:'error',followId:data?.id,message:error instanceof Error?error.message:'World streaming failed.'});
  }
};
