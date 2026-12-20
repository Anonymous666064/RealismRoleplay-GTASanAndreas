import {PATH_NODE_SEARCH_BLOCK,type PathArea,type PathNode,type PathNodeBounds} from '../assets/pathNodes';
/* The car path questions the script asks, over the loaded areas (native coordinates):
 * - CPathFind::FindNodeClosestToCoors (SA's unreversed; the iOS executable's, 0x1001ba348): the node with the least
 *   0.3 × (|dx| + |dy| + 3|dz|) + 0.2 × its distance to the nearest of its links (see nodeScore).
 * - FindNthNodeClosestToCoors (iOS 0x1001bbce8): the same search ranked by score, with earlier nodes winning ties.
 * - FindNodeCoorsForScript (gta-reversed 0x4505E0): a node of some width gives a point beside it, across from its
 *   first link, so a car set down there is not on the divider.
 * - FindNodeOrientationForCarPlacement (reVC's): the heading of the node's first link.
 * - FindNodeCoorsForScript for two nodes (0x450780): a point beside the first, headed for the second. */

/** The loaded node a link slot names. */
function linked(areas:ReadonlyMap<number,PathArea>,node:PathNode,slot=0){
 const address=areas.get(node.address.area)?.links[node.baseLink+slot];
 return address?areas.get(address.area)?.nodes[address.node]:undefined;
}

export interface NodeSearch {
 /** PATH_TYPE_VEH or PATH_TYPE_PED. */
 kind:'vehicle'|'pedestrian';
 /** Only a node scoring under this is found. */
 maxDistance:number;
 /** Nodes switched off (SWITCH_ROADS_OFF and the like) are passed over. */
 ignoreDisabled?:boolean;
 /** Boat nodes only, or land nodes only. */
 water?:boolean;
}

const f32=Math.fround;
const squaredLength=(x:number,y:number,z:number)=>f32(f32(f32(x*x)+f32(y*y))+f32(z*z));
/** CCollision::DistToLineSqr (iOS 0x10017fdec): the squared distance from `p` to the segment from `a` to `b`. */
export function distToLineSqr(a:readonly number[],b:readonly number[],p:{x:number;y:number;z:number}){
 const ax=f32(a[0]),ay=f32(a[1]),az=f32(a[2]),bx=f32(b[0]),by=f32(b[1]),bz=f32(b[2]);
 const px=f32(p.x),py=f32(p.y),pz=f32(p.z);
 const vx=f32(bx-ax),vy=f32(by-ay),vz=f32(bz-az),wx=f32(px-ax),wy=f32(py-ay),wz=f32(pz-az);
 const dot=f32(f32(f32(vx*wx)+f32(vy*wy))+f32(vz*wz));
 if(dot<=0)return squaredLength(wx,wy,wz);
 const vv=squaredLength(vx,vy,vz);
 if(dot>=vv)return squaredLength(f32(px-bx),f32(py-by),f32(pz-bz));
 const distance=f32(squaredLength(wx,wy,wz)-f32(f32(dot*dot)/vv));
 return distance<=0?0:distance;
}
/** FindNodeClosestToCoors' score of a node (iOS 0x1001bba4c and 0x1001bb90c): 0.3 × (|dx| + |dy| + 3|dz|), and, only
 * when that alone beats `best`, 0.2 × the distance to the nearest of the node's links (the segments to its loaded
 * linked nodes; 999999.875 squared for none, so a node with no links scores about 200 more). */
export function nodeScore(areas:ReadonlyMap<number,PathArea>,node:PathNode,point:{x:number;y:number;z:number},best:number){
 const f=Math.fround,[x,y,z]=node.position;
 const d=f(f(f(Math.abs(x-point.x)+Math.abs(y-point.y))+f(Math.abs(z-point.z)*3))*.3);
 if(!(d<best))return d;
 let nearest=999999.875;
 for(let i=0;i<node.linkCount;i++){const to=linked(areas,node,i);if(to)nearest=Math.min(nearest,distToLineSqr(node.position,to.position,point));}
 return f(d+f(.2*Math.sqrt(nearest)));
}
/** The node-position term by itself is a lower bound because the link-distance term is nonnegative. */
function blockScore(bounds:PathNodeBounds,point:{x:number;y:number;z:number}){
 const {min,max}=bounds,f=Math.fround;
 const dx=Math.max(min[0]-point.x,point.x-max[0],0),dy=Math.max(min[1]-point.y,point.y-max[1],0),dz=Math.max(min[2]-point.z,point.z-max[2],0);
 return f(f(f(dx+dy)+f(dz*3))*.3);
}
/** FindNthNodeClosestToCoors: the nth (0 the nearest) node of the kind, the score under `maxDistance`. Nothing when
 * fewer than n + 1 qualify. Ties keep the first found (the executable looks in the point's own area first, then in
 * rings of areas round it; here the loaded areas in their order). */
