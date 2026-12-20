import {pickPopulationGroup} from '../assets/populationCycle';
import {POPULATION_THEME_MODELS,type PopulationTheme} from './nativeCheats';

/** CStreaming::StreamZoneModels and CPopCycle::PickPedMIToStreamInForCurrentZone (gta-reversed ead3051), the
 * civilian roster the original keeps resident for the zone the player is in: eight ped model slots filled from the
 * popcycle groups active for the zone type and hour (each group's weight is its popcycle percentage), every group
 * cycled round-robin (`ms_NextPedToLoadFromGroup`), a model never loaded twice; the roster is rebuilt when the zone
 * type changes (at least four models). A timed load fills an empty slot until
 * all eight are occupied, then replaces the first unreferenced model.
 * `CPopulation::ChooseCivilianOccupation` then checks each eligible model's reference count against its slot index. */
export interface PedZoneGroups {
 /** Popcycle zone type (0-19) and the player's city (0 Los Santos, 1 San Fierro, 2 Las Venturas). */
 zoneType:number;city:0|1|2;
 /** The eighteen popcycle group percentages for the zone type, week type and hour. */
 groups:readonly number[];
 /** INITIAL SET_ZONE_POPULATION_RACE mask (bit 0 black, 1 white, 2 oriental, 3 hispanic); every race when absent. */
 races?:number;
}
/** CPopulation::FindPedRaceFromName: the first of the model name's two leading letters that names a race
 * (B black 1, W white 2, O or I oriental 3, H hispanic 4), else the default 0, which every zone accepts. */
export function pedRace(name:string){
 for(let i=0;i<2&&i<name.length;i++){
  switch(name[i].toUpperCase()){case 'B':return 1;case 'H':return 4;case 'O':case 'I':return 3;case 'W':return 2;}
 }
 return 0;
}
/** CPopCycle::IsRaceAllowedInCurrentZone against the zone's race mask. */
export function raceAllowed(name:string,races:number|undefined){
 const race=pedRace(name);
 return race===0||races===undefined||(races&(1<<(race-1)))!==0;
}
export const TOTAL_LOADED_PEDS=8,PED_STREAM_INTERVAL_FRAMES=300;
const interiorDoorModels:ReadonlyMap<string,readonly string[]>=new Map([
 ['bar1',['bfyri','ofyst','wfyst','wmyst','bmyri','bmyst','omost','omyst']],
 ['strip2',['sbfystr','swfystr']],
 ['lastrip',['vwfyst1','vbfyst2','vhfyst3']],
 ['mafcas',['bfori','hfyri','omyri','wmyri','ofyst','vhmyelv','wmost','bmori']],
 ['tricas',['bfyri','bmyri','hfori','hmori','wmori','wfyri','omost','vbmyelv']],
]);
const interiorOnlyModels=new Set([...interiorDoorModels.get('strip2')!,...interiorDoorModels.get('lastrip')!]);
export class ZonePedRoster {
 readonly slots:(string|undefined)[]=Array(TOTAL_LOADED_PEDS).fill(undefined);
 private zoneType=-1;private timer=0;private races:number|undefined;
 private nextPedToLoad:number[];
 /** `groupModels[group][city]` lists the model names of a popcycle group for a city (pedgrp.dat). */
 constructor(private groupModels:readonly (readonly (readonly string[])[])[],private random:()=>number=Math.random){this.nextPedToLoad=groupModels.map(()=>0);}
 get loaded(){return this.slots.filter((s):s is string=>!!s);}
 /** CPopCycle::PickPedMIToStreamInForCurrentZone: ten tries at a weighted group, cycling its models past the loaded ones. */
 private pick(zone:PedZoneGroups){
  for(let tries=0;tries<10;tries++){
   const group=pickPopulationGroup(zone.groups,this.random);if(group<0||!this.groupModels[group])continue;
   const models=this.groupModels[group][zone.city]??this.groupModels[group][0];if(!models?.length)continue;
   for(let p=0;p<models.length;p++){
    this.nextPedToLoad[group]=(this.nextPedToLoad[group]+1)%models.length;
    const name=models[this.nextPedToLoad[group]];
    if(!this.slots.includes(name)&&raceAllowed(name,zone.races))return name;
   }
  }
  return undefined;
 }
 /** One streaming update over `frames` game frames; `inUse` counts retained model references. */
 update(zone:PedZoneGroups|undefined,frames:number,inUse:(name:string)=>number){
  if(!zone)return;
  this.races=zone.races;
  if(zone.zoneType!==this.zoneType){
   const count=Math.max(this.loaded.length,4);
   this.slots.fill(undefined);this.zoneType=zone.zoneType;
   for(let i=0;i<Math.min(count,TOTAL_LOADED_PEDS);i++){const name=this.pick(zone);if(name)this.slots[i]=name;}
   this.timer=PED_STREAM_INTERVAL_FRAMES;return;
  }
  while(frames>0){
   // The source decrements a nonnegative timer without attempting a load on that frame.
   const wait=Math.min(frames,Math.max(0,this.timer+1));
   this.timer-=wait;frames-=wait;
   if(!frames)return;
   const empty=this.slots.indexOf(undefined);
   const slot=empty>=0?empty:this.slots.findIndex(s=>s!==undefined&&inUse(s)===0);
   if(slot<0)return;
   const name=this.pick(zone);
   frames--;
   if(!name)continue;
   this.slots[slot]=name;this.timer=PED_STREAM_INTERVAL_FRAMES;
  }
 }
 /** CPopCycle::PedIsAcceptableInCurrentZone: a resident model the zone's race mask admits. */
 acceptable(name:string){return raceAllowed(name,this.races);}
   /** StreamPedsIntoRandomSlots replaces or unloads all eight slots on activation. */
  applyPopulationTheme(theme:PopulationTheme){
   const models=POPULATION_THEME_MODELS[theme];
   for(let i=0;i<TOTAL_LOADED_PEDS;i++)this.slots[i]=models[i];
 }
 /** CEntryExit::RequestAmbientPeds: unlisted and trailing slots stay unchanged; only club models are removed on exit. */
 applyDoor(name:string,outside:boolean){
  if(outside){
   for(let i=0;i<this.slots.length;i++)if(interiorOnlyModels.has(this.slots[i]??''))this.slots[i]=undefined;
   return;
  }
  interiorDoorModels.get(name.toLowerCase())?.forEach((model,i)=>{this.slots[i]=model;});
 }
 /** Street, interior fallback and attractor calls all check seven slots without a fallback. */
 choose(inUse:(name:string)=>number,skip?:(name:string)=>boolean,checkRace=true){
  for(let i=0;i<TOTAL_LOADED_PEDS*7/8;i++){
   const name=this.slots[i];
   if(name&&(!checkRace||this.acceptable(name))&&!skip?.(name)&&inUse(name)===i)return name;
  }
  return undefined;
 }
}

