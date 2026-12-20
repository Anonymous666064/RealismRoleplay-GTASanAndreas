import RAPIER from '@dimforge/rapier3d-compat';
/** FREEZE_CAR_POSITION holds motion without removing the vehicle from world collision. Rapier's kinematic body
 * represents that physical constraint; the prior body mode is restored when the script releases it. */
const held=new WeakMap<RAPIER.RigidBody,{type:RAPIER.RigidBodyType;linear?:RAPIER.Vector;angular?:RAPIER.Vector}>();
const atRest={x:0,y:0,z:0};
const floatVelocity=(v:RAPIER.Vector):RAPIER.Vector=>({x:Math.fround(v.x),y:Math.fround(v.y),z:Math.fround(v.z)});

/** A position-driven body ignores velocity writes. The script can still read one before ApplyMoveSpeed clears it. */
export function setScriptVehicleLinearVelocity(body:RAPIER.RigidBody,velocity:RAPIER.Vector){
 const state=held.get(body);
 if(state)state.linear=floatVelocity(velocity);
 else body.setLinvel(velocity,true);
}
export function frozenVehicleLinearVelocity(body:RAPIER.RigidBody):Readonly<RAPIER.Vector>{
 return held.get(body)?.linear??atRest;
}

/** Keep a scripted turn-rate write through a same-frame release, as with linear velocity. */
export function setScriptVehicleAngularVelocity(body:RAPIER.RigidBody,velocity:RAPIER.Vector,add:boolean){
 const state=held.get(body);
 if(add){
  const previous=state?state.angular??atRest:body.angvel();
  velocity={x:previous.x+velocity.x,y:previous.y+velocity.y,z:previous.z+velocity.z};
 }
 if(state)state.angular=floatVelocity(velocity);
 else body.setAngvel(velocity,true);
}

/** A recording changes the mode the vehicle returns to once the script releases its freeze. */
export function setFrozenVehiclePlaybackMode(body:RAPIER.RigidBody,playing:boolean,releasedType:RAPIER.RigidBodyType){
 const state=held.get(body);
 if(!state)return false;
 if(playing)state.type=RAPIER.RigidBodyType.KinematicVelocityBased;
 else if(state.type===RAPIER.RigidBodyType.KinematicVelocityBased)state.type=releasedType;
 return true;
}

export function syncFrozenVehicle(body:RAPIER.RigidBody,frozen:boolean,preserveKinematic=false,preserveVelocity=false){
 let state=held.get(body);
 if(!frozen&&!state)return false;
 if(!body.isValid())return false;
 if(frozen){
  const type=body.bodyType();
  if(!state){
   state={type};held.set(body,state);
   // 0574 sets the hold flags without the immediate speed reset from 0519.
   if(preserveVelocity){state.linear=body.linvel();state.angular=body.angvel();}
  }else if(!preserveVelocity){state.linear=undefined;state.angular=undefined;}
  if(type!==RAPIER.RigidBodyType.KinematicPositionBased){
   state.type=type;
   body.setLinvel(atRest,true);body.setAngvel(atRest,true);
   body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
  }
  body.setNextKinematicTranslation(body.translation());body.setNextKinematicRotation(body.rotation());
 }else if(state){
  // Playback may have taken a different body mode while frozen. An attachment can own the same kinematic mode;
  // the host tells release to leave it in place rather than restoring the pre-attachment dynamic mode.
  if(!preserveKinematic&&state.type!==RAPIER.RigidBodyType.KinematicPositionBased&&body.bodyType()===RAPIER.RigidBodyType.KinematicPositionBased){
   body.setBodyType(state.type,true);
   body.setLinvel(state.linear??atRest,true);body.setAngvel(state.angular??atRest,true);
  }
  held.delete(body);
 }
 return frozen;
}
