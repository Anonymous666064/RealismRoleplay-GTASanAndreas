import {Matrix4} from 'three';
import type {NativeCarFrames} from './nativeCarFrames';
import {requireAsset} from '../assets/binary';
import {NATIVE_CAR_WHEELS,type CarWheel} from '../simulation/nativeDriveContacts';
import type {WheelAnimationPose} from '../simulation/nativeWheelAnimation';
export type WheelAnimationPoses=Record<CarWheel,WheelAnimationPose>;
const f=Math.fround,HALF_TURN=f(Math.PI),INSIDE_STEER=f(.6);
/** CAutomobile::PreRender (iOS 0x1004483f4): the shared wheel atomic faces out on both sides. */
export function nativeAutomobileWheelYaw(steering:number,left:boolean,rear:boolean){
 const turn=f(steering);
 const reduced=rear===left?turn>0:turn<0;
 const yaw=reduced?f(turn*INSIDE_STEER):turn;
 return left?f(yaw+HALF_TURN):yaw;
}
/** Preserve original wheel geometry, scale and frame translation. Compose native
 * Z-axis steering and X-axis rolling around each wheel center; no primitive wheels. */
/** `scale`: CAutomobile::PreRender's scale on a wheel's frame (width along its axle, diameter), none when undefined. */
export function bindNativeWheelAnimation({wheels}:NativeCarFrames,scale?:(wheel:CarWheel)=>{width:number;diameter:number}|undefined){
 const targets=NATIVE_CAR_WHEELS.map(wheel=>{
  const frame=wheels[wheel],basis=frame.matrix.clone(),x=basis.elements[12],y=basis.elements[13];basis.setPosition(0,0,0);
  return {wheel,frame,basis,x,y,left:wheel.endsWith('Left'),rear:wheel.startsWith('rear')};
 });
 const steeringMatrix=new Matrix4(),rollingMatrix=new Matrix4(),scaleMatrix=new Matrix4(),next=new Matrix4();
 return {update(previous:WheelAnimationPoses,current:WheelAnimationPoses,alpha:number){
  requireAsset(Number.isFinite(alpha)&&alpha>=0&&alpha<=1,'Invalid wheel interpolation.');
  for(const {wheel} of targets)for(const pose of [previous[wheel],current[wheel]])requireAsset(pose&&[pose.rotation,pose.steering,pose.height].every(Number.isFinite),'Invalid wheel pose.');
  let changed=false;
  for(const {wheel,frame,basis,x,y,left,rear} of targets){
   const a=previous[wheel],b=current[wheel],lerp=(x:number,y:number)=>x+(y-x)*alpha;
   steeringMatrix.makeRotationZ(nativeAutomobileWheelYaw(lerp(a.steering,b.steering),left,rear));
   rollingMatrix.makeRotationX(lerp(a.rotation,b.rotation)*(left?-1:1));
   next.copy(steeringMatrix).multiply(rollingMatrix).multiply(basis);
   const s=scale?.(wheel);if(s)next.multiply(scaleMatrix.makeScale(s.width,s.diameter,s.diameter));
   next.setPosition(x,y,lerp(a.height,b.height));
   if(frame.matrix.equals(next))continue;
   frame.matrix.copy(next);
   frame.matrixWorldNeedsUpdate=true;
   changed=true;
  }
  return changed;
 }};
}
