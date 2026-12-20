import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {openStaticWorld} from '../../assets/staticWorldArchive';
import {readFxProject} from '../../assets/fxProject';
import {decodeNamedTextures} from '../../assets/modelTextures';
import {nativeTexture} from '../../assets/nativeTexture';
import type {SurfaceInfoRecord} from '../../assets/surfaceInfo';
import type {Vec3} from '../../core/math';
import type {NativeWeather} from '../../world/nativeWeather';
import {NativeFxRenderer} from '../../render/NativeFxRenderer';
import type {Simulation} from '../Simulation';
import type {WorldCar} from '../WorldCar';
import type {WorldPlane} from '../WorldPlane';
import type {WorldBoat} from '../WorldBoat';
import type {InstalledCollisionSource} from '../nativeScene';
import {nativeCollisionSurface} from '../nativeWheelSurface';
import {nativeContactBrightness} from '../../assets/collisionLighting';
import {NativeFxManager,fxPrtMult,type FxMatrix,type FxVec,type NativeFxSystem} from './NativeFx';
import {EXPLOSION,NativeFxEffects,SPARK,fxMatFromVec,type BulletFx} from './nativeFxEffects';
/** Browser (x, y up, z) to native (x, y north, z up). */
export const toNative=(v:Vec3):FxVec=>[v.x,-v.z,v.y];
/** Wading-foot splashes (Fx_c::TriggerFootSplash port): one water_splsh_sml
 * per stride travelled in 2–60 cm of water, with native gait-scaled stride
 * length (0.34 + 0.12 × speed: 0.7 m at 3 m/s). */
export interface WadeWalker {key?:object;position:Vec3;speed:number;grounded:boolean}
export const WADE={minDepth:.02,maxDepth:.6,stride:.7,minSpeed:.5} as const;
export function wadeStride(speed:number){return 0.34+Math.max(0,speed)*0.12;}
export function wadeStep(state:{distance:number},dt:number,speed:number,grounded:boolean,depth:number|undefined){
 if(!grounded||speed<WADE.minSpeed||depth===undefined||depth<WADE.minDepth||depth>WADE.maxDepth){state.distance=0;return false;}
 state.distance+=speed*dt;
 if(state.distance>=wadeStride(speed)){state.distance=0;return true;}
 return false;
}
/** Airborne feet crossing into open water throw one big splash (authored trigger). */
export function waterEntrySplash(wasWet:boolean,grounded:boolean,depth:number|undefined){
 return !grounded&&!wasWet&&depth!==undefined&&depth>.1;
}
/** A weapon/world hit the FX layer turns into CWeapon::DoBulletImpact particles. */
export interface FxHit {point:Vec3;normal:Vec3;collider:number;featureType?:number;featureId?:number;ped?:{head:boolean;dead:boolean;light?:number};vehicle?:boolean}
/** The WeaponSystem's view of the native FX layer (browser coordinates). */
export interface WeaponFxHost {
 readonly ready:boolean;
 isShootThrough?(hit:Pick<RAPIER.RayColliderIntersection,'collider'|'featureType'|'featureId'>):boolean;
 explosion(type:number,position:Vec3):void;
 gunshot(origin:Vec3,direction:Vec3,weapon:number,flash:boolean,options?:{shell:{direction:[number,number];size:number;creator:{position:Vec3;center:Vec3;radius:number}}}):void;
 bulletHit(hit:FxHit,amount:number):void;
 areaEffect(weapon:number,origin:Vec3,direction:Vec3):void;
}
/** CVehicleModelInfo model flags NO_EXHAUST and DOUBLE_EXHAUST. */
const MODEL_FLAG_NO_EXHAUST=0x1000,MODEL_FLAG_DOUBLE_EXHAUST=0x2000;
interface CarFx {overheat?:NativeFxSystem;fire?:NativeFxSystem;matrix:FxMatrix}
interface BoatFx {fire?:NativeFxSystem;matrix:Float64Array;propellers:{system?:NativeFxSystem;matrix:Float64Array}[]}
/** Per-ejector damage systems for one airframe. */
interface PlaneDamage {matrix:Float64Array;systems:{overheat?:NativeFxSystem;fire?:NativeFxSystem}[]}
interface FuelBurst {bursts:ReturnType<NativeFxEffects['fuelBursts']>;timer:number}
/** Damaged-aircraft smoke bands (per-engine ejectors): smoke below 65% health,
 * fire at or below 25%, in the car's 250–650 overheat window. */
