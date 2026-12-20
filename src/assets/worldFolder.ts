import {PLAYER_CLASSIC_FILES} from './readPlayerBaseBody';
import { requireAsset } from './binary';
import { readIdeAssociations, readIdeParents, mergeIdeParents, mergeIdeAssociations, type IdeAssociation } from './ide';
import { readImgIndex } from './img';
import { relatedIplEntries } from './relatedIpls';
import type { SceneRequest } from './scene';
import { WORLD_REGIONS } from './worldRegions';
import type {SceneEnvironmentFiles} from './sceneEnvironment';
import type {SceneRegion} from './sceneRegion';
import {indexDistrictSources,discoverIndexedDistricts,NoDistrictOverlapError,type PermanentObjectOptions} from './discoverDistricts';
import {indexContentFolderPaths,type WorldFolderFile} from './contentFolderPaths';
import {NATIVE_VEGETATION_PATHS,selectNativeVegetationFiles} from './nativeVegetationFolder';

export type {WorldFolderFile} from './contentFolderPaths';
const SCENE_FILES={surfaceInfo:'surfinfo.dat',surfaceAudio:'surfaud.dat',lighting:'timecycp.dat',water:'water.dat',particle:'particle.txd'} as const;
const FALLBACK_LIGHTING='timecyc.dat';
const PLAYER_FILES=PLAYER_CLASSIC_FILES.map(name=>`player/${name}`);
const PLAYER_ANIMATIONS='animations/ped.ifp';
const FOOTSTEP_FILES={bankLookup:'audio/config/banklkup.dat',packageLookup:'audio/config/pakfiles.dat',feet:'audio/sfx/feet'} as const;
const SCENE_RESOURCE_FILES=new Set([
 ...Object.values(SCENE_FILES),FALLBACK_LIGHTING,...NATIVE_VEGETATION_PATHS,
 ...PLAYER_FILES,PLAYER_ANIMATIONS,...Object.values(FOOTSTEP_FILES),
]);

/** Loose resources used by the folder planner in addition to its IMG archive. */
export function isWorldFolderResource(path:string){
 const key=path.toLowerCase();
 return SCENE_RESOURCE_FILES.has(key)||/^(?:ide\/.+\.ide|ipl\/.+\.ipl|supplemental\/[^/]+\.(?:dff|txd|col))$/.test(key);
}

/** A selected content depot supplies exact relative paths, never basename guesses.
 * File paths are carried explicitly because structured cloning File does not
 * consistently preserve webkitRelativePath across browsers. */
function selectRegion(regionId:string,selection?:SceneRegion){
  const region=WORLD_REGIONS.find(r=>r.id===regionId);
  requireAsset(region,'Choose a named map region to load from the content folder.');
  const selected:SceneRegion=selection?{...selection}:{x:region.x,y:region.y,radius:region.radius,includeCollisionBounds:region.includeCollisionBounds};
  requireAsset([selected.x,selected.y,selected.radius].every(Number.isFinite)&&Math.abs(selected.x)<=1e7&&Math.abs(selected.y)<=1e7&&selected.radius>0&&selected.radius<=1e7&&
    (selected.includeCollisionBounds===undefined||typeof selected.includeCollisionBounds==='boolean'),'Invalid content folder region.');
  requireAsset(selected.lodRadius===undefined||Number.isFinite(selected.lodRadius)&&selected.lodRadius>=selected.radius&&selected.lodRadius<=3000,'Invalid distant scene radius.');
  requireAsset(selected.interior===undefined||Number.isInteger(selected.interior)&&selected.interior>=0&&selected.interior<=255,'Invalid content folder area.');
  return {region,selected};
}
/** One immutable File selection. Reselect the folder to observe changed bytes.
 * The closure retains metadata, never decoded model or texture buffers. */
