import {expect,test,vi} from 'vitest';
import {AttractorQueue,NativeAttractorScanTimer,attractorAllowsModel,attractorParams,attractorHeading,scriptedAttractorDistance} from '../src/simulation/nativeAttractors';
import {PED_ATTRACTOR} from '../src/assets/twoDEffect';
import {WorldPedestrians,type Pedestrian} from '../src/simulation/WorldPedestrians';

const stop={key:'k',type:PED_ATTRACTOR.stop,position:[10,20,3] as const,queueDir:[0,1,0] as const,useDir:[-1,0,0] as const,forwardDir:[-1,0,0] as const};

test('named police attractors admit officers but not pedestrians, and casino effects do the reverse',()=>{
 for(const name of ['copsit','COPLOOK','BROWSE']){
  expect(attractorAllowsModel(name,'lapd1','cop')).toBe(true);
  expect(attractorAllowsModel(name,'bmyri','CIVMALE')).toBe(false);
 }
 expect(attractorAllowsModel('PEDCARD','lapd1','COP')).toBe(false);
 expect(attractorAllowsModel('PEDCARD','sbmotr2','CIVMALE')).toBe(false);
 expect(attractorAllowsModel('PEDCARD','bmyri','CIVMALE')).toBe(true);
});

test('dancers and strip-club effects have separate model and gender checks',()=>{
 expect(attractorAllowsModel('DANCER','BMYRI','CIVMALE')).toBe(true);
 expect(attractorAllowsModel('DANCER','sbfystr','CIVFEMALE')).toBe(false);
 expect(attractorAllowsModel('STRIPW','sbfystr','CIVFEMALE')).toBe(true);
 expect(attractorAllowsModel('STRIPM','bmyri','CIVMALE')).toBe(false);
 expect(attractorAllowsModel('STRIPM','bfyri','CIVFEMALE')).toBe(true);
 expect(attractorAllowsModel('CUSTOM','bfyri','CIVFEMALE')).toBe(false);
 expect(attractorAllowsModel('','bfyri','CIVFEMALE')).toBe(true);
 expect(attractorAllowsModel('none','bfyri','CIVFEMALE')).toBe(true);
 expect(attractorAllowsModel('none','lapd1','COP')).toBe(false);
});

test('pedestrian scans keep independent phases and wait three seconds after the last effect-use update',()=>{
 const older=new NativeAttractorScanTimer(),younger=new NativeAttractorScanTimer();
 expect(older.due(100,false)).toBe(false);
 expect(younger.due(600,false)).toBe(false);
 expect(older.due(1599,false)).toBe(false);
 expect(older.due(1600,false)).toBe(true);
 expect(younger.due(1600,false)).toBe(false);
 expect(younger.due(2100,false)).toBe(true);
 expect(older.due(3100,true)).toBe(false);
 expect(older.due(4500,true)).toBe(false);
 expect(older.due(7499,false)).toBe(false);
 expect(older.due(7500,false)).toBe(true);
 expect(older.due(8999,false)).toBe(false);
 expect(older.due(9000,false)).toBe(true);
});

test('scripted attractors use a strict 15-unit 3D range and the queue direction',()=>{
 const effect={x:0,y:0,z:0},distance=(x:number,y:number,z:number)=>scriptedAttractorDistance({x,y,z},effect,0,1);
 expect(distance(0,14,0)).toBe(196);
 expect(distance(0,15,0)).toBeUndefined();
 expect(distance(0,14,6)).toBeUndefined();
 expect(distance(0,-2,0)).toBeUndefined();
 expect(distance(5,1,0)).toBeUndefined();
 expect(distance(3,1,0)).toBe(10);
});

test('nomination stops at a better walkable candidate and skips path checks for farther peds',()=>{
 const ped=(y:number)=>({pedType:'CIVMALE',health:100,down:0,flee:0,retaliate:0,
  actor:{player:{position:{x:0,y:0,z:-y},heading:0}}}) as Pedestrian;
 const nominee=ped(6),farthest=ped(9),closer=ped(2),anotherCloser=ped(3);
 const floor=vi.fn(()=>true);
 const createWorld=(people:Pedestrian[])=>Object.assign(Object.create(WorldPedestrians.prototype),{people,wanderPathClear:floor}) as WorldPedestrians;
 const effect={x:0,y:0,z:1,queueX:0,queueY:1,pedTypes:[4]};
 expect(createWorld([nominee,anotherCloser,closer,farthest]).nominateScriptAttractorPed(nominee,effect,36)).toBeUndefined();
 expect(floor).toHaveBeenCalledExactlyOnceWith({x:0,y:2,z:1},effect,2);
 floor.mockClear();
 expect(createWorld([ped(6),nominee,farthest]).nominateScriptAttractorPed(nominee,effect,36)?.pedType).toBe(4);
 expect(floor).not.toHaveBeenCalled();
});

