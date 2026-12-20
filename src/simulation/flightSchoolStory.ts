import type {FlightSchoolGraduation} from '../assets/scmFlightSchool';
import {nativePickupCoordinate} from '../assets/nativePickupPosition';
import {BLIP_CONTACT_POINT,BLIP_DISPLAY_BOTH} from '../engine/ScmRadar';
import type {ScmRuntime} from '../engine/ScmRuntime';

export interface FlightSchoolStoryProgress {stage:number;hasStoryMarker:boolean}

export function parseFlightSchoolStory(raw:unknown):FlightSchoolStoryProgress|undefined {
 if(!raw||typeof raw!=='object')return undefined;
 const {stage,hasStoryMarker}=raw as Partial<FlightSchoolStoryProgress>;
 if(typeof stage!=='number'||!Number.isInteger(stage)||stage<1||stage>32||typeof hasStoryMarker!=='boolean')return undefined;
 return {stage,hasStoryMarker};
}

/** The final score is written before the results close. The pass stat and country counter change together when
 * DESERT5 actually finishes. Only that state carries the graduate's route into a new script session. */
export function bindFlightSchoolStory(runtime:ScmRuntime,view:DataView,layout:FlightSchoolGraduation,saved?:FlightSchoolStoryProgress,restoreRevenue=true){
 const {stats,radar,pickups}=runtime.game;
 const {completedGlobal,completedStat,stageGlobal,firstStage,finalStage,schoolMarker,storyMarker,storyThread,lastContact,completion}=layout;
 const restoreMarker=(marker:FlightSchoolGraduation['schoolMarker'],visible:boolean)=>{
  radar.clearBlip(view.getUint32(marker.handle,true));
  let handle=-1;
  if(visible){
   const [x,y,z]=marker.position.map(address=>view.getFloat32(address,true));
   handle=marker.shortRange?radar.setShortRangeCoordBlip(BLIP_CONTACT_POINT,{x,y,z},BLIP_DISPLAY_BOTH):
    radar.setCoordBlip(BLIP_CONTACT_POINT,{x,y,z},BLIP_DISPLAY_BOTH);
   radar.setSprite(handle,view.getInt32(marker.sprite,true));
  }
  view.setInt32(marker.handle,handle,true);
 };
 if(saved&&saved.stage>=firstStage&&saved.stage<=finalStage){
  view.setInt32(completedGlobal,1,true);
  view.setInt32(stageGlobal,saved.stage,true);
  stats.set(completedStat,1);
  restoreMarker(schoolMarker,true);
  restoreMarker(storyMarker,saved.stage<finalStage&&saved.hasStoryMarker);
  if(saved.stage===finalStage&&completion){
   const {jetpack,revenue}=completion;
   stats.set(completion.completedStat,1);
   view.setInt32(revenue.amountGlobal,revenue.amount,true);
   const x=nativePickupCoordinate(jetpack.position.x),y=nativePickupCoordinate(jetpack.position.y),z=nativePickupCoordinate(jetpack.position.z);
   if(!pickups.all.some(p=>p.model===jetpack.model&&p.type===jetpack.type&&p.position.x===x&&p.position.y===y&&p.position.z===z)){
    pickups.createPickup(jetpack.model,jetpack.type,jetpack.position);
   }
   if(restoreRevenue&&!pickups.at(view.getInt32(revenue.handleGlobal,true))){
    const handle=pickups.createProtectionPickup(revenue.position,revenue.amount,revenue.amount);
    view.setInt32(revenue.handleGlobal,handle,true);
   }
  }
  if(lastContact){
   const answered=saved.stage>lastContact.stage||saved.stage===lastContact.stage&&saved.hasStoryMarker;
   view.setInt32(lastContact.unlockedGlobal,Number(answered),true);
   // The phone thread continues beyond the last desert mission. Its own conditions retire it after the later calls.
   if(!runtime.active.some(({thread})=>thread.name==='MOB_VEG'||thread.ip===lastContact.phoneThread)){
    runtime.start(lastContact.phoneThread);
   }
  }
 }
 // The country thread is already active at the airstrip purchase. Keep it listening while the player trains
 // so the new mission can start in the same session as graduation.
 const stage=view.getInt32(stageGlobal,true);
 if(stage>=firstStage-1&&stage<finalStage&&!runtime.active.some(({thread})=>thread.name==='DESERT'))runtime.start(storyThread);
 return ():FlightSchoolStoryProgress|undefined=>{
  const stage=view.getInt32(stageGlobal,true);
  if(stage<firstStage||stage>finalStage||view.getInt32(completedGlobal,true)!==1||stats.get(completedStat)!==1)return undefined;
  const hasStoryMarker=stage<finalStage&&radar.index(view.getUint32(storyMarker.handle,true))>=0;
  return {stage,hasStoryMarker};
 };
}
