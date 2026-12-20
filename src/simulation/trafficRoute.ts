import {pathDirection} from '../assets/pathDirection';
import {PATH_NODE_SEARCH_BLOCK,type PathAddress,type PathArea,type PathNode,type NavigationNode} from '../assets/pathNodes';
import {oneWayLaneOffset,type TravelLink} from '../vehicle/nativeCarCtrl';
import {resolveSignalNavigation} from '../world/nativeSignalStop';
import {distToLineSqr,findNthNodeClosestToCoors} from './nativeScriptCarNodes';
export interface TrafficLink {from:PathNode;to:PathNode;navigation:NavigationNode;navigationAddress:PathAddress;start:{x:number;z:number};end:{x:number;z:number};length:number;dx:number;dz:number;
 /** Autopilot's incoming link when the browser uses a loaded segment for physical support. */
 approachReference?:{from:PathAddress;navigationAddress:PathAddress|null;travelSign:1|-1};
}
const roadNodeAllowed=(node:PathNode,closed:boolean)=>node.kind==='vehicle'&&!node.water&&(closed||!node.switchedOff&&!node.dontWander);
/** `closed` also admits switched-off and don't-wander nodes, which only keep random traffic out (mission cars still use them). */
export function trafficLinks(areas:ReadonlyMap<number,PathArea>,from:PathNode,closed=false):TrafficLink[]{
 const area=areas.get(from.address.area);if(!area)return [];
 if(!roadNodeAllowed(from,closed))return [];
 const links:TrafficLink[]=[];
 for(let slot=from.baseLink;slot<from.baseLink+from.linkCount;slot++){
  const link=trafficLinkAt(areas,area,slot,from,closed);
  if(link)links.push(link);
 }
 return links;
}
/** Random driving walks the full native neighbour list and skips unavailable links as it reaches them. */
export function trafficJunctionLinks(areas:ReadonlyMap<number,PathArea>,from:PathNode){
 const area=areas.get(from.address.area);
 if(!area||!roadNodeAllowed(from,true))return [];
 return Array.from({length:from.linkCount},(_,i)=>trafficLinkAt(areas,area,from.baseLink+i,from,true));
}
function trafficLinkAt(areas:ReadonlyMap<number,PathArea>,area:PathArea,slot:number,from:PathNode,closed:boolean){
 const address=area.links[slot],to=address&&areas.get(address.area)?.nodes[address.node],ref=area.navigationLinks[slot],navigation=ref&&areas.get(ref.area)?.navigation[ref.node];
 // Mission cars may also drive against one-way lanes, keeping to the road centre.
 if(!to||!roadNodeAllowed(to,closed)||!ref||!navigation||!closed&&!pathDirection(from.address,to.address,navigation).lanes)return;
 // The native search charges link length alone, including short or steep roads such as the Glen Park flood channel
 // ramps used in INTRO1. A link with no planar length cannot supply a travel direction.
 const length=Math.hypot(to.position[0]-from.position[0],to.position[1]-from.position[1]);if(length<1e-3)return;
 return makeTrafficLink(from,to,navigation,ref,length);
}
function makeTrafficLink(from:PathNode,to:PathNode,navigation:NavigationNode,navigationAddress:PathAddress,length:number):TrafficLink{
 const dx=(to.position[0]-from.position[0])/length,dz=-(to.position[1]-from.position[1])/length;
 // Browser policy: innermost right-hand lane, centered within a one-way carriageway.
 const direction=pathDirection(from.address,to.address,navigation),offset=!direction.lanes?0:direction.reverseLanes?1.6:-(direction.lanes-1)*1.6;
 const point=(n:PathNode)=>({x:n.position[0]-dz*offset,z:-n.position[1]+dx*offset});
 return {from,to,navigation,navigationAddress,start:point(from),end:point(to),length,dx,dz};
}
const f=Math.fround;
const planarLength=(x:number,y:number)=>f(Math.sqrt(f(f(x*x)+f(y*y))));
const heightWeightedDistance=(x:number,y:number,z:number)=>f(f(Math.abs(x)+Math.abs(y))+f(Math.abs(z)*3));
/** CPathFind::FindNodeClosestToCoorsFavourDirection (iOS 0x1001bc488) scans the vehicle nodes in area order.
 * A node behind the vehicle can cost up to 40 more than its height-weighted distance. */