export const GANG_STREAM_INTERVAL_FRAMES=550,GANG_MEMBER_CYCLE=21;
/** The gang half of CStreaming::StreamZoneModels: every gang with INITIAL strength in the player's zone keeps two of
 * its pedgrp.dat models resident, the pair at `CurrentGangMemberToLoad` and the next one. The
 * cursor advances (modulo 21) when the 550-frame countdown was already negative. */
export class GangPedRoster {
 /** Bit mask of gangs whose models are resident (`ms_loadedGangs`). */
 loaded=0;
 private current=0;private timer=0;
 /** `gangs[gang]` lists the pedgrp.dat models of gang 1 to 10 (index 0 to 9). */
 constructor(private gangs:readonly (readonly string[])[],private random:()=>number=Math.random){}
 /** The resident models of a gang; empty when the zone does not name it. */
 resident(gang:number){
  if(!(this.loaded&(1<<gang)))return [];
  const models=this.gangs[gang];if(!models?.length)return [];
  const n=models.length,first=models[this.current%n],second=models[(this.current+1)%n];
  return first===second?[first]:[first,second];
 }
 /** One streaming update over `frames` game frames for the gangs the zone needs (bit mask). */
 update(needed:number|undefined,frames:number){
  const loaded=this.loaded, current=this.current;
  if(needed!==undefined)this.loaded=needed&0x3ff;
  const wait=this.timer+1;
  if(frames<=wait)this.timer-=frames;
  else{
   const afterFirst=frames-wait-1,period=GANG_STREAM_INTERVAL_FRAMES+2;
   this.current=(this.current+1+Math.floor(afterFirst/period))%GANG_MEMBER_CYCLE;
   this.timer=GANG_STREAM_INTERVAL_FRAMES-afterFirst%period;
  }
  return loaded!==this.loaded||current!==this.current;
 }
 /** CGangs::ChooseGangPedModel and CCarCtrl::InitSequence: scan the group from a random slot in either direction. */
 choose(gang:number){
  const group=this.gangs[gang];
  const models=this.resident(gang);
  if(!group?.length||!models.length)return undefined;
  const start=Math.floor(this.random()*0x8000)%group.length;
  const direction=(Math.floor(this.random()*0x8000)&16)!==0?1:-1;
  for(let i=0;i<group.length;i++){
   const model=group[(start+direction*i+group.length)%group.length];
   if(models.includes(model))return model;
  }
  return undefined;
 }
}

/** cargrp.dat: the gang car groups follow the eighteen popcycle groups (POPCYCLE_CARGROUP_BALLAS = 18). */
export const GANG_CAR_GROUP_BASE=18;
/** The gang car half of CStreaming::StreamZoneModels (`ms_loadedGangCars`): every gang the zone names keeps one
 * random model of its cargrp.dat group resident until the zone drops the gang; CPopulation::PickGangCar hands that
 * model to gang traffic and drive-by cars. */
export class GangCarRoster {
 private models=new Map<number,number>();
 /** `carGroups[GANG_CAR_GROUP_BASE+gang].models` lists a gang's car models (resolved cargrp.dat). */
 constructor(private carGroups:readonly {models:readonly number[]}[],private random:()=>number=Math.random,private eligible:(model:number)=>boolean=()=>true){}
 /** Refresh the resident set for the gangs the zone needs (bit mask). */
 update(needed:number){
  for(const gang of [...this.models.keys()])if(!(needed&(1<<gang)))this.models.delete(gang);
  for(let gang=0;gang<10;gang++){
   if(!(needed&(1<<gang))||this.models.has(gang))continue;
   const pool=(this.carGroups[GANG_CAR_GROUP_BASE+gang]?.models??[]).filter(this.eligible);
   if(pool.length)this.models.set(gang,pool[Math.floor(this.random()*pool.length)]);
  }
 }
 /** The gang's resident car model, or undefined while the zone does not name the gang. */
 model(gang:number){return this.models.get(gang);}
 get loaded(){return [...this.models.entries()];}
}
