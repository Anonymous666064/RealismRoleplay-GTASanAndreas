import type {Vec3} from '../core/math';

/** The native wheel state numbers used by CVehicle::ProcessBikeWheel. */
export type MotorcycleTyreState=0|1|2|3;
export interface MotorcycleMotion {linear:Vec3;angular:Vec3}
type WheelBasis={forward:Vec3;right:Vec3};
interface MotorcycleTyreInput extends WheelBasis {
 motion:MotorcycleMotion;
 chassis:WheelBasis;
 /** World-aligned offsets from the vehicle's origin. */
 point:Vec3;
 centerOfMass:Vec3;
 relativeSpeed:Vec3;
 mass:number;
 turnMass:number;
 rear:boolean;
 gas:number;
 thrust:number;
 brake:number;
 adhesion:number;
 tractionLoss:number;
 sideGrip:number;
 timeStep:number;
 /** Fraction of a 30 Hz frame advanced by the host solver. */
 coastScale?:number;
 bicycle?:boolean;
 accelerating?:boolean;
 previousState:MotorcycleTyreState;
 skidding:boolean;
 mode:0|1|2|3;
 /** Supplied only for a burst tyre. The draw occurs when the tyre slides sideways. */
 burstRoll?:()=>number;
}

const f=Math.fround;
const add=(a:Vec3,b:Vec3):Vec3=>({x:f(a.x+b.x),y:f(a.y+b.y),z:f(a.z+b.z)});
const subtract=(a:Vec3,b:Vec3):Vec3=>({x:f(a.x-b.x),y:f(a.y-b.y),z:f(a.z-b.z)});
const scale=(v:Vec3,k:number):Vec3=>({x:f(v.x*k),y:f(v.y*k),z:f(v.z*k)});
const dot=(a:Vec3,b:Vec3)=>f(f(f(a.x*b.x)+f(a.y*b.y))+f(a.z*b.z));
const cross=(a:Vec3,b:Vec3):Vec3=>({
 x:f(f(a.y*b.z)-f(a.z*b.y)),y:f(f(a.z*b.x)-f(a.x*b.z)),z:f(f(a.x*b.y)-f(a.y*b.x)),
});
const magnitude=(v:Vec3)=>f(Math.sqrt(dot(v,v)));
const unit=(v:Vec3):Vec3=>{const length=magnitude(v);return length>0?scale(v,f(1/length)):{x:1,y:0,z:0};};

/** CBike::ProcessControl projects the native wheel angle into the contact plane. */
export function motorcycleWheelBasis(chassis:WheelBasis,normal:Vec3,steering=0):WheelBasis{
 const steered=steering===0?chassis.forward:subtract(scale(chassis.forward,f(Math.cos(steering))),scale(chassis.right,f(Math.sin(steering))));
 const forward=unit(subtract(steered,scale(normal,dot(steered,normal))));
 return {forward,right:unit(cross(forward,normal))};
}

export function motorcycleWheelSpeed(motion:MotorcycleMotion,point:Vec3,center:Vec3,groundSpeed:Vec3){
 return subtract(add(motion.linear,cross(motion.angular,subtract(point,center))),groundSpeed);
}

/** CVehicle::ProcessBikeWheel, 0x100477a78–0x100477cf8. Both contacts
 * share the same brake, coasting and traction rules. The caller supplies
 * the lateral slip impulse and the time-scaled adhesion limit. */
