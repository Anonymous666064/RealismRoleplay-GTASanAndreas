import type {ScenePart} from '../assets/scene';
import {placedEntityKind,type ObjectDataRecord} from '../assets/objectData';
import {nativeDistanceFromPlanar,nativePlanarDistanceSquared} from './nativeObjectSearch';
import {readTextPlacementRow} from './nativeMapVisibility';
type Point={x:number;y:number;z:number};
export interface BuildingSwapCandidate {key:string;model:string;modelId:number;position:Point;format:'text'|'binary'}
const MAX_TRACKED_BUILDING_SWAPS=25;
type SavedBuildingRow=readonly [sourceName:string,row:number,original:string,current:string];
export interface SavedBuildingSwaps {datasetIdentity:string;rows:readonly SavedBuildingRow[]}
const placementKey=(source:string,format:'text'|'binary',row:number)=>JSON.stringify([source.toLowerCase(),format,row]);
export function buildingPlacementKey(part:ScenePart,index:number){const ref=part.sourceRefs?.[index];return ref?placementKey(ref.sourceName,ref.format,ref.index):undefined;}

function readBuildingModelName(value:unknown){
 return typeof value==='string'&&/^[^/\\\s\x00-\x1f]{1,64}$/.test(value)?value.toLowerCase():undefined;
}
export function readSavedBuildingSwaps(value:unknown):SavedBuildingSwaps|undefined{
 if(typeof value!=='object'||value===null)return;
 const {datasetIdentity,rows}=value as Partial<SavedBuildingSwaps>;
 if(typeof datasetIdentity!=='string'||!datasetIdentity.startsWith('static-world:')||datasetIdentity.length>256||
  !Array.isArray(rows)||rows.length>MAX_TRACKED_BUILDING_SWAPS)return;
 const valid:SavedBuildingRow[]=[],seen=new Set<string>();
 for(const entry of rows){
  if(!Array.isArray(entry)||entry.length!==4)return;
  const row=readTextPlacementRow(entry[0],entry[1]),original=readBuildingModelName(entry[2]),current=readBuildingModelName(entry[3]);
  if(!row||!original||!current||original===current)return;
  const key=placementKey(row[0],'text',row[1]);if(seen.has(key))return;
  seen.add(key);valid.push([...row,original,current]);
 }
 return {datasetIdentity,rows:valid};
}
/** CWorld::FindObjectsOfTypeInRange's building-only, 2D first-sixteen buffer, followed by the handler's 3D nearest.
 * Candidate iteration is the loaded placement order; native repeat-sector ordering remains an integration limit. */
export function closestBuildingForSwap(candidates:Iterable<BuildingSwapCandidate>,point:Point,radius:number,model:number|string){
 const f=Math.fround,r=f(radius),r2=f(r*r);let count=0,best:BuildingSwapCandidate|undefined,distance=f(r+r);
 for(const c of candidates){
  if(typeof model==='number'?c.modelId!==model:c.model.toLowerCase()!==model.toLowerCase())continue;
  const planar=nativePlanarDistanceSquared(c.position,point);if(!(planar<r2))continue;
  if(count++>=16)break;
  const d=nativeDistanceFromPlanar(planar,c.position.z,point.z);if(d<distance){best=c;distance=d;}
 }
 return best;
}
export function sceneBuildings(parts:readonly ScenePart[],definitions?:ReadonlyMap<string,ObjectDataRecord>):BuildingSwapCandidate[]{
 const out:BuildingSwapCandidate[]=[];
 for(const part of parts){if((part.nativeEntityKind??placedEntityKind(part.name,definitions))!=='building')continue;
  part.placements.forEach((p,i)=>{const key=buildingPlacementKey(part,i),ref=part.sourceRefs?.[i];if(key&&ref)out.push({key,model:part.name,modelId:p.modelId,position:{x:p.position[0],y:p.position[1],z:p.position[2]},format:ref.format});});
 }
 return out;
}
/** Split out each changed placement while preserving source/LOD identity and the modelling matrix.
 * Geometry and collision come from the replacement model; the entity remains a CBuilding. */
