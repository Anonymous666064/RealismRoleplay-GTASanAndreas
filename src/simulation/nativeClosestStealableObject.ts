import {nativeDistanceFromPlanar,nativePlanarDistanceSquared,repeatObjectSectorSearch,type ObjectSectorBounds} from './nativeObjectSearch';

type Point={x:number;y:number;z:number};
export interface StealableCandidate {handle?:number;position:Point;stealable?:boolean;bounds?:ObjectSectorBounds}
type OrderedCandidate={object:StealableCandidate;planar:number;x:number;y:number;insertion:number};
const compare=(a:OrderedCandidate,b:OrderedCandidate)=>a.y-b.y||a.x-b.x||b.insertion-a.insertion;
const f=Math.fround;

/** iOS GET_CLOSEST_STEALABLE_OBJECT (0x1001fd6dc), with FindObjectsInRange's
 * 16-entry buffer in repeat-sector list order. Unhandled map objects consume slots. */
export function closestStealableObject<T extends StealableCandidate>(objects:Iterable<T>,point:Point,radius:number,boundsOf?:(object:T)=>ObjectSectorBounds|undefined):number{
 const r=f(radius);
 if(!(r>0)||!Number.isFinite(r))return -1;
 const radiusSq=f(r*r),sectorAt=repeatObjectSectorSearch(point,r),matches:OrderedCandidate[]=[];
 let insertion=0;
 for(const object of objects){
  insertion++;
  const planar=nativePlanarDistanceSquared(object.position,point);
  if(!(planar<radiusSq))continue;
  const sector=sectorAt(object.position,boundsOf?.(object)??object.bounds);
  if(!sector)continue;
  const match={object,planar,...sector,insertion};
  // Keep only the slots that native FindObjectsInRange could have written.
  if(matches.length===16&&compare(match,matches[15])>=0)continue;
  let i=Math.min(matches.length,15);
  while(i>0&&compare(match,matches[i-1])<0){matches[i]=matches[i-1];i--;}
  matches[i]=match;
 }
 let best=-1,bestDistance=f(r+r);
 for(const {object,planar} of matches){
  if(!object.stealable||object.handle===undefined)continue;
  const distance=nativeDistanceFromPlanar(planar,object.position.z,point.z);
  if(distance<bestDistance){best=object.handle;bestDistance=distance;}
 }
 return best;
}

/** CPlayerInfo::FindObjectToSteal (iOS 0x100255bb8) leaves the final qualifying object
 * in its output register. The 1000-unit secondary score threshold is non-binding within
 * its 1.5-unit sphere. The browser supplies an upright ped forward basis. */
export function findLiftableObjectAhead<T extends StealableCandidate>(objects:Iterable<T>,position:Point,forward:Point,boundsOf?:(object:T)=>ObjectSectorBounds|undefined):T|undefined{
 const offset=(v:number)=>f(f(f(v)*.5)*1.5);
 const point={x:f(f(position.x)+offset(forward.x)),y:f(f(position.y)+offset(forward.y)),z:f(f(position.z)+offset(forward.z))};
 const sectorAt=repeatObjectSectorSearch(point,1.5,true);
 let best:T|undefined,bestSector:{x:number;y:number}|undefined;
 for(const object of objects){
  if(!object.stealable)continue;
  const planar=nativePlanarDistanceSquared(object.position,point),dz=f(f(object.position.z)-point.z);
  if(!(f(planar+f(dz*dz))<2.25))continue;
  const sector=sectorAt(object.position,boundsOf?.(object)??object.bounds);
  if(!sector||bestSector&&(sector.y<bestSector.y||sector.y===bestSector.y&&sector.x<=bestSector.x))continue;
  // Each list is newest first. When the last sector ties, the earliest insertion wins.
  best=object;bestSector=sector;
 }
 return best;
}
