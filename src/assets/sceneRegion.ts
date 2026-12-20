import {inArea} from '../engine/areaCode';
import {Box3,Vector3} from 'three';
import {placementMatrix} from './placement';
import type {ColModel} from './col';
import { requireAsset } from './binary';
import type { IplInstance } from './ipl';
import type { PlacementRef } from './scenePlacements';
import type {IdeAssociation} from './ide';
import {SCENE_DIRECTION_FAR_CLIP,sceneDirectionSectors,type SceneDirection} from './sceneDirection';
interface SceneView {x:number;y:number;radius:number;lodRadius?:number}
type SceneRow = {placement:IplInstance;ref:PlacementRef};
export interface SceneRegion extends SceneView { includeCollisionBounds?:boolean;
  /** CGame::currArea to stream; 0, the outside world, when absent. */
  interior?:number;
  /** Standalone IPLs requested by the game's script for this window. */
  scriptIpls?:readonly string[];
  /** The extra scene around a script camera, streamed alongside the player's terrain. */
  scriptView?:SceneView&{direction?:SceneDirection}; }
export {inArea} from '../engine/areaCode';
/** A placement's collision bounds transformed to the world, as the renderer-space XZ rectangle a region test needs.
 * District placements are parsed once and shared by every window, so this is computed once per placement and bounds
 * (and again if the placement is moved). */
const footprints=new WeakMap<IplInstance,{bounds:ColModel['bounds'];pose:readonly number[];minX:number;minZ:number;maxX:number;maxZ:number}>();
const validLodRadius=({radius,lodRadius}:SceneView)=>lodRadius===undefined||Number.isFinite(lodRadius)&&lodRadius>=radius&&lodRadius<=3000;
function placementReach({radius,lodRadius}:SceneView,drawDistance:number|undefined){
  return lodRadius!==undefined&&drawDistance!==undefined?Math.max(radius,Math.min(lodRadius,drawDistance+radius*.4+40)):radius;
}
export function placementCollisionFootprint(p:IplInstance,bounds:ColModel['bounds']){
  const {position,rotation}=p,cached=footprints.get(p);
  if(cached&&cached.bounds===bounds){
    const pose=cached.pose;
    if(pose[0]===position[0]&&pose[1]===position[1]&&pose[2]===position[2]&&
       pose[3]===rotation[0]&&pose[4]===rotation[1]&&pose[5]===rotation[2]&&pose[6]===rotation[3])return cached;
  }
  const box=new Box3(new Vector3(...bounds.min),new Vector3(...bounds.max)).applyMatrix4(placementMatrix(p));
  const out={bounds,pose:[...position,...rotation],minX:box.min.x,minZ:box.min.z,maxX:box.max.x,maxZ:box.max.z};footprints.set(p,out);return out;
}
function footprintDistance(view:SceneView,box:ReturnType<typeof placementCollisionFootprint>){
  const x=Math.max(box.minX,Math.min(view.x,box.maxX)),z=Math.max(box.minZ,Math.min(-view.y,box.maxZ));
  return Math.hypot(x-view.x,z+view.y);
}
/** Select scene rows and collect those that need full texture mips. Both selections follow LOD links in `byKey`. */
export function selectSceneRegion(rows: SceneRow[], interior:number, region?:SceneRegion,boundsFor?:(placement:IplInstance)=>ColModel['bounds']|undefined,distantFor?:(placement:IplInstance)=>number|undefined,byKey?:ReadonlyMap<string,SceneRow>,definitionFor?:(placement:IplInstance)=>IdeAssociation|undefined) {
  if (!region) {
    const selected=rows.filter(row=>inArea(row.placement.interior,interior));
    return {selected,nearby:selected};
  }
  requireAsset([region.x,region.y,region.radius].every(Number.isFinite) && Math.abs(region.x)<=1e7 && Math.abs(region.y)<=1e7 && region.radius>0 && region.radius<=1e7, 'Invalid scene region.');
  requireAsset(validLodRadius(region),'Invalid distant scene radius.');
  const scriptView=region.scriptView;
  requireAsset(!scriptView||[scriptView.x,scriptView.y,scriptView.radius].every(Number.isFinite)&&scriptView.radius>0&&scriptView.radius<=3000&&validLodRadius(scriptView),'Invalid script scene region.');
  const direction=scriptView?.direction,scanned=scriptView&&sceneDirectionSectors(scriptView);
  const key=(ref:{namespace:string;index:number})=>`${ref.namespace}:${ref.index}`;
  const lookup=byKey??new Map(rows.map(row=>[key(row.ref),row]));
  // Rows are tracked by identity: a key string per row of every district cost more than the test itself.
  const selected=new Set<SceneRow>(),nearby=new Set<SceneRow>();
  const addWithLods=(row:SceneRow,membership:Set<SceneRow>)=>{
    let current:SceneRow|undefined=row;
    while(current&&inArea(current.placement.interior,interior)&&!membership.has(current)){
      membership.add(current);
      current=current.ref.lodTarget?lookup.get(key(current.ref.lodTarget)):undefined;
    }
  };
  for (const row of rows) {
    const p=row.placement;
    if(!inArea(p.interior,interior))continue;
    const distantRange=distantFor?.(p);
    const radius=placementReach(region,distantRange),scriptRadius=scriptView?placementReach(scriptView,distantRange):0;
    const distance=Math.hypot(p.position[0]-region.x,p.position[1]-region.y);
    const scriptDistance=scriptView?Math.hypot(p.position[0]-scriptView.x,p.position[1]-scriptView.y):Infinity;
    let inside=distance<=radius||scriptDistance<=scriptRadius;
    let fullTextures=distance<=region.radius||!!scriptView&&scriptDistance<=scriptView.radius;
    let box:ReturnType<typeof placementCollisionFootprint>|undefined;
    if(!fullTextures&&region.includeCollisionBounds){
      const bounds=boundsFor?.(p);
      if(bounds){
        box=placementCollisionFootprint(p,bounds);
        const playerBoundsDistance=footprintDistance(region,box);
        const scriptBoundsDistance=scriptView?footprintDistance(scriptView,box):Infinity;
        inside=inside||playerBoundsDistance<=radius||scriptBoundsDistance<=scriptRadius;
        fullTextures=playerBoundsDistance<=region.radius||!!scriptView&&scriptBoundsDistance<=scriptView.radius;
      }
    }
    if(fullTextures)addWithLods(row,nearby);
    if(!inside){
      // The direction scan supplements regular objects; linked LODs join through the same ancestry as the circles.
      if(!direction||!scanned||distantRange!==undefined||
         !(scanned(p.position[0],p.position[1])||box&&scanned(box.minX,-box.maxZ,box.maxX,-box.minZ)))continue;
      const definition=definitionFor?.(p),distance=Math.hypot(p.position[0]-scriptView.x,p.position[1]-scriptView.y,p.position[2]-direction.height);
      const {timeOn,timeOff}=definition??{};
      if(timeOn!==undefined&&timeOff!==undefined&&!(timeOn>timeOff?direction.hour>=timeOn||direction.hour<timeOff:
         direction.hour>=timeOn&&direction.hour<timeOff))continue;
      if(distance>SCENE_DIRECTION_FAR_CLIP+(boundsFor?.(p)?.radius??0)||
         definition?.drawDistance!==undefined&&distance>=definition.drawDistance*direction.lodMultiplier)continue;
    }
    addWithLods(row,selected);
  }
  return {selected:rows.filter(row=>selected.has(row)),nearby};
}
