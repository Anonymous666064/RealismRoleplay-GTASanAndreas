import type {Object3D} from 'three';
import {requireAsset} from '../assets/binary';
import {NATIVE_CAR_WHEELS,type CarWheel} from '../simulation/nativeDriveContacts';

/** Bind the base model once, before attaching parts. Each upgrade carries its own
 * DFF indices and names. Keep live nodes so animation still changes world poses. */
export function bindNativeCarFrames(root:Object3D,indices:Record<CarWheel,number>){
 const named=new Map<string,Object3D>();
 const wheels={} as Record<CarWheel,Object3D>;
 const corners=new Map(NATIVE_CAR_WHEELS.map(wheel=>[indices[wheel],wheel]));
 requireAsset(corners.size===4,'Wheel positions require distinct frames.');
 root.traverse(node=>{
  const index=node.userData.nativeFrame;
  if(!Number.isInteger(index))return;
  // Preserve the first match in scene traversal order for repeated names.
  if(node.name&&!named.has(node.name))named.set(node.name,node);
  const wheel=corners.get(index);
  if(wheel){
   requireAsset(!wheels[wheel]&&!node.matrixAutoUpdate,'Expected one imported matrix-owned wheel frame.');
   wheels[wheel]=node;
  }
 });
 for(const wheel of NATIVE_CAR_WHEELS)requireAsset(!!wheels[wheel],'Missing imported wheel frame.');
 return {root,named,wheels};
}
export type NativeCarFrames=ReturnType<typeof bindNativeCarFrames>;