export function replaceSceneBuildingModels(parts:readonly ScenePart[],replacements:ReadonlyMap<string,ScenePart>):ScenePart[]{
 const out:ScenePart[]=[],changed:ScenePart[]=[];
 for(const part of parts){const keep:number[]=[];
  part.placements.forEach((p,i)=>{
   const key=buildingPlacementKey(part,i),target=key&&replacements.get(key);
   if(!target||target.name.toLowerCase()===part.name.toLowerCase()){keep.push(i);return;}
   changed.push({...target,resident:false,nativeEntityKind:'building',placements:[{...p,modelId:target.definition?.id??p.modelId,modelName:target.name}],sourceRefs:part.sourceRefs&&[part.sourceRefs[i]],sourceIndices:part.sourceIndices&&[part.sourceIndices[i]],placementFormat:part.placementFormat});
  });
  if(keep.length===part.placements.length)out.push(part);
  else if(keep.length)out.push({...part,placements:keep.map(i=>part.placements[i]),sourceRefs:part.sourceRefs&&keep.map(i=>part.sourceRefs![i]),sourceIndices:part.sourceIndices&&keep.map(i=>part.sourceIndices![i])});
 }
 return [...out,...changed];
}
/** A live model override is separate from the native 25-slot swap ledger used by undo/save.
 * Streamed binary IPL entities lose their live override when their placement leaves the loaded window. */
export class NativeBuildingSwaps {
 private live=new Map<string,{part:ScenePart;format:'text'|'binary'}>();
 private ledger=new Map<string,{original:string;current:string}>();
 stage(candidate:BuildingSwapCandidate,target:ScenePart){
  const oldLive=this.live.get(candidate.key),oldLedger=this.ledger.get(candidate.key),next={part:target,format:candidate.format};
  this.live.set(candidate.key,next);
  if(candidate.format==='text'){
   if(oldLedger){if(target.name.toLowerCase()===oldLedger.original)this.ledger.delete(candidate.key);else this.ledger.set(candidate.key,{...oldLedger,current:target.name.toLowerCase()});}
   else if(this.ledger.size<MAX_TRACKED_BUILDING_SWAPS&&candidate.model.toLowerCase()!==target.name.toLowerCase())this.ledger.set(candidate.key,{original:candidate.model.toLowerCase(),current:target.name.toLowerCase()});
  }
  return ()=>{if(oldLive)this.live.set(candidate.key,oldLive);else this.live.delete(candidate.key);if(oldLedger)this.ledger.set(candidate.key,oldLedger);else this.ledger.delete(candidate.key);};
 }
 apply(parts:ScenePart[]){
  if(!this.live.size)return parts;
  return replaceSceneBuildingModels(parts,new Map([...this.live].map(([key,v])=>[key,v.part])));
 }
 /** Retire streamed entities only after a window commits, so a failed prebuild cannot undo a live swap. */
 windowInstalled(parts:readonly ScenePart[]){
  const absent=new Set([...this.live].filter(([,value])=>value.format==='binary').map(([key])=>key));
  if(!absent.size)return;
  for(const part of parts)for(const ref of part.sourceRefs??[])if(ref.format==='binary'){
   absent.delete(placementKey(ref.sourceName,ref.format,ref.index));if(!absent.size)return;
  }
  for(const key of absent)this.live.delete(key);
 }
 save(datasetIdentity:string):SavedBuildingSwaps{
  const rows:SavedBuildingRow[]=[];
  for(const [key,{original,current}] of this.ledger){
   const [source,,row]=JSON.parse(key) as [string,'text',number];
   rows.push([source,row,original,current]);
  }
  return {datasetIdentity,rows};
 }
 restore(rows:readonly SavedBuildingRow[],resolve:(...row:SavedBuildingRow)=>ScenePart|undefined){
  for(const row of rows){
   const key=placementKey(row[0],'text',row[1]),part=resolve(...row);
   if(!part)continue;
   this.live.set(key,{part,format:'text'});
   this.ledger.set(key,{original:row[2],current:row[3]});
  }
 }
 snapshot(){return {live:this.live.size,tracked:[...this.ledger].map(([key,v])=>({key,...v}))};}
}
