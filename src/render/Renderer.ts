import {TerrainGroups} from './terrainGroups';
import {nativeDayNightBalance} from '../world/nativeDayNight';
import {NativePointLights} from '../world/nativePointLights';
import {withHiddenVehicle} from './vehicleRenderOwnership';
import {nativeBumperGround} from './nativeBumperGround';
import { retainPrograms } from './retainPrograms';
import { ProgramWarmer } from './programWarmer';
import { setCompressedTextureSupport } from '../assets/nativeTexture';
import {nativeContactBrightness,nativeContactLightMultiplier,nativePlayerGroundBrightness,type VehicleContactLighting} from '../simulation/nativeContactLighting';
import {DEFAULT_CONTACT_SURFACE_BRIGHTNESS} from '../world/nativePostEffects';
import {applyWindowedCameraProjection, GAME_CAMERA_FOV, letterboxedCameraFov} from './cameraProjection';
import { NativeCharacter, type CharacterSource } from './NativeCharacter';
import {NativeCharacterShadow,type ShadowReceiverQuery} from './NativeCharacterShadow';
import * as THREE from 'three';
import { cameraNominalDistance, nextCameraMode, readCameraSettings, saveCameraSettings, vehicleCameraDistance } from './cameraSettings';
import { bikeFollowAngle, bikeFramingDistance, cameraGlance, coronaLookMask, glanceOrientation, type CameraGlance } from './cameraLook';
import { WorldLighting } from './WorldLighting';
import type { Simulation } from '../simulation/Simulation';
import type { Input } from '../input/Input';
import { angleDelta, clamp, damp } from '../core/math';
import {FirstPersonZoom,firstPersonAlphaRange,firstPersonSourceOffset,isRocketMode,type FirstPersonMode} from '../weapons/nativeFirstPerson';
import {MOUSE_ACCEL_DEFAULT} from '../input/mouseSettings';
import {AIM_ASSIST_SETTLE as LOOK_SETTLE,aimAssistTurn} from '../input/aimAssist';

