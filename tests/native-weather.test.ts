import {expect,test} from 'vitest';
import {NativeWeather,readSavedWeather,WEATHER,WEATHER_TYPES_LISTS,WINDYNESS_BY_WEATHER} from '../src/world/nativeWeather';
import {WEATHER_REGION} from '../src/world/weatherRegion';
const grove={x:2495,y:-1687,z:13};
test('tunnel lighting follows the camera view, reaches its target and fades after exit',()=>{
 const weather=new NativeWeather();
 const camera={x:185,y:-1020,z:-2},input={clock:{hours:12,minutes:0,seconds:0},timeMs:0,frame:0,timeStep:1,camera,sunZ:1,random:()=>.5};
 const away={...input,tunnelForward:{x:1,y:0}};
 weather.update(away);
 expect(weather.inTunnelness).toBe(Math.fround(.01));
 for(let i=0;i<101;i++)weather.update(away);
 expect(weather.inTunnelness).toBe(1);
 // A forward view through the mouth has target zero, even with a pitched camera.
 const toward={...input,tunnelForward:{x:-.6,y:0}};
 weather.update(toward);expect(weather.inTunnelness).toBe(Math.fround(.99));
 // The second mouth is 30 units off the view line and inside the view segment.
 const second={...input,camera:{x:1623,y:-1926,z:-4},tunnelForward:{x:1,y:0},timeStep:3};
 for(let i=0;i<30;i++)weather.update(second);
 expect(weather.inTunnelness).toBe(Math.fround(.3));
 weather.update({...input,timeStep:0});expect(weather.inTunnelness).toBe(Math.fround(.3));
 weather.update({...input,timeStep:3});expect(weather.inTunnelness).toBeCloseTo(.27,7);
 for(let i=0;i<30;i++)weather.update(input);
 expect(weather.state().inTunnelness).toBe(0);
 // A vertical view uses the native normalization fallback of due east.
 weather.update({...second,camera:{x:1623,y:-1956,z:-4},tunnelForward:{x:0,y:0}});
 expect(weather.inTunnelness).toBe(0);
});
const run=(w:NativeWeather,fromMinutes:number,seconds:number,camera=grove,random=()=>.5)=>{
 let frame=0;
 for(let t=0;t<seconds;t+=1/50){const total=fromMinutes+t,today=((total%1440)+1440)%1440;w.update({clock:{hours:Math.floor(today/60),minutes:Math.floor(today%60),seconds:Math.floor(today%1*60)},timeMs:Math.floor(t*1000),frame:frame++,timeStep:1,camera,sunZ:.5,random});}
};
test('weather follows the region list one entry per game hour and blends by minutes',()=>{
 const w=new NativeWeather();
 w.setAppropriateNow(grove.x,grove.y);
 expect(w.region).toBe(WEATHER_REGION.la);
 expect([w.oldWeather,w.newWeather]).toEqual([WEATHER.extraSunnySmogLA,WEATHER.extraSunnySmogLA]);
 run(w,12*60+10,40);
 expect(w.interpolation).toBeCloseTo((49+58/60)/60,4);
 // The hour boundary makes the old target current and advances WeatherTypeInList.
 run(w,12*60+59,2);
 expect(w.weatherTypeInList).toBe(1);expect(w.oldWeather).toBe(WEATHER.extraSunnySmogLA);expect(w.newWeather).toBe(WEATHER_TYPES_LISTS[WEATHER_REGION.la][1]);
 expect(w.interpolation).toBeLessThan(.02);
 // Above 950 units the list does not advance.
 run(w,13*60+59,2,{...grove,z:1000});
 expect(w.weatherTypeInList).toBe(1);
});
test('a checkpoint resumes the rain blend and the next entry in the saved weather list',()=>{
 const saved={old:WEATHER.rainySF,new:WEATHER.foggySF,forced:-1,list:63,interpolation:.75,rain:.3125,timeMs:28777};
 const w=new NativeWeather();w.restoreCheckpoint(readSavedWeather(saved)!,grove,401);
 expect(w.saveCheckpoint(401)).toEqual(saved);
 expect(w.region).toBe(WEATHER_REGION.la);expect(w.wetRoads).toBe(.25);expect(w.foggyness).toBe(.75);
 expect(w.wind).toBe(.25);expect(w.headLightsSpectrum).toBe(.75);
 run(w,12*60+45,1);expect(w.weatherTypeInList).toBe(63);expect(w.newWeather).toBe(WEATHER.foggySF);
 run(w,12*60+59,2);expect(w.weatherTypeInList).toBe(0);expect(w.oldWeather).toBe(WEATHER.foggySF);expect(w.newWeather).toBe(WEATHER_TYPES_LISTS[WEATHER_REGION.la][0]);

 w.restoreCheckpoint({...saved,forced:WEATHER.sunnyLA},grove,0);
 run(w,12*60+59,2);expect(w.weatherTypeInList).toBe(63);expect(w.oldWeather).toBe(WEATHER.foggySF);expect(w.newWeather).toBe(WEATHER.sunnyLA);
 for(const patch of [{old:-1},{new:23},{forced:-2},{list:64},{interpolation:NaN},{rain:1.1}]){
  expect(readSavedWeather({...saved,...patch})).toBeUndefined();
 }
 for(const timeMs of [undefined,NaN,-1,0x100000000]){
  const restored=readSavedWeather({...saved,timeMs})!;
  expect(restored.timeMs).toBeUndefined();
  expect(restored.rain).toBe(saved.rain);
 }
});