export async function prepareWorldFolder(files:WorldFolderFile[],objects?:PermanentObjectOptions){
  const byPath=indexContentFolderPaths(files);
  const required=(path:string)=>{const file=byPath.get(path.toLowerCase());requireAsset(file,`Content folder is missing ${path}.`);return file;};
  const file=required('gta3.img'),entries=await readImgIndex(file);
  const ideFiles=[...byPath].filter(([path])=>path.startsWith('ide/')&&path.endsWith('.ide'));
  requireAsset(ideFiles.length>0&&ideFiles.length<=100&&ideFiles.reduce((sum,[,f])=>sum+f.size,0)<=4*1024*1024,'Content IDE files exceed the 100-file or 4 MiB limit, or are missing.');
  const definitions:{path:string;records:ReturnType<typeof readIdeAssociations>}[]=[],parentRecords:[string,string][]=[];
  for(const [path,file] of ideFiles){
    const text=new TextDecoder('windows-1252').decode(await file.arrayBuffer());
    definitions.push({path,records:readIdeAssociations(text)});parentRecords.push(...readIdeParents(text));
  }
  const ideRecords=definitions.flatMap(definition=>definition.records);
  const indexes=new Map<boolean,Promise<Awaited<ReturnType<typeof indexDistrictSources>>>>();
  let indexBuilds=0;
  const districtIndex=(bounds:boolean)=>{
    let pending=indexes.get(bounds);
    if(!pending){indexBuilds++;pending=indexDistrictSources(file,entries,byPath,definitions,bounds,bounds?objects:undefined);indexes.set(bounds,pending);}
    return pending;
  };
  // Shared objects outside a district folder, included when every definition of their ID agrees on all parsed
  // fields: the same for every request, so derived once instead of re-serializing every IDE record per window.
  let unambiguous:ReturnType<typeof readIdeAssociations>|undefined;
  const unambiguousDefinitions=()=>{
    if(unambiguous)return unambiguous;
    const global=new Map<number,Map<string,ReturnType<typeof readIdeAssociations>[number]>>();
    for(const d of ideRecords){
      if(!global.has(d.id))global.set(d.id,new Map());
      global.get(d.id)!.set(JSON.stringify({...d,model:d.model.toLowerCase(),dictionary:d.dictionary.toLowerCase()}),d);
    }
    unambiguous=[];for(const variants of global.values())if(variants.size===1)unambiguous.push([...variants.values()][0]);
    return unambiguous;
  };
  // The same immutable archive supplies neighboring windows. Keep district lookups and successful definition scopes.
  const districtStreams=new Map<File,number[]>();
  const scopedDefinitions=new Map<string,IdeAssociation[]>();
  const globalDefinitions=new Set(['ide/leveldes/levelmap.ide','ide/leveldes/seabed.ide','ide/interior/propext.ide']);
  let textureParents:[string,string][]|undefined;
  const associationsFor=(districts:string[])=>{
    const names=districts.map(d=>d.toLowerCase()).sort();
    // A shared leveldes district only brings in its own definitions.
    const folders=new Set(names.filter(d=>!d.startsWith('leveldes/')).map(d=>`ide/${d.split('/')[0]}/`));
    const key=JSON.stringify(names);
    const cached=scopedDefinitions.get(key);
    if(cached){scopedDefinitions.delete(key);scopedDefinitions.set(key,cached);return cached;}
    const selected=new Set(names.map(d=>`ide/${d}.ide`));
    const scoped=definitions.filter(d=>selected.has(d.path)||folders.has(d.path.slice(0,d.path.indexOf('/',4)+1))||
      d.path.startsWith('ide/generic/')||globalDefinitions.has(d.path)).flatMap(d=>d.records);
    const present=new Set(scoped.map(d=>d.id));
    for(const definition of unambiguousDefinitions())if(!present.has(definition.id))scoped.push(definition);
    mergeIdeAssociations(scoped);
    scopedDefinitions.set(key,scoped);
    if(scopedDefinitions.size>8)scopedDefinitions.delete(scopedDefinitions.keys().next().value!);
    return scoped;
  };
  const supplementalFiles=[...byPath].filter(([path,file])=>path===`supplemental/${file.name.toLowerCase()}`);
  const archiveNames=supplementalFiles.length?new Set(entries.map(entry=>entry.name.toLowerCase())):undefined;
  const supplemental=(extension:string)=>supplementalFiles.filter(([path,file])=>path.endsWith(extension)&&!archiveNames?.has(file.name.toLowerCase())).map(([,file])=>file);
  const modelFiles=supplemental('.dff'),textureFiles=supplemental('.txd'),additionalCollisionFiles=supplemental('.col');
  const plan=async(regionId:string,selection?:SceneRegion,discover=false,standalone:NonNullable<SceneRequest['additionalDistricts']>=[]):Promise<SceneRequest & {environment:SceneEnvironmentFiles;sourceDistricts:string[]}>=>{
  const {region,selected}=selectRegion(regionId,selection);
  let districts:string[];
  if(discover){
    const bounds=!!selected.includeCollisionBounds;
    const pending=districtIndex(bounds);
    let index:Awaited<typeof pending>;
    try{index=await pending;}catch(error){if(indexes.get(bounds)===pending)indexes.delete(bounds);throw error;}
    districts=discoverIndexedDistricts(index.districts,{...selected,radius:selected.lodRadius??selected.radius},!!selected.scriptView||standalone.length>0);
    if(selected.scriptView){
      const remote=discoverIndexedDistricts(index.districts,{...selected.scriptView,radius:selected.scriptView.lodRadius??selected.scriptView.radius,
       interior:selected.interior,includeCollisionBounds:selected.includeCollisionBounds},true);
      districts=[...new Set([...districts,...remote])];
    }
    if(!districts.length&&!standalone.length)throw new NoDistrictOverlapError();
  }else districts=[region.district,...(region.neighbors??[])];
  if(!discover)for(const district of districts)required(`ide/${district}.ide`);
  const scoped=associationsFor(districts);
  const source=(district:string)=>{
    const staticPlacementFile=required(`ipl/${district}.ipl`);
    let indices=districtStreams.get(staticPlacementFile);
    if(!indices){indices=relatedIplEntries(staticPlacementFile.name,entries);districtStreams.set(staticPlacementFile,indices);}
    const streams=indices.map(i=>({...entries[i]}));
    return streams.length?{file,staticPlacementFile,placementEntry:streams[0],additionalPlacementEntries:streams.slice(1)}:{file,placementFile:staticPlacementFile};
  };
  // A static sunny row appropriate to this preset; not native weather scheduling.
  const weather=region.district.startsWith('SF/')?5:region.district.startsWith('vegas/')?10:region.id==='verdant-meadows'?18:region.district.startsWith('country/')?14:1;
  const environment:SceneEnvironmentFiles={surfaceInfo:byPath.get(SCENE_FILES.surfaceInfo),surfaceAudio:byPath.get(SCENE_FILES.surfaceAudio),
    lighting:byPath.get(SCENE_FILES.lighting)??byPath.get(FALLBACK_LIGHTING),water:byPath.get(SCENE_FILES.water),particle:byPath.get(SCENE_FILES.particle),weather};
  const vegetation=selectNativeVegetationFiles(byPath);if(vegetation)environment.vegetation=vegetation;
  const body=PLAYER_FILES.map(path=>byPath.get(path)),animations=byPath.get(PLAYER_ANIMATIONS);
  if(animations&&body.every((file):file is File=>!!file))environment.player={body,animations};
  const bankLookup=byPath.get(FOOTSTEP_FILES.bankLookup),packageLookup=byPath.get(FOOTSTEP_FILES.packageLookup),feet=byPath.get(FOOTSTEP_FILES.feet);
  if(bankLookup&&packageLookup&&feet)environment.footsteps={bankLookup,packageLookup,feet};
  const [primary,...additionalDistricts]=[...districts.map(source),...standalone];
  textureParents??=[...mergeIdeParents(parentRecords)];
  return {...primary,sourceDistricts:districts,modelFiles:modelFiles.length?modelFiles.slice():undefined,textureFiles:textureFiles.length?textureFiles.slice():undefined,additionalCollisionFiles:additionalCollisionFiles.length?additionalCollisionFiles.slice():undefined,additionalDistricts,associations:scoped.map(definition=>({...definition})),parents:textureParents.map(([child,parent])=>[child,parent]),interior:selected.interior??0,allArchiveCollisions:true,environment,region:selected};
  };
  // Basename-only source references cannot distinguish duplicate external IPL
  // filenames in different directories. Such folders still load without reuse.
  const placementNames=[...byPath].filter(([path])=>path.startsWith('ipl/')&&path.endsWith('.ipl')).map(([,file])=>file.name.toLowerCase());
  const datasetIdentity=new Set(placementNames).size===placementNames.length?crypto.randomUUID():undefined;
  /** Starts building the district index before the first request needs it; a failure is left for plan() to report. */
  const prepareIndex=(bounds:boolean)=>{const pending=districtIndex(bounds);pending.catch(()=>{if(indexes.get(bounds)===pending)indexes.delete(bounds);});};
  return {plan,prepareIndex,datasetIdentity,ideRecords,interiorBounds:async()=>collectInteriorBounds((await districtIndex(true)).districts),
    permanentObjects:async()=>(await districtIndex(true)).permanentObjects,get indexBuilds(){return indexBuilds;}};
}
export async function planWorldFolder(files:WorldFolderFile[],regionId:string,selection?:SceneRegion,discover=false){
 selectRegion(regionId,selection);
 return (await prepareWorldFolder(files)).plan(regionId,selection,discover);
}
import {collectInteriorBounds} from './scriptSceneArea';
