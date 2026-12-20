import RAPIER from '@dimforge/rapier3d-compat';

type Point={x:number;y:number;z:number};
export interface HeardGunshot {
 muzzle:Point;
 origin:Point;
 silent:boolean;
 byPlayer:boolean;
 sourcePedType?:string;
 sourceBody?:RAPIER.RigidBody;
}

/** CEventGunShot::AffectsPed (iOS 0x1002888e0): ambient peds keep 45; mission peds use the positive global override,
 * otherwise GetPedFOVRange (max of hearing/seeing). SET_SENSE_RANGE sets both of those fields together. */
export const GUN_SHOT_SENSE_RANGE=45;
export function gunshotSenseRange(mission:boolean,override:number,fovRange:number){
 const f=Math.fround;return mission?f(f(override)>0?override:fovRange):GUN_SHOT_SENSE_RANGE;
}
/** Native entity-origin distance and inclusive radius, in native x/y/z order. The executable rejects only `>`;
 * unordered float comparisons therefore pass as well. */
export function gunshotWithinRange(from:{x:number;y:number;z:number},to:{x:number;y:number;z:number},range:number){
 const f=Math.fround,dx=f(f(from.x)-f(to.x)),dy=f(f(from.y)-f(to.y)),dz=f(f(from.z)-f(to.z)),sq=f(f(f(dx*dx)+f(dy*dy))+f(dz*dz)),r=f(range);
 return !(sq>f(r*r));
}

/** CEventGunShotWhizzedBy::AffectsPed uses a squared componentwise product, not a dot product. */
export function gunshotWhizzedBy(start:Point,end:Point,ped:Point){
 const f=Math.fround;
 const x=f(f(end.x)-f(start.x)),y=f(f(end.y)-f(start.y)),z=f(f(end.z)-f(start.z));
 const lengthSquared=f(f(f(x*x)+f(y*y))+f(z*z));
 const scale=lengthSquared<=0?1:f(1/f(Math.sqrt(lengthSquared)));
 const dx=lengthSquared<=0?1:f(x*scale),dy=f(y*scale),dz=f(z*scale);
 const px=f(f(f(ped.x)-f(start.x))*dx),py=f(f(f(ped.y)-f(start.y))*dy),pz=f(f(f(ped.z)-f(start.z))*dz);
 const along=f(f(f(px*px)+f(py*py))+f(pz*pz));
 if(!(along>0))return false;
 const missX=f(f(ped.x)-f(f(dx*along)+f(start.x))),missY=f(f(ped.y)-f(f(dy*along)+f(start.y)));
 return f(f(missX*missX)+f(missY*missY))<4;
}

/** Silenced fire requires a forward-facing listener and an unobstructed muzzle in renderer coordinates. */
export function canSeeGunshot(world:RAPIER.World,eye:Point,heading:number,muzzle:Point,listenerBody:RAPIER.RigidBody,sourceBody?:RAPIER.RigidBody){
 const x=muzzle.x-eye.x,y=muzzle.y-eye.y,z=muzzle.z-eye.z;
 if(x*Math.sin(heading)+z*Math.cos(heading)<=0)return false;
 const length=Math.hypot(x,y,z);
 return length<=1e-3||!world.castRay(new RAPIER.Ray(eye,{x:x/length,y:y/length,z:z/length}),
  length,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,listenerBody,c=>!sourceBody||c.parent()?.handle!==sourceBody.handle);
}
