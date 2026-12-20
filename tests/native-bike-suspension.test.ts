import {expect,test} from 'vitest';
import {stepNativeBikeContactTimers,stepNativeBikeSuspension,type BikeSuspensionLines} from '../src/simulation/nativeBikeSuspension';

const f=Math.fround;
const vec=(x:number,y:number,z:number)=>({x:f(x),y:f(y),z:f(z)});
const zero=vec(0,0,0);
const normals=[vec(0,0,1),vec(0,.6,.8),vec(0,1,0),vec(.6,0,.8)];

// CPhysical spring and damping calls executed by the iOS CBike routine at 0x10045238c.
test.each([
 {timeStep:5/6,ratios:[.4,.5,.6,.7],linear:[.002077130600810051,.05224023014307022,-.01184167992323637],
  angular:[.0051083071157336235,-.004392493981868029,.004195692948997021]},
 {timeStep:1,ratios:[1,.35,.72,1],linear:[0,.054271165281534195,-.019061779603362083],
  angular:[.0034476525615900755,-.003902771510183811,.0019620342645794153]},
 {timeStep:4,ratios:[.02,1,1,.54],linear:[.008911479264497757,.05000000074505806,.016622459515929222],
  angular:[.02120632492005825,-.00596197322010994,.011505579575896263]},
 {timeStep:5/6,ratios:[.4,.5,.6,.7],down:vec(0,.6,-.8),groundSpeed:vec(.01,.07,.025),
  linear:[.0020921509712934494,.04900848865509033,-.010870711877942085],
  angular:[.00607842905446887,-.004387868568301201,.0042404416017234325]},
])('matches the native four-line result for frame %#',({timeStep,ratios,linear,angular,down=vec(0,0,-1),groundSpeed=zero})=>{
 const contacts=ratios.map((compression,i)=>compression===1?undefined:{
  compression:f(compression),point:vec(0,[1.1,.7,-.7,-1.1][i],-.5),normal:normals[i],groundSpeed:i%2===0?groundSpeed:zero,
 });
 const result=stepNativeBikeSuspension({contacts,timeStep:f(timeStep),linear:vec(0,.05,-.03),angular:vec(.003,-.004,.002),
  mass:400,turnMass:450,centerOfMass:vec(.01,.1,-.2),down,forceLevel:f(1.6),bias:f(.55),damping:f(.13)});
 expect(result).toEqual({linear:vec(linear[0],linear[1],linear[2]),angular:vec(angular[0],angular[1],angular[2])});
});

// CBike at 0x1004528e0–0x1004529ac. The rear pair can keep its contact after the front expires.
test('matches native per-line contact refresh and expiry at float32 boundaries',()=>{
 const timers:BikeSuspensionLines=[1,1,2,.5];
 expect(stepNativeBikeContactTimers(timers,[1,1-2**-24,1,1],1)).toEqual({front:1,rear:1});
 expect(timers).toEqual([0,4,1,0]);
 expect(stepNativeBikeContactTimers(timers,[1,1,1,1],5/6)).toEqual({front:1,rear:1});
 expect(timers).toEqual([0,3.1666667461395264,.1666666865348816,0]);
 expect(stepNativeBikeContactTimers(timers,[1,1,1,1],4)).toEqual({front:0,rear:0});
 expect(timers).toEqual([0,0,0,0]);
});
