import {nativeAtanOfXY,nativePlanarHeading,nativeRadianDelta} from '../core/nativeAtan';
import {GAME_SPEED_TO_CARAI_SPEED,LANE_WIDTH,physicsMoveMagnitude,physicsSteerLimit,type FollowPathCar,type Pedals,type SteeringHeading,type TravelLink} from './nativeCarCtrl';

type Point={x:number;y:number};
export interface RacingLink extends TravelLink {sameLanes:number;oppositeLanes:number;width:number}

const f=Math.fround,PI=f(Math.PI),TWO_PI=f(2*Math.PI),LANE=f(LANE_WIDTH);
const planarLengthSquared=(x:number,y:number)=>f(f(x*x)+f(y*y));
const planarLength=(x:number,y:number)=>f(Math.sqrt(planarLengthSquared(x,y)));
const distanceSquared=(a:Point,b:Point)=>{
 const x=f(f(a.x)-f(b.x)),y=f(f(a.y)-f(b.y));
 return planarLengthSquared(x,y);
};
const distance=(a:Point,b:Point)=>f(Math.sqrt(distanceSquared(a,b)));
const heading=(from:Point,to:Point)=>nativeAtanOfXY(f(to.x-f(from.x)),f(to.y-f(from.y)));
const offsetAcross=(point:Point,forward:Point,lanes:number)=>({
 x:f(point.x+f(f(forward.y*lanes)*LANE)),y:f(point.y-f(f(forward.x*lanes)*LANE)),
});

/** The racing driver measures the centre of the navigation link (iOS 0x10019b484). */
export function shouldPickNextRacingLink(position:Point,current:Point,next:Point,sameLink:boolean){
 const dx=f(f(position.x)-f(current.x)),dy=f(f(position.y)-f(current.y)),d=planarLength(dx,dy);
 if(d<8||sameLink)return true;
 const nx=f(f(next.x)-f(current.x)),ny=f(f(next.y)-f(current.y)),along=f(f(nx*dx)+f(ny*dy));
 return along>0&&(d<12||f(along/f(d*planarLength(nx,ny)))>f(.7));
}

/** Move the heading to the nearer edge if it points outside both road edges (iOS 0x10019ec70). */
function constrainHeading(position:Point,link:RacingLink,aim:number,center=link.position){
 const {sameLanes,oppositeLanes,forward,width}=link;
 const twoWay=sameLanes>0&&oppositeLanes>0;
 const half=(sameLanes+oppositeLanes)/2;
 const widthInLanes=f((Math.round(width*16)&255)/f(86.4)),margin=f(.3);
 const right=offsetAcross(center,forward,f((twoWay?f(sameLanes+widthInLanes):half)-margin));
 const left=offsetAcross(center,forward,-f((twoWay?oppositeLanes:half)-margin));
 const rightTurn=nativeRadianDelta(heading(position,right),aim),leftTurn=nativeRadianDelta(heading(position,left),aim);
 if(rightTurn<0&&leftTurn<0)aim=f(aim+Math.max(rightTurn,leftTurn));
 else if(rightTurn>0&&leftTurn>0)aim=f(aim+Math.min(rightTurn,leftTurn));
 while(aim<0)aim=f(aim+TWO_PI);
 while(aim>TWO_PI)aim=f(aim-TWO_PI);
 return aim;
}

const roadEdges=(link:RacingLink)=>[
 offsetAcross(link.position,link.forward,f(link.oppositeLanes-1+link.laneOffset)),
 offsetAcross(link.position,link.forward,-f(link.sameLanes-1+link.laneOffset)),
] as const;

