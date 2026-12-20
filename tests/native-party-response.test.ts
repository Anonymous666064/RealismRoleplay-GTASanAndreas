import {test,expect} from 'vitest';
import {createPartyCover,groupFleeInRange,nextPartyThreat,pairPartyThreats,stepPartyCover} from '../src/ped/nativePartyResponse';
import {WorldPedestrians,type Pedestrian} from '../src/simulation/WorldPedestrians';
import {EVENT,TASK} from '../src/ped/nativeDecisionMaker';

function group(...xs:number[]){
 const members=xs.map(x=>({health:100,retaliate:0,flee:0,runSpeed:4,headingChange:10,
  actor:{player:{position:{x,y:0,z:0},heading:0}}} as Pedestrian));
 const party={leader:members[0],members};
 for(const member of members)member.party=party;
 return party;
}
const player={health:100,position:{x:0,y:0,z:10}};

test('global nearest pairs use each opponent once before falling back to the leader',()=>{
 const own=group(0,2,8),other=group(9,2.25);
 const pairs=pairPartyThreats(own,other);
 expect(pairs.get(own.members[1])).toBe(other.members[1]);
 expect(pairs.get(own.members[2])).toBe(other.leader);
 expect(pairs.get(own.leader)).toBe(other.leader);
 other.leader.health=0;
 expect(pairPartyThreats(own,other).get(own.leader)).toBe(other.members[1]);
 other.members[1].health=0;
 expect(pairPartyThreats(own,other).size).toBe(0);
});
test('equal distances resolve in follower slot order and retargeting avoids the leader’s opponent',()=>{
 const own=group(0,0),other=group(-1,1);
 const pairs=pairPartyThreats(own,other);
 expect(pairs.get(own.members[1])).toBe(other.members[1]);
 expect(pairs.get(own.leader)).toBe(other.leader);
 own.leader.foe=other.leader;
 expect(nextPartyThreat(own.members[1],other)).toBe(other.members[1]);
});
test('an unarmed member seeks a point behind the nearest armed ally, turns, stands and reselects',()=>{
 const own=group(0,2,5),p=own.leader,task=createPartyCover();
 const step=(dt:number)=>stepPartyCover(p,task,player,m=>m!==p,dt);
 expect(step(.1)).toEqual({dx:2,dz:-1.5,speed:4});
 p.actor.player.position={x:2,y:0,z:-1.5};
 expect(step(.5)?.speed).toBe(0);
 expect(task.phase).toBe('stand');
 step(1.99);expect(task.ally).toBe(own.members[1]);
 step(.02);expect(task.ally).toBeUndefined();
 step(.1);own.members[1].health=0;
 expect(step(.1)?.dx).toBe(3);
 expect(task.ally).toBe(own.members[2]);
 own.members[2].health=0;
 expect(step(.1)).toBeUndefined();
});
test('cover follows the hostile group successor and ends when it has no living member',()=>{
 const own=group(0,3),other=group(20,22),task=createPartyCover(other.leader);
 const step=()=>stepPartyCover(own.leader,task,player,()=>true,.1);
 step();expect(task.target).toBe(other.leader);
 other.leader.health=0;step();expect(task.target).toBe(other.members[1]);
 other.members[1].health=0;expect(step()).toBeUndefined();
});
test('group flight is gated by 3D leader distance, uses a ten-second task and yields to mixed cover',()=>{
 const own=group(0,1),source=group(64).leader;
 const pos=source.actor.player.position;
 expect(groupFleeInRange(own,pos)).toBe(true);
 pos.y=1;expect(groupFleeInRange(own,pos)).toBe(false);
 const dm=new Map([[EVENT.damage,[{task:TASK.informGroup,onFoot:true,chances:[100,100,100,100]}]]]);
 let armed=false;
 const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{
  people:[...own.members,source],clock:0,damageRandom:{next:()=>1},scriptDecisionMaker:()=>dm,
  hasActiveNonMeleeWeapon:(m:Pedestrian)=>armed&&m===own.leader,
  killPedOnFoot:(m:Pedestrian,foe:Pedestrian)=>{m.foe=foe;m.retaliate=10;m.flee=0;},
 });
 const inform=()=>crowd.informPartyEvent(own.members[1],EVENT.damage,0,source,true);
 inform();expect(own.leader.flee).toBe(0);
 pos.y=0;inform();
 expect(own.leader.flee).toBe(10);
 expect(own.leader.fleePlayer).toMatchObject({safe:60,check:1,tracked:{duration:10}});
 armed=true;inform();
 expect(own.leader.foe).toBe(source);
 expect(own.members[1].partyCover?.source).toBe(source);
 expect(own.members[1].retaliate).toBe(0);
});
