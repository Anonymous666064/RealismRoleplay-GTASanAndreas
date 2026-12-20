import {TRAIN_STATIONS,TRAIN_TYPES,findClosestTrackNode,stationDistances,type TrainNode,type TrainTrack} from './nativeTrainTracks';
import {DEFAULT_COLLISION_LIGHT,nativeContactBrightness} from '../assets/collisionLighting';
import {DEFAULT_CONTACT_SURFACE_BRIGHTNESS} from '../world/nativePostEffects';
/* CTrain on its rails, pinned gta-reversed Train.cpp. ProcessControl (0x6F86A0), SetTrainSpeed,
 * SetTrainCruiseSpeed, FindNumCarriagesPulled and the mission-train removal and release are reversed and followed
 * for a train on its rails. CreateMissionTrain selects the track by its nearest node, then projects the engine's
 * requested position onto that track;
 * - its carriages follow the type's table, engine first;
 * - each carriage behind is set its own length along the rails from the one before, so the train runs engine
 *   first: behind it for a clockwise train (which runs up the track's distance) and ahead of the one before
 *   otherwise.
 * Mission trains do not stop at stations. Passenger AI and
 * TrainHitStuff are not modelled. Everything is native (x east, y north, z up); speeds are units per 50 fps step. */
type V3=[number,number,number];
/** A carriage model's dimensions as ProcessControl reads them: the collision bounding box's y extent and its lowest
 * z, and the handling's m_fSuspensionLowerLimit. */
export interface TrainCarriageModel {model:number;boxLength:number;boxMinZ:number;suspensionLowerLimit:number}
export interface TrainLighting {night:number;lightAt:(node:TrainNode)=>number}

/** PC CTrain::FindMaximumSpeedToStopAtStations (0x6F5BA0). */
export function trainStationControl(train:Pick<NativeTrainCarriage,'trackId'|'railDistance'|'clockwise'>,total:number,stations:readonly number[]){
 if(train.trackId!==0)return {speed:50,stop:false};
 const f=Math.fround,offset=train.clockwise?40:-40,half=total*.5,distance=f(train.railDistance);
 let closest=10_000;
 for(const station of stations){
  let delta=f(station)-distance+offset;
  while(delta>half)delta-=total;
  while(delta<-half)delta+=total;
  const ahead=train.clockwise?delta:-delta;
  if(ahead>0&&ahead<closest)closest=f(ahead);
 }
 return {speed:closest<500?f((1-(500-closest)*f(.002))*50):100_000,stop:closest<5};
}

const crossingDot=(a:V3,b:V3)=>a[2]*b[2]+a[1]*b[1]+a[0]*b[0];
/** CGameLogic::CalcDistanceToForbiddenTrainCrossing (0x4418E0): distance is horizontal, but heading checks include height. */
function nearestLockedCrossing(position:V3,cityUnlocked:number,moveSpeed?:V3){
 const f=Math.fround;
 let nearest:{distance:number;direction:V3}|undefined;
 const check=(x:number,y:number)=>{
  const direction:V3=[f(x-f(position[0])),f(y-f(position[1])),f(-position[2])];
  if(moveSpeed&&!(crossingDot(direction,moveSpeed)>0))return;
  const distance=f(Math.hypot(direction[0],direction[1]));
  if(distance<(nearest?.distance??100_000))nearest={distance,direction};
 };
 if(cityUnlocked===0)check(82,-1021);
 if(cityUnlocked===1)check(-1568,537);
 if(cityUnlocked<=1)check(2770,277);
 return nearest;
}

/** The station IsNextStationAllowed (iOS 0x10047518c) asks about for a train's engine: the first whose StationDist
 * lies beyond the rail distance (none: station 0), or the one before it running anticlockwise; within 100 of that
 * one it is the train's own, and the next along its way is taken. */
