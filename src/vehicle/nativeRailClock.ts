export interface RailCurveClock {
  enteredMs:number;
  spendMs:number;
  speed:number;
}

const f=Math.fround;
const minSpeed=f(.01);
const accelerate=f(.05),brake=f(-.7),stopThreshold=f(.1);

// ARM64 FCVTZS truncates toward zero and saturates at the signed 32-bit bounds.
const signedInt=(value:number)=>Math.min(0x7fffffff,Math.max(-0x80000000,value))|0;

export const railSpeed=(speed:number)=>Math.max(minSpeed,f(speed));

export function railCurveDuration(length:number,speed:number){
  return signedInt(f(f(1000/speed)*length));
}

export function railCurveProgress(clock:RailCurveClock,now:number){
  return f(f((now-clock.enteredMs)>>>0)/f(clock.spendMs));
}

/** CAutoPilot::ModifySpeed (iOS 0x1001886c8) preserves the fraction of the curve already travelled. */
export function retimeRailCurve(clock:RailCurveClock,now:number,length:number,speed:number){
  const progress=railCurveProgress(clock,now);
  clock.speed=railSpeed(speed);
  clock.spendMs=railCurveDuration(length,clock.speed);
  clock.enteredMs=signedInt(f(f(now)-f(progress*f(clock.spendMs))))>>>0;
}

/** SlowCarOnRailsDownForTrafficAndLights (iOS 0x100193628). Undefined leaves the existing clock alone. */
export function railSpeedRequest(speed:number,limit:number,timeStep:number):number|undefined{
  limit=f(limit);timeStep=f(timeStep);
  if(limit>speed)return Math.min(limit,f(speed+f(timeStep*accelerate)));
  if(limit===speed||speed===0)return;
  if(speed<stopThreshold)return 0;
  return Math.max(limit,f(speed+f(timeStep*brake)));
}
