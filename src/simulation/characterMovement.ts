import {pushSwingDoor} from './doorHinge';
import RAPIER from '@dimforge/rapier3d-compat';

export type PedPlacement = 'origin' | 'feet';
export const RESTING_CONTACT_DEPTH = .02;
export const CHARACTER_LIFT_LIMIT = 3;

/** Find the same vertical escape pose with either live or candidate terrain. */
export function findLiftedCharacterHeight(y: number, overlaps: (height: number) => boolean) {
  if (!overlaps(y)) return undefined;
  for (let rise = .25; rise <= CHARACTER_LIFT_LIMIT; rise += .25) {
    if (!overlaps(y + rise)) return y + rise;
  }
  return undefined;
}

/** Find a clear capsule pose above a fixed-world overlap, within the controller's recovery range. */
export function liftedCharacterCenter(
  world: RAPIER.World, collider: RAPIER.Collider, center: RAPIER.Vector3, ignored?: ReadonlySet<number>,
) {
  const shape = collider.shape, rotation = collider.rotation(), body = collider.parent() ?? undefined;
  const flags = RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
  const filter = ignored && ((candidate: RAPIER.Collider) => !ignored.has(candidate.handle));
  const overlaps = (y: number) => !!world.intersectionWithShape({ x: center.x, y, z: center.z }, rotation, shape,
    flags, undefined, collider, body, filter);
  return findLiftedCharacterHeight(center.y, overlaps);
}
/** CPhysical::ProcessShiftSectorList sums contact normals and uses the deepest contact.
 * Restrict this correction to sideways overlaps within the capsule radius. Leave floors,
 * ceilings and deeper intersections to the existing vertical recovery and movement. */
export function characterWallShift(
  center: RAPIER.Vector3, shape: RAPIER.Shape, rotation: RAPIER.Rotation, colliders: Iterable<RAPIER.Collider>,
) {
  let x = 0, z = 0, depth = 0;
  for (const collider of colliders) {
    const hit = collider.contactShape(shape, center, rotation, 0);
    if (!hit || hit.distance >= -RESTING_CONTACT_DEPTH) continue;
    // Allow for contact rounding at the 30 cm radius of the standing and crouching capsules.
    if (Math.abs(hit.normal1.y) > .1 || hit.distance < -.3001) return undefined;
    x += hit.normal1.x;
    z += hit.normal1.z;
    depth = Math.max(depth, -hit.distance);
  }
  const length = Math.hypot(x, z);
  if (!depth || length < .001) return undefined;
  const scale = depth * (1.5 * depth > .3 ? 1.8 : 1.5) / Math.max(1, length);
  return { x: center.x + x * scale, y: center.y, z: center.z + z * scale };
}

// A foot coordinate can be just below the road mesh. Match the controller's
// 25 mm gap so it starts outside the floor, including on a walkable incline.
const PED_GAP = .025;
function clearShallowFloor(center: RAPIER.Vector3, shape: RAPIER.Shape, fixed: readonly RAPIER.Collider[]) {
  if (!(shape instanceof RAPIER.Capsule)) return center;
  const { halfHeight, radius } = shape;
  // Stay within both controllers' step heights (30 cm standing, 10 crouched).
  const limit = halfHeight < .5 ? .1 : .3;
  const probe = limit + PED_GAP;
  const feet = center.y - halfHeight - radius;
  const ray = new RAPIER.Ray({ ...center, y: feet + probe }, { x: 0, y: -1, z: 0 });
  let rise = 0;
  for (const collider of fixed) {
    const hit = collider.castRayAndGetNormal(ray, probe + PED_GAP, true);
    if (!hit || hit.timeOfImpact <= 0 || hit.normal.y < Math.SQRT1_2) continue;
    const lift = probe - hit.timeOfImpact + (radius + PED_GAP) / hit.normal.y - radius;
    if (lift <= limit + PED_GAP + .0001) rise = Math.max(rise, lift);
  }
  return rise ? { ...center, y: center.y + rise } : center;
}

/** Preview and live placement must try the same correction. A floor overlap
 * would otherwise veto the wall shift even if both contacts can be cleared. */
