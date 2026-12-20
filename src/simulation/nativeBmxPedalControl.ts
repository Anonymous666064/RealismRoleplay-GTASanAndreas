import {SPRINT_MODE,controlNativeSprint,handleNativeSprintEnergy,nativeButtonSprintResult,type NativeSprintState} from './nativePlayerSprint';
import type {Vec3} from '../core/math';
import type {Pedals} from '../vehicle/nativeCarCtrl';
const f=Math.fround;
export interface BmxPedalState extends NativeSprintState {steer:number;gas:number;brake:number;boost:boolean;coefficient:number}
export interface BmxPedalInput {
 accelerate:number;acceleratePressed:boolean;held:boolean;justPressed:boolean;capacity:number;
 fastBlend?:number;neverTired?:boolean;adrenaline?:boolean;sprintDisabled?:boolean;
}
/** Selected CBmx player decision block 0x100459478..0x100459558, including its 0x1004597c0 continuations.
 * Native bike control clears bPlayerBoost before this block; a supplied existing bit remains set.
 * Pad and actual BIKE_SPRINT association blend are caller inputs. */
export function stepBmxPedalControl(state:BmxPedalState,input:BmxPedalInput,timeStep:number){
 state.steer=f(state.steer);state.gas=f(state.gas);state.brake=f(state.brake);state.coefficient=f(state.coefficient);
 if(Math.abs(state.steer)<f(.0001))state.steer=0;
 const factor=controlNativeSprint(state,SPRINT_MODE.bmx,{held:input.held,justPressed:input.justPressed,moving:false,inVehicle:true,neverTired:input.neverTired,adrenaline:input.adrenaline,sprintDisabled:input.sprintDisabled},timeStep);
 const button=nativeButtonSprintResult(state.buttonSpeed,SPRINT_MODE.bmx);
 if(factor>f(1.2)||input.fastBlend!==undefined&&button>1&&f(input.fastBlend)>.5){state.boost=true;state.coefficient=f(state.buttonSpeed);}
 else if(input.accelerate!==0&&state.steer===0){state.boost=true;state.coefficient=f(5.0001);}
 else{
  // Native constant 0x100593c20 is -255: accelerator input halves recovery at full pressure.
  const recovery=Math.max(.5,f(1+f(f(f(input.accelerate)/-255)*.5)));
  handleNativeSprintEnergy(state,false,recovery,timeStep,input.capacity,!!input.neverTired,!!input.adrenaline);
  if(button>0){state.coefficient=f(4.9);if(state.gas===0&&state.brake===0)state.gas=1;}
  else if(state.energy>=0)state.coefficient=0;
  else if(input.acceleratePressed)state.coefficient=f(4.9);
  else state.coefficient=Math.max(0,f(state.coefficient+f(-.4)));
 }
 return state.boost;
}

/** Adapt the player's two independent pedals to the sprint controller.
 * CBike already resolved signed drive and braking. A service brake, or
 * reverse pressure cancelling forward drive, must also cancel stored
 * sprint taps. Coasting with both pedals released retains those taps.
 * The separate handbrake still works at the rear wheel. */
export function stepBmxPlayerPedals(state:BmxPedalState,input:BmxPedalInput & {reverse:number},timeStep:number){
 if(state.brake>0||input.reverse>0&&input.reverse>=input.accelerate){
  state.buttonSpeed=0;
  state.boost=false;
  state.coefficient=0;
  return stepBmxPedalControl(state,{...input,accelerate:0,acceleratePressed:false,held:false,justPressed:false},timeStep);
 }
 return stepBmxPedalControl(state,input,timeStep);
}

/** CBmx::ProcessAI consumes the steering request before its same-frame coefficient decay (iOS 0x100459140). */
export function stepBmxDriverPedals(coefficient:number,burst:Pedals['bmxPedalBurst'],timeStep:number,useCarCheats=false){
 coefficient=f(coefficient);
 if(coefficient<=0){
  if(burst===undefined)return 0;
  coefficient=burst;
 }
 const decay=coefficient>5||useCarCheats?f(-.02):f(-.01);
 return Math.max(0,f(coefficient+f(f(timeStep)*decay)));
}

/** CStats::GetFatAndMuscleModifier mode 5 (iOS 0x1002664f8). */
export function bmxPlayerPedalPower(fat:number,stamina:number,muscle:number,cyclingSkill:number){
 const weight=f(1+f(f(f(fat)-200)/-800));
 const strength=f(f(f(f(muscle)-50)*.5)/950);
 const endurance=f(f(f(stamina)/1000)*.5);
 return Math.min(2,Math.max(.25,f(f(f(weight+strength)+endurance)+f(f(cyclingSkill)/1000))));
}

/** CBmx::ProcessAI chooses which lean and drive-by association to test, then cuts gas if either exceeds half blend. */
export function bmxPedalPoseBlocksPower(associations:readonly {identifier:number;amount:number}[]){
 const blend=(id:number)=>associations.find(a=>a.identifier===id)?.amount??0;
 const forward=blend(199),lean=forward>=.5?forward:blend(198);
 if(lean>.5)return true;
 const left=blend(202),right=left>=.5?left:blend(203);
 return (right>=.5?right:blend(204))>.5;
}

/** CBmx::ProcessAI's extra rear-wheel pedal force (iOS 0x100459698), through CPhysical::ApplyMoveForce.
 * Call after the coefficient and rear contact gates. Inputs and returned velocity delta use native 50 Hz units. */
export function bmxPedalVelocityDelta(forward:Vec3,velocity:Vec3,maxFlatVelocity:number,mass:number,timeStep:number,power:number):Vec3{
 const x=f(forward.x),y=f(forward.y),z=f(forward.z),weight=f(mass);
 const forwardSpeed=f(f(f(f(velocity.x)*x)+f(f(velocity.y)*y))+f(f(velocity.z)*z));
 const strength=Math.min(2,Math.max(0,f(f(f(forwardSpeed/f(maxFlatVelocity))*-1.5)+f(2.4))));
 const force=f(f(f(f(f(strength*f(power))*.25)*weight)*f(.008))*f(timeStep));
 const inverseMass=f(1/weight);
 return {x:f(f(x*force)*inverseMass),y:f(f(y*force)*inverseMass),z:f(f(z*force)*inverseMass)};
}