// Reference vectors evaluated by clang with the ARM64 tables and separate float32 operations.
test.each([
 [10,10,0,0,.200000003,.180000007,.140000001,.012000001,.5],
 [19,19,0,0,1.5,1,.699999988,.120000005,1],
 [8,8,0,1536,1,.492972046,.20636037,-.0229289308,1],
 [12,12,0,1664,.400000006,.191739365,.0931135118,-.0283241943,.700000048],
 [9,19,.5,3177,.75,.449025661,.476370275,-.0183167458,1],
 [4,18,.5,769,.5,.264802277,.23806569,-.00353803579,.800000012],
 [19,19,0,20480,1.5,0,0,0,1],
 [19,19,0,0xffffffff,1.5,.999217749,.700625777,.119140103,1],
 [0,0,0,5523,0,0,0,0,.300000012],
])('wind for weather %i to %i at blend %f and timer %i matches the iOS sample',(old,next,interpolation,timeMs,strength,x,y,z,waves)=>{
 const weather=new NativeWeather();
 weather.restoreCheckpoint({old,new:next,interpolation,timeMs,list:0,forced:-1,rain:0},grove,17);
 expect(weather.wind).toBeCloseTo(strength,7);
 expect(weather.windDir.x).toBeCloseTo(x,7);expect(weather.windDir.y).toBeCloseTo(y,7);expect(weather.windDir.z).toBeCloseTo(z,7);
 expect(weather.wavyness).toBeCloseTo(waves,7);
});

