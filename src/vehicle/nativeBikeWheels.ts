import type {DffModel} from '../assets/dff';
import type {BikeWheelFrames} from '../assets/bikeWheelFrames';
/* The wheel dummies locate the suspension lines. The wheel size in vehicles.ide is the diameter, so each line
 * continues one radius past the handling's lower limit. The bicycle and quad support colliders also use these sizes. */
export interface BikeWheelSupport {center:{x:number;y:number;z:number};radius:number}
/** CBike::SetupSuspensionLines (iOS 0x100450340) places two lines on either side of the axle along the wheel's length. */
export function bikeWheelSuspensionRays({center,radius}:BikeWheelSupport,upper:number,lower:number){
 const f=Math.fround,halfRadius=f(f(radius)*.5),z=f(f(center.z)+f(upper));
 const end=f(z+f(f(f(lower)-f(upper))-f(radius)));
 return {x:f(center.x),z,forward:f(f(center.y)+halfRadius),backward:f(f(center.y)-halfRadius),length:f(z-end)};
}
/** The frame's position in the clump's own (native, Z-up) space: its matrix composed up through its parents. */
export function frameModelPosition(model:Pick<DffModel,'frames'>,index:number){
 let x=0,y=0,z=0;
 for(let i=index;i>=0;i=model.frames[i].parent){
  const m=model.frames[i].matrix;
  const nx=m[0]*x+m[4]*y+m[8]*z+m[12],ny=m[1]*x+m[5]*y+m[9]*z+m[13],nz=m[2]*x+m[6]*y+m[10]*z+m[14];
  x=nx;y=ny;z=nz;
  if(model.frames[i].parent<0)break;
 }
 return {x,y,z};
}
/** One support per wheel dummy; a wheel without a size in vehicles.ide falls back on the other end's, then 0.6. */
export function bikeWheelSupports(model:Pick<DffModel,'frames'>,frames:BikeWheelFrames,frontSize?:number,rearSize?:number):BikeWheelSupport[]{
 const front=(frontSize??rearSize??.6)/2,rear=(rearSize??frontSize??.6)/2;
 return [...frames.front.map(i=>({center:frameModelPosition(model,i),radius:front})),...frames.rear.map(i=>({center:frameModelPosition(model,i),radius:rear}))]
  .filter(s=>s.radius>0&&[s.center.x,s.center.y,s.center.z].every(Number.isFinite));
}
/** Native Z-up height of the lowest tyre or hull point for the initial spawn pose. */
export function bikeRestBottom(model:Pick<DffModel,'frames'>,frames:BikeWheelFrames,boundsMinZ:number,frontSize?:number,rearSize?:number){
 return bikeSupportBottom(bikeWheelSupports(model,frames,frontSize,rearSize),boundsMinZ);
}
export function bikeSupportBottom(wheels:readonly BikeWheelSupport[],boundsMinZ:number){
 let lowest=boundsMinZ;
 for(const w of wheels)lowest=Math.min(lowest,w.center.z-w.radius);
 return lowest;
}
