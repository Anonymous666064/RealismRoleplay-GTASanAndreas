import {Matrix4} from 'three';
import type {Vec3} from '../core/math';
import {nativeSuspensionLine} from './nativeSuspension';

type AircraftFrame={name:string;parent:number;matrix:readonly number[]};
const WHEEL_FRAMES=['wheel_lf_dummy','wheel_lb_dummy','wheel_rf_dummy','wheel_rb_dummy'] as const;

/** Plane GetWheelPosn accumulates the dummy's parents. Helicopter frames supply their local position. */
function aircraftWheelPosition(frames:readonly AircraftFrame[],index:number,plane:boolean){
 const matrix=new Matrix4().fromArray(frames[index].matrix);
 if(plane){
  let parent=frames[index].parent;
  for(let count=0;parent>=0&&count<frames.length;count++){
   matrix.premultiply(new Matrix4().fromArray(frames[parent].matrix));
   parent=frames[parent].parent;
  }
 }
 return {x:matrix.elements[12],y:matrix.elements[13],z:matrix.elements[14]};
}

/** Resolve the lines in FL, RL, FR, RR order. Coincident wheel dummies share one query and keep separate light bytes. */
export function aircraftSuspensionProbes(frames:readonly AircraftFrame[],plane:boolean,upper:number,lower:number,front?:number,rear?:number){
 const probes:{start:Vec3;lineLength:number;wheels:number[]}[]=[];
 for(const [wheel,name] of WHEEL_FRAMES.entries()){
  const index=frames.findIndex(f=>f.name===name),size=wheel%2===0?front:rear;
  if(index<0||size===undefined||size<=0)continue;
  const {start,lineLength}=nativeSuspensionLine(aircraftWheelPosition(frames,index,plane),upper,lower,size);
  const shared=probes.find(p=>p.lineLength===lineLength&&p.start.x===start.x&&p.start.y===start.y&&p.start.z===start.z);
  if(shared)shared.wheels.push(wheel);
  else probes.push({start,lineLength,wheels:[wheel]});
 }
 return probes;
}

/** CAutomobile::SetupSuspensionLines extends the model's min.z to the front-left line end. CPlane constructs
 * that automobile with suspension enabled; CEntity::GetDistanceFromCentreOfMassToBaseOfModel then reads it. */
export function aircraftBaseOffset(frames:readonly AircraftFrame[],minZ:number,lower:number,wheelSize:number|undefined,plane:boolean){
 const index=frames.findIndex(f=>f.name===WHEEL_FRAMES[0]);
 if(index<0||wheelSize===undefined)return -minZ;
 const {z}=aircraftWheelPosition(frames,index,plane),f=Math.fround,end=f(f(f(z)+f(lower))-f(f(wheelSize)/2));
 return -Math.min(minZ,end);
}
