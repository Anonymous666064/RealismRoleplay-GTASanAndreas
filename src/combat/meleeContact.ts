import RAPIER from '@dimforge/rapier3d-compat';
import { PED_SOLVER_GROUPS } from '../simulation/solverGroups';
import { MELEE_HIT_LEVELS, type NativeMeleeStage } from '../simulation/nativeMelee';
import { PED_ORIGIN_HEIGHT } from '../simulation/nativeSwim';
import type { PedHitSphere } from './nativePedHitSpheres';

const STRIKE_FORWARD = .7; // START_LEVELS, melee.dat
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

/** FindTargetOnGround bounds an explicit target in that ped's forward and right axes. */
export function groundMeleeTargetWithinReach(dx: number, dz: number, targetHeading: number, radius: number, headLow: boolean, ducking: boolean) {
  if (!headLow && !ducking) return false;
  const sin = Math.sin(targetHeading), cos = Math.cos(targetHeading);
  const reach = STRIKE_FORWARD + radius;
  return Math.abs(dx * sin + dz * cos) < reach + (headLow ? .4 : 0)
    && Math.abs(dx * cos - dz * sin) < reach + .2;
}

/** ProcessPed transforms the melee.dat hit level through the ped's pose. AMOVING adds the movement in this step.
 * FightStrike checks extended levels a second time, 1.5 radii farther along the forward axis. */
export function meleeStrikeProbes(feet: RAPIER.Vector, heading: number, stage: NativeMeleeStage, movement?: RAPIER.Vector) {
  const {height, extend} = MELEE_HIT_LEVELS[stage.level], sin = Math.sin(heading), cos = Math.cos(heading);
  const x = feet.x + (movement?.x ?? 0), y = feet.y + PED_ORIGIN_HEIGHT + height + (movement?.y ?? 0), z = feet.z + (movement?.z ?? 0);
  const at = (forward: number) => ({ x: x + forward * sin, y, z: z + forward * cos });
  return extend ? [at(STRIKE_FORWARD), at(STRIKE_FORWARD + 1.5 * stage.radius)] : [at(STRIKE_FORWARD)];
}

/** FightStrike accepts the first overlapping sphere in the victim's animated collision model. */
export function meleeSphereContact(probes: readonly RAPIER.Vector[], reach: number, spheres: readonly PedHitSphere[]) {
  for (const probe of probes) {
    const hit = spheres.find(({center, radius}) =>
      (center.x - probe.x) ** 2 + (center.y - probe.y) ** 2 + (center.z - probe.z) ** 2 < (radius + reach) ** 2);
    if (hit) return hit.center;
  }
}

/** A car or object can be struck where the sphere overlaps its collision geometry. */
export function meleeColliderContact(world: RAPIER.World, probe: RAPIER.Vector, radius: number,
  attacker: RAPIER.RigidBody, accepts: (collider: RAPIER.Collider) => boolean) {
  let best: { collider: RAPIER.Collider; point: RAPIER.Vector; distance: number } | undefined;
  world.intersectionsWithShape(probe, IDENTITY, new RAPIER.Ball(radius), collider => {
    const point = collider.projectPoint(probe, true)?.point;
    if (!point) return true;
    const distance = (point.x - probe.x) ** 2 + (point.y - probe.y) ** 2 + (point.z - probe.z) ** 2;
    if (!best || distance < best.distance) best = { collider, point, distance };
    return true;
  }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, attacker, accepts);
  return best;
}

/** Bystanders don't block this line, but world geometry and props do. */
export function meleePathClear(world: RAPIER.World, from: RAPIER.Vector, to: RAPIER.Vector, attacker?: RAPIER.RigidBody, targetBody?: RAPIER.RigidBody) {
  const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z;
  const distance = Math.hypot(x, y, z);
  if (distance < 1e-4) return true;
  const ray = new RAPIER.Ray(from, { x: x / distance, y: y / distance, z: z / distance });
  return !world.castRay(ray, distance, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined,
    undefined, attacker, collider => collider.solverGroups() !== PED_SOLVER_GROUPS &&
      (!targetBody || collider.parent()?.handle !== targetBody.handle));
}
