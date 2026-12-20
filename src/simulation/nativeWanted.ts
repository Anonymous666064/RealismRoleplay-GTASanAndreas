import {CHEATS} from './nativeCheats';
/** eCrimeType. */
export const CRIME={none:0,fireWeapon:1,damagedPed:2,damagedCop:3,damageCar:4,damageCopCar:5,carSteal:6,runRedLight:7,vehicleDamage:8,speeding:9,killPedWithCar:10,killCopPedWithCar:11,destroyHeli:12,setPedOnFire:13,setCopPedOnFire:14,setCarOnFire:15,destroyPlane:16,explosion:17,stabPed:18,stabCop:19,destroyVehicle:20,hitCar:21,aimGun:22} as const;
/** CWanted::ReportCrimeNow chaos multipliers; FIRE_WEAPON adds none. */
const CRIME_CHAOS:Record<number,number>={2:5,8:5,9:5,3:45,4:30,5:80,11:80,14:80,6:15,7:10,10:18,12:400,16:400,13:20,15:20,17:25,18:35,19:100,20:70,21:2,22:2};
/** CWanted::SetWantedLevel chaos for each star level. */
export const WANTED_CHAOS=[0,70,200,570,1220,2420,4620] as const;
/** CWanted::SetMaximumWantedLevel's chaos cap for each maximum. */
export const MAXIMUM_CHAOS=[0,115,365,875,1800,3500,6900] as const;
/** CVehicle::IsLawEnforcementVehicle model IDs. */
export const LAW_ENFORCEMENT_MODELS:ReadonlySet<number>=new Set([427,430,432,433,490,523,528,596,597,598,599,601]);
/** CCrime::FindImmediateDetectionRange. */
export function crimeDetectionRange(type:number){return type===CRIME.destroyHeli||type===CRIME.destroyPlane||type===CRIME.explosion?60:type===CRIME.destroyVehicle?30:14;}
/** A point in native coordinates (x east, y north, z up). */
export interface CrimePoint {x:number;y:number;z:number}
interface QueuedCrime {type:number;id:string;start:number;reported:boolean;dontCare:boolean;position?:CrimePoint}
export interface WantedDecayContext {
 countryside?:boolean;
 indoors?:boolean;
 /** The player's current ride is a law vehicle, plane or helicopter. */
 protectedRide?:boolean;
}
/** CWanted::ComputePursuitCopToDisplace: replace a strictly farther cop, but none within one unit. */
export function updatePursuitRoster<T>(roster:Set<T>,candidates:ReadonlyMap<T,number>,capacity:number,canJoin:(cop:T,distanceSq:number)=>boolean,onDisplaced?:(cop:T)=>void){
 for(const cop of roster)if(!candidates.has(cop))roster.delete(cop);
 let cutoff=-1,displaced:T|undefined;
 function findFarthest(){
  cutoff=1;
  for(const member of roster){
   const d=candidates.get(member)!;
   if(d>cutoff){displaced=member;cutoff=d;}
  }
 }
 while(roster.size>capacity){
  // The native eviction loop has no candidate if everyone is within one unit.
  // Still enforce the cap in that case, keeping the earliest admitted officers.
  findFarthest();
  if(cutoff>1){roster.delete(displaced!);onDisplaced?.(displaced!);}
  else for(const cop of [...roster].slice(capacity)){roster.delete(cop);onDisplaced?.(cop);}
 }
 // The most distant incumbent stays the same until a candidate actually joins.
 cutoff=-1;
 for(const [cop,distanceSq] of candidates){
  if(roster.has(cop)||!capacity)continue;
  if(roster.size===capacity){
   if(cutoff<0)findFarthest();
   if(cutoff<=Math.max(1,distanceSq))continue;
  }
  // WanderCop checks vacancy or displacement before it creates the speed-gated pursuit task.
  if(!canJoin(cop,distanceSq))continue;
  if(roster.size===capacity){roster.delete(displaced!);onDisplaced?.(displaced!);cutoff=-1;}
  roster.add(cop);
 }
}
/** CWanted and CCrime::ReportCrime. Time is in milliseconds of simulation time. */
export class NativeWanted {
 chaos=0;level=0;maxCopsInPursuit=0;maxCopCarsInPursuit=0;chanceOnRoadBlock=0;multiplier=1;
 /** CWanted::m_bPoliceBackOff (SET_POLICE_IGNORE_PLAYER), m_bPoliceBackOffGarage and m_bEverybodyBackOff
  * (MakePlayerSafe, SET_EVERYONE_IGNORE_PLAYER). Any of them is PoliceBackOff(): no cops, cop cars, roadblocks or
  * helicopters are wanted, though crimes still count. */
 policeBackOff=false;policeBackOffGarage=false;everybodyBackOff=false;
 get backOff(){return this.policeBackOff||this.policeBackOffGarage||this.everybodyBackOff;}
 forceSwat=false;forceFbi=false;forceArmy=false;
 /** CWanted::UseNewsHeliInAdditionToPolice, armed between air responses and cleared when a VCN Maverick blows up. */
 useNewsHeli=false;
 private storedBackOff=false;
 /** CWanted::MaximumWantedLevel and MaximumChaosLevel, the globals SET_MAX_WANTED_LEVEL sets (6 and 9200 at start). */
 maximumWantedLevel=6;maximumChaos=9200;lastLevelChange=0;
 /** CGangWars::GangWarFightingGoingOn, which zeroes the chaos a crime adds. */
 gangWarFighting:()=>boolean=()=>false;
 /** CCrime::ReportCrime's pCommitedby->GetPosition(): where the player stands as he commits a crime, which a queued
  * crime keeps (m_vecCoors) for its report. */
 crimePosition?:()=>CrimePoint;
 /** m_PoliceScannerAudioEntity.AddAudioEvent(AE_CRIME_COMMITTED, type, posn): ReportCrimeNow hands the scanner a crime
  * that raised the level, with where it was committed. */
 onLevelRaisedByCrime?:(type:number,position:CrimePoint|undefined)=>void;
 /** CGameLogic checks forbidden territories after passive decay, before processing queued crimes. */
 onPassiveDecay?:()=>void;
 private crimes:(QueuedCrime|undefined)[]=Array(16).fill(undefined);
 private lastDecreased=0;private now=0;
 /** CStats for stars attained/evaded (131/132) and longest/last five-star chases (51/52).
  * IncrementStat ignores the drops' negative amounts. */
 stats?:{increment(stat:number,value:number):void;setNewRecord(stat:number,value:number):void;set(stat:number,value:number):void};
 private chase?:{seconds:number;counter:number};
 /** m_nChaosLevelBeforeParole, m_nWantedLevelBeforeParole and m_nTimeOfParole: for 20 s after going on parole a new
  * crime brings the old chaos back, and a level that must not drop brings the old level back. */
 chaosBeforeParole=0;levelBeforeParole=0;private timeOfParole=0;
 /** CWanted::ClearWantedLevelAndGoOnParole (0x5625A0), used by resprays, new clothes and haircuts: the level and chaos
  * are cleared directly (the pursuit sizes wait for the next UpdateWantedLevel) and remembered. */
 goOnParole(){
  this.stats?.increment(132,this.level);
  this.chaosBeforeParole=this.chaos;this.levelBeforeParole=this.level;this.timeOfParole=this.now;
  this.chaos=0;this.level=0;
 }
 /** CWanted::UpdateWantedLevel. */
 updateWantedLevel(){
  this.chaos=Math.min(this.chaos,this.maximumChaos);const old=this.level;
  const rows:[number,number,number,number,number][]=[[4600,6,30,10,3],[2400,5,24,8,3],[1200,4,18,6,2],[550,3,12,4,2],[180,2,0,3,2],[50,1,0,1,1]];
  const row=rows.find(r=>this.chaos>=r[0]);
  if(row)this.stats?.increment(131,row[1]-old);else if(old===1)this.stats?.increment(132,1);
  [this.level,this.chanceOnRoadBlock,this.maxCopsInPursuit,this.maxCopCarsInPursuit]=row?[row[1],row[2],row[3],row[4]]:[0,0,0,0];
  if(old!==this.level)this.lastLevelChange=this.now;
  if(this.backOff){this.maxCopsInPursuit=0;this.maxCopCarsInPursuit=0;this.chanceOnRoadBlock=0;}
 }
 /** CWanted::SetMaximumWantedLevel (0x561E70). */
 setMaximumWantedLevel(level:number){this.maximumWantedLevel=level;this.maximumChaos=MAXIMUM_CHAOS[level];}
 /** CWanted::Reset / Initialise (0x562390), as RestorePlayerStuffDuringResurrection runs it: the level, chaos and
  * pursuit sizes, the parole memory, the back-off flags, the multiplier and the crime queue all go back to a new game's
  * (the SET_MAX_WANTED_LEVEL globals stay). */
 reset(){
  this.policeBackOff=this.policeBackOffGarage=this.everybodyBackOff=false;this.storedBackOff=false;
  this.forceSwat=this.forceFbi=this.forceArmy=false;
  this.useNewsHeli=false;
  this.chaos=0;this.level=0;this.chaosBeforeParole=0;this.levelBeforeParole=0;this.timeOfParole=0;this.lastDecreased=0;this.lastLevelChange=0;
  this.maxCopsInPursuit=0;this.maxCopCarsInPursuit=0;this.chanceOnRoadBlock=0;this.multiplier=1;this.chase=undefined;this.crimes.fill(undefined);
 }
 /** CWanted::SetWantedLevel: clears the crime queue. */
 /** CWanted::ClearQdCrimes, as a cutscene's load does. */
 clearQueuedCrimes(){this.crimes.fill(undefined);}
 setWantedLevel(level:number){if(CHEATS.isActive('neverWanted'))return;this.crimes.fill(undefined);this.chaos=WANTED_CHAOS[Math.max(0,Math.min(this.maximumWantedLevel,Math.floor(level)))];this.updateWantedLevel();}
 /** CWanted::SetWantedLevelNoDrop. */
 setWantedLevelNoDrop(level:number){if(this.level<this.levelBeforeParole)this.setWantedLevel(this.levelBeforeParole);if(level>this.level)this.setWantedLevel(level);}
 /** CWanted::AddCrimeToQ with the GTA III/VC return value: true when the crime is new or not yet reported. */
 private addCrimeToQ(type:number,id:string,reported:boolean,dontCare:boolean){
  const existing=this.crimes.find(c=>c&&c.type===type&&c.id===id);
  if(existing){if(existing.reported)return false;existing.reported=reported;return true;}
  const free=this.crimes.findIndex(c=>!c);if(free<0)return false;
  const point=this.crimePosition?.();
  this.crimes[free]={type,id,start:this.now,reported,dontCare,position:point&&{...point}};return true;
 }
 /** CWanted::ReportCrimeNow. */
 reportCrimeNow(type:number,dontCare:boolean,position=this.crimePosition?.()){
  if(CHEATS.isActive('neverWanted'))return false;
  let mul=this.gangWarFighting()?0:Math.max(Math.fround(this.multiplier),0);
  if(dontCare)mul=Math.fround(mul/3);
  mul=Math.fround(mul*(CRIME_CHAOS[type]??1));
  const before=this.level;
  if(type!==CRIME.none&&type!==CRIME.fireWeapon)this.chaos+=Math.trunc(mul);
  this.chaos=Math.max(this.chaos,this.chaosBeforeParole);
  this.updateWantedLevel();
  const raised=this.level>before;if(raised)this.onLevelRaisedByCrime?.(type,position);
  return raised;
 }
 /** CCrime::ReportCrime for a player crime. `presence(radius)` is CWanted::WorkOutPolicePresence around the player. */
 reportCrime(type:number,victim:string|undefined,presence:(radius:number)=>number,dontCare=false){
  if(type===CRIME.none)return;
  if(victim!==undefined&&this.multiplier>=0){
   if(presence(crimeDetectionRange(type))){if(this.addCrimeToQ(type,victim,true,dontCare))this.reportCrimeNow(type,dontCare);this.setWantedLevelNoDrop(1);}
   else this.addCrimeToQ(type,victim,false,dontCare);
  }
  if(type===CRIME.damagedCop)this.setWantedLevelNoDrop(1);
  if(type===CRIME.damageCopCar||type===CRIME.stabCop)this.setWantedLevelNoDrop(2);
 }
 /** CWanted::RegisterCrime_Immediately (0x6536A0): queued as reported and its chaos added at once. */
 registerCrimeImmediately(type:number,victim:string,dontCare=false){if(this.addCrimeToQ(type,victim,true,dontCare))this.reportCrimeNow(type,dontCare);}
 /** CWanted::RegisterCrime from CEventDamage::ReportCriminalEvent: queued without a witness check. */
 registerCrime(type:number,victim:string,dontCare=false){this.addCrimeToQ(type,victim,false,dontCare);}
 /** CWanted::Update (0x562C90), retail comparison in ReSA's Wanted33 bank. */
 update(dt:number,policeWithin18:boolean|(()=>boolean),{countryside=false,indoors=false,protectedRide=false}:WantedDecayContext={}){
  this.now+=dt*1000;
  if(this.storedBackOff!==this.backOff){this.storedBackOff=this.backOff;this.updateWantedLevel();}
  if(this.helisRequired===0)this.useNewsHeli=true;
  // The chase at five stars or more is timed in whole seconds; below five the best and last times are stored separately.
  if(this.level<5){if(this.chase){this.stats?.setNewRecord(51,this.chase.seconds);this.stats?.set(52,this.chase.seconds);this.chase=undefined;}}
  else{this.chase??={seconds:0,counter:this.now};if(this.now-this.chase.counter>1000){this.chase.seconds++;this.chase.counter=this.now;}}
  if(this.now-this.timeOfParole>20000){this.chaosBeforeParole=0;this.levelBeforeParole=0;}
  if(this.now-this.lastDecreased<=1000)return;
  if(protectedRide||this.level>1&&(!countryside||indoors))this.lastDecreased=this.now;
  else if(!(typeof policeWithin18==='function'?policeWithin18():policeWithin18)){
   this.lastDecreased=this.now;this.chaos=Math.max(0,this.chaos-(countryside?2:1));this.updateWantedLevel();
   this.onPassiveDecay?.();
  }
  // CWanted::UpdateCrimesQ.
  for(let i=0;i<this.crimes.length;i++){
   const crime=this.crimes[i];if(!crime)continue;
   if(this.now-crime.start>500&&!crime.reported){this.reportCrimeNow(crime.type,crime.dontCare,crime.position);crime.reported=true;}
   if(this.now>crime.start+10000)this.crimes[i]=undefined;
  }
 }
 /** CWanted::NumOfHelisRequired. */
 get helisRequired(){return this.backOff||this.level<=2?0:this.level===3?1:2;}
 snapshot(){return {chaos:this.chaos,level:this.level,maxCopsInPursuit:this.maxCopsInPursuit,maxCopCarsInPursuit:this.maxCopCarsInPursuit,chanceOnRoadBlock:this.chanceOnRoadBlock,queued:this.crimes.filter(Boolean).length};}
}
