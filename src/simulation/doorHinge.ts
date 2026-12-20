import type RAPIER from '@dimforge/rapier3d-compat';

export interface DoorHinge {
  startAngle: number;
  moving: boolean;
  open: boolean;
}

// Map collision is baked in the placed orientation, so a map hinge starts at
// zero. Script doors carry their initial heading on the body instead.
export function stepDoorHinge(body:RAPIER.RigidBody, door:DoorHinge, previous:number, seconds:number, sound?:()=>void) {
  if (body.isSleeping()) return;
  if (door.startAngle < -1000) door.startAngle = previous;
  const home = door.startAngle, q = body.rotation();
  let heading = Math.atan2(2*(q.w*q.y+q.x*q.z), 1-2*(q.x*q.x+q.y*q.y));
  if (heading > home+Math.PI) heading -= Math.PI*2;
  else if (heading < home-Math.PI) heading += Math.PI*2;

  // CPhysical::ApplySpeed limits travel to 108 degrees and rebounds at one
  // fifth speed. Rapier integrates the contact before this correction.
  let speed = body.angvel().y/50;
  const limit = Math.PI*.6, offset = heading-home;
  if (Math.abs(offset)>limit) {
    heading = home+Math.sign(offset)*limit;
    body.setRotation({x:0,y:Math.sin(heading/2),z:0,w:Math.cos(heading/2)},true);
    if (speed*offset>0) speed *= -.2;
  }
  while (previous>home+Math.PI) previous -= Math.PI*2;
  while (previous<home-Math.PI) previous += Math.PI*2;
  if (door.moving && Math.abs(previous-home)>=.001 && Math.abs(heading-home)>=.001 && (previous-home)*(heading-home)<0) speed=0;
  if (Math.abs(home-heading)>Math.PI/6) door.open=true;
  const diff = Math.max(-.3,Math.min(.3,home-heading));
  if (diff!==0 && door.moving && seconds>0) sound?.();
  if (diff>0 && speed<.02 || diff<0 && speed>-.02) speed += seconds*50*.002*diff;
  body.setAngvel({x:0,y:speed*50,z:0},true);
  if (Math.abs(diff)<.01 && (door.moving || Math.abs(speed)<.01)) {
    body.setLinvel({x:0,y:0,z:0},false);
    body.setAngvel({x:0,y:0,z:0},false);
    body.sleep();
  }
}

// Kinematic walkers stop at a controller margin and never impart a physical
// impulse. Limit the push to an unlocked door actually hit on this sweep.
const swingBodies = new WeakSet<RAPIER.RigidBody>();
export function registerSwingDoor(body:RAPIER.RigidBody) {
  swingBodies.add(body);
}

export function pushSwingDoor(hit:RAPIER.CharacterCollision, desired:RAPIER.Vector3) {
  const body = hit.collider?.parent();
  if (!body || !swingBodies.has(body) || !body.isDynamic()) return;
  const normal=hit.normal1, length=Math.hypot(desired.x,desired.z);
  if (length<1e-5) return;
  const closing=-(desired.x*normal.x+desired.z*normal.z)/length;
  if (closing<=.1) return;
  const pivot=body.translation(), point=hit.witness1;
  const arm=(point.x-pivot.x)*normal.z-(point.z-pivot.z)*normal.x;
  // Approximate hand pressure by a bounded angular speed. A glancing
  // contact near the hinge has less leverage than a head-on push.
  const speed=Math.max(-3.5,Math.min(3.5,arm*closing*6));
  if (Math.abs(speed)<.1 || (speed-body.angvel().y)*speed<=0) return;
  body.setAngvel({x:0,y:speed,z:0},true);
}
