import {ScmClock} from './ScmClock';
export {ScmClock} from './ScmClock';
import {ScmOnscreenTimer} from './ScmOnscreenTimer';
import {NativePlayerWheelStats} from '../simulation/nativeWheelStats';
import {ScmStuckCarCheck,ScmUpsideDownCarCheck} from './ScmCarChecks';
import {NativeAudioZones} from '../audio/nativeAudioZones';
import {requireAsset} from '../assets/binary';
import {ScmHelpMessage,ScmIntroRectangles,ScmIntroText,ScmMessages,STYLE_MIDDLE_SMALLER_HIGHER} from './ScmMessages';
import {ScmRadar} from './ScmRadar';
import {NativeRestart} from '../simulation/nativeRestart';
import type {ScmStuntJump} from '../assets/scmStuntJumps';
import {ScmCarGenerators} from './ScmCarGenerators';
import {ScmObjects} from './ScmObjects';
import {ScmZones} from './ScmZones';
import {ScmCamera} from './ScmCamera';
import {ScmFires} from './ScmFires';
import {ScmSearchlights} from './ScmSearchlights';
import {ScmScriptSpheres} from './ScmScriptSpheres';
import {ScmSetPieces} from './ScmSetPieces';
import {ScmPads} from './ScmPads';
import {ScmMenus} from './ScmMenus';
import {ScmCredits} from './ScmCredits';
import {ScmNodeSwitches} from './ScmNodeSwitches';
import {ScmStreamedScripts} from './ScmStreamedScripts';
import {ScmSequences} from './ScmSequences';
import {ScmVehicleRecordings} from './ScmVehicleRecordings';
import {ScmCutsceneTrack} from './ScmCutsceneTrack';
import type {CarRecordingPlaybackHost} from './carRecordingPlayback';
import {ScmModelRequests} from './ScmModelRequests';
import {ScmAnimBlocks} from './ScmAnimBlocks';
import {ScmPickups} from './ScmPickups';
import {ScmGarageMessage,ScmGarages} from './ScmGarages';
import {ScmShopping} from './ScmShopping';
import {ScmScriptBrains} from './ScmScriptBrains';
import {ScmCheats} from './ScmCheats';
import {ScmClothes} from './ScmClothes';
import {ScmCardDecks} from './ScmCardDecks';
import {ScmPlayerInfo} from './ScmPlayerInfo';
import {ScmMissionAudio} from './ScmMissionAudio';
import {ScmDecisionMakers} from './ScmDecisionMakers';
import {ScmConversations} from './ScmConversations';
import {CUTSCENE_NONE,ScmCutscene,ScmSpecialCharacters} from './ScmCutscene';
import {ScmCheckpoints} from './ScmCheckpoints';
import {NativeWanted} from '../simulation/nativeWanted';

/* Script-visible game state ported from the pinned gta-reversed checkout
 * (0076f9017b4aeef7433957ac2bd8b6988e9df166). Each class mirrors one native
 * static, without rendering, HUD messages or save serialization. */

const STAT_FIRST_UNUSED=82,STAT_FIRST_INT=120,STAT_FLOAT_COUNT=82,STAT_INT_COUNT=223;
const STAT_STAMINA=22,STAT_MUSCLE=23,STAT_GIRLFRIEND_RESPECT=65,STAT_CLOTHES_RESPECT=66,STAT_RESPECT=68;
/** eStats ids the script's own commands name. */
export const STAT_PROGRESS_MADE=0,STAT_MAX_HEALTH=24,STAT_TOTAL_RESPECT=64,STAT_MISSION_ATTEMPTS=146,STAT_MISSIONS_PASSED=147,STAT_CITY_UNLOCKED=181,STAT_FLYING_SKILL=223,STAT_RESPECT_MISSION=224,STAT_RESPECT_MISSION_TOTAL=228,
 STAT_CALORIES=245,STAT_RIOT_MISSION_ACCOMPLISHED=335;
export const STAT_PEOPLE_YOUVE_WASTED=121,STAT_CRIMINALS_KILLED_ON_VIGILANTE_MISSION=152,STAT_HIGHEST_VIGILANTE_MISSION_LEVEL=157,
 STAT_KILLS_SINCE_LAST_CHECKPOINT=176,STAT_TOTAL_LEGITIMATE_KILLS=177;
const RESPECT_UNSEEN=-99;
/** CStuntJumpManager::STUNT_JUMP_COUNT. */
const STUNT_JUMP_COUNT=256;
/** CStats::IsStatCapped (0x559630). */
const CAPPED_STATS=new Set([65,66,67,21,22,23,24,25,69,70,71,72,73,74,75,76,77,78,79,80,164,165,160,STAT_FLYING_SKILL,225,229,233,241,242,243,244,230]);

/** CStats value storage: StatTypesFloat[82] and StatTypesInt[223]. Stats at or
 * above FIRST_UNUSED_STAT but below FIRST_INT_STAT have no storage in PC 1.0. */