export function findNodeClosestToCoorsFavourDirection(areas:ReadonlyMap<number,PathArea>,position:{x:number;y:number;z:number},forward:{x:number;y:number}){
 const px=f(position.x),py=f(position.y),pz=f(position.z),x=f(forward.x),y=f(forward.y);
 const length=planarLength(x,y),fx=length?f(x/length):1,fy=length?f(y/length):y;
 let best:PathNode|undefined,score=10000;
 // 64 map areas and eight interior slots in CPathFind's node table.
 for(let id=0;id<72;id++){
  const area=areas.get(id);if(!area)continue;
  for(let start=0;start<area.vehicleCount;start+=PATH_NODE_SEARCH_BLOCK){
   const bounds=area.nodeBounds?.[start/PATH_NODE_SEARCH_BLOCK];
   if(bounds){
    const {min,max}=bounds;
    const dx=f(Math.max(min[0]-px,px-max[0],0)),dy=f(Math.max(min[1]-py,py-max[1],0)),dz=f(Math.max(min[2]-pz,pz-max[2],0));
    if(heightWeightedDistance(dx,dy,dz)>=score)continue;
   }
   const end=Math.min(area.vehicleCount,start+PATH_NODE_SEARCH_BLOCK);
   for(let i=start;i<end;i++){
    const node=area.nodes[i],p=node.position;
    const dx=f(f(p[0])-px),dy=f(f(p[1])-py),dz=f(f(p[2])-pz),base=heightWeightedDistance(dx,dy,dz);
    if(base>=score)continue;
    const length=planarLength(dx,dy),nx=length?f(dx/length):1,ny=length?f(dy/length):dy;
    const dot=f(f(fx*nx)+f(fy*ny)),penalty=f(f(dot-1)*-20),total=f(base+penalty);
    if(total<score){best=node;score=total;}
   }
  }
 }
 return best;
}
function roadJoinLink(areas:ReadonlyMap<number,PathArea>,area:PathArea,slot:number,from:PathNode,to:PathNode){
 const ref=area.navigationLinks[slot],navigation=ref&&areas.get(ref.area)?.navigation[ref.node];
 if(!ref||!navigation)return;
 const length=Math.hypot(to.position[0]-from.position[0],to.position[1]-from.position[1]);
 if(length>=1e-3)return makeTrafficLink(from,to,navigation,ref,length);
}
/** CCarCtrl::JoinCarWithRoadSystem (iOS 0x100192244) picks the closest loaded neighbour, then orders the pair by
 * the car's heading. The returned link is the staged next link. trafficApproachLink resolves the current link. */
