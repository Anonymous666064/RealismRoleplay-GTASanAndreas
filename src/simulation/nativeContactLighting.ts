import RAPIER from '@dimforge/rapier3d-compat';
import {nativeCollisionSurface} from './nativeWheelSurface';
import type {InstalledCollisionSource} from './nativeScene';
import type {Vec3} from '../core/math';
import {PED_SOLVER_GROUPS} from './solverGroups';
export {nativeContactBrightness} from '../assets/collisionLighting';
/** The decoded CPhysical contact brightness shared by a vehicle and its occupants. */
export interface VehicleContactLighting {contactBrightness(night:number):number}
const f=Math.fround;
/** SetupLightingForEntity's contact/ambient factor, before generated point lights. */
export function nativeContactLightMultiplier(ambient:readonly number[],contact:number){
 if(ambient.length!==3||ambient.some(v=>!Number.isFinite(v)||v<0||v>1)||!Number.isFinite(contact)||contact<0||contact>1)throw new Error('Invalid native entity lighting inputs.');
 const mean=f(f(f(ambient[0]+ambient[2])+ambient[1])*f(1/3));
 return f(f(f(mean+contact)*f(.95))+f(.05));
}
/** CPed::ProcessEntityCollision (iOS 0x100327cc8) filters the player toward the supplied contact in 50 Hz time. */
export function nativePlayerGroundBrightness(previous:number,target:number,timeStep:number){
 const weight=f(f(timeStep)*f(.1));
 return f(f(target*weight)+f(previous*f(1-weight)));
}
const supportRay=new RAPIER.Ray({x:0,y:0,z:0},{x:0,y:-1,z:0});
const canSupportPed=(collider:RAPIER.Collider)=>collider.solverGroups()!==PED_SOLVER_GROUPS;
/** Bounded query under the feet after the movement controller has resolved support. */
export function sampleNativeGroundHit(world:RAPIER.World,foot:Vec3,ped:RAPIER.Collider){
 if(!Number.isFinite(foot.x)||!Number.isFinite(foot.y)||!Number.isFinite(foot.z))throw new Error('Invalid ground lighting position.');
 const origin=supportRay.origin;origin.x=foot.x;origin.y=foot.y+.15;origin.z=foot.z;
 const hit=world.castRayAndGetNormal(supportRay,.5,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,ped,undefined,canSupportPed);
 if(!hit||hit.normal.y<.5)return;
 return hit;
}
export function nativeGroundSurface(hit:RAPIER.RayColliderIntersection,record:InstalledCollisionSource|undefined){
 if(!record)return;
 const surface=nativeCollisionSurface(record.source,hit);if(!surface)return;
 return {material:surface.material,light:surface.light,modelName:record.modelName,faceIndex:surface.faceIndex,normal:{x:hit.normal.x,y:hit.normal.y,z:hit.normal.z}};
}
export function sampleNativeGroundLighting(world:RAPIER.World,foot:Vec3,ped:RAPIER.Collider,sources:ReadonlyMap<number,InstalledCollisionSource>){
 const hit=sampleNativeGroundHit(world,foot,ped);
 return hit&&nativeGroundSurface(hit,sources.get(hit.collider.handle));
}
