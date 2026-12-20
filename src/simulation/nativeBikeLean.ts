import {requireAsset} from '../assets/binary';
import {clamp,type Vec3} from '../core/math';

const f=Math.fround;

/** CBike::ProcessControl, mobile 0x100453824–0x1004539ec.
 * Before/after bracket the tyre forces in native units per 20 ms.
 * Right is the normalized cross product of forward and road normal.
 * Browser steering and lean are positive right. */
export function stepBikeLean(input:{
 previous:number;before:Vec3;after:Vec3;right:Vec3;steer:number;maximum:number;decay:number;
 step:number;still:number;burst:boolean;mode:'ground'|'air'|'empty';
}){
 const {before,after,right}=input,step=f(input.step),previous=f(input.previous);
 if(input.mode==='empty')return f(previous*f(Math.pow(f(.95),step)));
 const gravity=f(.008);
 const x=f(f(after.x)-f(before.x)),y=f(f(after.y)-f(before.y)),z=f(f(after.z)-f(before.z));
 const impulse=input.mode==='air'?f(step*f(f(.5*f(input.steer))*gravity))
  :f(f(f(x*f(right.x))+f(y*f(right.y)))+f(z*f(right.z)));
 const load=f(impulse/f(Math.max(f(.01),step)*gravity));
 const maximum=f(Math.sin(input.maximum*Math.PI/180));
 const limit=input.burst?f(maximum*f(.4)):maximum;
 // BIKE_STILL (195) offsets the target ten degrees toward the supporting leg.
 const target=f(f(Math.asin(clamp(load,-limit,limit)))-f(f(input.still)*f(.174532935)));
 const keep=f(Math.pow(f(input.decay),step));
 return f(f(keep*previous)+f(f(1-keep)*target));
}

/** CBike accumulates the suspension normals before projecting the lateral
 * impulse. Their common scale cancels when the right axis is normalized. */
export function bikeRoadRight(forward:Vec3,normal:Vec3){
 const x=forward.y*normal.z-forward.z*normal.y,y=forward.z*normal.x-forward.x*normal.z,z=forward.x*normal.y-forward.y*normal.x;
 const length=Math.hypot(x,y,z);
 return length>1e-8?{x:x/length,y:y/length,z:z/length}:{x:1,y:0,z:0};
}

/** CalculateLeanMatrix position term: Up * (1-cos(lean)) * bbox minimum
 * (native min.z, negative at the bottom). */
export function bikeLeanDrop(lean:number,boundsMin:number){
 requireAsset(Number.isFinite(lean)&&Number.isFinite(boundsMin),'Invalid bike lean drop.');
 return (1-Math.cos(lean))*boundsMin;
}
/** Rider anim blend toward the FullAnimLean cap. */
export function bikeRiderLean(lean:number,fullAnimLeanDeg:number){
 requireAsset(Number.isFinite(lean)&&Number.isFinite(fullAnimLeanDeg)&&fullAnimLeanDeg>0,'Invalid rider lean input.');
 return Math.min(1,Math.abs(lean)/(fullAnimLeanDeg*Math.PI/180));
}
/** CQuadBike::ProcessAI 0x10046eda4: prepared rider lean, native steering angle
 * (positive left), handling steering lock in degrees, FullAnimLean in radians,
 * DesLean and timestep in 50-Hz frames. Player/task gating is caller work. */
export function quadRiderLean(current:number,steerAngle:number,steerLock:number,fullAnimLean:number,desLean:number,timeStep:number){
 const f=Math.fround,d=f(Math.pow(f(desLean),f(timeStep))),lock=f(f(f(steerLock)*f(-Math.PI))/180);
 return f(f(d*f(current))+f(f(1-d)*f(f(f(fullAnimLean)*f(steerAngle))/lock)));
}
