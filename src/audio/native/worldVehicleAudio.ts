import {Quaternion,Vector3,type PerspectiveCamera} from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type {CityNoiseLos} from './NativeWeatherAudio';
import type {WorldCar} from '../../simulation/WorldCar';
import type {WorldPlane} from '../../simulation/WorldPlane';
import type {WorldBike} from '../../simulation/WorldBike';
import type {WorldBoat} from '../../simulation/WorldBoat';
import type {WorldTrain} from '../../simulation/WorldTrain';
import type {SurfaceAudioFlags} from '../../assets/surfaceAudio';
import type {NativeCamera,NativeVec} from './NativeSound';
import type {NativeVehicleAudioInput} from './NativeVehicleAudio';
/** Browser (x, y up, z south) to native (x, y north, z up). */
const native=(v:{x:number;y:number;z:number}):NativeVec=>({x:v.x,y:-v.z,z:v.y});
/** The city sound rays start at player height in native space. Cast
 * against fixed scenery in Rapier space and report the hit in native axes. */
export function cityNoiseProbe(world:RAPIER.World,rapier:typeof RAPIER){
 const flags=rapier.QueryFilterFlags.ONLY_FIXED|rapier.QueryFilterFlags.EXCLUDE_SENSORS;
 return (from:NativeVec,to:NativeVec):CityNoiseLos|undefined=>{
  const x=to.x-from.x,y=to.y-from.y,z=to.z-from.z,length=Math.hypot(x,y,z);
  if(!(length>0))return;
  const ray=new rapier.Ray({x:from.x,y:from.z,z:-from.y},{x:x/length,y:z/length,z:-y/length});
  const hit=world.castRay(ray,length,true,flags);
  if(!hit)return;
  return {point:native(ray.pointAt(hit.timeOfImpact)),physical:{x:0,y:0,z:0},entity:hit.collider.handle};
 };
}
const q=new Quaternion(),v=new Vector3();
function axes(rotation:{x:number;y:number;z:number;w:number}){
 q.set(rotation.x,rotation.y,rotation.z,rotation.w);
 return {right:native(v.set(1,0,0).applyQuaternion(q)),forward:native(v.set(0,0,-1).applyQuaternion(q)),up:native(v.set(0,1,0).applyQuaternion(q))};
}
/** TheCamera for CAEAudioEnvironment: on-screen right, forward and up in native space. */
export function nativeAudioCamera(camera:PerspectiveCamera,player:{x:number;y:number;z:number},firstPerson:boolean):NativeCamera{
 camera.updateMatrixWorld();
 const e=camera.matrixWorld.elements,right=native({x:e[0],y:e[1],z:e[2]}),up=native({x:e[4],y:e[5],z:e[6]}),forward=native({x:-e[8],y:-e[9],z:-e[10]});
 return {position:native(camera.position),right,forward,up,firstPerson,playerPosition:native(player),justSwitched:false};
}
/** CAutomobile state for the vehicle audio entity. Parked cars have their engines off; the player's and AI-driven cars run, and
 * a car the player stepped out of keeps idling (WorldCar.engineRunning). */
export function worldCarAudioInput(car:WorldCar,playerAlive:boolean,surfaces?:ReadonlyMap<number,SurfaceAudioFlags>):NativeVehicleAudioInput{
 const body=car.car.body,h=car.assets.handling,a=car.audio,s=surfaces?.get(a.contactSurface),lin=body.linvel();
 const propSpeed=car.hovercraftPropellerSpeed;
 const hovercraft=propSpeed!==undefined,playingHovercraft=hovercraft&&car.recordingSlot>=0;
 const pad=hovercraft&&!car.controlsDisabled?car.pad.hovercraft:undefined;
 return {position:native(body.translation()),...axes(body.rotation()),moveSpeed:{x:lin.x/50,y:-lin.z/50,z:lin.y/50},
  status:car.wrecked?'wrecked':car.occupied?'player':car.autopilot||playingHovercraft?'physics':'abandoned',
  playerDriver:car.occupied,playerInVehicle:car.occupied,playerAlive,engineOn:car.engineOn,
  gasPedal:car.gasPedal,brakePedal:a.brakePedal,handbrake:a.handbrake,gear:car.gear,
  padAccelerate:car.occupied?(pad?pad.gas/255:a.accelerate):0,padBrake:car.occupied?(pad?pad.brake/255:a.brake):0,
  propSpeed,hovercraftRudder:car.hovercraftRudder,
  health:car.health,drowning:car.drowning,underwater:false,towing:false,nitro:car.car.nitro.burning,horn:car.horn,sirenOrAlarm:car.siren,alarmState:car.alarm>0?1:0,
  transmission:{driveType:h.values.driveType,maxVelocity:h.values.maxVelocity,maxReverseVelocity:h.maxReverseVelocity,numberOfGears:h.values.gears,gears:h.gears},
  wheels:{states:a.states,counts:a.counts,contactWheels:a.contactWheels,driveOnGround:a.driveOnGround,driveOnGroundLastFrame:a.driveOnGroundLastFrame,spinForAudio:a.spinForAudio,burst:a.burst},
  contactSurface:{grass:!!(s?.grass||s?.longGrass),wet:!!(s?.gravel||s?.sand||s?.water)}};
}
/** CBike state for the vehicle audio entity: the motorbikes, the BMX and mountain bikes, and the quad (an automobile to
 * the audio, with four wheels). A parked bike's engine
 * is off; the player's and a script-driven one's run. The pad's brake is the reverse pedal and the handbrake its brake,
 * as for a car; bPlayerBoost is never set (CBike::ProcessControlInputs is unreversed). */
