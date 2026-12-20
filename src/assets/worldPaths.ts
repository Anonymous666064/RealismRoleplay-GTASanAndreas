import type {openStaticWorld} from './staticWorldArchive';
import {readImgEntry} from './img';
import {readPathNodes,type PathArea} from './pathNodes';

/** Every path loader's loaded areas, so CPathFind's switches reach all of them (each of the browser's systems keeps
 * its own neighbourhood of areas where the original has one CPathFind). */
export const pathAreaMaps=new Set<Map<number,PathArea>>();
/** LoadPathFindData's end, which the host sets: the stored switches onto an area just loaded. */
export const pathAreaLoaded:{hook?:(areas:ReadonlyMap<number,PathArea>,areaId:number)=>void}={};
type PathFocus={x:number;z:number};
const gridIndex=(coordinate:number)=>Math.floor((coordinate+3000)/750);
const MISSION_PATH_RADIUS=300;
/** The path rectangle tested before physics steering rejoins after losing a navigation record (iOS 0x10019863c). */
export function roadRecoveryAreasLoaded(areas:ReadonlyMap<number,PathArea>,x:number,z:number){
 const f=Math.fround,index=(v:number)=>Math.min(7,Math.max(0,Math.trunc(f(f(v+3000)/750))));
 const px=f(x),py=f(-z),right=index(f(px+270)),top=index(f(py+270));
 for(let row=index(f(py-270));row<=top;row++){
  for(let column=index(f(px-270));column<=right;column++)if(!areas.has(row*8+column))return false;
 }
 return true;
}
function markAreas(ids:Set<number>,left:number,bottom:number,right:number,top:number){
 for(let row=Math.max(0,bottom);row<=Math.min(7,top);row++){
  for(let column=Math.max(0,left);column<=Math.min(7,right);column++)ids.add(row*8+column);
 }
}

/** Lazy exterior paths around the player and the mission vehicles requested by the script host. */
export function worldPaths(source:Pick<Awaited<ReturnType<typeof openStaticWorld>>,'file'|'entry'>){
 const areas=new Map<number,PathArea>();pathAreaMaps.add(areas);
 const pending=new Map<number,Promise<PathArea>>();
 const readArea=(id:number)=>{
  const loaded=areas.get(id);if(loaded)return Promise.resolve(loaded);
  let load=pending.get(id);
  if(!load){
   const entry=source.entry(`nodes${id}.dat`);
   if(!entry)return undefined;
   load=readImgEntry(source.file,entry).then(bytes=>readPathNodes(bytes,id)).finally(()=>pending.delete(id));
   pending.set(id,load);
  }
  return load;
 };
 let latest:Set<number>|undefined;
 return {areas,hasArea(x:number,z:number){
  const column=gridIndex(x),row=gridIndex(-z);
  return column>=0&&column<8&&row>=0&&row<8&&areas.has(row*8+column);
 },async readAreasNear(x:number,z:number,radius:number){
  // A placement query can target a street outside the current traffic neighbourhood during a doorway transfer.
  const needed=new Set<number>();
  markAreas(needed,gridIndex(x-radius),gridIndex(-z-radius),gridIndex(x+radius),gridIndex(-z+radius));
  const results=await Promise.all([...needed].map(readArea));
  return results.filter((area):area is PathArea=>area!==undefined);
 },async loadAround(x:number,z:number,missionVehicles:readonly PathFocus[]=[]){
  const needed=new Set<number>(),column=gridIndex(x),row=gridIndex(-z);
  markAreas(needed,column-1,row-1,column+1,row+1);
  // CPathFind::UpdateStreaming marks a 300-unit rectangle around each ground-based mission vehicle.
  for(const {x,z} of missionVehicles)markAreas(needed,gridIndex(x-MISSION_PATH_RADIUS),gridIndex(-z-MISSION_PATH_RADIUS),
   gridIndex(x+MISSION_PATH_RADIUS),gridIndex(-z+MISSION_PATH_RADIUS));
  latest=needed;
  for(const id of needed){
   if(areas.has(id))continue;
   const load=readArea(id);if(!load)continue;
   const area=await load;
   if(latest!==needed)return;
   areas.set(id,area);pathAreaLoaded.hook?.(areas,id);
  }
  for(const id of areas.keys())if(!needed.has(id))areas.delete(id);
 }};
}
