import type {DffModel} from './dff';
import {requireAsset} from './binary';
import {resolveCarWheelFrames} from './carWheelFrames';
import {NATIVE_CAR_WHEELS,type CarWheel} from '../simulation/nativeDriveContacts';

/** Hide damaged variants and mount the authored wheel meshes on the car's dummies.
 * MoveObjectsCB reassigns frames without preserving child transforms. */
export function prepareCarModel(model:DffModel,wheels:Record<CarWheel,number>=resolveCarWheelFrames(model)):DffModel {
  requireAsset(new Set(NATIVE_CAR_WHEELS.map(w=>wheels[w])).size===4,'Car requires four distinct wheel frames.');
  for(const wheel of NATIVE_CAR_WHEELS)requireAsset(Number.isInteger(wheels[wheel])&&wheels[wheel]>=0&&wheels[wheel]<model.frames.length,'Invalid car wheel frame.');
  const belongs=(frame:number,ancestor:number)=>{
    for(let count=0;frame>=0;count++){
      requireAsset(count<model.frames.length&&frame<model.frames.length,'Invalid car frame hierarchy.');
      if(frame===ancestor)return true;
      frame=model.frames[frame].parent;
    }
    return false;
  };
  const sourceIndices=model.atomics.flatMap((a,i)=>belongs(a.frame,wheels.frontRight)?[i]:[]);
  let frontIndex=sourceIndices[0],rearIndex:number|undefined;
  if(sourceIndices.length>1){
    // A staggered layout stores the front mesh and the rear mesh as siblings under the right front dummy.
    const named=(name:string)=>sourceIndices.find(i=>{
      const frame=model.frames[model.atomics[i].frame];
      return frame.parent===wheels.frontRight&&frame.name.toLowerCase()===name;
    });
    const front=named('wheel'),rear=named('wheel01');
    requireAsset(sourceIndices.length===2&&front!==undefined&&rear!==undefined,'Ambiguous car wheel layout.');
    frontIndex=front;rearIndex=rear;
  }
  for(const wheel of NATIVE_CAR_WHEELS)if(wheel!=='frontRight')
    requireAsset(!model.atomics.some(a=>belongs(a.frame,wheels[wheel])),'Car wheel clone target already contains an atomic.');
  const atomics=model.atomics.map(a=>({...a,flags:model.frames[a.frame].name.includes('_dam')?0:a.flags}));
  // A model with wheel dummies but no wheel atomic (the Vortex hovercraft) keeps its suspension lines and no wheel meshes.
  if(!sourceIndices.length)return {...model,atomics};
  const front=atomics[frontIndex],rear=rearIndex===undefined?front:atomics[rearIndex];
  front.frame=wheels.frontRight;
  if(rearIndex!==undefined)rear.frame=wheels.rearRight;
  for(const wheel of NATIVE_CAR_WHEELS){
    if(wheel==='frontRight'||(wheel==='rearRight'&&rearIndex!==undefined))continue;
    const mesh=wheel==='rearLeft'||wheel==='rearRight'?rear:front;
    atomics.push({...mesh,frame:wheels[wheel]});
  }
  // Keep empty source frames and all geometry immutable for raw inspection.
  return {...model,atomics};
}
