import {CAR_RECORDING_FRAME_BYTES,type CarRecordingFrame,type CarRecordingVector as V3} from '../assets/carRecordings';
import {nativeAtanOfXY,nativeRadianDelta} from '../core/nativeAtan';
import {GAME_SPEED_TO_CARAI_SPEED,physicsMoveMagnitude,physicsSteerLimit,type FollowPathCar,type Pedals,type SteeringHeading} from '../vehicle/nativeCarCtrl';
import type {ScmPlayback,ScmVehicleRecordings} from './ScmVehicleRecordings';
/* A car driven along its recording, pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166
 * (`VehicleRecording.cpp`, all registered reversed): SaveOrRetrieveDataForThisFrame 0x45A610, RestoreInfoForMatrix
 * 0x459960, RestoreInfoForCar 0x459A30, InterpolateInfoForCar 0x459B30 (with CMatrix Lerp, Core/Matrix.cpp),
 * SkipForwardInRecording 0x459D10, SetRecordingToPointClosestToCoors 0x45A1E0, SkipToEndAndStopPlaybackRecordedCar
 * 0x45A4A0, ChangeCarPlaybackToUseAI 0x45A360, and the vehicle half of StartPlaybackRecordedCar 0x45A980 and
 * StopPlaybackWithIndex 0x459440. The slots themselves are ScmVehicleRecordings'; `index` there is PlaybackIndex, a byte
 * offset (frame * 0x20) exactly as the source keeps it. Everything is native (Z up); the browser mapping is the host's.
 *
 * Not verifiable from the reversed source, so not modelled:
 * - bPlaybackPaused is set by PAUSE_PLAYBACK_RECORDED_CAR. Nothing in the reversed PC source reads it, but the iOS
 *   SaveOrRetrieveDataForThisFrame (0x1001c6244) does: a paused playback's running time is not stepped (the time it
 *   has is read back as it is), and the car is still put on the recording at that time, so it holds there.
 *   RestoreInfoForCar's `pause` argument is still never passed true, and IsPlaybackPausedForCar always answers
 *   false. DRUGS4 starts its police Maverick's recording, pauses it and waits for it to be going on.
 * - The vehicle side effects the source calls (ProcessControlCollisionCheck, RemoveAndAdd, UpdateRwMatrix/Frame, a
 *   train's FindPositionOnTrackFromCoors, MarkSurroundingEntitiesForCollisionWithTrain, SetCarMission, SetStatus) are
 *   the host's, reached through the optional hooks on CarRecordingVehicle. */
