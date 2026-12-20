import type {NavigationNode,PathAddress,PathArea} from '../assets/pathNodes';
import {nativeTrafficLights,type TrafficLightConditions,type TrafficLightState} from './nativeTrafficLights';

/** Resolved autopilot link; omit links whose address or path area is unavailable.
 * routeAddress maps to currentAddress / startingRouteNode / endingRouteNode for
 * current / next / previous respectively. travelSign retains _smthCurr/Next/Prev. */
export interface NativeSignalApproach {
 navigation:Pick<NavigationNode,'position'|'direction'|'attachedTo'|'trafficLightState'|'trafficLightDirection'>;
 routeAddress:PathAddress;
 travelSign:number;
}
export interface NativeSignalVehicle {
 /** Native XY coordinates, before the renderer's Y-up conversion. */
 position:readonly [number,number];
 appearance:'car'|'bike'|'boat'|'heli'|'plane';
 physicsStatus:boolean;
 current?:NativeSignalApproach;
 next?:NativeSignalApproach;
 previous?:NativeSignalApproach;
}
/** Autopilot state retains navigation addresses instead of references into an
 * area that streaming may unload. Route addresses are separate path-node IDs. */
export interface NativeSignalRoute {
 navigationAddress:PathAddress|null;
 routeAddress:PathAddress;
 travelSign:number;
}
export interface NativeSignalRouteVehicle extends Omit<NativeSignalVehicle,'current'|'next'|'previous'> {
 current?:NativeSignalRoute;
 next?:NativeSignalRoute;
 previous?:NativeSignalRoute;
}
/** CTrafficLights::ShouldCarStopForBridge: stop before entering a flagged link, not while leaving it. */
export function nativeShouldStopForBridge(current:NavigationNode|undefined,next:NavigationNode|undefined):boolean{
 return !!next?.bridgeLights&&!!current&&!current.bridgeLights;
}
/** The all-ones packed address is a sentinel; missing areas and links are not substitutes for nearby roads. */
export function resolveSignalNavigation(areas:ReadonlyMap<number,PathArea>|undefined,address:PathAddress|null){
 if(!address||!Number.isInteger(address.area)||address.area<0||address.area>=64||
  !Number.isInteger(address.node)||address.node<0||address.node>=1024||address.area===63&&address.node===1023)return undefined;
 return areas?.get(address.area)?.navigation[address.node];
}
/** Resolve against the currently loaded areas on every decision. Null and the
 * decoded 0xffff sentinel (area 63, link 1023) are invalid navigation addresses.
 * Unavailable/out-of-range links are skipped; do not substitute nearby nodes. */
export function nativeShouldStopForPathLight(areas:ReadonlyMap<number,PathArea>,vehicle:NativeSignalRouteVehicle,
 milliseconds:number,conditions:TrafficLightConditions={},ignorePhase=false):boolean {
 const resolve=(route:NativeSignalRoute|undefined):NativeSignalApproach|undefined=>{
  if(!route)return;
  const navigation=resolveSignalNavigation(areas,route.navigationAddress);
  return navigation?{navigation,routeAddress:route.routeAddress,travelSign:route.travelSign}:undefined;
 };
 return nativeShouldStopForLight({...vehicle,current:resolve(vehicle.current),next:resolve(vehicle.next),previous:resolve(vehicle.previous)},milliseconds,conditions,ignorePhase);
}
/** CTrafficLights::ShouldCarStopForLight (0x49D610). ignorePhase corresponds to
 * source bUnkn: it bypasses phase only, not approach applicability or distance.
 * Preserve ordered early returns, including green before the distance test. */
export function nativeShouldStopForLight(vehicle:NativeSignalVehicle,milliseconds:number,
 conditions:TrafficLightConditions={},ignorePhase=false):boolean {
 const {cars}=nativeTrafficLights(milliseconds,conditions);
 if(vehicle.appearance==='heli'||vehicle.appearance==='plane')return false;
 const {position}=vehicle;
 return stopForApproach(vehicle.current,position,12,cars,ignorePhase)
  ?? stopForApproach(vehicle.next,position,12,cars,ignorePhase)
  ?? (vehicle.physicsStatus?stopForApproach(vehicle.previous,position,6,cars,ignorePhase):undefined)
  ?? false;
}

/** A definite result ends the native scan. Undefined advances to the next link. */
function stopForApproach(approach:NativeSignalApproach|undefined,position:readonly [number,number],window:number,
 cars:readonly [TrafficLightState,TrafficLightState],ignorePhase:boolean):boolean|undefined {
 if(!approach)return;
 const {navigation:n,routeAddress,travelSign}=approach;
 if(n.trafficLightState===0)return;
 const attached=n.attachedTo.area===routeAddress.area&&n.attachedTo.node===routeAddress.node;
 if(attached!==n.trafficLightDirection)return;
 if(!ignorePhase&&((n.trafficLightState!==1||cars[0]===0)&&(n.trafficLightState!==2||cars[1]===0)))return false;
 // iOS 0x10020d428 uses float32 positions, separate subtracts and multiplies, then a float32 add.
 const f=Math.fround,dx=f(f(position[0])-n.position[0]),dy=f(f(position[1])-n.position[1]);
 const dot=f(f(dx*n.direction[0])+f(dy*n.direction[1]));
 if(travelSign===-1?dot>0&&dot<window:dot<0&&dot>-window)return true;
}
