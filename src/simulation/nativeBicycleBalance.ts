import type {Vec3} from '../core/math';
import type {BikeHandlingData} from '../assets/bikeHandling';

/** CBmx::ProcessAI, arm64 0x100458e98 and 0x100459228. The longitudinal
 * centre of mass moves even when the current contacts inhibit the torque. */
export function bicycleMassShift(handling:BikeHandlingData,lean:number){
 return lean*(lean<0?handling.leanBakCOM:handling.leanFwdCOM);
}

/** The resulting local pitch rate change, in radians per second. Forward
 * lean pushes the nose down. The native impulse uses a unit forward arm
 * from the shifted COM, so turn mass cancels. */
export function bicycleLeanImpulse(handling:BikeHandlingData,lean:number,speed:number,gas:number,brake:number,handbrake:boolean,grounded:boolean,dt:number){
 if(grounded&&(lean>=0||brake>0||handbrake))return 0;
 const force=lean<0?handling.leanBackForce*(1+gas)*.5:handling.leanFwdForce;
 return -lean*force*Math.min(.1,speed/50)*dt*2500;
}

/** CBike::ProcessControl, 0x100453fd8. With one axle loaded the balance
 * correction is strongest just around the handling angle and falls to zero
 * far away from it. Both the target and current pitch are vertical components. */
export function bicycleBalanceImpulse(error:number,wheelie:boolean,stability:number,speed:number,skill:number,dt:number){
 const negative=wheelie?-.08:-.15;
 const correction=error>.15?Math.max(0,.3-error)
  :error<negative?Math.min(0,(wheelie?-.14:-.3)-error):error;
 return correction*stability*Math.min(.1,speed/50)*(1+.3*Math.min(1,skill))*.5*dt*2500;
}

function tangent(forward:Vec3,normal:Vec3){
 const slope=forward.x*normal.x+forward.y*normal.y+forward.z*normal.z;
 const x=forward.x-normal.x*slope,y=forward.y-normal.y*slope,z=forward.z-normal.z*slope;
 const length=Math.hypot(x,y,z);
 return length>1e-5?{x:x/length,y:y/length,z:z/length}:undefined;
}

/** When the frame is perpendicular to the road there is no usable wheel
 * heading. Apply drag along the skid and avoid driving into the surface. */
export function bicycleRoadDirection(forward:Vec3,normal:Vec3,velocity:Vec3){
 return tangent(forward,normal)??tangent(velocity,normal)??{x:0,y:0,z:0};
}

/** The tyre sphere can hold the hull on end. Project the axle and the
 * unshifted COM onto the horizontal heading. Even a centred rider is past
 * the pivot if their order has reversed. All offsets are native model axes. */
export function bicycleOverPivot(forwardY:number,upY:number,along:number,height:number){
 const projected=along*(1-forwardY*forwardY)-height*upY*forwardY;
 return along>0?projected<=0:projected>=0;
}

/** CBike::ProcessControl 0x100454160. A lateral force one unit ahead
 * of the COM changes yaw about the up axis. Positive steering is left. */
export function bicycleWheelieYaw(yaw:number,steerAngle:number,wheelieSteer:number,dt:number){
 return yaw-steerAngle*wheelieSteer*.5*dt*2500;
}

/** Angular velocity about world up includes part of a banked bicycle's
 * roll correction whenever the nose points up or down. Differentiate the
 * horizontal heading of the forward vector (dF = angular × F) instead.
 * Fade out the ill-defined heading as the bike goes vertical, limiting
 * amplification of an existing turn to twice the angular speed.
 *
 * A collision supplies an angular impulse, not a commanded heading.
 * Remove its component around forward and keep the world-up component
 * of what remains. Dividing this new impulse by the shortened horizontal
 * projection would magnify a sideways hit into a spin on steep landings. */
export function bicycleHeadingRate(forward:Vec3,angular:Vec3,preImpact?:Vec3){
 const {x,y,z}=forward,horizontal=x*x+z*z;
 const d=Math.max(.25,horizontal);
 const current=angular.y*horizontal-y*(x*angular.x+z*angular.z);
 if(!preImpact)return current/d;
 const before=preImpact.y*horizontal-y*(x*preImpact.x+z*preImpact.z);
 return before/d+(current-before);
}