/** DealWithBend_Racing (iOS 0x10019e44c) picks an inside edge and limits cruise while approaching it. */
function racingBend(position:Point,route:readonly RacingLink[],index:number,bodyAngle:number,speed:number,bicycle:boolean){
 const current=route[index];
 const d=distance(position,current.position);
 if(d>60)return;
 let next=route[index+1];
 for(let i=index+2;i<=index+3&&i<route.length;i++)if(distanceSquared(next.position,route[i].position)<100)next=route[i];
 const delta=nativeRadianDelta(bodyAngle,nativeAtanOfXY(next.forward.x,next.forward.y)),angle=Math.abs(delta);
 if(angle<f(bicycle?Math.PI/9:Math.PI/6))return;
 if(next.sameLanes+next.oppositeLanes>=4&&current.sameLanes+current.oppositeLanes>=4&&angle<f(bicycle?2*Math.PI/9:Math.PI/3))return;

 const [right,left]=roadEdges(current);
 const insideIsRight=distanceSquared(right,next.position)<distanceSquared(left,next.position);
 const inside=insideIsRight?right:left,outside=insideIsRight?left:right;
 const turn=Math.min(1,Math.abs(f(f(delta+delta)/PI)));
 const approachDistance=f(f(20*turn)*Math.min(1,Math.max(f(.2),f(speed/30))));
 let point:Point;
 if(d<approachDistance){
  const [nextRight,nextLeft]=roadEdges(next);
  const nextInside=distanceSquared(nextRight,current.position)<distanceSquared(nextLeft,current.position)?nextRight:nextLeft;
  const a=current.forward,b=next.forward;
  const determinant=f(f(a.x*b.y)-f(a.y*b.x));
  if((Math.abs(f(a.x-b.x))<f(.1)&&f(a.y-b.y)!==0)||determinant===0)point=inside;
  else{
   const t=f(f(f(f(nextInside.x-inside.x)*b.y)-f(f(nextInside.y-inside.y)*b.x))/determinant);
   point={x:f(inside.x+f(a.x*t)),y:f(inside.y+f(a.y*t))};
  }
 }else{
  const width=distance(inside,outside);
  if(width>11){
   const fraction=f(11/width);
   point={x:f(inside.x+f(f(outside.x-inside.x)*fraction)),y:f(inside.y+f(f(outside.y-inside.y)*fraction))};
  }else point=outside;
 }
 const slowdownDistance=bicycle?50:40;
 const reduction=f(turn*f(.6));
 const speedFactor=d<slowdownDistance?f(1-f(f(reduction*f(slowdownDistance-d))/slowdownDistance)):1;
 return {heading:heading(position,point),speedFactor};
}

/** SteerAICarWithPhysicsFollowPath_Racing (iOS 0x10019b300). The route starts with the active and next links. */
export function steerRacingPath(car:FollowPathCar,route:readonly [RacingLink,RacingLink,...RacingLink[]],
 o:{cruiseSpeed:number;stop:boolean;bicycle:boolean;weave?:SteeringHeading}):Pedals{
 const [current,next]=route;
 const {moveSpeed,forward3}=car;
 const forwardAngle=nativePlanarHeading(forward3.x,forward3.y),bodyAngle=nativeAtanOfXY(forward3.x,forward3.y);
 const vx=f(moveSpeed.x),vy=f(moveSpeed.y),vz=f(moveSpeed.z);
 const forwardXY=f(f(vx*f(forward3.x))+f(vy*f(forward3.y)));
 const speed=f(f(forwardXY+f(vz*f(forward3.z)))*GAME_SPEED_TO_CARAI_SPEED);
 let bend:ReturnType<typeof racingBend>;
 let index=0;
 for(;index<Math.min(4,route.length-1);index++){
  bend=racingBend(car.position,route,index,bodyAngle,speed,o.bicycle);
  if(bend)break;
 }

 let aim=bend?.heading??forwardAngle;
 if(bend){
  if(route[index].navigationId!==current.navigationId)aim=constrainHeading(car.position,next,aim);
 }else{
  for(let i=Math.min(5,route.length-1);i>0;i--)aim=constrainHeading(car.position,route[i],aim);
 }
 const d=distance(car.position,current.position);
 let blend=d<5?.5:d>=15?1:f(.5+f(f(f(d-5)*.5)/10));
 if(bend)blend=f(f(2+blend)/3);
 const tail=f(1-blend);
 const center={x:f(f(current.position.x*blend)+f(next.position.x*tail)),y:f(f(current.position.y*blend)+f(next.position.y*tail))};
 aim=constrainHeading(car.position,current,aim,center);
 const desiredSteer=nativeRadianDelta(o.weave?.(aim,forwardAngle)??aim,forwardAngle);
 const angleLimit=physicsSteerLimit(physicsMoveMagnitude(vx,vy,vz));
 const swerve=Math.min(angleLimit,Math.max(-angleLimit,desiredSteer));
 const target=o.stop?0:f(f(o.cruiseSpeed)*f(bend?.speedFactor??1));
 const difference=f(target-speed);
 let accel=0,brake=0;
 if(target<f(.05)&&difference<f(.03))brake=1;
 else if(difference<=0)brake=Math.min(o.bicycle?1:.5,f(-difference/(o.bicycle?15:20)));
 else if(speed<=7||Math.abs(desiredSteer)<=angleLimit){
  accel=Math.min(1,f(difference*(speed<2?.25:.125)));
  if(o.bicycle&&difference>3)return {swerve,accel,brake,handbrake:false,bmxPedalBurst:15};
 }
 return {swerve,accel,brake,handbrake:false};
}