/** CMatrix's four rows as CVehicleRecording touches them. */
export interface CarRecordingMatrix {right:V3;forward:V3;up:V3;position:V3}
type RecordedPathCar=FollowPathCar&{position:{z:number}};
export type RecordedPathSteering=(car:RecordedPathCar,weave?:SteeringHeading)=>Pedals|undefined;
/** The CVehicle members recordings read and write. */
export interface CarRecordingVehicle {
 getMatrix():CarRecordingMatrix;setMatrix(matrix:CarRecordingMatrix):void;
 /** m_vecMoveSpeed, units per 50 fps frame. */
 getMoveSpeed():V3;setMoveSpeed(speed:V3):void;
 /** CPhysical::ResetTurnSpeed. */
 resetTurnSpeed():void;
 /** m_fSteerAngle, m_GasPedal, m_BrakePedal, vehicleFlags.bIsHandbrakeOn. */
 setSteerAngle(angle:number):void;setGasPedal(power:number):void;setBrakePedal(power:number):void;setHandbrake(on:boolean):void;
 /** physicalFlags.bRenderScorched: a burnt-out car stops its playback. */
 renderScorched?:boolean;
 /** CVehicle::ProcessControlCollisionCheck(false). */
 processControlCollisionCheck?():void;
 /** After a playback frame moved the car: a train's FindPositionOnTrackFromCoors, ProcessControlCollisionCheck(false),
  * RemoveAndAdd, UpdateRwMatrix, UpdateRwFrame and MarkSurroundingEntitiesForCollisionWithTrain(position, 5, car, true). */
 onPlaybackMoved?():void;
 /** physicalFlags.bDisableCollisionForce and bCollidable. */
 setDisableCollisionForce?(on:boolean):void;setCollidable?(on:boolean):void;
 /** m_autoPilot.m_vehicleRecordingId: the playback slot, -1 for none. */
 setRecordingId?(slot:number):void;
 /** SetStatus(STATUS_PHYSICS). */
 setStatusPhysics?():void;
}
export interface CarRecordingPlaybackHost {
 recordings:ScmVehicleRecordings;
 /** The loaded frames of a file (CPath::m_pData), undefined while it is not loaded. */
 frames(fileNumber:number):readonly CarRecordingFrame[]|undefined;
 /** The car behind a script vehicle handle, undefined once it is gone. */
 vehicle(handle:number):CarRecordingVehicle|undefined;
 /** m_autoPilot.SetCarMission(MISSION_FOLLOW_RECORDED_PATH). */
 followRecordedPath?(handle:number,drive:RecordedPathSteering):void;
}
const f32=Math.fround;
const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const lerp=(a:V3,b:V3,t:number):V3=>{
 const current=f32(1-t);
 return [f32(f32(a[0]*current)+f32(b[0]*t)),f32(f32(a[1]*current)+f32(b[1]*t)),f32(f32(a[2]*current)+f32(b[2]*t))];
};
/** CVehicleRecording::GetCurrentFrameIndex: PlaybackIndex / sizeof(CVehicleStateEachFrame). */
export function currentFrameIndex(playback:ScmPlayback){return Math.trunc(playback.index/CAR_RECORDING_FRAME_BYTES);}
/** RestoreInfoForMatrix 0x459960: right and forward from the frame, up = right x forward, the frame's position. */
export function restoreInfoForMatrix(frame:CarRecordingFrame):CarRecordingMatrix{
 const right:V3=[...frame.right],forward:V3=[...frame.top];
 return {right,forward,up:cross(right,forward),position:[...frame.position]};
}
/** CMatrix Lerp: every row, the position included, scaled by 1 - t and t and summed. */
export function lerpMatrix(from:CarRecordingMatrix,to:CarRecordingMatrix,t:number):CarRecordingMatrix{
 return {right:lerp(from.right,to.right,t),forward:lerp(from.forward,to.forward,t),up:lerp(from.up,to.up,t),position:lerp(from.position,to.position,t)};
}
function restoreRecordingControls(vehicle:CarRecordingVehicle,frame:CarRecordingFrame,pause=false){
 vehicle.resetTurnSpeed();
 vehicle.setSteerAngle(pause?0:frame.steer);vehicle.setGasPedal(pause?0:frame.gas);vehicle.setBrakePedal(pause?0:frame.brake);
 vehicle.setHandbrake(pause||frame.handbrake);
}
/** iOS RestoreInfoForCar (0x1001c5db4) restores the frame's move speed along with its pose. */
export function restoreInfoForCar(vehicle:CarRecordingVehicle,frame:CarRecordingFrame,pause:boolean){
 vehicle.setMatrix(restoreInfoForMatrix(frame));
 vehicle.setMoveSpeed(pause?[0,0,0]:frame.velocity);
 restoreRecordingControls(vehicle,frame,pause);
}
/** InterpolateInfoForCar 0x459B30: the matrix and move speed move `t` of the way from where they are to the frame. */
export function interpolateInfoForCar(vehicle:CarRecordingVehicle,frame:CarRecordingFrame,t:number){
 vehicle.setMatrix(lerpMatrix(vehicle.getMatrix(),restoreInfoForMatrix(frame),t));
 vehicle.setMoveSpeed(lerp(vehicle.getMoveSpeed(),frame.velocity,t));
}
/** StopPlaybackWithIndex 0x459440: the car forgets its slot and gets its collision force back; the slot empties. */
export function stopPlaybackWithIndex(host:CarRecordingPlaybackHost,slot:number){
 const playback=host.recordings.playbacks[slot];
 const vehicle=playback&&host.vehicle(playback.vehicle);
 if(vehicle){vehicle.setRecordingId?.(-1);vehicle.setDisableCollisionForce?.(false);}
 host.recordings.stopPlaybackWithIndex(slot);
}
/** StopPlaybackRecordedCar 0x45A280. */
export function stopPlaybackRecordedCar(host:CarRecordingPlaybackHost,handle:number){
 const slot=host.recordings.findVehicleRecordingIndex(handle);
 if(slot!==-1)stopPlaybackWithIndex(host,slot);
}
/** The iOS StartPlaybackRecordedCar loop at 0x1001c502c stores the byte offset of the closest 3D frame. */
export function setRecordingToPointClosestToCoors(playback:ScmPlayback,frames:readonly CarRecordingFrame[],position:V3){
 let minDist=1_000_000;
 const [x,y,z]=position;
 frames.forEach((frame,i)=>{
  const d=physicsMoveMagnitude(f32(x-frame.position[0]),f32(y-frame.position[1]),f32(z-frame.position[2]));
  if(d<minDist){playback.index=i*CAR_RECORDING_FRAME_BYTES;minDist=d;}
 });
}
/** MISSION_FOLLOW_RECORDED_PATH (iOS 0x10019c080): advance by 3D proximity, then steer toward the frame
 * the update started on. The updated cursor sets the early-recording minimum speed. */
