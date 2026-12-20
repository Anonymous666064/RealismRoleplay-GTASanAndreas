import type {FollowPathCar,Pedals} from '../vehicle/nativeCarCtrl';
import type {EscortSide,ScriptDrivable,ScriptVehicleTarget} from './ScriptCarMissions';

type Point={x:number;y:number};
type XYZ=Point&{z:number};
type CarState=FollowPathCar&{position:{z:number}};
interface Rider {
 bike:ScriptVehicleTarget;
 pedals:ScriptVehicleTarget['pedalPressures'];
 // Rapier's world position and metres per second. The remaining vectors
 // use the native basis, with movement measured per 1/50 second.
 position:XYZ;
 velocity:XYZ;
 moveSpeed:XYZ;
 forward:Point;
 right:Point;
 bounds:Point;
}
const COAST:Pedals={swerve:0,accel:0,brake:0,handbrake:false};
const speedOf=(v:XYZ)=>Math.hypot(v.x,v.y,v.z);
const beside=(side:EscortSide)=>side==='left'||side==='right';

/** A car joining from a side street can reach its station by driving directly
 * through the rider. Predict the crossing in the bicycle's direction of travel,
 * while there is still room for the car to yield outside the rider's path.
 * Velocities on the physics bodies are metres per second. */
function crossingRider(car:FollowPathCar,at:{x:number;y:number;z:number},v:{x:number;z:number},
 bicycle:{x:number;y:number},own:{x:number;y:number}){
 const speed=Math.hypot(v.x,v.z);
 if(speed<.5)return false;
 const fx=v.x/speed,fy=-v.z/speed;
 const dx=car.position.x-at.x,dy=car.position.y+at.z;
 const along=dx*fx+dy*fy,across=dy*fx-dx*fy;
 const vx=car.moveSpeed.x*50,vy=car.moveSpeed.y*50;
 const lateral=vy*fx-vx*fy;
 if(along<=0||across*lateral>=0||Math.abs(lateral)<3)return false;
 const cx=car.forward.x,cy=car.forward.y;
 const sin=Math.abs(cy*fx-cx*fy);
 if(sin<.5)return false;
 const cos=Math.abs(cx*fx+cy*fy);
 const side=bicycle.x+own.x*cos+own.y*sin;
 // A bumper already inside the lane must clear it rather than stop.
 if(Math.abs(across)<=side)return false;
 // Sweep the two rectangles in relative motion. Their intervals must
 // overlap on both vehicles' axes at the SAME instant before the turn.
 // In particular, don't extend the look-ahead by a whole car length.
 const rx=vx-v.x,ry=vy+v.z;
 let enter=0,leave=1.25;
 const overlap=(distance:number,rate:number,extent:number)=>{
  if(Math.abs(rate)<1e-6)return Math.abs(distance)<=extent;
  const a=(-extent-distance)/rate,b=(extent-distance)/rate;
  enter=Math.max(enter,Math.min(a,b));
  leave=Math.min(leave,Math.max(a,b));
  return enter<=leave;
 };
 return overlap(across,lateral,side)
  &&overlap(along,rx*fx+ry*fy,bicycle.y+own.y*cos+own.x*sin)
  &&overlap(dx*cx+dy*cy,rx*cx+ry*cy,own.y+bicycle.y*cos+bicycle.x*sin)
  &&overlap(dy*cx-dx*cy,ry*cx-rx*cy,own.x+bicycle.x*cos+bicycle.y*sin);
}
/** A rider entering the escort's lane can still be pedalling. Check
 * relative motion along the car's heading before it closes the gap. */
function catchingRider(car:FollowPathCar,dx:number,dy:number,velocity:{x:number;z:number},
 bicycle:{x:number;y:number},own:{x:number;y:number}){
 const {x:fx,y:fy}=car.forward;
 const ahead=-dx*fx-dy*fy;
 if(ahead<=0)return false;
 const vx=car.moveSpeed.x*50-velocity.x,vy=car.moveSpeed.y*50+velocity.z;
 const closing=vx*fx+vy*fy;
 if(closing<=0)return false;
 const side=dx*fy-dy*fx,inward=vy*fx-vx*fy;
 // A sharp change of direction can put the bike broadside before
 // lateral velocity predicts a crossing. When overtaking quickly, leave
 // a bike length on the side until the rider clears the bumper by a metre.
 const radius=own.x+bicycle.y;
 if(closing>3&&ahead<own.y+bicycle.y+1&&Math.abs(side)<radius+bicycle.y)return true;
 if(ahead<=own.y||side*inward<=0||Math.abs(inward)<1)return false;
 const enter=Math.max(0,(Math.abs(side)-radius)/Math.abs(inward));
 const leave=(Math.abs(side)+radius)/Math.abs(inward);
 const nose=(ahead-own.y-bicycle.y)/closing;
 return enter<=1.25&&nose<=Math.min(leave,1.25)&&ahead-closing*enter>0;
}

