import {NativeEntityScanner,PED_BOUND_RADIUS,type PedScanPoint,type PedScanState} from './nativePedScanner';

type Bound={position:PedScanPoint;radius:number};
export interface DriveTargetScanWorld<Ped,Vehicle>{
 peds():Iterable<Ped>;
 vehicles():Iterable<Vehicle>;
 ped(ped:Ped):PedScanState|undefined;
 vehicle(vehicle:Vehicle):Bound|undefined;
}

const f=Math.fround;
function distanceSquared(a:PedScanPoint,b:PedScanPoint,swapXY=false){
 const x=f(a.x-b.x),y=f(a.y-b.y),z=f(a.z-b.z),xx=f(x*x),yy=f(y*y),zz=f(z*z);
 return swapXY?f(f(zz+xx)+yy):f(f(zz+yy)+xx);
}
const scanDistance=(a:PedScanPoint,b:PedScanPoint)=>distanceSquared(a,b,true);
/** The two lists owned by a driver, independent of the lifetime of a particular drive order. Native XYZ throughout. */
export class NativeDriveTargetScan<Ped,Vehicle>{
 private readonly peds=new NativeEntityScanner<Ped>();
 private readonly vehicles=new NativeEntityScanner<Vehicle>();
 constructor(private readonly world:DriveTargetScanWorld<Ped,Vehicle>){}
 tick(driver:Ped,o:{alive:boolean;player?:boolean;seated:boolean;missionCreated?:boolean;range:number}){
  if(!o.alive)return;
  const from=()=>this.world.ped(driver)?.position;
  // CVehicleScanner leaves the cached list untouched for a seated non-mission ped.
  if(!o.seated||o.missionCreated)this.vehicles.scan(from,o.range,()=>this.world.vehicles(),v=>this.world.vehicle(v)?.position,scanDistance);
  this.peds.scan(from,o.range,()=>this.world.peds(),p=>{
   if(p===driver)return undefined;
   const state=this.world.ped(p);return state&&(o.player||!state.dead)?state.position:undefined;
  },scanDistance);
 }
 /** CPedIntelligence::GetPedScanner keeps references across vehicle transitions.
  * Recheck health and task state at query time, including deaths since the scan. */
 deadCandidates(status:(ped:Ped)=>{alive:boolean;ducking:boolean}){
  const result:{position:PedScanPoint;ducking:boolean}[]=[];
  for(const ped of this.peds.entities){
   if(ped===undefined)continue;
   const current=this.world.ped(ped);if(!current)continue;
   const state=status(ped);
   if(!state.alive)result.push({position:current.position,ducking:state.ducking});
  }
  return result;
 }
 /** CTaskComplexDriveToPoint::IsTargetBlocked (0x6452C0/0x6432A0). Cached references use their live positions. */
 blocked(driver:Ped,vehicle:Vehicle,target:PedScanPoint){
  const origin=this.world.ped(driver)?.position;
  if(!origin||scanDistance(origin,target)>36)return false;
  const own=this.world.vehicle(vehicle);if(!own)return false;
  const ownDistSq=distanceSquared(own.position,target);
  const obstructs=(at:PedScanPoint,radius:number)=>{
   const sum=f(radius+own.radius);
   return distanceSquared(at,target)<f(radius*radius)&&ownDistSq<f(f(sum*sum)*1.5);
  };
  for(const ped of this.peds.entities){
   if(ped===undefined)continue;
   const state=this.world.ped(ped);
   if(state&&obstructs(state.position,PED_BOUND_RADIUS))return true;
  }
  for(const other of this.vehicles.entities){
   if(other===undefined||other===vehicle)continue;
   const state=this.world.vehicle(other);
   if(state&&obstructs(state.position,state.radius))return true;
  }
  return false;
 }
}
