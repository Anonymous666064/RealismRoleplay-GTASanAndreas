import {expect,test} from 'vitest';
import {ryder3CargoAim} from './browser/ryder3CargoAim';

test('cargo aim compensates for gravity and leads Ryder relative to the caboose',()=>{
 const target={x:12,y:4,z:-2},relativeSpeed={x:2,y:-4,z:0},power=30,gravity=9.81;
 const aim=ryder3CargoAim({x:0,y:0,z:0},target,relativeSpeed,power,gravity);
 expect(aim).toBeDefined();
 const {x,y,z,time}=aim!;
 const distance=1+power*time;
 expect(x*distance-relativeSpeed.x*time).toBeCloseTo(target.x,3);
 expect(y*distance-relativeSpeed.y*time).toBeCloseTo(target.y,3);
 expect(z*distance-.5*gravity*time*time).toBeCloseTo(target.z,3);
});

test('cargo aim does not suggest a shot when the truck is pulling away too fast',()=>{
 expect(ryder3CargoAim({x:0,y:0,z:0},{x:20,y:0,z:0},{x:40,y:0,z:0},20,9.81)).toBeUndefined();
});
