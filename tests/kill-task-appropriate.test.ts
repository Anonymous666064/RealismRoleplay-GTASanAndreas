import {expect,test} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {TASK} from '../src/ped/nativeDecisionMaker';

// CEventHandler::IsKillTaskAppropriate: a mission ped always takes on his attacker; otherwise he does so when he holds a
// gun or the attacker holds none. A knife or a bat is no gun (IsTypeMelee).
const answer=(ped:{mission?:boolean;fire?:string},damageWeapon:number,attackerHasNonMelee=damageWeapon===22)=>{
  const p={officer:false,health:100,retaliate:0,flee:0,mission:ped.mission,weapon:ped.fire===undefined?undefined:{info:{fire:ped.fire}}} as any;
  let fought=false,fled=false;
  const self=Object.assign(Object.create(WorldPedestrians.prototype),{takesPriority:()=>true,decide:()=>TASK.killPedOnFoot,relationshipTo:()=>0,
    killPedOnFoot:()=>{fought=true;},startTrackedPlayerFlee:()=>{fled=true;},playerHasNonMeleeWeapon:()=>attackerHasNonMelee});
  (WorldPedestrians.prototype as any).damageResponse.call(self,p,damageWeapon);
  return fought?'fight':fled?'flee':'none';
};
test('an unarmed mission ped shot at fights back',()=>{
  expect(answer({mission:true},22)).toBe('fight');
  expect(answer({},22)).toBe('flee');
});
test('a ped holding a knife is not armed against a gun',()=>{
  expect(answer({fire:'melee'},22)).toBe('flee');
  expect(answer({fire:'melee'},0)).toBe('fight');
  expect(answer({fire:'instant'},22)).toBe('fight');
});
test('damage retaliation uses the active fire mode even when it differs from the hit',()=>{
  expect(answer({},22,false)).toBe('fight');
  expect(answer({},0,true)).toBe('flee');
  expect(answer({fire:'area'},22,true)).toBe('fight');
});

test.each([TASK.smartFleeEntity,TASK.fleeEntity])('damage decision %i tracks an NPC attacker without a scream',task=>{
  const attacker={actor:{player:{position:{x:1,y:2,z:3}}}};
  const victim={health:100,actor:{player:{position:{x:5,y:2,z:3}}}} as any;
  let screams=0;
  const host=Object.assign(Object.create(WorldPedestrians.prototype),{people:[attacker,victim],clock:0,pendingPanic:new Set(),
    takesPriority:()=>true,decide:()=>task,relationshipTo:()=>0,onFlee:()=>{screams++;}});
  host.damageResponse(victim,0,attacker);
  expect(victim.event.source).toBe(attacker);
  const flee=victim.fleePlayer;
  expect(flee.safe).toBe(60);
  attacker.actor.player.position.x=4;
  host.stepTrackedFlee(victim,flee,flee.tracked,1);
  expect(victim.fleeFrom).toEqual({x:4,z:3});
  expect(screams).toBe(0);
});

test('police criminal responses use native role and creation type, not the attacker model',()=>{
  const host=Object.assign(Object.create(WorldPedestrians.prototype),{pursuers:new Set(),
   decide:()=>TASK.killCriminal,relationshipTo:()=>0});
  const answer=(source:{health:number;pedType:string;scriptPedType?:number;mission?:boolean})=>{
   const fromShot={officer:true,health:100,decisionMaker:1,criminalTarget:undefined as typeof source|undefined};
   const fromDamage={...fromShot};
   host.shotFiredResponse(fromShot,source);
   host.damageResponse(fromDamage,22,source);
   return [fromShot.criminalTarget,fromDamage.criminalTarget];
  };
  const civilian={health:100,pedType:'CIVMALE'};
  expect(answer(civilian)).toEqual([civilian,civilian]);
  for(const source of [
   {...civilian,pedType:'medic'},{...civilian,pedType:'FIREMAN'},{...civilian,scriptPedType:24},
   {...civilian,scriptPedType:6},{...civilian,mission:true},{...civilian,health:0},
  ])expect(answer(source)).toEqual([undefined,undefined]);
});

test('an active officer queues up to five suspects and only damage from a nonzero slot can switch the target immediately',()=>{
  const suspect=(x:number)=>({health:100,pedType:'CRIMINAL',actor:{player:{position:{x,y:0,z:0}}}});
  const current=suspect(10),first=suspect(13),second=suspect(12),rest=[suspect(11),suspect(17),suspect(21),suspect(9)];
  const cop={...suspect(0),pedType:'COP',officer:true,copWeapon:'pistol',criminalTarget:current,
   criminalsToKill:undefined as (ReturnType<typeof suspect>|undefined)[]|undefined};
  const host=Object.assign(Object.create(WorldPedestrians.prototype),{clock:7,pursuers:new Set(),
   people:[cop,current,first,second,...rest],decide:()=>TASK.killCriminal,relationshipTo:()=>0});
  host.damageResponse(cop,22,first);
  expect(cop.criminalTarget).toBe(current);
  expect(first).toMatchObject({wantedByPolice:true,neededUntil:307,cullExtraFarAway:true,removalDistanceMultiplier:.3});
  host.shotFiredResponse(cop,second);
  expect(cop.criminalTarget).toBe(current);
  host.damageResponse(cop,22,second);
  expect(cop.criminalTarget).toBe(second);
  for(const npc of rest)host.shotFiredResponse(cop,npc);
  expect(cop.criminalsToKill).toEqual([first,second,...rest.slice(0,3)]);
  expect(rest[3]).not.toHaveProperty('neededUntil');
  expect(rest[3]).not.toHaveProperty('wantedByPolice');
  second.health=0;
  const next=host.nextCopCriminal(cop,second);
  expect(next).toBe(rest[0]);
  cop.criminalTarget=next;
  host.shotFiredResponse(cop,rest[3]);
  expect(cop.criminalsToKill).toContain(rest[3]);
});
