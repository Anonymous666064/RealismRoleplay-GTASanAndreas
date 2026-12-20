import {nativeWeaponInfo,nativeWeaponReloadMs} from '../weapons/weaponData';
import {openStaticWorld} from './staticWorldArchive';
import {readModel,ModelReadCache} from './readModel';
import {resolveTrackBones} from './ifp';
import {readPedAnimGroups,pedLocomotion} from './pedAnimGroups';
import {readPedsIde,readPedGroups,readPedStats,readPopcycleGroups,pedCanDriveClass} from './pedGroups';
import {openWeaponAssets} from '../weapons/assets';
import {worldPaths} from './worldPaths';
import {loadWorldAnimationBlock,loadWorldPedAnimations} from './worldPedAnimations';
import {DEFAULT_DECISION_MAKER_FILES,readDecisionMaker,readPedRelationships} from '../ped/nativeDecisionMaker';
import type {CharacterSource} from '../render/NativeCharacter';

/** Native civilian variety beyond the core trio: old and old-fat street models.
 * Turf gangs (Families/Ballas around Grove) spawn only as zone-weighted
 * parties through the gang roster, never in the civilian round-robin. */
const CIVILIAN_ROSTER=['bmydj','wmybmx','wfyri'] as const;
const EXTENDED_ROSTER=['omokung','wfost'] as const;
export interface PedLocomotionSpeeds {walk:number;run:number;sprint:number}
export interface PedDamageStats {attack:number;defend:number;temper:number;
 /** peds.ide ped type (CIVMALE, GANG1, DEALER, CRIMINAL...). */
 pedType?:string;
 /** In a business or casual-rich ped group (pedgrp.dat). */
 rich?:boolean;
 /** pedstats column K, the default decision maker: 0 group, 1 cop, 2 rand_norm, 3 rand_tough, 4 rand_weak. */
 decisionMaker:number;
 /** CPedStats::m_flags, which LoadPedStats fills from the shooting-rate column. */
 flags:number;
 /** pedstats heading change rate, degrees per frame. */
 headingChange:number}
type WorldSource=Awaited<ReturnType<typeof openStaticWorld>>;