export function characterPlacementShift(
  center: RAPIER.Vector3, shape: RAPIER.Shape, rotation: RAPIER.Rotation, fixed: readonly RAPIER.Collider[],
) {
  const raised = clearShallowFloor(center, shape, fixed);
  const pose = characterWallShift(raised, shape, rotation, fixed) ?? raised;
  return pose === center ? undefined : pose;
}

/** Only on release from scripted placement. Reject a push into another fixed obstruction. */
export function shiftedCharacterCenter(
  world: RAPIER.World, collider: RAPIER.Collider, center: RAPIER.Vector3, ignored?: ReadonlySet<number>,
) {
  const shape = collider.shape, rotation = collider.rotation();
  const fixed: RAPIER.Collider[] = [];
  // Cover the capsule, its lateral shift (up to 54 cm) and a shallow rise.
  world.collidersWithAabbIntersectingAabb(center, { x: 1, y: 1.25, z: 1 }, candidate => {
    const parent = candidate.parent();
    if (!candidate.isSensor() && candidate.isEnabled() && parent?.isFixed() !== false && parent?.isEnabled() !== false &&
        candidate.handle !== collider.handle && !ignored?.has(candidate.handle)) fixed.push(candidate);
    return true;
  });
  const pose = characterPlacementShift(center, shape, rotation, fixed);
  if (!pose || fixed.some(candidate => (candidate.contactShape(shape, pose, rotation, 0)?.distance ?? 0) < -RESTING_CONTACT_DEPTH)) return undefined;
  return pose;
}

/** Substep long strides so fast sprint roots cannot tunnel low ceilings. Lag
 * spikes (dt clamped to 100 ms upstream) split into ≤15 cm substeps (≤6),
 * resolving lateral before gravity per substep so floor contact never consumes
 * the sweep. Crouched seam-climbing is handled by the stance autostep in
 * Simulation instead of finer global substeps. */
