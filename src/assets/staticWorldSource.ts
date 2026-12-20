import {ModelReadCache,namedIndex} from './readModel';
import {ModelGeometryCache} from './ModelGeometryCache';
import {readWorldIplLoadList} from './worldLoadList';
import {readInitialZonePopulation} from './scmZonePopulation';
import {readInitialPickups} from './scmPickups';
import {readInitialStuntJumps} from './scmStuntJumps';
import {readSavePoints} from './scmSavePoints';
import {readFlightSchoolLayout} from './scmFlightSchool';
import {readInitialRadarBlips} from './scmRadarBlips';
import {readInitialRestartPoints} from './scmRestartPoints';
import {readInitialEntryExitSwitches} from './scmEntryExits';
import {readPropertyAccess} from './scmPropertyAccess';
import {readWorldAudioZones,readWorldCullZones,readWorldEntryExits,readWorldGarages} from './worldEntryExits';
import {readIdeAssociations} from './ide';
import {readZones,prepareWorldZones} from './worldZones';
import {readWorldCarGenerators,carGeneratorsInRegion,readWorldOccluders} from './worldCarGenerators';
import {openStaticWorld} from './staticWorldArchive';
import {isWorldFolderResource,prepareWorldFolder,type WorldFolderFile} from './worldFolder';
import {readScene} from './scene';
import {readSceneVegetation} from './nativeVegetationFolder';
import {nativeScenePlantEntities} from '../world/nativeScenePlants';
import {readSceneCollisionSources} from './sceneCollisionSources';
import {readWorldTags} from './worldTags';
import {readInitialSetPieces} from './scmSetPieces';
import {readNativeProcAssets} from './nativeProcAssets';
import {readObjectData} from './objectData';
import {inArea,placementCollisionFootprint,type SceneRegion} from './sceneRegion';
import {readScenePlacements} from './scenePlacements';
import {isDistanceBigBuilding} from './sceneCollision';
import {sourcePlacementKey} from './sceneWindowPlan';
import {NoDistrictOverlapError} from './discoverDistricts';
import {requireAsset} from './binary';
import {REQUEST_COLLISION_REACH,type CollisionRequestPoint,type RequestedCollisionWindow} from './requestedCollision';

const WORLD_METADATA_FILES=new Set(['gta.dat','data/default.ide','zones/map.zon','zones/info.zon','scripts/main.scm']);

/** The published static world opened once for a play session: the archive, the IDE/IPL planner over the active
 * load list, the script's initial state and the decode caches that later region reads share. The streaming worker
 * owns one; Node coverage runs open the same thing against a served `public/play/world`. */
