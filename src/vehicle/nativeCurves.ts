/* CCurves uses native XY positions and float32 arithmetic. Its velocity output is in world units per second. */

type V2={x:number;y:number};
const f=Math.fround;
const MIN_CURVE_LENGTH=f(.00001),BEND_VARIATION=0.3333333134651184;
const PI=f(Math.PI),TWO_PI=f(2*Math.PI),RAIL_SKEW=f(.009),SECOND_PER_MS=f(.001);
const asFloat=({x,y}:V2):V2=>({x:f(x),y:f(y)});
const lengthSquared=(x:number,y:number)=>f(f(x*x)+f(y*y));
const dot=(ax:number,ay:number,bx:number,by:number)=>f(f(ax*bx)+f(ay*by));
const cross=(ax:number,ay:number,bx:number,by:number)=>f(f(ax*by)-f(ay*bx));

/** CCarCtrl::UpdateCarOnRails (iOS 0x1001933d8). Each axis uses a different group of three bits. */
export function railCurveTangent(forward:V2,navigationId:number,vehicleSeed:number):V2{
 const key=navigationId+vehicleSeed;
 const x=f(f(forward.x)+f(((key&7)-3)*RAIL_SKEW));
 const y=f(f(forward.y)+f((((key>>3)&7)-3)*RAIL_SKEW));
 const squared=lengthSquared(x,y);
 if(squared<=0)return {x:1,y};
 const inverse=f(1/f(Math.sqrt(squared)));
 return {x:f(x*inverse),y:f(y*inverse)};
}

/** CCurves::DistForLineToCrossOtherLine. The distance along the first line, or −1 when parallel. */
export function distForLineToCrossOtherLine(baseX:number,baseY:number,dirX:number,dirY:number,otherBaseX:number,otherBaseY:number,otherDirX:number,otherDirY:number){
 const dx=f(f(baseX)-f(otherBaseX)),dy=f(f(baseY)-f(otherBaseY));
 const determinant=cross(f(dirX),f(dirY),f(otherDirX),f(otherDirY));
 return determinant===0?-1:f(-cross(dx,dy,f(otherDirX),f(otherDirY))/determinant);
}

function bendVariation(dx:number,dy:number,distance:number,startDirX:number,startDirY:number,endDirX:number,endDirY:number){
 const alignment=dot(startDirX,startDirY,endDirX,endDirY);
 if(alignment<=0)return BEND_VARIATION;
 if(alignment<=f(.7))return f(f(1+f(alignment/f(-.7)))*BEND_VARIATION);
 if(distance===0)return 0;
 const along=dot(dx,dy,endDirX,endDirY),acrossSquared=f(lengthSquared(dx,dy)-f(along*along));
 const across=acrossSquared>0?f(Math.sqrt(acrossSquared)):0;
 return f(f(across/distance)*BEND_VARIATION);
}

export function calcSpeedVariationInBend(start:V2,end:V2,startDirX:number,startDirY:number,endDirX:number,endDirY:number){
 const dx=f(f(start.x)-f(end.x)),dy=f(f(start.y)-f(end.y));
 return bendVariation(dx,dy,f(Math.sqrt(lengthSquared(dx,dy))),f(startDirX),f(startDirY),f(endDirX),f(endDirY));
}

interface Curve {
 start:V2;end:V2;startDir:V2;endDir:V2;
 /** Velocity and timing use the same bend geometry. On the blended path, timing uses the eased length. */
 length:number;timingLength:number;variation:number;
 bend?:{first:number;last:number;radius:number;exit:number};
}