/** The player CStats::IncrementStat reads and heals for the food stats. */
export interface ScmStatsPlayer {
 body:{health:number};
 info:{readonly maxHealth:number};
 hunger:{hoursDidntEat:number};
}
const STAT_FASHION_BUDGET=14,STAT_FAT=21,STAT_ENERGY=165,STAT_LUNG_CAPACITY=225;
export const STAT_MONEY_SPENT_ON_PROPERTY=15;
/** STAT_COST_OF_PROPERTY_DAMAGED: the dollars of property the player wrecked. */
export const STAT_COST_OF_PROPERTY_DAMAGED=125;
export class ScmStats {
 player?:ScmStatsPlayer;
 /** CStats::DisplayScriptStatUpdateMessage, drawn by the host. */
 onUpdateMessage?:(increase:boolean,stat:number,value:number)=>void;
 readonly floats=new Float32Array(STAT_FLOAT_COUNT);
 readonly ints=new Int32Array(STAT_INT_COUNT);
 /** CDarkel records the victim by ePedType, including the Vigilante criminal override. */
 readonly pedsKilledOfThisType=new Int32Array(32);
 constructor(){
  // CStats::Init (0x55C0C0): only max health and stamina start non-zero.
  this.floats[STAT_MAX_HEALTH]=569;this.floats[STAT_STAMINA]=100;
 }
 /** Stats the host keeps elsewhere (the driving and weapon skills it persists), read and written through here so the
  * script and the game see one value; an int stat keeps its truncation. */
 private readonly bound=new Map<number,{get():number;set(value:number):void}>();
 bind(stat:number,store:{get():number;set(value:number):void}){this.check(stat);this.bound.set(stat,store);}
 private float(stat:number){const b=this.bound.get(stat);return b?Math.fround(b.get()):this.floats[stat];}
 private setFloat(stat:number,value:number){const b=this.bound.get(stat);if(b)b.set(Math.fround(value));else this.floats[stat]=value;}
 private int(stat:number){const b=this.bound.get(stat);return b?Math.trunc(b.get()):this.ints[stat-STAT_FIRST_INT];}
 private setInt(stat:number,value:number){const b=this.bound.get(stat);if(b)b.set(value);else this.ints[stat-STAT_FIRST_INT]=value;}
 private respectPrevious=RESPECT_UNSEEN;
 private respectThreshold=RESPECT_UNSEEN;
 /** CStats::UpdateRespectStat (PC 0x55BC50): round the native 24-bit arithmetic before comparing whole points. */
 updateRespect(money:number,territory:number,taggedPercent:number,maxRespect:boolean){
  const f=Math.fround;
  const missionShare=f(f(this.int(STAT_RESPECT_MISSION)*1000)/Math.max(1,this.int(STAT_RESPECT_MISSION_TOTAL)));
  const extraTerritory=Math.max(0,f(f(territory)-f(.2)));
  const street=f(this.float(STAT_RESPECT)*f(.4)),story=f(missionShare*f(.36));
  const dating=f(this.float(STAT_GIRLFRIEND_RESPECT)*f(.03)),turf=f(f(extraTerritory*1250)*f(.05));
  const partial=f(f(f(street+story)+dating)+turf);
  const cashShare=Math.min(1,f(money*f(1e-7)));
  const cashAndPartial=f(f(f(cashShare*1000)*f(.05))+partial);
  const muscle=f(this.float(STAT_MUSCLE)*f(.03)),clothes=f(this.float(STAT_CLOTHES_RESPECT)*f(.03));
  const tags=f((taggedPercent*10)*f(.05));
  const total=maxRespect?1000:Math.max(0,f(f(f(cashAndPartial+muscle)+clothes)+tags));
  const previous=this.respectPrevious,threshold=this.respectThreshold;
  if(Math.trunc(previous)===Math.trunc(total))return;
  this.set(STAT_TOTAL_RESPECT,total);
  this.respectPrevious=total;

  const increase=total>threshold||previous<2;
  if(previous!==RESPECT_UNSEEN&&threshold!==RESPECT_UNSEEN){
   const crossed=total>f(threshold+40)||total<f(threshold-40);
   if(crossed)this.respectThreshold=total;
   if(crossed||(increase?previous<2:total<2))this.onUpdateMessage?.(increase,STAT_TOTAL_RESPECT,total);
  }
  if(increase?total<previous:total>previous)this.respectThreshold=total;
 }
 static isFloat(stat:number){return stat<STAT_FIRST_UNUSED;}
 private check(stat:number){
  requireAsset(Number.isInteger(stat)&&stat>=0&&(stat<STAT_FIRST_UNUSED||stat>=STAT_FIRST_INT&&stat<STAT_FIRST_INT+STAT_INT_COUNT),`Stat ${stat} has no PC 1.0 storage.`);
 }
 /** CStats::GetStatValue (0x558E40): integers are returned through float. */
 get(stat:number){this.check(stat);return ScmStats.isFloat(stat)?this.float(stat):Math.fround(this.int(stat));}
 /** CStats::SetStatValue (0x55A070). CheckForStatsMessage is HUD-only. */
 set(stat:number,value:number){
  this.check(stat);requireAsset(Number.isFinite(value),'Stat values must be finite.');
  if(ScmStats.isFloat(stat))this.setFloat(stat,value);
  else{const truncated=Math.trunc(value);requireAsset(truncated>=-2147483648&&truncated<=2147483647,'Stat value overflows int32.');this.setInt(stat,truncated);}
 }
 /** UpdateStatsAddToHealth is a session counter. Only the earned stat is saved.
  * Keep the shipped AR_STATS defaults until the async configuration arrives. */
 foodHealthCredit=0;
 private foodHealthLimit=1000;
 private foodHealthIncrease=20;
 configureFood(values:readonly number[]){
  this.foodHealthLimit=Math.fround(values[58]??1000);
  this.foodHealthIncrease=Math.fround(values[11]??20);
 }
 /** Mobile IncrementStat (0x100260a24–0x100260bbc). Both meal types share
  * healing and hunger. Only calories convert the excess into fat. */
 private eat(calories:boolean,amount:number){
  const player=this.player;
  requireAsset(!!player,'Calorie and health stat increments need the player.');
  const {body,info,hunger}=player!;
  const f=Math.fround,health=f(body.health);
  // The script measures the missing health in whole points, before healing.
  const gap=Math.trunc(f(info.maxHealth-health));
  const restored=Math.min(gap,amount);
  hunger.hoursDidntEat=amount>=gap?0:Math.trunc(Math.max(0,Math.min(36,f(hunger.hoursDidntEat-f(amount/2)))));
  body.health=f(health+restored);
  this.foodHealthCredit=(this.foodHealthCredit+Math.max(0,Math.trunc(restored)))>>>0;
  if(f(this.foodHealthCredit)>this.foodHealthLimit){
   this.foodHealthCredit=0;
   const increase=this.foodHealthIncrease;
   this.increment(STAT_MAX_HEALTH,increase);
   if(increase>1&&this.get(STAT_MAX_HEALTH)<1000)this.onUpdateMessage?.(true,STAT_MAX_HEALTH,increase);
  }
  if(calories&&amount>gap)this.increment(STAT_FAT,f(amount-gap)/2);
 }
 /** CStats::IncrementStat (0x55C1B0). Nonpositive amounts have no effect. */
 increment(stat:number,value:number){
  requireAsset(Number.isFinite(value),'Stat increments must be finite.');
  if(value<=0)return;
  if(stat===STAT_CALORIES||stat===STAT_RIOT_MISSION_ACCOMPLISHED){
   this.eat(stat===STAT_CALORIES,Math.fround(value));return;
  }
  this.check(stat);
  if(ScmStats.isFloat(stat)){
   let next=this.float(stat)+value;
   if(ScmStats.isCapped(stat))next=Math.min(next,1000);
   this.setFloat(stat,next);this.reactOnIncrement(stat);return;
  }
  let next=this.int(stat)+Math.trunc(value);
  if(ScmStats.isCapped(stat))next=Math.min(next,1000);
  this.setInt(stat,next);this.reactOnIncrement(stat);
 }
 /** CStats::ProcessReactionStatsOnIncrement: stamina or lung capacity gained on a negative energy burns 23 fat;
  * energy raised past a thousand puts the rest on as fat. */
 private reactOnIncrement(stat:number){
  if(stat!==STAT_STAMINA&&stat!==STAT_ENERGY&&stat!==STAT_LUNG_CAPACITY)return;
  const energy=this.get(STAT_ENERGY);
  if(stat===STAT_STAMINA||stat===STAT_LUNG_CAPACITY){if(energy<0)this.set(STAT_FAT,Math.max(this.get(STAT_FAT)-23,0));return;}
  if(energy>1000)this.increment(STAT_FAT,energy-1000);
 }
 /** CStats::DecrementStat (0x55C2E0): nothing happens for a value at or below zero, and a stat never goes
  * below nothing. */
 decrement(stat:number,value:number){
  requireAsset(Number.isFinite(value),'Stat decrements must be finite.');
  if(value<=0)return;
  this.set(stat,Math.max(this.get(stat)-value,0));
  // CStats::ProcessReactionStatsOnDecrement: energy lowered while negative burns 23 fat.
  if(stat===STAT_ENERGY&&this.get(STAT_ENERGY)<0)this.decrement(STAT_FAT,23);
 }
 /** CStats::SetNewRecordStat (0x55C410): only raises the stored value. */
 setNewRecord(stat:number,value:number){if(this.get(stat)<value)this.set(stat,value);}
 /** CStats::RegisterFastestTime and RegisterBestPosition (iOS 0x100261010 and 0x1002610ec): a stat still at 0 takes
  * the value, otherwise it keeps the lower of the two. gta-reversed routes both through SetNewRecordStat, which keeps
  * the higher; the executable does not. CheckForStatsMessage is HUD-only. */
 registerLowest(stat:number,value:number){const current=this.get(stat);this.set(stat,current===0?value:Math.min(current,value));}
 static isCapped(stat:number){return CAPPED_STATS.has(stat);}
}