export function joinCarWithRoadSystem(areas:ReadonlyMap<number,PathArea>,position:{x:number;y:number;z:number},forward:{x:number;y:number}):TrafficLink|undefined{
 const node=findNodeClosestToCoorsFavourDirection(areas,position,forward);if(!node)return undefined;
 const area=areas.get(node.address.area)!;
 let nearest:PathNode|undefined,limit=999999.875;
 for(let slot=node.baseLink;slot<node.baseLink+node.linkCount;slot++){
  const address=area.links[slot],other=address&&areas.get(address.area)?.nodes[address.node];
  if(!other)continue;
  const distance=planarLength(f(other.position[0]-node.position[0]),f(other.position[1]-node.position[1]));
  if(distance<limit){nearest=other;limit=distance;}
 }
 if(!nearest)return;
 const dx=f(node.position[0]-nearest.position[0]),dy=f(node.position[1]-nearest.position[1]),x=f(forward.x),y=f(forward.y);
 const dot=f(f(dx*(x===0&&y===0?1:x))+f(dy*y));
 const [from,to]=dot<0?[node,nearest]:[nearest,node],fromArea=areas.get(from.address.area)!;
 return roadJoinLink(areas,fromArea,roadSlot(fromArea,from,to.address),from,to);
}
/** Pursuit route from a known link to the nearest goal node, weighted by height when supplied. */
export function findTrafficRoute(areas:ReadonlyMap<number,PathArea>,start:PathNode,goal:{x:number;y?:number;z:number},maxExpanded=Infinity,closedRoads=true):TrafficLink[]|undefined{
 if(goal.y!==undefined&&closedRoads){
  const target=findNthNodeClosestToCoors(areas,{x:goal.x,y:-goal.z,z:goal.y},0,{kind:'vehicle',maxDistance:999999.875});
  return target&&routeBetween(areas,start,target,maxExpanded,true);
 }
 let target:PathNode|undefined,best=Infinity;
 for(const area of areas.values())for(const node of area.nodes){if(node.kind!=='vehicle'||node.water||!closedRoads&&(node.switchedOff||node.dontWander)||!node.linkCount)continue;const d=Math.abs(node.position[0]-goal.x)+Math.abs(-node.position[1]-goal.z)+(goal.y===undefined?0:3*Math.abs(node.position[2]-goal.y));if(d<best){best=d;target=node;}}
 return target&&routeBetween(areas,start,target,maxExpanded,closedRoads);
}
/** PickNextNodeToChaseCar in the countryside or desert (iOS 0x100196c48): the destination must score under 50
 * and the byte cost of its route may be at most three times the planar distance from the car to the target. */
export function findRuralChaseRoute(areas:ReadonlyMap<number,PathArea>,start:PathNode,position:{x:number;y:number},goal:{x:number;y:number;z:number}){
 const target=findNthNodeClosestToCoors(areas,goal,0,{kind:'vehicle',maxDistance:50});
 const route=target&&routeBetween(areas,start,target,Infinity,true);
 if(!route)return;
 const limit=3*Math.hypot(goal.x-position.x,goal.y-position.y);
 let cost=0;
 for(const {from,to} of route){
  const area=areas.get(from.address.area)!;
  cost+=roadCost(area,roadSlot(area,from,to.address),from,to);
  if(cost>limit)return;
 }
 return route;
}
/** PickNextNodeToChaseCar (0x426EF0) when the path search supplies no next node. Choose the road with the
 * smallest angle to the target, using the last link on a tie. A dead end may send the car back. */
