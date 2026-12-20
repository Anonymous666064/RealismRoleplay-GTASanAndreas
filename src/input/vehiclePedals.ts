/** Forward and reverse/brake pressure, each in 0..1 before vehicle-specific processing. */
export interface VehiclePedals { readonly accelerate:number; readonly reverse:number }

const NEUTRAL_VEHICLE_PEDALS:VehiclePedals={accelerate:0,reverse:0};

/** A single analog axis or an autopilot's signed request can only press one pedal at a time. */
export function splitThrottle(throttle:number):VehiclePedals{
  if(throttle===0)return NEUTRAL_VEHICLE_PEDALS;
  return {accelerate:Math.max(0,Math.min(1,throttle)),reverse:Math.max(0,Math.min(1,-throttle))};
}
