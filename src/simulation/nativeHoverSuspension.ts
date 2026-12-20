/* CAutomobile::DoHoverSuspensionRatios (iOS 0x10044e694), in native world coordinates (Z up). */
import type {Vec3} from '../core/math';

const f=Math.fround;
const NO_GROUND_HEIGHT=-100,MIN_UP=f(.3),WATER_REACH=1,END_FRACTION=f(.99999);
export const HOVER_WATER_SURFACE=39;
export interface HoverWheelLine {start:Vec3;end:Vec3}
export interface HoverWheelInput extends HoverWheelLine {groundContactZ?:number;waterLevel?:number}
export interface HoverWheelContact {fraction:number;point:Vec3;normal:Vec3}

export function hoverWheelContact({waterLevel,start,end,groundContactZ}:HoverWheelInput):HoverWheelContact|undefined{
 if(waterLevel===undefined)return undefined;
 const water=f(waterLevel),ground=f(groundContactZ??NO_GROUND_HEIGHT),top=f(start.z),bottom=f(end.z);
 if(water<=ground||water<=f(bottom-WATER_REACH))return undefined;
 // The selected executable keeps a weak contact when water sits at or just under the line end.
 const fraction=water<=bottom?END_FRACTION:water<=top?f(f(top-water)/f(top-bottom)):0;
 const x=f(start.x),y=f(start.y);
 return {fraction,point:{x:f(x+f(f(f(end.x)-x)*fraction)),y:f(y+f(f(f(end.y)-y)*fraction)),z:water},normal:{x:0,y:0,z:1}};
}
export function hoverActive(upZ:number,drowning:boolean){return f(upZ)>=MIN_UP&&!drowning;}
