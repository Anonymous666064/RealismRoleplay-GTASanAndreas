import {Quaternion,Vector3} from 'three';
import type {ColModel} from '../assets/col';
import type {BoxFootprint} from './nativeWalkRoundCar';

type Position={x:number;y:number;z:number};
type Rotation=Position&{w:number};
type Bounds={min:readonly number[];max:readonly number[]};

/** CTaskComplexWalkRoundObject::ControlSubTask aborts once its obstacle moves a quarter unit or
 * the dot product of either cached basis axis with its current direction drops below 0.9. */
export function walkRoundObjectPoseChanged(from:Position,rotation:Rotation,to:Position,current:Rotation){
 if((to.x-from.x)**2+(to.y-from.y)**2+(to.z-from.z)**2>.0625)return true;
 // Vector part of the relative rotation. The original compares the forward and up axes.
 const {x,y,z,w}=rotation;
 const dx=w*current.x-x*current.w-y*current.z+z*current.y;
 const dy=w*current.y-y*current.w-z*current.x+x*current.z;
 const dz=w*current.z-z*current.w-x*current.y+y*current.x;
 return Math.fround(1-2*(dx*dx+dy*dy))<Math.fround(.9)||Math.fround(1-2*(dx*dx+dz*dz))<Math.fround(.9);
}

/** CPedGeometryAnalyser projects the COL bounds along their dominant horizontal axis. For tall objects it
 * builds the box from the collision primitives within one unit of the ped's origin height. */
export function objectWalkRoundFootprint(col:ColModel,position:Position,rotation:Rotation,originY:number):BoxFootprint|undefined{
 const q=new Quaternion(rotation.x,rotation.y,rotation.z,rotation.w);
 const axes=[new Vector3(1,0,0),new Vector3(0,0,-1),new Vector3(0,1,0)].map(axis=>axis.applyQuaternion(q));
 const bounds=col.bounds.max[2]-col.bounds.min[2]>6&&(col.boxes.length||col.spheres.length)
  ?boundPrimitivesAtHeight(col,axes,originY-position.y):col.bounds;
 if(!bounds)return undefined;

 const half=bounds.min.map((min,i)=>(bounds.max[i]-min)/2);
 const center=new Vector3(position.x,position.y,position.z);
 let principal=0,best=0;
 for(const [i,axis] of axes.entries()){
  center.addScaledVector(axis,(bounds.min[i]+bounds.max[i])/2);
  const weight=half[i]*(axis.x*axis.x+axis.z*axis.z);
  if(weight>best){best=weight;principal=i;}
 }
 if(best<=0)return undefined;
 const axis=axes[principal],horizontal=Math.hypot(axis.x,axis.z);
 const forward={x:axis.x/horizontal,z:axis.z/horizontal};
 let halfLength=0,halfWidth=0;
 for(const [i,axis] of axes.entries()){
  halfLength+=Math.abs(axis.x*forward.x+axis.z*forward.z)*half[i];
  halfWidth+=Math.abs(axis.z*forward.x-axis.x*forward.z)*half[i];
 }
 return {center:{x:center.x,z:center.z},forward,halfLength,halfWidth};
}

function boundPrimitivesAtHeight(col:ColModel,axes:readonly Vector3[],height:number):Bounds|undefined{
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 const vertical=(local:readonly number[])=>local[0]*axes[0].y+local[1]*axes[1].y+local[2]*axes[2].y;
 const include=(bounds:Bounds)=>{
  for(let i=0;i<3;i++){
   min[i]=Math.min(min[i],bounds.min[i]);
   max[i]=Math.max(max[i],bounds.max[i]);
  }
 };
 for(const box of col.boxes){
  const center=box.min.map((min,i)=>(box.max[i]+min)/2);
  const radius=box.min.reduce((radius,min,i)=>radius+Math.abs(axes[i].y)*(box.max[i]-min)/2,0);
  if(Math.abs(vertical(center)-height)<=radius+1)include(box);
 }
 for(const sphere of col.spheres){
  if(Math.abs(vertical(sphere.center)-height)<=sphere.radius+1){
   include({min:sphere.center.map(value=>value-sphere.radius),max:sphere.center.map(value=>value+sphere.radius)});
  }
 }
 return Number.isFinite(min[0])?{min,max}:undefined;
}