export function worldBikeAudioInput(bike:WorldBike,playerAlive:boolean):NativeVehicleAudioInput{
 const body=bike.body,h=bike.assets.handling,a=bike.audio,lin=body.linvel(),wheels=bike.occupied||!!bike.autopilot;
 return {position:native(body.translation()),...axes(body.rotation()),moveSpeed:{x:lin.x/50,y:-lin.z/50,z:lin.y/50},
  status:bike.wrecked?'wrecked':bike.occupied?'player':bike.autopilot?'physics':'abandoned',
  playerDriver:bike.occupied,playerInVehicle:bike.occupied,playerAlive,engineOn:bike.engineOn,
  gasPedal:bike.gasPedal,brakePedal:a.brake,handbrake:bike.brake,gear:bike.gear,
  padAccelerate:bike.occupied?bike.pedalPressures.accelerate:0,padBrake:bike.occupied?bike.pedalPressures.reverse:0,
  health:bike.health,drowning:false,underwater:false,towing:false,horn:bike.horn,sirenOrAlarm:bike.siren,alarmState:0,
  transmission:{driveType:h.values.driveType,maxVelocity:h.values.maxVelocity,maxReverseVelocity:h.maxReverseVelocity,numberOfGears:h.values.gears,gears:h.gears},
  wheels:wheels?{...(bike.quad?bike.quadWheels:a),contactWheels:a.contactWheels,driveOnGround:a.driveOnGround,driveOnGroundLastFrame:a.driveOnGroundLastFrame,spinForAudio:a.spinForAudio}:undefined,
  bike:bike.quad?undefined:{leanAngle:bike.lean,playerBoost:false},bmx:bike.motorbike?undefined:{freewheeling:wheels&&bike.freewheeling}};
}
/** CBoat state for vehicle audio: script physics status and its engine flag are independent of CJ's occupancy. */
export function worldBoatAudioInput(boat:WorldBoat,playerAlive:boolean):NativeVehicleAudioInput{
 const body=boat.body,lin=body.linvel();
 return {position:native(body.translation()),...axes(body.rotation()),moveSpeed:{x:lin.x/50,y:-lin.z/50,z:lin.y/50},
  status:boat.wrecked?'wrecked':boat.occupied?'player':boat.physicsControlled?'physics':'abandoned',playerDriver:boat.occupied,playerInVehicle:boat.occupied,playerAlive,
  engineOn:!boat.wrecked&&boat.engineRunning,gasPedal:boat.gasPedal,brakePedal:boat.brakePedal,handbrake:false,gear:0,
  padAccelerate:boat.occupied?boat.pedalPressures.accelerate:0,padBrake:boat.occupied?boat.pedalPressures.reverse:0,
  health:boat.health,drowning:false,underwater:false,towing:false,horn:{counter:0,pattern:0},sirenOrAlarm:false,alarmState:0,
  boat:{engineSpeed:boat.engineSpeed,inWater:boat.inWater}};
}
/** Only the occupied engine receives the driver pad. */
export function worldTrainAudioInput(train:WorldTrain,playerAlive:boolean):NativeVehicleAudioInput{
 const c=train.carriage,body=train.body;let carriage=1;for(let p=c.prev;p;p=p.prev)carriage++;
 return {position:native(body.translation()),...axes(body.rotation()),moveSpeed:{x:c.moveSpeed[0],y:c.moveSpeed[1],z:c.moveSpeed[2]},
  status:train.occupied?'player':'physics',playerDriver:train.occupied,playerInVehicle:train.occupied,playerAlive,engineOn:true,gasPedal:c.gas,brakePedal:c.brake,handbrake:false,gear:0,
  padAccelerate:train.occupied?c.padAccelerate:0,padBrake:train.occupied?c.padBrake:0,health:train.health,drowning:false,underwater:false,towing:false,horn:{counter:0,pattern:0},sirenOrAlarm:false,alarmState:0,
  train:{speed:c.speed,clockwise:c.clockwise,front:c.isFront,notOnARailRoad:c.notOnARailRoad,carriage}};
}
/** CHeli/CPlane state with independent rotor, propeller and engine fields. */
export function worldPlaneAudioInput(plane:WorldPlane,playerAlive:boolean,pad:{accelerate:number;brake:number}):NativeVehicleAudioInput{
 const body=plane.body,lin=body.linvel(),alive=plane.health>0;
 return {position:native(body.translation()),...axes(body.rotation()),moveSpeed:{x:lin.x/50,y:-lin.z/50,z:lin.y/50},
  // An airframe the game flies itself (the police helicopter's autopilot) is STATUS_PHYSICS: ProcessAIHeli's sound.
  status:!alive?'wrecked':plane.occupied?'player':plane.autopilot?'physics':'abandoned',playerDriver:plane.occupied,playerInVehicle:plane.occupied,playerAlive,
  engineOn:plane.engineOn,gasPedal:plane.throttle,brakePedal:0,handbrake:false,gear:0,padAccelerate:plane.occupied?pad.accelerate:0,padBrake:plane.occupied?pad.brake:0,
  health:plane.health,drowning:plane.drowning,underwater:false,towing:false,horn:{counter:0,pattern:0},sirenOrAlarm:false,alarmState:0,
  rotorSpeed:plane.rotorSpeed,propSpeed:plane.propSpeed,helicopterDisabled:plane.heliAudioDisabled,
  // A seaplane's hull skims the water as a boat's does (bBoatInWater).
  boat:{engineSpeed:0,inWater:plane.inWater}};
}