test('the weather timer continues through a new session and wraps as an unsigned native clock',()=>{
 const first=new NativeWeather(),reloaded=new NativeWeather(),start=0xfffffe80;
 first.forceWeatherNow(WEATHER.sandstormDesert);
 const checkpoint=first.saveCheckpoint(start);
 reloaded.restoreCheckpoint(checkpoint,grove,7000);
 const update=(weather:NativeWeather,timeMs:number)=>weather.update({clock:{hours:10,minutes:0,seconds:0},timeMs,frame:0,timeStep:1,camera:grove,sunZ:0,random:()=>.5});
 update(first,start+487);update(reloaded,7487);
 expect(reloaded.saveCheckpoint(7487).timeMs).toBe(103);
 expect(reloaded.windDir).toEqual(first.windDir);
});
test('forced rainy weather ramps rain toward the pulsed target, wets roads and raises headlight spectrum',()=>{
 const w=new NativeWeather();w.setAppropriateNow(grove.x,grove.y);
 w.forceWeatherNow(WEATHER.rainyCountry);
 run(w,9*60,30);
 expect(w.wetRoads).toBe(1);
 // 0.005 per native frame toward ((ms >> 13) & 3) * 0.1 + 0.7.
 expect(w.rain).toBeGreaterThanOrEqual(.7);expect(w.rain).toBeLessThanOrEqual(1);
 expect(w.cloudCoverage).toBe(1);expect(w.extraSunnyness).toBe(0);
 expect(w.headLightsSpectrum).toBe(w.rain);expect(w.trafficLightsBrightness).toBe(1);
 expect(w.wind).toBe(WINDYNESS_BY_WEATHER[WEATHER.rainyCountry]);
});
test('foggy San Fierro, sandstorms and the rainbow after cloudy weather',()=>{
 const w=new NativeWeather();
 w.oldWeather=WEATHER.cloudySF;w.newWeather=WEATHER.sunnySF;
 run(w,10*60+15,1);
 expect(w.cloudCoverage).toBeCloseTo(1-w.interpolation,5);
 expect(w.rainbow).toBeGreaterThan(.9);
 w.forceWeatherNow(WEATHER.foggySF);run(w,10*60+20,1);
 expect(w.foggyness).toBe(1);expect(w.foggynessSF).toBe(1);
 w.forceWeatherNow(WEATHER.sandstormDesert);run(w,10*60+20,20);
 expect(w.foggyness).toBe(1);expect(w.sandstorm).toBeGreaterThan(.6);expect(w.foggynessSF).toBe(0);
});
test('lightning bursts only in rain and schedules thunder by burst duration',()=>{
 const w=new NativeWeather();w.forceWeatherNow(WEATHER.rainySF);
 // One burst: rand() < 200 starts it, rand() % 256 < 24 ends it on the next frame; later frames draw no new burst.
 let n=0;const scripted=[.001,0],random=()=>n<scripted.length?scripted[n++]:.9;
 let thunder=false;
 for(let i=0;i<400&&!thunder;i++){w.update({clock:{hours:3,minutes:10,seconds:0},timeMs:i*20,frame:i,timeStep:1,camera:grove,sunZ:0,random});if(w.thunder)thunder=true;}
 expect(thunder).toBe(true);
 w.forceWeatherNow(WEATHER.sunnySF);w.update({clock:{hours:3,minutes:10,seconds:1},timeMs:9000,frame:500,timeStep:1,camera:grove,sunZ:0,random:()=>0});
 expect(w.lightningFlash).toBe(false);expect(w.lightningBurst).toBe(false);
});

test('iOS lightning uses a 16-bit start roll, a strict flash interval and a one-shot thunder deadline',()=>{
 const w=new NativeWeather();w.forceWeatherNow(WEATHER.rainyCountry);
 function step(timeMs:number,frame:number,rolls:number[],noRain=false){
  let calls=0;
  w.update({clock:{hours:3,minutes:10,seconds:0},timeMs,frame,timeStep:50/30,camera:grove,sunZ:0,noRain,
   random:()=>{const value=rolls[calls++];if(value===undefined)throw new Error('Unexpected weather random draw.');return value/65536;}});
  return calls;
 }
 step(100,10,[200]);expect(w.lightningBurst).toBe(false);
 step(101,11,[199]);expect(w.lightningBurst).toBe(true);expect(w.lightningFlash).toBe(true);
 expect(step(151,12,[24])).toBe(1);expect(w.lightningFlash).toBe(true);
 expect(step(152,13,[24,0])).toBe(2);expect(w.lightningFlash).toBe(false);
 step(167,14,[23]);expect(w.lightningBurst).toBe(false);expect(w.lightningDuration).toBe(3);
 const deadline=167+150*(20-3);
 expect(w.whenToPlayLightningSound).toBe(deadline);
 step(deadline,15,[],true);expect(w.thunder).toBeUndefined();
 step(deadline+1,16,[],true);expect(w.thunder).toEqual({duration:3});
 step(deadline+2,17,[],true);expect(w.thunder).toBeUndefined();
});

test('camera coordinates round to float before strict regional boundaries',()=>{
 const w=new NativeWeather();
 w.updateRegion(1000.00001,1500);
 expect(w.region).toBe(WEATHER_REGION.default);
 w.updateRegion(1000.0001,1500);
 expect(w.region).toBe(WEATHER_REGION.lv);
});
