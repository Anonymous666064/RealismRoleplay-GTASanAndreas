type Point={x:number;y:number;z:number};
export interface SolicitationClient {
 vehicle:object;position:Point;door:Point;value:number;speedSquared:number;
 upY:number;rightY:number;passengers:boolean;seats:number;tandem:boolean;
}
type Task<P>={owner:P;vehicle:object;canFinish:boolean;timer:number;waiting:boolean};
const distance=(a:Point,b:Point)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
/** CTaskComplexWanderProstitute::ScanForStuff and the player's current task reference.
 * The host supplies only an on-duty player driver outside missions and arrests. */
export class NativeSolicitation<P extends object>{
 private next=new WeakMap<P,number>();
 private last?:WeakRef<P>;
 current?:Task<P>;
 scan(ped:P,now:number,position:Point,nearby:readonly (P|'player'|undefined)[],cop:(p:P)=>boolean,
  client:()=>SolicitationClient|undefined,random:()=>number=Math.random){
  if(now<=(this.next.get(ped)??0))return;
  this.next.set(ped,now+2000);
  if(this.current||this.last?.deref()===ped||!nearby.includes('player')||nearby.some(p=>p&&p!=='player'&&cop(p)))return;
  const c=client();
  if(!c||c.value<=Math.floor(random()*50000)||c.speedSquared>=4||!this.valid(c,position))return;
  this.last=new WeakRef(ped);
  this.current={owner:ped,vehicle:c.vehicle,canFinish:false,timer:0,waiting:false};
 }
 /** CTaskComplexProstituteSolicit::IsTaskValid for the on-foot approach. */
 private valid(c:SolicitationClient,position:Point){
  return c.upY>-.9&&Math.abs(c.rightY)<.8&&!c.passengers&&c.seats>0&&!c.tandem&&distance(c.position,position)<=100;
 }
 /** CTaskComplexProstituteSolicit::GetRidOfPlayerProstitute (0x661D30) lets
  * the task finish on its next update instead of clearing unrelated orders. */
 dismiss(){
  const task=this.current;
  if(task){task.canFinish=true;task.timer=0;}
 }
 // ControlSubTask is a retail call. Follow the observed seek and five-second stand phases.
 update(c:SolicitationClient|undefined,position:Point,dt:number){
  const task=this.current;
  if(!task)return;
  if(task.canFinish||!c||c.vehicle!==task.vehicle||!this.valid(c,position)){this.current=undefined;return;}
  if(!task.waiting&&Math.hypot(c.door.x-position.x,c.door.z-position.z)<=.5){task.waiting=true;task.timer=5000;}
  if(task.waiting&&(task.timer-=dt*1000)<=0){this.current=undefined;return;}
  return task.waiting?position:c.door;
 }
}
