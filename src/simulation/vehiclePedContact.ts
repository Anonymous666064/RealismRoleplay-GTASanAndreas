import RAPIER from '@dimforge/rapier3d-compat';
import {carHitsPed,type PedCarImpact} from '../combat/nativeCarPedHit';
import {VEHICLE_ELASTICITY} from './nativeObjectDamage';

type V={x:number;y:number;z:number};
const toNative=(v:V)=>({x:v.x,y:-v.z,z:v.y});
const velocity=(v:V)=>({x:v.x/50,y:-v.z/50,z:v.y/50});
const probe=new RAPIER.Capsule(.6,.42);

/** CPhysical::ProcessCollisionSectorList keeps the strongest impact on a pedestrian.
 * Rapier gives a world-space normal from the pedestrian towards the vehicle.
 * carHitsPed expects native axes and velocities per 20 ms. */
export function vehiclePedContact(body:RAPIER.RigidBody,physics:{mass:number;turnMass:number},
 at:V,rotation:RAPIER.Rotation,pedVelocity:V){
 const com=body.worldCom(),linear=body.linvel(),moveSpeed=velocity(linear),turnSpeed=velocity(body.angvel());
 const pedMove=velocity(pedVelocity);
 let strongest:{impact:PedCarImpact;normal:V;point:V;linear:V;moveSpeed:V}|undefined;
 for(let i=0;i<body.numColliders();i++){
  const collider=body.collider(i);
  if(collider.isSensor()||!collider.isEnabled())continue;
  const contact=collider.contactShape(probe,at,rotation,0);
  if(!contact)continue;
  const point=contact.point1,normal=contact.normal2;
  const offset=toNative({x:point.x-com.x,y:point.y-com.y,z:point.z-com.z});
  const impact=carHitsPed({mass:physics.mass,turnMass:physics.turnMass,elasticity:VEHICLE_ELASTICITY,offset,moveSpeed,turnSpeed},pedMove,toNative(normal));
  if(impact&&impact.pedIntensity>(strongest?.impact.pedIntensity??0))strongest={impact,normal,point,linear,moveSpeed};
 }
 return strongest;
}
