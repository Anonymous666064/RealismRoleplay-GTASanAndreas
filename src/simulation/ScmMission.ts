import {PED_ORIGIN_HEIGHT} from './nativeSwim';
import {nativeVehicleAppearance} from '../vehicle/nativeVehicleAppearance';
import {COMPS_NOT_SET,type TakeVehicleExtraSlots,type VehicleExtraSlots} from '../vehicle/nativeVehicleExtras';
import {achieveHeadingStep} from './nativeScriptedPedTasks';
import {attachedDiveDirection} from '../ped/nativeAttachedDive';
import {searchlightCone,type SearchlightEntity} from '../engine/ScmSearchlights';
import {NativeScriptShadowQueue,scriptShadow} from '../render/nativeScriptShadow';
import {NativeParkingNodeSearch} from './nativeParkingNodes';
import {closestMapAttractor} from './nativeMapAttractor';
import type {ScriptedAttractorCandidate,ScriptedAttractorScan} from './nativeAttractors';
import type {WorldAttractor} from './nativeScene';
import {closestStealableObject,findLiftableObjectAhead} from './nativeClosestStealableObject';
import {CONVERSATION_LINE_MS} from '../engine/ScmConversations';
import {SPECIAL_MODELS_RESOURCE_ID,SPECIAL_PED_MODELS,CUTSCENE_LOADING} from '../engine/ScmCutscene';
import {LAW_ENFORCEMENT_MODELS} from './nativeWanted';
import {GROUP_TELEPORT_OFFSETS} from './groupFormation';
import {saveOrRetrieveDataForThisFrame,type CarRecordingVehicle,type RecordedPathSteering} from '../engine/carRecordingPlayback';
import type {ScmRecordingAssets} from '../engine/ScmVehicleRecordings';
import {TRAIN_STATIONS,TRAIN_TYPES} from './nativeTrainTracks';
import {ScmRuntime} from '../engine/ScmRuntime';
import {scriptFireRecord} from '../engine/ScmFires';
import {scriptThingHandle} from '../engine/scriptThingHandle';
import {CREATED_CRUISE_SPEED,type ScriptCarTaskHandle,type CoordinateDriveTaskOptions,type EscortSide} from './ScriptCarMissions';
import {ScmCameraFade} from '../engine/ScmCameraFade';
import {type MissionVoice,speechLengthMs,MISSION_AUDIO_COUNT,scriptBankOfSample,SCRIPT_BANK_NULL} from '../engine/ScmMissionAudio';
import type {BeatTrackStream,TrackAudio} from '../engine/ScmCutsceneTrack';
import {requireAsset} from '../assets/binary';
import {gxtText,gxtControlKeyText,insertNumbers} from '../assets/gxt';
import type {LiveBlip} from '../ui/NativeMap';
import {nativeScriptTextWidth} from '../ui/nativeScriptTextWidth';
import {pedCanTargetPoint} from '../ped/nativePedScanner';
import {nativeObjectPickupPlan,nativeObjectPickupLift} from './nativeObjectPickup';
import {nativeGreetingTargets,nativeGreetingClips,nativeGreetingPostlude} from './nativePartnerGreet';
import {deadPedPickupCoors} from '../ped/nativeDeadPedPickup';
import {resetGangWeapons,setGangWeapons} from './nativeGangWeapons';
import {VEHICLE_CLASSES} from '../assets/pedGroups';
import type {ScmScriptedTask,ScmThread,ScmWorldCommands} from '../engine/ScmThread';
import {ScmEntityPending,ScmScenePending,UnsupportedScmCommand} from '../engine/scmErrors';
import {BRAIN_OBJECT,BRAIN_RANDOM_PED,BRAIN_ATTRACTOR,brainChancePasses} from '../engine/ScmScriptBrains';
import {GARAGE_DOOR_REACH,garageCentre,garageDoorHeight,garageDoorPose,type ScmGarage} from '../engine/ScmGarages';
import {globalSoundLevel,type SoundQuietEvent} from '../ped/nativeSoundEvents';
import {RANDOM_SAMPLE_MAX} from '../engine/nativeRandomRange';
import {findZone,worldZoneAt,type WorldZones} from '../assets/worldZones';
import {ScmVehiclePool,type ScriptVehiclePlacement} from './ScmVehiclePool';
import type {ScriptGroundPosition} from './fixedGround';
import {ScmPedPool,type ScmPedProofs,type ScriptPedPlacement} from './ScmPedPool';
import type {DriveByEntityTarget} from './scriptDriveBy';
import {NativePedGroup,LEADER_MEM_ID} from '../ped/nativePedGroup';
import {findClosestStraightRoad,findNodeCoorsForScript,findNodeCoorsForScriptBetween,findNodeOrientationForCarPlacement,findNthNodeClosestToCoors} from './nativeScriptCarNodes';
import type {PathArea,PathNode} from '../assets/pathNodes';
import {MAX_DECISION_CHOICES,EVENT as PED_EVENT,RELATIONSHIP as PED_RELATIONSHIP,TASK as PED_TASK,type DecisionChoice,type DecisionMaker} from '../ped/nativeDecisionMaker';
import {PED_SIGHT_TARGET_RAISE,pedSightAngleAndRange} from '../ped/nativePedSight';
import {isMissionObjectType,MAX_SCRIPT_OBJECTS,OBJECT_TEMPORARY,OBJECT_TYPE_DECORATION,type ScmObject} from '../engine/ScmObjects';
import {furnitureFootprint,type FurnitureItem,type FurnitureSubgroup} from '../assets/furniture';
import {INTERIOR_ROOM_TYPE,type NativeInteriorRoom,type FloorFurnitureLocation} from './nativeInteriorRoom';
import type {Matrix4} from 'three';
import {type EntryExit,usedDoorPosition} from '../world/nativeEntryExits';
import { closestObjectInRange, type ObjectSearchPlacement, type ObjectSectorBounds } from './nativeObjectSearch';
import {BLIP_CAR,BLIP_CHAR,BLIP_CONTACT_POINT,BLIP_DISPLAY_BLIPONLY,BLIP_DISPLAY_BOTH,BLIP_DISPLAY_MARKERONLY,BLIP_FLAG_THREAT,BLIP_FLAG_UNK,BLIP_NONE,BLIP_OBJECT,BLIP_PICKUP,BLIP_SPOTLIGHT} from '../engine/ScmRadar';
import {MODE_ATTACHCAM,MODE_FIXED} from '../engine/ScmCamera';
import {HUD_COLOURS,HUD_COLOUR_BLUE,HUD_COLOUR_RED,radarTraceColour,radarTraceRgb} from '../ui/nativeHudColours';
/* The axes of something that only turns about the up axis, which is every ped and every object a script
 * places: CVector2D::Heading is atan2(-x, y), so a heading of nothing faces north and its right hand is east. */
/** The twelve numbers an FxMatrix holds: the three axis rows, then the position. */
const fxMatrix=(frame:{right:{x:number;y:number;z:number};forward:{x:number;y:number;z:number};up:{x:number;y:number;z:number}},position:{x:number;y:number;z:number})=>
 [frame.right.x,frame.right.y,frame.right.z,frame.forward.x,frame.forward.y,frame.forward.z,
  frame.up.x,frame.up.y,frame.up.z,position.x,position.y,position.z];
/** The axes of something pointed along a direction, which is what the with-direction forms give. */
const directionFrame=(direction:{x:number;y:number;z:number})=>{
 const length=Math.hypot(direction.x,direction.y,direction.z);
 // CVector2D::Normalise leaves a zero-length vector pointing east, and the frame is built round that.
 const forward=length>0?{x:direction.x/length,y:direction.y/length,z:direction.z/length}:{x:1,y:0,z:0};
 const flat=Math.hypot(forward.x,forward.y);
 const right=flat>0?{x:forward.y/flat,y:-forward.x/flat,z:0}:{x:1,y:0,z:0};
 return {right,forward,up:{
  x:right.y*forward.z-right.z*forward.y,y:right.z*forward.x-right.x*forward.z,z:right.x*forward.y-right.y*forward.x}};
};
const headingFrame=(heading:number)=>({
 right:{x:Math.cos(heading),y:Math.sin(heading),z:0},
 forward:{x:-Math.sin(heading),y:Math.cos(heading),z:0},
 up:{x:0,y:0,z:1},
});
import {ScmDecisionMakers,type ScmDecisionMaker} from '../engine/ScmDecisionMakers';
import {scriptedPedOrder,type ScriptedPedOrder} from './nativeScriptedPedTasks';
import {PlayerScriptTasks} from './playerScriptTasks';
import {ScmRopes} from './ScmRopes';
import {nativeDistanceSquared} from '../core/nativeDistance';
import {SAM_SITE_DUMMY_DISTANCE,SAM_SITE_MODELS,samSiteStep} from './nativeSamSite';
import {NativeAngledRect} from '../engine/nativeAngledRect';
import {NativeRemoteControl} from './nativeRemoteControl';
import {ROPE_HEIGHT_OBJECT} from './nativeRope';
import {BUTTON} from '../engine/ScmPads';
import {CRANE_NONE} from '../engine/ScmPlayerInfo';
import {findMostFavoriteRadioStation} from '../audio/native/NativeRadioTrackManager';
import {STAT_CITY_UNLOCKED,STAT_KILLS_SINCE_LAST_CHECKPOINT} from '../engine/ScmGameState';
/** MI_NEVADA, whose radar cone floats higher above its box. */
const MODEL_NEVADA=553;

/** What the browser can answer for the script while it runs its opening. */
/** eScriptedTaskStatus and the scripts' FINISHED_TASK. */
const TASK_EVENT_ASSOCIATED=0,TASK_TASK_ASSOCIATED=1,FINISHED_TASK=7;
/** What the component commands reach on a CAutomobile. */
type V3={x:number;y:number;z:number};
type InteriorLootEntry={key:string;handle:number|undefined;stolen:boolean};
const KITCHEN_COUNTER='cj_kitch2_m',KITCHEN_APPLIANCE='cj_microwave1';
type CharCoordinateCommand='SET_CHAR_COORDINATES'|'SET_CHAR_COORDINATES_NO_OFFSET'|'SET_CHAR_COORDINATES_DONT_WARP_GANG';
/** ConvertPedNode2BoneTag: ePedNode (the index a hold task names) to the skeleton's bone tag. */
const PED_NODE_BONE_TAG:Readonly<Record<number,number>>={1:3,2:5,3:32,4:22,5:34,6:24,7:41,8:51,9:43,10:53,11:52,12:42,13:33,14:23,15:31,16:21,17:4,18:8};
/** CTaskSimpleHoldEntity's bone flag. */
const HOLD_ENTITY_UPDATE_TRANSLATION_ONLY=0x10;
/** CPlayerInfo::FindObjectToSteal (iOS 0x100255bb8): a liftable object strictly within 1.5 units (3D) of the point 0.75
 * ahead of the ped. The carry is held at the upper torso (PED_NODE_UPPER_TORSO) half a unit before it (AUTHORED), and
 * set down 0.6 ahead. */
const STEAL_HOLD_NODE=1,STEAL_HOLD_OFFSET={x:0,y:.45,z:0},STEAL_PUT_DOWN_AHEAD=.6;
/** CTaskSimpleHoldEntity's carry groups (ChoosePutDownHeight, TaskSimpleHoldEntity.cpp:476): CARRY105 for a surface
 * within 0.2 under the ped's origin, CARRY05 within 0.7, CARRY lower down; each with its LIFTUP and PUTDWN clips in
 * carry.ifp and m_fPutDownHeightZ, the put-down clip's time at which the object leaves the hands. CRRY_PRTIAL, the
 * arms round the load, is CTaskSimpleHoldEntity's partial clip in all three. */
const CARRY_GROUPS=[{below:.2,suffix:'105',putDownAt:.433333},{below:.7,suffix:'05',putDownAt:.366667},{below:Infinity,suffix:'',putDownAt:.6}] as const;
const carryGroupFor=(origin:number,surface:number|undefined)=>surface===undefined?CARRY_GROUPS[2]:CARRY_GROUPS.find(g=>origin-g.below<=surface)!;
/** WorldCar's CTrailer parts the tow commands reach. */
interface TowVehicle {setTowLink(tractor:TowVehicle,setMyPosToTowBar:boolean):boolean;breakTowLink():boolean;towingVehicle?:unknown}
export interface ScmCarComponents {
 popDoor(door:number,visible:boolean):void;popPanel(panel:number,visible:boolean):void;popBoot():void;
 fixDoor(door:number):void;fixPanel(panel:number):void;fixTyre(wheel:number):void;
 damageDoor(door:number):void;damagePanel(panel:number):void;controlDoor(door:number,status:number,ratio:number):void;
 tyreBurst(wheel:number):boolean;doorFullyOpen(door:number):boolean;
 readonly damageState:{readonly doors:readonly number[]};petrolTankIsWeakPoint:boolean;
}
export interface ScmMissionWorld {
 /** The frontend checkpoint prompt opened by the active script. */
 activateSaveMenu?():void;
 hasSaveGameFinished?():boolean;
 /** CGameLogic::ResetStuffUponResurrection at the current player origin, without the death/arrest penalty. */
 resetPlayerUponResurrection?():void;
 /** STATUS_PLAYER_REMOTE control target; this does not seat or move CJ. undefined hands input back. */
 controlRemoteVehicle?(vehicle:unknown|undefined):void;
 /** Recheck CRemote's ground placement once the target's streamed collision is available. */
 groundRemoteVehicle?(vehicle:unknown,from:number):void;
 /** BlowUpCar with the player as culprit for a remote detonation. */
 explodeRemoteVehicle?(vehicle:unknown):void;
 /** CPhysical::physicalFlags.bSubmergedInWater of a vehicle: cBuoyancy found it in the water. */
 scriptVehicleInWater?(car:unknown):boolean;
 /** CWaterLevel::GetWaterLevel (with the swell) or GetWaterLevelNoWaves at a native point; nothing off the water. */
 waterLevelAt?(x:number,y:number,waves:boolean):number|undefined;
 /** CCamera::IsSphereVisible for a native point. */
 isSphereVisible?(point:{x:number;y:number;z:number},radius:number):boolean;
 /** One of CDecisionMakerTypes' default decision makers, as the files load it (by its index). */
 defaultDecisionMaker?(index:number):DecisionMaker|undefined;
 decisionMakerFile?(name:string):DecisionMaker|undefined;
 /** CAudioEngine::RetuneRadio for SET_RADIO_CHANNEL (an eRadioID). */
 retuneRadio?(station:number):void;
 /** CAERadioTrackManager's listening time per station (what CStats::PopulateFavoriteRadioStationList copies). */
 radioListenTimes?():readonly number[]|undefined;
 /** CAERadioTrackManager::GetCurrentRadioStationID (reversed): the station asked for, RADIO_OFF (13) with none. */
 radioStationId?():number;
 /** CAEFrontendAudioEntity::AddAudioEvent, for the reports the script's own systems make (the timer count). */
 frontendAudioEvent?(event:number):void;
 /** TheCamera's fade (m_fFadeAlpha, m_bFading), one for the script and the game alike; the host processes it. Without
  * one the mission keeps and processes its own. */
 cameraFade?:ScmCameraFade;
 /** CTimeCycle::StartExtraColour and StopExtraColour, which SET_EXTRA_COLOURS and CLEAR_EXTRA_COLOURS call. */
 startExtraColour?(colour:number,fade:boolean):void;stopExtraColour?(fade:boolean):void;
 /** Where CREATE_PLAYER would put the player. The browser has already placed them by the time the script
  * runs, from its own start, a restart point or a save, so the host records this rather than moving them. */
 playerCreatedAt(x:number,y:number,z:number):void;
 setPlayerHeading(degrees:number):void;
 /** Teleport the player's feet or the base of his occupied vehicle. A pending ground offset is applied after streaming. */
 teleportPlayer?(position:ScriptPedPlacement):boolean;
 /** WARP_CHAR_INTO_CAR on the player (CTaskSimpleCarSetPedInAsDriver without the entry tasks), and
  * WARP_CHAR_FROM_CAR_TO_COORD (out of the vehicle and teleported). */
 /** The player's side of the ped commands a script also gives him: CPed::SetAmmo and GrantAmmo, the weapon hidden
  * for a cut, physicalFlags.bDontApplySpeed (FREEZE_CHAR_POSITION), the swimming and falling questions, the clip
  * playing, and m_nAreaCode. */
 setPlayerAmmo?(weaponType:number,ammo:number):void;
 /** ENSURE_PLAYER_HAS_DRIVE_BY_WEAPON: the SMG slot topped up to `ammo`, or a Micro-SMG given and taken up, in a vehicle only. */
 ensurePlayerHasDriveByWeapon?(ammo:number):void;
 /** SET_WEATHER_TO_APPROPRIATE_TYPE_NOW: CWeather::SetWeatherToAppropriateTypeNow on the world's weather. */
 setWeatherToAppropriateTypeNow?():void;
 addPlayerAmmo?(weaponType:number,ammo:number):void;
 hidePlayerWeapon?(hidden:boolean):void;
 markRoadNodeAsDontWander?(point:{x:number;y:number;z:number}):void;
 switchPathNodes?(area:{xMin:number;xMax:number;yMin:number;yMax:number;zMin:number;zMax:number},isOff:boolean,isCars:boolean,backToOriginal:boolean):void;
 unmarkAllRoadNodesAsDontWander?():void;
 /** The nearest of the map's own objects of a model within the radius (native), and whether it is smashed or shows its damage. */
 closestWorldObjectOfType?(point:{x:number;y:number;z:number},radius:number,model:number|string):{distance:number;smashed:boolean;damaged:boolean;key?:string}|undefined;
 objectSearchPlacements?(model:number|string,point:{x:number;y:number;z:number},radius:number):Iterable<ObjectSearchPlacement>;
 physicalObjectSearchPlacements?(point:V3,radius:number):Iterable<ObjectSearchPlacement>|undefined;
 scriptObjectSectorBounds?(object:ScmObject):ObjectSectorBounds|undefined;
 scriptObjectOnScreen(object:ScmObject):boolean;
 /** Whether any map object of the model within `radius` (inclusive) has been smashed. */
 worldObjectOfTypeSmashedWithin?(point:{x:number;y:number;z:number},radius:number,model:number|string):boolean;
 /** Script render and collision flags on a placement, kept while it streams in and out. */
 setWorldObjectFlag?(key:string,flag:'visibilityAndCollision'|'collision'|'scorched'|'drawLast',state:boolean):void;
 /** IS_CAR_IN_AIR_PROPER for a script vehicle: no wheel on the ground and nothing touched. */
 scriptVehicleInAirProper?(car:unknown):boolean;
 /** CTaskSimpleCarSetPedInAsPassenger for the player, SA's seat numbering (-1 the first free); false when he cannot. */
 warpPlayerIntoCarAsPassenger?(car:unknown,seat:number):boolean;
 /** CPedType's acquaintance tables by ePedType index. */
 setPedTypeRelationship?(relationship:number,pedType:number,otherPedType:number,on:boolean):void;
 pedTypeRelationshipSet?(relationship:number,pedType:number,otherPedType:number):boolean;
 /** CStats::FindMaxNumberOfGroupMembers. */
 maxGroupMembers?():number;
 /** CPed::GetWeaponInSlot for the player (no ped) or a script ped. */
 pedWeaponInSlot?(ped:unknown,slot:number):{type:number;ammo:number;model:number};
 assignEntryExit?(x:number,y:number,radius:number,player:boolean):{door?:EntryExit;area:number};
 playerEntryExit?():EntryExit|undefined;
 /** CTrain for the mission trains: made from a type at the track nearest a native point, read and driven. */
 spawnMissionTrain?(type:number,position:{x:number;y:number;z:number},clockwise:boolean):Promise<unknown>;
 trainCarriageOf?(train:unknown,index:number):unknown;
 trainCabooseOf?(train:unknown):unknown;
 scriptTrainModel?(carriage:unknown):number;
 setScriptTrainSpeed?(train:unknown,speed:number):void;
 setScriptTrainCruiseSpeed?(train:unknown,speed:number):void;
 setScriptTrainForcedToSlowDown?(train:unknown,state:boolean):void;
 scriptTrainClockwise?(train:unknown):boolean;
 /** IsNextStationAllowed's station (TRAIN_STATIONS index) for a script's train, undefined while its tracks load. */
 scriptTrainNextStation?(train:unknown):number|undefined;
 skipScriptTrainToAllowedStation?(train:unknown,allowed:(station:number)=>boolean):import('./nativeTrain').TrainStationSkip|null|undefined;
 /** CGameLogic::PassTime, including clock/day and pickup timers. */
 passTime?(minutes:number):void;
 setScriptTrainPosition?(train:unknown,position:{x:number;y:number;z:number}):void;
 removeScriptMissionTrain?(train:unknown):void;
 releaseScriptMissionTrain?(train:unknown):void;
 removeMissionTrains?():void;releaseMissionTrains?():void;removeAllTrains?():void;
 scriptVehicleIsTrain?(car:unknown):boolean;
 /** FORCE_CAR_LIGHTS (m_nOverrideLights) and SET_CAR_COLLISION (CEntity::m_bUsesCollision) on a car. */
 setScriptVehicleOverrideLights?(car:unknown,lights:number):void;
 /** vehicleFlags.bLightsOn of a script's car (SET_CAR_LIGHTS_ON). */
 setScriptVehicleLightsFlag?(car:unknown,on:boolean):void;
 /** CPhysical::m_fMass of a script's vehicle: its handling's fMass (SET_CAR_HEAVY doubles it only in collisions). */
 scriptVehicleMass?(car:unknown):number;
 setScriptVehicleUsesCollision?(car:unknown,state:boolean):void;
 /** CVehicleRecording's file streamer and the vehicles played from it. */
 carRecordingAssets?:ScmRecordingAssets;
 /** Suspend the browser clock until a blocking script load can be retried. */
 suspendForStreaming?(ready:Promise<void>):void;
 carRecordingVehicle?(car:unknown):CarRecordingVehicle|undefined;
 followRecordedCarPath?(car:unknown,drive:RecordedPathSteering):void;
 /** The player's side of commands that name any ped:
  * - CLEAR_LOOK_AT ends the look the player was given;
  * - SET_CHAR_VISIBLE sets CEntity::m_bIsVisible (and gPlayerPedVisible);
  * - the relationship commands edit the player's own CAcquaintance;
  * - DAMAGE_CHAR takes health, armour first unless told not to. */
 clearPlayerLookAt?():void;
 setPlayerVisible?(visible:boolean):void;
 setPlayerStayInSamePlace?(stay:boolean):void;
 setPlayerRelationship?(relationship:number,pedType:number):void;
 clearPlayerRelationship?(relationship:number,pedType:number):void;
 clearPlayerRelationships?(relationship:number):void;
 damagePlayer?(amount:number,damageArmour:boolean):void;
 setPlayerFrozen?(frozen:boolean):void;
 playerInWater?():boolean;
 playerInAir?():boolean;
 playerIsPlayingAnim?(animation:string):boolean;
 setPlayerArea?(area:number):void;
 setPlayerProofs?(proofs:ScmPedProofs):void;
 /** TASK_USE_MOBILE_PHONE on the player ('player') or a script ped: the phone out or put away. */
 usePedMobilePhone?(ped:unknown,start:boolean):void;
 /** EXPLODE_CHAR_HEAD's CEventDamage: a sniper rifle's 1000 to the head, from nobody. */
 explodeScriptPedHead?(ped:unknown):void;
 /** CWorld::ClearCarsFromArea and ClearPedsFromArea over a box in the script's coordinates. */
 clearVehiclesInBox?(min:{x:number;y:number;z:number},max:{x:number;y:number;z:number}):void;
 /** USE_DETONATOR: CWorld::UseDetonator for the player. */
 useDetonator?():void;
 /** CREATE_RANDOM_CAR_FOR_CAR_PARK, in the script's coordinates. */
 createRandomCarForCarPark?(x:number,y:number,z:number,heading:number):void;
 clearPedsInBox?(min:{x:number;y:number;z:number},max:{x:number;y:number;z:number}):void;
 /** CTheScripts::CleanUpThisVehicle: the car is a random one again. */
 releaseScriptVehicle?(car:unknown):void;
 warpPlayerIntoCar?(car:unknown):boolean;
 warpPlayerFromCarToCoord?(position:ScriptPedPlacement):boolean;
 /** (Each answers false for what it does not carry out: a player on a bike, boat or plane, or already in a car.) */
 /** CCamera::SetCameraDirectlyBehindForFollowPed_CamOnAString. */
 setCameraBehindPlayer():void;
 /** SET_CAMERA_POSITION_UNFIXED: the active camera's vertical and horizontal angles (CCam::m_fVerticalAngle and
  * m_fHorizontalAngle, radians). */
 setActiveCameraAngles?(vertical:number,horizontal:number):void;
 /** CStreaming::LoadScene, optionally preceded by a model scan at the script's heading in degrees. */
 loadScene(x:number,y:number,z:number,thread?:ScmThread,heading?:number):void;
 requestCollision?(x:number,y:number,area:number):void;
 /** CGameLogic::SetLaRiotsActive. */
 setLaRiots(active:boolean):void;
 /** CWorld::ProcessVerticalLine from the native point down to z = -1000: the first ground under it, or nothing
  * where the world has none there. */
 groundLevel(x:number,y:number,z:number):number|undefined;
 /** The player's own ped, which is the only ped the browser holds while the opening runs: its position in
  * native axes, the vehicle it is in if any, whether it has stopped, and its health. */
 playerPed():{
  /** GET_CHAR_COORDINATES position: the vehicle origin while seated; the actual ped matrix is separate. */
  position:{x:number;y:number;z:number};
  /** The vehicle it is in, as eVehicleAppearance and whether that vehicle is a train. */
  vehicle:{appearance:number;train:boolean;model?:number;inAirProper?:()=>boolean;
   /** He sits in one of its passenger seats, not at the wheel. */
   passenger?:boolean;passengerSeat?:number}|undefined;
  stopped:boolean;health:number;dead:boolean;
  /** CPlaceable::GetHeading in degrees, as the script reads a ped's. */
  heading?:number;
  /** CPed's actual matrix for offset commands; coordinate/heading commands select the vehicle separately. */
  matrix?:ReturnType<NonNullable<ScmWorldCommands['pedMatrix']>>;
  /** CEntity::GetAreaCode: the interior it is in, zero being the normal world. */
  areaCode:number;
  /** CPed::m_aWeapons as the types it carries, and the one it is holding. */
  /** GET_CHAR_SPEED: m_vecMoveSpeed's magnitude, units a second. */
  moveSpeed?:number;
  /** m_vecMoveSpeed across the ground (x and y), units a second. */
  groundSpeed?:number;
  weapons:{carried:readonly number[];active:{type:number;melee:boolean};
   /** CWeapon::m_nTotalAmmo of each weapon he carries. */
   ammo?:Readonly<Record<number,number>>};
  /** CPed::bFiringWeapon, CEntity::GetIsOnScreen, and whether it is sitting in the car it rides. */
  shooting:boolean;onScreen:boolean;sittingInCar:boolean;
 };
 /** What CPlayerPed::CanPlayerStartMission asks of the game and the player. */
 playerMissionGates():{
  statePlaying:boolean;coopGoingOn:boolean;inControl:boolean;driving:boolean;alive:boolean;
  physicalResponseTask:boolean;eventResponseTask:boolean;nonDrivePrimaryTask:boolean;attackTask:boolean;
  scriptCommandEvent:boolean;
 };
 /** CClothes::RebuildPlayer: refresh the host-owned player model after the script changes the description. */
 buildPlayerModel():void;
 /** CPlayerInfo::MakePlayerSafe with the state inverted, which is how the script takes control away. The
  * browser is a free-roam session the script only opens, so what a host does with this is its own. */
 setPlayerControl(control:boolean):void;
 /** TheText.LoadMissionText: the block of text a mission draws its messages from. */
 loadMissionText(name:string):void;
 /** The eLevelName of the map zone the player stands in. */
 playerCity():number;
 /** Mission dialogue: the SCRIPT pack's lines, loaded by sample (resolving once one can play, false when it cannot
  * be had), played and stopped by the script's one-based slot, and how long a loaded one runs. */
 /** The stream the beat tracks (and the mission-passed tune) play on (CAECutsceneTrackManager's channel). */
 beatTracks?:BeatTrackStream;
 /** CAudioEngine round those tracks: the radio and the ambience give way to them, and the radio comes back. */
 trackAudio?:TrackAudio;
 scriptSpeech?:{load(sample:number,scriptSlot?:number,signal?:AbortSignal):Promise<boolean>;play(scriptSlot:number,sample:number):MissionVoice|void;stop(scriptSlot:number):void;lengthMs(sample:number,scriptSlot?:number):number|undefined};
 /** A whole SCRIPT bank into mission audio slot `index` (zero-based), and the slot letting it go. */
 loadMissionBank?(index:number,bank:number,signal?:AbortSignal):Promise<boolean>;clearMissionBank?(index:number):void;
 /** CModelInfo::GetModelInfo by name: the model index, or -1. */
 modelIndex?(name:string):number;
 /** CPed::GiveWeapon, SetCurrentWeapon and m_fArmour on the player. */
 givePlayerWeapon?(weaponType:number,ammo:number):void;
 setPlayerCurrentWeapon?(weaponType:number):void;
 setPlayerArmour?(armour:number):void;
 /** CPed::m_fArmour on the player. */
 playerArmour?():number;
 /** The streamed-in placements of the named models (lower case) within `radius` of a native point, for the script
  * brains allocated to object models. */
 populationCenter?():{x:number;y:number;z:number};
 worldObjectsNear?(models:ReadonlySet<string>,x:number,y:number,radius:number):{key:string;model:string;position:[number,number,number];heading:number}[];
 /** Newly created actors, once each, for ALLOCATE_STREAMED_SCRIPT_TO_RANDOM_PED. */
 visitNewStreetPeds?(visit:(ped:unknown,pedType:number,model:number)=>void):void;
 /** The street peds a script may take (GET_RANDOM_CHAR_IN_ZONE): each with its ePedType, peds.ide model id, native
  * centre position, heading (degrees), health and whether a roof is over it; and the call that makes one PED_MISSION. */
 randomStreetPeds?():{ped:unknown;pedType:number;model:number;position:{x:number;y:number;z:number};heading:number;health:number;roofed:()=>boolean}[];
 /** CPedModelInfo::m_nPedFlags' bit 0 (peds.ide): the model buys drugs. */
 pedModelBuysDrugs?(model:number):boolean;
 /** Whether the map placement of this model at this native position has been knocked loose (no longer static). */
 placementUprooted?(model:string,position:readonly [number,number,number]):boolean;
 adoptStreetPed?(ped:unknown):void;
 /** CTheZones::GetLevelFromPosition for a native point. */
 cityAt?(x:number,y:number,z:number):number;
 /** Whether the archive holds the model a ped or vehicle id names (CStreaming's directory). */
 modelInArchive?(id:number):boolean;
 /** The peds.ide id of a ped model name. */
 pedModelId?(name:string):number|undefined;
 /** The taxi light of a script car, or of the player's own (undefined). */
 setTaxiLight?(vehicle:unknown,on:boolean):void;
 /** Take a listed placement out of the map (the script now draws and collides its own copy), or put it back. */
 takeWorldObject?(key:string,taken:boolean):boolean;
 /** The models whose IDE flags mark a garage door (0x800, CBaseModelInfo::IsGarageDoor), lower case. */
 garageDoorModels?():ReadonlySet<string>|undefined;
 /** CGarage's m_GarageAudio: a garage door's opening, opened, closing or closed, at the door (native). */
 garageDoorSound?(garage:string,event:number,position:{x:number;y:number;z:number}):void;
 /** m_bIsStaticWaitingForCollision on a script ped: set, and read. */
 scriptPedWaitForCollision?(ped:unknown):void;
 scriptPedWaitingForCollision?(ped:unknown):boolean;
 /** The follow camera turned to face along a heading (degrees, native), from in front. */
 setCameraInFrontOfHeading?(degrees:number):void;
 /** CCarCtrl::ScriptGenerateOneEmergencyServicesCar: a crewed emergency vehicle sent to the point. */
 scriptEmergencyServicesCar?(model:number,point:{x:number;y:number;z:number}):void;
 /** Fx_c::AddBlood (native axes). */
 addBlood?(position:{x:number;y:number;z:number},direction:{x:number;y:number;z:number},amount:number):void;
 /** A model's EFFECT_TRIGGER_POINT of that index, in the model's space. */
 mapAttractorExists?(key:string):boolean;
 mapAttractorsNear?(x:number,y:number,z:number,radius:number):WorldAttractor[];
 scriptAttractorScanDistance?(ped:unknown,effect:ScriptedAttractorScan,limit:number):number|undefined;
 nominateScriptAttractorPed?(ped:unknown,effect:ScriptedAttractorScan,distance:number):ScriptedAttractorCandidate|undefined;
 acceptsScriptAttractor?(ped:unknown):boolean;
 modelTriggerPoint?(model:string,index:number):[number,number,number]|undefined;
 /** CWeaponInfo::GetWeaponInfo(type): m_nSlot and m_nModelId1, or nothing before weapon.dat is in. */
 weaponTypeInfo?(weaponType:number):{slot:number;model:number}|undefined;
 /** The cutscene data the script asks for (CCutsceneMgr::LoadCutsceneData). A host that plays the cutscene answers
  * true and moves it on through cutsceneState; for any other the mission moves the state on itself, the data in at
  * once and the cutscene over as it starts, which keeps the script's own loop running rather than stalling it. */
 loadCutscene(name:string):boolean|void;
 /** The host's cutscene, once loadCutscene has answered true: loading or loaded (or failed, which the mission then
  * treats as a cutscene the host has not), whether its camera has reached the end (HasCutsceneFinished), whether
  * that was a skip, and GetCutsceneTimeInMilleseconds. */
 cutsceneState?():{state:'none'|'loading'|'loaded'|'failed';finished:boolean;skipped:boolean;timeMs:number}|undefined;
 /** CCutsceneMgr::StartCutscene on the host's cutscene; false if it could not start. */
 startCutscene?():boolean;
 /** CCutsceneMgr::DeleteCutsceneData. */
 clearCutscene?():void;
 /** Resolve an archive model to its shared numeric ID and streaming lifetime. */
 scriptModel?(model:number|string,specialName?:string):import('../engine/ScmModelRequests').ScriptModel|undefined;
 /** The archive animation dependency named by a model's IDE record. IDs also identify requests made by name. */
 scriptModelAnimation?(model:number|string):{id:number;block:string}|undefined;
 loadScriptAnimationBlock?(name:string):Promise<boolean>;
 /** The tags the browser's own tag manager holds: how many are sprayed, and what share of an area is. */
 tagsTagged():number;
 tagsPercentageInArea(x1:number,y1:number,x2:number,y2:number):number;
 /** SET_TAG_STATUS_IN_AREA and GET_NEAREST_TAG_POSITION through CTagManager. */
 setTagsInArea?(x1:number,y1:number,x2:number,y2:number,tagged:boolean):void;
 nearestTagPosition?(x:number,y:number,z:number):{x:number;y:number;z:number}|undefined;
 /** The share of the map the player's gang holds, which the browser's gang wars keep. */
 territoryUnderControlPercentage():number;
 /* The peds a script creates. As with the cars, the browser cannot build one inside the command, so the host
  * is asked and the pool holds the handle until the model is loaded. */
 spawnScriptPed(pedType:number,model:number|string,position:{x:number;y:number;z:number},leaving?:unknown):Promise<unknown>;
 /** CPopulation::AddPedInCar: the ped starts in a seat of a car the script already made, and rides there. */
 spawnScriptPedInCar(pedType:number,model:number|string,car:unknown,seat:number|'driver'):Promise<unknown>;
 /** The same with the occupation CPopulation::ChooseCivilianOccupationForVehicle would have picked for that car. */
 spawnScriptRandomPedInCar(car:unknown,seat:number|'driver'):Promise<unknown>;
 /** CPed::AttachPedToEntity: the ped rides on the car at an offset in the car's own axes. */
 /** `turret` is AttachPedToEntity's turret position for a ped the game attaches itself (the hot-dog vendor). */
 spawnScriptPedOnCar(pedType:number,model:number|string,car:unknown,offset:{x:number;y:number;z:number},turret?:number):Promise<unknown>;
 placeScriptPed(ped:unknown,position:ScriptPedPlacement):void;
 setScriptPedHeading(ped:unknown,degrees:number):void;
 /** Script coordinate/heading queries select the vehicle for a seated ped. The actual ped matrix is separate. */
 scriptPedPosition(ped:unknown):{x:number;y:number;z:number};
 scriptPedHeading(ped:unknown):number;
 /** CPed's matrix while seated; undefined lets the existing upright on-foot adapter answer. */
 scriptPedMatrix?(ped:unknown):ReturnType<NonNullable<ScmWorldCommands['pedMatrix']>>|undefined;
 scriptPedHealth(ped:unknown):number;
 setScriptPedHealth(ped:unknown,health:number):void;
 scriptPedArmour?(ped:unknown):number|undefined;
 setScriptPedArmour?(ped:unknown,armour:number):void;
 killScriptPed(ped:unknown,drowning?:boolean):void;
 setScriptPedAccuracy(ped:unknown,accuracy:number):void;
 /** CPed::m_nWeaponShootingRate, which CTaskSimpleGunControl's bursts and pauses read. */
 setScriptPedShootingRate?(ped:unknown,rate:number):void;
 setScriptPedInvulnerable(ped:unknown,enabled:boolean):void;
 setScriptPedProofs(ped:unknown,proofs:ScmPedProofs):void;
 scriptPedAlive(ped:unknown):boolean;
 removeScriptPed(ped:unknown):void;
 releaseScriptPed(ped:unknown,keepTask?:boolean):void;
 scriptPedSpeed(ped:unknown):number;
 /** GET_CHAR_VELOCITY: a script ped's m_vecMoveSpeed in native axes, units a second (its car's when it rides). */
 setScriptPedVelocity?(ped:unknown,velocity:{x:number;y:number;z:number}):void;
 scriptPedVelocity?(ped:unknown):{x:number;y:number;z:number};
 /** CPedStats heading change rate while attached, in degrees per native frame. */
 scriptPedHeadingRate?(ped:unknown):number;
 /** The vehicle model's native COL bounds. */
 scriptVehicleBounds?(car:unknown):{min:V3;max:V3}|undefined;
 /** Replace the selected loaded CBuilding's visual model and collision, preserving its IPL identity. */
 swapWorldBuildingModel?(point:V3,radius:number,from:number|string,to:number|string):void;
 scriptPedStanding(ped:unknown):boolean;
 scriptPedSubmerged(ped:unknown):boolean;
 /** CAutomobile::NitrousControl(count) on a car: nitro fitted with that many boosts. */
 giveScriptVehicleNitro?(car:unknown,boosts:number):void;
 /** SET_SWIM_SPEED: the speed of the ped's swim task, when it has one. */
 setScriptPedSwimSpeed?(ped:unknown,speed:number):void;
 scriptPedOnScreen(ped:unknown):boolean;
 /** Whether the player holds aim with this script ped under the crosshair (m_p3rdPersonMouseTarget). */
 playerMouseTargets(ped:unknown):boolean;
 setScriptPedVisible(ped:unknown,visible:boolean):void;
 /** A task the script gave the ped, already turned into something the browser can carry out. */
 giveScriptPedOrder(ped:unknown,order:ScriptedPedOrder):void;
 /** A sequence of tasks, run in order, and started again from the first when it repeats. */
 giveScriptPedSequence(ped:unknown,orders:readonly ScriptedPedOrder[],repeat:boolean,start?:number):void;
 /** Whether a script's ped is still carrying out the order or sequence it was given (CTaskManager still holds it). */
 scriptPedHasOrder?(ped:unknown):boolean;
 /** Nearest available vehicle in this ped's current scan, for a driving task with no named vehicle. */
 scriptPedDriverVehicle?(ped:unknown):{entity:unknown;model:number}|undefined;
 scriptPedArrested?(ped:unknown):boolean;
 /** CPedIntelligence's highest-priority event since the scripts last ran (0 for none), and the clearing of every
  * mission ped's once they have. */
 scriptPedHighestEvent?(ped:unknown):{type:number;priority:number}|undefined;
 clearScriptPedEvents?():void;
 /** TASK_COMPLEX_ENTER_CAR_AS_DRIVER/_AS_PASSENGER or GO_TO_CAR_DOOR_AND_STAND_STILL active: a script ped's, or the player's
  * (undefined ped). */
 /** Script orders carry a handle. A vehicle picked on the street may still need one. */
 entryTarget?(ped:unknown|undefined):({handle:number}|{entity:unknown;model:number})&{approaching:boolean}|undefined;
 /** vehicles.ide's class of a vehicle model (CVehicleModelInfo::m_nVehicleClass), or undefined for none. */
 vehicleModelClass?(model:number):string|undefined;
 /** The index of the task a ped's script sequence is on, -1 without one (a single task is none). */
 scriptPedSequenceProgress?(ped:unknown):number;
 /** The same for the player's own sequence. */
 playerSequenceProgress?():number;
 clearScriptPedTasks(ped:unknown):void;
 /** The script's tasks on the player's own ped (PlayerScriptTasks), and whether one still runs. */
 givePlayerOrders?(orders:readonly ScriptedPedOrder[],repeat:boolean,sequence?:boolean,start?:number):void|boolean;
 clearPlayerTasks?(immediately:boolean,scriptName?:string):void;
 playerHasScriptTask?():boolean;
 /** CWorld::ClearExcitingStuffFromArea round a point in the script's own coordinates. */
 clearArea(point:{x:number;y:number;z:number},radius:number,removeProjectilesAndShadows:boolean):void;
 /** CPlayerInfo::m_nPlayerState: PLAYERSTATE_PLAYING, HAS_DIED or HAS_BEEN_ARRESTED. */
 playerState?():'playing'|'dead'|'arrested';
 /** CFireManager::ExtinguishPoint over the host's own fires, in the script's coordinates. */
 worldFires?:ScmWorldCommands['worldFires'];
 extinguishFiresAtPoint?(point:{x:number;y:number;z:number},radius:number):void;
 /** Whether nothing solid stands between two points in the script's own coordinates. */
 lineOfSightClear(from:{x:number;y:number;z:number},to:{x:number;y:number;z:number},
  flags?:{buildings:boolean;vehicles:boolean;peds:boolean;objects:boolean;seeThrough?:boolean}):boolean;
 dismissSolicitation?():void;
 scriptPedRegisteredAtAttractor?(ped:unknown):boolean;
 scriptPedDeadCandidates?(ped:unknown|undefined):readonly {position:{x:number;y:number;z:number};ducking:boolean}[];
 /** CStreaming's random vehicle model in memory, with the class it belongs to. */
 randomVehicleInMemory():{model:number;vehicleClass:number}|undefined;
 /** CPickups::TestForPickupsInBubble round a native point. */
 pickupsInBubble?(p:{x:number;y:number;z:number},radius:number):boolean;
 /** The PICKUP_MONEY pickups (a script's money and a dead ped's wads) within the radius of a native point. */
 moneyPickupsInBubble?(p:{x:number;y:number;z:number},radius:number):boolean;
 /** CWorld::TestSphereAgainstWorld against vehicles only, native point. */
 vehicleInSphere?(p:{x:number;y:number;z:number},radius:number):boolean;
 /** Whether anything of the named kinds has its bounds in the native box (min and max corners). */
 areaOccupied?(min:{x:number;y:number;z:number},max:{x:number;y:number;z:number},kinds:{buildings:boolean;vehicles:boolean;peds:boolean;objects:boolean;dummies:boolean}):boolean;
 /** Whether any vehicle of these models has its position (script coordinates) in the box, ends included. */
 vehicleOfModelsInBox?(models:ReadonlySet<number>,min:{x:number;y:number;z:number},max:{x:number;y:number;z:number}):boolean;
 /** CEntryExitManager's nearest door to a point within a range, by its own pool index. */
 nearestEntryExit(x:number,y:number,radius:number):number|undefined;
 entryExitRadarPosition?(index:number,point:{x:number;y:number;z:number}):{x:number;y:number;z:number};
 /** Whether the ped is still answering an event of that type. */
 scriptPedRespondingTo(ped:unknown,event:number):boolean;
 giveScriptPedWeapon(ped:unknown,weaponType:number,ammo:number):void;
 /** CPed::ClearWeapon and CPed::ClearWeapons: a script ped's, or (with no ped) the player's. */
 clearPedWeapon?(ped:unknown|undefined,weaponType:number):void;clearPedWeapons?(ped:unknown|undefined):void;
 scriptPedWeapon(ped:unknown):{type:number;ammo:number}|undefined;
 setScriptPedAmmo(ped:unknown,ammo:number):void;
 setScriptPedFrozen(ped:unknown,frozen:boolean):void;
 setScriptPedWantedByPolice?(ped:unknown,wanted:boolean):void;
 scriptPedInAir(ped:unknown):boolean;
 scriptPedArea(ped:unknown):number|undefined;
 /** CPhysical::m_pEntityIgnoredCollision of a script ped: a script object's, or a map object's by its placement key, or
  * nothing. */
 setScriptPedIgnoredCollision?(ped:unknown,target:{object:number}|{world:string}|undefined):void;
 scriptPedActiveWeapon(ped:unknown):{type:number;melee:boolean};
 scriptPedShooting(ped:unknown):boolean;
 warpScriptPedToCoord(ped:unknown,position:{x:number;y:number;z:number}):void;
 scriptPedIsPlayingAnim(ped:unknown,animation:string):boolean;
 setScriptPedArea(ped:unknown,area:number):void;
 setScriptPedSkill(ped:unknown,skill:number):void;
 setScriptVehicleAutopilot(car:unknown,field:'cruiseSpeed'|'drivingStyle'|'cantGoAgainstTraffic'|'stayInSlowLane'|'stayInFastLane'|'avoidLevelTransitions',value:number):void;
 setScriptPedRelationship(ped:unknown,relationship:number,pedType:number):void;
 clearScriptPedRelationship(ped:unknown,relationship:number,pedType:number):void;
 clearScriptPedRelationships(ped:unknown,relationship:number):void;
 setScriptPedFlag(ped:unknown,flag:'notAllowedToDuck'|'stayInCarOnJack'|'doesntDropWeaponsWhenDead'|'getOutUpsideDownCar'|'bleeding'|'drownsInWater'|'neverLeavesGroup'|'canBeShotInVehicle'|'cantBeDraggedOut'|'loadsCollision'|'stayInSamePlace'|'kindaStayInSamePlace'|'deathPickupsPersist'|'targetPriority'|'stayOnBike'|'upperBodyDamageAnimsOnly',value:boolean):void;
 /** UPDATE_PICKUP_MONEY_PER_DAY reaching the drawn pickup. */
 setScriptPickupMoneyPerDay?(handle:number,moneyPerDay:number):void;
 setScriptPedCriticalHits(ped:unknown,suffers:boolean):void;
 /** CPed::bHasBulletProofVest of a script ped. */
 setScriptPedBulletProofVest?(ped:unknown,on:boolean):void;
 /** m_nTertiaryColor and m_nQuaternaryColor of a script's car (SET_EXTRA_CAR_COLOURS). */
 recolourScriptVehicleExtras?(car:unknown,tertiary:number,quaternary:number):void;
 /** vehicleFlags.bFreebies of a script's car. */
 setScriptVehicleFreebies?(car:unknown,on:boolean):void;
 /** vehicleFlags.bUseCarCheats of a script's car. */
 setScriptVehicleCarCheats?(car:unknown,on:boolean):void;
 /** PLAYER_TAKE_OFF_GOGGLES on the player (WeaponSystem.takeOffGoggles). */
 takeOffPlayerGoggles?(animate:boolean):void;
 /** FireOneInstantHitRound from one native point to another, with its intensity. */
 fireSingleRound?(from:{x:number;y:number;z:number},to:{x:number;y:number;z:number},intensity:number):void;
 /** CPostEffects::m_bNightVision and m_bInfraredVision (WeaponSystem.setVisionEffect), and the first read back. */
 setVisionEffect?(kind:'nightvision'|'infrared',on:boolean):void;
 nightVisionActive?():boolean;
 /** CGameLogic::ForceDeathRestart. */
 forceDeathRestart?():void;
 /** The handling's nMonetaryValue for a vehicle model. */
 vehicleModelValue?(model:number|string):number;
 /** SET_CAR_ROLL's matrix: the car's heading alone, then turned about the world's y axis by `roll` radians. */
 setScriptVehicleRoll?(car:unknown,roll:number):void;
 scriptPedAnimProgress(ped:unknown,animation:string):number|undefined;
 /** SET_CHAR_ANIM_SPEED and SET_CHAR_ANIM_CURRENT_TIME on the clip the ped plays by that name; `undefined` is the player. */
 setScriptPedAnim?(ped:unknown,animation:string,change:{speed?:number;progress?:number;playing?:boolean}):void;
 /** GET_CHAR_ANIM_CURRENT_TIME on the player. */
 playerAnimProgress?(animation:string):number|undefined;
 /** An omitted speaker denotes the player. Mission audio plays on separate channels. */
 stopPedSpeech?(ped?:object):void;
 pedSpeechPlaying?(ped?:object):boolean;
 sayPedContext?(phrase:number,position:{x:number;y:number;z:number},ped:object|undefined,forceAudible:boolean,frontEnd:boolean):number;
 hideScriptPedWeapon(ped:unknown,hidden:boolean):void;
 /** CExplosion::AddExplosion at a point in the script's own coordinates; `sound` false for ADD_EXPLOSION_NO_SOUND. */
 addExplosion(position:{x:number;y:number;z:number},type:number,options?:{sound?:boolean}):void;
 /** The CAutomobile a car handle stands for, for the component commands; nothing for a bike, boat or aircraft. */
 scriptCarComponents?(car:unknown):ScmCarComponents|undefined;
 /** The named clip's total time in ms while the player or a script ped plays it (GET_CHAR_ANIM_TOTAL_TIME). */
 playerAnimTotalTime?(animation:string):number|undefined;
 scriptPedAnimTotalTime?(ped:unknown,animation:string):number|undefined;
 /** CPed::bIsDucking of the player and of a script ped. */
 playerDucking?():boolean;
 scriptPedDucking?(ped:unknown):boolean;
 /** The player climbs (CTaskSimpleClimb), and holds the horn while driving. */
 playerClimbing?():boolean;
 /** CPed::bStuckUnderCar, set by the get-up task; distinct from the collision-push stuck flag. */
 playerStuckUnderCar?():boolean;
 scriptPedStuckUnderCar?(ped:unknown):boolean;
 /** ADD_SMOKE_PARTICLE into the shared native static smoke system. */
 addScriptSmokeParticle?(position:readonly [number,number,number],velocity:readonly [number,number,number],r:number,g:number,b:number,a:number,size:number,life:number):void;
 /** CAutoPilot::m_ObstructingEntity when it is a still-live vehicle. */
 scriptVehicleBlockingCar?(car:unknown):{entity:unknown;model:number}|undefined;
 playerPressingHorn?():boolean;
 /** The world's weekday (Simulation.weekDay), which the script clock follows. */
 setWorldWeekDay?(day:number):void;
 /** CPopCycle::m_nCurrentZoneType. */
 populationZoneType?():number;
 /** Whether a script object's collision moved from `from` to `to` (native) would overlap a body that is not fixed. */
 scriptObjectBlockedAt?(handle:number,from:{x:number;y:number;z:number},to:{x:number;y:number;z:number}):boolean;
 /** CPhysical::TestCollision(false), or undefined while the object's COL is loading. */
 scriptObjectIntersectingWorld?(handle:number):boolean|undefined;
 /** CShadows::RemoveOilInArea's normalized bounds (x min/max, then y min/max). */
 removeScriptOilPuddles?(minX:number,maxX:number,minY:number,maxY:number):void;
 /** Streams an animation block (an .ifp of the archive) in ahead of its first clip. */
 preloadAnimationBlock?(block:string):void;
 /** CTaskSimpleHoldEntity's partial clip on the player (a CARRY clip name), or none. */
 setPlayerCarryPose?(clip:string|undefined):void;
 setScriptPedCarryPose?(ped:unknown,clip:string|undefined):void;
 /** Any ped of the pool (the player too) other than the one named within the radius of a native point. */
 anyPedNear?(at:{x:number;y:number;z:number},radius:number,except:unknown,exceptPlayer:boolean):boolean;
 /** GET_CAR_COLOURS and GET_EXTRA_CAR_COLOURS: the four paint slots' palette entries (CVehicle::m_nPrimaryColor to
  * m_nQuaternaryColor). */
 scriptVehicleColours?(car:unknown):{primary:number;secondary:number;tertiary:number;quaternary:number};
 /** SET_CAR_AS_MISSION_CAR: the vehicle becomes the script's (MISSION_VEHICLE), which the population keeps. */
 claimScriptVehicle?(car:unknown):void;
 /** A model's vehicles.ide type; undefined for no vehicle, null while the vehicle catalog loads. */
 vehicleModelType?(model:number|string):string|undefined|null;
 /** m_fAirResistance as the handling's drag times the scale; false for a vehicle whose motion here has none. */
 setScriptVehicleAirResistance?(car:unknown,multiplier:number):boolean;
 /** m_bIsStaticWaitingForCollision on a vehicle. */
 scriptVehicleWaitingForCollision?(car:unknown):boolean;
 /** DRAW_CROSSHAIR. */
 setForceCrosshair?(state:boolean):void;
 /** STATUS_WRECKED or bIsDrowning: what IS_CAR_DEAD asks. */
 scriptVehicleIsDead(car:unknown):boolean;
 /** CPlane::SetGearUp / SetGearDown on a script's aircraft (nothing for a vehicle that is not one). */
 setScriptPlaneGear?(vehicle:unknown,up:boolean):void;
 /** CPlane::m_fLandingGearStatus of a script's aircraft (0 down, 1 up; 0 for a vehicle that is not one). */
 scriptPlaneGearStatus?(vehicle:unknown):number;
 /** PLANE_STARTS_IN_AIR on a script's aircraft. */
 scriptPlaneStartsInAir?(vehicle:unknown):void;
 /** m_pEntityIgnoredCollision: the object and the car pass through each other until they part; undefined while the
  * object's collision loads, false for a vehicle that is no automobile here. */
 sortOutScriptObjectCollisionWithCar?(object:number,car:unknown):boolean|undefined;
 /** A vehicle model's collision bounding box; undefined while it loads, null for a model that is no vehicle. */
 vehicleModelBounds?(model:number):{min:{x:number;y:number;z:number};max:{x:number;y:number;z:number}}|null|undefined;
 /** An object model's COL bounding box: undefined while it is read, null when there is none. */
 objectModelBounds?(model:number|string):{min:{x:number;y:number;z:number};max:{x:number;y:number;z:number}}|null|undefined;
 /** Whether a vehicle drowns the peds sat in it: bIsDrowning, and not bWaterTight. */
 scriptVehicleDrownsOccupants?(car:unknown):boolean;
 /** SET_CAR_WATERTIGHT: bWaterTight on a car or a bike. */
 setScriptVehicleWatertight?(car:unknown,state:boolean):void;
 /** vehicleFlags.bIsDamaged. */
 scriptVehicleVisiblyDamaged?(car:unknown):boolean;
 /** CPhysical::ApplyForce on a script car; false for a vehicle the browser cannot push so. */
 applyScriptVehicleForce?(car:unknown,force:{x:number;y:number;z:number},offset:{x:number;y:number;z:number}):boolean;
 /** CPed::bDoesntListenToPlayerGroupCommands, the other way round. */
 setScriptPedListensToGroupCommands?(ped:unknown,listens:boolean):void;
 /** ENABLE_ENTRY_EXIT_PLAYER_GROUP_WARPING: ENEX_FLAG_ACCEPT_NPC_GROUP on the entrances near a point. */
 setEntryExitGroupWarping?(x:number,y:number,radius:number,on:boolean):void;
 /** CTaskSimpleGangDriveBy on a rider (TASK_DRIVE_BY): false for a ped not riding. */
 setScriptPedDriveBy?(ped:unknown,task:Extract<ScmScriptedTask,{kind:'driveBy'}>):ScriptCarTaskHandle|undefined;
 clearScriptPedDriveBy?(ped:unknown):void;
 /** A ped's bone (by skeleton tag) as native rows and position: 'player' for the player's own ped. */
 /** Minus the object's COL bounding box's lowest z (0 until the collision is in): how far its origin sits above its base. */
 scriptObjectBaseOffset?(handle:number):number;
 scriptPedBoneMatrix?(ped:unknown,tag:number):{position:V3;right:V3;forward:V3;up:V3}|undefined;
 /** CPhysical::m_vecTurnSpeed from the script's radians a second, set or added. */
 setScriptVehicleTurnSpeed?(car:unknown,speed:{x:number;y:number;z:number},add:boolean):void;
 setScriptVehicleCanBurstTyres(car:unknown,canBurst:boolean):void;
 /** SET_CAR_HEAVY: physicalFlags.bMakeMassTwiceAsBig. */
 setScriptVehicleHeavy?(car:unknown,heavy:boolean):void;
 setScriptVehicleOnlyDamagedByPlayer(car:unknown,enabled:boolean):void;
 /** vehicleFlags.bVehicleCanBeTargettedByHS (VEHICLE_CAN_BE_TARGETTED_BY_HS_MISSILE). */
 setScriptVehicleHeatSeekTargetable(car:unknown,targetable:boolean):void;
 /** CProjectileInfo::IsProjectileInRange over a native box. */
 projectilesInBox(min:{x:number;y:number;z:number},max:{x:number;y:number;z:number},destroy:boolean):boolean;
 /** CHANGE_CAR_COLOUR: the two paint slots take the palette entries the script names. */
 recolourScriptVehicle(car:unknown,primary:number,secondary:number):void;
 /** Whoever last hurt the ped, as the browser's own objects, for the caller to name. */
 scriptPedLastDamagedBy(ped:unknown):{player?:true;ped?:unknown;car?:unknown}|undefined;
 /** CUpsideDownCarCheck::IsCarUpsideDown for a car. */
 scriptVehicleUpsideDownForCheck?(car:unknown):boolean;
 /** The host's driver seat on vehicles borrowed from the population. */
 scriptVehicleDriverSeated?(car:unknown):boolean;
 /** The host's existing driver object, when it can hand that actor to the script pool. */
 scriptVehicleDriverPed?(car:unknown):{ped:unknown;pedType:number;model:number|string}|undefined;
 /** A car's autopilot route: the node it set out from and the one it is on its way to. */
 scriptVehicleRouteNodes?(car:unknown):{starting:PathNode;current:PathNode}|undefined;
 /** CPed::m_nLastWeaponDamage (-1 for none) for a script ped and for the player, and their clearing; the ped's
  * m_pLastEntityDamage cleared. */
 scriptPedLastWeaponDamage?(ped:unknown):number;
 clearScriptPedLastWeaponDamage?(ped:unknown):void;
 clearScriptPedLastDamagedBy?(ped:unknown):void;
 playerLastWeaponDamage?():number;
 clearPlayerLastWeaponDamage?():void;
 /** CVehicle::m_nMaxPassengers, and CAutomobile::BurstTyre with its physical effect. */
 scriptVehicleMaximumPassengers?(car:unknown):number;
 burstScriptVehicleTyre?(car:unknown,wheel:number):void;
 /** CExplosion::TestForExplosionInArea over the active explosions (native box). */
 explosionInArea?(type:number,min:{x:number;y:number;z:number},max:{x:number;y:number;z:number}):boolean;
 /** CEntity::GetDistanceFromCentreOfMassToBaseOfModel for a car (-its bounding box's lowest z); ClearSpaceForMissionEntity
  * round it where it stands; and its script mission joined to the roads again after a teleport. */
 scriptVehicleBaseOffset?(car:unknown):number;
 clearSpaceForScriptVehicle?(car:unknown):void;
 rejoinScriptVehicleRoads?(car:unknown):void;
 resumeScriptVehicleAfterWarp?(car:unknown):void;
 /** C3dMarkers::User3dMarkerSet (an eHudColours colour) and User3dMarkerDelete. */
 createScriptUser3dMarker?(x:number,y:number,z:number,colour:number):number;
 removeScriptUser3dMarker?(index:number):void;
 /** CBirds::CreateNumberOfBirds in native coordinates, using the shared ambient bird pool, without obstacle checks. */
 createScriptBirds?(from:readonly [number,number,number],to:readonly [number,number,number],count:number,biome:number):void;
 /** CVisibilityPlugins::SetClumpAlpha, a raw signed integer; UpdateClumpAlpha subsequently raises it. */
 setScriptVehicleClumpAlpha?(vehicle:unknown,alpha:number):void;
 /** Whether a ped swims (CTaskSimpleSwim): the player's own, and a script ped's. */
 playerSwimming?():boolean;
 /** CTaskSimpleSwim::m_nSwimState of the player's swim (eSwimState, 0 treading to 5 back to the surface). */
 playerSwimState?():number;
 scriptPedSwimming?(ped:unknown):boolean;
 /** CGangWars::GangWarFightingGoingOn. */
 gangWarFightingGoingOn?():boolean;
 /** CGangWars::GangWarGoingOn: a war under way, or a defensive attack the player has been told of. */
 gangWarGoingOn?():boolean;
 /** A script ped in the player's group follows him on foot as his recruits do, or stops. */
 setScriptPedFollowsPlayer?(ped:unknown,follows:boolean,stay?:boolean):void;
 orderPlayerGroup?(follow:boolean):void;
 /** The living street recruits in the player's group, on foot or riding with him. */
 playerStreetGroupFollowers?():number;
 /** Live on-foot recruits whose population ownership stays with the world. */
 playerStreetGroupMembers?():readonly {ped:unknown;pedType:number;model?:number|string}[];
 /** CPostEffects::ScriptDarknessFilterSwitch and ScriptHeatHazeFXSwitch. */
 setDarknessFilter?(enable:boolean,alpha:number):void;
 setHeatHazeFX?(enable:boolean):void;
 /** CPed::m_nFightingStyle and m_nAllowedAttackMoves (GIVE_MELEE_ATTACK_TO_CHAR); `undefined` is the player. */
 setPedFightingStyle?(ped:unknown,style:number,moves:number):void;
 /** TASK_PLAY_ANIM on a ped in a seat: the clip plays where it sits (seconds Infinity for no time of its own). */
 playScriptRiderClip?(ped:unknown,clip:{file:string;name:string;loop:boolean;hold:boolean;seconds:number}):void;
 /** Whether the seated clip is over: its time out, or a clip not looping at its end, or one that could not load. */
 scriptRiderClipDone?(ped:unknown):boolean;
 /** The seated clip goes (a held one is let go), as the ped's next task starts. */
 clearScriptRiderClip?(ped:unknown):void;
 /** CEntity::SetAreaCode for a car. */
 setScriptVehicleArea?(car:unknown,area:number):void;
 /** CGameLogic::SetUpSkip (a native point and heading in degrees), ClearSkip(false) and IsSkipWaitingForScriptToFadeIn. */
 setUpScriptSkip?(position:readonly [number,number,number],heading:number,afterMission:boolean,vehicle:unknown,finishedByScript:boolean):void;
 clearScriptSkip?():void;
 isScriptSkipWaitingForFadeIn?():boolean;
 /** The car path areas CPathFind has loaded, or nothing before any have. */
 carPathAreas?():ReadonlyMap<number,PathArea>|undefined;
 /** CVehicle::m_pLastDamageEntity and m_nLastWeaponDamageType, as the browser's own objects, and their clearing. */
 scriptVehicleLastDamagedBy?(car:unknown):{player?:true;ped?:unknown;car?:unknown}|undefined;
 scriptVehicleLastWeaponDamage?(car:unknown):number;
 clearScriptVehicleLastDamagedBy?(car:unknown):void;
 clearScriptVehicleLastWeaponDamage?(car:unknown):void;
 /** CHud: whether a message the script put up is still on screen, and whether a help message is. */
 messageShowing():boolean;
 /** Where the camera is, what it looks along, and its field of view, in the script's own coordinates. */
 cameraSource():{x:number;y:number;z:number};
 cameraFront():{x:number;y:number;z:number};
 cameraFov():number;
 setCameraInFrontOfPlayer():void;
 helpMessageShowing():boolean;
 /** Whether the help box is up with the text a GXT key names. */
 helpMessageShowingKey?(key:string):boolean;
 /** The civilian model the zone roster would have used, for the random ped the game picks itself. */
 randomCivilianModel():number|string|undefined;
 setScriptPedRange(ped:unknown,range:'informFriends'|'followNodeThreshold'|'sense',value:number):void;
 /* Fx_c's systems. The matrix is the twelve numbers FxMatrix holds — three rows of axes and a position — in
  * the script's own coordinates; nothing comes back when the archive has no system of that name. */
 /* `hanging` says the matrix is the parent FxSystem_c::SetMatrix will replace, rather than the placement the
  * system keeps for itself; a system that follows something needs the first, and one standing at a point the
  * second, because the two are multiplied together. */
 createScriptFx(name:string,matrix:readonly number[],ignoreBoundingChecks:boolean,hanging:boolean):unknown|undefined;
 setScriptFxMatrix(system:unknown,matrix:readonly number[]):void;
 playScriptFx(system:unknown,andKill:boolean):void;
 stopScriptFx(system:unknown):void;
 killScriptFx(system:unknown):void;
 /** Whether a point in the script's own coordinates is under the water. */
 pointUnderWater(position:{x:number;y:number;z:number}):boolean;
 /** What CCamera::Restore asks of the player. */
 playerCameraState():{inVehicle:boolean;enteringCar:boolean;exitingCar:boolean};
 setScriptPedDecisionMaker(ped:unknown,decisionMaker:number):void;
 setScriptPedNeverTargeted(ped:unknown,enabled:boolean):void;
 clearScriptPedLookAt(ped:unknown):void;
 /** SET_CHAR_MONEY: m_nMoneyCount as an int16, and bMoneyHasBeenGivenByScript. */
 setScriptPedMoney?(ped:unknown,money:number):void;
 /** HAS_CHAR_BEEN_PHOTOGRAPHED: the ped's bHasBeenPhotographed, cleared as it is read. */
 takeScriptPedPhotographed?(ped:unknown):boolean;
 /** CPhysical::m_vecMoveSpeed in units a second (× 50), script axes. */
 scriptVehicleVelocity?(car:unknown):{x:number;y:number;z:number};
 /** CAutomobile::UpdateMovingCollision and GetMovingCollisionOffset. */
 controlScriptVehicleMovingPart?(car:unknown,angle:number):void;
 scriptVehicleMovingComponentOffset?(car:unknown):number;
 scriptVehicleDoorAngle?(car:unknown,door:number):number;
 fireScriptHunterGun?(car:unknown,matrix:import('./nativeHunterGun').HunterGunMatrix,nowMs:number,timeStep:number):void;
 setScriptVehicleQuaternion?(car:unknown,q:{x:number;y:number;z:number;w:number}):void;
 scriptVehicleMatrix(car:unknown):{right:{x:number;y:number;z:number};forward:{x:number;y:number;z:number};up:{x:number;y:number;z:number};position:{x:number;y:number;z:number}};
 setScriptVehicleFrozen(car:unknown,frozen:boolean,preserveVelocity?:boolean):void;
 isHeldBicycle?(vehicle:unknown):boolean|undefined;
 /** ANCHOR_BOAT: false for a vehicle that is not a boat. */
 setScriptBoatAnchored?(car:unknown,anchored:boolean):boolean;
 /** SET_VEHICLE_IS_CONSIDERED_BY_PLAYER: CVehicle::bConsideredByPlayer. */
 setScriptVehicleConsideredByPlayer?(car:unknown,state:boolean):void;
 /** CPhysical::GetHasCollidedWith between two entities as they stand: their collision touches this frame. */
 scriptEntitiesTouching?(a:ScmTouchEntity,b:ScmTouchEntity):boolean;
 /** Whether a script object's collision touches anything but itself (its m_apCollidedEntities is not empty). */
 scriptObjectTouchingAnything?(handle:number):boolean;
 /** CAnimBlendHierarchy::m_fTotalTime of a clip in a script's animation block, seconds, once read. */
 scriptObjectAnimLength?(block:string,name:string):Promise<number|undefined>;
 /** SET_UPSIDEDOWN_CAR_NOT_DAMAGED: autoFlags.bDoesNotGetDamagedUpsideDown. */
 setScriptVehicleUpsideDownNotDamaged?(car:unknown,state:boolean):void;
 setScriptVehicleForwardSpeed(car:unknown,forwardSpeed:number):void;
 damageScriptPed(ped:unknown,amount:number,damageArmour:boolean):void;
 /* The cars a script creates. The browser builds one only once its model is streamed, so the host is asked to
  * spawn and the pool holds the handle in the meantime; everything the script says before the car arrives is
  * applied when it does. */
 /** The car the player drives, as the scriptVehicle* methods take it, when it is a car the browser can answer for. */
 playerVehicleEntity?():unknown|undefined;
 /** GET_RANDOM_CAR_OF_TYPE_IN_AREA's search over the vehicle pool (native area corners, either order): the first car
  * or bike from the pool's top down (here the newest first), a law enforcer only when `lawEnforcers`, of `model` (any
  * when negative), that CVehicle::CanBeDeleted (not a mission vehicle, nobody getting in or out), standing inside. */
 /** CShotInfo's flamethrower shots in use, their origins (native). */
 flamethrowerShots?():readonly {x:number;y:number;z:number}[];
 randomCarOfTypeInArea?(x1:number,y1:number,x2:number,y2:number,model:number,lawEnforcers:boolean):{entity:unknown;model:number}|undefined;
 /** GET_RANDOM_CAR_IN_SPHERE_NO_SAVE's search (iOS 0x1001f6970): from the pool's top down, the nearest car or bike, not a
  * law enforcer, of `model` (any when negative), that CanBeDeleted, strictly inside the sphere. */
 nearestCarInSphere?(x:number,y:number,z:number,radius:number,model:number):{entity:unknown;model:number}|undefined;
 /** Where the player's vehicle of any kind is and how it lies: native position, axes and CPlaceable::GetHeading in degrees. */
 playerVehiclePose?():{position:{x:number;y:number;z:number};right:{x:number;y:number;z:number};forward:{x:number;y:number;z:number};up:{x:number;y:number;z:number};heading:number}|undefined;
 spawnScriptVehicle(model:number|string,position:{x:number;y:number;z:number},heading:number,takeComponents?:TakeVehicleExtraSlots,takePlate?:()=>string|undefined):Promise<unknown>;
 placeScriptVehicle(car:unknown,position:ScriptVehiclePlacement,heading:number,headingOnly?:true):void;
 /** Fx_c::AddSparks (g_fx), native: the point, the unit direction, its force, the count, no spread across, prt_spark_2,
  * spread 0.4 and life 1 as ADD_SPARKS gives them. */
 addSparks?(origin:{x:number;y:number;z:number},direction:{x:number;y:number;z:number},force:number,amount:number):void;
 /** Fx_c::TriggerGunshot: the muzzle flash and smoke at a point along a direction (native axes). */
 triggerGunshot?(origin:{x:number;y:number;z:number},direction:{x:number;y:number;z:number}):void;
 /** ATTACH_CAR_TO_CAR: CPhysical::AttachEntityToEntity of one script vehicle on another, the offset and rotation
  * (radians) native, or neither to keep where it sits relative to the parent. */
 attachScriptVehicle?(child:unknown,parent:unknown,offset?:{x:number;y:number;z:number},rotation?:{x:number;y:number;z:number}):void;
 /** The same with one of the script's objects (its handle) for the parent (ATTACH_CAR_TO_OBJECT). */
 attachScriptVehicleToObject?(child:unknown,object:number,offset:{x:number;y:number;z:number},rotation:{x:number;y:number;z:number}):void;
 /** CPhysical::m_pAttachedTo of a vehicle is set. */
 scriptVehicleAttached?(car:unknown):boolean;
 /** The vehicle pool from its last: the first car or bike (by appearance) of the model (any when negative) that
  * CanBeDeleted and whose native place passes `inside`. */
 randomCarOfTypeInAngledArea?(inside:(p:{x:number;y:number})=>boolean,model:number):{entity:unknown;model:number}|undefined;
 /** The vehicles within a radius of a native point as a crane's hook scans them, the pool's last first. */
 ropeVehicleCandidates?(point:{x:number;y:number;z:number},radius:number):import('./nativeRope').RopeCandidate<unknown>[];
 /** A vehicle as a rope reads and moves it, native. */
 ropeVehicleBody?(car:unknown):import('./ScmRopes').RopeVehicle|undefined;
 /** physicalFlags.bCarriedByRope of a vehicle a crane's hook takes or lets go. */
 scriptVehicleCarriedByRope?(car:unknown,carried:boolean):void;
 /** What a SAM site aims at: the player's aircraft or boat, or the player on the jetpack (native), if any. */
 samSiteTarget?():{x:number;y:number;z:number}|undefined;
 /** CProjectileInfo::AddProjectile of a SAM site's heat-seeking rocket at the player (native point and direction). */
 fireSamRocket?(origin:{x:number;y:number;z:number},direction:{x:number;y:number;z:number}):void;
 /** WINCH_CAN_PICK_VEHICLE_UP: CVehicle's bWinchCanPickMeUp, which the constructor sets. */
 setScriptVehicleWinchCanPickUp?(car:unknown,state:boolean):void;
 /** DETACH_CAR: CPhysical::DettachEntityFromEntity, the push's turns in radians and its size in units a frame. */
 detachScriptVehicle?(child:unknown,x:number,y:number,push:number,applyTurnForce:boolean):void;
 scriptVehiclePosition(car:unknown):{x:number;y:number;z:number};
 /** The top of a script car's collision box above its origin (GetColModel()->GetBoundingBox().m_vecMax.z). */
 scriptVehicleBoxTop?(car:unknown):number;
 scriptVehicleHeading(car:unknown):number;
 scriptVehicleAlive(car:unknown):boolean;
 removeScriptVehicle(car:unknown):void;
 scriptVehicleHealth(car:unknown):number;
 setScriptVehicleHealth(car:unknown,health:number):void;
 scriptVehicleSpeed(car:unknown):number;
 scriptVehicleStopped(car:unknown):boolean;
 scriptVehicleOnFire(car:unknown):boolean;
 scriptVehicleOnScreen(car:unknown):boolean;
 explodeScriptVehicle(car:unknown):void;
 /** CAutomobile::BlowUpCarCutSceneNoExtras on a car (a bike, boat or plane blows up as usual). */
 explodeScriptVehicleInCutscene?(car:unknown,o:{shake:boolean;bits:boolean;explosion:boolean;sound:boolean}):void;
 fixScriptVehicle(car:unknown):void;
 setScriptVehicleVisible(car:unknown,visible:boolean):void;
 setScriptVehicleProofs(car:unknown,proofs:ScmPedProofs):void;
 setScriptVehicleCanBeDamaged(car:unknown,canBeDamaged:boolean):void;
 setScriptVehicleDoorLock(car:unknown,locked:boolean):void;
 /** vehicleFlags.bSirenOrAlarm and autoFlags.bCanBeVisiblyDamaged. */
 setScriptVehicleSiren?(car:unknown,on:boolean):void;
 setScriptVehicleCanBeVisiblyDamaged?(car:unknown,state:boolean):void;
 /** CTimer::ms_fTimeScale, which the game's cheats and the script share. */
 setTimeScale?(scale:number):void;
 /** CEntity::SetUsesCollision on a script ped and on the player. */
 setScriptPedCollision?(ped:unknown,uses:boolean):void;
 /** handlingFlags.bHydraulicInst on a car: whether it is fitted, and AddVehicleUpgrade or RemoveVehicleUpgrade of
  * MI_HYDRAULICS. */
 scriptVehicleHasHydraulics?(car:unknown):boolean;
 /** CONTROL_CAR_HYDRAULICS's corners (null: RESET_VEHICLE_HYDRAULICS); false for a vehicle without hydraulics here. */
 setScriptVehicleHydraulicLevels?(car:unknown,wheels:{frontLeft:number;rearLeft:number;frontRight:number;rearRight:number}|null):boolean;
 setScriptVehicleHydraulics?(car:unknown,fitted:boolean):void;
 /** CVehicle::m_nHandlingFlags as the car's handling line gives them. */
 scriptVehicleHandlingFlags?(car:unknown):number;
 /** The vehicle catalog's upgrade tables: a vehicle model's upgrades (m_anUpgrades), an upgrade's eVehicleModSlot, a
  * model's paintjob count (GetNumRemaps) and colour variation count (m_nNumColorVariations). */
 vehicleUpgradeTables?():{upgradesOf(model:number):readonly number[];modSlotOf(model:number):number;remapCount(model:number):number;colourCount(model:number):number;upgradeId(name:string):number|undefined}|undefined;
 setScriptVehicleUpgradeRequired?(model:number|string,required:boolean):void;
 scriptVehicleUpgradeLoaded?(model:number|string):boolean;
 /** A script car's paintjob (CVehicle::GetRemapIndex, -1 none). */
 scriptVehiclePaintjob?(car:unknown):number;
 /** CVehicle::SetRemap on a script car: its model's paintjob `index`, -1 none. */
 giveScriptVehiclePaintjob?(car:unknown,index:number):void;
 /** The upgrade fitted in a car's mod slot (eVehicleModSlot), -1 for none. */
 scriptVehicleUpgradeInSlot?(car:unknown,slot:number):number;
 /** CVehicle::AddVehicleUpgrade on a car (the upgrade it replaced comes back, -1 for none) and RemoveVehicleUpgrade. */
 fitVehicleUpgrade?(car:unknown,model:number):number;
 removeVehicleUpgrade?(car:unknown,model:number):void;
 /** IsValidModForVehicle and AddVehicleUpgrade on the player's vehicle, for CShopping. */
 isValidModForPlayerVehicle?(model:number):boolean;
 fitPlayerVehicleUpgrade?(model:number):void;
 /** CShopping::StoreVehicleMods and RestoreVehicleMods on the player's vehicle. */
 storePlayerVehicleMods?():void;
 restorePlayerVehicleMods?():void;
 /** CWanted::ClearWantedLevelAndGoOnParole on the player's. */
 playerGoOnParole?():void;
 /** A script car's handling model flags (m_nModelFlags), which set vehicleFlags.bIsBig among others. */
 scriptVehicleOnRails?(car:unknown):boolean;
 scriptVehicleModelFlags?(car:unknown):number;
 /** CVehicle::m_fDirtLevel. */
 setScriptVehicleDirtLevel?(car:unknown,level:number):void;
 /** CPlayerPed's jetpack task: whether the player wears one and flies it. */
 playerUsingJetpack?():boolean;
 /** CGameLogic's penalty switches: whether money and weapons go with the next death or arrest. */
 setDeathPenalties?(apply:boolean):void;
 setArrestPenalties?(apply:boolean):void;
 /** CAutomobile::OpenDoor with the eDoors index the script names and an open ratio. */
 openScriptVehicleDoor?(car:unknown,door:number,ratio:number):void;
 /** GetPositionToOpenCarDoor for a seat of a script car, in the script's coordinates, on the ground. */
 scriptVehicleSeatDoor?(car:unknown,seat:'driver'|number):{x:number;y:number;z:number}|undefined;
 /** CVehicle::CanPedStepOutCar(false): the car is still enough to step out of. */
 scriptVehicleStill?(car:unknown):boolean;
 /** Starts a seated occupant's visible exit. The handle owns that request until the ped is set out. */
 animateScriptOccupantExit?(car:unknown,ped:unknown,seat:'driver'|number,stillSeated:()=>boolean):ScriptCarTaskHandle|undefined;
 animateScriptOccupantShuffle?(car:unknown,ped:unknown,to:'driver'|number):ScriptCarTaskHandle|undefined;
 reseatScriptOccupant?(ped:unknown,seat:'driver'|number):boolean|undefined;
 /** CTaskSimpleCarJumpOut for a ped set out of a moving car: CAR_rollout_LHS or _RHS with the car's speed. */
 rollOutScriptPed?(ped:unknown,velocity:{x:number;z:number},clip:'car_rollout_lhs'|'car_rollout_rhs'):void;
 /** CCarAI's coordinate missions on a script car (ScriptCarMissions), in the script's coordinates, and
  * m_nStraightLineDistance. */
 driveScriptVehicleTo?(car:unknown,goal:{x:number;y:number;z:number},o:{cruise:number;style:number;accurate:boolean;straight:boolean;racing?:'always'|'orStraight'}):void;
 startScriptVehicleCoordinateTask?(car:unknown,goal:{x:number;y:number;z:number},o:CoordinateDriveTaskOptions,driver:()=>unknown):ScriptCarTaskHandle|undefined;
 setScriptVehicleStraightLineDistance?(car:unknown,distance:number):void;
 /** Clear only the autopilot mission, or also cancel the seated task when its driver stops. */
 stopScriptVehicle?(car:unknown,endTask?:boolean):void;
 /** CAutoPilot's temporary action for its time, and MISSION_CRUISE, on a script car. */
 scriptVehicleTempAction?(car:unknown,action:number,seconds:number):ScriptCarTaskHandle|undefined;
 scriptVehicleWander?(car:unknown,o:{cruise:number;style:number}):void;
 /** CTaskComplexCarDriveMission's autopilot mission (eCarMission) against a target car, or the player with none;
  * false for a mission the browser does not drive. */
 scriptVehicleCarMission?(car:unknown,o:{mission:number;target?:unknown;cruise:number;style:number}):boolean;
 /** SET_CAR_FOLLOW_CAR: the car follows `leader` at `distance` on its own cruise speed and style. */
 scriptVehicleFollowCar?(car:unknown,leader:unknown,distance:number):boolean;
 scriptVehicleEscortCar?(car:unknown,leader:unknown,side:EscortSide):boolean;
 setPlayerCollision?(uses:boolean):void;
 /** CWorld::StopAllLawEnforcersInTheirTracks. */
 stopAllLawEnforcers():void;
 /** CPlayerInfo::MakePlayerSafe with its radius, and the maxima the script raises. */
 makePlayerSafe(safe:boolean,radius:number):void;
 /** CWorld::SetAllCarsCanBeDamaged: vehicleFlags.bCanBeDamaged on every vehicle there is. */
 setAllVehiclesCanBeDamaged?(state:boolean):void;
 /** CHeli::SwitchPoliceHelis, CRoadBlocks::RegisterScriptRoadBlock (native corners, gang or police) and
  * ClearScriptRoadBlocks. */
 switchPoliceHelis?(state:boolean):void;
 /** The player group's limits: SET_SCRIPT_LIMIT_TO_GANG_SIZE and SET_GROUP_SEPARATION_RANGE. */
 setScriptLimitToGangSize?(size:number,missionMembers:number):void;
 /** CGangWars::SetGangWarsActive. */
 setGangWarsActive?(state:boolean):void;setPlayerGroupSeparationRange?(range:number):void;
 /** CMissionCleanup::Process's reset of the player's group: separation 120 and FOLLOW_LIMITED until the next group command. */
 playerGroupMissionCleanup?():void;
 /** CCutsceneMgr::IsCutsceneSkipButtonBeingPressed this frame. */
 cutsceneSkipPressed?():boolean;
 /** A script car's own autopilot settings (SET_CAR_CRUISE_SPEED, SET_CAR_DRIVING_STYLE). */
 scriptVehicleAutopilotFields?(car:unknown):{cruiseSpeed?:number;drivingStyle?:number};
 scriptVehicleMaxFlatVelocity?(car:unknown):number|undefined;
 /** vehicleFlags.bTakeLessDamage and the number of wheels on the ground. */
 setScriptVehicleStrong?(car:unknown,strong:boolean):void;
 scriptVehicleWheelsOnGround?(car:unknown):number;
 /** Room in the player's group for `room` mission peds, beside the `missionMembers` the script's group already holds. */
 makeRoomInPlayerGang?(room:number,missionMembers:number):void;
 /** SET_ANIM_GROUP_FOR_CHAR on a ped the browser built; false for a group it cannot play. */
 setScriptPedAnimGroup?(ped:unknown,group:string):boolean;
 /** What of CPed the browser keeps on a body (its acquaintance table and decision maker), read off the old body and
  * handed to the one built as the ped gets in or out of a car. */
 scriptPedCarried?(ped:unknown):unknown;
 carryScriptPed?(ped:unknown,carried:unknown):void;
 /** CWaterLevel::SyncWater: restart the visual wave cycle now. */
 syncWater?():void;
 registerScriptRoadblock?(a:{x:number;y:number;z:number},b:{x:number;y:number;z:number},gang:boolean):void;
 clearScriptRoadblocks?():void;
 setPlayerMaxHealth(maxHealth:number):void;
 /** CPed::bDrownsInWater on the player. */
 setPlayerDrownsInWater?(drowns:boolean):void;
 /** CPed::AttachPedToEntity and DettachPedFromEntity for the player on a vehicle; false when he cannot be attached. */
 attachPlayerToVehicle?(car:unknown,offset:{x:number;y:number;z:number},side:number,limit:number,weapon:number):boolean;
 detachPlayerFromVehicle?():void;playerAttachedVehicle?():unknown;
 setAttachedPlayerHeading?(heading:number,speed:number):boolean;
 /** IS_ATTACHED_PLAYER_HEADING_ACHIEVED: whether the turn SET_HEADING_FOR_ATTACHED_PLAYER started is spent. */
 attachedPlayerHeadingAchieved?():boolean;
 /** SET_HEADING_LIMIT_FOR_ATTACHED_CHAR on the player: the attachment's direction (0 to 3) and turn limit (radians). */
 setAttachedPlayerHeadingLimit?(side:number,limit:number):void;
 /** DO_CAMERA_BUMP: the active camera's bump (horizontal and vertical, radians), started now. */
 doCameraBump?(horizontal:number,vertical:number):void;
 attachPlayerToObject?(object:number,offset:{x:number;y:number;z:number},side:number,limit:number,weapon:number):boolean;playerAttachedObject?():number|undefined;
 /** The player's health (SET_CHAR_HEALTH), and his death at none. */
 setPlayerHealth?(health:number):void;killPlayer?():void;
 /** CPlayerInfo::m_bFreeHealthCare (SET_FREE_HEALTH_CARE): the next hospital trip costs nothing and keeps the weapons. */
 setFreeHealthCare?(on:boolean):void;
 /** CPhysical::SetVelocity on the player, native units per 50th of a second. */
 setPlayerVelocity?(velocity:{x:number;y:number;z:number}):void;
 /** SET_PHOTO_CAMERA_EFFECT on the HUD's crosshair. */
 setPhotoCameraEffect?(on:boolean):void;
 /** CPlaceable::SetOrientation (SET_CHAR_ROTATION) on the player and on a script ped: degrees, the heading z with the
  * tilt x about the ped's right and y about its forward. */
 setPlayerRotation?(x:number,y:number,z:number):void;
 setScriptPedRotation?(ped:unknown,x:number,y:number,z:number):void;
 /** GET_CHAR_VELOCITY on the player: his m_vecMoveSpeed (his vehicle's in one) in native axes, units a second. */
 playerVelocity?():{x:number;y:number;z:number};
 setPlayerMaxArmour(maxArmour:number):void;
 /** CEntryExitManager: the flag the script sets on the entry-exit nearest a point, and the named switch. */
 setClosestEntryExitFlag(x:number,y:number,radius:number,flag:number,on:boolean):void;
 switchEntryExit(name:string,on:boolean):void;
 /** SET_NAMED_ENTRY_EXIT_FLAG: the flag bits on every entry-exit of that name. */
 setNamedEntryExitFlag?(name:string,flag:number,on:boolean):void;
 /** CEntryExitManager::EnableBurglaryHouses and ms_bDisabled (DISABLE_ALL_ENTRY_EXITS). */
 enableBurglaryHouses(on:boolean):void;disableAllEntryExits(disabled:boolean):void;
 isProceduralInteriorActive?(groupType:number):boolean;
}
/** CTheScripts' player slot: the script always addresses player zero, whose ped it creates first. */
export const PLAYER_PED_HANDLE=1,PLAYER_GROUP_HANDLE=0;
/** IsPlayerInPositionForConversation's reach (3D) and the most the player may move, units a frame across the ground. */
const CONVERSATION_REACH=4,CONVERSATION_STILL_SPEED=.01;
/** CVehicle::CanPedOpenLocks answered for the player by eCarLock. */
export const playerLockedOut=(lock:number)=>lock===2||lock===3||lock===4||lock===5||lock===7;
/** The browser holds one vehicle for the player at a time, so the script's questions about the car it is in are
 * answered by a single handle rather than a pool the browser does not have. */
export const PLAYER_VEHICLE_HANDLE=1;
/** Where the script's own peds and cars are numbered from, above the player's handle and his car's. */
export const SCRIPT_PED_FIRST_HANDLE=1024,SCRIPT_VEHICLE_FIRST_HANDLE=1024;
/** eRadioID::RADIO_OFF. */
const RADIO_OFF=13;
/** eVehicleAppearance::VEHICLE_APPEARANCE_AUTOMOBILE and _BIKE. */
const VEHICLE_APPEARANCE_BIKE=2;
/** IS_COP_VEHICLE_IN_AREA_3D_NO_SAVE's models: CVehicle::IsLawEnforcementVehicle's (iOS 0x100479618) less the
 * Predator, which the handler leaves out. */
const COP_VEHICLE_MODELS:ReadonlySet<number>=new Set([...LAW_ENFORCEMENT_MODELS].filter(model=>model!==430));
/** Streamed scripts that are never streamed in, so MAIN's HAS_STREAMED_SCRIPT_LOADED stays false and it never starts
 * them: none now. `impound` (the police pounds' gates, guards and cars) was held back while it stopped at
 * IS_COP_VEHICLE_IN_AREA_3D_NO_SAVE, which MAIN would have started again every pass; it now has every command it
 * reaches but GET_CHAR_HIGHEST_PRIORITY_EVENT (skipped: no event queue here, so no event is read). `player_parachute`
 * runs (it flies the free fall and the canopy, and the browser's own canopy stays shut while a script runs), and so
 * does `camera` (MAIN starts it while CJ holds the camera: his group poses for it, and a homie beside him takes his
 * picture); the port's own shots with the camera are the weapon's, which the script leaves alone. */
const HELD_BACK_STREAMED_SCRIPTS:ReadonlySet<string>=new Set();
/** CRunningScript::ThisIsAValidRandomPed (0x489490): civilians, the nine gang types, or criminals and prostitutes. */
export function validRandomPedType(pedType:number,civilian:boolean,gang:boolean,criminal:boolean){
 if(pedType===4||pedType===5)return civilian;
 if(pedType>=7&&pedType<=15)return gang;
 if(pedType===20||pedType===22)return criminal;
 return false;
}
/** How near the player a garage's doors are made objects of, and the height a door model with no collision gets (re3's
 * AddOne falls back to 4). The grge row's 0x1 flag: the door opens up and turns. */
const GARAGE_DOOR_STREAM_RADIUS=150,GARAGE_DOOR_DEFAULT_HEIGHT=4,GARAGE_FLAG_DOOR_TURNS=0x1;
/** CPopulation::FindDummyDistForModel (0x610ED0, reversed) for every brain model: a map object is made real within 80
 * units of the player and goes back to its dummy beyond that. */
const OBJECT_DUMMY_DISTANCE=80;
/** The SAM sites' models, as the map names them (lower case). */
const SAM_MODELS:ReadonlySet<string>=new Set(SAM_SITE_MODELS);
/** CTaskComplexSignalAtPed's start: the player's car above 0.2 units a frame (speed squared over 0.04) stops it. */
const HAND_SIGNAL_PLAYER_CAR_SPEED=.2;
/** CTaskComplexPlayHandSignalAnim's GetAnimIdForPed: the ped types that sign (Ballas, Grove, Vagos, Da Nang, Aztecas). */
const HAND_SIGNAL_PED_TYPES:ReadonlySet<number>=new Set([7,8,9,11,14]);
/** MODEL_BMOCHIL and MODEL_HOTDOG (eModelID). */
const MODEL_BMOCHIL=168,MODEL_HOTDOG=588;
/** COMMAND_TASK_USE_ATTRACTOR and COMMAND_TASK_PLAY_ANIM_SECONDARY, the task records those commands leave. */
const TASK_USE_ATTRACTOR_COMMAND=0x74C,TASK_PLAY_ANIM_SECONDARY_COMMAND=0xA1A;
const WAIT_FOR_SCRIPT_ATTRACTOR_ACTION:ScmScriptedTask={kind:'standStill',time:-1};
/** CREATE_SWAT_ROPE's opcode, the task record its ped's rope ride is kept under. */
const CREATE_SWAT_ROPE_COMMAND=0x0503;
/** ePedType::PED_TYPE_CIVMALE, which is what the random civilian forms create. */
const PED_TYPE_CIVMALE=4;
/* The original MAIN.SCM running inside the browser. CTheScripts::Process is driven a frame at a time; a
 * command the runtime has not ported stops the script exactly where the original would have carried on, and
 * the reason is kept so the gap is visible rather than silent. Everything the script sets before that point,
 * the clock, the stats, the zone population, the restart points and the rest, is real script state rather
 * than a static reading of the file. */
/** An entity a touching question names: the player, a script ped or vehicle the host built, or a script object. */
export type ScmTouchEntity={kind:'player'}|{kind:'ped'|'vehicle';entity:unknown}|{kind:'object';handle:number};
/** handlingFlags.bLowRider. */
const HANDLING_LOW_RIDER=0x2000000,HANDLING_STREET_RACER=0x4000000;
/** The handling model flag IS_BIG. */
const MODEL_FLAG_IS_BIG=0x8;
/** The tasks that drive or leave a car, which the on-foot peds cannot run. */
/** An axis's angle above the ground in degrees; with the car upside down (its up axis below the ground) the angle
 * runs on past 90, to 180 flat on the roof. */
const tiltDegrees=(axis:{x:number;y:number;z:number},upZ:number)=>{
 const degrees=Math.atan2(axis.z,Math.hypot(axis.x,axis.y))*180/Math.PI;
 return upZ>=0?degrees:(degrees>=0?180-degrees:-180-degrees);
};
const CAR_TASKS:ReadonlySet<ScmScriptedTask['kind']>=new Set(['carDriveToCoord','carTempAction','carDriveWander','carMission','drivePointRouteAdvanced','leaveCar','leaveAnyCar','leaveCarImmediately']);
/** Orders that only set something and are over at once, with nothing for them to act on while the ped sits in a car. */
const IN_SEAT_OVER_AT_ONCE:ReadonlySet<ScriptedPedOrder['kind']>=new Set(['lookAt','clearLookAt','lookAtPoint','decisionMaker','kindaStayInSamePlace','ignoreWeaponRange']);
/** Where a runner's task stands: held by the ped, waited out in the seat, waiting for the ped to be rebuilt (then the
 * task to begin), or getting in at the wheel before the drive. */
type SeatedRide=NonNullable<ReturnType<ScmPedPool<unknown>['rideOf']>>;
type CarExitOrder={vehicle?:number;immediately?:boolean;jump?:boolean;then?:ScmScriptedTask};
type RunnerStep=
 /** `route`: a point route's drive, and the point it goes to next once this one is reached. */
 |{kind:'held';drive?:ScriptCarTaskHandle;route?:{task:Extract<ScmScriptedTask,{kind:'drivePointRouteAdvanced'}>;next:number}}
 |{kind:'wait';remaining:number;then?:ScmScriptedTask}
 |{kind:'settle';then?:ScmScriptedTask}
 |{kind:'board';vehicle:number;then:ScmScriptedTask;fallback?:Extract<ScmScriptedTask,{kind:'goToCoordAnyMeans'}>}
 |{kind:'slowing';ride:SeatedRide;order:CarExitOrder}
 |{kind:'leavingCar';ride:SeatedRide;exit:ScriptCarTaskHandle;then?:ScmScriptedTask}
 |{kind:'seatShuffle';ride:SeatedRide;ped:unknown;seat:number|'driver';task:ScriptCarTaskHandle}
 /** A clip played in the seat, which the host says when it is over. */
 |{kind:'seatClip'}
 |{kind:'driveBy';task:ScriptCarTaskHandle}
 |{kind:'attachedDive';direction:V3;time:number}
 |{kind:'scriptedAttractor';slot:number}
 |{kind:'objectPickupBounds';object:number}
 |{kind:'objectPickup';object:number;stage:'approach'|'turn'|'lift';plan:ReturnType<typeof nativeObjectPickupPlan>;elapsed:number;lift?:ReturnType<typeof nativeObjectPickupLift>;attached:boolean;collision:boolean};
type ScriptTaskRecord={opcode:number;status:number;wander:boolean};
type ScriptAttractorUse={ped:number;arrivedStep:number;approach?:readonly ScmScriptedTask[]}&
 ({deferred:true;record?:ScriptTaskRecord}|{deferred:false;record:ScriptTaskRecord});
type ScriptAttractor=ScriptedAttractorScan&{slot:number;handle:number;active:boolean;heading:number;sequenceIndex:number;pedTypes:number[]};
type PartnerGreeting={peds:readonly [number,number];bias:number;style:number;stage:'initial'|'approach'|'turn'|'align'|'greet'|'post';elapsed:number;targets?:NonNullable<ReturnType<typeof nativeGreetingTargets>>;clips?:ReturnType<typeof nativeGreetingClips>;post?:readonly [ScriptedPedOrder[],ScriptedPedOrder[]];next:[number,number]};
/** TASK_EVERYONE_LEAVE_CAR's CTaskComplexLeaveAnyCar delay for a seat (iOS 0x1001ef31c): none for the driver, and for
 * passenger seat i 250 + 500 i ms and another (rand() & 0xffff) / 65536 of 500. */
export function everyoneLeaveCarDelay(seat:number|'driver'|undefined,rand16:()=>number){
 return typeof seat==='number'?250+500*seat+Math.trunc(rand16()/65536*500):0;
}
/** CGeneral::GetATanOfXY: the angle of (x, y) from the x axis, in [0, 2π). */
export function getATanOfXY(x:number,y:number){if(x===0&&y===0)return 0;const a=Math.atan2(y,x);return a<0?a+2*Math.PI:a;}
/** IS_POINT_OBSCURED_BY_A_MISSION_ENTITY's box, the point less and plus each radius with the ends swapped into order,
 * and CBoundingBox::IsPointWithin's test of an entity's position against it, edges included. */
export function insideMissionCube(x:number,y:number,z:number,rx:number,ry:number,rz:number,p:{x:number;y:number;z:number}){
 return Math.abs(p.x-x)<=Math.abs(rx)&&Math.abs(p.y-y)<=Math.abs(ry)&&Math.abs(p.z-z)<=Math.abs(rz);
}
/** Nested sequences (CTaskComplexUseSequence) are run inline: each is replaced by the tasks its sequence holds
 * when the outer one is given, and each flattened task remembers which step, and which step of the nested
 * sequence, it is. A nested sequence runs once through; one that repeats would never hand back to the outer one,
 * which is not followed. `steps` is undefined when nothing is nested.
 *
 * PERFORM_SEQUENCE_TASK_FROM_PROGRESS gives m_nCurrentTaskIndex and m_nEndTaskIndex. CreateFirstSubTask starts at
 * the first; when that task is itself a use-sequence, it starts at the second. `start` is where in the flattened
 * list that is. A repeat goes back to the first task (CTaskComplexSequence::CreateNextSubTask), nested ones from
 * their own first. A use-sequence recorded with its own progress keeps it every time it is run. */
export function expandScriptSequence(tasks:readonly ScmScriptedTask[],sequenceTasks:(index:number)=>readonly ScmScriptedTask[],from?:{task:number;subTask:number}){
 const at=from?.task??0,sub=from?.subTask??-1;
 if(!tasks.some(task=>task.kind==='useSequence'))return {tasks,steps:undefined,start:at};
 const flat:ScmScriptedTask[]=[],steps:{outer:number;inner:number}[]=[];
 let start=-1;
 const nested=(task:Extract<ScmScriptedTask,{kind:'useSequence'}>,outer:number,inner:number|undefined,depth:number,first=0)=>{
  // A sequence that names itself, directly or not, is cut off rather than followed for ever.
  if(depth>4)return;
  const begin=task.from?.task??first;
  sequenceTasks(task.sequence).forEach((inside,step)=>{
   if(step<begin)return;
   if(inside.kind==='useSequence')nested(inside,outer,inner??step,depth+1,step===begin?Math.max(0,task.from?.subTask??0):0);
   else{flat.push(inside);steps.push({outer,inner:inner??step});}
  });
 };
 tasks.forEach((task,outer)=>{
  if(outer===at)start=flat.length;
  if(task.kind==='useSequence'){
   // Only the pass FROM_PROGRESS starts is cut short, and the flattened list is the whole sequence: the start
   // is found at the nested step it names.
   const before=flat.length;
   nested(task,outer,undefined,1);
   if(outer===at&&sub>0){const found=steps.findIndex((step,i)=>i>=before&&step.outer===outer&&step.inner>=sub);start=found<0?flat.length:found;}
  }
  else{flat.push(task);steps.push({outer,inner:-1});}
 });
 return {tasks:flat,steps,start:start<0?flat.length:start};
}
interface ScriptFailure {thread:string;command:string;offset:number;detail?:string}
export class ScmMission {
 /** TheCamera's one fade, which the script shares with the game from MAIN's opening DO_FADE 0 0 on; a host without one
  * leaves the script its own. */
 private readonly ownFade=new ScmCameraFade();
 get fade(){return this.world.cameraFade??this.ownFade;}
 /** CCamera::Fade from the host (the cutscene's fade over its last second), as the script's DO_FADE reaches it. */
 fadeCamera(milliseconds:number,direction:number,nowMs:number){
  this.fade.fade(milliseconds,direction,nowMs,this.runtime.game.camera.ignoreFadingStuffForMusic);
 }
 /** CPed::CreateDeadPedPickupCoors round a point (native axes): where a dead ped's weapons land, for the street
  * population as for GET_DEAD_CHAR_PICKUP_COORDS. */
 deadPedPickupCoordsAt(at:{x:number;y:number;z:number},command='CreateDeadPedWeaponPickups'){
  const bubble=this.host('pickupsInBubble',command),vehicles=this.host('vehicleInSphere',command);
  const flags=(both:boolean)=>({buildings:true,vehicles:both,peds:false,objects:both});
  return deadPedPickupCoors(at,this.world.playerPed().position,{groundZ:(x,y,z)=>this.world.groundLevel(x,y,z),pickupsInBubble:bubble,
   lineOfSightClear:(a,b,both)=>this.world.lineOfSightClear(a,b,flags(both)),vehicleInSphere:vehicles,random256:()=>Math.floor(Math.random()*256)});
 }
 /** Between START_CUTSCENE and CLEAR_CUTSCENE of a cutscene the browser has no data for, the screen stays faded out
  * through it rather than fading in on the world the cutscene would have covered. The hold goes with the thread that
  * started the cutscene, so a mission ended mid-cutscene does not leave the screen black. A cutscene the host plays
  * (cutscenePlays) fades in as the script asks. */
 /** The model a script ped is built from. Model ids from MODEL_SPECIAL01 (290) are CStreaming's special-character
  * slots (MODEL_SPECIAL01 to 10), which LOAD_SPECIAL_CHARACTER fills by name (RequestSpecialChar: script slot n is
  * model 289 + n); the host is handed that name, and any other id as it stands (its peds.ide row). The script keeps
  * the id it gave. */
 private pedModel(model:number|string){
  if(typeof model!=='number')return model;
  if(model>=SPECIAL_MODELS_RESOURCE_ID&&model<SPECIAL_MODELS_RESOURCE_ID+SPECIAL_PED_MODELS){
   const name=this.runtime.game.specialCharacters.at(model-SPECIAL_MODELS_RESOURCE_ID+1);
   if(name)return name.toLowerCase();
  }
  return model;
 }
 private cutsceneThread?:ScmThread;
 private get cutsceneOpen(){const thread=this.cutsceneThread;return !!thread&&!this.cutscenePlays&&this.runtime.hasThread(thread);}
 /** The loaded cutscene is the host's to play (loadCutscene answered true), and the thread that loaded it. */
 private cutscenePlays=false;private cutsceneOwner?:ScmThread;
 private abandonCutscene(){
  const game=this.runtime.game,hosted=this.cutscenePlays;
  game.clearCutsceneData();game.widescreenOn=false;
  this.cutscenePlays=false;this.cutsceneThread=undefined;this.cutsceneOwner=undefined;if(hosted)this.world.clearCutscene?.();
  game.camera.restoreWithJumpCut(this.world.playerCameraState());game.pads.setSafeForCutscene(0,false);game.playerInfo.cutsceneProcessing=false;
  this.world.makePlayerSafe(false,10000);
 }
 /** CCutsceneMgr::Update's part the script sees, before the scripts run: the host's cutscene loaded, its time, and its
  * end. A host's cutscene that failed to load is one the browser has not: in at once, over as it starts. */
 private serviceCutscene(){
  if(!this.cutsceneOwner)return;
  // A cutscene whose mission has gone without clearing it (ended from outside: a save loaded over the opening, free
  // roam) is cleared as CLEAR_CUTSCENE would, so the player is not left hidden and held.
  if(!this.runtime.hasThread(this.cutsceneOwner)){this.abandonCutscene();return;}
  if(!this.cutscenePlays)return;
  const cutscene=this.runtime.game.cutscene,host=this.world.cutsceneState?.();
  if(!host||host.state==='failed'||host.state==='none'){
   cutscene.playbackFailed('host-failed');
   this.cutscenePlays=false;this.world.clearCutscene?.();
   if(cutscene.status===CUTSCENE_LOADING)cutscene.loaded();else if(cutscene.running)cutscene.finish();
   return;
  }
  if(cutscene.status===CUTSCENE_LOADING&&host.state==='loaded')cutscene.loaded();
  if(cutscene.running){cutscene.time=host.timeMs;if(host.finished){if(host.skipped)cutscene.skip();else cutscene.finish();}}
 }
 readonly runtime:ScmRuntime;
 /** Where the script stopped outright, or nothing while any of it is still running. */
 stopped?:{command:string;offset:number;detail:string};
 /** Script failures in retirement order, including background tasks. */
 readonly gaveUp:ScriptFailure[]=[];
 /** The last failed foreground mission. MAIN can keep running after its mission ends. */
 interruptedMission?:ScriptFailure;
 /** The commands skipped because their world member is not ported, by thread and command, with how often. */
 readonly skipped=new Map<string,{thread:string;command:string;offset:number;count:number}>();
 /** Commands the world was asked for, for a host that wants to follow along. */
 readonly relationships:{relationship:number;pedType:number;otherPedType:number}[]=[];
 laRiots=false;
 /** Entry-exit flags and switches the script has asked for. */
 entryExitFlags=0;
 /** World objects whose visibility the script switched. */
 objectVisibilities=0;
 /** How many times the script asked for the player's model to be rebuilt. */
 playerModelsBuilt=0;
 /** Whether the script has left the player in control of themselves. */
 playerControl=true;
 /** A mission thread gave up this pass (see handBack). */
 private handBackPending=false;
 /** The thread that gave up this pass was a mission's (see handBack). */
 private missionGaveUp=false;
 private releasePlayerControl(){
   const game=this.runtime.game;
   this.playerControl=true;game.pads.setPlayerSafe(0,false);
   game.playerInfo.canBeDamaged=true;game.playerInfo.everybodyBackOff=false;
   this.world.setPlayerControl(true);
 }
 /** Run once after the host has placed the player, before the next script tick. */
 restoreAfterResurrection(){
  const game=this.runtime.game;
  game.messages.clearMessages(false);game.help.resetForRecovery();
  game.shopping.removeLoadedShop();
  game.stats.set(STAT_KILLS_SINCE_LAST_CHECKPOINT,0);
  game.playerInfo.setDrunkenness(0,this.world);
  game.pads.startShake(0,0,0,0,this.clockMs);
  game.camera.camShakeForce=0;game.camera.restoreWithJumpCut(this.world.playerCameraState());
  this.releasePlayerControl();
 }
 /** Only shops that took control should hand it back when an external thread fails. */
 private heldByShop(thread:ScmThread){return thread.isExternal&&this.runtime.game.miniGameInProgress;}
 private recordFailure(thread:ScmThread,failure:ScriptFailure){
  this.gaveUp.push(failure);
  if(thread.usesMissionCleanup||this.heldByShop(thread))this.handBackPending=true;
  if(thread.usesMissionCleanup){
   this.missionGaveUp=true;
   if(thread.thisMustBeTheOnlyMissionRunning)this.interruptedMission=failure;
  }
 }
 /** Streamed scripts that stopped on a command the port lacks (not on a passing failure, such as a handle whose
  * object streamed out mid-command: that would stop every machine of the kind for the session). MAIN asks for most of them again whenever none is
  * running (the pounds, the valet, the cranes), and a brain starts its script on every object of the model, so a
  * file that stopped once is not streamed in again: it would stop at the same command every time. */
 private readonly stoppedStreamedScripts=new Set<string>();
 private streamedScriptStopped(thread:ScmThread){
  if(!thread.isExternal)return;
  const scripts=this.runtime.game.streamedScripts,index=scripts.indexOfMemory(thread.scriptSpace);if(index<0)return;
  this.stoppedStreamedScripts.add(scripts.filename(index).toLowerCase());scripts.removeFromMemory(index);
 }
 /** The adapter the runtime calls, for the mission's own helpers that reuse its members. */
 private adapterRef!:ScmWorldCommands;
 /** The player's CPed::bDontDragMeOutCar (SET_CHAR_CANT_BE_DRAGGED_OUT). */
 playerCantBeDraggedOut=false;
 /** CPed::bCanBeShotInVehicle, on for a new player. The player has no entry in the script-NPC pool. */
 playerCanBeShotInVehicle=true;
 /** For a ped running a sequence with nested ones, each flattened task's step and nested step. */
 private readonly sequenceSteps=new Map<number,{outer:number;inner:number}[]>();
 /** The mission text block the script last asked for. */
 missionText?:string;
 /** The cutscenes the script asked for, in order. */
 readonly cutscenes:string[]=[];
 /** The models the script asked the streamer for. */
 readonly requestedModels=new Set<string>();
 /** How many times the script asked for an area to be cleared. */
 areasCleared=0;
 /** Where the script created the player, in native axes. */
 playerStart?:{x:number;y:number;z:number};
/** The PC CRT stream the script draws from, seeded like a fresh run. */
 private seed=1;
 private readonly random={next:()=>{this.seed=(Math.imul(this.seed,214013)+2531011)>>>0;return (this.seed>>>16)&RANDOM_SAMPLE_MAX;}};
 private started=false;
 private elapsed=0;
 constructor(script:Uint8Array,private readonly zones:WorldZones,private readonly world:ScmMissionWorld){
  // A new game: CGangs::Initialise's weapon choices before the script changes any.
  resetGangWeapons();
  const adapter:ScmWorldCommands={
   activateSaveMenu:()=>this.world.activateSaveMenu?.(),
   hasSaveGameFinished:()=>this.world.hasSaveGameFinished?.()??true,
   fade:(milliseconds,direction,nowMs)=>{this.fadeCamera(milliseconds,direction===1&&this.cutsceneOpen?0:direction,nowMs);},
   isFading:()=>this.fade.fading,
   setExtraColours:(colour,fade)=>{this.world.startExtraColour?.(colour,fade);},
   clearExtraColours:fade=>{this.world.stopExtraColour?.(fade);},
   requestCollision:(x,y)=>this.world.requestCollision?.(x,y,this.runtime.game.currentArea),
   // CStreaming::RequestModel on a streamed script: script.img is held whole, so the file is in at once.
   requestStreamedScript:index=>{
    const scripts=this.runtime.game.streamedScripts,slot=scripts.at(index),bytes=this.streamedFiles.get(slot.filename.toLowerCase());
    const name=slot.filename.toLowerCase();
    if(bytes&&!slot.memory&&!HELD_BACK_STREAMED_SCRIPTS.has(name)&&!this.stoppedStreamedScripts.has(name))scripts.loadStreamedScript(index,bytes);
   },
   loadScene:(x,y,z)=>{this.world.loadScene(x,y,z,this.runtime.currentThread);},
   createPlayer:(_playerId,x,y,z)=>{this.playerStart={x,y,z};this.world.playerCreatedAt(x,y,z);},
   getPlayerChar:()=>PLAYER_PED_HANDLE,
   getPlayerGroup:()=>PLAYER_GROUP_HANDLE,
   // CRemote and CPlayerInfo's iOS paths (nativeRemoteControl.ts); control and occupancy are independent.
   giveRemoteControlledModelToPlayer:(_player,x,y,z,angle,model)=>{
    this.host('controlRemoteVehicle','GIVE_REMOTE_CONTROLLED_MODEL_TO_PLAYER');
    if(z<=-100)z=this.findGroundZForCoord(x,y);
    const ground=this.world.groundLevel(x,y,z+2)??0;
    const handle=this.vehicles.create(model,{x,y,z:ground},angle);
    void this.vehicles.whenSettled(handle).then(car=>{if(car)this.world.groundRemoteVehicle?.(car,z+2);});
    this.remote.give(handle);this.activateRemote(handle,1);
   },
   takeRemoteControlOfCar:(_player,handle)=>{
    this.host('controlRemoteVehicle','TAKE_REMOTE_CONTROL_OF_CAR');this.liveVehicle(handle);
    const {switchType}=this.remote.take(handle);this.activateRemote(handle,switchType);
   },
   getRemoteControlledCar:()=>this.remote.vehicle??-1,
   isPlayerInRemoteMode:()=>this.remote.inRemoteMode,
   setEnableRcDetonate:enabled=>{this.remote.setDetonateEnabled(enabled);},
   setEnableRcDetonateOnContact:enabled=>{this.remote.setContactDetonateEnabled(enabled);},
   removeRCBuggy:()=>{this.remote.remove(this.clockMs,false);},
   // SET_ANIM_GROUP_FOR_CHAR on a ped the script made; the player's own motion group follows his fat and muscle.
   setPedAnimGroup:(handle,group)=>{
    if(handle===PLAYER_PED_HANDLE)throw new UnsupportedScmCommand(-1,0,'SET_ANIM_GROUP_FOR_CHAR','the player');
    this.peds.setAnimGroup(handle,group.toLowerCase());
   },
   // SET_CAR_MISSION (VC's handler; SA's is unreversed): CAutoPilot::m_nCarMission straight from the script, with the
   // car's own cruise speed and driving style, the anti-reverse timer restarted and the engine on. The ram and block
   // missions go for the player; MISSION_NONE stops the car.
   setVehicleMission:(handle,mission)=>{
    const car=this.liveVehicle(handle),fields=this.world.scriptVehicleAutopilotFields?.(car)??{};
    if('engineRunning' in (car as object))(car as {engineRunning:boolean}).engineRunning=true;
    if(mission===0){this.world.stopScriptVehicle?.(car);return;}
    if(!this.host('scriptVehicleCarMission','SET_CAR_MISSION')(car,{mission,cruise:fields.cruiseSpeed??CREATED_CRUISE_SPEED,style:fields.drivingStyle??0}))
     throw new UnsupportedScmCommand(-1,0,'SET_CAR_MISSION',`mission ${mission}`);
   },
   setCarEscortCarLeft:(handle,target)=>{this.escortCar(handle,target,'left');},
   setCarEscortCarRight:(handle,target)=>{this.escortCar(handle,target,'right');},
   setCarEscortCarRear:(handle,target)=>{this.escortCar(handle,target,'rear');},
   setCarEscortCarFront:(handle,target)=>{this.escortCar(handle,target,'front');},
   // SET_CAR_FOLLOW_CAR (iOS 0x1001fbf90, CCarAI::TellCarToFollowOtherCar 0x10018c710): the engine on unless broken,
   // the car's own cruise speed (at least 6) and style; the leader is a vehicle handle (none when it names nothing).
   setVehicleFollowVehicle:(handle,leader,distance)=>{
    const car=this.liveVehicle(handle),target=this.vehicleIfPresent(leader);
    if(!this.host('scriptVehicleFollowCar','SET_CAR_FOLLOW_CAR')(car,target,distance))
     throw new UnsupportedScmCommand(-1,0,'SET_CAR_FOLLOW_CAR','not a car the browser drives');
    const engine=car as {engineRunning?:boolean;engineBroken?:boolean};
    if('engineRunning' in engine)engine.engineRunning=!engine.engineBroken;
   },
   // CAR_WANDER_RANDOMLY (VC's handler; SA's is unreversed): the car joins the road system on MISSION_CRUISE with the
   // engine on, a cruise speed of at least 1 and the anti-reverse timer restarted.
   vehicleWanderRandomly:handle=>{
    const car=this.liveVehicle(handle),fields=this.world.scriptVehicleAutopilotFields?.(car)??{};
    if('engineRunning' in (car as object))(car as {engineRunning:boolean}).engineRunning=true;
    const cruise=Math.max(1,fields.cruiseSpeed??CREATED_CRUISE_SPEED);
    this.world.setScriptVehicleAutopilot(car,'cruiseSpeed',cruise);
    this.host('scriptVehicleWander','CAR_WANDER_RANDOMLY')(car,{cruise,style:fields.drivingStyle??0});
   },
   // SET_PLANE_UNDERCARRIAGE_UP (iOS 0x10020029c), GET_PLANE_UNDERCARRIAGE_POSITION (0x100202050) and
   // PLANE_STARTS_IN_AIR (0x1001f701c), all on the vehicle taken as a CPlane without a check of its type.
   setPlaneUndercarriageUp:(handle,up)=>{this.host('setScriptPlaneGear','SET_PLANE_UNDERCARRIAGE_UP')(this.liveVehicle(handle),up);},
   getPlaneUndercarriagePosition:handle=>this.host('scriptPlaneGearStatus','GET_PLANE_UNDERCARRIAGE_POSITION')(this.liveVehicle(handle)),
   planeStartsInAir:handle=>{this.host('scriptPlaneStartsInAir','PLANE_STARTS_IN_AIR')(this.liveVehicle(handle));},
   // A trailer's tow link (WorldCar, nativeTowLink): ATTACH_TRAILER_TO_CAB is the trailer's SetTowLink(cab, true) (iOS
   // 0x1001feba8), DETACH_TRAILER_FROM_CAB its BreakTowLink whatever the cab (0x1001f9650), and IS_TRAILER_ATTACHED_TO_CAB
   // whether the cab tows it, or with no cab whether anything does (0x1001f95e0). A handle to nothing does nothing.
   attachTrailerToCab:(handle,cab)=>{const trailer=this.towVehicle(handle),tractor=this.towVehicle(cab);if(trailer&&tractor)trailer.setTowLink(tractor,true);},
   detachTrailerFromCab:handle=>{this.towVehicle(handle)?.breakTowLink();},
   trailerIsAttachedToCab:(handle,cab)=>{
    const trailer=this.towVehicle(handle);if(!trailer)return false;
    const tractor=this.towVehicle(cab);
    return tractor?trailer.towingVehicle===tractor:!!trailer.towingVehicle;
   },
   // SET_CAR_CAN_GO_AGAINST_TRAFFIC: CAutoPilot's bCantGoAgainstTraffic, the inverse of the operand. Nothing reversed
   // reads the bit, so it is kept and does nothing more.
   setVehicleIsConsideredByPlayer:(handle,state)=>{this.host('setScriptVehicleConsideredByPlayer','SET_VEHICLE_IS_CONSIDERED_BY_PLAYER')(this.liveVehicle(handle),state);},
   // SET_CAR_STAY_IN_SLOW_LANE: CAutoPilot::bStayInSlowLane.
   setVehicleStayInSlowLane:(handle,state)=>{this.world.setScriptVehicleAutopilot(this.liveVehicle(handle),'stayInSlowLane',state?1:0);},
   // SET_CAR_STAY_IN_FAST_LANE (iOS 0x1001e19f8): CAutoPilot's bStayInFastLane, bit 3 of the flags at +0x50b.
   setCarStayInFastLane:(handle,state)=>{this.world.setScriptVehicleAutopilot(this.liveVehicle(handle),'stayInFastLane',state?1:0);},
   setVehicleCanGoAgainstTraffic:(handle,state)=>{this.world.setScriptVehicleAutopilot(this.liveVehicle(handle),'cantGoAgainstTraffic',state?0:1);},
   vehicleGotoCoordinates:(handle,x,y,z)=>this.gotoScriptCarCoords(handle,x,y,z,'CAR_GOTO_COORDINATES'),
   vehicleGotoCoordinatesAccurate:(handle,x,y,z)=>this.gotoScriptCarCoords(handle,x,y,z,'CAR_GOTO_COORDINATES_ACCURATE'),
   vehicleGotoCoordinatesRacing:(handle,x,y,z)=>this.gotoScriptCarCoords(handle,x,y,z,'CAR_GOTO_COORDINATES_RACING'),
   // GET_CAR_FORWARD_X and _Y (VC's handler, reVC): the forward vector's two ground components over its ground length.
   vehicleForwardX:handle=>{const f=this.vehicleMatrixOf(handle).forward;return f.x/Math.hypot(f.x,f.y);},
   vehicleForwardY:handle=>{const f=this.vehicleMatrixOf(handle).forward;return f.y/Math.hypot(f.x,f.y);},
   // GET_CAR_PITCH and GET_CAR_ROLL (unreversed): the forward and right axes' angles above the ground, in degrees, past
   // 90 once the car is upside down.
   getCarPitch:handle=>{const m=this.vehicleMatrixOf(handle);return tiltDegrees(m.forward,m.up.z);},
   vehicleRoll:handle=>{const m=this.vehicleMatrixOf(handle);return tiltDegrees(m.right,m.up.z);},
   // GET_CAR_UPRIGHT_VALUE (iOS 0x1001fdd30): the z of the car matrix's up axis, 1 on its wheels and -1 on its roof.
   getCarUprightValue:handle=>this.vehicleMatrixOf(handle).up.z,
   // GET_CAR_SPEED_VECTOR: m_vecMoveSpeed in units a second.
   getCarSpeedVector:handle=>this.host('scriptVehicleVelocity','GET_CAR_SPEED_VECTOR')(this.liveVehicle(handle)),
   // CAR_SET_IDLE: MISSION_NONE.
   setVehicleIdle:handle=>{this.host('stopScriptVehicle','CAR_SET_IDLE')(this.liveVehicle(handle));},
   // CLOSE_ALL_CAR_DOORS: every door to shut.
   closeAllVehicleDoors:handle=>{const car=this.liveVehicle(handle),open=this.host('openScriptVehicleDoor','CLOSE_ALL_CAR_DOORS');for(let door=0;door<6;door++)open(car,door,0);},
   setVehicleStrong:(handle,strong)=>{this.host('setScriptVehicleStrong','SET_CAR_STRONG')(this.liveVehicle(handle),strong);},
   // IS_VEHICLE_ON_ALL_WHEELS: m_nNumContactWheels is four.
   vehicleIsOnAllWheels:handle=>this.host('scriptVehicleWheelsOnGround','IS_VEHICLE_ON_ALL_WHEELS')(this.liveVehicle(handle))>=4,
   isCutsceneSkipButtonBeingPressed:()=>this.world.cutsceneSkipPressed?.()??false,
   setPedKeepTask:(handle,keep)=>{if(handle!==PLAYER_PED_HANDLE)this.peds.setKeepTask(handle,keep);},
   makeRoomInPlayerGangForMissionPeds:count=>{this.host('makeRoomInPlayerGang','MAKE_ROOM_IN_PLAYER_GANG_FOR_MISSION_PEDS')(count,this.group(PLAYER_GROUP_HANDLE).countFollowers());},
   setCameraBehindPlayer:()=>{this.world.setCameraBehindPlayer();},
   // SET_CAMERA_POSITION_UNFIXED (iOS 0x1002050d0; unregistered in gta-reversed): the two floats go to the active
   // CCam's m_fVerticalAngle and m_fHorizontalAngle, and a camera in MODE_FOLLOWPED is processed once at once
   // (Process_FollowPed_SA 0x10021171c on FindPlayerPed's position). MUSIC1 frames CJ at the beach this way.
   setActiveCameraAngles:(vertical,horizontal)=>{this.host('setActiveCameraAngles','SET_CAMERA_POSITION_UNFIXED')(vertical,horizontal);},
   // SetCharHeading (CharacterCommands.cpp): a ped in a vehicle keeps the heading it has, and one on foot
   // takes the angle for both its aiming and its current rotation.
   setCharHeading:(ped,degrees)=>{
    if(ped===PLAYER_PED_HANDLE){
     if(!this.world.playerPed().vehicle)this.world.setPlayerHeading(degrees);
     return;
    }
    if(this.peds.rideOf(ped)===undefined)this.peds.setHeading(ped,degrees);
   },
   // CPedType's tables: SET_RELATIONSHIP and CLEAR_RELATIONSHIP edit a ped type's acquaintances, which peds made
   // after it copy.
   setRelationship:(relationship,pedType,otherPedType)=>{this.relationships.push({relationship,pedType,otherPedType});this.world.setPedTypeRelationship?.(relationship,pedType,otherPedType,true);},
   clearRelationship:(relationship,pedType,otherPedType)=>{this.world.setPedTypeRelationship?.(relationship,pedType,otherPedType,false);},
   isRelationshipSet:(relationship,pedType,otherPedType)=>this.host('pedTypeRelationshipSet','IS_RELATIONSHIP_SET')(relationship,pedType,otherPedType),
   // GET_GROUP_SIZE: whether the group has a leader, and its members besides.
   // CountMembersExcludingLeader counts script followers and street recruits (RIOT2 waits for Cesar and two recruits),
   // up to the group's seven.
   groupSize:group=>{
    const g=this.groups.get(group),street=group===PLAYER_GROUP_HANDLE?this.world.playerStreetGroupFollowers?.()??0:0;
    return {leader:g?.leader!==undefined?1:0,members:g?Math.min(LEADER_MEM_ID,g.countFollowers()+street):0};
   },
   groupMember:(group,slot)=>{
    const members=this.groups.get(group),member=members?.memberAt(slot);
    if(member!==undefined||group!==PLAYER_GROUP_HANDLE||!members||!Number.isInteger(slot)||slot<0||slot>=LEADER_MEM_ID)return member??-1;
    // Fill the vacant follower slots with the street recruits, in population order.
    let streetSlot=slot;
    for(let i=0;i<slot;i++)if(members.memberAt(i)!==undefined)streetSlot--;
    const recruit=this.world.playerStreetGroupMembers?.()[streetSlot];
    if(!recruit)return -1;
    const {ped,pedType,model}=recruit;
    return this.referenceStreetPed(ped,pedType,model,this.world.scriptPedPosition(ped),this.world.scriptPedHeading(ped),this.world.scriptPedHealth(ped));
   },
   setPhotoCameraEffect:on=>{this.host('setPhotoCameraEffect','SET_PHOTO_CAMERA_EFFECT')(on);},
   maxGroupMembers:()=>this.host('maxGroupMembers','FIND_MAX_NUMBER_OF_GROUP_MEMBERS')(),
   // CPed::GetWeaponInSlot(slot): its type, total ammo and CPickups::ModelForWeapon.
   pedWeaponInSlot:(handle,slot)=>this.host('pedWeaponInSlot','GET_CHAR_WEAPON_IN_SLOT')(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle),slot),
   // CPathFind's area of nodes loaded for the script's cars. The browser keeps every node the paths stream in.
   loadPathNodesInArea:()=>{},
   // SET_SWIM_SPEED (iOS 0x100207d14): CPedIntelligence::GetTaskSwim's m_fAnimSpeed, for a ped with a swim task. The
   // player's own swim reads its pad instead.
   setPedSwimSpeed:(handle,speed)=>{if(handle!==PLAYER_PED_HANDLE)this.world.setScriptPedSwimSpeed?.(this.livePed(handle),speed);},
   // RELEASE_PATH_NODES (iOS 0x1001e84c4): ThePaths.ReleaseRequestedNodes (0x1001b9590), the area above given back to
   // the streaming. With every node kept there is nothing to give back.
   releasePathNodes:()=>{},
   setLaRiots:active=>{this.laRiots=active;this.world.setLaRiots(active);},
   groundLevel:(x,y,z)=>this.world.groundLevel(x,y,z),
   // CEntity::GetDistanceFromCentreOfMassToBaseOfModel: minus the lowest z of the model's COL box, which CREATE_OBJECT
   // lifts the object by. The browser reads the COL on the first request; until then this is undefined and the
   // object is lifted when it arrives (liftCreatedObjects). SWEET2's second bottle sat 0.24 down in the ledge it
   // stands on, behind the ledge's face from where CJ shoots. A model with no collision is not lifted.
   modelBaseOffset:model=>{
    if(!this.world.objectModelBounds)return 0;
    const bounds=this.world.objectModelBounds(model);
    return bounds===undefined?undefined:bounds?-bounds.min.z:0;
   },
   // The peds a script asks after: the player's handle is answered from the running game, and every other one
   // from the pool the script made it with. A question that needs a ped the browser has not built yet gives
   // that thread up rather than being made up.
   pedExists:handle=>handle===PLAYER_PED_HANDLE||this.peds.exists(handle),
   // GetCharCoordinates gives the vehicle's position while the ped rides in one.
   pedPosition:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().position:this.ridingIn(handle)??this.peds.positionOf(handle),
   pedVehicle:handle=>handle===PLAYER_PED_HANDLE?this.playerCarHandle():this.peds.rideOf(handle)?.vehicle,
   // CEntity::m_nAreaCode. A ped a script made belongs to the area it was told to, which is the ordinary
   // world until SET_CHAR_AREA_VISIBLE says otherwise.
   pedAreaCode:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().areaCode:this.peds.areaOf(handle),
   pedHasWeapon:(handle,type)=>handle===PLAYER_PED_HANDLE?this.world.playerPed().weapons.carried.includes(type):this.carriedPedWeapon(handle)?.type===type,
   // The actor holds only the selected weapon. Inventory queries include a holstered weapon.
   pedActiveWeapon:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().weapons.active:this.world.scriptPedActiveWeapon(this.livePed(handle)),
   pedIsShooting:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().shooting:this.world.scriptPedShooting(this.livePed(handle)),
   playerIsTargettingPed:(_player,handle)=>handle!==PLAYER_PED_HANDLE&&this.world.playerMouseTargets(this.livePed(handle)),
   pedIsOnScreen:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().onScreen:this.world.scriptPedOnScreen(this.livePed(handle)),
   pedIsPlayer:handle=>handle===PLAYER_PED_HANDLE,
   // CPed::GiveWeapon and the ammo commands. A browser ped carries the one weapon a script gave it, so the
   // slot search CWeapon does is a single comparison, and choosing a weapon it already holds changes nothing.
   givePedWeapon:(handle,weaponType,ammo)=>{
    if(handle!==PLAYER_PED_HANDLE){this.world.giveScriptPedWeapon(this.livePed(handle),weaponType,ammo);this.peds.setWeapon(handle,weaponType,ammo);return;}
    if(!this.world.givePlayerWeapon)throw new UnsupportedScmCommand(-1,0,'GIVE_WEAPON_TO_CHAR','the player');
    this.world.givePlayerWeapon(weaponType,ammo);
   },
   // REMOVE_WEAPON_FROM_CHAR and REMOVE_ALL_CHAR_WEAPONS: CPed::ClearWeapon and CPed::ClearWeapons.
   removeWeaponFromPed:(handle,weaponType)=>{
    if(!this.world.clearPedWeapon)throw new UnsupportedScmCommand(-1,0,'REMOVE_WEAPON_FROM_CHAR','no host');
    this.world.clearPedWeapon(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle),weaponType);
    if(handle!==PLAYER_PED_HANDLE)this.peds.clearWeapon(handle,weaponType);
   },
   removeAllPedWeapons:handle=>{
    if(!this.world.clearPedWeapons)throw new UnsupportedScmCommand(-1,0,'REMOVE_ALL_CHAR_WEAPONS','no host');
    this.world.clearPedWeapons(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle));
    if(handle!==PLAYER_PED_HANDLE)this.peds.clearWeapon(handle);
   },
   setPedCurrentWeapon:(handle,weaponType)=>{
    if(handle===PLAYER_PED_HANDLE){this.world.setPlayerCurrentWeapon?.(weaponType);return;}
    // MUSIC1 arms the dancers and selects fists in the same script tick. Take
    // the weapon off the actor so a pending model load cannot equip it later.
    const stored=this.peds.weaponOf(handle);
    if(stored?.holstered){
     if(weaponType===stored.type)adapter.givePedWeapon!(handle,stored.type,stored.ammo);
    }else if(weaponType===0&&this.world.clearPedWeapon&&this.peds.exists(handle)){
     const ped=this.livePed(handle),held=this.world.scriptPedWeapon(ped);
     if(!held?.type)return;
     this.world.clearPedWeapon(ped,held.type);
     this.peds.setWeapon(handle,held.type,held.ammo,true);
    }
   },
   setPedAmmo:(handle,weaponType,ammo)=>{
    if(handle===PLAYER_PED_HANDLE){this.host('setPlayerAmmo','SET_CHAR_AMMO')(weaponType,ammo);return;}
    const held=this.carriedPedWeapon(handle);
    if(held?.type===weaponType)this.updatePedAmmo(handle,ammo);
   },
   addAmmoToPed:(handle,weaponType,ammo)=>{
    if(handle===PLAYER_PED_HANDLE){this.host('addPlayerAmmo','ADD_AMMO_TO_CHAR')(weaponType,ammo);return;}
    const held=this.carriedPedWeapon(handle);
    if(held?.type===weaponType)this.updatePedAmmo(handle,held.ammo+ammo);
   },
   // GetAmmoInCharWeapon: the total ammo of the ped's weapon of that type, 0 without one (the player's from his slots).
   pedWeaponAmmo:(handle,weaponType)=>{
    if(handle===PLAYER_PED_HANDLE){const w=this.world.playerPed().weapons;return w.carried.includes(weaponType)?w.ammo?.[weaponType]??0:0;}
    const held=this.carriedPedWeapon(handle);
    return held?.type===weaponType?held.ammo:0;
   },
   // CPedIntelligence::ClearTasks, and its immediate form, which the browser cannot tell apart: a ped with no
   // order left goes back to wandering either way, having nothing to finish first.
   clearPedTasks:handle=>{this.clearTasks(handle,'CLEAR_CHAR_TASKS');},
   clearPedTasksImmediately:(handle,scriptName)=>{this.clearTasks(handle,'CLEAR_CHAR_TASKS_IMMEDIATELY',scriptName);},
   // CPedScriptedTaskRecord::GetStatus(ped, opcode): the record's status, or −1 without one, which the command
   // reports as 7 (FINISHED_TASK), the value the missions compare against.
   scriptTaskStatus:(handle,opcode)=>{if(opcode===0x8a0&&this.mapAttractorUses.has(handle))return TASK_TASK_ASSOCIATED;const record=this.taskRecords.get(handle);return record&&(opcode===-1||record.opcode===opcode)?record.status:FINISHED_TASK;},
   freezePedPosition:(handle,frozen)=>{if(handle===PLAYER_PED_HANDLE)this.host('setPlayerFrozen','FREEZE_CHAR_POSITION')(frozen);else this.world.setScriptPedFrozen(this.livePed(handle),frozen);},
   pedIsInAir:handle=>handle===PLAYER_PED_HANDLE?this.host('playerInAir','IS_CHAR_IN_AIR')():this.world.scriptPedInAir(this.livePed(handle)),
   // m_bIsStaticWaitingForCollision: a script ped made, or frozen by FREEZE_CHAR_POSITION_AND_DONT_LOAD_COLLISION,
   // where its area's collision is not in waits for it. The browser streams collision round the player, so the player
   // never waits.
   pedIsWaitingForCollision:handle=>handle!==PLAYER_PED_HANDLE&&!!this.world.scriptPedWaitingForCollision?.(this.livePed(handle)),
   // m_bIsStaticWaitingForCollision: a mission car stands static until the world's collision is under it.
   vehicleIsWaitingForWorldCollision:handle=>this.world.scriptVehicleWaitingForCollision?.(this.liveVehicle(handle))??false,
   damagePed:(handle,amount,damageArmour)=>{if(handle===PLAYER_PED_HANDLE)this.host('damagePlayer','DAMAGE_CHAR')(amount,damageArmour);else this.world.damageScriptPed(this.livePed(handle),amount,damageArmour);},
   // CPedIntelligence::SetPedDecisionMakerType, and the fields the rest of this batch names.
   // SetCharDecisionMaker (reversed): the ped wears the slot CTheScripts::GetActualScriptThingIndex gives, -1 for none.
   setPedDecisionMaker:(handle,decisionMaker)=>{this.world.setScriptPedDecisionMaker(this.livePed(handle),this.runtime.game.decisionMakers.actualIndex(decisionMaker));},
   seedDecisionMaker:(handle,source)=>{
    const rows=this.decisionsFor(handle);rows.clear();
    const from=source<0?undefined:this.world.defaultDecisionMaker?.(source);
    if(from)for(const [event,choices] of from)rows.set(event,choices.map(choice=>({...choice})));
   },
   setPedMaxHealth:(handle,health)=>{this.peds.setMaxHealth(handle,health);},
   playerCameraState:()=>this.world.playerCameraState(),
   // CPed::SetAreaCode: the ped belongs to that area and is drawn only there.
   setPedAreaVisible:(handle,area)=>{if(handle===PLAYER_PED_HANDLE)this.host('setPlayerArea','SET_CHAR_AREA_VISIBLE')(area);else this.peds.setArea(handle,area);},
   pedIsPlayingAnim:(handle,animation)=>handle===PLAYER_PED_HANDLE?this.host('playerIsPlayingAnim','IS_CHAR_PLAYING_ANIM')(animation):this.world.scriptPedIsPlayingAnim(this.livePed(handle),animation),
   // WARP_CHAR_FROM_CAR_TO_COORD (iOS 0x1001d7300): CWorld::PutToGroundIfTooLow before flushing and teleporting.
   warpPedFromCarToCoord:(handle,x,y,z)=>{
    // FlushImmediately first, as all three warps do: a task the warp would leave behind (a TASK_LEAVE_ANY_CAR whose
    // get-out it cut short) otherwise waits on for good, with GET_SCRIPT_TASK_STATUS never finished.
    if(handle===PLAYER_PED_HANDLE){
     const command='WARP_CHAR_FROM_CAR_TO_COORD',at=this.scriptTeleportPosition(x,y,z);
     this.clearTasks(handle,command);
     if(!this.host('warpPlayerFromCarToCoord',command)(at))throw new UnsupportedScmCommand(-1,0,command,'a player on a bike, boat or plane');
     return;
    }
    // A ped in a car is set out of it at the point (CTaskSimpleCarSetPedOut, then the teleport): its seat is freed and
    // it no longer counts as in the car.
    const at={x,y,z:z<=-100?this.findGroundZForCoord(x,y):z};
    if(this.peds.rideOf(handle)){this.stopDriving(handle);this.peds.detachFromCar(handle,at);return;}
    this.world.warpScriptPedToCoord(this.livePed(handle),at);
    this.peds.setPosition(handle,at);
   },
   // REMOVE_CHAR_FROM_CAR_MAINTAIN_POSITION (iOS 0x100205d8c; TORENO2 takes Toreno out of his car): the ped's
   // CTaskSimpleCarSetPedOut is run at once, then he is put back where he was, which for a ped riding here is where the
   // port has him, his car's position. Not in a car, nothing happens.
   removePedFromCarMaintainPosition:handle=>{
    if(handle===PLAYER_PED_HANDLE){
     if((this.world.playerVehicleEntity?.()??undefined)===undefined)return;
     this.clearTasks(handle,'REMOVE_CHAR_FROM_CAR_MAINTAIN_POSITION');this.host('warpPlayerFromCarToCoord','REMOVE_CHAR_FROM_CAR_MAINTAIN_POSITION')({...this.world.playerPed().position});return;
    }
    const at=this.ridingIn(handle);
    if(at&&this.peds.rideOf(handle)){this.stopDriving(handle);this.peds.detachFromCar(handle,{...at});}
   },
   // CTheScripts' elegant removal: a mission ped on foot is handed back to the game rather than taken out of
   // the world. A browser ped a script made is never in a vehicle, so that is the whole of it.
   removePedElegantly:handle=>{this.peds.markNoLongerNeeded(handle);},
   // IS_CHAR_IN_ZONE is CTheZones::FindZone of ZONE_TYPE_NAVI: any navigation zone with that text label, so every
   // part of a zone split in several. It used to take the first zone named so, which missed the parts.
   pedIsInNaviZone:(handle,zoneName)=>{const at=handle===PLAYER_PED_HANDLE?this.world.playerPed().position:this.ridingIn(handle)??this.peds.positionOf(handle);return findZone(this.zones,[at.x,at.y,at.z],zoneName,'navi');},
   // IS_PLAYER_IN_INFO_ZONE: FindZone of ZONE_TYPE_INFO at the player, by the zones' own names.
   playerIsInInfoZone:(_player,zoneName)=>{const at=this.world.playerPed().position;return findZone(this.zones,[at.x,at.y,at.z],zoneName,'info');},
   // The CPed bits a script sets by name, and the critical hit it can spare the ped.
   setPedFlag:(handle,flag,value)=>{this.world.setScriptPedFlag(this.livePed(handle),flag,value);},
   setPedSimpleFlag:(handle,flag,value)=>{
    // The player's own: whether he drowns; the group and car flags have nothing on him to act on.
    if(handle===PLAYER_PED_HANDLE){if(flag==='drownsInWater')this.world.setPlayerDrownsInWater?.(value);return;}
    this.world.setScriptPedFlag(this.livePed(handle),flag,value);
    if(flag==='neverLeavesGroup'){if(value)this.neverLeavesGroup.add(handle);else this.neverLeavesGroup.delete(handle);}
   },
   setPedSuffersCriticalHits:(handle,suffers)=>{this.world.setScriptPedCriticalHits(this.livePed(handle),suffers);},
   // SET_CHAR_BULLETPROOF_VEST (iOS 0x1002016e4): CPed::bHasBulletProofVest, which CEventDamage::AffectsPed reads.
   // SET_EXTRA_CAR_COLOURS (iOS 0x1002057cc): the third and fourth colour bytes (+0x576, +0x577).
   setExtraCarColours:(handle,tertiary,quaternary)=>{this.host('recolourScriptVehicleExtras','SET_EXTRA_CAR_COLOURS')(this.liveVehicle(handle),tertiary,quaternary);},
   // SET_FREEBIES_IN_VEHICLE (iOS 0x100200a28): vehicleFlags.bFreebies, bit 7.
   setFreebiesInVehicle:(handle,on)=>{this.host('setScriptVehicleFreebies','SET_FREEBIES_IN_VEHICLE')(this.liveVehicle(handle),on);},
   // FORCE_DEATH_RESTART (iOS 0x100203450): CGameLogic::ForceDeathRestart.
   forceDeathRestart:()=>{this.host('forceDeathRestart','FORCE_DEATH_RESTART')();},
   // SET_NIGHT_VISION, SET_INFRARED_VISION (iOS 0x100200584, 0x1002005a8) and IS_NIGHT_VISION_ACTIVE (0x1002034c0).
   setNightVision:on=>{this.host('setVisionEffect','SET_NIGHT_VISION')('nightvision',on);},
   setInfraredVision:on=>{this.host('setVisionEffect','SET_INFRARED_VISION')('infrared',on);},
   isNightVisionActive:()=>this.host('nightVisionActive','IS_NIGHT_VISION_ACTIVE')(),
   // FIRE_SINGLE_BULLET (iOS 0x1001f14c0): CWeapon's FireOneInstantHitRound (0x73AF00, reversed; iOS 0x10049b350).
   fireSingleBullet:(x1,y1,z1,x2,y2,z2,intensity)=>{this.host('fireSingleRound','FIRE_SINGLE_BULLET')({x:x1,y:y1,z:z1},{x:x2,y:y2,z:z2},intensity);},
   playerTakeOffGoggles:(_player,animate)=>{this.host('takeOffPlayerGoggles','PLAYER_TAKE_OFF_GOGGLES')(animate);},
   // IMPROVE_CAR_BY_CHEATING (iOS 0x100204f94): vehicleFlags.bUseCarCheats, bit 57.
   improveVehicleByCheating:(handle,on)=>{this.host('setScriptVehicleCarCheats','IMPROVE_CAR_BY_CHEATING')(this.liveVehicle(handle),on);},
   // GET_CAR_MODEL_VALUE (iOS 0x100206094): the model's handling entry's nMonetaryValue.
   getCarModelValue:model=>this.host('vehicleModelValue','GET_CAR_MODEL_VALUE')(model),
   // SET_CAR_ROLL (iOS 0x1001f5f44): the position kept, CMatrix::SetRotateZ by the matrix's own heading (pitch and
   // roll gone), CMatrix::RotateY by the roll in degrees (about the world's y axis, which is the car's own length only
   // while it faces north), the position put back.
   setCarRoll:(handle,degrees)=>{this.host('setScriptVehicleRoll','SET_CAR_ROLL')(this.liveVehicle(handle),degrees*Math.PI/180);},
   setCharBulletproofVest:(handle,on)=>{this.host('setScriptPedBulletProofVest','SET_CHAR_BULLETPROOF_VEST')(this.livePed(handle),on);},
   pedAnimTotalTime:(handle,animation)=>(handle===PLAYER_PED_HANDLE?this.host('playerAnimTotalTime','GET_CHAR_ANIM_TOTAL_TIME')(animation):this.world.scriptPedAnimTotalTime?.(this.livePed(handle),animation))??0,
   setWeekDay:day=>{this.world.setWorldWeekDay?.(day);},
   anyPedsNearPed:(handle,radius)=>{
    const at=handle===PLAYER_PED_HANDLE?this.world.playerPed().position:this.peds.positionOf(handle);
    const self=handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle);
    return this.host('anyPedNear','ARE_ANY_CHARS_NEAR_CHAR')(at,radius,self,handle===PLAYER_PED_HANDLE);
   },
   // IsCharDucking (CharacterCommands.cpp:293): CPed::bIsDucking.
   pedIsDucking:handle=>handle===PLAYER_PED_HANDLE?this.host('playerDucking','IS_CHAR_DUCKING')():!!this.world.scriptPedDucking?.(this.livePed(handle)),
   // IsPlayerClimbing (PlayerCommands.cpp:90): a CTaskSimpleClimb in the player's intelligence.
   isPlayerClimbing:()=>this.host('playerClimbing','IS_PLAYER_CLIMBING')(),
   // iOS 0x100202678: CPed flags at +0x58c, bit 35. Read the live get-up task's flag without a new contact test.
   isCharStuckUnderCar:handle=>handle===PLAYER_PED_HANDLE?this.host('playerStuckUnderCar','IS_CHAR_STUCK_UNDER_CAR')()
    :this.host('scriptPedStuckUnderCar','IS_CHAR_STUCK_UNDER_CAR')(this.livePed(handle)),
   // iOS 0x100207f54 / 0x100207a40: compare the player's last building model, or clear it to -1.
   // The command handler has already resolved negative used-object entries to model names.
   isLastBuildingModelShotByPlayer:(player,model)=>{
    requireAsset(player===0||player===1,'Building-shot query requires a player slot.');
    const id=typeof model==='number'?model:this.host('modelIndex','IS_LAST_BUILDING_MODEL_SHOT_BY_PLAYER')(model);
    return id>=0&&this.runtime.game.playerInfo.lastBuildingModelsShot[player]===id;
   },
   clearLastBuildingModelShotByPlayer:player=>{requireAsset(player===0||player===1,'Building-shot clear requires a player slot.');this.runtime.game.playerInfo.lastBuildingModelsShot[player]=-1;},
   // IsPlayerPressingHorn (PlayerCommands.cpp:172): PEDSTATE_DRIVING and CPad::GetHorn.
   isPlayerPressingHorn:()=>this.host('playerPressingHorn','IS_PLAYER_PRESSING_HORN')(),
   // GetCurrentPopulationZoneType (ZoneCommands.cpp:87): CPopCycle::m_nCurrentZoneType.
   currentPopulationZoneType:()=>this.host('populationZoneType','GET_CURRENT_POPULATION_ZONE_TYPE')(),
   // CTaskComplexProstituteSolicit::GetRidOfPlayerProstitute only affects the current owner.
   getRidOfPlayerProstitute:()=>this.world.dismissSolicitation?.(),
   // CPopulation::ManageAllPopulation forces a placement pass without stepping AI or missiles.
   manageAllPopulation:()=>{
    this.nextBrainScan=this.nextSamScan=this.nextGarageDoorScan=0;
    this.processObjectBrains(this.clockMs);
    this.processSamSites(this.clockMs,0);
    this.processGarageDoors(this.clockMs);
   },
   pedAnimProgress:(handle,animation)=>handle===PLAYER_PED_HANDLE?this.host('playerAnimProgress','GET_CHAR_ANIM_CURRENT_TIME')(animation):this.world.scriptPedAnimProgress(this.livePed(handle),animation),
   setPedAnimSpeed:(handle,animation,speed)=>{this.host('setScriptPedAnim','SET_CHAR_ANIM_SPEED')(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle),animation,{speed});},
   setPedAnimProgress:(handle,animation,progress)=>{this.host('setScriptPedAnim','SET_CHAR_ANIM_CURRENT_TIME')(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle),animation,{progress});},
   // A browser ped a script made never rides, so it sits in no car at all.
   // A ped a script put in a car rides there until something takes it out; nothing else in this browser does.
   // CPedGroups: the groups a script makes, and the membership commands that read and change them.
   createGroup:()=>{const handle=this.nextGroup++;this.groups.set(handle,new NativePedGroup());return handle;},
   removeGroup:group=>{this.groups.get(group)?.flush();if(group!==PLAYER_GROUP_HANDLE)this.groups.delete(group);},
   setGroupLeader:(group,handle)=>{this.group(group).setLeader(handle);},
   setGroupMember:(group,handle)=>{this.group(group).addFollower(handle);},
   // iOS 0x1001fd628 / 0x1001feebc: store the resolved sequence slot in m_TaskSeqId. No task is issued here;
   // ComputeScriptCommandTasks (0x10034bd38) migrates existing task pairs without reading that field.
   setGroupSequence:(group,sequence)=>{const g=this.groups.get(group);if(g)g.scriptSequence=this.runtime.game.sequences.index(sequence);},
   resetStuffUponResurrection:()=>{
    this.host('resetPlayerUponResurrection','RESET_STUFF_UPON_RESURRECTION')();
    this.restoreAfterResurrection();
   },
   setDarknessEffect:(enable,alpha)=>{this.host('setDarknessFilter','SET_DARKNESS_EFFECT')(enable,alpha);},
   setHeatHazeEffect:enable=>{this.host('setHeatHazeFX','SET_HEATHAZE_EFFECT')(enable);},
   setGroupFollowStatus:(group,state)=>{this.group(group).membersEnterLeadersVehicle=state;},
   // CPed's fighting style and allowed moves (the gyms teach the player boxing, kung fu and kickboxing).
   givePedMeleeAttack:(handle,style,moves)=>{this.host('setPedFightingStyle','GIVE_MELEE_ATTACK_TO_CHAR')(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle),style,moves);},
   // SetGroupDecisionMakerType: the group's responses to its members' events are not simulated; the type is kept.
   setGroupDecisionMaker:(group,decisionMaker)=>{this.group(group).decisionMaker=decisionMaker;},
   // SetDefaultTaskAllocatorType. For the player's group it decides whether his followers keep with him.
   setGroupDefaultTaskAllocator:(group,type)=>{
    if(!Number.isInteger(type)||type<0||type>4)throw new UnsupportedScmCommand(-1,0,'SET_GROUP_DEFAULT_TASK_ALLOCATOR',`allocator ${type}`);
    this.group(group).defaultTaskAllocator=type;
   },
   pedIsInGroup:(handle,group)=>{
    if(this.groups.get(group)?.isMember(handle))return true;
    if(group!==PLAYER_GROUP_HANDLE||!this.peds.exists(handle))return false;
    const ped=this.peds.entity(handle);
    return this.world.playerStreetGroupMembers?.().some(member=>member.ped===ped)??false;
   },
   pedIsGroupLeader:(handle,group)=>this.groups.get(group)?.isLeader(handle)??false,
   // GET_NUMBER_OF_FOLLOWERS asks after the group this ped leads.
   pedFollowerCount:handle=>{
    for(const group of this.groups.values())if(group.isLeader(handle))return group.countFollowers();
    return 0;
   },
   // CPedGroupMembership::RemoveMember, which leaves a leader where it is.
   removePedFromGroup:handle=>{for(const group of this.groups.values())if(group.isFollower(handle))group.removeMember(handle);},
   createCharInsideCar:(vehicle,pedType,model,seat)=>this.forCleanup(this.cleanupPeds,this.peds.createInCar(pedType,model,vehicle,seat)),
   createRandomCharInCar:(vehicle,seat)=>this.forCleanup(this.cleanupPeds,this.peds.createRandomInCar(vehicle,seat)),
   // CTaskSimpleCarSetPedInAsDriver after an immediate flush: the ped stops walking and rides.
   warpPedIntoCar:(handle,vehicle)=>{this.warpIntoCar(handle,vehicle,'WARP_CHAR_INTO_CAR');},
   // The passenger seat is the one CREATE_CHAR_AS_PASSENGER takes, from the same operand.
   warpPedIntoCarAsPassenger:(handle,vehicle,seat)=>{this.warpIntoCarAsPassenger(handle,vehicle,seat,'WARP_CHAR_INTO_CAR_AS_PASSENGER');},
   // CTaskSimpleCarSetPedInAsDriver and ...AsPassenger as the ped's primary task: the ped is in at once, so the task
   // is over by the time the script next asks after it.
   taskWarpCharIntoCarAsDriver:(handle,vehicle)=>{this.dropRunner(handle);this.warpIntoCar(handle,vehicle,'TASK_WARP_CHAR_INTO_CAR_AS_DRIVER');},
   taskWarpCharIntoCarAsPassenger:(handle,vehicle,seat)=>{this.dropRunner(handle);this.warpIntoCarAsPassenger(handle,vehicle,seat,'TASK_WARP_CHAR_INTO_CAR_AS_PASSENGER');},
   // CAutomobile::BlowUpCarCutSceneNoExtras: the blow-up without the havoc and property-damage stat an ordinary
   // one counts for the player (which the host's blow-up does not count either).
   // CAutomobile::BlowUpCarCutSceneNoExtras: "without affecting its surroundings" (a molotov's fire, no blast).
   explodeVehicleInCutscene:handle=>{const car=this.liveVehicle(handle);if(this.world.explodeScriptVehicleInCutscene)this.world.explodeScriptVehicleInCutscene(car,{shake:true,bits:true,explosion:true,sound:true});else this.world.explodeScriptVehicle(car);},
   explodeCarInCutsceneShakeAndBits:(handle,shake,effect,sound)=>{const car=this.liveVehicle(handle);if(this.world.explodeScriptVehicleInCutscene)this.world.explodeScriptVehicleInCutscene(car,{shake,bits:effect,explosion:effect,sound});else this.world.explodeScriptVehicle(car);},
   // CPed::AttachPedToEntity and DettachPedFromEntity. The angle limit and the weapon belong to a ped that can
   // aim from where it hangs, which this browser's riders do not do yet, so they are not taken.
   // ATTACH_CHAR_TO_CAR on the player: CPed::AttachPedToEntity's player branch (the host pins him, turns him to his
   // aim within the limit and swaps his weapon); a script ped rides the car at the offset.
   attachPedToCar:(handle,vehicle,offset,position,angleLimit,weapon)=>{
    if(handle===PLAYER_PED_HANDLE){this.host('attachPlayerToVehicle','ATTACH_CHAR_TO_CAR')(this.liveVehicle(vehicle),offset,position,angleLimit,weapon);return;}
    this.peds.attachToCar(handle,vehicle,offset);
   },
   // GIVE_NON_PLAYER_CAR_NITRO (iOS 0x1002052cc; STEAL2's rivals): CAutomobile::NitrousControl(1) (0x100445310), the
   // nitro fitted (bNosInst) full, with one boost; a car the game drives fires it on its own.
   giveNonPlayerCarNitro:handle=>{this.host('giveScriptVehicleNitro','GIVE_NON_PLAYER_CAR_NITRO')(this.liveVehicle(handle),1);},
   // CObject::GetRopeHeight and SetRopeHeight (iOS 0x1002d9d88, 0x1002d9db0): the crane's rope's height as it stands, unclamped.
   // The original reads through FindRope's -1 for an object with no rope; here such an object reads a crane rope's first
   // height and takes none.
   getRopeHeightForObject:handle=>{this.runtime.game.objects.at(handle);return this.ropes.find(handle)?.height??ROPE_HEIGHT_OBJECT;},
   setRopeHeightForObject:(handle,height)=>{this.runtime.game.objects.at(handle);const rope=this.ropes.find(handle);if(rope)rope.height=height;},
   // CTheScripts' three crane flags (iOS 0x1002002ec): whether the player may raise, lower and let go.
   enableCraneControls:(up,down,release)=>{this.ropes.enable=[up,down,release];},
   // GRAB_ENTITY_ON_ROPE_FOR_OBJECT (iOS 0x1001f84cc): what hangs on the object's rope as its handle by kind, -1 for the
   // other two (and all three with nothing on it).
   grabEntityOnRopeForObject:handle=>{
    this.runtime.game.objects.at(handle);const c=this.ropes.carriedBy(handle);
    return {vehicle:c?.kind==='vehicle'?c.handle:-1,ped:c?.kind==='ped'?c.handle:-1,object:c?.kind==='object'?c.handle:-1};
   },
   // RELEASE_ENTITY_FROM_ROPE_FOR_OBJECT (iOS 0x1001f851c): CRope::ReleasePickedUpObject.
   releaseEntityFromRopeForObject:handle=>{this.runtime.game.objects.at(handle);const rope=this.ropes.find(handle);if(rope)this.ropes.release(rope);},
   // WINCH_CAN_PICK_OBJECT_UP (iOS 0x1002011f4): objectFlags.bCanBeAttachedToMagnet (bit 18 at +0x1a4).
   winchCanPickObjectUp:(handle,state)=>{this.runtime.game.objects.at(handle).magnetic=state;},
   // WINCH_CAN_PICK_VEHICLE_UP (iOS 0x100200030): bit 44 of the vehicle's flags, bWinchCanPickMeUp.
   // ATTACH_WINCH_TO_HELI, GRAB_ENTITY_ON_WINCH and RELEASE_ENTITY_FROM_WINCH: CVehicle::InitWinch, QueryPickedUpEntityWithWinch
   // and ReleasePickedUpEntityWithWinch on the helicopter's rope (HEIST5's Leviathan magnet).
   attachWinchToHeli:(handle,type)=>{this.liveVehicle(handle);this.ropes.attachWinch(handle,type);},
   grabEntityOnWinch:handle=>{
    this.liveVehicle(handle);const c=this.ropes.winchRope(handle)?.carried;
    return {vehicle:c?.kind==='vehicle'?c.handle:-1,char:c?.kind==='ped'?c.handle:-1,object:c?.kind==='object'?c.handle:-1};
   },
   releaseEntityFromWinch:handle=>{this.liveVehicle(handle);const rope=this.ropes.winchRope(handle);if(rope)this.ropes.release(rope);},
   winchCanPickVehicleUp:(handle,state)=>{this.host('setScriptVehicleWinchCanPickUp','WINCH_CAN_PICK_VEHICLE_UP')(this.liveVehicle(handle),state);},
   // ATTACH_CHAR_TO_BIKE (iOS 0x1001f2640, CPed::AttachPedToBike 0x10032c89c): AttachPedToEntity as the car form, and
   // the second limit kept in m_nTurretPosnMode (SYN1 seats CJ with his camera on a hidden, frozen bike at its photo
   // spot: 110 and 70). Nothing here reads that second limit.
   attachPedToBike:(handle,vehicle,offset,position,angleLimit,_turretPosnMode,weapon)=>{
    if(handle===PLAYER_PED_HANDLE){this.host('attachPlayerToVehicle','ATTACH_CHAR_TO_BIKE')(this.liveVehicle(vehicle),offset,position,angleLimit,weapon);return;}
    this.peds.attachToCar(handle,vehicle,offset);
   },
   // SET_HEADING_FOR_ATTACHED_PLAYER: the angle and the turn a frame, in degrees; the camera swings while he hangs.
   setHeadingForAttachedPlayer:(_player,heading,speed)=>{this.world.setAttachedPlayerHeading?.(heading,speed);},
   // IS_ATTACHED_PLAYER_HEADING_ACHIEVED (iOS 0x1001fd9b4): the turn a frame SET_HEADING_FOR_ATTACHED_PLAYER stored
   // (0x10079d210) is 0, as the attached camera leaves it on reaching the heading (and as it starts). DRUGS4 waits on
   // it before handing CJ his aim on the truck.
   isAttachedPlayerHeadingAchieved:_player=>this.host('attachedPlayerHeadingAchieved','IS_ATTACHED_PLAYER_HEADING_ACHIEVED')(),
   // SET_HEADING_LIMIT_FOR_ATTACHED_CHAR (iOS 0x1001fd860): the ped's turret direction (CPed +0x958) and range (+0x95c,
   // made radians), the two ATTACH_CHAR_TO_CAR sets. Only the player aims from an attachment here.
   setHeadingLimitForAttachedPed:(handle,heading,range)=>{if(handle===PLAYER_PED_HANDLE)this.host('setAttachedPlayerHeadingLimit','SET_HEADING_LIMIT_FOR_ATTACHED_CHAR')(heading,range);},
   // ATTACH_CHAR_TO_OBJECT: CPed::AttachPedToEntity on a script object. The player's attachment is the host's; a script
   // ped (SMOKE3, CASINO5) is kept at the offset in the object's frame each step (PositionAttachedPed, as the car form
   // has it: facing the object's heading turned by the side, 0 ahead, 1 left, 2 behind, 3 right), frozen, with the
   // weapon given (30000 rounds) and in hand when one is named.
   attachPedToObject:(handle,object,offset,position,angleLimit,weapon)=>{
    this.runtime.game.objects.at(object);
    if(handle===PLAYER_PED_HANDLE){this.host('attachPlayerToObject','ATTACH_CHAR_TO_OBJECT')(object,offset,position,angleLimit,weapon);return;}
    const entity=this.livePed(handle);
    this.pedsOnObjects.set(handle,{object,offset:{...offset},side:position&3});
    this.world.setScriptPedFrozen(entity,true);
    if(weapon!==0)adapter.givePedWeapon!(handle,weapon,30000);
    this.positionPedsOnObjects();
   },
   // DetachCharFromCar: only a ped that hangs from something is let go.
   detachPedFromCar:handle=>{
    // DettachPedFromEntity of a ped on an object: it stands again where it was.
    if(this.pedsOnObjects.delete(handle)){if(this.peds.exists(handle))this.world.setScriptPedFrozen(this.livePed(handle),false);return;}
    if(handle===PLAYER_PED_HANDLE){this.world.detachPlayerFromVehicle?.();return;}
    if(!this.peds.rideOf(handle)?.offset)return;const origin=this.peds.positionOf(handle),heading=this.peds.headingOf(handle);
    this.peds.detachFromCar(handle,{...origin,z:origin.z-PED_ORIGIN_HEIGHT},ped=>this.world.setScriptPedHeading(ped,heading));},
   // CPed::m_pAttachedTo is a vehicle: ATTACH_CHAR_TO_CAR's hold, not a seat. The reversed handler tests the ped
   // itself for being a vehicle, which never holds; its sibling STORE_CAR_CHAR_IS_ATTACHED_TO_NO_SAVE reads
   // m_pAttachedTo, which is what LOWR and SWEET6 ask about before they detach.
   isCharAttachedToAnyCar:handle=>handle===PLAYER_PED_HANDLE?this.world.playerAttachedVehicle?.()!==undefined:!!this.peds.rideOf(handle)?.offset,
   carCharIsAttachedTo:handle=>{if(handle===PLAYER_PED_HANDLE)return -1;const ride=this.peds.rideOf(handle);return ride?.offset?ride.vehicle:-1;},
   // CMenuManager::m_bLanguageChanged: only the menu's language option sets it, and the language here stays American.
   // Script velocities arrive in native axes, in units per 1/50 second.
   setPedVelocity:(handle,velocity)=>{
    if(handle===PLAYER_PED_HANDLE)this.host('setPlayerVelocity','SET_CHAR_VELOCITY')(velocity);
    else this.host('setScriptPedVelocity','SET_CHAR_VELOCITY')(this.livePed(handle),velocity);
   },
   // A ped in a car sits where the car puts it, so only one on foot is turned.
   setPedRotation:(handle,x,y,z)=>{
    requireAsset([x,y,z].every(Number.isFinite),'Invalid ped rotation.');
    if(handle===PLAYER_PED_HANDLE){if(!this.world.playerPed().vehicle)this.host('setPlayerRotation','SET_CHAR_ROTATION')(x,y,z);return;}
    const ped=this.livePed(handle);
    if(this.peds.rideOf(handle)===undefined)this.host('setScriptPedRotation','SET_CHAR_ROTATION')(ped,x,y,z);
   },
   hasLanguageChanged:()=>false,
   // IS_GERMAN_GAME: these are the English-language data files, not the German release's.
   gameIsGerman:()=>false,
   setPedUsesUpperbodyDamageAnimsOnly:(handle,state)=>{this.world.setScriptPedFlag(this.livePed(handle),'upperBodyDamageAnimsOnly',state);},
   // SET_CHAR_USES_COLLISION_CLOSEST_OBJECT_OF_TYPE (iOS 0x100203af4): CWorld::FindObjectsOfTypeInRange (2D, the map's
   // buildings and dummies and the objects), the nearest of them in 3D from twice the radius; with the flag clear it
   // becomes the ped's m_pEntityIgnoredCollision, with it set the ped collides with everything again. Nothing changes
   // when no such object is near. (A map object is looked for within the radius in 3D. The player's is not kept.)
   getStringWidth:key=>{/* AUTHORED: native font metrics and script style; browser glyph drawing, control icons and language coverage remain partial. */return this.scriptTextWidth(gxtText(key,''),'GET_STRING_WIDTH');},
   getStringWidthWithNumber:(key,number)=>{/* AUTHORED: native font metrics and script style; browser glyph drawing, control icons and language coverage remain partial. */return this.scriptTextWidth(insertNumbers(gxtText(key,''),number),'GET_STRING_WIDTH_WITH_NUMBER');},
   swapNearestBuildingModel:(x,y,z,radius,from,to)=>{/* AUTHORED: loaded placements replace both geometry and COL; native sector order, streaming and save/undo remain partial. */
    if(z<=-100)z=this.findGroundZForCoord(x,y);
    this.host('swapWorldBuildingModel','SWAP_NEAREST_BUILDING_MODEL')({x,y,z},radius,from,to);
   },
   setCharUsesCollisionClosestObjectOfType:(x,y,z,radius,model,uses,handle)=>{
    if(z<=-100)z=this.findGroundZForCoord(x,y);
    let best:{distance:number;target:{object:number}|{world:string}}|undefined;
    for(const object of this.runtime.game.objects.all){
     if(object.model!==model||Math.hypot(object.position.x-x,object.position.y-y)>radius)continue;
     const distance=Math.hypot(object.position.x-x,object.position.y-y,object.position.z-z);
     if(distance<(best?.distance??radius*2))best={distance,target:{object:object.handle}};
    }
    const map=this.world.closestWorldObjectOfType?.({x,y,z},radius,model);
    if(map?.key!==undefined&&map.distance<(best?.distance??radius*2))best={distance:map.distance,target:{world:map.key}};
    if(!best||handle===PLAYER_PED_HANDLE)return;
    this.world.setScriptPedIgnoredCollision?.(this.livePed(handle),uses?undefined:best.target);
   },
   setPedKindaStayInSamePlace:(handle,state)=>{this.world.setScriptPedFlag(this.livePed(handle),'kindaStayInSamePlace',state);},
   shutPedUpForScriptedSpeech:(handle,enabled)=>this.setSpeechGate(this.scriptedMute,handle,enabled),
   setPedSpeechDisabled:(handle,disabled)=>this.setSpeechGate(this.regularMute,handle,disabled),
   disablePedSpeech:(handle,stop)=>this.setSpeechGate(this.regularMute,handle,true,stop),
   enablePedSpeech:handle=>this.setSpeechGate(this.regularMute,handle,false),
   pedIsTalking:handle=>this.world.pedSpeechPlaying?.(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle))??false,
   // IS_CAR_PASSENGER_SEAT_FREE: neither the player nor a script ped occupies that seat.
   vehiclePassengerSeatIsFree:(handle,seat)=>!this.playerPassengerOfVehicle(handle,seat)&&!this.peds.seatTaken(handle,seat),
   // CVehicle::m_apPassengers[seat] (GET_CHAR_IN_CAR_PASSENGER_SEAT, reversed): the ped there. The original reads an
   // empty seat's null pointer; the scripts ask IS_CAR_PASSENGER_SEAT_FREE first, and an empty seat reads -1 here.
   pedInPassengerSeat:(handle,seat)=>this.playerPassengerOfVehicle(handle,seat)?PLAYER_PED_HANDLE:this.peds.occupantOf(handle,seat)??-1,
   // CWorld::GetIsLineOfSightClear(from, to, buildings, vehicles, peds, objects, dummies): dummies and the see-through
   // flag have no bodies to test here.
   lineOfSightIsClear:(from,to,flags)=>this.world.lineOfSightClear(from,to,flags),
   // CWorld::FindObjectsIntersectingCube over the lists the flags name, the corners sorted first.
   // The vehicle pool walked for CVehicle::IsLawEnforcementVehicle's models less the Predator (430), each axis of the
   // box put in order first.
   copVehicleInArea3d:(a,b)=>this.host('vehicleOfModelsInBox','IS_COP_VEHICLE_IN_AREA_3D_NO_SAVE')(COP_VEHICLE_MODELS,
    {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),z:Math.min(a.z,b.z)},{x:Math.max(a.x,b.x),y:Math.max(a.y,b.y),z:Math.max(a.z,b.z)}),
   areaIsOccupied:(a,b,flags)=>this.host('areaOccupied','IS_AREA_OCCUPIED')(
    {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),z:Math.min(a.z,b.z)},{x:Math.max(a.x,b.x),y:Math.max(a.y,b.y),z:Math.max(a.z,b.z)},
    {buildings:flags.solid,vehicles:flags.vehicles,peds:flags.peds,objects:flags.objects,dummies:flags.particles}),
   // CPedGroups::ms_activeGroups: the groups made and not removed, the player's always among them.
   groupExists:group=>this.groups.has(group),
   // SET_CAR_ENGINE_ON (iOS 0x100201ee0) changes bEngineOn only when bEngineBroken is clear.
   setVehicleEngineOn:(handle,state)=>{const car=this.liveVehicle(handle) as {engineRunning?:boolean;engineBroken?:boolean};if('engineRunning' in car&&!car.engineBroken)car.engineRunning=state;},
   setVehicleEngineBroken:(handle,state)=>{const car=this.liveVehicle(handle) as {engineBroken?:boolean;engineRunning?:boolean};if('engineBroken' in car){car.engineBroken=state;if(state)car.engineRunning=false;}},
   pedCarInUse:handle=>{
    const seated=handle===PLAYER_PED_HANDLE?this.playerCarHandle():this.peds.rideOf(handle)?.vehicle;
    if(seated!==undefined)return seated;
    const target=this.entryTarget(handle);
    if(target===undefined)return -1;
    return 'handle' in target?target.handle:this.vehicles.handleFor(target.entity,target.model);
   },
   isSphereVisible:(point,radius)=>{if(!this.world.isSphereVisible)throw new UnsupportedScmCommand(-1,0,'IS_POINT_ON_SCREEN','no camera');return this.world.isSphereVisible(point,radius);},
   startPedFacialTalk:(handle,duration)=>{
    if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);
    this.facialTalk.set(handle,{start:this.clockMs,end:this.clockMs+Math.max(0,duration),
     mission:!!this.runtime.currentThread?.usesMissionCleanup});
   },
   stopPedFacialTalk:handle=>{
    const line=this.facialTalk.get(handle);
    if(line)line.end=Math.min(line.end,this.clockMs);
   },
   hidePedWeaponForScriptedCutscene:(handle,state)=>{if(handle===PLAYER_PED_HANDLE)this.host('hidePlayerWeapon','HIDE_CHAR_WEAPON_FOR_SCRIPTED_CUTSCENE')(state);else this.world.hideScriptPedWeapon(this.livePed(handle),state);},
   addExplosion:(x,y,z,type)=>{this.world.addExplosion({x,y,z},type);},
   setVehicleCanBurstTyres:(handle,state)=>{this.world.setScriptVehicleCanBurstTyres(this.liveVehicle(handle),state);},
   setVehicleHeavy:(handle,state)=>{this.world.setScriptVehicleHeavy?.(this.liveVehicle(handle),state);},
   // CLocalisation::Metric() is m_nPrefsLanguage != AMERICAN; the port reads american.gxt, so feet. The conversion's
   // factor is in the unreversed handler; 3.28 is the documented opcode's (authored).
   measurementsAreInMetres:()=>false,
   convertMetresToFeet:metres=>Math.fround(metres*3.28),
   convertMetresToFeetInt:metres=>Math.trunc(metres*3.28),
   setVehicleOnlyDamagedByPlayer:(handle,state)=>{this.world.setScriptVehicleOnlyDamagedByPlayer(this.liveVehicle(handle),state);},
   // AUTHORED: the native vehicle flag gates the existing touch picker; full native lock-on scanning/priorities remain unported.
   setVehicleCanBeTargetted:(handle,state)=>{(this.liveVehicle(handle) as {pedTargetable?:boolean}).pedTargetable=state;},
   projectileIsInArea:(min,max)=>this.world.projectilesInBox(min,max,false),
   vehicleCanBeTargettedByHomingMissile:(handle,state)=>{this.world.setScriptVehicleHeatSeekTargetable(this.liveVehicle(handle),state);},
   changeVehicleColour:(handle,colour1,colour2)=>{this.world.recolourScriptVehicle(this.liveVehicle(handle),colour1,colour2);},
   setAllPedSpeechDisabled:disabled=>{this.globalMute=disabled?(this.runtime.currentThread?.usesMissionCleanup?'mission':'world'):undefined;},
   // CHudColours' own table, which CRadar reads the same way for its blips.
   hudColour:colour=>{
    const rgb=HUD_COLOURS[colour];
    if(!rgb)throw new UnsupportedScmCommand(-1,0,'A_HUD_COLOUR_THE_TABLE_DOES_NOT_CARRY',`colour ${colour}`);
    return {red:rgb[0],green:rgb[1],blue:rgb[2],alpha:255};
   },
   isMessageBeingDisplayed:()=>this.world.messageShowing(),
   isHelpMessageBeingDisplayed:()=>this.world.helpMessageShowing(),
   isThisHelpMessageBeingDisplayed:key=>this.host('helpMessageShowingKey','IS_THIS_HELP_MESSAGE_BEING_DISPLAYED')(key),
   // Where the camera is and what it looks along, which is the browser's own camera whether the script has
   // taken it over or not, and the mode and field of view it is running with.
   // CCamera::SetCameraDirectlyInFrontForFollowPed_CamOnAString, the other side of the behind command.
   setCameraInFrontOfPlayer:()=>{this.world.setCameraInFrontOfPlayer();},
   activeCameraSource:()=>this.world.cameraSource(),
   activeCameraFront:()=>this.world.cameraFront(),
   activeCameraFov:()=>this.world.cameraFov(),
   activeCameraMode:()=>this.runtime.game.camera.modeToGoTo,
   simpleCameraVehicleAppearance:()=>{
    const target=this.runtime.game.camera.targetEntity;
    if(target?.kind!=='vehicle'||!this.vehicles.exists(target.handle))return undefined;
    const car=this.vehicles.entity(target.handle);
    if(car&&this.world.scriptVehicleOnRails?.(car))return nativeVehicleAppearance(this.world.scriptVehicleModelFlags?.(car)??0);
   },
   debugCameraSource:()=>this.runtime.game.camera.debugSource,
   debugCameraFront:()=>this.runtime.game.camera.debugFront,
   // ADD_CHAR_DECISION_MAKER_EVENT_RESPONSE and its group form write one of the six choices a decision file
   // holds for an event; the clearing forms empty that event's row.
   addPedDecisionMakerEventResponse:(decisionMaker,event,taskId,chances,inCar,onFoot)=>{
    this.addDecision(decisionMaker,event,taskId,chances,inCar,onFoot);
   },
   addGroupDecisionMakerEventResponse:(decisionMaker,event,taskId,chances,inCar,onFoot)=>{
    this.addDecision(decisionMaker,event,taskId,chances,inCar,onFoot);
   },
   clearPedDecisionMakerEventResponse:(decisionMaker,event)=>{this.decisionsFor(decisionMaker).delete(event);},
   clearGroupDecisionMakerEventResponse:(decisionMaker,event)=>{this.decisionsFor(decisionMaker).delete(event);},
   // CObject's own fields, which the runtime keeps, and the two questions only the world can answer.
   objectHealth:handle=>this.runtime.game.objects.at(handle).health,
   setObjectHealth:(handle,health)=>{this.runtime.game.objects.setHealth(handle,health);},
   // The handler is unreversed; off the water nothing writes its height, which reads here as 0.
   waterHeightAtCoords:(x,y,waves)=>this.host('waterLevelAt','GET_WATER_HEIGHT_AT_COORDS')(x,y,waves)??-1000,
   addToObjectVelocity:(handle,x,y,z)=>{this.runtime.game.objects.addToVelocity(handle,{x,y,z});},
   setObjectRotationVelocity:(handle,x,y,z)=>{this.runtime.game.objects.setTurnSpeed(handle,{x,y,z});},
   addToObjectRotationVelocity:(handle,x,y,z)=>{this.runtime.game.objects.addToTurnSpeed(handle,{x,y,z});},
   getObjectRotationVelocity:handle=>this.runtime.game.objects.getTurnSpeed(handle),
   addVelocityRelativeToObjectVelocity:(handle,x,y,z)=>{this.runtime.game.objects.addVelocityRelativeToVelocity(handle,{x,y,z},this.frameMs/1000);},
   breakObject:(handle,intensity)=>{this.runtime.game.objects.breakObject(handle,intensity!==0);},
   // IS_CHAR_TOUCHING_OBJECT, _VEHICLE and _CHAR: GetPedOrItsVehicle(ped)->GetHasCollidedWith(other), the other ped
   // also by its vehicle when it sits in one; IS_VEHICLE_TOUCHING_OBJECT and IS_CAR_TOUCHING_CAR ask the car's.
   pedIsTouching:(handle,other)=>{
    const self=this.touchEntityOfPed(handle);
    const target:ScmTouchEntity=other.kind==='ped'?this.touchEntityOfPed(other.handle):other.kind==='vehicle'?{kind:'vehicle',entity:this.liveVehicle(other.handle)}:(this.runtime.game.objects.at(other.handle),{kind:'object',handle:other.handle});
    return this.host('scriptEntitiesTouching','IS_CHAR_TOUCHING')(self,target);
   },
   vehicleIsTouchingObject:(handle,object)=>{this.runtime.game.objects.at(object);return this.host('scriptEntitiesTouching','IS_VEHICLE_TOUCHING_OBJECT')({kind:'vehicle',entity:this.liveVehicle(handle)},{kind:'object',handle:object});},
   isCarTouchingCar:(handle,other)=>this.host('scriptEntitiesTouching','IS_CAR_TOUCHING_CAR')({kind:'vehicle',entity:this.liveVehicle(handle)},{kind:'vehicle',entity:this.liveVehicle(other)}),
   // SET_OBJECT_RECORDS_COLLISIONS: physicalFlags.bCanBeCollidedWith, without which AddCollisionRecord keeps nothing and
   // HAS_OBJECT_COLLIDED_WITH_ANYTHING never holds.
   setObjectRecordsCollisions:(handle,state)=>{this.runtime.game.objects.at(handle).recordsCollisions=state;},
   objectHasCollidedWithAnything:handle=>!!this.runtime.game.objects.at(handle).recordsCollisions&&this.host('scriptObjectTouchingAnything','HAS_OBJECT_COLLIDED_WITH_ANYTHING')(handle),
   // iOS 0x100205a94: virtual TestCollision(false), not the object's past collision records.
   isObjectIntersectingWorld:handle=>{
    this.runtime.game.objects.at(handle);
    const hit=this.host('scriptObjectIntersectingWorld','IS_OBJECT_INTERSECTING_WORLD')(handle);
    if(hit===undefined)throw new ScmEntityPending(`object ${handle}`);return hit;
   },
   // iOS 0x1001fb904 normalizes the two corners before CShadows::RemoveOilInArea.
   removeOilPuddlesInArea:(x1,y1,x2,y2)=>{this.host('removeScriptOilPuddles','REMOVE_OIL_PUDDLES_IN_AREA')(Math.min(x1,x2),Math.max(x1,x2),Math.min(y1,y2),Math.max(y1,y2));},
   // PLAY_OBJECT_ANIM: the association goes on at once, and its length follows once the host has read the clip from
   // the block (which the script has loaded before it plays).
   playObjectAnim:(handle,name,block,blendDelta,lockF,loop)=>{
    const objects=this.runtime.game.objects;objects.playAnim(handle,name,block,blendDelta,lockF,loop);
    const anim=objects.at(handle).anim;
    if(anim&&anim.length===undefined)void this.world.scriptObjectAnimLength?.(block,name).then(length=>{if(length!==undefined&&objects.exists(handle))objects.setAnimLength(handle,name,length);});
   },
   objectIsPlayingAnim:(handle,name)=>this.runtime.game.objects.isPlayingAnim(handle,name),
   setObjectAnimSpeed:(handle,name,speed)=>{this.runtime.game.objects.setAnimSpeed(handle,name,speed);},
   setObjectAnimProgress:(handle,name,progress)=>{this.runtime.game.objects.setAnimProgress(handle,name,progress);},
   objectAnimProgress:(handle,name)=>this.runtime.game.objects.animProgress(handle,name),
   objectHasBeenDamaged:handle=>this.runtime.game.objects.hasBeenDamaged(handle),
   // CTaskSimpleHoldEntity::DropEntity with the operand as its second argument, and the held entity against the object.
   setPedDropsObject:(handle,quietly)=>{if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);this.dropHeldObject(handle,quietly);},
   // SLIDE_OBJECT's collision check (Vice City's handler, the move undone when the object meets something): whether the
   // object at the next point would overlap a movable thing, the player, a ped or a vehicle.
   objectBlockedAt:(handle,position)=>{const object=this.runtime.game.objects.at(handle);return object.usesCollision&&!!this.world.scriptObjectBlockedAt?.(handle,object.position,position);},
   // The carry clips (carry.ifp) are streamed in with the first stealable object, as the hold task needs them at once.
   setObjectAsStealable:(handle,state)=>{this.runtime.game.objects.at(handle).stealable=state;if(state)this.world.preloadAnimationBlock?.('CARRY');},
   // iOS 0x1001eed70: CPhysical flag bit 29; CObject::SetupLighting selects grey ambient .18 with no normal lights.
   setObjectRenderScorched:(handle,state)=>{const object=this.runtime.game.objects.at(handle);object.renderScorched=state;if(object.worldPlacement)this.world.setWorldObjectFlag?.(object.worldPlacement,'scorched',state);},
   // AUTHORED Rapier hinge integration over the inspected native door state and closing spring.
   lockDoor:(handle,state)=>{this.runtime.game.objects.lockDoor(handle,state);},
   // AUTHORED Rapier integration of the inspected native pool-ball cushion/pocket path.
   setPoolTableCoords:(x1,y1,z1,x2,y2,z2)=>{this.runtime.game.objects.setPoolTableCoords(x1,y1,z1,x2,y2,z2);},
   // iOS 0x1001e0970 writes CEntity bit 14. AUTHORED render integration: Three's later pass follows the native
   // alpha policy, with the existing per-mesh renderer/list-capacity limits rather than a shared entity list.
   setObjectDrawLast:(handle,state)=>{const object=this.runtime.game.objects.at(handle);object.drawLast=state;if(object.worldPlacement)this.world.setWorldObjectFlag?.(object.worldPlacement,'drawLast',state);},
   getClosestStealableObject:(x,y,z,radius)=>{
    const point={x,y,z};
    return closestStealableObject(this.stealableObjectCandidates(point,radius),point,radius,
      object=>'handle' in object?this.world.scriptObjectSectorBounds?.(object):undefined);
   },
   // CEventGlobalGroup::GetSoundLevel (reversed) over the last frame's quiet sounds: every source's for -1, else the
   // ped's own (only CJ's footsteps are reported yet).
   // GET_CHAR_HIGHEST_PRIORITY_EVENT (iOS 0x1001fb880): the event type the ped's intelligence holds at +0x17d.
   getCharHighestPriorityEvent:handle=>{
    if(handle===PLAYER_PED_HANDLE)return 0;
    const seat=this.seatedPedEvents.get(handle);
    if(seat&&!this.peds.entity(handle)&&this.peds.exists(handle)&&!this.peds.settledFor(handle))return seat.type;
    const foot=this.world.scriptPedHighestEvent?.(this.livePed(handle));
    return seat&&seat.priority>=(foot?.priority??0)?seat.type:foot?.type??0;
   },
   getSoundLevelAtCoords:(handle,x,y,z)=>globalSoundLevel(this.soundEvents,handle===-1?undefined:handle===PLAYER_PED_HANDLE?'player':this.livePed(handle),{x,y,z}),
   pedIsHoldingObject:(handle,object)=>{if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);return this.heldObjectOf(handle)?.handle===object||this.heldObjectOf(handle,true)?.handle===object;},
   // TASK_PICK_UP_SECOND_OBJECT and DROP_SECOND_OBJECT: CTaskSimpleHoldEntity on the ped's second partial slot, so a
   // ped holds one object with each (the gym's two dumbbells).
   taskPickUpSecondObject:(handle,task)=>{this.pickUpObject(handle,task,true);},
   setPedDropsSecondObject:(handle,quietly)=>{if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);this.dropHeldObject(handle,quietly,true);},
   // SetCharAnimPlayingFlag (CharacterCommands.cpp:2864): ANIMATION_IS_PLAYING on the named clip. A stopped clip holds
   // its frame; one started again runs at the usual rate (the rate it had before is not kept here).
   // SetCharAnimPlayingFlag (CharacterCommands.cpp:2864): ANIMATION_IS_PLAYING on the clip, its speed left as it is.
   setPedAnimPlayingFlag:(handle,animation,playing)=>{this.host('setScriptPedAnim','SET_CHAR_ANIM_PLAYING_FLAG')(handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle),animation,{playing});},
   // bDoesntListenToPlayerGroupCommands, which the group command events read of each member: the player, who gives
   // the commands, keeps it without effect.
   setPedListensToPlayerGroupCommands:(handle,listens)=>{if(handle===PLAYER_PED_HANDLE){this.playerListensToGroupCommands=listens;return;}this.world.setScriptPedListensToGroupCommands?.(this.livePed(handle),listens);},
   // CPed::bSignalAfterKill (true from the constructor): kept for the kill task's after-kill signal, not ported.
   pedSignalAfterKill:(handle,signal)=>{this.livePed(handle);this.signalAfterKill.set(handle,signal);},
   // bHeadStuckInCollision's head loss: the browser never takes a ped's head, so none is missing.
   pedHeadIsMissing:handle=>{if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);return false;},
   enableEntryExitPlayerGroupWarping:(x,y,radius,on)=>{this.world.setEntryExitGroupWarping?.(x,y,radius,on);},
   // CInteriorManager_c::ActivatePeds is separate from the one-shot entry/exit population fill.
   activateInteriorPeds:on=>{this.runtime.game.interiorPedsActive=on;},
   pedSayContext:(handle,phrase)=>this.sayContext(handle,phrase),
   pedSayContextImportant:(handle,phrase,override,force,front)=>this.sayContext(handle,phrase,override,force,front),
   // AddScriptSayEvent plays the line from the scripted speech banks (GetSoundAndBankIDsForScriptedSpeech), which are
   // in AUDIO/SFX and not published: the casino's dealers deal on without their lines.
   pedSayScript:handle=>{if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);},
   isPlayerInPositionForConversation:handle=>{this.livePed(handle);return this.playerInPositionForConversation(handle);},
   flamethrowerShots:()=>this.world.flamethrowerShots?.()??[],
   // FxSystem_c::AttachToBone: the system follows the bone (a bone tag) from here.
   attachFxSystemToPedBone:(fx,handle,bone)=>{
    const record=this.scriptFx.get(fx);if(!record)return;
    if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);
    record.attached={kind:'ped',handle,offset:{x:0,y:0,z:0},bone};
   },
   objectLastWeaponDamage:handle=>this.runtime.game.objects.at(handle).lastWeaponDamage,
   // CWorld::FindNearestObjectOfType over every object: the script's own and the map's props. Smashed is a hidden
   // object (bIsVisible off), damaged one showing its damaged model (m_bRenderDamaged).
   closestObjectOfTypeIsSmashedOrDamaged:(x,y,z,radius,model,smashed,damaged)=>{
    let best:{distance:number;smashed:boolean;damaged:boolean}|undefined;
    for(const object of this.runtime.game.objects.all){
     if(object.model!==model)continue;
     const distance=Math.hypot(object.position.x-x,object.position.y-y,object.position.z-z);
     if(distance<radius&&(!best||distance<best.distance))best={distance,smashed:!object.visible,damaged:object.renderDamaged};
    }
    const prop=this.world.closestWorldObjectOfType?.({x,y,z},radius,model);
    if(prop&&(!best||prop.distance<best.distance))best=prop;
    return !!best&&(smashed&&best.smashed||damaged&&best.damaged);
   },
   // HAS_OBJECT_OF_TYPE_BEEN_SMASHED: any object of the model, the script's or the map's, broken within the radius.
   hasObjectOfTypeBeenSmashed:(x,y,z,radius,model)=>{
    for(const object of this.runtime.game.objects.all)
     if(object.model===model&&object.broken&&Math.hypot(object.position.x-x,object.position.y-y,object.position.z-z)<=radius)return true;
    return !!this.world.worldObjectOfTypeSmashedWithin?.({x,y,z},radius,model);
   },
   clearObjectLastWeaponDamage:handle=>{this.runtime.game.objects.clearLastWeaponDamage(handle);},
   // objectFlags.bIsTargetable; CPlayerPed::FindWeaponLockOnTarget's object pass reads it through the host.
   makeObjectTargettable:(handle,targetable)=>{this.runtime.game.objects.at(handle).targetable=targetable;},
   setObjectOnlyDamagedByPlayer:(handle,only)=>{this.runtime.game.objects.at(handle).onlyDamagedByPlayer=only;},
   // The object handler is unreversed; like the ped's, the flag is taken as it is read (reVC does the same).
   hasObjectBeenPhotographed:handle=>{const o=this.runtime.game.objects.at(handle),was=!!o.photographed;o.photographed=false;return was;},
   objectSpeed:handle=>this.runtime.game.objects.speed(handle),
   objectIsStatic:handle=>this.runtime.game.objects.at(handle).isStatic,
   getObjectQuaternion:handle=>this.runtime.game.objects.getQuaternion(handle),
   setObjectQuaternion:(handle,x,y,z,w)=>{this.runtime.game.objects.setQuaternion(handle,{x,y,z,w});},
   isObjectInArea3d:(handle,ax,ay,az,bx,by,bz)=>this.runtime.game.objects.isInArea3d(handle,{x:ax,y:ay,z:az},{x:bx,y:by,z:bz}),
   setObjectMass:(handle,mass)=>{this.runtime.game.objects.setMass(handle,mass);},
   setObjectTurnMass:(handle,turnMass)=>{this.runtime.game.objects.setTurnMass(handle,turnMass);},
   // CWorld::FindMissionEntitiesIntersectingCube over the box the radii span: a mission car, a mission ped or a mission
   // object whose position is inside it (edges included), found through the sectors the box covers.
   pointIsObscuredByMissionEntity:(x,y,z,rx,ry,rz)=>{
    const within=(p:{x:number;y:number;z:number})=>insideMissionCube(x,y,z,rx,ry,rz,p);
    for(const handle of this.vehicles.handles)if(this.vehicles.exists(handle)&&within(this.vehicles.positionOf(handle)))return true;
    for(const handle of this.peds.handles)if(this.peds.exists(handle)&&within(this.ridingIn(handle)??this.peds.positionOf(handle)))return true;
    return this.runtime.game.objects.all.some(o=>isMissionObjectType(o.objectType)&&within(o.position));
   },
   setObjectVisible:(handle,state)=>{this.runtime.game.objects.at(handle).visible=state;},
   objectIsOnScreen:handle=>this.world.scriptObjectOnScreen(this.runtime.game.objects.at(handle)),
   objectIsInWater:handle=>this.world.pointUnderWater(this.runtime.game.objects.at(handle).position),
   // CEntity's attachment: the object hangs from a car, a ped or another object at an offset in that entity's
   // own axes, and stays where it had got to when it is let go.
   attachObjectToVehicle:(object,vehicle,offset,rotation)=>{this.runtime.game.objects.attach(object,'vehicle',vehicle,offset,rotation);},
   attachObjectToChar:(object,ped,x,y,z,rx,ry,rz)=>{this.runtime.game.objects.attach(object,'ped',ped,{x,y,z},{x:rx,y:ry,z:rz});},
   attachObjectToObject:(object,other,offset,rotation)=>{this.runtime.game.objects.attach(object,'object',other,offset,rotation);},
   detachObject:(handle,x,y,speed,turn)=>{
    const objects=this.runtime.game.objects,object=objects.at(handle),parent=object.attachedTo;if(!parent)return;
    const frame=parent.kind==='object'?(objects.exists(parent.handle)?objects.matrix(parent.handle):undefined):this.attachmentFrame(parent);
    if(!frame){objects.detach(handle);return;}
    let velocity:{x:number;y:number;z:number};
    if(parent.kind==='object')velocity=objects.at(parent.handle).velocity;
    else if(parent.kind==='ped')velocity=this.runtime.world!.pedVelocity!(parent.handle);
    else{const v=this.host('scriptVehicleVelocity','DETACH_OBJECT')(this.liveVehicle(parent.handle));velocity={x:v.x/50,y:v.y/50,z:v.z/50};}
    objects.detach(handle,{basis:frame,velocity,x,y,speed,turn});
   },
   objectIsAttached:handle=>this.runtime.game.objects.isAttached(handle),
   // Fx_c's systems, by the handle the script holds them with.
   createFxSystem:(name,x,y,z,ignoreBoundingChecks)=>this.makeFx(name,{x,y,z},ignoreBoundingChecks),
   createFxSystemOnPed:(name,handle,offset,ignoreBoundingChecks)=>this.makeAttachedFx(name,'ped',handle,offset,undefined,ignoreBoundingChecks),
   createFxSystemOnObject:(name,object,offset,ignoreBoundingChecks)=>this.makeAttachedFx(name,'object',object,offset,undefined,ignoreBoundingChecks),
   createFxSystemOnCar:(name,vehicle,x,y,z,ignoreBoundingChecks)=>this.makeAttachedFx(name,'vehicle',vehicle,{x,y,z},undefined,ignoreBoundingChecks),
   createFxSystemOnVehicleWithDirection:(name,vehicle,offset,direction,ignoreBoundingChecks)=>this.makeAttachedFx(name,'vehicle',vehicle,offset,direction,ignoreBoundingChecks),
   createFxSystemOnObjectWithDirection:(name,object,offset,direction,ignoreBoundingChecks)=>this.makeAttachedFx(name,'object',object,offset,direction,ignoreBoundingChecks),
   createFxSystemOnCharWithDirection:(name,char,x,y,z,dx,dy,dz,ignoreBoundingChecks)=>this.makeAttachedFx(name,'ped',char,{x,y,z},{x:dx,y:dy,z:dz},ignoreBoundingChecks),
   playFxSystem:handle=>{const fx=this.fxOf(handle);if(fx!==undefined)this.world.playScriptFx(fx,false);},
   playAndKillFxSystem:handle=>{const fx=this.fxOf(handle);if(fx!==undefined)this.world.playScriptFx(fx,true);},
   stopFxSystem:handle=>{const fx=this.fxOf(handle);if(fx!==undefined)this.world.stopScriptFx(fx);},
   // A handle that names no system (a shop script kills the one it may never have made) is left alone, as
   // GetActualScriptThingIndex answers -1 for it.
   killFxSystem:handle=>{const fx=this.fxOf(handle);if(fx===undefined)return;this.world.killScriptFx(fx);this.scriptFx.delete(handle);},
   killFxSystemNow:handle=>{const fx=this.fxOf(handle);if(fx===undefined)return;this.world.killScriptFx(fx);this.scriptFx.delete(handle);},
   // CWorld::FindGroundZFor3DCoord looks down from the point itself rather than from a thousand above, and answers
   // 0 where it meets nothing.
   groundZFor3DCoord:(x,y,z)=>this.world.groundLevel(x,y,z)??0,
   // CREATE_RANDOM_CHAR asks the host for a civilian model, separately from ambient spawning.
   createRandomChar:(x,y,z)=>{
    const model=this.world.randomCivilianModel();
    if(model===undefined)throw new UnsupportedScmCommand(-1,0,'A_RANDOM_PED_THE_ZONE_CANNOT_YET_SUPPLY','');
    return this.forCleanup(this.cleanupPeds,this.peds.create(PED_TYPE_CIVMALE,model,{x,y,z}));
   },
   // The freeze that also waits for collision: a ped the browser built stands on ground it has already
   // loaded, so there is nothing to wait for and it is the plain freeze.
   freezePedPositionAndWaitForCollision:(handle,freeze,missionCleanup)=>{const ped=this.livePed(handle);this.world.setScriptPedFrozen(ped,freeze);if(freeze&&missionCleanup)this.world.scriptPedWaitForCollision?.(ped);},
   setPedCanBeShotInVehicle:(handle,canBeShot)=>{if(handle===PLAYER_PED_HANDLE)this.playerCanBeShotInVehicle=canBeShot;else this.world.setScriptPedFlag(this.livePed(handle),'canBeShotInVehicle',canBeShot);},
   // CarEntry checks the player's flag at the start of each forced removal.
   setPedCantBeDraggedOut:(handle,cannot)=>{if(handle===PLAYER_PED_HANDLE)this.playerCantBeDraggedOut=cannot;else this.world.setScriptPedFlag(this.livePed(handle),'cantBeDraggedOut',cannot);},
   setPedLoadsCollision:(handle,loads)=>{this.world.setScriptPedFlag(this.livePed(handle),'loadsCollision',loads);},
   // bDeathPickupsPersist: CreateDeadPedWeaponPickups makes PICKUP_ONCE_FOR_MISSION pickups, which never time out.
   setPedDeathWeaponsPersist:(handle,persist)=>{this.world.setScriptPedFlag(this.livePed(handle),'deathPickupsPersist',persist);},
   updatePickupMoneyPerDay:(handle,money)=>{const pickup=this.runtime.game.pickups.at(handle);if(!pickup)return;pickup.moneyPerDay=money;this.world.setScriptPickupMoneyPerDay?.(handle,money);},
   setPedInformRespectedFriends:(handle,radius)=>{this.world.setScriptPedRange(this.livePed(handle),'informFriends',radius);},
   setPedFollowNodeThresholdDistance:(handle,range)=>{this.world.setScriptPedRange(this.livePed(handle),'followNodeThreshold',range);},
   setPedSenseRange:(handle,range)=>{this.world.setScriptPedRange(this.livePed(handle),'sense',range);},
   // CPed::m_pLastEntityDamage named back in the script's own handles: the player's ped, a ped the script made
   // or a car it made. Something the script never made has no handle to give, so it names nothing.
   pedLastDamagedBy:handle=>{
    const last=this.world.scriptPedLastDamagedBy(this.livePed(handle));
    if(!last)return undefined;
    if(last.player)return {ped:PLAYER_PED_HANDLE};
    const ped=this.peds.damageSourceHandle(last.ped);
    const vehicle=last.car===undefined?undefined:this.vehicles.handleOf(last.car);
    return ped===undefined&&vehicle===undefined?undefined:{ped,vehicle};
   },
   // iOS 0x1001e4df8: the car's last damager is the ped or its current ride. -1 tests the damager's ped type.
   vehicleWasDamagedByPed:(handle,ped)=>{
    const last=this.host('scriptVehicleLastDamagedBy','HAS_CAR_BEEN_DAMAGED_BY_CHAR')(this.liveVehicle(handle));
    if(!last)return false;
    if(ped===-1)return last.player===true||last.ped!==undefined;
    if(ped===PLAYER_PED_HANDLE?last.player:this.peds.damageSourceHandle(last.ped)===ped)return true;
    const ride=ped===PLAYER_PED_HANDLE?this.playerCarHandle():this.peds.rideOf(ped)?.vehicle;
    return ride!==undefined&&last.car!==undefined&&last.car===this.vehicleByHandle(ride);
   },
   vehicleMaximumPassengers:handle=>this.host('scriptVehicleMaximumPassengers','GET_MAXIMUM_NUMBER_OF_PASSENGERS')(this.liveVehicle(handle)),
   // CVehicle::m_nNumPassengers: the script's peds in the car's passenger seats.
   vehiclePassengerCount:handle=>this.peds.passengersOf(handle)+(this.playerPassengerOfVehicle(handle)?1:0),
   // The script's 0 to 3 are eCarWheel (front left, rear left, front right, rear right), which BurstTyre passes through.
   // The CAutomobile component commands: CAutomobile::PopDoor, PopPanel, PopBoot, FixDoor, FixPanel, FixTyre, and
   // the damage and state questions. A car that is not a CAutomobile gives no answer and takes no change.
   popVehicleDoor:(handle,door,visible)=>{this.carComponents(handle)?.popDoor(door,visible);},
   // DESERT9 writes this to its PCJ-600 during the runway chase.
   setVehicleAirResistanceMultiplier:(handle,multiplier)=>{this.world.setScriptVehicleAirResistance?.(this.liveVehicle(handle),multiplier);},
   // CModelInfo::IsCarModel, IsBoatModel, IsHeliModel and IsPlaneModel: the model info's vehicle type, exactly (a
   // monster truck or quad is no car); anything that is no vehicle model is none of them.
   isThisModelACar:model=>this.vehicleModelType(model,'IS_THIS_MODEL_A_CAR')==='car',
   modelIsBoat:model=>this.vehicleModelType(model,'IS_THIS_MODEL_A_BOAT')==='boat',
   modelIsHeli:model=>this.vehicleModelType(model,'IS_THIS_MODEL_A_HELI')==='heli',
   modelIsPlane:model=>this.vehicleModelType(model,'IS_THIS_MODEL_A_PLANE')==='plane',
   // vehicleFlags.bIsDamaged: only an automobile shows damaged components here.
   vehicleIsVisiblyDamaged:handle=>this.world.scriptVehicleVisiblyDamaged?.(this.liveVehicle(handle))??false,
   applyForceToVehicle:(handle,force,offset)=>{
    if(!this.host('applyScriptVehicleForce','APPLY_FORCE_TO_CAR')(this.liveVehicle(handle),force,offset))throw new UnsupportedScmCommand(-1,0,'APPLY_FORCE_TO_CAR','a vehicle without physical force support');
   },
   setVehicleWatertight:(handle,state)=>{this.host('setScriptVehicleWatertight','SET_CAR_WATERTIGHT')(this.liveVehicle(handle),state);},
   // GET_MODEL_DIMENSIONS: the model's CColModel bounding box. A vehicle's is read from its collision (the thread waits
   // the frames the model takes to load); an object's is not held here yet.
   modelDimensions:model=>{
    let bounds=typeof model==='number'?this.host('vehicleModelBounds','GET_MODEL_DIMENSIONS')(model):null;
    // An object model's box comes from its COL, read on the first request.
    if(bounds===null&&this.world.objectModelBounds)bounds=this.world.objectModelBounds(model);
    if(bounds===undefined)throw new ScmEntityPending(`model ${model}`);
    if(bounds===null)throw new UnsupportedScmCommand(-1,0,'GET_MODEL_DIMENSIONS',`an object model (${model})`);
    return bounds;
   },
   // SORT_OUT_OBJECT_COLLISION_WITH_CAR (RYDER2's crates put in the van): the object ignores the car until they part.
   sortOutObjectCollisionWithVehicle:(object,vehicle)=>{
    this.runtime.game.objects.at(object);
    const done=this.host('sortOutScriptObjectCollisionWithCar','SORT_OUT_OBJECT_COLLISION_WITH_CAR')(object,this.liveVehicle(vehicle));
    if(done===undefined)throw new ScmEntityPending(`object ${object}`);
    if(!done)throw new UnsupportedScmCommand(-1,0,'SORT_OUT_OBJECT_COLLISION_WITH_CAR','a vehicle without collision geometry');
   },
   // iOS 0x100206a2c: an entry task is active and GO_TO_CAR_DOOR is no longer running.
   pedIsGettingIntoCar:handle=>this.entryTarget(handle)?.approaching===false,
   // GET_VEHICLE_CLASS: m_nVehicleClass, VEHICLE_CLASS_NORMAL (0) to _BICYCLE (11) in vehicles.ide's order, _IGNORE -1.
   getVehicleClass:handle=>{
    const model=handle===PLAYER_VEHICLE_HANDLE?this.playerVehicle(handle).model:this.vehicles.modelOf(handle);
    const name=typeof model==='number'?this.host('vehicleModelClass','GET_VEHICLE_CLASS')(model):undefined;
    return name===undefined?-1:(VEHICLE_CLASSES as readonly string[]).indexOf(name);
   },
   // SET_GANG_WEAPONS: CGangs::SetGangWeapons, which the gang members the population makes from now on draw from.
   setGangWeapons:(gang,first,second,third)=>{setGangWeapons(gang,first,second,third);},
   drawCrosshair:state=>{this.host('setForceCrosshair','DRAW_CROSSHAIR')(state);},
   // DRAW_CORONA (reVC's handler): the point dropped to the ground at or below the map's low limit, then
   // RegisterCorona with the thread's id, full intensity, the script's colour, size, type and flare, and reflection.
   drawCorona:(x,y,z,size,coronaType,flareType,r,g,b,id)=>{
    if(z<=-100)z=this.findGroundZForCoord(x,y);
    this.coronaQueue.push({id,position:[x,y,z],size,color:[r&255,g&255,b&255],coronaType:coronaType&255,flareType:flareType&255});
   },
   drawWeaponshopCorona:(x,y,z,size,coronaType,flareType,r,g,b,id)=>{
    if(z<=-100)z=this.findGroundZForCoord(x,y);
    this.coronaQueue.push({id,position:[x,y,z],size,color:[r&255,g&255,b&255],coronaType:coronaType&255,flareType:flareType&255,range:150,pullTowardsCamera:Math.fround(.2)});
   },
   // CShadows::StoreShadowToBeRendered reserves script slots before the dynamic ped and car submissions.
   drawShadow:(type,x,y,z,angle,length,intensity,r,g,b)=>{const shadow=scriptShadow(type,x,y,z,angle,length,intensity,r,g,b);if(shadow)this.scriptShadows.store(shadow);},
   addSmokeParticle:(x,y,z,vx,vy,vz,r,g,b,a,size,life)=>{this.host('addScriptSmokeParticle','ADD_SMOKE_PARTICLE')([x,y,z],[vx,vy,vz],r,g,b,a,size,life);},
   setGunshotSenseRangeForRiot2:range=>{this.runtime.game.gunshotSenseRangeForRiot2=Math.fround(range);},
   getCarBlockingCar:handle=>{const blocker=this.host('scriptVehicleBlockingCar','GET_CAR_BLOCKING_CAR')(this.liveVehicle(handle));return blocker?this.vehicles.handleOf(blocker.entity)??this.vehicles.handleFor(blocker.entity,blocker.model):-1;},
   getParkingNodeInArea:(x1,y1,z1,x2,y2,z2)=>this.parkingNodes.find(this.world.carPathAreas?.(),x1,y1,z1,x2,y2,z2),
   // DRAW_LIGHT_WITH_RANGE (iOS 0x10020531c): CPointLights::AddLight for this frame, a point light (type 0) of the
   // range, the colour over 255, casting extra shadows, on no entity.
   drawLightWithRange:(x,y,z,r,g,b,range)=>{this.lightQueue.push({position:[x,y,z],radius:range,color:[r/255,g/255,b/255]});},
   popVehiclePanel:(handle,panel,visible)=>{this.carComponents(handle)?.popPanel(panel,visible);},
   popVehicleBoot:handle=>{this.carComponents(handle)?.popBoot();},
   fixVehicleDoor:(handle,door)=>{this.carComponents(handle)?.fixDoor(door);},
   fixCarPanel:(handle,panel)=>{this.carComponents(handle)?.fixPanel(panel);},
   fixCarTyre:(handle,wheel)=>{this.carComponents(handle)?.fixTyre(wheel);},
   damageVehicleDoor:(handle,door)=>{this.carComponents(handle)?.damageDoor(door);},
   controlVehicleDoor:(handle,door,status,angle)=>{this.carComponents(handle)?.controlDoor(door,status,angle);},
   vehicleColours:handle=>this.host('scriptVehicleColours','GET_CAR_COLOURS')(this.liveVehicle(handle)),
   // SET_CAR_AS_MISSION_CAR (unreversed): a random or parked car the script holds becomes a mission vehicle, which the
   // population keeps and the mission's cleanup lets go again.
   setCarAsMissionCar:handle=>{this.host('claimScriptVehicle','SET_CAR_AS_MISSION_CAR')(this.liveVehicle(handle));this.forCleanup(this.cleanupVehicles,handle);},
   // TASK_SAY gives CTaskSimpleSay with a global speech context: the line is the ped's own speech, and the browser has
   // only the player's (as SET_CHAR_SAY_CONTEXT); the ped still has to exist.
   taskSay:handle=>{if(handle!==-1&&handle!==PLAYER_PED_HANDLE)this.livePed(handle);},
   damageVehiclePanel:(handle,panel)=>{this.carComponents(handle)?.damagePanel(panel);},
   vehicleTyreIsBurst:(handle,wheel)=>this.carComponents(handle)?.tyreBurst(wheel)??false,
   // Visibly damaged: crumpled, crumpled and open, or gone.
   isCarDoorDamaged:(handle,door)=>{const state=this.carComponents(handle)?.damageState.doors[door];return state===2||state===3||state===4;},
   isCarDoorFullyOpen:(handle,door)=>this.carComponents(handle)?.doorFullyOpen(door)??false,
   // vehicleFlags.bPetrolTankIsWeakPoint (CVehicle's constructor sets it); kept for the shot that reads it.
   setVehiclePetrolTankWeakpoint:(handle,weak)=>{const car=this.carComponents(handle);if(car)car.petrolTankIsWeakPoint=weak;},
   setVehicleRotationVelocity:(handle,x,y,z)=>{this.host('setScriptVehicleTurnSpeed','SET_CAR_ROTATION_VELOCITY')(this.liveVehicle(handle),{x,y,z},false);},
   addToCarRotationVelocity:(handle,x,y,z)=>{this.host('setScriptVehicleTurnSpeed','ADD_TO_CAR_ROTATION_VELOCITY')(this.liveVehicle(handle),{x,y,z},true);},
   addExplosionNoSound:(x,y,z,type)=>{this.world.addExplosion({x,y,z},type,{sound:false});},
   // The camera shake an explosion gives is not modelled, so the shake the script names changes nothing yet.
   addExplosionVariableShake:(x,y,z,type)=>{this.world.addExplosion({x,y,z},type);},
   burstVehicleTyre:(handle,wheel)=>{this.host('burstScriptVehicleTyre','BURST_CAR_TYRE')(this.liveVehicle(handle),wheel);},
   // reVC's TURN_CAR_TO_FACE_COORD: GetATanOfXY(position - point) + π/2, less a turn once past one, as a heading.
   turnVehicleToFaceCoord:(handle,x,y)=>{
    const at=handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle).position:this.vehicles.positionOf(handle);
    let heading=getATanOfXY(at.x-x,at.y-y)+Math.PI/2;if(heading>2*Math.PI)heading-=2*Math.PI;
    this.vehicles.setHeading(handle,heading*180/Math.PI);
   },
   // The mission trains (nativeTrain.ts, WorldTrain): the handle names the engine, and GET_TRAIN_CARRIAGE hands out
   // a handle for a carriage the first time it is asked, as CPool::GetRef does.
   createMissionTrain:(type,x,y,z,clockwise)=>{
    const spawn=this.host('spawnMissionTrain','CREATE_MISSION_TRAIN');
    const engine=TRAIN_TYPES[type]?.[0]??537;
    return this.vehicles.create(engine,{x,y,z},0,()=>spawn(type,{x,y,z},clockwise) as Promise<unknown>);
   },
   trainCarriage:(handle,index)=>{
    const carriage=this.host('trainCarriageOf','GET_TRAIN_CARRIAGE')(this.liveVehicle(handle),index);
    return carriage===undefined?-1:this.vehicles.handleFor(carriage,this.world.scriptTrainModel?.(carriage)??-1);
   },
   getTrainCaboose:handle=>{
    const caboose=this.host('trainCabooseOf','GET_TRAIN_CABOOSE')(this.liveVehicle(handle));
    return caboose===undefined?-1:this.vehicles.handleFor(caboose,this.world.scriptTrainModel?.(caboose)??-1);
   },
   setTrainSpeed:(handle,speed)=>{this.host('setScriptTrainSpeed','SET_TRAIN_SPEED')(this.liveVehicle(handle),speed);},
   setTrainCruiseSpeed:(handle,speed)=>{this.host('setScriptTrainCruiseSpeed','SET_TRAIN_CRUISE_SPEED')(this.liveVehicle(handle),speed);},
   setTrainForcedToSlowDown:(handle,state)=>{this.host('setScriptTrainForcedToSlowDown','SET_TRAIN_FORCED_TO_SLOW_DOWN')(this.liveVehicle(handle),state);},
   // bNotOnARailRoad: only a player's train leaves the rails, and the player drives none here.
   hasTrainDerailed:handle=>{this.liveVehicle(handle);return false;},
   findTrainDirection:handle=>this.host('scriptTrainClockwise','FIND_TRAIN_DIRECTION')(this.liveVehicle(handle)),
   // CTrain::IsNextStationAllowed (iOS 0x10047518c): CTheZones::GetLevelFromPosition of the next station along the
   // train's way no more than STAT_CITY_UNLOCKED + 1.
   isNextStationAllowed:handle=>{
    const station=this.host('scriptTrainNextStation','IS_NEXT_STATION_ALLOWED')(this.liveVehicle(handle));
    if(station===undefined)return false;
    const [x,y,z]=TRAIN_STATIONS[station];
    return this.host('cityAt','IS_NEXT_STATION_ALLOWED')(x,y,z)<=this.runtime.game.stats.get(STAT_CITY_UNLOCKED)+1;
   },
   skipTrainToNextStation:handle=>{
    const skip=this.host('skipScriptTrainToAllowedStation','SKIP_TO_NEXT_ALLOWED_STATION'),pass=this.host('passTime','SKIP_TO_NEXT_ALLOWED_STATION'),city=this.host('cityAt','SKIP_TO_NEXT_ALLOWED_STATION');
    const limit=this.runtime.game.stats.get(STAT_CITY_UNLOCKED)+1;
    const plan=skip(this.liveVehicle(handle),station=>{const [x,y,z]=TRAIN_STATIONS[station];return city(x,y,z)<=limit;});
    if(plan===undefined)throw new ScmEntityPending('train tracks');
    if(plan===null)throw new UnsupportedScmCommand(-1,0,'SKIP_TO_NEXT_ALLOWED_STATION','a non-train or no allowed station');
    this.world.loadScene(...TRAIN_STATIONS[plan.station]);pass(plan.minutes);
   },
   setMissionTrainCoordinates:(handle,x,y,z)=>{this.host('setScriptTrainPosition','SET_MISSION_TRAIN_COORDINATES')(this.liveVehicle(handle),{x,y,z});},
   deleteMissionTrain:handle=>{this.host('removeScriptMissionTrain','DELETE_MISSION_TRAIN')(this.liveVehicle(handle));},
   markMissionTrainAsNoLongerNeeded:handle=>{this.host('releaseScriptMissionTrain','MARK_MISSION_TRAIN_AS_NO_LONGER_NEEDED')(this.liveVehicle(handle));},
   deleteMissionTrains:()=>{this.world.removeMissionTrains?.();},
   markMissionTrainsAsNoLongerNeeded:()=>{this.world.releaseMissionTrains?.();},
   deleteAllTrains:()=>{this.world.removeAllTrains?.();},
   // CPathFind::MarkRoadNodeAsDontWander and UnMarkAllRoadNodesAsDontWander on the loaded car nodes.
   markRoadNodeAsDontWander:(x,y,z)=>{this.world.markRoadNodeAsDontWander?.({x,y,z});},
   unmarkAllRoadNodesAsDontWander:()=>{this.world.unmarkAllRoadNodesAsDontWander?.();},
   forceVehicleLights:(handle,lights)=>{this.host('setScriptVehicleOverrideLights','FORCE_CAR_LIGHTS')(this.liveVehicle(handle),lights);},
   // SET_CAR_LIGHTS_ON (iOS 0x100201284): vehicleFlags.bLightsOn, bit 6 of the flags. DoVehicleLights rewrites it from
   // GetVehicleLightsStatus for a car with a driver; a parked car keeps it.
   setCarLightsOn:(handle,on)=>{this.host('setScriptVehicleLightsFlag','SET_CAR_LIGHTS_ON')(this.liveVehicle(handle),on);},
   // GET_CAR_MASS (iOS 0x1001ef0cc): CPhysical::m_fMass, +0xb0.
   getCarMass:handle=>this.host('scriptVehicleMass','GET_CAR_MASS')(this.liveVehicle(handle)),
   setVehicleCollision:(handle,state)=>{this.host('setScriptVehicleUsesCollision','SET_CAR_COLLISION')(this.liveVehicle(handle),state);},
   createUser3dMarker:(x,y,z,colour)=>this.host('createScriptUser3dMarker','CREATE_USER_3D_MARKER')(x,y,z,colour),
   removeUser3dMarker:index=>{this.host('removeScriptUser3dMarker','REMOVE_USER_3D_MARKER')(index);},
   createBirds:(x,y,z,tx,ty,tz,count,biome)=>{this.host('createScriptBirds','CREATE_BIRDS')([x,y,z],[tx,ty,tz],count,biome);},
   setVehicleToFadeIn:(handle,alpha)=>{this.host('setScriptVehicleClumpAlpha','SET_VEHICLE_TO_FADE_IN')(this.liveVehicle(handle),alpha);},
   pedIsSwimming:handle=>handle===PLAYER_PED_HANDLE?this.host('playerSwimming','IS_CHAR_SWIMMING')()
    :this.host('scriptPedSwimming','IS_CHAR_SWIMMING')(this.livePed(handle)),
   // GET_CHAR_SWIM_STATE (iOS 0x100203408): the ped's CTaskSimpleSwim m_nSwimState, read with no check that he swims
   // (WUZI2 asks only after IS_CHAR_SWIMMING). Script peds never swim here, so theirs reads SWIM_TREAD.
   getCharSwimState:handle=>{if(handle===PLAYER_PED_HANDLE)return this.host('playerSwimState','GET_CHAR_SWIM_STATE')();this.livePed(handle);return 0;},
   isGangWarFightingGoingOn:()=>this.host('gangWarFightingGoingOn','IS_GANG_WAR_FIGHTING_GOING_ON')(),
   gangWarIsGoingOn:()=>this.host('gangWarGoingOn','IS_GANG_WAR_GOING_ON')(),
   // The trip skip's four set-ups: after a mission, or for a named vehicle, or for one the script finishes off.
   setUpSkip:(x,y,z,heading)=>{this.host('setUpScriptSkip','SET_UP_SKIP')([x,y,z],heading,false,undefined,false);},
   setUpSkipAfterMission:(x,y,z,heading)=>{this.host('setUpScriptSkip','SET_UP_SKIP_AFTER_MISSION')([x,y,z],heading,true,undefined,false);},
   ensurePlayerHasDriveByWeapon:(_handle,ammo)=>{this.host('ensurePlayerHasDriveByWeapon','ENSURE_PLAYER_HAS_DRIVE_BY_WEAPON')(ammo);},
   setWeatherToAppropriateTypeNow:()=>{this.host('setWeatherToAppropriateTypeNow','SET_WEATHER_TO_APPROPRIATE_TYPE_NOW')();},
   // Both native handlers pass a null reference when the named vehicle is absent.
   setUpSkipForSpecificVehicle:(x,y,z,heading,car)=>{this.host('setUpScriptSkip','SET_UP_SKIP_FOR_SPECIFIC_VEHICLE')([x,y,z],heading,false,this.vehicleIfPresent(car),false);},
   setUpSkipForVehicleFinishedByScript:(x,y,z,heading,car)=>{this.host('setUpScriptSkip','SET_UP_SKIP_FOR_VEHICLE_FINISHED_BY_SCRIPT')([x,y,z],heading,false,this.vehicleIfPresent(car),true);},
   clearSkip:()=>{this.host('clearScriptSkip','CLEAR_SKIP')();},
   isSkipWaitingForScriptToFadeIn:()=>this.host('isScriptSkipWaitingForFadeIn','IS_SKIP_WAITING_FOR_SCRIPT_TO_FADE_IN')(),
   // The car watches CTheScripts::Process runs. They ask only about a car the browser has built: one still streaming
   // in has no driver in its seat, so the stuck check starts again from where it stands.
   vehicleHasDriver:handle=>{
    const car=this.vehicleByHandle(handle);
    if(car===undefined&&handle!==PLAYER_VEHICLE_HANDLE)return false;
    return this.scriptVehicleDriver(handle)!==-1||car!==undefined&&!!this.world.scriptVehicleDriverSeated?.(car);
   },
   vehicleIsUpsideDownForCheck:handle=>{const car=this.vehicleByHandle(handle);return !!car&&!!this.world.scriptVehicleUpsideDownForCheck?.(car);},
   vehicleRouteNodeForScript:handle=>{
    const car=this.vehicleByHandle(handle),route=car?this.world.scriptVehicleRouteNodes?.(car):undefined;
    return route?findNodeCoorsForScriptBetween(route.current,route.starting):undefined;
   },
   // CStuckCarCheck's search: from nought, switched-off nodes included.
   carPlacementNode:(point,nth)=>this.scriptCarNode(point,nth,false),
   // CStuckCarCheck places the car through SetCoordsOfScriptCar before applying the new heading.
   warpVehicle:(handle,point,heading)=>{
    if(handle===PLAYER_VEHICLE_HANDLE)return;
    this.setScriptCarCoords(handle,point,true);
    this.vehicles.setHeading(handle,heading);
    const car=this.vehicles.entity(handle);
    if(car)this.world.resumeScriptVehicleAfterWarp?.(car);
   },
   // GET_NTH_CLOSEST_CAR_NODE counts from one (FindNthNodeClosestToCoors from nought) over the car nodes not switched
   // off. With nothing found, FindNodeCoorsForScript gives back the zero vector.
   // FindNodeClosestToCoors over the car nodes, disabled ones passed over, then FindNodeCoorsForScript (and
   // FindNodeOrientationForCarPlacement), as reVC's CRunningScript has them.
   closestVehicleNode:(x,y,z)=>{const node=this.scriptCarNode({x,y,z},0,true);return node?{x:node.x,y:node.y,z:node.z}:{x:0,y:0,z:0};},
   closestVehicleNodeWithHeading:(x,y,z)=>this.scriptCarNode({x,y,z},0,true)??{x:0,y:0,z:0,heading:0},
   // GetClosestCharNode (CharacterCommands.cpp:1704): PutToGroundIfTooLow, then ThePaths.FindNodeClosestToCoors with its
   // defaults (a ped node, any distance, switched-off ones too); the origin when the loaded areas hold none.
   closestPedNode:(x,y,z)=>{
    const areas=this.world.carPathAreas?.();if(!areas)return {x:0,y:0,z:0};
    if(z<=-100)z=this.findGroundZForCoord(x,y);
    const node=findNthNodeClosestToCoors(areas,{x,y,z},0,{kind:'pedestrian',maxDistance:999999.88,ignoreDisabled:false});
    if(!node)return {x:0,y:0,z:0};
    const [nx,ny,nz]=node.position;
    return {x:nx,y:ny,z:nz};
   },
   forceBigMessageAndCounter:state=>{this.runtime.game.forceBigMessageAndCounter=state;},
   // CVehicle's convoy flag and unsigned route seed are read at the next traffic scan and route decision.
   markVehicleAsConvoyCar:(handle,on)=>{(this.liveVehicle(handle) as {partOfConvoy?:boolean}).partOfConvoy=on;},
   setCarRandomRouteSeed:(handle,seed)=>{(this.liveVehicle(handle) as {forcedRandomRouteSeed?:number}).forcedRandomRouteSeed=seed&0xffff;},
   // AUTHORED: the level-transition and criminal flags are stored for the script.
   // PC opcode 0428 writes the autopilot flag. Junction selection does not consult it.
   setCarAvoidLevelTransitions:(handle,on)=>{this.world.setScriptVehicleAutopilot(this.liveVehicle(handle),'avoidLevelTransitions',on?1:0);},
   setPedChrisCriminal:(handle,on)=>{if(handle!==PLAYER_PED_HANDLE&&this.peds.exists(handle))this.pedFlag(handle).chrisCriminal=on;},
   setCharForceDieInCar:(handle,on)=>{if(handle!==PLAYER_PED_HANDLE&&this.peds.exists(handle))this.pedFlag(handle).forceDieInCar=on;},
   // IS_MODEL_IN_CDIMAGE: CStreaming's directory has the model. The vigilante draws random ped ids until one exists.
   isModelInCdimage:model=>typeof model==='number'?this.world.modelInArchive?.(model)??false:(this.world.modelIndex?.(model)??-1)>=0,
   // GET_RANDOM_CAR_OF_TYPE_IN_AREA (iOS 0x1001d79b8; unreversed in gta-reversed): the vehicle pool's first car or
   // bike, not a law enforcer, of the model (any when negative), that CanBeDeleted, inside the area. It becomes a
   // mission vehicle (SetVehicleCreatedBy) and, in a mission script, goes on its cleanup list. -1 when none.
   getRandomCarOfTypeInArea:(x1,y1,x2,y2,model)=>{
    const found=this.world.randomCarOfTypeInArea?.(x1,y1,x2,y2,typeof model==='number'?model:-1,false);if(!found)return -1;
    const handle=this.vehicles.handleFor(found.entity,found.model);
    this.world.claimScriptVehicle?.(found.entity);
    return this.forCleanup(this.cleanupVehicles,handle);
   },
   // GET_RANDOM_CAR_OF_TYPE_IN_AREA_NO_SAVE (iOS 0x1001e4f48): the same search, law enforcers included, and the car
   // is only handed over: it stays the population's.
   getRandomCarOfTypeInAreaNoSave:(x1,y1,x2,y2,model)=>{
    const found=this.world.randomCarOfTypeInArea?.(x1,y1,x2,y2,typeof model==='number'?model:-1,true);
    return found?this.vehicles.handleFor(found.entity,found.model):-1;
   },
   // GET_RANDOM_CAR_OF_TYPE_IN_ANGLED_AREA_NO_SAVE (iOS 0x100204440): the pool's last car or bike of the model that can be
   // deleted inside the angled area (CTheScripts' test of the two corners and the signed width), law enforcers included;
   // only handed over. -1 when none.
   getRandomCarOfTypeInAngledAreaNoSave:(x1,y1,x2,y2,width,model)=>{
    const area=new NativeAngledRect({x:x1,y:y1},{x:x2,y:y2},width);
    const found=this.world.randomCarOfTypeInAngledArea?.(p=>area.contains(p),typeof model==='number'?model:-1);
    return found?this.vehicles.handleFor(found.entity,found.model):-1;
   },
   // ACTIVATE_HELI_SPEED_CHEAT (iOS 0x1001f943c): CAutoPilot's m_ucHeliSpeedMult, a signed byte, which the AI's push
   // forward reads.
   activateHeliSpeedCheat:(handle,value)=>{(this.liveVehicle(handle) as {setHeliSpeedMult?:(v:number)=>void}).setHeliSpeedMult?.(value<<24>>24);},
   // SELECT_WEAPONS_FOR_VEHICLE (iOS 0x1001fe354): the vehicle's weapon choice, a byte at +0x6a3 (TestWhetherToFirePlaneGuns
   // fires only on 0 or 1).
   selectWeaponsForVehicle:(handle,weapons)=>{const v=this.liveVehicle(handle) as {weaponSelection?:number};if('weaponSelection' in v)v.weaponSelection=weapons&0xff;},
   // GET_RANDOM_CAR_IN_SPHERE_NO_SAVE (iOS 0x1001f6970): the nearest such car, despite the name; it is only handed over.
   getRandomCarInSphereNoSave:(x,y,z,radius,model)=>{
    const found=this.world.nearestCarInSphere?.(x,y,z,radius,typeof model==='number'?model:-1);
    return found?this.vehicles.handleFor(found.entity,found.model):-1;
   },
   // START_CAR_FIRE (dispatch unreversed; as StartCharFire does for a ped): CFireManager::StartScriptFire on the
   // vehicle, strength 1, no generations to spread. The fire rides the car until it is put out or the car goes.
   startVehicleFire:handle=>this.runtime.game.fires.startScriptFire(this.vehicles.positionOf(handle),1,0,undefined,handle),
   // GET_NAME_OF_ZONE (the reference leaves it a todo): the text label of the smallest navigation zone at the point.
   getNameOfZone:(x,y,z)=>worldZoneAt(this.zones,[x,y,z],true).textLabel,
   getNameOfInfoZone:(x,y,z)=>worldZoneAt(this.zones,[x,y,z],false).infoLabel,
   // CPed::bWantedByPolice is independent of CWanted's star level.
   setPedWantedByPolice:(handle,state)=>{
    if(handle===PLAYER_PED_HANDLE)this.pedFlag(handle).wantedByPolice=state;
    else this.host('setScriptPedWantedByPolice','SET_CHAR_WANTED_BY_POLICE')(this.livePed(handle),state);
   },
   // bIgnoreHeightDifferenceFollowingNodes (PedCommands.cpp, reversed): kept on the ped; the browser's route
   // following does not test the height difference it waives.
   setPedIgnoreHeightDifferenceFollowingNodes:(handle,ignore)=>{if(handle!==PLAYER_PED_HANDLE)this.pedFlag(handle).ignoreHeightDifferenceFollowingNodes=ignore;},
   // SetCameraDirectlyInFrontForFollowPed_ForAPed_CamOnAString (CameraCommands.cpp, reversed): the follow camera
   // turned to look at the ped from in front; the player's camera is the one that follows.
   setCameraInFrontOfPed:handle=>{if(handle===PLAYER_PED_HANDLE)this.world.setCameraInFrontOfPlayer();else this.world.setCameraInFrontOfHeading?.(this.peds.headingOf(handle));},
   // CPlayerInfo's m_bCanShowVitalStats: whether the stats button shows the vital stats.
   setPlayerDisplayVitalStatsButton:(_player,enabled)=>{this.displayVitalStatsButton=enabled;},
   // CCarCtrl::ScriptGenerateOneEmergencyServicesCar (reversed) over the host's own emergency services.
   createEmergencyServicesVehicle:(model,x,y,z)=>{if(typeof model==='number')this.world.scriptEmergencyServicesCar?.(model,{x,y,z});},
   // Fx_c::AddBlood at the point, along the direction, for the density the script gives.
   addBlood:(x,y,z,vx,vy,vz,density)=>{this.world.addBlood?.({x,y,z},{x:vx,y:vy,z:vz},density);},
   // vehicleFlags.bAlwaysSkidMarks (SET_CAR_ALWAYS_CREATE_SKIDS, reversed): CRenderer keeps an off-screen car with
   // it pre-rendered further out, so its wheels go on laying marks; the browser lays every stepped car's marks on or off
   // screen, so the flag is kept and needs nothing more. And VEHICLE_DOES_PROVIDE_COVER's flag.
   setVehicleAlwaysCreateSkids:(handle,enable)=>{this.carFlag(handle).alwaysSkidMarks=enable;},
   vehicleDoesProvideCover:(handle,state)=>{this.carFlag(handle).providesCover=state;},
   setPedDruggedUp:(handle,state)=>{this.pedFlag(handle).druggedUp=state;},
   // GET_RANDOM_CHAR_IN_SPHERE_ONLY_DRUGS_BUYERS (disabled in gta-reversed; the iOS handler, 0x1001ffdc4): the nearest
   // street ped (PED_GAME) strictly within the sphere, in 3D, whose model buys drugs (peds.ide's flags, bit 0). Peds
   // being removed, fading out, dying, dead or arrested, or in a group, are passed over. The nearest so far is kept as
   // a whole number of units, so a later ped less than a unit nearer can still win. The ped becomes the script's
   // (PED_MISSION, on the mission's cleanup list when the thread keeps one).
   randomDrugsBuyerInSphere:(x,y,z,radius)=>{
    const buys=this.world.pedModelBuysDrugs;if(!buys)return -1;
    let best=9999,found:ReturnType<NonNullable<ScmMissionWorld['randomStreetPeds']>>[number]|undefined;
    for(const c of this.world.randomStreetPeds?.()??[]){
     if(!buys(c.model))continue;
     const d=Math.fround(Math.hypot(c.position.x-x,c.position.y-y,c.position.z-z));
     if(d<radius&&d<best){best=Math.trunc(d);found=c;}
    }
    if(!found)return -1;
    this.world.adoptStreetPed?.(found.ped);
    return this.forCleanup(this.cleanupPeds,this.peds.adopt(found.ped,found.pedType,found.model,found.position,found.heading,found.health));
   },
   getClosestStraightRoad:(x,y,z,minDist,maxDist)=>{
    const areas=this.world.carPathAreas?.(),found=areas&&findClosestStraightRoad(areas,{x,y,z},minDist,maxDist);
    return found?{...found,found:true}:{node1X:0,node1Y:0,node1Z:0,node2X:0,node2Y:0,node2Z:0,angle:0,found:false};
   },
   // CTheZones::GetLevelFromPosition (dispatch unreversed): the city a point lies in, as the player's own is found.
   getCityFromCoords:(x,y,z)=>{if(!this.world.cityAt)throw new UnsupportedScmCommand(-1,0,'GET_CITY_FROM_COORDS','no host');return this.world.cityAt(x,y,z);},
   nthClosestVehicleNode:(x,y,z,nth)=>{const node=this.scriptCarNode({x,y,z},nth-1,true);return node?{x:node.x,y:node.y,z:node.z}:{x:0,y:0,z:0};},
   getNthClosestCarNodeWithHeading:(x,y,z,nth)=>this.scriptCarNode({x,y,z},nth-1,true)??{x:0,y:0,z:0,heading:0},
   // iOS 0x1001e4e48: -1 accepts a vehicle damager with or without a script handle.
   vehicleWasDamagedByVehicle:(handle,other)=>{
    const last=this.host('scriptVehicleLastDamagedBy','HAS_CAR_BEEN_DAMAGED_BY_CAR')(this.liveVehicle(handle));
    return last?.car!==undefined&&(other===-1||last.car===this.liveVehicle(other));
   },
   vehicleLastWeaponDamage:handle=>this.host('scriptVehicleLastWeaponDamage','HAS_CAR_BEEN_DAMAGED_BY_WEAPON')(this.liveVehicle(handle)),
   clearVehicleLastDamageEntity:handle=>{this.host('clearScriptVehicleLastDamagedBy','CLEAR_CAR_LAST_DAMAGE_ENTITY')(this.liveVehicle(handle));},
   clearCarLastWeaponDamage:handle=>{this.host('clearScriptVehicleLastWeaponDamage','CLEAR_CAR_LAST_WEAPON_DAMAGE')(this.liveVehicle(handle));},
   pedLastWeaponDamage:handle=>handle===PLAYER_PED_HANDLE?this.host('playerLastWeaponDamage','HAS_CHAR_BEEN_DAMAGED_BY_WEAPON')()
    :this.host('scriptPedLastWeaponDamage','HAS_CHAR_BEEN_DAMAGED_BY_WEAPON')(this.livePed(handle)),
   clearPedLastWeaponDamage:handle=>{
    if(handle===PLAYER_PED_HANDLE)this.host('clearPlayerLastWeaponDamage','CLEAR_CHAR_LAST_WEAPON_DAMAGE')();
    else this.host('clearScriptPedLastWeaponDamage','CLEAR_CHAR_LAST_WEAPON_DAMAGE')(this.livePed(handle));
   },
   // The player's own damager is not kept, so there is nothing of his to clear.
   clearPedLastDamageEntity:handle=>{if(handle!==PLAYER_PED_HANDLE)this.host('clearScriptPedLastDamagedBy','CLEAR_CHAR_LAST_DAMAGE_ENTITY')(this.livePed(handle));},
   pedIsSittingInCar:(handle,vehicle)=>handle===PLAYER_PED_HANDLE?this.world.playerPed().sittingInCar&&this.playerCarHandle()===vehicle:this.peds.rideOf(handle)?.vehicle===vehicle,
   // CPed's own acquaintance table, through CAcquaintance's routines.
   setPedRelationship:(handle,relationship,pedType)=>{if(handle===PLAYER_PED_HANDLE)this.host('setPlayerRelationship','SET_CHAR_RELATIONSHIP')(relationship,pedType);else this.world.setScriptPedRelationship(this.livePed(handle),relationship,pedType);},
   clearPedRelationship:(handle,relationship,pedType)=>{if(handle===PLAYER_PED_HANDLE)this.host('clearPlayerRelationship','CLEAR_CHAR_RELATIONSHIP')(relationship,pedType);else this.world.clearScriptPedRelationship(this.livePed(handle),relationship,pedType);},
   clearAllPedRelationships:(handle,relationshipType)=>{if(handle===PLAYER_PED_HANDLE)this.host('clearPlayerRelationships','CLEAR_ALL_CHAR_RELATIONSHIPS')(relationshipType);else this.world.clearScriptPedRelationships(this.livePed(handle),relationshipType);},
   setPedNeverTargeted:(handle,enabled)=>{this.world.setScriptPedNeverTargeted(this.livePed(handle),enabled);},
   clearPedLookAt:handle=>{if(handle===PLAYER_PED_HANDLE)this.host('clearPlayerLookAt','CLEAR_LOOK_AT')();else this.world.clearScriptPedLookAt(this.livePed(handle));},
   // The player's own cash is CPlayerInfo's, not the ped's m_nMoneyCount.
   setPedMoney:(handle,money)=>{if(handle!==PLAYER_PED_HANDLE)this.world.setScriptPedMoney?.(this.livePed(handle),money);},
   takePedPhotographedFlag:handle=>handle!==PLAYER_PED_HANDLE&&!!this.world.takeScriptPedPhotographed?.(this.livePed(handle)),
   // CPed::SetStayInSamePlace changes the flag without replacing the primary task.
   setPedStayInSamePlace:(handle,stay)=>{
    if(handle===PLAYER_PED_HANDLE)this.host('setPlayerStayInSamePlace','SET_CHAR_STAY_IN_SAME_PLACE')(stay);
    else this.world.setScriptPedFlag(this.livePed(handle),'stayInSamePlace',stay);
   },
   // iOS 0x1001e569c: fresh minigun at the Hunter offset, advanced by a frame's move speed; per-vehicle 150 ms gate.
   fireHunterGun:handle=>{this.host('fireScriptHunterGun','FIRE_HUNTER_GUN')(this.liveVehicle(handle),this.vehicleMatrixOf(handle),this.clockMs,Math.fround(this.runtime.currentThread?.timeStep??this.frameMs/20));},
   // iOS 0x1002028e8 reads CDoor::m_angle directly, choosing the swinging chassis for index >= 6.
   getDoorAngleRatio:(handle,door)=>this.host('scriptVehicleDoorAngle','GET_DOOR_ANGLE_RATIO')(this.liveVehicle(handle),door),
   // AUTHORED integration: native raw basis is available to same-frame queries; Rapier uses the reorthogonalized
   // rigid pose before the next physical pass rather than carrying a non-rigid physical matrix through ApplySpeed.
   setVehicleQuaternion:(handle,x,y,z,w)=>{this.host('setScriptVehicleQuaternion','SET_VEHICLE_QUATERNION')(this.liveVehicle(handle),{x,y,z,w});},
   // AUTHORED coverage: native angle/COL and component drawing; moving-contact forces and the shared special-COL pool remain incomplete.
   controlMovableVehiclePart:(handle,angle)=>{this.host('controlScriptVehicleMovingPart','CONTROL_MOVABLE_VEHICLE_PART')(this.liveVehicle(handle),angle);},
   // AUTHORED coverage: native offsets for supported cars and Andromada; the full native vehicle family remains incomplete.
   getCarMovingComponentOffset:handle=>this.host('scriptVehicleMovingComponentOffset','GET_CAR_MOVING_COMPONENT_OFFSET')(this.liveVehicle(handle)),
   vehicleMatrix:handle=>handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle):this.world.scriptVehicleMatrix(this.liveVehicle(handle)),
   anchorBoat:(handle,state)=>{this.host('setScriptBoatAnchored','ANCHOR_BOAT')(this.liveVehicle(handle),state);},
   freezeVehiclePosition:(handle,frozen)=>{/* AUTHORED: Rapier holds motion with collision; full native physical flags and streaming remain partial. */this.world.setScriptVehicleFrozen(this.liveVehicle(handle),frozen);},
   // 0574 does not clear speed in the command. Its collision-loading flags are still partial.
   freezeVehiclePositionAndDontLoadCollision:(handle,frozen)=>{this.world.setScriptVehicleFrozen(this.liveVehicle(handle),frozen,true);},
   explosionInArea:(type,min,max)=>this.host('explosionInArea','IS_EXPLOSION_IN_AREA')(type,min,max),
   setUpsideDownVehicleNotDamaged:(handle,state)=>{this.world.setScriptVehicleUpsideDownNotDamaged?.(this.liveVehicle(handle),state);},
   setVehicleForwardSpeed:(handle,forwardSpeed)=>{this.world.setScriptVehicleForwardSpeed(this.liveVehicle(handle),forwardSpeed);},
   // CWorld::FindGroundZForCoord looks straight down from a thousand above and answers twenty where the world
   // has no ground under the point.
   groundZForCoord:(x,y)=>this.findGroundZForCoord(x,y),
   // CPed's live vehicle reference distinguishes an occupant from a ped on foot.
   pedIsOnFoot:handle=>handle===PLAYER_PED_HANDLE?!this.world.playerPed().vehicle:this.peds.exists(handle)&&this.peds.rideOf(handle)===undefined,
   pedIsSittingInAnyCar:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().sittingInCar:this.peds.rideOf(handle)!==undefined,
   // CVehicle::GetVehicleAppearance reads handling flags for every vehicle family, including adopted player vehicles.
   vehicleAppearance:handle=>{
    if(handle===PLAYER_VEHICLE_HANDLE)return this.playerVehicle(handle).appearance;
    const car=this.liveVehicle(handle);return nativeVehicleAppearance(this.world.scriptVehicleModelFlags?.(car)??0);
   },
   vehicleIsTrain:handle=>handle===PLAYER_VEHICLE_HANDLE?this.playerVehicle(handle).train:!!this.world.scriptVehicleIsTrain?.(this.liveVehicle(handle)),
   playerMissionGates:()=>this.world.playerMissionGates(),
   pedIsStopped:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().stopped:this.world.scriptPedStanding(this.livePed(handle)),
   // CTheScripts::HighlightImportantArea: kept for this script pass, drawn by the marker pass after it.
   highlightArea:(id,centre,halfX)=>{this.highlights.set(id,{id,x:centre.x,y:centre.y,z:centre.z,halfX});},
   drawSphere:(id,x,y,z,radius)=>{this.highlights.set(id,{id,x,y,z,halfX:radius,sphere:true});},
   pedIsDeadForScript:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().dead:this.peds.isDead(handle),
   pedHealth:handle=>handle===PLAYER_PED_HANDLE?this.world.playerPed().health:this.peds.healthOf(handle),
   setPlayerControl:(_player,control)=>{this.playerControl=control;this.world.setPlayerControl(control);},
   // A cutscene the host has no data for counts as in as soon as it is asked for and ends as soon as it starts. That
   // keeps the script's wait loops moving instead of holding a thread forever on a question nothing would answer.
   // The browser's streamer works from where the player is, not from names, so a requested model counts as
   // loaded at once. Holding a thread on a question nothing here answers would stop the script instead.
   loadSceneInDirection:(x,y,z,heading)=>{this.world.loadScene(x,y,z,this.runtime.currentThread,heading);},
   clearExcitingStuffFromArea:(point,radius,removeProjectilesAndShadows)=>{
    this.world.clearArea(point,radius,removeProjectilesAndShadows);
    this.areasCleared++;
   },
   // CWorld::ClearCarsFromArea and ClearPedsFromArea over the script's box.
   clearAreaOfVehicles:(min,max)=>{this.host('clearVehiclesInBox','CLEAR_AREA_OF_CARS')(min,max);},
   useDetonator:()=>{this.host('useDetonator','USE_DETONATOR')();},
   createRandomCarForCarPark:(x,y,z,heading)=>{this.host('createRandomCarForCarPark','CREATE_RANDOM_CAR_FOR_CAR_PARK')(x,y,z,heading);},
   clearAreaOfPeds:(min,max)=>{this.host('clearPedsInBox','CLEAR_AREA_OF_CHARS')(min,max);},
   worldFires:this.world.worldFires,
   extinguishFiresAtPoint:(point,radius)=>{this.world.extinguishFiresAtPoint?.(point,radius);},
   // SET_CAR_TEMP_ACTION on a script car: CAutoPilot::SetTempAction for the time.
   setVehicleTempAction:(handle,action,time)=>{this.host('scriptVehicleTempAction','SET_CAR_TEMP_ACTION')(this.liveVehicle(handle),action,time/1000);},
   // CPed::OurPedCanSeeThisEntity: in front, inside forty units, and nothing solid between the two of them.
   // The ped is looked at a unit above its own position, which is its head.
   pedCanSeePed:(handle,other)=>{
    if(!this.peds.exists(handle)||!this.peds.exists(other))return false;
    const from=this.peds.positionOf(handle),to=this.peds.positionOf(other);
    const heading=this.peds.headingOf(handle)*Math.PI/180,frame=headingFrame(heading);
    if(!pedSightAngleAndRange({x:from.x,y:from.y},{x:frame.forward.x,y:frame.forward.y},{x:to.x,y:to.y}))return false;
    return this.world.lineOfSightClear(from,{x:to.x,y:to.y,z:to.z+PED_SIGHT_TARGET_RAISE});
   },
   // CPedGeometryAnalyser::CanPedTargetPed tests buildings and objects, allowing
   // see-through surfaces. The final doCameraIgnoreCheck argument is false.
   pedCanSeeDeadPed:handle=>{
    const player=handle===PLAYER_PED_HANDLE,ped=player?undefined:this.livePed(handle),from=player?this.world.playerPed().position:this.peds.positionOf(handle),heading=(player?this.world.playerPed().heading??0:this.peds.headingOf(handle))*Math.PI/180,forward=headingFrame(heading).forward;
    for(const candidate of this.host('scriptPedDeadCandidates','CAN_CHAR_SEE_DEAD_CHAR')(ped)){
     const f=Math.fround,to={...candidate.position,z:f(f(candidate.position.z)+(candidate.ducking?-.25:.75))};
     if(pedCanTargetPoint(from,forward,to)&&this.world.lineOfSightClear({...from,z:f(f(from.z)+.75)},to,{buildings:true,vehicles:false,peds:false,objects:true,seeThrough:true}))return true;
    }return false;
   },
   // CRadar's blip carries the entry-exit nearest the point the command names, by the manager's own lookup.
   setBlipEntryExit:(blip,x,y,radius)=>{
    this.runtime.game.radar.setEntryExit(blip>>>0,this.world.nearestEntryExit(x,y,radius)??null);
   },
   // IS_CHAR_RESPONDING_TO_EVENT. The command's own dispatch is not reversed; what it reads is CPedIntelligence's
   // event group, which for a browser ped is the one event it is answering and whether it still is.
   pedIsRespondingToEvent:(handle,event)=>this.world.scriptPedRespondingTo(this.livePed(handle),event),
   // CStreaming's own answer, which is a model the browser has built a car from.
   randomVehicleModelInMemory:()=>{
    const chosen=this.world.randomVehicleInMemory();
    if(!chosen)throw new UnsupportedScmCommand(-1,0,'NO_VEHICLE_MODEL_IS_IN_MEMORY','');
    return chosen;
   },
   // CPed's own fields, which the host holds for a ped it built.
   setPedWeaponSkill:(handle,skill)=>{this.world.setScriptPedSkill(this.livePed(handle),skill);},
   setPedHasUsedEntryExit:(handle,x,y,radius)=>{
    const player=handle===PLAYER_PED_HANDLE;
    const {door,area}=this.host('assignEntryExit','SET_CHAR_HAS_USED_ENTRY_EXIT')(x,y,radius,player);
    if(!player)this.peds.setEntryExit(handle,door,area);
   },
   getNameOfEntryExitCharUsed:handle=>this.pedDoor(handle)?.name??'',
   getPositionOfEntryExitCharUsed:handle=>usedDoorPosition(this.pedDoor(handle)),
   // CAutoPilot's fields for a car the script made: the car's own, which a mission it is on reads as it drives.
   setVehicleCruiseSpeed:(handle,maxSpeed)=>{
    const car=this.liveVehicle(handle),flat=this.host('scriptVehicleMaxFlatVelocity','SET_CAR_CRUISE_SPEED')(car);
    if(flat===undefined)throw new UnsupportedScmCommand(-1,0,'SET_CAR_CRUISE_SPEED','vehicle has no transmission handling');
    const requested=Math.fround(maxSpeed)&255;
    this.world.setScriptVehicleAutopilot(car,'cruiseSpeed',Math.min(requested,Math.fround(flat*60))&255);
   },
   setVehicleDrivingStyle:(handle,style)=>{this.world.setScriptVehicleAutopilot(this.liveVehicle(handle),'drivingStyle',style);},
   setVehicleLoadCollisionFlag:(handle,state)=>{
    const vehicle=this.liveVehicle(handle);
    if(state)this.noCollisionRequests.delete(vehicle);else this.noCollisionRequests.add(vehicle);
   },
   requestModel:model=>{
    this.requestedModels.add(String(model));
    const resource=this.world.scriptModel?.(model);
    if(resource)this.runtime.game.modelRequests.request(resource,this.runtime.currentThread);
    const dependency=this.world.scriptModelAnimation?.(model),load=this.world.loadScriptAnimationBlock;
    if(dependency&&load)this.runtime.game.animBlocks.requestModelAnimation(dependency.id,dependency.block,name=>load.call(this.world,name),this.runtime.currentThread);
   },
   hasModelLoaded:model=>{
    const named=typeof model==='string'?this.world.scriptModel?.(model):undefined;
    const id=typeof model==='number'?model:named?.id;
    if(id!==undefined){
     const ready=this.runtime.game.modelRequests.ready(id)??(named??this.world.scriptModel?.(id))?.resident?.();
     if(ready===false)return false;
    }
    const dependency=this.world.scriptModelAnimation?.(model);
    return !dependency||this.runtime.game.animBlocks.modelAnimationReady(dependency.id);
   },
   markModelNotNeeded:model=>{
    const id=typeof model==='number'?model:this.world.scriptModel?.(model)?.id;
    if(id!==undefined)this.runtime.game.modelRequests.release(id,this.runtime.currentThread);
    const dependency=this.world.scriptModelAnimation?.(model);
    if(dependency)this.runtime.game.animBlocks.releaseModelAnimation(dependency.id,this.runtime.currentThread);
   },
   loadAllModelsNow:()=>{
    const {animBlocks,vehicleRecordings,modelRequests}=this.runtime.game;
    animBlocks.service();
    if(!this.world.suspendForStreaming)return;
    const animations=animBlocks.flushRequested(),paths=vehicleRecordings.assets?.flushRequested?.();
    const models=modelRequests.flushRequested();
    if(!animations&&!paths&&!models)return;
    // LoadAllModelsNow suspends CTimer across LoadAllRequestedModels.
    // Retry this opcode before the script can poll or use the assets.
    this.world.suspendForStreaming(Promise.all([animations,paths,models]).then(()=>{}));
    throw new ScmScenePending('requested models');
   },
   loadCutscene:name=>{this.cutscenes.push(name);this.cutscenePlays=this.world.loadCutscene(name)===true;this.cutsceneOwner=this.cutscenePlays?this.runtime.currentThread:undefined;if(!this.cutscenePlays){
    const scene=this.runtime.game.cutscene;scene.playbackFailed('unavailable');scene.loaded();
   }},
   startCutscene:()=>{this.cutsceneThread=this.runtime.currentThread;if(!(this.cutscenePlays&&this.world.startCutscene?.())){
    const scene=this.runtime.game.cutscene;scene.playbackFailed('start-failed');scene.finish();
   }},
   clearCutscene:()=>{this.cutsceneThread=undefined;this.cutsceneOwner=undefined;if(this.cutscenePlays)this.world.clearCutscene?.();this.cutscenePlays=false;},
   findNumberTagsTagged:()=>this.world.tagsTagged(),
   percentageTaggedInArea:(x1,y1,x2,y2)=>this.world.tagsPercentageInArea(x1,y1,x2,y2),
   // The handler is unreversed; MAIN.SCM passes 0 or 1, read here as CTagManager::SetAlphaInArea with 0 or 255.
   setTagStatusInArea:(x1,y1,x2,y2,status)=>{this.world.setTagsInArea?.(x1,y1,x2,y2,status!==0);},
   // GetNearestTag returns nothing without tags; the variables are then left at the point asked about.
   getNearestTagPosition:(x,y,z)=>this.world.nearestTagPosition?.(x,y,z)??{x,y,z},
   getTerritoryUnderControlPercentage:()=>this.world.territoryUnderControlPercentage(),
   // CPopulation::AddPed through the pool, which hands the script a handle at once.
   // CREATE_CHAR from a mission script: the ped stands static until the collision under it is in (III's handler, and
   // SA's own CREATE_CHAR_AT_ATTRACTOR: bIsStaticWaitingForCollision with the mission cleanup). SWEET1B makes the crack
   // den's dealers in the interior while CJ is still in the street; without the wait they fell through the void.
   // CREATE_SWAT_ROPE (iOS 0x1001e3ff4): CRopes::CreateRopeForSwatPed at the point, a mission ped of the type and model
   // made there by CPopulation::AddPed (in the air, not waiting for collision), its primary task
   // CTaskComplexUseSwatRope on that rope, recorded for GET_SCRIPT_TASK_STATUS as the command's own (DRUGS4 waits for
   // each SWAT's to finish before sending him on). The ped is put on the rope once it is built.
   createSwatRope:(pedType,model,x,y,z)=>{
    const handle=this.forCleanup(this.cleanupPeds,this.peds.create(pedType,model,{x,y,z}));
    this.recordTask(handle,CREATE_SWAT_ROPE_COMMAND,false);this.swatRopeRiders.set(handle,{x,y,z});
    return handle;
   },
   createChar:(pedType,model,x,y,z)=>{
    this.nextPedWaitsForCollision=!!this.runtime?.currentThread?.usesMissionCleanup;
    try{return this.forCleanup(this.cleanupPeds,this.peds.create(pedType,model,{x,y,z}));}finally{this.nextPedWaitsForCollision=false;}
   },
   pedHeading:handle=>{
    if(handle!==PLAYER_PED_HANDLE)return this.peds.headingOf(handle);
    const heading=this.world.playerPed().heading;if(heading===undefined)throw new UnsupportedScmCommand(-1,0,'GET_CHAR_HEADING','player heading');
    return heading;
   },
   // Offset commands read the ped's actual seated matrix. The existing on-foot adapter supplies an upright
   // heading frame when the host has no full matrix; coordinate/heading commands keep their separate shortcuts.
   pedMatrix:handle=>this.pedMatrixOf(handle),
   setPedCoordinates:(handle,x,y,z)=>this.setScriptCharacterCoordinates(handle,x,y,z,'SET_CHAR_COORDINATES'),
   setPedCoordinatesNoOffset:(handle,x,y,z)=>this.setScriptCharacterCoordinates(handle,x,y,z,'SET_CHAR_COORDINATES_NO_OFFSET'),
   setPedCoordinatesDontWarpGang:(handle,x,y,z)=>this.setScriptCharacterCoordinates(handle,x,y,z,'SET_CHAR_COORDINATES_DONT_WARP_GANG'),
   // GetRandomCharInZone (CharacterCommands.cpp:1784): the first street ped of an asked-for kind that stands in the
   // navigation zone, within five units of the player's height and under no roof, and is not the one taken last
   // time. It becomes the script's (PED_MISSION), on the mission's cleanup list when the thread keeps one.
   // GET_RANDOM_CHAR_IN_SPHERE (disabled in gta-reversed, CharacterCommands.cpp:4272; the iOS handler, 0x1001f6ad4): the
   // nearest street ped (PED_GAME) of an asked-for kind (ThisIsAValidRandomPed) strictly within the sphere, in 3D, not
   // being removed, fading out, dying, dead or arrested, nor in a group, becomes the script's. The zone form's
   // last-taken exclusion is not asked here.
   randomPedInSphere:(x,y,z,radius,civilian,gang,criminal)=>{
    const candidates=this.world.randomStreetPeds?.();
    if(!candidates)throw new UnsupportedScmCommand(-1,0,'GET_RANDOM_CHAR_IN_SPHERE','no host');
    let best=Math.fround(9999.9),found:(typeof candidates)[number]|undefined;
    for(const c of candidates){
     if(!validRandomPedType(c.pedType,civilian,gang,criminal))continue;
     const d=Math.hypot(c.position.x-x,c.position.y-y,c.position.z-z);
     if(d<radius&&d<best){best=d;found=c;}
    }
    if(!found)return -1;
    this.world.adoptStreetPed?.(found.ped);
    return this.forCleanup(this.cleanupPeds,this.peds.adopt(found.ped,found.pedType,found.model,found.position,found.heading,found.health));
   },
   // GET_RANDOM_CHAR_IN_AREA_OFFSET_NO_SAVE (unregistered in gta-reversed; the iOS handler, 0x100207fe0): the first
   // street ped (PED_GAME) on foot inside the box, inclusive, not being removed, fading out, dying, dead or arrested,
   // nor in a group. The script's own peds are not asked, and the ped stays the street's (NO_SAVE): it gets a handle
   // and is not made the script's.
   randomPedInBox:(x,y,z,dx,dy,dz)=>{
    const inside=(q:{x:number;y:number;z:number})=>Math.abs(q.x-x)<=dx&&Math.abs(q.y-y)<=dy&&Math.abs(q.z-z)<=dz;
    for(const c of this.world.randomStreetPeds?.()??[]){
     if(!inside(c.position))continue;
     return this.referenceStreetPed(c.ped,c.pedType,c.model,c.position,c.heading,c.health);
    }
    return -1;
   },
   randomPedInZone:(zone,civilian,gang,criminal)=>{
    const candidates=this.world.randomStreetPeds?.();
    if(!candidates)throw new UnsupportedScmCommand(-1,0,'GET_RANDOM_CHAR_IN_ZONE','no host');
    const playerZ=this.world.playerPed().position.z;
    for(const c of candidates){
     if(c.ped===this.lastRandomPed||!validRandomPedType(c.pedType,civilian,gang,criminal))continue;
     if(!findZone(this.zones,[c.position.x,c.position.y,c.position.z],zone,'navi'))continue;
     if(playerZ-5>c.position.z||playerZ+5<c.position.z||c.roofed())continue;
     this.lastRandomPed=c.ped;this.world.adoptStreetPed?.(c.ped);
     return this.forCleanup(this.cleanupPeds,this.peds.adopt(c.ped,c.pedType,c.model,c.position,c.heading,c.health));
    }
    return -1;
   },
   // CEntity::m_nModelIndex: the id the script made the ped with, a name's peds.ide id, or an adopted ped's own.
   pedModelId:handle=>{
    if(handle===PLAYER_PED_HANDLE)return 0;
    const model=this.peds.modelOf(handle);
    return typeof model==='number'?model:model===undefined?-1:this.world.pedModelId?.(model)??-1;
   },
   // CAutomobile's taxi light (m_bTaxiLight through SetTaxiLight; the command's dispatch is unreversed).
   setTaxiLights:(handle,on)=>{if(handle!==PLAYER_VEHICLE_HANDLE)this.liveVehicle(handle);this.world.setTaxiLight?.(handle===PLAYER_VEHICLE_HANDLE?undefined:this.liveVehicle(handle),on);},
   // GetCharArmour: the player's m_fArmour; a script ped wears none here.
   // GET_CHAR_ARMOUR (0x48C12E; iOS 0x1001e3428): m_fArmour, truncated. A script ped's is what ADD_ARMOUR_TO_CHAR left.
   pedArmour:handle=>{if(handle===PLAYER_PED_HANDLE)return this.world.playerArmour?.()??0;this.livePed(handle);return this.peds.armourOf(handle);},
   weaponTypeSlot:type=>{const info=this.world.weaponTypeInfo?.(type);if(!info)throw new UnsupportedScmCommand(-1,0,'GET_WEAPONTYPE_SLOT','weapon.dat');return info.slot;},
   weaponTypeModel:type=>{const info=this.world.weaponTypeInfo?.(type);if(!info)throw new UnsupportedScmCommand(-1,0,'GET_WEAPONTYPE_MODEL','weapon.dat');return info.model;},
   addAttractor:(x,y,z,angle,queueAngle,sequence)=>this.addScriptAttractor(x,y,z,angle,queueAngle,sequence),
   clearAttractor:handle=>{this.clearScriptAttractor(handle);},
   addPedtypeAsAttractorUser:(handle,pedType)=>{
    const point=this.scriptAttractor(handle);
    // The original appends to the first of four free entries, including repeated types (iOS 0x1001ee900).
    if(point&&point.pedTypes.length<4)point.pedTypes.push(pedType);
   },
   // AUTHORED: live map reservations, direct approach and registered script-brain handoff; full queue/task graph remains partial.
   useClosestMapAttractor:(ped,radius,model,_x,_y,_z,name)=>this.useClosestMapAttractor(ped,radius,model,name),
   closestMapAttractorUser:(x,y,z,radius,model,name)=>{const effect=this.findMapAttractor({x,y,z},radius,model,name);if(!effect)return -1;for(const [ped,use]of this.mapAttractorUses)if(use.effect.key===effect.key&&use.arrived)return ped;return -1;},
   // CPedAttractorManager::IsPedRegisteredWithEffect also visits m_Scripted.
   pedUsesMapAttractor:ped=>{
    if(this.registeredWithAttractor(ped))return true;
    const entity=this.peds.entity(ped);
    return !!entity&&!!this.world.scriptPedRegisteredAtAttractor?.(entity);
   },
   taskUseAttractor:(char,attractor)=>{
    const effect=this.scriptAttractor(attractor);if(!effect)return;
    // iOS 0x1001f6178 puts the fixed effect address into the task. The handle is only checked at dispatch from SCM.
    if(char===-1)this.runtime.game.sequences.addTaskToActiveSequence({kind:'useScriptedAttractor',slot:effect.slot});
    else this.useAttractor(char,effect.slot,true,TASK_USE_ATTRACTOR_COMMAND);
   },
   // CPedScriptedAttractor (0x5EEA30) has exactly one slot. GetPedUsingEffect
   // returns its arrived head while an approach only counts as registration.
   pedIsAtScriptedAttractor:(ped,attractor)=>{
    const effect=this.scriptAttractor(attractor);if(!effect)return false;
    const user=this.scriptAttractorUser(effect.slot);
    const head=user&&!user.approach&&this.scriptAttractorProgress(user)>=user.arrivedStep?user.ped:undefined;
    if(ped===-1)return head!==undefined;
    // iOS 0x1001f082c compares a null pointer for a stale/invalid ped; an empty valid attractor then compares equal.
    return (ped===PLAYER_PED_HANDLE||this.peds.exists(ped)?ped:undefined)===head;
   },
   // CEntity::FindTriggerPointCoors (0x533380): the model's trigger point of that index under the object's matrix,
   // or the origin when it has none. The matrix here is the object's heading about the vertical.
   getLevelDesignCoordsForObject:(handle,nth)=>{
    const object=this.runtime.game.objects.at(handle),local=typeof object.model==='string'?this.world.modelTriggerPoint?.(object.model,nth):undefined;
    if(!local)return {x:0,y:0,z:0};
    const c=Math.cos(object.heading),s=Math.sin(object.heading);
    return {x:object.position.x+local[0]*c-local[1]*s,y:object.position.y+local[0]*s+local[1]*c,z:object.position.z+local[2]};
   },
   // HAS_OBJECT_BEEN_UPROOTED (the iOS handler, 0x100202630): the object is neither bIsStatic nor
   // bIsStaticWaitingForCollision, so something knocked it loose. A brain's object stands for its map placement, which the
   // host's props report knocked loose; the script's own objects are never set moving here.
   hasObjectBeenUprooted:handle=>{
    const objects=this.runtime.game.objects;if(!objects.exists(handle))return false;
    for(const record of this.brainObjects.values())if(record.handle===handle)
     return !!this.world.placementUprooted?.(String(objects.at(handle).model),[record.home.x,record.home.y,record.home.z]);
    return false;
   },
   isObjectWithinBrainActivationRange:handle=>{
    const objects=this.runtime.game.objects;if(!objects.exists(handle))return false;
    const object=objects.at(handle),brain=this.runtime.game.scriptBrains.brains.find(b=>b.typeOfBrain===BRAIN_OBJECT&&b.model===object.model);
    if(!brain)return false;
    const player=this.world.playerPed().position;
    // IsObjectWithinBrainActivationRange (iOS 0x1001f574c): strictly within the radius, in 3D.
    return Math.hypot(player.x-object.position.x,player.y-object.position.y,player.z-object.position.z)<brain.activationRadius;
   },
   // CREATE_CHAR_AT_ATTRACTOR: the ped is made at the attractor, facing its heading, already performing its sequence.
   createCharAtAttractor:(pedType,model,attractor,taskCommand)=>{
    const point=this.scriptAttractor(attractor);if(!point)return -1;
    const ped=this.forCleanup(this.cleanupPeds,this.peds.create(pedType,model,{x:point.x,y:point.y,z:point.z}));
    // The ped's model is still coming in: its heading and its sequence are given once it stands there (a command
    // that waited on it here would run again and make another ped).
    this.attractorArrivals.set(ped,{attractor,opcode:taskCommand});
    return ped;
   },
   // TASK_PLAY_ANIM_SECONDARY plays the clip on the ped's secondary (partial) task slot beside whatever it is doing.
   // AUTHORED: the port's peds hold one scripted order, so the clip is played as TASK_PLAY_ANIM plays it.
   taskPlayAnimSecondary:(handle,animationName,animationFile,blendSpeed,loop,lockX,lockY,keepLastFrame,time)=>{
    adapter.givePedScriptedTask!(handle,{kind:'playAnim',animationName,animationFile,blendSpeed,loop,lockX,lockY,keepLastFrame,time,interruptable:true},TASK_PLAY_ANIM_SECONDARY_COMMAND);
   },
   // SetCharHealth on the player: the health capped at CPlayerInfo::m_nMaxHealth, which a script ped's is not.
   setPedHealth:(handle,health)=>{if(handle===PLAYER_PED_HANDLE)this.host('setPlayerHealth','SET_CHAR_HEALTH')(Math.min(health,this.runtime.game.playerInfo.maxHealth));else this.peds.setHealth(handle,health);},
   // SET_CHAR_HEALTH 0 (CTaskComplexDie through a script command event): the player dies as any ped does.
   killPed:handle=>{if(handle===PLAYER_PED_HANDLE)this.host('killPlayer','SET_CHAR_HEALTH')();else this.peds.kill(handle);},
   setPedAccuracy:(handle,accuracy)=>{this.peds.setAccuracy(handle,accuracy);},
   setPedShootRate:(handle,rate)=>{this.peds.setShootingRate(handle,rate);},
   setRadioChannel:station=>{this.world.retuneRadio?.(station);},
   // SET_RADIO_TO_PLAYERS_FAVOURITE_STATION (iOS 0x1002067a8): RetuneRadio(CStats::FindMostFavoriteRadioStation()).
   // The game's list is the radio's listening times as last copied, when saving or drawing the stats screen; the port
   // has neither, so the times are read as they stand.
   setRadioToPlayersFavouriteStation:()=>{const times=this.world.radioListenTimes?.();if(times)this.world.retuneRadio?.(findMostFavoriteRadioStation(times));},
   // GET_RADIO_CHANNEL: CAudioEngine::GetCurrentRadioStationID; gf_date steps through the stations from it.
   getRadioChannel:()=>this.world.radioStationId?.()??RADIO_OFF,
   setPedInvulnerable:(handle,enabled)=>{this.peds.setInvulnerable(handle,enabled);},
   setPedProofs:(handle,proofs)=>{if(handle===PLAYER_PED_HANDLE)this.host('setPlayerProofs','SET_CHAR_PROOFS')(proofs);else this.peds.setProofs(handle,proofs);},
   deletePed:handle=>{this.regularMute.delete(handle);this.scriptedMute.delete(handle);this.facialTalk.delete(handle);this.cleanupPeds.delete(handle);this.peds.delete(handle);},
   markPedNoLongerNeeded:handle=>{this.cleanupPeds.delete(handle);this.peds.markNoLongerNeeded(handle);},
   // DONT_REMOVE_CHAR: CMissionCleanup::RemoveEntityFromList; the ped stays the script's after the mission.
   setPedDontRemove:handle=>{this.cleanupPeds.delete(handle);},
   pedType:handle=>this.peds.typeOf(handle),
   pedIsMale:handle=>this.peds.isMale(handle),
   // m_vecMoveSpeed in units a frame, which GET_CHAR_SPEED multiplies by fifty: the browser keeps speeds a second (CJ
   // read fifty times too fast against the 13.0 SCRASH2 checks him under).
   // GET_CHAR_VELOCITY: m_vecMoveSpeed in units a frame, as the handler expects.
   pedVelocity:handle=>{
    const v=handle===PLAYER_PED_HANDLE?this.host('playerVelocity','GET_CHAR_VELOCITY')():this.host('scriptPedVelocity','GET_CHAR_VELOCITY')(this.livePed(handle));
    return {x:v.x/50,y:v.y/50,z:v.z/50};
   },
   // GET_CHAR_HEIGHT_ABOVE_GROUND (0x0819, unreversed in gta-reversed; iOS handler 0x1001fb428): the ped's position,
   // its origin a unit over its feet, less CWorld::FindGroundZFor3DCoord there, which is 0 when nothing is under it
   // (so the height is then the ped's own z). The parachute script lets him open the canopy above 20.
   getCharHeightAboveGround:handle=>{
    const p=handle===PLAYER_PED_HANDLE?this.world.playerPed().position:this.ridingIn(handle)??this.peds.positionOf(handle);
    return p.z-(this.world.groundLevel(p.x,p.y,p.z)??0);
   },
   pedSpeed:handle=>(handle===PLAYER_PED_HANDLE?this.world.playerPed().moveSpeed??0:this.world.scriptPedSpeed(this.livePed(handle)))/50,
   pedIsInWater:handle=>handle===PLAYER_PED_HANDLE?this.host('playerInWater','IS_CHAR_IN_WATER')():this.world.scriptPedSubmerged(this.livePed(handle)),
   setPedVisible:(handle,visible)=>{if(handle===PLAYER_PED_HANDLE)this.host('setPlayerVisible','SET_CHAR_VISIBLE')(visible);else this.world.setScriptPedVisible(this.livePed(handle),visible);},
   // CPedIntelligence's task, through the ped the browser built. A task with no browser behaviour yet turns
   // into nothing, and the thread gives up rather than leaving the ped standing as though it had obeyed.
   givePedScriptedTask:(handle,task,opcode)=>{
    // TASK_STAY_IN_SAME_PLACE with a direct handle processes its flag immediately (0x492975).
    if(task.kind==='stayInSamePlace'){adapter.setPedStayInSamePlace!(handle,task.state);return;}
    this.awaitTaskVehicles([task]);
    // CTaskSimpleHoldEntity on the ped's partial-anim slot: it holds the object from here, and its other tasks go on.
    if(task.kind==='pickUpObject'){this.pickUpObject(handle,task);return;}
    if(task.kind==='complexPickUpObject'){
     if(handle===PLAYER_PED_HANDLE)throw new UnsupportedScmCommand(-1,opcode,'PLAYER_COMPLEX_PICKUP_NOT_PORTED');
     this.livePed(handle);this.runSequence(handle,[task],false,opcode,false);return;
    }
    if(task.kind==='diveFromAttachmentAndGetUp'){
     if(handle===PLAYER_PED_HANDLE)throw new UnsupportedScmCommand(-1,opcode,'A_PLAYER_ATTACHMENT_DIVE_NOT_PORTED');
     if(this.pedsOnObjects.has(handle))throw new UnsupportedScmCommand(-1,opcode,'AN_OBJECT_ATTACHMENT_DIVE_NOT_PORTED');
     this.livePed(handle);this.runSequence(handle,[task],false,opcode,false);return;
    }
    // TASK_EVERYONE_LEAVE_CAR (iOS 0x1001ef31c) names a car: the driver takes CTaskComplexLeaveAnyCar(0, sensible) and
    // the passenger in seat i the same after 250 + 500 i ms and a rand()'s low 16 bits of another 500, so they climb out
    // one after another. The player leaves with no delay (as the driver; a passenger player's seat is not known here).
    if(task.kind==='everyoneLeaveCar'){
     this.driverReference(task.vehicle);
     // In seat order, as the rolls are drawn.
     const order=(seat:number|'driver'|undefined)=>seat==='driver'?-1:seat??99;
     const riders=this.peds.ridersOf(task.vehicle).map(rider=>({rider,seat:this.peds.rideOf(rider)?.seat})).sort((a,b)=>order(a.seat)-order(b.seat));
     for(const {rider,seat} of riders){
      const delay=everyoneLeaveCarDelay(seat,()=>this.randomSample16());
      adapter.givePedScriptedTask!(rider,{kind:'leaveCar',vehicle:task.vehicle,...(delay?{delay}:{})},opcode);
     }
     if(this.playerCarHandle()===task.vehicle)adapter.givePedScriptedTask!(PLAYER_PED_HANDLE,{kind:'leaveCar',vehicle:task.vehicle},opcode);
     return;
    }
    // CTaskComplexLeaveCarAndFlee (reversed): out of the car, then CTaskComplexSmartFleePoint from the point, 60 units
    // safe and 1,000,000 ms long. (A boat's rider first runs to a point behind it, which is not followed.)
    if(task.kind==='leaveCarAndFlee'&&handle!==PLAYER_PED_HANDLE){
     this.livePed(handle);this.dropRunner(handle);
     this.runSequence(handle,[{kind:'leaveCar',vehicle:task.vehicle},{kind:'smartFleePoint',x:task.x,y:task.y,z:task.z,radius:60,time:1_000_000}],false,opcode,false);
     return;
    }
    // CTaskSimpleGangDriveBy: a ped with a car handle target fires at the car, else at the ped a handle names, else at
    // the point. A ped not riding, or the player, is left as it is.
    // CTaskComplexShuffleSeats (reversed; the CAR_SHUFFLE clip is not played): across the car, the front right to the
    // driver's seat and back, the rear right to the rear left and back, when that seat is free.
    if(task.kind==='shuffleToNextCarSeat'){
     if(handle===PLAYER_PED_HANDLE)return;
     this.livePed(handle);this.runSequence(handle,[task],false,opcode,false);
     return;
    }
    // Any other primary task takes the rider's drive-by from it.
    if(task.kind!=='driveBy'&&task.kind!=='useMobilePhone'&&handle!==PLAYER_PED_HANDLE&&this.peds.exists(handle)){const e=this.peds.entity(handle);if(e!==undefined)this.world.clearScriptPedDriveBy?.(e);}
    if(task.kind==='driveBy'){
     if(handle===PLAYER_PED_HANDLE)return;
     this.dropRunner(handle);this.world.setScriptPedDriveBy?.(this.livePed(handle),task);return;
    }
    // A new primary task replaces whatever sequence the ped was running from here.
    if(handle!==PLAYER_PED_HANDLE&&task.kind!=='useMobilePhone')this.dropRunner(handle);
    // CTaskComplexEnterCar::CreateFirstSubTask (reversed): a ped already in the car it is told to enter sits on
    // (CTaskSimpleCarDriveTimed) and the task is over, in whatever seat it has. SWEET3 makes its homies in Sweet's car
    // and then tells them to enter it in other seats: they stay where they were made.
    if((task.kind==='enterCarAsPassenger'||task.kind==='enterCarAsDriver')&&handle!==PLAYER_PED_HANDLE){
     const ride=this.peds.rideOf(handle);
     if(ride&&!ride.offset&&ride.vehicle===task.vehicle)return;
    }
    if((task.kind==='leaveCar'||task.kind==='leaveAnyCar'||task.kind==='leaveCarImmediately')&&handle!==PLAYER_PED_HANDLE){this.livePed(handle);this.runSequence(handle,[task],false,opcode,false);return;}
    // CTaskComplexUseMobilePhone is a secondary task: it does not take the ped's primary task or its task record.
    if(task.kind==='useMobilePhone'){this.host('usePedMobilePhone','TASK_USE_MOBILE_PHONE')(handle===PLAYER_PED_HANDLE?'player':this.livePed(handle),task.start);return;}
    if(CAR_TASKS.has(task.kind)&&handle!==PLAYER_PED_HANDLE){
     this.livePed(handle);
     // At the named car's wheel the drive begins now; on foot, CTaskComplexCarDrive gets in first.
     const ride=this.peds.rideOf(handle),atWheel=!!ride&&!ride.offset&&ride.seat==='driver'&&'vehicle' in task&&(ride.vehicle===task.vehicle||task.vehicle===-1);
     // No car (-1) is the one the ped drives.
     if(atWheel&&'vehicle' in task&&task.vehicle===-1)task={...task,vehicle:ride.vehicle};
     // A point route is a drive a point at a time, which the runner sees through.
     if(task.kind==='drivePointRouteAdvanced'){this.runSequence(handle,[task],false,opcode,false);return;}
     if(atWheel){this.drivingTasks.set(handle,this.startCarTask(handle,task,opcode));this.recordTask(handle,opcode,false);}
     else this.runSequence(handle,[task],false,opcode,false);
     return;
    }
    const order=scriptedPedOrder(task,this.taskWorld(handle));
    if(!order){
     // A task run as several orders (see standInOrders) goes as a sequence of them.
     const several=this.standInOrders(handle,task,this.taskWorld(handle));
     if(!several)throw new UnsupportedScmCommand(-1,opcode,'A_TASK_THE_BROWSER_DOES_NOT_RUN',task.kind);
     if(handle===PLAYER_PED_HANDLE){this.givePlayer(several,false,opcode,true);return;}
     this.world.giveScriptPedSequence(this.livePed(handle),several,false,0);this.recordTask(handle,opcode,false);return;
    }
    if(handle===PLAYER_PED_HANDLE){this.givePlayer([order],false,opcode);return;}
    // A seated ped may leave the car to run a task. Animation tasks can also play on an attached ped.
    const ride=this.peds.rideOf(handle);
    if(ride&&(order.kind==='playAnim'||!ride.offset&&order.kind!=='wander')){this.livePed(handle);this.runSequence(handle,[task],false,opcode,false);return;}
    this.world.giveScriptPedOrder(this.livePed(handle),order);
    this.recordTask(handle,opcode,order.kind==='wander');
   },
   // CTaskComplexSequence: every task in the sequence has to be one the browser runs, because a sequence with
   // a hole in it is not the sequence the script asked for.
   givePedSequence:(handle,sequenceTasks,repeat,opcode,from)=>{
    const {tasks,steps,start}=this.expandSequence(sequenceTasks,from);
    this.awaitTaskVehicles(tasks);
    if(steps)this.sequenceSteps.set(handle,steps);else this.sequenceSteps.delete(handle);
    const world=this.taskWorld(handle);
    const orders:ScriptedPedOrder[]=[],orderSteps:{outer:number;inner:number}[]=[];let standIns=false,orderStart=start;
    // Vehicle, attachment and attractor tasks resolve their entities at the step that runs them.
    const runnerTask=(task:ScmScriptedTask)=>CAR_TASKS.has(task.kind)||task.kind==='driveBy'||task.kind==='shuffleToNextCarSeat'||task.kind==='diveFromAttachmentAndGetUp'||task.kind==='complexPickUpObject'||task.kind==='useScriptedAttractor';
    const needsRunner=handle!==PLAYER_PED_HANDLE&&tasks.some(runnerTask);
    tasks.forEach((task,index)=>{
     if(needsRunner&&runnerTask(task))return;
     if(index===start)orderStart=orders.length;
     const order=scriptedPedOrder(task,world),several=order?[order]:this.standInOrders(handle,task,world);
     if(!several)throw new UnsupportedScmCommand(-1,opcode,'A_TASK_THE_BROWSER_DOES_NOT_RUN',task.kind);
     if(!order)standIns=true;
     for(const one of several){orders.push(one);orderSteps.push(steps?.[index]??{outer:index,inner:-1});}
    });
    // A step run as several orders keeps the sequence's own numbering for GET_SEQUENCE_PROGRESS.
    if(standIns&&!needsRunner)this.sequenceSteps.set(handle,orderSteps);
    if(handle===PLAYER_PED_HANDLE){this.givePlayer(orders,repeat,opcode,true,standIns?orderStart:start);return;}
    this.dropRunner(handle);
    const ride=this.peds.rideOf(handle);
    if(needsRunner||ride&&!ride.offset){
     const ped=this.livePed(handle);
     if(ride&&!ride.offset)this.world.clearScriptPedDriveBy?.(ped);
     this.runSequence(handle,tasks,repeat,opcode,true,start);return;
    }
    this.world.giveScriptPedSequence(this.livePed(handle),orders,repeat,orderStart);
    this.recordTask(handle,opcode,false);
   },
   taskGreetPartner:(first,second,bias,style)=>{ // AUTHORED: paired on-foot NPC stages; native task graph, alignment and hand signals remain partial.
    this.startGreeting(first,second,bias,style);
   },
   // GET_SEQUENCE_PROGRESS (unreversed): CTaskComplexSequence::m_CurrentTaskIndex of the ped's running sequence, -1 with none.
   pedSequenceProgress:handle=>this.sequenceStep(handle).outer,
   getSequenceProgressRecursive:handle=>{const step=this.sequenceStep(handle);return {p2:step.outer,p3:step.inner};},
   // CCarCtrl::CreateCarForScript through the pool, which hands the script a handle at once.
   // CreateInstance skips both component selectors on models with no extras (iOS 0x1002cfe8c).
   // Cars made between two writes share the request and test it in command order, even while models stream.
   createCar:(model,x,y,z)=>{
    const position={x,y,z};
    const handle=this.vehicles.create(model,position,0,()=>this.spawnMissionVehicle(model,position,0,this.componentsToUse));
    return this.forCleanup(this.cleanupVehicles,handle);
   },
   // SET_CAR_MODEL_COMPONENTS: CVehicleModelInfo::SetComponentsToUse, the next instance's two extras (-1 none).
   setVehicleModelComponents:(_model,first,second)=>{
    const slots:VehicleExtraSlots=[first<<24>>24,second<<24>>24];
    this.componentsToUse=slots[0]===COMPS_NOT_SET&&slots[1]===COMPS_NOT_SET?undefined:{slots};
   },
   vehicleExists:handle=>handle===PLAYER_VEHICLE_HANDLE?!!this.world.playerPed().vehicle:this.vehicles.exists(handle),
   // A car still being built holds the command that needs it until it is there.
   awaitVehicle:handle=>{if(handle!==PLAYER_VEHICLE_HANDLE&&this.vehicles.exists(handle)&&!this.vehicles.settledFor(handle))throw new ScmEntityPending(`vehicle ${handle}`);},
   // IS_CAR_DEAD (reVC's handler): no vehicle, STATUS_WRECKED, or bIsDrowning. A car still being built is not dead.
   vehicleIsDeadForScript:handle=>{
    if(handle===PLAYER_VEHICLE_HANDLE){const car=this.world.playerPed().vehicle?this.world.playerVehicleEntity?.():undefined;return car===undefined||this.world.scriptVehicleIsDead(car);}
    if(!this.vehicles.exists(handle))return true;
    const car=this.vehicles.entity(handle);
    return car!==undefined&&this.world.scriptVehicleIsDead(car);
   },
   vehiclePosition:handle=>handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle).position:this.vehicles.positionOf(handle),
   // reVC's SET_CAR_COORDINATES: the point lifted by CEntity::GetDistanceFromCentreOfMassToBaseOfModel, the car
   // teleported there keeping its heading, the space round it cleared (ClearSpaceForMissionEntity), and a car on a
   // mission joined to the roads again from where it now stands. The player's own car (handle 1) moves the same way.
   setVehicleCoordinates:(handle,x,y,z)=>{this.setScriptCarCoords(handle,this.scriptTeleportPosition(x,y,z),true);},
   // SET_CAR_COORDINATES_NO_OFFSET (iOS 0x1001fe79c): CCarCtrl::SetCoordsOfScriptCar(car, x, y, z, 0, 0), the same
   // placement without the lift from the centre of mass to the base of the model.
   setCarCoordinatesNoOffset:(handle,x,y,z)=>{this.setScriptCarCoords(handle,this.scriptTeleportPosition(x,y,z),false);},
   vehicleHeading:handle=>handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle).heading:this.vehicles.headingOf(handle),
   setVehicleHeading:(handle,degrees)=>{
    if(handle===PLAYER_VEHICLE_HANDLE)this.world.placeScriptVehicle(this.liveVehicle(handle),this.playerPose(handle).position,degrees,true);
    else this.vehicles.setHeading(handle,degrees);
   },
   deleteVehicle:handle=>{this.cleanupVehicles.delete(handle);this.vehicles.delete(handle);},
   markVehicleNoLongerNeeded:handle=>{this.cleanupVehicles.delete(handle);this.vehicles.markNoLongerNeeded(handle);},
   // CMissionCleanup::Process: what the mission made and still holds is let go, and the camera put back behind the
   // player (TheCamera.Restore).
   missionCleanUp:()=>{
    if(this.globalMute==='mission')this.globalMute=undefined;
    for(const gate of [this.regularMute,this.scriptedMute]){
     for(const [handle,mission] of gate)if(mission||this.cleanupPeds.has(handle))gate.delete(handle);
    }
    for(const [handle,line] of this.facialTalk)if(line.mission||this.cleanupPeds.has(handle))this.facialTalk.delete(handle);
    for(const handle of this.cleanupAttractors)this.clearScriptAttractor(handle);
    for(const handle of this.cleanupVehicles)this.vehicles.markNoLongerNeeded(handle);
    for(const handle of this.cleanupPeds)this.peds.markNoLongerNeeded(handle);
    this.cleanupVehicles.clear();this.cleanupPeds.clear();
    this.runtime.game.objects.cleanUpMissionObjects();this.cutsceneThread=undefined;
    for(let slot=1;slot<=MISSION_AUDIO_COUNT;slot++)this.adapterRef.clearMissionAudio?.(slot);
    this.runtime.game.camera.restore(this.world.playerCameraState());
    // It also puts the player's group back (iOS 0x1001ca4a4): separation 120 (the script group's too), the always- and
    // never-follow flags off, and the FOLLOW_LIMITED task allocator, which holds until a group command.
    this.playerGroup.forceOrder(true,false);this.playerGroup.forceOrder(false,false);
    this.playerGroup.separationRange=120;
    this.world.playerGroupMissionCleanup?.();
   },
   // The player's own car (not one the script made) answers from the host.
   vehicleModel:handle=>handle===PLAYER_VEHICLE_HANDLE?this.playerVehicle(handle).model:this.vehicles.modelOf(handle),
   // IS_CAR_IN_AIR_PROPER (VehicleCommands.cpp, reversed): nothing it collides with is a building or a vehicle. The
   // host answers for the player's own vehicle; a car the script made is not measured.
   vehicleIsInAirProper:handle=>{
    if(handle!==PLAYER_VEHICLE_HANDLE)return this.host('scriptVehicleInAirProper','IS_CAR_IN_AIR_PROPER')(this.liveVehicle(handle));
    const v=this.playerVehicle(handle);if(!v.inAirProper)throw new UnsupportedScmCommand(-1,0,'IS_CAR_IN_AIR_PROPER',`vehicle ${handle}`);return v.inAirProper();
   },
   // IS_CAR_UPRIGHT's handler is not reversed: the car is upright unless it lies on its roof (its up axis below the
   // horizontal), as the command is documented.
   isCarUpright:handle=>(handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle):this.world.scriptVehicleMatrix(this.liveVehicle(handle))).up.z>=0,
   // EXPLODE_CHAR_HEAD (CharacterCommands.cpp): CEventDamage with WEAPON_SNIPERRIFLE on PED_PIECE_HEAD, 1000 through
   // CPedDamageResponseCalculator, from no one.
   explodePedHead:handle=>{if(handle===PLAYER_PED_HANDLE)throw new UnsupportedScmCommand(-1,0,'EXPLODE_CHAR_HEAD','the player');this.host('explodeScriptPedHead','EXPLODE_CHAR_HEAD')(this.livePed(handle));},
   // CPlayerPed::ForceGroupToAlwaysFollow (PlayerCommands.cpp): the player's group keeps following whatever he does.
   forcePlayerGroupToAlwaysFollow:(_player,enable)=>{if(this.playerGroup.forceOrder(true,enable))this.world.orderPlayerGroup?.(true);},
   // CPlayerPed's m_bGroupNeverFollow, which TellGroupToStartFollowingPlayer checks as the always flag is checked.
   setPlayerGroupToFollowNever:(_player,state)=>{if(this.playerGroup.forceOrder(false,state))this.world.orderPlayerGroup?.(false);},
   // GET_DEAD_CHAR_COORDINATES: the car a ped sits in, else its pelvis bone (BONE_PELVIS), where a body lies rather
   // than where its root was left.
   // IS_ANY_PICKUP_AT_COORDS: TestForPickupsInBubble half a unit round the point (reVC's handler).
   anyPickupAtCoords:(x,y,z)=>this.host('pickupsInBubble','IS_ANY_PICKUP_AT_COORDS')({x,y,z},.5),
   moneyPickupAtCoords:(x,y,z)=>this.host('moneyPickupsInBubble','IS_MONEY_PICKUP_AT_COORDS')({x,y,z},.5),
   // GET_DEAD_CHAR_PICKUP_COORDS: CPed::CreateDeadPedPickupCoors round the ped.
   deadPedPickupCoordinates:handle=>{
    const at=handle===PLAYER_PED_HANDLE?this.world.playerPed().position:(this.livePed(handle),this.peds.positionOf(handle));
    return this.deadPedPickupCoordsAt(at,'GET_DEAD_CHAR_PICKUP_COORDS');
   },
   deadPedCoordinates:handle=>{
    const ride=handle===PLAYER_PED_HANDLE?undefined:this.peds.rideOf(handle);
    if(ride&&!ride.offset&&this.vehicles.exists(ride.vehicle))return this.vehicles.positionOf(ride.vehicle);
    if(handle===PLAYER_PED_HANDLE&&this.world.playerPed().vehicle)return this.world.playerPed().position;
    if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);
    return this.pedBoneFrame(handle,1)?.position??(handle===PLAYER_PED_HANDLE?this.world.playerPed().position:this.peds.positionOf(handle));
   },
   // CPed::bIsTargetPriority and bStayInCarOnJack's bike twin (m_nPedFlags): the ped's flags, kept on it.
   setPedIsTargetPriority:(handle,state)=>{if(handle!==PLAYER_PED_HANDLE)this.world.setScriptPedFlag(this.livePed(handle),'targetPriority',state);},
   setFreeHealthCare:(_player,on)=>{this.host('setFreeHealthCare','SET_FREE_HEALTH_CARE')(on);},
   setPedCanBeKnockedOffBike:(handle,stayOnBike)=>{if(handle===PLAYER_PED_HANDLE)this.runtime.game.playerInfo.stayOnBike=stayOnBike;else this.world.setScriptPedFlag(this.livePed(handle),'stayOnBike',stayOnBike);},
   // SET_HELI_BLADES_FULL_SPEED (iOS 0x1001faec4): a helicopter's m_fHeliRotorSpeed to 0.22 at once.
   setHeliBladesFullSpeed:handle=>{const heli=this.liveVehicle(handle) as {helicopter?:boolean;rotorSpeed?:number};if(heli.helicopter)heli.rotorSpeed=.22;},
   // iOS 0x1001e33a8: the vehicle flag, read by FlyingControl's thrust and stick branches.
   setHeliStabiliser:(handle,state)=>{(this.liveVehicle(handle) as {heliMinimumTilt:boolean}).heliMinimumTilt=state;},
   // BOAT_GOTO_COORDS (iOS 0x1001d5f30), BOAT_STOP (0x1001d5f80) and SET_BOAT_CRUISE_SPEED (0x1001d6064) on a boat's
   // autopilot (nativeBoatAI.ts); anything else is left alone.
   boatGotoCoords:(handle,x,y,z)=>{(this.liveVehicle(handle) as {tellBoatToGoToCoors?:(x:number,y:number,z:number)=>void}).tellBoatToGoToCoors?.(x,y,z);},
   boatStop:handle=>{(this.liveVehicle(handle) as {boatStop?:()=>void}).boatStop?.();},
   setBoatCruiseSpeed:(handle,speed)=>{(this.liveVehicle(handle) as {setBoatCruiseSpeed?:(speed:number)=>void}).setBoatCruiseSpeed?.(speed);},
   // HELI_GOTO_COORDS (iOS 0x1001e268c): CAutomobile::TellHeliToGoToCoors with the command's arguments as they are.
   // PLANE_GOTO_COORDS (iOS 0x1001e3a9c), PLANE_FLY_IN_DIRECTION (iOS 0x1001f65f8) and SET_PLANE_THROTTLE (iOS
   // 0x1001f6df0) on the plane's AI (nativePlaneAI.ts).
   planeGotoCoords:(handle,x,y,z,minAltitude,maxAltitude)=>{(this.liveVehicle(handle) as {tellPlaneToGoToCoors?:(x:number,y:number,z:number,min:number,max:number)=>void}).tellPlaneToGoToCoors?.(x,y,z,minAltitude,maxAltitude);},
   planeFlyInDirection:(handle,heading,minAltitude,maxAltitude)=>{(this.liveVehicle(handle) as {tellPlaneToFlyInDirection?:(h:number,min:number,max:number)=>void}).tellPlaneToFlyInDirection?.(heading,minAltitude,maxAltitude);},
   planeFollowEntity:(handle,ped,vehicle,minAltitude)=>{
    const plane=this.liveVehicle(handle) as {tellPlaneToFollowEntity?:(target:()=>[number,number,number]|undefined,min:number)=>void};
    // The vehicle when one is given, else the ped (the handler reads the ped and then lets a given vehicle replace it).
    const where=vehicle>=0?this.scriptEntityPosition(-1,vehicle):this.scriptEntityPosition(ped,-1);
    plane.tellPlaneToFollowEntity?.(()=>{const p=where();return p?[p.x,p.y,p.z]:undefined;},minAltitude);
   },
   // PLANE_ATTACK_PLAYER (iOS 0x1001f63d0): the player is the one player there is.
   planeAttackPlayer:(handle,_player,minAltitude)=>{(this.liveVehicle(handle) as {tellPlaneToAttackPlayer?:(min:number)=>void}).tellPlaneToAttackPlayer?.(minAltitude);},
   // PLANE_ATTACK_PLAYER_USING_DOG_FIGHT: the reversed handler sets mission 63 and the minimum altitude.
   planeAttackPlayerUsingDogFight:(handle,_player,minAltitude)=>{(this.liveVehicle(handle) as {tellPlaneToDogFightPlayer?:(min:number)=>void}).tellPlaneToDogFightPlayer?.(minAltitude);},
   setPlaneThrottle:(handle,throttle)=>{(this.liveVehicle(handle) as {setPlaneThrottle?:(t:number)=>void}).setPlaneThrottle?.(throttle);},
   heliGotoCoords:(handle,x,y,z,minAltitude,maxAltitude)=>{(this.liveVehicle(handle) as {tellHeliToGoToCoors?:(x:number,y:number,z:number,min:number,max:number)=>void}).tellHeliToGoToCoors?.(x,y,z,minAltitude,maxAltitude);},
   // HELI_FOLLOW_ENTITY (iOS 0x1001f5edc): the ped, or with none (-1) the vehicle, as m_TargetEntity, followed until it
   // is gone.
   heliFollowEntity:(handle,ped,vehicle,distance)=>{
    const heli=this.liveVehicle(handle) as {tellHeliToFollowEntity?:(target:()=>[number,number,number]|undefined,min:number)=>void};
    const where=this.scriptEntityPosition(ped,vehicle);
    heli.tellHeliToFollowEntity?.(()=>{const p=where();return p?[p.x,p.y,p.z]:undefined;},distance);
   },
   // HELI_ATTACK_PLAYER (iOS 0x1001f6870): the player is the one player there is.
   heliAttackPlayer:(handle,_player,distance)=>{(this.liveVehicle(handle) as {tellHeliToAttackPlayer?:(min:number)=>void}).tellHeliToAttackPlayer?.(distance);},
   // POLICE_HELI_CHASE_ENTITY (iOS 0x1001f6128): as HELI_FOLLOW_ENTITY, as MISSION_HELI_POLICE_BEHAVIOUR.
   policeHeliChaseEntity:(handle,ped,vehicle,distance)=>{
    const heli=this.liveVehicle(handle) as {tellHeliToFollowEntity?:(target:()=>[number,number,number]|undefined,min:number,police?:boolean)=>void};
    const where=this.scriptEntityPosition(ped,vehicle);
    heli.tellHeliToFollowEntity?.(()=>{const p=where();return p?[p.x,p.y,p.z]:undefined;},distance,true);
   },
   // HELI_KEEP_ENTITY_IN_VIEW (iOS 0x1001f8ae4): the same entity, side on at the first distance.
   heliKeepEntityInView:(handle,ped,vehicle,distance,minAltitude)=>{
    const heli=this.liveVehicle(handle) as {tellHeliToKeepEntityInView?:(target:()=>[number,number,number]|undefined,d:number,min:number)=>void};
    const where=this.scriptEntityPosition(ped,vehicle);
    heli.tellHeliToKeepEntityInView?.(()=>{const p=where();return p?[p.x,p.y,p.z]:undefined;},distance,minAltitude);
   },
   // CTheScripts' script searchlights (ScmSearchlights.ts). The host moves them each frame and finds where their beams
   // meet the ground; the scripts' in-the-light tests read that.
   createSearchlight:(position,pointAt,radius,radiusPoint)=>this.runtime.game.searchlights.add(position,undefined,pointAt,radius,radiusPoint),
   createSearchlightOnVehicle:(handle,offset,pointAt,radius,radiusPoint)=>{this.liveVehicle(handle);return this.runtime.game.searchlights.add(offset,{kind:'vehicle',handle},pointAt,radius,radiusPoint);},
   deleteSearchlight:handle=>{this.runtime.game.searchlights.remove(handle);},
   searchlightExists:handle=>this.runtime.game.searchlights.exists(handle),
   moveSearchlightBetweenCoords:(handle,from,to,speed)=>{this.runtime.game.searchlights.moveBetween(handle,from,to,speed);},
   pointSearchlightAtPed:(handle,ped,speed)=>{this.runtime.game.searchlights.pointAt(handle,{kind:'ped',handle:ped},speed);},
   attachSearchlightToObject:(handle,tower,housing,bulb,offset)=>{this.runtime.game.searchlights.attachToObjects(handle,tower,housing,bulb,offset);},
   setSearchlightClipIfColliding:(handle,on)=>{this.runtime.game.searchlights.setClipIfColliding(handle,on);},
   switchOnGroundSearchlight:(handle,on)=>{this.runtime.game.searchlights.setGroundLight(handle,on);},
   // IS_CHAR_IN_SEARCHLIGHT (iOS 0x1001f1718) and IS_CHAR_IN_ANY_SEARCHLIGHT: the ped's position in the lit ellipse.
   pedIsInSearchlight:(searchlight,handle)=>{const at=this.scriptEntityPosition(handle,-1)();return !!at&&this.runtime.game.searchlights.lighting(searchlight,at);},
   charInAnySearchlight:handle=>{const at=this.scriptEntityPosition(handle,-1)();return at?this.runtime.game.searchlights.anyLighting(at):-1;},
   // ATTACH_CAR_TO_CAR (iOS 0x1001eee08): the rotation in degrees, made radians; an offset x of -999.9 or less keeps the
   // car where it sits relative to the other (the quaternion form with neither given).
   attachVehicleToVehicle:(handle,other,offset,rotation)=>{
    const D=Math.PI/180,keep=offset.x<=-999.9;
    this.world.attachScriptVehicle?.(this.liveVehicle(handle),this.liveVehicle(other),keep?undefined:offset,keep?undefined:{x:rotation.x*D,y:rotation.y*D,z:rotation.z*D});
   },
   // ATTACH_CAR_TO_OBJECT (iOS 0x100201634): CPhysical::AttachEntityToEntity on the object, the offset as given and the
   // angles in degrees made radians (no form keeps the car where it is). STEAL4 puts its cars in the crane's containers.
   attachCarToObject:(handle,object,x,y,z,rx,ry,rz)=>{
    this.runtime.game.objects.at(object);const D=Math.PI/180;
    this.host('attachScriptVehicleToObject','ATTACH_CAR_TO_OBJECT')(this.liveVehicle(handle),object,{x,y,z},{x:rx*D,y:ry*D,z:rz*D});
   },
   // IS_VEHICLE_ATTACHED (iOS 0x1001ee728): the vehicle's m_pAttachedTo (+0x150) is set.
   isVehicleAttached:handle=>this.host('scriptVehicleAttached','IS_VEHICLE_ATTACHED')(this.liveVehicle(handle)),
   // DETACH_CAR (iOS 0x1001ee0a8): x in degrees, y in degrees turned the other way, the push as given.
   detachVehicle:(handle,x,y,z,applyTurnForce)=>{this.world.detachScriptVehicle?.(this.liveVehicle(handle),x*Math.PI/180,-y*Math.PI/180,z,applyTurnForce);},
   // ADD_SPARKS (iOS 0x100200738): CVector::NormaliseAndMag of the direction (no length makes it (1, y, z) and 1), the
   // length as the force.
   // DO_CAMERA_BUMP (iOS 0x1001fdd74): CCam::DoCamBump (0x10022e04c) on the active camera stores the two and the time;
   // the attached camera (0x100213ba4) then shakes by them (DRUGS4's truck).
   doCameraBump:(horizontal,vertical)=>{this.host('doCameraBump','DO_CAMERA_BUMP')(horizontal,vertical);},
   // ADD_BIG_GUN_FLASH (iOS 0x1001e6684): CPointLights::AddLight at the first point for the frame (radius 5, red 1,
   // green 0.8, blue 0) and Fx_c::TriggerGunshot from it toward the second, flash and smoke.
   addBigGunFlash:(fromX,fromY,fromZ,toX,toY,toZ)=>{
    this.lightQueue.push({position:[fromX,fromY,fromZ],radius:5,color:[1,.8,0]});
    const dx=toX-fromX,dy=toY-fromY,dz=toZ-fromZ,l=Math.hypot(dx,dy,dz);
    this.world.triggerGunshot?.({x:fromX,y:fromY,z:fromZ},l>0?{x:dx/l,y:dy/l,z:dz/l}:{x:0,y:0,z:0});
   },
   addSparks:(position,direction,amount)=>{
    const l=Math.hypot(direction.x,direction.y,direction.z),unit=l>0?{x:direction.x/l,y:direction.y/l,z:direction.z/l}:{x:1,y:direction.y,z:direction.z};
    this.world.addSparks?.(position,unit,l>0?l:1,amount);
   },
   setDrunkInputDelay:(pad,delay)=>{this.runtime.game.pads.setDrunkInputDelay(pad,delay);},
   heliLandAtCoords:(handle,x,y,z,minAltitude,maxAltitude)=>{(this.liveVehicle(handle) as {tellHeliToLand?:(x:number,y:number,z:number,min:number,max:number)=>void}).tellHeliToLand?.(x,y,z,minAltitude,maxAltitude);},
   setHeliOrientation:(handle,angle)=>{(this.liveVehicle(handle) as {setHeliOrientation?:(a:number|undefined)=>void}).setHeliOrientation?.(angle);},
   clearHeliOrientation:handle=>{(this.liveVehicle(handle) as {setHeliOrientation?:(a:number|undefined)=>void}).setHeliOrientation?.(undefined);},
   makeHeliComeCrashingDown:handle=>{(this.liveVehicle(handle) as {makeHeliComeCrashingDown?:()=>void}).makeHeliComeCrashingDown?.();},
   setHeliReachedTargetDistance:(handle,distance)=>{(this.liveVehicle(handle) as {setHeliReachedTargetDistance?:(d:number)=>void}).setHeliReachedTargetDistance?.(distance);},
   // The car's own fields the script sets that the browser's cars keep but do not act on: CVehicle's status and
   // CAutomobile::m_fCarTraction.
   // DISABLE_HELI_AUDIO: the vehicle audio entity's EnableHelicoptor (true) or DisableHelicoptor (false), kept on the
   // helicopter for its audio (DES3 turns its helicopter's back on).
   setHeliAudio:(handle,enabled)=>{(this.liveVehicle(handle) as {heliAudioDisabled?:boolean}).heliAudioDisabled=!enabled;},
   setVehicleStatus:(handle,status)=>{(this.liveVehicle(handle) as {scriptStatus?:number}).scriptStatus=status;},
   setVehicleTraction:(handle,traction)=>{(this.liveVehicle(handle) as {carTraction?:number}).carTraction=traction;},
   // POINT_CAMERA_AT_CAR and POINT_CAMERA_AT_CHAR: CCamera::TakeControl on the entity for the script (2).
   // CameraCommands.cpp:54 and :62: TakeControl with the script's control (1).
   pointCameraAtVehicle:(handle,mode,switchType)=>{if(handle!==PLAYER_VEHICLE_HANDLE)this.liveVehicle(handle);this.runtime.game.camera.takeControl({kind:'vehicle',handle},mode,switchType,1);},
   pointCameraAtPed:(handle,_isPlayer,mode,switchType)=>{if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);this.runtime.game.camera.takeControl({kind:'ped',handle},mode,switchType,1);},
   // SET_CAR_STRAIGHT_LINE_DISTANCE: CAutoPilot::m_nStraightLineDistance, which FindSwitchDistanceClose reads.
   setVehicleStraightLineDistance:(handle,distance)=>{this.host('setScriptVehicleStraightLineDistance','SET_CAR_STRAIGHT_LINE_DISTANCE')(this.liveVehicle(handle),distance);},
   // IS_CAR_UPSIDEDOWN's handler is unreversed; CVehicle::IsUpsideDown (0x6D1D90) is the car's up axis at or below -0.9.
   vehicleIsUpsideDown:handle=>(handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle):this.world.scriptVehicleMatrix(this.liveVehicle(handle))).up.z<=-.9,
   // GET_DRIVER_OF_CAR (iOS 0x1001e230c) returns the pool reference from m_pDriver, or -1 for an empty seat.
   vehicleDriver:handle=>this.driverReference(handle),
   // ADD_ARMOUR_TO_CHAR: m_fArmour plus the amount, up to CPlayerInfo::m_nMaxArmour for the player and 100 for anyone
   // else (the handler is unreversed; the armour pickup caps the player the same way).
   addArmourToPed:(handle,amount)=>{
    if(handle===PLAYER_PED_HANDLE){
     if(!this.world.playerArmour||!this.world.setPlayerArmour)throw new UnsupportedScmCommand(-1,0,'ADD_ARMOUR_TO_CHAR','no host');
     this.world.setPlayerArmour(Math.min(Math.max(this.world.playerArmour()+amount,0),this.runtime.game.playerInfo.maxArmour));
    }else this.peds.setArmour(handle,Math.min(Math.max(this.peds.armourOf(handle)+amount,0),100));
   },
   // RANDOM_PASSENGER_SAY: a passenger's speech line (CAEPedSpeechAudioEntity); the speech banks are not published.
   randomPassengerSay:()=>{},
   // CPlayerInfo's counters (game.wheelStats, which the host runs as CPlayerInfo::Process does): GET_WHEELIE_STATS
   // reads the bests and clears them, as the stunt-bonus script (HJ) asks after each run; IS_PLAYER_PERFORMING_WHEELIE
   // and _STOPPIE (iOS 0x1001fc108, 0x1001fb054) are a bike-appearance vehicle with that counter running.
   getWheelieStats:()=>this.runtime.game.wheelStats.takeBests(),
   isPlayerPerformingWheelie:()=>this.world.playerPed().vehicle?.appearance===VEHICLE_APPEARANCE_BIKE&&this.runtime.game.wheelStats.bikeRearWheelCounter!==0,
   isPlayerPerformingStoppie:()=>this.world.playerPed().vehicle?.appearance===VEHICLE_APPEARANCE_BIKE&&this.runtime.game.wheelStats.bikeFrontWheelCounter!==0,
   vehicleModelIs:(handle,model)=>(handle===PLAYER_VEHICLE_HANDLE?this.playerVehicle(handle).model:this.vehicles.modelOf(handle))===model,
   vehicleHealth:handle=>this.world.scriptVehicleHealth(this.liveVehicle(handle)),
   setVehicleHealth:(handle,health)=>{this.world.setScriptVehicleHealth(this.liveVehicle(handle),health);},
   vehicleSpeed:handle=>this.world.scriptVehicleSpeed(this.liveVehicle(handle)),
   // IS_CAR_IN_WATER (unreversed): the car's in-water flag, as Vice City's handler reads bIsInWater.
   vehicleIsInWater:handle=>{if(!this.world.scriptVehicleInWater)throw new UnsupportedScmCommand(-1,0,'IS_CAR_IN_WATER','no host');return this.world.scriptVehicleInWater(this.liveVehicle(handle));},
   vehicleIsStopped:handle=>this.world.scriptVehicleStopped(this.liveVehicle(handle)),
   vehicleIsOnFire:handle=>this.world.scriptVehicleOnFire(this.liveVehicle(handle)),
   vehicleIsOnScreen:handle=>this.world.scriptVehicleOnScreen(this.liveVehicle(handle)),
   explodeVehicle:handle=>{this.world.explodeScriptVehicle(this.liveVehicle(handle));},
   fixCar:handle=>{this.world.fixScriptVehicle(this.liveVehicle(handle));},
   carBeenResprayed:handle=>{const car=this.liveVehicle(handle);const had=this.resprayedCars.has(car as object);this.resprayedCars.delete(car as object);return had;},
   setVehicleVisible:(handle,state)=>{this.world.setScriptVehicleVisible(this.liveVehicle(handle),state);},
   setVehicleAreaVisible:(handle,area)=>{this.host('setScriptVehicleArea','SET_VEHICLE_AREA_VISIBLE')(this.liveVehicle(handle),area);},
   setVehicleProofs:(handle,proofs)=>{this.world.setScriptVehicleProofs(this.liveVehicle(handle),proofs);},
   setVehicleCanBeDamaged:(handle,canBeDamaged)=>{this.world.setScriptVehicleCanBeDamaged(this.liveVehicle(handle),canBeDamaged);},
   // CVehicle::m_nDoorLock and CanPedOpenLocks for the player: CARLOCK_LOCKED (2), LOCKOUT_PLAYER_ONLY (3),
   // LOCKED_PLAYER_INSIDE (4), COP_CAR (5) and SKIP_SHUT_DOORS (7) keep him out; NOT_USED (0), UNLOCKED (1) and
   // FORCE_SHUT_DOORS (6) let him open the door. Whether he may get in is all the browser keeps of the field.
   setVehicleDoorLock:(handle,lock)=>{const car=this.liveVehicle(handle);this.doorLocks.set(car as object,lock);this.world.setScriptVehicleDoorLock(car,playerLockedOut(lock));},
   // SWITCH_CAR_SIREN and SET_CAR_CAN_BE_VISIBLY_DAMAGED set the flags on the car; SET_TIME_SCALE sets
   // CTimer::ms_fTimeScale, the one the speed cheats and the stunt slow motion also write.
   switchVehicleSiren:(handle,on)=>{this.host('setScriptVehicleSiren','SWITCH_CAR_SIREN')(this.liveVehicle(handle),on);},
   setVehicleCanBeVisiblyDamaged:(handle,state)=>{this.host('setScriptVehicleCanBeVisiblyDamaged','SET_CAR_CAN_BE_VISIBLY_DAMAGED')(this.liveVehicle(handle),state);},
   setTimeScale:scale=>{this.host('setTimeScale','SET_TIME_SCALE')(scale);},
   // OPEN_CAR_DOOR swings the door fully open and OPEN_CAR_DOOR_A_BIT to a ratio, through CAutomobile::OpenDoor with
   // no ped and the sound on. The index is eDoors: bonnet, boot, then the front and rear doors left and right.
   // DOES_CAR_HAVE_HYDRAULICS reads handlingFlags.bHydraulicInst; SET_CAR_HYDRAULICS fits or removes the upgrade.
   // CONTROL_CAR_HYDRAULICS: hydraulicData.m_aWheelSuspension, which HydraulicControl reads for a mission car an AI
   // drives and clears after each step. A car without the hydraulics has no special collision model to move.
   controlVehicleHydraulics:(handle,frontLeft,rearLeft,frontRight,rearRight)=>{this.world.setScriptVehicleHydraulicLevels?.(this.liveVehicle(handle),{frontLeft,rearLeft,frontRight,rearRight});},
   resetVehicleHydraulics:handle=>{this.world.setScriptVehicleHydraulicLevels?.(this.liveVehicle(handle),null);},
   vehicleHasHydraulics:handle=>this.host('scriptVehicleHasHydraulics','DOES_CAR_HAVE_HYDRAULICS')(this.liveVehicle(handle)),
   setVehicleHydraulics:(handle,state)=>{this.host('setScriptVehicleHydraulics','SET_CAR_HYDRAULICS')(this.liveVehicle(handle),state);},
   // IS_CAR_LOW_RIDER: handlingFlags.bLowRider (0x2000000).
   isCarLowRider:handle=>(this.host('scriptVehicleHandlingFlags','IS_CAR_LOW_RIDER')(this.liveVehicle(handle))&HANDLING_LOW_RIDER)!==0,
   // IS_CAR_STREET_RACER: handlingFlags.bStreetRacer (0x4000000).
   isCarStreetRacer:handle=>(this.host('scriptVehicleHandlingFlags','IS_CAR_STREET_RACER')(this.liveVehicle(handle))&HANDLING_STREET_RACER)!==0,
   // CStreaming::RequestVehicleUpgrade / HasVehicleUpgradeLoaded and SetModelIsDeletable include the linked part.
   requestVehicleMod:model=>{this.host('setScriptVehicleUpgradeRequired','REQUEST_VEHICLE_MOD')(model,true);},
   hasVehicleModLoaded:model=>this.host('scriptVehicleUpgradeLoaded','HAS_VEHICLE_MOD_LOADED')(model),
   markVehicleModAsNoLongerNeeded:model=>{this.host('setScriptVehicleUpgradeRequired','MARK_VEHICLE_MOD_AS_NO_LONGER_NEEDED')(model,false);},
   addVehicleMod:(handle,model)=>{
    const id=this.vehicleUpgradeId(model);
    return id===undefined?-1:this.host('fitVehicleUpgrade','ADD_VEHICLE_MOD')(this.liveVehicle(handle),id);
   },
   removeVehicleMod:(handle,model)=>{
    const id=this.vehicleUpgradeId(model);
    if(id!==undefined)this.host('removeVehicleUpgrade','REMOVE_VEHICLE_MOD')(this.liveVehicle(handle),id);
   },
   storeCarModState:()=>{this.host('storePlayerVehicleMods','STORE_CAR_MOD_STATE')();},
   restoreCarModState:()=>{this.host('restorePlayerVehicleMods','RESTORE_CAR_MOD_STATE')();},
   // m_nDoorLock as LOCK_CAR_DOORS last set it; otherwise CARLOCK_UNLOCKED (1), or CARLOCK_LOCKED (2) for a car a
   // generator locked.
   vehicleDoorLockStatus:handle=>{const car=this.liveVehicle(handle) as {locked?:boolean};return this.doorLocks.get(car as object)??(car.locked?2:1);},
   // GET_CURRENT_CAR_MOD (the iOS handler, 0x1002033a8): the upgrade in a slot; the chassis dummies' slot (11) never
   // answers one.
   getCurrentCarMod:(handle,slot)=>slot===11||slot<0||slot>16?-1:this.host('scriptVehicleUpgradeInSlot','GET_CURRENT_CAR_MOD')(this.liveVehicle(handle),slot),
   clearWantedLevelInGarage:()=>{this.host('playerGoOnParole','CLEAR_WANTED_LEVEL_IN_GARAGE')();},
   availableVehicleMod:(handle,index)=>{const tables=this.host('vehicleUpgradeTables','GET_AVAILABLE_VEHICLE_MOD')();const model=this.vehicleModelNumber(handle);return tables&&model!==undefined?tables.upgradesOf(model)[index]??-1:-1;},
   vehicleModType:model=>{
    const tables=this.host('vehicleUpgradeTables','GET_VEHICLE_MOD_TYPE')(),id=typeof model==='number'?model:tables?.upgradeId(model);
    return tables&&id!==undefined?tables.modSlotOf(id):0;
   },
   numAvailablePaintjobs:handle=>{const tables=this.host('vehicleUpgradeTables','GET_NUM_AVAILABLE_PAINTJOBS')();const model=this.vehicleModelNumber(handle);return tables&&model!==undefined?tables.remapCount(model):0;},
   numCarColours:handle=>{const tables=this.host('vehicleUpgradeTables','GET_NUM_CAR_COLOURS')();const model=this.vehicleModelNumber(handle);return tables&&model!==undefined?tables.colourCount(model):0;},
   currentVehiclePaintjob:handle=>this.host('scriptVehiclePaintjob','GET_CURRENT_VEHICLE_PAINTJOB')(this.liveVehicle(handle)),
   // GIVE_VEHICLE_PAINTJOB (iOS 0x1001f0fec): CVehicle::SetRemap on the car.
   giveVehiclePaintjob:(handle,index)=>{this.host('giveScriptVehiclePaintjob','GIVE_VEHICLE_PAINTJOB')(this.liveVehicle(handle),index);},
   // IS_BIG_VEHICLE: vehicleFlags.bIsBig, which the vehicle takes from its handling's model flags (IS_BIG, 0x8).
   isBigVehicle:handle=>(this.host('scriptVehicleModelFlags','IS_BIG_VEHICLE')(this.liveVehicle(handle))&MODEL_FLAG_IS_BIG)!==0,
   // IS_EMERGENCY_SERVICES_VEHICLE: CVehicle::IsLawEnforcementVehicle, or the Fire Truck (407), its ladder truck (544)
   // or the Ambulance (416).
   isEmergencyServicesVehicle:handle=>{
    const model=this.vehicleModelNumber(handle);
    return model!==undefined&&(LAW_ENFORCEMENT_MODELS.has(model)||model===407||model===544||model===416);
   },
   // SET_VEHICLE_DIRT_LEVEL: m_fDirtLevel, which the dirt texture blend reads (0 to 15).
   setVehicleDirtLevel:(handle,level)=>{this.host('setScriptVehicleDirtLevel','SET_VEHICLE_DIRT_LEVEL')(this.liveVehicle(handle),Math.max(0,Math.min(15,level)));},
   // IS_CHAR_IN_TAXI: the model of the car the ped is in (the player's own included), nothing on foot.
   pedVehicleModelId:handle=>this.pedVehicleModel(handle),
   // CVehicle::IsLawEnforcementVehicle on the vehicle the ped rides, by its model.
   pedVehicleIsLawEnforcement:handle=>{const model=this.pedVehicleModel(handle);return model!==undefined&&LAW_ENFORCEMENT_MODELS.has(model);},
   playerIsUsingJetpack:()=>this.host('playerUsingJetpack','IS_PLAYER_USING_JETPACK')(),
   // CGameLogic::bPenaltyForDeathApplies and bPenaltyForArrestApplies.
   switchDeathPenalties:state=>{this.host('setDeathPenalties','SWITCH_DEATH_PENALTIES')(state);},
   switchArrestPenalties:state=>{this.host('setArrestPenalties','SWITCH_ARREST_PENALTIES')(state);},
   openVehicleDoor:(handle,door)=>{if(door>=0&&door<6)this.host('openScriptVehicleDoor','OPEN_CAR_DOOR')(this.liveVehicle(handle),door,1);},
   openVehicleDoorABit:(handle,door,ratio)=>{if(door>=0&&door<6)this.host('openScriptVehicleDoor','OPEN_CAR_DOOR_A_BIT')(this.liveVehicle(handle),door,ratio);},
   // SET_CHAR_COLLISION (0x619, CharacterCommands SetCharCollision): CEntity::SetUsesCollision.
   setPedCollision:(handle,uses)=>{
    if(handle===PLAYER_PED_HANDLE)this.host('setPlayerCollision','SET_CHAR_COLLISION')(uses);
    else this.host('setScriptPedCollision','SET_CHAR_COLLISION')(this.livePed(handle),uses);
   },
   vehicleExistsByHandle:handle=>handle===PLAYER_VEHICLE_HANDLE?!!this.world.playerPed().vehicle:this.vehicles.exists(handle),
   playerCity:()=>this.world.playerCity(),
   // CAEScriptAudioEntity's slots: the line streams in while the script waits on HAS_MISSION_AUDIO_LOADED, and runs
   // for its own length; without one, a line is sized from its subtitle.
   loadMissionAudio:(slot,sample)=>{
    const speech=this.world.scriptSpeech,audio=this.runtime.game.missionAudio,bank=scriptBankOfSample(sample);
    // A whole bank (the gym's, the casino games', the cranes'...) for the mission-bank sounds its reports play; the slot
    // stays loading until the bank is in, as the script's HAS_MISSION_AUDIO_LOADED loop waits on it.
    if(bank!==undefined){
     if(bank===SCRIPT_BANK_NULL)this.world.clearMissionBank?.(slot-1);
     else if(this.world.loadMissionBank)audio.stream(slot,sample,signal=>this.world.loadMissionBank!(slot-1,bank,signal));
     return;
    }
    if(speech)audio.stream(slot,sample,signal=>{
     this.world.clearMissionBank?.(slot-1);
     return speech.load(sample,slot,signal);
    });
    else this.world.clearMissionBank?.(slot-1);
   },
   playMissionAudio:slot=>{
    const audio=this.runtime.game.missionAudio,sample=audio.slots[slot-1]?.audioEvent;
    if(sample===undefined||sample<0)return;
    const voice=this.world.scriptSpeech?.play(slot,sample);
    if(voice)audio.follow(slot,voice);
   },
   clearMissionAudio:slot=>{this.world.scriptSpeech?.stop(slot);this.world.clearMissionBank?.(slot-1);},
   missionAudioLengthMs:(sample,subtitle,slot)=>this.world.scriptSpeech?.lengthMs(sample,slot)??(subtitle?speechLengthMs(gxtText(subtitle,'')):undefined),
   // PRINT checks the raw ~z~ prefix, before the HUD strips formatting.
   resolveText:key=>gxtText(key,''),
   loadMissionText:name=>{this.missionText=name;this.world.loadMissionText(name);},
   buildPlayerModel:()=>{this.playerModelsBuilt++;this.world.buildPlayerModel();},
   stopAllLawEnforcers:()=>{this.world.stopAllLawEnforcers();},
   makePlayerSafe:(_player,safe,radius)=>{this.world.makePlayerSafe(safe,radius);},
   setAllVehiclesCanBeDamaged:state=>{this.world.setAllVehiclesCanBeDamaged?.(state);},
   switchPoliceHelis:state=>{this.world.switchPoliceHelis?.(state);},
   setScriptLimitToGangSize:size=>{this.world.setScriptLimitToGangSize?.(size,this.group(PLAYER_GROUP_HANDLE).countFollowers());},
   setGangWarsActive:state=>{this.world.setGangWarsActive?.(state);},
   syncWater:()=>{this.world.syncWater?.();},
   // Only the player's group follows the browser's own rules; the script's other groups keep the range in their record.
   setGroupSeparationRange:(group,range)=>{this.group(group).separationRange=range;if(group===PLAYER_GROUP_HANDLE)this.world.setPlayerGroupSeparationRange?.(range);},
   // CREATE_SCRIPT_ROADBLOCK's handler is unreversed; the port reads its type as RegisterScriptRoadBlock's gang flag.
   createScriptRoadblock:(ax,ay,az,bx,by,bz,type)=>{this.world.registerScriptRoadblock?.({x:ax,y:ay,z:az},{x:bx,y:by,z:bz},type!==0);},
   clearAllScriptRoadblocks:()=>{this.world.clearScriptRoadblocks?.();},
   setPlayerMaxHealth:(_player,maxHealth)=>{this.world.setPlayerMaxHealth(maxHealth);},
   setPlayerMaxArmour:(_player,maxArmour)=>{this.world.setPlayerMaxArmour(maxArmour);},
   setVisibilityOfClosestObjectOfType:(x,y,z,radius,m,visible)=>{this.closestObjectOfTypeFlag(x,y,z,radius,m,'visibilityAndCollision',visible);this.objectVisibilities++;},
   setUsesCollisionOfClosestObjectOfType:(x,y,z,radius,m,state)=>{this.closestObjectOfTypeFlag(x,y,z,radius,m,'collision',state);},
   setClosestEntryExitFlag:(x,y,radius,flag,on)=>{this.entryExitFlags++;this.world.setClosestEntryExitFlag(x,y,radius,flag,on);},
   switchEntryExit:(name,on)=>{this.entryExitFlags++;this.world.switchEntryExit(name,on);},
   setNamedEntryExitFlag:(name,flag,on)=>{this.entryExitFlags++;this.host('setNamedEntryExitFlag','SET_NAMED_ENTRY_EXIT_FLAG')(name,flag,on);},
   enableBurglaryHouses:on=>{this.world.enableBurglaryHouses(on);},
   disableAllEntryExits:disabled=>{this.world.disableAllEntryExits(disabled);},
   isProceduralInteriorActive:groupType=>this.world.isProceduralInteriorActive?.(groupType)??false,
   // CPlayerInfo::IsRestartingAfterDeath / IsRestartingAfterArrest (DoDeathArrestCheck), IS_PLAYER_PLAYING and
   // IS_PLAYER_DEAD, all on m_nPlayerState: a mission is failed and cleaned up by the wasted or busted it sees.
   isPlayerRestarting:()=>{const state=this.world.playerState?.();return state==='dead'||state==='arrested';},
   isPlayerPlaying:()=>(this.world.playerState?.()??'playing')==='playing',
   isPlayerDead:()=>this.world.playerState?.()==='dead',
   // HAS_CHAR_BEEN_ARRESTED (iOS 0x1001f6290): m_nPedState is PEDSTATE_ARRESTED (63). The player's is while he is
   // busted, until the restart; TASK_CHAR_ARREST_CHAR can also put an NPC in that state. SYN7's failure picks the
   // police station over the hospital for the restart by it.
   hasCharBeenArrested:handle=>handle===PLAYER_PED_HANDLE?this.world.playerState?.()==='arrested':this.world.scriptPedArrested?.(this.livePed(handle))??false,
   isDrawingMap:()=>false,
  };
  // Script handles start clear of the player's own, which is 1 for him and for the car he drives.
  this.peds=new ScmPedPool<unknown>({
   spawn:(pedType,model,position,leaving)=>{
    const wait=this.nextPedWaitsForCollision;
    return this.world.spawnScriptPed(pedType,this.pedModel(model),position,leaving).then(ped=>{if(ped&&wait)this.world.scriptPedWaitForCollision?.(ped);return ped;});
   },
   // A ped made in a car the browser is still building waits for the car.
   spawnInCar:async(pedType,model,vehicle,seat)=>this.world.spawnScriptPedInCar(pedType,this.pedModel(model),await this.vehicleOrPlayer(vehicle),seat),
   spawnRandomInCar:async(vehicle,seat)=>this.world.spawnScriptRandomPedInCar(await this.vehicleOrPlayer(vehicle),seat),
   scriptDriverChanged:(handle,present)=>{
    const apply=(vehicle:unknown)=>(vehicle as {setScriptDriverPresent?:(state:boolean)=>void}|undefined)?.setScriptDriverPresent?.(present);
    if(handle===PLAYER_VEHICLE_HANDLE)apply(this.world.playerVehicleEntity?.());
    else this.vehicles.apply(handle,apply);
   },
   reseat:(ped,seat)=>this.world.reseatScriptOccupant?.(ped,seat),
   spawnOnCar:async(pedType,model,vehicle,offset,turret)=>this.world.spawnScriptPedOnCar(pedType,this.pedModel(model),await this.vehicleOrPlayer(vehicle),offset,turret),
   place:(ped,position)=>{this.world.placeScriptPed(ped,position);},
   setHeading:(ped,degrees)=>{this.world.setScriptPedHeading(ped,degrees);},
   positionOf:ped=>this.world.scriptPedPosition(ped),
   headingOf:ped=>this.world.scriptPedHeading(ped),
   healthOf:ped=>this.world.scriptPedHealth(ped),
   setHealth:(ped,health)=>{this.world.setScriptPedHealth(ped,health);},
   currentArea:()=>this.runtime.game.currentArea,
   areaOf:ped=>this.world.scriptPedArea(ped),
   setArea:(ped,area)=>this.world.setScriptPedArea(ped,area),
   armourOf:ped=>this.world.scriptPedArmour?.(ped),
   setArmour:(ped,armour)=>{this.world.setScriptPedArmour?.(ped,armour);},
   kill:(ped,drowning)=>{this.world.killScriptPed(ped,drowning);},
   setAccuracy:(ped,accuracy)=>{this.world.setScriptPedAccuracy(ped,accuracy);},
   setShootingRate:(ped,rate)=>{this.world.setScriptPedShootingRate?.(ped,rate);},
   setInvulnerable:(ped,enabled)=>{this.world.setScriptPedInvulnerable(ped,enabled);},
   setAnimGroup:(ped,group)=>this.world.setScriptPedAnimGroup?.(ped,group)??false,
   setProofs:(ped,proofs)=>{this.world.setScriptPedProofs(ped,proofs);},
   giveWeapon:(ped,weaponType,ammo)=>{this.world.giveScriptPedWeapon(ped,weaponType,ammo);},
   weaponOf:ped=>this.world.scriptPedWeapon?.(ped),
   carried:ped=>this.world.scriptPedCarried?.(ped),
   carry:(ped,carried)=>{this.world.carryScriptPed?.(ped,carried);},
   aliveOf:ped=>this.world.scriptPedAlive(ped),
   remove:ped=>{this.world.removeScriptPed(ped);},
   release:(ped,keepTask)=>{this.world.releaseScriptPed(ped,keepTask);},
  },SCRIPT_PED_FIRST_HANDLE);
  this.vehicles=new ScmVehiclePool<unknown>({
   spawn:(model,position,heading)=>this.spawnMissionVehicle(model,position,heading),
   place:(car,position,heading,headingOnly)=>{this.world.placeScriptVehicle(car,position,heading,headingOnly);},
   positionOf:car=>this.world.scriptVehiclePosition(car),
   headingOf:car=>this.world.scriptVehicleHeading(car),
   aliveOf:car=>this.world.scriptVehicleAlive(car),
   remove:car=>{this.world.removeScriptVehicle(car);},
   release:car=>{this.world.releaseScriptVehicle?.(car);},
  },SCRIPT_VEHICLE_FIRST_HANDLE);
  this.adapterRef=adapter;
  const {runtime,header}=ScmRuntime.load(script,adapter,this.random);
  this.runtime=runtime;
  if(this.world.loadScriptAnimationBlock)runtime.game.animBlocks.stream=name=>this.world.loadScriptAnimationBlock!(name);
  runtime.game.specialCharacters.stream=(id,name)=>this.world.scriptModel?.(id,name);
  // CAECutsceneTrackManager's channel: the beat tracks and the mission-passed tune are heard through the host.
  runtime.game.cutsceneTrack.stream=this.world.beatTracks;runtime.game.cutsceneTrack.audio=this.world.trackAudio;
  // CVehicleRecording's host side: files streamed from carrec.img, and the cars playbacks move.
  // CGarage's slides report to the garage's own door audio at its first door (FindDoorsWithGarage); a garage with no
  // door object found has none to sound.
  runtime.game.garages.onDoorSound=(garage,event)=>{
   if(!this.world.garageDoorSound)return;
   for(const door of this.garageDoors.values())if(door.garage===garage&&runtime.game.objects.exists(door.handle)){this.world.garageDoorSound(garage.name,event,{...runtime.game.objects.at(door.handle).position});return;}
  };
  // CPathFind's switches reach the host's loaded path nodes as they are made.
  runtime.game.nodeSwitches.onSwitch=(area,isOff,isCars,backToOriginal)=>{this.world.switchPathNodes?.(area,isOff,isCars,backToOriginal);};
  const recordings=runtime.game.vehicleRecordings;
  recordings.assets=this.world.carRecordingAssets;
  if(this.world.carRecordingVehicle)runtime.game.carRecordingVehicles={
   frames:fileNumber=>recordings.assets?.framesOf(fileNumber),
   followRecordedPath:(handle,drive)=>{
    const car=this.recordedCars.get(handle);
    if(car!==undefined)this.world.followRecordedCarPath?.(car,drive);
   },
   // A car the script lets go of (MARK_CAR_AS_NO_LONGER_NEEDED, or a death or arrest's cleanup) is still in the world
   // with its playback running, as the pool handle still names it in the original: the playback keeps its car to the
   // end and gives it its collision force back. Losing it there left a car on a velocity-driven body gliding on for
   // ever at the recording's last speed, through the ground, with whoever rode in it.
   vehicle:handle=>{
    let car=this.vehicleByHandle(handle);
    if(car!==undefined)this.recordedCars.set(handle,car);
    else{car=this.recordedCars.get(handle);if(car!==undefined&&(car as {disposed?:boolean}).disposed){this.recordedCars.delete(handle);car=undefined;}}
    return car===undefined?undefined:this.world.carRecordingVehicle?.(car);
   },
  };
  // CShopping's reach outside the script: the model table, the level's price and the player's weapons and armour.
  runtime.game.shopping.host={
   modelIndex:name=>this.world.modelIndex?.(name)??-1,
   level:()=>this.world.playerCity(),
   giveWeapon:(type,ammo)=>{this.world.givePlayerWeapon?.(type,ammo);},
   setCurrentWeapon:type=>{this.world.setPlayerCurrentWeapon?.(type);},
   setArmour:armour=>{this.world.setPlayerArmour?.(armour);},
   isValidModForVehicle:model=>this.world.isValidModForPlayerVehicle?.(model)??false,
   addVehicleUpgrade:model=>{this.world.fitPlayerVehicleUpgrade?.(model);},
  };
  // A command whose world member is not ported yet is skipped, and the mission runs on without it (AUTHORED: the
  // original has them all). Before, the thread gave up there and the mission hung or ended half way, so every
  // mission past the first few could not be finished. Each skip is counted for the census and sweep.
  this.runtime.onMissingAdapter=(error,thread)=>{
   const key=`${thread.name}:${error.command}`,entry=this.skipped.get(key);
   if(entry)entry.count++;else this.skipped.set(key,{thread:thread.name,command:error.command,offset:error.offset,count:1});
   return true;
  };
  // A thread that meets an unported command gives up; the others, MAIN among them, keep running.
  this.runtime.onUnsupported=(error,thread)=>{
   // An adapter that cannot answer (offset -1) names what it lacked; the command is the one the thread was running.
   const at=thread.currentInstruction;
   this.recordFailure(thread,error.offset<0?
    {thread:thread.name,command:at.name,offset:at.offset,detail:error.detail?`${error.command}: ${error.detail}`:error.command}:
    {thread:thread.name,command:error.command,offset:error.offset});
   this.streamedScriptStopped(thread);
  };
  this.runtime.onThreadError=(error,thread)=>{
   const at=thread.currentInstruction;
   this.recordFailure(thread,{thread:thread.name,command:at.name,offset:at.offset,detail:String(error)});
  };
  this.runtime.game.zones.load(zones.infoLabels,zones.population);
  this.entry=header.entry;this.streamedTable=header.streamed;this.largestStreamedSize=header.largestStreamedSize;
 }
 /** The switches scripts set for routing, skid marks and cover. */
 private readonly carFlags=new Map<number,{alwaysSkidMarks?:boolean;providesCover?:boolean}>();
 /** CPlayerInfo's m_bCanShowVitalStats, which SET_PLAYER_DISPLAY_VITAL_STATS_BUTTON sets. */
 displayVitalStatsButton=true;
 private readonly pedFlags=new Map<number,{chrisCriminal?:boolean;forceDieInCar?:boolean;wantedByPolice?:boolean;druggedUp?:boolean;ignoreHeightDifferenceFollowingNodes?:boolean}>();
 private carFlag(handle:number){let f=this.carFlags.get(handle);if(!f){f={};this.carFlags.set(handle,f);}return f;}
 private pedFlag(handle:number){let f=this.pedFlags.get(handle);if(!f){f={};this.pedFlags.set(handle,f);}return f;}
 /** SET_CHAR_IS_CHRIS_CRIMINAL follows the script ped when it changes seats or gets out. */
 isChrisCriminal(handle:number){return this.pedFlags.get(handle)?.chrisCriminal===true;}
 /** SET_CHAR_FORCE_DIE_IN_CAR can change while the ped's script handle stays the same. */
 forcesDeathInCar(handle:number){return this.pedFlags.get(handle)?.forceDieInCar===true;}
 /** CTheScripts::LastRandomPedId: the street ped GET_RANDOM_CHAR_IN_ZONE handed out last, which it passes over. */
 private lastRandomPed:unknown;
 /** The allocator takes the first free slot. A cleared slot keeps its effect data for tasks that already refer to it. */
 private readonly scriptAttractors=Array<ScriptAttractor|undefined>(64).fill(undefined);
 private activeScriptAttractorCount=0;
 private readonly scriptAttractorReferences=new Int16Array(this.scriptAttractors.length).fill(1);
 private readonly cleanupAttractors=new Set<number>();
 private addScriptAttractor(x:number,y:number,z:number,heading:number,queueAngle:number,sequence:number){
  const sequenceIndex=this.runtime.game.sequences.index(sequence);if(sequenceIndex<0)return -1;
  const index=this.scriptAttractors.findIndex(effect=>!effect?.active);if(index<0)return -1;
  const {handle,referenceIndex}=scriptThingHandle(index,this.scriptAttractorReferences[index]);
  this.scriptAttractorReferences[index]=referenceIndex;
  // ADD_ATTRACTOR resolves the sequence handle once and stores the underlying sequence index (iOS 0x1001e868c).
  const angle=queueAngle*Math.PI/180;
  this.scriptAttractors[index]={slot:index,handle,active:true,x,y,z,heading,queueX:-Math.sin(angle),queueY:Math.cos(angle),sequenceIndex,pedTypes:[]};
  this.activeScriptAttractorCount++;
  // ADD_ATTRACTOR queues cleanup type 7 at 0x1001e8714 when m_bUseMissionCleanup is set.
  return this.forCleanup(this.cleanupAttractors,handle);
 }
 private scriptAttractor(handle:number){
  const effect=this.scriptAttractors[handle&0xffff];return effect?.active&&effect.handle===handle?effect:undefined;
 }
 private clearScriptAttractor(handle:number){
  const effect=this.scriptAttractor(handle);if(!effect)return;
  // CLEAR_ATTRACTOR clears only the script slot's activation flag (iOS 0x1001e8ad0).
  effect.active=false;
  this.activeScriptAttractorCount--;
  this.cleanupAttractors.delete(handle);
 }
 /** The map's objects a brain has been allocated to, by placement: the CObject handle the brain's script is given,
  * whether the brain's percentage chance came up for it, and the thread running on it. */
 private readonly brainObjects=new Map<string,{handle:number;wanted:boolean;brain:number;thread?:ScmThread;
  /** Where the map has it, and whether the script has since moved it: then the map's copy is taken out and the
   * object is drawn as the script's own (an automatic gate sliding open). */
  home:{x:number;y:number;z:number;heading:number};taken?:boolean}>();
 /** An object a brain's script moved, turned or animated stops being the map's: once a frame while a script holds it. */
 private takeMovedBrainObjects(){
  const objects=this.runtime.game.objects;
  for(const [key,record] of this.brainObjects){
   if(record.taken||!record.thread||!objects.exists(record.handle))continue;
   const o=objects.at(record.handle),h=record.home;
   if(o.position.x===h.x&&o.position.y===h.y&&o.position.z===h.z&&o.heading===h.heading&&!o.anim&&!o.heldBy&&!o.attachedTo)continue;
   if(this.world.takeWorldObject?.(key,true)){record.taken=true;o.worldPlacement=undefined;}
  }
 }
 private nextBrainScan=0;
 /** The SAM sites made real near the player, by placement key, and the clock their 4-second fire marks run on. */
 private readonly samSites=new Map<string,number>();private nextSamScan=0;private samClockMs?:number;
 /** CObject::ProcessSamSiteBehaviour (reversed) for the SAM sites within 750 of the player (FindDummyDistForModel's
  * figure for MI_SAMSITE and MI_SAMSITE2): each is taken from the map as an object (drawn by the object host so it
  * can turn), turned and fired as nativeSamSite.ts says, and given back to the map once the player is past 750. */
 private processSamSites(nowMs:number,timeStepMs:number){
  const near=this.world.worldObjectsNear,objects=this.runtime.game.objects;if(!near)return;
  const previous=this.samClockMs??nowMs;if(timeStepMs>0)this.samClockMs=nowMs;
  if(nowMs>=this.nextSamScan){
   this.nextSamScan=nowMs+500;
   const player=this.world.populationCenter?.()??this.world.playerPed().position,found=near(SAM_MODELS,player.x,player.y,SAM_SITE_DUMMY_DISTANCE),seen=new Set<string>();
   for(const f of found){
    const [x,y,z]=f.position;
    if(nativeDistanceSquared(player,{x,y,z})>=SAM_SITE_DUMMY_DISTANCE**2)continue;
    seen.add(f.key);if(this.samSites.has(f.key))continue;
    const site=objects.adoptWorld(f.model,{x,y,z},f.heading,f.key);
    if(this.world.takeWorldObject?.(f.key,true))site.worldPlacement=undefined;
    this.samSites.set(f.key,site.handle);
   }
   for(const [key,handle] of this.samSites)if(!seen.has(key)){
    if(objects.exists(handle)){
     if(objects.at(handle).heldBy?.ped===PLAYER_PED_HANDLE)continue;
     objects.remove(handle);
    }
    this.world.takeWorldObject?.(key,false);this.samSites.delete(key);
   }
  }
  if(!this.samSites.size||!(timeStepMs>0))return;
  const game=this.runtime.game,target=this.world.samSiteTarget?.(),enabled={area51:game.area51SamSite,carrier:game.aircraftCarrierSamSite};
  for(const handle of this.samSites.values()){
   if(!objects.exists(handle))continue;
   const site=objects.at(handle);
   const step=samSiteStep({position:site.position,heading:site.heading,broken:site.broken},target,enabled,timeStepMs/20,nowMs,previous);
   if(step.heading!==site.heading){site.heading=step.heading;site.matrix=undefined;}
   if(step.fire)this.world.fireSamRocket?.(step.fire.origin,step.fire.direction);
  }
 }
 /** The map objects brains are allocated to near the player, for the dev API and the browser tests. */
 brainObjectsSnapshot(){
  const objects=this.runtime.game.objects;
  return [...this.brainObjects].map(([key,r])=>({key,handle:r.handle,wanted:r.wanted,running:!!r.thread&&!r.thread.terminated,script:r.thread?.name,
   model:String(objects.exists(r.handle)?objects.at(r.handle).model:''),position:objects.exists(r.handle)?{...objects.at(r.handle).position}:undefined,heading:objects.exists(r.handle)?objects.getHeading(r.handle):undefined}));
 }
 /** CScriptsForBrains' object brains, as the iOS executable runs them (unreversed in gta-reversed):
  * - A map placement of a brain's model becomes a CObject the script can hold once it is within 80 units of the player
  *   (CPopulation::ManageDummy and FindDummyDistForModel; its IsInCurrentArea test is left to the map's own area), and
  *   goes back once both it and its placement are past that (ManageObject).
  * - As it is made, CheckIfNewEntityNeedsScript (0x1001f4f10) draws the brain's chance for it, once. Then
  *   StartOrRequestNewStreamedScriptBrain (0x1001f5000) gives it the brain only while the brain is switched on. A
  *   brain script already in memory starts at once, wherever the player stands; otherwise it is asked for.
  * - ProcessWaitingForScriptBrainArray (0x1001f57d0), each pass, starts the script on an object given the brain and
  *   running none, once the player is within the brain's radius (3D, strictly). The script ends itself once he leaves
  *   (ShutdownThisScript puts the object back to waiting), and starts again when he comes back. Switching the brain
  *   off later does not stop that. */
 private processObjectBrains(nowMs:number){
  if(nowMs<this.nextBrainScan)return;this.nextBrainScan=nowMs+500;
  const game=this.runtime.game,scripts=game.streamedScripts,near=this.world.worldObjectsNear;
  if(!near||!scripts.count)return;
  const brains=game.scriptBrains.brains,models=new Set<string>();
  for(const brain of brains)if(brain.typeOfBrain===BRAIN_OBJECT&&typeof brain.model==='string')models.add(brain.model.toLowerCase());
  const player=this.world.populationCenter?.()??this.world.playerPed().position,seen=new Set<string>();
  if(models.size)for(const found of near(models,player.x,player.y,OBJECT_DUMMY_DISTANCE)){
   const [x,y,z]=found.position,distanceSq=nativeDistanceSquared(player,{x,y,z});
   let record=this.brainObjects.get(found.key);
   if(!record){
    if(!(distanceSq<OBJECT_DUMMY_DISTANCE**2))continue;
    const index=brains.findIndex(b=>b.typeOfBrain===BRAIN_OBJECT&&typeof b.model==='string'&&b.model.toLowerCase()===found.model.toLowerCase());if(index<0)continue;
    const brain=brains[index];
    const adopted=game.objects.adoptWorld(brain.model!,{x,y,z},found.heading,found.key);
    record={handle:adopted.handle,wanted:brainChancePasses(this.randomSample16(),brain.percentageChance)&&brain.active,brain:index,home:{x,y,z,heading:adopted.heading}};
    this.brainObjects.set(found.key,record);
    const proper=record.wanted?scripts.properIndexFromScriptIndex(brain.streamedScriptIndex):-1;
    if(proper>=0){
     if(scripts.at(proper).memory)record.thread=this.runtime.startNewStreamedScript(proper,[record.handle],BRAIN_OBJECT)?.thread;
     else this.adapterRef.requestStreamedScript?.(proper);
    }
   }else if(distanceSq>OBJECT_DUMMY_DISTANCE**2&&!this.brainObjectNear(record,player))continue;
   seen.add(found.key);
   // A window streamed in since brings the map's copy back: it stays out while the script's own is drawn.
   if(record.taken)this.world.takeWorldObject?.(found.key,true);
   // A script that ended itself (the player left its radius) may start again; one that gave up on a command keeps
   // its thread record unterminated, so it is not started over and over.
   if(!record.wanted||record.thread&&!record.thread.terminated)continue;
   const brain=brains[record.brain];
   if(!brain||brain.typeOfBrain!==BRAIN_OBJECT||!(distanceSq<brain.activationRadius**2))continue;
   const index=scripts.properIndexFromScriptIndex(brain.streamedScriptIndex);if(index<0)continue;
   this.adapterRef.requestStreamedScript?.(index);
   record.thread=this.runtime.startNewStreamedScript(index,[record.handle],BRAIN_OBJECT)?.thread;
  }
  // A placement that went back to its dummy takes its object with it: the script holding the handle finds it gone and
  // ends. ManageObject (iOS 0x100369b40) puts a map object back once both it and its dummy are more than 80 units
  // from the player, so one a script moved stays while it is near.
  for(const [key,record] of this.brainObjects)if(!seen.has(key)&&!this.brainObjectNear(record,player)){
   game.objects.remove(record.handle);this.brainObjects.delete(key);
   // The map has its own copy back, where it always stood.
   if(record.taken)this.world.takeWorldObject?.(key,false);
  }
 }
 /** Whether a brain's object (where it stands now) is within the dummy distance of the player, in 3D. */
 private brainObjectNear(record:{handle:number},player:{x:number;y:number;z:number}){
  const objects=this.runtime.game.objects;if(!objects.exists(record.handle))return false;
  const object=objects.at(record.handle);
  return object.heldBy?.ped===PLAYER_PED_HANDLE||nativeDistanceSquared(player,object.position)<=OBJECT_DUMMY_DISTANCE**2;
 }
 /** The low 16 bits of a rand() for the iOS rolls that take them: the stream gives 15 bits, so two draws make one. */
 private randomSample16(){return ((this.random.next()&1)<<15|this.random.next())&0xffff;}
 /** The garages' doors as CObjects made from their map placements, by placement key. CGarage::FindDoorsWithGarage
  * is unreversed: as re3's FindDoorsEntities, a garage takes up to two garage-door models within GARAGE_DOOR_REACH of
  * its centre in x and y; a door near two garages goes with the nearer. The map's copy is taken out once the door
  * leaves where the map has it shut, and the object is drawn and collides in its place. */
 private readonly garageDoors=new Map<string,{garage:ScmGarage;handle:number;home:{x:number;y:number;z:number};heading:number;height?:number;applied?:number;taken:boolean}>();
 private nextGarageDoorScan=0;
 /** The global event group's CEventSoundQuiet events from the frame before (native axes), which the host reports. */
 soundEvents:SoundQuietEvent[]=[];
 /** vehicleFlags.bHasBeenResprayed, set on a vehicle a Pay 'n' Spray did. */
 private readonly resprayedCars=new WeakSet<object>();
 /** What the host calls on the vehicle a Pay 'n' Spray resprays. */
 markResprayed(car:object){this.resprayedCars.add(car);}
 /** CConversationForPed::IsPlayerInPositionForConversation (0x43AC40, unreversed; iOS 0x1001a58d8) for a script's
  * conversation: the player within 4 units of the ped, the two not facing the same way (the dot of their forwards
  * no more than 0, across the ground here), the player standing (under 0.01 a frame), and neither in a vehicle. A
  * script's ped passes the rest of the executable's ped test once it is not fighting, jogging or running; those
  * tests, the player's fighting, and the ped hurt by the player in the last 6 s are not ported. Neither ped's health
  * is asked. */
 private playerInPositionForConversation(handle:number){
  const me=this.world.playerPed();
  if(me.vehicle||!this.peds.exists(handle)||this.peds.rideOf(handle))return false;
  const p=this.peds.positionOf(handle),q=me.position;
  if(Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)>CONVERSATION_REACH)return false;
  // CPlaceable::GetForward across the ground, (-sin h, cos h) for heading h.
  const a=(me.heading??0)*Math.PI/180,b=this.peds.headingOf(handle)*Math.PI/180;
  if(Math.sin(a)*Math.sin(b)+Math.cos(a)*Math.cos(b)>0)return false;
  return !((me.groundSpeed??me.moveSpeed??0)/50>CONVERSATION_STILL_SPEED);
 }
 /** CConversations::Update after the scripts. The lines go up as subtitles for 4 s (with the Display settings'
  * Subtitles off they are not printed), and a scripted line (AwkwardSay) plays through mission audio slot 1. */
 private updateConversations(nowMs:number){
  const game=this.runtime.game,conversations=game.conversations;if(!conversations.count)return;
  conversations.update(nowMs,{
   inPosition:ped=>this.playerInPositionForConversation(ped),
   clearSmallMessages:()=>{if(game.showSubtitles)game.messages.clearSmallMessagesOnly();},
   message:(key,flag,instant)=>{
    if(!game.showSubtitles)return;
    if(instant)game.messages.addMessageJump(key,CONVERSATION_LINE_MS,flag,true,nowMs);else game.messages.addMessageQ(key,CONVERSATION_LINE_MS,flag,true,nowMs);
   },
   // CPed::Say: the ped speech banks are not published.
   say:()=>{},
   awkward:{
    preload:(sample,ped)=>{
     const request=game.missionAudio.preload(1,sample);
     if(!request)return false;
     if(request==='load')this.adapterRef.loadMissionAudio?.(1,sample);
     game.missionAudio.attach(1,'ped',ped??PLAYER_PED_HANDLE);
    },
    loaded:()=>game.missionAudio.hasLoaded(1),
    play:()=>{
     const audio=game.missionAudio,sample=audio.slots[0].audioEvent,subtitle=game.messages.briefs[0]?.key;
     if(audio.play(1,this.adapterRef.missionAudioLengthMs?.(sample,subtitle,1)))this.adapterRef.playMissionAudio?.(1);
    },
    finished:()=>game.missionAudio.hasFinished(1),
   },
  });
 }
 /** CREATE_OBJECT's base lift for the objects made before their model's collision was read, once it is, unless the
  * script or the world has moved the object since. */
 private liftCreatedObjects(){
  const objects=this.runtime.game.objects;if(!objects.pendingBaseLifts.size)return;
  for(const object of objects.pendingBaseLifts){
   const at=object.pendingBaseLift;
   if(!at||!objects.exists(object.handle)||objects.at(object.handle)!==object){objects.pendingBaseLifts.delete(object);continue;}
   const bounds=this.world.objectModelBounds?.(object.model);if(bounds===undefined)continue;
   object.pendingBaseLift=undefined;objects.pendingBaseLifts.delete(object);
   const p=object.position;
   if(bounds&&p.x===at.x&&p.y===at.y&&p.z===at.z)object.position={x:p.x,y:p.y,z:p.z-bounds.min.z};
  }
 }
 private processGarageDoors(nowMs:number){
  const near=this.world.worldObjectsNear,models=this.world.garageDoorModels?.();
  if(!near||!models?.size)return;
  const game=this.runtime.game,objects=game.objects;
  if(nowMs>=this.nextGarageDoorScan){
   this.nextGarageDoorScan=nowMs+1000;
   const player=this.world.playerPed().position,claims=new Map<string,{garage:ScmGarage;distance:number;found:{key:string;model:string;position:[number,number,number];heading:number}}>();
   for(const garage of game.garages.garages){
    const centre=garageCentre(garage);if(!centre||Math.hypot(centre.x-player.x,centre.y-player.y)>GARAGE_DOOR_STREAM_RADIUS)continue;
    for(const found of near(models,centre.x,centre.y,GARAGE_DOOR_REACH*Math.SQRT2)){
     const dx=found.position[0]-centre.x,dy=found.position[1]-centre.y;if(Math.abs(dx)>=GARAGE_DOOR_REACH||Math.abs(dy)>=GARAGE_DOOR_REACH)continue;
     const distance=Math.hypot(dx,dy),claim=claims.get(found.key);
     if(!claim||distance<claim.distance)claims.set(found.key,{garage,distance,found});
    }
   }
   const perGarage=new Map<ScmGarage,number>(),kept=new Set<string>();
   for(const [key,claim] of [...claims].sort((a,b)=>a[1].distance-b[1].distance)){
    const count=perGarage.get(claim.garage)??0;if(count>=2)continue;perGarage.set(claim.garage,count+1);kept.add(key);
    const door=this.garageDoors.get(key);
    if(door){door.garage=claim.garage;if(door.taken)this.world.takeWorldObject?.(key,true);continue;}
    const [x,y,z]=claim.found.position,adopted=objects.adoptWorld(claim.found.model,{x,y,z},claim.found.heading,key);
    this.garageDoors.set(key,{garage:claim.garage,handle:adopted.handle,home:{x,y,z},heading:adopted.heading,taken:false});
   }
   for(const [key,door] of this.garageDoors)if(!kept.has(key)){
    if(objects.exists(door.handle))objects.remove(door.handle);this.garageDoors.delete(key);
    if(door.taken)this.world.takeWorldObject?.(key,false);
   }
  }
  for(const [key,door] of this.garageDoors){
   if(!objects.exists(door.handle))continue;
   const object=objects.at(door.handle),position=door.garage.doorPosition;
   if(position===door.applied)continue;
   if(door.height===undefined){
    const bounds=this.world.objectModelBounds?.(object.model);if(bounds===undefined)continue;
    door.height=bounds?garageDoorHeight(bounds):GARAGE_DOOR_DEFAULT_HEIGHT;
   }
   if(!door.taken){if(position===0)continue;if(!this.world.takeWorldObject?.(key,true))continue;door.taken=true;object.worldPlacement=undefined;}
   const pose=garageDoorPose(door.home,door.heading,door.height,!!(door.garage.flags&GARAGE_FLAG_DOOR_TURNS),position);
   object.position=pose.position;object.matrix={right:pose.right,forward:pose.forward,up:pose.up};door.applied=position;
  }
 }
 /** The garage doors held as objects, for the dev API and the browser tests. */
 garageDoorsSnapshot(){
  const objects=this.runtime.game.objects;
  return [...this.garageDoors].map(([key,d])=>({key,garage:d.garage.name,model:objects.exists(d.handle)?String(objects.at(d.handle).model):'',taken:d.taken,height:d.height,
   position:objects.exists(d.handle)?{...objects.at(d.handle).position}:undefined,up:objects.exists(d.handle)?objects.at(d.handle).matrix?.up:undefined}));
 }
 /** CCarGenerator::DoInternalProcessing for a hot-dog van (CarGenerator.cpp:303, reversed): a generator whose own model
  * is the van, having made it, adds a BMOCHIL (PED_TYPE_CIVMALE) and attaches him to it at (0, 0, 0.6) facing its right
  * side (AttachPedToEntity's turret position 3), then CheckIfNewEntityNeedsScript, which is the random-ped brain MAIN
  * allocated for that model: hotdog.scm with the vendor as 0@. The van gets a handle the way a car the player takes
  * does. The vendor goes with the van; the script ends once he does. */
 hotdogVan(car:unknown){
  const game=this.runtime.game,scripts=game.streamedScripts;
  const brain=game.scriptBrains.brains.find(b=>b.typeOfBrain===BRAIN_RANDOM_PED&&b.active&&b.model===MODEL_BMOCHIL);
  const van=this.vehicles.handleFor(car,MODEL_HOTDOG);
  const vendor=this.peds.createOnCar(4,MODEL_BMOCHIL,van,{x:0,y:0,z:.6},3);
  if(!brain||!scripts.count||!brainChancePasses(this.randomSample16(),brain.percentageChance))return vendor;
  const index=scripts.properIndexFromScriptIndex(brain.streamedScriptIndex);if(index<0)return vendor;
  this.adapterRef.requestStreamedScript?.(index);
  this.runtime.startNewStreamedScript(index,[vendor],BRAIN_RANDOM_PED);
  return vendor;
 }
 /** CScriptsForBrains::CheckIfNewEntityNeedsScript. Roll matching slots in
  * order. The first successful roll consumes the opportunity even when
  * that slot is switched off. The population still owns the character. */
 private readonly startPedBrain=(ped:unknown,pedType:number,model:number)=>{
  const {scriptBrains,streamedScripts}=this.runtime.game;
  const known=this.peds.handleOf(ped);
  if(known!==undefined&&this.runtime.hasPedBrain(known))return;
  for(const brain of scriptBrains.brains){
   if(brain.typeOfBrain!==BRAIN_RANDOM_PED||brain.model!==model)continue;
   if(!brainChancePasses(this.randomSample16(),brain.percentageChance))continue;
   if(!brain.active)return;
   const index=streamedScripts.properIndexFromScriptIndex(brain.streamedScriptIndex);
   if(index<0)return;
   this.adapterRef.requestStreamedScript?.(index);
   const handle=this.referenceStreetPed(ped,pedType,model,this.world.scriptPedPosition(ped),this.world.scriptPedHeading(ped),this.world.scriptPedHealth(ped));
   this.runtime.startNewStreamedScript(index,[handle],BRAIN_RANDOM_PED);
   return;
  }
 };
 private processPedBrains(){
  const game=this.runtime.game;
  if(game.streamedScripts.count&&game.scriptBrains.count)this.world.visitNewStreetPeds?.(this.startPedBrain);
 }
 /** Peds CREATE_SWAT_ROPE made that have not yet been put on their rope (the point, the script's coordinates). */
 private readonly swatRopeRiders=new Map<number,{x:number;y:number;z:number}>();
 private settleSwatRopeRiders(){
  for(const [ped,top] of this.swatRopeRiders){
   if(!this.peds.exists(ped)){this.swatRopeRiders.delete(ped);continue;}
   try{this.world.giveScriptPedOrder(this.livePed(ped),{kind:'abseil',...top});}
   catch(error){if(error instanceof ScmEntityPending)continue;}
   this.swatRopeRiders.delete(ped);
  }
 }
 /** Peds CREATE_CHAR_AT_ATTRACTOR made that have not yet been set at their attractor. */
 private readonly attractorArrivals=new Map<number,{attractor:number;opcode:number}>();
 /** One registered ped per effect slot, independent of the script handle's generation. */
 private readonly scriptAttractorUsers=new Map<number,ScriptAttractorUse>();
 /** References obtained without taking an ambient ped away from the population manager. */
 private readonly referencedStreetPeds=new Set<number>();
 private referenceStreetPed(ped:unknown,pedType:number,model:number|string|undefined,position:{x:number;y:number;z:number},heading:number,health:number){
  const known=this.peds.handleOf(ped);
  if(known!==undefined)return known;
  const handle=this.peds.adopt(ped,pedType,model,position,heading,health);
  this.referencedStreetPeds.add(handle);
  return handle;
 }
 private readonly lastScriptAttractor=new WeakMap<object,number>();
 private nextStreetPedCleanup=0;
 private reclaimStreetPedReferences(nowMs:number){
  if(!this.referencedStreetPeds.size||nowMs<this.nextStreetPedCleanup)return;
  this.nextStreetPedCleanup=nowMs+1500;
  for(const handle of this.referencedStreetPeds)if(this.peds.forgetIfGone(handle))this.referencedStreetPeds.delete(handle);
 }
 usingScriptAttractor(entity:object){
  if(!this.scriptAttractorUsers.size&&!this.mapAttractorUses.size)return false;
  const ped=this.peds.handleOf(entity);if(ped===undefined)return false;
  return this.registeredWithAttractor(ped);
 }
 private registeredWithAttractor(ped:number){
  if(this.mapAttractorUses.has(ped))return true;
  if(!this.scriptAttractorUsers.size)return false;
  for(const [slot,use] of this.scriptAttractorUsers)if(use.ped===ped&&this.scriptAttractorUser(slot))return true;
  return false;
 }
 scanScriptAttractor(entity:object){
  const world=this.world;
  if(this.stopped||!this.activeScriptAttractorCount||!world.scriptAttractorScanDistance||!world.nominateScriptAttractorPed||!world.acceptsScriptAttractor)return;
  // The ped's scanner picks its closest visible effect first (0x100355458). For scripted effects, only its
  // nominated pedestrian receives the event. A rejected nomination doesn't fall through to a farther effect.
  let point:ScriptAttractor|undefined,distance=Infinity;
  for(const effect of this.scriptAttractors){
   if(!effect?.active||this.scriptAttractorUser(effect.slot))continue;
   const closer=world.scriptAttractorScanDistance(entity,effect,distance);
   if(closer!==undefined){point=effect;distance=closer;}
  }
  if(!point||this.lastScriptAttractor.get(entity)===point.handle)return;
  const known=this.peds.handleOf(entity);
  if(known!==undefined&&this.taskRecords.has(known))return;
  const candidate=world.nominateScriptAttractorPed(entity,point,distance);
  if(!candidate||!world.acceptsScriptAttractor(entity))return;
  const ped=known??this.referenceStreetPed(entity,candidate.pedType,candidate.model,candidate.position,candidate.heading,candidate.health);
  const approach=this.scriptAttractorApproach(point.slot,true)!;
  // The scanner's response is a task from an event. It does not install an SCM task record.
  this.giveDeferredScriptAttractorOrders(ped,[...approach,WAIT_FOR_SCRIPT_ATTRACTOR_ACTION]);
  this.scriptAttractorUsers.set(point.slot,{ped,arrivedStep:approach.length,deferred:true,approach});
  this.lastScriptAttractor.set(entity,point.handle);
 }
 private scriptAttractorUser(slot:number){
  const user=this.scriptAttractorUsers.get(slot);if(!user)return undefined;
  const ped=user.ped===PLAYER_PED_HANDLE?undefined:this.peds.entity(user.ped);
  const alive=user.ped===PLAYER_PED_HANDLE?this.world.playerPed().health>0:this.peds.exists(user.ped)&&!this.peds.isDead(user.ped);
  const running=user.ped===PLAYER_PED_HANDLE?this.world.playerHasScriptTask?.():
   !user.deferred&&this.runners.has(user.ped)||ped!==undefined&&this.world.scriptPedHasOrder?.(ped);
  if(this.taskRecords.get(user.ped)!==user.record||!alive||running===false){this.scriptAttractorUsers.delete(slot);return undefined;}
  return user;
 }
 private scriptAttractorProgress(use:ScriptAttractorUse){
  return use.deferred?this.world.scriptPedSequenceProgress?.(this.peds.entity(use.ped))??-1:this.flatSequenceProgress(use.ped);
 }
 private settleAttractorArrivals(){
  for(const [ped,use] of this.attractorArrivals){
   if(!this.peds.exists(ped)){this.attractorArrivals.delete(ped);continue;}
   const point=this.scriptAttractor(use.attractor);
   try{if(point){this.livePed(ped);this.peds.setHeading(ped,point.heading);this.useAttractor(ped,point.slot,false,use.opcode);}}
   catch(error){if(error instanceof ScmEntityPending)continue;}
   this.attractorArrivals.delete(ped);
  }
 }
 /** A native trigger-script effect registered by an attractor event or TASK_USE_CLOSEST_MAP_ATTRACTOR. */
 private readonly mapAttractorUses=new Map<number,{effect:WorldAttractor;record?:object;arrived:boolean;instant?:boolean;brain?:ScmThread}>();
 private mapAttractorOrders(effect:WorldAttractor):ScriptedPedOrder[]{
  const [x,y,z]=effect.position,heading=Math.atan2(-effect.useDir[0],effect.useDir[1])*180/Math.PI;
  return [{kind:'goToPoint',x,y,z,moveState:4,radius:.125,moveStateRadius:2,seconds:Infinity},{kind:'achieveHeading',degrees:heading}];
 }
 private approachMapAttractor(effect:WorldAttractor):ScriptedPedOrder[]{
  const [x,y,z]=effect.position,heading=Math.atan2(-effect.useDir[0],effect.useDir[1])*180/Math.PI;
  // GoToAttractor walks within half a unit, then slides and turns into place.
  return [{kind:'goToPoint',x,y,z,moveState:4,radius:.5,moveStateRadius:2,seconds:Infinity,mapAttractor:true},
   {kind:'slideToCoord',x,y,z,degrees:heading,speed:.5}];
 }
 private mapAttractorBrainIndex(effect:WorldAttractor){
  const game=this.runtime.game;
  const brain=game.scriptBrains.brains.find(b=>b.typeOfBrain===BRAIN_ATTRACTOR&&b.name?.toLowerCase()===effect.scriptName.toLowerCase());
  return brain?game.streamedScripts.properIndexFromScriptIndex(brain.streamedScriptIndex):-1;
 }
 mapAttractorReady(effect:WorldAttractor){
  if(this.stopped||!this.world.mapAttractorExists?.(effect.key)||effect.objectOwner&&!effect.enableDisabledAttractors)return false;
  if(this.mapAttractorOccupied(effect.key))return false;
  const index=this.mapAttractorBrainIndex(effect);
  return index>=0&&!!this.runtime.game.streamedScripts.at(index).memory;
 }
 mapAttractorOccupied(key:string){
  for(const use of this.mapAttractorUses.values())if(use.effect.key===key)return true;
  return false;
 }
 noticeMapAttractor(entity:object,effect:WorldAttractor,candidate:ScriptedAttractorCandidate,instant=false){
  if(!this.mapAttractorReady(effect))return false;
  const known=this.peds.handleOf(entity);
  if(known!==undefined&&(this.taskRecords.has(known)||this.mapAttractorUses.has(known)))return false;
  const ped=known??this.referenceStreetPed(entity,candidate.pedType,candidate.model,candidate.position,candidate.heading,candidate.health);
  if(this.runtime.hasPedBrain(ped))return false;
  if(!instant)this.world.giveScriptPedSequence(this.livePed(ped),this.approachMapAttractor(effect),false,0);
  this.mapAttractorUses.set(ped,{effect,arrived:instant,instant});
  return true;
 }
 cancelMapAttractorApproach(entity:unknown){
  const ped=this.peds.handleOf(entity);
  if(ped!==undefined&&this.mapAttractorUses.get(ped)?.arrived===false)this.clearTasks(ped,'MAP_ATTRACTOR_BLOCKED');
 }
 private findMapAttractor(point:{x:number;y:number;z:number},radius:number,model:number|string,name:string,ped?:number){
  const effects=this.world.mapAttractorsNear?.(point.x,point.y,point.z,radius)??[];
  return closestMapAttractor(effects,point,model,name,ped===undefined?undefined:this.mapAttractorUses.get(ped)?.effect.key,effect=>ped===undefined||![...this.mapAttractorUses.values()].some(use=>use.effect.key===effect.key));
 }
 private useClosestMapAttractor(ped:number,radius:number,model:number|string,name:string){
  // The original seven sites name live peds. Deferred sequence construction has a separate native task lifetime.
  if(ped===-1)throw new UnsupportedScmCommand(-1,0x8a0,'TASK_USE_CLOSEST_MAP_ATTRACTOR','deferred sequence effect lifetime');
  const centre=ped===PLAYER_PED_HANDLE?this.world.playerPed().position:this.peds.positionOf(ped),effect=this.findMapAttractor(centre,radius,model,name,ped);
  if(!effect)return false;
  const orders=this.mapAttractorOrders(effect);
  if(ped===PLAYER_PED_HANDLE)this.givePlayer(orders,false,0x8a0,true);else{this.world.giveScriptPedSequence(this.livePed(ped),orders,false,0);this.recordTask(ped,0x8a0,false);}
  this.mapAttractorUses.set(ped,{effect,record:this.taskRecords.get(ped)!,arrived:false});return true;
 }
 private processMapAttractors(){
  for(const [ped,use]of this.mapAttractorUses){
   const alive=ped===PLAYER_PED_HANDLE?this.world.playerPed().health>0:this.peds.exists(ped)&&this.peds.healthOf(ped)>0;
   if(!alive||use.brain?.terminated||!use.arrived&&this.taskRecords.get(ped)!==use.record){this.mapAttractorUses.delete(ped);continue;}
   if(use.effect.objectOwner?.broken||this.world.mapAttractorExists&&!this.world.mapAttractorExists(use.effect.key)){
    this.clearTasks(ped,'MAP_ATTRACTOR_REMOVED');continue;
   }
   if(!use.arrived){if(this.flatSequenceProgress(ped)!==-1)continue;use.arrived=true;}
   if(use.brain)continue;
   const index=this.mapAttractorBrainIndex(use.effect);
   if(index<0){this.mapAttractorUses.delete(ped);continue;}
   // Ambient UseAttractor broadcasts departure if the trigger's brain isn't resident at arrival.
   if(!use.record&&!this.runtime.game.streamedScripts.at(index).memory){
    this.mapAttractorUses.delete(ped);continue;
   }
   // A previous attractor brain can issue the handoff before terminating itself later in this script pass.
   if(this.runtime.hasPedBrain(ped))continue;
   if(use.record)this.adapterRef.requestStreamedScript?.(index);
   use.brain=this.runtime.startNewStreamedScript(index,[ped,use.instant?1:0],BRAIN_ATTRACTOR)?.thread;
  }
 }
 /** Live map registrations for diagnostics, with arrival and brain state. */
 mapAttractorsSnapshot(){return [...this.mapAttractorUses].map(([ped,use])=>({ped,key:use.effect.key,name:use.effect.scriptName,arrived:use.arrived,brain:use.brain?.name??null}));}
 private scriptAttractorApproach(slot:number,walk:boolean):ScmScriptedTask[]|undefined{
  const point=this.scriptAttractors[slot];if(!point)return;
  const {x,y,z,heading}=point;
  // CTaskComplexGoToAttractor adds CTaskSimpleSlideToCoord after the approach (iOS 0x10040b484).
  // Peds created there already have the position and heading.
  return walk?[{kind:'goStraightToCoord',x,y,z,speed:4,time:-1},{kind:'simpleSlideToCoord',x,y,z,heading,slideSpeed:.5}]:
   [{kind:'achieveHeading',heading}];
 }
 private claimScriptAttractor(ped:number,slot:number,approach:readonly ScmScriptedTask[],deferred:boolean){
  const record=this.taskRecords.get(ped);if(!record)return;
  for(const [usedSlot,user] of this.scriptAttractorUsers)if(user.ped===ped)this.scriptAttractorUsers.delete(usedSlot);
  if(!this.scriptAttractorUser(slot))this.scriptAttractorUsers.set(slot,{ped,arrivedStep:approach.length,record,deferred,approach});
 }
 private useAttractor(ped:number,slot:number,walk:boolean,opcode:number){
  // CPedAttractor::RegisterPed (iOS 0x10032dc2c) counts approaching and arrived peds against the same slot.
  // The new primary task replaces the old one, but GetTaskForPed gives a rejected pedestrian no approach to run.
  const user=this.scriptAttractorUser(slot),admitted=!user||user.ped===ped;
  const approach=admitted?this.scriptAttractorApproach(slot,walk):undefined;
  const previous=this.taskRecords.get(ped);
  this.adapterRef.givePedSequence!(ped,approach?[...approach,WAIT_FOR_SCRIPT_ATTRACTOR_ACTION]:[],false,opcode,undefined);
  if(approach&&this.taskRecords.get(ped)!==previous)this.claimScriptAttractor(ped,slot,approach,false);
 }
 private giveDeferredScriptAttractorOrders(handle:number,tasks:readonly ScmScriptedTask[],start=0){
  const world=this.taskWorld(handle),orders:ScriptedPedOrder[]=[];
  for(const task of this.expandSequence(tasks).tasks){
   const order=scriptedPedOrder(task,world),several=order?[order]:this.standInOrders(handle,task,world);
   if(!several)throw new UnsupportedScmCommand(-1,TASK_USE_ATTRACTOR_COMMAND,'A_TASK_THE_BROWSER_DOES_NOT_RUN',task.kind);
   orders.push(...several);
  }
  // Keep the outer task record and progress while the pedestrian runs the inner sequence.
  this.world.giveScriptPedSequence(this.livePed(handle),orders,false,start);
 }
 private processScriptAttractorActions(){
  for(const [slot,use] of this.scriptAttractorUsers){
   const {approach,ped,deferred,arrivedStep}=use;
   if(!this.scriptAttractorUser(slot)||!approach||this.scriptAttractorProgress(use)<arrivedStep)continue;
   const point=this.scriptAttractors[slot];if(!point)continue;
   // CTaskComplexUsePairedAttractor retrieves the action index at arrival (iOS 0x1003c52d0).
   const tasks=[...approach,...this.runtime.game.sequences.at(point.sequenceIndex).tasks];
   try{
    if(deferred)this.giveDeferredScriptAttractorOrders(ped,tasks,arrivedStep);
    else{
     const previous=use.record;
     this.adapterRef.givePedSequence!(ped,tasks,false,previous.opcode,{task:arrivedStep,subTask:-1});
     const record=this.taskRecords.get(ped);
     if(record===previous)continue;
     if(!record){this.scriptAttractorUsers.delete(slot);continue;}
     record.status=previous.status;
     use.record=record;
    }
    use.approach=undefined;
   }catch(error){
    if(error instanceof ScmEntityPending)continue;
    if(!(error instanceof UnsupportedScmCommand))throw error;
    if(deferred)this.world.clearScriptPedTasks(this.livePed(ped));else this.clearTasks(ped,'TASK_USE_ATTRACTOR');
    this.scriptAttractorUsers.delete(slot);
    this.gaveUp.push({thread:'(sequence)',command:error.command,offset:error.offset,detail:error.message});
   }
  }
 }
 /** script.img's files by name (lower case, no extension). */
 private readonly streamedFiles=new Map<string,Uint8Array>();
 private streamedTable:readonly {name:string;size:number}[]=[];private largestStreamedSize=0;
 /** CTheScripts::Init's streamed scripts: CStreaming registers every file of data\script\script.img in the order the
  * archive lists them (CStreamedScripts::RegisterScript), then ReadStreamedScriptData gives each the size and the
  * index MAIN.SCM's header names it by. `img` is the VER2 archive whole. */
 loadStreamedScripts(img:Uint8Array){
  const scripts=this.runtime.game.streamedScripts;if(scripts.count)return;
  const view=new DataView(img.buffer,img.byteOffset,img.byteLength);
  if(img.length<8||view.getUint32(0,true)!==0x32524556)throw new Error('script.img is not a VER2 archive.');
  const count=view.getUint32(4,true);
  for(let i=0;i<count;i++){
   const at=8+i*32,offset=view.getUint32(at,true)*2048,length=view.getUint16(at+4,true)*2048;
   let name='';for(let c=0;c<24;c++){const code=img[at+8+c];if(!code)break;name+=String.fromCharCode(code);}
   if(!/\.scm$/i.test(name)||offset+length>img.length)continue;
   const base=name.slice(0,-4);
   this.streamedFiles.set(base.toLowerCase(),img.subarray(offset,offset+length));scripts.registerScript(base);
  }
  scripts.readStreamedScriptData(this.streamedTable,this.largestStreamedSize);
 }
 /** The browser answers for the player's ped alone; a handle it does not hold retires that thread, which the
  * snapshot reports with no instruction offset, since it is the world rather than the command that is short. */
 /** The browser's ped behind a script handle, for the questions only a built ped can answer. A handle whose ped
  * is still being loaded, or never arrived, gives the thread up rather than being answered with a guess. */
 /** The browser's car behind a script handle, for the questions only a built car can answer. */
 /** The pose of the vehicle the player rides, of whatever kind. */
 /** CMissionCleanup's list: the peds and cars a mission script made (AddEntityToList), until the script deletes one,
  * lets it go, or says not to remove it. */
 private readonly cleanupPeds=new Set<number>();private readonly cleanupVehicles=new Set<number>();
 // bDontLoadCollision belongs to the vehicle, independent of its current driving task or script handle.
 private readonly noCollisionRequests=new WeakSet<object>();
 /** CColStore::LoadCollision walks the mission cleanup list. In the browser only supplemental terrain for
  * unresolved waits is requested here. The moving scene already follows the player. */
 *waitingMissionVehicles(){
  for(const handle of this.cleanupVehicles){
   const car=this.vehicles.entity(handle);
   if(car&&!this.noCollisionRequests.has(car)&&this.world.scriptVehicleWaitingForCollision?.(car)&&
      this.world.scriptVehicleAlive(car)&&!this.world.scriptVehicleIsDead(car))yield car;
  }
 }
 *waitingMissionPeds(){
  for(const handle of this.cleanupPeds){
   const ped=this.peds.entity(handle);
   if(ped&&this.world.scriptPedWaitingForCollision?.(ped)&&this.world.scriptPedAlive(ped)&&
      this.world.scriptPedHealth(ped)>0)yield ped;
  }
 }
 /** CMissionCleanup::AddEntityToList when the thread making the entity is a mission's (m_bUseMissionCleanup). */
 private forCleanup(list:Set<number>,handle:number){if(this.runtime?.currentThread?.usesMissionCleanup)list.add(handle);return handle;}
 /** A car's axes and place in script terms: the player's own car through its pose, a script car through its body. */
 private vehicleMatrixOf(handle:number){return handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle):this.world.scriptVehicleMatrix(this.liveVehicle(handle));}
 private playerPose(handle:number){
  const pose=this.world.playerVehiclePose?.();
  if(!pose)throw new UnsupportedScmCommand(-1,0,'A_VEHICLE_THE_BROWSER_DOES_NOT_HOLD',`vehicle ${handle}`);
  return pose;
 }
 /** Whether a script car is still enough to step out of; one the browser does not hold, or a host that cannot tell, is. */
 private vehicleStill(vehicle:number){const car=this.vehicles.entity(vehicle);return car===undefined||(this.world.scriptVehicleStill?.(car)??true);}
 /** The seat exit replaces the occupant's primary car task before the animation starts. */
 beginScriptOccupantExit(handle:number,occupant:unknown){
  if(this.peds.entity(handle)!==occupant||!this.peds.rideOf(handle))return;
  this.clearTasks(handle,'script occupant exit');
 }
 /** The script observes the same ped's event if its body changes while leaving a seat. */
 private readonly seatedPedEvents=new Map<number,{type:number;priority:number}>();
 recordSeatedPedEvent(handle:number,type:number,priority:number){
  if(priority>(this.seatedPedEvents.get(handle)?.priority??-1))this.seatedPedEvents.set(handle,{type,priority});
 }
 /** Parking replaces each seated driver's or passenger's task once the vehicle has stopped. */
 leaveParkedVehicle(car:unknown,modelOf:(ped:unknown)=>number|string|undefined){
  const vehicle=this.vehicles.handleOf(car);
  if(vehicle===undefined)return;
  for(const handle of this.peds.ridersOf(vehicle)){
   const ride=this.peds.rideOf(handle);
   if(!ride||ride.vehicle!==vehicle)continue;
   const ped=this.peds.entity(handle);
   this.clearTasks(handle,'parking exit');
   const stillSeated=()=>this.peds.entity(handle)===ped&&this.peds.rideOf(handle)===ride&&!this.peds.isDead(handle)&&!this.taskRecords.has(handle);
   if(this.world.animateScriptOccupantExit?.(car,ped,ride.seat,stillSeated))continue;
   const at=this.world.scriptVehicleSeatDoor?.(car,ride.seat);
   if(!at)continue;
   this.peds.detachFromCar(handle,at,undefined,modelOf(ped));
  }
 }
 /** CTaskComplexLeaveCar waits for a sensible exit, then stays current through CTaskSimpleCarGetOut. */
 private leaveCar(handle:number,opcode:number,order:CarExitOrder):RunnerStep|undefined{
  const ride=this.peds.rideOf(handle);
  if(!ride||ride.offset||order.vehicle!==undefined&&order.vehicle!==ride.vehicle)return;
  const settled:RunnerStep={kind:'settle',then:order.then};
  // A car deleted with the ped still in it leaves the ped where it sat.
  if(!this.vehicles.exists(ride.vehicle)){this.peds.detachFromCar(handle,this.peds.positionOf(handle));return settled;}
  const car=this.liveVehicle(ride.vehicle);
  const still=this.vehicleStill(ride.vehicle),sensible=!order.immediately&&!order.jump;
  this.stopDriving(handle,sensible);
  if(sensible&&!still)return {kind:'slowing',ride,order};
  if(still&&this.world.animateScriptOccupantExit){
   const ped=this.peds.entity(handle),runner=this.runners.get(handle);
   const exit=this.world.animateScriptOccupantExit(car,ped,ride.seat,()=>this.runners.get(handle)===runner&&this.peds.entity(handle)===ped&&
    this.peds.rideOf(handle)===ride&&!this.peds.isDead(handle));
   if(exit)return {kind:'leavingCar',ride,exit,then:order.then};
  }
  const at=this.host('scriptVehicleSeatDoor','TASK_LEAVE_CAR')(car,ride.seat);
  if(!at)throw new UnsupportedScmCommand(-1,opcode,'A_SEAT_WITHOUT_A_DOOR',String(ride.seat));
  // CTaskSimpleCarJumpOut: out of a car that is still moving the ped rolls, by its seat's side, with the car's speed.
  const native=order.jump&&!still?this.world.scriptVehicleVelocity?.(car):undefined,velocity=native&&{x:native.x,z:-native.y};
  const clip=ride.seat==='driver'||ride.seat===1?'car_rollout_lhs':'car_rollout_rhs';
  this.peds.detachFromCar(handle,at,velocity?ped=>this.world.rollOutScriptPed?.(ped,velocity,clip):undefined);
  return settled;
 }
 /** A driving task on the car the ped is at the wheel of: CCarAI's mission, a temporary action, or the wander. */
 private startCarTask(handle:number,task:ScmScriptedTask,opcode:number,moreRoutePoints=false){
  switch(task.kind){
   case 'carDriveToCoord':{
    const car=this.driverCar(handle,task.vehicle,opcode);
    // The runner has already advanced its cursor. Keep momentum if the next
    // order continues this drive, including a sequence that loops.
    const r=this.runners.get(handle);
    const next=r&&(r.tasks[r.at]??(r.repeat?r.tasks[0]:undefined));
    const throughPoint=moreRoutePoints||!!next&&(next.kind==='carDriveToCoord'||next.kind==='drivePointRouteAdvanced')&&
     (next.vehicle===-1||next.vehicle===task.vehicle);
    const drive=this.host('startScriptVehicleCoordinateTask','TASK_CAR_DRIVE_TO_COORD')(car,{x:task.x,y:task.y,z:task.z},{
     cruise:task.speed,style:task.drivingStyle,mode:task.driveStyle,throughPoint,
     driverSeated:()=>{const ride=this.peds.rideOf(handle);return ride?.vehicle===task.vehicle&&ride.seat==='driver'&&!ride.offset;},
    },()=>this.peds.entity(handle));
    if(!drive)throw new UnsupportedScmCommand(-1,opcode,'TASK_CAR_DRIVE_TO_COORD','not a vehicle the browser drives');
    return drive;
   }
   case 'carTempAction':{
    const drive=this.host('scriptVehicleTempAction','TASK_CAR_TEMP_ACTION')(this.driverCar(handle,task.vehicle,opcode),task.actionId,task.time/1000);
    if(!drive)throw new UnsupportedScmCommand(-1,opcode,'TASK_CAR_TEMP_ACTION','not a vehicle the browser drives');
    return drive;
   }
   case 'carDriveWander':this.host('scriptVehicleWander','TASK_CAR_DRIVE_WANDER')(this.driverCar(handle,task.vehicle,opcode),{cruise:task.speed,style:task.drivingMode});return;
   case 'carMission':{
    const car=this.driverCar(handle,task.vehicle,opcode);
    // -1 names no car: the player's missions (ram, block) go after him.
    const target=task.targetVehicle===-1?undefined:this.liveVehicle(task.targetVehicle);
    if(!this.host('scriptVehicleCarMission','TASK_CAR_MISSION')(car,{mission:task.missionId,target,cruise:task.cruiseSpeed,style:task.drivingStyle}))
     throw new UnsupportedScmCommand(-1,opcode,'A_CAR_MISSION_THE_BROWSER_DOES_NOT_DRIVE',`mission ${task.missionId}`);
    return;
   }
   default:throw new UnsupportedScmCommand(-1,opcode,'A_TASK_THE_BROWSER_DOES_NOT_RUN',task.kind);
  }
 }
 /** CTaskComplexSequence run from here, a task at a time, for the sequences the on-foot peds cannot carry alone: one
  * with a car task in it, or one given to a ped in a car (and a single task given to a ped in a car, which is a
  * sequence of one that reads no progress). `progress` is m_CurrentTaskIndex. */
 /** Cancel the ped's own drive order, not whichever mission is currently on its car. */
 private dropRunner(handle:number){
  this.stopGreeting(handle);
  const drive=this.drivingTasks.get(handle);
  if(this.drivingTasks.delete(handle)){if(drive)drive.cancel();else this.stopDriving(handle);}
  const r=this.runners.get(handle);if(!r)return;
  this.runners.delete(handle);
  if(r.step?.kind==='scriptedAttractor'&&this.scriptAttractorUsers.get(r.step.slot)?.ped===handle)this.scriptAttractorUsers.delete(r.step.slot);
  if(r.step?.kind==='leavingCar')r.step.exit.cancel();
  if(r.step?.kind==='driveBy'||r.step?.kind==='seatShuffle')r.step.task.cancel();
  if(r.step?.kind==='objectPickup'){
   const step=r.step,objects=this.runtime.game.objects;
   if(step.attached&&this.heldObjectOf(handle)?.handle===step.object)this.dropHeldObject(handle,true);
   else if(objects.exists(step.object))objects.at(step.object).usesCollision=step.collision;
  }
  if(r.step?.kind==='held'&&CAR_TASKS.has(r.tasks[r.progress]?.kind)){
   if(r.step.drive)r.step.drive.cancel();else this.stopDriving(handle);
  }
  if(r.step?.kind==='attachedDive'){const ped=this.peds.entity(handle);if(ped!==undefined)this.world.clearScriptRiderClip?.(ped);}
 }
 /** Peds whose primary task is a driving task begun at the wheel without a runner, until its record goes. */
 private readonly drivingTasks=new Map<number,ScriptCarTaskHandle|undefined>();
 private readonly runners=new Map<number,{tasks:readonly ScmScriptedTask[];at:number;repeat:boolean;opcode:number;sequence:boolean;progress:number;step?:RunnerStep}>();
 private runSequence(handle:number,tasks:readonly ScmScriptedTask[],repeat:boolean,opcode:number,sequence:boolean,start=0){
  const at=Math.min(Math.max(0,start),tasks.length);
  this.dropRunner(handle);
  this.runners.set(handle,{tasks:[...tasks],at,repeat,opcode,sequence,progress:at});
  this.recordTask(handle,opcode,false);
  this.advanceRunner(handle);
 }
 /** The sequence's next task, past the ones that are over as soon as they start; one pass of those at most. */
 private advanceRunner(handle:number){
  for(let n=0,steps=this.runners.get(handle)?.tasks.length??0;n<=steps;n++){
   const r=this.runners.get(handle);if(!r)return;
   if(r.at>=r.tasks.length){if(!r.repeat){this.runners.delete(handle);this.taskRecords.delete(handle);return;}r.at=0;}
   r.progress=r.at;
   const task=r.tasks[r.at++];
   const step=this.dispatch(handle,task,r.opcode);
   if(step){r.step=step;return;}
  }
  this.runners.delete(handle);
  this.taskRecords.delete(handle);
 }
 /** One task of a runner's sequence begun on the ped as it is now, or nothing when it is over at once:
  * - A car task runs on the car the ped drives. On foot, the ped gets in at the wheel first, as
  *   CTaskComplexCarDrive::CreateFirstSubTask does.
  * - A leave-car task sets the ped down at its door.
  * - An on-foot task leaves the car first. A pause or a stand-still is waited out in the seat, and the head-look and
  *   flag tasks, which have nothing to act on in a seat, are over at once. */
 /** CTaskComplexShuffleSeats gives the original seat to CTaskSimpleCarShuffle. The seat changes after its finish callback. */
 private shuffleSeat(handle:number,vehicle:number,ped:unknown):RunnerStep|undefined{
  const ride=this.peds.rideOf(handle);
  if(!ride||ride.vehicle!==vehicle||ride.offset||this.peds.isDead(handle))return;
  const to=ride.seat==='driver'?0:ride.seat===0?'driver':ride.seat===1?2:ride.seat===2?1:undefined;if(to===undefined)return;
  const car=this.vehicleByHandle(vehicle);if(car===undefined)return;
  const task=this.world.animateScriptOccupantShuffle?.(car,ped,to);
  if(task)return {kind:'seatShuffle',ride,ped,seat:to,task};
  this.finishSeatShuffle(handle,vehicle,to);
 }
 private finishSeatShuffle(handle:number,vehicle:number,seat:number|'driver'){
  if(this.peds.seatTaken(vehicle,seat))return;
  if(seat==='driver'?this.playerCarHandle()===vehicle&&!this.playerPassengerOfVehicle(vehicle):this.playerPassengerOfVehicle(vehicle,seat))return;
  this.peds.reseat(handle,seat);
 }
 private dispatch(handle:number,task:ScmScriptedTask,opcode:number,moreRoutePoints=false):RunnerStep|undefined{
  const entity=this.peds.entity(handle);
  if(entity===undefined)return {kind:'settle',then:task};
  const ride=this.peds.rideOf(handle),riding=!!ride&&!ride.offset;
  switch(task.kind){
   case 'driveBy':{
    // CTaskSimpleGangDriveBy works with the ped's current vehicle, including a seat taken by the preceding step.
    if(!riding)return undefined;
    const active=this.host('setScriptPedDriveBy','TASK_DRIVE_BY')(entity,task);
    return active&&{kind:'driveBy',task:active};
   }
   case 'stayInSamePlace':this.world.setScriptPedFlag(entity,'stayInSamePlace',task.state);return undefined;
   case 'useScriptedAttractor':{
    const {slot}=task;if(this.scriptAttractorUser(slot))return undefined;
    const approach=this.scriptAttractorApproach(slot,true);if(!approach)return undefined;
    if(riding)return this.leaveCar(handle,opcode,{immediately:true,then:task});
    this.giveDeferredScriptAttractorOrders(handle,[...approach,WAIT_FOR_SCRIPT_ATTRACTOR_ACTION]);
    this.claimScriptAttractor(handle,slot,approach,true);
    return {kind:'scriptedAttractor',slot};
   }
   case 'pickUpObject':{
    if(!this.runtime.game.objects.exists(task.object))return;
    this.pickUpObject(handle,task);
    const clip=this.pickUpClip(task);
    return clip?this.dispatch(handle,clip,opcode):undefined;
   }
   case 'complexPickUpObject':{
    if(ride)throw new UnsupportedScmCommand(-1,opcode,'VEHICLE_OCCUPANT_COMPLEX_PICKUP_NOT_PORTED');
    this.host('scriptPedAnimTotalTime','TASK_COMPLEX_PICKUP_OBJECT');this.host('scriptPedHasOrder','TASK_COMPLEX_PICKUP_OBJECT');this.host('setScriptPedCarryPose','TASK_COMPLEX_PICKUP_OBJECT');
    const objects=this.runtime.game.objects;if(!objects.exists(task.object))return undefined;
    const object=objects.at(task.object),bounds=this.host('objectModelBounds','TASK_COMPLEX_PICKUP_OBJECT')(object.model);
    if(bounds===undefined){this.world.giveScriptPedOrder(entity,{kind:'standStill',seconds:Infinity});return {kind:'objectPickupBounds',object:task.object};}
    if(!bounds)throw new UnsupportedScmCommand(-1,opcode,'COMPLEX_PICKUP_WITHOUT_COL_BOUNDS');
    const plan=nativeObjectPickupPlan(this.peds.positionOf(handle),object,bounds);
    object.heading=plan.heading;object.matrix=plan.axes;object.velocity={x:0,y:0,z:0};object.turnSpeed={x:0,y:0,z:0};object.isStatic=true;
    this.world.giveScriptPedOrder(entity,{kind:'goToPoint',...plan.approach,moveState:4,radius:plan.radius,moveStateRadius:0,seconds:5});
    return {kind:'objectPickup',object:task.object,plan,stage:'approach',elapsed:0,attached:false,collision:object.usesCollision};
   }
   case 'diveFromAttachmentAndGetUp':{
    if(this.pedsOnObjects.has(handle))throw new UnsupportedScmCommand(-1,opcode,'AN_OBJECT_ATTACHMENT_DIVE_NOT_PORTED');
    if(ride?.offset){
     const car=this.liveVehicle(ride.vehicle),matrix=this.world.scriptVehicleMatrix(car),bounds=this.host('scriptVehicleBounds','TASK_DIVE_FROM_ATTACHMENT_AND_GET_UP')(car),velocity=this.world.scriptVehicleVelocity?.(car)??{x:0,y:0,z:0};
     if(!bounds)throw new UnsupportedScmCommand(-1,opcode,'AN_ATTACHMENT_WITHOUT_COLLISION_BOUNDS');
     const direction=attachedDiveDirection(this.world.scriptPedPosition(entity),{...matrix,bounds,moveSpeed:{x:velocity.x/50,y:velocity.y/50,z:velocity.z/50}});
     // AchieveHeading sets the idle move animation while the ped is still attached.
     this.world.playScriptRiderClip?.(entity,{file:'PED',name:'IDLE_STANCE',loop:true,hold:false,seconds:Infinity});
     return {kind:'attachedDive',direction,time:task.time};
    }
    if(ride)throw new UnsupportedScmCommand(-1,opcode,'A_SEATED_ATTACHMENT_DIVE_NOT_PORTED');
    const h=(this.peds.headingOf(handle)??0)*Math.PI/180;
    return this.dispatch(handle,{kind:'diveAndGetUp',x:-Math.sin(h),y:Math.cos(h),time:task.time},opcode);
   }
   case 'leaveCar':case 'leaveCarImmediately':case 'leaveAnyCar':{
    const vehicle=task.kind==='leaveAnyCar'?undefined:task.vehicle;
    if(!riding||vehicle!==undefined&&vehicle!==ride.vehicle)return undefined;
    if(task.kind==='leaveCar'&&task.delay)return {kind:'wait',remaining:task.delay/1000,then:{...task,delay:0}};
    if(opcode!==0&&ride.vehicle===this.groupCar&&this.groups.get(PLAYER_GROUP_HANDLE)?.isFollower(handle))
     this.groupScriptExits.add(handle);
    return this.leaveCar(handle,opcode,{vehicle,immediately:task.kind==='leaveCarImmediately',jump:this.groupLeaving.delete(handle)});
   }
   // A sequence's shuffle (SWEET4: Sweet's girl slides over to the wheel, then drives off) is over once she has moved.
   case 'shuffleToNextCarSeat':return this.shuffleSeat(handle,task.vehicle,entity);
   // CTaskComplexDrivePointRoute (iOS 0x1003d8aa0): CTaskComplexDriveToPoint to each point of the route in turn, over
   // once the last is reached (gta-reversed's post-increment, which would drive on to the slot after it, is not iOS's).
   case 'drivePointRouteAdvanced':{
    const index=task.from??0,point=task.route[index];if(!point)return undefined;
    const step=this.dispatch(handle,{kind:'carDriveToCoord',vehicle:task.vehicle,...point,speed:task.speed,driveStyle:task.driveMode,model:task.model,drivingStyle:task.drivingStyle},opcode,index+1<task.route.length);
    if(step?.kind==='held')return {...step,route:{task,next:index+1}};
    if(step?.kind==='board')return {...step,then:{...task,from:index}};
    return step;
   }
   case 'carDriveToCoord':case 'carTempAction':case 'carDriveWander':case 'carMission':{
    // CTaskComplexCarDrive::CreateFirstSubTask (0x645100). On foot, enter
    // a scanned vehicle first. Resume the same order after actual boarding.
    // CTaskComplexDriveToPoint::CreateSubTaskCannotGetInCar. With
    // MODEL_INVALID the destination survives a failed vehicle search or
    // a seat lost on approach. A requested model has a separate create task.
    const fallback=task.kind==='carDriveToCoord'&&task.vehicle===-1&&task.model===-1?
     {kind:'goToCoordAnyMeans' as const,x:task.x,y:task.y,z:task.z,speed:6,vehicle:-1}:undefined;
    if(task.vehicle===-1){
     if(riding){
      if(ride.seat!=='driver')return undefined;
      task={...task,vehicle:ride.vehicle};
     }else{
      if(ride||task.kind==='carTempAction')return undefined;
      const found=this.world.scriptPedDriverVehicle?.(entity);
      if(!found)return fallback&&this.dispatch(handle,fallback,opcode);
      task={...task,vehicle:this.vehicles.handleFor(found.entity,found.model)};
     }
    }
    if(riding&&ride.seat==='driver'&&ride.vehicle===task.vehicle)return {kind:'held',drive:this.startCarTask(handle,task,opcode,moreRoutePoints)};
    if(riding||!this.vehicles.entity(task.vehicle))return undefined;
    this.world.giveScriptPedOrder(entity,{kind:'enterCar',vehicle:task.vehicle,seat:'driver',seconds:Number.POSITIVE_INFINITY});
    return {kind:'board',vehicle:task.vehicle,then:task,fallback};
   }
  }
  const order=scriptedPedOrder(task,this.taskWorld(handle));
  if(!order)return undefined;
  if(riding)this.world.clearScriptRiderClip?.(entity);
  if(ride&&order.kind==='threatScanner'){
   this.world.giveScriptPedOrder(entity,order);
   return undefined;
  }
  // CTaskSimpleRunAnim keeps both seats and attachments: SMOKE3 plays TRAIN clips on the roof.
  if(ride&&order.kind==='playAnim'&&this.world.playScriptRiderClip){
   this.world.playScriptRiderClip(entity,{file:order.file,name:order.name,loop:order.loop,hold:order.keepLastFrame,seconds:order.seconds});
   return {kind:'seatClip'};
  }
  if(riding){
   if(order.kind==='standStill')return {kind:'wait',remaining:order.seconds};
   if(IN_SEAT_OVER_AT_ONCE.has(order.kind))return undefined;
   return this.leaveCar(handle,opcode,{immediately:true,then:task});
  }
  this.world.giveScriptPedOrder(entity,order);
  return {kind:'held'};
 }
 /** Each runner's task, a frame on: over when the ped no longer holds it, its wait is out, or the ped it waits for is
  * built. A task the browser cannot begin ends the runner, and the thread is told nothing (it has moved on). */
 private processRunners(dt:number){
  // A dead ped's tasks are flushed for CTaskComplexDie (a driver shot at the wheel: PreparePedVehicleForPedDeath leaves
  // his car with no mission, its brakes on), so its sequence goes no further.
  for(const handle of this.drivingTasks.keys())if(this.peds.exists(handle)&&this.peds.isDead(handle))this.dropRunner(handle);
  for(const [handle,r] of this.runners){
   if(!this.peds.exists(handle)){this.dropRunner(handle);continue;}
   if(this.peds.isDead(handle)){this.dropRunner(handle);continue;}
   try{
    const step=r.step,entity=this.peds.entity(handle);
    if(!step){this.advanceRunner(handle);continue;}
    switch(step.kind){
     case 'scriptedAttractor':
      if(entity===undefined||this.world.scriptPedHasOrder?.(entity))break;
      if(this.scriptAttractorUsers.get(step.slot)?.ped===handle)this.scriptAttractorUsers.delete(step.slot);
      this.advanceRunner(handle);
      break;
     case 'objectPickupBounds':r.step=this.dispatch(handle,{kind:'complexPickUpObject',object:step.object},r.opcode);if(!r.step)this.advanceRunner(handle);break;
     case 'objectPickup':{
      const objects=this.runtime.game.objects;if(entity===undefined||!objects.exists(step.object)){this.dropRunner(handle);if(entity!==undefined)this.world.clearScriptPedTasks(entity);break;}
      const object=objects.at(step.object);step.elapsed+=dt;
      if(step.stage==='approach'){
       if(step.elapsed>5){this.world.clearScriptPedTasks(entity);this.advanceRunner(handle);break;}
       if(this.world.scriptPedHasOrder?.(entity))break;
       const p=this.peds.positionOf(handle),dx=object.position.x-p.x,dy=object.position.y-p.y;
       this.world.giveScriptPedOrder(entity,{kind:'achieveHeading',degrees:Math.atan2(-dx,dy)*180/Math.PI});step.stage='turn';
      }else if(step.stage==='turn'){
       if(this.world.scriptPedHasOrder?.(entity))break;
       const lift=nativeObjectPickupLift(this.peds.positionOf(handle).z,Math.fround(object.position.z+step.plan.minZ));step.lift=lift;step.elapsed=0;step.stage='lift';object.usesCollision=false;
       // Hold the final association frame so the runner observes real completion, including script speed/time edits.
       this.world.giveScriptPedOrder(entity,{kind:'playAnim',file:'CARRY',name:lift.clip,loop:false,keepLastFrame:true,seconds:Infinity});
      }else{
       const lift=step.lift!,progress=this.world.scriptPedAnimProgress(entity,lift.clip),duration=this.world.scriptPedAnimTotalTime?.(entity,lift.clip);
       // The script-facing total-time host reports milliseconds; native pickup thresholds are seconds.
       if(progress!==undefined&&duration!==undefined&&progress*duration/1000>=lift.attachAt&&!step.attached){
        this.pickUpObject(handle,{kind:'pickUpObject',object:step.object,offset:step.plan.offset,bone:6,orientation:1,animationName:'',animationFile:'',time:0});step.attached=true;
       }
       if(progress!==undefined&&progress>=1&&step.attached){
        this.world.clearScriptPedTasks(entity);this.complexCarriers.set(handle,step.object);this.host('setScriptPedCarryPose','TASK_COMPLEX_PICKUP_OBJECT')(entity,'CRRY_PRTIAL');this.advanceRunner(handle);
       }else if(progress===undefined&&(!this.world.scriptPedHasOrder?.(entity)||step.elapsed>8)){
        this.dropRunner(handle);this.world.clearScriptPedTasks(entity);
       }
      }break;
     }
     case 'wait':{
      step.remaining-=dt;if(step.remaining>0)break;
      // A wait ahead of a task (a leave-car delay) goes on to it; else the task is over.
      const next=step.then&&this.dispatch(handle,step.then,r.opcode);if(next)r.step=next;else this.advanceRunner(handle);
      break;
     }
     case 'attachedDive':{
      if(entity===undefined)break;
      const ride=this.peds.rideOf(handle),desired=Math.atan2(step.direction.x,-step.direction.y),current=this.peds.headingOf(handle)*Math.PI/180+Math.PI;
      if(ride?.offset){
       const turned=achieveHeadingStep(current,desired,this.world.scriptPedHeadingRate?.(entity)??7.5,dt,2);
       this.peds.setHeading(handle,(turned.heading-Math.PI)*180/Math.PI);
       if(!turned.done)break;
       const origin=this.world.scriptPedPosition(entity),heading=(turned.heading-Math.PI)*180/Math.PI;
       // DettachPedFromEntity runs after AchieveHeading. The rebuilt walker is placed by its feet.
       this.peds.detachFromCar(handle,{...origin,z:origin.z-PED_ORIGIN_HEIGHT},ped=>this.world.setScriptPedHeading(ped,heading));
       r.step={kind:'settle',then:{kind:'diveAndGetUp',x:step.direction.x,y:step.direction.y,time:step.time}};
      }else{
       const next=this.dispatch(handle,{kind:'diveAndGetUp',x:step.direction.x,y:step.direction.y,time:step.time},r.opcode);if(next)r.step=next;else this.advanceRunner(handle);
      }
      break;
     }
     case 'seatClip':if(entity===undefined||!this.peds.rideOf(handle)||this.world.scriptRiderClipDone?.(entity)!==false)this.advanceRunner(handle);break;
     case 'seatShuffle':
      if(entity!==step.ped||this.peds.rideOf(handle)!==step.ride){this.dropRunner(handle);this.taskRecords.delete(handle);break;}
      if(step.task.running())break;
      step.task.cancel();this.finishSeatShuffle(handle,step.ride.vehicle,step.seat);this.advanceRunner(handle);
      break;
     case 'driveBy':
      if(!step.task.running()){step.task.cancel();this.advanceRunner(handle);}
      break;
     case 'slowing':{
      const ride=this.peds.rideOf(handle);
      if(ride&&ride!==step.ride){this.dropRunner(handle);this.taskRecords.delete(handle);}
      else if(!ride)this.advanceRunner(handle);
      else if(this.vehicleStill(step.ride.vehicle)){
       const next=this.leaveCar(handle,r.opcode,step.order);
       if(next)r.step=next;else this.advanceRunner(handle);
      }
      break;
     }
     case 'leavingCar':{
      const ride=this.peds.rideOf(handle);
      if(ride&&ride!==step.ride){this.dropRunner(handle);this.taskRecords.delete(handle);break;}
      if(step.exit.running())break;
      if(!ride)r.step={kind:'settle',then:step.then};
      else this.advanceRunner(handle);
      break;
     }
     case 'settle':
      if(entity===undefined)break;
      if(step.then){const next=this.dispatch(handle,step.then,r.opcode);if(next)r.step=next;else this.advanceRunner(handle);}
      else this.advanceRunner(handle);
      break;
     case 'board':{
      const ride=this.peds.rideOf(handle);
      if(ride&&!ride.offset&&ride.vehicle===step.vehicle&&ride.seat==='driver'){
       if(entity!==undefined){const next=this.dispatch(handle,step.then,r.opcode);if(next)r.step=next;else this.advanceRunner(handle);}
      }else if(entity!==undefined&&!ride&&!this.world.scriptPedHasOrder?.(entity)){
       const next=step.fallback&&this.dispatch(handle,step.fallback,r.opcode);
       if(next)r.step=next;else this.advanceRunner(handle);
      }
      break;
     }
     case 'held':
      if(step.drive?!step.drive.running():entity!==undefined&&this.world.scriptPedHasOrder&&!this.world.scriptPedHasOrder(entity)){
       const route=step.route,next=route&&route.next<route.task.route.length?this.dispatch(handle,{...route.task,from:route.next},r.opcode):undefined;
       if(next)r.step=next;else this.advanceRunner(handle);
      }
      break;
    }
   }catch(error){
    if(!(error instanceof UnsupportedScmCommand))throw error;
    this.dropRunner(handle);
    this.gaveUp.push({thread:'(sequence)',command:error.command,offset:error.offset,detail:error.message});
   }
  }
 }
 private readonly greetings=new Map<number,PartnerGreeting>();
 private stopGreeting(handle:number){
  const pair=this.greetings.get(handle);if(!pair)return;
  for(const ped of pair.peds)if(this.greetings.get(ped)===pair){
   this.greetings.delete(ped);const entity=this.peds.entity(ped);if(entity!==undefined)this.world.clearScriptPedTasks(entity);
   if(this.taskRecords.get(ped)?.opcode===0x823)this.taskRecords.delete(ped);
  }
 }
 private startGreeting(first:number,second:number,bias:number,style:number){
  if(first===PLAYER_PED_HANDLE||second===PLAYER_PED_HANDLE)throw new UnsupportedScmCommand(-1,0x823,'PLAYER_PARTNER_GREETING_NOT_PORTED');
  if(first===second)throw new UnsupportedScmCommand(-1,0x823,'SELF_PARTNER_GREETING_NOT_PORTED');
  const peds=[first,second] as const,entities=peds.map(ped=>this.livePed(ped));
  if(peds.some(ped=>!!this.peds.rideOf(ped)))throw new UnsupportedScmCommand(-1,0x823,'VEHICLE_OCCUPANT_PARTNER_GREETING_NOT_PORTED');
  this.host('scriptPedHasOrder','TASK_GREET_PARTNER');
  for(const ped of peds)this.clearTasks(ped,'TASK_GREET_PARTNER');
  const pair:PartnerGreeting={peds,bias,style,stage:'initial',elapsed:0,next:[0,0]};
  peds.forEach((ped,index)=>{this.greetings.set(ped,pair);this.world.giveScriptPedOrder(entities[index],{kind:'standStill',seconds:.05});this.recordTask(ped,0x823,false);});
 }
 private processGreetings(dt:number){
  for(const pair of new Set(this.greetings.values())){
   if(pair.peds.some(ped=>!this.peds.exists(ped)||this.peds.isDead(ped)||!!this.peds.rideOf(ped))){this.stopGreeting(pair.peds[0]);continue;}
   const entities=pair.peds.map(ped=>this.peds.entity(ped));if(entities.some(e=>e===undefined))continue;
   const busy=()=>entities.map(e=>!!this.world.scriptPedHasOrder?.(e));pair.elapsed+=dt;
   const order=(index:number,task:ScriptedPedOrder)=>this.world.giveScriptPedOrder(entities[index],task);
   if(pair.stage==='initial'){
    if(busy().some(Boolean))continue;
    pair.targets=nativeGreetingTargets(this.peds.positionOf(pair.peds[0]),this.peds.positionOf(pair.peds[1]),pair.bias);
    if(!pair.targets){this.stopGreeting(pair.peds[0]);continue;}
    pair.targets.forEach((target,index)=>order(index,{kind:'goToPoint',...target,moveState:4,radius:Math.fround(.1),moveStateRadius:0,seconds:Infinity}));pair.elapsed=0;pair.stage='approach';
   }else if(pair.stage==='approach'){
    // Native aborts on the 151st go-to AI call; this browser runs its pedestrian AI at thirty Hz.
    if(pair.elapsed>=151/30){this.stopGreeting(pair.peds[0]);continue;}
    if(busy().some(Boolean))continue;
    const positions=pair.peds.map(ped=>this.peds.positionOf(ped));positions.forEach((from,index)=>{const to=positions[1-index];order(index,{kind:'achieveHeading',degrees:Math.atan2(-(to.x-from.x),to.y-from.y)*180/Math.PI});});pair.stage='turn';
   }else if(pair.stage==='turn'){
    if(busy().some(Boolean))continue;
    pair.targets!.forEach((target,index)=>{const other=pair.targets![1-index];order(index,{kind:'slideToCoord',...target,degrees:Math.atan2(-(other.x-target.x),other.y-target.y)*180/Math.PI,speed:.1});});pair.stage='align';
   }else if(pair.stage==='align'){
    if(busy().some(Boolean))continue;
    pair.clips=nativeGreetingClips(pair.style);pair.post=[nativeGreetingPostlude(true,()=>this.randomSample16()),nativeGreetingPostlude(false,()=>this.randomSample16())];
    if(pair.clips){pair.clips.forEach((name,index)=>order(index,{kind:'playAnim',file:'GANGS',name,loop:false,keepLastFrame:true,seconds:Infinity}));pair.stage='greet';}
    else pair.stage='post';
   }else if(pair.stage==='greet'){
    const progress=pair.clips!.map((clip,index)=>this.world.scriptPedAnimProgress(entities[index],clip));
    if(progress.every(p=>p!==undefined&&p>=1)){entities.forEach(e=>this.world.clearScriptPedTasks(e));pair.stage='post';}
    else if(progress.some((p,index)=>p===undefined&&!this.world.scriptPedHasOrder?.(entities[index])))this.stopGreeting(pair.peds[0]);
   }else{
    const occupied=busy();for(let index=0;index<2;index++){if(occupied[index])continue;const next=pair.post![index][pair.next[index]];if(next){pair.next[index]++;order(index,next);}}
    if(pair.next.every((next,index)=>next>=pair.post![index].length)&&busy().every(b=>!b))this.stopGreeting(pair.peds[0]);
   }
  }
 }
 /** A script driver's car stops its CCarAI mission when the driver's task goes. */
 private stopDriving(handle:number,clearCruise=false){
  const ride=this.peds.rideOf(handle);if(!ride||ride.offset||ride.seat!=='driver')return;
  const car=this.vehicles.entity(ride.vehicle);if(!car)return;
  this.world.stopScriptVehicle?.(car,true);
  if(clearCruise){
   this.world.stopScriptVehicle?.(car);
   this.world.setScriptVehicleAutopilot(car,'cruiseSpeed',0);
  }
 }
 /** The script car a driving task names, which the ped must already be at the wheel of. */
 private driverCar(handle:number,vehicle:number,opcode:number){
  this.livePed(handle);
  const ride=this.peds.rideOf(handle);
  if(!ride||ride.offset||ride.seat!=='driver'||ride.vehicle!==vehicle)throw new UnsupportedScmCommand(-1,opcode,'A_DRIVER_NOT_AT_THE_WHEEL',`ped ${handle}`);
  return this.liveVehicle(vehicle);
 }
 /** The player's ped runs only the tasks PlayerScriptTasks knows; any other gives the thread up. */
 private givePlayer(orders:readonly ScriptedPedOrder[],repeat:boolean,opcode:number,sequence=false,start=0){
  const other=orders.find(order=>!PlayerScriptTasks.runs(order));
  if(other)throw new UnsupportedScmCommand(-1,opcode,'A_PLAYER_TASK_THE_BROWSER_DOES_NOT_RUN',other.kind);
  if(this.host('givePlayerOrders','A_PLAYER_TASK')(orders,repeat,sequence,start)===false)return;
  this.recordTask(PLAYER_PED_HANDLE,opcode,false);
 }
 private clearTasks(handle:number,command:string,scriptName?:string){
  this.mapAttractorUses.delete(handle);
  if(handle===PLAYER_PED_HANDLE)this.host('clearPlayerTasks',command)(command==='CLEAR_CHAR_TASKS_IMMEDIATELY',scriptName);
  else{this.dropRunner(handle);const ped=this.livePed(handle);this.world.clearScriptPedDriveBy?.(ped);this.world.clearScriptRiderClip?.(ped);this.world.clearScriptPedTasks(ped);}
  this.taskRecords.delete(handle);
 }
 /** CVehicleModelInfo::ms_compsToUse, until a script vehicle with extras takes it. */
 private componentsToUse?:{slots?:VehicleExtraSlots;spawn?:Promise<void>};
 private spawnMissionVehicle(model:number|string,position:{x:number;y:number;z:number},heading:number,extras?:typeof this.componentsToUse){
  const game=this.runtime.game,pending=game.customPlates.get(model),plate=pending?.text===undefined?undefined:pending;
  if(!extras&&!plate)return this.world.spawnScriptVehicle(model,position,heading);
  const takeExtras=extras?()=>{
   const slots=extras.slots;extras.slots=undefined;
   if(this.componentsToUse===extras)this.componentsToUse=undefined;
   return slots;
  }:undefined;
  const spawn=()=>plate
   ?this.world.spawnScriptVehicle(model,position,heading,takeExtras,()=>game.takeCustomPlate(model,plate))
   :this.world.spawnScriptVehicle(model,position,heading,takeExtras);
  const prior=[extras?.spawn,plate?.spawn].filter((task):task is Promise<void>=>task!==undefined);
  const vehicle=prior.length?Promise.all(prior).then(spawn):spawn();
  const tail=vehicle.then(()=>undefined,()=>undefined);
  if(extras)extras.spawn=tail;
  if(plate){plate.spawn=tail;void tail.then(()=>{if(plate.spawn===tail)plate.spawn=undefined;});}
  return vehicle;
 }
 /** GetPedOrItsVehicle for a touching question: the vehicle a ped sits in (not one it is only held on), else the ped. */
 private touchEntityOfPed(handle:number):ScmTouchEntity{
  if(handle===PLAYER_PED_HANDLE){const car=this.world.playerPed().vehicle?this.world.playerVehicleEntity?.():undefined;return car!==undefined?{kind:'vehicle',entity:car}:{kind:'player'};}
  const ride=this.peds.rideOf(handle);
  if(ride&&!ride.offset)return {kind:'vehicle',entity:this.liveVehicle(ride.vehicle)};
  return {kind:'ped',entity:this.livePed(handle)};
 }
 /** CWorld::FindGroundZForCoord: straight down from z = 1000, and 20 where the world has no ground under the point. */
 private scriptTextWidth(text:string,command:string){try{return nativeScriptTextWidth(gxtControlKeyText(text),this.runtime.game.introText.pending);}catch(error){throw new UnsupportedScmCommand(-1,command==='GET_STRING_WIDTH'?0x9fd:0xa08,command,String(error));}}
 private findGroundZForCoord(x:number,y:number){return this.world.groundLevel(x,y,1000)??20;}
 private scriptTeleportPosition(x:number,y:number,z:number,footOffset=0):ScriptPedPlacement{
  // Resolve PutToGroundIfTooLow before converting the script height to feet. If collision is missing,
  // keep the conversion for the deferred lookup after the browser streams the scene.
  if(z<=-100){
   const ground=this.world.groundLevel(x,y,1000);
   return ground===undefined?{x,y,z:20+footOffset,groundPending:{x,z:-y,offset:footOffset}}:{x,y,z:ground+footOffset};
  }
  return {x,y,z:z+footOffset};
 }
 /** The iOS 0x0972 handler (0x1002031d0) passes warpGroup=true and offset=false to SetCharCoordinates.
  * That helper (0x1001d18d0) always applies a seated vehicle's base offset. */
 private setScriptCharacterCoordinates(handle:number,x:number,y:number,z:number,command:CharCoordinateCommand){
  const player=handle===PLAYER_PED_HANDLE;
  if(!player&&!this.peds.exists(handle))return;
  const ride=player?undefined:this.peds.rideOf(handle);
  const vehicle=ride&&!ride.offset?ride.vehicle:undefined;
  const playerVehicle=player||vehicle!==undefined?this.world.playerPed().vehicle:undefined;
  const onFoot=player?!playerVehicle:vehicle===undefined;
  const footOffset=onFoot&&command==='SET_CHAR_COORDINATES_NO_OFFSET'?-PED_ORIGIN_HEIGHT:0;
  const at=this.scriptTeleportPosition(x,y,z,footOffset);
  if(footOffset)at.recoverFromOverlap=true;

  if(player||vehicle!==undefined&&playerVehicle&&this.playerCarHandle(playerVehicle)===vehicle){
   if(!this.host('teleportPlayer',command)(at))
    throw new UnsupportedScmCommand(-1,0,command,'could not teleport the player or occupied vehicle');
  }else if(vehicle!==undefined){
   this.setScriptCarCoords(vehicle,at,true,'seated-character');
  }else{
   this.peds.setPosition(handle,at,PED_ORIGIN_HEIGHT);
  }

  if(command==='SET_CHAR_COORDINATES_DONT_WARP_GANG'||!onFoot)return;
  const group=player?this.groups.get(PLAYER_GROUP_HANDLE):[...this.groups.values()].find(group=>group.isLeader(handle));
  if(!group)return;
  for(let slot=0;slot<LEADER_MEM_ID;slot++){
   const follower=group.memberAt(slot);
   if(follower===undefined||follower===PLAYER_PED_HANDLE||!this.peds.exists(follower)||this.peds.isDead(follower))continue;
   const ride=this.peds.rideOf(follower);if(ride&&!ride.offset)continue;
   const [ox,oy]=GROUP_TELEPORT_OFFSETS[slot];
   this.peds.setPosition(follower,{...at,x:x+ox,y:y+oy},PED_ORIGIN_HEIGHT);
  }
 }
 /** The handle for the vehicle the player is in, nothing on foot. Every vehicle in CPools has a handle, so a street car
  * the player took gets one the first time a script asks (STORE_CAR_CHAR_IS_IN_NO_SAVE, GET_CAR_CHAR_IS_USING), and
  * keeps naming that car after he leaves it: the script can then seat its peds in it, warp it, or ask after it.
  * PLAYER_VEHICLE_HANDLE is left for a vehicle the host cannot hand over or whose model it does not know. */
 private playerPassengerOfVehicle(handle:number,seat?:number){
  const ride=this.world.playerPed?.()?.vehicle;
  return !!ride?.passenger&&(seat===undefined||ride.passengerSeat===seat)&&this.playerCarHandle()===handle;
 }
 private entryTarget(handle:number){
  const ped=handle===PLAYER_PED_HANDLE?undefined:this.peds.entity(handle);
  if(handle!==PLAYER_PED_HANDLE&&ped===undefined)return;
  const target=this.world.entryTarget?.(ped);
  if(target&&'handle' in target&&!this.vehicleByHandle(target.handle))return;
  return target;
 }
 private playerCarHandle(vehicle=this.world.playerPed().vehicle){
  if(!vehicle)return undefined;
  const entity=this.world.playerVehicleEntity?.();if(entity===undefined)return PLAYER_VEHICLE_HANDLE;
  return this.vehicles.handleOf(entity)??(vehicle.model!==undefined?this.vehicles.handleFor(entity,vehicle.model):PLAYER_VEHICLE_HANDLE);
 }
 /** The driver seat supplies both GET_DRIVER_OF_CAR and the stuck-car check. */
 private scriptVehicleDriver(handle:number){
  const ride=this.world.playerPed().vehicle;
  if(handle===PLAYER_VEHICLE_HANDLE){
   if(!ride)return -1;
   if(!ride.passenger)return PLAYER_PED_HANDLE;
   const vehicle=this.world.playerVehicleEntity?.();
   if(vehicle!==undefined)handle=this.vehicles.handleOf(vehicle)??handle;
  }else if(ride&&!ride.passenger&&this.playerCarHandle(ride)===handle){
   return PLAYER_PED_HANDLE;
  }
  return this.peds.driverOf(handle)??-1;
 }
 private driverReference(handle:number){
  const known=this.scriptVehicleDriver(handle);
  if(known!==-1)return known;
  const car=this.vehicleByHandle(handle);
  if(car===undefined)return -1;
  const driver=this.world.scriptVehicleDriverPed?.(car);
  if(!driver)return -1;
  const vehicle=this.vehicles.handleOf(car)??handle;
  return this.peds.borrowDriver(driver.ped,driver.pedType,driver.model,vehicle);
 }
 /** The group button's recruit (MakeThisPedJoinOurGroup, iOS 0x100365934): a script ped leaves any group it was in,
  * takes CTaskComplexBeInGroup through a script-command event in TASK_PRIMARY_PRIMARY, which ends whatever script task it
  * had (SWEET7's two Families stop smoking and get in the car), and joins the player's group, where IS_GROUP_MEMBER and
  * GET_GROUP_SIZE find it. A street ped has no script handle; only the browser's group holds it. */
 playerRecruited(entity:unknown){
  const handle=this.peds.handleOf(entity);if(handle===undefined)return;
  for(const [key,group] of this.groups)if(key!==PLAYER_GROUP_HANDLE&&group.isFollower(handle))group.removeMember(handle);
  this.clearTasks(handle,'MakeThisPedJoinOurGroup');
  this.groups.get(PLAYER_GROUP_HANDLE)?.addFollower(handle);
 }
 /** The player's own bDoesntListenToPlayerGroupCommands, the other way round. */
 playerListensToGroupCommands=true;
 /** What a car handle names: the player's own car for PLAYER_VEHICLE_HANDLE, a script car the browser built, or nothing. */
 /** A car by handle once it is built: the player's own at once, a script car when its making settles. */
 private async vehicleOrPlayer(handle:number):Promise<unknown>{return handle===PLAYER_VEHICLE_HANDLE?this.world.playerVehicleEntity?.():this.vehicles.whenSettled(handle);}
 vehicleByHandle(handle:number):unknown{return handle===PLAYER_VEHICLE_HANDLE?this.world.playerVehicleEntity?.():this.vehicles.entity(handle);}
 /** What a ped handle names: the player, the browser's ped behind a live script handle, or nothing. */
 pedByHandle(handle:number):unknown{return handle===PLAYER_PED_HANDLE?'player':this.peds.exists(handle)?this.peds.entity(handle):undefined;}
 private pedMatrixOf(handle:number){
  if(handle===PLAYER_PED_HANDLE){
   const player=this.world.playerPed(),matrix=player.matrix;if(matrix)return matrix;
   if(player.heading===undefined)throw new UnsupportedScmCommand(-1,0,'GET_OFFSET_FROM_CHAR_IN_WORLD_COORDS','player heading');
   return {...headingFrame(player.heading*Math.PI/180),position:player.position};
  }
  const ped=this.peds.entity(handle),matrix=ped!==undefined?this.world.scriptPedMatrix?.(ped):undefined;if(matrix)return matrix;
  return {...headingFrame(this.peds.headingOf(handle)*Math.PI/180),position:this.ridingIn(handle)??this.peds.positionOf(handle)};
 }
 /** AITarget uses the entity matrix, not GET_CHAR_COORDINATES' vehicle centre. */
 driveByTarget({kind,handle,offset:{x,y,z}}:DriveByEntityTarget){
  const isPed=kind==='ped',targetIsPlayer=isPed&&handle===PLAYER_PED_HANDLE;
  const entity=isPed?this.pedByHandle(handle):this.vehicleByHandle(handle);
  if(entity===undefined){
   const pool=isPed?this.peds:this.vehicles;
   return pool.exists(handle)&&!pool.settledFor(handle)?undefined:null;
  }
  const {position:p,right:r,forward:f,up:u}=isPed?this.pedMatrixOf(handle):this.vehicleMatrixOf(handle);
  const ride=isPed&&handle!==PLAYER_PED_HANDLE?this.peds.rideOf(handle):undefined;
  const vehicle=!isPed?entity:handle===PLAYER_PED_HANDLE
   ?(this.world.playerPed().vehicle?this.world.playerVehicleEntity?.():undefined)??this.world.playerAttachedVehicle?.()
   :ride&&this.vehicleByHandle(ride.vehicle);
  return {
   position:{x:p.x+r.x*x+f.x*y+u.x*z,y:p.z+r.z*x+f.z*y+u.z*z,z:-(p.y+r.y*x+f.y*y+u.y*z)},
   health:isPed?(handle===PLAYER_PED_HANDLE?this.world.playerPed().health:this.peds.healthOf(handle)):this.world.scriptVehicleHealth(entity),
   vehicle,targetIsPlayer,
  };
 }
 /** Where the peds a task names stand: the ped itself, a script ped, or the player (whose handle is no pool ped). */
 private taskWorld(handle:number){
  return {
   isPlayer:handle===PLAYER_PED_HANDLE,
   self:()=>handle===PLAYER_PED_HANDLE?{...this.world.playerPed().position}:this.peds.positionOf(handle),
   ped:(other:number)=>other===PLAYER_PED_HANDLE?{...this.world.playerPed().position}:this.peds.exists(other)?this.peds.positionOf(other):undefined,
   decisionMaker:(dm:number)=>this.runtime.game.decisionMakers.actualIndex(dm),
   objectPosition:(object:number)=>this.runtime.game.objects.exists(object)?{...this.runtime.game.objects.at(object).position}:undefined,
   vehiclePosition:(vehicle:number)=>vehicle===PLAYER_VEHICLE_HANDLE||!this.vehicles.exists(vehicle)||!this.vehicles.entity(vehicle)?undefined:this.vehicles.positionOf(vehicle),
   // A car the script made and the browser has built; the player's own car is not one a script ped can board yet.
   vehicle:(vehicle:number)=>vehicle!==PLAYER_VEHICLE_HANDLE&&this.vehicles.exists(vehicle)&&!!this.vehicles.entity(vehicle),
  };
 }
 /** An optional host method, or the command gives up on a host that has none. */
 /** CAutomobile::ProcessPedInVehicleBuoyancy for the script's seated peds: in a drowning car that is not watertight
  * each takes WEAPON_DROWNING at a health point a 50th of a second (the damage calculator's CTimer::GetTimeStep). */
 private drownRiders(timeStepMs:number){
  const drowns=this.world.scriptVehicleDrownsOccupants;if(!drowns)return;
  for(const handle of this.peds.handles){
   const ride=this.peds.rideOf(handle);if(!ride||ride.offset||!this.vehicles.exists(ride.vehicle))continue;
   const car=this.vehicles.entity(ride.vehicle);
   if(car&&(this.peds.healthOf(handle)??0)>0&&drowns.call(this.world,car))this.peds.drownInVehicle(handle,timeStepMs/20);
  }
 }
 /** The iOS 0363 handler writes bIsVisible and bUsesCollision together (entity flag mask 0x81). */
 private closestObjectOfTypeFlag(x:number,y:number,z:number,radius:number,model:number|string,flag:'visibilityAndCollision'|'collision',state:boolean){
  if(z<=-100)z=this.findGroundZForCoord(x,y);
  const objects=this.runtime.game.objects;
  const mapModel=typeof model==='string'?model.toLowerCase():model;
  const targetId=typeof mapModel==='number'?mapModel:this.world.modelIndex?.(mapModel);
  type Candidate=Omit<ObjectSearchPlacement,'key'>&{key?:string;object?:ScmObject};
  const scripted:Candidate[]=[],adopted=new Map<string,ScmObject>();
  for(const object of objects.all){
   if(object.interiorFixture)continue;
   const objectModel=typeof object.model==='string'?object.model.toLowerCase():object.model;
   if(objectModel!==mapModel&&(targetId===undefined||targetId<0||
    (typeof objectModel==='number'?objectModel:this.world.modelIndex?.(objectModel))!==targetId))continue;
   if(object.worldPlacement)adopted.set(object.worldPlacement,object);
   else scripted.push({kind:'object',position:object.position,object});
  }
  const candidates:Candidate[]=[],point={x,y,z};
  for(const placement of this.world.objectSearchPlacements?.(mapModel,point,radius)??[]){
   const object=adopted.get(placement.key);
   if(object&&placement.kind!=='lod')candidates.push({...placement,kind:'object',object});
   else candidates.push(placement);
  }
  const best=closestObjectInRange(candidates.concat(scripted),point,radius,flag==='visibilityAndCollision');
  if(best?.object){
   if(flag==='visibilityAndCollision')best.object.visible=state;
   objects.setUsesCollision(best.object.handle,state);
  }
  if(best?.key!==undefined)this.world.setWorldObjectFlag?.(best.key,flag,state);
 }
 /** DRAW_CORONA's registrations since the host last took them: the host registers each with CCoronas that frame. */
 private coronaQueue:{id:number;position:[number,number,number];size:number;color:[number,number,number];coronaType:number;flareType:number;range?:number;pullTowardsCamera?:number}[]=[];
 takeScriptCoronas(){const out=this.coronaQueue;this.coronaQueue=[];return out;}
 private scriptShadows=new NativeScriptShadowQueue();
 private parkingNodes=new NativeParkingNodeSearch();
 takeScriptShadows(){return this.scriptShadows.take();}
 /** The point lights DRAW_LIGHT_WITH_RANGE asked for since the last frame took them. */
 private lightQueue:{position:[number,number,number];radius:number;color:[number,number,number]}[]=[];
 takeScriptLights(){const out=this.lightQueue;this.lightQueue=[];return out;}
 private vehicleUpgradeId(model:number|string){
  return typeof model==='number'?model:this.world.vehicleUpgradeTables?.()?.upgradeId(model);
 }
 private vehicleModelType(model:number|string,command:string){
  const type=this.host('vehicleModelType',command)(model);
  if(type===null)throw new ScmEntityPending('the vehicle catalog');
  return type;
 }
 private host<K extends keyof ScmMissionWorld>(name:K,command:string):NonNullable<ScmMissionWorld[K]>{
  const method=this.world[name];
  if(typeof method!=='function')throw new UnsupportedScmCommand(-1,0,command,'no host');
  return (method as (...args:never[])=>unknown).bind(this.world) as NonNullable<ScmMissionWorld[K]>;
 }
 /** The CAutomobile behind a car handle, when the host has one. */
 private carComponents(handle:number){return this.world.scriptCarComponents?.(this.liveVehicle(handle));}
 /** Raw CAR_GOTO_COORDINATES variants resolve the destination before joining the roads, unlike the ped task. */
 private gotoScriptCarCoords(handle:number,x:number,y:number,z:number,command:'CAR_GOTO_COORDINATES'|'CAR_GOTO_COORDINATES_ACCURATE'|'CAR_GOTO_COORDINATES_RACING'){
  const car=this.liveVehicle(handle),fields=this.world.scriptVehicleAutopilotFields?.(car)??{};
  const height=(z<=-100?this.findGroundZForCoord(x,y):z)+(this.world.scriptVehicleBaseOffset?.(car)??0);
  const cruise=Math.max(1,fields.cruiseSpeed??CREATED_CRUISE_SPEED);
  this.host('driveScriptVehicleTo',command)(car,{x,y,z:height},{
   cruise,style:fields.drivingStyle??0,accurate:command==='CAR_GOTO_COORDINATES_ACCURATE',straight:false,
   racing:command==='CAR_GOTO_COORDINATES_RACING'?'orStraight':undefined,
  });
  const engine=car as {engineRunning?:boolean;engineBroken?:boolean};
  if('engineRunning' in engine)engine.engineRunning=!engine.engineBroken;
  this.world.setScriptVehicleAutopilot(car,'cruiseSpeed',cruise);
 }
 /** CCarCtrl::SetCoordsOfScriptCar (iOS 0x1001924a4) clears the stuck flag before teleporting and rejoins the car to
  * its route. SetCharCoordinates uses the same model lift and space clearing when it teleports a seated ped's car. */
 private setScriptCarCoords(handle:number,destination:ScriptGroundPosition,addOffset:boolean,placement:'car'|'seated-character'='car'){
  const {x,y,z,groundPending}=destination;
  const car=handle===PLAYER_VEHICLE_HANDLE?this.liveVehicle(handle):this.vehicles.entity(handle);
  const playerHeading=handle===PLAYER_VEHICLE_HANDLE?this.playerPose(handle).heading:undefined;
  const baseOffset=addOffset&&car!==undefined?this.world.scriptVehicleBaseOffset?.(car)??0:0;
  const rejoinRoads=placement==='car';
  if(rejoinRoads){
   const checks=this.runtime.game.stuckCars;
   checks.clearStuckFlag(handle);
   if(handle===PLAYER_VEHICLE_HANDLE){
    const pooledHandle=this.vehicles.handleOf(car);
    if(pooledHandle!==undefined)checks.clearStuckFlag(pooledHandle);
   }
  }
  const at:ScriptVehiclePlacement={x,y,z:z+baseOffset};
  if(groundPending)at.ground={lookup:groundPending,baseOffset,rejoinRoads};
  if(playerHeading!==undefined)this.world.placeScriptVehicle(car,at,playerHeading);
  else this.vehicles.setPosition(handle,at,addOffset&&car===undefined?arrived=>this.world.scriptVehicleBaseOffset?.(arrived)??0:undefined);
  if(car!==undefined&&!groundPending){this.world.clearSpaceForScriptVehicle?.(car);if(rejoinRoads)this.world.rejoinScriptVehicleRoads?.(car);}
 }
 /** An escort mission on a car: the target from a vehicle handle; with none, UpdateCarAI finds no target and the
  * mission ends. */
 private escortCar(handle:number,target:number,side:EscortSide){
  const car=this.liveVehicle(handle),leader=this.vehicleIfPresent(target),command='SET_CAR_ESCORT_CAR_'+side.toUpperCase();
  if(!this.host('scriptVehicleEscortCar',command)(car,leader,side))
   throw new UnsupportedScmCommand(-1,0,command,'not a car the browser drives');
 }
 /** A valid handle waiting on streaming holds the opcode. A removed or empty handle supplies a null target. */
 private vehicleIfPresent(handle:number){
  if(handle===PLAYER_VEHICLE_HANDLE)return this.world.playerVehicleEntity?.();
  if(this.vehicles.exists(handle))return this.liveVehicle(handle);
 }
 /** A vehicle that can tow or be towed (WorldCar), or none for a handle to nothing or another kind of vehicle. */
 private towVehicle(handle:number){
  if(handle<0||!this.vehicles.exists(handle))return undefined;
  const car=this.liveVehicle(handle) as Partial<TowVehicle>;
  return typeof car.setTowLink==='function'?car as TowVehicle:undefined;
 }
 private liveVehicle(handle:number){
  // The player's own car is not one the script made: the host hands it over while the player drives it.
  const car=handle===PLAYER_VEHICLE_HANDLE?this.world.playerVehicleEntity?.():this.vehicles.entity(handle);
  if(!car&&handle!==PLAYER_VEHICLE_HANDLE&&this.vehicles.exists(handle)&&!this.vehicles.settledFor(handle))throw new ScmEntityPending(`vehicle ${handle}`);
  if(!car)throw new UnsupportedScmCommand(-1,0,'A_VEHICLE_THE_BROWSER_DOES_NOT_HOLD',`vehicle ${handle}`);
  return car;
 }
 /** FindNthNodeClosestToCoors over the loaded car nodes, then FindNodeCoorsForScript and
  * FindNodeOrientationForCarPlacement for the node found. */
 private scriptCarNode(point:{x:number;y:number;z:number},nth:number,ignoreDisabled:boolean){
  const areas=this.world.carPathAreas?.();if(!areas)return undefined;
  const node=findNthNodeClosestToCoors(areas,point,nth,{kind:'vehicle',maxDistance:999999.9,ignoreDisabled});
  return node&&{...findNodeCoorsForScript(areas,node),heading:findNodeOrientationForCarPlacement(areas,node)};
 }
 /** Where a REPORT_MISSION_AUDIO_EVENT_AT_CHAR, _AT_CAR or _AT_OBJECT is heard: the entity's position (native), while
  * it exists. */
 /** For a reported ped, whether it is the player: its sounds are the player's ped audio entity's. */
 audioPed(kind:string,handle:number):'player'|'other'|undefined{return kind!=='ped'?undefined:handle===PLAYER_PED_HANDLE?'player':'other';}
 audioEntityPosition(kind:string,handle:number):{x:number;y:number;z:number}|undefined{
  try{
   if(kind==='ped')return handle===PLAYER_PED_HANDLE?{...this.world.playerPed().position}:this.peds.exists(handle)?this.ridingIn(handle)??this.peds.positionOf(handle):undefined;
   if(kind==='vehicle')return handle===PLAYER_VEHICLE_HANDLE?{...this.playerPose(handle).position}:this.vehicles.exists(handle)?this.vehicles.positionOf(handle):undefined;
   if(kind==='object')return this.runtime.game.objects.exists(handle)?{...this.runtime.game.objects.at(handle).position}:undefined;
  }catch{/* Gone. */}
  return undefined;
 }
 /** Where a ped that rides in a car is, which is where the car is. */
 /** CTheScripts::ProcessAllSearchLights, then the ground spot RenderAllSearchLights has CHeli::SearchLightCone find for
  * each script searchlight, once a frame (`frames` of them). The bulb and its housing are turned to face the target
  * (RotateX by its pitch, RotateZ by its heading, both moved to the bulb), and the beam starts at the origin offset on
  * the vehicle or bulb it hangs from. `lineOfSight` strikes buildings only (native). Returns what to draw. */
 stepSearchlights(frames:number,lineOfSight:(from:{x:number;y:number;z:number},to:{x:number;y:number;z:number})=>{x:number;y:number;z:number}|undefined){
  const lights=this.runtime.game.searchlights,objects=this.runtime.game.objects;
  const positionOf=(e:SearchlightEntity)=>e.kind==='object'?(objects.exists(e.handle)?{...objects.at(e.handle).position}:undefined)
   :e.kind==='ped'?this.scriptEntityPosition(e.handle,-1)():this.scriptEntityPosition(-1,e.handle)();
  lights.process(positionOf,frames);
  const drawn:{origin:{x:number;y:number;z:number};cone:ReturnType<typeof searchlightCone>;ground:boolean}[]=[];
  for(const light of lights.lights){
   if(!light.used)continue;
   const bulb=light.bulb!==undefined&&objects.exists(light.bulb)?light.bulb:undefined;
   if(bulb!==undefined){
    const at={...objects.at(bulb).position},d={x:light.target.x-at.x,y:light.target.y-at.y,z:light.target.z-at.z},l=Math.hypot(d.x,d.y,d.z)||1;
    const yaw=Math.atan2(-d.x/l,d.y/l),pitch=Math.atan2(d.z/l,Math.hypot(d.x,d.y)/l),cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
    const matrix={right:{x:cy,y:sy,z:0},forward:{x:-cp*sy,y:cp*cy,z:sp},up:{x:sp*sy,y:-sp*cy,z:cp}};
    for(const part of [bulb,light.housing])if(part!==undefined&&objects.exists(part)){const o=objects.at(part);o.matrix={right:{...matrix.right},forward:{...matrix.forward},up:{...matrix.up}};o.heading=yaw;o.position={...at};}
   }
   let origin={...light.origin};
   const frame=light.attached?.kind==='vehicle'&&this.vehicles.exists(light.attached.handle)&&this.vehicles.entity(light.attached.handle)?this.vehicleMatrixOf(light.attached.handle)
    :bulb!==undefined?objects.matrix(bulb):undefined;
   if(frame){const o=light.origin;origin={x:frame.right.x*o.x+frame.forward.x*o.y+frame.up.x*o.z+frame.position.x,y:frame.right.y*o.x+frame.forward.y*o.y+frame.up.y*o.z+frame.position.y,z:frame.right.z*o.x+frame.forward.z*o.y+frame.up.z*o.z+frame.position.z};}
   const cone=searchlightCone(origin,light.target,light.targetRadius,light.baseRadius,lineOfSight);
   light.spot=cone.spot;light.axisA=cone.axisA;light.axisB=cone.axisB;
   drawn.push({origin,cone,ground:light.enableShadow});
  }
  return drawn;
 }
 /** A script's ped, or with none (-1) its vehicle, as a position to fly to each step (native), or nothing once gone. */
 private scriptEntityPosition(ped:number,vehicle:number):()=>{x:number;y:number;z:number}|undefined{
  if(ped!==-1)return ()=>ped===PLAYER_PED_HANDLE?this.world.playerPed().position:this.peds.exists(ped)?this.ridingIn(ped)??this.peds.positionOf(ped):undefined;
  return ()=>vehicle===PLAYER_VEHICLE_HANDLE?this.playerPose(vehicle).position:this.vehicles.exists(vehicle)&&this.vehicles.entity(vehicle)?this.vehicles.positionOf(vehicle):undefined;
 }
 private ridingIn(handle:number){
  const ride=this.peds.rideOf(handle);
  return ride&&this.vehicles.exists(ride.vehicle)?ride.offset?this.peds.positionOf(handle):this.vehicles.positionOf(ride.vehicle):undefined;
 }
 /** The group a command names, made on demand so a script that sets a group it never created still works the
  * way CPedGroups' own array does, where every slot is a group already. */
 private group(handle:number){
  let group=this.groups.get(handle);
  if(!group){group=new NativePedGroup();this.groups.set(handle,group);}
  return group;
 }
 /** Peds hold the table's slot. An edit belongs to the particular maker loaded there. */
 decisionMaker(slot:number):DecisionMaker|undefined{
  const maker=this.runtime.game.decisionMakers.atIndex(slot),editable=this.scriptDecisions.get(slot);
  if(editable&&editable.maker===maker)return editable.rows;
  return maker?.file?this.world.decisionMakerFile?.(maker.file):undefined;
 }
 /** Some depots publish only the default decision files. Android 2.11.311's
  * m_norm and m_tough both answer event 36 on foot with a kill task.
  * Never replace a published table or a script edit with that fallback. */
 scriptDecisionFallback(slot:number,event:number,relationship:number){
  const maker=this.runtime.game.decisionMakers.atIndex(slot);
  if(!maker||maker.group||this.decisionMaker(slot))return undefined;
  if(maker.file!=='m_norm.ped'&&maker.file!=='m_tough.ped')return;
  if(event===PED_EVENT.acquaintancePedHate)return PED_TASK.killPedOnFoot;
  // In m_tough, hearing a friendly shot only prompts a glance, never flight.
  if(maker.file==='m_tough.ped'){
   const threat=relationship===PED_RELATIONSHIP.threat;
   if(event===PED_EVENT.shotFired)return threat?PED_TASK.killPedOnFoot:PED_TASK.none;
   if(threat&&(event===PED_EVENT.gunAimedAt||event===PED_EVENT.damage))return PED_TASK.killPedOnFoot;
  }
 }
 /** Give the script its own rows once it needs to change the table. */
 private decisionsFor(decisionMaker:number){
  const slot=ScmDecisionMakers.indexOf(decisionMaker);
  const maker=this.runtime.game.decisionMakers.atIndex(slot),editable=this.scriptDecisions.get(slot);
  if(editable&&editable.maker===maker)return editable.rows;
  const rows=new Map<number,DecisionChoice[]>();
  const template=maker?.file?this.world.decisionMakerFile?.(maker.file):undefined;
  if(template)for(const [event,choices] of template)rows.set(event,[...choices]);
  this.scriptDecisions.set(slot,{maker,rows});
  return rows;
 }
 private addDecision(decisionMaker:number,event:number,taskId:number,
  chances:{respect:number;hate:number;like:number;dislike:number},inCar:boolean,onFoot:boolean){
  const rows=this.decisionsFor(decisionMaker);
  let choices=rows.get(event);
  if(!choices){choices=[];rows.set(event,choices);}
  // A row holds six; the seventh has nowhere to go, as the file's own row would have none.
  if(choices.length>=MAX_DECISION_CHOICES)return;
  choices.push({task:taskId,chances:[chances.respect,chances.hate,chances.like,chances.dislike],
   inVehicle:inCar,onFoot});
 }
 /* An attached object goes where the thing it hangs from goes. CEntity keeps the offset in the host's own
  * axes, so the world point is the host's position plus its right, forward and up scaled by the offset; a car
  * gives all three through its matrix, and a ped, which only turns about the up axis, gives them from its
  * heading. A host that has gone leaves the object where it last was rather than dragging it to nowhere. */
 /** The same again just before the frame is drawn: the script steps after the world's physics, and an object hung from
  * the moving player (player_parachute's canopy) would otherwise be drawn where he was a frame before, as CPhysical's
  * PositionAttachedEntity has it follow its host within the world's own process. */
 refreshAttachments(){this.followAttachments();}
 private ropeHost?:ScmRopes;
 /** CRopes: the cranes' ropes and their hooks, on the script's objects. */
 get ropes(){
  return this.ropeHost??=new ScmRopes(this.runtime.game.objects,{
   cameraPosition:()=>this.world.cameraSource(),
   groundBelow:p=>this.world.groundLevel(p.x,p.y,p.z),
   objectBounds:model=>this.world.objectModelBounds?.(model),
   winchSound:holder=>{if(holder?.kind==='object')this.runtime.game.missionAudio.report(104,{kind:'object',handle:holder.handle});},
   vehicleCandidates:(point,radius)=>this.world.ropeVehicleCandidates?.(point,radius)??[],
   vehicleHandle:(entity,model)=>this.vehicles.handleFor(entity as never,model),
   vehicle:handle=>{const car=this.vehicles.exists(handle)?this.vehicles.entity(handle):undefined;return car?this.world.ropeVehicleBody?.(car):undefined;},
   vehicleCarried:(handle,carried)=>{const car=this.vehicles.exists(handle)?this.vehicles.entity(handle):undefined;if(car)this.world.scriptVehicleCarriedByRope?.(car,carried);},
  });
 }
 /** CObject::ProcessControlLogic's ropes for the crane arms, then CRopes::Update, a frame of `seconds`. The crane's
  * buttons are read only while the player works a crane (so a touch screen puts them up only then). */
 stepRopes(seconds:number){
  const game=this.runtime.game,crane=game.playerInfo.controlsCrane,pads=game.pads,winch=this.ropes.winches.size>0;
  const read=(b:number)=>crane===CRANE_NONE?0:pads.state(0,b);
  // A helicopter's winch takes the turret stick and the fire button whatever crane the player works (DoControlsApply).
  this.ropes.step(seconds,this.clockMs,{playerControlsCrane:crane,raise:read(BUTTON.square),lower:read(BUTTON.cross),
   release:winch||crane!==CRANE_NONE?pads.state(0,BUTTON.circle):0,winch:winch?pads.state(0,BUTTON.rightStickY):0});
 }
 private followAttachments(){
  for(const [ped,object] of this.complexCarriers){
   if(this.peds.exists(ped)&&!this.peds.isDead(ped)&&this.heldObjectOf(ped)?.handle===object)continue;
   const entity=this.peds.entity(ped);this.dropHeldObject(ped,true);this.complexCarriers.delete(ped);if(entity!==undefined)this.world.setScriptPedCarryPose?.(entity,undefined);
  }
  for(const object of this.runtime.game.objects.all){
   const attached=object.attachedTo;if(!attached)continue;
   const frame=this.attachmentFrame(attached);if(!frame)continue;
   const {offset}=attached;
   object.position={
    x:frame.position.x+frame.right.x*offset.x+frame.forward.x*offset.y+frame.up.x*offset.z,
    y:frame.position.y+frame.right.y*offset.x+frame.forward.y*offset.y+frame.up.y*offset.z,
    z:frame.position.z+frame.right.z*offset.x+frame.forward.z*offset.y+frame.up.z*offset.z,
   };
   object.heading=frame.heading+attached.rotation.z;
   object.rotation={x:attached.rotation.x,y:attached.rotation.y,z:0};
  }
  for(const object of this.runtime.game.objects.all)if(object.heldBy)this.poseHeldObject(object);
  // FxSystem_c::SetMatrix for the systems that hang from something, which is what keeps them with it.
  for(const record of this.scriptFx.values()){
   if(!record.attached)continue;
   const matrix=this.fxMatrixFor(record.attached);
   if(matrix)this.world.setScriptFxMatrix(record.system,matrix);
  }
 }
 /** Where the thing an object hangs from is, and which way its own axes point. */
 private attachmentFrame(attached:{kind:'vehicle'|'ped'|'object';handle:number}){
  if(attached.kind==='vehicle'){
   if(attached.handle===PLAYER_VEHICLE_HANDLE){
    const car=this.world.playerVehicleEntity?.();if(!car)return undefined;
    const matrix=this.world.scriptVehicleMatrix(car);return{...matrix,heading:Math.atan2(-matrix.forward.x,matrix.forward.y)};
   }
   if(!this.vehicles.exists(attached.handle))return undefined;
   const car=this.vehicles.entity(attached.handle);if(!car)return undefined;
   const matrix=this.world.scriptVehicleMatrix(car);
   return {...matrix,heading:this.vehicles.headingOf(attached.handle)*Math.PI/180};
  }
  if(attached.kind==='object'){
   const host=this.runtime.game.objects.exists(attached.handle)?this.runtime.game.objects.at(attached.handle):undefined;
   if(!host)return undefined;
   return {...headingFrame(host.heading),position:host.position,heading:host.heading};
  }
  // The player is no script ped of the pool, and is the ped player_parachute hangs its canopy from.
  if(attached.handle===PLAYER_PED_HANDLE){
   const player=this.world.playerPed(),heading=(player.heading??0)*Math.PI/180;
   return {...headingFrame(heading),position:{...player.position},heading};
  }
  if(!this.peds.exists(attached.handle))return undefined;
  const position=this.peds.positionOf(attached.handle),heading=this.peds.headingOf(attached.handle)*Math.PI/180;
  return {...headingFrame(heading),position,heading};
 }
 /** The host's system behind an FX handle. CScriptsForFX::GetActualScriptThingIndex finds none for a handle never
  * made (GARAG1 stops its EXHALE system at the end whether it made it or not), or a slot without a system: the
  * commands then do nothing (iOS STOP_FX_SYSTEM, 0x1001ee204 and 0x1001ee218). */
 private fxOf(handle:number){return this.scriptFx.get(handle)?.system;}
 /** A system at a point in the script's own coordinates, facing the way the world does. */
 private makeFx(name:string,position:{x:number;y:number;z:number},ignoreBoundingChecks:boolean){
  const handle=this.nextFx++;
  const system=this.world.createScriptFx(name,fxMatrix(headingFrame(0),position),ignoreBoundingChecks,false);
  if(system!==undefined)this.scriptFx.set(handle,{system});
  return handle;
 }
 /** A system that hangs from a car, a ped or an object, given that entity's matrix again each step. */
 private makeAttachedFx(name:string,kind:'vehicle'|'ped'|'object',host:number,offset:{x:number;y:number;z:number},
  direction:{x:number;y:number;z:number}|undefined,ignoreBoundingChecks:boolean){
  const handle=this.nextFx++;
  const attached={kind,handle:host,offset:{...offset},direction:direction&&{...direction}};
  const matrix=this.fxMatrixFor(attached)??fxMatrix(headingFrame(0),offset);
  const system=this.world.createScriptFx(name,matrix,ignoreBoundingChecks,true);
  if(system!==undefined)this.scriptFx.set(handle,{system,attached});
  return handle;
 }
 /** Where an attached system sits and which way it points, in the script's own coordinates. */
 private fxMatrixFor(attached:{kind:'vehicle'|'ped'|'object';handle:number;offset:{x:number;y:number;z:number};direction?:{x:number;y:number;z:number};bone?:number}){
  const frame=attached.bone!==undefined&&attached.kind==='ped'?this.pedBoneFrame(attached.handle,attached.bone):this.attachmentFrame(attached);if(!frame)return undefined;
  const {offset}=attached;
  const position={
   x:frame.position.x+frame.right.x*offset.x+frame.forward.x*offset.y+frame.up.x*offset.z,
   y:frame.position.y+frame.right.y*offset.x+frame.forward.y*offset.y+frame.up.y*offset.z,
   z:frame.position.z+frame.right.z*offset.x+frame.forward.z*offset.y+frame.up.z*offset.z,
  };
  // A system given a direction points along it; one without keeps the entity's own facing.
  return fxMatrix(attached.direction?directionFrame(attached.direction):frame,position);
 }
 /** The flattened step of the sequence a ped runs, as the runner, the player or the ped itself counts it. */
 private flatSequenceProgress(handle:number){
  if(handle===PLAYER_PED_HANDLE)return this.world.playerSequenceProgress?.()??-1;
  const r=this.runners.get(handle);if(r)return r.sequence?r.progress:-1;
  const ped=this.peds.entity(handle);
  return ped===undefined?-1:this.world.scriptPedSequenceProgress?.(ped)??-1;
 }
 /** CTaskComplexSequence::m_CurrentTaskIndex, and the step of the CTaskComplexUseSequence it is on (-1 when that
  * step is a plain task). */
 private sequenceStep(handle:number){
  const flat=this.flatSequenceProgress(handle);
  if(flat<0)return {outer:-1,inner:-1};
  return this.sequenceSteps.get(handle)?.[flat]??{outer:flat,inner:-1};
 }
 /** AUTHORED stand-ins for tasks the browser has no order of its own for, as the orders it does run:
  * - TASK_CHAR_SLIDE_TO_COORD_AND_PLAY_ANIM: the port walks, turns, then plays the clip. The original uses
  *   CTaskComplexGoToPointAndStandStill followed by CTaskSimpleSlideToCoord with the animation running during the slide.
  * - TASK_CHAR_SLIDE_TO_COORD (iOS 0x1001f8c54) is not a stand-in: CTaskComplexGoToPointAndStandStill at a walk to the
  *   point (radius 0.5, as TASK_GO_STRAIGHT_TO_COORD's untimed form) and CTaskSimpleSlideToCoord (the slideToCoord order).
  * - TASK_PICK_UP_OBJECT changes ownership when its step begins, before an optional named clip.
  * - TASK_HAND_GESTURE: see handGestureOrders. */
 private standInOrders(handle:number,task:ScmScriptedTask,world:Parameters<typeof scriptedPedOrder>[1]):ScriptedPedOrder[]|undefined{
  const built=(tasks:ScmScriptedTask[])=>{const orders=tasks.map(t=>scriptedPedOrder(t,world));return orders.every(o=>!!o)?orders as ScriptedPedOrder[]:undefined;};
  if(task.kind==='slideToCoord'){
   const walk=scriptedPedOrder({kind:'goStraightToCoord',x:task.x,y:task.y,z:task.z,speed:4,time:-2},world);
   // A negative speed is the task's default, 0.1 ([0x10058cb80]).
   return walk?[walk,{kind:'slideToCoord',x:task.x,y:task.y,z:task.z,degrees:task.heading,speed:task.slideSpeed<0?.1:task.slideSpeed}]:undefined;
  }
  if(task.kind==='slideToCoordAndPlayAnim'){
   const orders=built([
    {kind:'goStraightToCoord',x:task.x,y:task.y,z:task.z,speed:4,time:3000},{kind:'achieveHeading',heading:task.heading},
    {kind:'playAnim',animationName:task.animationName,animationFile:task.animationFile,blendSpeed:task.blendSpeed,loop:task.loop,lockX:task.lockX,lockY:task.lockY,keepLastFrame:task.keepLastFrame,time:task.time,interruptable:false}]);
   const anim=orders?.at(-1);
   if(anim?.kind==='playAnim'&&!anim.loop&&!anim.keepLastFrame)anim.finishFade=true;
   return orders;
  }
  if(task.kind==='handGesture')return this.handGestureOrders(handle,task.target,built);
  if(task.kind==='pickUpObject'){
   const clip=this.pickUpClip(task),animation=clip?built([clip]):[];
   if(!animation)return undefined;
   return [{kind:'pickUpObject',take:()=>{
    if(handle!==PLAYER_PED_HANDLE&&!this.peds.exists(handle))return;
    if(this.runtime.game.objects.exists(task.object))this.pickUpObject(handle,task);
   }},...animation];
  }
  return undefined;
 }
 /** TASK_HAND_GESTURE's CTaskComplexSignalAtPed(other, -1, false), unreversed in gta-reversed and read from the iOS
  * executable (CreateFirstSubTask 0x1003ff28c, CreateNextSubTask 0x1003ff114, with the hand-signal tasks
  * CTaskSimpleDoHandSignal 0x1003fef54, CTaskComplexPlayHandSignalAnim 0x1003a8400 and
  * CTaskSimplePlayHandSignalAnim::StartAnim 0x1003a7d98):
  * - Nothing, when the other ped is gone or the player's car moves faster than 0.2 units a frame.
  * - A look at the other for 5 s (the look outlives the task), and a turn to face him.
  * - Then a hand signal, only from a gang ped of type 7, 8, 9, 11 or 14 (GetAnimIdForPed; any other ped's task ends
  *   there). It is a pause of (rand() & 0xffff) / 65536 × 1500 ms, then GSIGN1 to GSIGN5 picked the same way × 5,
  *   blended at 4. The left-hand clip (GSIGNnLH) is used when the ped has a weapon out.
  * Not ported: the finger models the signal poses (SHANDL/R, FHANDL/R for 103, 105 and 107), the pause given as
  * -1 (the constructor stores 0, so the stand-still after the turn lasts a frame), no signal from a ped off screen
  * when its turn ends, and the task waiting on the hand models and GHANDS streaming in. */
 private handGestureOrders(handle:number,target:number,built:(tasks:ScmScriptedTask[])=>ScriptedPedOrder[]|undefined){
  const me=this.world.playerPed();
  if(!(target===PLAYER_PED_HANDLE||this.peds.exists(target))||me.vehicle&&(me.moveSpeed??0)/50>HAND_SIGNAL_PLAYER_CAR_SPEED)return [];
  const face=built([{kind:'lookAtPed',target,time:5000},{kind:'turnToFaceEntity',target}]);
  if(!face||handle===PLAYER_PED_HANDLE||!HAND_SIGNAL_PED_TYPES.has(this.peds.typeOf(handle)))return face;
  const f=Math.fround,draw=(k:number)=>Math.trunc(f(f(this.randomSample16()*(1/65536))*k));
  const pause=draw(1500),sign=1+draw(5),oneHanded=this.world.scriptPedActiveWeapon(this.livePed(handle)).type!==0;
  const signal=built([{kind:'pause',time:pause},{kind:'playAnim',animationName:`gsign${sign}${oneHanded?'LH':''}`,animationFile:'GHANDS',blendSpeed:4,loop:false,lockX:false,lockY:false,keepLastFrame:false,time:-1,interruptable:true}]);
  return signal&&[...face,...signal];
 }
 private expandSequence(tasks:readonly ScmScriptedTask[],from?:{task:number;subTask:number}){
  return expandScriptSequence(tasks,index=>this.runtime.game.sequences.at(index).tasks,from);
 }
 /** The original has the car the moment CREATE_CAR returns: GUNS1 makes the Boxville and in the same frame hands CJ a
  * sequence that walks to it and gets in. A task naming a car the browser is still building waits at its command, as
  * liveVehicle does, rather than reading the car as one it cannot board. */
 private awaitTaskVehicles(tasks:readonly ScmScriptedTask[]){
  for(const task of tasks)for(const handle of ['vehicle' in task?task.vehicle:-1,'targetVehicle' in task?task.targetVehicle:-1])
   if(handle>0&&handle!==PLAYER_VEHICLE_HANDLE&&!this.vehicles.entity(handle)&&this.vehicles.exists(handle)&&!this.vehicles.settledFor(handle))throw new ScmEntityPending(`vehicle ${handle}`);
 }
 private pedDoor(handle:number){
  return handle===PLAYER_PED_HANDLE?this.world.playerEntryExit?.():this.peds.entryExitOf(handle);
 }
 private carriedPedWeapon(handle:number){
  const stored=this.peds.weaponOf(handle);
  return stored?.holstered?stored:this.world.scriptPedWeapon(this.livePed(handle));
 }
 private updatePedAmmo(handle:number,ammo:number){
  const stored=this.peds.weaponOf(handle);
  if(stored?.holstered)stored.ammo=ammo;
  else this.world.setScriptPedAmmo(this.livePed(handle),ammo);
 }
 private livePed(handle:number){
  const ped=this.peds.entity(handle);
  // A ped still being built is waited for; one whose making failed, or a handle naming none, is not there to ask.
  if(!ped&&this.peds.exists(handle)&&!this.peds.settledFor(handle))throw new ScmEntityPending(`ped ${handle}`);
  if(!ped)throw new UnsupportedScmCommand(-1,0,'A_PED_THE_BROWSER_DOES_NOT_HOLD',`ped ${handle}`);
  return ped;
 }
 private pickUpClip(task:Extract<ScmScriptedTask,{kind:'pickUpObject'}>):ScmScriptedTask|undefined{
  if(!task.animationName||task.animationName.toUpperCase()==='NULL')return;
  return {kind:'playAnim',animationName:task.animationName,animationFile:task.animationFile,blendSpeed:4,loop:false,lockX:false,lockY:false,keepLastFrame:false,time:-1,interruptable:false};
 }
 /** TASK_PICK_UP_OBJECT, first run of CTaskSimpleHoldEntity::ProcessPed: the object loses its collision, stops
  * being static, and keeps its heading less the ped's as m_fRotation. A ped already holding something lets it go.
  * Standalone pickups attach at once. Sequence pickups can follow the transfer with a named clip. */
 private pickUpObject(handle:number,task:Extract<ScmScriptedTask,{kind:'pickUpObject'}>,second=false){
  if(handle!==PLAYER_PED_HANDLE)this.livePed(handle);
  const objects=this.runtime.game.objects,object=objects.at(task.object);
  if(this.heldObjectOf(handle,second))this.dropHeldObject(handle,true,second);
  const pedHeading=this.pedHeadingRadians(handle);
  object.usesCollision=false;object.isStatic=false;
  object.heldBy={ped:handle,offset:{...task.offset},node:task.bone,flags:task.orientation,rotation:object.heading-pedHeading,...(second?{second:true}:{})};
  this.poseHeldObject(object);
 }
 private *stealableObjectCandidates(point:V3,radius:number):Iterable<ScmObject|ObjectSearchPlacement>{
  const objects=this.runtime.game.objects;
  const props=this.world.physicalObjectSearchPlacements?.(point,Math.fround(radius));
  if(props){
   const adopted=new Set<string>();
   for(const object of objects.values())if(object.worldPlacement)adopted.add(object.worldPlacement);
   for(const prop of props)if(!adopted.has(prop.key))yield prop;
  }
  for(const object of objects.values())if(!object.interiorFixture)yield object;
 }
 private *playerLiftableObjects(){
  for(const object of this.runtime.game.objects.values())if(object.stealable&&!object.heldBy&&!object.attachedTo)yield object;
 }

 private readonly interiorLoot=new Map<NativeInteriorRoom,Set<number>>();
 private readonly lootByRoom=new Map<string,Map<string,InteriorLootEntry>>();
 private readonly lootByHandle=new Map<number,InteriorLootEntry>();
 private readonly furnishedRooms=new WeakSet<NativeInteriorRoom>();
 private lootEntrance?:readonly number[];

 /** Successful ENEX arrival (iOS 0x1002c6a24 and 0x1001abd7c). The last entrance
  * retains its furnishings on outdoor trips. A new indoor entrance clears that visit. */
 finishInteriorLootTransfer(destinationArea:number,entranceRect:EntryExit['rect']){
  if(destinationArea!==0){
   const rect=entranceRect.map(value=>Math.fround(value));
   if(!this.lootEntrance?.every((edge,index)=>edge===rect[index])){
    this.lootEntrance=rect;
    this.lootByRoom.clear();
    this.lootByHandle.clear();
   }
  }
  const held=this.heldObjectOf(PLAYER_PED_HANDLE);
  if(!held?.stealable)return;
  held.areaCode=destinationArea;
  if(isMissionObjectType(held.objectType))return;
  const entry=this.lootByHandle.get(held.handle);
  if(entry)entry.stolen=destinationArea===0;
 }

 private trackInteriorLoot(room:NativeInteriorRoom,handle:number){
  const handles=this.interiorLoot.get(room);
  if(handles)handles.add(handle);else this.interiorLoot.set(room,new Set([handle]));
 }

 /** FurnitureManager_c's lounge and bedroom groups. The room schedules are
  * unreversed. Use opposite walls, keep a central aisle and place the loose
  * television relative to its stand so both share the same room rotation. */
 private furnishLivingSpace(room:NativeInteriorRoom){
  const lounge=room.definition.type===INTERIOR_ROOM_TYPE.lounge;
  const items=lounge?['cj_tv_table1','med_couch_1','med_tv_1']:['med_bed_1','med_cabinet_1'];
  if(this.runtime.game.objects.count+items.length>MAX_SCRIPT_OBJECTS)return;
  const bounds=items.map(model=>this.world.objectModelBounds!(model));
  if(bounds.includes(undefined))return;
  this.furnishedRooms.add(room);
  for(let i=0;i<2;i++){
   const box=bounds[i];if(!box)continue;
   const footprint=furnitureFootprint(box,false);
   if(!footprint.width||!footprint.depth||footprint.depth*2>=room.width)continue;
   const turn=(i===0)===(room.definition.seed%2===0)?1:3;
   const x=turn===1?0:room.width-footprint.depth;
   const item={...footprint,maxAngle:0,allowsWindow:false,tall:!lounge&&i===1};
   for(let y=room.depth-footprint.width;y>=1;y--){
    const point=room.pointAt(x+.5,y+.5,0);
    const floor=this.world.groundLevel(point.x,point.y,point.z+.5);
    if(floor===undefined||Math.abs(floor-point.z)>.5)continue;
    const lift=floor-point.z-box.min.z;
    const placed=room.placeFloorFurniture(item,{x,y,lift,turn},()=>0,(matrix,local)=>{
     const object=this.createInteriorFurniture(room,items[i],matrix,true);
     if(!object)return;
     const tv=bounds[2];
     if(i===0&&tv){
      const midX=(box.min.x+box.max.x-tv.min.x-tv.max.x)*.5;
      const midY=(box.min.y+box.max.y-tv.min.y-tv.max.y)*.5;
      const sign=turn===1?1:-1;
      const pose=room.surfaceFurniturePose({x:local.x+room.width*.5-sign*midY,y:local.y+room.depth*.5+sign*midX,
       lift:lift+box.max.z,heading:90*turn},tv.min.z);
      this.createInteriorLoot(room,items[2],pose.matrix,pose.local);
     }
     return object;
    });
    if(placed)break;
   }
  }
 }

 /** The bundled kitchen uses models already in the world archive. Wait for both collision
  * models before placing the counter, so asset arrival order cannot change the layout. */
 updateInteriorFurnishings(rooms:readonly NativeInteriorRoom[]|undefined,burglaryHouse:boolean){
  this.retireInteriorLoot(rooms);
  if(!burglaryHouse||!rooms?.length||!this.world.objectModelBounds)return;
  const objects=this.runtime.game.objects;
  for(const room of rooms){
   if(this.furnishedRooms.has(room))continue;
   if(room.definition.type===INTERIOR_ROOM_TYPE.lounge||room.definition.type===INTERIOR_ROOM_TYPE.bedroom){
    this.furnishLivingSpace(room);continue;
   }
   if(room.definition.type!==INTERIOR_ROOM_TYPE.kitchen)continue;
   const counter=this.world.objectModelBounds(KITCHEN_COUNTER),appliance=this.world.objectModelBounds(KITCHEN_APPLIANCE);
   if(counter===undefined||appliance===undefined||objects.count+2>MAX_SCRIPT_OBJECTS)continue;
   this.furnishedRooms.add(room);
   if(!counter||!appliance)continue;
   const footprint=furnitureFootprint(counter,false);
   if(footprint.width<1||footprint.depth<1)continue;
   const item={...footprint,maxAngle:0,allowsWindow:false,tall:false};
   // The counter's back faces the side wall. Start at the far corners to keep the doorway clear.
   counterTiles: for(let y=room.depth-footprint.width;y>=2;y--){
    for(const turn of [1,3] as const){
     const x=turn===1?0:room.width-footprint.depth;
     const p=room.pointAt(x+.5,y+.5,0);
     const floor=this.world.groundLevel(p.x,p.y,p.z+.5);
     if(floor===undefined||Math.abs(floor-p.z)>.5)continue;
     const lift=floor-p.z-counter.min.z;
     const built=room.placeFloorFurniture(item,{x,y,lift,turn},()=>0,matrix=>this.createInteriorFurniture(room,KITCHEN_COUNTER,matrix,true));
     if(!built)continue;
     // Use the supplied model's support surface. The loose appliance has its own collision base and slot.
     const centre=(counter.min.y+counter.max.y)*.5;
     const pose=room.surfaceFurniturePose({x:x+.5+(turn===1?-centre:centre),y:y+.5,lift:lift+counter.max.z,
      heading:turn===1?45:315},appliance.min.z);
     this.createInteriorLoot(room,KITCHEN_APPLIANCE,pose.matrix,pose.local);
     break counterTiles;
    }
   }
  }
 }

 private createInteriorFurniture(room:NativeInteriorRoom,model:string,{elements:m}:Matrix4,fixed=false){
  const objects=this.runtime.game.objects;
  if(objects.count>=MAX_SCRIPT_OBJECTS)return undefined;
  const object=objects.create(model,{x:m[12],y:m[13],z:m[14]},{external:false,missionCleanup:false});
  object.objectType=OBJECT_TYPE_DECORATION;object.areaCode=this.runtime.game.currentArea;
  object.matrix={right:{x:m[0],y:m[1],z:m[2]},forward:{x:m[4],y:m[5],z:m[6]},up:{x:m[8],y:m[9],z:m[10]}};
  object.heading=Math.atan2(-m[4],m[5]);
  if(fixed){
   object.interiorFixture=true;object.dontApplySpeed=true;object.magnetic=false;
   object.proofs={bullet:true,fire:true,explosion:true,collision:true,melee:true};
  }
  this.trackInteriorLoot(room,object.handle);
  return object;
 }

 private createInteriorLoot(room:NativeInteriorRoom,model:string,matrix:Matrix4,local:V3){
  const objects=this.runtime.game.objects;
  const modelId=this.world.modelIndex?.(model)??-1;
  const key=JSON.stringify([modelId>=0?modelId:model.toLowerCase(),Math.fround(local.x),Math.fround(local.y),Math.fround(local.z)]);
  let slots=this.lootByRoom.get(room.identity);
  const entry=slots?.get(key);
  if(entry?.stolen){
   if(entry.handle!==undefined&&!objects.exists(entry.handle)){
    this.lootByHandle.delete(entry.handle);
    entry.handle=undefined;
   }
   return undefined;
  }
  if(entry?.handle!==undefined&&objects.exists(entry.handle)){
   // A returned prop may still be in the player's hands when the room streams in again.
   this.trackInteriorLoot(room,entry.handle);
   return undefined;
  }
  const object=this.createInteriorFurniture(room,model,matrix);
  if(!object)return undefined;
  object.stealable=true;
  if(!slots)this.lootByRoom.set(room.identity,slots=new Map());
  if(entry?.handle!==undefined)this.lootByHandle.delete(entry.handle);
  const tracked={key,handle:object.handle,stolen:false};
  slots.set(key,tracked);
  this.lootByHandle.set(object.handle,tracked);
  this.world.preloadAnimationBlock?.('CARRY');
  return object.handle;
 }

 /** Floor furniture promoted into the world as a liftable CObject. A missing or pending
  * collision model leaves the room grid free for a later attempt. */
 placeInteriorLoot(room:NativeInteriorRoom,subgroup:FurnitureSubgroup,item:FurnitureItem,location:FloorFurnitureLocation,random:()=>number){
  if(!subgroup.stealable)return undefined;
  const bounds=this.world.objectModelBounds?.(item.model);
  if(!bounds)return undefined;
  const footprint=furnitureFootprint(bounds,subgroup.stealable);
  // CInterior::PlaceFurniture at 0x1002c081c places loose objects above their collision base.
  const anchor={...location,lift:location.lift-bounds.min.z};
  return room.placeFloorFurniture({...footprint,maxAngle:item.maxAngle,allowsWindow:subgroup.allowsWindow,tall:subgroup.tall},
   anchor,random,(matrix,local)=>this.createInteriorLoot(room,item.model,matrix,local));
 }

 /** The departing room gives back its leftover objects. A carried or attached object is already
  * in use outside the furnishing layout, so the script keeps its handle across the entry/exit. */
 retireInteriorLoot(active?:readonly NativeInteriorRoom[]){
  if(this.interiorLoot.size===0)return;
  const objects=this.runtime.game.objects;
  for(const [room,handles] of this.interiorLoot){
   if(active?.includes(room))continue;
   this.interiorLoot.delete(room);
   for(const handle of handles){
    if(objects.exists(handle)){
     const object=objects.at(handle);
     if(object.heldBy?.ped===PLAYER_PED_HANDLE&&!object.heldBy.second&&object.stealable&&!isMissionObjectType(object.objectType)){
      object.objectType=OBJECT_TEMPORARY;
     }
     if(object.heldBy||object.attachedTo)continue;
     objects.remove(handle);
    }
    const entry=this.lootByHandle.get(handle);
    if(!entry)continue;
    this.lootByHandle.delete(handle);
    entry.handle=undefined;
    if(entry.stolen)continue;
    const slots=this.lootByRoom.get(room.identity);
    slots?.delete(entry.key);
    if(slots?.size===0)this.lootByRoom.delete(room.identity);
   }
  }
 }
 private liftTarget(position:{x:number;y:number;z:number},forward:{x:number;y:number;z:number}){
  return findLiftableObjectAhead(this.playerLiftableObjects(),position,forward,object=>this.world.scriptObjectSectorBounds?.(object));
 }
 /** Match playerStealKey's priority over entering even when no help text is up. */
 playerCarryAction(){
  const held=this.heldObjectOf(PLAYER_PED_HANDLE);
  if(held)return held.stealable?'Put down':undefined;
  const me=this.world.playerPed(),h=(me.heading??0)*Math.PI/180;
  return this.liftTarget(me.position,{x:-Math.sin(h),y:Math.cos(h),z:0})?'Pick up':undefined;
 }
 /** The enter/exit button on foot near a stealable object. CPlayerInfo::FindObjectToSteal (0x56DBD0) and the code
  * that calls it are unreversed in gta-reversed. On PC the button does it, as GUNS1 (Home Invasion) tells the player
  * ("Press ~k~~VEHICLE_ENTER_EXIT~ to pick up the crate", "... to put the crate in the truck"); the iOS build picks up
  * on its own and puts down with a touch button, so the button is kept here.
  * - The search is the iOS one (0x100255bb8): a stealable (bIsLiftable) object strictly within 1.5 units, in 3D, of the
  *   point 0.75 ahead of CJ, with no angle or height cut. The last match in the repeat-sector scan wins.
  * - With one found, the button does not go to a car.
  * - Carrying a stealable object, the button sets it down in front of CJ.
  * Not ported: CTaskComplexGoPickUpEntity's walk to 0.4 outside the object's box and turn to it before the lift (the
  * object is lifted where CJ stands). True when the button went to it rather than to a car. */
 playerStealKey(){
  const held=this.heldObjectOf(PLAYER_PED_HANDLE),me=this.world.playerPed(),h=(me.heading??0)*Math.PI/180,forward={x:-Math.sin(h),y:Math.cos(h),z:0};
  if(held){
   if(!held.stealable)return false;
   if(this.puttingDown)return true;
   // CTaskSimplePutDownEntity: ChoosePutDownHeight looks 0.65 ahead from 0.2 over the origin, 1.5 down; the PUTDWN
   // clip of the group plays and the object leaves the hands at m_fPutDownHeightZ into it.
   const ahead={x:me.position.x+forward.x*.65,y:me.position.y+forward.y*.65},top=me.position.z+.2;
   const found=this.world.groundLevel(ahead.x,ahead.y,top),surface=found!==undefined&&found>=top-1.5?found:undefined;
   const group=carryGroupFor(me.position.z,surface);
   this.world.setPlayerCarryPose?.(undefined);
   this.world.givePlayerOrders?.([{kind:'playAnim',file:'CARRY',name:`PUTDWN${group.suffix}`,loop:false,keepLastFrame:false,seconds:Number.POSITIVE_INFINITY}],false,false);
   this.puttingDown={object:held.handle,at:this.clockMs+group.putDownAt*1000,forward};
   return true;
  }
  const best=this.liftTarget(me.position,forward);
  if(!best)return false;
  // CTaskSimplePickUpEntity's LIFTUP clip of the group the object stands at, then CRRY_PRTIAL over his walk.
  const group=carryGroupFor(me.position.z,best.position.z);
  this.pickUpObject(PLAYER_PED_HANDLE,{kind:'pickUpObject',object:best.handle,offset:{...STEAL_HOLD_OFFSET},bone:STEAL_HOLD_NODE,orientation:0,animationName:'',animationFile:'',time:0});
  this.world.givePlayerOrders?.([{kind:'playAnim',file:'CARRY',name:`LIFTUP${group.suffix}`,loop:false,keepLastFrame:false,seconds:Number.POSITIVE_INFINITY}],false,false);
  this.world.setPlayerCarryPose?.('CRRY_PRTIAL');
  return true;
 }
 private heldObjectOf(handle:number,second=false){
  for(const object of this.runtime.game.objects.values())if(object.heldBy?.ped===handle&&!!object.heldBy.second===second)return object;
 }
 private readonly complexCarriers=new Map<number,number>();
 private pedHeadingRadians(handle:number){
  const degrees=handle===PLAYER_PED_HANDLE?this.world.playerPed().heading??0:this.peds.headingOf(handle);
  return degrees*Math.PI/180;
 }
 /** CTaskSimpleHoldEntity::DropEntity (0x6930F0). Collision comes back. Dropped quietly off (the operand false) the
  * object stays where the hand left it; dropped on, a heavy one (99998 or more, so collision force off) is set down
  * static under the ped, and a light one gets a push and falls, which here, with no fall to run, ends on the ground
  * under the ped too. */
 /** CREATE_CHAR's ped about to be spawned is a mission script's, and waits for its collision. */
 private nextPedWaitsForCollision=false;
 /** The player's put-down under way: the object, when it leaves his hands, and the way he faced. */
 private puttingDown?:{object:number;at:number;forward:{x:number;y:number}};
 /** CTaskSimplePutDownEntity reaching m_fPutDownHeightZ: the object is let go and set down ahead of the player. */
 private settlePutDown(){
  const p=this.puttingDown;if(!p||this.clockMs<p.at)return;
  this.puttingDown=undefined;
  const held=this.heldObjectOf(PLAYER_PED_HANDLE);if(!held||held.handle!==p.object)return;
  this.dropHeldObject(PLAYER_PED_HANDLE,true);
  held.position={x:held.position.x+p.forward.x*STEAL_PUT_DOWN_AHEAD,y:held.position.y+p.forward.y*STEAL_PUT_DOWN_AHEAD,z:held.position.z};
 }
 private dropHeldObject(handle:number,quietly:boolean,second=false){
  const object=this.heldObjectOf(handle,second);if(!object)return;
  if(this.complexCarriers.get(handle)===object.handle){this.complexCarriers.delete(handle);const entity=this.peds.entity(handle);if(entity!==undefined)this.world.setScriptPedCarryPose?.(entity,undefined);}
  object.heldBy=undefined;object.usesCollision=true;
  if(!quietly){object.isStatic=true;return;}
  const at=handle===PLAYER_PED_HANDLE?this.world.playerPed().position:this.peds.exists(handle)?this.peds.positionOf(handle):object.position;
  const base=this.world.scriptObjectBaseOffset?.(object.handle)??0;
  object.position={x:at.x,y:at.y,z:at.z-1+base};object.isStatic=true;object.velocity={x:0,y:0,z:0};
 }
 /** CTaskSimpleHoldEntity::SetPedPosition (0x6940A0): with HOLD_ENTITY_UPDATE_TRANSLATION_ONLY the object takes the
  * bone's matrix and sits at the offset in the bone's axes; without it, it sits at the bone plus the offset in the
  * ped's axes, turned from the ped's matrix by m_fRotation. A holder that has gone lets it drop. */
 private poseHeldObject(object:import('../engine/ScmObjects').ScmObject){
  const held=object.heldBy!;
  if(held.ped!==PLAYER_PED_HANDLE&&!this.peds.exists(held.ped)){this.dropHeldObject(held.ped,true,!!held.second);return;}
  const tag=PED_NODE_BONE_TAG[held.node];if(tag===undefined)return;
  const entity=held.ped===PLAYER_PED_HANDLE?'player':this.peds.entity(held.ped);if(entity===undefined)return;
  const bone=this.world.scriptPedBoneMatrix?.(entity,tag);if(!bone)return;
  const o=held.offset,add=(p:{x:number;y:number;z:number},r:{right:V3;forward:V3;up:V3})=>({x:p.x+r.right.x*o.x+r.forward.x*o.y+r.up.x*o.z,y:p.y+r.right.y*o.x+r.forward.y*o.y+r.up.y*o.z,z:p.z+r.right.z*o.x+r.forward.z*o.y+r.up.z*o.z});
  if(held.flags&HOLD_ENTITY_UPDATE_TRANSLATION_ONLY){
   object.matrix={right:{...bone.right},forward:{...bone.forward},up:{...bone.up}};object.position=add(bone.position,bone);
  }else{
   const h=this.pedHeadingRadians(held.ped)+held.rotation,c=Math.cos(h),s=Math.sin(h);
   const ped={right:{x:Math.cos(h-held.rotation),y:Math.sin(h-held.rotation),z:0},forward:{x:-Math.sin(h-held.rotation),y:Math.cos(h-held.rotation),z:0},up:{x:0,y:0,z:1}};
   object.matrix={right:{x:c,y:s,z:0},forward:{x:-s,y:c,z:0},up:{x:0,y:0,z:1}};object.position=add(bone.position,ped);
  }
  object.heading=Math.atan2(-object.matrix.forward.x,object.matrix.forward.y);
 }
 /** A ped's bone (a skeleton tag) as a frame: its rows and position. */
 private pedBoneFrame(handle:number,tag:number){
  if(handle!==PLAYER_PED_HANDLE&&!this.peds.exists(handle))return undefined;
  const entity=handle===PLAYER_PED_HANDLE?'player':this.peds.entity(handle);if(entity===undefined)return undefined;
  return this.world.scriptPedBoneMatrix?.(entity,tag);
 }
 /** WARP_CHAR_INTO_CAR and its task: the player through the host, a script ped into the driver's seat. */
 private warpIntoCar(handle:number,vehicle:number,command:string){
  if(handle===PLAYER_PED_HANDLE){this.clearTasks(handle,command);if(!this.host('warpPlayerIntoCar',command)(this.liveVehicle(vehicle)))throw new UnsupportedScmCommand(-1,0,command,'a player already riding, or a vehicle he cannot be seated in');return;}
  this.livePed(handle);this.peds.warpIntoCar(handle,vehicle,'driver');
 }
 private warpIntoCarAsPassenger(handle:number,vehicle:number,seat:number,command:string){
  if(handle===PLAYER_PED_HANDLE){
   this.clearTasks(handle,command);
   if(!this.host('warpPlayerIntoCarAsPassenger',command)(this.liveVehicle(vehicle),seat))
    throw new UnsupportedScmCommand(-1,0,command,'a player already riding, or a vehicle without a supported passenger seat');
   return;
  }
  this.livePed(handle);this.peds.warpIntoCar(handle,vehicle,seat);
 }
 /** The model of the vehicle a ped rides, by its handle. */
 /** CVehicle::m_nDoorLock as LOCK_CAR_DOORS last set it, by car. */
 private readonly doorLocks=new WeakMap<object,number>();
 /** A car handle's model id, the player's own car's included; undefined for none or a model known only by name. */
 private vehicleModelNumber(handle:number){const model=handle===PLAYER_VEHICLE_HANDLE?this.playerVehicle(handle).model:this.vehicles.modelOf(handle);return typeof model==='number'?model:undefined;}
 private pedVehicleModel(handle:number){
  const vehicle=handle===PLAYER_PED_HANDLE?this.playerCarHandle():this.peds.rideOf(handle)?.vehicle;
  if(vehicle===undefined)return undefined;
  const model=vehicle===PLAYER_VEHICLE_HANDLE?this.playerVehicle(vehicle).model:this.vehicles.modelOf(vehicle);
  return typeof model==='number'?model:undefined;
 }
 private playerVehicle(handle:number){
  const vehicle=handle===PLAYER_VEHICLE_HANDLE?this.world.playerPed().vehicle:undefined;
  if(!vehicle)throw new UnsupportedScmCommand(-1,0,'A_VEHICLE_THE_BROWSER_DOES_NOT_HOLD',`vehicle ${handle}`);
  return vehicle;
 }
 /* The decision tables a script edits or copies, by the slot its handle names.
  *
  * The four chances are written in the order the command gives them. The command's own parameter names and the
  * decision file's column names disagree — the schema calls them respect, hate, like and dislike, and the file
  * reader (after gtamods) calls the four columns friend, threat, player and neutral — and settling which
  * naming is right is not this port's to do. Either way they are the same four slots in the same order, so the
  * chances go into them in order and nothing here depends on what they are called. */
 private readonly scriptDecisions=new Map<number,{maker:ScmDecisionMaker|undefined;rows:Map<number,DecisionChoice[]>}>();
 /** The patrol route a script has built, a point and an animation at a time. */
 /* The particle systems a script makes. CREATE_FX_SYSTEM hands back a handle the script plays, stops and
  * kills; the ones made on a car, a ped or an object hang from it and are given its matrix again each step,
  * which is what FxSystem_c::SetMatrix is for. The systems themselves are the host's. */
 private readonly scriptFx=new Map<number,{system:unknown;attached?:{kind:'vehicle'|'ped'|'object';handle:number;offset:{x:number;y:number;z:number};direction?:{x:number;y:number;z:number};bone?:number}}>();
 /** SET_CHAR_SIGNAL_AFTER_KILL by ped handle. */
 private readonly signalAfterKill=new Map<number,boolean>();
 private nextFx=1;
  /* The blips the script has put on the radar, as the browser's own map draws them. CRadar keeps the table;
  * a coord blip carries its own point and an entity blip follows the thing it names, so the handle is looked
  * up in the pools the script made it from. A blip whose display does not include the radar, or whose entity
  * has gone, is not drawn — which is what CRadar::DisplayThisBlip and a stale handle come to. */
 radarBlips(mapOffset?:{x:number;y:number;z:number}){
  const blips:LiveBlip[]=[];
  const player=this.world.playerPed().position,onMission=this.playerOnAMission();
  const area=this.runtime.game.currentArea;
  const streetHeight=player.z+(mapOffset?.z??0);
  const hud=(i:number)=>{const [r,g,b]=HUD_COLOURS[i];return `rgb(${r},${g},${b})`;};
  for(const trace of this.runtime.game.radar.traces){
   if(trace.type===BLIP_NONE||!(trace.display&BLIP_DISPLAY_BLIPONLY))continue;
   if(trace.type===BLIP_CONTACT_POINT&&onMission)continue;
   let at=this.blipPosition(trace);if(!at)continue;
   const entity=trace.type===BLIP_CAR||trace.type===BLIP_CHAR||trace.type===BLIP_OBJECT||trace.type===BLIP_SPOTLIGHT;
   // The full map uses street coordinates. The indoor radar keeps its
   // local frame. Never change the coordinates used by the mission itself.
   let street=at;
   if(!entity&&trace.entryExit!==null){
    street=this.world.entryExitRadarPosition?.(trace.entryExit,at)??at;
    if(area===0)at=street;
   }else if(mapOffset&&area!==0&&(
    trace.type===BLIP_CHAR&&(trace.entityHandle===PLAYER_PED_HANDLE||this.peds.areaOf(trace.entityHandle)===area)||
    trace.type===BLIP_OBJECT&&this.runtime.game.objects.at(trace.entityHandle).areaCode===area)){
    street={x:at.x+mapOffset.x,y:at.y+mapOffset.y,z:at.z+mapOffset.z};
   }
   // tRadarTrace::GetStaticColour for the coord blips DrawCoordBlip draws: HUD blue for a THREAT appearance, red for
   // UNK, otherwise the trace colour taken as unfriendly. Entity blips (DrawEntityBlip, unreversed) keep the flag.
   const colour=entity?radarTraceColour(trace.colour,trace.bright,trace.friendly)
    :trace.appearance===BLIP_FLAG_THREAT?hud(HUD_COLOUR_BLUE):trace.appearance===BLIP_FLAG_UNK?hud(HUD_COLOUR_RED):radarTraceColour(trace.colour,trace.bright,false);
   const ride=trace.friendly&&trace.type===BLIP_CHAR&&trace.entityHandle!==PLAYER_PED_HANDLE?this.peds.rideOf(trace.entityHandle):undefined;
   const waitingRider=ride&&!ride.offset?this.world.isHeldBicycle?.(this.vehicles.entity(ride.vehicle)):undefined;
   blips.push({x:at.x,z:-at.y,sprite:trace.sprite||undefined,colour,size:trace.blipSize,dz:at.z-player.z,waitingRider,
    street:mapOffset?{x:street.x,z:-street.y,dz:street.z-streetHeight}:undefined,
    shortRange:trace.shortRange,fade:trace.fade,friendly:entity&&trace.friendly});
  }
  return blips;
 }
 /** The mission flag and density change independently, even while INTRO is still running. */
 playerOnAMission(){return this.runtime.playerOnAMission();}
 trafficCarDensity(){return this.runtime.game.carDensityMultiplier;}
 /* CRadar::Draw3dMarkers (0x585BF0), which CHud::Draw runs while the HUD draws 3D markers and the screen is not
  * widescreen: every tracked blip shown as a marker places one. An entity's cone floats above it in the blip's colour
  * (a car's 2 above its box top raised a fifth, two thirds for the Nevada; a ped's 2.7 above it; an object's or
  * pickup's 1.8 above its top, or 1.6 indoors). A contact point off a mission is the red cylinder at its point. The
  * handle is the trace index with its counter in the high word. */
 radarMarkers(indoors:boolean){
  const out:{id:number;kind:'cone'|'cylinder';position:[number,number,number];size:number;colour:[number,number,number]}[]=[];
  const onMission=this.playerOnAMission();
  this.runtime.game.radar.traces.forEach((trace,i)=>{
   if(!trace.tracking)return;
   if(trace.display!==BLIP_DISPLAY_BOTH&&trace.display!==BLIP_DISPLAY_MARKERONLY)return;
   const id=(i|trace.counter<<16)>>>0,colour=radarTraceRgb(trace.colour,trace.bright,trace.friendly);
   const cone=(at:{x:number;y:number;z:number},lift:number,size:number)=>{out.push({id,kind:'cone',position:[at.x,at.y,at.z+lift],size,colour});};
   if(trace.type===BLIP_CAR){
    if(!this.vehicles.exists(trace.entityHandle))return;
    const car=this.vehicles.entity(trace.entityHandle),top=car===undefined?0:this.world.scriptVehicleBoxTop?.(car)??0;
    cone(this.vehicles.positionOf(trace.entityHandle),top*(this.vehicles.modelOf(trace.entityHandle)===MODEL_NEVADA?5/3:6/5)+2,2);
   }else if(trace.type===BLIP_CHAR){
    const at=this.blipPosition(trace);if(at)cone(at,2.7,1.2);
   }else if(trace.type===BLIP_OBJECT||trace.type===BLIP_PICKUP){
    // The browser does not know an object's box top before it has streamed; its origin stands in.
    const at=this.blipPosition(trace);if(at)cone(at,(trace.type===BLIP_PICKUP?2:0)+(indoors?1.6:1.8),.8);
   }else if(trace.type===BLIP_CONTACT_POINT&&!onMission){
    out.push({id,kind:'cylinder',position:[trace.position.x,trace.position.y,trace.position.z],size:2,colour:[255,0,0]});
   }
  });
  return out;
 }
 /** Where a blip sits: its own point, or the thing it is tied to. */
 private blipPosition(trace:{type:number;entityHandle:number;position:{x:number;y:number;z:number}}){
  if(trace.type===BLIP_CAR)return this.vehicles.exists(trace.entityHandle)?this.vehicles.positionOf(trace.entityHandle):undefined;
  if(trace.type===BLIP_CHAR){
   if(trace.entityHandle===PLAYER_PED_HANDLE)return this.world.playerPed().position;
   return this.peds.exists(trace.entityHandle)?this.peds.positionOf(trace.entityHandle):undefined;
  }
  if(trace.type===BLIP_OBJECT)return this.runtime.game.objects.exists(trace.entityHandle)?this.runtime.game.objects.at(trace.entityHandle).position:undefined;
  // A pickup blip follows the pickup the handle names; the trace keeps no point of its own for it.
  if(trace.type===BLIP_PICKUP)return this.runtime.game.pickups.at(trace.entityHandle)?.position;
  // A spotlight blip sits on its searchlight's target (CRadar's blip drawing, iOS 0x1002b9218).
  if(trace.type===BLIP_SPOTLIGHT){const lights=this.runtime.game.searchlights,index=lights.slotOf(trace.entityHandle);return index<0?undefined:{...lights.lights[index].target};}
  return trace.position;
 }
 /** Return camera ownership and clear the script near clip together. */
 restorePlayerCamera(){
  this.runtime.game.camera.restoreWithJumpCut(this.world.playerCameraState());
 }
 /* Where the script has put the camera, in the renderer's axes, or nothing while the camera is the player's.
  * CCamera's fixed mode is a source and a point it looks at; the restores hand it back, and the host then
  * returns to whatever camera it was running. */
 scriptCamera(){
  const camera=this.runtime.game.camera;
  if(camera.lookingAtPlayer)return undefined;
  const entity=camera.lookingAtVector?undefined:camera.targetEntity,at=entity&&this.cameraEntityPosition(entity);
  if(camera.modeToGoTo===MODE_FIXED){
   // The fixed camera looks at its vector, or at the entity TakeControl gave it, where that entity is now; the
   // script's linear move and track (CAMERA_SET_VECTOR_MOVE/TRACK) carry the source and the look-at point while
   // they run.
   // A move alone shifts the source and keeps the fixed camera's own direction from the fixed source (CCam::Process
   // replaces Source after Process_Fixed has set Front, iOS 0x10020f784); a track turns it to the tracked point.
   const moved=camera.moveLinearPoint(this.clockMs),tracked=camera.trackLinearPoint(this.clockMs),fixed=camera.fixedModeSource;
   const source=moved??fixed,aim=at??camera.fixedModeVector;
   const target=tracked??(moved?{x:moved.x+aim.x-fixed.x,y:moved.y+aim.y-fixed.y,z:moved.z+aim.z-fixed.z}:aim);
   return {position:{x:source.x,y:source.z,z:-source.y},target:{x:target.x,y:target.z,z:-target.y},fov:camera.fovValue(this.clockMs)};
  }
  // MODE_ATTACHCAM: CCam::Process_AttachedCam (unreversed in gta-reversed; iOS 0x10021b478). The camera rides the
  // entity at the offset in its space, at a FOV of 70, recomputed every frame. It looks at the target entity's root,
  // or at the look-at point in the same space. Its up turns about the view by the tilt, in degrees (+ leans the top of
  // the view right).
  if(camera.modeToGoTo===MODE_ATTACHCAM&&camera.attached){
   const a=camera.attached;
   try{
    const matrix=a.kind==='vehicle'?this.adapterRef.vehicleMatrix!(a.handle):this.adapterRef.pedMatrix!(a.handle);
    const place=(o:{x:number;y:number;z:number})=>({x:matrix.right.x*o.x+matrix.forward.x*o.y+matrix.up.x*o.z+matrix.position.x,
     y:matrix.right.y*o.x+matrix.forward.y*o.y+matrix.up.y*o.z+matrix.position.y,z:matrix.right.z*o.x+matrix.forward.z*o.y+matrix.up.z*o.z+matrix.position.z});
    const source=place(a.offset),target=camera.targetEntity?this.cameraEntityPosition(camera.targetEntity):place(a.lookAt??{x:0,y:1,z:0});
    if(target)return {position:{x:source.x,y:source.z,z:-source.y},target:{x:target.x,y:target.z,z:-target.y},roll:Math.fround(Math.fround(a.tilt*Math.fround(Math.PI))/180),fov:camera.fovValue(this.clockMs)};
   }catch{return undefined;}
  }
  // MODE_CAM_ON_A_STRING and the follow camera on an entity the script names (two missions): a chase point behind
  // and above it stands in for CCam's own follow modes.
  if(entity&&at){
   const heading=(entity.kind==='ped'?this.pedHeadingOf(entity.handle):this.vehicleHeadingOf(entity.handle))*Math.PI/180;
   const back=entity.kind==='ped'?4:7,up=entity.kind==='ped'?1.5:2.5;
   const source={x:at.x+Math.sin(heading)*back,y:at.y-Math.cos(heading)*back,z:at.z+up};
   return {position:{x:source.x,y:source.z,z:-source.y},target:{x:at.x,y:at.z,z:-at.y}};
  }
  return undefined;
 }
 /** Where the entity the camera is on stands now, in the script's coordinates. */
 private cameraEntityPosition(entity:{kind:'ped'|'vehicle';handle:number}){
  try{
   if(entity.kind==='ped')return entity.handle===PLAYER_PED_HANDLE?this.world.playerPed().position:this.peds.exists(entity.handle)?this.peds.positionOf(entity.handle):undefined;
   return entity.handle===PLAYER_VEHICLE_HANDLE?this.world.playerVehiclePose?.()?.position:this.vehicles.exists(entity.handle)?this.vehicles.positionOf(entity.handle):undefined;
  }catch{return undefined;}
 }
 private pedHeadingOf(handle:number){return handle===PLAYER_PED_HANDLE?this.world.playerPed().heading??0:this.peds.headingOf(handle);}
 private vehicleHeadingOf(handle:number){return handle===PLAYER_VEHICLE_HANDLE?this.world.playerVehiclePose?.()?.heading??0:this.vehicles.headingOf(handle);}
 /* The pickups the script has made. CPickups keeps them in the same array as the world's own, and the browser
  * has a pickup world of its own to put them in; what it needs beyond the record is the dff and txd the model
  * stands for, which the host looks up. A pickup the browser reports collected is collected for the script
  * too, which is what HAS_PICKUP_BEEN_COLLECTED asks after. */
 /** Revision of the live script pickup handles. */
 scriptPickupRevision(){return this.runtime.game.pickups.liveRevision;}
 scriptPickups(){
  const out:{handle:number;model:number|string;type:number;ammo:number;position:[number,number,number];price?:number;moneyPerDay?:number;text?:string}[]=[];
  for(const pickup of this.runtime.game.pickups.all){
   if(pickup.collected)continue;
   out.push({handle:pickup.handle,model:pickup.model,type:pickup.type,ammo:pickup.ammo,
    position:[pickup.position.x,pickup.position.y,pickup.position.z],price:pickup.price,moneyPerDay:pickup.moneyPerDay,text:pickup.text});
  }
  return out;
 }
 /** CPickup::GiveUsAPickUpObject's other half: the script's record is collected when the world's is. */
 collectScriptPickup(handle:number){this.runtime.game.pickups.collect(handle);}
 /* The car generators the script has made. CTheCarGenerators holds them in the same array as the world's
  * own, so the browser's fleet takes them beside the ones the IPLs placed; the record already carries the
  * angle packed the way CCarGenerator keeps it, and the two flags the world's own record packs into a word. */
 /** How many generators the script has, for a host that only wants to know whether the list has changed. The
  * list itself is built from the runtime's records and is not worth building every frame to count it. */
 scriptCarGeneratorCount(){let count=0;for(const g of this.runtime.game.carGenerators.generators)if(g.used)count++;return count;}
 scriptCarGenerators(){
  const out=[];
  for(const [index,generator] of this.runtime.game.carGenerators.generators.entries()){
   if(!generator.used)continue;
   out.push({id:`script:${index}`,source:'script',sourceIndex:index,
    // The record keeps the angle packed to a byte (CCarGenerator::Setup); the fleet reads IPL radians.
    position:generator.position,angle:generator.angle*Math.PI*2/256,modelId:generator.modelId,
    // DoInternalProcessing's decrement compares the unsigned count with a signed -1 and so never runs.
    generateCount:()=>generator.generateCount,
    // CSpecialPlateHandler::Find: the plate text CUSTOM_PLATE_FOR_NEXT_CAR gave this generator.
    plateText:()=>this.runtime.game.carGenerators.plateFor(index),
    primaryColor:generator.primaryColour,secondaryColor:generator.secondaryColour,
    flags:(generator.highPriority?1:0)|(generator.ignorePopulationLimit?2:0),
    alarmChance:generator.alarmChance,doorLockChance:generator.doorLockChance,
    minDelay:generator.minDelay,maxDelay:generator.maxDelay});
  }
  return out;
 }
 /** CSetPieces' table, which the script's own ADD_SET_PIECE fills. The runtime keeps the area as CRect does,
  * with its four edges named; the browser's own record is the same four numbers in the order the read-ahead
  * wrote them, so the conversion is a reordering and nothing more. */
 /** How many set pieces the script has, for the same reason. */
 scriptSetPieceCount(){return this.runtime.game.setPieces.pieces.length;}
 scriptSetPieces():{type:number;area:[number,number,number,number];spawn1:[number,number];target1:[number,number];spawn2:[number,number];target2:[number,number]}[]{
  return this.runtime.game.setPieces.pieces.map(piece=>({type:piece.type,
   area:[piece.area.left,piece.area.bottom,piece.area.right,piece.area.top],
   spawn1:[piece.spawn1.x,piece.spawn1.y],target1:[piece.target1.x,piece.target1.y],
   spawn2:[piece.spawn2.x,piece.spawn2.y],target2:[piece.target2.x,piece.target2.y]}));
 }
 /** CStuntJumpManager's list, which the script's own ADD_STUNT_JUMP builds. */
 scriptStuntJumps(){return this.runtime.game.stuntJumps;}
 /** CTheZones' info record for a zone as the running script has it, or nothing before the labels are loaded. */
 scriptZoneInfo(zoneInfoIndex:number){
  const zones=this.runtime.game.zones;
  if(!zones.loaded||zoneInfoIndex<0||zoneInfoIndex>=zones.count)return undefined;
  const info=zones.at(zoneInfoIndex);
  return {popType:info.popType,gangStrength:info.gangStrength,dealerStrength:info.dealerStrength,
   noCops:info.noCops,popRaces:info.races};
 }
 /** CRestart as the script has it, for the one the game respawns from to follow, and a cheap count of the
  * changes the script has made to it so a host can copy only when one has happened. */
 scriptRestart(){return this.runtime.game.restart;}
 scriptRestartRevision(){return this.runtime.game.restart.revision;}
 /** SUPPRESS_CAR_MODEL: the models the streamer is told not to bring in for traffic. */
 suppressedCarModels(){return this.runtime.game.suppressedCarModels;}
 /** How many of the script's fires are burning. */
 scriptFireCount(){let count=0;for(const fire of this.runtime.game.fires.fires)if(fire.active&&fire.createdByScript)count++;return count;}
 /* The fires the script has started, for a host to burn where CFireManager's own table says. A fresh array
  * each time, because two callers comparing two results is worth more than the one allocation it saves: the
  * records inside it are built anyway, and a shared array quietly makes those two results the same one. */
 /** Script fires the world put out, by their full script handle. */
 scriptFiresWentOut(keys:readonly number[]){for(const key of keys)this.runtime.game.fires.putOutHandle(key);}
 scriptFires(){
  const out:ReturnType<typeof scriptFireRecord>[]=[];
  this.runtime.game.fires.fires.forEach((fire,index)=>{
   if(!fire.active||!fire.createdByScript)return;
   // CFire::ProcessFire keeps a fire on its ped at the ped's position; a ped that is gone takes it with him.
   // A fire on a vehicle rides it the same way, and goes with it.
   if(fire.vehicle!==undefined){
    if(!this.vehicles.exists(fire.vehicle)){this.runtime.game.fires.putOut(index);return;}
    const at=this.vehicles.positionOf(fire.vehicle);fire.position={x:at.x,y:at.y,z:at.z};
   }
   if(fire.ped!==undefined){
    if(fire.ped!==PLAYER_PED_HANDLE&&!this.peds.exists(fire.ped)){this.runtime.game.fires.putOut(index);return;}
    const at=fire.ped===PLAYER_PED_HANDLE?this.world.playerPed().position:this.ridingIn(fire.ped)??this.peds.positionOf(fire.ped);
    fire.position={x:at.x,y:at.y,z:at.z};
   }
   // Native axes, as the weapon system's fire pool keeps every other fire.
   out.push(scriptFireRecord(fire,index,PLAYER_PED_HANDLE));
  });
  return out;
 }
 /** The objects the script has made, for a host to draw where the runtime says they are. */
 scriptObjects(){return this.runtime.game.objects.all;}
 /** The cars the script has made, which outlive any one command. */
 readonly vehicles:ScmVehiclePool<unknown>;
 /** The peds the script has made. */
 readonly peds:ScmPedPool<unknown>;
 /** CPedGroups: the groups the script has made, by the handle it holds them with. The player's own group is
  * handle zero and is always there, as CPlayerPed's is. */
 readonly groups=new Map<number,NativePedGroup>([[PLAYER_GROUP_HANDLE,new NativePedGroup()]]);
 get playerGroup(){return this.group(PLAYER_GROUP_HANDLE);}
 /** bNeverLeavesGroup, which SET_CHAR_NEVER_LEAVES_GROUP sets, by handle. */
 private readonly neverLeavesGroup=new Set<number>();
 /** CPedGroups::Process's membership half: each script group processes, and a group left empty is removed. The
  * player's group is never removed. */
 private processGroups(nowMs:number){
  const player=this.world.playerPed();
  const peds={
   alive:(h:number)=>h===PLAYER_PED_HANDLE?player.health>0:this.peds.exists(h)&&!this.peds.isDead(h),
   isPlayer:(h:number)=>h===PLAYER_PED_HANDLE,
   neverLeavesGroup:(h:number)=>this.neverLeavesGroup.has(h),
   position:(h:number)=>h===PLAYER_PED_HANDLE?player.position:this.peds.exists(h)?this.peds.positionOf(h):undefined,
  };
  for(const [handle,group] of this.groups){
   // CPlayerPed leads its own group from its creation on, so a flushed player's group has him back as leader, and
   // Process never appoints one of his followers in his place.
   if(handle===PLAYER_GROUP_HANDLE&&group.leader===undefined)group.setLeader(PLAYER_PED_HANDLE);
   group.process(peds);
   if(!group.countMembers()&&handle!==PLAYER_GROUP_HANDLE)this.groups.delete(handle);
  }
  // The player's group's script peds take the group's default task, CTaskComplexFollowLeaderInFormation, whenever the
  // script has none running on them; one that leaves the group stops. Set every frame, because a ped the pool makes
  // again (warped, attached) is a new body.
  const setFollows=this.world.setScriptPedFollowsPlayer;if(!setFollows)return;
  const players=this.groups.get(PLAYER_GROUP_HANDLE)!,now=new Set<number>();
  if(players.followsLeader||players.orderedToStay)for(const handle of players.all()){
   if(handle===PLAYER_PED_HANDLE||!players.isFollower(handle))continue;
   const entity=this.peds.entity(handle);if(entity!==undefined&&!this.peds.rideOf(handle)){setFollows.call(this.world,entity,true,players.orderedToStay);now.add(handle);}
  }
  for(const handle of this.followingPlayer)if(!now.has(handle)){const entity=this.peds.entity(handle);if(entity!==undefined)setFollows.call(this.world,entity,false);}
  this.followingPlayer=now;
  this.groupFollowsIntoCars(players,nowMs,player.vehicle&&this.playerCarHandle(player.vehicle));
 }
 /** The car the player's group last saw him in, and the followers still to get out of it. */
 private groupCar?:number;
 private groupExits:{handle:number;vehicle:number;at:number}[]=[];
 /** When each follower was last sent to get in the leader's car (CTaskComplexFollowLeaderAnyMeans). */
 private groupBoarding=new Map<number,number>();
 /** A script exit supersedes the group's boarding response to the current leader entry (SWEET1B). */
 private readonly groupScriptExits=new Set<number>();
 /** Followers the leader's exit sent out: ComputeResponseLeaderExitedCar's CTaskComplexLeaveCar has bSensibleLeaveCar
  * off, so they do not wait for the car to slow (GroupEventHandler.cpp:344-349) and jump from one still moving. */
 private groupLeaving=new Set<number>();
 /** CGroupEventHandler::ComputeResponseLeaderEnteredCar and ComputeResponseLeaderExitedCar for the player's group, for
  * the script's peds in it. As he gets in, each follower on foot with no script task of its own takes
  * CTaskComplexEnterCarAsPassenger into a free seat, while the group's members enter the leader's vehicle. As he gets
  * out, follower i leaves its seat rand(-250, 250) + 500 i ms after him. These are the group's tasks, not the script's,
  * so GET_SCRIPT_TASK_STATUS does not see them (they go under no command's opcode). */
 private groupFollowsIntoCars(players:NativePedGroup,nowMs:number,car:number|undefined){
  if(car===undefined&&this.groupCar===undefined&&!this.groupExits.length)return;
  const followers=players.all().filter(h=>h!==PLAYER_PED_HANDLE&&players.isFollower(h)&&this.peds.exists(h)&&!this.peds.isDead(h)&&this.peds.entity(h)!==undefined);
  const groupTask=(handle:number,task:ScmScriptedTask)=>{
   try{this.runtime.world!.givePedScriptedTask!(handle,task,0);}catch(error){if(!(error instanceof UnsupportedScmCommand)&&!(error instanceof ScmEntityPending))throw error;}
   this.taskRecords.delete(handle);
  };
  if(car!==this.groupCar){
   const left=this.groupCar;this.groupCar=car;
   this.groupScriptExits.clear();
   if(left!==undefined&&left!==PLAYER_VEHICLE_HANDLE){
    let i=0;
    for(const handle of followers)if(this.peds.rideOf(handle)?.vehicle===left&&!this.taskRecords.has(handle))this.groupExits.push({handle,vehicle:left,at:nowMs+Math.max(0,this.random.next()/(RANDOM_SAMPLE_MAX+1)*500-250+i++*500)});
   }
   if(car!==undefined&&car!==PLAYER_VEHICLE_HANDLE&&players.membersEnterLeadersVehicle&&players.followsLeader){
    this.groupExits=this.groupExits.filter(exit=>exit.vehicle!==car);
    for(const handle of followers)if(!this.peds.rideOf(handle)&&!this.taskRecords.has(handle)){this.groupBoarding.set(handle,nowMs);groupTask(handle,{kind:'enterCarAsPassenger',vehicle:car,time:-1,seat:-1});}
   }
  }
  // CTaskComplexFollowLeaderAnyMeans, the default task of a follower in the player's group: while the leader sits in a
  // car, a follower on foot with nothing of the script's to do goes to get in it, not only as he gets in (a homie
  // thrown out by a crash, or set down by the script, climbs back in). Asked again every three seconds while it is
  // still on foot, as the task starts over when its entry fails.
  if(car!==undefined&&car!==PLAYER_VEHICLE_HANDLE&&players.membersEnterLeadersVehicle&&players.followsLeader){
   for(const handle of followers){
    if(this.peds.rideOf(handle)||this.taskRecords.has(handle)||this.runners.has(handle)||this.groupScriptExits.has(handle)||this.groupExits.some(exit=>exit.handle===handle))continue;
    // Still on its way to the car (the entry is its order): left to finish.
    const entity=this.peds.entity(handle);if(entity!==undefined&&this.world.scriptPedHasOrder?.(entity)){this.groupBoarding.set(handle,nowMs);continue;}
    const last=this.groupBoarding.get(handle);if(last!==undefined&&nowMs-last<3000)continue;
    this.groupBoarding.set(handle,nowMs);groupTask(handle,{kind:'enterCarAsPassenger',vehicle:car,time:-1,seat:-1});
   }
  }else this.groupBoarding.clear();
  if(!this.groupExits.length)return;
  const due=this.groupExits.filter(exit=>exit.at<=nowMs);if(!due.length)return;
  this.groupExits=this.groupExits.filter(exit=>exit.at>nowMs);
  for(const exit of due)if(this.peds.exists(exit.handle)&&this.peds.rideOf(exit.handle)?.vehicle===exit.vehicle&&!this.taskRecords.has(exit.handle)){this.groupLeaving.add(exit.handle);groupTask(exit.handle,{kind:'leaveCar',vehicle:exit.vehicle});}
 }
 /** The player's group's script peds last set following him. */
 private followingPlayer=new Set<number>();
 private nextGroup=1;
 private readonly entry:number;
 /** CTheScripts::Process for one frame. The first call starts MAIN, as CGame::Initialise does. */
 /** CTimer's last four frame times, for m_snPPPPreviousTimeInMilliseconds. */
 private readonly frameTimes:number[]=[];
 /** CVehicleRecording::SaveOrRetrieveDataForThisFrame, after the frame's collisions (CWorld::Process): each playback
  * puts its car on the recording. `nowMs` is the game clock. */
 /** The car each playback started on, by the handle it was started with, for as long as the playback runs. */
 private readonly recordedCars=new Map<number,unknown>();
 processCarRecordings(nowMs:number){
  const times=this.frameTimes,host=this.runtime.game.carRecordingHost;
  const previous=times.length<4?times[0]??nowMs:times[times.length-4];
  times.push(nowMs);if(times.length>4)times.shift();
  if(host&&!this.stopped)saveOrRetrieveDataForThisFrame(host,Math.max(0,nowMs-previous));
  // Cars with no playback left are forgotten.
  if(this.recordedCars.size){const recordings=this.runtime.game.vehicleRecordings;for(const handle of this.recordedCars.keys())if(recordings.findVehicleRecordingIndex(handle)===-1)this.recordedCars.delete(handle);}
 }
 /** The game clock the script last ran at. */
 private clockMs=0;
 // Track which gates belong to the mission so aborting it cannot leave the player muted.
 private globalMute?:'mission'|'world';
 private readonly regularMute=new Map<number,boolean>();
 private readonly scriptedMute=new Map<number,boolean>();
 private setSpeechGate(gate:Map<number,boolean>,handle:number,disabled:boolean,stop=false){
  const ped=handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle);
  if(!disabled)gate.delete(handle);
  else if(!gate.has(handle))gate.set(handle,!!this.runtime.currentThread?.usesMissionCleanup);
  if(stop)this.world.stopPedSpeech?.(ped);
 }
 private sayContext(handle:number,phrase:number,override=false,forceAudible=false,frontEnd=false){
  const ped=handle===PLAYER_PED_HANDLE?undefined:this.livePed(handle);
  // Override silence only bypasses the ordinary per-ped mute.
  if(this.globalMute||this.scriptedMute.has(handle)||!override&&this.regularMute.has(handle))return -1;
  const position=ped?this.ridingIn(handle)??this.peds.positionOf(handle):this.world.playerPed().position;
  return this.world.sayPedContext?.(phrase,position,ped,forceAudible,frontEnd)??-1;
 }
 pedSpeechAllowed(ped?:object){
  if(this.globalMute)return false;
  const handle=ped===undefined?PLAYER_PED_HANDLE:this.peds.handleOf(ped);
  return handle===undefined||!this.regularMute.has(handle)&&!this.scriptedMute.has(handle);
 }
 /** The script handle survives boarding and dismounting. The render object changes at both transitions. */
 private readonly facialTalk=new Map<number,{start:number;end:number;mission:boolean}>();
 get hasFacialTalk(){return this.facialTalk.size>0;}
 private trimFacialTalk(){
  for(const [handle,line] of this.facialTalk){
   if(this.clockMs>=line.end+250||(handle===PLAYER_PED_HANDLE?this.world.playerPed().dead:this.peds.isDead(handle)))
    this.facialTalk.delete(handle);
  }
 }
 /** CTaskSimpleFacial blends at four per second. Stop fades from the current weight, even for short lines. */
 *facialTalkPoses(nowMs:number){
  for(const [handle,{start,end}] of this.facialTalk){
   const weight=Math.min(1,(Math.min(nowMs,end)-start)/250)-Math.max(0,nowMs-end)/250;
   if(weight<=0)continue;
   const player=handle===PLAYER_PED_HANDLE,ped=player?undefined:this.peds.entity(handle);
   if(player||ped)yield {player,ped,seconds:(nowMs-start)/1000,weight};
  }
 }
 readonly remote=new NativeRemoteControl();
 private remoteGeneration=0;
 /** CRemote's registered target pointer is represented by a script handle while its model loads. */
 private activateRemote(handle:number,switchType:number){
  const generation=++this.remoteGeneration;
  this.world.controlRemoteVehicle?.(undefined);
  this.runtime.game.camera.takeControl({kind:'vehicle',handle},18,switchType,1);
  void this.vehicles.whenSettled(handle).then(car=>{
   if(generation!==this.remoteGeneration||this.remote.vehicle!==handle)return;
   if(!car||!this.vehicles.exists(handle)){
    this.remote.deleted(handle);this.world.controlRemoteVehicle?.(undefined);
    this.restorePlayerCamera();return;
   }
   this.world.controlRemoteVehicle?.(car);
  });
 }
 /** CPlayerInfo::Process's hand-back after CTheScripts::Process: the query remains true while it fades. */
 private processRemote(nowMs:number,previousMs:number){
  const held=this.remote.vehicle;
  if(held!==undefined&&!this.remote.afterExplosion){
   const car=this.vehicles.entity(held);
   if(car&&(this.world.scriptVehicleHealth(car)<=0||(this.world.playerState?.()??'playing')!=='playing'))this.remote.remove(nowMs,false);
  }
  if(held!==undefined&&this.vehicles.settledFor(held)&&!this.vehicles.exists(held)){
   this.remote.deleted(held);this.world.controlRemoteVehicle?.(undefined);
   if(!this.remote.afterExplosion)this.restorePlayerCamera();
  }
  const playing=(this.world.playerState?.()??'playing')==='playing';
  const action=this.remote.process(nowMs,previousMs,playing);
  if(action.fadeOut)this.runtime.world?.fade?.(1000,0,nowMs);
  if(action.removeVehicle!==undefined){
   this.remoteGeneration++;this.world.controlRemoteVehicle?.(undefined);this.vehicles.delete(action.removeVehicle);
  }
  if(action.restore){this.restorePlayerCamera();this.runtime.world?.fade?.(1000,1,nowMs);}
 }
 /** CAutomobile::ProcessAI's remote car-gun press or RC Bandit wheel/submersion contact. */
 detonateRemote(contact=false){
  if(this.remote.vehicle===undefined||this.remote.afterExplosion||(contact?this.remote.contactDetonateDisabled:this.remote.detonateDisabled))return false;
  const car=this.vehicles.entity(this.remote.vehicle);if(!car||this.world.scriptVehicleHealth(car)<=0)return false;
  const explode=this.host('explodeRemoteVehicle','RC_DETONATE');
  this.remote.remove(this.clockMs,true);explode(car);return true;
 }
 /** The areas the last script pass asked HighlightImportantArea for, by marker id. */
 private readonly highlights=new Map<number,{id:number;x:number;y:number;z?:number;halfX:number;
  /** DRAW_SPHERE's marker: one cylinder as DrawScriptSpheres places them, not the highlight's three. */
  sphere?:boolean}>();
 /** CShadows::RenderIndicatorShadow (0x70CCB0) for each area the last script pass highlighted: three red cylinders
  * (C3dMarkers::PlaceMarkerSet, MARKER3D_CYLINDER, 255 0 0 255, pulse 2048 and 0.2) at 0.8, 0.9 and the full size, all
  * under the script's id. A 2D area's centre has no height: FindGroundZForCoord finds it. */
 highlightedAreas(){return [...this.highlights.values()];}
 /** The length of the frame the scripts run in, ms (CTimer::ms_fTimeStep × 20). */
 private frameMs=20;
 /** Script peds ATTACH_CHAR_TO_OBJECT has put on an object: the object, the offset in its frame and the side faced. */
 private pedsOnObjects=new Map<number,{object:number;offset:{x:number;y:number;z:number};side:number}>();
 /** PositionAttachedPed for the script peds on objects: the offset carried in the object's axes, the feet a unit under
  * that centre, the heading the object's turned by a quarter turn a side. A ped or object gone ends the attachment. */
 private positionPedsOnObjects(){
  const objects=this.runtime.game.objects;
  for(const [handle,a] of this.pedsOnObjects){
   if(!this.peds.exists(handle)||!objects.exists(a.object)||(this.peds.healthOf(handle)??0)<=0){this.pedsOnObjects.delete(handle);continue;}
   const m=objects.matrix(a.object),o=a.offset;
   const at={x:m.position.x+m.right.x*o.x+m.forward.x*o.y+m.up.x*o.z,y:m.position.y+m.right.y*o.x+m.forward.y*o.y+m.up.y*o.z,z:m.position.z+m.right.z*o.x+m.forward.z*o.y+m.up.z*o.z};
   this.peds.setPosition(handle,{x:at.x,y:at.y,z:at.z-1});
   const heading=Math.atan2(-m.forward.x,m.forward.y)*180/Math.PI+a.side*90;
   this.peds.setHeading(handle,((heading%360)+360)%360);
  }
 }
 step(nowMs:number,timeStepMs:number){
  const previousMs=this.clockMs;this.clockMs=nowMs;if(timeStepMs>0)this.frameMs=timeStepMs;
  if(this.stopped)return;
  if(this.pedsOnObjects.size)this.positionPedsOnObjects();
  this.highlights.clear();
  if(!this.started){this.started=true;this.runtime.start(this.entry);}
  this.elapsed+=timeStepMs;
  // CPad::Update for pad 0 before the scripts run: a PRINT of WUZ1_DA or GAR2_10 (iOS) clears DisablePlayerControls,
  // the script's player-safe bit with it; the CPlayerInfo half of MakePlayerSafe is left as it was.
  {const pads=this.runtime.game.pads;if(pads.releaseControls[0]){pads.releaseControls[0]=false;pads.setPlayerSafe(0,false);this.playerControl=true;}}
  try{
   const previousFailures=this.gaveUp.length;
   this.serviceCutscene();this.processScriptAttractorActions();this.runtime.process(Math.trunc(nowMs)>>>0,timeStepMs);this.world.clearScriptPedEvents?.();this.seatedPedEvents.clear();
   if(this.handBackPending||this.gaveUp.length>previousFailures&&this.runtime.headName===undefined)this.handBack(nowMs);
   if(this.attractorArrivals.size)this.settleAttractorArrivals();if(this.mapAttractorUses.size)this.processMapAttractors();if(this.swatRopeRiders.size)this.settleSwatRopeRiders();this.processObjectBrains(nowMs);this.processSamSites(nowMs,timeStepMs);this.processPedBrains();this.processGarageDoors(nowMs);this.liftCreatedObjects();this.updateConversations(nowMs);this.settlePutDown();if(this.brainObjects.size)this.takeMovedBrainObjects();this.runtime.game.objects.advanceAnims(timeStepMs/1000);this.runtime.game.objects.advanceFades(timeStepMs/1000);this.followAttachments();this.processGroups(nowMs);
   // CUserDisplay::Process, after CTheScripts::Process in CGame::Process: the mission clock moves its variable.
   this.processRemote(nowMs,previousMs);
   this.processRunners(timeStepMs/1000);
   this.processGreetings(timeStepMs/1000);
   this.drownRiders(timeStepMs);
   if(this.facialTalk.size)this.trimFacialTalk();
   this.processTaskRecords();
   this.reclaimStreetPedReferences(nowMs);
   const game=this.runtime.game;game.onscreenTimer.process(this.globals,timeStepMs,game.widescreenOn,()=>this.world.frontendAudioEvent?.(33));
   // CAudioEngine::Service after the frame: the beat track's status moves on.
   game.cutsceneTrack.service(timeStepMs);}
  catch(error){
   if(error instanceof UnsupportedScmCommand)this.stopped={command:error.command,offset:error.offset,detail:error.message};
   else this.stopped={command:'error',offset:-1,detail:String(error)};
  }
  if(this.fade===this.ownFade)this.ownFade.process(timeStepMs/1000);
 }
 /** A mission that gives up on a command the port lacks never reaches its own ending, which is what would hand the
  * player back: its cleanup has run (the camera is his again), but SET_PLAYER_CONTROL off and a fade to black would
  * stand for good, leaving a game that looks frozen. The original has no such stop; the port gives the player his
  * controls back and fades in, so free roam goes on. */
 private handBack(nowMs:number){
  this.handBackPending=false;
  const game=this.runtime.game;
  if(!this.playerControl||game.pads.playerSafe[0]){
   this.releasePlayerControl();
   this.world.makePlayerSafe(false,10);
  }
  if(this.fade.value>0||this.fade.fading&&this.fade.direction===0)this.runtime.world?.fade(1000,1,nowMs);
  // A shop script that gave up at its counter leaves its fixed camera up: the camera goes back behind the player.
  // A mission's own ending clears the flag DECLARE_MISSION_FLAG names; one that stopped part way never reaches it, and
  // the side missions, the gyms and the next mission's trigger would all go on hearing that a mission is under way.
  if(this.missionGaveUp){
   this.missionGaveUp=false;const flag=game.onAMissionFlag,space=this.runtime.scriptSpace;
   if(flag&&flag+4<=space.length)new DataView(space.buffer,space.byteOffset,space.byteLength).setUint32(flag,0,true);
  }
  if(game.miniGameInProgress){const state=this.world.playerCameraState?.();if(state)game.camera.restoreWithJumpCut(state);game.miniGameInProgress=false;}
 }
 /** What the script has done so far, for the dev API and the browser tests. */
 /** CPedScriptedTaskRecord's records, one per ped here (the port holds one scripted order at a time). A wander
  * task never finishes, so it keeps its record until it is replaced or cleared. */
 private readonly taskRecords=new Map<number,ScriptTaskRecord>();
 hasActiveScriptTask(handle:number){return this.taskRecords.get(handle)?.status===TASK_TASK_ASSOCIATED;}
 /** CPedScriptedTaskRecordData::Set through a CEventScriptCommand: EVENT_ASSOCIATED until the next Process. */
 private recordTask(handle:number,opcode:number,wander:boolean){
  const use=this.mapAttractorUses.get(handle);
  if(use?.arrived&&use.brain&&this.runtime.currentThread!==use.brain)this.mapAttractorUses.delete(handle);
  this.taskRecords.set(handle,{opcode,status:TASK_EVENT_ASSOCIATED,wander});}
 /** CPedScriptedTaskRecord::Process (0x6085E0): a record whose ped is gone, or whose task the ped no longer holds, is
  * flushed; one still held is TASK_ASSOCIATED. */
 private processTaskRecords(){
  for(const [handle,record] of this.taskRecords){
   if(handle===PLAYER_PED_HANDLE){
    if(this.world.playerHasScriptTask?.())record.status=TASK_TASK_ASSOCIATED;else this.taskRecords.delete(handle);
    continue;
   }
   if(!this.peds.exists(handle)){this.taskRecords.delete(handle);this.drivingTasks.delete(handle);continue;}
   if(record.wander||this.runners.has(handle)||this.greetings.has(handle)){record.status=TASK_TASK_ASSOCIATED;continue;}
   // A ped still being made (its handle given, its body pending) keeps the order it will be given.
   const ped=this.peds.entity(handle);
   const drive=this.drivingTasks.get(handle);
   if(drive?!drive.running():this.world.scriptPedHasOrder&&ped!==undefined&&!this.world.scriptPedHasOrder(ped)){
    this.taskRecords.delete(handle);this.drivingTasks.delete(handle);continue;
   }
   record.status=TASK_TASK_ASSOCIATED;
  }
 }
 /** The script's globals, which the onscreen clock and counters read and write. */
 private get globals(){const space=this.runtime.scriptSpace;return this.globalsView??=new DataView(space.buffer,space.byteOffset,space.byteLength);}
 private globalsView?:DataView;
 /** COnscreenTimer::ProcessForDisplay for the HUD: the clock and the counters, as text with their GXT keys. */
 onscreenDisplay(){
  const timer=this.runtime.game.onscreenTimer;timer.processForDisplay(this.globals);
  if(!timer.display)return undefined;
  return {clock:timer.clock.enabled?{text:timer.clock.displayed,key:timer.clock.textKey}:undefined,
   counters:timer.counters.map((c,slot)=>c.enabled?{slot,text:c.displayed,key:c.textKey,type:c.type,colour:c.colourId,flash:c.flashWhenFirstDisplayed,value:c.varId+4<=this.globals.byteLength?this.globals.getInt32(c.varId,true):0}:undefined).filter(c=>c!==undefined)};
 }
 snapshot(){
  const {game}=this.runtime;
  return {
   started:this.started,
   stopped:this.stopped?{...this.stopped}:null,
   gaveUp:this.gaveUp.map(entry=>({...entry})),
   skipped:[...this.skipped.values()].map(entry=>({...entry})),
   threads:this.runtime.active.map(slot=>({id:slot.id,name:slot.thread.name,ip:slot.thread.ip})),
   clock:{hours:game.clock.hours,minutes:game.clock.minutes},
   fade:{alpha:this.fade.value,fading:this.fade.fading},
   relationships:this.relationships.length,
   laRiots:this.laRiots,
   entryExitFlags:this.entryExitFlags,
   garages:game.garages.garages.length,
   objectVisibilities:this.objectVisibilities,
   playerModelsBuilt:this.playerModelsBuilt,
   playerControl:this.playerControl,
   scriptVehicles:this.vehicles.count,
   scriptPeds:this.peds.count,
   patrolRoute:game.patrolRoute.length,
   groups:[...this.groups.values()].filter(group=>group.countMembers()>0).length,
   missionText:this.missionText??null,
   cutscenes:this.cutscenes.length,
   requestedModels:this.requestedModels.size,
   areasCleared:this.areasCleared,
   playerStart:this.playerStart?{...this.playerStart}:null,
   restartPoints:{hospitals:game.restart.hospitals.length,police:game.restart.police.length},
   stuntJumps:game.stuntJumps.length,
   carGenerators:game.carGenerators.count,
   objects:game.objects.count,
   zones:game.zones.count,
   zonesTouched:game.zones.all.filter(zone=>zone.popType!==5||zone.dealerStrength>0||zone.gangStrength.some(Boolean)).length,
   maximumWantedLevel:game.maximumWantedLevel,
   totalMissions:game.totalNumberOfMissions,
   progressTotal:game.progressTotal,
  };
 }
}
