import {expect,test} from 'vitest';
import {bikePedals} from '../src/simulation/nativeBikeControls';
import {stepBmxPlayerPedals} from '../src/simulation/nativeBmxPedalControl';

function ride(accelerate:number,reverse:number,speed:number,buttonSpeed=10){
 const {gas,brake}=bikePedals({accelerate,brake:reverse,forwardSpeed:speed,bmx:true});
 const state={gas,brake,buttonSpeed,energy:100,coefficient:10,steer:0,boost:false};
 stepBmxPlayerPedals(state,{accelerate,reverse,acceleratePressed:true,held:true,justPressed:true,fastBlend:1,capacity:450},1);
 return state;
}

test.each([0,.2,-.2])('opposing pedals cancel sprint and forward drive at speed %s',speed=>{
 for(const pressure of [1,128,255]){
  const state=ride(pressure,pressure,speed);
  expect(state).toMatchObject({gas:0,brake:0,buttonSpeed:0,coefficient:0,boost:false});
  expect(state.energy).toBeGreaterThan(100);
 }
});

test('a sprint cannot power through the brake or push against reverse',()=>{
 expect(ride(0,255,.2)).toMatchObject({gas:0,brake:1,coefficient:0,boost:false});
 expect(ride(0,255,0)).toMatchObject({gas:-1,brake:0,coefficient:0,boost:false});
 expect(ride(128,255,-.2)).toMatchObject({gas:Math.fround(-127/255),brake:0,coefficient:0,boost:false});
 expect(ride(255,0,-.2)).toMatchObject({gas:0,brake:1,coefficient:0,boost:false});
 expect(ride(255,0,0,0)).toMatchObject({gas:1,brake:0,boost:true});
});

test('letting go normally retains sprint, cancelling it with the brake leaves no kick on release',()=>{
 const coast=(state:ReturnType<typeof ride>)=>{
  state.gas=state.brake=0;state.boost=false;
  stepBmxPlayerPedals(state,{accelerate:0,reverse:0,acceleratePressed:false,held:false,justPressed:false,capacity:450},1);
  return state;
 };
 expect(coast(ride(255,0,.2))).toMatchObject({boost:true});
 expect(coast(ride(255,255,.2))).toMatchObject({boost:false,gas:0,coefficient:0});
});
