import type {Vec3} from '../core/math';
import type {BikeSuspensionLines} from './nativeBikeSuspension';

interface MotorcycleTurnDamping {
 angular:Vec3;right:Vec3;forward:Vec3;up:Vec3;centerOfMass:Vec3;
 turnMass:number;timeStep:number;
 compression:Readonly<BikeSuspensionLines>;rearContact:boolean;
 /** Prepared handling angles are vertical components, and skill is normalized to 0–1. */
 wheelie:number;stoppie:number;skill:number;
}

const f=Math.fround;
const dot=(a:Vec3,b:Vec3)=>f(f(f(a.x*b.x)+f(a.y*b.y))+f(a.z*b.z));
const scale=(v:Vec3,k:number):Vec3=>({x:f(v.x*k),y:f(v.y*k),z:f(v.z*k)});
const cross=(a:Vec3,b:Vec3):Vec3=>({x:f(f(a.y*b.z)-f(a.z*b.y)),y:f(f(a.z*b.x)-f(a.x*b.z)),z:f(f(a.x*b.y)-f(a.y*b.x))});
const add=(a:Vec3,b:Vec3):Vec3=>({x:f(a.x+b.x),y:f(a.y+b.y),z:f(a.z+b.z)});

/** The player branch of CBike::ProcessControl at 0x100451918. Dampen local pitch and roll before the springs,
 * with a stronger speed-dependent pitch damper when a wheel comes off the ground. Units are per 20 ms. */
export function dampMotorcycleTurn(input:MotorcycleTurnDamping):Vec3{
 const {angular,right,forward,up,centerOfMass,turnMass,timeStep,compression,rearContact,wheelie,stoppie}=input;
 const skill=f(1+f(Math.min(1,input.skill)*.25));
 const frontSpring=compression[0]<1||compression[1]<1;
 const rearSpring=compression[2]<1||compression[3]<1;
 let pitchBase=f(.9),pitchResponse=1;
 if(!frontSpring){
  pitchResponse=88;
  if(rearSpring&&forward.z>0){
   const gain=f(f(skill*f(.2))*Math.abs(f(wheelie-forward.z)));
   pitchBase=f(pitchBase-Math.min(f(.05),gain));
  }else pitchBase=f(.88);
 }else if(!rearContact){
  pitchResponse=88;
  if(forward.z<0){
   const gain=Math.min(f(skill*f(.075)),f(f(skill*.25)*Math.abs(f(stoppie-forward.z))));
   pitchBase=f(pitchBase*f(gain+f(.9)));
  }
 }
 const pitch=dot(angular,right),roll=dot(angular,forward);
 const pitchScale=f(1/f(1+f(pitch*f(pitch*pitchResponse))));
 const rollScale=f(1/f(1+f(roll*f(roll*1000))));
 const pitchRetention=f(Math.pow(f(pitchBase*pitchScale),timeStep));
 const rollRetention=f(Math.pow(f(f(.88)*rollScale),timeStep));
 const inverseTurnMass=f(1/turnMass);
 // CPhysical::ApplyTurnForce transforms the arm's endpoint and then subtracts the world-space COM.
 const arm=(axis:Vec3):Vec3=>({x:f(f(centerOfMass.x+axis.x)-centerOfMass.x),
  y:f(f(centerOfMass.y+axis.y)-centerOfMass.y),z:f(f(centerOfMass.z+axis.z)-centerOfMass.z)});
 const rollForce=scale(scale(up,f(f(roll*rollRetention)-roll)),-turnMass);
 const pitchForce=scale(scale(up,f(f(pitch*pitchRetention)-pitch)),turnMass);
 return add(add(angular,scale(cross(arm(right),rollForce),inverseTurnMass)),scale(cross(arm(forward),pitchForce),inverseTurnMass));
}