/** The part of the curve calculation that stays constant until the car changes lane or navigation link. */
export function prepareCurve(startPoint:V2,endPoint:V2,initialDirection:V2,finalDirection:V2):Curve{
 const start=asFloat(startPoint),end=asFloat(endPoint),startDir=asFloat(initialDirection),endDir=asFloat(finalDirection);
 const dx=f(start.x-end.x),dy=f(start.y-end.y),determinant=cross(startDir.x,startDir.y,endDir.x,endDir.y);
 if(determinant!==0){
  const approach=f(-cross(dx,dy,endDir.x,endDir.y)/determinant);
  const departure=f(-cross(-dx,-dy,startDir.x,startDir.y)/determinant);
  if(approach>0&&departure>0){
   const radius=Math.min(5,approach,departure),arc=f(radius+radius);
   const first=f(approach-radius),last=f(departure-radius),exit=f(first+arc);
   return {start,end,startDir,endDir,bend:{first,last,radius,exit},length:f(f(arc+first)+last),timingLength:f(arc+f(first+last)),variation:0};
  }
 }
 const length=f(Math.sqrt(lengthSquared(dx,dy)));
 const variation=bendVariation(dx,dy,length,startDir.x,startDir.y,endDir.x,endDir.y);
 return {start,end,startDir,endDir,length,timingLength:f(length/f(1-variation)),variation};
}

/** CCurves::CalcSpeedScaleFactor (iOS 0x1001a77c4). */
export function calcSpeedScaleFactor(start:V2,end:V2,startDirX:number,startDirY:number,endDirX:number,endDirY:number){
 return prepareCurve(start,end,{x:startDirX,y:startDirY},{x:endDirX,y:endDirY}).timingLength;
}

/** The distance covered along the blended lines and their cosine blend weight. */
export function calcCorrectedDist(current:number,total:number,variation:number){
 total=f(total);current=f(current);variation=f(variation);
 if(total<MIN_CURVE_LENGTH)return {distance:0,t:.5};
 const twiceReduction=f(-2*variation),linearWeight=f(f(f(twiceReduction+1)+1)*.5);
 const sine=f(Math.sin(f(f(current*TWO_PI)/total))),amplitude=f(variation*f(total/TWO_PI));
 const cosine=f(Math.cos(f(f(current/total)*PI)));
 return {distance:f(f(current*linearWeight)+f(amplitude*sine)),t:f(.5-f(.5*cosine))};
}

const pointAlong=(point:V2,dir:V2,distance:number):V2=>({x:f(point.x+f(dir.x*distance)),y:f(point.y+f(dir.y*distance))});
const blend=(a:V2,b:V2,t:number):V2=>({x:dot(a.x,b.x,f(1-t),t),y:dot(a.y,b.y,f(1-t),t)});

/** CCurves::CalcCurvePoint (iOS 0x1001a7954). Sample a prepared curve at a fractional traversal time. */
export function sampleCurve(curve:Curve,time:number,traversalMs:number){
 time=Number.isNaN(time)?0:Math.min(1,Math.max(0,f(time)));
 const {start,end,startDir,endDir,length,bend}=curve;
 let point:V2;
 if(bend){
  const {first,last,radius,exit}=bend,along=f(time*length);
  if(along<first)point=pointAlong(start,startDir,along);
  else if(along>=exit)point=pointAlong(end,endDir,f(along-length));
  else{
   const t=f(f(along-first)/f(radius+radius));
   const a=pointAlong(start,startDir,first),b=pointAlong(end,endDir,-last);
   const intoBend={x:f(f(f(t*startDir.x)*radius)+a.x),y:f(f(f(t*startDir.y)*radius)+a.y)};
   const fromBend=f(1-t),outOfBend={x:f(b.x-f(f(fromBend*endDir.x)*radius)),y:f(b.y-f(f(fromBend*endDir.y)*radius))};
   point=blend(intoBend,outOfBend,t);
  }
 }else{
  const {timingLength,variation}=curve,{distance,t}=calcCorrectedDist(f(time*timingLength),timingLength,variation);
  point=blend(pointAlong(start,startDir,distance),pointAlong(end,endDir,f(distance-length)),t);
 }
 const tangent=blend(startDir,endDir,time);
 const seconds=f(f(traversalMs)*SECOND_PER_MS);
 return {point,speed:{x:f(f(length*tangent.x)/seconds),y:f(f(length*tangent.y)/seconds)}};
}

export function calcCurvePoint(start:V2,end:V2,startDir:V2,endDir:V2,time:number,traversalMs:number){
 return sampleCurve(prepareCurve(start,end,startDir,endDir),time,traversalMs);
}
