type Point=readonly [x:number,y:number,z:number];
type Vector={x:number;y:number;z:number};
export type ParkingKind='parallel'|'perpendicular';
export type ParkingPhase='approach'|'final'|'parked';

const f=Math.fround;
const planarSquared=(x:number,y:number)=>f(f(x*x)+f(y*y));
const distance=(point:Vector,x:number,y:number)=>f(Math.sqrt(planarSquared(f(x-point.x),f(y-point.y))));

export function parkingKind(behaviour:number):ParkingKind|undefined{
  if(behaviour===1)return 'parallel';
  if(behaviour===2)return 'perpendicular';
}

/** The side checks in IsThisAnAppropriateNode (iOS 0x100197a14). */
export function parkingOnApproachSide(kind:ParkingKind,street:Point,spot:Point,position:Vector,right:Vector){
  const x=f(spot[0]-position.x),y=f(spot[1]-position.y);
  if(kind==='parallel'){
    const dx=f(spot[0]-street[0]),dy=f(spot[1]-street[1]);
    return f(f(dx*y)-f(dy*x))>=0;
  }
  return f(f(f(right.x*x)+f(right.y*y))+f(right.z*f(spot[2]-position.z)))>=0;
}

function distanceToParkingLine(street:Point,spot:Point,position:Vector){
  const dx=f(street[0]-spot[0]),dy=f(street[1]-spot[1]);
  const x=f(position.x-spot[0]),y=f(position.y-spot[1]);
  const along=f(f(dx*x)+f(dy*y)),lengthSquared=planarSquared(dx,dy);
  if(lengthSquared===0)return Infinity;
  const remainder=f(planarSquared(x,y)-f(f(along*along)/lengthSquared));
  return f(Math.sqrt(Math.max(0,remainder)));
}

/** SteerAICarParkPerpendicular (iOS 0x10019d808) and SteerAICarParkParallel (0x10019db48). */
export function parkingStep(kind:ParkingKind,phase:Exclude<ParkingPhase,'parked'>,street:Point,spot:Point,position:Vector){
  if(kind==='parallel'&&phase==='approach'){
    const dx=f(spot[0]-street[0]),dy=f(spot[1]-street[1]),dz=f(spot[2]-street[2]);
    const lengthSquared=f(planarSquared(dx,dy)+f(dz*dz));
    const inverse=lengthSquared>0?f(1/f(Math.sqrt(lengthSquared))):0;
    const x=f(spot[0]+(inverse===0?1:f(dx*inverse))),y=f(spot[1]+f(dy*inverse));
    return {target:{x,y},phase:distance(position,x,y)<4?'final':'approach'} as const;
  }
  if(phase==='approach'&&distanceToParkingLine(street,spot,position)<6)phase='final';
  const target=phase==='approach'?street:spot;
  const next:ParkingPhase=distance(position,spot[0],spot[1])<2?'parked':phase;
  return {target:{x:target[0],y:target[1]},phase:next};
}