export function bikeWheelForces(input:Pick<MotorcycleTyreInput,'gas'|'brake'|'thrust'|'tractionLoss'|'mass'|'sideGrip'|'coastScale'|'bicycle'|'accelerating'>,
 forwardSpeed:number,side:number,limit:number,skidding:boolean){
 const driving=!input.brake&&input.thrust!==0,sideGripScale=input.sideGrip;
 let forward=0,state:MotorcycleTyreState=0;
 let coasting=false;
 if(driving){
  side=Math.max(-limit,Math.min(limit,side));forward=input.thrust;
 }else if(forwardSpeed!==0){
  let brake=input.brake;
  if(!brake&&Math.abs(input.gas)<f(.01)){
   // CBmx sets subtype 10 but retains base type 9. At low speeds a
   // rider holding Accelerate bypasses coasting even when gas is zero.
   coasting=true;
   const slow=input.bicycle&&Math.abs(forwardSpeed)<f(.1);
   if(!slow||!input.accelerating)brake=f(f(f(.9)*f(slow?.5:.6))/f(input.mass+200));
  }
  forward=f(-forwardSpeed/2);
  if(brake>limit){if(Math.abs(forwardSpeed)>f(.005))state=3;}
  else forward=Math.max(-brake,Math.min(brake,forward));
 }
 const magnitudeSquared=f(f(forward*forward)+f(side*side)),tractionSquared=f(limit*limit);
 if(magnitudeSquared>tractionSquared){
  if(state!==3)state=driving&&forwardSpeed<f(.1)?1:2;
  const factor=f((skidding?1:input.tractionLoss)*f(limit/f(Math.sqrt(magnitudeSquared))));
  forward=f(forward*factor);side=f(side*factor);
  if(sideGripScale<1)side=f(side*sideGripScale);
 }else if(sideGripScale<1){
  const sideGrip=skidding?sideGripScale:f(sideGripScale*input.tractionLoss);
  if(magnitudeSquared>f(sideGrip*f(tractionSquared*sideGrip)))side=f(side*f(f(limit*sideGrip)/f(Math.sqrt(magnitudeSquared))));
 }
 // The rolling impulse is per frame. Braking and drive already include timeStep.
 if(coasting)forward=f(forward*(input.coastScale??1));
 return {forward,side,state};
}

/** CVehicle::ProcessBikeWheel in iOS (0x1004778bc), in native Z-up and units per 20 ms. */
export function stepMotorcycleTyre(input:MotorcycleTyreInput){
 const skidding=input.skidding||input.previousState!==0;
 const braking=input.brake!==0,driving=!braking&&input.thrust!==0;
 const forwardSpeed=dot(input.relativeSpeed,input.forward),sideSpeed=dot(input.relativeSpeed,input.right);
 const limit=f(f(input.adhesion*input.timeStep)*(skidding?input.tractionLoss:1));
 let side=input.mode<2?f(-sideSpeed/2):0;
 if(side!==0&&input.burstRoll){
  const random=f(f(input.burstRoll())*f(1/0x80000000));
  const noise=f(f(f(.1)*random)-f(.05));
  side=f(side+f(Math.min(forwardSpeed,f(.12))*noise));
 }
 const response=bikeWheelForces(input,forwardSpeed,side,limit,skidding);
 const {forward,state}=response;
 side=response.side;
 if(forward===0&&side===0)return {motion:input.motion,state,skidding};
 const force=add(scale(input.right,side),scale(input.forward,forward));
 const length=magnitude(force);
 // Squaring a tiny residual impulse can underflow in float32 even when
 // the slip velocity is nonzero. Never normalize a zero-length force.
 if(!length)return {motion:input.motion,state,skidding};
 const direction=scale(force,f(1/length));
 const lever=cross(input.point,direction),inverseMass=f(1/input.mass),inverseTurnMass=f(1/input.turnMass);
 const effectiveMass=f(1/f(inverseMass+f(dot(lever,lever)/input.turnMass)));
 const moveForce=scale(direction,f(length*input.mass)),turnForce=scale(direction,f(length*effectiveMass));
 const linear=add(input.motion.linear,scale(moveForce,inverseMass));

 // The side component acts at the projected fore-aft lever. The other component applies
 // separately about the same axle, apart from a rear tyre braking or backing up.
 const foreOffset=scale(input.chassis.forward,dot(input.point,input.chassis.forward));
 const rightForce=scale(input.chassis.right,dot(input.chassis.right,turnForce));
 let angular=input.motion.angular;
 if(!input.rear||!braking&&!(driving&&input.thrust<0)){
  const planarPoint=subtract(input.point,scale(input.chassis.right,dot(input.chassis.right,input.point)));
  const planarForce=scale(subtract(turnForce,rightForce),2);
  angular=add(angular,scale(cross(subtract(planarPoint,input.centerOfMass),planarForce),inverseTurnMass));
 }
 angular=add(angular,scale(cross(subtract(foreOffset,input.centerOfMass),rightForce),inverseTurnMass));
 return {motion:{linear,angular},state,skidding};
}
