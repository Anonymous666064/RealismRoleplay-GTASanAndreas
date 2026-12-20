import {hunterGunOrigin,vehicleGunReady,type HunterGunMatrix} from '../simulation/nativeHunterGun';
import {nativeMatrixOf} from '../simulation/recordingBody';
import {nativeBikeShot,type BikeShotInput} from './nativeBikeShot';
import {driveByAutoAim,type DriveByAimTarget} from './nativeDriveByAim';
import {NativeFixedMachineGuns,aimFixedMachineGun,type FixedGunAimTarget} from '../simulation/nativeFixedMachineGuns';
import {planeGunPosition} from '../simulation/nativePlaneGunPosition';
import {PLANE_GUN_SHAKE,ROCKET_SHAKE} from '../engine/nativePadShakes';
import {THROW_START_CLIP,THROW_CLIP,THROW_UP_CLIP,THROW_START_BLEND,THROW_BLEND,THROW_FORCE_PER_COUNTER,throwClip,throwFireTime,throwFiresNow,throwButtonCounter,type ThrowClip} from './nativeThrowProjectile';
import {Vector3,Quaternion} from 'three';
import {pedPieceAt,pedSphereHit,type PedHitSphere} from '../combat/nativePedHitSpheres';
import {BE_HIT_BLEND_RATE,PED_PIECE} from '../combat/nativeDamageAnim';
import {policeDontCareAboutPedType,sameNonCivilianPedType,type Acquainted} from '../ped/nativeAcquaintance';
import {OCCUPANT_HEAD_LIFT,occupantHeadHit,type SeatedShot} from '../vehicle/nativeDieInCar';
import {isInstantHitGun} from '../ped/bulletProofs';
import {pedCanBeTargettedVehicleWise} from '../ped/nativeVehicleTargeting';
import type {AimCandidate} from '../input/aimAssist';
/** What a seated target rides, by its body: a car, or a script's boat or aircraft (CheckForShootingVehicleOccupant
 * asks only that the line's first hit be a vehicle). */
export interface SeatedVehicle {car:{body:{handle:number;translation():Vec3;rotation():{x:number;y:number;z:number;w:number}}};pedTargetable?:boolean;occupied?:boolean;disposed?:boolean;wrecked?:boolean;driverDead?:boolean}
/** A seated NPC a bullet can reach: its vehicle, seat index and seat local (native vehicle space). */
export interface SeatedTarget<V extends SeatedVehicle=import('../simulation/WorldCar').WorldCar> {car:V;seat:number;local:Vec3;kind:'traffic'|'motorcyclist'|'police'|'driveby'|'emergency'|'script'|'passenger';
 /** SetPedPositionInCar's turn relative to the vehicle, used until the rendered head node is ready. */
 headingOffset?:number;
 /** A script's ped in its seat: the host's own record of it. */
 rider?:unknown;
 /** Automatic targeting and bullet eligibility are separate pedestrian flags. */
 bike?:boolean;crew?:boolean;neverTargeted?:boolean;canBeShot?:boolean;
 /** Its head node in the world (renderer axes), where its view is drawn; else it is taken to be SEATED_HEAD_OFFSET from
  * the seat point. */
 head?:Vec3;
 /** CWorld's direct rider collision, sampled lazily from the drawn native skeleton. */
 hitSpheres?:()=>readonly PedHitSphere[]|undefined;
 hitOrigin?:()=>Vec3|undefined;
 /** CPed's crime identity/type remain distinct from the vehicle and from the other people in its seats. */
 crimeVictim?:string;pedType?:string;activeDriveBy?:boolean;
 /** bNoCriticalHits (SET_CHAR_SUFFERS_CRITICAL_HITS off): a head hit does no more than the weapon's damage. */
 noCriticalHits?:boolean}
/** A ped attached to the carrier, but not in its driver or passenger list. */
export interface AttachedTarget extends Omit<SeatedTarget<SeatedVehicle>,'seat'|'local'|'kind'|'headingOffset'|'head'|'bike'|'canBeShot'>{
 kind:'attached';attachmentId:number;rider:object;
 hitBounds:SkinnedPedBulletTarget['bounds'];
 hitSpheres:()=>readonly PedHitSphere[]|undefined;
}
type BulletRiderTarget=SeatedTarget<SeatedVehicle>|AttachedTarget;
/** Where a seated ped's head node sits from its seat point (the car's ped_frontseat), in the car's native axes, for an
 * occupant whose view is not drawn: measured from the drawn CAR_sit pose (0.23 back and 0.62 to 0.70 up across the
 * Landstalker, Greenwood, Voodoo and Sultan). */
export const SEATED_HEAD_OFFSET={x:0,y:-.23,z:.64} as const;
/** FindPlayerEntity/FindPlayerVehicle includes a passenger without giving that vehicle player controls. */
const carriesPlayer=(vehicle:{occupied:boolean;playerPassengerSeat?:number})=>vehicle.occupied||!!vehicle.playerPassengerSeat;
/** A point in a vehicle's native space (x right, y forward, z up) in the world (renderer axes), from its body. */
function seatWorldPoint(vehicle:SeatedVehicle,local:Vec3){
 const b=vehicle.car.body,q=b.rotation(),p=b.translation();
 return new Vector3(local.x,local.z,-local.y).applyQuaternion(new Quaternion(q.x,q.y,q.z,q.w)).add(p as Vector3);
}
export function seatedHeadPoint(target:SeatedTarget<SeatedVehicle>):Vec3{
 if(target.head)return target.head;
 const a=target.headingOffset??0,c=Math.cos(a),s=Math.sin(a),o=SEATED_HEAD_OFFSET,p=target.local;
 return seatWorldPoint(target.car,{x:p.x+o.x*c-o.y*s,y:p.y+o.x*s+o.y*c,z:p.z+o.z});
}
import type {WorldPlane} from '../simulation/WorldPlane';
import {planeWeaponRequests} from '../simulation/nativePlaneWeapons';
import {heliWeaponRequests} from '../simulation/nativeHeliWeapons';
import {MISSION_HELI_ATTACK_PLAYER,MISSION_HELI_ATTACK_PLAYER_FLY_AWAY} from '../simulation/nativeHeliAI';
import {PED_ORIGIN_HEIGHT} from '../simulation/nativeSwim';
import {MISSION_PLANE_ATTACK_PLAYER,MISSION_PLANE_ATTACK_PLAYER_POLICE,MISSION_PLANE_DOG_FIGHT_PLAYER} from '../simulation/nativePlaneAI';
import RAPIER from '@dimforge/rapier3d-compat';
import {WeaponInventory} from './Inventory';
import {THROWN_KINDS,weaponById,type WeaponDefinition} from './catalog';
import {WEAPON_FLAG,hasWeaponFlag,nativeAimOffset,nativeWeaponInfo,nativeWeaponRadiusOnScreen,type NativeWeaponData,type NativeWeaponInfo} from './weaponData';
import type {Simulation} from '../simulation/Simulation';
import type {WorldPedestrians} from '../simulation/WorldPedestrians';
import type {WorldFleet} from '../simulation/WorldFleet';
import type {Vec3} from '../core/math';
import {bulletTyreHit,pushShotVehicle} from './bulletVehicle';
import {HeatSeekLock,pickHeatSeekTarget,type HeatSeekCandidate} from './nativeHeatSeeker';
import {CRIME} from '../simulation/nativeWanted';
import {MELEE_MOVE_FLAG,NATIVE_MELEE_COMBOS,NATIVE_PISTOL_WHIP_STAGE,meleeComboFor,playerMeleeMoves} from '../simulation/nativeMelee';
import {PED_SOLVER_GROUPS} from '../simulation/solverGroups';
import {nextChainIndex} from '../combat/meleeChain';
import {meleeColliderContact,meleeStrikeProbes} from '../combat/meleeContact';
import {NativeFireManager,explosionFireCount,type FireTarget,type FireWorld} from '../combat/nativeFire';
import {bulletLine} from './bulletLine';
import {pedBulletBoxHit,type PedBulletIntersection,type SkinnedPedBulletTarget} from './skinnedPedBulletLine';
import {EXPLOSION,NativeExplosionSlots,explosionDirection,explosionFalloff,explosionOnPed,explosionOnVehicle,explosionParams,type ExplosionParams} from '../combat/nativeExplosion';
import type {MeleeSwing,NativeMeleeStage} from '../simulation/nativeMelee';
import {launchVelocity,projectileTuning} from './nativeProjectile';
import {bounceVelocity,molotovArmed,projectileAirResistance,settledElasticity,stepRocketVelocity,type SeekTarget} from './nativeProjectile';
import type {WeaponFxHost} from '../simulation/fx/WorldFx';
import {firstPersonMode,isRocketMode,type FirstPersonMode} from './nativeFirstPerson';
/** CProjectileInfo launch helpers shared by player and aircraft fire. */
/** How far the player's aimed rounds carry. AUTHORED: weapon.dat's range (30 to 45 units for the pistols and SMGs)
 * ended the crosshair's line and the round short of a target across a street, so a man plainly under the crosshair
 * could not be hit, and the line from the muzzle was drawn to the crosshair's point at that range rather than to the
 * target, off to one side. The player's bullets and the crosshair's line carry at least PLAYER_AIM_REACH; the shotguns
 * keep their own short range, and the AI keeps weapon.dat's. */
export const PLAYER_AIM_REACH=120;
export function playerAimReach(kind:string,info:{weaponRange:number}){return kind==='bullet'?Math.max(info.weaponRange,PLAYER_AIM_REACH):info.weaponRange;}
function projectileVelocity(kind:string,direction:Vec3,force=0):Vec3{try{return launchVelocity(kind,direction,force);}catch{return add(direction,{x:0,y:0,z:0});}}
function projectileFuse(kind:string,rocket:boolean){try{return projectileTuning(kind).fuse;}catch{return rocket?8:kind==='satchel'?Infinity:3;}}
/** Native handheld IDs usable one-handed from a car (authored set; the gang task is not reversed). */
/** The driver's drive-by weapons: the SMG slot's Uzi, MP5 and Tec-9, the only one RemoveWeaponWhenEnteringVehicle takes up. */
const DRIVEBY_WEAPONS=new Set([28,29,32]);
/** The kinds CTaskSimpleThrowProjectile throws (weapon.dat bThrow). */
/** eExplosionType values the weapon system raises (CExplosion::AddExplosion). */
const EXPLOSION_TYPE=EXPLOSION;
/** How the player damaged something, for native crime reporting. */
/** CEventDamage::ReportCriminalEvent's crime by weapon: up to the chainsaw DAMAGED_PED/COP, the rest up to the
 * detonator and the spray can DAMAGE_CAR/COP_CAR (so the dildos, flowers and cane too), anything else (the
 * extinguisher, the parachute) none. */
export function criminalEventCrime(weapon:number,cop:boolean){
 if(weapon<=9)return cop?CRIME.damagedCop:CRIME.damagedPed;
 if(weapon<=40||weapon===41)return cop?CRIME.damageCopCar:CRIME.damageCar;
 return CRIME.none;
}
/** CProjectileInfo::MAX_PROJECTILES. */
const MAX_PROJECTILES=32;
export type DamageKind='melee'|'bullet'|'explosion'|'fire'|'spray';
/** A pedestrian hit reported back to the weapon system. */
export interface PedestrianVictim {id:number;officer:boolean;pedType?:string}
export type ShotCreator='ped'|'vehicle'|'remote';
export interface WeaponEffect {id:number;kind:'tracer'|'impact'|'explosion'|'flame'|'gas'|'spray'|'extinguisher';from:Vec3;to:Vec3;life:number;radius:number;}
export interface Projectile {id:number;weapon:number;position:Vec3;velocity:Vec3;fuse:number;stuck:boolean;target?:number;owner?:number;
 /** The launcher's crime and damage attribution, separate from the body excluded by collision tests. */
 byPlayer:boolean;
 /** A rocket's matrix forward (the way it was launched; a heat-seeker's turns with its course). */
 forward?:Vec3;
 /** CPhysical::m_fElasticity, which Update lowers once a thrown one settles; and whether tear gas has begun. */
 elasticity?:number;gassing?:boolean;
 /** The projectile type FireProjectile added, where it differs from the weapon's (an unlocked heat-seeker is a rocket). */
 kind?:string;}
/** CBulletInfo: a sniper bullet, with the collider handles and negative occupant keys it has already hit. */
interface SniperBullet {weapon:number;damage:number;position:Vec3;direction:Vec3;destroyAt:number;passed:Set<number>;}
interface Hazard {kind:'flame'|'gas';position:Vec3;remaining:number;tick:number;radius:number;}
/** CShotInfo: native area-effect particles for the flamethrower, spray can and extinguisher. */
export interface AreaShot {weapon:number;origin:Vec3;velocity:Vec3;range:number;remaining:number;executed:boolean;age:number;
 /** CShotInfo::m_pCreator for a ped's shot: its collider (none for the player's). */
 creator?:number;
 /** Where the drawn stream is: it stops at a wall, the shot itself does not. */
 shown?:Vec3;stopped?:boolean;}
const add=(a:Vec3,b:Vec3,s=1):Vec3=>({x:a.x+b.x*s,y:a.y+b.y*s,z:a.z+b.z*s});
const distance=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const normalize=(a:Vec3):Vec3=>{const l=Math.hypot(a.x,a.y,a.z)||1;return {x:a.x/l,y:a.y/l,z:a.z/l};};
/** Native simulation steps are 1/50 s; CShotInfo speeds are per step. */
const NATIVE_STEP=1/50;
/** SetUpPelletCol accepts at most 15 pellet lines. */
const PELLETS=15,SPAS_PELLETS=8;
/** The weapons that fire through CTaskSimpleUseGun's instant hit. */
const GUN_KINDS:ReadonlySet<string>=new Set(['bullet','shotgun']);
/** The port's stand-in for the gun task's end when a shot is fired without aiming: CTaskSimpleUseGun runs on while the
 * fire button is held, and the port's fire is a press per shot. */
