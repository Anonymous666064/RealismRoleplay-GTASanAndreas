type Point = {x:number;y:number};
type Vector = Point & {z:number};

export interface RailGroundSample<Polygon> {
  height:number;
  polygon?:Polygon;
}

export interface RailGroundState<Polygon> {
  front:RailGroundSample<Polygon>;
  rear:RailGroundSample<Polygon>;
  framesSinceWorldHit:number;
}

export interface RailGroundProbe<Polygon> {
  cached(sample:RailGroundSample<Polygon>,x:number,y:number,top:number,bottom:number):number|undefined;
  world(sample:RailGroundSample<Polygon>,x:number,y:number,top:number,bottom:number):number|undefined;
}

const f = Math.fround;
const squaredLength = (x:number,y:number) => f(f(x*x)+f(y*y));

export const railCollisionLength = (minY:number,maxY:number) => f(f(maxY-minY)*f(.95));

/** CCarCtrl::DragCarToPoint takes the first intersection of a short forward segment with the target's circle. */
function rearAnchor(position:Vector,forward:Vector,target:Point,length:number):Point {
  const x=f(position.x-f(f(length*forward.x)*.5)), y=f(position.y-f(f(length*forward.y)*.5));
  const dx=f(f(x+f(forward.x*1.5))-x), dy=f(f(y+f(forward.y*1.5))-y);
  const toX=f(target.x-x), toY=f(target.y-y);
  const a=squaredLength(dx,dy), projection=f(f(toX*dx)+f(toY*dy));
  const distanceSquared=squaredLength(toX,toY);
  const discriminant=f(f(projection*projection)-f(a*f(distanceSquared-f(length*length))));
  if(a>0&&discriminant>=0){
    const t=f(f(projection-f(Math.sqrt(discriminant)))/a);
    if(t>=0&&t<=1)return {x:f(x+f(dx*t)),y:f(y+f(dy*t))};
  }
  if(distanceSquared===0){
    // A coincident target and tail has no projection. Use the current heading to keep the body finite.
    const horizontal=Math.hypot(forward.x,forward.y);
    return horizontal>0?{x:f(target.x-length*forward.x/horizontal),y:f(target.y-length*forward.y/horizontal)}:
      {x:target.x,y:f(target.y-length)};
  }
  const scale=f(length/f(Math.sqrt(distanceSquared)));
  return {x:f(target.x+f(f(x-target.x)*scale)),y:f(target.y+f(f(y-target.y)*scale))};
}

function sampleGround<Polygon>(state:RailGroundState<Polygon>,sample:RailGroundSample<Polygon>,probe:RailGroundProbe<Polygon>,point:Point,center:number,span:number){
  const {x,y}=point, top=f(center+span), bottom=f(center-span);
  const cached=probe.cached(sample,x,y,top,bottom);
  if(cached!==undefined){sample.height=cached;return;}
  const height=probe.world(sample,x,y,f(center+1.5),f(center-2))??probe.world(sample,x,y,top,bottom);
  if(height!==undefined){sample.height=height;state.framesSinceWorldHit=0;}
}

/** DragCarToPoint (iOS 0x1001938f8). Position, heading and plane contacts are in native Z-up coordinates. */
export function railVehiclePose<Polygon>(position:Vector,forward:Vector,target:Point,length:number,rideHeight:number,state:RailGroundState<Polygon>,probe:RailGroundProbe<Polygon>){
  const rear=rearAnchor(position,forward,target,length);
  // The shared signed byte is sampled before either end can reset it on a world hit.
  const span=(state.framesSinceWorldHit<<24>>24)>16?100:3;
  state.framesSinceWorldHit=(state.framesSinceWorldHit+1)&255;
  const offset=f(f(length*forward.z)*.5);
  sampleGround(state,state.front,probe,target,f(position.z+offset),span);
  sampleGround(state,state.rear,probe,rear,f(position.z-offset),span);

  const frontHeight=state.front.height, rearHeight=state.rear.height;
  const pitch=f(Math.atan(f(f(frontHeight-rearHeight)/length)));
  const sin=f(Math.sin(pitch)), cos=f(Math.cos(pitch));
  const right={x:f(f(target.y-rear.y)/length),y:f(-f(target.x-rear.x)/length),z:0};
  const nose={x:f(-f(cos*right.y)),y:f(cos*right.x),z:sin};
  const up={x:f(right.y*sin),y:f(-f(right.x*sin)),z:f(f(right.x*nose.y)-f(right.y*nose.x))};
  return {right,forward:nose,up,position:{x:f(f(target.x+rear.x)*.5),y:f(f(target.y+rear.y)*.5),z:f(f(f(frontHeight+rearHeight)*.5)+rideHeight)}};
}