export function nextStation(railDistance:number,clockwise:boolean,stationDist:readonly number[]){
 let ahead=stationDist.findIndex(d=>d>railDistance);if(ahead<0||ahead>5)ahead=0;
 let station=clockwise?ahead:ahead===0?5:ahead-1;
 if(Math.abs(railDistance-stationDist[station])<100)station=clockwise?(station+1>5?0:station+1):(station-1<0?station+5:station-1);
 return station;
}
export interface TrainStationSkip {station:number;railDistance:number;speed:number;minutes:number}
/** CTrain::SkipToNextAllowedStation (iOS 0x1004752d8): search in travel order, stop 20 before the allowed station,
 * start at signed 0.1 units/step, then PassTime(trunc(23 + old-position-to-station XY distance / 20)). */
export function trainStationSkipPlan(railDistance:number,clockwise:boolean,stationDist:readonly number[],position:readonly number[],allowed:(station:number)=>boolean):TrainStationSkip|undefined{
 const f=Math.fround,dist=stationDist.map(f);let probe=f(railDistance);
 for(let tries=0;tries<6;tries++){
  const station=nextStation(probe,clockwise,dist);probe=dist[station];
  if(!allowed(station))continue;
  const point=TRAIN_STATIONS[station],dx=f(f(point[0])-f(position[0])),dy=f(f(point[1])-f(position[1]));
  const distance=f(Math.sqrt(f(f(dx*dx)+f(dy*dy))));
  return {station,railDistance:f(probe+(clockwise?-20:20)),speed:f(clockwise?.1:-.1),minutes:Math.trunc(f(f(distance/20)+23))};
 }
 // Valid game city-unlock values always allow a station. Avoid a native infinite loop on invalid custom state.
 return undefined;
}
/** The command accepts any carriage but changes its engine; the trailing carriages follow on ProcessControl. */
export function skipTrainToAllowedStation(train:NativeTrainCarriage,stationDist:readonly number[],allowed:(station:number)=>boolean){
 let engine=train;while(engine.prev)engine=engine.prev;
 const plan=trainStationSkipPlan(engine.railDistance,engine.clockwise,stationDist,engine.position,allowed);
 if(plan){engine.railDistance=plan.railDistance;engine.speed=plan.speed;}
 return plan;
}
export interface TrainControls {accelerate:number;brake:number}
/** CTrain::ProcessControl (0x6F86A0) compares the two segments behind the front carriage. */
export function trainCurveDerails(nodes:readonly TrainNode[],index:number,speed:number){
 if(Math.abs(speed)<=1||nodes.length<3)return false;
 const n=nodes.length,a=nodes[index],b=nodes[(index+n-1)%n],c=nodes[(index+n-2)%n];
 const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z,u=b.x-c.x,v=b.y-c.y,w=b.z-c.z;
 const length=Math.hypot(x,y,z)*Math.hypot(u,v,w);
 return length>0&&(x*u+y*v+z*w)/length<.996;
}
export class NativeTrainCarriage {
 padAccelerate=0;padBrake=0;
 trackId=0;nodeIndex=0;
 /** m_fCurrentRailDistance, m_fTrainSpeed (signed by direction), m_fLength, m_fTrainGas and m_fTrainBrake. */
 railDistance=0;speed=0;length=0;gas=0;brake=0;
 /** m_autoPilot.m_nCruiseSpeed. */
 cruiseSpeed=0;
 clockwise=true;isFront=false;isLast=false;missionTrain=true;stopsAtStations=false;stoppedAtStation=false;
 passengersCanEnterAndLeave=false;forceSlowDown=true;notOnARailRoad=false;
 timeWhenStoppedAtStation=0;
 prev?:NativeTrainCarriage;next?:NativeTrainCarriage;
 /** The matrix ProcessControl writes, and m_vecMoveSpeed. */
 position:V3=[0,0,0];forward:V3=[0,1,0];right:V3=[1,0,0];up:V3=[0,0,1];moveSpeed:V3=[0,0,0];
 contactSurfaceBrightness=DEFAULT_CONTACT_SURFACE_BRIGHTNESS;
 constructor(readonly model:TrainCarriageModel){}
 /** SetNewTrainPosition / FindPositionOnTrackFromCoors (PC 0x6F7140 / 0x6F6CC0). */
 setPositionOnTrack(track:TrainTrack,point:{x:number;y:number;z:number}){
  const f=Math.fround,x=f(point.x),y=f(point.y),nodes=track.nodes;
  this.position=[x,y,f(point.z)];
  for(let i=0;i<nodes.length;i++){
   const a=nodes[i],b=nodes[(i+1)%nodes.length],dx=b.x-a.x,dy=b.y-a.y;
   const length=Math.sqrt(dx*dx+dy*dy);
   const fraction=f(((x-a.x)*dx+(y-a.y)*dy)/(length*length));
   if(!(fraction>f(.001)&&fraction<f(1.001)))continue;
   const ex=f(f(a.x+f(dx*fraction))-x),ey=f(f(a.y+f(dy*fraction))-y);
   if(!(f(Math.sqrt(f(f(ex*ex)+f(ey*ey))))<3))continue;
   // The setter interpolates the stored node distances, even on the last-to-first segment.
   const before=Math.round(a.distance*3)*f(1/3),after=Math.round(b.distance*3)*f(1/3);
   const rear=f(before+(after-before)*fraction-f(this.model.boxLength)*.5);
   this.railDistance=rear<0?f(rear+track.totalLength):rear;
   const [vx,vy,vz]=this.moveSpeed.map(f);
   const speed=f(Math.sqrt(f(f(f(vz*vz)+f(vy*vy))+f(vx*vx))));
   this.speed=this.clockwise===(f(f(dy*vy)+f(dx*vx))>0)?-speed:speed;
   return;
  }
 }
 /** FindNumCarriagesPulled. */
 carriagesPulled(){let n=0;for(let c=this.next;c;c=c.next)n++;return n;}
 /** ProcessControl for a carriage on its rails. `timeStep` is CTimer's step in fiftieths of a second, `nowMs` the
  * game clock. */
 processControl(tracks:readonly TrainTrack[],timeStep:number,nowMs:number,cityUnlocked=0,stations?:readonly number[],lighting?:TrainLighting,driver?:TrainControls){
  if(this.notOnARailRoad)return;
  const track=tracks[this.trackId],nodes=track.nodes,count=nodes.length,total=track.totalLength;
  const old=[...this.position] as V3;
  if(!this.isFront){
   if(this.prev){this.speed=this.prev.speed;this.railDistance=this.prev.railDistance+this.length;}
   else{this.speed*=Math.pow(.99,timeStep);this.railDistance+=this.speed*timeStep;}
  }else{
   const pulled=this.carriagesPulled();
   if(!this.clockwise)this.speed=-this.speed;
   this.padAccelerate=(driver?.accelerate??0)/255;this.padBrake=(driver?.brake??0)/255;
   if(driver){
    const {accelerate,brake}=driver;
    if(Math.abs(this.speed)<.001){this.gas=accelerate-brake;this.brake=0;}
    else if(this.speed>0){this.gas=accelerate;this.brake=brake;}
    else{this.gas=-brake;this.brake=accelerate;}
   }else{
    // Not the player's train (STATUS_TRAIN_MOVING): towards the cruise speed, held at a station for its time.
    const streak=this.model.model===538;
    let target=this.cruiseSpeed;
    const atStation=(nowMs-this.timeWhenStoppedAtStation)>>>0;
    const boarding=streak?20_000:10_000,depart=boarding+8_000;
    if(atStation<boarding){
     target=0;
     if(!this.stoppedAtStation)for(let c:NativeTrainCarriage|undefined=this;c;c=c.next){c.stoppedAtStation=true;c.passengersCanEnterAndLeave=true;}
    }else if(atStation<depart){
     target=0;
     if(this.stoppedAtStation)for(let c:NativeTrainCarriage|undefined=this;c;c=c.next)c.passengersCanEnterAndLeave=false;
    }else if(atStation<depart+4_000){
     if(this.stoppedAtStation)for(let c:NativeTrainCarriage|undefined=this;c;c=c.next)c.stoppedAtStation=false;
    }else if(this.stopsAtStations){
     const station=trainStationControl(this,total,stations??stationDistances(tracks));
     if(station.stop){target=0;this.timeWhenStoppedAtStation=nowMs;}
     else target=Math.min(target,station.speed);
    }
    const want=target/50-this.speed;
    if(want>0){this.gas=Math.min(want*30,1)*255;this.brake=0;}
    else{this.gas=0;this.brake=Math.min(want*-30,1)*255;}
   }
   if(this.forceSlowDown){
    const crossing=nearestLockedCrossing(this.position,cityUnlocked);
    if(crossing&&crossing.distance<230){
     // Block acceleration towards the closest crossing, but brake only if moving towards a locked crossing.
     this.gas=crossingDot(this.forward,crossing.direction)>0?Math.min(0,this.gas):Math.max(0,this.gas);
     const ahead=nearestLockedCrossing(this.position,cityUnlocked,this.moveSpeed);
     if(ahead&&ahead.distance<230)this.brake=512;
    }
   }
   const divisor=pulled+3;
   this.speed+=this.gas/256*timeStep*.002/divisor;
   if(this.brake!==0){
    const b=this.brake/256*timeStep*.006/divisor;
    if(Math.abs(this.speed)>=b)this.speed+=this.speed<0?b:-b;else this.speed=0;
   }
   this.speed*=Math.pow(.999750018119812,timeStep);
   if(!this.clockwise)this.speed=-this.speed;
   this.railDistance+=timeStep*this.speed;
  }
  while(this.railDistance<0)this.railDistance+=total;
  while(this.railDistance>=total)this.railDistance-=total;
  const nodeDistance=(i:number)=>i<count?nodes[i].distance:total;
  // The node this carriage's rear is past.
  let next=this.nodeIndex+1<count?this.nodeIndex+1:0,nextDistance=this.nodeIndex+1<count?nodes[this.nodeIndex+1].distance:total;
  let current=nodes[this.nodeIndex].distance;
  for(let guard=0;(this.railDistance<current||nextDistance<this.railDistance)&&guard<count*2;guard++){
   const index=current<=this.railDistance?this.nodeIndex+1:this.nodeIndex-1;
   this.nodeIndex=((index%count)+count)%count;
   current=nodes[this.nodeIndex].distance;
   next=this.nodeIndex+1<count?this.nodeIndex+1:0;nextDistance=nodeDistance(this.nodeIndex+1);
  }
  const fraction=(to:number,distance:number,base:number)=>{
   let span=nodes[to].distance-base;if(span<0)span+=total;
   return (distance-base)/span;
  };
  const at=(from:number,to:number,u:number):V3=>{
   const a=nodes[from],b=nodes[to];
   return [a.x*(1-u)+b.x*u,a.y*(1-u)+b.y*u,a.z*(1-u)+b.z*u];
  };
  const rear=at(this.nodeIndex,next,fraction(next,this.railDistance,current));
  // Its front, a bounding box's length on.
  let front=this.model.boxLength+this.railDistance;if(front>total)front-=total;
  let index=this.nodeIndex;
  next=index+1<count?index+1:0;nextDistance=nodeDistance(index+1);
  for(let guard=0;(front<current||front>nextDistance)&&guard<count*2;guard++){
   index=(index+1)%count;current=nodes[index].distance;
   next=index+1<count?index+1:0;nextDistance=nodeDistance(index+1);
  }
  const noseFraction=fraction(next,front,current),ahead=at(index,next,noseFraction);
  const night=lighting?.night??0,f32=Math.fround;
  const startLight=nativeContactBrightness(lighting?.lightAt(nodes[index])??DEFAULT_COLLISION_LIGHT,night);
  const endLight=nativeContactBrightness(lighting?.lightAt(nodes[next])??DEFAULT_COLLISION_LIGHT,night);
  this.contactSurfaceBrightness=f32(startLight+f32(f32(endLight-startLight)*f32(noseFraction)));
  this.position=[(rear[0]+ahead[0])/2,(rear[1]+ahead[1])/2,(rear[2]+ahead[2])/2+this.model.suspensionLowerLimit-this.model.boxMinZ];
  let f:V3=[ahead[0]-rear[0],ahead[1]-rear[1],ahead[2]-rear[2]];
  const fl=Math.hypot(...f)||1;f=[f[0]/fl,f[1]/fl,f[2]/fl];
  if(!this.clockwise)f=[-f[0],-f[1],-f[2]];
  // right = forward x (0, 0, 1), up = right x forward.
  let r:V3=[f[1],-f[0],0];const rl=Math.hypot(...r)||1;r=[r[0]/rl,r[1]/rl,0];
  this.forward=f;this.right=r;this.up=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
  const s=1/timeStep,clamp=(v:number)=>Math.max(-2,Math.min(2,v));
  this.moveSpeed=[clamp((this.position[0]-old[0])*s),clamp((this.position[1]-old[1])*s),clamp((this.position[2]-old[2])*s)];
 }
}

