import {expect,test,vi} from 'vitest';
import {BikeApproach} from '../src/simulation/BikeApproach';
import type {BikeMount} from '../src/simulation/BikeMount';
import type {WorldBike} from '../src/simulation/WorldBike';

const player={position:{x:0,z:0},heading:Math.PI/2},idle={x:0,y:0,cameraYaw:0};
function setup(distance=1){
 const at={x:distance,y:0,z:0};
 const bike={body:{linvel:()=>({x:0,y:0,z:0}),translation:()=>at},distance:()=>at.x,
  assets:{animGroup:{}},enterCheck:()=>'',interact:vi.fn(),disposed:false};
 const mount={ready:vi.fn(()=>false),mount:vi.fn(()=>false)};
 const blocked=vi.fn(()=>false);
 const start=()=>BikeApproach.start(bike as unknown as WorldBike,mount as unknown as BikeMount,blocked);
 return {at,bike,mount,blocked,start};
}
test.each([3.85,7])('a request from %s m walks in first and respects a rejected mounting side',distance=>{
 const {at,bike,mount,start}=setup(distance);
 const task=start()!;
 expect(mount.ready).toHaveBeenCalledOnce();
 expect(task.step(.1,player,idle)).toEqual({x:1,y:-0,walk:false});
 at.x=1.5;
 mount.ready.mockReturnValue(true);
 expect(task.step(.1,player,idle)).toBeUndefined();
 expect(mount.mount).toHaveBeenCalledOnce();
 expect(bike.interact).not.toHaveBeenCalled();
});
test('waiting at the bike rechecks the seat and the path before boarding',()=>{
 const {bike,start,blocked,mount}=setup();
 const task=start()!;
 expect(task.step(.1,player,idle)).toEqual({x:0,y:0,walk:true});
 blocked.mockReturnValue(true);
 mount.ready.mockReturnValue(true);
 expect(task.step(.1,player,idle)).toBeUndefined();
 expect(mount.mount).not.toHaveBeenCalled();
 expect(bike.interact).not.toHaveBeenCalled();
});
test('walking away or losing the bike cancels entry while the animation streams',()=>{
 const {bike,start}=setup();
 const walk=start()!,away={...idle,x:-1};
 expect(walk.step(.5,player,away)).toBeDefined();
 expect(walk.step(.01,player,away)).toBeUndefined();
 const task=start()!;
 bike.disposed=true;
 expect(task.step(2,player,idle)).toBeUndefined();
 expect(bike.interact).not.toHaveBeenCalled();
});
test('a failed stream has a bounded wait and still permits boarding a clear bike',()=>{
 const {bike,start}=setup();
 const task=start()!;
 expect(task.step(1.9,player,idle)).toBeDefined();
 expect(bike.interact).not.toHaveBeenCalled();
 expect(task.step(.11,player,idle)).toBeUndefined();
 expect(bike.interact).toHaveBeenCalledOnce();
});

test.each([true,false])('a rolling BMX must be approached again while clips stream (ready %s)',ready=>{
 const {at,bike,mount,start}=setup();
 const task=start()!;
 task.step(1.95,player,idle);
 // Still inside the four-metre Enter radius, now out of saddle reach.
 at.x=3.5;
 mount.ready.mockReturnValue(ready);
 expect(task.step(.1,player,idle)).toEqual({x:1,y:-0,walk:false});
 expect(mount.mount).not.toHaveBeenCalled();
 expect(bike.interact).not.toHaveBeenCalled();
 at.x=1.3;
 if(!ready){
  expect(task.step(.1,player,idle)).toEqual({x:0,y:0,walk:true});
  expect(bike.interact).not.toHaveBeenCalled();
  mount.ready.mockReturnValue(true);
 }
 expect(task.step(.1,player,idle)).toBeUndefined();
 expect(mount.mount).toHaveBeenCalledOnce();
 expect(bike.interact).not.toHaveBeenCalled();
});
