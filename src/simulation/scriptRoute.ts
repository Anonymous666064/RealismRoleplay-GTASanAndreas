// SCM positions are Z-up. Route execution uses renderer axes and actor feet.
// Keep planning at leg boundaries. The movement tick returns a scalar and allocates nothing.
import {PED_ORIGIN_HEIGHT} from './nativeSwim';
import {goToPointArrived,goToPointMoveState,patrolRouteStart,type ScriptedPedOrder} from './nativeScriptedPedTasks';
import {FOLLOW_NODE_POINT_RADIUS,FOLLOW_NODE_SLOW_DOWN_DISTANCE,FOLLOW_NODE_TARGET_TOLERANCE} from './nativeFollowNodeRoute';

type Point={x:number;y:number;z:number};
type PointOrder=Extract<ScriptedPedOrder,{kind:'followRoute'}>;
type NodeOrder=Extract<ScriptedPedOrder,{kind:'followNodeRoute'}>;
export const MAP_Z_LOW_LIMIT=-100;

export function pointRoute(order:PointOrder,feet:Point){
 const at=order.patrol?patrolRouteStart(order.points,{x:feet.x,y:-feet.z,z:feet.y+PED_ORIGIN_HEIGHT}):0;
 return {kind:'followRoute' as const,points:order.points.map(p=>({x:p.x,y:p.z,z:-p.y})),at,
  mode:order.mode,traversals:0,moveState:order.moveState,anims:order.anims?.slice()};
}
export type PointRoute=ReturnType<typeof pointRoute>;

export function nodeTarget(order:NodeOrder,feet:Point,groundUnder:(x:number,z:number,top:number)=>number|undefined){
 const origin=feet.y+PED_ORIGIN_HEIGHT;
 const ground=groundUnder(order.x,-order.y,order.z>MAP_Z_LOW_LIMIT?order.z+1:origin+50);
 return {x:order.x,y:ground===undefined?Math.max(order.z,origin):ground+1,z:-order.y};
}
export interface RoutePlan<N>{
 points:Point[];nodes:readonly N[];resumeAt:number;lastIsTarget:boolean;pointRadius?:number;
}
export function nodeRoute<N>(order:NodeOrder,target:Point,plan:RoutePlan<N>){
 return {kind:'followNodeRoute' as const,target,moveState:order.moveState,remaining:order.seconds,
  tolerance:order.tolerance??FOLLOW_NODE_TARGET_TOLERANCE,keepNodesHeadingAway:order.keepNodesHeadingAway??true,
  points:plan.points,nodes:plan.nodes,at:plan.resumeAt,lastIsTarget:plan.lastIsTarget,
  pointRadius:plan.pointRadius??FOLLOW_NODE_POINT_RADIUS};
}
export type NodeRoute<N>=ReturnType<typeof nodeRoute<N>>;
export function installRoutePlan<N>(route:NodeRoute<N>,plan:RoutePlan<N>|undefined){
 if(!plan?.points[plan.resumeAt])return false;
 route.points=plan.points;route.nodes=plan.nodes;route.at=plan.resumeAt;
 route.lastIsTarget=plan.lastIsTarget;route.pointRadius=plan.pointRadius??FOLLOW_NODE_POINT_RADIUS;
 return true;
}

// World coordinates are bounded. No scaling for overflow is needed in the movement loop.
function horizontalDistance(a:Point,b:Point){
 const x=a.x-b.x,z=a.z-b.z;
 return Math.sqrt(x*x+z*z);
}

export function reachedWaypoint(route:PointRoute,feet:Point,step:number){
 const point=route.points[route.at];
 return goToPointArrived(horizontalDistance(point,feet),
  point.y>MAP_Z_LOW_LIMIT?feet.y+PED_ORIGIN_HEIGHT-point.y:undefined,.5,step);
}

// Reaching an intermediate node and reaching the actual target have different
// semantics. The end of an eight-node chunk is never a mission completion.
export function nodeLeg(route:NodeRoute<unknown>,feet:Point,step:number){
 const point=route.points[route.at],last=route.lastIsTarget&&route.at===route.points.length-1;
 const distance=horizontalDistance(point,feet);
 if(!goToPointArrived(distance,feet.y+PED_ORIGIN_HEIGHT-point.y,last?route.tolerance:route.pointRadius,step))
  return last?goToPointMoveState(route.moveState,distance,FOLLOW_NODE_SLOW_DOWN_DISTANCE):route.moveState;
 if(last)return 'arrived';
 return ++route.at===route.points.length?'replan':'advance';
}
