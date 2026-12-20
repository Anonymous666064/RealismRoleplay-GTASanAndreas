import {expect,test,vi} from 'vitest';
import {DrivableVehicle,VehiclePool} from '../src/simulation/VehiclePool';

class Ride extends DrivableVehicle {}

test('the player can board, leave, and transfer within one step without rescanning unrelated traffic',()=>{
 const pool=new VehiclePool<Ride>(),car=new Ride(),other=new Ride();
 pool.add(car).add(other);
 const scan=vi.spyOn(pool,Symbol.iterator);
 for(let i=0;i<200;i++)expect(pool.occupied).toBeUndefined();
 expect(scan).not.toHaveBeenCalled();
 other.occupied=true;
 for(let i=0;i<200;i++)expect(pool.occupied).toBe(other);
 expect(scan).toHaveBeenCalledTimes(1);
 const passing=new Ride();
 pool.add(passing);
 other.occupied=true;
 pool.delete(passing);
 expect(pool.occupied).toBe(other);
 expect(scan).toHaveBeenCalledTimes(1);
 car.occupied=true;
 // Even a transient double assignment preserves the original Set order.
 expect(pool.occupied).toBe(car);
 car.occupied=false;
 expect(pool.occupied).toBe(other);
 other.occupied=false;
 expect(pool.occupied).toBeUndefined();
});

test('removing and reusing an occupied vehicle detaches it from the former fleet',()=>{
 const first=new VehiclePool<Ride>(),next=new VehiclePool<Ride>(),bike=new Ride();
 bike.occupied=true;
 first.add(bike);
 expect(first.occupied).toBe(bike);
 expect(first.delete(bike)).toBe(true);
 expect(first.occupied).toBeUndefined();
 next.add(bike);
 expect(next.occupied).toBe(bike);
 expect(first.delete(bike)).toBe(false);
 bike.occupied=false;
 expect(next.occupied).toBeUndefined();
 bike.occupied=true;
 expect(next.occupied).toBe(bike);
 next.clear();
 expect(next.occupied).toBeUndefined();
 expect(bike.onDriverChange).toBeUndefined();
});

test('a newly available ride signals once after joining the pool, including on return',()=>{
 const car=new Ride(),events:Ride[]=[];
 const pool:VehiclePool<Ride>=new VehiclePool<Ride>(ride=>{
  expect(pool.has(ride)).toBe(true);
  events.push(ride);
 });
 pool.add(car).add(car);
 expect(events).toEqual([car]);
 pool.delete(car);
 pool.add(car);
 expect(events).toEqual([car,car]);
});