export function chaseRoadContinuation(areas:ReadonlyMap<number,PathArea>,incoming:TrafficLink,position:{x:number;y:number},goal:{x:number;y:number}){
 const dx=goal.x-position.x,dy=goal.y-position.y;
 const headingX=dx===0&&dy===0?1:dx;
 let chosen:TrafficLink|undefined,best=-Infinity;
 for(const candidate of trafficLinks(areas,incoming.to,true)){
  if(incoming.to.linkCount>1&&candidate.to===incoming.from)continue;
  const alignment=candidate.dx*headingX-candidate.dz*dy;
  if(alignment>=best){chosen=candidate;best=alignment;}
 }
 return chosen;
}
/** FindGhostRoadHeight (0x422370): the node heights weighted by distance to the opposite node. */
export function ghostRoadHeight(link:TrafficLink,position:{x:number;y:number;z:number}){
 const [ax,ay,az]=link.from.position,[bx,by,bz]=link.to.position;
 const from=Math.hypot(position.x-ax,position.z+ay),to=Math.hypot(position.x-bx,position.z+by);
 return (az*to+bz*from)/(from+to);
}
/** DoPathSearch keeps a loaded origin hint. Without one it resolves the start from the vehicle's position. */
export function findTrafficRouteFromPosition(areas:ReadonlyMap<number,PathArea>,position:{x:number;y:number;z:number},goal:{x:number;y:number;z:number},maxLinks=Infinity,origin?:PathNode){
 const options={kind:'vehicle',maxDistance:999999.875} as const;
 const start=origin??findNthNodeClosestToCoors(areas,position,0,options),target=findNthNodeClosestToCoors(areas,goal,0,options);
 if(!start||!target)return;
 return routeBetween(areas,start,target,Infinity,true,maxLinks);
}
/** JoinCarWithRoadSystemGotoCoors (iOS 0x10019838c): join the first two nodes of the route after trimming its start. */
export function findCoordinateTrafficJoin(areas:ReadonlyMap<number,PathArea>,position:{x:number;y:number;z:number},goal:{x:number;y:number;z:number},maxLinks=Infinity){
 const route=findTrafficRouteFromPosition(areas,position,goal,maxLinks);
 if(!route?.length)return;
 // RemoveBadStartNode (0x44E4F0): if the car is between the first two nodes, discard the first.
 const {from,to}=route[0],[x,y]=from.position,[nextX,nextY]=to.position,f=Math.fround;
 const px=f(position.x),py=f(position.y),dx=f(x-px),dy=f(y-py);
 if(f(f(dx*f(nextX-px))+f(dy*f(nextY-py)))<0)route.shift();
 const next=route[0];if(!next)return;
 return {link:trafficApproachLink(areas,next,position),route};
}
/** FindLinksToGoWithTheseNodes (iOS 0x1001a0e08) approaches the outgoing link on the closest other connection in 3D. */
export function trafficApproachLink(areas:ReadonlyMap<number,PathArea>,next:TrafficLink,position:{x:number;y:number;z:number}){
 const from=next.from,area=areas.get(from.address.area);
 let incoming=next,approachReference:TrafficLink['approachReference'];
 if(area&&from.linkCount){
  let slot=from.baseLink,best=999999.875;
  for(let i=from.baseLink;i<from.baseLink+from.linkCount;i++){
   const address=area.links[i];
   if(!address||address.area===next.to.address.area&&address.node===next.to.address.node)continue;
   const candidate=areas.get(address.area)?.nodes[address.node];if(!candidate)continue;
   const distance=f(Math.sqrt(distToLineSqr(from.position,candidate.position,position)));
   if(distance<best){best=distance;slot=i;}
  }
  const address=area.links[slot],to=address&&areas.get(address.area)?.nodes[address.node];
  const resolved=to&&roadJoinLink(areas,area,slot,from,to);
  if(resolved)incoming=resolved;
  else if(address){
   // FindLinksToGoWithTheseNodes still writes the selected slot's navigation address and sign across a streaming boundary.
   const travelSign=address.area<from.address.area||address.area===from.address.area&&address.node<from.address.node?-1:1;
   approachReference={from:address,navigationAddress:area.navigationLinks[slot]??null,travelSign};
  }
 }
 const link=makeTrafficLink(incoming.to,incoming.from,incoming.navigation,incoming.navigationAddress,incoming.length);
 if(approachReference)link.approachReference=approachReference;
 return link;
}
function roadSlot(area:PathArea,from:PathNode,to:PathAddress){
 for(let slot=from.baseLink;slot<from.baseLink+from.linkCount;slot++){
  const address=area.links[slot];if(address?.area===to.area&&address.node===to.node)return slot;
 }
 return -1;
}
function roadCost(area:PathArea,slot:number,from:PathNode,to:PathNode){
 return area.lengths[slot]||Math.max(1,Math.min(255,Math.floor(Math.hypot(from.position[0]-to.position[0],from.position[1]-to.position[1],from.position[2]-to.position[2]))));
}
interface PathSearchCache {
 areas:PathArea[];
 perUnit:number;
 routes:Map<PathNode,Map<PathNode,number>>;
}
const PATH_SEARCH_CACHE_TARGETS=4;
const pathSearchCaches=new WeakMap<ReadonlyMap<number,PathArea>,PathSearchCache>();
function pathSearchBounds(areas:ReadonlyMap<number,PathArea>):number|PathSearchCache{
 const cache=pathSearchCaches.get(areas);
 if(cache?.areas.length===areas.size&&cache.areas.every(area=>areas.get(area.area)===area))return cache;
 const loaded=[...areas.values()];
 let perUnit=1;
 for(const area of loaded)for(let i=0;i<area.vehicleCount;i++){
  const from=area.nodes[i];if(!roadNodeAllowed(from,true))continue;
  for(let slot=from.baseLink;slot<from.baseLink+from.linkCount;slot++){
   const address=area.links[slot],to=address&&areas.get(address.area)?.nodes[address.node];
   if(!to||!roadNodeAllowed(to,true))continue;
   const separation=Math.hypot(from.position[0]-to.position[0],from.position[1]-to.position[1]);
   if(separation>0)perUnit=Math.min(perUnit,roadCost(area,slot,from,to)/separation);
  }
 }
 // Decoded positions and link costs are static. Recompute if the streaming window brings in a different area.
 if(!loaded.every(area=>area.nodeBounds)){
  if(cache)pathSearchCaches.delete(areas);
  return perUnit;
 }
 const result:PathSearchCache={areas:loaded,perUnit,routes:new Map()};
 pathSearchCaches.set(areas,result);
 return result;
}