const PLAYER_CAMERA_CLEARANCE = .75;
const FOLLOW_PITCH = .22;
const PLAYER_CAMERA_HEIGHT_CLEARANCE = 1;

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  // The scene root never moves. With auto-update off it no longer forces every world matrix in the
  // tree to be recomputed each frame; moving objects still update their own subtrees.
  readonly scene = (() => { const scene = new THREE.Scene(); scene.matrixAutoUpdate = false; return scene; })();
  readonly camera = new THREE.PerspectiveCamera(GAME_CAMERA_FOV, 1, 0.08, 650);
  /** Links new objects' shader programs beside the frames instead of in the one they first draw in. */
  readonly programWarmer: ProgramWarmer;
  aiming=false;
  /** The target button held with a weapon the follow camera stays for (a melee weapon's fight stance, a thrown one):
   * CJ faces where the camera looks, so the string must not drag it after him. */
  targetHeld=false;
  /** The touch controls' aim assist (input/aimAssist): the point the aimed follow camera eases the crosshair onto. */
  aimAssist?:{x:number;y:number;z:number};
  private assistPoint=new THREE.Vector3();
  /** The camera's first-person weapon mode (see nativeFirstPerson), or undefined for the follow camera. */
  firstPerson?:FirstPersonMode;
  get scoped(){return !!this.firstPerson;}
  get firstPersonReady(){return !!this.firstPerson&&this.renderedFirstPerson===this.firstPerson&&!this.fixedCamera&&!this.bumperView;}
  /** Process_Sniper's zoom, and this frame's zoom input: `notch` +1 for a wheel notch in and −1 out, `held` +1 while
   * zoom in is held and −1 for zoom out. */
  readonly zoom=new FirstPersonZoom();
  zoomInput={notch:0,held:0};
  /** CCam::m_fFOV: the native FOV the projection is built from. */
  private sourceFov=GAME_CAMERA_FOV;
  get fov(){return this.sourceFov;}
  private renderedFirstPerson?:FirstPersonMode;
  private wasAiming=false;
  /** The frontend's mouse options: the sensitivity slider turns the sideways look only (the retail camera's vertical
   * rate stays 0.0015), and CPad::UpdateMouse inverts the vertical movement in play with bInvertMouseY. */
  mouseYawScale=1;mouseYSign=1;
  private head=new THREE.Vector3();
  /** Player car entry, exit or driving pose; replaces on-foot animation while set. */
  /** The player's camera follow point (feet position) when a task moves it off the ped, as CTaskSimpleClimb::GetCameraTargetPos. */
  cameraFocus?:{x:number;y:number;z:number};
  vehiclePose?:{frame:Parameters<NativeCharacter['updateVehicle']>[0];pose:Parameters<NativeCharacter['updateVehicle']>[1]};
  vehicleView=false;
  bikeView=false;
  mountHeading?:number;
  /** Where the follow camera itself sat last frame, before any fixed or first-person camera took the view. */
  private followPosition=new THREE.Vector3();
  /** CPed::PreRenderAfterTest's drawRealTimeShadow for the player (see drawsRealTimeShadow). */
  playerShadowAllowed=true;
  /** MODE_FIXED after CCamera::TakeControl: the camera sits at a native-script position and looks at the target. */
  /** `roll`: radians about the view, + leaning the top of the view right (CCam::Process_AttachedCam's tilt). */
  fixedCamera?:{position:THREE.Vector3;target:()=>THREE.Vector3;roll?:number;
    /** Native mode applied with this transform, distinct from a pending script camera request. */
    nativeMode?:number;
    /** Fixed script shots with the HUD's top and bottom cinema borders. */
    letterboxed?:boolean;
    /** CAMERA_SET_LERP_FOV's field of view while it runs (or persists); 70 otherwise. */
    fov?:number;
    /** The view's up (CCam::Up), for a camera that sets its own: the cutscene's fly-by. */
    up?:THREE.Vector3};
  /** CCam::Process_1stPerson's source and the vehicle's frame for the bumper view, from the host each frame. */
  bumper?:{source:{x:number;y:number;z:number};quaternion:{x:number;y:number;z:number;w:number};vehicle?:THREE.Object3D;
    /** Physical vehicle up-Z in native axes, independent of the bike lean matrix. */
    upZ?:number;
    /** Sample a rider bone after this frame's vehicle pose has updated. */
    sourceForCamera?:()=>{x:number;y:number;z:number};
    /** First-person look routines run after the normal source/pose calculation. */
    viewForCamera?:(look:Exclude<CameraGlance,'none'>,source:{x:number;y:number;z:number})=>{source:{x:number;y:number;z:number};front:{x:number;y:number;z:number};up:{x:number;y:number;z:number};near:number}};
  /** TheCamera.m_bDisableFirstPersonInCar off. */
  bumperAllowed=true;
  private bumperGroundLift=0;
  private wasBumper=false;
  get bumperView(){return this.vehicleView&&this.cameraSettings.vehicle==='bumper'&&!!this.bumper&&this.bumperAllowed;}
  /** CCamera::m_fCamShakeForce left this frame, for the shake below. */
  shake?:()=>number;
  scriptShake?:()=>{pitch:number;yaw:number;roll:number}|undefined;
  /** CCamera::m_fNearClipScript while m_bUseNearClipScript holds (SET_NEAR_CLIP, until a restore). */
  scriptNearClip?:number;
  scriptPedZoom?:number;scriptCarZoom?:number;
  /** CCamera::m_bCamDirectlyBehind, which SET_CAMERA_BEHIND_PLAYER sets: the string camera swings straight
   * behind the ped on the next update and the flag clears. Its in-front counterpart is the other side. */
  /** m_fPedOrientForBehindOrInFront: the ped's heading when SET_CAMERA_BEHIND_PLAYER or _IN_FRONT_OF_PLAYER ran. */
  camDirectlyBehind?:number;camDirectlyInFront?:number;
  vehicleDistance=9;
  /** Whether Q and E look left and right from the vehicle (not in aircraft, where they are the rudder). */
  vehicleLooks=true;
  private groundContactLight?:number;
  contactSurfaceBrightness=DEFAULT_CONTACT_SURFACE_BRIGHTNESS;
  /** The actual seat assignment. Animations can be posed relative to a vehicle before boarding and after exit. */
  contactVehicle?:VehicleContactLighting;
  get contactLighting(){return this.groundContactLight;}
  recordGroundContact(light:number,timeStep:number){
    this.groundContactLight=light;
    const target=nativeContactBrightness(light,nativeDayNightBalance(this.sim.timeMinutes));
    this.contactSurfaceBrightness=nativePlayerGroundBrightness(this.contactSurfaceBrightness,target,timeStep);
  }
  recordVehicleContact(vehicle:VehicleContactLighting){
    this.contactSurfaceBrightness=vehicle.contactBrightness(nativeDayNightBalance(this.sim.timeMinutes));
  }
  nativeCharacter?: NativeCharacter;
  readonly nativeShadow=new NativeCharacterShadow();
  shadowReceivers?:ShadowReceiverQuery;
  terrainRoot?:THREE.Object3D;
  private readonly terrainGroups=new TerrainGroups();
  beforeRender?: (camera: THREE.PerspectiveCamera) => void;
  /** Runs right after the scene is drawn (CCamera's made-invisible entities come back). */
  afterRender?: () => void;
  /** Cumulative milliseconds per update section, for the dev state. */
  readonly profile={frames:0,character:0,lighting:0,beforeRender:0,shadow:0,render:0};
  installCharacter(source: CharacterSource) {
    const character = new NativeCharacter(source);
    this.nativeShadow.reset();
    this.nativeCharacter?.dispose(); this.nativeCharacter = character; this.scene.add(character.root);
  }
  yaw = 0.15;
  pitch = FOLLOW_PITCH;
  viewYaw = this.yaw;
  viewPitch = this.pitch;
  glance: CameraGlance = 'none';
  readonly cameraSettings = readCameraSettings();
  private distance = 5.0;
  private boomLength = 5.0;
  private crouchAmount = 0;
  private target = new THREE.Vector3();
  private previousTarget = new THREE.Vector3();
  private desired = new THREE.Vector3();
  private camDir = new THREE.Vector3();
  private cameraReady = false;
  private doorView?:{yaw:number;side:number;start:number};
  private doorShift=new THREE.Vector3();
  private doorRay=new THREE.Vector3();
  private shoulderVisibility=0;
  /** Reset follow smoothing at the jump cut, even for nearby doors on the same floor. */
  arriveAtDoor(heading:number){
    this.yaw=heading+Math.PI;
    this.pitch=FOLLOW_PITCH;
    this.doorView={yaw:this.yaw,side:1,start:this.lastElapsed};
    this.cameraReady=false;
  }
  /** A doorway can pin the camera inside the player's silhouette until they move.
   * Slide the lens without rotating the controls or the follow reference. Keep
   * the chosen shoulder through the pullback so passing geometry can't swap sides. */
  private frameDoor(){
    this.shoulderVisibility=0;
    const door=this.doorView;
    if(!door)return;
    const near=cameraNominalDistance('near');
    const turn=Math.hypot(angleDelta(door.yaw,this.viewYaw),this.viewPitch-FOLLOW_PITCH);
    if(this.distance>=near-.005||turn>=.5||this.aiming||this.vehicleView||
       this.firstPerson||this.cameraFocus||this.glance!=='none'){
      this.doorView=undefined;
      return;
    }
    // A script can show the room while the player stays in the doorway.
    // Keep the shoulder for the return to follow mode. Recheck clearance
    // against the current geometry before applying any offset.
    if(this.fixedCamera||this.distance<PLAYER_CAMERA_CLEARANCE)return;
    const weight=clamp((near-this.distance)/.48,0,1)*(1-2*turn);
    const side=.35*weight*Math.min(1,this.camera.aspect);
    // The floor and the smoothed follow target settle while the screen is black.
    // Once the fade is underway don't jump to the other side of the player.
    const attempts=this.lastElapsed-door.start<.35?2:1;
    for(let i=0;i<attempts;i++){
      const sign=i===0?door.side:-door.side;
      const shift=this.doorShift.set(Math.cos(this.viewYaw)*side*sign,.24*weight,-Math.sin(this.viewYaw)*side*sign);
      const ray=this.doorRay.subVectors(this.camera.position,this.target).add(shift);
      const length=ray.length();
      if(this.sim.cameraDistance(this.target,ray.normalize(),length)<length)continue;
      door.side=sign;
      this.camera.position.add(shift);
      this.shoulderVisibility=clamp(1-2*turn,0,1);
      break;
    }
  }
  private lastLook = 0;private lastElapsed = 0;
  /** Whether a look (a drag, the mouse, a glance) turned the camera a moment ago: the aim assist waits it out. */
  get lookingAround(){return this.lastElapsed-this.lastLook<=LOOK_SETTLE;}
  private wasVehicleView=false;
  private wasMounting=false;
  readonly lighting: WorldLighting;
  readonly pointLights=new NativePointLights();
  private observer: ResizeObserver;
  constructor(readonly canvas: HTMLCanvasElement, readonly sim: Simulation) {
    // Native PS2-era presentation uses blob shadows (NativeCharacterShadow), not
    // real-time shadow maps. Shadow maps over thousands of streamed placements
    // are the dominant frame cost; keep them off for both fidelity and speed.
    // Pixel ratio is capped at 1: native raster output is low-res upscaled, and
    // 1.5x on retina multiplies fragment work without matching reference detail.
    // A phone's touch settings may ask for more (setPixelRatio).
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    // three.js reads every new program's link status and info logs back when it compiles it, a synchronous wait on the
    // driver that stalls the frame each time streaming brings a new material variant (it was a sixth of the CPU in a
    // steady walk). A development build keeps the checks so a broken shader still says why.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.programWarmer = new ProgramWarmer(this.renderer, this.scene, this.camera);
    // SA's PC rasters are mostly DXT: sample them compressed, as the D3D9 device does.
    setCompressedTextureSupport(this.renderer.extensions.has('WEBGL_compressed_texture_s3tc'));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.lighting = new WorldLighting(this.scene);
    this.lighting.sunObstructed=(sun,camera)=>this.sim.sunObstructed(sun,camera);
    this.scene.add(this.nativeShadow.draw.mesh);
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas); this.resize();
  }
  get distanceMode() { return this.cameraSettings.foot; }
  get followDistance() { return this.distance; }
  cycleCameraDistance() {
    // In a vehicle the V key steps CCamera's car zoom, not the on-foot one.
    if (this.vehicleView) this.cameraSettings.vehicle = nextCameraMode(this.cameraSettings.vehicle, true, this.bumperAllowed);
    else this.cameraSettings.foot = nextCameraMode(this.cameraSettings.foot);
    const key = this.vehicleView ? 'vehicle' : 'foot';
    saveCameraSettings(this.cameraSettings);
    return this.cameraSettings[key];
  }
  /** Draws at `ratio` device pixels per CSS pixel (the touch settings' Resolution). */
  setPixelRatio(ratio: number) {
    if (this.renderer.getPixelRatio() === ratio) return;
    this.renderer.setPixelRatio(ratio); this.resize();
  }
  /** The size resize() last gave the renderer (CSS pixels), which a change of field of view projects with. */
  private readonly drawSize = new THREE.Vector2();
  resize() {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(w, h, false); applyWindowedCameraProjection(this.camera,w,h,this.sourceFov);
  }
  /** SET_CHAR_VISIBLE off on the player. */
  scriptPlayerHidden = false;
  /** Resolve the live aim view before the weapon task reads it. Scope entry still takes the ped's rendered head pose. */
  prepareAimCamera(dt: number, input: Input, elapsed: number) {
    if (!this.targetHeld || this.vehicleView || this.fixedCamera || this.cameraFocus ||
        this.firstPerson && !this.firstPersonReady) return false;
    this.updateCamera(dt, input, elapsed, false);
    return true;
  }
  private updateCamera(dt: number, input: Input, elapsed: number, paused: boolean) {
    const p = this.sim.player;this.lastElapsed=elapsed;
    this.crouchAmount = damp(this.crouchAmount, p.crouched ? 1 : 0, 14, dt);
    const fp=this.firstPerson;
    // CCamera::SetCameraDirectlyBehindForFollowPed_CamOnAString records the ped's facing and the camera takes
    // it on the next update. The camera sits along its own direction from the ped, so behind him is his facing
    // turned half round, which is the same angle the first-person and vehicle views already use.
    if(this.camDirectlyBehind!==undefined){this.yaw=this.camDirectlyBehind+Math.PI;this.camDirectlyBehind=undefined;this.lastLook=elapsed;}
    if(this.camDirectlyInFront!==undefined){this.yaw=this.camDirectlyInFront;this.camDirectlyInFront=undefined;this.lastLook=elapsed;}
    // CCamera::StartTransition into a first-person weapon mode: the ped's heading, level, and Process_Sniper's reset zoom.
    if(fp&&fp!==this.renderedFirstPerson){this.yaw=p.heading+Math.PI;this.pitch=0;this.zoom.reset();}
    else if(!fp&&this.renderedFirstPerson)this.pitch=clamp(this.pitch,this.aiming?-1.1:-.18,1.05);
    // Leaving the aimed view puts the follow camera back within its own pitch range, as leaving first person does.
    else if(!fp&&!this.aiming&&this.wasAiming)this.pitch=clamp(this.pitch,-.18,1.05);
    this.wasAiming=this.aiming;
    const previousGlance = this.glance;
    // Looking behind is a third-person control (AffectControllerStateOn_ButtonDown_ThirdPersonOnly).
    // In a road vehicle Q and E look left and right and both together look behind (m_bLookingLeft/Right).
    const carLooks=this.vehicleView&&this.vehicleLooks;
    // A held game (the pause menu, the map, the arsenal) takes no camera input: the view stays as it was left.
    if (!paused) this.glance = cameraGlance(carLooks, !fp&&input.down('KeyQ'), !fp&&input.down('KeyE'),
      !fp&&(input.down('MouseMiddle') || !this.vehicleView&&input.down('Numpad1')));
    if (this.glance !== 'none' || previousGlance !== 'none') this.lastLook = elapsed;
    if (paused) {
      input.lookX = input.lookY = 0;
    } else if (this.glance !== 'none') {
      input.lookX = input.lookY = 0;
    } else if (input.lookX || input.lookY) {
      if(fp){
        // CCam::Process_Rocket and Process_1rstPersonPedOnPC: the horizontal angle moves by -3 x dx x (FOV / 80) x
        // m_fMouseAccelHorzntl (the sensitivity slider, 0.0025 by default) and the vertical by 4 x dy x (FOV / 80) x
        // m_fMouseAccelVertical (0.0015). The browser pitch is minus the camera's vertical angle.
        const fovScale=this.zoom.fov/80,range=firstPersonAlphaRange(fp);
        this.yaw -= input.lookX * 3 * fovScale * MOUSE_ACCEL_DEFAULT * this.mouseYawScale;
        this.pitch = clamp(this.pitch + input.lookY * this.mouseYSign * 4 * fovScale * .0015, -range.max, -range.min);
      }else{
        this.yaw -= input.lookX * .003 * this.mouseYawScale;
        this.pitch = clamp(this.pitch + input.lookY * this.mouseYSign * .002, this.aiming?-1.1:-.18, 1.05);
      }
      this.lastLook = elapsed;
      input.lookX = input.lookY = 0;
    }
    // Gyro aiming (a touch setting): the phone turned is the camera turned, radian for radian, a scope's scaled by its
    // zoom as the mouse's is; past the tremor it is a look as a drag is, and the aim assist waits for it to settle.
    if (input.gyroYaw || input.gyroPitch) {
      if (!paused && this.glance === 'none') {
        if (fp) { const scale = this.zoom.fov / 80, range = firstPersonAlphaRange(fp); this.yaw += input.gyroYaw * scale; this.pitch = clamp(this.pitch - input.gyroPitch * scale, -range.max, -range.min); }
        else { this.yaw += input.gyroYaw; this.pitch = clamp(this.pitch - input.gyroPitch, this.aiming ? -1.1 : -.18, 1.05); }
        this.lastLook = elapsed;
      }
      input.gyroYaw = input.gyroPitch = 0;
    }
    // The touch aim assist turns the aimed camera toward its target (a fifth of a second to settle), but not while a
    // finger is dragging the view or for a moment after.
    if(this.aimAssist&&this.aiming&&!fp&&this.glance==='none'&&elapsed-this.lastLook>LOOK_SETTLE&&this.cameraReady){
      const ndc=this.assistPoint.set(this.aimAssist.x,this.aimAssist.y,this.aimAssist.z).project(this.camera);
      if(ndc.z<1&&Math.abs(ndc.x)<1.5&&Math.abs(ndc.y)<1.5){
        const turn=aimAssistTurn(ndc,THREE.MathUtils.degToRad(this.camera.fov),this.camera.aspect,1-Math.exp(-10*dt));
        this.yaw+=turn.yaw;this.pitch=clamp(this.pitch+turn.pitch,-1.1,1.05);
      }
    }
    // Process_FollowCar_SA is a retail stub; authored from play: the car camera swings behind the vehicle as soon as
    // the ped is in (also when it stands still), and returns there two seconds after the last look.
    const previousYaw=this.yaw;
    const enteringVehicle=this.vehicleView&&!this.wasVehicleView;
    const mountHeading=this.vehicleView?undefined:this.mountHeading;
    const mounting=mountHeading!==undefined;
    // Start the follow transition when the mount animation owns the rider.
    // Keep a deliberate look through the frame that hands control to the bike.
    if((mounting||enteringVehicle)&&!this.wasMounting&&this.lastLook!==elapsed)this.lastLook=-Infinity;
    this.wasMounting=mounting;
    this.wasVehicleView=this.vehicleView;
    if(mounting&&!paused&&!fp&&!this.fixedCamera&&!this.cameraFocus&&!this.aiming&&this.glance==='none'&&elapsed-this.lastLook>2){
      this.yaw+=angleDelta(this.yaw,mountHeading-Math.PI)*(1-Math.exp(-3*dt));
    }
    else if(this.vehicleView&&elapsed-this.lastLook>2)this.yaw+=angleDelta(this.yaw,p.heading-Math.PI)*(1-Math.exp(-2*dt));
    // A touch or controller stick lets the camera trail the player's movement. Keyboard directions use the
    // current view as a fixed reference so a held sideways key does not steer itself into a turn.
    else if(!paused&&input.activeStick&&!this.vehicleView&&!fp&&!this.aiming&&!this.targetHeld&&this.glance==='none'&&elapsed-this.lastLook>1&&p.speed>.5&&this.cameraReady){
      // The follow camera's own place, not a fixed script camera's or the first-person head that may have replaced it.
      const dx=this.followPosition.x-p.position.x,dz=this.followPosition.z-p.position.z;
      if(Math.hypot(dx,dz)>.5)this.yaw+=angleDelta(this.yaw,Math.atan2(dx,dz))*(1-Math.exp(-6*dt));
    }
    const orientation = glanceOrientation(this.glance, this.yaw, this.pitch, carLooks ? p.heading : undefined);
    this.viewYaw = orientation.yaw; this.viewPitch = orientation.pitch;
    const focus = this.cameraFocus ?? p.position;
    const desired = this.desired.set(focus.x, focus.y + (p.health <= 0 ? 0.45 : 1.3 - 0.5 * this.crouchAmount), focus.z);
    if(this.aiming){desired.x+=Math.cos(this.viewYaw)*.55;desired.z-=Math.sin(this.viewYaw)*.55;}
    if (!this.cameraReady || this.target.distanceTo(desired) > 25) { this.target.copy(desired); this.cameraReady = true; }
    this.previousTarget.copy(this.target);
    this.target.lerp(desired, 1 - Math.exp(-12 * dt));
    const nominal = this.aiming?2.4:this.vehicleView?vehicleCameraDistance(this.vehicleDistance,this.cameraSettings.vehicle,this.scriptCarZoom):cameraNominalDistance(this.distanceMode,this.scriptPedZoom);
    const followBike=this.bikeView && carLooks && !paused && !fp && !this.fixedCamera && !this.cameraFocus &&
      !this.aiming && !this.bumperView && this.glance==='none' && elapsed-this.lastLook>2;
    // The walking camera starts too close to see the rear wheel on wide screens.
    // Start both dampers at riding range, still subject to this frame's wall check.
    if(enteringVehicle&&followBike){
      const start=Math.min(nominal,bikeFramingDistance(this.camera.fov));
      this.boomLength=Math.max(this.boomLength,start);
      this.distance=Math.max(this.distance,start);
    }
    this.boomLength = damp(this.boomLength, nominal, 5, dt);
    const direction = this.camDir, horizontal = Math.cos(this.viewPitch);
    const orient = (yaw:number) => direction.set(Math.sin(yaw)*horizontal, Math.sin(this.viewPitch), Math.cos(yaw)*horizontal);
    // All candidate angles in one camera update share the same actors and speeds.
    const filter = this.sim.cameraCollisionFilter?.();
    let allowed:number;
    const clearance = (yaw:number) => this.sim.cameraDistance(this.target, orient(yaw), this.boomLength, filter);
    if (followBike) {
      const follow = bikeFollowAngle(this.viewYaw, previousYaw, p.heading-Math.PI, this.boomLength, this.camera.fov, clearance);
      this.viewYaw = this.yaw = follow.yaw;
      orient(this.viewYaw);
      allowed = follow.distance;
    } else {
      allowed = clearance(this.viewYaw);
      // During a fall the smoothed target can cross a pole a frame before
      // the rider clears it. Prefer the rider, then the last nearby target.
      // Recheck both against the current scene, including the fallen bike.
      if (allowed < 1.8 && this.sim.knockdown > 0 && !paused && !this.vehicleView && !fp && !this.fixedCamera &&
          !this.cameraFocus && !this.aiming && !this.targetHeld && this.glance === 'none') {
        const minimum = Math.min(2.4, this.boomLength * .95);
        for (const target of [desired, this.previousTarget]) {
          if (target.distanceToSquared(desired) > 1.5 ** 2) continue;
          const room = this.sim.cameraDistance(target, direction, this.boomLength, filter);
          if (room >= minimum && room > allowed) {
            this.target.copy(target);
            allowed = room;
            break;
          }
        }
      }
    }
    this.distance = allowed < this.distance ? allowed : damp(this.distance, allowed, 5, dt);
    this.camera.position.copy(this.target).addScaledVector(direction, this.distance);this.followPosition.copy(this.camera.position);
    this.camera.lookAt(this.target);
    this.frameDoor();
    let bumperNear:number|undefined;
    const activeBumper=!this.fixedCamera&&this.bumperView;
    // Host mode-entry adapter for m_bResetStatics. Held redraws retain the state.
    if(!activeBumper||!this.wasBumper)this.bumperGroundLift=0;
    this.wasBumper=activeBumper;
    // CCam::Process_Fixed keeps the camera at m_vecCamFixedModeSource and faces the entity it took control of.
    if(this.fixedCamera){const up=this.fixedCamera.up;this.camera.position.copy(this.fixedCamera.position);if(up)this.camera.up.copy(up);this.camera.lookAt(this.fixedCamera.target());if(up)this.camera.up.set(0,1,0);if(this.fixedCamera.roll)this.camera.rotateZ(-this.fixedCamera.roll);}
    // CCam::Process_1stPerson: the source the host worked out, looking along the vehicle's own forward and up.
    else if(this.bumperView){
      const b=this.bumper!;b.source=b.sourceForCamera?.()??b.source;
      if(b.upZ!==undefined){
        if(!paused)this.bumperGroundLift=nativeBumperGround({previous:this.bumperGroundLift,upZ:b.upZ,sourceZ:b.source.y}).state;
        b.source={...b.source,y:Math.fround(Math.fround(b.source.y)+this.bumperGroundLift)};
      }
      const view=this.glance==='none'?undefined:b.viewForCamera?.(this.glance,b.source);
      if(view){b.source=view.source;bumperNear=view.near;this.camera.position.set(b.source.x,b.source.y,b.source.z);this.camera.up.copy(view.up);this.camera.lookAt(b.source.x+view.front.x,b.source.y+view.front.y,b.source.z+view.front.z);this.camera.up.set(0,1,0);}
      else{this.camera.position.set(b.source.x,b.source.y,b.source.z);this.camera.quaternion.set(b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w);}
    }
    else if(fp){
      // Process_Rocket and the Vice City Process_Sniper: the head bone plus the mode's offset, looking along the angles.
      const head=this.nativeCharacter?.headPosition(this.head)??this.head.set(p.position.x,p.position.y+1.6-.5*this.crouchAmount,p.position.z);
      const o=firstPersonSourceOffset(fp,p.crouched),sin=Math.sin(p.heading),cos=Math.cos(p.heading);
      this.camera.position.set(head.x+sin*o.forward-cos*o.right,head.y+o.up,head.z+cos*o.forward+sin*o.right);
      this.camera.lookAt(this.camera.position.x-direction.x,this.camera.position.y-direction.y,this.camera.position.z-direction.z);
    }
    // Apply the scripted rotation once on top of this frame's authored view,
    // preserving fly-by roll and leaving the player's control angles alone.
    const rotation=this.scriptShake?.();
    if(rotation){
      this.camera.rotateX(rotation.pitch);
      this.camera.rotateY(rotation.yaw);
      this.camera.rotateZ(rotation.roll);
    }
    // CCamera::Process's positional shake. The force left moves the source by
    // force x 0.1 x (a random 0..15 less 7) on each axis.
    const shake=Math.min(2,Math.max(0,this.shake?.()??0));
    if(shake>0){const r=Math.floor(Math.random()*4096),o=shake*.1;this.camera.position.x+=o*((r&15)-7);this.camera.position.y+=o*(((r>>4)&15)-7);this.camera.position.z+=o*(((r>>8)&15)-7);}
    // The aimed third-person camera's 52 is authored (Process_AimWeapon and Process_FollowPedWithMouse are stubs).
    // CCam::Process_Fixed sets FOV 70 whatever mode the player was in.
    // Process_1stPerson in a vehicle sets FOV 60.
    const requested=this.fixedCamera?this.fixedCamera.fov??70:this.bumperView?60:fp?this.zoom.update(fp,dt*50,this.zoomInput.notch,this.zoomInput.held,input.pinch):this.aiming?52:GAME_CAMERA_FOV;
    const fov=this.fixedCamera?.letterboxed?letterboxedCameraFov(requested,this.camera.aspect):requested;
    this.zoomInput.notch=0;input.pinch=1;
    // Process_Rocket's near clip plane is 0.15.
    const near=this.scriptNearClip??bumperNear??(fp&&isRocketMode(fp)?.15:.08);
    if(fov!==this.sourceFov||near!==this.camera.near){this.sourceFov=fov;this.camera.near=near;applyWindowedCameraProjection(this.camera,Math.max(1,this.renderer.getSize(this.drawSize).x),Math.max(1,this.drawSize.y),fov);}
    // Aim unprojects the crosshair before WebGLRenderer can update the camera's world matrix.
    this.camera.updateMatrixWorld();
    this.renderedFirstPerson=this.fixedCamera||this.bumperView?undefined:fp;
  }
  update(dt: number, alpha: number, input: Input, elapsed: number, paused=false, aimCameraPrepared=false) {
    const p=this.sim.player,fp=this.firstPerson;
    const clock=()=>performance.now();let mark=clock();const lap=(key:keyof typeof this.profile)=>{const now=clock();this.profile[key]+=now-mark;mark=now;};
    if(this.vehiclePose&&this.nativeCharacter){if(!this.nativeCharacter.updateVehicle(this.vehiclePose.frame,this.vehiclePose.pose))this.nativeCharacter.root.visible=false;}
    else{this.nativeCharacter?.update(this.sim, alpha);if((this.vehicleView||fp)&&this.nativeCharacter)this.nativeCharacter.root.visible=false;}
    // SET_CHAR_VISIBLE on the player (CEntity::m_bIsVisible): nothing of him is drawn, in a vehicle or out.
    if(this.scriptPlayerHidden&&this.nativeCharacter)this.nativeCharacter.root.visible=false;
    // The prelight night blend on the schedule every other entity uses (CustomBuildingRenderer's DN balance).
    this.nativeCharacter?.setNight(nativeDayNightBalance(this.sim.timeMinutes));lap('character');
    // Reuse the weapon view for this draw. A vehicle or script can take ownership during the simulation step.
    if(!aimCameraPrepared||this.fixedCamera||this.vehicleView||this.cameraFocus)this.updateCamera(dt,input,elapsed,paused);
    mark=clock();this.lighting.update(this.sim.timeMinutes, p.position, this.camera,dt,coronaLookMask(this.glance),this.sourceFov,!paused);lap('lighting');
    if(this.contactVehicle)this.recordVehicleContact(this.contactVehicle);
    const contact=this.lighting.nativeWorldAmbient?nativeContactLightMultiplier(this.lighting.nativeWorldAmbient,this.contactSurfaceBrightness):1;
    this.nativeCharacter?.setAmbient(this.lighting.nativeObjectAmbient,this.lighting.sunLightMultiplier*contact,contact,this.lighting.area);
    this.nativeCharacter?.setScorched(this.sim.playerRenderScorched);
    this.pointLights.reset(this.lighting.area);
    this.beforeRender?.(this.camera);
    this.nativeCharacter?.setLocalLights(this.pointLights);lap('beforeRender');
    this.nativeShadow.update(this.renderer,this.nativeCharacter,this.shadowReceivers,this.camera.position,this.sim.timeMinutes,this.lighting.nativeShadowStrength,paused,this.playerShadowAllowed);lap('shadow');
    this.programWarmer.beforeRender(performance.now());
    // Forward MODE_1STPERSON culls the player's vehicle in SetupEntityVisibility.
    // Seated bodies belong to that vehicle draw; keep their pose updates above.
    const hiddenVehicle=!this.fixedCamera&&this.bumperView&&this.glance==='none'?this.bumper?.vehicle:undefined;
    const renderScene=()=>this.renderer.render(this.scene,this.camera);
    const draw=()=>this.terrainRoot?this.terrainGroups.draw(this.terrainRoot,this.camera,renderScene):renderScene();
    const player=this.nativeCharacter?.root;
    // The player can cross the camera while its smoothed target lags behind. Test against the drawn body.
    const close=player?.visible&&!this.fixedCamera&&!this.vehicleView&&!fp&&
      Math.abs(this.camera.position.y-player.position.y)<PLAYER_CAMERA_HEIGHT_CLEARANCE;
    const separation=close?Math.hypot(this.camera.position.x-player.position.x,this.camera.position.z-player.position.z):Infinity;
    // A wall can hold the camera just outside the body while the torso still
    // covers the road. Fade back in up to the closest normal walking zoom.
    const near=cameraNominalDistance('near');
    const fade=separation<near&&this.distance<near&&!this.aiming&&!this.cameraFocus;
    const opacity=fade?(separation-PLAYER_CAMERA_CLEARANCE)/(near-PLAYER_CAMERA_CLEARANCE):1;
    this.nativeCharacter?.setAlpha(Math.max(this.shoulderVisibility,opacity));
    if(player&&separation<PLAYER_CAMERA_CLEARANCE){
      player.visible=false;
      try{draw();}finally{player.visible=true;}
    }else if(hiddenVehicle)withHiddenVehicle(hiddenVehicle,draw);
    else draw();
    this.afterRender?.();retainPrograms(this.renderer);lap('render');this.profile.frames++;
  }
  dispose() {
    this.nativeCharacter?.dispose();
    this.nativeShadow.dispose();
    this.observer.disconnect(); this.lighting.dispose();
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
    this.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      if (object instanceof THREE.InstancedMesh) object.dispose();
      for (const m of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(m);
        for (const value of Object.values(m)) if (value instanceof THREE.Texture) textures.add(value);
      }
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
    this.renderer.dispose();
  }
}
