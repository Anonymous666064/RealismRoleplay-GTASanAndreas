import {passTime} from './nativeGameLogic';
import { CHEATS, megaPunchBlow } from './nativeCheats';
import {healthAfterFloat32,pedDamageFactor,scriptPedDamage,spendPedArmourFloat32} from '../ped/damage';
import type {MeleeFight} from '../combat/nativeDamageAnim';
import { characterMovement, liftedCharacterCenter, shiftedCharacterCenter, type PedPlacement } from './characterMovement';
import { currentShapeCast } from './currentShapeCast';
import { SimulationWorld } from './SimulationWorld';
import { landingDamage, DEATH_RECOVERY_SECONDS } from './health';
import { GAME_MINUTES_PER_SECOND, wrapMinutes } from '../world/timecycle';
import { PED_ORIGIN_HEIGHT, pedFloatDepth, swimResistance, swimRotationTowardSurface, swimSubmergeVelocity, swimSubmergeZ } from './nativeSwim';
import { NativeJetPack } from './nativeJetPack';
import {beginPlayerBreathFrame,handlePlayerBreath} from './playerBreath';
import {DEFAULT_LUNG_CAPACITY} from './nativeLungCapacity';
import {DEFAULT_BODY_MOVEMENT_MODIFIER} from './nativeBodyMovement';
import {nativeJumpStatLaunch} from './nativePlayerJump';
import {controlNativeSprint,handleNativeSprintEnergy,nativeButtonSprintResult,DEFAULT_SPRINT_CAPACITY,SPRINT_MODE,type SprintMode} from './nativePlayerSprint';
import { stepMoveBlend, targetMoveBlend, blendToSpeed, playerTurnStep, NATIVE_BLEND_WALK, NATIVE_JUMP_GRAVITY, NATIVE_JUMP_MIN_FORWARD_SPEED, NATIVE_PED_AIR_RESISTANCE, NATIVE_BLEND_RUN_FULL } from './nativePlayerLocomotion';
import RAPIER from '@dimforge/rapier3d-compat';
import { PED_SOLVER_GROUPS } from './solverGroups';
import { physicalCanBeDamaged, type PhysicalProofs } from '../combat/nativePhysicalProofs';
import { angleDelta, clamp, type Vec3 } from '../core/math';
import { CLIMB, NativeClimbTask, initialClimbHeight, testForClimb, type ClimbClip, type ClimbEntity, type ClimbWorld, type ClimbPedState } from '../ped/nativeClimb';

const SPAWN = {x:0,y:0,z:0};
const CAMERA_SHAPE_ROTATION = { x: 0, y: 0, z: 0, w: 1 };
const CAMERA_SHAPE = new RAPIER.Ball(0.2);

/** Native on-foot locomotion speeds (m/s) from ped.ifp root motion in the
 * verified content depot. WALK_player 1.556, RUN_player 5.706,
 * SPRINT_civi 9.562. Crouch uses the measured GunCrouchFwd root 3.74 m/s,
 * validated on the flat-floor fixture (crouched 0.1 autostep keeps seam drift
 * under 0.025 m/s). The jump is CTaskSimpleJump::Launch's: 8.5 over the 70 mass
 * units a frame up (about 6.07 m/s) against 0.008 a frame² (20 m/s²), a hop of
 * about 0.92 m, with the walk/run/sprint forward bands. */
export const NATIVE_WALK_SPEED = 1.556;
export const NATIVE_RUN_SPEED = 5.706;
export const NATIVE_SPRINT_SPEED = 9.562;
export const NATIVE_CROUCH_WALK_SPEED = 3.74;
/** CPhysical::ApplyGravity for a ped: GRAVITY a frame squared, in native units. */
const NATIVE_GRAVITY = 0.008;
/** iOS CPedDamageResponseCalculator::AccountForPedDamageStats (0x10028a070): the player's damage factor times 0.33
 * (0x100593cb0) for every weapon, falls and drownings included, before armour; another ped's by its pedstats defend
 * weakness. PC's entry remains a retail delegate; STAT_PLAYER's 0.4 data row alone does not prove that branch. */
export const NATIVE_PLAYER_DAMAGE_MULT = Math.fround(0.33);

export interface Controls { x: number; y: number; sprint: boolean; walk?: boolean; jump: boolean;
  /** Pedestrian bodies for stationary ground checks and stepping over fallen pedestrians. */
  pedBodies?: ReadonlySet<number>;
  forceClimb?: boolean;
  /** Preserve the pad independently of an animation's selected move state. */
  sprintInput?:boolean;sprintJustPressed?:boolean;
  /** Ground-task eligibility, separate from the controller's native player-data flag. */
  sprintDisabled?:boolean;playerSprintDisabled?:boolean;
  /** Active native camera mode, when the host owns a scripted/stunt camera. SetRealMoveAnim reads MODE_FIXED. */
  cameraMode?:number;
  /** CPad::GetJump (held) and CPad::GetExitVehicle (held), read by CTaskSimpleClimb. `jump` is the press. */
  jumpHeld?: boolean; exitVehicle?: boolean;
  /** The mobile ports' Auto Climb: the stick pushed forward past half climbs on as jumpHeld does (ClimbPad). */
  autoClimb?: boolean;
  /** A jump or land task owns the ped: PlayerControlZelda does not run, so the move blend and heading hold. */
  holdMove?: boolean;
  /** The RUN and SPRINT associations' blends at the jump (CTaskSimpleJump::Launch), from the character's move anims. */
  moveAssociations?: { run?: number; sprint?: number };
  /** An aimed gun's weapon.dat row: CTaskSimpleUseGun moves the ped on the GunMove clips at `moveSpeed`. */
  gunMove?: { aimWithArm: boolean; moveAim: boolean; moveFire: boolean; firing: boolean; moveSpeed: number; gangStand?: boolean };
  /** CTaskSimpleFight's stance: a melee weapon targeted on foot, shuffling on the FightSh clips. */
  fightMove?: boolean; cameraYaw: number; facing?:number; parachute?:boolean;
  /** CTaskSimpleFight's aiming rotation. CPed turns toward this heading at its normal rate. */
  meleeFacing?: number;
  /** CTaskSimpleDuck's move clip and crouch-walk speed while crouched (see nativeDuck). */
  duck?: { clip: import('../locomotion/nativeDuck').DuckMoveClip; speed: number }; animationMotion?: { x: number; z: number }; animationMotionY?: number; animationMotionSpace?: 'world' | 'actor'; swimWater?: number;
  /** CTaskSimpleJetPack owns the ped: it flies on the pack's thrust and hangs in the idle pose. */
  jetPack?: boolean;
  /** CPad::GetAccelerate / GetBrake are separate buttons from the jetpack's walk/tilt axes. */
  jetPackInput?: {accelerate:boolean;brake:boolean};
  /** A reaction clip's extracted world-space shift, independent of the pad while knocked down. */
  reactionMotion?: {x:number;z:number};
  /** The camera's pitch (radians, up positive), which steers an underwater swimmer (CTaskSimpleSwim mouse mode). */
  cameraPitch?: number }