export function findNthNodeClosestToCoors(areas:ReadonlyMap<number,PathArea>,point:{x:number;y:number;z:number},nth:number,search:NodeSearch){
 const index=Math.max(0,Math.ceil(nth));
 if(!Number.isFinite(index))return undefined;
 const {kind,ignoreDisabled,maxDistance}=search,water=!!search.water;
 // A recovery can ask for several ranks in the same frame. Maintain a bounded list in one pass, with no list for the
 // common nearest-node query. Once it fills, only a score strictly below its last entry can change the answer.
 const ranked:{node:PathNode;score:number}[]|undefined=index>0?[]:undefined;
 let nearest:PathNode|undefined,limit=maxDistance;
 for(const area of areas.values())for(let start=0;start<area.nodes.length;start+=PATH_NODE_SEARCH_BLOCK){
  const bounds=area.nodeBounds?.[start/PATH_NODE_SEARCH_BLOCK];
  if(bounds&&blockScore(bounds,point)>=limit)continue;
  for(let i=start,end=Math.min(area.nodes.length,start+PATH_NODE_SEARCH_BLOCK);i<end;i++){
   const node=area.nodes[i];
   if(node.kind!==kind||node.water!==water||ignoreDisabled&&node.switchedOff)continue;
   const score=nodeScore(areas,node,point,limit);
   if(!(score<limit))continue;
   if(!ranked){nearest=node;limit=score;continue;}
   if(ranked.some(entry=>entry.node===node))continue;
   let at=ranked.length;
   while(at>0&&score<ranked[at-1].score)at--;
   ranked.splice(at,0,{node,score});
   if(ranked.length>index+1)ranked.pop();
   if(ranked.length===index+1)limit=ranked[index].score;
  }
 }
 return ranked?ranked[index]?.node:nearest;
}

/** FindNodeCoorsForScript: the node itself, or, for a node with width and links, the point width + 2.7 to the left of
 * the way to its first link, that way turned to face east. */
export function findNodeCoorsForScript(areas:ReadonlyMap<number,PathArea>,node:PathNode){
 const [x,y,z]=node.position;
 const next=node.width&&node.linkCount?linked(areas,node):undefined;
 if(!next)return {x,y,z};
 let dx=next.position[0]-x,dy=next.position[1]-y;const length=Math.hypot(dx,dy);
 if(!length)return {x,y,z};
 dx/=length;dy/=length;
 if(dx<0){dx=-dx;dy=-dy;}
 const offset=node.width+2.7;
 // CVector2D::GetPerpLeft: (-y, x).
 return {x:x-dy*offset,y:y+dx*offset,z};
}

/** FindNodeOrientationForCarPlacement: the heading in degrees (CVector2D::Heading, atan2(-x, y)) of the way to the
 * node's first link, or 0 for a node with none. */
export function findNodeOrientationForCarPlacement(areas:ReadonlyMap<number,PathArea>,node:PathNode){
 const next=node.linkCount?linked(areas,node):undefined;
 if(!next)return 0;
 const dx=next.position[0]-node.position[0],dy=next.position[1]-node.position[1];
 if(!dx&&!dy)return 0;
 return Math.atan2(-dx,dy)*180/Math.PI;
}

/** FindNodeCoorsForScript(a, b): the heading in degrees of the way from a to b, and the point width + 2.7 to the left of
 * that way beside a, or a itself for a node of no width. */
export function findNodeCoorsForScriptBetween(a:PathNode,b:PathNode){
 let dx=b.position[0]-a.position[0],dy=b.position[1]-a.position[1];const length=Math.hypot(dx,dy);
 if(length){dx/=length;dy/=length;}
 const heading=Math.atan2(-dx,dy)*180/Math.PI,[x,y,z]=a.position;
 if(!a.width)return {x,y,z,heading};
 const offset=a.width+2.7;
 return {x:x-dy*offset,y:y+dx*offset,z,heading};
}

/** CPathFind::FindNodePairClosestToCoors (PC 0x44FEE0, unreversed; iOS 0x1001bc604), as GET_CLOSEST_STRAIGHT_ROAD
 * asks it (car nodes, switched-off ones passed over, land only). Over the areas in order, the node with the least
 * |dx| + |dy| + 3|dz| (the search starts at 10000) that has a link to a node passing the same tests, longer than
 * `minDist` in 3D; of that node's links, the last such. Nothing unless the measure is under `maxDist`, which is the
 * reach of the search, not a bound on the link. The heading is the way from the second node to the first across the
 * ground, in degrees, unwrapped (atan2(-dx, dy)). */
export function findNodePairClosestToCoors(areas:ReadonlyMap<number,PathArea>,point:{x:number;y:number;z:number},minDist:number,maxDist:number){
 const f=Math.fround,ok=(n:PathNode)=>n.kind==='vehicle'&&!n.switchedOff&&!n.water;
 let best=10000,first:PathNode|undefined,second:PathNode|undefined;
 for(const key of [...areas.keys()].sort((a,b)=>a-b))for(const node of areas.get(key)!.nodes){
  if(!ok(node))continue;
  const [x,y,z]=node.position,d=f(f(f(Math.abs(x-point.x))+f(Math.abs(y-point.y)))+f(Math.abs(z-point.z)*3));
  if(!(d<best)||node.linkCount===0)continue;
  for(let slot=0;slot<node.linkCount;slot++){
   const other=linked(areas,node,slot);if(!other||!ok(other))continue;
   if(!(f(Math.hypot(x-other.position[0],y-other.position[1],z-other.position[2]))>minDist))continue;
   best=d;first=node;second=other;
  }
 }
 if(!first||!second||!(best<maxDist))return undefined;
 const dx=first.position[0]-second.position[0],dy=first.position[1]-second.position[1];
 return {first,second,heading:f(f(Math.atan2(-dx,dy)*180)/f(Math.PI))};
}
/** GET_CLOSEST_STRAIGHT_ROAD (iOS 0x1001e357c): the pair's FindNodeCoorsForScript points and the heading, and the
 * condition set when one was found; zeros and false when not. */
export function findClosestStraightRoad(areas:ReadonlyMap<number,PathArea>,point:{x:number;y:number;z:number},minDist:number,maxDist:number){
 const pair=findNodePairClosestToCoors(areas,point,minDist,maxDist);
 if(!pair)return undefined;
 const a=findNodeCoorsForScript(areas,pair.first),b=findNodeCoorsForScript(areas,pair.second);
 return {node1X:a.x,node1Y:a.y,node1Z:a.z,node2X:b.x,node2Y:b.y,node2Z:b.z,angle:pair.heading};
}

