/* CTaskComplexWalkRoundCar for a ped walking to a point with a car in the way. CTaskSimpleGoToPoint hands the ped this
 * task on EVENT_POTENTIAL_WALK_INTO_VEHICLE. Its route (ComputeRouteRoundSmallCar / BigCar, over
 * CPedGeometryAnalyser::ComputeRouteRoundEntityBoundingBox) is unreversed. What is kept here is what those names say:
 * the ped keeps to the car's bounding box, padded by its own radius, and goes round it by the box's corners on the
 * shorter side. Plane points are renderer x and z. */

export interface V2{x:number;z:number}
/** A collision box projected onto the walking plane. */
export interface BoxFootprint{center:V2;forward:V2;halfLength:number;halfWidth:number}
export type CarFootprint=BoxFootprint;

/** CPedGeometryAnalyser's ped radius about a box, plus room for the wheels and mirrors past the bounding box's sides. */
export const WALK_ROUND_PAD=.35+.4;

const local=(box:BoxFootprint,p:V2)=>{
 const dx=p.x-box.center.x,dz=p.z-box.center.z;
 // u along the car's forward, v across it (its right is the forward turned a quarter clockwise in the plane).
 return {u:dx*box.forward.x+dz*box.forward.z,v:dx*-box.forward.z+dz*box.forward.x};
};
const world=(box:BoxFootprint,u:number,v:number):V2=>({x:box.center.x+box.forward.x*u-box.forward.z*v,z:box.center.z+box.forward.z*u+box.forward.x*v});

/** Whether the segment a-b passes through the box's inside (half extents L and W, in the box's own axes). */
function segmentCrosses(a:{u:number;v:number},b:{u:number;v:number},L:number,W:number){
 let t0=0,t1=1;
 const du=b.u-a.u,dv=b.v-a.v;
 for(const [p,d,h] of [[a.u,du,L],[a.v,dv,W]] as const){
  if(Math.abs(d)<1e-9){if(p<=-h||p>=h)return false;continue;}
  let ta=(-h-p)/d,tb=(h-p)/d;if(ta>tb)[ta,tb]=[tb,ta];
  t0=Math.max(t0,ta);t1=Math.min(t1,tb);if(t0>=t1)return false;
 }
 return true;
}

/** How far inside the padded box still counts as on its edge, so a ped that has just reached a corner, or stands on a
 * side, routes along the box rather than stepping out of it again. */
const EDGE=.1;
type BlockedLeg=(from:V2,to:V2)=>boolean;

/** Walk-round tasks share the shortest path around the projected corners. Car steering checks its next leg;
 * an object response commits a point route and checks each leg, including the way back to the original target. */
function roundBoxRoute(from:V2,to:V2,box:BoxFootprint,pad:number,blocked:BlockedLeg|undefined,checkEntireRoute:boolean){
 const L=box.halfLength+pad,W=box.halfWidth+pad,a=local(box,from),b=local(box,to);
 const goalInside=Math.abs(b.u)<L&&Math.abs(b.v)<W;
 if(Math.abs(a.u)<L-EDGE&&Math.abs(a.v)<W-EDGE&&!goalInside){
  const longSide=world(box,a.u,Math.sign(a.v||1)*(W+.05));
  const shortSide=world(box,Math.sign(a.u||1)*(L+.05),a.v);
  const nearer=L-Math.abs(a.u)>=W-Math.abs(a.v)?longSide:shortSide;
  const farther=nearer===longSide?shortSide:longSide;
  if(!checkEntireRoute)return [nearer];
  for(const exit of [nearer,farther]){
   if(blocked?.(from,exit))continue;
   const rest=routeFromBoxEdge(exit,to,box,L,W,L-EDGE,W-EDGE,blocked,true);
   if(rest)return [exit,...rest];
  }
  return undefined;
 }
 // A target in the padding (for example a car door) remains approachable outside the physical box.
 const [cl,cw]=goalInside?[box.halfLength,box.halfWidth]:[L-EDGE,W-EDGE];
 if(!segmentCrosses(a,b,cl,cw))return undefined;
 return routeFromBoxEdge(from,to,box,L,W,cl,cw,blocked,checkEntireRoute);
}