async function readCivilianCatalog(source:WorldSource){
 const cache=new ModelReadCache(source.file,source.entries);
 const text=async(path:string)=>{const found=source.manifest.resources.find(r=>r.path===path);if(!found)throw new Error(`Missing ${path}.`);return await (await source.resource(found)).text();};
 const [pack,animGroupText,pedIdeText,pedGroupText,pedStatText,relationshipText]=await Promise.all([
  loadWorldPedAnimations(source),text('data/animgrp.dat'),text('data/peds.ide'),text('data/pedgrp.dat'),text('data/pedstats.dat'),text('data/ped.dat'),
 ]);
 // Native locomotion identity: animgrp.dat walkcycles via peds.ide anim groups
 // (gang1/gang2/swat/sexywoman/oldman/oldfatwoman, not just `man`), with gang
 // membership from pedgrp.dat for the turf pass. Speeds below come from each
 // variant's own root motion, so variant feet stop sliding.
 const animGroups=readPedAnimGroups(animGroupText),pedIde=readPedsIde(pedIdeText);
 const pedGroups=readPedGroups(pedGroupText),popcycleGroups=readPopcycleGroups(pedGroupText);
 const pedStats=readPedStats(pedStatText);
 const man=animGroups.get('man')!;
 // CDecisionMakerTypesFileLoader::LoadDefaultDecisionMaker's pedstats decision makers, when published; without them the
 // peds keep the authored responses. ped.dat's acquaintances pick each decision's chance column.
 const decisionDirectory='data/decision/allowed/';
 const decisionFiles=source.manifest.resources.filter(resource=>resource.path.startsWith(decisionDirectory)&&/\.(ped|grp)$/i.test(resource.path));
 const decisionTables=new Map(await Promise.all(decisionFiles.map(async resource=>{
  const name=resource.path.slice(decisionDirectory.length).toLowerCase();
  return [name,readDecisionMaker(await (await source.resource(resource)).text())] as const;
 })));
 const decisionMakerFile=(name:string)=>decisionTables.get(name.toLowerCase());
 const decisionMakers=DEFAULT_DECISION_MAKER_FILES.map(decisionMakerFile);
 const acquaintances=readPedRelationships(relationshipText);
 // CPedStats::GetPedStatType gives STAT_SENSIBLE_GUY for a name pedstats.dat does not list.
 const statsFor=(name:string):PedDamageStats=>{const stat=pedStats.get(pedIde.get(name.toLowerCase())?.stat??'')??pedStats.get('STAT_SENSIBLE_GUY');const pedType=pedIde.get(name.toLowerCase())?.pedType,rich=pedGroups.rich.has(name.toLowerCase());return stat?{attack:stat.attack,defend:stat.defend,temper:stat.temper,decisionMaker:stat.decisionMaker,flags:stat.shootingRate,headingChange:stat.headingChange,pedType,rich}:{attack:1,defend:1,temper:50,decisionMaker:2,flags:40,headingChange:7.5,pedType,rich};};
 const locomotionFor=(name:string)=>pedLocomotion(pack,animGroups.get(pedIde.get(name)?.animGroup??'man')??man);
 /** A walkcycle's moves by its animgrp.dat name, for a ped a script gives another group; nothing for one ped.ifp
  * cannot play (the player's and the ones in other blocks). */
 const walkcycleLocomotion=(group:string)=>{const cycle=animGroups.get(group.toLowerCase());if(!cycle)return undefined;try{return pedLocomotion(pack,cycle);}catch{return undefined;}};
 // HANDSUP, HANDSCOWER and a few other ped.ifp clips carry name-only tracks.
 const animations=Object.fromEntries(pack.animations.map(clip=>{let resolved=clip;try{resolved=resolveTrackBones(clip,pack);}catch{/* left as is; binding it reports the bone */}return [clip.name.toLowerCase(),resolved];}));
 for(const name of ['fighta_1','ko_skid_front','getup_front'])if(!animations[name])throw new Error(`Missing native interaction animation: ${name}.`);
 /** CTaskSimpleDuck's ped.ifp clips, WEAPON_crouch standing and GunCrouchFwd moving, for a ped a script ducks. */
 const rootTrack=(clip:import('./ifp').NativeAnimation|undefined)=>clip?.tracks.findIndex(t=>t.boneId===0&&!!t.translations&&t.times.length>0)??-1;
 const crouchWalk=animations['guncrouchfwd'],crouchTrack=rootTrack(crouchWalk);
 const crouch=animations['weapon_crouch']&&crouchWalk&&crouchTrack>=0?{crouchIdle:{clip:animations['weapon_crouch']},crouchWalk:{clip:crouchWalk,track:crouchTrack}}:{};
 // CTaskSimpleUseGun::SetMoveAnim & CTaskSimpleGunControl: GUN_STAND, GANG_GUNSTAND and GunMove_FWD/BWD/L/R so armed
 // NPCs adopt the native shooting stances (especially two-handed rifles/MP5s/shotguns/cop pistols whose partial fire
 // clips are authored on top of GUN_STAND's rotated pelvis).
 const gunFwd=animations['gunmove_fwd'],gunBwd=animations['gunmove_bwd'],gunL=animations['gunmove_l'],gunR=animations['gunmove_r'];
 const gunTracks=[rootTrack(gunFwd),rootTrack(gunBwd),rootTrack(gunL),rootTrack(gunR)];
 const gunStance=animations['gun_stand']&&gunFwd&&gunBwd&&gunL&&gunR&&gunTracks.every(t=>t>=0)?{
  gunStand:{clip:animations['gun_stand']},...(animations['gang_gunstand']?{gangGunStand:{clip:animations['gang_gunstand']}}:{}),
  gunMoveFwd:{clip:gunFwd,track:gunTracks[0]},gunMoveBwd:{clip:gunBwd,track:gunTracks[1]},gunMoveL:{clip:gunL,track:gunTracks[2]},gunMoveR:{clip:gunR,track:gunTracks[3]},
 }:{};
 const hasModel=(name:string)=>!!source.entry(`${name}.dff`)&&!!source.entry(`${name}.txd`);
 const loadModel=async(name:string)=>{
  const entry=source.entry(`${name}.dff`),textureEntry=source.entry(`${name}.txd`);
  if(!entry||!textureEntry)throw new Error(`Missing civilian ${name}.`);
  const asset=await readModel({file:source.file,entry,textureEntry},cache);
  const loco=locomotionFor(name);
  return {source:{model:asset.model,textures:asset.textures,convention:'san-andreas-ped',clip:loco.walk.clip,track:loco.walk.track!,idle:loco.idle,run:loco.run,sprint:loco.sprint,...crouch,...gunStance} as CharacterSource,speeds:loco.speeds,stats:statsFor(name)};
 };
 // Turf and age variety beyond the core trio; absent archive entries are
 // skipped so an incomplete pack still yields the required roster.
 const modelNames=[...CIVILIAN_ROSTER,...EXTENDED_ROSTER.filter(hasModel)];
 const roster=await Promise.all(modelNames.map(loadModel));
 const resident=new Map<string,Awaited<ReturnType<typeof loadModel>>>(modelNames.map((name,index)=>[name,roster[index]]));
 const models=roster.map(model=>model.source),modelSpeeds=roster.map(model=>model.speeds),modelStats=roster.map(model=>model.stats);
 const characters=new Map<string,ReturnType<typeof loadModel>>();
 const pendingCharacters=new Set<ReturnType<typeof loadModel>>();
 const decoded=new WeakMap<ReturnType<typeof loadModel>,Awaited<ReturnType<typeof loadModel>>>();
 /** Decoded ped models by name, most recently used last; keep the 32 most recently used. */
 const CHARACTER_CACHE=32;
 // Pinned reads live outside the ambient LRU. A busy street cannot evict
 // a pending script actor, and cancelling a load never pins its eventual result.
 const pinned=new Map<string,{read:ReturnType<typeof loadModel>;owners:Set<object|undefined>}>();
 const cacheCharacter=(key:string,read:ReturnType<typeof loadModel>)=>{
  characters.set(key,read);
  if(characters.size>CHARACTER_CACHE)characters.delete(characters.keys().next().value!);
 };
 const loadCharacter=(name:string)=>{
  // CModelInfo matches model names without case, and a script's own names are upper case, so the archive
  // lookup and the cache both work from the folded name rather than whatever case the caller had.
  const key=name.toLowerCase(),initial=resident.get(key);
  if(initial)return Promise.resolve(initial);
  const pin=pinned.get(key);if(pin)return pin.read;
  let promise=characters.get(key);
  if(promise){characters.delete(key);characters.set(key,promise);return promise;}
  promise=loadModel(key);cacheCharacter(key,promise);
  const pending=promise;
  pendingCharacters.add(pending);
  void pending.then(built=>{pendingCharacters.delete(pending);decoded.set(pending,built);},()=>{
   pendingCharacters.delete(pending);
   if(characters.get(key)===pending)characters.delete(key);
   if(pinned.get(key)?.read===pending)pinned.delete(key);
  });
  return promise;
 };
 const loadedCharacter=(name:string)=>{
  const key=name.toLowerCase(),pending=pinned.get(key)?.read??characters.get(key);
  return resident.get(key)??(pending&&decoded.get(pending));
 };
 const characterRequested=(name:string)=>{
  const key=name.toLowerCase();
  return resident.has(key)||pinned.has(key)||characters.has(key);
 };
 const character=(name:string)=>loadCharacter(name).then(built=>built.source);
 const retainCharacter=async(name:string,owner?:object)=>{
  const key=name.toLowerCase();if(resident.has(key))return;
  let pin=pinned.get(key);
  if(!pin){
   pin={read:loadCharacter(key),owners:new Set()};
   characters.delete(key);pinned.set(key,pin);
  }
  pin.owners.add(owner);
  await pin.read;
 };
 const releaseCharacter=(name:string,owner?:object)=>{
  const key=name.toLowerCase(),pin=pinned.get(key);
  if(!pin?.owners.delete(owner)||pin.owners.size)return;
  pinned.delete(key);
  // CREATE_CHAR can still be waiting for a seat when the script releases
  // the model. Let the same read serve it under the normal cache limit.
  cacheCharacter(key,pin.read);
 };
 const characterSpeeds=(name:string)=>loadCharacter(name).then(built=>built.speeds);
 const characterStats=(name:string)=>loadCharacter(name).then(built=>built.stats);
 /** Native anim group for a model (peds.ide), defaulting to `man`. */
 /** CModelInfo by id: the peds.ide model a ped model id names. */
 const modelNamesById=new Map([...pedIde.values()].map(def=>[def.id,def.model]));
 const pedModelName=(id:number)=>modelNamesById.get(id);
 const modelIdsByName=new Map([...pedIde.values()].map(def=>[def.model.toLowerCase(),def.id]));
 /** The peds.ide id of a model name, which is what GET_CHAR_MODEL hands a script. */
 const pedModelId=(name:string)=>modelIdsByName.get(name.toLowerCase());
 /** CPedModelInfo::m_nPedFlags' bit 0, from peds.ide: the model buys drugs. */
 const buysDrugs=(id:number)=>{const name=modelNamesById.get(id);return !!name&&((pedIde.get(name)?.flags??0)&1)===1;};
 const animGroupOf=(name:string)=>pedIde.get(name.toLowerCase())?.animGroup??'man';
 /** CPedModelInfo::CanPedDriveVehicleClass for a model and a vehicles.ide class name. */
 const canDrive=(name:string,vehicleClass:string|undefined)=>pedCanDriveClass(pedIde.get(name.toLowerCase()),vehicleClass);
 /** CPedModelInfo::m_nCarsCanDriveMask bit 0x1000: the model may be created on foot at attractors (ChooseCivilianOccupation's bOnlyOnFoots). */
 const onFoot=(name:string)=>(((pedIde.get(name.toLowerCase())?.drives??0)&0x1000)!==0);
 // The common partial clips for stealth kills, STEP attractors and gang conversations.
 const [knife,attractors,gangs,ghands]=await Promise.all(['knife','attractors','gangs','ghands'].map(block=>loadWorldAnimationBlock(source,block)));
 const stealth=Object.fromEntries((knife?.animations??[]).filter(clip=>/^kill_/i.test(clip.name)).map(clip=>[clip.name.toLowerCase(),clip]));
 const attractorClips=Object.fromEntries((attractors?.animations??[]).filter(clip=>/^stepsit_/i.test(clip.name)).map(clip=>[clip.name.toLowerCase(),clip]));
 const gangClips=Object.fromEntries([
  ...(gangs?.animations??[]).filter(clip=>/^(prtial_gngtlk|lean(?:in|idle|out)$)/i.test(clip.name)),
  ...(ghands?.animations??[]).filter(clip=>/^gsign[1-5](lh)?$/i.test(clip.name)).map(clip=>{
   try{return resolveTrackBones(clip,pack);}catch{return clip;}
  }),
 ].map(clip=>[clip.name.toLowerCase(),clip]));
 /** A clip from an animation block a script asked for (REQUEST_ANIMATION, then TASK_PLAY_ANIM's file and name):
  * PED is ped.ifp itself, and any other block is its own .ifp in the archive, with name-only tracks resolved through
  * ped.ifp's skeleton. Nothing when the block or the clip is missing. */
 const scriptAnimation=async(file:string,name:string)=>{
  const block=file.toLowerCase(),wanted=name.toLowerCase();
  if(block==='ped')return animations[wanted];
  const animationPack=await loadWorldAnimationBlock(source,block).catch(()=>undefined);
  const clip=animationPack?.animations.find(c=>c.name.toLowerCase()===wanted);
  if(!clip)return undefined;
  try{return resolveTrackBones(clip,pack);}catch{return clip;}
 };
 // CPopulation::IsSunbather: the BEACH_GUY and BEACH_GIRL pedstats.
 const sunbather=(name:string)=>/^STAT_BEACH_(GUY|GIRL)$/i.test(pedIde.get(name.toLowerCase())?.stat??'');
 const catalog={pedModelName,pedModelId,pedModelStats:statsFor,buysDrugs,sunbather,models,modelSpeeds,modelStats,character,loadedCharacter,characterRequested,pendingCharacterModels:()=>pendingCharacters.size,retainCharacter,releaseCharacter,characterSpeeds,characterStats,animGroupOf,walkcycles:animGroups,walkcycleLocomotion,modelNames,onFoot,gangs:pedGroups.gangs,dealers:pedGroups.dealers,popcycleGroups,hasModel,canDrive,decisionMakers,decisionMakerFile,acquaintances,animations,scriptAnimation,stealth,gangClips,attractorClips};
 return {catalog,loadCharacter};
}

