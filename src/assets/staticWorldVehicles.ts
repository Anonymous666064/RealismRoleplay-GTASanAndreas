import {readPopulationCycle,preparePopulationCycle,populationCycleAt,populationCarModels} from './populationCycle';
import {readCarGroups,resolveCarGroups} from './carGroups';
import {indexFlyingHandling} from './flyingHandling';
import type {openStaticWorld} from './staticWorldArchive';
import {readVehicleIde} from './vehicleIde';
import {readHandling} from './handling';
import {readCarColors} from './carColors';
import {readModel,ModelReadCache} from './readModel';
import {boxCollisionFallback,type ColModel} from './col';
import {readVehicleAnimGroups} from './vehicleAnimGroups';
import {decodeNamedTextures,type ModelTexture} from './modelTextures';
import {readTxd} from './txd';
import {firstTextureOf} from '../vehicle/nativeVehicleRemap';
import {generatePlateText,plateDesignForRegion,plateTextTexture} from '../vehicle/nativeCarPlates';
import {VehicleColourRotation} from '../vehicle/nativeVehicleColours';
import {requireAsset} from './binary';
import {readIdeAssociations} from './ide';
import {readCarMods,vehicleRemaps,vehicleUpgradePlace} from '../vehicle/nativeVehicleUpgrades';
type VehiclePartAsset=Pick<Awaited<ReturnType<typeof readModel>>,'model'|'textures'>;
/** Keep a small reuse window for unpinned upgrade models during repeated shop previews. */
const VEHICLE_PART_CACHE_SIZE=48;
/** Shared native asset catalog for every vehicle type. Physics preparation belongs to its type-specific controller. */
export async function openStaticWorldVehicles(source:Awaited<ReturnType<typeof openStaticWorld>>){
 const file=async(name:string)=>{const resource=source.manifest.resources.find(r=>r.path===`vehicles/${name}`);requireAsset(resource,`Missing native vehicle resource: ${name}`);return source.resource(resource!);};
 const [ide,handlingFile,colorsFile,shared,carGroupsFile,populationFile,carModsFile]=await Promise.all(['vehicles.ide','handling.cfg','carcols.dat','vehicle.txd','cargrp.dat','popcycle.dat','carmods.dat'].map(file));
 const definitions=readVehicleIde(await ide.text()).records,handling=readHandling(await handlingFile.text()),colors=readCarColors(await colorsFile.text());
 const carGroups=resolveCarGroups(readCarGroups(await carGroupsFile.text()),definitions);
 const rawPopulationCycle=readPopulationCycle(await populationFile.text()),populationCycle=preparePopulationCycle(rawPopulationCycle);
 const flyingHandling=indexFlyingHandling(handling.supplements);
 const cache=new ModelReadCache(source.file,source.entries,[shared]),entries=new Map(source.entries.map(e=>[e.name.toLowerCase(),e]));
 // CCustomCarPlateMgr::Initialise: the plate charset and the three platebacks from vehicle.txd; one plate text per model
 // (CVehicleModelInfo::SetCarCustomPlate), drawn with the CRT random like CGeneral::GetRandomNumber.
 const sharedBytes=new Uint8Array(await shared.arrayBuffer()),plateSet=decodeNamedTextures(['platecharset','plateback1','plateback2','plateback3','vehiclelightson128'],sharedBytes,undefined,['vehicle']);
 // CVehicleModelInfo::SetupCommonData: ms_pLightsOnTexture, the lit lamp that replaces vehiclelights128.
 const lightsOnTexture=plateSet.find(t=>t.name.toLowerCase()==='vehiclelightson128');
 const plateCharset=plateSet.find(t=>t.name.toLowerCase()==='platecharset');
 // Initialise (iOS 0x100377e94) sets linear filtering and clamp on all three platebacks.
 const plateBacks=[1,2,3].map(i=>plateSet.find(t=>t.name.toLowerCase()===`plateback${i}`)).map(back=>back&&{...back,name:'carpback',filter:2,addressU:3,addressV:3,sourceDictionary:undefined});
 const plateBackground=(region:number,design=0xff)=>plateBacks[design]??plateBacks[plateDesignForRegion(region)];
 // The model's default plate raster can be reused across every vehicle of that model. Custom plates belong to instances.
 const defaultPlates=new Map<number,{text:string;texture:ModelTexture}>();
 // CVehicleModelInfo::ChooseVehicleColour's per-model rotation, shared by every vehicle built from this catalog.
 const colourRotation=new VehicleColourRotation();
 // CVehicleModelInfo::LoadVehicleUpgrades: carmods.dat, its names resolved to veh_mods.ide's model ids.
 const upgrades=await (async()=>{
  const modsResource=source.manifest.resources.find(r=>r.path==='ide/veh_mods/veh_mods.ide');requireAsset(modsResource,'Missing native vehicle upgrade definitions.');
  const associations=readIdeAssociations(await (await source.resource(modsResource!)).text());
  const ids=new Map(associations.map(r=>[r.model.toLowerCase(),r.id] as const));
  const parts=new Map(associations.map(r=>[r.id,{name:r.model.toLowerCase(),dictionary:r.dictionary.toLowerCase(),place:vehicleUpgradePlace(r.model)}] as const));
  const carMods=readCarMods(await carModsFile.text());
  const links=new Map<number,number>();
  for(const [left,right] of carMods.links){
   const a=ids.get(left),b=ids.get(right);
   if(a!==undefined&&b!==undefined){links.set(a,b);links.set(b,a);}
  }
  const partAssets=new Map<number,{task:Promise<VehiclePartAsset>;asset?:VehiclePartAsset;required:boolean}>();
  const trimParts=()=>{
   for(const [id,part] of partAssets){
    if(partAssets.size<=VEHICLE_PART_CACHE_SIZE)break;
    if(part.asset&&!part.required)partAssets.delete(id);
   }
  };
  const partAsset=(id:number,required=false):Promise<VehiclePartAsset|undefined>=>{
   const cached=partAssets.get(id);
   if(cached){
    if(required)cached.required=true;
    partAssets.delete(id);partAssets.set(id,cached);
    return cached.task;
   }
   const part=parts.get(id),entry=part&&entries.get(`${part.name}.dff`);
   if(!part||!entry)return Promise.resolve(undefined);
   const dictionary=part.dictionary;
   const request=dictionary==='vehicle'?{file:source.file,entry,textureFile:shared}:{file:source.file,entry,textureEntry:entries.get(`${dictionary}.txd`),parents:[[dictionary,'vehicle']] as [string,string][]};
   const task=readModel(request,cache).then(({model,textures})=>{
    const asset={model,textures};record.asset=asset;trimParts();return asset;
   }).catch(error=>{
    partAssets.delete(id);throw error;
   });
   const record:{task:Promise<VehiclePartAsset>;asset?:VehiclePartAsset;required:boolean}={task,required};
   partAssets.set(id,record);
   return task;
  };
  const remaps=vehicleRemaps(source.entries.map(e=>e.name),new Set(definitions.filter(d=>d.id>=400&&d.id<=630).map(d=>d.model.toLowerCase())));
  const remapTextures=new Map<string,Promise<ModelTexture|undefined>>();
  return {carMods,
   partAsset,
   loadedPart:(id:number)=>partAssets.get(id)?.asset,
   releasePart:(id:number)=>{
    const cached=partAssets.get(id);if(cached)cached.required=false;
    trimParts();
   },
   linkedPart:(id:number)=>links.get(id),
   /** A paintjob's texture: CVehicle::PreRender's GetFirstTexture of the remap dictionary, read once. */
   remapTexture:(name:string)=>{
    const key=name.toLowerCase();let found=remapTextures.get(key);
    if(!found){
     const entry=entries.get(`${key}.txd`);
     found=entry?cache.dictionary(entry).then(bytes=>{
      const natives=cache.decode.dictionaries.get(bytes)??readTxd(bytes);cache.decode.dictionaries.set(bytes,natives);
      const first=firstTextureOf(natives);return first?decodeNamedTextures([first.name],bytes,cache.decode,[key])[0]:undefined;
     }):Promise.resolve(undefined);
     remapTextures.set(key,found);
    }
    return found;
   },
   /** An upgrade's model id by name (CModelInfo::GetModelInfo), and back. */
   idOf:(name:string)=>ids.get(name.toLowerCase()),
   nameOf:(id:number)=>parts.get(id)?.name,
   /** CAtomicModelInfo's CarMod and bUsesVehDummy for an upgrade's model id. */
   placeOf:(id:number)=>parts.get(id)?.place,
   /** CVehicleModelInfo::m_anUpgrades of a vehicle model by name: the upgrades' model ids. */
   upgradesOf:(model:string)=>(carMods.mods.get(model.toLowerCase())??[]).map(name=>ids.get(name)).filter((id):id is number=>id!==undefined),
   /** CVehicleModelInfo::m_anRemapTxds of a vehicle model by name: its paintjobs' texture dictionaries. */
   remapsOf:(model:string)=>remaps.get(model.toLowerCase())??[]};
 })();
 const pendingVehicleModels=new Map<number,number>();
 const readVehicleModel=(vehicle:(typeof definitions)[number],geometryOnly=false)=>{
  const entry=entries.get(`${vehicle.model.toLowerCase()}.dff`),textureEntry=entries.get(`${vehicle.dictionary.toLowerCase()}.txd`);
  requireAsset(entry&&textureEntry,`Missing vehicle model or dictionary: ${vehicle.model}`);
  const id=vehicle.id;
  pendingVehicleModels.set(id,(pendingVehicleModels.get(id)??0)+1);
  return readModel({file:source.file,entry,textureEntry:geometryOnly?undefined:textureEntry,parents:[[vehicle.dictionary.toLowerCase(),'vehicle']]},cache).finally(()=>{
   const left=(pendingVehicleModels.get(id)??1)-1;
   if(left)pendingVehicleModels.set(id,left);else pendingVehicleModels.delete(id);
  });
 };
 // A traffic candidate only needs dimensions. Share in-flight geometry reads and
 // keep just the small bounds record after the model has been inspected.
 const boxes=new Map<number,Promise<ColModel['bounds']>>();
 function vehicleCollision(name:string,asset:Awaited<ReturnType<typeof readVehicleModel>>){
  if(asset.collision)return asset.collision;
  const positions=asset.model.geometries.flatMap(g=>[...g.positions]);
  return boxCollisionFallback(name,new Float32Array(positions));
 }
 const retainedModels=new Map<number,{read:ReturnType<typeof readVehicleModel>;owners:Set<object|undefined>;ready:boolean}>();
 return {definitions,handling,colors,flyingHandling,carGroups,colourRotation,lightsOnTexture,plateBackground,upgrades,rawPopulationCycle,populationCycle,populationCarModelsAt(zoneType:number,day:number,hour:number){return populationCarModels(populationCycleAt(populationCycle,zoneType,day,hour),carGroups);},
 pendingVehicleModels:()=>pendingVehicleModels.size,
 collisionBounds(modelId:number){
  const known=boxes.get(modelId);if(known)return known;
  const vehicle=definitions.find(v=>v.id===modelId);requireAsset(vehicle,'Unknown vehicle model.');
  const task=(retainedModels.get(modelId)?.read??readVehicleModel(vehicle,true))
   .then(asset=>vehicleCollision(vehicle.model,asset).bounds);
  boxes.set(modelId,task);
  void task.catch(()=>{if(boxes.get(modelId)===task)boxes.delete(modelId);});
  return task;
 },
 retainedModelReady:(modelId:number)=>retainedModels.get(modelId)?.ready===true,
 retainModel(modelId:number,owner?:object){
  const cached=retainedModels.get(modelId);
  if(cached){cached.owners.add(owner);return cached.read;}
  const vehicle=definitions.find(v=>v.id===modelId);requireAsset(vehicle,'Vehicle ID is missing.');
  const pending=readVehicleModel(vehicle!),entry={read:pending,owners:new Set([owner]),ready:false};
  retainedModels.set(modelId,entry);
  void pending.then(()=>{entry.ready=true;},()=>{
   if(retainedModels.get(modelId)===entry)retainedModels.delete(modelId);
  });
  return pending;
 },
 releaseModel(modelId:number,owner?:object){
  const cached=retainedModels.get(modelId);
  if(cached?.owners.delete(owner)&&!cached.owners.size)retainedModels.delete(modelId);
 },
 setPlateText(asset:{plate?:{text:string;design:number};textures?:ModelTexture[]},text:string){
  if(!plateCharset||!asset.plate||!asset.textures||asset.plate.text===text)return;
  const texture=plateTextTexture(text,plateCharset);
  asset.textures=asset.textures.map(t=>t.name==='carplate'?texture:t);
  asset.plate={...asset.plate,text};
 },
 async load(modelId:number,options:{plateRegion?:number}={}){
  const matches=definitions.filter(v=>v.id===modelId);requireAsset(matches.length===1,'Vehicle ID is missing or ambiguous.');const vehicle=matches[0];
  const flight=flyingHandling.get(vehicle.handling);if(vehicle.type==='plane'||vehicle.type==='heli')requireAsset(flight,`Unresolved flying handling: ${vehicle.handling}`);
  const retained=retainedModels.get(modelId)?.read,original=await (retained??readVehicleModel(vehicle));
  // Car setup mutates model geometry and plate textures; keep the streamed copy pristine.
  const asset=retained?{...original,model:structuredClone(original.model)}:original;
  let plate:{text:string;design:number}|undefined;
  if(plateCharset&&asset.textures.some(t=>t.name.toLowerCase()==='carplate')){
   let standard=defaultPlates.get(modelId);
   if(!standard){
    const text=generatePlateText(Math.random)!;
    standard={text,texture:plateTextTexture(text,plateCharset)};defaultPlates.set(modelId,standard);
   }
   const design=plateDesignForRegion(options.plateRegion??0),back=plateBacks[design],foreground=standard.texture;
   asset.textures=asset.textures.map(t=>t.name.toLowerCase()==='carplate'?foreground:t.name.toLowerCase()==='carpback'&&back?back:t);
   plate={text:standard.text,design};
  }
  const names=new Set(asset.textures.map(t=>t.name.toLowerCase()));
  const missingTextures=[...new Set(asset.model.geometries.flatMap(g=>g.materials.map(m=>m.texture).filter(n=>n&&!names.has(n.toLowerCase()))))];
  const records=handling.records.filter(record=>record.name===vehicle.handling);requireAsset(records.length===1,`Unresolved vehicle handling association: ${vehicle.handling}`);
  // Corrupt-depot repair: a vehicle whose COL entry was skipped gets a box
  // fallback from its (repaired) model geometry instead of failing the load.
  const collision=vehicleCollision(vehicle.model,asset);
  if(!boxes.has(modelId))boxes.set(modelId,Promise.resolve(collision.bounds));
  const repaired=asset.collision?[]:[`Synthesized box collision for corrupt ${vehicle.model} collision data.`];
  // CPlane::ProcessFlyingCarStuff flies the Hydra's hover on the Hunter's flying handling (iOS 0x100469e9c).
  const vtolFlyingHandling=modelId===520?flyingHandling.get('HUNTER'):undefined;
  return {...asset,plate,collision,repaired,vehicle,handling:records[0],flyingHandling:flight,vtolFlyingHandling,animGroup:readVehicleAnimGroups(handling.supplements).get(records[0].values.animationGroup),supplements:handling.supplements.filter(row=>row.tokens[0]===vehicle.handling),missingTextures};
 }};
}