/** Each active bicycle escort owns its braking and recovery timers.
 * A change of leader, station or driving order discards them together. */
export class BicycleEscort{
 blockedRider?:{since:number;last:number;release?:number;direction?:1|-1;swerve?:number};
 private riderBrakedAt?:number;
 private wall?:{since:number;start?:{x:number;y:number}};

 resetRecovery(){
  this.blockedRider=undefined;
  this.wall=undefined;
 }

 /** Give a moving rider priority over steering toward the formation. */
 avoid(state:CarState,o:Point,rider:Rider,side:EscortSide,now:number):Pedals|undefined{
  const {position:p,velocity:v,moveSpeed,forward,right,bounds:b}=rider;
  if(!beside(side)||Math.abs(state.position.z-p.y)>=2){this.riderBrakedAt=undefined;return;}
  // A parallel escort can overrun its station as the rider brakes into
  // a turn. Respond to brake input while the vehicles are still abreast.
  const dx=state.position.x-p.x,dy=state.position.y+p.z;
  const offset=dx*right.x+dy*right.y;
  const longitudinal=Math.abs(dx*forward.x+dy*forward.y),lateral=Math.abs(offset);
  const alongside=longitudinal<o.y+b.y&&lateral<o.x+b.x+4;
  const matching=state.forward.x*forward.x+state.forward.y*forward.y>.8;
  const braking=rider.bike.brake||(rider.pedals?.reverse??0)>.5;
  const closing=(state.moveSpeed.x-moveSpeed.x)*forward.x+(state.moveSpeed.y-moveSpeed.y)*forward.y;
  const moving=Math.hypot(v.x,v.z)>3;
  const catching=moving&&catchingRider(state,dx,dy,v,b,o);
  if(catching||(alongside&&matching&&moving&&braking&&closing>-.04))this.riderBrakedAt=now;
  // A slow rider can still turn across the bonnet after releasing the
  // brake. Measure clearance in the car's lane as the bicycle rotates.
  if(this.riderBrakedAt!==undefined){
   const along=Math.abs(dx*state.forward.x+dy*state.forward.y);
   // Lateral separation grows as soon as the car turns away. The rider
   // must also face along the lane before the car resumes early.
   if((matching&&along>=o.y+b.y+1)||now-this.riderBrakedAt>=1)this.riderBrakedAt=undefined;
  }
  const turning=this.riderBrakedAt!==undefined;
  if(turning||catching||crossingRider(state,p,v,b,o))return {...COAST,brake:1};
  // At its station the escort coasts with straight wheels. If it is
  // still drifting across the lane at that point it can pin a bicycle
  // alongside it. Correct the heading before the near corner closes in.
  if(alongside&&matching&&moving&&lateral>b.x){
   const side=Math.sign(offset);
   const inward=-side*((state.moveSpeed.x-moveSpeed.x)*right.x+(state.moveSpeed.y-moveSpeed.y)*right.y)*50;
   const angle=-side*(state.forward.x*right.x+state.forward.y*right.y);
   const clearance=lateral-b.x-o.x-o.y*Math.abs(angle);
   if(inward>0&&clearance<.4+inward*.45){
    return {...COAST,swerve:-side*Math.min(.45,Math.max(0,angle+.12))};
   }
  }
 }