/** SetTrainSpeed: speed / 50, negative for a train running the other way. */
export function setTrainSpeed(train:NativeTrainCarriage,speed:number){train.speed=speed/50;if(!train.clockwise)train.speed=-train.speed;}
/** SetTrainCruiseSpeed: m_autoPilot.SetCruiseSpeed((uint8)speed). */
export function setTrainCruiseSpeed(train:NativeTrainCarriage,speed:number){train.cruiseSpeed=Math.trunc(speed)&0xff;}
/** FindCarriage (unreversed): the nth carriage from the engine, 0 being the engine. */
export function findCarriage(train:NativeTrainCarriage,n:number){let c:NativeTrainCarriage|undefined=train;for(let i=0;i<n&&c;i++)c=c.next;return c;}
/** FindCaboose (unreversed): the last carriage. */
export function findCaboose(train:NativeTrainCarriage){let c=train;while(c.next)c=c.next;return c;}

/** CreateMissionTrain's layout: the type's carriages on the track nearest `point`, linked engine first. */
export function createMissionTrain(tracks:readonly TrainTrack[],point:{x:number;y:number;z:number},clockwise:boolean,type:number,
 model:(id:number)=>TrainCarriageModel){
 const {track,node}=findClosestTrackNode(tracks,point);
 return trainConsist(tracks,track,node,clockwise,type,model,point);
}

