/** CBike::ProcessControlInputs (iOS 0x100456178, PC 0x6BE310; unreversed in the reference): how a bike reads its
 * pad. The raw steer follows the stick a fifth of the way a step as a car's does (rawSteerTowards), but the wheel's
 * angle is the steering lock times the raw steer itself, not its square as CAutomobile has it. */
export function bikeSteerFraction(raw:number){return Math.max(-1,Math.min(1,raw));}

const f=Math.fround;
const STEER_REST_SPEED=f(.01),STEER_RETURN=f(.96),BIKE_TRACTION_SCALE=f(.0039999997);

/** CBike::ProcessControl (iOS 0x100452b14–0x100452d68). Speeds are in units per 20 ms and angles are radians. */
export function bikeSteeringAngle(o:{requested:number;previous:number;lean:number;lock:number;
 velocityX:number;velocityY:number;forwardSpeed:number;timeStep:number;player:boolean;
 frontContact:boolean;tarmacAdhesion:number;rearLoose:boolean;traction:number;speedSteer:number;slipSteer:number}){
 const requested=f(o.requested),x=f(o.velocityX),y=f(o.velocityY),speed=f(o.forwardSpeed);
 if(requested===0&&Math.abs(x)<STEER_REST_SPEED&&Math.abs(y)<STEER_REST_SPEED)
  return f(f(o.previous)*f(Math.pow(STEER_RETURN,f(o.timeStep))));
 if(!o.player||!o.frontContact||speed<=STEER_REST_SPEED||o.lock<=0)return requested;
 const grip=f(f(BIKE_TRACTION_SCALE*f(o.traction))*.25);
 const speedGrip=f(f(o.speedSteer)*4);
 let limit=f(f(grip*speedGrip)*f(o.tarmacAdhesion));
 if(o.rearLoose)limit=f(limit*f(o.slipSteer));
 const slip=f(Math.asin(Math.min(1,f(limit/f(speed*speed)))));
 let ratio=f(slip/f(o.lock));
 const lean=f(o.lean);
 if(requested<0&&lean<0||requested>0&&lean>0)ratio=f(ratio+ratio);
 return f(requested*Math.min(1,ratio));
}
/** The bike's pedals, which the stick sets with no smoothing. `accelerate` and `brake` are the pad's 0..255 values and
 * `forwardSpeed` the speed along the bike's forward axis in units a step. Below 0.01 a step the bike reverses straight
 * from a standstill, or burns out with both held past 150 (not a BMX); rolling, the opposite pedal brakes it. With the
 * player's controls off it brakes and holds the handbrake (`speedCap`: its move speed is held to 0.28 a step). */
export function bikePedals(input:{accelerate:number;brake:number;forwardSpeed:number;bmx:boolean;controlsDisabled?:boolean}){
 if(input.controlsDisabled)return {gas:0,brake:1,burnout:false,handbrake:true,speedCap:.28};
 const a=(input.accelerate-input.brake)/255,fwd=input.forwardSpeed;
 if(Math.abs(fwd)<.01){
  if(input.accelerate>=151&&input.brake>=151&&!input.bmx)return {gas:input.accelerate/255,brake:input.brake/255,burnout:true,handbrake:false};
  return {gas:a,brake:0,burnout:false,handbrake:false};
 }
 if(fwd<0)return a<0?{gas:a,brake:0,burnout:false,handbrake:false}:{gas:0,brake:a,burnout:false,handbrake:false};
 return a<0?{gas:0,brake:-a,burnout:false,handbrake:false}:{gas:a,brake:0,burnout:false,handbrake:false};
}

/** CBike counts four suspension lines (selected iOS 0x1004528e0..0x1004529ac).
 * The browser's paired front/rear supports each stand in for two native contact points. */
export function bikeContactPointCount(front:boolean,rear:boolean){return 2*(Number(front)+Number(rear));}
