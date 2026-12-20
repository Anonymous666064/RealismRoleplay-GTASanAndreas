import {expect,test} from 'vitest';
import {addVehicleDirectionalLights,vehicleLightsStatus} from '../src/simulation/nativeVehicleLights';
import {NativePointLights,nativeExtraLightState} from '../src/world/nativePointLights';

const base={seed:100,gangDriverOddSeed:false,gangArea:false,hours:12,minutes:0,foggyness:0,wetRoads:0,contactBrightness:1,camNoRain:false};
test('GetVehicleLightsStatus: night, the staggered switch at 20:xx and 06:xx, fog and rain, the dark, gang cars',()=>{
 expect(vehicleLightsStatus(base)).toBe(false);
 expect(vehicleLightsStatus({...base,hours:21})).toBe(true);expect(vehicleLightsStatus({...base,hours:5,minutes:59})).toBe(true);
 // seed % 64 = 36: on after 20:36, off from 06:36.
 expect(vehicleLightsStatus({...base,hours:20,minutes:36})).toBe(false);expect(vehicleLightsStatus({...base,hours:20,minutes:37})).toBe(true);
 expect(vehicleLightsStatus({...base,hours:6,minutes:35})).toBe(true);expect(vehicleLightsStatus({...base,hours:6,minutes:36})).toBe(false);
 // Rain or fog past seed / 50000.
 expect(vehicleLightsStatus({...base,wetRoads:.003})).toBe(true);expect(vehicleLightsStatus({...base,seed:30000,wetRoads:.5})).toBe(false);
 expect(vehicleLightsStatus({...base,contactBrightness:.04,camNoRain:true})).toBe(true);expect(vehicleLightsStatus({...base,contactBrightness:.04})).toBe(false);
 expect(vehicleLightsStatus({...base,hours:23,gangDriverOddSeed:true,gangArea:true})).toBe(false);
 expect(vehicleLightsStatus({...base,hours:23,gangDriverOddSeed:true})).toBe(true);
});

test('vehicle lights illuminate toward the front and brake lights toward the rear',()=>{
 const pool=new NativePointLights(),extra=nativeExtraLightState(),owner={};
 addVehicleDirectionalLights(pool,[0,0,0],[0,0,0],[0,1,0],owner,true,true);
 pool.sample({x:0,y:0,z:-4},extra);
 expect(extra.count.value).toBe(1);
 expect(extra.colors.value[0].toArray()).toEqual(Array(3).fill(Math.fround(Math.fround(.8)**2)));
 pool.sample({x:0,y:0,z:6},extra);
 expect(extra.count.value).toBe(1);
 expect(extra.colors.value[0].toArray()).toEqual([.06400000303983688,.012800000607967377,.012800000607967377]);
 pool.sample({x:0,y:0,z:0},extra);
 expect(extra.count.value).toBe(0);
 pool.sample({x:0,y:0,z:0},extra,owner);
 expect(extra.count.value).toBe(1);
 expect(extra.colors.value[0].x).toBeCloseTo(.036,8);
 pool.reset(0);
 addVehicleDirectionalLights(pool,[0,0,0],[0,0,0],[0,1,0],owner,false,false);
 expect(pool.count).toBe(0);
});