export function planeDamageBand(health:number){return health<=0||health>=520?'none':health<=200?'fire':'smoke';}
/** Loads models/effects.fxp with effectsPC.txd and binds native FX systems to the playable world. */
export class WorldFx implements WeaponFxHost {
 manager?:NativeFxManager;effects?:NativeFxEffects;renderer?:NativeFxRenderer;error?:string;
 private textures?:Map<string,THREE.Texture>;
 /** A decoded effectsPC.txd texture by name (wincrack_32 for CGlass's shatter polys). */
 texture(name:string){return this.textures?.get(name.toLowerCase());}
 /** A glass pane landing: Fx_c::AddGlass shards at the native point. */
 glassLanding(position:FxVec,lightMult=1){this.effects?.glassLanding(position,lightMult);}
 surfaces?:ReadonlyMap<number,SurfaceInfoRecord>;
 collisionSources:()=>ReadonlyMap<number,InstalledCollisionSource>|undefined=()=>undefined;
 waterLevel:(x:number,y:number)=>number|undefined=()=>undefined;
 private cars=new Map<WorldCar,CarFx>();
 private hazards=new Map<object,NativeFxSystem>();
 private area?:{system:NativeFxSystem;weapon:number;seconds:number};
 private fuel:FuelBurst[]=[];
 private frustum=new THREE.Frustum();private projection=new THREE.Matrix4();private sphere=new THREE.Sphere();
 private weatherForward=new THREE.Vector3();
 private disposed=false;
 /** CCustomBuildingDNPipeline::m_fDNBalanceParam for CColLighting::GetCurrentLighting. */
 private dayNight=0;
 private frame=0;
 /** CEventDanger from a low aircraft (DoHeliDustEffect). */
 onDanger?:(plane:WorldPlane,radius:number)=>void;
 private visible(x:number,y:number,z:number,radius:number){this.projection.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.projection);this.sphere.set(new THREE.Vector3(x,y,z),radius);return this.frustum.intersectsSphere(this.sphere);}
 constructor(private scene:THREE.Scene,private sim:Simulation,private camera:THREE.PerspectiveCamera){}
 get ready(){return !!this.effects;}
 /** Fx_c::CreateEntityFx: a 2d effect particle's FX system at `position` under the entity's modelling matrix,
  * created regardless of its bounds and played until the entity goes (DestroyEntityFx kills it). */
 entityFx(name:string,position:FxVec,matrix:FxMatrix){return this.manager?.create(name,position,matrix,true)?.play();}
 async load(base:string){
  const source=await openStaticWorld(base),find=(path:string)=>{const r=source.manifest.resources.find(r=>r.path===path);if(!r)throw new Error(`Missing ${path}.`);return r;};
  const [text,txd]=await Promise.all([(await source.resource(find('models/effects.fxp'))).text(),(async()=>new Uint8Array(await (await source.resource(find('models/effectsPC.txd'))).arrayBuffer()))()]);
  if(this.disposed)return;
  const blueprints=readFxProject(text),names=new Set(blueprints.flatMap(s=>s.prims.flatMap(p=>p.textures.filter((t):t is string=>!!t))));
  names.add('wincrack_32');
  const textures=new Map(decodeNamedTextures(names,txd).map(t=>[t.name.toLowerCase(),nativeTexture(t)]));this.textures=textures;
  const manager=new NativeFxManager(blueprints,{
   random:Math.random,
   ground:(x,y,top,bottom)=>{const hit=this.sim.world.castRayAndGetNormal(new RAPIER.Ray({x,y:top,z:-y},{x:0,y:-1,z:0}),Math.max(0,top-bottom),true,RAPIER.QueryFilterFlags.ONLY_FIXED);return hit?{z:top-hit.timeOfImpact,normal:[hit.normal.x,-hit.normal.z,hit.normal.y]}:undefined;},
   rainGround:(x,y)=>{
    const sources=this.collisionSources();
    const hit=this.sim.world.castRay(new RAPIER.Ray({x,y:40,z:-y},{x:0,y:-1,z:0}),80,true,
     RAPIER.QueryFilterFlags.ONLY_FIXED|RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,
     collider=>sources?.get(collider.handle)?.entityKind!=='object');
    return hit?40-hit.timeOfImpact:undefined;
   },
   waterLevel:(x,y)=>this.waterLevel(x,y),
   sphereVisible:(x,y,z,radius)=>{this.camera.updateMatrixWorld();this.projection.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.projection);this.sphere.set(new THREE.Vector3(x,z,-y),radius);return this.frustum.intersectsSphere(this.sphere);},
  });
  this.manager=manager;this.effects=new NativeFxEffects(manager,()=>toNative(this.camera.position));
  this.renderer=new NativeFxRenderer(this.scene,manager,textures);
 }
 /** CExplosion::AddExplosion's FX, and the fuel bursts CExplosion::Update adds for vehicle blasts. */
 explosion(type:number,position:Vec3){
  const effects=this.effects;if(!effects)return;const at=toNative(position);
  effects.explosion(type,at);
  if(type===EXPLOSION.car||type===EXPLOSION.quickCar||type===EXPLOSION.boat||type===EXPLOSION.aircraft)this.fuel.push({bursts:effects.fuelBursts(at),timer:0});
 }
 /** CObject::ObjectDamage's FX: the OBJECT.DAT system along the hit normal at the
  * hit point, or at a fixed native point when no direction is given. */
 objectFx(name:string,at:FxVec,direction?:FxVec){
  const fx=this.effects?.fx;if(!fx)return false;
  return !!fx.create(name,direction?fxMatFromVec(at,direction):at)?.playAndKill();
 }
 /** CWaterCannon: the splash where a section's line of sight is blocked and the smoke around a pushed ped. */
 readonly waterCannon={
  splash:(position:FxVec,normal:FxVec,timeStepMs:number,random:()=>number)=>{const s=this.effects?.statics.prt_watersplash;if(!s)return;const k=3*(.2+random()*1.6),v:FxVec=[normal[0]*k,normal[1]*k,normal[2]*k];
   for(let n=0;n<2;n++){const t=n/timeStepMs;s.addParticle(position,v,t,fxPrtMult(1,1,1,.15,.75,1,.2));s.addParticle(position,[v[0]*.6,v[1]*.6,v[2]*.6],t,fxPrtMult(1,1,1,.15,.75,1,.2));}},
  pedSmoke:(position:FxVec,velocity:FxVec)=>{this.effects?.statics.prt_smokeII_3_expand?.addParticle(position,velocity,0,fxPrtMult(1,1,1,.6,.75,0,.2));},
 };
 /** CFire::ExtinguishWithWater's steam over a fire being hosed. */
 fireSteam(position:FxVec,rise:number){this.effects?.statics.prt_smokeII_3_expand?.addParticle(position,[0,0,rise],0,fxPrtMult(1,1,1,.6,.75,0,.4));}
 /** Script coordinates and velocity already use the native axes. */
 scriptSmoke(position:FxVec,velocity:FxVec,r:number,g:number,b:number,a:number,size:number,life:number){this.effects?.scriptSmoke(position,velocity,r,g,b,a,size,life);}
 /** The particles BreakObject_c::DoCollisionResponse adds when a piece lands. */
 readonly breakFx={
  smoke:(position:FxVec,velocity:FxVec)=>{this.effects?.statics.prt_smokeII_3_expand?.addParticle(position,velocity,0,fxPrtMult(1,1,1,.1,.3,0,.15));},
  sparks:(position:FxVec,amount:number)=>{this.effects?.sparks(position,[0,0,1],2,amount,[0,0,0],SPARK.spark,.4,1);},
 };
 gunshot(origin:Vec3,direction:Vec3,weapon:number,flash:boolean,options?:Parameters<WeaponFxHost['gunshot']>[4]){
  const effects=this.effects;if(!effects)return;const d=toNative(direction);
  effects.gunshot(toNative(origin),d,flash);
  // CWeapon::AddGunshell: the casing leaves to the right of the shot.
  if(options?.shell){
   const shell=options.shell,c=shell.creator;this.camera.updateMatrixWorld();this.projection.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.projection);this.sphere.center.set(c.center.x,c.center.y,c.center.z);this.sphere.radius=c.radius;
   if(this.frustum.intersectsSphere(this.sphere))effects.gunshell(toNative(origin),shell.direction,shell.size,false,toNative(c.position));return;
  }
  const side=Math.hypot(d[0],d[1])>1e-4?[d[1]/Math.hypot(d[0],d[1]),-d[0]/Math.hypot(d[0],d[1])]:[1,0];
  if(weapon>=22&&weapon<=34||weapon===38)effects.gunshell(toNative(origin),[side[0]*.6,side[1]*.6],weapon===38?.5:.1,weapon>=25&&weapon<=27);
 }
 /** SurfaceInfos_c::IsShootThrough for a ray hit's collision face: CWorld::ProcessLineOfSight with doShootThroughCheck,
  * as every bullet line test passes it, skips such faces (chain-link fences, scaffold poles, see-through cloth). */
 isShootThrough(hit:Pick<RAPIER.RayColliderIntersection,'collider'|'featureType'|'featureId'>){
  return !!this.raySurfaceValues(hit)?.shootThrough;
 }
 isSeeThrough(hit:Pick<RAPIER.RayColliderIntersection,'collider'|'featureType'|'featureId'>){
  return !!this.raySurfaceValues(hit)?.seeThrough;
 }
 private raySurfaceValues(hit:Pick<RAPIER.RayColliderIntersection,'collider'|'featureType'|'featureId'>){
  const source=this.collisionSources()?.get(hit.collider.handle)?.source;
  const surface=source&&nativeCollisionSurface(source,hit);
  return surface&&this.surfaces?.get(surface.material)?.values;
 }
 /** CWeapon::DoBulletImpact: blood on peds, sparks on vehicles, the surface BULLET_FX elsewhere. */
 bulletHit(hit:FxHit,amount:number){
  const effects=this.effects;if(!effects)return;
  const point=toNative(hit.point),normal=toNative(hit.normal);
  if(hit.ped){effects.blood(point,normal,hit.ped.head?hit.ped.dead?32:16:amount,hit.ped.light??1);return;}
  let bulletFx:BulletFx='SPARKS',light=1,glass=false;
  const source=hit.vehicle?undefined:this.collisionSources()?.get(hit.collider)?.source;
  if(source){const surface=nativeCollisionSurface(source,{featureType:hit.featureType as RAPIER.FeatureType,featureId:hit.featureId});if(surface){bulletFx=(this.surfaces?.get(surface.material)?.bulletFx as BulletFx|undefined)??'SPARKS';light=nativeContactBrightness(surface.light,this.dayNight);glass=this.surfaces?.get(surface.material)?.values.glass===1;}}
  effects.bulletImpact(point,normal,bulletFx,amount,light,glass);
 }
 /** CWeapon::DoWeaponEffect while an area weapon fires; StopWeaponEffect once it has not fired for a moment. */
 areaEffect(weapon:number,origin:Vec3,direction:Vec3){
  const effects=this.effects;if(!effects)return;
  if(this.area&&this.area.weapon!==weapon){this.area.system.kill();this.area=undefined;}
  const system=effects.weaponEffect(this.area?.system,weapon,toNative(origin),toNative(direction));
  this.area=system?{system,weapon,seconds:0}:undefined;
 }
 /** CFire::CreateFxSysForStrength per active fire: fire, fire_med or fire_large by strength,
  * recreated when the strength's integer part changes, and moved along with a burning target. */
 private fireSystems=new Map<object,{serial:number;system:NativeFxSystem}>();
 syncFires(fires:readonly {fxSerial:number;fxName:string;position:{x:number;y:number;z:number};fxPosition?:{x:number;y:number;z:number}}[]){
  const effects=this.effects;if(!effects)return;
  const live=new Set<object>(fires);
  for(const [fire,entry] of this.fireSystems)if(!live.has(fire)){entry.system.kill();this.fireSystems.delete(fire);}
  for(const fire of fires){
   const p=fire.fxPosition??fire.position,at:FxVec=[p.x,p.y,p.z];
   let entry=this.fireSystems.get(fire);
   if(entry&&entry.serial!==fire.fxSerial){entry.system.kill();this.fireSystems.delete(fire);entry=undefined;}
   if(!entry){const system=effects.fx.create(fire.fxName,at,undefined,true)?.play();if(system){entry={serial:fire.fxSerial,system};this.fireSystems.set(fire,entry);}continue;}
   entry.system.setOffsetPos(at[0],at[1],at[2]);
  }
 }
 /** CFire FX for burning hazards and the tear gas cloud for gas grenades. */
 syncHazards(hazards:readonly {kind:'flame'|'gas';position:Vec3}[]){
  const effects=this.effects;if(!effects)return;
  const live=new Set<object>(hazards);
  for(const [hazard,system] of this.hazards)if(!live.has(hazard)){system.kill();this.hazards.delete(hazard);}
  for(const hazard of hazards)if(!this.hazards.has(hazard)){const system=hazard.kind==='flame'?effects.fire(toNative(hazard.position)):effects.fx.create('teargas',toNative(hazard.position),undefined,true)?.play();if(system)this.hazards.set(hazard,system);}
 }
 /** CVehicle::AddDamagedVehicleParticles and CAutomobile::ProcessCarOnFireAndExplode for every car. */
 private updateCars(cars:Iterable<WorldCar>,dt:number){
  const effects=this.effects!,live=new Set<WorldCar>();
  for(const car of cars){
   live.add(car);let state=this.cars.get(car);if(!state){state={matrix:new Float64Array(12)};this.cars.set(car,state);}
   const body=car.car.body,p=body.translation(),q=new THREE.Quaternion(body.rotation().x,body.rotation().y,body.rotation().z,body.rotation().w);
   const axis=(x:number,y:number,z:number)=>new THREE.Vector3(x,z,-y).applyQuaternion(q);
   const r=axis(1,0,0),f=axis(0,1,0),u=axis(0,0,1);
   state.matrix.set([r.x,-r.z,r.y,f.x,-f.z,f.y,u.x,-u.z,u.y,p.x,-p.z,p.y]);
   const v=body.linvel(),velocity:FxVec=[v.x,-v.z,v.y],engine=car.car.nativeFramePosition('engine'),dummy:FxVec=engine?[engine.x,engine.y,engine.z]:[0,1.5,.3];
   // CAutomobile::dmgDrawCarCollidingParticles at the last crash, for a car on screen (GetIsOnScreen).
   const crash=car.collisionFx;car.collisionFx=undefined;
   if(crash&&this.visible(p.x,p.y,p.z,3)){const paint=car.assets.colors?.[0];effects.carCollision([crash.position.x,-crash.position.z,crash.position.y],[p.x,-p.z,p.y],[velocity[0]/50,velocity[1]/50,velocity[2]/50],crash.force,paint?[paint[0],paint[1],paint[2]]:[128,128,128],car.contactBrightness(this.dayNight),dt*50);}
    state.overheat=effects.overheat(state.overheat,car.wrecked?0:car.health,car.assets.handling.values.engineType==='E',dummy,state.matrix,velocity,false);
    state.fire=effects.carFire(state.fire,car.onFire,dummy,state.matrix,velocity);
    // cBuoyancy::AddSplashParticles for cars in water (same prt_watersplash path as aircraft).
    for(const splash of car.splashes)effects.statics.prt_watersplash?.addParticle(splash.position,splash.velocity,0,fxPrtMult(1,1,1,.1,.5,1,.2));
    car.splashes.length=0;
   // CAutomobile::PreRender runs AddExhaustParticles for running engines.
   if(!car.wrecked&&(car.occupied||car.autopilot)&&!(car.modelFlags&MODEL_FLAG_NO_EXHAUST)&&this.visible(p.x,p.y,p.z,3)){
    const exhaust=car.car.nativeFramePosition('exhaust');
    if(exhaust)effects.exhaust({camera:toNative(this.camera.position),position:[p.x,-p.z,p.y],matrix:state.matrix,exhaust:[exhaust.x,exhaust.y,exhaust.z],doubleExhaust:(car.modelFlags&MODEL_FLAG_DOUBLE_EXHAUST)!==0,
     moveSpeed:[velocity[0]/50,velocity[1]/50,velocity[2]/50],gasPedal:car.gasPedal,gear:car.gear,frame:this.frame,modelId:car.modelId,brightness:car.contactBrightness(this.dayNight),waterLevel:(x,y)=>this.waterLevel(x,y)});
   }
  }
  for(const [car,state] of this.cars)if(!live.has(car)){state.overheat?.kill();state.fire?.kill();this.cars.delete(car);}
 }
  private dust=new Map<WorldPlane,{system?:NativeFxSystem;timeConst:number}>();
  private planeDamage=new Map<WorldPlane,PlaneDamage>();
 /** Helicopters (and the Hydra hovering) run DoHeliDustEffect; rotor speed follows the browser throttle. */
 private updateAircraft(planes:Iterable<WorldPlane>){
  const effects=this.effects!,live=new Set<WorldPlane>();
  for(const plane of planes){
   live.add(plane);let state=this.dust.get(plane);if(!state){state={timeConst:0};this.dust.set(plane,state);}
   const p=plane.body.translation(),hover=plane.helicopter||plane.modelId===520&&plane.vtol;
   let groundZ:number|undefined,sand=false;
   if(hover){const hit=this.sim.world.castRayAndGetNormal(new RAPIER.Ray({x:p.x,y:p.y,z:p.z},{x:0,y:-1,z:0}),1000,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
    if(hit){groundZ=p.y-hit.timeOfImpact;const source=this.collisionSources()?.get(hit.collider.handle)?.source,surface=source&&nativeCollisionSurface(source,hit);sand=!!surface&&(this.surfaces?.get(surface.material)?.values.sand??0)!==0;}}
   // CHeli rotor speed 0.1125 of a 0.22 maximum (the Hydra's hover stands in with its throttle).
   const height=effects.heliDust(state,{camera:toNative(this.camera.position),position:[p.x,-p.z,p.y],rotorOn:hover&&plane.health>0&&(plane.helicopter?plane.rotorSpeed:plane.throttle*.22)>=.1125,groundZ,sand,waterLevel:this.waterLevel(p.x,-p.z)});
   // Every 20th frame an aircraft this low raises CEventDanger for the peds within 20 units (30 for the Hydra).
   if(height!==undefined&&this.frame%20===0){const radius=plane.modelId===520?30:20;if(height<radius)this.onDanger?.(plane,radius);}
    // cBuoyancy::AddSplashParticles: FxPrtMult_c(1, 1, 1, 0.1, 0.5, 1, 0.2) on prt_watersplash.
    for(const splash of plane.splashes)effects.statics.prt_watersplash?.addParticle(splash.position,splash.velocity,0,fxPrtMult(1,1,1,.1,.5,1,.2));
    plane.splashes.length=0;
    // ProcessCarOnFireAndExplode: a burning aircraft puts out prt_smoke_huge every other frame, within 2 across (0.7
    // for the RC toys) and drifting up to 1.5 across and 1 up (0.5 and 0.4).
    if(plane.burning&&this.frame%2===0){
     const rc=plane.modelId===464||plane.modelId===465||plane.modelId===501,r=(a:number,b:number)=>a+Math.random()*(b-a),w=rc?.7:2,s=rc?.5:1.5;
     effects.statics.prt_smoke_huge?.addParticle([p.x+r(-w,w),-p.z+r(-w,w),p.y],[r(-s,s),r(-s,s),r(0,rc?.4:1)],0,rc?fxPrtMult(0,0,.15,.4,.3,1,.3):fxPrtMult(0,0,0,.4,1,1,.3));
    }
    // Damaged-aircraft smoke from the engine ejectors (one system per ejector).
    let damage=this.planeDamage.get(plane);if(!damage){damage={matrix:new Float64Array(12),systems:[]};this.planeDamage.set(plane,damage);}
    const body=plane.body,bp=body.translation(),bq=new THREE.Quaternion(body.rotation().x,body.rotation().y,body.rotation().z,body.rotation().w);
    const baxis=(x:number,y:number,z:number)=>new THREE.Vector3(x,z,-y).applyQuaternion(bq);
    const br=baxis(1,0,0),bf=baxis(0,1,0),bu=baxis(0,0,1);
    damage.matrix.set([br.x,-br.z,br.y,bf.x,-bf.z,bf.y,bu.x,-bu.z,bu.y,bp.x,-bp.z,bp.y]);
    const bv=body.linvel(),bvel:FxVec=[bv.x,-bv.z,bv.y],ejectors=plane.engineEjectors?.()??[{x:0,y:0,z:0}];
    while(damage.systems.length<ejectors.length)damage.systems.push({});
    damage.systems.length=ejectors.length;
    const dmatrix=damage.matrix,slots=damage.systems;
    ejectors.forEach((ejector,i)=>{
     const dummy:FxVec=[ejector.x,ejector.y,ejector.z],slot=slots[i];
     slot.overheat=effects.overheat(slot.overheat,plane.health*1.25,false,dummy,dmatrix,bvel,plane.inWater);
     slot.fire=effects.carFire(slot.fire,planeDamageBand(plane.health)==='fire',dummy,dmatrix,bvel);
    });
   }
   for(const [plane,state] of this.dust)if(!live.has(plane)){state.system?.kill();this.dust.delete(plane);}
   for(const [plane,state] of this.planeDamage)if(!live.has(plane)){for(const s of state.systems){s.overheat?.kill();s.fire?.kill();}this.planeDamage.delete(plane);}
  }
  /** Boat spray, stern spray, wake ribbon support and CBoat's owned fire system. */
  private boatDamage=new Map<WorldBoat,BoatFx>();
  onBoatIgnition?:(boat:WorldBoat)=>void;
  private updateBoats(boats:Iterable<WorldBoat>){
   const effects=this.effects!;if(!effects)return;
   const camera=toNative(this.camera.position),live=new Set<WorldBoat>();
   for(const boat of boats){
    live.add(boat);
    for(const splash of boat.splashes)effects.statics.prt_watersplash?.addParticle(splash.position,splash.velocity,0,fxPrtMult(1,1,1,.1,.5,1,.2));
    boat.splashes.length=0;
    const body=boat.body,p=body.translation(),q=new THREE.Quaternion(body.rotation().x,body.rotation().y,body.rotation().z,body.rotation().w);
    const axis=(x:number,y:number,z:number)=>new THREE.Vector3(x,z,-y).applyQuaternion(q);
    const r=axis(1,0,0),f=axis(0,1,0),u=axis(0,0,1);
    const matrix:Float64Array=new Float64Array([r.x,-r.z,r.y,f.x,-f.z,f.y,u.x,-u.z,u.y,p.x,-p.z,p.y]);
    const v=body.linvel(),speedSq=(v.x*v.x+v.y*v.y+v.z*v.z)/2500,b=boat.assets.collision!.bounds;
    effects.boatSplash({matrix,origin:[p.x,-p.z,p.y],boundsMin:[...b.min] as FxVec,boundsMax:[...b.max] as FxVec,
     forward:[f.x,-f.z,f.y],right:[r.x,-r.z,r.y],up:[u.x,-u.z,u.y],speedSq,cameraDist:Math.hypot(p.x-camera[0],-p.z-camera[1])});
    let damage=this.boatDamage.get(boat);if(!damage){damage={matrix:new Float64Array(12),propellers:Array.from({length:2},()=>({matrix:new Float64Array(12)}))};this.boatDamage.set(boat,damage);}
    damage.matrix.set(matrix);
    if(boat.root?.visible!==false){
     const points=boat.propellerPositions?.();
     damage.propellers.forEach((slot,i)=>{const point=points?.[i];if(!point)return;slot.matrix.set(matrix);slot.matrix[9]=point.x;slot.matrix[10]=-point.z;slot.matrix[11]=point.y;slot.system=effects.boatPropeller(slot.system,slot.matrix,boat.submergedInWater,Math.sqrt(speedSq));});
    }
    const stern=boat.fireDummy?.()??{x:-1.5,y:-.5,z:Math.fround(1.2)},burn:FxVec=[stern.x,stern.y,stern.z];
    const previous=damage.fire;
    damage.fire=effects.boatFire(previous,boat.health,boat.wrecked,burn,damage.matrix);
    if(damage.fire&&damage.fire!==previous)this.onBoatIgnition?.(boat);
   }
   for(const [boat,state] of this.boatDamage)if(!live.has(boat)){state.fire?.kill();for(const slot of state.propellers)slot.system?.kill();this.boatDamage.delete(boat);}
  }
 /** Publishes weather to FX and runs CWeather::AddRain on the same game tick. */
 weather(input:Pick<NativeWeather,'rain'|'wind'|'windDir'|'underwaterness'>,sheltered:boolean){
  const manager=this.manager,effects=this.effects;if(!manager||!effects)return;
  manager.wind=input.wind;manager.windSpeed=input.wind;manager.rain=input.rain;
  const wind=manager.windDir;wind[0]=input.windDir.x;wind[1]=input.windDir.y;wind[2]=input.windDir.z;
  if(sheltered||input.underwaterness>0||this.camera.position.y>900||!effects.needsWeatherParticles(input.rain,input.wind))return;
  const forward=this.camera.getWorldDirection(this.weatherForward);
  effects.weatherParticles(toNative(this.camera.position),toNative(forward),input.rain,input.wind,wind);
 }
  /** Fx_c::Update once per draw with the game time completed since the previous draw. */
  step(dt:number,cars:Iterable<WorldCar>,hazards:readonly {kind:'flame'|'gas';position:Vec3}[],planes:Iterable<WorldPlane>=[],walkers:readonly WadeWalker[]=[],boats:Iterable<WorldBoat>=[]){
   const manager=this.manager;if(!manager||!(dt>0))return;
   this.frame++;this.syncHazards(hazards);this.updateCars(cars,dt);this.updateAircraft(planes);this.updateBoats(boats);this.updateWade(walkers,dt);
  if(this.area){this.area.seconds+=dt;if(this.area.seconds>.2){this.area.system.kill();this.area=undefined;}}
  for(const burst of this.fuel){burst.timer+=dt*1000;if(burst.timer<=200)for(const b of burst.bursts)this.effects!.stepFuelBurst(b,burst.timer);}
  this.fuel=this.fuel.filter(b=>b.timer<=200);
  manager.update(toNative(this.camera.position),dt);
 }
  /** Wading feet, player plus pedestrians (authored TriggerFootSplash): small
   * splashes while walking through shallow water, one big splash per airborne entry. */
  private wadePlayer={distance:0,wasWet:false};
  private wadePeds=new Map<object,{distance:number;wasWet:boolean;seen:number}>();
  private updateWade(walkers:readonly WadeWalker[],dt:number){
   const effects=this.effects;if(!effects)return;
   for(const walker of walkers){
    let state:{distance:number;wasWet:boolean};
    if(walker.key){
     let entry=this.wadePeds.get(walker.key);
     if(!entry){entry={distance:0,wasWet:false,seen:this.frame};this.wadePeds.set(walker.key,entry);}
     else entry.seen=this.frame;
     state=entry;
    }else state=this.wadePlayer;
    const p=walker.position,level=this.waterLevel(p.x,-p.z),depth=level===undefined?undefined:level-p.y;
    if(waterEntrySplash(state.wasWet,walker.grounded,depth)&&level!==undefined)
     effects.waterSplash([p.x,-p.z,level],'big');
    state.wasWet=depth!==undefined&&depth>.1;
    if(wadeStep(state,dt,walker.speed,walker.grounded,depth))
     effects.waterSplash([p.x,-p.z,p.y+.05],'foot');
   }
   for(const [key,state] of this.wadePeds)if(state.seen!==this.frame)this.wadePeds.delete(key);
  }
  /** Fx_c::Render after the camera is placed; `dayNightBalance` is 1 at night. */
 draw(dayNightBalance:number){this.dayNight=dayNightBalance;this.renderer?.update(this.camera,dayNightBalance);}
 snapshot(){return this.manager?{...this.manager.snapshot(),...this.renderer!.snapshot(),cars:[...this.cars.values()].filter(c=>c.overheat||c.fire).length,hazards:this.hazards.size,area:this.area?.system.name??null}:{error:this.error??null,loading:true};}
 dispose(){this.disposed=true;this.renderer?.dispose();this.manager?.clear();this.cars.clear();this.hazards.clear();this.fireSystems.clear();for(const state of this.boatDamage.values()){state.fire?.kill();for(const slot of state.propellers)slot.system?.kill();}this.boatDamage.clear();}
}
