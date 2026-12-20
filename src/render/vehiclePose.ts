import {Quaternion,Vector3,type Object3D} from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type {Vec3} from '../core/math';
type VehiclePoseInput={body:RAPIER.RigidBody;previous:Vec3;previousRotation:RAPIER.Rotation};
const current=new Quaternion(),lastPosition=new Vector3(),lastRotation=new Quaternion();
/** Recompose a vehicle root and bring its whole hierarchy's world matrices up to date now. Deferring that to
 * the renderer's pass is not safe: three's updateWorldMatrix(true, false), which getWorldPosition and
 * localToWorld use, clears the root's dirty flag without touching its children, so a seat or dummy query
 * between here and the render would leave the body drawn where it was. */
export function composeVehicleRoot(root:Object3D){root.updateMatrix();root.updateMatrixWorld(true);}
/** Set the local transform from both fixed-step endpoints. Leave the matrices for the caller to compose. */
export function interpolateVehicleTransform(root:Object3D,vehicle:VehiclePoseInput,alpha:number){
  root.matrixAutoUpdate=false;
  const p=vehicle.body.translation(),a=vehicle.previous;
  root.position.set(a.x+(p.x-a.x)*alpha,a.y+(p.y-a.y)*alpha,a.z+(p.z-a.z)*alpha);
  current.copy(vehicle.body.rotation());
  root.quaternion.copy(vehicle.previousRotation).slerp(current,alpha);
}
/** Recompose only when the pose moved so a parked vehicle's hierarchy stays cached. */
export function interpolateVehiclePose(root:Object3D,vehicle:VehiclePoseInput,alpha:number){
  lastPosition.copy(root.position);lastRotation.copy(root.quaternion);
  interpolateVehicleTransform(root,vehicle,alpha);
  if(!root.position.equals(lastPosition)||!root.quaternion.equals(lastRotation)||root.userData.poseComposed!==true){composeVehicleRoot(root);root.userData.poseComposed=true;}
}