function rememberTrafficRoute(cache:PathSearchCache,target:PathNode,nextLinks:Map<PathNode,number>){
 cache.routes.delete(target);
 cache.routes.set(target,nextLinks);
 if(cache.routes.size>PATH_SEARCH_CACHE_TARGETS)cache.routes.delete(cache.routes.keys().next().value!);
}

/** CPathFind::DoPathSearch: visit outward from the destination by the stored byte link lengths, then walk the
 * decreasing distances in authored link order. A lower bound from the least cost per unit steers the search towards
 * the origin. Continue through equal priorities so the same ordered choices are available on tied routes. */
function routeBetween(areas:ReadonlyMap<number,PathArea>,start:PathNode,target:PathNode,maxExpanded:number,closedRoads:boolean,maxLinks=Infinity):TrafficLink[]|undefined{
 if(start.floodFill!==target.floodFill||!roadNodeAllowed(start,closedRoads)||!roadNodeAllowed(target,closedRoads))return;
 if(start===target)return [];
 const search=pathSearchBounds(areas);
 // Open-road searches observe live script switches. Explicit expansion budgets still apply to each search.
 const routeCache=closedRoads&&maxExpanded===Infinity&&typeof search!=='number'?search:undefined;
 const nextLinks=routeCache?.routes.get(target);
 if(routeCache&&nextLinks?.has(start)){
  rememberTrafficRoute(routeCache,target,nextLinks);
  const route:TrafficLink[]=[];
  for(let node=start;node!==target&&route.length<maxLinks;){
   const area=areas.get(node.address.area)!;
   const link=trafficLinkAt(areas,area,nextLinks.get(node)!,node,true)!;
   route.push(link);node=link.to;
  }
  return route;
 }
 const lowerBound=(typeof search==='number'?search:search.perUnit)*(1-1e-10),[x,y]=start.position;
 const estimate=(node:PathNode)=>{
  const dx=node.position[0]-x,dy=node.position[1]-y;
  return Math.floor(Math.sqrt(dx*dx+dy*dy)*lowerBound);
 };
 // An edge costs at most 255. The estimate can change by at most that edge cost, so 512 buckets cover the frontier.
 const distances=new Map([[target,0]]),buckets=new Array<{node:PathNode;cost:number}[]|undefined>(512);
 const first=estimate(target);buckets[first&511]=[{node:target,cost:0}];
 let pending=1,expanded=0,best=Infinity;
 for(let priority=first;pending>0&&priority<=best;priority++){
  const bucket=priority&511,work=buckets[bucket];
  if(!work)continue;
  for(const {node,cost:distance} of work){
   pending--;
   if(distances.get(node)!==distance)continue;
   if(expanded++>=maxExpanded&&best===Infinity)return;
   if(node===start){best=distance;continue;}
   const area=areas.get(node.address.area)!;
   for(let slot=node.baseLink;slot<node.baseLink+node.linkCount;slot++){
    const addr=area.links[slot],otherArea=addr&&areas.get(addr.area),other=otherArea?.nodes[addr.node];
    if(!other||!roadNodeAllowed(other,closedRoads)||node.position[0]===other.position[0]&&node.position[1]===other.position[1])continue;
    const navAddress=area.navigationLinks[slot];
    if(!navAddress||!areas.get(navAddress.area)?.navigation[navAddress.node])continue;
    let length=roadCost(area,slot,node,other);
    if(!closedRoads){
     const back=roadSlot(otherArea,other,node.address),ref=otherArea.navigationLinks[back],nav=ref&&areas.get(ref.area)?.navigation[ref.node];
     if(!nav||!pathDirection(other.address,node.address,nav).lanes)continue;
     length=roadCost(otherArea,back,other,node);
    }
    const cost=distance+length;
    if(cost>=(distances.get(other)??Infinity))continue;
    distances.set(other,cost);(buckets[(cost+estimate(other))&511]??=[]).push({node:other,cost});pending++;
   }
  }
  buckets[bucket]=undefined;
 }
 if(best===Infinity)return;
 const route:TrafficLink[]=[],found=routeCache?new Map<PathNode,number>():undefined;
 for(let node=start;node!==target;){
  const distance=distances.get(node)!,area=areas.get(node.address.area)!;
  let next:TrafficLink|undefined,slot=node.baseLink;
  for(;slot<node.baseLink+node.linkCount;slot++){
   const address=area.links[slot],other=address&&areas.get(address.area)?.nodes[address.node];
   if(!other||distance-roadCost(area,roadSlot(area,node,address),node,other)!==distances.get(other))continue;
   next=trafficLinkAt(areas,area,slot,node,closedRoads);
   if(next)break;
  }
  if(!next)return;
  found?.set(node,slot);
  if(route.length<maxLinks)route.push(next);
  node=next.to;
 }
 if(routeCache&&found){
  // Every suffix follows the same decreasing costs and authored link order when queried on its own.
  // Retain slots only so callers can use and modify their own links.
  if(nextLinks)for(const [node,slot] of found)nextLinks.set(node,slot);
  rememberTrafficRoute(routeCache,target,nextLinks??found);
 }
 return route;
}
/** A traffic link as CCarCtrl travels it (native space; see nativeCarCtrl.ts): the navigation point, its direction
 * turned to the direction of travel from `from` to `to`, and its OneWayLaneOffset. */