type CivilianCatalog=Awaited<ReturnType<typeof readCivilianCatalog>>;
const civilianCatalogs=new WeakMap<WorldSource,Promise<CivilianCatalog>>();

async function readPoliceAssets(base:string,loadCharacter:CivilianCatalog['loadCharacter']){
 const [officer,weapons]=await Promise.all([loadCharacter('lapd1'),openWeaponAssets(base)]);
 const data=await weapons.weaponData();
 // CPed::GetWeaponSkill: a cop's pistol takes the COP row of weapon.dat; every other ped uses its skill row.
 const loadArmed=async(id:number,cop=false,skill=1)=>{
  const row=(skill>=0&&skill<=2?skill:1) as 0|1|2;
  const info=(cop?nativeWeaponInfo(data,id,3):undefined)??nativeWeaponInfo(data,id,row)??nativeWeaponInfo(data,id,1)!;
  return {...await weapons.load(id,info.animGroup,info.baseCombo),info,reloadSeconds:nativeWeaponReloadMs(data,info)/1000};
 };
 const weapon=await loadArmed(22,true),nightstick=await weapons.load(3,undefined,'BBALLBAT');
 const armed=new Map<number,ReturnType<typeof loadArmed>>();
 const armedWith=(id:number,cop=false,skill=1)=>{
  const key=cop&&id===22?-id:skill===1?id:id+1000*(skill+1);
  let pending=armed.get(key);
  if(!pending){pending=loadArmed(id,cop,skill);armed.set(key,pending);}
  return pending;
 };
 return {officer:officer.source,officerSpeeds:officer.speeds,officerStats:officer.stats,weapon,nightstick,armedWith};
}

/** The models and clips can be used by both pedestrians and occupants. Each caller has its own path neighborhood. */
export async function openWorldPedestrians(base:string,includePolice=false){
 const source=await openStaticWorld(base);
 let pending=civilianCatalogs.get(source);
 if(!pending){
  const load=readCivilianCatalog(source);
  civilianCatalogs.set(source,load);
  void load.catch(()=>civilianCatalogs.delete(source));
  pending=load;
 }
 const {catalog,loadCharacter}=await pending;
 const police=includePolice?await readPoliceAssets(base,loadCharacter):undefined;
 return {
  ...catalog,officer:police?.officer,officerSpeeds:police?.officerSpeeds,officerStats:police?.officerStats,
  weapon:police?.weapon,nightstick:police?.nightstick,
  armedWith:police?.armedWith??(()=>{throw new Error('Police weapons are unavailable.');}),
  ...worldPaths(source),
 };
}