function steerRecordedPath(playback:ScmPlayback,frames:readonly CarRecordingFrame[],car:RecordedPathCar,weave?:SteeringHeading):Pedals|undefined{
 if(playback.paused&&frames.length)return {swerve:0,accel:0,brake:.5,handbrake:false};
 let index=currentFrameIndex(playback);
 const frame=frames[index];
 if(!frame||!frames[index+1])return;
 const {position,forward3,moveSpeed}=car;
 const x=f32(position.x),y=f32(position.y),z=f32(position.z);
 const distance=([a,b,c]:V3)=>physicsMoveMagnitude(f32(x-a),f32(y-b),f32(z-c));
 let currentDistance=distance(frame.position),nextDistance=distance(frames[index+1].position);
 while(currentDistance<10||nextDistance<currentDistance){
  index++;
  playback.index=index*CAR_RECORDING_FRAME_BYTES;
  if(index+1>=frames.length)return;
  currentDistance=nextDistance;
  nextDistance=distance(frames[index+1].position);
 }
 const forward=nativeAtanOfXY(forward3.x,forward3.y);
 const target=nativeAtanOfXY(f32(frame.position[0]-x),f32(frame.position[1]-y));
 const turn=nativeRadianDelta(weave?.(target,forward)??target,forward);
 const speed=physicsMoveMagnitude(f32(moveSpeed.x),f32(moveSpeed.y),f32(moveSpeed.z));
 const limit=physicsSteerLimit(speed),swerve=Math.min(limit,Math.max(-limit,turn));
 const [vx,vy]=frame.velocity;
 const wanted=f32(f32(playback.speed*GAME_SPEED_TO_CARAI_SPEED)*physicsMoveMagnitude(vx,vy,0));
 const desired=playback.index<=800?Math.max(5,wanted):wanted;
 const current=f32(speed*GAME_SPEED_TO_CARAI_SPEED),difference=f32(desired-current);
 const accel=difference>0?Math.min(1,f32(difference*(current<2?.25:.125))):0;
 const brake=difference<=0?Math.max(0,Math.min(.5,f32(difference/-20))):0;
 return {swerve,accel,brake,handbrake:false};
}
function followRecordedPath(host:CarRecordingPlaybackHost,slot:number,vehicle:CarRecordingVehicle){
 const playback=host.recordings.playbacks[slot]!;
 const frames=playback.frames??host.frames(playback.fileNumber);
 if(frames)setRecordingToPointClosestToCoors(playback,frames,vehicle.getMatrix().position);
 host.followRecordedPath?.(playback.vehicle,(car,weave)=>{
  if(host.recordings.playbacks[slot]!==playback)return;
  const activeFrames=playback.frames??host.frames(playback.fileNumber);
  const pedals=activeFrames&&steerRecordedPath(playback,activeFrames,car,weave);
  if(!pedals)stopPlaybackWithIndex(host,slot);
  return pedals;
 });
}
/** StartPlaybackRecordedCar 0x45A980: the slot (ScmVehicleRecordings.startPlayback), then the car. With car AI it
 * follows the recorded path from its nearest frame; without, collisions stop pushing it and it stops colliding. */
export function startPlaybackRecordedCar(host:CarRecordingPlaybackHost,handle:number,fileNumber:number,useCarAI:boolean,looped:boolean){
 const slot=host.recordings.startPlayback(handle,fileNumber,useCarAI,looped,host.frames(fileNumber));
 if(slot<0)return slot;
 const vehicle=host.vehicle(handle);
 if(vehicle){
  if(useCarAI)followRecordedPath(host,slot,vehicle);
  else{vehicle.setDisableCollisionForce?.(true);vehicle.setCollidable?.(false);}
  vehicle.setRecordingId?.(slot);
 }
 return slot;
}
/** SaveOrRetrieveDataForThisFrame 0x45A610, once per CWorld::Process. `timeSpanMs` is CTimer::GetTimeInMS() -
 * m_snPPPPreviousTimeInMilliseconds, the last four frames, hence the quarter. Each playback not using car AI runs its
 * clock on by that times PlaybackSpeed, finds the frame for the clock, puts the car on it and moves it toward the next;
 * on the last frame a looped playback starts over (the car is not moved that frame) and any other stops. */
