import { BMX_MODELS } from '../vehicle/nativeVehicleAppearance';
import { nativeQuaternionBasis } from './nativeVehicleQuaternion';
import type { WorldBike } from './WorldBike';
import type { WorldCar } from './WorldCar';
import type { WorldFleet } from './WorldFleet';

export type RoadVehicle = WorldBike | WorldCar;

/** Shared geometry for ambient and scripted drivers. The origin and collision
 * centre differ on some models. The danger scan needs both in native axes. */
export function roadVehicleView<T extends RoadVehicle>(vehicle: T) {
  const body = vehicle.car.body, p = body.translation(), q = body.rotation(), v = body.linvel();
  const { right, forward, up } = nativeQuaternionBasis({ x: q.x, y: -q.z, z: q.y, w: q.w });
  const position = { x: p.x, y: -p.z, z: p.y };
  const [x, y, z] = vehicle.assets.collision.bounds.center;
  const { boundsMin, boundsMax } = vehicle.nativeBody;
  return {
    vehicle, position, forward, right,
    centre: {
      x: position.x + right.x * x + forward.x * y + up.x * z,
      y: position.y + right.y * x + forward.y * y + up.y * z,
      z: position.z + right.z * x + forward.z * y + up.z * z,
    },
    moveSpeed: { x: v.x / 50, y: -v.z / 50, z: v.y / 50 },
    front: boundsMax.y, back: -boundsMin.y, halfWidth: boundsMax.x,
    partOfConvoy: vehicle.partOfConvoy,
    bicycle: BMX_MODELS.has(vehicle.modelId),
  };
}

/** Iterate live sets so a vehicle retired during the update is never sampled again. */
export function* roadVehicles(fleet: Pick<WorldFleet, 'cars' | 'bikes'>) {
  for (const car of fleet.cars) if (!car.disposed) yield car;
  for (const bike of fleet.bikes) if (!bike.disposed && bike.body.isEnabled()) yield bike;
}

/** Take one ordered sample on the first danger query of this traffic step.
 * A stalled driver can be removed between queries. Never return its old
 * view or read the released physics body when another driver scans. */
export function roadTrafficScan<T extends {vehicle: RoadVehicle}>(
  fleet: Pick<WorldFleet, 'cars' | 'bikes'>, view: (vehicle: RoadVehicle) => T,
) {
  let sample: T[] | undefined;
  return function* () {
    sample ??= Array.from(roadVehicles(fleet), view);
    for (const entry of sample) if (!entry.vehicle.disposed) yield entry;
  };
}