/** Renderer height below which the player has left the world (no San Andreas ground lies under -50). */
export const WORLD_FLOOR_Y = -100;
export class Simulation {
  /** World streaming may follow a remote-controlled vehicle while the player's own body stays put. */
  streamingFocus?:()=>Vec3|undefined;
  get worldFocus(){return this.streamingFocus?.()??this.player.position;}
  animationMovement: { requested: { x: number; z: number }; applied: { x: number; z: number } } | null = null;
  readonly world = new SimulationWorld({ x: 0, y: -9.81, z: 0 });
  readonly playerBody: RAPIER.RigidBody;
  readonly playerCollider: RAPIER.Collider;
  /** The last on-foot sweep: colliders it ran into and the requested horizontal velocity (m/s). */
  lastMove: { hits: number[]; velocity: { x: number; z: number } } = { hits: [], velocity: { x: 0, z: 0 } };
  private clearPlayerSweep() { this.lastMove = { hits: [], velocity: { x: 0, z: 0 } }; }
  forgetPlayerSweepHit(handle: number) {
    const hit = this.lastMove.hits.indexOf(handle);
    if (hit !== -1) this.lastMove.hits.splice(hit, 1);
  }
  readonly character: RAPIER.KinematicCharacterController;
  cameraExcludedBody?:RAPIER.RigidBody;
  sunCollisionEligible?: (handle:number)=>boolean;
  player = { position: { ...SPAWN }, previous: { ...SPAWN }, heading: Math.PI, speed: 0, verticalSpeed: 0, grounded: false, stamina: DEFAULT_SPRINT_CAPACITY, sprintButtonSpeed:0,sprintInputHeld:false,sprintExhausted: false, phase: 0, crouched: false, health: 100, armour: 0,
    /** CPlayerPedData::m_bAdrenaline: seconds left of an adrenaline pill (m_nAdrenalineEndTime), 0 when none. */
    adrenaline: 0,
   swimming: false, swimState: 0, swimBlend: 0, breath: DEFAULT_LUNG_CAPACITY, requireHandleBreath:false, drownClock:0, swimStopTime: 0, swimDiveTime: 0, swimDiveDuration: 1, swimPitch: 0, swimStateChanger: 0, swimVelY: 0, swimVel: { x: 0, z: 0 },
   /** Native m_fMoveBlendRatio (PlayerControlZelda) plus preserved jump momentum (CTaskSimpleJump::Launch). */
   moveBlend: 0, jumpMomentum: { x: 0, z: 0 },
   /** SET_CHAR_ROTATION's tilt under the heading (CMatrix::SetRotate's x and y, radians), until SetHeading clears it. */
   tilt: undefined as { x: number; y: number } | undefined };
  deathRemaining = 0;
  /** ScanToGrab's view of the world and the CLIMB_* clip lengths; climbing needs both. */
  climbWorld?: ClimbWorld<ClimbEntity>;
  climbDurations?: Readonly<Record<ClimbClip, number>>;
  /** The player's CTaskSimpleClimb. */
  climb?: NativeClimbTask<ClimbEntity>;
  /** CTaskComplexInAirAndLand for a jump (m_bUsingJumpGlide), while the jump lasts: its m_bInvalidClimb, CTaskSimpleInAir's
   * m_nProcessCounter (ms of forward push) and the CLIMB_jump seconds left of a climb jump. */
  private jumpGlide?: { invalidClimb: boolean; pushMs: number; pushFrame?: number; climbJump: number };
  /** Seconds into CLIMB_jump while a climb jump's clip plays in the air (CTaskSimpleInAir keeps it until it ends). */
  get climbJumpSeconds() {
    const glide = this.jumpGlide;
    if (!glide || this.player.grounded || glide.climbJump <= 0) return undefined;
    return (this.climbDurations?.CLIMB_jump ?? .567) - glide.climbJump;
  }
  /** Horizontal speed the last on-foot step achieved (m/s), for CTaskSimpleInAir's climb gate. */
  private airSpeed = 0;
  get climbing() { return !!this.climb; }
  timeMinutes = 17 * 60 + 24;
  /** CClock::Update's game minutes per second: frozen by the midnight and orange-sky cheats, one minute a frame (30 fps)
   * under the faster clock cheat. */
  /** CClock::CurrentDay: the game weekday, 1 Monday to 6 Saturday and 7 Sunday, starting on a Thursday (4); the
   * popcycle's weekend runs from Saturday 20:00 to Monday 20:00. */
  weekDay = 4;
  /** Advance the clock by game minutes, rolling the weekday past midnight as CClock::Update does. */
  advanceClock(minutes: number) {
    const total = this.timeMinutes + minutes, days = Math.floor(total / 1440);
    this.timeMinutes = wrapMinutes(total);
    if (days > 0) this.weekDay = ((this.weekDay - 1 + days) % 7) + 1;
  }
  /** CGameLogic::PassTime's clock half: the minutes carry into hours and days, and the weekday gains the days but
   * wraps past Sunday to Monday only, not by seven. */
  previewPassTime(minutes: number) {
    // PassTime reads whole minutes. SetGameClock discards the previous seconds.
    const whole=Math.floor(this.timeMinutes);
    const next=passTime({hours:Math.floor(whole/60),minutes:whole%60,weekDay:this.weekDay},minutes);
    return {timeMinutes:next.hours*60+next.minutes,weekDay:next.weekDay,days:next.daysPassed};
  }
  passTime(minutes: number) {
    const {timeMinutes,weekDay,days}=this.previewPassTime(minutes);
    this.timeMinutes=timeMinutes;this.weekDay=weekDay;
    return days;
  }
  clockRate() { return CHEATS.isActive('alwaysMidnight') || CHEATS.isActive('orangeSky') ? 0 : CHEATS.isActive('fasterClock') ? 30 : GAME_MINUTES_PER_SECOND; }
  /** CPlayerInfo::m_nMoney starts at 0: the new game's $350 is INTRO's ADD_SCORE. */
  money = 0;
  busFaresCollected = 0;
  respawn = { ...SPAWN };
  /** CColStore::HasCollisionLoaded for a renderer point: whether the installed terrain window's collision covers it.
   * A host with streamed terrain answers; without one everything counts as loaded. */
  collisionLoaded?:(x:number,z:number)=>boolean;
  /** A cutscene can replace the street under a seated player. The vehicle
   * waits for its own area and collision, even when it is still occupied. */
  holdVehicleForScene?:(at:Vec3,playersVehicle:boolean)=>boolean;
  readonly imported = true;
  constructor() {
    this.world.timestep = 1 / 60;
    this.playerBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(SPAWN.x, SPAWN.y + 0.9, SPAWN.z));
    // Car contacts are answered by the native ped branch (see playerCarHit), not by the solver.
    this.playerCollider = this.world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3).setSolverGroups(PED_SOLVER_GROUPS), this.playerBody);
    this.character = this.world.createCharacterController(0.025);
    this.character.enableAutostep(0.32, 0.2, false);
    this.character.enableSnapToGround(0.2);
    this.character.setMaxSlopeClimbAngle(Math.PI / 4);
    // Steep hillsides slide where climbing stops (no sticky 45–60° band).
    this.character.setMinSlopeSlideAngle(Math.PI / 4);
    // Establish broad-phase data before the first character or wheel query.
    this.world.step();
  }
  /** Once per fixed frame, including frames spent in a vehicle. */
  beginPlayerBreathFrame(dt:number){beginPlayerBreathFrame(this.player,dt*50,this.playerLungCapacity());}
  /** CStats::GetFatAndMuscleModifier(STAT_MOD_AIR_IN_LUNG); the live host supplies current SCM stats. */
  playerLungCapacity=()=>DEFAULT_LUNG_CAPACITY;
  /** CStats mode 2. Jump animation start, physical launch and landing each read current body stats. */
  playerBodyMovementModifier=()=>DEFAULT_BODY_MOVEMENT_MODIFIER;
  /** CPlayerPed::ResetPlayerBreath (PC 0x60A8A0, selected iOS 0x100366508). */
  resetPlayerBreath(){this.player.breath=this.playerLungCapacity();this.player.requireHandleBreath=false;this.player.drownClock=0;}
  /** CStats mode 7, supplied from current stamina stat 22 by the live host. */
  playerSprintCapacity=()=>DEFAULT_SPRINT_CAPACITY;
  /** ResetSprintEnergy changes only m_fTimeCanRun; ordinary player reset also clears button memory. */
  resetSprintEnergy(){this.player.stamina=this.playerSprintCapacity();this.player.sprintExhausted=false;}
  /** Read-only preview lets state/animation selection see this frame without spending its energy twice. */
  previewPlayerSprint(dt:number,controls:Controls,mode:SprintMode=SPRINT_MODE.ground){
    const state={energy:this.player.stamina,buttonSpeed:this.player.sprintButtonSpeed},held=controls.sprintInput??controls.sprint;
    if(mode===SPRINT_MODE.underwater&&state.energy<=0)state.energy=Math.fround(.1);
    const blocked=mode===SPRINT_MODE.ground&&(controls.sprintDisabled||controls.gunMove&&!controls.gunMove.aimWithArm||this.player.crouched||controls.holdMove||controls.jump&&this.player.grounded||this.playerInAir&&!this.player.grounded||this.knockdown>0||this.hitHead>0||this.climbing);
    const factor=blocked||this.player.health<=0?0:controlNativeSprint(state,mode,{held,justPressed:controls.sprintJustPressed??(held&&!this.player.sprintInputHeld),moving:Math.hypot(controls.x,controls.y)>0,neverTired:!!this.neverTired?.(),adrenaline:this.player.adrenaline>0,sprintDisabled:!!controls.playerSprintDisabled},dt*50);
    return {...state,factor};
  }
  private applyPlayerSprint(dt:number,controls:Controls,mode:SprintMode){
    const result=this.previewPlayerSprint(dt,controls,mode);this.player.stamina=result.energy;this.player.sprintButtonSpeed=result.buttonSpeed;return result.factor;
  }
  handlePlayerSprintEnergy(dt:number,sprint=false,multiplier=1){
    const state={energy:this.player.stamina},allowed=handleNativeSprintEnergy(state,sprint,multiplier,dt*50,this.playerSprintCapacity(),!!this.neverTired?.(),this.player.adrenaline>0);
    this.player.stamina=state.energy;this.player.sprintExhausted=state.energy<=0&&this.player.sprintButtonSpeed<=0;return allowed;
  }
  /** Vehicle tasks share the same breath state as swimming. Drowning bypasses armour. */
  /** CPed::bDrownsInWater for the player (SET_CHAR_DROWNS_IN_WATER). */
  playerDrownsInWater=true;
  /** m_pEntityIgnoredCollision for the pairs the script sorted out (SORT_OUT_OBJECT_COLLISION_WITH_CAR): body-handle
   * pairs, both ways, whose contacts every step drops. The filter reads handles only; nothing touches the world from
   * inside it. */
  readonly ignoredBodyPairs=new Set<string>();
  /** A trailer and its tractor (CAutomobile::ProcessEntityCollision's didHideTriangles): body-handle pairs whose
   * collision meshes do not meet each other; their spheres and boxes still do. (Natively the pair's contacts are
   * soft, ApplySoftCollision, which Rapier does not have.) */
  private readonly towBodyPairs=new Set<string>();
  /** The linked vehicles' mesh colliders, each with the number of links it is in (a baggage cart can be in two). */
  private readonly towMeshColliders=new Map<number,number>();
  private readonly loweredForkFilters=new Map<number,(other:number)=>boolean>();
  readonly physicsHooks={
    filterContactPair:(c1:number,c2:number,b1:number,b2:number)=>{
      if(this.loweredForkFilters.get(c1)?.(c2)||this.loweredForkFilters.get(c2)?.(c1))return null;
      if(!this.ignoredBodyPairs.size&&!this.towBodyPairs.size)return RAPIER.SolverFlags.COMPUTE_IMPULSE;
      const key=b1<b2?`${b1}:${b2}`:`${b2}:${b1}`;
      if(this.ignoredBodyPairs.has(key))return null;
      if((this.towMeshColliders.has(c1)||this.towMeshColliders.has(c2))&&this.towBodyPairs.has(key))return null;
      return RAPIER.SolverFlags.COMPUTE_IMPULSE;
    },
    filterIntersectionPair:()=>true,
  };
  /** Links (or unlinks) a trailer and its tractor for the contact filter: their mesh colliders run the hook while linked. */
  setTowPair(a:{body:RAPIER.RigidBody;sources:ReadonlyMap<number,{kind:string}>},b:{body:RAPIER.RigidBody;sources:ReadonlyMap<number,{kind:string}>},linked:boolean){
    if(!a.body.isValid()||!b.body.isValid())return;
    const x=a.body.handle,y=b.body.handle,key=x<y?`${x}:${y}`:`${y}:${x}`;
    if(linked===this.towBodyPairs.has(key))return;
    if(linked)this.towBodyPairs.add(key);else this.towBodyPairs.delete(key);
    for(const car of [a,b])for(const [handle,source] of car.sources){
      if(source.kind!=='mesh')continue;
      const links=(this.towMeshColliders.get(handle)??0)+(linked?1:-1);
      if(links>0)this.towMeshColliders.set(handle,links);else this.towMeshColliders.delete(handle);
      this.world.getCollider(handle)?.setActiveHooks(links>0||this.loweredForkFilters.has(handle)?RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS:RAPIER.ActiveHooks.NONE);
    }
  }
  registerLoweredForkFilter(handle:number,ignoreObject:(other:number)=>boolean){
    this.loweredForkFilters.set(handle,ignoreObject);
    this.world.getCollider(handle)?.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
    return ()=>{
      if(this.loweredForkFilters.delete(handle)&&!this.towMeshColliders.has(handle))
        this.world.getCollider(handle)?.setActiveHooks(RAPIER.ActiveHooks.NONE);
    };
  }
  /** Rapier's JS World.step hands the hooks on only through stepWithEvents, which it takes when given an event queue. */
  private readonly hookEvents=new RAPIER.EventQueue(true);
  /** What the host does once the world has stepped, before anything reads the bodies (PositionAttachedEntity for the
   * vehicles a script attached to others). */
  afterWorldStep?:()=>void;
  beforeWorldStep?:()=>void;
  /** Keep the usual physics step hook-free unless there is a registered contact filter. */
  private integrateWorld(){
    if(this.ignoredBodyPairs.size||this.towBodyPairs.size||this.loweredForkFilters.size)this.world.step(this.hookEvents,this.physicsHooks);
    else this.world.step();
  }
  /** Physics alone, without advancing the player's game time. */
  stepWorld(){this.clearPlayerSweep();this.stepPhysics(0);}
  /** A seated player's body follows the vehicle. Only pedalling replaces passive stamina recovery. */
  stepRiding(dt:number, cycling:boolean, beforeRespawn?:()=>void){
    if(!cycling)this.handlePlayerSprintEnergy(dt);
    this.clearPlayerSweep();
    this.stepPhysics(dt);
    this.advancePlayerDeath(dt,beforeRespawn);
  }
  private stepPhysics(dt:number){
    this.beforeWorldStep?.();this.integrateWorld();this.afterWorldStep?.();
    if(dt===0)return;
    // Both locomotion paths spend the same elapsed seconds. A frozen or accelerated
    // time-of-day clock must not change the lifetime of a pickup.
    this.advanceClock(dt*this.clockRate());
    if(this.player.adrenaline>0)this.player.adrenaline=Math.max(0,this.player.adrenaline-dt);
  }
  /** Register new fixed colliders in Rapier's query broad phase before resuming a terrain hold. */
  refreshCollisionQueries(){
    const timestep=this.world.timestep;
    this.world.timestep=0;
    try{this.integrateWorld();}
    finally{this.world.timestep=timestep;}
  }
  /** CPhysical::SetVelocity on the player (SET_CHAR_VELOCITY), in native units per 50th of a second: the air carries
   * the horizontal part as his jump momentum, and a rise takes him off the ground; standing, the next step's
   * animation drives him again, as CPed's own move speed does. */
  /** The length of the last step, which the player's travel over it is measured against. */
  private lastStepDt = 1 / 60;
  /** CPhysical::m_vecMoveSpeed of the player on foot, from his last step's travel: renderer axes, units a second. */
  playerVelocity(){const p=this.player.position,q=this.player.previous,dt=this.lastStepDt;return {x:(p.x-q.x)/dt,y:(p.y-q.y)/dt,z:(p.z-q.z)/dt};}
  setPlayerVelocity(v:{x:number;y:number;z:number}){
    if(![v.x,v.y,v.z].every(Number.isFinite))throw new Error('Invalid player velocity.');
    this.player.jumpMomentum={x:v.x*50,z:-v.y*50};this.player.verticalSpeed=v.z*50;
    if(v.z>0)this.player.grounded=false;
  }
  handlePlayerBreath(dt:number,decrease=true,multiplier=1){
    const result=handlePlayerBreath(this.player,decrease,multiplier,dt*50,this.playerLungCapacity(),undefined,this.playerDrownsInWater);
    // CEventDamage drops WEAPON_DROWNING damage to a ped that does not drown.
    if(result.damage>0&&this.playerDrownsInWater)this.damagePlayer(result.damage,true,{weapon:53});// WEAPON_DROWNING
    return result;
  }
  step(dt: number, controls: Controls) {
    const sprintHeld=controls.sprintInput??controls.sprint;
    if(controls.reactionMotion&&(!Number.isFinite(controls.reactionMotion.x)||!Number.isFinite(controls.reactionMotion.z)))throw new Error('Reaction motion must be finite.');
    if (controls.animationMotion && (!Number.isFinite(controls.animationMotion.x) || !Number.isFinite(controls.animationMotion.z))) throw new Error('Animation motion must be finite.');
  if (controls.animationMotionY !== undefined && !Number.isFinite(controls.animationMotionY)) throw new Error('Animation vertical motion must be finite.');
    if (controls.animationMotionSpace !== undefined && controls.animationMotionSpace !== 'world' && controls.animationMotionSpace !== 'actor') throw new Error('Unknown animation motion space.');
    this.animationMovement = null;
    this.advancePlayerDeath(dt);
    // A knocked-down player lies still until the get-up finishes.
    if (this.knockdown <= 0) this.knockdownStalled = false;
    if (this.knockdown > 0) {
      // CTaskSimpleFall counts its down time only once the clip has finished and the ped is standing or drowning: lofted
      // by a blast, the lie waits on the last frame until he lands.
      const inLie = this.knockdown <= this.knockdownLie + this.knockdownGetUp && this.knockdown > this.knockdownGetUp;
      this.knockdownStalled = inLie && !this.player.grounded && !this.player.swimming;
      if (!this.knockdownStalled) this.knockdown = Math.max(0, this.knockdown - dt);
      controls = { ...controls, x: 0, y: 0, jump: false, sprint: false, animationMotion: undefined };
    }
    // CTaskSimpleHitHead stands the player still until HIT_WALL ends.
    else if (this.hitHead > 0) { this.hitHead = Math.max(0, this.hitHead - dt); controls = { ...controls, x: 0, y: 0, jump: false, sprint: false, animationMotion: undefined }; }
    this.player.previous = { ...this.player.position }; if (dt > 0) this.lastStepDt = dt;
    // The climb places the ped itself: pushes and shifts from blows or cars are not stored up to be released after it.
    // CTaskComplexInWater replaces the in-air task too: what the drop into the water measured is not carried out of it.
    if (this.player.swimming && this.fall.falling) this.fall = { minVz: 0, falling: false };
    // Held (a cutscene's window elsewhere), the player stands where he is, as a ped with no collision loaded under
    // him waits for it (m_bIsStaticWaitingForCollision).
    if (this.playerFrozen || this.playerHeld) this.clearPlayerSweep();
    if(this.playerFrozen){
      // CPhysical::ApplyMoveSpeed/ApplyTurnSpeed clear speed under bDontApplySpeed. Scripts can still place the ped.
      this.collisionPush={x:0,z:0};this.collisionShift={x:0,z:0};this.player.speed=0;this.player.verticalSpeed=0;this.player.jumpMomentum={x:0,z:0};
      this.playerBody.setNextKinematicTranslation(this.playerBody.translation());
    }
    else if (this.playerHeld) { this.collisionPush = { x: 0, z: 0 }; this.collisionShift = { x: 0, z: 0 }; }
    else if (this.climb) { this.collisionPush = { x: 0, z: 0 }; this.collisionShift = { x: 0, z: 0 }; this.stepClimb(dt, controls); }
    else this.moveCharacter(dt, controls);
    this.stepPhysics(dt);
    const center = this.playerBody.translation();
    this.player.position = { x: center.x, y: center.y - this.playerCenterHeight, z: center.z };
    // Fallen out of the world: only far below the lowest ground (the sea floor is above -50). The earlier rule,
    // 30 m under the last terrain window's spawn height, sent a player who jumped off a downtown rooftop or drove
    // down a hillside back up to where the window had found him standing.
    if (this.player.position.y <= WORLD_FLOOR_Y) this.removeFallenPlayer();
    this.player.sprintInputHeld=sprintHeld;
  }
  /** Fixed scenery uses the spatial index; teleported actors require current shape poses. */
  private shapeBlocked(position: Vec3, rotation: RAPIER.Rotation, shape: RAPIER.Shape, excluded: RAPIER.RigidBody) {
    if (this.world.intersectionWithShape(position, rotation, shape, RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined, this.playerCollider, excluded)) return true;
    for (const body of this.world.movableBodies) {
      if (!body.isEnabled() || body.handle === excluded.handle) continue;
      for (let i = 0; i < body.numColliders(); i++) {
        const collider = body.collider(i);
        if (collider.isEnabled() && !collider.isSensor() && collider.handle !== this.playerCollider.handle &&
          collider.intersectsShape(shape, position, rotation)) return true;
      }
    }
    return false;
  }
  get playerCenterHeight() { return this.player.crouched ? 0.65 : 0.9; }
  /** Place the feet and the current stance's capsule together. Reads and casts can run before the next physics tick. */
  placePlayerFeet(x:number,y:number,z:number) {
    this.player.position={x,y,z};
    this.player.previous={x,y,z};
    const center={x,y:y+this.playerCenterHeight,z};
    this.playerBody.setTranslation(center,true);
    this.playerBody.setNextKinematicTranslation(center);
    this.playerCollider.setTranslation(center);
  }
  /** Commit a verified floor correction without turning it into a jump or a velocity spike. */
  alignToStreamedFloor(footY:number) {
    const pose = {...this.playerBody.translation(), y:footY+this.playerCenterHeight};
    this.playerBody.setTranslation(pose,true);
    this.playerBody.setNextKinematicTranslation(pose);
    this.playerCollider.setTranslation(pose);
    this.player.previous.y+=footY-this.player.position.y;
    this.player.position.y=footY;
    this.player.verticalSpeed=0;
  }
  private recoverPlayerFromWorld() {
    const center = this.playerBody.translation(), lifted = liftedCharacterCenter(this.world, this.playerCollider, center);
    if (lifted === undefined) return false;
    const pose = { x: center.x, y: lifted, z: center.z };
    this.playerBody.setTranslation(pose, true);
    this.playerBody.setNextKinematicTranslation(pose);
    this.player.position = { ...this.player.position, y: lifted - this.playerCenterHeight };
    this.player.verticalSpeed = 0;
    this.player.grounded = false;
    return true;
  }
  setCrouched(crouched: boolean): boolean {
    if (crouched === this.player.crouched) return true;
    const oldCenter = this.playerBody.translation();
    const center = { ...oldCenter, y: oldCenter.y + (crouched ? -0.25 : 0.25) };
    const shape = new RAPIER.Capsule(crouched ? 0.35 : 0.6, 0.3);
    // The probe sits a controller skin up: a crouched walk settles the feet into the skin and must not block on the floor.
    if (!crouched && this.shapeBlocked({ ...center, y: center.y + .025 }, { x: 0, y: 0, z: 0, w: 1 }, shape, this.playerBody)) return false;
    this.playerCollider.setShape(shape);
    // The short crouched capsule climbs numerical floor seams through full
    // autostep at speed; 0.1 keeps small steps while staying seam-glued.
    this.character.enableAutostep(crouched ? 0.1 : 0.32, 0.2, false);
    this.playerBody.setTranslation(center, true); this.playerBody.setNextKinematicTranslation(center);
    this.playerCollider.setTranslation(center);
    this.player.crouched = crouched;
    return true;
  }
  /** Whether the player is in an interior (an area other than 0), where CanSeeOutSideFromCurrArea is false. */
  indoors?: () => boolean;
  /** CPlayerInfo::m_bDoesNotGetTired, which the host reads from the script's player info. */
  neverTired?: () => boolean;
  taxiBoost?: () => boolean;
  toggleCrouch(): string {
    if (this.player.health <= 0) return '';
    if (!this.player.grounded) return '';
    return this.setCrouched(!this.player.crouched) ? '' : 'There is not enough room to stand.';
  }
  /** CPedDamageResponseCalculator::AccountForPedArmour: armour absorbs damage first, except falls and drowning. */
  /** CPlayerData::m_bCanBeDamaged, which MAKE_PLAYER_SAFE_FOR_CUTSCENE clears and restores. */
  playerCanBeDamaged=true;
  /** The player's own movement is not stepped (the world's is): a host holds him while the scene window is elsewhere. */
  playerHeld=false;
  /** FREEZE_CHAR_POSITION: bDontApplySpeed holds motion, including gravity, impulses and animation root motion. */
  playerFrozen=false;
  /** Preserve the exact placement while frozen. Only origin placements request a vertical lift. */
  pendingPedPlacement?: PedPlacement;
  /** CPlayerInfo::m_bFireProof and CHEAT_INFINITE_HEALTH (playerWeaponProofCheat), which the host answers. */
  playerFireProof?:()=>boolean;playerWeaponProof?:()=>boolean;
  /** SurfacesInfos_c::IsSoftLanding for what the player has just come down on (landingDamage), which the host answers. */
  landingSoft?:()=>boolean;
  /** The name of CTheScripts::pActiveScripts' head, the most recently started script still running (iOS name checks). */
  headScriptName?:()=>string|undefined;
  /** CPhysical::physicalFlags' proofs on the player, which SET_CHAR_PROOFS sets. */
  playerProofs?:PhysicalProofs;
  /** CPed::Say of a pain context for the player (the host plays it in CJ's PAIN_A voice). */
  onPlayerPain?: (context: PlayerPainContext) => void;
  damagePlayer(amount: number, bypassArmour = false, event?: { weapon: number; from?: { x: number; z: number }; attackerHandle?: number; fall?: boolean; fight?: MeleeFight; piece?: number;
    /** The damager is a ped CJ is friendly with (CPedIntelligence::IsFriendlyWith, either way round). */ friendly?: boolean;
    /** CTaskSimplePlayerOnFire's ComputeFireDamage: health only, a CEventDamage only once it kills. */ burning?: boolean }) {
    // CEventDamage::AffectsPed rejects damage to a dead ped. Repeated hazards
    // must not re-arm the death timer while the player is waiting to respawn.
    if(this.player.health<=0)return false;
    // CPlayerInfo::MakePlayerSafe clears CPlayerData::m_bCanBeDamaged and sets every physicalFlags proof, so
    // a safe player takes nothing from anything at all.
    if(!this.playerCanBeDamaged)return false;
    // CEventDamage::AffectsPed: MAKE_PLAYER_FIRE_PROOF turns molotov and flamethrower damage away; ComputeWillKillPed:
    // with CHEAT_INFINITE_HEALTH the player takes nothing from a weapon (types below WEAPON_LAST_WEAPON, 47).
    if(event&&(event.weapon===18||event.weapon===37)&&this.playerFireProof?.())return false;
    // SET_CHAR_PROOFS on the player: CEventDamage::AffectsPed asks CPhysical::CanPhysicalBeDamaged by the weapon type
    // alone (a landing is WEAPON_FALL, collision-proofed); a knockdown blow is still its fist or nightstick.
    if(event&&this.playerProofs&&!physicalCanBeDamaged(this.playerProofs,event.weapon))return false;
    if(event&&event.weapon<47&&this.playerWeaponProof?.())return false;
    amount = pedDamageFactor(amount,NATIVE_PLAYER_DAMAGE_MULT);
    // AccountForPedDamageStats again (0x10028a114..0x10028a144): from a ped CJ is friendly with, whatever the weapon, a
    // tenth of it and 12.5 at most.
    if (event?.friendly) amount = Math.min(pedDamageFactor(amount,.1), 12.5);
    let armour = 0;
    if (!bypassArmour && this.player.armour > 0) { const response=spendPedArmourFloat32(amount,this.player.armour);this.player.armour=response.armour;amount=response.damageHealth;armour=response.damageArmour; }
    if (event && megaPunchBlow(event.weapon)) amount = Math.fround(this.player.health);
    // iOS ComputeWillKillPed (0x10028a1b8): while intro1 (Big Smoke) heads the script list, CJ takes 0.77 of every hit
    // the damage calculator sees, a fall or a fire included.
    if (this.headScriptName?.()?.toLowerCase() === 'intro1') amount = pedDamageFactor(amount,.77);
    // ComputeWillKillPed's ordinary branch kills below 1 HP, not just at zero.
    // CPed::m_nLastWeaponDamage: the weapon of a hit that took health (a landing is WEAPON_FALL, a car's knockdown
    // WEAPON_RAMMEDBYCAR), not one armour soaked up.
    if (event && amount > 0) this.lastWeaponDamage = event.weapon;
    const before=Math.fround(this.player.health);
    this.player.health = healthAfterFloat32(before,amount);
    if (this.player.health === 0) { this.deathRemaining = DEATH_RECOVERY_SECONDS; this.player.speed = 0; }
    // ComputeWillKillPed reports the remaining factor on survival, even when float field quantization hides HP loss.
    // A fatal result reports the stored pre-hit health instead (PC 0x4B3210).
    if (event && (!event.burning || this.player.health === 0)) this.damageEvents.push({ ...event, armour, health: this.player.health===0?before:amount, died: this.player.health === 0, inAirTask: !!this.playerInAirTask?.() });
    if (event) { const pain = playerPainContext(event.weapon, amount, this.player.health, !!event.burning); if (pain) this.onPlayerPain?.(pain); }
    return true;
  }
  /** DAMAGE_CHAR writes the fields directly; only a zero result queues the existing scripted die bridge. */
  damagePlayerFromScript(amount:number,damageArmour:boolean){
    const result=scriptPedDamage(this.player.health,this.player.armour,amount,damageArmour);
    this.player.armour=result.armour;
    if(result.health<=0){this.killPlayer();this.player.health=0;}else this.player.health=result.health;
  }
  /** CPed::m_nLastWeaponDamage for the player: -1 until a weapon has taken his health, and after CLEAR_CHAR_LAST_WEAPON_DAMAGE. */
  lastWeaponDamage = -1;
  /** CTaskComplexDie on the player (TASK_DIE): he dies whatever he is proof against, the task being no damage. */
  killPlayer() {
    if (this.player.health <= 0) return;
    const before = this.player.health;
    this.player.health = 0; this.deathRemaining = DEATH_RECOVERY_SECONDS; this.player.speed = 0;
    this.damageEvents.push({ weapon: 0, armour: 0, health: before, died: true });
    this.onPlayerPain?.('deathLow');
  }
  /** CEventDamage for the player, for the reaction the renderer plays (ComputeDamageAnim / ComputeDeathAnim). */
  damageEvents: { weapon: number; from?: { x: number; z: number }; attackerHandle?: number; fall?: boolean; fight?: MeleeFight; piece?: number; armour: number; health: number; died: boolean; inAirTask?: boolean }[] = [];
  /** Whether the player's active task is CTaskSimpleJump, CTaskSimpleInAir or CTaskSimpleLand as a damage event is
   * raised (the host reads it from the character), since the reaction is played a frame or more later. */
  playerInAirTask?: () => boolean;
  /** A script task the in-air event cannot abort holds the player (TASK_PLAY_ANIM_NON_INTERRUPTABLE): no FALL_FALL and
   * no landing of it, as player_parachute's free fall and canopy land him themselves. */
  playerFallHeld?: () => boolean;
  /** Seconds left of a fall and get-up (CTaskComplexFallAndGetUp), during which input is ignored. */
  knockdown = 0;
  /** The get-up at the end of `knockdown`; while more than this remains the player is still in the fall. */
  knockdownGetUp = 0;
  /** The lie between the fall clip's end and the get-up (CTaskSimpleFall's m_nCurrentDownTime), and whether it is
   * waiting for the player to be supported. */
  knockdownLie = 0; knockdownStalled = false;
  /** Seconds of CTaskSimpleHitHead left after a blocked jump. */
  hitHead = 0;
  /** CTaskSimpleHitHead::ProcessPed: blends HIT_WALL (delta 8) on the player and returns its length in seconds. */
  onHitHead?: () => number | undefined;
  /** Quiet movement events carry the native ped origin at the instant the task emits them. */
  onPlayerMovementSound?: (level: number, position: Vec3) => void;
  /** Horizontal move speed a vehicle collision left on the player, in m/s. */
  collisionPush = { x: 0, z: 0 };
  /** CPed::bIsInTheAir for the player: set by a jump's launch or a drop with no ground near below, cleared on the ground. */
  playerInAir = false;
  /** CTaskComplexJump's flight (m_bUsingJumpGlide): the airborne pose is JUMP_glide; a drop's is FALL_glide. */
  get jumpLaunched() { return !!this.jumpGlide; }
  /** CPed::CheckIfInTheAir's probe: ground within 1.54 below the origin, 0.54 below the feet. */
  private groundNearBelow() {
    const p = this.playerBody.translation();
    const ignored = this.exitIgnored?.body.handle;
    const filter = ignored === undefined ? undefined : (collider: RAPIER.Collider) => collider.parent()?.handle !== ignored;
    return !!this.world.castRay(new RAPIER.Ray({ x: p.x, y: p.y - this.playerCenterHeight + 1, z: p.z }, { x: 0, y: -1, z: 0 }), 1.54, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.playerCollider, this.playerBody, filter);
  }
  /** A ride ending off the ground: set out beside the vehicle he stands, bailed out above nothing he is in the air
   * from the first step, so the clip chosen for that step does not take the speed the exit handed him. */
  checkInAirAfterRide() { this.playerInAir = !this.player.grounded && !this.groundNearBelow(); }
  /** An exit that hands the player the vehicle's move speed (CTaskSimpleCarJumpOut, a bail-out, a knock-off) set it:
   * the ride ending keeps that speed instead of standing him still. */
  exitCarriesSpeed = false;
  inheritVehicleExitVelocity(velocity: Vec3) {
    this.player.grounded = false;
    this.player.speed = Math.hypot(velocity.x, velocity.z);
    this.player.verticalSpeed = velocity.y;
    this.player.jumpMomentum = { x: velocity.x, z: velocity.z };
    this.exitCarriesSpeed = true;
  }
  /** The bodies of the vehicles that struck the player this step: the sweep that carries out their push leaves them out,
   * as the ped's collision response moves it clear of the car rather than stopping against it. */
  pushingBodies = new Set<number>();
  /** CPed::m_pEntityIgnoredCollision on the player: the vehicle he just jumped or was knocked off, which neither his
   * sweep nor the solver meets until his capsule is clear of it. */
  private exitIgnored?: { body: RAPIER.RigidBody; key: string };
  ignoreVehicleOnExit(body: RAPIER.RigidBody) {
    this.releaseExitIgnored(true);
    const a = this.playerBody.handle, b = body.handle, key = a < b ? `${a}:${b}` : `${b}:${a}`;
    const had = this.ignoredBodyPairs.has(key);this.ignoredBodyPairs.add(key);this.exitIgnored = { body, key: had ? '' : key };
    // The contact filter runs only for colliders that ask for it.
    this.playerCollider.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
  }
  /** Lets go of the ignored vehicle once the capsule no longer overlaps it (or it is gone). */
  private releaseExitIgnored(force = false) {
    const ignored = this.exitIgnored;if (!ignored) return;
    let touching = false;
    if (!force && ignored.body.isValid()) this.world.intersectionsWithShape(this.playerCollider.translation(), this.playerCollider.rotation(), this.playerCollider.shape, collider => { if (collider.parent()?.handle === ignored.body.handle) { touching = true; return false; } return true; }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.playerCollider);
    if (touching) return;
    if (ignored.key) this.ignoredBodyPairs.delete(ignored.key);
    this.exitIgnored = undefined;this.playerCollider.setActiveHooks(RAPIER.ActiveHooks.NONE);
  }
  /** How far the player must move this step to leave the cars that struck him (see playerCarHit). */
  collisionShift = { x: 0, z: 0 };
  /** The move speed (units a second) of a moving object the grounded player stands on: an escalator step. CPhysical
   * carries a ped by its ground physical's speed; the escalator's ramp is what the player really stands on here. */
  groundCarry?: (feet: { x: number; y: number; z: number }) => { x: number; y: number; z: number } | undefined;
  /** The speed of what the player stands on: the host's moving floors (escalators), else m_standingOnEntity, a moving
   * body (a vehicle, a physical prop) under his feet, whose velocity at the contact carries him (CPhysical's standing
   * ride). */
  private carrySpeed() {
    const p = this.player.position, feet = { x: p.x, y: p.y, z: p.z };
    const floor = this.groundCarry?.(feet); if (floor) return floor;
    const under = this.standingOnBody(); if (!under) return undefined;
    const { body, hit } = under;
    const v = body.velocityAtPoint({ x: p.x, y: p.y + .3 - hit.timeOfImpact, z: p.z });
    return Math.hypot(v.x, v.y, v.z) > .05 ? { x: v.x, y: v.y, z: v.z } : undefined;
  }
  /** CPed::m_standingOnEntity: the dynamic body (a vehicle, a physical prop) right under the player's feet. */
  standingOnBody() {
    const p = this.player.position;
    const hit = this.world.castRay(new RAPIER.Ray({ x: p.x, y: p.y + .3, z: p.z }, { x: 0, y: -1, z: 0 }), .6, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_FIXED, undefined, this.playerCollider, this.playerBody);
    const body = hit?.collider.parent(); if (!hit || !body || !body.isDynamic()) return undefined;
    return { body, hit };
  }
  /** The player stands on a vehicle or a physical prop (m_standingOnEntity set). */
  get playerStandingOnEntity() { return this.player.grounded && !!this.standingOnBody(); }
  /** The last collision push was blocked, as CEntity::m_bIsStuck. */
  playerStuck = false;
  canSeparateCar?:(handle:number)=>boolean;
  /** A car can coast into the player's capsule during a knockdown.
   * Once wedged against a fixed wall, even an outward sweep can return
   * zero. Resolve the overlap through the free body, keeping both solids. */
  private separateStoppedCar(hits:ReadonlySet<number>){
    if(!this.canSeparateCar)return;
    const capsule=this.playerCollider,center=capsule.translation(),rotation=capsule.rotation();
    let deepest: {body:RAPIER.RigidBody;normal:RAPIER.Vector3;depth:number}|undefined;
    for(const handle of hits){
      const collider=this.world.getCollider(handle),body=collider?.parent();
      if(!body?.isDynamic()||!this.canSeparateCar(body.handle))continue;
      const v=body.linvel();
      if(Math.hypot(v.x,v.y,v.z)>1)continue;
      const hit=collider.contactShape(capsule.shape,center,rotation,0);
      if(!hit||Math.abs(hit.normal1.y)>.35||-hit.distance<=(deepest?.depth??.02))continue;
      deepest={body,normal:hit.normal1,depth:-hit.distance};
    }
    if(!deepest)return;
    const {body,normal,depth}=deepest,v=body.linvel();
    // Cap separating speed, including any existing outward movement.
    const delta=Math.min(.75,depth*8)+v.x*normal.x+v.z*normal.z;
    if(delta>0)body.applyImpulse({x:-normal.x*delta*body.mass(),y:0,z:-normal.z*delta*body.mass()},true);
  }
  /** CEventHandler::ComputeVehicleDiedResponse (0x4BA8B0) assigns zero
   * health directly. This event is not an armour/stat-scaled damage hit.
   * Dying tasks and bike knock-off retain their separate coverage limits. */
  /** CEntity::m_bUsesCollision on the player, which SET_CHAR_COLLISION clears: nothing makes contact with the player's
   * capsule. The capsule stays enabled, since the rest of the game reads an enabled capsule as the player being on foot,
   * and the player's own movement query does not filter by these groups, so the player still walks on the ground. */
  playerUsesCollision=true;
  setPlayerUsesCollision(uses:boolean){
    if(this.playerUsesCollision===uses)return;
    this.playerUsesCollision=uses;
    this.playerCollider.setCollisionGroups(uses?0xffffffff:0);this.playerCollider.setSolverGroups(uses?PED_SOLVER_GROUPS:0);
  }
  vehicleOccupantDied(){
    if(this.player.health<=0)return;
    this.playerRenderScorched=true;
    this.player.health=0;this.player.speed=0;this.deathRemaining=DEATH_RECOVERY_SECONDS;
  }
  /** CPhysical::bRenderScorched from CEventVehicleDied, cleared by resurrection. */
  playerRenderScorched=false;
  /** Climbs that reached CLIMB_FINISHED or CLIMB_FINISHED_V. */
  climbsFinished = 0;
  /** m_fAimingRotation while a turn from the stick is still under way, and the heading it last left the player at. */
  private turnTarget?: number;
  private turnFrom?: number;
  /** What the player's legs did on foot this step, for CStats::UpdateStatsWhenSprinting and UpdateStatsWhenRunning. */
  footMove: 'still' | 'run' | 'sprint' = 'still';
  private moveCharacter(dt: number, controls: Controls) {
    // Clear shallow floor and wall contacts before walking. Origin placements can also straddle deeper floors.
    if (this.pendingPedPlacement && this.playerCollider.isEnabled()) {
      const origin=this.pendingPedPlacement==='origin';
      this.pendingPedPlacement = undefined;
      const shift=shiftedCharacterCenter(this.world,this.playerCollider,this.playerBody.translation());
      if(shift)this.placePlayerFeet(shift.x,shift.y-this.playerCenterHeight,shift.z);
      else if (origin && this.recoverPlayerFromWorld()) {
        this.playerCollider.setTranslation(this.playerBody.translation());
        return;
      }
    }
    const wasGrounded = this.player.grounded;
    const length = this.player.health > 0 ? Math.hypot(controls.x, controls.y) : 0;
    const sprintFactor=this.player.swimming?0:this.applyPlayerSprint(dt,controls,SPRINT_MODE.ground);
    // A native move association can still own WALK_START or a stop after the pad controller requests sprint.
    const sprinting=!this.player.swimming&&sprintFactor>=1&&length>0&&(!controls.animationMotion||controls.sprint);
    // Native PlayerControlZelda blend targets (SetPlayerMoveBlendRatio: walk
    // 1.0 / run 1.8 / sprint 2.5) slewed at 0.07*TimeStep, then mapped through
    // the ped.ifp root-motion stops (walk 1.556 / run 5.706 / sprint 9.562).
    // Default (no Alt) is run; Alt walks; Shift sprints.
    const walking = !!controls.walk;
    // The launch frame is still CTaskSimpleJump's: StartLaunchAnim fixed m_fAimingRotation.
    const held = !!controls.holdMove || controls.jump && this.player.grounded;
    // In the air (bIsInTheAir) CTaskComplexJump or CTaskComplexInAirAndLand owns the ped, so PlayerControlZelda does
    // not run: the ratio stays as the jump or the drop left it, and the landing clip is picked from that.
    if (held || this.playerInAir && !this.player.grounded) { /* CTaskComplexJump / CTaskSimpleLand own the ped */ }
    else if (this.player.crouched) this.player.moveBlend = stepMoveBlend(this.player.moveBlend, length > 0 ? 0.9 : 0, dt);
    // PlayerControlZelda sets the ratio straight to 0 when the stick is released; only a push slews.
    else if (length === 0 && !this.player.swimming) this.player.moveBlend = 0;
    else this.player.moveBlend = stepMoveBlend(this.player.moveBlend, this.player.swimming ? 0 : targetMoveBlend(length, walking, sprinting), dt);
    const blendSpeed = this.player.crouched ? NATIVE_CROUCH_WALK_SPEED : blendToSpeed(this.player.moveBlend, sprinting);
    const speed = this.player.swimming ? 0 : length > 0 ? blendSpeed : 0;
    // Preserve the damped display speed for HUD/animation while the blend owns acceleration.
    this.player.speed += (speed - this.player.speed) * (1 - Math.exp(-18 * dt));
    // HandleSprintEnergy: sprinting costs nothing with adrenaline or while the player never gets tired
    // (SET_PLAYER_NEVER_GETS_TIRED); running is PEDMOVE_RUN, past the walk blend and not walking.
    // PlayerControlZeldaWeapon (a gun not aimed with the arm, strafing on the GunMove clips) never changes the move state
    // ProcessPed reset to PEDMOVE_STILL (TaskSimplePlayerOnFoot.cpp:112, 767-837).
    const zeldaWeapon = !!controls.gunMove && !controls.gunMove.aimWithArm;
    const running = length > 0 && !walking && !zeldaWeapon && this.player.moveBlend > NATIVE_BLEND_WALK;
    this.footMove = this.player.swimming ? 'still' : sprinting ? 'sprint' : running ? 'run' : 'still';
    // ProcessControl recovers after the movement task: run at 0.15 per native step, other non-sprint
    // ground movement at 0.5. The jump/in-air task does not run this on-foot control path.
    if(!this.player.swimming&&!sprinting&&!controls.holdMove&&!(this.playerInAir&&!this.player.grounded))this.handlePlayerSprintEnergy(dt,false,running?.3:1);
    this.player.sprintExhausted=this.player.stamina<=0&&this.player.sprintButtonSpeed<=0;
    let dx = 0, dz = 0;
    // m_fAimingRotation: anything else that turned the player (an aimed facing, a teleport, a scripted heading, a car
    // exit) set it along with the heading, so a turn still pending from the stick is dropped.
    if (this.turnTarget !== undefined && this.player.heading !== this.turnFrom) this.turnTarget = undefined;
    if (length) {
      const x = controls.x / length, y = controls.y / length;
      dx = x * Math.cos(controls.cameraYaw) - y * Math.sin(controls.cameraYaw);
      dz = -x * Math.sin(controls.cameraYaw) - y * Math.cos(controls.cameraYaw);
      // PlayerControlZelda sets m_fAimingRotation only while the stick is pushed.
      this.turnTarget = Math.atan2(dx, dz);
    }
    // CPed::CalculateNewVelocity (reVC Ped.cpp; SA's is unreversed) turns the ped toward it at the heading change
    // rate every frame it is in control, stick or no stick: a tap sideways swings CJ all the way round. In the air no
    // on-foot task steers.
    const turnTarget=controls.meleeFacing??this.turnTarget;
    if (turnTarget !== undefined && !held && this.player.health > 0 && (this.player.grounded || controls.parachute)) {
      const remaining = angleDelta(this.player.heading, turnTarget);
      this.player.heading += clamp(remaining, -playerTurnStep(dt), playerTurnStep(dt));
      if (controls.meleeFacing!==undefined||Math.abs(remaining)<=playerTurnStep(dt)) this.turnTarget = undefined;
    }
    // PlayerControlZeldaWeapon and the aimed tasks set m_fAimingRotation from the camera, not the stick.
    if(controls.facing!==undefined&&controls.meleeFacing===undefined){this.player.heading=controls.facing;this.turnTarget=undefined;}
    this.turnFrom = this.player.heading;
    if (this.jetPack && !this.jetPack.finished) return this.moveJetPack(dt, controls);
    if (this.player.swimming && this.player.health > 0) return this.moveSwimming(dt, controls);
    // CTaskSimpleJump::ProcessPed once the launch clip ends: a climb, else CheckIfJumpBlocked, then Launch.
    let launched = false;
    if (controls.jump && this.player.grounded && !this.player.crouched && this.player.health > 0) {
      if (this.startClimb(true, dt, controls)) return;
      const blocked = this.checkIfJumpBlocked();
      // A blocked jump runs CTaskSimpleHitHead instead of CTaskSimpleInAir.
      if (blocked === 'blocked') {
        this.onPlayerMovementSound?.(45, this.nativePed().position);
        this.hitHead = this.onHitHead?.() ?? 0;
      }
      else {
        launched = true;
        // CTaskSimpleJump::StartLaunchAnim: m_fAimingRotation = m_fCurrentRotation, so no turn carries on after landing.
        this.turnTarget = undefined;
        // Launch reads body stats again when the launch clip finishes; its animation speed was latched earlier.
        const jump=nativeJumpStatLaunch({...(controls.moveAssociations??this.moveAssociations(sprinting)),modifier:this.playerBodyMovementModifier(),megaJump:CHEATS.isActive('megaJump'),climbJump:blocked==='climbJump'});
        this.player.verticalSpeed=jump.upVelocity*50;
        // The ground speed goes along the heading; a climb jump goes straight up.
        const speed=jump.forwardSpeed*50;
        this.player.jumpMomentum = { x: Math.sin(this.player.heading) * speed, z: Math.cos(this.player.heading) * speed };
        // Off m_standingOnEntity the jump keeps that entity's move speed on top (not a climb jump's straight rise).
        const carry = blocked === 'climbJump' ? undefined : this.carrySpeed();
        if (carry) { this.player.jumpMomentum.x += carry.x; this.player.jumpMomentum.z += carry.z; }
        this.jumpGlide = { invalidClimb: false, pushMs: 0, climbJump: blocked === 'climbJump' ? this.climbDurations?.CLIMB_jump ?? .567 : 0 };
      }
    } else if (!this.player.grounded && this.jumpGlide && !this.jumpGlide.invalidClimb && this.player.health > 0 &&
      this.player.verticalSpeed > -.2 * 50 && this.airSpeed > .05 * 50 && this.startClimb(false, dt, controls)) return;
    // CPhysical::ApplyGravity, less the 0.35 of it CTaskSimpleInAir gives back while a climb jump's CLIMB_jump plays.
    const glide = this.player.grounded ? undefined : this.jumpGlide;
    const climbJump = !!glide && glide.climbJump > 0;
    if (glide && climbJump) glide.climbJump = Math.max(0, glide.climbJump - dt);
    this.player.verticalSpeed -= NATIVE_JUMP_GRAVITY * (climbJump ? .65 : 1) * dt;
    // CPed::ProcessBuoyancy runs on for a dead ped, at 1.8 times the buoyancy: a body in the water rises or settles to
    // float with its origin pedFloatDepth(false) under the surface (at the street peds' 5 units a second either way).
    const deadIn = controls.swimWater;
    if (this.player.health <= 0 && deadIn !== undefined && this.player.position.y + PED_ORIGIN_HEIGHT < deadIn) {
      const rest = deadIn - pedFloatDepth(false) - PED_ORIGIN_HEIGHT;
      this.player.verticalSpeed = Math.max(-5, Math.min(5, (rest - this.player.position.y) / Math.max(dt, 1e-3)));
    }
    if (!this.player.grounded && !controls.parachute) {
      const momentum = this.player.jumpMomentum, forward = { x: Math.sin(this.player.heading), z: Math.cos(this.player.heading) };
      // CTaskSimpleInAir under CTaskComplexJump: a rising jump keeps 0.05 units per frame forward for 1000 ms of pushing.
      if (glide && !climbJump && this.player.verticalSpeed > 0 && glide.pushMs < 1000) {
        const along = momentum.x * forward.x + momentum.z * forward.z;
        if (along < NATIVE_JUMP_MIN_FORWARD_SPEED) {
          momentum.x += forward.x * (NATIVE_JUMP_MIN_FORWARD_SPEED - along); momentum.z += forward.z * (NATIVE_JUMP_MIN_FORWARD_SPEED - along);
          // m_nProcessCounter += GetTimeStepInMS, truncated once a 30 fps frame: 33 a frame.
          for (glide.pushFrame = (glide.pushFrame ?? 0) + dt * 1000; glide.pushFrame >= 100 / 3; glide.pushFrame -= 100 / 3) glide.pushMs += 33;
        }
      }
      // CPhysical::ApplyAirResistance on the whole move speed.
      const speed = Math.hypot(momentum.x, momentum.z, this.player.verticalSpeed) / 50;
      const resistance = Math.pow(Math.max(0, 1 - speed * NATIVE_PED_AIR_RESISTANCE), dt * 50);
      momentum.x *= resistance; momentum.z *= resistance; this.player.verticalSpeed *= resistance;
    }
    // Parachute flare physics: holding back (S) flares the canopy, cutting
    // descent toward -1.5 m/s while bleeding forward speed; releasing returns
    // to the -3 m/s capped fall with 4.5 m/s glide.
    if(controls.parachute&&!this.player.grounded){
     const flaring=controls.y< -0.2;
     const cap=flaring?-1.5:-3;
     this.player.verticalSpeed=Math.max(cap,this.player.verticalSpeed);
     if(flaring)this.player.verticalSpeed=Math.min(this.player.verticalSpeed+2*dt,cap);
    }
    let animationMotion = controls.animationMotion;
    if (animationMotion && controls.animationMotionSpace === 'actor') {
      // The same updated actor heading drives the rendered pose and its local stride.
      const sin = Math.sin(this.player.heading), cos = Math.cos(this.player.heading);
      animationMotion = {x:animationMotion.x*cos+animationMotion.z*sin,z:-animationMotion.x*sin+animationMotion.z*cos};
    }
    const allowedMotion = this.player.health > 0;
    if(controls.reactionMotion)animationMotion=controls.reactionMotion;
    // Airborne: the move speed carries on with no control (CTaskComplexInAirAndLand).
    // An open canopy glides toward the heading (4.5 m/s, 2 m/s flared).
    const flaring=controls.parachute&&!this.player.grounded&&controls.y<-0.2;
    const NATIVE_CHUTE_GLIDE = flaring?2:4.5;
    const groundRequested = { x: dx * this.player.speed * dt, z: dz * this.player.speed * dt };
    const airborne = !this.player.grounded || launched;
    const baseRequested = !this.player.grounded&&controls.parachute&&length>0
      ? { x: Math.sin(this.player.heading) * NATIVE_CHUTE_GLIDE * dt, z: Math.cos(this.player.heading) * NATIVE_CHUTE_GLIDE * dt }
      : airborne ? { x: this.player.jumpMomentum.x * dt, z: this.player.jumpMomentum.z * dt } : groundRequested;
    // Clip motion, when given, drives the ped; JUMP_glide and the fall clips give none.
    const requested = animationMotion ? { x: allowedMotion ? animationMotion.x : 0, z: allowedMotion ? animationMotion.z : 0 } : baseRequested;
    // CPhysical::ApplyCollision's impulse from a vehicle stays in the ped's move speed on top of its animation.
    const push = this.collisionPush, pushSpeed = Math.hypot(push.x, push.z);
    if (pushSpeed > 1e-3) { requested.x += push.x * dt; requested.z += push.z * dt; }
    const shift = this.collisionShift; requested.x += shift.x; requested.z += shift.z; shift.x = 0; shift.z = 0;
    let carryY = 0;
    if (wasGrounded) { const carry = this.carrySpeed(); if (carry) { requested.x += carry.x * dt; requested.z += carry.z * dt; carryY = Math.max(0, carry.y) * dt; } }
    this.releaseExitIgnored();
    const ignoredBody = this.exitIgnored?.body.handle;
    // A stationary gravity sweep can pick up another walker's velocity. During movement
    // retain standing capsules, but step over the low ball used by setFallenCollider.
    // Keep that collider enabled for weapon, vehicle and other world queries.
    const stationary = wasGrounded && requested.x === 0 && requested.z === 0 && !launched;
    const pedestrians = controls.pedBodies, pushing = this.pushingBodies;
    const filter = pedestrians?.size || pushing.size || ignoredBody !== undefined ? (collider: RAPIER.Collider) => {
      const parent = collider.parent();
      if (!parent) return true;
      if (pushing.has(parent.handle) || parent.handle === ignoredBody) return false;
      return !pedestrians?.has(parent.handle) || (!stationary && collider.shape.type !== RAPIER.ShapeType.Ball);
    } : undefined;
    const resolved = characterMovement(this.character, this.playerCollider, { x: requested.x, y: this.player.verticalSpeed * dt + carryY, z: requested.z }, filter);
    pushing.clear();
    this.lastMove = { hits: [...resolved.hits], velocity: { x: dt > 0 ? requested.x / dt : 0, z: dt > 0 ? requested.z / dt : 0 } };
    const movement = resolved.movement;
    if(wasGrounded&&!launched&&!this.knockdown&&dt>0&&Math.hypot(requested.x,requested.z)>.5*dt&&
       Math.hypot(movement.x,movement.z)<.05*dt&&resolved.hits.size)this.separateStoppedCar(resolved.hits);
    // CEntity::m_bIsStuck stand-in: a push the character controller could not carry out.
    this.playerStuck = pushSpeed > 1 && (movement.x * push.x + movement.z * push.z) / pushSpeed < .25 * pushSpeed * dt;
    // Authored decay shared with pedestrian impulses (exp(-5 t)).
    const decay = Math.exp(-5 * dt); push.x *= decay; push.z *= decay; if (pushSpeed * decay < 1e-3) { push.x = 0; push.z = 0; }
    if (animationMotion) {
      this.animationMovement = { requested, applied: { x: movement.x, z: movement.z } };
      this.player.speed = Math.hypot(movement.x, movement.z) / dt;
    }
    const position = this.playerBody.translation();
    // A fall the world stops short of the ground: CPhysical::ApplyCollision takes the speed into the surface, so the
    // fall speed is what the step could move (it used to go on growing while he stood blocked). A capsule that begins
    // inside the fixed world (a script put him under a porch) is lifted out, as the ped's collision pushes it clear.
    const blocked = !resolved.grounded && this.player.verticalSpeed < 0 && dt > 0 && movement.y > this.player.verticalSpeed * dt * .5;
    if (blocked) {
      this.player.verticalSpeed = movement.y / dt;
      if (this.recoverPlayerFromWorld()) return;
    }
    // The same rule rising: a jump into a ceiling loses the speed the ceiling stopped, instead of pressing along under
    // it until gravity cancels the rise.
    else if (this.player.verticalSpeed > 0 && dt > 0 && movement.y < this.player.verticalSpeed * dt * .5) this.player.verticalSpeed = Math.max(0, movement.y / dt);
    this.playerBody.setNextKinematicTranslation({ x: position.x + movement.x, y: position.y + movement.y, z: position.z + movement.z });
    this.player.grounded = resolved.grounded;
    // CTaskSimpleInAir: m_fMinZSpeed keeps the fastest fall; past 0.1 units a frame down with nothing within 4 units
    // below, the ped goes into FALL_FALL. CTaskComplexInAirAndLand then lands a FALL_FALL with FALL_COLLAPSE, or, if the
    // fall ever passed 0.4 units a frame, knocks the ped flat (CTaskSimpleFall, KO_SKID_BACK, 700 ms).
    // The canopy replaces CTaskComplexInAirAndLand: the freefall before it opened lands no FALL_COLLAPSE or knockdown.
    if (controls.parachute || this.playerFallHeld?.()) this.fall = { minVz: 0, falling: false };
    else if (!this.player.grounded && !controls.jetPack) {
      this.fall.minVz = Math.min(this.fall.minVz, this.player.verticalSpeed);
      // CTaskSimpleInAir::ProcessPed: half a second into the air and falling at 20 units a second, the player cries
      // CTX_GLOBAL_PAIN_CJ_HIGH_FALL, once.
      this.fall.airMs = (this.fall.airMs ?? 0) + dt * 1000;
      if (!this.fall.cried && this.fall.airMs >= 500 && this.player.verticalSpeed <= -20 && this.player.health > 0) { this.fall.cried = true; this.onPlayerPain?.('highFall'); }
      if (!this.fall.falling && this.player.verticalSpeed < -.1 * 50) {
        const p = this.playerBody.translation();
        this.fall.falling = !this.world.castRay(new RAPIER.Ray({ x: p.x, y: p.y - this.playerCenterHeight + 1, z: p.z }, { x: 0, y: -1, z: 0 }), 4, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.playerCollider, this.playerBody);
      }
    }
    if (this.player.grounded && !wasGrounded && this.player.health > 0) {
      if (this.fall.falling) { this.fallLanding = this.fall.minVz < -.4 * 50 ? 'knockdown' : 'collapse'; this.fallLandingSound = true; }
      { const hurt = landingDamage(this.player.verticalSpeed, { across: this.player.speed, soft: this.landingSoft?.(), fallFall: this.fall.falling }); if (hurt > 0) this.damagePlayer(hurt, true, { weapon: 54 }); }
    }
    if (this.player.grounded) this.fall = { minVz: 0, falling: false };
    // bIsInTheAir: a jump's launch puts him in the air at once; walking off an edge only when there is no ground within
    // 1.54 below his origin, 0.54 below his feet (CPed::CheckIfInTheAir, reVC Ped.cpp; SA's
    // CPedGeometryAnalyser::IsInAir behind CEventInAir is not reversed). A curb is stepped down, not fallen from.
    if (this.player.grounded) this.playerInAir = false;
    else if (launched) this.playerInAir = true;
    else if (!this.playerInAir) this.playerInAir = !this.groundNearBelow();
    if (this.player.grounded && this.player.verticalSpeed < 0) this.player.verticalSpeed = -0.4;
    if (this.player.grounded) { this.player.jumpMomentum = { x: 0, z: 0 }; this.jumpGlide = undefined; }
    else if (dt > 0 && !controls.parachute) {
      // Off a ledge the ped keeps the ground speed it had; a wall takes the speed into it (CPhysical::ApplyCollision).
      const applied = { x: movement.x / dt, z: movement.z / dt }, momentum = this.player.jumpMomentum;
      if (wasGrounded && !launched || Math.hypot(applied.x, applied.z) < Math.hypot(momentum.x, momentum.z) - 1e-3) this.player.jumpMomentum = applied;
    }
    this.airSpeed = dt > 0 ? Math.hypot(movement.x, movement.z) / dt : 0;
    this.player.phase += this.player.speed * dt * (this.player.crouched ? 6 : 2.8);
  }
  /** The player as a native ped: the collision centre one unit above the feet, and a heading whose forward is (−sin, cos). */
  private nativePed(): ClimbPedState {
    const p = this.player.position;
    return { position: { x: p.x, y: -p.z, z: p.y + 1 }, heading: this.player.heading - Math.PI, moveSpeed: { x: 0, y: 0, z: 0 }, isPlayer: true };
  }
  /** CTaskSimpleClimb::TestForClimb from CTaskSimpleJump::ProcessPed (the launch) or CTaskSimpleInAir::ProcessPed, then
   * the climb CTaskComplexJump or CTaskComplexInAirAndLand::ControlSubTask starts on the hold. */
  /** CPed::Teleport for the player: FlushImmediately ends the climb, the jump's glide, the hit-head stop, the fall
   * (CTaskSimpleInAir's minimum speed) and a knockdown's CTaskComplexFallAndGetUp, so none of them carries on from where
   * he was; m_vecMoveSpeed is reset, so no fall speed, jump momentum or push lands with him (the next step finds the
   * ground, bIsStanding's part, without a landing).
   * `onFlushPlayerTasks` lets the host clear its weapon task and any interrupted get-up. */
  flushPlayerTasks() {
    // CPed::Teleport clears the old collision entity and move speed before rejoining the world.
    this.clearPlayerSweep();
    this.pendingPedPlacement = undefined;
    this.climb = undefined; this.jumpGlide = undefined; this.hitHead = 0; this.fall = { minVz: 0, falling: false };
    this.player.verticalSpeed = 0; this.player.jumpMomentum = { x: 0, z: 0 }; this.collisionPush = { x: 0, z: 0 }; this.collisionShift = { x: 0, z: 0 };
    const gettingUp = this.player.health > 0 && this.knockdown > 0;
    if (gettingUp) { this.knockdown = 0; this.knockdownGetUp = 0; }
    this.onFlushPlayerTasks?.(gettingUp);
  }
  onFlushPlayerTasks?: (gettingUp: boolean) => void;
  cancelClimb() {
    if (!this.climb) return;
    const ped = this.nativePed();
    this.climb.abort(ped);
    this.climb = undefined;
    this.player.verticalSpeed = ped.moveSpeed.z * 50;
    this.jumpGlide = undefined;
    this.playerInAir = true;
  }
  private startClimb(launch: boolean, dt: number, controls: Controls) {
    const world = this.climbWorld, durations = this.climbDurations;
    // Both the launch and the in-air test need CGame::CanSeeOutSideFromCurrArea: no climbing inside interiors.
    if (!world || !durations || this.indoors?.()) return false;
    const ped = this.nativePed(), found = testForClimb(world, ped, launch);
    // Only the in-air test records an edge without room to stand (heading −9999.9) against later tests.
    if (found === 'invalid') { if (!launch && this.jumpGlide) this.jumpGlide.invalidClimb = true; return false; }
    if (!found) return false;
    this.climb = new NativeClimbTask(found.entity, found.hold, initialClimbHeight(found.hold.position, ped.position, !launch), !!controls.forceClimb, durations);
    // The climb replaces the in-air task, and a new one starts its fall afresh (TaskSimpleInAir's m_fMinZSpeed = 0).
    this.fall = { minVz: 0, falling: false };
    this.player.jumpMomentum = { x: 0, z: 0 }; this.player.verticalSpeed = 0; this.player.grounded = false;
    this.stepClimb(dt, controls);
    return true;
  }
  /** One frame of the climb: the animation update, ProcessPed, then the move speed it set. */
  private stepClimb(dt: number, controls: Controls) {
    const task = this.climb!, timeStep = dt * 50, ped = this.nativePed();
    const previousPosition = ped.position;
    task.updateAnim(dt);
    if (this.player.health <= 0) task.abort(ped);
    const done = task.process(ped, { jump: !!controls.jumpHeld, jumpJustDown: controls.jump, exitVehicle: !!controls.exitVehicle, autoClimb: !!controls.autoClimb }, this.climbWorld!, timeStep) || task.finished;
    // ProcessPed uses SetPosn on a new climb height. Only the separate move speed belongs in the kinematic step.
    if (ped.position !== previousPosition) {
      const { x, y, z } = ped.position;
      this.playerBody.setTranslation({ x, y: z - 1 + this.playerCenterHeight, z: -y }, true);
    }
    // Standing on the top, the ground stops the finish's small downward speed.
    const fall = done && task.standing ? 0 : ped.moveSpeed.z * timeStep;
    const center = { x: ped.position.x + ped.moveSpeed.x * timeStep, y: ped.position.z + fall - 1 + this.playerCenterHeight, z: -(ped.position.y + ped.moveSpeed.y * timeStep) };
    this.playerBody.setNextKinematicTranslation(center);
    this.player.heading = ped.heading + Math.PI;
    // CTaskSimpleClimb::StartAnim's finish leaves the ped still with a zero move blend.
    this.player.speed = 0; this.player.moveBlend = 0; this.player.grounded = false; this.player.verticalSpeed = 0;
    this.clearPlayerSweep();
    if (!done) return;
    this.climb = undefined;
    if (task.heightForPos === CLIMB.FINISHED || task.heightForPos === CLIMB.FINISHED_V) this.onPlayerMovementSound?.(50, ped.position);
    // CTaskSimpleClimb::StartAnim's CLIMB_FINISHED / FINISHED_V: IDLE at 1000 wipes the move anims (the renderer resets
    // its own on this count), not an abort that drops back to the in-air task.
    if (task.heightForAnim === CLIMB.FINISHED || task.heightForAnim === CLIMB.FINISHED_V) this.climbsFinished++;
    if (task.standing) { this.player.grounded = true; this.player.verticalSpeed = -0.4; this.jumpGlide = undefined; return; }
    this.player.verticalSpeed = ped.moveSpeed.z * 50;
    this.player.jumpMomentum = { x: ped.moveSpeed.x * 50, z: -ped.moveSpeed.y * 50 };
    this.airSpeed = Math.hypot(ped.moveSpeed.x, ped.moveSpeed.y) * 50;
    // A vault ends the jump and clears bIsInTheAir (CTaskSimpleClimb's CLIMB_FINISHED_V): the ped is in control for the
    // drop, which only a deep one turns back into a fall. An abort returns to CTaskComplexInAirAndLand carrying the
    // climb's validity.
    if (task.heightForPos === CLIMB.FINISHED_V) this.playerInAir = false;
    this.jumpGlide = task.heightForPos === CLIMB.FINISHED_V ? undefined : { invalidClimb: task.invalid, pushMs: 0, climbJump: 0 };
  }
  /** CTaskSimpleJump::CheckIfJumpBlocked (0x67D590). The ped position is one unit above the feet and ms_colModelPed1's
   * spheres sit at −0.2, 0.2 and 0.6. A 0.25 sphere 0.25 ahead, 0.25 above the head sphere, makes a climb jump; the
   * spheres shrunk to 0.3 and raised 0.75 touching anything block the jump. Peds block the jump (TestCollision) but
   * never make a climb jump (TestSphereAgainstWorld with peds off). */
  private checkIfJumpBlocked(): 'blocked' | 'climbJump' | undefined {
    if (this.playerStuck) return undefined;
    const p = this.player.position, forward = { x: Math.sin(this.player.heading), z: Math.cos(this.player.heading) }, rotation = { x: 0, y: 0, z: 0, w: 1 };
    const touches = (center: Vec3, radius: number, peds = true) => this.world.intersectionWithShape(center, rotation, new RAPIER.Ball(radius),
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.playerCollider, this.playerBody, peds ? undefined : c => c.solverGroups() !== PED_SOLVER_GROUPS) !== null;
    if ([-.2, .2, .6].some(z => touches({ x: p.x, y: p.y + 1 + .75 + z, z: p.z }, .3))) return 'blocked';
    return touches({ x: p.x + forward.x * .25, y: p.y + 1 + .6 + .25, z: p.z + forward.z * .25 }, .25, false) ? 'climbJump' : undefined;
  }
  /** The RUN and SPRINT associations' blends CTaskSimpleJump::Launch reads. CPlayerPed::SetRealMoveAnim is a retail stub;
   * its Vice City ancestor blends walk into run and plays SPRINT while sprinting. The browser's walk, run and sprint
   * move-blend stops stand for those blends. */
  private moveAssociations(sprinting: boolean): { run?: number; sprint?: number } {
    const blend = this.player.moveBlend;
    if (!(blend > 0)) return {};
    if (sprinting && blend >= NATIVE_BLEND_RUN_FULL) return { sprint: 1 };
    return { run: clamp((blend - NATIVE_BLEND_WALK) / (NATIVE_BLEND_RUN_FULL - NATIVE_BLEND_WALK), 0, 1) };
  }
  /** CTaskSimpleInAir's fastest fall and whether it went into FALL_FALL. */
  fall: { minVz: number; falling: boolean; airMs?: number; cried?: boolean } = { minVz: 0, falling: false };
  /** How the last FALL_FALL landed, for the host to play: FALL_COLLAPSE, or the KO_SKID_BACK knockdown. Cleared by it. */
  fallLanding?: 'collapse' | 'knockdown';
  /** CTaskComplexInAirAndLand's AE_PED_COLLAPSE_AFTER_FALL for a FALL_FALL landing, taken by the audio. */
  fallLandingSound = false;
  /** Whether the current SWIM_BACK_TO_SURFACE has made its jump-out. */
  private swimJumpOut = false;
  /** CTaskSimpleSwim movement: clip strokes blend through resistance, the
   * submerge servo owns height on the surface, dives use clip vertical. */
  private moveSwimming(dt: number, controls: Controls) {
    const wasGrounded = this.player.grounded, timeStep = Math.max(dt * 50, 1e-6);
    // CTaskSimpleSwim::ProcessControlInput, mouse mode: m_fAimingRotation is the camera's heading, which the ped turns
    // toward at his heading change rate; only the forward stick swims (see the host's move amount).
    if (this.player.health > 0) {
      const target = Math.atan2(-Math.sin(controls.cameraYaw), -Math.cos(controls.cameraYaw));
      this.player.heading += clamp(angleDelta(this.player.heading, target), -playerTurnStep(dt), playerTurnStep(dt));
    }
    // SWIM_BACK_TO_SURFACE (ProcessControlInput): SWIM_JUMPOUT sets 8 / mass units a frame upward and runs
    // TestForClimb from the water, a hold handing CJ to the climb; while the jump-out plays, 0.3 of gravity is taken
    // back (ProcessSwimmingResistance's ApplyMoveForce).
    if (this.player.swimState === 5) {
      if (!this.swimJumpOut) {
        this.swimJumpOut = true; this.player.verticalSpeed = 8 / 70 * 50;
        if (this.startClimb(true, dt, controls)) { this.player.swimming = false; this.player.swimState = 0; this.swimJumpOut = false; return; }
      } else this.player.verticalSpeed -= NATIVE_JUMP_GRAVITY * (1 - .3) * dt;
    } else this.swimJumpOut = false;
    // ProcessControlInput spends through its water/underwater sprint controller. The underwater
    // zero-cost row also restores a non-positive budget to 0.1 before input, as the native task does.
    const swimState=this.player.swimState;
    if(swimState<=2||swimState===4){
      const factor=this.applyPlayerSprint(dt,controls,swimState===4?SPRINT_MODE.underwater:SPRINT_MODE.water);
      if(swimState<=2&&factor<1&&swimState===2)this.player.swimState=this.player.swimBlend>.5?1:0;
    }
    if(this.player.swimState!==2)this.handlePlayerSprintEnergy(dt,false,this.player.swimState===1?.5:1);
    let animationMotion = controls.animationMotion;
    if (animationMotion && controls.animationMotionSpace === 'actor') {
      const sin = Math.sin(this.player.heading), cos = Math.cos(this.player.heading);
      animationMotion = { x: animationMotion.x * cos + animationMotion.z * sin, z: -animationMotion.x * sin + animationMotion.z * cos };
    }
    // Fallback when no native swim rig is installed (production without local
    // files): synthesize root motion from input using measured swim.ifp speeds
    // Swim_Breast 3.011m/1.3s=2.316, SWIM_crawl 2.505m/0.9s=2.783,
    // Swim_Under 2.495m/1.5s=1.663 m/s. Matches clip-driven motion when a rig exists.
    if (!animationMotion) {
      const mag = Math.hypot(controls.x, controls.y);
      if (mag > 0.01 && this.player.health > 0) {
        const state = this.player.swimState;
        const pressure=nativeButtonSprintResult(this.player.sprintButtonSpeed,state===4?SPRINT_MODE.underwater:SPRINT_MODE.water);
        const speed = state === 1 ? 2.316 : state === 2 ? 2.783*Math.max(1,pressure) : state === 4 ? (pressure>=1?1.663*Math.max(.7,pressure):0) : state === 3 ? 0.5 : 1.0;
        const nx = controls.x / mag, ny = controls.y / mag;
        const dx = nx * Math.cos(controls.cameraYaw) - ny * Math.sin(controls.cameraYaw);
        const dz = -nx * Math.sin(controls.cameraYaw) - ny * Math.cos(controls.cameraYaw);
        this.player.heading = Math.atan2(dx, dz);
        // Per-step displacement matching swimResistance output scale (velocity blended per step).
        const stepDisp = speed * dt;
        animationMotion = { x: dx * stepDisp, z: dz * stepDisp };
      }
    }
    // SWIM_UNDERWATER_SPRINTING (ProcessControlInput, mouse mode): m_fRotationX turns toward the camera's pitch at up to a
    // radian a second, drifts up by a thousandth a frame and stays within 80 degrees; the stroke's forward shift is
    // split along it, with 0.01 units a frame of rise, all through the same 0.9 resistance. Elsewhere the pitch decays.
    const underwater = this.player.swimState === 4;
    if (underwater) {
      // The camera turns the pitch only while m_fStateChanger is 0, or upward.
      const turn = clamp(((controls.cameraPitch ?? 0) - this.player.swimPitch) * 10, -1, 1);
      const steered = this.player.swimStateChanger === 0 || turn > 0 ? dt * turn : 0;
      const pitch = clamp(this.player.swimPitch + steered + timeStep / 1000, -80 * Math.PI / 180, 80 * Math.PI / 180);
      // ProcessSwimmingResistance: near the surface the swimmer tips up on his own until he treads.
      const surfacing = swimRotationTowardSurface(pitch, this.player.swimStateChanger, this.player.position.y + PED_ORIGIN_HEIGHT, controls.swimWater, timeStep, dt);
      this.player.swimPitch = clamp(surfacing.pitch, -80 * Math.PI / 180, 80 * Math.PI / 180); this.player.swimStateChanger = surfacing.changer;
    } else { this.player.swimPitch = Math.abs(this.player.swimPitch) > .01 ? this.player.swimPitch * Math.pow(.95, timeStep) : 0; this.player.swimStateChanger = 0; }
    // ProcessSwimmingResistance takes the stroke's shift over a 30 fps frame as a move speed in units per 1/50 s, so at
    // the game's frame rate CJ swims 50/30 of the clip's own speed (the "slower swimming at high frame rates" quirk).
    const shift = animationMotion ?? { x: 0, z: 0 };
    let stroke = { x: shift.x * 50 / 30, z: shift.z * 50 / 30 }, rise = 0;
    if (underwater) {
      const forward = Math.hypot(stroke.x, stroke.z), c = Math.cos(this.player.swimPitch);
      stroke = { x: stroke.x * c, z: stroke.z * c }; rise = Math.sin(this.player.swimPitch) * forward + .01 * timeStep;
    }
    const blended = swimResistance(this.player.swimVel, stroke, timeStep);
    this.player.swimVel = { ...blended };
    const keep = Math.pow(.9, timeStep);
    this.player.swimVelY = underwater ? this.player.swimVelY * keep + rise * (1 - keep) : 0;
    const requested = { x: blended.x, z: blended.z };
    const surface = this.player.swimState <= 2, water = controls.swimWater;
    if (surface && water !== undefined) {
      const breast = this.player.swimState === 1 ? this.player.swimBlend : 0, crawl = this.player.swimState === 2 ? 1 : 0;
      // The servo holds the ped origin (a unit above the feet) at the submerge depth, as ProcessSwimmingResistance does.
      // It limits the change against the move speed it has (damped by 0.9 a frame), so a fall into the water carries CJ
      // under and he bobs back up rather than stopping at the surface.
      const velZ = this.player.verticalSpeed / 50 * Math.pow(.9, timeStep);
      this.player.verticalSpeed = swimSubmergeVelocity(this.player.position.y + PED_ORIGIN_HEIGHT, water, swimSubmergeZ(breast, crawl), velZ, timeStep, dt) * 50;
    } else if (this.player.swimState === 3) {
      // SWIM_DIVE_UNDERWATER: the descent follows clip progress, not root motion.
      this.player.verticalSpeed = -Math.min(this.player.swimDiveTime / Math.max(this.player.swimDiveDuration, .01), 1) * .1 * 50;
    } else if (underwater && dt > 0) {
      this.player.verticalSpeed = this.player.swimVelY / dt;
    } else if (this.player.swimState === 5) {
      // Ballistic: the jump-out's own rise and fall.
    } else if (controls.animationMotionY !== undefined && dt > 0) {
      this.player.verticalSpeed = controls.animationMotionY / dt;
    } else if (surface) {
      this.player.verticalSpeed = 0;
    }
    const resolved = characterMovement(this.character, this.playerCollider, { x: requested.x, y: this.player.verticalSpeed * dt, z: requested.z });
    this.lastMove = { hits: [...resolved.hits], velocity: { x: dt > 0 ? requested.x / dt : 0, z: dt > 0 ? requested.z / dt : 0 } };
    const movement = resolved.movement;
    this.animationMovement = { requested, applied: { x: movement.x, z: movement.z } };
    this.player.speed = dt > 0 ? Math.hypot(movement.x, movement.z) / dt : 0;
    const position = this.playerBody.translation();
    this.playerBody.setNextKinematicTranslation({ x: position.x + movement.x, y: position.y + movement.y, z: position.z + movement.z });
    this.player.grounded = resolved.grounded;
    if (this.player.grounded && !wasGrounded && this.player.health > 0) {
      { const hurt = landingDamage(this.player.verticalSpeed, { across: this.player.speed, soft: this.landingSoft?.() }); if (hurt > 0) this.damagePlayer(hurt, true, { weapon: 54 }); }
    }
    this.player.phase += this.player.speed * dt * 2.8;
  }
  /** The ROCKETMAN cheat's CTaskSimpleJetPack, while the player wears the pack. */
  jetPack?:NativeJetPack;
  /** CTimer::m_snTimeInMilliseconds while the pack flies, for the dying flier's wobble. */
  private jetMs=0;private jetFrameClock=0;
  /** The flying ped's move speed, in native units a frame. */
  private jetVelocity={x:0,y:0,z:0};
  /** The ground under the flier, for the climb fade of ProcessThrust (TheCamera::CalculateGroundHeight). */
  jetGroundHeight?:(position:{x:number;y:number;z:number})=>number;
  /** CCheat::JetpackCheat (0x439600): the player is given the task unless he already has it. */
  startJetPack(){
    if(this.jetPack&&!this.jetPack.finished)return this.jetPack;
    this.jetPack=new NativeJetPack(this.player.heading-Math.PI);
    this.jetVelocity={x:0,y:0,z:0};
    return this.jetPack;
  }
  /** CTaskSimpleJetPack::MakeAbortable: the task ends and the pack goes with it. */
  abortJetPack(){const pack=this.jetPack;if(!pack)return;pack.finished=true;this.jetPack=undefined;}
  /** CPickups::GenerateNewOne for a dropped pack, close to where the player left it. */
  onJetPackDropped?:(position:Vec3)=>void;
  /** CTaskSimpleJetPack::DropJetPack: a pickup is left where the ped stands and he walks away from it. */
  dropJetPack(){
    const pack=this.jetPack;if(!pack)return undefined;
    const position={...this.player.position};
    this.abortJetPack();this.onJetPackDropped?.(position);
    return {position};
  }
  /** One frame of CTaskSimpleJetPack::ProcessPed (0x6801F0), in this port's browser axes. */
  private moveJetPack(dt:number,controls:Controls){
    const pack=this.jetPack!,timeStep=Math.max(dt*50,1e-6),wasGrounded=this.player.grounded;
    const wasStanding=wasGrounded;
    this.jetMs=(this.jetMs+dt*1000)%0x100000000;
    this.jetFrameClock+=dt;const jetFrameDue=this.jetFrameClock>=1/30;if(jetFrameDue)this.jetFrameClock-=1/30;
    // CTaskSimpleJetPack::MakeAbortable: an EVENT_DAMAGE ends the task once the flier is dead and back on the ground;
    // a dead one still in the air keeps the pack and spins out on it.
    if(this.player.health<1){
      if(wasGrounded){this.abortJetPack();return;}
      pack.dying(this.jetMs,timeStep,()=>Math.random()<.5,Math.random,jetFrameDue);
    }else{
      // Walk axes tilt the pack. Cross/Square supply separate ascent/brake buttons (PC defaults Space/Shift).
      const dropped=pack.processControlInput({walkUpDown:-128*clamp(controls.y,-1,1),walkLeftRight:128*clamp(controls.x,-1,1),
        accelerate:!!controls.jetPackInput?.accelerate,brake:!!controls.jetPackInput?.brake,cameraHeading:controls.cameraYaw,exitVehicle:controls.exitVehicle},wasGrounded,timeStep);
      // The frame the pack is dropped the ped stands still; the next one walks again.
      if(dropped==='drop'){this.dropJetPack();return;}
    }
    const velocity=this.jetVelocity;
    // Native (x, y, z) is the renderer's (x, z, -y): the move speed lives in native units a frame.
    const position={x:this.player.position.x,y:-this.player.position.z,z:this.player.position.y};
    if(!wasGrounded)velocity.z-=NATIVE_GRAVITY*timeStep;
    else if(velocity.z<0)velocity.z=0;
    // CPhysical::ProcessControl's ApplyAirResistance runs on the flier before the task: the ped's 1/175 of its speed.
    {const speed=Math.hypot(velocity.x,velocity.y,velocity.z),k=Math.pow(Math.max(0,1-speed*NATIVE_PED_AIR_RESISTANCE),timeStep);velocity.x*=k;velocity.y*=k;velocity.z*=k;}
    const ground=this.jetGroundHeight?.(position)??position.z;
    pack.processThrust(velocity,position,ground,wasGrounded,wasStanding,timeStep);
    pack.updateEffect(dt*30);
    // The thrust lifts the ped off the ground (bIsStanding = false); short of that the ground still holds him, as the
    // collision does for a standing ped whose move speed the nominal thrust cannot carry.
    const lifting=pack.lifts();
    if(wasGrounded&&!lifting&&velocity.z>0)velocity.z=0;
    if(!wasGrounded)this.player.heading=pack.heading+Math.PI;
    this.player.speed=Math.hypot(velocity.x,velocity.y)*50;
    this.player.verticalSpeed=velocity.z*50;
    this.player.moveBlend=0;
    const requested={x:velocity.x*50*dt,z:-velocity.y*50*dt};
    const resolved=characterMovement(this.character,this.playerCollider,{x:requested.x,y:velocity.z*50*dt,z:requested.z});
    this.lastMove={hits:[...resolved.hits],velocity:{x:dt>0?requested.x/dt:0,z:dt>0?requested.z/dt:0}};
    const movement=resolved.movement,translation=this.playerBody.translation();
    this.playerBody.setNextKinematicTranslation({x:translation.x+movement.x,y:translation.y+movement.y,z:translation.z+movement.z});
    // A ped the thrust has lifted is no longer standing, whatever the sweep found.
    this.player.grounded=resolved.grounded&&!lifting;
    if(this.player.grounded){
      if(velocity.z<0)velocity.z=0;
      velocity.x=0;velocity.y=0;
      this.player.jumpMomentum={x:0,z:0};this.jumpGlide=undefined;
    }
    this.animationMovement=null;
    this.airSpeed=dt>0?Math.hypot(movement.x,movement.z)/dt:0;
    this.player.phase+=this.player.speed*dt*2.8;
  }
  /** Set once CGameLogic drives the wasted and busted sequences: the timer
   * then only releases the seat and leaves the respawn to that state machine. */
  externalDeathRecovery=false;
  /** Death advances in vehicles too; release the seat before resetting the ped. */
  advancePlayerDeath(dt:number,beforeRespawn?:()=>void){
    if(this.deathRemaining<=0)return false;
    this.deathRemaining=Math.max(0,this.deathRemaining-dt);
    if(this.deathRemaining>0)return false;
    beforeRespawn?.();
    if(this.externalDeathRecovery)return true;
    this.resetPlayer();return true;
  }
  /** ThePaths.FindNodeClosestToCoors(PATH_TYPE_PED) for CWorld::RemoveFallenPeds, which the host answers. */
  nearestPedNode?: (position: Vec3) => Vec3 | undefined;
  /** CWorld::RemoveFallenPeds for the player: fallen through the map, he is put 2 units over the nearest pedestrian node
   * (or at -95 where there is none) with his speed reset. Health, armour and the rest stay as they were. */
  private removeFallenPlayer() {
    const p = this.player.position, node = this.nearestPedNode?.({ ...p });
    const to = node ? { x: node.x, y: node.y + 2, z: node.z } : { x: p.x, y: -95, z: p.z };
    this.playerBody.setTranslation({ x: to.x, y: to.y + this.playerCenterHeight, z: to.z }, true);
    this.playerBody.setNextKinematicTranslation({ x: to.x, y: to.y + this.playerCenterHeight, z: to.z });
    this.playerCollider.setTranslation(this.playerBody.translation());
    this.player.position = { ...to }; this.player.previous = { ...to };
    this.player.verticalSpeed = 0; this.player.speed = 0; this.player.jumpMomentum = { x: 0, z: 0 };
  }
  resetPlayer() {
    // A wasted or busted player loses the pack.
    this.abortJetPack();
    this.playerRenderScorched=false;
    this.animationMovement = null;
    this.collisionPush = { x: 0, z: 0 }; this.playerStuck = false; this.knockdown = 0; this.knockdownGetUp = 0; this.playerInAir = false; this.turnTarget = undefined;
    // RestorePlayerStuffDuringResurrection's SetInitialState: a landing the death replaced is not played after it.
    this.fallLanding = undefined; this.fallLandingSound = false;
    this.flushPlayerTasks(); this.collisionShift = { x: 0, z: 0 };

    this.player.health = 100; this.player.armour = 0; this.resetSprintEnergy(); this.player.sprintButtonSpeed=0;this.player.sprintInputHeld=false; this.player.adrenaline = 0; this.deathRemaining = 0;
    this.player.crouched = false; this.playerCollider.setShape(new RAPIER.Capsule(0.6, 0.3));
    this.character.enableAutostep(0.32, 0.2, false);
    this.playerBody.setEnabled(true);
    this.playerCollider.setEnabled(true);this.cameraExcludedBody=undefined;
    this.playerBody.setTranslation({ x: this.respawn.x, y: this.respawn.y + 0.9, z: this.respawn.z }, true);
    this.playerBody.setNextKinematicTranslation({ x: this.respawn.x, y: this.respawn.y + 0.9, z: this.respawn.z });
    this.playerCollider.setTranslation(this.playerBody.translation());
    this.player.position = { ...this.respawn }; this.player.previous = { ...this.respawn };
    this.player.speed = 0; this.player.verticalSpeed = 0; this.player.grounded = false; this.player.moveBlend = 0; this.player.jumpMomentum = { x: 0, z: 0 };
    this.player.swimming = false; this.player.swimState = 0; this.player.swimBlend = 0; this.resetPlayerBreath(); this.player.swimStopTime = 0; this.player.swimDiveTime = 0; this.player.swimDiveDuration = 1; this.player.swimVel = { x: 0, z: 0 };
  }
  /** CCollision::BuildCacheOfCameraCollision's entity filter for this frame (peds, the car being entered, vehicles
   * moving too fast relative to the player's, objects while driving fast); set by the host. */
  cameraCollisionFilter?: () => {body?: (body: RAPIER.RigidBody) => boolean; fixed?: (collider: RAPIER.Collider) => boolean};
  cameraDistance(origin: Vec3, direction: Vec3, distance: number, filter=this.cameraCollisionFilter?.()) {
    const nearest = currentShapeCast(this.world, origin, CAMERA_SHAPE_ROTATION, direction, CAMERA_SHAPE, 0.03, distance,
      this.cameraExcludedBody, this.playerCollider, undefined, filter);
    return nearest === undefined ? distance : Math.max(0.45, nearest - 0.1);
  }
  /** Static scene collision approximates the native building-only corona LOS query.
   * Dynamic/kinematic actors and sensors must not hide the sun corona. */
  sunObstructed(sun:Vec3,camera:Vec3) {
    const direction={x:camera.x-sun.x,y:camera.y-sun.y,z:camera.z-sun.z};
    const distance=Math.hypot(direction.x,direction.y,direction.z);
    if(!Number.isFinite(distance))throw new Error('Sun sightline must be finite.');
    if(distance===0)return false;
    direction.x/=distance;direction.y/=distance;direction.z/=distance;
    return this.world.castRay(new RAPIER.Ray(sun,direction),distance,true,
      RAPIER.QueryFilterFlags.ONLY_FIXED|RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,
      collider=>this.sunCollisionEligible?.(collider.handle)??true)!==null;
  }
  dispose() { this.world.free(); }
}

