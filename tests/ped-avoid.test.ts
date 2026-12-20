import {expect,test,vi} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';

const ped=(x:number,z:number,heading=0)=>({actor:{player:{position:{x,y:0,z},heading,speed:1.5}},health:100,blocked:0} as any);
const avoid=(self:any,people:any[],dir:{x:number;z:number},target:{x:number;z:number},scanned=people)=>
 (WorldPedestrians.prototype as any).avoidOtherPeds.call({people,decide:()=>undefined,relationshipTo:()=>3},
  Object.assign(self,{pedScanner:{entities:scanned}}),1/60,dir,target);

test('a wanderer steers round a ped ahead on its line and ignores one off to the side (CTaskComplexAvoidOtherPedWhileWandering)',()=>{
 const walker=ped(0,0),ahead=ped(0,2),aside=ped(3,2);
 // Walking along +z toward a target 10 ahead: the ped 2 ahead is in the way, one 3 to the side is not.
 const step=avoid(walker,[walker,ahead,aside],{x:0,z:1},{x:0,z:10});
 expect(step).toBeDefined();expect(Math.abs(step.x)).toBeGreaterThan(1);
 expect(walker.avoid.ped).toBe(ahead);
 // The detour clears the 1.05 sphere by another 1.05 across the line.
 expect(Math.abs(walker.avoid.detour.x)).toBeCloseTo(2.1,5);
 const free=ped(0,0);expect(avoid(free,[free,aside],{x:0,z:1},{x:0,z:10})).toBeUndefined();
});

test('a cluster in the way grows the avoid sphere, and the detour lasts one 200 ms timer',()=>{
 const walker=ped(0,0),a=ped(-.4,2),b=ped(.8,2.2);
 avoid(walker,[walker,a,b],{x:0,z:1},{x:0,z:10});
 // ComputeSphere: centred on the two, as wide as the farther of them from that centre (0.61), not the 1.05 of one.
 expect(Math.abs(walker.avoid.detour.x-.2)).toBeCloseTo(Math.hypot(.6,.1)+1.05,5);
 for(let i=0;i<11;i++)avoid(walker,[walker,a,b],{x:0,z:1},{x:0,z:10});
 expect(walker.avoid).toBeDefined();
 for(let i=0;i<2;i++)avoid(walker,[walker,a,b],{x:0,z:1},{x:0,z:10});
 expect(walker.avoid).toBeUndefined();
});

test('uncached, grouped, and vertically separated pedestrians do not enlarge a sidewalk detour',()=>{
 const walker=ped(0,0),blocker=ped(0,2),upper=ped(.6,2.1),friend=ped(-.5,1.7),uncached=ped(.8,2.2);
 walker.party=friend.party={leader:walker,members:[walker,friend]};
 upper.actor.player.position.y=2.2;
 const dir={x:0,z:1},target={x:0,z:10};
 avoid(walker,[walker,friend,upper,uncached,blocker],dir,target,[friend,upper,blocker]);
 const solo=ped(0,0);
 avoid(solo,[solo,blocker],dir,target);
 expect(walker.avoid.ped).toBe(blocker);
 expect(walker.avoid.detour).toEqual(solo.avoid.detour);
 walker.avoid=undefined;
 avoid(walker,[walker,friend,upper,uncached,blocker],dir,target,[friend,upper,blocker,uncached]);
 expect(walker.avoid.detour).not.toEqual(solo.avoid.detour);
});

test('the decision maker may leave the walker to walk on: a tough ped drawing no response does not sidestep (event 13)',()=>{
 const walker=ped(0,0),ahead=ped(0,2);
 const call=(task:number)=>(WorldPedestrians.prototype as any).avoidOtherPeds.call({people:[walker,ahead],decide:()=>task,relationshipTo:()=>3},walker,1/60,{x:0,z:1},{x:0,z:10});
 // TASK_NONE (200): no detour, and the draw holds for this ped until another is met.
 expect(call(200)).toBeUndefined();expect(call(917)).toBeUndefined();
 const other=ped(0,0);expect((WorldPedestrians.prototype as any).avoidOtherPeds.call({people:[other,ahead],decide:()=>917,relationshipTo:()=>3},other,1/60,{x:0,z:1},{x:0,z:10})).toBeDefined();
});

test('a stalled detour waits, then recalculates for the same pedestrian without a fresh event',()=>{
 const walker=ped(0,0),ahead=ped(0,2),other=ped(0,1);
 const decide=vi.fn(()=>917);
 const step=(dt:number)=>(WorldPedestrians.prototype as any).avoidOtherPeds.call({people:[walker,ahead,other],decide,relationshipTo:()=>3},walker,dt,{x:0,z:1},{x:0,z:10});
 walker.avoid={ped:ahead,detour:{x:2.1,z:2.5},time:.19,stand:0};
 walker.stuck={seconds:1.1};
 const random=vi.spyOn(Math,'random').mockReturnValue(.25);
 try{expect(step(.02)).toEqual({x:0,z:0});}finally{random.mockRestore();}
 expect(walker.avoid.stand).toBe(1);
 expect(step(.5)).toEqual({x:0,z:0});
 ahead.actor.player.position.x=1;
 expect(step(.5)).not.toEqual({x:0,z:0});
 expect(walker.avoid).toMatchObject({ped:ahead,time:0,stand:0});
 expect(walker.avoid.detour.x).not.toBe(2.1);
 expect(decide).not.toHaveBeenCalled();
});

test('a detour keeps its target until removal, even if the pedestrian dies during the wait',()=>{
 const walker=ped(0,0),ahead=ped(0,2),dir={x:0,z:1},target={x:0,z:10};
 avoid(walker,[walker,ahead],dir,target);
 walker.avoid.stand=1;
 ahead.health=0;
 expect(avoid(walker,[walker,ahead],dir,target)).toEqual({x:0,z:0});
 expect(avoid(walker,[walker],dir,target)).toBeUndefined();
 expect(walker.avoid).toBeUndefined();
});