 /** Only the player can request space by pedalling against a stopped escort. */
 recover(car:ScriptDrivable,state:CarState,rider:Rider,side:EscortSide,now:number,pedals:Pedals){
  if((car.frontBlocked||this.wall)&&beside(side)&&Math.abs(state.position.z-rider.position.y)<2){
   const recovery=this.reverseFromWall(car,state,pedals,rider.bike,rider.bounds.y,now);
   if(recovery)return recovery;
  }else this.wall=undefined;
  return this.clearBlockedRider(car,state,pedals,rider,side,now);
 }
 /** Formation stops are intentional. Only back away if the driver has
  * been applying power into a fixed wall, with room for the whole car.
  * Keep the wheels straight so the rear cannot swing across the rider. */
 private reverseFromWall(car:ScriptDrivable,state:FollowPathCar,pedals:Pedals,bike:ScriptVehicleTarget,bikeHalfLength:number,now:number):Pedals|undefined{
  if(!this.wall?.start&&(!car.frontBlocked||pedals.accel<=0||speedOf(state.moveSpeed)>.012)){
   this.wall=undefined;
   return;
  }
  const wall=this.wall??={since:now};
  if(!wall.start){
   if(now-wall.since<.35)return;
   wall.start=state.position;
  }
  const {position,forward,moveSpeed}=state,start=wall.start;
  const speed=-50*(moveSpeed.x*forward.x+moveSpeed.y*forward.y);
  const {boundsMax,boundsMin}=car.nativeBody;
  // Leave a bike length and a metre of clearance around either bumper.
  // At the 6 m/s reverse limit the test car takes about a metre to stop.
  const clearance=boundsMax.y-boundsMin.y+2*bikeHalfLength+1;
  const remaining=clearance-Math.hypot(position.x-start.x,position.y-start.y);
  if(remaining<=Math.max(.2,speed*speed/32)||now-wall.since>2.5||
    car.hasBodyContact(bike)||!car.reverseClear?.(remaining+.75)){
   this.wall=undefined;return {...COAST,brake:1};
  }
  return {...COAST,accel:speed<6?-.8:0};
 }
 /** Browser physics can leave the escort holding its brake across a bicycle indefinitely.
  * Escorted vehicles normally wait in formation and are exempt from general jam recovery.
  * Only move away from a rider actively pedalling against a stopped car. */
 private clearBlockedRider(car:ScriptDrivable,state:FollowPathCar,pedals:Pedals,rider:Rider,side:EscortSide,now:number):Pedals{
  const {position,bike}=rider;
  const ahead=(position.x-state.position.x)*state.forward.x+(-position.z-state.position.y)*state.forward.y;
  const away=ahead>0?-1:1;
  if(away>0&&car.frontBlocked&&(this.blockedRider?.release!==undefined||car.hasBodyContact(bike))){
   this.blockedRider=undefined;
   return {...COAST,brake:1};
  }
  const block=this.blockedRider;
  if(block?.release!==undefined&&now-block.release<(block.swerve?1.1:.85)&&block.direction===away){
   // Let the rear bumper clear the front wheel before turning. A straight
   // departure followed by a stop leaves the same obstacle a few metres on.
   return {...COAST,accel:away*.65,swerve:now-block.release>.15?block.swerve??0:0};
  }
  // As the bike passes the car's centre, formation steering asks the
  // car to accelerate even if the rider is still against its side.
  // Yield before the walking-speed check so a moving rider can get clear.
  if(ahead>0&&beside(side)&&pedals.accel>0&&car.hasBodyContact(bike)){
   pedals={...COAST,brake:1};
  }
  // A side escort can creep along with a wedged bicycle. Count that
  // contact while both are below walking speed, but brake the car to
  // a stop before changing direction.
  const carSpeed=speedOf(state.moveSpeed);
  if(speedOf(rider.moveSpeed)>.025||carSpeed>(beside(side) ? .025 : .012)){
   this.blockedRider=undefined;return pedals;
  }
  // Rear-wheel torque can be zero under load or during a rider animation.
  // Read the player's forward request before the drivetrain changes it. Let
  // a brief contact gap or a pedal tap interrupt the wait without resetting it.
  const pressure=rider.pedals;
  const pedalling=!bike.brake&&!(pressure?.reverse)&&((pressure?.accelerate??0)>0||(bike.gasPedal??0)>0);
  // A small change in the bicycle's heading can put the station just
  // ahead again. Don't pulse the throttle into the rider during a stop.
  const holding=block&&block.release===undefined&&now-block.last<=.25;
  if(!pedalling||(!holding&&pedals.brake<=0)||!car.hasBodyContact(bike)){
   if(block&&now-block.last>.25)this.blockedRider=undefined;
   return pedals;
  }
  if(!holding){
   this.blockedRider={since:now,last:now};return pedals;
  }
  block.last=now;
  if(now-block.since<1||carSpeed>.012)return pedals.brake>0?pedals:{...COAST,brake:.1};
  block.release=now;block.direction=away;
  if(away>0&&beside(side)){
   const f=rider.forward,alignment=f.x*state.forward.x+f.y*state.forward.y;
   if(alignment>.8)block.swerve=side==='left'?.48:-.48;
  }
  return {...COAST,accel:away*.65};
 }
}