/** The pain contexts the player says. */
export type PlayerPainContext = 'low' | 'high' | 'onFire' | 'drowning' | 'highFall' | 'deathHigh' | 'deathLow';
/** What a hit makes the player say. Alive: CPedDamageResponseCalculator::ComputeWillKillPed's CTX_GLOBAL_PAIN_CJ_DROWNING
 * for drowning, PAIN_LOW for a fall (its own branch) or a hit under 5 that leaves him above 10, else PAIN_HIGH; burning,
 * CTaskSimplePlayerOnFire's PAIN_ON_FIRE one time in ten (Say's probability 0.1). Dead: CTaskComplexDie::SayDeathSample,
 * PAIN_DEATH_HIGH for a car or a fall, nothing for an explosion or drowning (CJ has no DEATH_DROWN line), else
 * PAIN_DEATH_LOW. */
export function playerPainContext(weapon: number, damage: number, health: number, burning: boolean, random: () => number = Math.random): PlayerPainContext | undefined {
  if (health <= 0) return weapon === 49 || weapon === 50 || weapon === 54 ? 'deathHigh' : weapon === 51 || weapon === 53 ? undefined : 'deathLow';
  if (burning) return random() < .1 ? 'onFire' : undefined;
  if (weapon === 53) return 'drowning';
  if (weapon === 54) return 'low';
  return damage < 5 && health > 10 ? 'low' : 'high';
}