export function travelLink(link:TrafficLink,navigation?:NavigationNode):TravelLink{
 const n=navigation??link.navigation,reference=navigation?link.approachReference:undefined;
 const along=reference?.travelSign??travelSign(link);
 const {area,node}=reference?.navigationAddress??link.navigationAddress;
 return {position:{x:n.position[0],y:n.position[1]},forward:{x:n.direction[0]*along,y:n.direction[1]*along},
  laneOffset:oneWayLaneOffset(n),navigationId:(area<<10)|node};
}
const travelSign=(link:TrafficLink)=>(link.to.position[0]-link.from.position[0])*link.navigation.direction[0]+(link.to.position[1]-link.from.position[1])*link.navigation.direction[1]>=0?1:-1;
export function resolveTrafficNavigation(areas:ReadonlyMap<number,PathArea>|undefined,link:TrafficLink){
 return resolveSignalNavigation(areas,link.approachReference?link.approachReference.navigationAddress:link.navigationAddress);
}
export function trafficSignalApproach(areas:ReadonlyMap<number,PathArea>|undefined,link:TrafficLink|undefined){
 if(!link)return undefined;
 const navigation=resolveTrafficNavigation(areas,link);
 return navigation&&{navigation,routeAddress:link.to.address,travelSign:link.approachReference?.travelSign??travelSign(link)};
}
