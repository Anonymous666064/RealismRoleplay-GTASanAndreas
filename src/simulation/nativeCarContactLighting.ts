import {DEFAULT_COLLISION_LIGHT,nativeContactBrightness} from '../assets/collisionLighting';
import type {WheelValues} from './nativeDriveContacts';
/** CVehicle constructor initializes all four collision-lighting bytes to 0x48. */
export function initialCarCollisionLighting():WheelValues{return {frontLeft:DEFAULT_COLLISION_LIGHT,rearLeft:DEFAULT_COLLISION_LIGHT,frontRight:DEFAULT_COLLISION_LIGHT,rearRight:DEFAULT_COLLISION_LIGHT};}
/** CVehicle::CalculateLightingFromCollision, in native FL/RL/FR/RR sum order. */
export function nativeCarContactBrightness(lighting:WheelValues,night:number){
 return nativeWheelContactBrightness(lighting.frontLeft,lighting.rearLeft,lighting.frontRight,lighting.rearRight,night);
}
/** CVehicle averages its four stored brightness bytes in suspension-line order. */
export function nativeWheelContactBrightness(first:number,second:number,third:number,fourth:number,night:number){
 const f=Math.fround;
 let sum=f(nativeContactBrightness(first,night)+nativeContactBrightness(second,night));
 sum=f(sum+nativeContactBrightness(third,night));
 return f(f(sum+nativeContactBrightness(fourth,night))/4);
}