export function saveOrRetrieveDataForThisFrame(host:CarRecordingPlaybackHost,timeSpanMs:number,replayPlayback=false){
 if(replayPlayback)return;
 host.recordings.playbacks.forEach((playback,slot)=>{
  if(!playback||host.recordings.playbacks[slot]!==playback)return;
  const vehicle=host.vehicle(playback.vehicle);
  if(!vehicle||vehicle.renderScorched){stopPlaybackWithIndex(host,slot);return;}
  if(playback.useCarAI)return;
  if(!playback.paused)playback.runningTime=f32(playback.runningTime+f32(f32(f32(timeSpanMs>>>0)*playback.speed)/4));
  const frames=playback.frames??host.frames(playback.fileNumber)??[],clock=playback.runningTime;
  let current=currentFrameIndex(playback);
  let frame=frames[current],next=frames[current+1];
  // iOS 0x1001c6054 walks forward while the next timestamp is strictly before the clock. At equality the
  // previous frame supplies the controls and interpolation supplies the next frame's pose.
  while(next&&f32(next.time)<clock){
   current++;
   frame=next;
   next=frames[current+1];
  }
  while(current>0&&frame&&f32(frame.time)>clock){
   current--;
   next=frame;
   frame=frames[current];
  }
  playback.index=current*CAR_RECORDING_FRAME_BYTES;
  if(frame&&next){
   const blend=f32(f32(playback.runningTime-f32(frame.time))/f32((next.time-frame.time)>>>0));
   // The iOS routine restores the current frame before blending. Mix both recorded values before writing the rigid body.
   vehicle.setMatrix(lerpMatrix(restoreInfoForMatrix(frame),restoreInfoForMatrix(next),blend));
   vehicle.setMoveSpeed(lerp(frame.velocity,next.velocity,blend));
   restoreRecordingControls(vehicle,frame);
   vehicle.onPlaybackMoved?.();
  }else if(playback.looped){playback.runningTime=0;playback.index=0;}
  else stopPlaybackWithIndex(host,slot);
 });
}
/** iOS SkipInPlaybackRecordedCar (0x1001c65d4): move the cursor and clock by signed planar distance.
 * A zero distance takes the backward branch, which can move to frame 1. AI also applies the destination frame. */
export function skipForwardInRecording(host:CarRecordingPlaybackHost,handle:number,distance:number){
 const slot=host.recordings.findVehicleRecordingIndex(handle);
 if(slot===-1)return;
 const playback=host.recordings.playbacks[slot]!,frames=playback.frames??host.frames(playback.fileNumber)??[];
 let index=currentFrameIndex(playback),frame=frames[index],remaining=f32(distance);
 if(!frame)return;
 const direction=remaining>0?1:-1,limit=direction===1?frames.length-1:1;
 while(direction*(limit-index)>0){
  const next=frames[index+direction];
  const dx=f32(frame.position[0]-next.position[0]),dy=f32(frame.position[1]-next.position[1]);
  remaining=f32(remaining-direction*physicsMoveMagnitude(dx,dy,0));
  index+=direction;
  frame=next;
  if(direction*remaining<=0)break;
 }
 playback.index=index*CAR_RECORDING_FRAME_BYTES;
 playback.runningTime=f32(frame.time);
 if(playback.useCarAI){
  const vehicle=host.vehicle(handle);
  if(vehicle){restoreInfoForCar(vehicle,frame,false);vehicle.processControlCollisionCheck?.();}
 }
}
/** The iOS routine at 0x1001c5a24 restores collision force, applies the final frame, and releases the slot. */
export function skipToEndAndStopPlaybackRecordedCar(host:CarRecordingPlaybackHost,handle:number){
 const slot=host.recordings.findVehicleRecordingIndex(handle);
 if(slot===-1)return;
 const playback=host.recordings.playbacks[slot]!,frame=(playback.frames??host.frames(playback.fileNumber))?.at(-1),vehicle=host.vehicle(handle);
 if(vehicle){
  vehicle.setDisableCollisionForce?.(false);
  if(frame){restoreInfoForCar(vehicle,frame,false);vehicle.processControlCollisionCheck?.();}
  vehicle.setRecordingId?.(-1);
 }
 host.recordings.stopPlaybackWithIndex(slot);
}
/** ChangeCarPlaybackToUseAI 0x45A360: the playback hands the car to its autopilot along the recorded path, from the
 * frame nearest where the car is, and the car is a physical one again. */
export function changeCarPlaybackToUseAI(host:CarRecordingPlaybackHost,handle:number){
 const slot=host.recordings.findVehicleRecordingIndex(handle),vehicle=host.vehicle(handle);
 if(slot===-1||!vehicle)return;
 const playback=host.recordings.playbacks[slot]!;
 playback.useCarAI=true;
 followRecordedPath(host,slot,vehicle);
 vehicle.setDisableCollisionForce?.(false);
 vehicle.processControlCollisionCheck?.();
 vehicle.setStatusPhysics?.();
}
