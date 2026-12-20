import {TOTAL_PED_GROUP_MEMBERS} from './nativePedGroup';
import type {Pedestrian} from '../simulation/WorldPedestrians';
import {turnToward} from '../simulation/nativePlayerLocomotion';

type Party=NonNullable<Pedestrian['party']>;
type Point={x:number;y:number;z:number};
const pos=(m:Pedestrian)=>m.actor.player.position;
function squared(a:Point,b:Point){
 const x=Math.fround(a.x-b.x),y=Math.fround(a.y-b.y),z=Math.fround(a.z-b.z);
 return Math.fround(Math.fround(Math.fround(x*x)+Math.fround(y*y))+Math.fround(z*z));
}
// The browser stores the leader first. Native pair selection visits follower slots before slot 7.
function living(group:Party){
 const members=group.members.filter(m=>m!==group.leader&&m.health>0);
 if(group.leader.health>0)members.push(group.leader);
 return members;
}
function groupTarget(group:Party){
 return group.leader.health>0?group.leader:group.members.find(m=>m.health>0);
}
const distances=new Float32Array(TOTAL_PED_GROUP_MEMBERS**2);
/** CTaskAllocatorKillThreatsBasic::ComputeClosestPeds. Take the global minimum
 * at each step. Once an opponent is assigned its column is no longer eligible. */
export function pairPartyThreats(group:Party,other:Party){
 const members=living(group),targets=living(other),pairs=new Map<Pedestrian,Pedestrian>();
 const fallback=groupTarget(other);
 if(!fallback)return pairs;
 // Scratch is local to the synchronous selection pass. Only the result map escapes.
 const width=targets.length;
 for(let i=0;i<members.length;i++)for(let j=0;j<width;j++){
  distances[i*width+j]=squared(pos(members[i]),pos(targets[j]));
 }
 let paired=0,used=0;
 for(let n=0;n<Math.min(width,members.length);n++){
  let best=Infinity,row=-1,col=-1;
  for(let i=0;i<members.length;i++){
   if(paired&(1<<i))continue;
   for(let j=0;j<width;j++){
    const d=distances[i*width+j];
    if(d<best&&!(used&(1<<j))){best=d;row=i;col=j;}
   }
  }
  if(row<0)break;
  pairs.set(members[row],targets[col]);used|=1<<col;paired|=1<<row;
 }
 for(const member of members)if(!pairs.has(member))pairs.set(member,fallback);
 return pairs;
}
/** CTaskComplexKillPedGroupOnFoot::ComputeNearestLivingGroupPed excludes
 * the leader's current opponent, or the closest opponent when there is none. */
export function nextPartyThreat(p:Pedestrian,other:Party){
 const opponents=living(other);
 const nearest=(skip?:Pedestrian)=>{
  let best=Infinity,result:Pedestrian|undefined;
  for(const enemy of opponents){
   if(enemy===skip||enemy===p||enemy.party===p.party)continue;
   const d=squared(pos(p),pos(enemy));
   if(d<best){best=d;result=enemy;}
  }
  return result;
 };
 return nearest(p.party?.leader.foe??nearest());
}
/** CGroupEventHandler::ComputeFleePedResponse measures from the leader in 3D. */
export function groupFleeInRange(group:Party,threat:Point){
 return squared(pos(group.leader),threat)<=64*64;
}
export interface PartyCover {
 source?:Pedestrian;enemies?:Party;ally?:Pedestrian;target?:Pedestrian;
 phase:'seek'|'face'|'stand';remaining:number;
}
export function createPartyCover(source?:Pedestrian):PartyCover{
 return {source,enemies:source?.party,phase:'seek',remaining:50};
}
/** CTaskComplexSeekCoverUntilTargetDead. Use the FIX_BUGS branch when a
 * protector dies. Movement and collision resolution stay with the host ped. */
export function stepPartyCover(p:Pedestrian,task:PartyCover,player:{position:Point;health:number},armed:(ped:Pedestrian)=>boolean,dt:number){
 const party=p.party;if(!party)return;
 const q=pos(p);
 if(task.enemies){
  if(!task.target||task.target.health<=0||!task.enemies.members.includes(task.target))task.target=groupTarget(task.enemies);
  if(!task.target)return;
 }else task.target=task.source;
 if(task.target?task.target.health<=0:player.health<=0)return;
 if(!task.ally||task.ally.health<=0||!party.members.includes(task.ally)||!armed(task.ally)){
  task.ally=undefined;
  let best=Infinity;
  for(const m of living(party)){
   if(m===p||!armed(m))continue;
   const d=squared(q,pos(m));
   if(d<best){task.ally=m;best=d;}
  }
  if(!task.ally)return;
  task.phase='seek';task.remaining=50;
 }
 const still={dx:0,dz:0,speed:0};
 if(task.phase==='seek'){
  const ally=task.ally.actor.player;
  const dx=ally.position.x-1.5*Math.sin(ally.heading)-q.x,dz=ally.position.z-1.5*Math.cos(ally.heading)-q.z;
  task.remaining-=dt;
  if(task.remaining>0&&dx*dx+dz*dz>1)return {dx,dz,speed:p.runSpeed};
  task.phase='face';
 }
 if(task.phase==='face'){
  const target=task.target?pos(task.target):player.position,state=p.actor.player;
  const heading=Math.atan2(target.x-q.x,target.z-q.z);
  state.heading=turnToward(state.heading,heading,dt,p.headingChange);
  if(Math.cos(heading-state.heading)>=Math.cos(.2)){task.phase='stand';task.remaining=2;}
 }else if((task.remaining-=dt)<=0){
  task.ally=undefined;task.target=undefined;
 }
 return still;
}
