export type CameraGlance = 'none' | 'left' | 'right' | 'behind';

/** Supported CCoronas camera-look bits; native GetLookDirection()==0 has no current browser mode. */
export function coronaLookMask(glance:CameraGlance) {
  return glance==='left'?1:glance==='right'?2:glance==='behind'?4:0;
}

export function cameraGlance(inVehicle: boolean, left: boolean, right: boolean, behind: boolean): CameraGlance {
  if (behind || inVehicle && left && right) return 'behind';
  if (inVehicle && left) return 'left';
  if (inVehicle && right) return 'right';
  return 'none';
}

// Yaw describes the camera-to-target offset, rather than the viewing direction.
// Temporary views leave the movement camera's stored yaw/pitch untouched.
export function glanceOrientation(glance: CameraGlance, yaw: number, pitch: number, vehicleHeading?: number) {
  if (glance === 'none') return { yaw, pitch };
  if (vehicleHeading === undefined) return { yaw: yaw + Math.PI, pitch };
  const offset = glance === 'left' ? Math.PI / 2 : glance === 'right' ? -Math.PI / 2 : 0;
  return { yaw: vehicleHeading + offset, pitch: 0.2 };
}

/** Keep enough vertical field for rider and wheels, including a margin for the rear tyre. */
export function bikeFramingDistance(fov:number) {
  return Math.max(3.5, 2.05 / Math.tan(fov * Math.PI / 360));
}

/** A short boom can put both wheels below the frame. Keep the last clear angle while the
 * automatic follow turns into a wall, then try a small arc on either side. Every accepted
 * direction has its own collision check. The arc is bounded relative to the bike, so the
 * camera cannot walk around to the front over successive frames. */
export function bikeFollowAngle(
  requested: number, previous: number, behind: number, length: number, fov: number,
  clearance: (yaw: number) => number,
) {
  const minimum = Math.min(length * .85, bikeFramingDistance(fov));
  const distance = clearance(requested);
  if (distance >= minimum) return {yaw: requested, distance};
  for (const yaw of [previous, requested - .12, requested + .12, requested - .24, requested + .24]) {
    if (yaw === requested || Math.cos(yaw - behind) < Math.cos(.45)) continue;
    const room = clearance(yaw);
    if (room >= minimum) return {yaw, distance: room};
  }
  return {yaw: requested, distance};
}