function routeFromBoxEdge(from:V2,to:V2,box:BoxFootprint,L:number,W:number,cl:number,cw:number,blocked:BlockedLeg|undefined,checkEntireRoute:boolean){
 const a=local(box,from),b=local(box,to);
 const nodes=[a,{u:L,v:W},{u:L,v:-W},{u:-L,v:-W},{u:-L,v:W},b],n=nodes.length,goal=n-1;
 const points=[from,...nodes.slice(1,goal).map(({u,v})=>world(box,u,v)),to];
 const clear=(i:number,j:number)=>!segmentCrosses(nodes[i],nodes[j],cl,cw)&&
  (!(i===0||checkEntireRoute)||!blocked?.(points[i],points[j]));
 if(clear(0,goal))return [to];
 const dist=new Array<number>(n).fill(Infinity),prev=new Array<number>(n).fill(-1),done=new Array<boolean>(n).fill(false);
 dist[0]=0;
 for(;;){
  let i=-1;
  for(let k=0;k<n;k++)if(!done[k]&&dist[k]<Infinity&&(i<0||dist[k]<dist[i]))i=k;
  if(i<0||i===goal)break;
  done[i]=true;
  for(let j=1;j<n;j++){
   if(done[j]||i===0&&j===goal||!clear(i,j))continue;
   const d=dist[i]+Math.hypot(nodes[j].u-nodes[i].u,nodes[j].v-nodes[i].v);
   if(d<dist[j]){dist[j]=d;prev[j]=i;}
  }
 }
 if(prev[goal]<0)return undefined;
 const route:V2[]=[];
 for(let k=goal;k>0;k=prev[k])route.push(points[k]);
 return route.reverse();
}

/** CTaskComplexWalkRoundObject's intermediate points. The original go-to task still owns the destination. */
export function routeRoundObject(from:V2,to:V2,box:BoxFootprint,pad:number,blocked?:BlockedLeg){
 const route=roundBoxRoute(from,to,box,pad,blocked,true);
 route?.pop();
 return route?.length?route:undefined;
}

export interface CarDoorRoute{door:V2;points:V2[];at:number}

/** GoToCarDoorAndStandStill uses a point route when the car blocks its door. Keep the corner order while the vehicle
 * stays put. Choosing the next corner from scratch on every step can send a turning ped back to the corner it left. */
export function stepCarDoorRoute(from:V2,door:V2,box:CarFootprint,route?:CarDoorRoute,blocked?:BlockedLeg):CarDoorRoute|undefined{
 if(!segmentCrosses(local(box,from),local(box,door),box.halfLength,box.halfWidth))return undefined;
 if(!route||(door.x-route.door.x)**2+(door.z-route.door.z)**2>=.01){
  const points=routeRoundObject(from,door,box,WALK_ROUND_PAD,blocked);
  if(!points)return undefined;
  route={door:{x:door.x,z:door.z},points,at:0};
 }
 while(route.at<route.points.length){
  const point=route.points[route.at];
  if((point.x-from.x)**2+(point.z-from.z)**2>.25)return route;
  route.at++;
 }
 return undefined;
}
/** The next corner of the shortest clear route around the padded obstacle, when it blocks the straight path.
 * A ped inside the padding steps out across the nearest side before following the corners. */
export function walkRoundFootprint(from:V2,to:V2,box:BoxFootprint,pad=WALK_ROUND_PAD,blocked?:BlockedLeg):V2|undefined{
 const route=roundBoxRoute(from,to,box,pad,blocked,false);
 if(!route)return undefined;
 const [first,second]=route;
 const next=first!==to&&second&&Math.hypot(first.x-from.x,first.z-from.z)<.3?second:first;
 return next===to?undefined:next;
}
export {walkRoundFootprint as walkRoundCar};