export async function openStaticWorldSource(base:string){
 const source=await openStaticWorld(base),files:WorldFolderFile[]=[{path:'depot/gta3.img',file:source.file}];
 const resources=source.manifest.resources.filter(({path})=>WORLD_METADATA_FILES.has(path.toLowerCase())||isWorldFolderResource(path));
 let index=0;await Promise.all(Array.from({length:6},async()=>{for(;;){const resource=resources[index++];if(!resource)return;files.push({path:'depot/'+resource.path,file:await source.resource(resource)});}}));
 // Parallel downloads must not change IDE/placement source ordering between loads.
 files.sort((a,b)=>a.path.localeCompare(b.path));
 const loadList=files.find(f=>f.path==='depot/gta.dat');if(!loadList)throw new Error('Missing original world load list.');
 const iplLoadList=readWorldIplLoadList(await loadList.file.text()),activeIpls=new Set(iplLoadList);
 const objectFile=files.find(f=>f.path==='depot/object.dat');
 const dummyModels=new Set(objectFile?readObjectData(await objectFile.file.text()).map(record=>record.model.toLowerCase()):[]);
 const activeFiles=files.filter(f=>!f.path.toLowerCase().endsWith('.ipl')||activeIpls.has(f.path.slice(6).toLowerCase()));
 const iplFiles=activeFiles.filter(f=>f.path.endsWith('.ipl')).map(f=>({...f,path:f.path.replace(/^depot\//,'')}));
 const [planner,carGenerators,occluders]=await Promise.all([prepareWorldFolder(activeFiles,{loadList:iplLoadList,dummyModels}),readWorldCarGenerators(source.file,source.entries,iplFiles),readWorldOccluders(source.file,source.entries,iplFiles)]);
 // Every streamed window discovers its districts through the collision-bounded index: build it while the rest of
 // the world initializes rather than inside the first window request.
 planner.prepareIndex(true);
 const zoneRecords=[];for(const name of ['map.zon','info.zon']){const file=files.find(f=>f.path===`depot/zones/${name}`)?.file;if(!file)throw new Error(`Missing native zone resource: ${name}`);zoneRecords.push(...readZones(await file.text(),name));}
 const worldZones=prepareWorldZones(zoneRecords),script=files.find(f=>f.path==='depot/scripts/main.scm')?.file;if(!script)throw new Error('Missing native initialization script.');
 const scriptBytes=new Uint8Array(await script.arrayBuffer()),zoneInitialization=readInitialZonePopulation(scriptBytes,worldZones);worldZones.population=zoneInitialization.population;
 const defaultIde=files.find(f=>f.path.toLowerCase()==='depot/data/default.ide')?.file;
 const ideRecords=[...(defaultIde?readIdeAssociations(await defaultIde.text()):[]),...planner.ideRecords];
 const pickups=readInitialPickups(scriptBytes,ideRecords).pickups,stuntJumps=readInitialStuntJumps(scriptBytes),savePoints=readSavePoints(scriptBytes),radarBlips=readInitialRadarBlips(scriptBytes),restartPoints=readInitialRestartPoints(scriptBytes);
 const flightSchool=readFlightSchoolLayout(scriptBytes);
 const iplBytes=new Map(await Promise.all(activeFiles.filter(f=>f.path.toLowerCase().endsWith('.ipl')).map(async f=>[f.path.slice(6).toLowerCase(),new Uint8Array(await f.file.arrayBuffer())] as const)));
 const entryExits={rows:readWorldEntryExits(iplLoadList,iplBytes),script:readInitialEntryExitSwitches(scriptBytes),properties:readPropertyAccess(scriptBytes)};
 const garages=readWorldGarages(iplLoadList,iplBytes).map(g=>({name:g.name,type:g.type,corner:g.corner,front:g.front,far:g.far,flags:g.flags}));
 const audioZones=readWorldAudioZones(iplLoadList,iplBytes),cullZones=readWorldCullZones(iplLoadList,iplBytes);
 const tags=readWorldTags(iplLoadList,iplBytes,ideRecords),setPieces=readInitialSetPieces(scriptBytes);
 return {source,datasetIdentity:'static-world:'+source.manifest.archive.sha256,planner,carGenerators,occluders,worldZones,zoneInitialization,pickups,stuntJumps,savePoints,radarBlips,restartPoints,flightSchool,entryExits,garages,audioZones,cullZones,tags,setPieces,scriptBytes,ideRecords,geometryCache:new ModelGeometryCache(source.file,64*1024*1024),modelCache:undefined as ModelReadCache|undefined,
  // Per-world caches for the window stages that do not depend on the region: the vegetation package, the
  // collision collections the procedural plants need, and the decoded procedural models by selection.
  vegetation:new Map<string,Promise<Awaited<ReturnType<typeof readSceneVegetation>>>>(),collisions:new Map<string,Promise<Awaited<ReturnType<typeof readSceneCollisionSources>>>>(),procAssets:new Map<string,Promise<Awaited<ReturnType<typeof readNativeProcAssets>>>>()};
}
export type StaticWorldSource=Awaited<ReturnType<typeof openStaticWorldSource>>;
function planWorldRegion({source,planner}:StaticWorldSource,region:SceneRegion){
 const extra=[];
 for(const name of region.scriptIpls??[]){
  const entry=source.entry(`${name}.ipl`);
  if(entry)extra.push({file:source.file,placementEntry:entry});
 }
 return planner.plan('grove-street',region,true,extra);
}

/** Resolve just the collision placements near a script's request. No visual models or textures are read. */
export async function readRequestedCollision(world:StaticWorldSource,point:CollisionRequestPoint,scriptIpls?:readonly string[]):Promise<RequestedCollisionWindow>{
 const {x,y,area}=point,r=REQUEST_COLLISION_REACH;
 const result:RequestedCollisionWindow={datasetIdentity:world.datasetIdentity,placements:[]};
 const region={x,y,radius:r*Math.SQRT2,includeCollisionBounds:true,interior:area,scriptIpls};
 const request=await planWorldRegion(world,region).catch(error=>{if(!(error instanceof NoDistrictOverlapError))throw error;});
 if(!request)return result;
 const [{rows,key},{models}]=await Promise.all([readScenePlacements(request),readSceneCollisionSources(request,world.source.entries)]);
 const byName=new Map(request.associations.map(record=>[record.model.toLowerCase(),record]));
 const byId=new Map(request.associations.map(record=>[record.id,record]));
 const boundsByModel=models?namedIndex(models):undefined;
 const lodTargets=new Set(rows.flatMap(({ref})=>ref.lodTarget?[key(ref.lodTarget)]:[]));
 let colliders=0,triangles=0,vertices=0;
 for(const {placement,ref} of rows){
  if(!inArea(placement.interior,area)||lodTargets.has(key(ref)))continue;
  const name=(placement.modelName??byId.get(placement.modelId)?.model)?.toLowerCase();
  if(!name||isDistanceBigBuilding(byName.get(name)?.drawDistance))continue;
  const collision=boundsByModel?.get(name);
  if(!collision||!(collision.spheres.length||collision.boxes.length||collision.mesh.indices.length))continue;
  const box=placementCollisionFootprint(placement,collision.bounds);
  if(box.minX>x+r||box.maxX<x-r||-box.minZ<y-r||-box.maxZ>y+r)continue;
  colliders+=collision.spheres.length+collision.boxes.length+Number(collision.mesh.indices.length>0);
  triangles+=collision.mesh.indices.length/3;vertices+=collision.mesh.positions.length/3;
  result.placements.push({key:sourcePlacementKey(world.datasetIdentity,ref.sourceName,ref.format,ref.index),name,placement,collision});
  requireAsset(result.placements.length<=4096&&colliders<=20000&&triangles<=2000000&&vertices<=1000000,
   'Requested collision exceeds its placement or geometry limits.');
 }
 return result;
}

/** One streamed window: the region's placements with their decoded models, collision, timecycle boxes, car
 * generators and vegetation. A placement whose model is absent from the archive is left out with a notice, as
 * CStreaming renders nothing for a model it cannot load; it never fails the whole window. */
/** `resident` identifies the model payloads the main thread still holds. */
export async function readStaticWorldRegion(world:StaticWorldSource,region:SceneRegion,resident:readonly string[]=[]){
 const {source,carGenerators,geometryCache}=world;
 const clock=()=>(typeof performance!=='undefined'?performance.now():Date.now()),t0=clock(),timings:Record<string,number>={};
 // The script activates standalone IPLs in gta3.img. Each owns its placements and has no external LOD parents.
 const request=await planWorldRegion(world,region);
 timings.plan=clock()-t0;
 if(!world.modelCache?.matches(source.file,request.textureFiles))world.modelCache=new ModelReadCache(source.file,source.entries,request.textureFiles,geometryCache);
 const modelCache=world.modelCache;
 // Overlap model decoding (8-wide) with collision/vegetation planning.
 const residentSet=new Set(resident.map(name=>String(name).toLowerCase()));
 const scenePromise=readScene(request,geometryCache,modelCache,8,residentSet);
 const env=request.environment as {vegetation?:{path:string;file:File}[]};
 const vegetationKey=(env.vegetation??[]).map(f=>`${f.path}:${f.file.size}`).join('|');
 let vegetationPromise=world.vegetation.get(vegetationKey);if(!vegetationPromise){vegetationPromise=readSceneVegetation(request.environment);world.vegetation.set(vegetationKey,vegetationPromise);vegetationPromise.catch(()=>world.vegetation.delete(vegetationKey));}
 const loaded=await scenePromise;timings.scene=clock()-t0-timings.plan;for(const [k,v] of Object.entries(loaded.timings))timings['scene.'+k]=v;
 const vegetation=await vegetationPromise;let proceduralAssets;const t1=clock();
 if(vegetation){
  const surfaces=new Set(nativeScenePlantEntities(loaded.scene,vegetation.surfaceInfo,vegetation.objects,request.interior).flatMap(entity=>[...entity.collision.mesh.materials]));
  const names=[...new Set(vegetation.proceduralRules.filter(rule=>surfaces.has(rule.surface)).map(rule=>rule.modelName))];
  const collisionKey=JSON.stringify([request.collisionEntry?.name,request.allArchiveCollisions,(request.additionalCollisionFiles??[]).map(f=>f.name)]);
  let collisionsPromise=world.collisions.get(collisionKey);if(!collisionsPromise){collisionsPromise=readSceneCollisionSources(request,source.entries);world.collisions.set(collisionKey,collisionsPromise);collisionsPromise.catch(()=>world.collisions.delete(collisionKey));}
  const collisions=await collisionsPromise,procKey=[...names].sort().join('|');
  let procPromise=world.procAssets.get(procKey);if(!procPromise){procPromise=readNativeProcAssets(names,{file:source.file,associations:request.associations,parents:request.parents,collisions:collisions.models!,objects:vegetation.objects});world.procAssets.set(procKey,procPromise);procPromise.catch(()=>world.procAssets.delete(procKey));}
  proceduralAssets=await procPromise;
 }
 timings.vegetation=clock()-t1;
 const parts=loaded.scene,stripped=parts.reduce((count,part)=>count+Number(!!part.resident),0);
 timings.total=clock()-t0;
 return {timings,carGenerators:request.interior===0?carGeneratorsInRegion(carGenerators,region):[],interior:request.interior,parts,stripped,timecycleBoxes:loaded.timecycleBoxes,environment:request.environment,proceduralAssets,
  datasetIdentity:world.datasetIdentity,preservePosition:true as const,...(region.scriptView?{scriptView:region.scriptView}:{}),
  stats:{...source.stats(),geometry:geometryCache.stats(),textures:modelCache.trimDecoded()},sourceDistricts:request.sourceDistricts,
  omitted:loaded.omitted,notices:loaded.notices.filter(n=>n.startsWith('Missing model:')||n.startsWith('Corrupt model:')||n.includes('lack an IDE'))};
}
