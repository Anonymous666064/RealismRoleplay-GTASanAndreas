import {NativeClumpAlpha} from './nativeClumpAlpha';
import {bindClumpAlpha} from '../render/nativeClumpAlpha';
import {bindNativeCarPaint,type NativeCarColors} from '../render/nativeCarPaint';
import RAPIER from '@dimforge/rapier3d-compat';
import {Group,type Scene} from 'three';
import {modelObject} from '../assets/ModelObjects';
import {nativePhysicalAmbientState,setNativePhysicalLighting} from '../assets/nativeMaterial';
import {nativeContactLightMultiplier} from './nativeContactLighting';
import type {NativePointLights} from '../world/nativePointLights';
import {NativeCarReflection} from '../assets/nativeCarEnvMap';
import {installNativeVehicleBody} from './nativeVehicleBody';
import {prepareHandling} from './nativeHandling';
import {syncFrozenVehicle} from './nativeFrozenVehicle';
import {recordingVehicle,rotationFromNativeRows,usesRecordingMotion,type RecordedVehicle} from './recordingBody';
import type {CarRecordingVehicle} from '../engine/carRecordingPlayback';
import {NativeTrainCarriage,type TrainCarriageModel} from './nativeTrain';
import type {TrainTrack} from './nativeTrainTracks';
import type {openStaticWorldVehicles} from '../assets/staticWorldVehicles';
/* A train carriage in the browser: its model, drawn where CTrain::ProcessControl puts it, and a kinematic body.
 * ProcessControl sets a carriage's matrix outright each frame and CPhysical's collision code moves nothing on the
 * rails, so the body is moved to the carriage's place and pushes what it meets. */
type Asset=Awaited<ReturnType<Awaited<ReturnType<typeof openStaticWorldVehicles>>['load']>>;
/** handling.cfg's rows for the train handlings (cHandlingDataMgr's VT_ indices). */
const TRAIN_HANDLING_IDS:Readonly<Record<string,number>>={TRAM:43,FREIGHT:98,STREAK:99,FREIFLAT:126,STREAKC:127};

/** What ProcessControl reads of a carriage's model. */
export function trainCarriageModel(asset:Asset):TrainCarriageModel{
 const b=asset.collision!.bounds;
 return {model:asset.vehicle.id,boxLength:b.max[1]-b.min[1],boxMinZ:b.min[2],suspensionLowerLimit:asset.handling.values.suspensionLowerLimit};
}