/** Ambient trains start on their selected node and retain the constructor's station-stop flag. */
export function createAmbientTrain(tracks:readonly TrainTrack[],track:number,node:number,clockwise:boolean,type:number,model:(id:number)=>TrainCarriageModel){
 return trainConsist(tracks,track,node,clockwise,type,model);
}

function trainConsist(tracks:readonly TrainTrack[],track:number,node:number,clockwise:boolean,type:number,model:(id:number)=>TrainCarriageModel,
 missionPoint?:{x:number;y:number;z:number}){
 const layout=TRAIN_TYPES[type];
 if(!layout)throw new Error(`No train type ${type}.`);
 const carriages=layout.map(id=>new NativeTrainCarriage(model(id)));
 carriages.forEach((c,i)=>{
  c.trackId=track;c.nodeIndex=node;c.clockwise=clockwise;c.missionTrain=!!missionPoint;c.stopsAtStations=!missionPoint;
  c.isFront=i===0;c.isLast=i===carriages.length-1;
  c.prev=carriages[i-1];c.next=carriages[i+1];
  c.length=i===0?0:clockwise?-c.model.boxLength:carriages[i-1].model.boxLength;
  c.railDistance=i===0?tracks[track].nodes[node].distance:carriages[i-1].railDistance+c.length;
  if(i===0&&missionPoint)c.setPositionOnTrack(tracks[track],missionPoint);
 });
 return carriages;
}
