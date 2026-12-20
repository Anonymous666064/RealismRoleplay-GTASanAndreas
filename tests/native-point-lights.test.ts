import {expect,test} from 'vitest';
import {nativeEntityAmbientChannel,nativeExtraLightState,NativePointLights} from '../src/world/nativePointLights';
import type {EntityPointLight} from '../src/world/nativeEntityLights';

const camera=[0,0,0] as const;
const light=(position:EntityPointLight['position'],radius=4,color:EntityPointLight['color']=[.25,.5,1])=>({position,radius,color});

test('indoor entity ambient is floored after contact scaling, with the exterior colour left unbounded below',()=>{
 const rgb=[0,.2,.8],result=(area:number)=>rgb.map(value=>nativeEntityAmbientChannel(value,.5,area));
 expect(result(0)).toEqual([0,.1,.4]);
 expect(result(8)).toEqual([Math.fround(.2),Math.fround(.2),Math.fround(.4)]);
 expect(result(13)).toEqual(result(8));
});

test('iOS point lights shade a character with the captured squared falloff and renderer direction',()=>{
 const lights=new NativePointLights(),extra=nativeExtraLightState();
 lights.addLights([light([0,1,0])],camera);
 for(const [distance,intensity] of [[1,.5625],[2,.25],[3,.0625]]){
  lights.sample({x:0,y:0,z:distance-1},extra);
  expect(extra.count.value).toBe(1);
  expect(extra.colors.value[0].toArray()).toEqual([intensity*.25,intensity*.5,intensity]);
  expect(extra.directions.value[0].toArray()).toEqual([0,0,-1]);
 }
 for(const z of [-1,3]){
  lights.sample({x:0,y:0,z},extra);
  expect(extra.count.value).toBe(0);
 }
});

test('camera attenuation happens before the 32-source frame pool and is cleared for a new frame',()=>{
 const lights=new NativePointLights(),extra=nativeExtraLightState();
 lights.addLights([light([0,0,0],14)],[28,0,0]);
 lights.sample({x:7,y:0,z:0},extra);
 expect(extra.count.value).toBe(1);
 expect(extra.colors.value[0].toArray()).toEqual([.03448277711868286,.06896555423736572,.13793110847473145].map(v=>v*.25));
 lights.reset(8);
 lights.addLights([light([0,0,0],14)],[29,0,0]);
 lights.sample({x:7,y:0,z:0},extra);
 expect(extra.count.value).toBe(0);
 lights.addLights(Array.from({length:40},()=>light([0,1,0])),camera);
 expect(lights.count).toBe(32);
});

test('the strongest two exterior lights and three interior lights survive, with equal peaks in submission order',()=>{
 const lights=new NativePointLights(),extra=nativeExtraLightState();
 const sources=[light([2,0,0],4,[.25,0,0]),light([0,2,0],4,[0,.5,0]),light([0,0,2],4,[0,0,.75]),
  light([-2,0,0],4,[0,1,0]),light([0,-2,0],4,[.5,0,0])];
 lights.addLights(sources,camera);
 lights.sample({x:0,y:0,z:0},extra);
 expect(extra.count.value).toBe(2);
 expect(extra.colors.value.slice(0,2).map(v=>v.toArray())).toEqual([[0,0,.1875],[0,.25,0]]);
 lights.reset(8);
 lights.addLights(sources,camera);
 lights.sample({x:0,y:0,z:0},extra);
 expect(extra.count.value).toBe(3);
 expect(extra.colors.value.map(v=>v.toArray())).toEqual([[0,.25,0],[0,.125,0],[0,0,.1875]]);
});

test('directional sources apply the captured 60-degree cone and exempt their owner',()=>{
 const lights=new NativePointLights(),extra=nativeExtraLightState(),owner={},target={x:0,y:0,z:0};
 for(const [dot,amount] of [[-1,.5625],[-.75,.28125],[-.5,0],[1,0]]){
  lights.reset(0);
  lights.addLight({...light([2,0,0],8),kind:'spot',direction:[dot,Math.sqrt(1-dot*dot),0],owner},camera);
  expect(lights.sample(target,extra)).toBe(1);
  expect(extra.count.value).toBe(amount?1:0);
  if(amount)expect(extra.colors.value[0].toArray()).toEqual([amount*.25,amount*.5,amount]);
 }
 lights.sample(target,extra,owner);
 expect(extra.colors.value[0].toArray()).toEqual([.140625,.28125,.5625]);
 lights.reset(0);
 lights.addLight({...light([2,0,0],8),kind:'spot',direction:[1,0,0]},camera);
 lights.sample(target,extra);
 expect(extra.count.value).toBe(0);
});

test('overlapping dark sources multiply normal lighting without occupying a directional slot',()=>{
 const lights=new NativePointLights(),extra=nativeExtraLightState();
 lights.addLights([{...light([0,0,0],8,[0,0,0]),kind:'dark'},
  {...light([6,0,0],8,[0,0,0]),kind:'dark'},light([2,0,1])],camera);
 expect(lights.sample({x:2,y:0,z:0},extra)).toBe(.125);
 expect(extra.count.value).toBe(1);
 expect(extra.colors.value[0].toArray()).toEqual([.140625,.28125,.5625]);
 expect(lights.sample({x:0,y:0,z:0},extra)).toBe(0);
 expect(lights.sample({x:-8,y:0,z:0},extra)).toBe(1);
 lights.reset(0);
 expect(lights.sample({x:2,y:0,z:0},extra)).toBe(1);
 expect(extra.count.value).toBe(0);
});
