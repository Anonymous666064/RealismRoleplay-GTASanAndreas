import type {ScmModelRequests,ScriptModel} from './ScmModelRequests';
import {requireAsset} from '../assets/binary';
/* The cutscene a script loads, runs and clears, and the special-character slots it fills beside it. The
 * operands come from the pinned Sanny Builder schema this project generates its opcode table from, which names
 * and types each one; gta-reversed registers none of these commands. Playing the cutscene is a host's, so what
 * is kept is the state the script itself asks about: whether the data is in, whether it is running, and whether
 * it has finished. The script's own loop is load, wait for loaded, start, wait for finished, clear. */
export const CUTSCENE_NONE=0,CUTSCENE_LOADING=1,CUTSCENE_LOADED=2,CUTSCENE_RUNNING=3,CUTSCENE_FINISHED=4;
/** CStreaming's special-character slots, which LOAD_SPECIAL_CHARACTER fills by number. */
export const TOTAL_SPECIAL_CHARACTERS=21;
/** constants.h: the model id of the first special-character slot (MODEL_SPECIAL01). */
export const SPECIAL_MODELS_RESOURCE_ID=290;
/** eModelID: the ped models the slots stand behind, MODEL_SPECIAL01 to MODEL_SPECIAL10 (300 on is MODEL_CUTOBJ01). */
export const SPECIAL_PED_MODELS=10;
type PlaybackFailure='skipped'|'missing-cast'|'missing-audio'|'unavailable'|'host-failed'|'start-failed';
export interface CutscenePlayback {
 name:string;
 timeMs:number;
 outcome:PlaybackFailure|'interrupted'|'finished';
}
export class ScmCutscene {
 // SCM may need to continue after a host failure. Keep that distinct from natural
 // completion for diagnostics, even when the script clears data within one tick.
 onPlayback?:(scene:CutscenePlayback)=>void;
 private failure?:PlaybackFailure;
 playbackFailed(reason:PlaybackFailure){if(this.onPlayback)this.failure??=reason;}
 private report(){
  if(this.name)this.onPlayback?.({name:this.name,timeMs:this.time,
   outcome:this.failure??(!this.hasFinished?'interrupted':this.wasSkipped?'skipped':'finished')});
 }
 /** The name the script asked for, and where that request has got to. */
 name?:string;status=CUTSCENE_NONE;
 /** m_fPrevCarDensity and m_fPrevPedDensity: the multipliers LOAD_CUTSCENE found, which CLEAR_CUTSCENE puts back. */
 previousDensity?:{car:number;ped:number};
 /** LOAD_CUTSCene: the data is asked for and nothing is running yet. */
 load(name:string){
  requireAsset(name.length>0,'Invalid cutscene name.');
  if(this.onPlayback&&!this.hasFinished)this.report();
  this.failure=undefined;
  this.name=name;this.status=CUTSCENE_LOADING;this.wasSkipped=false;this.time=0;
  // LoadCutsceneData_postload takes the appended objects into this cutscene's load list and empties the list.
  this.objects=this.appended;this.appended=[];
 }
 /** CCutsceneMgr::AppendToNextCutscene (APPEND_TO_NEXT_CUTSCENE, reversed): an object and its clip, lower-cased, that
  * the next cutscene loaded plays besides its own (the girlfriend in a date's cutscene). */
 appended:{object:string;anim:string}[]=[];
 /** The appended objects the cutscene now loading or playing took. */
 objects:readonly {object:string;anim:string}[]=[];
 append(object:string,anim:string){this.appended.push({object:object.toLowerCase(),anim:anim.toLowerCase()});}
 /** What a host calls once the data is in. */
 loaded(){if(this.status===CUTSCENE_LOADING)this.status=CUTSCENE_LOADED;}
 get hasLoaded(){return this.status===CUTSCENE_LOADED||this.status===CUTSCENE_RUNNING||this.status===CUTSCENE_FINISHED;}
 /** START_CUTSCENE, which does nothing until the data is in. */
 start(){if(this.status===CUTSCENE_LOADED)this.status=CUTSCENE_RUNNING;}
 get running(){return this.status===CUTSCENE_RUNNING;}
 /** What a host calls when the cutscene runs out, and the question the script waits on. */
 finish(){if(this.status===CUTSCENE_RUNNING){this.status=CUTSCENE_FINISHED;if(this.onPlayback)this.report();}}
 get hasFinished(){return this.status===CUTSCENE_FINISHED;}
 /** CLEAR_CUTSCENE deletes the scene data, but INTRO checks the skip result after clearing. */
 clear(){if(this.onPlayback&&!this.hasFinished)this.report();this.name=undefined;this.status=CUTSCENE_NONE;this.time=0;this.objects=[];}
 /** CCutsceneMgr::ms_wasCutsceneSkipped, reset when the next cutscene loads. */
 wasSkipped=false;
 /** SET_CUTSCENE_OFFSET and GET_CUTSCENE_OFFSET: where the cutscene is played. */
 readonly offset={x:0,y:0,z:0};
 setOffset(x:number,y:number,z:number){
  requireAsset([x,y,z].every(Number.isFinite),'Invalid cutscene offset.');
  Object.assign(this.offset,{x,y,z});
 }
 /** GET_CUTSCENE_TIME, which a host advances while the cutscene runs. */
 time=0;
 /** CCutsceneMgr::SkipCutscene: a running cutscene the player skips is over, and says so. */
 skip(){if(this.status!==CUTSCENE_RUNNING)return;this.wasSkipped=true;this.finish();}
}
export class ScmSpecialCharacters {
 constructor(private readonly models:ScmModelRequests){}
 stream?:(id:number,name:string)=>ScriptModel|undefined;
 /** The model each slot holds, or nothing where the slot is empty. */
 readonly slots:(string|undefined)[]=Array(TOTAL_SPECIAL_CHARACTERS).fill(undefined);
 private index(slotId:number){
  // The script counts its slots from one and the streamer from nothing, as the loading command's own operand
  // shows: the first special character the script asks for is slot one.
  const index=slotId-1;
  requireAsset(Number.isInteger(index)&&index>=0&&index<TOTAL_SPECIAL_CHARACTERS,'Special character slot out of range.');
  return index;
 }
 load(slotId:number,modelName:string,thread?:object){
  const index=this.index(slotId),id=SPECIAL_MODELS_RESOURCE_ID+index;
  if(this.slots[index]?.toLowerCase()!==modelName.toLowerCase())this.models.discard(id);
  this.slots[index]=modelName;
  const model=this.stream?.(id,modelName);
  if(!model)return;
  this.models.request({id,retain:owner=>model.retain(owner),release:owner=>{
   this.slots[index]=undefined;
   model.release(owner);
  }},thread);
 }
 unload(slotId:number,thread?:object){
  const index=this.index(slotId),id=SPECIAL_MODELS_RESOURCE_ID+index;
  if(thread&&this.models.requested(id))this.models.release(id,thread);
  else {this.models.discard(id);this.slots[index]=undefined;}
 }
 loaded(slotId:number){
  const index=this.index(slotId);
  return this.slots[index]!==undefined&&this.models.ready(SPECIAL_MODELS_RESOURCE_ID+index)!==false;
 }
 at(slotId:number){return this.slots[this.index(slotId)];}
 get count(){return this.slots.filter(Boolean).length;}
}
