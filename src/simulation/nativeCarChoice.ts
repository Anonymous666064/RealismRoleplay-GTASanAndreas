import type {WorldFleet} from './WorldFleet';
import type {WorldCar} from './WorldCar';
import type {WorldBike} from './WorldBike';
import type {WorldPlane} from './WorldPlane';
import type {WorldBoat} from './WorldBoat';

export const ENTRY_RANGE=10;

/** CPlayerInfo::EvaluateCarPosition (0x56DAD0), pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166: how
 * strongly a car draws the player's enter button, (1 - |LimitRadianAngle(facing - bearing to the car)| / 2π) ×
 * (10 - distance). Headings and bearings share one convention; only their difference matters. */
export function evaluateCarPosition(facing:number,bearing:number,distance:number){
 let d=facing-bearing;d=Math.atan2(Math.sin(d),Math.cos(d));
 return (1-Math.abs(d)/(2*Math.PI))*(ENTRY_RANGE-distance);
}

export type EntryTarget=
 | {kind:'car';vehicle:WorldCar}
 | {kind:'bike';vehicle:WorldBike}
 | {kind:'boat';vehicle:WorldBoat}
 | {kind:'plane';vehicle:WorldPlane};

/** Rechecking a pictured vehicle takes one membership lookup per pool.
 * Membership also narrows the union to the pool's vehicle type. */
function belongsTo<T>(pool:ReadonlySet<T>,vehicle:unknown):vehicle is T{
 const members:ReadonlySet<unknown>=pool;
 return members.has(vehicle);
}
function candidates<T>(pool:ReadonlySet<T>,shown?:EntryTarget):Iterable<T>{
 if(!shown)return pool;
 return belongsTo(pool,shown.vehicle)?[shown.vehicle]:[];
}

/** The phone prompt and the action must use the same candidates. Preserve
 * the facing preference among cars and compare the winning car by distance
 * with the other pools. Equal distances keep car, bike, boat, plane order.
 * A touch on a specific prompt checks only that vehicle. It must still
 * belong to the fleet and pass the same distance, door and seat checks. */
export function vehicleForEntry(fleet:Pick<WorldFleet,'cars'|'bikes'|'boats'|'planes'>,
 player:{position:{x:number;y:number;z:number};heading:number},
 doorAvailable:(car:WorldCar)=>boolean,bikeAvailable:(bike:WorldBike)=>boolean,shown?:EntryTarget):EntryTarget|undefined{
 const p=player.position;
 let best:EntryTarget|undefined,range=ENTRY_RANGE,score=0;
 for(const vehicle of candidates(fleet.cars,shown)){
  if(!vehicle.consideredByPlayer||vehicle.disposed||vehicle.wrecked||vehicle.occupied)continue;
  const q=vehicle.body.translation(),dx=q.x-p.x,dz=q.z-p.z;
  if(Math.abs(dx)>=ENTRY_RANGE||Math.abs(dz)>=ENTRY_RANGE||Math.abs(q.y-p.y)>=5)continue;
  const d=vehicle.distance(),weight=evaluateCarPosition(player.heading,Math.atan2(dx,dz),d);
  if(weight<=score||!doorAvailable(vehicle))continue;
  best={kind:'car',vehicle};range=d;score=weight;
 }
 for(const vehicle of candidates(fleet.bikes,shown)){
  if(!vehicle.consideredByPlayer||vehicle.disposed||vehicle.wrecked||vehicle.occupied)continue;
  const d=vehicle.distance();
  if(d<range&&bikeAvailable(vehicle)){best={kind:'bike',vehicle};range=d;}
 }
 // Boats and aircraft have no walk-to-door step. A nearby hull that
 // cannot be boarded must not swallow a press meant for a usable ride.
 for(const vehicle of candidates(fleet.boats,shown)){
  if(!vehicle.consideredByPlayer||vehicle.disposed||vehicle.occupied)continue;
  const d=vehicle.distance();
  if(d<range&&!vehicle.enterCheck()){best={kind:'boat',vehicle};range=d;}
 }
 for(const vehicle of candidates(fleet.planes,shown)){
  if(!vehicle.consideredByPlayer||vehicle.disposed||vehicle.occupied||vehicle.entry)continue;
  const d=vehicle.distance();
  if(d<range&&!vehicle.enterCheck()){best={kind:'plane',vehicle};range=d;}
 }
 return best;
}
