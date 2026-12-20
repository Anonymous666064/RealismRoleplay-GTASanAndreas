import type {Vec3} from '../core/math';
import {nativeSpringDamping} from './nativeSpring';

export interface BikeSuspensionContact {
 compression:number;
 point:Vec3;
 normal:Vec3;
 groundSpeed:Vec3;
}
export type BikeSuspensionLines=[number,number,number,number];

export interface BikeSuspensionFrame {
 linear:Vec3;
 angular:Vec3;
 centerOfMass:Vec3;
 down:Vec3;
 mass:number;
 turnMass:number;
 forceLevel:number;
 bias:number;
 damping:number;
 timeStep:number;
 /** The front pair precedes the rear pair, in CBike's collision-line order. */
 contacts:readonly (BikeSuspensionContact|undefined)[];
}

const f=Math.fround;
const scale=(v:Vec3,n:number):Vec3=>({x:f(v.x*n),y:f(v.y*n),z:f(v.z*n)});
const add=(a:Vec3,b:Vec3):Vec3=>({x:f(a.x+b.x),y:f(a.y+b.y),z:f(a.z+b.z)});
const subtract=(a:Vec3,b:Vec3):Vec3=>({x:f(a.x-b.x),y:f(a.y-b.y),z:f(a.z-b.z)});
const dot=(a:Vec3,b:Vec3)=>f(f(f(a.x*b.x)+f(a.y*b.y))+f(a.z*b.z));
const cross=(a:Vec3,b:Vec3):Vec3=>({x:f(f(a.y*b.z)-f(a.z*b.y)),y:f(f(a.z*b.x)-f(a.x*b.z)),z:f(f(a.x*b.y)-f(a.y*b.x))});
const MIN_GROUND_NORMAL_Z=f(.35);

/** CBike::ProcessControl at 0x1004528e0 remembers each spring hit for four native time steps. */
export function stepNativeBikeContactTimer(timer:number,supported:boolean,timeStep:number){
 return supported?4:Math.max(0,f(timer-f(timeStep)));
}

export function stepNativeBikeContactTimers(timers:BikeSuspensionLines,ratios:Readonly<BikeSuspensionLines>,timeStep:number){
 let front=0,rear=0;
 for(let i=0;i<4;i++){
  const timer=stepNativeBikeContactTimer(timers[i],ratios[i]<1,timeStep);
  timers[i]=timer;
  if(timer>0){if(i<2)front++;else rear++;}
 }
 return {front,rear};
}

/** The iOS CBike four-line pass at 0x10045238c. The spring pass precedes the
 * relative-speed snapshot for damping. Velocities use native units per 20 ms. */
export function stepNativeBikeSuspension(input:BikeSuspensionFrame){
 let {linear,angular}=input;
 const {contacts,down,mass,forceLevel,centerOfMass,timeStep}=input;
 const baseForce=f(f(f(mass*f(.008))*2)*forceLevel);
 // CPhysical::ApplyForce in the iOS build multiplies by float32 reciprocals.
 const inverseMass=f(1/mass),inverseTurnMass=f(1/input.turnMass);
 const apply=(point:Vec3,force:Vec3)=>{
  linear=add(linear,scale(force,inverseMass));
  angular=add(angular,scale(cross(subtract(point,centerOfMass),force),inverseTurnMass));
 };
 const springs=contacts.map((contact,i)=>{
  if(!contact||contact.compression>=1)return;
  const {point,compression}=contact,bias=i<2?input.bias:f(1-input.bias);
  let {normal}=contact;
  const magnitude=f(f(f(baseForce*f(1-compression))*Math.min(timeStep,3))*bias);
  const alongNormal=normal.z>MIN_GROUND_NORMAL_Z;
  if(alongNormal&&dot(normal,down)>0)normal=scale(normal,-1);
  apply(point,scale(alongNormal?normal:down,alongNormal?magnitude:-magnitude));
  return {point,normal,groundSpeed:contact.groundSpeed,magnitude};
 });
 const speed=(point:Vec3)=>add(linear,cross(angular,subtract(point,centerOfMass)));
 const relative=springs.map(s=>s&&subtract(speed(s.point),s.groundSpeed));
 springs.forEach((spring,i)=>{
  if(!spring)return;
  const direction=spring.normal.z>MIN_GROUND_NORMAL_Z?scale(spring.normal,-1):down;
  const damped=nativeSpringDamping({...input,direction,point:spring.point,relativeSpeed:relative[i]!,currentSpeed:speed(spring.point),
   springForceLimit:spring.magnitude,makeMassTwiceAsBig:false,frameLimit:.25,springLimitMultiplier:f(.999)});
  apply(spring.point,damped.force);
 });
 return {linear,angular};
}
