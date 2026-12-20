import type {Vec3} from './math';

const f=Math.fround;
/** CVector stores its operands as floats before subtraction. */
export function nativeDelta(a:number,b:number){return f(f(a)-f(b));}
export function squaredLength2D(x:number,y:number){return f(f(x*x)+f(y*y));}
export function squaredLength3D(x:number,y:number,z:number){return f(squaredLength2D(x,y)+f(z*z));}
type XY=Pick<Vec3,'x'|'y'>;
export function nativeDistanceSquared2D(a:XY,b:XY){
 return squaredLength2D(nativeDelta(b.x,a.x),nativeDelta(b.y,a.y));
}
export function nativeDistanceSquared(a:Vec3,b:Vec3){
 return squaredLength3D(nativeDelta(b.x,a.x),nativeDelta(b.y,a.y),nativeDelta(b.z,a.z));
}
export function nativeDistance(a:Vec3,b:Vec3){return f(Math.sqrt(nativeDistanceSquared(a,b)));}
