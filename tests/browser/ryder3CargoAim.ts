interface Point {x:number;y:number;z:number}

/** The SCM launches one unit in front of the camera and adds the caboose's
 * speed to charge/2 along the camera front. Find the first ballistic intercept. */
export function ryder3CargoAim(source:Point,target:Point,relativeSpeed:Point,power:number,gravity:number){
 const offset=(time:number)=>{
  const x=target.x-source.x+relativeSpeed.x*time;
  const y=target.y-source.y+relativeSpeed.y*time;
  const z=target.z-source.z+relativeSpeed.z*time+.5*gravity*time*time;
  return {x,y,z,distance:Math.hypot(x,y,z)};
 };
 let low=0;
 for(let high=.05;high<=2.5;high+=.05){
  if(offset(high).distance>1+power*high){low=high;continue;}
  for(let i=0;i<12;i++){
   const middle=(low+high)/2;
   if(offset(middle).distance>1+power*middle)low=middle;else high=middle;
  }
  const {x,y,z,distance}=offset(high);
  return {x:x/distance,y:y/distance,z:z/distance,time:high};
 }
}
