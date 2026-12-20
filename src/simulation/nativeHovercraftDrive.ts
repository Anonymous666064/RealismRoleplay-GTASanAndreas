import type {FlyingInputs} from './nativeFlyingControl';

const f=Math.fround;
const clamp=(value:number)=>Math.max(-1,Math.min(1,value));
const STICK_RATE=f(.069),RUDDER_FIRST_RATE=f(.02),RUDDER_SECOND_RATE=f(.2);
const PROP_SLOW=f(.05),PROP_IDLE=f(.18),PROP_FAST=f(.34),PROP_RATE=f(.01);

/** CPlane::ProcessControlInputs keeps propeller acceleration separate from the wheel gas pedal. */
export function hovercraftInput(previous:FlyingInputs,input:{leftRight:number;upDown:number;gas:number;brake:number;
 handbrake:boolean;hold:boolean;speedSquared:number;forwardSpeed:number;steeringLock:number;timeStep:number}){
 const time=f(input.timeStep),horizontal=f(input.leftRight/128),vertical=f(input.upDown/128);
 const controlRate=f(time*STICK_RATE);
 const roll=clamp(f(previous.roll+f(f(horizontal-previous.roll)*controlRate)));
 const pitch=clamp(f(previous.pitch+f(f(vertical-previous.pitch)*controlRate)));
 const first=f(previous.rudder+f(f(horizontal-previous.rudder)*f(time*RUDDER_FIRST_RATE)));
 let rudder=clamp(f(first+f(time*f(f(horizontal-first)*RUDDER_SECOND_RATE))));
 const lock=f(f(f(input.steeringLock)*f(-Math.PI))/180);
 let steerAngle=f(f(Math.max(f(1-input.forwardSpeed),f(.1)))*f(rudder*lock));
 if(input.handbrake){rudder=f(rudder*1.5);steerAngle=f(steerAngle*1.5);}
 const accel=f((input.gas-input.brake)/255);
 const brake=input.hold?1:input.forwardSpeed>0&&input.brake>0
  ?f(f(input.brake*(input.forwardSpeed>f(.35)?.5:1))/255)
  :f(Math.sqrt(input.speedSquared))<f(.1)&&input.gas<=9&&input.brake<=9?.5:0;
 return {pitch,roll,rudder,accel,steerAngle,brake};
}

/** CPlane::ProcessFlyingCarStuff ramps the propeller before testing its flight-force gate. */
export function hovercraftPropeller(previous:number,accel:number,timeStep:number,engineOn:boolean){
 const time=f(timeStep);
 if(!engineOn){
  const slow=f(time*f(.001));
  return previous>slow?f(previous-(previous>PROP_IDLE?f(time*f(.003)):slow)):0;
 }
 const target=accel===0?PROP_IDLE:f(PROP_IDLE+f(accel*(accel>0?f(PROP_FAST-PROP_IDLE):f(PROP_IDLE-PROP_SLOW))));
 return f(previous+f(f(f(target-previous)*PROP_RATE)*time));
}

export function hovercraftFlightReady(propeller:number,speedSquared:number){return propeller>PROP_SLOW||speedSquared>.05;}
