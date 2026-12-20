import {requireAsset} from '../assets/binary';
import type {CarRecordingFrame} from '../assets/carRecordings';
/* CVehicleRecording's script-facing half, pinned gta-reversed ead3051 (`VehicleRecording.cpp`:
 * `RequestRecordingFile` 0x45A020, `HasRecordingFileBeenLoaded` 0x45A060, `RemoveRecordingFile` 0x45A0A0,
 * `StartPlaybackRecordedCar` 0x45A980, `StopPlaybackRecordedCar` 0x45A280, `StopPlaybackWithIndex` 0x459440,
 * `PausePlaybackRecordedCar` 0x459740 and `SetPlaybackSpeed` 0x459660, all reversed): the recorded paths a
 * mission plays a car along. Reading the file and driving the car are the host's; this is the bookkeeping. */
/** CVehicleRecording::TOTAL_VEHICLE_RECORDS: sixteen cars can play a recording at once. */
export const TOTAL_VEHICLE_RECORDS=16;
export interface ScmRecordingAssets {
 request(fileNumber:number):void;
 flushRequested?():Promise<void>|undefined;
 framesOf(fileNumber:number):readonly CarRecordingFrame[]|undefined;
 /** The directory number of the file selected for playback, including the slot-zero fallback. */
 fileNumberFor(fileNumber:number):number;
 /** Free a loaded file by its exact directory number. */
 release(fileNumber:number):void;
}
export interface ScmPlayback {
 vehicle:number;fileNumber:number;useCarAI:boolean;looped:boolean;
 /** The selected file stays resident for the life of the slot. */
 frames?:readonly CarRecordingFrame[];
 /** PlaybackIndex: a byte offset into the recording (frame * 0x20), as the source keeps it; see carRecordingPlayback.ts. */
 index:number;
 /** PlaybackRunningTime (ms into the recording) and PlaybackSpeed. */
 runningTime:number;speed:number;paused:boolean;
}
export class ScmVehicleRecordings {
 assets?:ScmRecordingAssets;
 private readonly loadedFiles=new Set<number>();
 private readonly fileReferences=new Map<number,number>();
 /** The sixteen playback slots, empty where nothing is going on. */
 readonly playbacks:(ScmPlayback|undefined)[]=Array(TOTAL_VEHICLE_RECORDS).fill(undefined);
 /** REQUEST_CAR_RECORDING asks the streamer to retain the file (iOS 0x1001c50c0). Repeated requests
  * preserve loaded data and active playback references. */
 requestRecordingFile(fileNumber:number){
  requireAsset(Number.isInteger(fileNumber),'Invalid recording file number.');
  if(!this.hasRecordingFileBeenLoaded(fileNumber))this.assets?.request(fileNumber);
 }
 /** Track readiness for runtimes without a world streamer. */
 loadRecordingFile(fileNumber:number){
  requireAsset(Number.isInteger(fileNumber),'Invalid recording file number.');
  this.loadedFiles.add(fileNumber);
 }
 /** HAS_CAR_RECORDING_BEEN_LOADED looks at the selected slot's data (iOS 0x1001c67c4). */
 hasRecordingFileBeenLoaded(fileNumber:number){
  return this.assets?this.assets.framesOf(fileNumber)!==undefined:this.loadedFiles.has(fileNumber);
 }
 /** REMOVE_CAR_RECORDING frees an exact directory match when it has no users (iOS 0x1001c6820). */
 removeRecordingFile(fileNumber:number){
  if(this.fileReferences.has(fileNumber))return;
  if(this.assets)this.assets.release(fileNumber);
  else this.loadedFiles.delete(fileNumber);
 }
 references(fileNumber:number){return this.fileReferences.get(this.assets?.fileNumberFor(fileNumber)??fileNumber)??0;}
 /** START_PLAYBACK_RECORDED_CAR loads missing data before it assigns a slot (iOS 0x1001c4ecc).
  * A negative result lets the current command wait for the browser's asynchronous read. */
 startPlayback(vehicle:number,fileNumber:number,useCarAI:boolean,looped:boolean,frames=this.assets?.framesOf(fileNumber)){
  if(this.assets&&!frames){this.requestRecordingFile(fileNumber);return -1;}
  const slot=this.playbacks.findIndex(playback=>!playback);
  requireAsset(slot>=0,'Every vehicle recording slot is playing.');
  const selected=this.assets?.fileNumberFor(fileNumber)??fileNumber;
  this.playbacks[slot]={vehicle,fileNumber:selected,useCarAI,looped,index:0,runningTime:0,speed:1,paused:false,frames};
  this.fileReferences.set(selected,(this.fileReferences.get(selected)??0)+1);
  return slot;
 }
 private slotOf(vehicle:number){return this.playbacks.findIndex(playback=>playback?.vehicle===vehicle);}
 /** CVehicleRecording::FindVehicleRecordingIndex: the car's playback slot, or -1. */
 findVehicleRecordingIndex(vehicle:number){return this.slotOf(vehicle);}
 /** IS_PLAYBACK_GOING_ON_FOR_CAR. */
 isPlaybackGoingOn(vehicle:number){return this.slotOf(vehicle)>=0;}
 /** STOP_PLAYBACK_RECORDED_CAR, which does nothing for a car that is not playing one. */
 stopPlayback(vehicle:number){
  const slot=this.slotOf(vehicle);
  if(slot>=0)this.stopPlaybackWithIndex(slot);
 }
 /** CVehicleRecording::StopPlaybackWithIndex frees the data when its final slot ends (iOS 0x1001c54c8). */
 stopPlaybackWithIndex(slot:number){
  const playback=this.playbacks[slot];
  if(!playback)return;
  this.playbacks[slot]=undefined;
  playback.frames=undefined;
  const {fileNumber}=playback,remaining=(this.fileReferences.get(fileNumber)??1)-1;
  if(remaining>0)this.fileReferences.set(fileNumber,remaining);
  else{this.fileReferences.delete(fileNumber);this.removeRecordingFile(fileNumber);}
 }
 /** PAUSE_PLAYBACK_RECORDED_CAR and its unpause. */
 setPaused(vehicle:number,paused:boolean){const slot=this.slotOf(vehicle);if(slot>=0)this.playbacks[slot]!.paused=paused;}
 /** SET_PLAYBACK_SPEED. */
 setSpeed(vehicle:number,speed:number){
  requireAsset(Number.isFinite(speed),'Invalid playback speed.');
  const slot=this.slotOf(vehicle);if(slot>=0)this.playbacks[slot]!.speed=speed;
 }
 get playing(){return this.playbacks.filter(Boolean).length;}
}
