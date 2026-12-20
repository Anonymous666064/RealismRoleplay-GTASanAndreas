import type {Vec3} from '../core/math';
import {nativeDistanceSquared2D} from '../core/nativeDistance';

/** The interpreter and live fire pool both expose CFireManager's non-script queries. */
export interface ScriptFireRecord {
 key:number;position:Vec3;strength:number;generations:number;player?:boolean;
}
export interface FireQueries {
 releaseScriptFires?(records:readonly ScriptFireRecord[]):void;
 numFiresInRange(point:Pick<Vec3,'x'|'y'>,radius:number):number;
 numFiresInArea(min:Vec3,max:Vec3):number;
}
export function inFireRange(position:Vec3,point:Pick<Vec3,'x'|'y'>,radius:number){
 return Math.fround(Math.sqrt(nativeDistanceSquared2D(point,position)))<=Math.fround(radius);
}
export function inFireArea(p:Vec3,a:Vec3,b:Vec3){
 return between(p.x,a.x,b.x)&&between(p.y,a.y,b.y)&&between(p.z,a.z,b.z);
}
function between(v:number,a:number,b:number){
 v=Math.fround(v);a=Math.fround(a);b=Math.fround(b);
 return v>=Math.min(a,b)&&v<=Math.max(a,b);
}