const GUN_TASK_LINGER_MS=300;
/** CShotInfo::ms_afRandTable: -0.05 to 0.045 in 0.005 steps. */
const randTable=()=>-.05+.005*Math.floor(Math.random()*20);
type PendingStrike={remaining:number;weapon:number;damage:number;move:number;stage:NativeMeleeStage}&(
 {whip:true;target?:undefined}|{whip?:false;target?:number;combo:string}
);
export class WeaponSystem {
 readonly inventory=new WeaponInventory();
 effects:WeaponEffect[]=[];projectiles:Projectile[]=[];hazards:Hazard[]=[];shots:AreaShot[]=[];
 vision:'nightvision'|'infrared'|null=null;parachute=false;
 /** Whether player_parachute.scm flies the parachute (MAIN runs it while CJ carries one). */
 scriptParachute:()=>boolean=()=>false;photoRequested=false;ready=true;aiming=false;
 /** Melee combo chain (melee.dat hit/chain frames): stage and start time. */
 private meleeStage=0;private meleeAt=-10;private meleeWeapon=-1;private meleeCombo?:string;
 /** CTaskSimpleFight's idle time: a melee press with no target makes the fight task with 2000 ms to live, and
  * CTaskSimplePlayerOnFoot::ProcessPed hands a standing player to PlayerControlFighter while it lives. */
 private fightStanceUntilMs=-1;
 get fightStance(){return this.nowMs<this.fightStanceUntilMs;}
 /** CTaskSimpleFight's pending strike: it lands on the move's melee.dat hit frame, from where the player stands then. */
 private strike?:PendingStrike;
 /** A fight turn owns m_fAimingRotation through the swing, including while CJ is in the aimed shuffle. */
 private meleeTurn?:{heading:number;until:number};
 meleeFacing(lockedPed?:number){
  // PISTOLWHIP updates m_fAimingRotation from the gun task's live target (iOS 0x1003ada6c–0x1003adab4).
  if(this.pistolWhipping&&lockedPed!==undefined){
   const target=this.pedestrians()?.pedPosition?.(lockedPed);
   if(target&&!target.dead){
    const {x,z}=this.sim.player.position,dx=target.position.x-x,dz=target.position.z-z;
    if(dx!==0||dz!==0)return Math.atan2(dx,dz);
   }
  }
  const turn=this.meleeTurn;
  return turn&&this.meleeWeapon===this.inventory.selected&&this.nowMs<turn.until?turn.heading:undefined;
 }
 /** Aborting the attack task discards both the current strike and its buffered command. */
 interruptMelee(){
  const selected=this.inventory.selected;
  if(this.meleeWeapon===selected||this.lastWhipWeapon===selected)this.inventory.cooldown=0;
  this.strike=undefined;
  this.meleeTurn=undefined;
  this.meleeQueued=undefined;
  this.fightStanceUntilMs=-1;
  this.meleeWeapon=-1;
  this.meleeAt=-Infinity;
  this.lastWhipWeapon=undefined;
 }
 /** CTaskSimpleUseGun's last command was PISTOLWHIP while firing stayed active. */
 private lastWhipWeapon?:number;
 get pistolWhipping(){return this.lastWhipWeapon===this.inventory.selected&&this.inventory.cooldown>0;}
 /** GUN_BUTT starts (crouched or standing), using the loaded association's length. */
 onPistolWhip?:(crouched:boolean)=>number|undefined;
 /** The held melee weapon's combo group and its victim clips (FIGHT_HIT_1..3), from the weapon view. */
 meleeClips?:(combo?:string)=>{group?:string;hits?:readonly import('../assets/ifp').NativeAnimation[];durations?:{attacks:readonly number[];ground?:number;moving?:number}}|undefined;
 /** The current pad input may stop a run before the locomotion step updates footMove. */
 meleeRunHeld?:()=>boolean;
 /** An attack press during a move: the next move starts at this one's chain frame. */
 /** The melee weapon a press was queued with, waiting for the move's chain frame. */
 private meleeQueued?:number;
 /** CTaskSimpleThrowProjectile on the player: WEAPON_start_throw, then the throw clip whose fire frame releases the projectile. */
 private throwState?:{clip:typeof THROW_START_CLIP|ThrowClip;elapsed:number;heldMs:number;released:boolean;fired:boolean;spentWeapon?:number;fadeAt?:number};
 /** CPad::GetWeapon this frame (the fire button held). */
 fireHeld=false;
 /** CPlayerPedData::m_fAttackButtonCounter (set by the throw task at its fire frame; the gun task's growth is a stub). */
 attackButtonCounter=0;
 /** The last throw's CWeapon::Fire force (counter × 0.0375); CProjectileInfo::AddProjectile, which spends it, is a raw call. */
 lastThrowForce=0;
 /** The weapon view plays the throw task's clips on the player. */
 onThrowClip?:(name:string)=>void;
 onThrowAborted?:(name:string)=>void;
 /** The installed throw clips' lengths, from the weapon view. */
 throwClipSeconds?:(name:string)=>number|undefined;
 /** CTaskSimpleThrowProjectile takes its fire offset through the right hand at the release frame. */
 throwOrigin?:(clip:ThrowClip,seconds:number,offset:readonly [number,number,number])=>Vec3|undefined;
 get throwing(){return this.throwState?{clip:this.throwState.clip,fired:this.throwState.fired,heldMs:Math.round(this.throwState.heldMs),released:this.throwState.released}:null;}
 /** CAnimManager::BlendAnimation fades the previous partial association out at the incoming hit's blend rate. */
 fadeThrowOnHit(){const s=this.throwState;if(s)s.fadeAt??=s.elapsed;}
 get fadingThrowPose(){
  const s=this.throwState;
  if(!s?.fadeAt)return undefined;
  const remaining=Math.max(0,1-(s.elapsed-s.fadeAt)*BE_HIT_BLEND_RATE);
  const initialBlend=Math.min(1,s.fadeAt*(s.clip===THROW_START_CLIP?THROW_START_BLEND:THROW_BLEND));
  return {name:s.clip,time:s.elapsed,remaining,initialBlend};
 }
 /** The throwable that has already left CJ's hand during the current follow-through. */
 get throwRecoveryWeapon(){return this.throwState?.spentWeapon;}
 /** CTaskSimpleThrowProjectile::MakeAbortable drops the animation while the world owns any released projectile. */
 interruptThrow(){
  const pending=this.throwState;
  if(!pending)return;
  this.throwState=undefined;
  this.attackButtonCounter=0;
  this.onThrowAborted?.(pending.clip);
 }
 /** What the crosshair rests on while aiming a gun: m_p3rdPersonMouseTarget. With mouse and keys
  * (CCamera::m_bUseMouse3rdPerson), ProcessPlayerWeapon clears any weapon lock each frame, so shots follow the crosshair;
  * Compute3rdPersonMouseTarget is a stub, and the first ped or vehicle on the crosshair ray stands in for it. */
 lock?:{handle:number;position:Vec3};
 private lockCamera?:{origin:Vec3;direction:Vec3};
 /** CPlayerPed::GetWeaponRadiusOnScreen for the held gun: the crosshair's size and the shot's spread. */
 /** DRAW_CROSSHAIR (RYDER3's crate throwing): the aiming crosshair drawn whether or not the player aims. */
 forceCrosshair=false;
 /** SET_PHOTO_CAMERA_EFFECT (camera.scm while a homie takes CJ's picture): the held weapon's first-person crosshair,
  * at the camera's size, whether or not he aims. It is the same CTheScripts::bDrawCrossHair DRAW_CROSSHAIR sets. */
 photoCameraEffect=false;
 get crosshairRadius(){const info=this.inventory.info();return info&&info.fire!=='melee'?nativeWeaponRadiusOnScreen(info,this.attackButtonCounter,this.sim.player.crouched):.2;}
 hits=0;explosions=0;aircraftShots=0;private serial=0;
 /** CVehicle::m_nGunFiringTime and m_nProjectileWeaponFiringTime: the guns and the ordnance keep their own clocks. */
 private aircraftOrdnanceCooldown=0;
 private vehicleGunTimes=new WeakMap<object,number>();
 private fixedBoatGuns=new WeakMap<object,NativeFixedMachineGuns>();
 fixedGunVolleys=0;
 private planeGunCycles=new WeakMap<object,number>();private planeGunStepSeconds=NATIVE_STEP;
 /** The camera's first-person weapon mode (the sniper, rocket or camera view), set by the caller each frame. */
 firstPerson?:FirstPersonMode;
 /** The heat seeker's lock in its camera (CPlayerPedData's HS missile fields), keyed by vehicle body handle. */
 private hsLock=new HeatSeekLock<number>();private hsCamera=false;
 /** CHeli::pHelis, the police helicopters CHeli::TestSniperCollision checks a sniper bullet against. */
 policeHelis?:()=>Iterable<import('../simulation/WorldPlane').WorldPlane>;
 /** CBulletInfo::aBulletInfos: at most eight sniper bullets in flight. */
 private bullets:SniperBullet[]=[];
 /** Twin pistols alternate hands; true when the next shot leaves the left gun. */
 leftHand=false;lastHand:'right'|'left'='right';
 muzzle?:(left?:boolean)=>Vec3|undefined;
 /** Native hand rows and ped origin at the currently sampled character pose. */
 vehicleFirePose?:()=>{handMatrix:readonly (readonly number[])[];owner:readonly number[]}|undefined;
 /** Three CGeneral draw values per drive-by ray; engine-wide CRT lifetime is a caller boundary. */
 driveByRandom=()=>Math.floor(Math.random()*32768);
 /** Ordinary player FireInstantHit ignores its unflagged occupied/attached vehicle. Drive-by fire supplies its
  * own unconditional exclusion, and sniper/projectile/area paths keep their separate native rules. */
 instantHitIgnoredBody?:()=>RAPIER.RigidBody|undefined;
 /** The seated NPCs a bullet line can reach (traffic drivers, police crews): seat locals in car space. */
 seatedPeds?:(bikesOnly?:boolean,bodyHandle?:number)=>readonly SeatedTarget<SeatedVehicle>[];
 attachedPeds?:()=>readonly AttachedTarget[];
 private aimSeatKeys=new WeakMap<SeatedVehicle,Map<number|string,number>>();
 private nextAimSeatKey=-1;
 private seatKey(target:BulletRiderTarget){
  const slot=target.kind==='attached'?`attached:${target.attachmentId}`:target.seat;
  let seats=this.aimSeatKeys.get(target.car);if(!seats){seats=new Map();this.aimSeatKeys.set(target.car,seats);}
  let key=seats.get(slot);if(key===undefined){key=this.nextAimSeatKey--;seats.set(slot,key);}return key;
 }
 appendObjectTargets?:(targets:AimCandidate[])=>void;
 /** Touch lock-on uses the existing authored angular picker, with the native vehicle eligibility gate.
  * Stable negative seat keys cannot alias on-foot Rapier collider handles. Mouse rays do not use this list. */
 automaticAimTargets():AimCandidate[]{
  const targets:AimCandidate[]=[...(this.pedestrians()?.targets(false,'torso')??[])];
  for(const t of this.seatedPeds?.()??[]){
   if(t.neverTargeted||t.car.occupied||t.car.disposed||t.car.wrecked||t.seat===0&&t.car.driverDead||
    !pedCanBeTargettedVehicleWise(true,{bike:t.bike,pedTargetable:t.car.pedTargetable}))continue;
   const handle=this.seatKey(t);
   const position=seatedHeadPoint(t);
   targets.push({handle,position:{...position},crew:t.crew,vehicleBody:t.car.car.body.handle});
  }
  this.appendObjectTargets?.(targets);
  return targets;
 }
 /** A seated ped hit through the window: the host applies CPed damage and CTaskComplexDieInCar. */
 /** damage retains the legacy head-death amount for ambient crews; damageFactor is the weapon amount before
  * forced death, so a retained CPed can spend armour and apply weakness before its death calculation. */
 onSeatedShot?:(target:SeatedTarget<SeatedVehicle>,damage:number,weapon:number,piece?:number,creator?:ShotCreator,damageFactor?:number)=>'hit'|'killed'|undefined;
 onAttachedShot?:(target:AttachedTarget,damage:number,weapon:number,piece:number,creator:ShotCreator)=>'hit'|'killed'|undefined;
 /** Enemy mounted guns share the NPC world/tyre/occupant query, including CJ with his physical collider off. */
 npcSeatedShot?:SeatedShot;
 /** DoBulletImpact and CBulletInfo report contact sound only for a normal facing against the normalized shot. */
 private reportPedBulletHit(point:Vec3,normal:Vec3,direction:Vec3){
  const dot=direction.x*normal.x+direction.y*normal.y+direction.z*normal.z;
  if(dot<0)this.onPedBulletHit?.(point,Math.asin(Math.max(-1,Math.min(1,-dot)))*180/Math.PI);
 }
 /** A transferred vehicle head hit or direct rider hit keeps its native piece and samples health after damage.
  * The callback's result is authoritative: protected riders produce the contact sound without blood. */
 hitNpcSeatedBullet(target:'player'|BulletRiderTarget,contact:{point:Vec3;normal:Vec3;direction:Vec3;piece:number},weapon:number,apply:()=> 'hit'|'killed'|undefined){
  const {point,normal,direction,piece}=contact;
  this.reportPedBulletHit(point,normal,direction);
  const result=apply();
  if(result)this.fx?.bulletHit({point,normal,collider:target==='player'?this.sim.playerCollider.handle:this.seatKey(target),ped:{head:piece===9,dead:result==='killed'}},weapon>=25&&weapon<=27?4:8);
  return result;
 }
 private damageSeated(target:BulletRiderTarget,damage:number,weapon:number,sniper=false,piece=9,creator:ShotCreator='ped'){
  const result=target.kind==='attached'?this.onAttachedShot?.(target,damage,weapon,piece,creator):
   this.onSeatedShot?.(target,WeaponSystem.occupantDamage(target,damage,weapon,piece),weapon,piece,creator,damage);
  if(result){this.hits++;const cop=target.kind==='police'||target.pedType?.toUpperCase()==='COP',victim=target.crimeVictim??`seat:${this.seatKey(target)}`,dontCare=policeDontCareAboutPedType(target.pedType);
   // GenerateDamageEvent reports DAMAGED_PED, DoBulletImpact adds DAMAGE_CAR (CBulletInfo has a cop variant),
   // and CEventDamage queues its weapon/type-specific criminal event. The immediate calls have no cop variant otherwise.
   if(creator==='ped')this.onCrime?.(CRIME.damagedPed,victim,false,dontCare);
   const queued=criminalEventCrime(weapon,cop);
   // GenerateDamageEvent skips EventGroup::Add for a surviving TASK_SIMPLE_GANG_DRIVEBY victim.
   // IsCriminalEvent accepts a vehicle whose driver is CJ. A remotely controlled vehicle with no CJ driver is not
   // a criminal source; the two immediate reports above/below require an actual player-ped creator.
   if(creator!=='remote'&&queued!==CRIME.none&&(!target.activeDriveBy||result==='killed'))this.onCrime?.(queued,victim,true,dontCare);
   if(creator==='ped')this.onCrime?.(sniper&&cop?CRIME.damageCopCar:CRIME.damageCar,victim,false,dontCare);
   // DoBulletImpact's weapon practice excludes the player's own group, as the on-foot path does.
   if(creator==='ped'&&!target.crew)this.onHit?.(weapon);
  }
  return result;
 }
 /** CWorld::ProcessLineOfSightSectorList's bIncludeBikers path: these ped spheres can precede any vehicle hit. */
 bikerHit(source:Vec3,direction:Vec3,range:number,except?:unknown,passed?:ReadonlySet<number>){
  const own=except as {handle?:number;car?:{body?:{handle:number}}}|undefined,ownHandle=own?.car?.body?.handle??own?.handle;
  let nearest:ReturnType<typeof pedSphereHit>&{target:SeatedTarget<SeatedVehicle>}|undefined;
  for(const target of this.seatedPeds?.(true)??[]){
   if(!target.bike||target.canBeShot===false||target.car.disposed||target.car.wrecked||target.car.car.body.handle===ownHandle||passed?.has(this.seatKey(target)))continue;
   const spheres=target.hitSpheres?.();if(!spheres)continue;
   const hit=pedSphereHit(source,direction,nearest?.t??range,spheres);if(hit&&(!nearest||hit.t<nearest.t))nearest={...hit,target};
  }
  return nearest;
 }
 /** CWorld also tests the skinned model of a ped with m_pAttachedTo, independently of the carrier's seats. */
 directRiderHit(source:Vec3,direction:Vec3,range:number,except?:unknown,passed?:ReadonlySet<number>,shooter?:object){
  let nearest:ReturnType<typeof pedSphereHit>&{target:BulletRiderTarget}|undefined=this.bikerHit(source,direction,range,except,passed);
  for(const target of this.attachedPeds?.()??[]){
   if(target.rider===shooter||target.car.disposed||target.car.wrecked||passed?.has(this.seatKey(target)))continue;
   const limit=nearest?.t??range,bounds=target.hitBounds();
   if(!bounds||!pedBulletBoxHit(source,direction,limit,bounds))continue;
   const spheres=target.hitSpheres(),hit=spheres&&pedSphereHit(source,direction,limit,spheres);
   if(hit&&(!nearest||hit.t<nearest.t))nearest={...hit,target};
  }
  return nearest;
 }
 /** CWeapon::CheckForShootingVehicleOccupant (iOS 0x100498190): with the line's first hit a car (`hitBody`), the
  * nearest of that car's occupants whose head sphere the line enters within `range`, with the entry distance. The
  * shooter's own car (`except`) is never one. */
 seatedHit(source:Vec3,direction:Vec3,range:number,hitBody:unknown,except?:unknown,passed?:ReadonlySet<number>){
  // Bodies by handle: Rapier's collider.parent() may hand back a fresh wrapper for the same body.
  const hit=(hitBody as {handle?:number}|undefined)?.handle;if(hit===undefined)return undefined;
  const own=(except as {handle?:number;car?:{body?:{handle:number}}}|undefined);const ownHandle=own?.car?.body?.handle??own?.handle;
  if(hit===ownHandle)return undefined;
  const targets=(this.seatedPeds?.(false,hit)??[]).filter(t=>t.canBeShot!==false&&t.car.car.body.handle===hit&&(!passed||!passed.has(this.seatKey(t))));
  const heads=targets.map(t=>{const h=seatedHeadPoint(t);return {x:h.x,y:h.y+OCCUPANT_HEAD_LIFT,z:h.z};});
  const found=occupantHeadHit(source,direction,heads,range);
  return found&&{target:targets[found.index],t:found.t};
 }
 /** The damage a head hit on an occupant does: CPedDamageResponseCalculator::ComputeWillForceDeath kills outright with an
  * instant-hit gun unless the ped is spared critical hits. */
 static occupantDamage(target:Pick<SeatedTarget<SeatedVehicle>,'noCriticalHits'>,damage:number,weapon:number,piece=9){return piece===9&&!target.noCriticalHits&&isInstantHitGun(weapon)?Math.max(damage,1000):damage;}
 /** CAECollisionAudioEntity::ReportBulletHit: the struck collider, the hit point and asin(-dir·normal) in degrees. */
 onBulletHit?:(hit:RAPIER.RayColliderIntersection,point:Vec3,angle:number,vehicleHint?:boolean)=>void;
 /** A seated ped has no enabled collider of its own; its transferred contact still uses SURFACE_PED. */
 onPedBulletHit?:(point:Vec3,angle:number)=>void;
 /** FireOneInstantHitRound's missed-line water fallback: SURFACE_WATER_SHALLOW, at the sampled surface. */
 onWaterBulletHit?:(point:Vec3)=>void;
 /** DoBulletImpact / CBulletInfo::Update with a player ped creator; the world checks ENTITY_TYPE_BUILDING. */
 onPlayerBulletImpact?:(collider:number)=>void;
 onSound?:(event:import('../assets/nativeCombatAudio').CombatSound,weapon:number,position:Vec3,source?:'player'|'npc'|'aircraft'|'stealth')=>void;
 private reloadSoundId=-1;private reloadSoundA=false;private reloadSoundB=false;
 onUse?:(w:WeaponDefinition)=>void;
 /** Water surface height at a native x/y, when there is water there. */
 waterLevel?:(x:number,y:number,z?:number,touchingWater?:boolean)=>number|undefined;
 /** TriggerExplosion's object pass, for the scene's OBJECT.DAT props. Renderer-frame point. */
 onExplosion?:(point:Vec3,params:ExplosionParams,byPlayer:boolean)=>void;
 /** CCamera::CamShake from an explosion (0.6, a molotov 0.2, at its point) and CamShakeNoPos from a sniper shot (0.2). */
 onCamShake?:(strength:number,from?:Vec3)=>void;
 /** CPad::StartShake_Distance for the player's pad: an explosion's (300 ms at 128) and the player's own shot's (240 at
  * 128), felt within 70 units of the camera. */
 onPadShake?:(time:number,frequency:number,from:Vec3)=>void;
 /** CPad::StartShake for the player's pad, whatever the distance: an aircraft's guns and rockets. */
 onPadShakeDirect?:(time:number,frequency:number)=>void;
 /** CExplosion::AddExplosion's CShadows::AddPermanentShadow scorch, for every explosion. */
 onScorch?:(point:Vec3)=>void;
 /** CWeapon::DoBulletImpact's object branch for a bullet hitting a non-ped, non-vehicle collider. `incremental` marks a shotgun pellet. */
 /** DoBulletImpact on an object, preserving whether the player fired the round. */
 onObjectShot?:(hit:RAPIER.RayColliderIntersection,point:Vec3,incremental:boolean,sniper:boolean,weapon:number,byPlayer?:boolean)=>void;
 onObjectFireDamage?:FireWorld['damageObjects'];
 /** The melee swing CTaskSimpleFight plays: a combo stage, the ground attack or the moving attack. */
 onMeleeSwing?:(w:WeaponDefinition,swing:MeleeSwing,combo?:string)=>void;
 onHit?:(weapon:number)=>void;
 /** CCrime::ReportCrime (`queued` false) and CWanted::RegisterCrime from CEventDamage::ReportCriminalEvent (`queued` true). */
 onCrime?:(type:number,victim:string|undefined,queued?:boolean,dontCare?:boolean)=>void;
 /** CTaskSimpleStealthKill (keepTargetAlive): the attacker's KILL_Knife_Player sequence. */
 stealth?:{id:number;remaining:number;target:()=>Vec3|undefined};
 /** Seconds the KILL_Partial ready pose has been held on the current victim. */
 stealthReady=0;private stealthCandidate?:number;
 onStealth?:(seconds:number)=>void;
 onStealthAborted?:()=>void;
 stealthClipSeconds=2.67;
 interruptStealth(){
  const active=this.stealth;
  this.stealth=undefined;
  this.stealthReady=0;this.stealthCandidate=undefined;
  if(active)this.onStealthAborted?.();
 }
 /** CTaskSimpleStealthKill applies its shift in the attacker's local forward axis, through the ped's motion step. */
 stealthMotion(dt:number){
  const target=this.stealth?.target();if(!target)return;
  const p=this.sim.player.position,dx=target.x-p.x,dz=target.z-p.z;
  const gap=Math.hypot(dx,target.y-p.y,dz)-1;
  const shift=Math.abs(gap)>.02?Math.min(.05*dt/NATIVE_STEP,gap):0;
  return {facing:undefined,meleeFacing:Math.atan2(dx,dz),animationMotion:{x:0,z:shift},animationMotionSpace:'actor' as const};
 }
 /** Pending goggles_put_on animation before vision toggles. */
 goggles?:{kind:'nightvision'|'infrared';remaining:number};
 gogglesClipSeconds=.8;
 /** PLAYER_TAKE_OFF_GOGGLES (iOS 0x1002056d8): with goggles on, `animate` runs CTaskComplexUseGoggles (the clip, then
  * TakeOffGoggles) unless a clip is already running; otherwise CPed::TakeOffGoggles at once. */
 /** CPostEffects::SetNightVision and SetInfraredVision (iOS 0x100384da8, 0x100384dcc), as SET_NIGHT_VISION and
  * SET_INFRARED_VISION call them: on sets the one and clears the other; off clears only the one. */
 setVisionEffect(kind:'nightvision'|'infrared',on:boolean){if(on)this.vision=kind;else if(this.vision===kind)this.vision=null;}
 takeOffGoggles(animate:boolean){
  if(animate){if(this.vision&&!this.goggles)this.goggles={kind:this.vision,remaining:this.gogglesClipSeconds};}
  else{this.vision=null;this.goggles=undefined;}
 }
 /** The player's move blend ratio and sprint state, from the movement associations. */
 playerMove?:()=>{blendRatio:number;sprinting:boolean}|undefined;
 /** ProcessPlayerWeapon's KILL_Partial gate: the target button held with a weapon whose anim group is loaded (only the
  * knife's row names one, stealth_kn), a move blend ratio under 1.9, no sprint and no attack task running. */
 stealthTarget(){
  const info=this.inventory.info();if(!this.aiming||this.stealth||!info||info.animGroup!=='stealth_kn'||this.sim.player.health<=0||!this.sim.player.grounded)return undefined;
  const move=this.playerMove?.();if(move?move.blendRatio>=1.9||move.sprinting:this.sim.player.speed>=3)return undefined;
  // No attack task running: CTaskSimpleFight lives 2000 ms after a swing (fightStance), not just the swing itself.
  if(this.strike||this.inventory.cooldown>0||this.fightStance)return undefined;
  return this.pedestrians()?.stealthTarget?.(this.sim.player.position,this.lockCamera);
 }
 /** FIRE_SINGLE_BULLET's FireOneInstantHitRound: CBulletTraces::AddTrace(start, end, 0.02, 750, 150) and no gunshot
  * particles or impact effect. */
 singleRound(from:Vec3,to:Vec3){this.tracer(from,to,'aircraft',.75);}
 /** FireOneInstantHitRound: anonymous WEAPON_UZI_DRIVEBY damage to living peds, MICRO_UZI to vehicles.
  * No held-weapon ammo, player crime/skill credit, gunshot particles or DoBulletImpact blood. */
 fireInstantHitRound(from:Vec3,to:Vec3,intensity:number){
  const direction=new Vector3(to.x-from.x,to.y-from.y,to.z-from.z),range=direction.length();if(!(range>0&&Number.isFinite(range)))return;
  direction.divideScalar(range);const crowd=this.pedestrians(),options={};
  const hit:PedBulletIntersection|null|undefined=crowd?.bulletLine?crowd.bulletLine(from,direction,range,options):bulletLine(this.sim.world,from,direction,range,options),end=new Vector3(from.x,from.y,from.z).addScaledVector(direction,hit?.timeOfImpact??range);
  this.singleRound(from,end);
  if(!hit){const water=this.waterLevel?.(to.x,-to.z,to.y+10,true);if(water!==undefined)this.onWaterBulletHit?.({x:to.x,y:water,z:to.z});return;}
  let ped=false,vehicle=false;
  try{
   if(hit.collider.handle===this.sim.playerCollider.handle){ped=true;if(this.sim.player.health>0)this.sim.damagePlayer(intensity,false,{weapon:52,from});return;}
   if(crowd?.instantHitRound?.(hit.collider.handle,intensity,{x:direction.x,z:direction.z},end,hit.pedPiece)){ped=true;return;}
   const fleet=this.fleet(),body=hit.collider.parent()?.handle;
   const car=[...fleet?.cars??[]].find(c=>c.car.body.handle===body);
   if(car){vehicle=true;car.damage(intensity,undefined,false,undefined,{weapon:28,byPlayer:false,by:null});this.releaseExplosions();return;}
   for(const target of [...fleet?.boats??[],...fleet?.bikes??[]])if(target.body.handle===body){vehicle=true;target.damage(intensity,undefined,false,undefined,{weapon:28,byPlayer:false,by:null});return;}
   const plane=[...fleet?.planes??[]].find(p=>p.body.handle===body);if(plane){vehicle=true;if(plane.damage(intensity,28,false,null)&&!plane.bombTimerMs)this.explode(plane.body.translation(),EXPLOSION_TYPE.aircraft,plane,false);return;}
   vehicle=[...fleet?.trains??[]].some(t=>t.body.handle===body);
   if(!crowd?.instantHitRound)ped=!!crowd?.damageCollider(hit.collider.handle,intensity,direction,'bullet',{weapon:52,point:end,piece:hit.pedPiece,noSource:true,byPlayer:false});
  }finally{
   if(ped)this.reportPedBulletHit(end,hit.normal,direction);
   else{const dot=direction.x*hit.normal.x+direction.y*hit.normal.y+direction.z*hit.normal.z;if(dot<0)this.onBulletHit?.(hit,end,Math.asin(Math.max(-1,Math.min(1,-dot)))*180/Math.PI,vehicle);}
  }
 }
 npcShot(from:Vec3,to:Vec3,weapon=22,hit=true){this.tracer(from,to,'ped',.09);if(hit)this.effect('impact',to);this.fx?.gunshot(from,normalize(add(to,from,-1)),weapon,false);}
 /** Native FX (effects.fxp); the sphere effects remain as the fallback while it loads or when it is unavailable. */
 fx?:WeaponFxHost;
  constructor(readonly sim:Simulation,private pedestrians:()=>({damageCollider(handle:number,damage:number,direction:{x:number;z:number},kind?:DamageKind,hit?:{weapon?:number;point?:Vec3;piece?:number;noSource?:boolean;byPlayer?:boolean}):boolean|PedestrianVictim}&Pick<WorldPedestrians,'targets'|'frighten'>&Partial<Pick<WorldPedestrians,'stealthTarget'|'stealthKill'|'gunShot'|'pedPosition'|'bulletLine'|'bulletImpact'|'bodyHandles'|'trainsSkill'|'instantHitRound'|'driveByAimCandidates'|'groundMeleeTarget'|'standingMeleeHeading'|'canPistolWhip'|'meleePedContacts'>>)|undefined,private fleet:()=>(Pick<WorldFleet,'cars'|'boats'>&Partial<Pick<WorldFleet,'planes'|'bikes'|'trains'|'useDetonator'>>)|undefined){}
 installNative(data:NativeWeaponData){this.inventory.installNative(data);}
 get native(){return this.inventory.native;}
 /** CProjectileInfo::RemoveAllProjectiles: every grenade, rocket and satchel in flight or stuck is gone, unexploded. */
 removeAllProjectiles(){this.projectiles=[];}
 /** CProjectileInfo::AddProjectile of WEAPON_ROCKET_HS from something that is not a ped or a vehicle (a SAM site):
  * along `direction` at the rocket's speed, chasing the vehicle body `target` and turning as a rocket the player did not
  * fire does (a plain rocket with no target). The browser's axes. */
 launchHeatSeeker(origin:Vec3,direction:Vec3,target:number|undefined){
  if(this.projectiles.length>=MAX_PROJECTILES)return false;
  const forward=normalize(direction),kind=target===undefined?'rocket':'guided';
  this.projectiles.push({id:this.serial++,weapon:36,position:{...origin},velocity:launchVelocity(kind,forward),fuse:projectileFuse(kind,true),stuck:false,target,kind,owner:-1,forward,byPlayer:false});
  return true;
 }
 snapshot(){return {...this.inventory.snapshot(),throwing:this.throwing,attackButtonCounter:+this.attackButtonCounter.toFixed(3),lastThrowForce:+this.lastThrowForce.toFixed(4),native:!!this.native,ready:this.ready,aircraftShots:this.aircraftShots,fixedGunVolleys:this.fixedGunVolleys,hits:this.hits,explosions:this.explosions,projectiles:this.projectiles.length,bullets:this.bullets.length,hazards:this.hazards.length,heatSeek:{target:this.hsLock.marked??null,locked:this.hsLock.locked(this.nowMs)},fires:this.fires.active.length,pedFires:this.fires.active.flatMap(f=>f.target?.kind==='ped'?[f.target.key as number]:[]),areaShots:this.shots.length,shotProbe:this.shots.slice(-3).map(s=>({o:[+s.origin.x.toFixed(2),+s.origin.y.toFixed(2),+s.origin.z.toFixed(2)],v:+Math.hypot(s.velocity.x,s.velocity.y,s.velocity.z).toFixed(2),range:s.range,executed:s.executed,age:+s.age.toFixed(2)})),hand:this.lastHand,lock:this.lock?.handle??null,satchels:this.projectiles.filter(p=>p.weapon===39).length,vision:this.vision,parachute:this.parachute};}
 /** Every bullet line, as CWeapon's instant-hit fire hands it to CBirds::HandleGunShot. */
 onBulletLine?:(from:Vec3,to:Vec3)=>void;
 /** CBulletTraces::AddTrace for a bullet line: `player` and `ped` shots take the weapon wrapper (0x726AF0), aircraft guns
  * FireOneInstantHitRound's heavier streak. */
 onTrace?:(from:Vec3,to:Vec3,source:'player'|'ped'|'aircraft')=>void;
 /** CWorld::SprayPaintWorld for a spray-can shot at a native point, and the chime when it finished a tag. */
 onSprayPaint?:(point:[number,number,number],radius:number)=>{state:'notFound'|'discovered'|'painted';direction:readonly [number,number,number]}|undefined;onSprayPainted?:()=>void;
 private tracer(from:Vec3,to:Vec3,source:'player'|'ped'|'aircraft',life:number){this.onTrace?.(from,to,source);this.effect('tracer',from,to,life);}
 private effect(kind:WeaponEffect['kind'],from:Vec3,to=from,life=.12,radius=.1){if(kind==='tracer')this.onBulletLine?.(from,to);this.effects.push({id:this.serial++,kind,from:{...from},to:{...to},life,radius});if(this.effects.length>128)this.effects.shift();}
 /** CPlayerPed::ProcessControl on WeaponJustDown: the sniper rifle or a rocket launcher pressed outside its camera
  * weapon mode, or out of ammo in it, clicks (AE_FRONTEND_FIRE_FAIL_SNIPERRIFFLE 41 / _ROCKET 42). */
 fireFailEvent(){
  const id=this.inventory.selected;if(id!==34&&id!==35&&id!==36)return undefined;
  const info=this.inventory.info(),mode=info?firstPersonMode(id,info):undefined,ammo=this.inventory.ammo.get(id);
  const outOfAmmo=!ammo||ammo.clip<=0&&ammo.reserve<=0;
  if(mode&&this.firstPerson===mode&&!outOfAmmo)return undefined;
  return id===34?41:42;
 }
 /** The bullet line test along `direction`, for probes: the distance to what a shot there would hit. */
 lineOfFire(from:Vec3,direction:Vec3,range:number){return this.ray(from,direction,range)?.timeOfImpact;}
 /** NPC car guns share the animated-ped trace, excluding their carrier while retaining CJ's on-foot body. */
 npcBulletLine(from:Vec3,direction:Vec3,range:number,body:RAPIER.RigidBody){return this.ray(from,direction,range,body,undefined,false);}
 /** CWeapon's line tests pass doShootThroughCheck, so a shoot-through face (a chain-link fence) is flown through. */
 private ray(from:Vec3,direction:Vec3,range:number,body:RAPIER.RigidBody|null=this.sim.playerBody,filter?:(c:RAPIER.Collider)=>boolean,byPlayer=true):PedBulletIntersection|null|undefined{
  const options={isShootThrough:(hit:RAPIER.RayColliderIntersection)=>!!this.fx?.isShootThrough?.(hit),excludeCollider:byPlayer?this.sim.playerCollider:undefined,excludeBody:body??undefined,filter},crowd=this.pedestrians();
  if(crowd?.bulletLine)return crowd.bulletLine(from,direction,range,options);
  return bulletLine(this.sim.world,from,direction,range,options);
 }
 /** CTaskSimplePlayerOnFire's timer: when the player's current fire started, in game milliseconds. */
 private playerFireSince?:number;
 /** Whether the last damage() hit trains the weapon skill (see DoBulletImpact). */
 private hitTrains=false;
 private damage(handle:number,amount:number,direction:Vec3,explosive=false,kind:DamageKind=explosive?'explosion':'bullet',hit?:{weapon?:number;point?:Vec3;piece?:number;fight?:import('../combat/nativeDamageAnim').MeleeFight;pistolWhip?:boolean;push?:{x:number;z:number};byPlayer?:boolean;sniper?:boolean;creator?:ShotCreator}){
  // CWeapon::DoBulletImpact's test before CStats::UpdateStatsWhenWeaponHit, taken before the damage lands: a ped alive
  // and not in the player's group, a vehicle that can be damaged, is not bullet-proof and is not wrecked.
  this.hitTrains=false;
  const crowd=this.pedestrians();if(crowd?.trainsSkill)this.hitTrains=crowd.trainsSkill(handle);
  // The weapon id and hit point feed CEventDamage::ComputeAnim for pedestrians.
  const victim=crowd?.damageCollider(handle,amount,direction,kind,hit);
  if(victim){
   this.hits++;
   if(typeof victim==='object'){
    const id=`ped:${victim.id}`,cop=victim.pedType!==undefined?victim.pedType.toUpperCase()==='COP':victim.officer,creator=hit?.creator??'ped';
    const dontCare=victim.pedType!==undefined?policeDontCareAboutPedType(victim.pedType):undefined;
    const report=(type:number,queued=false)=>{if(dontCare!==undefined)this.onCrime?.(type,id,queued,dontCare);else if(queued)this.onCrime?.(type,id,true);else this.onCrime?.(type,id);};
    if(hit?.byPlayer!==false&&(kind==='melee'||kind==='bullet'||kind==='spray')){
     // GenerateDamageEvent reports DAMAGED_PED and adds the criminal event before the caller's impact report.
     if(creator==='ped')report(CRIME.damagedPed);
     const queued=criminalEventCrime(hit?.weapon??(kind==='melee'?0:kind==='spray'?41:22),cop);
     if(creator!=='remote'&&queued!==CRIME.none)report(queued,true);
     if(kind==='bullet'&&creator==='ped')report(hit?.sniper&&cop?CRIME.damageCopCar:CRIME.damageCar);
    }
    // CWorld::TriggerExplosion reports DAMAGE_CAR for each ped a ped's explosion reaches (WEAPON_EXPLOSION queues nothing).
    else if(kind==='explosion'&&hit?.byPlayer)report(CRIME.damageCar);
   }
   return true;
  }
  const vehicleHit={kind:kind==='melee'?'melee' as const:kind==='fire'?'fire' as const:'bullet' as const,byPlayer:hit?.byPlayer??(kind!=='explosion'),weapon:hit?.weapon};
   for(const car of this.fleet()?.cars??[]){for(let i=0;i<car.car.body.numColliders();i++)if(car.car.body.collider(i).handle===handle&&!car.wrecked){this.hits++;this.hitTrains=car.health>0&&car.canBeDamaged&&!car.proofs?.bullet;if(car.damage(amount,handle,explosive,kind==='bullet'?direction:undefined,{kind:kind==='melee'?'melee':kind==='fire'?'fire':'bullet',byPlayer:hit?.byPlayer??(kind!=='explosion'),weapon:hit?.weapon,point:kind==='bullet'?hit?.point:undefined})&&vehicleHit.byPlayer)this.onCrime?.(CRIME.destroyVehicle,`car:${car.car.body.handle}`);this.releaseExplosions();return true;}}
   for(const boat of this.fleet()?.boats??[])if(!boat.wrecked&&boat.body.numColliders()&&[...Array(boat.body.numColliders()).keys()].some(i=>boat.body.collider(i).handle===handle)){this.hits++;this.hitTrains=true;if(boat.damage(amount,handle,explosive,undefined,vehicleHit)&&vehicleHit.byPlayer)this.onCrime?.(CRIME.destroyVehicle,`boat:${boat.body.handle}`);return true;}
   // CWeapon::DoBulletImpact harms a bike as any vehicle (CVehicle::InflictDamage).
   for(const bike of this.fleet()?.bikes??[])if(!bike.wrecked&&[...Array(bike.body.numColliders()).keys()].some(i=>bike.body.collider(i).handle===handle)){this.hits++;this.hitTrains=bike.health>0;if(bike.damage(amount,handle,explosive,undefined,vehicleHit)&&vehicleHit.byPlayer)this.onCrime?.(CRIME.destroyVehicle,`bike:${bike.body.handle}`);return true;}
  for(const plane of this.fleet()?.planes??[])for(let i=0;i<plane.body.numColliders();i++)if(plane.body.collider(i).handle===handle&&plane.health>0){this.hits++;this.hitTrains=true;if(plane.damage(amount,explosive?51:hit?.weapon??-1,vehicleHit.byPlayer)){if(vehicleHit.byPlayer)this.onCrime?.(plane.helicopter?CRIME.destroyHeli:CRIME.destroyPlane,`plane:${plane.body.handle}`);if(!plane.bombTimerMs)this.explode(plane.body.translation(),EXPLOSION_TYPE.aircraft,plane,vehicleHit.byPlayer);}return true;}
  return false;
 }
 private radial(position:Vec3,radius:number,damage:number,ignitePeople=false,gas=false){
  const people=this.pedestrians()?.targets()??[];
  // CFire spreads to nearby peds as a 7000 ms burn instead of direct blast damage.
  if(ignitePeople&&this.native)for(const person of people)if(distance(position,person.position)<radius&&!this.burning.has(person.handle))this.burning.set(person.handle,7);
   // CWorld::SetPedsChoking walks the ped pool only: gas never hurts a vehicle.
   const targets=gas?people:[...(ignitePeople&&this.native?[]:people),...[...(this.fleet()?.planes??[])].filter(p=>p.health>0).map(p=>({handle:p.body.collider(0).handle,position:{...p.body.translation()}})),...[...(this.fleet()?.cars??[])].filter(c=>!c.wrecked).map(c=>({handle:c.car.body.collider(0).handle,position:{...c.car.body.translation()}})),...[...(this.fleet()?.boats??[])].filter(b=>!b.wrecked).map(b=>({handle:b.body.collider(0).handle,position:{...b.body.translation()}}))];
  for(const target of targets){const d=distance(position,target.position);if(d>=radius)continue;const dir=normalize(add(target.position,position,-1));
   const wall=this.sim.world.castRay(new RAPIER.Ray(position,dir),Math.max(0,d-.1),true,RAPIER.QueryFilterFlags.ONLY_FIXED);if(wall)continue;
   this.damage(target.handle,damage*(1-d/radius),dir,true);
  }
  if(gas){this.chokePlayer(position,radius,damage);return;}
  if(this.sim.playerBody.isEnabled()&&this.sim.playerCollider.isEnabled()&&this.sim.player.health>0){const center=this.sim.playerBody.translation(),d=distance(position,center);if(d<radius&&!this.sim.world.castRay(new RAPIER.Ray(position,normalize(add(center,position,-1))),Math.max(0,d-.1),true,RAPIER.QueryFilterFlags.ONLY_FIXED))this.sim.damagePlayer(damage*(1-d/radius));}
 }
 /** CWorld::SetPedsChoking on the player: a box 2r across and 10 high about the gas, no falloff and no wall test; a
  * ped in a vehicle, fire-proof (physicalFlags.bFireProof) or already burning is passed over. The hit is a
  * WEAPON_TEARGAS damage event, so CEventDamage::AffectsPed and the weapon-proof cheat judge it. */
 private chokePlayer(position:Vec3,radius:number,damage:number){
  if(!this.sim.playerBody.isEnabled()||!this.sim.playerCollider.isEnabled()||this.sim.player.health<=0)return;
  if(this.sim.playerProofs?.fire||this.fires.fireOn('player'))return;
  const p=this.sim.player.position,center={x:p.x,y:p.y+1,z:p.z};
  if(Math.abs(center.x-position.x)>radius||Math.abs(center.z-position.z)>radius||Math.abs(center.y-position.y)>5)return;
  this.sim.damagePlayer(damage,false,{weapon:17,from:{x:position.x,z:position.z}});
 }
 /** CExplosion::aExplosions, for the slot each blast takes and the script's TestForExplosionInArea. */
 readonly explosionSlots=new NativeExplosionSlots();
 /** CExplosion::AddExplosion: FX and sound, then CWorld::TriggerExplosion's one-shot damage and push. */
 private explode(position:Vec3,type:number=EXPLOSION_TYPE.grenade,victim?:object,byPlayer=false,makeSound=true){
  // AddExplosion makes nothing when every slot is taken.
  if(!this.explosionSlots.add(type,this.toNative(position),this.nowMs))return;
  const params=explosionParams(type);
  this.onCamShake?.(type===EXPLOSION_TYPE.molotov?.2:.6,position);
  // A molotov's burst shakes the camera only; every other the pads within reach too.
  if(type!==EXPLOSION_TYPE.molotov)this.onPadShake?.(300,128,position);
  // CExplosion::AddExplosion tests the ground under a molotov for water: there it makes no FX and no fires, but the
  // explosion itself stays, centred where it burst, and keeps setting peds and cars alight.
  let underwater=false;
  if(type===EXPLOSION_TYPE.molotov){
   const ground=this.sim.world.castRay(new RAPIER.Ray({...position,y:position.y+3},{x:0,y:-1,z:0}),6,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
   const at=ground?{...position,y:position.y+3-ground.timeOfImpact}:position,water=this.waterLevel?.(at.x,-at.z);
   underwater=water!==undefined&&at.y<water;
  }
  // CreateAndPlayFxWithSound: the FX and its sound together, -36 dB for a molotov, neither for a molotov that lands in
  // water, and neither for a grenade blast with a victim (the reversed case leaves that branch empty).
  const silent=underwater||type===EXPLOSION_TYPE.grenade&&!!victim;
  this.explosions++;if(!silent){if(makeSound)this.onSound?.('explosion',type===EXPLOSION_TYPE.molotov?-36:0,position);this.effect('explosion',position,position,.8,params.radius);this.fx?.explosion(type,position);}this.pedestrians()?.frighten(position,45,'explosion');
  if(params.force>0)this.blast(position,params,victim,byPlayer);
  if(type===EXPLOSION_TYPE.molotov){
   this.molotovs.push({position,remaining:params.durationMs/1000});if(!underwater)this.explosionFires(position,true,byPlayer);
  }else if(type===EXPLOSION_TYPE.rocket||type===EXPLOSION_TYPE.weakRocket||type===EXPLOSION_TYPE.object)this.explosionFires(position,false,byPlayer);
  this.onScorch?.(position);
 }
 /** CWorld::TriggerExplosionSectorList over peds, the player, vehicles and (through onExplosion) props.
  * Everything whose position is inside the radius is hit; there is no line-of-sight test. */
 private blast(position:Vec3,params:ExplosionParams,victim?:object,byPlayer=false){
  const toNative=(v:Vec3)=>({x:v.x,y:-v.z,z:v.y}),fromNative=(v:Vec3)=>({x:v.x,y:v.z,z:-v.y}),point=toNative(position);
  for(const person of this.pedestrians()?.targets()??[]){
   const falloff=explosionFalloff(params.radius,distance(position,person.position));if(!falloff)continue;
   const dir=explosionDirection(point,toNative(person.position));
   const hit=explosionOnPed({falloff,force:params.force,direction:dir,moveSpeed:{x:0,y:0,z:0},standing:!person.down});
   // ApplyMoveForce on a 70 kg ped: the horizontal velocity change in m/s.
   const push=fromNative({x:hit.impulse.x/70*50,y:hit.impulse.y/70*50,z:0});
   this.damage(person.handle,hit.damage,normalize({x:push.x||1e-4,y:0,z:push.z}),true,'explosion',{weapon:51,push:{x:push.x,z:push.z},byPlayer});
  }
  if(this.sim.playerBody.isEnabled()&&this.sim.playerCollider.isEnabled()&&this.sim.player.health>0){
   const falloff=explosionFalloff(params.radius,distance(position,this.sim.playerBody.translation()));
   if(falloff){
    // TriggerExplosionSectorList pushes CJ as any ped: min(mass/1400·falloff·force, mass/4) along the blast, and a
    // standing ped leaves the ground with 4 more up. WEAPON_EXPLOSION is no weapon type, so no damage anim or fall task
    // follows: he flies and lands.
    const p=this.sim.playerBody.translation(),v=this.sim.player,dir=explosionDirection(point,toNative({x:p.x,y:p.y,z:p.z}));
    const hit=explosionOnPed({falloff,force:params.force,direction:dir,moveSpeed:toNative({x:v.jumpMomentum.x/50,y:v.verticalSpeed/50,z:v.jumpMomentum.z/50}),standing:v.grounded});
    const push=fromNative({x:hit.impulse.x/70*50,y:hit.impulse.y/70*50,z:hit.impulse.z/70*50});
    this.sim.collisionPush.x+=push.x;this.sim.collisionPush.z+=push.z;
    if(push.y>0){v.verticalSpeed=Math.max(v.verticalSpeed,0)+push.y;v.grounded=false;}
    this.sim.damagePlayer(250*falloff,false,{weapon:51,from:{x:position.x,z:position.z}});
   }
  }
  for(const car of this.fleet()?.cars??[]){
   // TriggerExplosionSectorList passes an explosion-proof vehicle by before any damage or force.
   if(car.proofs?.explosion)continue;
   const body=car.car.body,at=body.translation(),falloff=explosionFalloff(params.radius,distance(position,at));if(!falloff)continue;
   const r=body.rotation(),q=new Quaternion(r.x,r.y,r.z,r.w),inv=q.clone().invert(),native=car.nativeBody;
   const localBrowser=new Vector3(position.x-at.x,position.y-at.y,position.z-at.z).applyQuaternion(inv);
   // The car model's axes: native x right, y forward (browser -z), z up (browser y).
   const local={x:localBrowser.x,y:-localBrowser.z,z:localBrowser.y};
   const toWorld=(v:Vec3)=>{const w=new Vector3(v.x,v.z,-v.y).applyQuaternion(q);return toNative({x:w.x,y:w.y,z:w.z});};
   const com=body.worldCom(),lin=body.linvel(),ang=body.angvel();
   const speedAt=(offset:Vec3)=>{const o=fromNative(offset),rel={x:at.x+o.x-com.x,y:at.y+o.y-com.y,z:at.z+o.z-com.z};return toNative({x:(lin.x+ang.y*rel.z-ang.z*rel.y)/50,y:(lin.y+ang.z*rel.x-ang.x*rel.z)/50,z:(lin.z+ang.x*rel.y-ang.y*rel.x)/50});};
   const hit=explosionOnVehicle({falloff,force:params.force,damagePercentage:params.damagePercentage,radius:params.radius,mass:native.mass,local,boundsMin:native.boundsMin,boundsMax:native.boundsMax,isVictim:car===victim,toWorld,speedAt});
   if(!car.wrecked&&car.damage(hit.damage,undefined,true,undefined,{byPlayer})&&byPlayer)this.onCrime?.(CRIME.destroyVehicle,`car:${body.handle}`);
   // ApplyTurnForce(force, point): turn speed += (point - centre of mass) x force / turn mass.
   const f=fromNative(hit.turnForce),pw=fromNative(hit.point),arm={x:at.x+pw.x-com.x,y:at.y+pw.y-com.y,z:at.z+pw.z-com.z};
   const torque={x:arm.y*f.z-arm.z*f.y,y:arm.z*f.x-arm.x*f.z,z:arm.x*f.y-arm.y*f.x},tm=native.turnMass;
   body.setAngvel({x:ang.x+torque.x/tm*50,y:ang.y+torque.y/tm*50,z:ang.z+torque.z/tm*50},true);
  }
  // CWorld::TriggerExplosionSectorList's vehicle loop reaches bikes too.
  for(const bike of this.fleet()?.bikes??[]){
   if(bike.wrecked)continue;const falloff=explosionFalloff(params.radius,distance(position,bike.body.translation()));if(!falloff)continue;
   // A BMX's rider is knocked off (KNOCK_OFF_TYPE_EXPLOSION) and takes the bike's own WEAPON_EXPLOSION damage: the
   // bike never shields him, as a motorbike's frame does.
   if(bike.motorbike===false&&bike.occupied){bike.explosionKnockOff?.();this.sim.damagePlayer(Math.trunc(1100*falloff*params.damagePercentage),false,{weapon:51,from:{x:position.x,z:position.z}});}
   if(bike.damage(1100*falloff*params.damagePercentage,undefined,true,undefined,{byPlayer})&&byPlayer)this.onCrime?.(CRIME.destroyVehicle,`bike:${bike.body.handle}`);
  }
  for(const boat of this.fleet()?.boats??[]){if(boat.wrecked)continue;const falloff=explosionFalloff(params.radius,distance(position,boat.body.translation()));if(falloff&&boat.damage(1100*falloff*params.damagePercentage,undefined,true,undefined,{byPlayer})&&byPlayer)this.onCrime?.(CRIME.destroyVehicle,`boat:${boat.body.handle}`);}
  for(const plane of this.fleet()?.planes??[]){if(plane.health<=0)continue;const falloff=explosionFalloff(params.radius,distance(position,plane.body.translation()));if(falloff&&plane.damage(1100*falloff*params.damagePercentage,51,byPlayer)&&byPlayer){this.onCrime?.(plane.helicopter?CRIME.destroyHeli:CRIME.destroyPlane,`plane:${plane.body.handle}`);}}
  this.onExplosion?.(position,params,byPlayer);
 }
 private hazard(kind:Hazard['kind'],position:Vec3,radius:number,remaining=kind==='flame'?6:9){if(this.hazards.length>=16)this.hazards.shift();this.hazards.push({kind,position:{...position},radius,remaining,tick:0});}
 /** A plane or helicopter (EXPLOSION_AIRCRAFT, with its follow-up rockets while it lasts), a boat (EXPLOSION_BOAT) or a
  * bike blowing up. CBike::BlowUpCar is unreversed; its Vice City ancestor uses EXPLOSION_CAR. */
 vehicleExplosion(position:Vec3,kind:'aircraft'|'boat'|'bike'='aircraft',victim?:()=>Vec3|undefined,byPlayer=false){
  this.explode(position,kind==='boat'?EXPLOSION_TYPE.boat:kind==='bike'?EXPLOSION_TYPE.car:EXPLOSION_TYPE.aircraft,undefined,byPlayer);
  if(kind==='aircraft'&&victim)this.aircraftExplosions.push({victim,byPlayer,remainingMs:explosionParams(EXPLOSION_TYPE.aircraft).durationMs,frameMs:0});
 }
 /** Development: add an explosion of a native type at a renderer-frame point. */
 /** CExplosion::AddExplosion from the script: no creator; `makeSound` false leaves out only the blast's sound. */
 debugExplosion(position:Vec3,type:number,makeSound=true){this.explode(position,type,undefined,false,makeSound);}
 /** CWorld::UseDetonator (0x5660B0) for the player: the sticky bombs he had a bomb shop fit go off half a second on,
  * and CProjectileInfo::RemoveDetonatorProjectiles sets off every satchel. */
 useDetonator(){
  this.fleet?.()?.useDetonator?.();
  const bombs=this.projectiles.filter(p=>p.weapon===39);this.projectiles=this.projectiles.filter(p=>p.weapon!==39);for(const b of bombs)this.explode(b.position,EXPLOSION_TYPE.grenade,undefined,b.byPlayer);
 }
 /** The EXPLOSION_ROCKET a burning aircraft nobody flies sets off where it is. */
 burningAircraftExplosion(position:Vec3){this.explode(position,EXPLOSION_TYPE.rocket);}

 /** CAutomobile::TankControl passes FindPlayerPed as the cannon blast's creator. */
 tankCannonExplosion(position:Vec3){this.explode(position,EXPLOSION_TYPE.tankFire,undefined,true);}
 /** CObject::Explode: EXPLOSION_OBJECT (radius 10) half a unit above the object. */
 objectExplosion(position:Vec3){this.explode({...position,y:position.y+.5},EXPLOSION_TYPE.object);}
 /** CAutomobile::BlowUpCar (0x6B3780): independent box-relative offsets along the right and forward axes,
  * then subtract 0.5 to 1.5 times the box height along world up. */
 private releaseExplosions(){
  for(const car of this.fleet()?.cars??[]){
   if(!car.pendingExplosion)continue;car.pendingExplosion=false;
   // BlowUpCarCutSceneNoExtras: EXPLOSION_MOLOTOV at the car's own position.
   const cutscene=car.cutsceneExplosion;
   if(cutscene){car.cutsceneExplosion=undefined;const p=car.car.body.translation();this.explode({x:p.x,y:p.y,z:p.z},EXPLOSION_TYPE.molotov,car,false,cutscene.sound);continue;}
   const body=car.car.body,p=body.translation(),r=body.rotation(),q=new Quaternion(r.x,r.y,r.z,r.w),max=car.assets.collision?.bounds.max??[0,0,0];
   const type=car.assets.vehicle.type,spread=type==='car'||type==='quad'?.75:.1,random=()=>Math.floor(Math.random()*32768)/32767;
   const x=(random()*2-1)*spread*max[0],forward=(random()*2-1)*spread*max[1],drop=(random()+.5)*max[2];
   const at=new Vector3(x,0,-forward).applyQuaternion(q).add(p);at.y-=drop;
   // BlowUpCar's culprit: the player for a bomb he set off.
   this.explode(at,car.modelId===441||car.modelId===564?EXPLOSION_TYPE.quickCar:EXPLOSION_TYPE.car,car,car.explosionByPlayer);car.explosionByPlayer=false;
  }
 }
  /** A loaded player car drive-by uses its native hand/vehicle ray when an explicit look side is supplied. */
  fireDriveby(car:import('../simulation/WorldCar').WorldCar,camera:{origin:Vec3;direction:Vec3},look?:'left'|'right'){
   if(!car.occupied||car.wrecked)return false;
   return this.drivebyShot({half:car.assets.collision?.bounds.max[0]??1,body:car.car.body,position:car.car.body.translation(),look,nativeDriveBy:look?{modelId:car.modelId,vehicleType:0,subtype:0}:undefined},camera);
  }
  /** Player drive-bys from boats (CVehicle::DoDriveByShootings runs for player
   * boats too): same one-handed set over the gunwale the camera faces. */
  fireDrivebyBoat(boat:import('../simulation/WorldBoat').WorldBoat,camera:{origin:Vec3;direction:Vec3}){
   if(!boat.occupied||boat.wrecked)return false;
   return this.drivebyShot({half:boat.assets.collision!.bounds.max[0],body:boat.body,position:boat.body.translation()},camera);
  }
  /** A rider's drive-by (the same SMG set): from the rider ahead of the bike, or out of the side he looks to. */
  fireDrivebyBike(bike:import('../simulation/WorldBike').WorldBike,camera:{origin:Vec3;direction:Vec3},look:'forward'|'left'|'right'){
   if(!bike.occupied||bike.wrecked)return false;
   return this.drivebyShot({half:bike.assets.collision?.bounds.max[0]??.4,body:bike.body,position:bike.body.translation(),look,nativeDriveBy:{modelId:bike.modelId,vehicleType:bike.quad?0:9,subtype:bike.quad?2:[481,509,510].includes(bike.modelId)?10:9}},camera);
  }
  /** CWorld query membership and ordering use the host's active ped/occupant pools. Native aim filters run afterward. */
  private driveByAimQuery(start:readonly number[],end:readonly number[],own:RAPIER.RigidBody){
   const f=Math.fround,delta=end.map((v,i)=>f(v-start[i])),square=f(f(f(delta[0]*delta[0])+f(delta[1]*delta[1]))+f(delta[2]*delta[2])),radius=f(Math.sqrt(square)),radiusSq=f(radius*radius),out:DriveByAimTarget[]=[];
   const append=(p:Vec3,state=0,sameVehicle=false)=>{
    const position=[f(p.x),f(-p.z),f(p.y)],dx=f(position[0]-f(start[0])),dy=f(position[1]-f(start[1]));
    if(out.length<16&&f(f(dx*dx)+f(dy*dy))<=radiusSq)out.push({position,state,sameVehicle});
   };
   const crowd=this.pedestrians(),peds=crowd?.driveByAimCandidates?.()??crowd?.targets(true).map(p=>({position:p.position,state:0}))??[];
   for(const ped of peds)append(ped.position,ped.state);
   for(const ped of this.seatedPeds?.()??[]){if(ped.car.disposed)continue;append(ped.hitOrigin?.()??seatWorldPoint(ped.car,ped.local),0,ped.car.car.body.handle===own.handle);}
   return out;
  }
  private drivebyShot(vehicle:{half:number;body:RAPIER.RigidBody;position:Vec3;look?:'forward'|'left'|'right';nativeDriveBy?:{modelId:number;vehicleType:number;subtype:number}},camera:{origin:Vec3;direction:Vec3}){
   const w=this.inventory.weapon;
   if(this.sim.player.health<=0||!DRIVEBY_WEAPONS.has(w.id))return false;
   if(!(vehicle.nativeDriveBy&&this.inventory.driveByActive?this.inventory.fireFromCar():this.inventory.fire()))return false;
   this.lastHand='right';this.leftHand=false;
   this.onUse?.(w);
   const firePose=vehicle.nativeDriveBy&&this.vehicleFirePose?.(),standard=vehicle.nativeDriveBy&&this.inventory.native&&nativeWeaponInfo(this.inventory.native,w.id,1),info=firePose&&standard?standard:this.inventory.info();
   if(vehicle.nativeDriveBy&&firePose&&standard){
    const metadata=vehicle.nativeDriveBy,body=nativeMatrixOf(vehicle.body.rotation(),vehicle.body.translation()),v=vehicle.body.linvel(),left=vehicle.look==='left',right=vehicle.look==='right';
    const input:BikeShotInput={vehicleMatrix:[body.right,body.forward,body.up,body.position],handMatrix:firePose.handMatrix,velocity:[v.x/50,-v.z/50,v.y/50],fireOffset:standard.fireOffset,range:standard.weaponRange,timeStep:Math.fround(this.planeGunStepSeconds*50),left,right,vehicleType:metadata.vehicleType,random:[this.driveByRandom(),this.driveByRandom(),this.driveByRandom()]};
    const seed=nativeBikeShot(input),peds=this.driveByAimQuery(seed.start,seed.end,vehicle.body),aim=driveByAutoAim({start:seed.start,end:seed.end,owner:firePose.owner,vehicle:body.position,subtype:metadata.subtype,model:metadata.modelId,hasOwner:true,aimVehicles:false,peds,vehicles:[]});
    const source={x:seed.start[0],y:seed.start[2],z:-seed.start[1]},target={x:aim.end[0],y:aim.end[2],z:-aim.end[1]},direction=normalize(add(target,source,-1)),range=distance(target,source);
    this.onSound?.('fire',w.id,{...vehicle.position});this.pedestrians()?.gunShot?.(source,false,undefined,target);this.onCrime?.(CRIME.fireWeapon,'player');
    return this.fireInstantHit(w,this.inventory.info()??standard,source,direction,vehicle.body,range,false);
   }
   const p=vehicle.position,q=vehicle.body.rotation(),quat=new Quaternion(q.x,q.y,q.z,q.w);
   const right=new Vector3(1,0,0).applyQuaternion(quat),dir=normalize(camera.direction);
   const side=vehicle.look==='left'?-1:vehicle.look==='right'?1:dir.x*right.x+dir.y*right.y+dir.z*right.z>=0?1:-1;
   const ahead=new Vector3(0,0,-1).applyQuaternion(quat);
   const source=vehicle.look==='forward'?{x:p.x+ahead.x*.4,y:p.y+1.1,z:p.z+ahead.z*.4}:{x:p.x+right.x*side*(vehicle.half+.5),y:p.y+1.2,z:p.z+right.z*side*(vehicle.half+.5)};
   this.onSound?.('fire',w.id,{...p});
   const range=w.range,sight=this.ray(camera.origin,dir,range,vehicle.body),target=add(camera.origin,dir,sight?.timeOfImpact??range);
   const resolved=normalize(add(target,source,-1));
   this.pedestrians()?.gunShot?.(source,false,undefined,target);
   this.onCrime?.(CRIME.fireWeapon,'player');
  if(info&&(w.kind==='bullet'||w.kind==='shotgun'))return this.fireInstantHit(w,info,source,resolved,vehicle.body);
  const hit=this.ray(source,resolved,range,vehicle.body),end=add(source,resolved,hit?.timeOfImpact??range);
  this.tracer(source,end,'player',.065);
  if(hit){this.effect('impact',end);if(this.damage(hit.collider.handle,w.damage,resolved,false,'bullet',{weapon:w.id,point:end})&&this.hitTrains)this.onHit?.(w.id);}
  return true;
 }
 /** CTaskSimpleThrowProjectile::ProcessPed each frame: the button counter while the button is down, the start clip
  * handing over to WEAPON_throw or WEAPON_throwu, and the projectile at the throw clip's fire frame. */
 private stepThrow(dt:number){
  const s=this.throwState;if(!s)return;
  const weapon=this.inventory.weapon;
  // ProcessPed ends the task with nothing thrown once the active weapon is not a thrown one, and MakeAbortable ends it
  // on a fall-down or fatal damage event; otherwise CWeapon::Fire throws whichever thrown weapon is active.
  if(!THROWN_KINDS.has(weapon.kind)||this.sim.knockdown>0||this.sim.player.health<=0){this.interruptThrow();return;}
  // ControlThrow receives button-up from the on-foot task. The secondary throw still advances during a physical hit.
  if(!s.released){if(this.fireHeld||s.fadeAt!==undefined)s.heldMs+=dt*1000;else s.released=true;}
  s.elapsed+=dt;
  const faded=s.fadeAt===0||s.fadeAt!==undefined&&s.elapsed-s.fadeAt>=1/BE_HIT_BLEND_RATE;
  const seconds=(name:string)=>this.throwClipSeconds?.(name)??({[THROW_START_CLIP]:.2,[THROW_CLIP]:.87,[THROW_UP_CLIP]:.67} as Record<string,number>)[name];
  if(s.clip===THROW_START_CLIP){
   // Auto-removing the windup calls its finish callback too. The player's throw has no target, so WEAPON_throw plays.
   if(faded||s.elapsed>=seconds(THROW_START_CLIP)){
    s.clip=throwClip({buttonReleased:s.released,satchel:weapon.id===39});s.elapsed=0;s.fadeAt=undefined;this.onThrowClip?.(s.clip);
   }
   return;
  }
  // UpdateBlend removes a fully faded association before its animation time can cross the fire marker.
  if(faded){this.interruptThrow();return;}
  const info=this.inventory.info(),fireTime=info?throwFireTime(s.clip,info):s.clip===THROW_CLIP?.2667:.2;
  if(!s.fired&&throwFiresNow(fireTime,s.elapsed,dt)){
   s.fired=true;this.attackButtonCounter=throwButtonCounter(s.heldMs);this.lastThrowForce=this.attackButtonCounter*THROW_FORCE_PER_COUNTER;
   if(this.launchThrown(weapon,info&&this.throwOrigin?.(s.clip,s.elapsed,info.fireOffset)))s.spentWeapon=weapon.id;
  }
  if(s.elapsed>=seconds(s.clip)){this.throwState=undefined;this.attackButtonCounter=0;}
 }
 /** CWeapon::Fire for the thrown projectile at the fire frame: the ammunition, the sound, the crime and the projectile. */
 private launchThrown(w:WeaponDefinition,handOrigin?:Vec3){
  if(this.sim.player.health<=0||!this.sim.playerBody.isEnabled()||!this.inventory.fire())return false;
  this.onSound?.('fire',w.id,this.sim.player.position);
  const h=this.sim.player.heading,forward={x:Math.sin(h),y:0,z:Math.cos(h)};
  let source=handOrigin??{...this.sim.player.position,y:this.sim.player.position.y+(this.sim.player.crouched?.9:1.3)};
  // CWeapon::FireProjectile: the origin is pushed forward until it is at least 0.3 in front of the ped.
  const ahead=(source.x-this.sim.player.position.x)*forward.x+(source.z-this.sim.player.position.z)*forward.z;
  if(ahead<.3)source=add(source,forward,.3-ahead);
  // CWeapon::Fire's CEventGunShot is silent for tear gas, as for the silenced pistol.
  this.pedestrians()?.gunShot?.(source,w.id===17);
  this.onCrime?.(CRIME.explosion,'player');
  // FireProjectile's line of sight (buildings, vehicles and objects): from the origin taken back onto the ped's own
  // plane to the origin, 0.6 further forward when it is above the ped's centre (1 above his feet).
  const feet=this.sim.player.position,centre={x:feet.x,y:feet.y+1,z:feet.z};
  const along=(source.x-centre.x)*forward.x+(source.z-centre.z)*forward.z,losFrom=add(source,forward,-along);
  const losTo=source.y-centre.y>0?add(source,forward,.6):source,gap=distance(losFrom,losTo);
  const peds=this.pedestrians()?.bodyHandles;
  const blocked=gap>1e-6&&!!this.sim.world.castRay(new RAPIER.Ray(losFrom,normalize(add(losTo,losFrom,-1))),gap,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,this.sim.playerCollider,this.sim.playerBody,c=>!peds?.has(c.parent()?.handle??-1));
  let spawn:Vec3|undefined=source,force=this.lastThrowForce;
  if(blocked){
   spawn=undefined;
   if(w.kind==='grenade'||w.kind==='satchel'){
    // FireProjectile in the iOS executable (0x100496de8–0x100497050) puts the projectile behind the thrower
    // with zero throw force when TestSphereAgainstWorld finds room. A ped in that sphere triggers RemoveNotAdd.
    const behind={x:centre.x-forward.x,y:centre.y-.4,z:centre.z-forward.z};
    const ped=this.sim.world.intersectionWithShape(behind,{x:0,y:0,z:0,w:1},new RAPIER.Ball(.3),
     RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,this.sim.playerCollider,this.sim.playerBody,c=>c.solverGroups()===PED_SOLVER_GROUPS);
    if(ped)this.explode(source,EXPLOSION_TYPE.grenade,undefined,true);
    else{spawn=behind;force=0;}
   }else if(w.kind==='molotov')this.explode(source,EXPLOSION_TYPE.molotov,undefined,true);
   // RemoveNotAdd (0x10049254c) bursts a Molotov or explosive charge on the spot and does nothing for tear gas.
  }
  // AddProjectile checks for a free slot at release and throws along the ped's heading. FireProjectile still spends
  // the throw when the pool is full (the iOS AddProjectile returns false at 0x100492048, which FireProjectile ignores).
  if(spawn&&this.projectiles.length<MAX_PROJECTILES)this.projectiles.push({id:this.serial++,weapon:w.id,position:{...spawn},velocity:projectileVelocity(w.kind,forward,force),fuse:projectileFuse(w.kind,false),stuck:false,byPlayer:true});
  // CWeapon::Fire: a thrown satchel gives the detonator a charge, and after the last satchel the hand goes to it.
  if(w.id===39){this.inventory.give(40,1);const left=this.inventory.ammo.get(39)!;if(left.clip+left.reserve<=0)this.inventory.select(40);}
  return true;
 }
 /** CProjectileInfo::IsProjectileInRange (0x739860): whether a live projectile's position lies in the native box (x, y, z
  * min to max, CBox::IsPointInside), destroying those inside when asked. Only grenades, tear gas, molotovs and rockets
  * count: a satchel is skipped. */
 projectilesInBox(min:Vec3,max:Vec3,destroy=false){
  let found=false;
  this.projectiles=this.projectiles.filter(p=>{
   if(!['grenade','gas','molotov','rocket','guided'].includes(weaponById(p.weapon)?.kind??''))return true;
   const x=p.position.x,y=-p.position.z,z=p.position.y;
   if(!(x>=min.x&&x<=max.x&&y>=min.y&&y<=max.y&&z>=min.z&&z<=max.z))return true;
   found=true;return !destroy;
  });
  return found;
 }
 fireAircraft(plane:WorldPlane,rocket=false){
  if(!(plane.occupied||plane.remoteControlled)||plane.health<=0||!plane.armed||rocket&&this.aircraftOrdnanceCooldown>0||this.sim.player.health<=0)return false;
  const gunRate=({447:40,464:40,476:80,520:17} as Record<number,number>)[plane.modelId]??60;
  if(!rocket&&!vehicleGunReady(this.nowMs,this.vehicleGunTimes.get(plane)??0,gunRate))return false;
  // FirePlaneGuns and FireUnguidedMissile fire a fresh CWeapon each time: an aircraft's guns and rockets never run out.
  if(rocket&&(!plane.rocketsArmed||this.projectiles.length+2>MAX_PROJECTILES))return false;
  // GetPlaneGunsRateOfFire (Seasparrow 40, Rustler 80, Hydra 17, others 60 ms) and GetPlaneOrdnanceRateOfFire (Hunter and
  // Hydra 500, Rustler and Seasparrow 1000 ms).
  if(rocket)this.aircraftOrdnanceCooldown=({425:.5,520:.5,476:1,447:1} as Record<number,number>)[plane.modelId]??.35;
  else this.vehicleGunTimes.set(plane,this.nowMs>>>0);
  this.aircraftShots++;
  // FirePlaneGuns fires a CWeapon of WEAPON_MINIGUN (Hunter, Hydra) or WEAPON_M4 (Rustler, Seasparrow): its weapon.dat
  // damage and range.
  const q=new Quaternion().copy(plane.body.rotation()),direction=new Vector3(0,0,-1).applyQuaternion(q),position=plane.body.translation(),from=new Vector3(0,0,-Math.min(6,plane.assets.collision!.bounds.radius)).applyQuaternion(q).add(position);
  // FireUnguidedMissile: two rockets a press, each from the ordnance position (right, forward, up in the model) moved
  // ahead by the frame's forward travel.
  if(rocket){const [ox,oy,oz]=plane.ordnancePosition(),v=plane.body.linvel(),ahead=Math.max(0,direction.dot(new Vector3(v.x,v.y,v.z)))/50,origin=new Vector3(ox,oz,-oy).applyQuaternion(q).add(position).addScaledVector(direction,ahead);
   // AddProjectile for a vehicle's rocket: along the vehicle's forward at 0.4 units a frame plus its own speed.
   const launch=launchVelocity('rocket',{x:direction.x,y:direction.y,z:direction.z},0,Math.hypot(v.x,v.y,v.z));
   for(let i=0;i<2;i++)this.projectiles.push({id:this.serial++,weapon:35,position:origin.clone(),velocity:{...launch},fuse:projectileTuning('rocket').fuse,stuck:false,owner:plane.body.handle,byPlayer:true,forward:{x:direction.x,y:direction.y,z:direction.z}});}
  else this.fireAircraftGun(plane,true);
  this.onSound?.('fire',rocket?35:38,from,'aircraft');this.onCrime?.(rocket?CRIME.explosion:CRIME.fireWeapon,'player');
  // FireUnguidedMissile shakes the player's pad 240 ms at 160; FireFixedMachineGuns 240 at the model's GetModelGunInfo
  // frequency (the Hunter and Cargobob 160, the Seasparrow, RC Baron and Mavericks 92, the Rustler 225, the Hydra 123).
  const gunFrequency=PLANE_GUN_SHAKE[plane.modelId];
  if(rocket)this.onPadShakeDirect?.(240,ROCKET_SHAKE);else if(gunFrequency)this.onPadShakeDirect?.(240,gunFrequency);
  return true;
 }
 /** FirePlaneGuns through the model's gun dummy or native hard point. Enemy rounds include CJ in the line test and
  * carry their creator through damage; only the player's shots report his crimes or shake his controller. */
 private fireAircraftGun(plane:WorldPlane,byPlayer:boolean){
  const weapon=plane.modelId===476||plane.modelId===447||plane.modelId===464?31:38,q=new Quaternion().copy(plane.body.rotation());
  const direction=new Vector3(0,0,-1).applyQuaternion(q),position=plane.body.translation();
  const cycle=plane.modelId===476?((this.planeGunCycles.get(plane)??0)+1)%3:0;if(plane.modelId===476)this.planeGunCycles.set(plane,cycle);
  const [x,y,z]=plane.gunPosition?.(cycle)??planeGunPosition(plane.modelId,cycle),velocity=plane.body.linvel();
  const from=new Vector3(x,z,-y).applyQuaternion(q).add(position).addScaledVector(new Vector3(velocity.x,velocity.y,velocity.z),this.planeGunStepSeconds);
  this.fireMountedGun(plane.body,from,direction,weapon,byPlayer,undefined,plane.occupied);
 }
 /** Player-status Predator guns; independent of the driver's drive-by permission and inventory. */
 fireBoatFixedGuns(boat:import('../simulation/WorldBoat').WorldBoat,pressed:boolean,forward:boolean,gunOff=false,nowMs=this.nowMs){
  if(boat.modelId!==430||!boat.occupied||boat.wrecked)return false;
  let guns=this.fixedBoatGuns.get(boat);if(!guns){guns=new NativeFixedMachineGuns();this.fixedBoatGuns.set(boat,guns);}
  const native=(v:Vec3):[number,number,number]=>[Math.fround(v.x),Math.fround(-v.z),Math.fround(v.y)];
  const shots=guns.step(nowMs,pressed,forward,gunOff||boat.gunSwitchedOff,()=>{
   const q=new Quaternion().copy(boat.body.rotation()),axis=(x:number,y:number,z:number)=>native(new Vector3(x,y,z).applyQuaternion(q));return [...axis(1,0,0),0,...axis(0,0,-1),0,...axis(0,1,0),0,...native(boat.body.translation()),0];
  },()=>Math.floor(Math.random()*32768),shot=>{
   // Native order: first spread, aim and hit, then the second barrel's random draws and fresh target query.
   const position=native(boat.body.translation()),candidates:FixedGunAimTarget[]=[],fleet=this.fleet();
   const add=(vehicle:{disposed?:boolean;wrecked?:boolean;assets:{collision?:{bounds:{radius:number}}|null}},body:RAPIER.RigidBody)=>{if(vehicle.disposed||!body.isEnabled())return;candidates.push({position:native(body.translation()),radius:vehicle.assets.collision?.bounds.radius??0,scorched:vehicle.wrecked,self:body.handle===boat.body.handle});};
   for(const car of fleet?.cars??[])add(car,car.car.body);for(const vehicle of [...fleet?.boats??[],...fleet?.bikes??[],...fleet?.planes??[]])add(vehicle,vehicle.body);
   // Trains occupy the query's 15-entry budget before DoTankDoomAiming rejects their status.
   for(const train of fleet?.trains??[])if(!train.disposed&&train.body.isEnabled())candidates.push({position:native(train.body.translation()),radius:train.asset.collision?.bounds.radius??0,status:6});
   const end=aimFixedMachineGun(position,shot.start,shot.end,candidates);this.fireInstantHitRound({x:shot.start[0],y:shot.start[2],z:-shot.start[1]},{x:end[0],y:end[2],z:-end[1]},shot.intensity);
  });if(!shots.length)return false;
  this.fixedGunVolleys++;this.onSound?.('fire',31,boat.body.translation(),'aircraft');return true;
 }
 private fireMountedGun(body:RAPIER.RigidBody,from:Vector3,direction:Vector3,weapon:number,byPlayer:boolean,fxOptions?:Parameters<WeaponFxHost['gunshot']>[4],playerDriver=false){
  const info=this.inventory.info(weapon),amount=info?.damage??35,range=info?.weaponRange??400;
  const hit=this.ray(from,direction,range,body,undefined,byPlayer),reach=hit?.timeOfImpact??range;
  const direct=byPlayer&&(this.onSeatedShot||this.onAttachedShot)?this.directRiderHit(from,direction,reach,body):undefined;
  const tyre=this.tyreHit(from,direction,direct?.t??reach,body);
  const seatedPlayer=byPlayer&&!tyre&&!direct&&hit&&this.onSeatedShot?this.seatedHit(from,direction,range,hit.collider.parent(),body):undefined;
  const occupant=tyre?undefined:direct??seatedPlayer;
  const seated=!byPlayer?this.npcSeatedShot?.(from,direction,range,body,hit?.collider.parent(),{distance:tyre?.t??reach,tyre:!!tyre}):undefined;
  const end=from.clone().addScaledVector(direction,occupant?.t??seated?.t??tyre?.t??reach);
  this.tracer(from,end,'aircraft',.1);this.fx?.gunshot(from,direction,weapon,true,fxOptions);
  if(occupant){
   const piece='piece' in occupant?occupant.piece:9;
   const normal='normal' in occupant?occupant.normal:normalize(add(end,add(seatedHeadPoint(occupant.target),{x:0,y:OCCUPANT_HEAD_LIFT,z:0}),-1));
   this.reportPedBulletHit(end,normal,direction);
   const result=this.damageSeated(occupant.target,amount,weapon,false,piece,playerDriver?'vehicle':'remote');
   if(result)this.fx?.bulletHit({point:end,normal,collider:this.seatKey(occupant.target),ped:{head:piece===9,dead:result==='killed'}},8);
  }else if(seated)seated.hit(amount,weapon);
  else if(tyre)tyre.car.burstTyre(tyre.wheel,true,byPlayer?'player':'ped');
  else if(hit){
   const blood=this.hitFx(hit,end,8,weapon,direction,{byPlayer,playerPedCreator:false});
   if(!byPlayer&&hit.collider.handle===this.sim.playerCollider.handle){const accepted=this.sim.damagePlayer(amount,false,{weapon,from,piece:hit.pedPiece});blood?.(accepted);}
   else{const accepted=this.damage(hit.collider.handle,amount,direction,false,'bullet',{weapon,point:end,piece:hit.pedPiece,byPlayer,creator:byPlayer?(playerDriver?'vehicle':'remote'):undefined});blood?.(accepted);}
  }
 }
 /** The SCM command creates a fresh minigun, independent of the held weapon and its ammo; timestamp is shared
  * with regular plane guns, and script gunfire itself adds no player-input crime or controller shake. */
 fireHunterGun(vehicle:object,body:RAPIER.RigidBody,matrix:HunterGunMatrix,nowMs:number,timeStep:number,byPlayer:boolean,bounds?:{center:readonly number[];radius:number}){
  if(!vehicleGunReady(nowMs,this.vehicleGunTimes.get(vehicle)??0,150))return false;
  const v=body.linvel(),origin=hunterGunOrigin(matrix,{x:Math.fround(v.x/50),y:Math.fround(-v.z/50),z:Math.fround(v.y/50)},timeStep);
  const from=new Vector3(origin.x,origin.z,-origin.y),direction=new Vector3(matrix.forward.x,matrix.forward.z,-matrix.forward.y).normalize();
  const c=bounds?.center??[0,0,0],center={x:matrix.position.x+matrix.right.x*c[0]+matrix.forward.x*c[1]+matrix.up.x*c[2],y:matrix.position.z+matrix.right.z*c[0]+matrix.forward.z*c[1]+matrix.up.z*c[2],z:-(matrix.position.y+matrix.right.y*c[0]+matrix.forward.y*c[1]+matrix.up.y*c[2])};
  this.fireMountedGun(body,from,direction,38,byPlayer,{shell:{direction:[0,Math.fround(.1)],size:Math.fround(.025),creator:{position:{x:matrix.position.x,y:matrix.position.z,z:-matrix.position.y},center,radius:bounds?.radius??0}}},byPlayer&&(vehicle as {occupied?:boolean}).occupied===true);
  this.vehicleGunTimes.set(vehicle,nowMs>>>0);this.aircraftShots++;this.onSound?.('fire',38,from,'aircraft');return true;
 }

 /** Attack missions target FindPlayerVehicle only; dogfight targets the player's vehicle or his ped.
  * The native missile check directly calls AddProjectile, independently of FireUnguidedMissile's model gates. */
 private updateAIPlaneWeapons(previousMs:number){
  if(this.sim.player.health<=0)return;
  const f=this.fleet();if(!f)return;
  const attackers=[...f.planes??[]].filter(plane=>{
   const mission=plane.planePilot?.mission;
   return !plane.occupied&&plane.health>0&&!plane.frozen&&!plane.helicopter&&
    (mission===MISSION_PLANE_ATTACK_PLAYER||mission===MISSION_PLANE_ATTACK_PLAYER_POLICE||mission===MISSION_PLANE_DOG_FIGHT_PLAYER);
  });
  if(!attackers.length)return;
  const ride=[...f.cars].find(carriesPlayer)?.car.body??
   [...f.boats??[],...f.bikes??[],...f.planes??[]].find(carriesPlayer)?.body;
  for(const plane of attackers){
   const mission=plane.planePilot!.mission;
   const target=ride??(mission===MISSION_PLANE_DOG_FIGHT_PLAYER?this.sim.playerBody:undefined);
   const q=new Quaternion().copy(plane.body.rotation()),forward=new Vector3(0,0,-1).applyQuaternion(q),position=plane.body.translation();
   const request=planeWeaponRequests(position,forward,target?.translation(),plane.weaponSelection,this.nowMs,previousMs);
   const rate=({447:40,476:80,520:17} as Record<number,number>)[plane.modelId]??60;
   if(request.guns&&plane.armed&&vehicleGunReady(this.nowMs,this.vehicleGunTimes.get(plane)??0,rate)){
    this.vehicleGunTimes.set(plane,this.nowMs>>>0);this.fireAircraftGun(plane,false);this.aircraftShots++;
    this.onSound?.('fire',plane.modelId===476||plane.modelId===447||plane.modelId===464?31:38,position,'aircraft');
   }
   if(request.missile&&target&&this.projectiles.length<MAX_PROJECTILES){
    const origin=new Vector3().copy(position).addScaledVector(forward,4).addScaledVector(new Vector3(0,1,0).applyQuaternion(q),-3);
    const v=plane.body.linvel();
    this.projectiles.push({id:this.serial++,weapon:36,position:origin,velocity:launchVelocity('guided',forward,1,Math.hypot(v.x,v.y,v.z)),
     fuse:projectileTuning('guided').fuse,stuck:false,target:target.handle,kind:'guided',owner:plane.body.handle,forward,byPlayer:false});
    this.aircraftShots++;this.onSound?.('fire',36,origin,'aircraft');
   }
  }
 }
 /** SteerAIHeliToAttackPlayer calls the shared gun check and the helicopter's unguided-rocket check.
  * FindPlayerEntity selects CJ on foot or his occupied vehicle; these helpers use native Z-up float32 order. */
 private updateAIHelicopterWeapons(previousMs:number){
  if(this.sim.player.health<=0)return;
  const fleet=this.fleet();if(!fleet)return;
  const attackers=[...fleet.planes??[]].filter(heli=>heli.helicopter&&!heli.occupied&&!heli.remoteControlled&&!heli.frozen&&heli.health>0&&
   (heli.heliPilot?.mission===MISSION_HELI_ATTACK_PLAYER||heli.heliPilot?.mission===MISSION_HELI_ATTACK_PLAYER_FLY_AWAY));
  if(!attackers.length)return;
  const ride=[...fleet.cars].find(carriesPlayer)?.car.body??[...fleet.boats??[],...fleet.bikes??[],...fleet.planes??[]].find(carriesPlayer)?.body;
  const p=this.sim.player.position,target=ride?.translation()??{x:p.x,y:p.y+PED_ORIGIN_HEIGHT,z:p.z};
  const native=(v:Vec3)=>({x:v.x,y:-v.z,z:v.y});
  for(const heli of attackers){
   const q=new Quaternion().copy(heli.body.rotation()),position=heli.body.translation(),forward=new Vector3(0,0,-1).applyQuaternion(q),right=new Vector3(1,0,0).applyQuaternion(q);
   const request=heliWeaponRequests(native(position),native(right),native(forward),native(target),heli.weaponSelection,this.nowMs,previousMs),rate=heli.modelId===447?40:60;
   if(request.guns&&heli.armed&&vehicleGunReady(this.nowMs,this.vehicleGunTimes.get(heli)??0,rate)){
    this.vehicleGunTimes.set(heli,this.nowMs>>>0);this.fireAircraftGun(heli,false);this.aircraftShots++;
    this.onSound?.('fire',heli.modelId===447?31:38,position,'aircraft');
   }
   if(request.rocket&&this.projectiles.length<MAX_PROJECTILES){
    const r=request.rocket,origin=new Vector3(r.origin.x,r.origin.z,-r.origin.y),direction={x:r.direction.x,y:r.direction.z,z:-r.direction.y},v=heli.body.linvel();
    this.projectiles.push({id:this.serial++,weapon:35,position:origin,velocity:launchVelocity('rocket',direction,1,Math.hypot(v.x,v.y,v.z)),
     fuse:projectileTuning('rocket').fuse,stuck:false,kind:'rocket',owner:heli.body.handle,forward:direction,byPlayer:false});
    this.aircraftShots++;this.onSound?.('fire',35,origin,'aircraft');
   }
  }
 }
 /** Random offset inside the native free-aim crosshair circle (CPlayerPed::GetWeaponRadiusOnScreen). */
 private aimSpread(direction:Vec3,info:NativeWeaponInfo){
  // CWeapon::FireInstantHit's third-person free aim (iOS 0x1004951c0; PC's is unreversed). The player's
  // m_nWeaponAccuracy is 95 for a gun he can aim (100 otherwise), so the spread is (100 − 95) / the row's accuracy,
  // halved ducking, and none for a shotgun. It is scaled by min(15 / range, 1) × 0.75 × m_fAttackButtonCounter: the
  // first shot is exact. The end of the 3 × range line then sits on a circle of that radius, swept once a second by
  // the game clock (not at random), and each shot adds damage / 25 to the counter.
  if(!hasWeaponFlag(info,WEAPON_FLAG.canAim)||info.type===25||info.type===26||info.type===27)return direction;
  const base=Math.fround((100-95)/info.accuracy)*(this.sim.player.crouched?.5:1);
  const radius=base*Math.min(15/info.weaponRange,1)*(.75*this.attackButtonCounter);
  this.attackButtonCounter+=info.damage/25;this.gunTaskUntilMs=this.nowMs+GUN_TASK_LINGER_MS;
  if(radius===0)return direction;
  const theta=this.nowMs*Math.fround(.0062831854),length=3*info.weaponRange;
  const right=normalize({x:-direction.z,y:0,z:direction.x}),up=normalize({x:-direction.y*direction.x,y:direction.x**2+direction.z**2,z:-direction.y*direction.z});
  return normalize(add(add(direction,right,Math.sin(theta)*radius/length),up,Math.cos(theta)*radius/length));
 }
 /** Until when the gun task (CTaskSimpleUseGun) counts as running after a shot fired without aiming. */
 private gunTaskUntilMs=-Infinity;
  /** Camera selects a target; a separate muzzle ray prevents firing through nearby walls. */
  fire(camera:{origin:Vec3;direction:Vec3},facing=this.sim.player.heading,lockedPed?:number){
   // Attachment disables the ped's collision, without disabling his weapon task. Seated bodies are disabled.
   const w=this.inventory.weapon;if(!this.ready||this.sim.player.health<=0||this.sim.player.swimming||!this.sim.playerBody.isEnabled())return false;
  // CWeapon::Fire does nothing with the parachute: player_parachute.scm opens it on the button the fire reads, and
  // without the script the browser's own canopy stands in for it.
  if(w.kind==='parachute'&&(this.sim.player.grounded||this.scriptParachute()))return false;
  // CTaskSimpleThrowProjectile: a throwable's press starts WEAPON_start_throw; the projectile leaves at the throw
  // clip's fire frame (stepThrow), where the ammunition is spent.
  if(THROWN_KINDS.has(w.kind)){
   if(this.throwState)return false;
   const ammo=this.inventory.ammo.get(w.id);if(this.inventory.cooldown>0||this.inventory.reloading||!ammo||this.inventory.magazine()&&ammo.clip<=0)return false;
   this.throwState={clip:THROW_START_CLIP,elapsed:0,heldMs:0,released:!this.fireHeld,fired:false};
   this.onThrowClip?.(THROW_START_CLIP);return true;
  }
  if((w.kind==='rocket'||w.kind==='guided')&&this.projectiles.length>=MAX_PROJECTILES)return false;
  const info=this.inventory.info(),twin=!!info&&hasWeaponFlag(info,WEAPON_FLAG.twinPistol);
  // A b1stPerson weapon only gets PlayerPassiveControlGun outside its camera weapon mode: it cannot fire.
  const mode=info?firstPersonMode(w.id,info):undefined;
  if(mode&&this.firstPerson!==mode)return false;
  if(w.kind==='melee'&&this.stealthReady>=1/16){
   // The victim is the one KILL_Partial was readied on (m_pTargetedObject), not a fresh pick at the press.
   const target=this.stealthTarget();
   // Pressing attack with KILL_Partial blended past 0.5 starts the stealth kill instead of a melee swing.
   // CTaskSimplePlayerOnFoot::ProcessPlayerWeapon reports CRIME_STAB_PED whoever the victim is.
   if(target&&target.id===this.stealthCandidate){
    const liveTarget=this.pedestrians()?.stealthKill?.(target.id,this.sim.player.position);
    if(liveTarget){
     this.stealth={id:target.id,remaining:this.stealthClipSeconds,target:liveTarget};this.stealthReady=0;
     this.onSound?.('impact',w.id,this.sim.player.position,'stealth');this.onCrime?.(CRIME.stabPed,`ped:${target.id}`);this.onStealth?.(this.stealthClipSeconds);this.onHit?.(w.id);return true;
    }
   }
  }
  // ProcessPlayerWeapon: an instant-hit or area gun fired at a ped in reach swings the butt instead (PISTOLWHIP).
  if(info&&(info.fire==='instant'||info.fire==='area')&&this.inventory.cooldown<=0&&!this.inventory.reloading){
   const {position,crouched}=this.sim.player;
   if(this.lastWhipWeapon!==w.id&&this.pedestrians()?.canPistolWhip?.(position,facing,lockedPed)){
    const stage=NATIVE_PISTOL_WHIP_STAGE,duration=this.onPistolWhip?.(crouched)??13/30;
    this.lastWhipWeapon=w.id;
    this.strike={remaining:stage.hit,weapon:w.id,damage:stage.damage,move:crouched?1:0,stage,whip:true};
    this.inventory.cooldown=Math.max(stage.hit,duration);
    return true;
   }
   this.lastWhipWeapon=undefined;
  }
  // A press while a combo move plays waits for its chain frame (CTaskSimpleFight chains moves; ProcessPed is a stub).
  if(w.kind==='melee'&&(this.inventory.cooldown>0||this.strike?.weapon===w.id)&&info&&meleeComboFor(this.inventory.meleeCombo(w.id))){this.meleeQueued=w.id;return false;}
  if(!this.inventory.fire())return false;this.onUse?.(w);this.onSound?.('fire',w.id,this.sim.player.position);
  // CTaskComplexUseGoggles: goggles_put_on runs first; PutOnGoggles/TakeOffGoggles apply when it finishes.
  if(w.kind==='nightvision'||w.kind==='infrared'){if(!this.goggles)this.goggles={kind:w.kind,remaining:this.gogglesClipSeconds};return true;}
  if(w.kind==='parachute'){this.parachute=true;return true;}
  if(w.kind==='camera'){this.photoRequested=true;return true;}
  // CWeapon::Fire's WEAPON_DETONATOR: CWorld::UseDetonator, then m_AmmoInClip = m_TotalAmmo = 1 and the shot's
  // decrement leaves the detonator empty, however many satchels were thrown.
  if(w.kind==='detonator'){const ammo=this.inventory.ammo.get(w.id);if(ammo){ammo.clip=0;ammo.reserve=0;}this.useDetonator();return true;}
  if(mode==='sniper'&&info)return this.fireSniper(w,info,camera);
  // CTaskSimpleUseGun::SetPedPosition fires the right hand first, and twin pistols' left hand straight after it.
  const left=false;this.lastHand='right';this.leftHand=false;
  const shotBody=(w.kind==='bullet'||w.kind==='shotgun'?this.instantHitIgnoredBody?.():undefined)??this.sim.playerBody;
  const handSource=(leftHand:boolean)=>{let at={...this.sim.player.position,y:this.sim.player.position.y+(this.sim.player.crouched?.9:1.3)};
   const m=w.kind==='bullet'||w.kind==='shotgun'||info?.fire==='area'?this.muzzle?.(leftHand):undefined;
   if(m&&distance(at,m)<3&&!this.ray(at,normalize(add(m,at,-1)),distance(at,m),shotBody))at={...m};return at;};
  let source=handSource(left);
  const range=info&&info.fire!=='melee'?playerAimReach(w.kind,info):w.range;
  let direction=normalize(camera.direction);
  if(w.kind==='melee')direction={x:Math.sin(facing),y:0,z:Math.cos(facing)};
  else {
   // CCamera::Find3rdPersonCamTargetVector: the crosshair line starts where it passes the muzzle (the camera source moved
   // along it by the muzzle's projection), so nothing between the camera and CJ is the sight, and the range counts from there.
   const along=Math.max(0,(source.x-camera.origin.x)*direction.x+(source.y-camera.origin.y)*direction.y+(source.z-camera.origin.z)*direction.z);
   const start=add(camera.origin,direction,along),sight=this.ray(start,direction,range,shotBody),reach=sight?.timeOfImpact??range;
   const rider=info&&(w.kind==='bullet'||w.kind==='shotgun')?this.bikerHit(start,direction,reach,shotBody):undefined;
   const target=add(start,direction,rider?.t??reach);
   direction=normalize(add(target,source,-1));
  }
  if(w.kind==='melee'){
   // The press makes (or drives) the fight task, with 2000 ms of idle life from here.
   this.fightStanceUntilMs=this.nowMs+2000;
   const heldComboName=info?this.inventory.meleeCombo(w.id):undefined,heldCombo=meleeComboFor(heldComboName);
   if(heldComboName&&heldCombo){
    const flags=playerMeleeMoves(heldComboName,this.inventory.allowedAttackMoves);
    // ChooseAttackPlayer uses AMOVING at PEDMOVE_JOG or faster (iOS 0x1003aa6a4). The aimed shuffle is a fight stance.
    const moving=!this.aiming&&this.sim.footMove!=='still'&&this.meleeRunHeld?.()!==false;
    const crowd=this.pedestrians(),{position:feet,heading}=this.sim.player;
    const downed=moving?undefined:crowd?.groundMeleeTarget?.(feet,heading,heldCombo.ground.radius);
    const special=moving?MELEE_MOVE_FLAG.moving:downed?MELEE_MOVE_FLAG.ground:0;
    const fallback=!!special&&!(flags&special),comboName=fallback?'UNARMED':heldComboName,combo=fallback?NATIVE_MELEE_COMBOS.UNARMED:heldCombo;
    const durations=this.meleeClips?.(comboName)?.durations;
    const lastStage=flags&MELEE_MOVE_FLAG.attack3?2:flags&MELEE_MOVE_FLAG.attack2?1:0;
    const now=this.nowMs/1000;
    const chaining=!special&&w.id===this.meleeWeapon&&this.meleeCombo===comboName&&this.meleeStage<lastStage;
    this.meleeStage=chaining?nextChainIndex(this.meleeStage,now-this.meleeAt,combo.stages[this.meleeStage].chain):0;
    this.meleeWeapon=w.id;this.meleeCombo=comboName;this.meleeAt=special?-Infinity:now;
    const turn=downed?Math.atan2(downed.position.x-feet.x,downed.position.z-feet.z):crowd?.standingMeleeHeading?.(feet,heading);
    const swing:MeleeSwing=moving?{kind:'moving'}:downed?{kind:'ground'}:{kind:'attack',stage:this.meleeStage as 0|1|2};
    const move=swing.kind==='attack'?combo.stages[swing.stage]:combo[swing.kind];
    const duration=swing.kind==='attack'?durations?.attacks[swing.stage]:durations?.[swing.kind];
    const end=Math.max(move.hit,duration??move.chain);
    this.meleeTurn=turn===undefined?undefined:{heading:turn,until:this.nowMs+end*1000};
    this.onMeleeSwing?.(w,swing,comboName);
    // With no further link the native task lets the terminal attack finish its animation.
    this.inventory.cooldown=swing.kind==='attack'&&swing.stage===lastStage?end:this.nextMoveAfter(move,duration);
    this.strike={remaining:move.hit,weapon:w.id,damage:move.damage,move:moving?4:downed?3:this.meleeStage,
     stage:move,target:downed?.handle,combo:comboName};
    return true;
   }
   this.meleeWeapon=w.id;
   const hit=this.sim.world.castShape(source,{x:0,y:0,z:0,w:1},direction,new RAPIER.Ball(.45),.01,w.range,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,this.sim.playerCollider,this.sim.playerBody);
   // Without WEAPON.DAT there is no melee.dat combo: the swing cuts whatever is in front at once.
   if(hit){this.damage(hit.collider.handle,w.damage,direction,false,'melee',{weapon:w.id});this.onSound?.('impact',w.id,source);this.effect('impact',add(source,direction,hit.time_of_impact));}
   this.onMeleeSwing?.(w,{kind:'attack',stage:0});
   return true;
  }
  // CEventGunShot, with bHasNoSound for the silenced pistol, and its CEventGunShotWhizzedBy along the aim.
  this.pedestrians()?.gunShot?.(source,w.id===23,undefined,add(source,direction,range));
  // FIRE_WEAPON for each shot (FireSniper, DoBulletImpact) and EXPLOSION for CWeapon::FireProjectile; FireAreaEffect
  // (flamethrower, spray can, extinguisher) reports with no victim, which CCrime::ReportCrime ignores.
  if(!['flame','spray','extinguisher'].includes(w.kind))this.onCrime?.(['rocket','guided','grenade','molotov','satchel'].includes(w.kind)?CRIME.explosion:CRIME.fireWeapon,'player');
  if(info&&(w.kind==='bullet'||w.kind==='shotgun')){
   const fired=this.fireInstantHit(w,info,source,direction,shotBody,range);
   if(fired&&twin&&this.inventory.fireAgain()){this.lastHand='left';this.leftHand=true;this.fireInstantHit(w,info,handSource(true),direction,shotBody,range);}
   return fired;
  }
  if(['bullet','shotgun'].includes(w.kind)){
   const right=normalize({x:-direction.z,y:0,z:direction.x}),up=normalize({x:-direction.y*direction.x,y:direction.x**2+direction.z**2,z:-direction.y*direction.z});
   for(let i=0;i<w.pellets;i++){const angle=i*2.399963+(this.inventory.shots%11)*.3,r=w.spread*(1-this.inventory.proficiency*.25)*(w.pellets>1?Math.sqrt((i+.5)/w.pellets):this.aiming?.2:1),dir=normalize(add(add(direction,right,Math.cos(angle)*r),up,Math.sin(angle)*r));const hit=this.ray(source,dir,w.range,shotBody),end=add(source,dir,hit?.timeOfImpact??w.range);this.tracer(source,end,'player',.065);if(hit){this.effect('impact',end);if(this.damage(hit.collider.handle,w.damage,dir,false,'bullet',{weapon:w.id,point:end})&&this.hitTrains)this.onHit?.(w.id);}}
   return true;
  }
  if(info?.fire==='area'){this.addAreaShot(w.id,info,source,add(source,direction,range));this.fx?.areaEffect(w.id,source,direction);return true;}
  if(['flame','spray','extinguisher'].includes(w.kind)){
   const hit=this.ray(source,direction,w.range),end=add(source,direction,hit?.timeOfImpact??w.range);this.effect(w.kind as 'flame'|'spray'|'extinguisher',source,end,.25,.45);
   if(hit&&w.damage)this.damage(hit.collider.handle,w.damage,direction,false,'bullet',{weapon:w.id,point:end});
   // Without WEAPON.DAT there are no CShotInfo shots: put out fires within 4 of the spray's end.
   if(w.kind==='extinguisher')this.fires.extinguishPoint(this.toNative(end),4);
   return true;
  }
  const rocket=w.kind==='rocket'||w.kind==='guided';
  // CWeapon::FireProjectile starts the player's rocket one unit along the first-person camera's front.
  if(mode&&isRocketMode(mode)){direction=normalize(camera.direction);source=add(source,direction);}
  let target:number|undefined;
  if(w.kind==='guided'&&this.hsLock.locked(this.nowMs)&&this.hsLock.pressedTime){
   // FireProjectile: once CWeaponEffects::IsLockedOn (the red crosshair's rotation), pick again from CJ's position
   // along his heading.
   const feet=this.sim.player.position;
   target=pickHeatSeekTarget(this.heatSeekCandidates(),{x:feet.x,y:feet.y+1,z:feet.z},{x:Math.sin(facing),y:0,z:Math.cos(facing)},1.2,{preferred:this.hsLock.lastTarget});
  }
  // With nothing picked the heat-seeker's projectile type becomes WEAPON_ROCKET, flying as a plain rocket.
  const kind=w.kind==='guided'&&target===undefined?'rocket':w.kind;
  const projectile:Projectile={id:this.serial++,weapon:w.id,position:{...source},velocity:projectileVelocity(kind,direction),fuse:projectileFuse(kind,rocket),stuck:false,target,kind,forward:normalize(direction),byPlayer:true};
  this.projectiles.push(projectile);return true;
 }
 /** CWeapon::FireSniper (0x73AAC0): a CBulletInfo bullet from the camera along its front at 16 units a frame with the
  * STD row's damage, a FIRE_WEAPON crime and gunshot/whizz events, with the pad's shake and CamShakeNoPos(0.2). */
 private fireSniper(w:WeaponDefinition,info:NativeWeaponInfo,camera:{origin:Vec3;direction:Vec3}){
  const source={...camera.origin},direction=normalize(camera.direction);
  this.onCrime?.(CRIME.fireWeapon,'player');
  this.pedestrians()?.gunShot?.(source,false,undefined,add(source,direction,16*40));
  // CWeapon::FireSniper: CamShakeNoPos(0.2) with the pad's shake.
  this.onCamShake?.(.2);this.onPadShake?.(240,128,source);
  // CBulletInfo::AddBullet takes the first free slot; with none free the shot is lost.
  if(this.bullets.length<8)this.bullets.push({weapon:w.id,damage:info.damage,position:source,direction,destroyAt:this.nowMs+1000,passed:new Set()});
  return true;
 }
 /** CBulletInfo::Update (0x7360D0): each frame a bullet moves velocity × TimeStep / 2 (400 m/s) and the first thing on
  * that stretch takes the hit, until its second is up.
  * - A ped takes the damage event (the hit point picks the body piece) and stops the bullet at the hit point for the frame.
  * - A car takes InflictDamage, or a wheel bursts; an object or building takes the impact.
  * - The bullet then flies on through what it hit. The original restarts the line on the ped's surface; here a ped
  *   already hit is skipped. */
 private updateBullets(dt:number){
  for(let i=this.bullets.length-1;i>=0;i--){
   const b=this.bullets[i];
   if(this.nowMs>b.destroyAt){this.bullets.splice(i,1);continue;}
   const reach=400*dt;let next=add(b.position,b.direction,reach);
   // CWorld::IsInWorldBounds: ±3000 across the map.
   if(Math.abs(next.x)>=3000||Math.abs(next.z)>=3000){this.bullets.splice(i,1);continue;}
   const hit=this.ray(b.position,b.direction,reach,this.sim.playerBody,c=>!b.passed.has(c.handle));
   const direct=this.onSeatedShot||this.onAttachedShot?this.directRiderHit(b.position,b.direction,hit?.timeOfImpact??reach,this.sim.playerBody,b.passed):undefined;
   const tyre=this.tyreHit(b.position,b.direction,direct?.t??hit?.timeOfImpact??reach);
   const seated=!tyre&&!direct&&hit&&this.onSeatedShot?this.seatedHit(b.position,b.direction,reach,hit.collider.parent(),this.sim.playerBody,b.passed):undefined;
   if(tyre){const at=add(b.position,b.direction,tyre.t);if(tyre.car.burstTyre(tyre.wheel,true,'player'))this.onHit?.(b.weapon);this.effect('impact',at);}
   else if(direct){
    const point=add(b.position,b.direction,direct.t);b.passed.add(this.seatKey(direct.target));next=point;
    this.effect('impact',point);this.damageSeated(direct.target,b.damage,b.weapon,true,direct.piece);
    // CBulletInfo::Update emits eight blood particles for every piece; DoBulletImpact's head scaling is separate.
    this.fx?.bulletHit({point,normal:direct.normal,collider:this.seatKey(direct.target),ped:{head:false,dead:false}},8);
    this.reportPedBulletHit(point,direct.normal,b.direction);
   }
   else if(seated){
    // CBulletInfo::Update calls CheckForShootingVehicleOccupant before switching on the hit entity's type.
    const point=add(b.position,b.direction,seated.t);b.passed.add(this.seatKey(seated.target));next=point;
    const head=seatedHeadPoint(seated.target),normal=normalize(add(point,{x:head.x,y:head.y+OCCUPANT_HEAD_LIFT,z:head.z},-1));
    this.effect('impact',point);this.damageSeated(seated.target,b.damage,b.weapon,true);
    this.fx?.bulletHit({point,normal,collider:this.seatKey(seated.target),ped:{head:false,dead:false}},8);
    this.reportPedBulletHit(point,normal,b.direction);
   }
   else if(hit){
    const point=add(b.position,b.direction,hit.timeOfImpact),ped=hit.pedPiece!==undefined||this.pedestrians()?.targets().some(t=>t.handle===hit.collider.handle);
    const blood=this.hitFx(hit,point,8,b.weapon,b.direction,{sniper:true});
    // CBulletInfo::Update only damages what it hits (or bursts a tyre); the car push is DoBulletImpact's alone.
    if(ped){b.passed.add(hit.collider.handle);next=point;}
    const accepted=this.damage(hit.collider.handle,b.damage,b.direction,false,'bullet',{weapon:b.weapon,point,piece:hit.pedPiece,sniper:true});blood?.(accepted);
    if(accepted&&this.hitTrains)this.onHit?.(b.weapon);
   }
   if(b.weapon===34)this.testSniperCollision(b.position,next);
   b.position=next;
  }
 }
 /** CHeli::TestSniperCollision (0x6C6890): a sniper bullet that is not climbing steeply (its rise under half its
  * length) passing within 0.8 of the pilot's seat, (-0.43, 1.49, 1.5) in the helicopter's own frame, blows a
  * police helicopter up (BlowUpCar by the player) and leaves it no SWAT to send down. */
 private testSniperCollision(from:Vec3,to:Vec3){
  const d={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},length=Math.hypot(d.x,d.y,d.z);
  if(d.y>=length/2||length<1e-6)return;
  for(const heli of this.policeHelis?.()??[]){
   if(heli.disposed||heli.health<=0)continue;
   const q=heli.body.rotation(),p=heli.body.translation(),seat=new Vector3(-.43,1.5,-1.49).applyQuaternion(new Quaternion(q.x,q.y,q.z,q.w)).add(new Vector3(p.x,p.y,p.z));
   // CCollision::DistToLine: to the nearest point of the segment.
   const t=Math.max(0,Math.min(1,((seat.x-from.x)*d.x+(seat.y-from.y)*d.y+(seat.z-from.z)*d.z)/(length*length)));
   if(Math.hypot(from.x+d.x*t-seat.x,from.y+d.y*t-seat.y,from.z+d.z*t-seat.z)>=.8)continue;
   if(heli.damage(heli.health)){this.onCrime?.(CRIME.destroyHeli,`plane:${heli.body.handle}`);this.explode(heli.body.translation(),EXPLOSION_TYPE.aircraft,heli);}
  }
 }
 /** Notify a bullet impact, drawing non-ped surfaces at once. Ped blood is returned for emission after damage:
  * DoBulletImpact requires GenerateDamageEvent to accept it and samples the resulting health; CBulletInfo always
  * emits eight blood particles. Keep object/audio notifications before damage. */
 prepareNpcBulletImpact(hit:PedBulletIntersection,point:Vec3,weapon:number,direction:Vec3,shooter?:Acquainted){
  // DoBulletImpact's ped-type exclusion precedes audio, not just GenerateDamageEvent and its blood result.
  if(shooter){const victim=this.pedestrians()?.bulletImpact?.(hit.collider.handle,point,hit.pedPiece);if(victim&&sameNonCivilianPedType(victim,shooter))return undefined;}
  return this.hitFx(hit,point,8,weapon,direction,{byPlayer:false,deferObjectDamage:true,strictAcceptance:true});
 }
 private hitFx(hit:PedBulletIntersection,point:Vec3,amount:number,weapon:number,direction?:Vec3,options:{sniper?:boolean;byPlayer?:boolean;playerPedCreator?:boolean;deferObjectDamage?:boolean;strictAcceptance?:boolean}={}){
  const handle=hit.collider.handle,sniper=!!options.sniper,byPlayer=options.byPlayer??true,playerPedCreator=options.playerPedCreator??byPlayer;
  if(playerPedCreator)this.onPlayerBulletImpact?.(handle);
  if(direction)this.onBulletHit?.(hit,point,Math.asin(Math.max(-1,Math.min(1,-(direction.x*hit.normal.x+direction.y*hit.normal.y+direction.z*hit.normal.z))))*180/Math.PI);
  const crowd=this.pedestrians(),player=handle===this.sim.playerCollider?.handle;
  const state=()=>player?{head:(hit.pedPiece??pedPieceAt(this.sim.player.position,this.sim.player.heading,point))===9,dead:this.sim.player.health<=0}:crowd?.bulletImpact?.(handle,point,hit.pedPiece);
  const ped=state()??(crowd?.targets().some(t=>t.handle===handle)?{head:false,dead:false}:undefined);
  const objectShot=()=>{if(!options.deferObjectDamage||!ped)this.onObjectShot?.(hit,point,amount<8,sniper,weapon,byPlayer);};
  // NPC callers still inspect the struck physical body after preparation. Retire destructible objects afterward,
  // so their removal cannot invalidate that body/collider reference midway through damage routing.
  if(!options.deferObjectDamage)objectShot();
  const finish=(blood?:((accepted:boolean)=>void))=>options.deferObjectDamage?(accepted:boolean)=>{objectShot();blood?.(accepted);}:blood;
  if(!this.fx?.ready)return finish();
  const fx=this.fx;
  const impact={point,normal:{x:hit.normal.x,y:hit.normal.y,z:hit.normal.z},collider:handle,featureType:hit.featureType,featureId:hit.featureId};
  if(ped)return finish((accepted:boolean)=>{
   const current=state()??ped;
   // Legacy physical damage adapters gate corpse animation, while GenerateDamageEvent accepts a corpse. The
   // dedicated NPC adapter reports that acceptance itself, including the earlier same-type exclusion.
   if(!sniper&&!accepted&&(options.strictAcceptance||!current.dead))return;
   fx.bulletHit({...impact,ped:sniper?{head:false,dead:false}:current},!sniper&&weapon>=25&&weapon<=27?4:amount);
  });
  const vehicle=[...(this.fleet()?.cars??[])].some(c=>{for(let i=0;i<c.car.body.numColliders();i++)if(c.car.body.collider(i).handle===handle)return true;return false;})||[...(this.fleet()?.boats??[])].some(b=>{for(let i=0;i<b.body.numColliders();i++)if(b.body.collider(i).handle===handle)return true;return false;});
  fx.bulletHit({...impact,vehicle},amount);
  return finish();
 }
 /** Instant hits (CWeapon::FireInstantHit port): weapon range, crosshair spread, WEAPON.DAT damage, the 150-point
  * point-blank player shot and SetUpPelletCol pellets counted against the first victim. */
 private fireInstantHit(w:WeaponDefinition,info:NativeWeaponInfo,source:Vec3,aim:Vec3,exclude?:RAPIER.RigidBody,reach=info.weaponRange,spread=true){
  // The player's shot shakes his pad (StartShake_Distance at the player, 240 ms at 128).
  this.onPadShake?.(240,128,source);
  const shotgun=w.id===25||w.id===26||w.id===27,direction=spread?this.aimSpread(aim,info):aim,hit=this.ray(source,direction,reach,exclude),end=add(source,direction,hit?.timeOfImpact??reach);
  const direct=this.onSeatedShot||this.onAttachedShot?this.directRiderHit(source,direction,hit?.timeOfImpact??reach,exclude):undefined;
  const tyre=this.tyreHit(source,direction,direct?.t??hit?.timeOfImpact??reach,exclude);
  if(tyre){
   // DoBulletImpact on a wheel piece: BurstTyre instead of vehicle damage.
   const at=add(source,direction,tyre.t);this.tracer(source,at,'player',.065);this.fx?.gunshot(source,direction,w.id,false);this.effect('impact',at);
   if(tyre.car.burstTyre(tyre.wheel,true,'player'))this.onHit?.(w.id);
   return true;
  }
  if(direct){
   const at=add(source,direction,direct.t);let pellets=1;
   if(shotgun){
    const depth=Math.max(.05,direct.t*(.05/info.accuracy)*1.3),right=normalize({x:-direction.z,y:0,z:direction.x}),up=normalize({x:-direction.y*direction.x,y:direction.x**2+direction.z**2,z:-direction.y*direction.z}),count=w.id===27?SPAS_PELLETS:PELLETS;
    pellets=0;
    for(let i=0;i<count;i++){
     const angle=(Math.random()*2-1)*Math.PI,spread=i===0?0:Math.random()*depth*.8,target=add(add(at,right,Math.cos(angle)*spread),up,Math.sin(angle)*spread),dir=normalize(add(target,source,-1)),length=distance(target,source)+depth*2;
     const shell=this.ray(source,dir,length,exclude),ped=this.directRiderHit(source,dir,shell?.timeOfImpact??length,exclude),tyre=this.tyreHit(source,dir,ped?.t??shell?.timeOfImpact??length,exclude);
     if(!tyre&&ped&&this.seatKey(ped.target)===this.seatKey(direct.target))pellets++;
     if(i<8)this.tracer(source,add(source,dir,tyre?.t??ped?.t??shell?.timeOfImpact??length),'player',.065);
    }
   }else this.tracer(source,at,'player',.065);
   this.fx?.gunshot(source,direction,w.id,false);this.effect('impact',at);
   if(pellets){
    const origin=direct.target.hitOrigin?.(),pointBlank=w.id!==25&&w.id!==27&&!direct.target.noCriticalHits&&origin&&distance(origin,source)<=1;
    this.reportPedBulletHit(at,direct.normal,direction);
    const result=this.damageSeated(direct.target,pointBlank?150:pellets*info.damage,w.id,false,direct.piece);
    if(result)this.fx?.bulletHit({point:at,normal:direct.normal,collider:this.seatKey(direct.target),ped:{head:direct.piece===9,dead:result==='killed'}},shotgun?4:8);
   }
   return true;
  }
  // A line whose first hit is a car may hand the hit on to one of its occupants (CheckForShootingVehicleOccupant): the
  // nearest head sphere along the whole line, whatever bodywork lies before it.
  const seated=this.onSeatedShot&&hit?this.seatedHit(source,direction,reach,hit.collider.parent(),exclude):undefined;
  if(seated){
   const at=add(source,direction,seated.t);this.tracer(source,at,'player',.065);this.fx?.gunshot(source,direction,w.id,false);this.effect('impact',at);
   const head=seatedHeadPoint(seated.target),normal=normalize(add(at,{x:head.x,y:head.y+OCCUPANT_HEAD_LIFT,z:head.z},-1));
   this.reportPedBulletHit(at,normal,direction);
   const result=this.damageSeated(seated.target,info.damage,w.id);
   if(result)this.fx?.bulletHit({point:at,normal,collider:this.seatKey(seated.target),ped:{head:true,dead:result==='killed'}},shotgun?4:8);
   return true;
  }
  if(!shotgun){
   this.tracer(source,end,'player',.065);this.fx?.gunshot(source,direction,w.id,false);if(!hit)return true;this.effect('impact',end);
   const target=this.pedestrians()?.targets().find(t=>t.handle===hit.collider.handle),pointBlank=!!target&&!target.noCriticalHits&&distance(target.position,source)<=1;
   const blood=this.hitFx(hit,end,8,w.id,direction);this.pushShotVehicle(hit,end,w.id);
   const accepted=this.damage(hit.collider.handle,pointBlank?150:info.damage,direction,false,'bullet',{weapon:w.id,point:end,piece:hit.pedPiece});blood?.(accepted);
   if(accepted&&this.hitTrains)this.onHit?.(w.id);return true;
  }
  // SetUpPelletCol: pellet lines spread with distance to the first victim; hits on that victim accumulate.
  const spreadRate=.05/info.accuracy,depth=Math.max(.05,(hit?.timeOfImpact??info.weaponRange)*spreadRate*1.3),right=normalize({x:-direction.z,y:0,z:direction.x}),up=normalize({x:-direction.y*direction.x,y:direction.x**2+direction.z**2,z:-direction.y*direction.z});
  // FireInstantHit: 15 pellets, 8 for the SPAS 12 (iOS 0x100654480; gta-reversed's SPAS_NUM_PELLETS 4 is not the binary's).
  const count=w.id===27?SPAS_PELLETS:PELLETS;
  let pellets=0;
  for(let i=0;i<count;i++){
   const angle=(Math.random()*2-1)*Math.PI,spread=i===0?0:Math.random()*depth*.8,target=add(add(end,right,Math.cos(angle)*spread),up,Math.sin(angle)*spread),dir=normalize(add(target,source,-1)),reach=distance(target,source)+depth*2;
   const pellet=this.ray(source,dir,reach,exclude),stop=add(source,dir,pellet?.timeOfImpact??Math.min(reach,info.weaponRange));
   if(i<8)this.tracer(source,stop,'player',.065);
   if(pellet&&hit&&pellet.collider.handle===hit.collider.handle)pellets++;
  }
  this.fx?.gunshot(source,direction,w.id,false);
  // DoBulletImpact's 150-point player shot within a unit spares only the shotgun and SPAS-12: the sawn-off gets it.
  const victim=hit&&this.pedestrians()?.targets().find(t=>t.handle===hit.collider.handle),pointBlank=w.id===26&&!!victim&&!victim.noCriticalHits&&distance(victim.position,source)<=1;
  if(hit){this.effect('impact',end);const blood=this.hitFx(hit,end,8,w.id,direction);if(pellets)this.pushShotVehicle(hit,end,w.id);const accepted=!!pellets&&this.damage(hit.collider.handle,pointBlank?150:pellets*info.damage,direction,false,'bullet',{weapon:w.id,point:end,piece:hit.pedPiece});blood?.(accepted);if(accepted&&this.hitTrains)this.onHit?.(w.id);}
  return true;
 }
 /** CWeapon::DoBulletImpact's vehicle push on the car a ray hit (see bulletVehicle). */
 private pushShotVehicle(hit:RAPIER.RayColliderIntersection,point:Vec3,weapon:number){
  const car=[...(this.fleet()?.cars??[])].find(c=>hit.collider.parent()?.handle===c.car.body.handle);if(car)pushShotVehicle(car,hit.normal,point,weapon);
 }
 private tyreHit(source:Vec3,direction:Vec3,reach:number,exclude?:RAPIER.RigidBody){const cars=this.fleet()?.cars??[];return bulletTyreHit(exclude?[...cars].filter(c=>c.car.body.handle!==exclude.handle):cars,source,direction,reach);}
 /** CWeapon::FireAreaEffect for a ped (spray can, extinguisher, flamethrower): CShotInfo::AddShot with the ped as the
  * creator, whose shots pass it by and whose finished tags play no chime. */
 pedAreaShot(weapon:number,origin:Vec3,target:Vec3,creator:number){
  const info=this.inventory.info(weapon);if(!info||info.fire!=='area')return;
  this.addAreaShot(weapon,info,origin,target,creator);this.fx?.areaEffect(weapon,origin,normalize(add(target,origin,-1)));
 }
 /** CWeapon::FireProjectile for an NPC rocket launcher (e.g. CHEAT_EVERYONE_ARMED, CHEAT_ROCKET_MAYHEM, scripts). */
 pedProjectileShot(weapon:number,origin:Vec3,direction:Vec3,ownerBody:number){
  const w=weaponById(weapon);if(!w||this.projectiles.length>=MAX_PROJECTILES)return false;
  const kind=w.kind==='guided'?'rocket':w.kind,forward=normalize(direction);
  // CWeapon::FireProjectile checks a short 8-unit line of sight for NPC rockets so they do not detonate in their own face.
  const clear=this.ray(origin,forward,8,this.sim.world.getRigidBody(ownerBody)??null,undefined,false);
  if(clear&&clear.timeOfImpact<3)return false;
  this.projectiles.push({id:this.serial++,weapon,position:{...origin},velocity:projectileVelocity(kind,forward),fuse:projectileFuse(kind,kind==='rocket'),stuck:false,kind,owner:ownerBody,forward,byPlayer:false});
  return true;
 }
 /** CShotInfo::AddShot. `creator` is the ped's collider for a ped's shot (none for the player's). */
 private addAreaShot(weapon:number,info:NativeWeaponInfo,origin:Vec3,target:Vec3,creator?:number){
  if(this.shots.length>=100)this.shots.shift();
  let offset=add(target,origin,-1);
  if(info.spread!==0)offset=add(offset,{x:randTable()*info.spread,y:randTable(),z:randTable()*info.spread});
  const speed=(info.speed+(hasWeaponFlag(info,WEAPON_FLAG.randSpeed)?randTable():0))/NATIVE_STEP;
  this.shots.push({weapon,origin:{...origin},velocity:add({x:0,y:0,z:0},normalize(offset),speed),range:info.radius,remaining:info.lifespan/1000,executed:false,age:0,creator});
  // CWeapon::FireAreaEffect's one-in-three CCreepingFire attempt never starts a fire: the creeping-fire table starts at zero.
 }
 /** CFireManager: world fires and fires on peds, the player and vehicles. */
 readonly fires=new NativeFireManager();
 /** Milliseconds of simulated time, for fire burn times. */
 private nowMs=0;
 /** Molotov explosions still active (3000 ms): each frame they set peds, the world and cars alight. */
 private molotovs:{position:Vec3;remaining:number}[]=[];
 /** CProjectileInfo::m_pCreator's position: the player's, or the thrower's body. */
 private projectileThrower(p:Projectile):Vec3|undefined{return p.owner===undefined?this.sim.player.position:p.owner<0?undefined:this.sim.world.getRigidBody(p.owner)?.translation();}
 /** SAM's -1 sentinel must not enter Rapier's handle lookup (it can alias body 0). A vanished launcher excludes
  * nothing; crime attribution and homing behavior are determined separately by byPlayer. */
 private projectileOwner(p:Projectile){
  if(p.owner===undefined)return p.byPlayer?this.sim.playerBody:null;
  return p.owner<0?null:this.sim.world.getRigidBody(p.owner)??null;
 }
 /** Live EXPLOSION_AIRCRAFT explosions with a victim: CExplosion::Update adds an EXPLOSION_ROCKET at the victim one
  * frame in twenty (GetRandomNumberInRange(0, 100) < 5) for their 3000 ms. Frames are the PC game's 30 a second. */
 private aircraftExplosions:{victim:()=>Vec3|undefined;byPlayer:boolean;remainingMs:number;frameMs:number}[]=[];
 /** Pedestrian handles on fire with the seconds left to burn. */
 get burning(){const out=new Map<number,number>();for(const f of this.fires.active)if(f.target?.kind==='ped')out.set(f.target.key as number,Math.max(0,(f.timeToBurn-this.nowMs)/1000));return out;}
 private readonly toNative=(v:Vec3)=>({x:v.x,y:-v.z,z:v.y});
 private fireClock(){return {nowMs:this.nowMs,random:Math.random};}
 roadblockFire(position:Vec3,car?:import('../simulation/WorldCar').WorldCar){
  const key=car??new Vector3(position.x,position.y,position.z);
  const fire=this.fires.startFireOn({kind:car?'vehicle':'object',key},this.toNative(position),60000,2,this.fireClock(),undefined,{fireproof:car?.proofs?.fire,engineDamaged:car?.onFire});
  // The native entity overload ignores size (2.8), and vehicles override the requested 60 s duration.
  if(fire)fire.removalDistance=92;
  return ()=>{if(fire?.target?.key===key)fire.extinguish();};
 }
 /** CFireManager::StartFire on a ped (CShotInfo and CWorld::SetPedsOnFire): refused unless CPed::IsPedInControl, so a ped
  * in the air or landing never catches fire. */
 private ignitePed(handle:number,position:Vec3,generations:number,fireproof=false,inAir=false){if(this.fires.startFireOn({kind:'ped',key:handle},this.toNative(position),7000,generations,this.fireClock(),'player',{fireproof,inControl:!inAir}))this.reportFireCrime({kind:'ped',key:handle});}
 /** CFire::Start on an entity reports CRIME_SET_COP_PED_ON_FIRE or CRIME_SET_PED_ON_FIRE for a ped, CRIME_SET_CAR_ON_FIRE
  * for a vehicle, with the fire's creator as the offender (here only the player's fires are reported). */
 private reportFireCrime(target:FireTarget){
  if(target.kind==='ped'){const t=this.pedestrians()?.targets(true).find(p=>p.handle===target.key);if(t)this.onCrime?.(t.officer?CRIME.setCopPedOnFire:CRIME.setPedOnFire,`ped:${(t as {id?:number}).id??t.handle}`);}
  else if(target.kind==='vehicle'){const e=this.burnableVehicles().find(e=>e.v===target.key);if(e)this.onCrime?.(CRIME.setCarOnFire,e.crime);}
 }
 /** Every vehicle of the pool, as CWorld's vehicle loops see it: cars, bikes and boats with their bodies. */
 private burnableVehicles(){const f=this.fleet();return [...[...(f?.cars??[])].map(v=>({v:v as {wrecked:boolean;damage(amount:number):boolean},body:v.car.body,crime:`car:${v.car.body.handle}`})),...[...(f?.bikes??[])].map(v=>({v,body:v.body,crime:`bike:${v.body.handle}`})),...[...(f?.boats??[])].map(v=>({v,body:v.body,crime:`boat:${v.body.handle}`}))];}
 /** CWorld::SetCarsOnFire: vehicles inside the box of half-size `radius` (and 5 up or down). */
 private setCarsOnFire(position:Vec3,radius:number){
  const p=this.toNative(position);
  for(const {v,body} of this.burnableVehicles()){if(v.wrecked)continue;const c=this.toNative(body.translation());
   // CWorld::SetCarsOnFire skips a fire-proof car; StartFire refuses one whose engine already burns.
   if(Math.abs(c.x-p.x)<=radius&&Math.abs(c.y-p.y)<=radius&&Math.abs(c.z-p.z)<=5&&this.fires.startFireOn({kind:'vehicle',key:v},c,7000,100,this.fireClock(),'player',{fireproof:!!(v as {proofs?:{fire?:boolean}}).proofs?.fire,engineDamaged:!!(v as {onFire?:boolean}).onFire}))this.reportFireCrime({kind:'vehicle',key:v});}
 }
 /** CWorld::SetPedsOnFire: peds inside the box of half-size `radius`, set alight by the player. */
 private setPedsOnFire(position:Vec3,radius:number){
  const p=this.toNative(position);
  for(const person of this.pedestrians()?.targets()??[]){const c=this.toNative(person.position);if(Math.abs(c.x-p.x)<=radius&&Math.abs(c.y-p.y)<=radius&&Math.abs(c.z-p.z)<=5)this.ignitePed(person.handle,person.position,2,!!person.fireProof,person.inAir);}
  // The player is one of the pool's peds; as the fire's creator his box is half the size.
  const onFoot=this.sim.playerBody.isEnabled()&&this.sim.playerCollider.isEnabled()&&this.sim.player.health>0;
  // A fire-proof ped (physicalFlags.bFireProof, SET_CHAR_PROOFS or MakePlayerSafe) never catches fire, and StartFire
  // refuses a ped not in control (IsPedInControl: in the air or landing).
  if(onFoot&&(this.sim.player.grounded||this.sim.player.swimming)&&!this.fires.fireOn('player')&&!this.sim.playerProofs?.fire){const c=this.toNative(this.sim.player.position),half=radius/2;
   if(Math.abs(c.x-p.x)<=half&&Math.abs(c.y-p.y)<=half&&Math.abs(c.z-p.z)<=5)this.fires.startFireOn({kind:'player',key:'player'},c,7000,2,this.fireClock(),'player');}
 }
 /** CWorld::SetWorldOnFire: a fire where a sphere of `radius` touches world geometry, unless one burns within 2. */
 private setWorldOnFire(position:Vec3,radius:number){
  if(this.fires.numFiresInRange(this.toNative(position),2))return;
  if(!this.sim.world.intersectionWithShape(position,{x:0,y:0,z:0,w:1},new RAPIER.Ball(Math.max(.05,radius)),RAPIER.QueryFilterFlags.ONLY_FIXED))return;
  this.fires.startFire(this.toNative(position),7000,100,this.fireClock());
 }
 /** AddExplosion's fires: 0 to 3 within 4 units, on ground no more than 10 below, burning (5.6 to 12.6 s) x 0.4. */
 private explosionFires(position:Vec3,molotov:boolean,byPlayer:boolean){
  const count=explosionFireCount(molotov?'molotov':'other',Math.trunc(Math.random()*32768));
  for(let i=0;i<count;i++){
   const spot={x:position.x+(Math.random()*8-4),y:position.y+3,z:position.z+(Math.random()*8-4)};
   const ground=this.sim.world.castRay(new RAPIER.Ray(spot,{x:0,y:-1,z:0}),13,true,RAPIER.QueryFilterFlags.ONLY_FIXED);if(!ground)continue;
   const at={...spot,y:spot.y-ground.timeOfImpact};if(Math.abs(at.y-position.y)>=10)continue;
   this.fires.startFire(this.toNative(at),Math.trunc((5600+Math.random()*7000)*.4),3,this.fireClock(),byPlayer?'player':undefined);
  }
 }
 /** CFireManager::Update, ped burn damage (CTaskComplexOnFire) and the player's (CTaskSimplePlayerOnFire). */
 private fireFrameClock=0;
 private updateFires(dt:number){
  const timeStep=dt/NATIVE_STEP,people=this.pedestrians()?.targets()??[];
  for(const m of this.molotovs){m.remaining-=dt;this.setPedsOnFire(m.position,6);this.setWorldOnFire(m.position,6);this.setCarsOnFire(m.position,.1);}
  for(const e of this.aircraftExplosions){
   e.remainingMs-=dt*1000;e.frameMs+=dt*1000;
   while(e.frameMs>=1000/30&&e.remainingMs>0){e.frameMs-=1000/30;const at=e.victim();if(at&&Math.floor(Math.random()*100)<5)this.explode(at,EXPLOSION_TYPE.rocket,undefined,e.byPlayer);}
  }
  this.aircraftExplosions=this.aircraftExplosions.filter(e=>e.remainingMs>0);
  this.molotovs=this.molotovs.filter(m=>m.remaining>0);
  const playerKey='player',playerOnFoot=this.sim.playerBody.isEnabled()&&this.sim.playerCollider.isEnabled()&&this.sim.player.health>0;
  // The vehicle the player sits in: CFire::ProcessFire keeps his fire on him there, at his position.
  const fleet=this.fleet(),playerCar=[...(fleet?.cars??[])].find(c=>c.playersVehicle&&!c.wrecked);
  const playerRide=playerCar?.car.body??[...(fleet?.bikes??[]),...(fleet?.boats??[]),...(fleet?.planes??[])].find(v=>v.occupied)?.body;
  const fireWorld:Parameters<NativeFireManager['update']>[0]={nowMs:this.nowMs,timeStep:50/30,random:Math.random,cameraPosition:this.toNative(this.sim.player.position),
   targetPosition:(t:FireTarget)=>{
    // A ped's fire burns on after it dies, a unit lower (targetDead), until the body is removed.
    // A ped under water has it put out (CTaskComplexOnFire, bSubmergedInWater), as the player's goes out swimming.
    if(t.kind==='ped'){const p=this.pedestrians()?.pedPosition?.(t.key as number)??people.find(q=>q.handle===t.key);return p&&!(p as {submerged?:boolean}).submerged?this.toNative(p.position):undefined;}
    if(t.kind==='player')return playerOnFoot&&!this.sim.player.swimming?this.toNative(this.sim.player.position):playerRide&&this.sim.player.health>0?this.toNative(playerRide.translation()):undefined;
    // A vehicle's fire ends only with its time to burn, ExtinguishCarFire or the vehicle's removal: a wreck burns on.
    if(t.kind==='vehicle'){const entry=this.burnableVehicles().find(e=>e.v===t.key);return entry?this.toNative(entry.body.translation()):undefined;}
    if(t.kind==='object'&&t.key instanceof Vector3)return this.toNative(t.key);
    return undefined;
   },
   targetDead:(t:FireTarget)=>t.kind==='ped'&&!!this.pedestrians()?.pedPosition?.(t.key as number)?.dead,
   damageObjects:this.onObjectFireDamage,
   damageVehicle:(t:FireTarget,amount:number,creator?:unknown)=>{const entry=this.burnableVehicles().find(e=>e.v===t.key);if(entry&&(entry.v as {damage(amount:number,collider?:number,explosive?:boolean,shotDir?:undefined,options?:{kind?:'fire';byPlayer?:boolean}):boolean}).damage(amount,undefined,false,undefined,{kind:'fire',byPlayer:creator==='player'})&&creator==='player')this.onCrime?.(CRIME.destroyVehicle,entry.crime);},
   vehicleFireOptions:(t:FireTarget)=>{const v=t.key as {proofs?:{fire?:boolean};onFire?:boolean};return {fireproof:!!v.proofs?.fire,engineDamaged:!!v.onFire};},
   // An automobile's fire sits at its DUMMY_LIGHT_FRONT_MAIN (the headlights frame), 0.15 up.
   vehicleFirePosition:(t:FireTarget)=>{
    const car=(t.key as {car?:{nativeFramePosition?(name:string):{x:number;y:number;z:number}|undefined;body:RAPIER.RigidBody}}).car;
    const dummy=car?.nativeFramePosition?.('headlights');if(!dummy)return undefined;
    const p=car!.body.translation(),w=new Vector3(dummy.x,dummy.z,-dummy.y).applyQuaternion(new Quaternion().copy(car!.body.rotation())).add(new Vector3(p.x,p.y,p.z));
    const n=this.toNative(w);n.z+=.15;return n;
   },
   // The effect leads a burning vehicle by 2 × timeStep of its move speed (units a frame).
   targetMoveSpeed:(t:FireTarget)=>{if(t.kind!=='vehicle')return undefined;const entry=this.burnableVehicles().find(e=>e.v===t.key);const v=entry?.body.linvel?.();return v?this.toNative({x:v.x/50,y:v.y/50,z:v.z/50}):undefined;},
   // StartFire on the player needs CPed::IsPedInControl: not in the air or landing.
   ignitablePlayer:()=>playerOnFoot&&this.sim.player.grounded&&!this.sim.player.swimming&&!this.fires.fireOn(playerKey)&&!this.sim.playerProofs?.fire?{key:playerKey,position:this.toNative(this.sim.player.position)}:undefined,
   bmx:(t:FireTarget)=>(t.key as {motorbike?:boolean}).motorbike===false,
   playerInControl:()=>{
    if(this.sim.player.health<=0||this.fires.fireOn(playerKey)||this.sim.playerProofs?.fire)return undefined;
    // CPed::IsPedInControl: not in the air (a seated player never is).
    if(playerOnFoot)return this.sim.player.grounded||this.sim.player.swimming?{key:playerKey,position:this.toNative(this.sim.player.position)}:undefined;
    return {key:playerKey,position:this.toNative(playerRide?.translation()??this.sim.player.position)};
   },
   vehiclesNear:(point,radius)=>this.burnableVehicles().filter(({v,body})=>{if(v.wrecked)return false;const c=this.toNative(body.translation());return Math.hypot(c.x-point.x,c.y-point.y,c.z-point.z)<radius;}).map(({v})=>({kind:'vehicle' as const,key:v}))};
  // CFireManager::Update runs once per game frame (the frame limiter's 30 fps, CTimer's 50/30 step): its spread and
  // merge rolls are per call.
  for(this.fireFrameClock+=dt;this.fireFrameClock>=1/30;this.fireFrameClock-=1/30)for(const lit of this.fires.update(fireWorld))if(lit.creator==='player')this.reportFireCrime(lit.target);
  // CTaskSimplePlayerOnFire::ProcessPed: the player's fire goes out five seconds after the task starts, whatever the
  // fire's own burn time (a merge with nearby fires would otherwise keep it going).
  const playerFire=this.fires.fireOn(playerKey);
  if(!playerFire)this.playerFireSince=undefined;
  else if(this.playerFireSince===undefined)this.playerFireSince=this.nowMs;
  else if(this.nowMs-this.playerFireSince>=5000){playerFire.extinguish();this.playerFireSince=undefined;}
  // CFire::ProcessFire: a burning ped in an automobile other than a fire truck (FIRETRUK, FIRELA) holds it at 75
  // health, below where its engine catches fire, for as long as he burns.
  if(playerCar&&this.fires.fireOn(playerKey)&&playerCar.modelId!==407&&playerCar.modelId!==544)playerCar.health=75;
  for(const fire of this.fires.active){
   const t=fire.target;if(!t)continue;
   // 0.5 x timeStep x m_fireDmgMult per frame.
   if(t.kind==='ped'){if(!this.pedestrians()?.pedPosition?.(t.key as number)?.dead)this.damage(t.key as number,.5*timeStep,{x:0,y:0,z:1},false,'fire',{byPlayer:fire.creator==='player'});}
   // CFire::ProcessFire hurts the ped it burns with WEAPON_FLAMETHROWER.
   // CTaskSimplePlayerOnFire: the burn lowers health with no damage event (so no flinch) until it is fatal.
   else if(t.kind==='player')this.sim.damagePlayer(.5*timeStep,false,{weapon:37,burning:true});
  }
 }
 /** CShotInfo::Update, with the native squared-distance range test preserved. */
 private updateAreaShots(dt:number){
  const people=this.pedestrians()?.targets()??[];
  for(const shot of this.shots){
   shot.remaining-=dt;shot.age+=dt;
   const info=this.native&&nativeWeaponInfo(this.native,shot.weapon);if(!info){shot.remaining=0;continue;}
   if(hasWeaponFlag(info,WEAPON_FLAG.slowdown))shot.velocity=add({x:0,y:0,z:0},shot.velocity,Math.pow(.96,dt/NATIVE_STEP));
   // CShotInfo::Update moves the shot with no world test, so it reaches peds and cars behind a wall. The drawn
   // stream (the original's own FX system) stops at the wall.
   const next=add(shot.origin,shot.velocity,dt);
   const shown=shot.shown??shot.origin;
   if(!shot.stopped){const step=add(next,shown,-1),length=Math.hypot(step.x,step.y,step.z),blocked=length>0?this.sim.world.castRay(new RAPIER.Ray(shown,normalize(step)),length,true,RAPIER.QueryFilterFlags.ONLY_FIXED):null;
    if(blocked){shot.shown=add(shown,normalize(step),Math.max(0,blocked.timeOfImpact-.05));shot.stopped=true;}else shot.shown=next;}
   shot.origin=next;
   const kind=shot.weapon===37?'flame':shot.weapon===41?'spray':'extinguisher';this.effect(kind,shot.shown!,shot.shown!,dt*1.5,.15+Math.min(.6,shot.age*.9));
   const reach=Math.max(shot.range,1);
   for(const person of people){
    if(shot.creator!==undefined&&person.handle===shot.creator)continue;
    const d2=(person.position.x-shot.origin.x)**2+(person.position.y-shot.origin.y)**2+(person.position.z-shot.origin.z)**2;if(d2>=reach)continue;
    if(shot.weapon===37){this.ignitePed(person.handle,person.position,100,!!person.fireProof,person.inAir);continue;}
    if(shot.executed)continue;
    // The damage response that lets an extinguisher douse a burning ped is a retail stub: a water shot reaching one puts its fire out.
    if(shot.weapon===42)this.fires.fireOn(person.handle)?.extinguish();
    // Spray can and extinguisher hits are sprays; only burning (the fire manager) is fire damage.
    this.damage(person.handle,info.damage,normalize(shot.velocity),false,'spray',{weapon:shot.weapon,byPlayer:shot.creator===undefined});shot.executed=true;
   }
   // CWorld::SprayPaintWorld: a spray-can shot that reaches a tag is spent; one that finishes a tag plays the
   // part-mission-complete chime for the player.
   if(shot.weapon===41&&!shot.executed){const sprayed=this.onSprayPaint?.([shot.origin.x,-shot.origin.z,shot.origin.y],shot.range),state=sprayed?.state;if(sprayed&&state!=='notFound'){shot.executed=true;
    // CShotInfo::Update: the shot loses its motion along the tag's forward axis, then doubles.
    {const [dx,dy,dz]=sprayed.direction,d={x:dx,y:dz,z:-dy},v=shot.velocity,along=v.x*d.x+v.y*d.y+v.z*d.z;shot.velocity={x:(v.x-d.x*along)*2,y:(v.y-d.y*along)*2,z:(v.z-d.z*along)*2};}if(state==='painted'&&shot.creator===undefined)this.onSprayPainted?.();}}
   // CFireManager::ExtinguishPointWithWater(origin, range, 2): water strength 2 per second.
   if(shot.weapon===42&&!shot.executed&&this.fires.extinguishPointWithWater(this.toNative(shot.origin),shot.range,2,dt))shot.executed=true;
   if(shot.weapon===37){
    // Once a 30 fps game frame: SetCarsOnFire(origin, 4) on every fourth frame, SetWorldOnFire(origin, 0.1) on each.
    const frame=Math.floor(shot.age*30);
    if(frame!==(shot as {frame?:number}).frame){(shot as {frame?:number}).frame=frame;if(frame%4===0)this.setCarsOnFire(shot.origin,4);this.setWorldOnFire(shot.origin,.1);}
   }
  }
  this.shots=this.shots.filter(s=>s.remaining>0);

 }
 /** Short animation clips may end a move early, once its contact frame has run. */
 private nextMoveAfter(move:{chain:number;hit:number},duration?:number){return Math.max(move.hit,Math.min(move.chain,duration??Infinity));}
 /** FightStrike uses the move's hit level and the ped's pose on the impact frame. */
 private resolveStrike(s:PendingStrike){
  if(this.sim.player.health<=0||!this.sim.playerBody.isEnabled())return;
  const {position:p,previous,heading,crouched}=this.sim.player,crowd=this.pedestrians();
  const source={...p,y:p.y+(crouched?.9:1.3)},direction={x:Math.sin(heading),y:0,z:Math.cos(heading)};
  // CTaskSimpleUseGun calls FightStrike with a temporary PISTOL_WHIP combo (iOS 0x1003ada20–0x1003ada5c).
  // EventDamage reads the running gun task for the reaction, rather than a persistent melee combo on CJ.
  const clips=s.whip?undefined:this.meleeClips?.(s.combo);
  const fight=s.whip?undefined:{combo:s.combo,move:s.move,group:clips?.group,hits:clips?.hits};
  const probes=meleeStrikeProbes(p,heading,s.stage,s.move===4?add(p,previous,-1):undefined);
  const contacts=crowd?.meleePedContacts?.(source,probes,s.stage.radius,s.target)??[];
  for(const {handle,point} of contacts){
   if(this.damage(handle,s.damage,direction,false,'melee',{weapon:s.weapon,point,piece:PED_PIECE.torso,fight,pistolWhip:s.whip})){
    this.onSound?.('impact',s.whip?0:s.weapon,point);this.effect('impact',point);
   }
  }
  if(s.target!==undefined)return;
  const hit=meleeColliderContact(this.sim.world,probes[0],s.stage.radius,this.sim.playerBody,collider=>{
   const body=collider.parent();
   return collider.solverGroups()!==PED_SOLVER_GROUPS&&(!body||!crowd?.bodyHandles?.has(body.handle));
  });
  if(hit){
   this.damage(hit.collider.handle,s.damage,direction,false,'melee',{weapon:s.weapon,fight});
   this.onSound?.('impact',s.weapon,hit.point);this.effect('impact',hit.point);
  }
 }
 /** Every vehicle a heat seeker may pick (bVehicleCanBeTargettedByHS), by body handle; wrecks have no health. */
 private heatSeekCandidates():HeatSeekCandidate<number>[]{
  const f=this.fleet(),out:HeatSeekCandidate<number>[]=[];if(!f)return out;
  // A vehicle the script has taken off the list (VEHICLE_CAN_BE_TARGETTED_BY_HS_MISSILE false) carries hsTargetable false.
  const targetable=(v:object)=>(v as {hsTargetable?:boolean}).hsTargetable!==false;
  for(const c of f.cars)out.push({key:c.car.body.handle,position:c.car.body.translation(),health:c.wrecked?0:1,targetable:targetable(c)});
  for(const b of f.boats)out.push({key:b.body.handle,position:b.body.translation(),health:b.wrecked?0:1,targetable:targetable(b)});
  for(const b of f.bikes??[])out.push({key:b.body.handle,position:b.body.translation(),health:b.wrecked?0:1,targetable:targetable(b)});
  for(const p of f.planes??[])out.push({key:p.body.handle,position:p.body.translation(),health:p.health,aircraft:true,targetable:targetable(p)});
  return out;
 }
 /** The vehicle body a homing rocket chases, while it exists. */
 /** A heat-seeker's target as CProjectileInfo::Update reads it: where it is, its velocity, and whether it is a plane
  * (a helicopter is not). */
 private heatSeekTarget(handle:number):SeekTarget|undefined{
  const body=this.heatSeekBody(handle);if(!body)return undefined;
  const plane=[...(this.fleet()?.planes??[])].some(p=>p.body===body&&!p.helicopter);
  return {position:{...body.translation()},velocity:{...body.linvel()},plane};
 }
 private heatSeekBody(handle:number){
  if(handle===this.sim.playerBody.handle)return this.sim.player.health>0?this.sim.playerBody:undefined;
  const f=this.fleet();if(!f)return undefined;
  for(const c of f.cars)if(c.car.body.handle===handle)return c.wrecked?undefined:c.car.body;
  for(const v of [...f.boats,...f.bikes??[]])if(v.body.handle===handle)return v.wrecked?undefined:v.body;
  for(const p of f.planes??[])if(p.body.handle===handle)return p.health>0?p.body:undefined;
  return undefined;
 }
 /** CCam::Process_Rocket's heat-seeker lock while the HS launcher's camera is up: PickTargetForHeatSeekingMissile from
  * the camera (tolerance 1.2, the last target preferred), and a line of sight from CJ to it once a second through
  * buildings, vehicles and objects but not peds. */
 private updateHeatSeek(){
  const camera=this.lockCamera;
  if(this.firstPerson!=='rocketHs'||!camera||this.sim.player.health<=0){if(this.hsCamera){this.hsCamera=false;this.hsLock.leave();}return;}
  if(!this.hsCamera){this.hsCamera=true;this.hsLock.enter(this.nowMs);}
  const direction=normalize(camera.direction),candidates=this.heatSeekCandidates();
  this.hsLock.update(this.nowMs,preferred=>pickHeatSeekTarget(candidates,camera.origin,direction,1.2,{preferred}),target=>{
   const body=this.heatSeekBody(target);if(!body)return false;
   // CPed::GetPosition is the root, about a unit above the feet this position holds.
   const feet=this.sim.player.position,from={x:feet.x,y:feet.y+1,z:feet.z},to=body.translation(),d=distance(from,to);if(d<1e-3)return true;
   return !this.sim.world.castRay(new RAPIER.Ray(from,normalize(add(to,from,-1))),d,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS|RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,undefined,this.sim.playerCollider,body);
  });
 }
 /** The ped or vehicle the crosshair ray meets first within the gun's range (see `lock`). */
 private updateLock(){
  const camera=this.lockCamera,w=this.inventory.weapon;
  const aimed=this.aiming&&['bullet','shotgun','rocket'].includes(w.kind)&&this.sim.player.health>0&&this.sim.playerBody.isEnabled();
  if(!aimed||!camera){this.lock=undefined;return;}
  const info=this.inventory.info(),range=info&&info.fire!=='melee'?playerAimReach(w.kind,info):w.range,hit=this.ray(camera.origin,normalize(camera.direction),range);
  if(!hit){this.lock=undefined;return;}
  const ped=this.pedestrians()?.targets().find(p=>p.handle===hit.collider.handle);
  if(ped){this.lock={handle:ped.handle,position:{...ped.position}};return;}
  const body=hit.collider.parent();
  const vehicle=[...this.fleet()?.cars??[]].map(c=>c.car.body).concat([...this.fleet()?.boats??[]].map(b=>b.body),[...this.fleet()?.planes??[]].map(p=>p.body)).find(b=>b.handle===body?.handle);
  this.lock=vehicle?{handle:vehicle.collider(0).handle,position:{...vehicle.translation()}}:undefined;
 }
  tick(dt:number,camera?:{origin:Vec3;direction:Vec3},driveByTimeMs?:number){
   this.planeGunStepSeconds=dt;
   const nativeDriveBy=driveByTimeMs!==undefined&&DRIVEBY_WEAPONS.has(this.inventory.selected)&&!!(this.native&&nativeWeaponInfo(this.native,this.inventory.selected,1));
   this.aircraftOrdnanceCooldown=Math.max(0,this.aircraftOrdnanceCooldown-dt);
   this.inventory.crouched=this.sim.player.crouched;
   if(camera)this.lockCamera={origin:{...camera.origin},direction:{...camera.direction}};
  // CTaskSimpleUseGun::ProcessPed: m_fAttackButtonCounter decays by 0.96 a frame while the gun task runs (aiming, or a
  // shot just fired), and is zeroed when it ends. A thrown weapon's counter is the throw's own.
  if(GUN_KINDS.has(this.inventory.weapon.kind)){
   if(this.aiming||this.nowMs<this.gunTaskUntilMs)this.attackButtonCounter*=Math.pow(.96,dt*50);else this.attackButtonCounter=0;
  }
  this.updateLock();this.updateHeatSeek();
  if(this.goggles){this.goggles.remaining-=dt;if(this.goggles.remaining<=0){this.vision=this.vision===this.goggles.kind?null:this.goggles.kind;this.goggles=undefined;}}
  const candidate=this.stealthTarget();if(candidate&&candidate.id===this.stealthCandidate)this.stealthReady+=dt;else{this.stealthReady=0;this.stealthCandidate=candidate?.id;}
  if(this.stealth){
   this.stealth.remaining-=dt;
   if(this.sim.player.health<=0||!this.sim.playerBody.isEnabled()||!this.stealth.target())this.interruptStealth();
   else if(this.stealth.remaining<=0)this.stealth=undefined;
  }
  if(!nativeDriveBy&&this.inventory.reloading){
   if(this.reloadSoundId!==this.inventory.selected){this.reloadSoundId=this.inventory.selected;this.reloadSoundA=false;this.reloadSoundB=false;}
   const info=this.inventory.info(),ao=info&&this.native?nativeAimOffset(this.native,info):undefined,elapsed=(this.inventory.reloadTotal-this.inventory.reloading)*1000;
   // CWeapon::Update reload audio: RLoadA/B (or the crouched pair) milliseconds into the reload.
   const a=ao?this.sim.player.crouched?ao.crouchReloadA:ao.reloadA:0,b=ao?this.sim.player.crouched?ao.crouchReloadB:ao.reloadB:this.inventory.reloadTotal*600;
   if(!this.reloadSoundA&&elapsed>=a){this.reloadSoundA=true;this.onSound?.('reloadA',this.inventory.selected,this.sim.player.position);}
   if(!this.reloadSoundB&&elapsed>=b){this.reloadSoundB=true;this.onSound?.('reloadB',this.inventory.selected,this.sim.player.position);}
  }else this.reloadSoundId=-1;
  this.inventory.tick(dt,driveByTimeMs);this.effects=this.effects.filter(e=>(e.life-=dt)>0);this.stepThrow(dt);
  // The canopy closes on landing, in water as on the ground (a ped submerged in water is not using a parachute).
  if(this.sim.player.grounded||this.sim.player.swimming||this.sim.player.health<=0)this.parachute=false;
  const interrupted=this.sim.knockdown>0||this.sim.player.health<=0||this.sim.player.swimming||this.sim.climbing||!this.sim.playerBody.isEnabled();
  const selected=this.inventory.selected;
  if(interrupted)this.interruptMelee();
  if(this.lastWhipWeapon!==selected||!this.fireHeld&&this.inventory.cooldown<=0)this.lastWhipWeapon=undefined;
  if(this.meleeQueued!==undefined&&selected!==this.meleeQueued)this.meleeQueued=undefined;
  if(selected!==this.meleeWeapon){this.fightStanceUntilMs=-1;this.meleeAt=-Infinity;this.meleeTurn=undefined;}
  if(this.strike&&this.strike.weapon!==selected)this.strike=undefined;
  if(this.strike){this.strike.remaining-=dt;if(this.strike.remaining<=0){const strike=this.strike;this.strike=undefined;this.resolveStrike(strike);}}
  if(this.meleeQueued!==undefined&&!this.strike&&this.inventory.cooldown<=0){
   this.meleeQueued=undefined;
   const {position:p,heading}=this.sim.player;
   this.fire({origin:{...p,y:p.y+1.3},direction:{x:Math.sin(heading),y:0,z:Math.cos(heading)}});
  }
  this.updateAreaShots(dt);this.updateBullets(dt);const previousMs=this.nowMs;this.nowMs+=dt*1000;this.updateAIPlaneWeapons(previousMs);this.updateAIHelicopterWeapons(previousMs);this.explosionSlots.expire(this.nowMs);this.updateFires(dt);this.releaseExplosions();
  for(const h of this.hazards){h.remaining-=dt;h.tick-=dt;if(h.tick<=0){h.tick=.5;this.effect(h.kind,h.position,h.position,.7,h.radius);this.radial(h.position,h.radius,h.kind==='flame'?12:4,h.kind==='flame',h.kind==='gas');this.pedestrians()?.frighten(h.position,15);}}
  this.hazards=this.hazards.filter(h=>h.remaining>0);
  const survivors:Projectile[]=[];
  for(const p of this.projectiles){
   const w=weaponById(p.weapon)!,rocket=w.kind==='rocket'||w.kind==='guided';
   const tune=projectileTuning(p.kind??w.kind);
   // AddProjectile's destroy time runs whether or not a heat-seeker has its target.
   p.fuse-=dt;
   // CProjectileInfo::Update: a rocket's thrust and a heat-seeker's homing (stepRocketVelocity); the thrown weapons'
   // gravity, drag and bounce (AUTHORED).
   let impact=false;
   if(!p.stuck){
    if(rocket)stepRocketVelocity(p,p.kind??w.kind,dt,p.target!==undefined?this.heatSeekTarget(p.target):undefined,p.byPlayer);
    else{p.velocity.y-=tune.gravity*dt;const air=projectileAirResistance(dt);p.velocity={x:p.velocity.x*air,y:p.velocity.y*air,z:p.velocity.z*air};
     p.elasticity=settledElasticity(w.kind,p.velocity,p.elasticity??tune.bounce);}const length=Math.hypot(p.velocity.x,p.velocity.y,p.velocity.z)*dt,dir=normalize(p.velocity),hit=this.ray(p.position,dir,length+.06,this.projectileOwner(p),undefined,p.byPlayer);
    // A molotov within √2 of its thrower is not yet tested and bounces like the rest (molotovArmed).
    const armed=w.kind!=='molotov'||molotovArmed(p.position,this.projectileThrower(p));
    if(hit){p.position=add(p.position,dir,Math.max(0,hit.timeOfImpact-.07));impact=armed;
     if(w.kind==='satchel'){p.stuck=true;p.velocity={x:0,y:0,z:0};}
     else if(!rocket&&(w.kind!=='molotov'||!impact)){p.velocity=bounceVelocity(p.velocity,hit.normal,p.elasticity??tune.bounce);if(Math.hypot(p.velocity.x,p.velocity.y,p.velocity.z)<1)p.stuck=true;}
    }else p.position=add(p.position,p.velocity,dt);
   }
   // A molotov at rest on a solid surface bursts once it is past √2 of its thrower.
   else if(w.kind==='molotov'&&molotovArmed(p.position,this.projectileThrower(p)))impact=true;
   // Tear gas chokes from 2.5 s on (CWorld::SetPedsChoking within 6) until its 20 s are up, and then is gone.
   if(w.kind==='gas'&&!p.gassing&&tune.fuse-p.fuse>=2.5){p.gassing=true;this.hazard('gas',{...p.position,y:p.position.y+.12},6,Math.max(0,p.fuse));}
   if(p.fuse<=0||impact&&(rocket||w.kind==='molotov')){const spot={...p.position,y:p.position.y+.12};if(w.kind==='gas'){/* RemoveProjectile: no explosion */}else if(w.kind==='molotov')this.explode(spot,EXPLOSION_TYPE.molotov,undefined,p.byPlayer);else this.explode(spot,rocket?EXPLOSION_TYPE.rocket:EXPLOSION_TYPE.grenade,undefined,p.byPlayer);}
   else survivors.push(p);
  }
  this.projectiles=survivors;
 }
 dispose(){this.bullets=[];this.projectiles=[];this.effects=[];this.hazards=[];this.shots=[];this.fires.clear();this.molotovs=[];this.aircraftExplosions=[];}
}