/** CWanted::SetMaximumWantedLevel (0x561E70) chaos table. */
const MAXIMUM_CHAOS=[0,115,365,875,1800,3500,6900];

interface PendingCustomPlate {text?:string;design?:number;spawn?:Promise<void>}

export class ScmGameState {
 readonly stats=new ScmStats();
 /** CPlayerInfo's two-wheel, wheelie and stoppie counters, which the host runs each frame (CPlayerInfo::Process). */
 readonly wheelStats=new NativePlayerWheelStats((stat,value)=>this.stats.setNewRecord(stat,value));
 readonly clock=new ScmClock();
 // CWanted static initialisers (Wanted.cpp 0x561E70 region): level 6, chaos 9200.
 maximumWantedLevel=6;maximumChaosLevel=9200;
 /** CTheScripts::UnknownDebugStuff, which the debug command counts and nothing reads. */
 debugStuff=0;
 /** How many times the script dressed the player away from a shop. */
 clothesGivenOutsideShop=0;
 /** CWeather forced/old/new types, as CWeather::Init leaves them (EXTRASUNNY_LA, nothing forced). The script's own
  * copy: the rendered weather is not handed over while INTRO cannot finish (docs/FIDELITY_AUDIT.md). */
 forcedWeather=-1;oldWeather=0;newWeather=0;
 /** CCamera::SetFadeColour (0x50BF00): 2,2,2 selects the splash-screen target. */
 fadeColour={red:0,green:0,blue:0};fadeTargetIsSplashScreen=false;
 /** CTheScripts statics. OnAMissionFlag is a ScriptSpace byte offset. */
 onAMissionFlag=0;failCurrentMission=0;alreadyRunningAMissionScript=false;
 /** SET_SCRIPT_COOP_GAME's byte (iOS 0x100724f30), cleared by CTheScripts::Init. */
 scriptCoopGame=false;
 /** Set by unreversed 042C/030D/0997 handlers; kept as plain totals. */
 totalNumberOfMissions=0;progressTotal=0;
 /** CHud::bScriptDontDisplayAreaName inverse. */
 displayAreaName=true;
 /** CHud::bScriptDontDisplayVehicleName, inverted (DISPLAY_CAR_NAMES). */
 displayVehicleName=true;
 /** CHud::bScriptDontDisplayRadar inverse. */
 displayRadar=true;
 /** CTheScripts::RadarZoomValue: 0, or what SET_RADAR_ZOOM takes off the on-foot radar range. */
 radarZoom=0;
 /** SET_AREA_NAME's text key, consumed when the script hands its HUD updates to the renderer. */
 areaName?:string;
 /** CPopulation::PedDensityMultiplier. */
 pedDensityMultiplier=1;
 /** CCullZones::bMilitaryZonesDisabled. */
 militaryZonesDisabled=false;
 /** CGarages::NoResprays and RespraysAreFree, which the garages read. */
 get noResprays(){return this.garages.noResprays;}
 set noResprays(on:boolean){this.garages.noResprays=on;}
 get freeResprays(){return this.garages.freeResprays;}
 set freeResprays(on:boolean){this.garages.freeResprays=on;}
 /** The cars the script has barred from a respray (SET_CAN_RESPRAY_CAR). */
 readonly resprayForbidden=new Set<number>();
 /** CCheat flags the script turns on: all taxis have nitro, and prostitutes pay the player. */
 /** CCheat::m_aCheatsActive, which the two cheat commands switch entries of. */
 readonly cheats=new ScmCheats();
 /** CClothes::PlayerClothes, the description the clothes commands dress. */
 readonly clothes=new ScmClothes();
 /** CPlayerInfo's script-facing fields, with the statics the player commands reach beside them. */
 readonly playerInfo=new ScmPlayerInfo(()=>this.wanted);
 /** CAEScriptAudioEntity's four mission-audio slots. */
 readonly missionAudio=new ScmMissionAudio();
 /** The decision makers a script loads, beyond the ones the game builds in. */
 readonly decisionMakers=new ScmDecisionMakers();
 /** CConversations' fourteen conversations and the nodes a script builds into them. */
 readonly conversations=new ScmConversations();
 /** The cutscene a script loads and runs, and the special-character slots it fills. */
 readonly cutscene=new ScmCutscene();
 /** DeleteCutsceneData runs on script cleanup and when a mission loses its scene.
  * ClearMessages(false) drops pending dialogue but preserves the player's brief history. */
 clearCutsceneData(){
  const loaded=this.cutscene.status!==CUTSCENE_NONE,previous=this.cutscene.previousDensity;
  if(loaded){
   if(previous){this.carDensityMultiplier=previous.car;this.pedDensityMultiplier=previous.ped;}
   this.messages.clearMessages(false);
  }
  this.cutscene.previousDensity=undefined;
  this.cutscene.clear();
  return loaded;
 }
 /** The checkpoints a script places. */
 readonly checkpoints=new ScmCheckpoints();
 /** The vehicle models the script suppresses, and the respect a mission awarded. */
 readonly suppressedCarModels=new Set<number|string>();
 /** FORCE_ALL_VEHICLE_LIGHTS_OFF's byte (iOS 0x1008f80b0): while set, CVehicle::DoVehicleLights returns at once, so no
  * vehicle draws its lights and none changes vehicleFlags.bLightsOn. CTheScripts::Init and the restart clear it. */
 forceAllVehicleLightsOff=false;
 /** C3dMarkers::IgnoreRenderLimit, which SET_ALWAYS_DRAW_3D_MARKERS sets (C3dMarkers::ForceRender, 0x722870): the
  * markers draw past 150 units from the camera across the ground. */
 alwaysDraw3dMarkers=false;
 /** CPlayerPedData::m_bForceInteriorLighting (FORCE_INTERIOR_LIGHTING_FOR_PLAYER): CPhysical::GetLightingTotal lights
  * the player as indoors, as it does in any area but the outside. */
 playerForceInteriorLighting=false;
 /** Whether the player's gang is showing, which the two appear commands switch. */
 playerGangVisible=true;
 readonly modelRequests=new ScmModelRequests();
 readonly specialCharacters=new ScmSpecialCharacters(this.modelRequests);
 /** Whether the mission the script is running has reported itself finished, and the key it passed on. */
 missionFinished=false;missionPassedKey?:string;
 /** CTheScripts::bScriptHasFadedOut: DO_FADE in a mission owns the cleanup fade-in. */
 scriptHasFadedOut=false;
 /** CTheScripts::LastMissionPassedTime: when a mission or an odd job was last passed, -1 until one has been. CJ's
  * mood (CAEPedSpeechAudioEntity::GetCurrentCJMood) reads it. */
 lastMissionPassedTime=-1;
 private priorMissionAge=0;
 missionPassedAge(now:number){
  return this.lastMissionPassedTime===-1?-1:Math.min(0xffffffff,this.priorMissionAge+Math.max(0,Math.floor(now)-this.lastMissionPassedTime));
 }
 restoreMissionPassedAge(now:number,age:number){
  this.lastMissionPassedTime=age<0?-1:now>>>0;
  this.priorMissionAge=Math.max(0,age);
 }
 /** CAEPedSpeechAudioEntity::SetCJMood. Only the four regular voices can be forced by SCM. */
 private moodUntil=0;
 private basicMood=-1;
 setCJMood(value:number,duration:number,nowMs:number){
  const mood=value<<16>>16;
  this.basicMood=mood===1||mood===5||mood===7||mood===9?mood:-1;
  this.moodUntil=((nowMs>>>0)+duration)>>>0;
 }
 /** CAEPedSpeechAudioEntity::GetCurrentCJMood (0x4E53B0). Gang clothing and group membership
  * select the gang variant before body shape and clothing stats select a civilian voice. */
 currentCJMood(nowMs:number,gangSpeech=false,playerPresent=true){
  if(!playerPresent)return 5;
  const now=nowMs>>>0,last=this.lastMissionPassedTime;
  let mood=5;
  if(this.wanted.level>3)mood=7;
  else if(this.wanted.level>1)mood=1;
  else if(last!==-1){
   if(now<last)this.restoreMissionPassedAge(now,0);
   else if(this.missionPassedAge(now)<180000)mood=9;
  }
  if(this.basicMood!==-1&&now<=this.moodUntil)mood=this.basicMood;
  if(gangSpeech)return mood-1;
  if(mood!==5)return mood;
  const fat=this.stats.get(STAT_FAT);
  if(fat>=600&&Math.fround(fat-200)>this.stats.get(STAT_MUSCLE))return 3;
  return this.stats.get(STAT_CLOTHES_RESPECT)>=650&&this.stats.get(STAT_FASHION_BUDGET)>=10000?2:5;
 }
 /** Both iOS pass handlers (0x1001d6834 and 0x1001e6a7c) commit the pending kills to the career tally. */
 registerMissionPassed(nowMs:number){
  this.stats.increment(STAT_MISSIONS_PASSED,1);
  this.stats.increment(STAT_TOTAL_LEGITIMATE_KILLS,this.stats.get(STAT_KILLS_SINCE_LAST_CHECKPOINT));
  this.stats.set(STAT_KILLS_SINCE_LAST_CHECKPOINT,0);
  this.restoreMissionPassedAge(nowMs,0);
 }
 /** The last PLAY_MISSION_PASSED_TUNE the script asked for, by the tune's number. */
 missionPassedTune?:number;
 /** SET_NEXT_DESIRED_MOVE_STATE: the eMoveState the next enter-car task walks or runs to the door at, back to
  * CTaskComplexEnterCar's PEDMOVE_RUN once a task has taken it. */
 nextDesiredMoveState=6;
 /** CTheScripts::bDisplayHud (DISPLAY_HUD). */
 displayHud=true;
 /** CUserDisplay::OnscnTimer: the mission clock and counters, on script globals. */
 readonly onscreenTimer=new ScmOnscreenTimer();
 /** The route a task follows, which EXTEND_ROUTE builds a point at a time and FLUSH_ROUTE empties. */
 readonly route:{x:number;y:number;z:number}[]=[];
 /** CTaskComplexFollowPatrolRoute's static CPatrolRoute (iOS 0x1008e4e68): EXTEND_PATROL_ROUTE adds a point and the clip
  * played there (none for "NONE"), at most eight; FLUSH_PATROL_ROUTE empties it. */
 readonly patrolRoute:{x:number;y:number;z:number;animationName:string;animationFile:string}[]=[];
 /** CCarCtrl::CarDensityMultiplier, beside the ped one. */
 carDensityMultiplier=1;
 /** CTheScripts::ForceRandomCarModel: -1 selects normal civilian traffic; other signed model ids override it. */
 forceRandomCarModel=-1;
 /** CCarCtrl::bAllowEmergencyServicesToBeCreated, true from CCarCtrl::Init. */
 allowEmergencyServices=true;
 /** CTheScripts' card stack (SHUFFLE_CARD_DECKS, FETCH_NEXT_CARD). */
 readonly cards=new ScmCardDecks();
 /** TheCamera::m_bWideScreenOn and CGame::currArea, which the script switches. */
 widescreenOn=false;currentArea=0;
 /** CTheScripts::bAllowPauseInWidescreen (ALLOW_PAUSE_IN_WIDESCREEN): the pause menu opens through a widescreen scene
  * (planes.scm's flight). */
 allowPauseInWidescreen=false;
 /** CStats::bShowUpdateStats: whether the HUD draws the messages a stat change makes. */
 showUpdateStats=true;
 /** CTheScripts::bPlayerIsOffTheMap, which the stadium command sets. */
 playerIsOffTheMap=false;
 /** CVehicle::ms_fRailTrackResistance as a multiple of its default, which the script sets. */
 railTrackResistanceMultiplier=1;
 /** CEventGunShot::ms_fGunShotSenseRangeForRiot2, initialized to -1; mission scripts restore it themselves. */
 gunshotSenseRangeForRiot2=-1;
 /** CPlayerInfo::m_nMoney, which the score commands add to and read back: the player's own purse once a host
  * binds it (bindMoney), so a reward reaches the HUD and a price is paid from what the player holds. */
 get money(){return this.moneyStore.get();}
 set money(value:number){this.moneyStore.set(value|0);}
 private moneyStore:{get():number;set(value:number):void}=(()=>{let value=0;return {get:()=>value,set:(v:number)=>{value=v;}};})();
 bindMoney(store:{get():number;set(value:number):void}){const before=this.money;this.moneyStore=store;if(before)store.set(store.get()+before);}
 /** CShopping: shopping.dat's prices and shops. */
 readonly shopping=new ScmShopping();
 /** CTheScripts::bDrawOddJobTitleBeforeFade. */
 drawOddJobTitleBeforeFade=true;
 /** CStreaming::m_bDisableCopBikes: StreamCopModels streams no bike cop while it is set. */
 disableCopBikes=false;
 /** CPlane's ambient plane generation (SWITCH_AMBIENT_PLANES); the browser generates none. */
 ambientPlanes=true;
 /** CStreaming::ms_disableStreaming (SWITCH_STREAMING off). */
 disableStreaming=false;
 /** SET_AREA51_SAM_SITE's switch (iOS 0x1001f8424 keeps it as bArea51SamSiteDisabled, clear at the start). */
 area51SamSite=true;
 /** SET_AIRCRAFT_CARRIER_SAM_SITE's switch (iOS 0x100205e2c keeps bAircraftCarrierSamSiteDisabled, set at the start). */
 aircraftCarrierSamSite=false;
 /** CGangWars::bCanTriggerGangWarWhenOnAMission. */
 canTriggerGangWarWhenOnAMission=false;
 /** CTheScripts::bUseMessageFormatting, and the margin and width SET_MESSAGE_FORMATTING gives with it. */
 messageFormatting={on:false,margin:0,width:0};
 /** CWeapon::ms_bTakePhoto with CPostEffects::m_bSavePhotoFromScript. */
 takePhoto=false;savePhotoFromScript=false;
 /** FrontEndMenuManager.m_bWidescreenOn, which the script can read. */
 widescreen=false;
 /** FrontEndMenuManager.m_nPrefsLanguage: 0 is AMERICAN; subtitles default on. */
 language=0;showSubtitles=true;
 /** CMessages queues, CHud help message and CTheScripts intro text lines. */
 readonly messages=new ScmMessages();
 /** INTRO1 prints dialogue on either side of PLAY_MISSION_AUDIO. Preserve
  * its timing cue until the next audio service without queuing a brief. */
 hiddenSubtitle?:string;
 get missionAudioSubtitle(){return this.hiddenSubtitle??this.messages.briefs[0]?.key;}
 readonly help=new ScmHelpMessage();
 readonly introText=new ScmIntroText();
 /** CTheScripts::IntroRectangles and ScriptSprites: the script's own sprites and boxes for this frame. */
 readonly introRectangles=new ScmIntroRectangles();
 /** CTheScripts::Init text flags. */
 addNextMessageToPreviousBriefs=true;displayNonMiniGameHelpMessages=true;miniGameInProgress=false;drawSubtitlesBeforeFade=true;
 /** CHud::bScriptForceDisplayWithCounters (FORCE_BIG_MESSAGE_AND_COUNTER): a big message shows while the on-screen
  * counters are up. The browser's HUD draws both anyway; the flag is kept for the script. */
 forceBigMessageAndCounter=false;
 /** CHud::m_ItemToFlash raw eHudItem value. */
 hudItemToFlash=-1;
 /** CRestart's restart tables and override state, filled by the script's ADD_HOSPITAL_RESTART and
  * ADD_POLICE_RESTART calls in INITIAL. */
 readonly restart=new NativeRestart();
 /** CStuntJumpManager's pool: 256 slots filled by ADD_STUNT_JUMP, each a start box, a landing box, the fixed
  * camera position and the reward. */
 readonly stuntJumps:ScmStuntJump[]=[];
 /** CStuntJumpManager::AddOne (0x49CB40). The command passes each box as a centre and a positive radius; the
  * stored box is centre - radius to centre + radius. The save key is the command's own script offset. */
 addStuntJump(offset:number,start:{centre:readonly number[];radius:readonly number[]},end:{centre:readonly number[];radius:readonly number[]},camera:readonly number[],reward:number){
  // AddOne takes whatever it is given; with the pool full, CPool::New finds no slot and nothing is added.
  if(this.stuntJumps.length>=STUNT_JUMP_COUNT)return;
  requireAsset([...start.centre,...start.radius,...end.centre,...end.radius,...camera,reward].every(Number.isFinite),'Stunt jump values must be numbers.');
  const box=(centre:readonly number[],radius:readonly number[])=>({min:centre.map((v,k)=>v-radius[k]) as [number,number,number],max:centre.map((v,k)=>v+radius[k]) as [number,number,number]});
  this.stuntJumps.push({id:`jump:${offset}`,offset,start:box(start.centre,start.radius),end:box(end.centre,end.radius),camera:[camera[0],camera[1],camera[2]],reward});
 }
 /** CTheCarGenerators' array, filled by CREATE_CAR_GENERATOR and switched on by SWITCH_CAR_GENERATOR. */
 readonly carGenerators=new ScmCarGenerators();
 /** The CObjects a script created, standing in for their slots in the object pool. */
 readonly objects=new ScmObjects();
 /** CVehicleModelInfo's pending eight-character text and plate type, indexed by the vehicle model. */
 readonly customPlates=new Map<number|string,PendingCustomPlate>();
 takeCustomPlate(model:number|string,plate:PendingCustomPlate|undefined){
  const text=plate?.text;if(!plate||text===undefined)return undefined;
  plate.text=undefined;plate.design=undefined;
  if(this.customPlates.get(model)===plate)this.customPlates.delete(model);
  return text;
 }
 /** CIplStore: the placement groups a script asked for by name, and the ones it dropped. Each entry is the
  * dynamic-streaming flag the request and the removal set, which is what the routines do besides streaming. */
 readonly iplGroups=new Map<string,{requested:boolean;discreet:boolean}>();
 iplGroupsRevision=0;
 setIplGroup(name:string,requested:boolean,discreet=false){
  const key=name.toLowerCase(),previous=this.iplGroups.get(key);
  if(previous?.requested===requested&&previous.discreet===discreet)return;
  this.iplGroups.set(key,{requested,discreet});
  this.iplGroupsRevision++;
 }
 /** CBaseModelInfo::SetAnimFile: the animation block a model draws its animations from, by model. */
 readonly modelAnimFiles=new Map<number|string,string>();
 /** CScriptsForBrains: the streamed scripts waiting on an object, a ped or a name. */
 readonly scriptBrains=new ScmScriptBrains();
 /** CGarages as the script addresses them, once a host has loaded the world's own. */
 readonly garages=new ScmGarages();
 /** CGarages' message line, which blocks the help box while it shows. */
 readonly garageMessage=new ScmGarageMessage();
 /** CPopulation's random-creation switches: m_bDontCreateRandomGangMembers (SET_CREATE_RANDOM_GANG_MEMBERS) and
  * m_bDontCreateRandomCops (SET_CREATE_RANDOM_COPS), which CPopCycle::FindNewPedType reads, and
  * m_bOnlyCreateRandomGangMembers (SET_ONLY_CREATE_GANG_MEMBERS). */
 readonly population={dontCreateRandomGangMembers:false,dontCreateRandomCops:false,onlyCreateRandomGangMembers:false};
 /** CGangWars::bTrainingMission (SET_GANG_WARS_TRAINING_MISSION): a war starts only in the training zone, and no
  * defensive attack counts down. */
 gangWarsTrainingMission=false;
 /** CTrain::bDisableRandomTrains, which SWITCH_RANDOM_TRAINS sets. */
 disableRandomTrains=false;
 /** CDarkel::RegisteredKills for player 0: the models of the peds and vehicles the player has killed or blown up, and
  * how many of each (an int16 a slot). */
 private readonly registeredKills=new Map<number,number>();
 registerKill(modelId:number){this.registeredKills.set(modelId,((this.registeredKills.get(modelId)??0)+1)<<16>>16);}
 /** CDarkel::QueryModelsKilledByPlayer. */
 modelsKilledByPlayer(modelId:number){return this.registeredKills.get(modelId)??0;}
 /** CDarkel::FindTotalPedsKilledByPlayer (0x43D6E0): every model's count summed. */
 totalPedsKilledByPlayer(){let sum=0;for(const n of this.registeredKills.values())sum+=n;return sum;}
 /** CDarkel::ResetModelsKilledByPlayer. */
 resetModelsKilledByPlayer(){this.registeredKills.clear();}
 /** CLoadMonitor::m_bEnableAmbientCrime, which ENABLE_AMBIENT_CRIME sets. */
 enableAmbientCrime=true;
 /** CTheScripts::UpsideDownCars and StuckCars. */
 readonly upsideDownCars=new ScmUpsideDownCarCheck();
 readonly stuckCars=new ScmStuckCarCheck();
 /** CAudioZones, which SWITCH_AUDIO_ZONE turns on and off by name. */
 readonly audioZones=new NativeAudioZones();
 /** The pickups a script placed, which the file reader also reads statically. */
 readonly pickups=new ScmPickups();
 /** CAnimManager's animation blocks, which a script requests by name. */
 readonly animBlocks=new ScmAnimBlocks();
 /** CVehicleRecording's files and its sixteen playback slots. */
 readonly vehicleRecordings=new ScmVehicleRecordings();
 /** CAECutsceneTrackManager, which the beat tracks play through. */
 readonly cutsceneTrack=new ScmCutsceneTrack();
 /** The cars a playback moves and the frames it reads, which the host gives. Without them the commands keep only
  * the slots. */
 carRecordingVehicles?:Omit<CarRecordingPlaybackHost,'recordings'>;
 get carRecordingHost():CarRecordingPlaybackHost|undefined{
  const v=this.carRecordingVehicles;
  return v&&{...v,recordings:this.vehicleRecordings};
 }
 /** CTaskSequences' sixty-four sequences, which a script records tasks into. */
 readonly sequences=new ScmSequences();
 /** CStreamedScripts' registry of the external script files beside MAIN.SCM. */
 readonly streamedScripts=new ScmStreamedScripts();
 /** CPathFind's node switches: the areas the script turned its car or pedestrian paths off in. */
 readonly nodeSwitches=new ScmNodeSwitches();
 /** CPad as the script reads it, which a host fills from its own controls. */
 readonly pads=new ScmPads();
 /** CInteriorManager_c's peds switch (ACTIVATE_INTERIOR_PEDS), on unless a script turns it off. */
 interiorPedsActive=true;
 /** CMenuSystem's two script menus. */
 readonly menus=new ScmMenus();
 /** CCredits: the end credits START_CREDITS rolls. */
 readonly credits=new ScmCredits();
 /** CSetPieces' table of armed ambushes. */
 readonly setPieces=new ScmSetPieces();
 /** CWanted for the player the script alters. A host hands over the player's own with useWanted; until then the
  * runtime keeps one of its own. */
 wanted=new NativeWanted();
 /** Adopt the player's CWanted, carrying over what the script has set on it so far. */
 useWanted(wanted:NativeWanted){
  wanted.setMaximumWantedLevel(this.wanted.maximumWantedLevel);wanted.maximumChaos=this.wanted.maximumChaos;wanted.multiplier=this.wanted.multiplier;
  wanted.policeBackOff=this.wanted.policeBackOff;wanted.everybodyBackOff=this.wanted.everybodyBackOff;this.wanted=wanted;
 }
 /** CWanted::m_fMultiplier: the scale on how fast the wanted level rises. */
 get wantedMultiplier(){return this.wanted.multiplier;}
 set wantedMultiplier(value:number){this.wanted.multiplier=value;}
 /** CFireManager's sixty slots, the ones a script starts among them. */
 readonly fires=new ScmFires();
 /** CTheScripts::ScriptSearchLightArray (CREATE_SEARCHLIGHT and the rest). */
 readonly searchlights=new ScmSearchlights();
 /** CTheScripts::ScriptSphereArray (ADD_SPHERE, REMOVE_SPHERE). */
 readonly scriptSpheres=new ScmScriptSpheres();
 /** TheCamera's script-facing state, which a host applies to the camera it draws with. */
 readonly camera=new ScmCamera();
 /** CTheZones' info zones, once a host has loaded the world's labels. */
 readonly zones=new ScmZones();
 /** CGangWars::ZoneInfoForTraining and aSpecificZones, which the zone commands set by label. */
 gangWarTrainingZone=-1;
 readonly specificGangWarZones:number[]=[];
 /** CRadar blip table plus the CTheScripts radar flags. */
 readonly radar=new ScmRadar();
 radarShowBlipOnAllLevels=false;hideAllFrontEndMapBlips=false;
 /** CTheScripts switch statement statics (SwitchJumpTable of 75 cases). */
 readonly switchCases:{value:number;label:number}[]=[];
 switchEntriesToRead=0;switchValue=0;switchDefaultExists=false;switchDefaultAddress=0;
 /** External conditions SetHelpMessage consults besides the queued title. */
 helpMessageBlocked?:()=>boolean;
 constructor(){
  // SetHelpMessage bails while a mission title (STYLE_MIDDLE_SMALLER_HIGHER)
  // is queued, a garage message shows, a replay plays or a cutscene runs.
  this.help.blocked=()=>!!this.messages.big[STYLE_MIDDLE_SMALLER_HIGHER][0]||this.garageMessage.showing||!!this.helpMessageBlocked?.();
 }
 /** CTheScripts::ReinitialiseSwitchStatementData (0x470370). */
 reinitialiseSwitch(){this.switchEntriesToRead=0;this.switchValue=0;this.switchDefaultExists=false;this.switchDefaultAddress=0;this.switchCases.length=0;}
 /** CTheScripts::AddToSwitchJumpTable (0x470390). */
 addSwitchCase(value:number,label:number){requireAsset(this.switchCases.length<75,'SwitchJumpTable holds 75 cases.');this.switchCases.push({value,label});}
 /** CTheScripts::UseSwitchJumpTable (0x4703C0): binary search over the sorted
  * cases, then the two bracketing entries, else the default address. The
  * table state is reinitialised on every exit. */
 useSwitchJumpTable(){
  const cases=this.switchCases,value=this.switchValue;
  requireAsset(cases.length>0,'A switch without cases indexes the table with an unsigned wrap in the source.');
  const take=(label:number)=>{this.reinitialiseSwitch();return label;};
  let low=0,high=cases.length-1;
  while(high-low>1){
   const middle=Math.trunc((low+high)/2);
   if(cases[middle].value===value)return take(cases[middle].label);
   if(value<=cases[middle].value)high=middle;else low=middle;
  }
  if(cases[high].value===value)return take(cases[high].label);
  if(cases[low].value===value)return take(cases[low].label);
  return take(this.switchDefaultAddress);
 }
 setMaximumWantedLevel(level:number){
  requireAsset(Number.isInteger(level)&&level>=0&&level<=6,'SET_MAX_WANTED_LEVEL outside 0..6 is unreachable in the source.');
  this.maximumWantedLevel=level;this.maximumChaosLevel=MAXIMUM_CHAOS[level];this.wanted.setMaximumWantedLevel(level);
 }
 /** The one CWeather: the world's weather, which the script's forcing and releasing reach as the cheats' do. */
 weatherHost?:{forceWeather(type:number):void;forceWeatherNow(type:number):void;releaseWeather():void};
 /** CWeather::ForceWeatherNow (0x72A4F0). */
 forceWeatherNow(type:number){this.forcedWeather=type;this.oldWeather=type;this.newWeather=type;this.weatherHost?.forceWeatherNow(type);}
 /** CWeather::ForceWeather (0x72A4E0 region): only the forced type changes. */
 forceWeather(type:number){this.forcedWeather=type;this.weatherHost?.forceWeather(type);}
 /** CWeather::ReleaseWeather (0x72A510). */
 releaseWeather(){this.forcedWeather=-1;this.weatherHost?.releaseWeather();}
 setFadeColour(red:number,green:number,blue:number){
  this.fadeTargetIsSplashScreen=red===2&&green===2&&blue===2;
  this.fadeColour={red:red&255,green:green&255,blue:blue&255};
 }
}