/** Colliders the last sweep ran into, for contact responses the controller itself does not apply. */
function sweptColliders(controller: RAPIER.KinematicCharacterController, into: Set<number> | undefined, desired:RAPIER.Vector3) {
  if (!into) return;
  const count = controller.numComputedCollisions();
  for (let i = 0; i < count; i++) {
    const hit = controller.computedCollision(i);
    if (hit?.collider) {
      into.add(hit.collider.handle);
      if (hit.normal1.y<.8) pushSwingDoor(hit,desired);
    }
  }
}
const NO_HITS: ReadonlySet<number> = new Set();
type ColliderFilter = (collider: RAPIER.Collider) => boolean;
// At large coordinates a standing capsule can be a fraction of a millimetre
// inside the controller margin. Rapier repeatedly reports the same flat floor
// at time zero and spends the entire sweep without advancing. Retry from just
// above that contact, using the same collision filter and snap-to-ground.
function retryFloorContact(controller:RAPIER.KinematicCharacterController,collider:RAPIER.Collider,
  desired:RAPIER.Vector3,hits:Set<number>|undefined,filter?:ColliderFilter){
  const count=controller.numComputedCollisions();
  if(count<2)return;
  for(let i=0;i<count;i++){
    const c=controller.computedCollision(i);
    if(!c||c.toi!==0||c.normal1.y<.999)return;
  }
  const start=collider.translation(),lift=.002;
  try{
    collider.setTranslation({...start,y:start.y+lift});
    const rise=collider.translation().y-start.y;
    controller.computeColliderMovement(collider,{x:desired.x,y:0,z:desired.z},undefined,undefined,filter);
    const step=controller.computedMovement();
    if(!controller.computedGrounded()||step.x*desired.x+step.z*desired.z<=0||Math.abs(step.y+rise)>lift)return;
    sweptColliders(controller,hits,desired);
    return {x:step.x,y:step.y+rise,z:step.z};
  }finally{collider.setTranslation(start);}
}
function moveOnce(controller: RAPIER.KinematicCharacterController, collider: RAPIER.Collider, desired: RAPIER.Vector3, hits: Set<number> | undefined, filter?: ColliderFilter) {
  if (desired.y >= 0 || (desired.x === 0 && desired.z === 0)) {
    controller.computeColliderMovement(collider, desired, undefined, undefined, filter);sweptColliders(controller, hits, desired);
    const movement = controller.computedMovement();
    // At map edges a rounded capsule position can sit just inside the wall margin.
    // If gravity spent its entire sweep on the same vertical face, let Rapier
    // sweep away from it by 2 mm while falling. Keep all obstacles in the query.
    if (desired.y < 0 && movement.y === 0 && !controller.computedGrounded() && controller.numComputedCollisions() >= 2) {
      const first = controller.computedCollision(0);
      const last = controller.computedCollision(controller.numComputedCollisions() - 1);
      if (first?.toi === 0 && last?.toi === 0 && first.collider === last.collider &&
          Math.abs(first.normal1.y) < .001 && first.normal1.x * last.normal1.x + first.normal1.z * last.normal1.z > .999) {
        const away = { x: first.normal1.x * .002, y: desired.y, z: first.normal1.z * .002 };
        controller.computeColliderMovement(collider, away, undefined, undefined, filter);
        sweptColliders(controller, hits, away);
        return { movement: controller.computedMovement(), grounded: controller.computedGrounded(), hits: hits ?? NO_HITS };
      }
    }
    return { movement, grounded: controller.computedGrounded(), hits: hits ?? NO_HITS };
  }
  controller.computeColliderMovement(collider, { x: desired.x, y: 0, z: desired.z }, undefined, undefined, filter);sweptColliders(controller, hits, desired);
  const lateral = controller.computedMovement();
  // Grounded after the lateral sweep (snap-to-ground keeps a walker on the floor), a downward sweep cannot
  // move the capsule further: skip it. This halves the controller work of every walking ped.
  if (controller.computedGrounded()) {
    const retry=lateral.x===0&&lateral.z===0?retryFloorContact(controller,collider,desired,hits,filter):undefined;
    return { movement: retry??lateral, grounded: true, hits: hits ?? NO_HITS };
  }
  // Query only: restore the world-space collider pose before the body is integrated.
  const start = collider.translation();
  try {
    collider.setTranslation({ x: start.x + lateral.x, y: start.y + lateral.y, z: start.z + lateral.z });
    controller.computeColliderMovement(collider, { x: 0, y: desired.y, z: 0 }, undefined, undefined, filter);
    const vertical = controller.computedMovement();
    return { movement: { x: lateral.x + vertical.x, y: lateral.y + vertical.y, z: lateral.z + vertical.z }, grounded: controller.computedGrounded(), hits: hits ?? NO_HITS };
  } finally {
    collider.setTranslation(start);
  }
}
/** Resolve lateral travel before gravity so persistent floor contact cannot consume the lateral sweep. `filter`
 * drops colliders from every sweep (a fallen ped ignores the car parked over it, which would otherwise push it
 * through the road). */
export function characterMovement(controller: RAPIER.KinematicCharacterController, collider: RAPIER.Collider, desired: RAPIER.Vector3, filter?: ColliderFilter, collectHits = true) {
 const lateralLen = Math.hypot(desired.x, desired.z);
 const hits = collectHits ? new Set<number>() : undefined;
 if (lateralLen <= 0.15) return moveOnce(controller, collider, desired, hits, filter);
 const steps = Math.min(6, Math.ceil(lateralLen / 0.15));
  const stride = { x: desired.x / steps, y: desired.y / steps, z: desired.z / steps };
  const origin = collider.translation();
  let mx = 0, my = 0, mz = 0, grounded = false;
  try {
    for (let i = 0; i < steps; i++) {
      const part = moveOnce(controller, collider, stride, hits, filter);
      // Only the following sweep uses this temporary pose.
      if (i + 1 < steps) {
        const now = collider.translation();
        collider.setTranslation({ x: now.x + part.movement.x, y: now.y + part.movement.y, z: now.z + part.movement.z });
      }
      mx += part.movement.x; my += part.movement.y; mz += part.movement.z;
      grounded = part.grounded;
    }
  } finally {
    // Restore exactly: the caller integrates via setNextKinematicTranslation.
    collider.setTranslation(origin);
  }
  return { movement: { x: mx, y: my, z: mz }, grounded, hits: hits ?? NO_HITS };
}
