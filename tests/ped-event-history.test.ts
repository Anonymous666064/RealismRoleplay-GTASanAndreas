import {expect,test} from 'vitest';
import {EVENT,TASK,takesPriorityOverCurrentEvent} from '../src/ped/nativeDecisionMaker';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';

function encounter(){
 const source={health:100};
 const shot={type:EVENT.shotFired,source};
 const ped={event:shot,health:100,retaliate:5,flee:0,down:0,headingChange:1,mission:false,
  actor:{player:{position:{x:0,y:0,z:-4},heading:0}},view:{reactionDuration:()=>3,playReaction(){}}};
 const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{
  people:[ped],frameDue:true,damageRandom:{next:()=>50},decide:()=>TASK.smartFleeEntity,
  runOverVehicles:[{body:{},position:{x:0,z:0},height:0,forward:{x:0,z:1},right:{x:1,z:0},
   boundsMin:{x:-1,y:-2.5},boundsMax:{x:1,y:2.5},forwardSpeed:0,horn:true,playerDriven:true}],
 });
 return {crowd,ped,shot};
}

test('a three-second horn reaction suspends the fight and restores its original shooter',()=>{
 const {crowd,ped,shot}=encounter();
 crowd.stepGetRunOver(ped,.1);
 expect(ped.event).toMatchObject({type:EVENT.potentialGetRunOver,stored:shot});
 expect(crowd.takesPriority(ped,EVENT.gunAimedAt)).toBe(false);
 crowd.stepGetRunOver(ped,2.1);
 expect(crowd.currentResponse(ped).type).toBe(EVENT.potentialGetRunOver);
 crowd.stepGetRunOver(ped,1);
 expect(crowd.takesPriority(ped,EVENT.gunAimedAt)).toBe(true);
 expect(ped.event).toBe(shot);
 expect(crowd.takesPriority(ped,EVENT.shotFired,shot.source)).toBe(false);
 expect(crowd.takesPriority(ped,EVENT.shotFired)).toBe(true);
});
test('an expired fight cannot resume, and a response that replaces both slots stays active',()=>{
 const {crowd,ped}=encounter();
 crowd.stepGetRunOver(ped,.1);ped.retaliate=0;
 crowd.stepGetRunOver(ped,3);
 expect(crowd.currentResponse(ped)).toBeUndefined();
 ped.retaliate=2;crowd.stepGetRunOver(ped,.1);
 expect(crowd.takesPriority(ped,EVENT.damage)).toBe(true);
 const damage={type:EVENT.damage,weapon:22};
 crowd.replaceResponse(ped,damage);
 expect(crowd.stepGetRunOver(ped,1)).toBeUndefined();
 expect(crowd.currentResponse(ped)).toBe(damage);
});
test('new persistent events must beat both slots, temporary responses compete with the visible one',()=>{
 const current={type:EVENT.potentialWalkIntoPed,stored:{type:EVENT.damage}};
 expect(takesPriorityOverCurrentEvent(current,EVENT.shotFired)).toBe(false);
 expect(takesPriorityOverCurrentEvent(current,EVENT.potentialGetRunOver)).toBe(true);
 expect(takesPriorityOverCurrentEvent(current,EVENT.damage)).toBe(true);
});
test('a received danger is visible to scripts even while a stronger response continues',()=>{
 const {crowd,ped,shot}=encounter();
 crowd.danger(()=>({x:0,y:0,z:-4}),3,undefined);
 expect(ped.event).toBe(shot);
 expect(ped).toMatchObject({highestEvent:{type:EVENT.danger,priority:20}});
 crowd.noteEvent(ped,EVENT.gunAimedAt);crowd.noteEvent(ped,32);
 expect(ped).toMatchObject({highestEvent:{type:EVENT.gunAimedAt,priority:50}});
 crowd.noteEvent(ped,0);expect(ped).toHaveProperty('highestEvent',undefined);
});

function group(){
 const members=Array.from({length:3},()=>({health:100,retaliate:0,flee:0,event:undefined as undefined|{type:number;source?:object},order:undefined as undefined|{kind:string}}));
 const party={members,leader:members[0]};
 for(const m of members)Object.assign(m,{party});
 const dm=new Map([EVENT.damage,EVENT.shotFired,EVENT.gunAimedAt].map(type=>[type,[{task:TASK.informGroup,onFoot:true,chances:[100,100,100,100]}]]));
 const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{
  scriptDecisionMaker:()=>dm,damageRandom:{next:()=>0},
  killPedOnFoot(m:typeof members[number]){m.retaliate=5;},
 });
 const inform=(type:number,source?:object)=>crowd.informPartyEvent(members[0],type,0,source,false);
 return {members,inform};
}
test('a party cannot rally against a member or displace an active script order',()=>{
 const {members,inform}=group();
 inform(EVENT.damage,members[1]);
 expect(members.map(m=>m.retaliate)).toEqual([0,0,0]);
 members[1].order={kind:'goTo'};
 inform(EVENT.damage,{});
 expect(members.map(m=>m.retaliate)).toEqual([5,0,5]);
});
test('one remaining responder keeps group priority until its task ends',()=>{
 const {members,inform}=group();
 const first={},second={};
 inform(EVENT.damage,first);
 members[0].retaliate=members[1].retaliate=0;
 inform(EVENT.shotFired);
 expect(members[0].event?.source).toBe(first);
 inform(EVENT.damage,second);
 expect(members[0].event?.source).toBe(second);
 for(const m of members)m.retaliate=0;
 inform(EVENT.shotFired,first);
 expect(members[2].event?.source).toBe(first);
 inform(EVENT.shotFired,second);
 expect(members[2].event?.source).toBe(first);
 inform(EVENT.shotFired);
 expect(members[2].event).toEqual({type:EVENT.shotFired,source:undefined});
});