export class WorldTrain {
 private readonly alphaBinding=bindClumpAlpha(()=>this.visual?.materialBindings??[]);
 private readonly clumpAlpha=new NativeClumpAlpha(this.alphaBinding);
 get alpha(){return this.clumpAlpha.value;}
 setClumpAlpha(value:number){this.clumpAlpha.set(value);}
 readonly root=new Group();readonly modelId:number;readonly body:RAPIER.RigidBody;
 readonly reflection=new NativeCarReflection();
 private readonly physical:ReturnType<typeof installNativeVehicleBody>;
 readonly maxFlatVelocity:number;
 private visual?:ReturnType<typeof modelObject>;private ambient=nativePhysicalAmbientState();
 disposed=false;
 /** What main's script-vehicle host reads of any vehicle: the body under `car`, the heading as WorldCar's (the body's
  * yaw turned half round), health and the burning and wrecked flags, which nothing here changes. */
 readonly car:{body:RAPIER.RigidBody;root:Group};
 health=1000;wrecked=false;onFire=false;canBeDamaged=true;frozen=false;
 recordingSlot=-1;recordingControls?:RecordedVehicle['recordingControls'];
 private playbackVehicle?:CarRecordingVehicle;
 get missionCar(){return this.carriage.missionTrain;}
 set missionCar(mission:boolean){this.carriage.missionTrain=mission;}
 occupied=false;readonly train=true;
 get name(){return this.asset.vehicle.gameName;}
 /** Transfer the velocity of the rail body to the collision solver on derailment. */
 derail(){
  const c=this.carriage;if(c.notOnARailRoad)return;
  c.notOnARailRoad=true;
  this.body.setBodyType(RAPIER.RigidBodyType.Dynamic,true);
  this.body.setLinvel({x:c.moveSpeed[0]*50,y:c.moveSpeed[2]*50,z:-c.moveSpeed[1]*50},true);
 }
 private nativeBodyCache?:{mass:number;turnMass:number;boundsMin:{x:number;y:number;z:number};boundsMax:{x:number;y:number;z:number}};
 /** Handling mass and turn mass with the collision model's bounds (native units), as WorldCar gives the strike rules. */
 get nativeBody(){if(!this.nativeBodyCache){const b=this.asset.collision!.bounds,h=this.asset.handling.values;this.nativeBodyCache={mass:h.mass,turnMass:h.turnMass,boundsMin:{x:b.min[0],y:b.min[1],z:b.min[2]},boundsMax:{x:b.max[0],y:b.max[1],z:b.max[2]}};}return this.nativeBodyCache;}
 get modelFlags(){return this.asset.handling.values.modelFlags??0;}
 get boundRadius(){const b=this.asset.collision!.bounds;return Math.hypot(Math.max(-b.min[0],b.max[0]),Math.max(-b.min[1],b.max[1]),Math.max(-b.min[2],b.max[2]));}
 heading(){const q=this.body.rotation();return Math.atan2(-2*(q.x*q.z+q.w*q.y),-(1-2*(q.x*q.x+q.y*q.y)));}
 /** `colors`: CVehicleModelInfo::ChooseVehicleColour's paint for the carriage's colour-coded materials (the engine's
  * livery; unpainted, those materials keep carcols' placeholder magenta and green). */
 constructor(world:RAPIER.World,scene:Scene,readonly asset:Asset,readonly carriage:NativeTrainCarriage,private readonly track:TrainTrack,colors?:NativeCarColors){
  this.modelId=asset.vehicle.id;
  const id=TRAIN_HANDLING_IDS[asset.vehicle.handling]??98;
  const handling=prepareHandling(asset.handling,id);
  this.maxFlatVelocity=handling.maxFlatVelocity;
  this.physical=installNativeVehicleBody(world,asset.collision!,handling,{position:{x:0,y:-1000,z:0},rotation:{x:0,y:0,z:0,w:1}},{friction:.5,restitution:.05});
  this.body=this.physical.body;this.car={body:this.body,root:this.root};
  this.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
  this.reflection.useModel(asset.model);
  try{this.visual=modelObject(asset.model,asset.textures,undefined,undefined,{worldLighting:true,ambient:this.ambient,carEnv:this.reflection.state});if(colors)bindNativeCarPaint(this.visual.materialBindings,asset.textures.find(t=>t.name==='vehiclelights128')).setColors(colors);this.root.add(this.visual.root);}
  catch{this.visual=undefined;}
  scene.add(this.root);
  this.applyPose(true);
 }
 /** The iOS playback update projects the new matrix and move speed onto the track after each sample. */
 get recordingVehicle():CarRecordingVehicle{
  if(this.playbackVehicle)return this.playbackVehicle;
  const body=recordingVehicle(this,RAPIER.RigidBodyType.KinematicPositionBased),c=this.carriage;
  const projectOntoTrack=()=>{
   const [x,y,z]=c.position;
   c.setPositionOnTrack(this.track,{x,y,z});
  };
  return this.playbackVehicle={...body,get renderScorched(){return body.renderScorched;},
   setMatrix:matrix=>{
    body.setMatrix(matrix);
    c.position=matrix.position;c.right=matrix.right;c.forward=matrix.forward;c.up=matrix.up;
   },
   getMoveSpeed:()=>c.moveSpeed,
   setMoveSpeed:speed=>{c.moveSpeed=speed;body.setMoveSpeed(speed);},
   onPlaybackMoved:projectOntoTrack,
  };
 }
 /** The carriage's matrix, native, onto the body: at once the first time, and as the next kinematic step after. */
 applyPose(now=false){
  if(this.carriage.notOnARailRoad)return;
  if(!now){
   if(this.frozen){syncFrozenVehicle(this.body,true);return;}
   if(usesRecordingMotion(this.body,this.recordingSlot))return;
  }
  const c=this.carriage,p=c.position,q=rotationFromNativeRows(c.right,c.forward),t={x:p[0],y:p[2],z:-p[1]};
  if(now){this.body.setTranslation(t,true);this.body.setRotation(q,true);}
  else{this.body.setNextKinematicTranslation(t);this.body.setNextKinematicRotation(q);}
 }
 update(){const t=this.body.translation(),q=this.body.rotation();this.root.position.set(t.x,t.y,t.z);this.root.quaternion.set(q.x,q.y,q.z,q.w);}
 contactBrightness(_night:number){return this.carriage.contactSurfaceBrightness;}
 setLighting(rgb:readonly number[]|undefined,multiplier:number,night:number,lights?:NativePointLights,worldAmbient?:readonly number[]){
  const contact=worldAmbient?nativeContactLightMultiplier(worldAmbient,this.contactBrightness(night)):1;
  const darkening=setNativePhysicalLighting(this.ambient,rgb,multiplier*contact,contact,this.root,lights);
  this.reflection.update(contact*darkening,this.root.position,this.root.quaternion);
  this.visual?.setNight(night);
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.root.removeFromParent();this.visual?.dispose();this.physical.dispose();}
}
