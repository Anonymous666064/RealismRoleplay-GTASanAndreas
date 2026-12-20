const f=Math.fround;
const FLOW_CHANGE=f(.001),LARGE_TEXEL=f(.04),SMALL_TEXEL=f(.08);
const SHORT_PHASE=f(2*Math.PI/4096),LONG_PHASE=f(2*Math.PI/8192);

export interface WaterFlow {x:number;y:number}

function approach(current:number,target:number,limit:number){
 const delta=f(target-current);
 return Math.abs(delta)<limit?target:f(current+(delta<0?-limit:limit));
}

function advanceUv(value:number,flowStep:number,texelSize:number){
 const next=f(value+f(flowStep*texelSize));
 return next>1?f(next-1):next;
}

/** PreRenderWater (iOS 0x10048a340) eases the current. RenderWater (0x10048afc8) advances both texture layers. */
export class WaterTextureMotion {
 readonly desired:WaterFlow={x:0,y:0};
 readonly current:WaterFlow={x:0,y:0};
 readonly base=[.5,.5,.5,.5];
 readonly offsets=[.5,.5,.5,.5];

 step(timeStep:number){
  const step=f(timeStep),limit=f(step*FLOW_CHANGE),current=this.current;
  current.x=approach(current.x,this.desired.x,limit);
  current.y=approach(current.y,this.desired.y,limit);
  const scaled=f(step*LARGE_TEXEL),x=f(scaled*current.x),y=f(scaled*current.y),base=this.base;
  base[0]=advanceUv(base[0],x,SMALL_TEXEL);base[1]=advanceUv(base[1],y,SMALL_TEXEL);
  base[2]=advanceUv(base[2],x,LARGE_TEXEL);base[3]=advanceUv(base[3],y,LARGE_TEXEL);
 }

 sample(timeMs:number,wavyness:number){
  const phase=f((timeMs&4095)*SHORT_PHASE),slowPhase=f((timeMs&8191)*LONG_PHASE),out=this.offsets,base=this.base;
  out[0]=f(base[0]+f(f(f(Math.sin(phase))*SMALL_TEXEL)*wavyness));
  out[1]=f(base[1]+f(f(f(Math.cos(phase))*SMALL_TEXEL)*wavyness));
  out[2]=base[2];
  out[3]=f(base[3]+f(f(f(Math.cos(slowPhase))*LARGE_TEXEL)*f(.6)));
  return out;
 }

 reset(){
  this.desired.x=this.desired.y=this.current.x=this.current.y=0;
  this.base.fill(.5);this.offsets.fill(.5);
 }
}
