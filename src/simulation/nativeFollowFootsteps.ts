type Point={x:number;y:number;z:number};
const KEEP_WITHIN=1.4,RUN_TO_CATCH_UP=3.5,SEEK_DISTANCE=8;
const SAMPLE_SECONDS=.166,SIGHT_SECONDS=.5,MIN_STEP=.35,MAX_POINTS=8;
const distanceSquared=(a:Point,b:Point)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;

/** CTaskComplexFollowPedFootsteps: follow visible targets directly, but retain corners as sight is lost. */
export class NativeFollowFootsteps{
 private route:Point[]=[];
 private nextSample=0;
 private nextSight=0;
 private visible=false;
 private lastSeen?:Point;

 update(dt:number,from:Point,target:Point,clearLine:(from:Point,to:Point)=>boolean){
  this.nextSight-=dt;
  this.nextSample-=dt;
  if(this.nextSight<=0){
   const visible=clearLine(from,target);
   if(!visible&&this.visible&&this.lastSeen){
    this.route=[this.lastSeen];
    this.nextSample=0;
   }
   this.visible=visible;
   this.nextSight=SIGHT_SECONDS;
  }
  const gap=distanceSquared(from,target);
  if(gap>SEEK_DISTANCE**2||(Math.hypot(target.x-from.x,target.z-from.z)<1&&Math.abs(target.y-from.y)>2)){
   this.route.length=0;
   this.lastSeen=undefined;
   return {point:target,run:true,seek:true};
  }
  if(this.visible){
   this.lastSeen={...target};
   this.route.length=0;
   if(gap<=KEEP_WITHIN**2)return undefined;
   this.route.push({...target});
   this.nextSample=SAMPLE_SECONDS;
   return {point:target,run:gap>RUN_TO_CATCH_UP**2};
  }
  // A new task starting out of sight has no trail to follow; seek around the obstruction first.
  if(!this.route.length&&!this.lastSeen)
   return gap>KEEP_WITHIN**2?{point:target,run:true,seek:true}:undefined;
  if(this.nextSample<=0&&this.route.length<MAX_POINTS){
   this.nextSample=SAMPLE_SECONDS;
   const last=this.route.at(-1),previous=this.route.at(-2);
   if(!last||distanceSquared(last,target)>MIN_STEP**2){
    // Coalesce straight segments, keeping actual turns for the follower to round.
    if(previous&&last){
     const dot=(last.x-previous.x)*(target.x-last.x)+(last.y-previous.y)*(target.y-last.y)+(last.z-previous.z)*(target.z-last.z);
     if(dot>=.95*Math.sqrt(distanceSquared(previous,last)*distanceSquared(last,target)))this.route.pop();
    }
    this.route.push({...target});
   }
  }
  while(this.route.length>1&&distanceSquared(from,this.route[0])<=MIN_STEP**2)this.route.shift();
  const point=this.route[0];
  if(!point||(this.route.length===1&&distanceSquared(from,point)<=MIN_STEP**2))return undefined;
  const routeLength=this.route.slice(1).reduce((length,p)=>length+distanceSquared(point,p),gap);
  return {point,run:routeLength>RUN_TO_CATCH_UP**2,seek:!clearLine(from,point)};
 }
}
