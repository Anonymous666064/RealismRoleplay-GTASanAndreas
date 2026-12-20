import type {Object3D} from 'three';
import type {WheelAnimationPoses} from './nativeWheelAnimation';

const f=Math.fround;
const FULL_TURN=f(2*Math.PI);
const MAX_SHEAR=f(.3),MAX_TILT=f(.1),MAX_HEIGHT=f(1.3),SKIRT_DAMPING=f(.9);
const clamp=(value:number,limit:number)=>Math.max(-limit,Math.min(limit,value));

/** Vortex's CPlane::PreRender (iOS 0x10046ac30, 0x10046b0e0, 0x10046b3a0). */
export function bindNativeHovercraftVisuals(root:Object3D,skirtGeometry:{wheelbase:number;track:number;restZ:number;wheelRadius:number}){
 const blades=root.getObjectByName('static_prop');
 const blur=root.getObjectByName('moving_prop');
 const skirt=root.getObjectByName('misc_a');
 if(blur)blur.visible=false; // The original sets this atomic's alpha to zero.
 let previous=0,current=0,drawn=0;
 return {
  step(speed:number,timeStep:number,wheels:WheelAnimationPoses,forwardSpeed:number,rightSpeed:number){
   previous=current;
   current=f(current+f(speed*timeStep));
   while(current>FULL_TURN){current=f(current-FULL_TURN);previous-=FULL_TURN;}
   if(!skirt||timeStep===0)return;
   const {wheelbase,track,restZ,wheelRadius}=skirtGeometry;
   const fl=wheels.frontLeft.height,rl=wheels.rearLeft.height,fr=wheels.frontRight.height,rr=wheels.rearRight.height;
   const foreAft=clamp(f(f(f(f(fl-rl)+f(fr-rr))*.5)/wheelbase),MAX_TILT);
   const sideToSide=clamp(f(f(f(f(fr-fl)+f(rr-rl))*.5)/track),MAX_TILT);
   const mean=f(f(f(f(fl+fr)+rl)+rr)*.25);
   const height=Math.min(MAX_HEIGHT,f(1+f(f(mean-restZ)/-wheelRadius)));
   const keep=f(Math.pow(SKIRT_DAMPING,timeStep)),weight=f(1-keep),e=skirt.matrix.elements;
   e[2]=f(f(keep*e[2])+f(weight*sideToSide));
   e[6]=f(f(keep*e[6])+f(weight*foreAft));
   e[8]=clamp(f(rightSpeed*2),MAX_SHEAR);
   e[9]=clamp(f(forwardSpeed*2),MAX_SHEAR);
   e[10]=f(f(keep*e[10])+f(weight*height));
   skirt.matrixWorldNeedsUpdate=true;
  },
  update(alpha:number){
   const angle=f(2*(previous+(current-previous)*alpha));
   if(!blades||angle===drawn)return;
   drawn=angle;
   const e=blades.matrix.elements,s=f(Math.sin(angle)),c=f(Math.cos(angle));
   // Replace the local Y-axis rotation and keep the frame's position in the duct.
   blades.matrix.set(c,0,s,e[12],0,1,0,e[13],-s,0,c,e[14],0,0,0,1);
   blades.matrixWorldNeedsUpdate=true;
  },
 };
}