test('ATMs and bus stops queue five peds, seats one; slots step back along the queue direction with a jitter behind the head',()=>{
 expect(attractorParams(PED_ATTRACTOR.atm).maxPeds).toBe(5);expect(attractorParams(PED_ATTRACTOR.seat)).toEqual({maxPeds:1,spacing:1,arriveRange:0.125,deltaPos:0.1,deltaHeading:0.1});
 const q=new AttractorQueue(stop,()=>1);
 expect(q.slotPosition(0)).toEqual([10,20,3]);
 expect(q.slotPosition(2)).toEqual([10.1,18.1,3]);
 expect(q.slotHeading(0)).toBeCloseTo(attractorHeading([-1,0,0]));
 expect(q.slotHeading(1)).toBeCloseTo(attractorHeading([0,1,0])+0.1);
 expect(q.slotHeading(0)).toBeCloseTo(attractorHeading([-1,0,0]));
});
test('arrived peds move up with slot-specific delays when someone leaves',()=>{
 const q=new AttractorQueue(stop);
 expect([1,2,3,4,5].map(id=>{const slot=q.register(id);q.arrive(id);return slot;})).toEqual([0,1,2,3,4]);
 expect(q.register(6)).toBe(-1);expect(q.register(3)).toBe(-1);expect(q.hasEmptySlot).toBe(false);
 // BroadcastDeparture stands each 2 s for every place it had: ped 3 was at 2, so 4 s.
 expect(q.depart(2)).toEqual([{ped:3,slot:1,delaySeconds:4},{ped:4,slot:2,delaySeconds:6},{ped:5,slot:3,delaySeconds:8}]);
 expect(q.peds).toEqual([1,3,4,5]);expect(q.slotOf(4)).toBe(2);
 expect(q.depart(1)).toEqual([{ped:3,slot:0,delaySeconds:2},{ped:4,slot:1,delaySeconds:4},{ped:5,slot:2,delaySeconds:6}]);
 expect(q.depart(99)).toEqual([]);
 const seat=new AttractorQueue({...stop,type:PED_ATTRACTOR.seat});
 expect(seat.register(1)).toBe(0);expect(seat.register(2)).toBe(-1);
});

test('the first to arrive gets the head; only the arrived line receives shuffle delays',()=>{
 const q=new AttractorQueue(stop);
 expect([1,2,3].map(id=>q.register(id))).toEqual([0,0,0]);
 expect(q.arrive(2)).toEqual([{ped:1,slot:1,delaySeconds:0},{ped:3,slot:1,delaySeconds:0}]);
 expect(q.arrive(3)).toEqual([{ped:1,slot:2,delaySeconds:0}]);
 expect(q.peds).toEqual([2,3,1]);
 expect(q.depart(2)).toEqual([{ped:3,slot:0,delaySeconds:2},{ped:1,slot:1,delaySeconds:0}]);
 expect(q.depart(1)).toEqual([]);
 expect(q.peds).toEqual([3]);
});
test('the browser heading of a native direction faces +z for native -y',()=>{
 expect(attractorHeading([0,-1,0])).toBeCloseTo(0);
 expect(attractorHeading([0,1,0])).toBeCloseTo(Math.PI);
 expect(attractorHeading([1,0,0])).toBeCloseTo(Math.PI/2);
});

test('a shelter takes five, all at the head of the queue and facing any way (CPedShelterAttractor)',()=>{
 let r=0;const q=new AttractorQueue({...stop,type:PED_ATTRACTOR.shelter},()=>(r=(r+.37)%1));
 expect([1,2,3,4,5,6].map(id=>q.register(id))).toEqual([0,1,2,3,4,-1]);
 expect([0,3].map(slot=>q.atHead(slot))).toEqual([true,true]);
 expect(q.params.arriveRange).toBe(.5);
 const headings=[q.slotHeading(0),q.slotHeading(2)];expect(headings[0]).not.toBeCloseTo(headings[1]);
 expect(new AttractorQueue(stop).atHead(1)).toBe(false);
});

test('shelter users share five separated spots, and an empty spot is reused without shuffling anyone',()=>{
 const effect={...stop,type:PED_ATTRACTOR.shelter};
 const q=new AttractorQueue(effect),other=new AttractorQueue({...effect,key:'other',position:[20,30,3]});
 const spots=[1,2,3,4,5].map(id=>q.slotPosition(q.register(id)));
 for(const [i,[x,y,z]] of spots.entries()){
  expect(Math.hypot(x-10,y-20)).toBeLessThanOrEqual(2+1e-9);
  const [ox,oy]=other.slotPosition(i);
  expect(ox-x).toBeCloseTo(10);expect(oy-y).toBeCloseTo(10);
  expect(z).toBe(3);
  for(const [px,py] of spots.slice(0,i))expect(Math.hypot(x-px,y-py)).toBeGreaterThanOrEqual(1);
 }
 expect(q.depart(2)).toEqual([]);
 expect(q.slotOf(3)).toBe(2);
 expect(q.register(6)).toBe(1);
 expect(q.slotPosition(q.slotOf(6))).toEqual(spots[1]);
});

test('a departing shelter user redirects only the approaching peds to the new arrived count',()=>{
 const queue=new AttractorQueue({...stop,type:PED_ATTRACTOR.shelter});
 for(const id of [1,2,3,4,5])queue.register(id);
 const arrived=(id:number)=>id<=2;
 expect(queue.depart(5,arrived)).toEqual([]);
 expect(queue.depart(2,arrived)).toEqual([{ped:3,slot:1,delaySeconds:0},{ped:4,slot:1,delaySeconds:0}]);
 expect(queue.slotOf(1)).toBe(0);
 expect([queue.slotOf(3),queue.slotOf(4)]).toEqual([1,1]);
});

test('ambient queue registration covers approaches and is revoked immediately on departure',()=>{
 const queue=new AttractorQueue(stop,()=>.5);
 const world=Object.assign(Object.create(WorldPedestrians.prototype),{attractorQueues:new Map([[stop.key,queue]])}) as WorldPedestrians;
 const occupied=(id:number)=>world.registeredAtAttractor({id,attract:{key:stop.key}} as Pedestrian);
 expect(occupied(1)).toBe(false);
 queue.register(1);queue.register(2);
 expect(occupied(2)).toBe(true);
 queue.arrive(1);queue.depart(1,()=>false);
 expect(occupied(1)).toBe(false);
 expect(occupied(2)).toBe(true);
});
