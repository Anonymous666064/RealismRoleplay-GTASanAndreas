import {expect,test,vi} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {PED_ATTRACTOR} from '../src/assets/twoDEffect';

// CTaskComplexSitDownThenIdleThenStandUp: StandStill(100) → SitDown → SitIdle → StandUp; the idle clip runs at a random
// 0.9 to 1.5 speed (CTaskSimpleSitIdle) and a disturbance below an IMMEDIATE abort only zeroes the idle, so the
// stand-up still plays before the ped answers.
const proto=WorldPedestrians.prototype as any;
function seated(stayInSamePlace=false){
 const played:any[][]=[];
 const view={hasReaction:()=>true,reactionDuration:(name:string)=>({seat_down:1.2,seat_idle:2,seat_up:.9}as any)[name],playReaction:(...args:any[])=>{played.push(args);},reactionName:undefined,clearReaction(){}};
 const p:any={id:1,health:100,down:0,flags:{stayInSamePlace},view,actor:{player:{heading:0}}};
 const left:any[]=[];
 const self={clock:1,sitClips:proto.sitClips,idleInSeat:proto.idleInSeat,stepAttractor:proto.stepAttractor,standUpFromSeat:proto.standUpFromSeat,leaveAttractor:(q:any)=>{left.push(q);q.attract=undefined;},attractorQueues:new Map(),rain:()=>0};
 proto.beginAttractor.call(self,p,'bench',PED_ATTRACTOR.seat,0);
 const breakSeat=()=>self.attractorQueues.set('bench',{effect:{objectOwner:{broken:true}}});
 return {p,played,left,breakSeat,step:(dt:number)=>self.stepAttractor.call(self,p,dt)};
}
test('a tenth of a second standing still, then the sit-down clip, then the idle at 0.9 to 1.5 speed',()=>{
 const {p,played,step}=seated();
 expect(p.attract).toMatchObject({phase:'presit',until:.1});expect(played).toEqual([]);
 step(.05);expect(p.attract.phase).toBe('presit');
 step(.06);expect(p.attract).toMatchObject({phase:'sit',until:1.2});expect(played).toEqual([['seat_down']]);
 step(1.3);expect(p.attract.phase).toBe('idle');
 expect(played[1][0]).toBe('seat_idle');const rate=played[1][5];expect(rate).toBeGreaterThanOrEqual(.9);expect(rate).toBeLessThanOrEqual(1.5);
});
test('stay-in-place sitters skip the sit-down and keep the duration rolled before the initial pause',()=>{
 const random=vi.spyOn(Math,'random').mockReturnValueOnce(.2).mockReturnValueOnce(.5).mockReturnValue(.9);
 try{
  const {p,played,step}=seated(true);
  step(.05);expect(played).toEqual([]);
  step(.06);expect(p.attract).toMatchObject({phase:'idle',until:37.5});
  expect(played.map(a=>a[0])).toEqual(['seat_idle']);
  step(37.5);expect(played.map(a=>a[0])).toEqual(['seat_idle','seat_up']);
 }finally{random.mockRestore();}
});
test('the idle ends with the stand-up clip, after which the ped leaves',()=>{
 const {p,played,left,step}=seated();
 step(.2);step(1.3);p.attract.until=1;// a finite idle
 p.look={endTime:4000,targetTime:1500,targetBlend:1,blendingOut:false};
 step(1.1);expect(p.attract).toMatchObject({phase:'up',until:.9});expect(played[2]).toEqual(['seat_up']);
 expect(p.look).toMatchObject({endTime:1750,targetTime:1750,targetBlend:0,blendingOut:true});
 step(1);expect(left).toHaveLength(1);
});
test('seated glances choose the nearest scanned ped only when far enough forward',()=>{
 const sitter={actor:{player:{position:{x:1,y:2,z:3},heading:0}},pedScanner:{entities:[{actor:{player:{position:{x:1,y:2,z:4}}}}]}};
 const p=sitter as typeof sitter&{lookTarget?:unknown;lookAt?:unknown;look?:unknown};
 const draw=(values:number[])=>()=>{const value=values.shift();if(value===undefined)throw new Error('Unexpected random draw');return value;};
 const glance=(...values:number[])=>proto.trySeatLook.call({clock:1},p,draw(values));
 glance(.05);
 expect(p.look).toBeUndefined();
 glance(.04,.5,.24);
 expect(p.lookTarget).toBe(p.pedScanner.entities[0]);
 expect(p.look).toMatchObject({endTime:5000,blendMs:750});
 p.pedScanner.entities[0].actor.player.position.z=3.1;
 glance(.04,.5,.24,.5,.75);
 expect(p.lookTarget).toBeUndefined();
 expect(p.lookAt).toEqual({x:-1,y:3,z:6});
});
test('a seated glance tracks its chosen pedestrian until that pedestrian is removed',()=>{
 const target={health:100,actor:{player:{position:{x:1,y:2,z:4}}},view:{headPosition:()=>({x:1,y:3,z:4})}};
 const p:any={actor:{player:{position:{x:1,y:2,z:3},heading:0}},pedScanner:{entities:[target]}};
 const world={clock:1,people:[p,target]};
 proto.trySeatLook.call(world,p,()=>0);
 expect(p.trackedLook.task).toBe(p.look);
 target.health=0;
 expect(p.trackedLook.position()).toEqual({x:1,y:3,z:4});
 world.people.pop();
 expect(p.trackedLook.position()).toBeUndefined();
});
test('a sitter marked leaving stands up out of the sit-down rather than idling',()=>{
 const {p,played,step}=seated();
 step(.2);p.attract.leaving=true;p.attract.until=Math.min(p.attract.until,p.attract.time);
 step(0);expect(p.attract.phase).toBe('up');expect(played.map(a=>a[0])).toEqual(['seat_down','seat_up']);
});
test('a seat that breaks while the pedestrian sits down no longer leaves them idling on it',()=>{
 const {p,played,left,breakSeat,step}=seated();
 step(.2);
 breakSeat();
 step(.1);expect(p.attract.phase).toBe('sit');
 step(1.2);expect(p.attract).toMatchObject({phase:'idle',until:0});
 step(1/50);expect(p.attract.phase).toBe('up');
 expect(played.map(a=>a[0])).toEqual(['seat_down','seat_idle','seat_up']);
 expect(left).toHaveLength(0);
 step(.91);expect(left).toEqual([p]);
});
test.each([false,true])('a shelter renews at the rain threshold but only a broken owner expires the wait early (broken: %s)',broken=>{
 const p={attract:{key:'shelter',type:PED_ATTRACTOR.shelter,phase:'stand',time:0,until:1}};
 const owner={broken};
 let rain=.2;
 const leaveAttractor=vi.fn();
 const self={attractorQueues:new Map([['shelter',{effect:{objectOwner:owner}}]]),rain:()=>rain,leaveAttractor};
 const step=(dt:number)=>proto.stepAttractor.call(self,p,dt);
 step(1);expect(leaveAttractor).not.toHaveBeenCalled();
 rain=.199;
 step(.1);expect(leaveAttractor).toHaveBeenCalledTimes(Number(broken));
 if(!broken){step(.91);expect(leaveAttractor).toHaveBeenCalledOnce();}
});
test('a nearby standing pedestrian interrupts an approach only on actual contact',()=>{
 const waiting={health:100,collider:{handle:17},walkSpeed:1.5,runSpeed:3,sprintSpeed:5,actor:{player:{position:{x:.6,z:0},speed:0}}};
 const player={position:{x:.7,z:0},speed:0};
 const self={people:[waiting],sim:{player,playerCollider:{handle:23}},moveState:proto.moveState};
 const blocked=(...hits:number[])=>proto.attractorApproachBlocked.call(self,{x:0,z:0},new Set(hits));
 expect(blocked(99)).toBe(false);
 expect(blocked(17)).toBe(true);
 waiting.actor.player.speed=1;
 expect(blocked(17)).toBe(false);
 waiting.actor.player.speed=0;waiting.actor.player.position.x=1.5;
 expect(blocked(17)).toBe(false);
 waiting.actor.player.position.x=.6;waiting.health=0;
 expect(blocked(17)).toBe(false);
 expect(blocked(23)).toBe(true);
 player.speed=1;
 expect(blocked(23)).toBe(false);
});
