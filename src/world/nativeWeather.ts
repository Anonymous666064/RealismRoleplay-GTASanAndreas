import {WEATHER_REGION,nativeWeatherRegion} from './weatherRegion';
/** eWeatherType. */
export const WEATHER={
 extraSunnyLA:0,sunnyLA:1,extraSunnySmogLA:2,sunnySmogLA:3,cloudyLA:4,sunnySF:5,extraSunnySF:6,cloudySF:7,rainySF:8,foggySF:9,
 sunnyVegas:10,extraSunnyVegas:11,cloudyVegas:12,extraSunnyCountry:13,sunnyCountry:14,cloudyCountry:15,rainyCountry:16,
 extraSunnyDesert:17,sunnyDesert:18,sandstormDesert:19,underwater:20,extraColours1:21,extraColours2:22,
} as const;
const WEATHER_LIST_LENGTH=64;
/** WeatherTypesList* from game_sa/Data/Weather.def (0x8D5EB0...), 64 hourly entries per region. */
export const WEATHER_TYPES_LISTS:Record<number,readonly number[]>={
 [WEATHER_REGION.default]:[13,13,13,13,13,13,13,13,14,15,9,9,15,14,13,14,14,13,13,13,13,14,14,13,13,13,13,13,13,13,13,13,13,13,14,14,14,14,14,14,15,9,9,15,16,16,16,16,15,14,14,14,14,13,13,13,13,13,13,13,13,13,13,13],
 [WEATHER_REGION.la]:[2,2,0,0,0,2,2,2,3,0,3,2,0,0,3,3,3,4,4,0,0,1,1,0,2,2,2,2,2,2,2,2,2,2,3,3,3,3,3,3,2,2,3,3,0,0,16,0,4,1,1,1,1,0,0,2,2,2,2,2,2,2,2,2],
 [WEATHER_REGION.sf]:[5,5,5,5,5,7,7,9,9,7,5,5,5,5,5,7,7,7,8,8,7,7,5,5,5,5,6,6,5,7,9,9,7,5,5,7,5,5,6,6,5,5,5,7,7,8,8,7,7,9,9,5,5,6,6,6,5,5,6,7,7,6,6,5],
 [WEATHER_REGION.lv]:[11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,10,10,10,10,10,11,11,11,11,11,11,11,11,11,10,11,11,11,11,10,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,10,10,12,12,10,12,10,10],
 [WEATHER_REGION.desert]:[17,17,17,19,19,17,17,17,17,17,17,17,17,17,17,17,17,17,17,18,18,18,18,18,17,17,17,17,17,17,17,17,17,17,17,17,17,19,19,19,17,17,17,17,17,17,17,17,17,17,18,18,18,17,17,17,17,17,17,17,19,19,19,17],
};
const EXTRA_SUNNY=new Set([0,2,13,6,11,17]);
const SUNNY=new Set([1,3,14,5,10,18]);
const rainy=(w:number)=>w===WEATHER.rainyCountry||w===WEATHER.rainySF;
/** IsExtraSunny (eWeatherType.h). */
export const isExtraSunny=(w:number)=>EXTRA_SUNNY.has(w);
/** iOS CWeather::Update indexes the float32 strengths by eWeatherType (ARM64 0x100652380). */
export const WINDYNESS_BY_WEATHER=new Float32Array([0,.25,0,.2,.7,.25,0,.7,1,0,.2,0,.4,0,.3,.7,1,0,.3,1.5,0,0,0]);
const WIND_GUST=new Float32Array([.5,-.3,.8,0,-.4,-.8,.3,-.1,-.9,-.5,.7,.7,.3,.7,0,-.5]);
const WIND_ENVELOPE=new Float32Array([1,.5,1,.2,.4,1,1,1,1,.8,0,1,1,.7,1,1]);
const f=Math.fround,PI_F32=f(Math.PI),WIND_BASE=f(.7),HORIZONTAL_GUST=f(.4),VERTICAL_GUST=f(.2),MIN_WAVYNESS=f(.3);
const cosinePhase=(t:number)=>f(.5-f(f(Math.cos(f(t*PI_F32)))*.5));
function blendWindSamples(values:Float32Array,index:number,t:number){
 return f(f(values[index&15]*f(1-t))+f(values[(index+1)&15]*t));
}
const TUNNEL_VIEW_DISTANCE=100,TUNNEL_FADE_PER_STEP=f(.01);
const squaredLength=(x:number,y:number)=>f(f(x*x)+f(y*y));
/** CCollision::DistToLine (iOS 0x10017fd10), specialized for the horizontal camera and tunnel mouth points. */
function tunnelMouthDistanceSquared(x:number,y:number,endX:number,endY:number,mouthX:number,mouthY:number){
 const lineX=f(endX-x),lineY=f(endY-y),dx=f(mouthX-x),dy=f(mouthY-y);
 const dot=f(f(lineX*dx)+f(lineY*dy));
 if(dot<=0)return squaredLength(dx,dy);
 const length=squaredLength(lineX,lineY);
 if(dot>=length)return squaredLength(f(mouthX-endX),f(mouthY-endY));
 return Math.max(0,f(squaredLength(dx,dy)-f(f(dot*dot)/length)));
}
/** CWeather::UpdateInTunnelness (iOS 0x100399bec): distance to the nearer mouth along a 100-unit view segment. */
function tunnelLightingTarget(camera:{x:number;y:number},forward:{x:number;y:number}){
 const x=f(camera.x),y=f(camera.y),forwardX=f(forward.x),forwardY=f(forward.y);
 const length=squaredLength(forwardX,forwardY),inverse=length>0?f(1/f(Math.sqrt(length))):0;
 // The native zero-vector normalization sets X to 1.
 const dx=length>0?f(forwardX*inverse):1,dy=f(forwardY*inverse);
 const endX=f(x+f(dx*TUNNEL_VIEW_DISTANCE)),endY=f(y+f(dy*TUNNEL_VIEW_DISTANCE));
 const distanceSquared=Math.min(TUNNEL_VIEW_DISTANCE**2,tunnelMouthDistanceSquared(x,y,endX,endY,85,-1020),tunnelMouthDistanceSquared(x,y,endX,endY,1683,-1956));
 return f(f(Math.sqrt(distanceSquared))/TUNNEL_VIEW_DISTANCE);
}
/** CWeather::Update's blended sky factors for an old/new pair at InterpolationValue `t`. */
export function nativeWeatherBlend(oldW:number,newW:number,t:number){
 const clear=(w:number)=>SUNNY.has(w)||EXTRA_SUNNY.has(w),foggy=(w:number)=>w===WEATHER.foggySF||w===WEATHER.sandstormDesert;
 return {
  cloudCoverage:(clear(oldW)?0:1-t)+(clear(newW)?0:t),
  foggyness:(foggy(oldW)?1-t:0)+(foggy(newW)?t:0),
  foggynessSF:(oldW===WEATHER.foggySF?1-t:0)+(newW===WEATHER.foggySF?t:0),
  extraSunnyness:(EXTRA_SUNNY.has(oldW)?1-t:0)+(EXTRA_SUNNY.has(newW)?t:0),
 };
}
export interface WeatherClock {hours:number;minutes:number;seconds:number}
export interface SavedWeather {old:number;new:number;forced:number;list:number;interpolation:number;rain:number;timeMs?:number}
export function readSavedWeather(value:unknown):SavedWeather|undefined{
 if(typeof value!=='object'||value===null)return;
 const {old,new:next,forced,list,interpolation,rain,timeMs}=value as Partial<SavedWeather>;
 const integerInRange=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=min&&n<=max;
 const unit=(n:unknown):n is number=>typeof n==='number'&&n>=0&&n<=1;
 if(!integerInRange(old,0,WEATHER.extraColours2)||!integerInRange(next,0,WEATHER.extraColours2)||
    !integerInRange(forced,-1,WEATHER.extraColours2)||!integerInRange(list,0,WEATHER_LIST_LENGTH-1)||!unit(interpolation)||!unit(rain))return;
 return {old,new:next,forced,list,interpolation,rain,...(integerInRange(timeMs,0,0xffffffff)?{timeMs}:{})};
}
export interface WeatherUpdateInput {
 clock:WeatherClock;
 /** CTimer::m_snTimeInMilliseconds. */timeMs:number;
 /** CTimer::m_FrameCounter. */frame:number;
 /** CTimer::ms_fTimeStep (native 50 Hz frames). */timeStep:number;
 /** Camera position (native). */camera:{x:number;y:number;z:number};
 /** CTimeCycle::m_VectorToSun z. */sunZ:number;
 /** CGame::currArea or a no-rain cull zone. */noRain?:boolean;
 /** Native camera forward in the XY plane, supplied when CurrentFlags_Camera has the 0x2000 tunnel lighting flag. */
 tunnelForward?:{x:number;y:number};
 underwaterness?:number;
 random?:()=>number;
}
/** CWeather: hourly region weather lists, forced weather, interpolated weather factors and lightning.
 * CWeather::Update (0x72B850) is not reversed in gta-reversed; this follows the decompiled Grinch_ reimplementation
 * (pinned in docs/research/NATIVE_WEATHER.md) with its list index restored to WeatherTypeInList. */
export class NativeWeather {
 oldWeather:number=WEATHER.extraSunnyLA;newWeather:number=WEATHER.extraSunnyLA;forcedWeather=-1;
 weatherTypeInList=0;interpolation=0;region:number=WEATHER_REGION.default;
 rain=0;sandstorm=0;wetRoads=0;cloudCoverage=0;foggyness=0;foggynessSF=0;extraSunnyness=0;rainbow=0;sunGlare=0;heatHaze=0;
 wind=0;windClipped=0;wavyness=0;windDir={x:0,y:0,z:0};trafficLightsBrightness=0;headLightsSpectrum=0;underwaterness=0;inTunnelness=0;
 lightningBurst=false;lightningFlash=false;lightningStart=0;lightningFlashLastChange=0;lightningDuration=0;whenToPlayLightningSound=0;
 /** AE_THUNDER requests raised by the last update (CAEWeatherAudioEntity::AddAudioEvent). */
 thunder?:{duration:number};
 private timeOffset=0;
 private weatherTime(timeMs:number){return (timeMs+this.timeOffset)>>>0;}
 /** CWeather::UpdateWeatherRegion. */
 updateRegion(x:number,y:number){this.region=nativeWeatherRegion(x,y);}
 /** CWeather::SetWeatherToAppropriateTypeNow: the first entry of the region's list, unforced. */
 setAppropriateNow(x:number,y:number){this.updateRegion(x,y);const w=WEATHER_TYPES_LISTS[this.region][0];this.forcedWeather=-1;this.oldWeather=w;this.newWeather=w;}
 forceWeather(w:number){this.forcedWeather=w;}
 forceWeatherNow(w:number){this.forcedWeather=w;this.oldWeather=w;this.newWeather=w;}
 releaseWeather(){this.forcedWeather=-1;}
 saveCheckpoint(gameTimeMs:number):SavedWeather{
  return {old:this.oldWeather,new:this.newWeather,forced:this.forcedWeather,list:this.weatherTypeInList,interpolation:this.interpolation,rain:this.rain,timeMs:this.weatherTime(gameTimeMs)};
 }
 restoreCheckpoint(saved:SavedWeather,point:{x:number;y:number},gameTimeMs:number){
  this.timeOffset=saved.timeMs===undefined?0:(saved.timeMs-gameTimeMs)>>>0;
  this.lightningBurst=false;this.lightningFlash=false;this.whenToPlayLightningSound=0;this.thunder=undefined;
  this.inTunnelness=0;
  this.oldWeather=saved.old;this.newWeather=saved.new;this.forcedWeather=saved.forced;this.weatherTypeInList=saved.list;
  this.interpolation=saved.interpolation;this.rain=saved.rain;this.updateRegion(point.x,point.y);
  this.updateBlend(this.oldWeather,this.newWeather,this.interpolation,this.weatherTime(gameTimeMs));
  this.headLightsSpectrum=Math.max(this.rain,this.foggyness);
 }
 private updateBlend(oldW:number,newW:number,t:number,ms:number){
  Object.assign(this,nativeWeatherBlend(oldW,newW,t));
  this.wetRoads=rainy(oldW)?rainy(newW)?1:1-t:rainy(newW)?t:0;
  const blend=f(t),direction=this.windDir;
  this.wind=f(f(WINDYNESS_BY_WEATHER[oldW]*f(1-blend))+f(WINDYNESS_BY_WEATHER[newW]*blend));
  const clipped=this.windClipped=Math.min(this.wind,1);
  this.wavyness=Math.min(f(clipped+MIN_WAVYNESS),1);
  if(clipped===0){direction.x=direction.y=direction.z=0;return;}
  // CTimer drives 1024 ms smooth gusts, a 256 ms gust above half wind and a 2048 ms envelope.
  const slowIndex=ms>>>10,slowPhase=cosinePhase((ms&1023)/1024);
  const base=f(clipped*WIND_BASE),horizontal=f(clipped*HORIZONTAL_GUST),vertical=f(clipped*VERTICAL_GUST);
  let x=f(base+f(horizontal*blendWindSamples(WIND_GUST,slowIndex,slowPhase)));
  let y=f(base+f(horizontal*blendWindSamples(WIND_GUST,slowIndex+3,slowPhase)));
  let z=f(vertical*blendWindSamples(WIND_GUST,slowIndex+6,slowPhase));
  if(clipped>.5){
   const rapidIndex=ms>>>8,rapidPhase=(ms&255)/256,rapid=f(f(clipped-.5)*HORIZONTAL_GUST);
   x=f(x+f(rapid*blendWindSamples(WIND_GUST,rapidIndex,rapidPhase)));
   y=f(y+f(rapid*blendWindSamples(WIND_GUST,rapidIndex+3,rapidPhase)));
   z=f(z+f(rapid*blendWindSamples(WIND_GUST,rapidIndex+6,rapidPhase)));
  }
  const envelope=blendWindSamples(WIND_ENVELOPE,ms>>>11,cosinePhase((ms&2047)/2048));
  direction.x=f(x*envelope);direction.y=f(y*envelope);direction.z=f(z*envelope);
 }
 get rainy(){return this.rain>=.2;}
 /** IsValidCompRule's rain test: either end of the interpolation is a rainy weather type. */
 get rainyWeatherType(){return rainy(this.oldWeather)||rainy(this.newWeather);}
 update(input:WeatherUpdateInput){
  const random=input.random??Math.random,rand=()=>Math.trunc(random()*65536);
  this.thunder=undefined;
  if((input.frame&15)===0)this.updateRegion(input.camera.x,input.camera.y);
  const clock=input.clock,interpolation=f(f(f(clock.seconds/60)+clock.minutes)/60);
  if(interpolation<this.interpolation){
   // A new game hour: the previous target becomes the old weather.
   this.updateRegion(input.camera.x,input.camera.y);this.oldWeather=this.newWeather;
   if(this.forcedWeather>=0)this.newWeather=this.forcedWeather;
   else if(input.camera.z<950){this.weatherTypeInList=(this.weatherTypeInList+1)%WEATHER_LIST_LENGTH;this.newWeather=WEATHER_TYPES_LISTS[this.region][this.weatherTypeInList];}
  }
  this.interpolation=interpolation;
  const oldW=this.oldWeather,newW=this.newWeather,t=this.interpolation,ms=this.weatherTime(input.timeMs);
  // iOS CWeather::Update tests the low 16 bits for a start and the low byte for a burst's end.
  if(input.noRain||this.underwaterness>0||!rainy(newW)||!rainy(oldW)){this.lightningFlash=false;this.lightningBurst=false;}
  else if(this.lightningBurst){
   if((rand()&0xf8)<24){
    this.lightningBurst=false;this.lightningDuration=Math.min((input.frame-this.lightningStart)>>>0,20);
    this.whenToPlayLightningSound=(ms+150*(20-this.lightningDuration))>>>0;this.lightningFlash=false;
   }else if(((ms-this.lightningFlashLastChange)>>>0)>50){
    const flash=(rand()&1)!==0;
    if(flash!==this.lightningFlash){this.lightningFlash=flash;this.lightningFlashLastChange=ms;}
   }
  }else if((rand()&0xfff8)>=200)this.lightningFlash=false;
  else{this.lightningStart=input.frame;this.lightningFlashLastChange=ms;this.lightningBurst=true;this.lightningFlash=true;}
  if(this.whenToPlayLightningSound&&ms>this.whenToPlayLightningSound){this.thunder={duration:this.lightningDuration};this.whenToPlayLightningSound=0;}
  const pulse=((ms>>>13)&3)*.1+.7,step=input.timeStep*.005;
  const approach=(current:number,target:number)=>Math.abs(target-current)>=step?current+(target<current?-step:step):target;
  this.rain=approach(this.rain,pulse*((rainy(newW)?t:0)+(rainy(oldW)?1-t:0)));
  this.sandstorm=approach(this.sandstorm,pulse*((newW===WEATHER.sandstormDesert?t:0)+(oldW===WEATHER.sandstormDesert?1-t:0)));
  const clear=(w:number)=>SUNNY.has(w)||EXTRA_SUNNY.has(w);
  this.updateBlend(oldW,newW,t,ms);
  this.rainbow=[4,15,12,7].includes(oldW)&&SUNNY.has(newW)&&t<.5&&clock.hours>6&&clock.hours<21?1-Math.abs(t-.25)*4:0;
  this.sunGlare=(clear(oldW)?1-t:0)+(clear(newW)?t:0);
  if(this.sunGlare>0){this.sunGlare=Math.min(1,Math.max(0,Math.min(1,input.sunZ*7)*this.sunGlare));this.sunGlare*=1-(rand()&31)*.007;}
  const hazy=(w:number)=>w===18||w===17||w===11||w===0;
  this.heatHaze=(hazy(oldW)?1-t:0)+(hazy(newW)?t:0);
  this.rain=Math.min(1-this.underwaterness,this.rain);
  const h=clock.hours,m=clock.minutes;
  this.trafficLightsBrightness=h>20?1:h>19?m/60:h>6?0:h<=5?1:1-m/60;
  this.headLightsSpectrum=Math.min(Math.max(this.rain,this.foggyness),1);
  this.trafficLightsBrightness=Math.max(this.trafficLightsBrightness,this.wetRoads,this.foggyness,this.rain);
  if(input.tunnelForward||this.inTunnelness>0){
   const target=input.tunnelForward?tunnelLightingTarget(input.camera,input.tunnelForward):0;
   const step=f(f(input.timeStep)*TUNNEL_FADE_PER_STEP),delta=f(target-this.inTunnelness);
   this.inTunnelness=Math.abs(delta)<step?target:f(this.inTunnelness+(delta<0?-step:step));
  }
 }
 /** The values LocalTimecycle reads, current after ForceWeatherNow even while the game is paused. */
 state(){return {old:this.oldWeather,new:this.newWeather,interpolation:this.interpolation,inTunnelness:this.inTunnelness,...nativeWeatherBlend(this.oldWeather,this.newWeather,this.interpolation)};}
 snapshot(gameTimeMs:number){return {old:this.oldWeather,new:this.newWeather,forced:this.forcedWeather,list:this.weatherTypeInList,region:this.region,interpolation:+this.interpolation.toFixed(4),rain:+this.rain.toFixed(3),sandstorm:+this.sandstorm.toFixed(3),wetRoads:+this.wetRoads.toFixed(3),cloudCoverage:+this.cloudCoverage.toFixed(3),foggyness:+this.foggyness.toFixed(3),extraSunnyness:+this.extraSunnyness.toFixed(3),rainbow:+this.rainbow.toFixed(3),wind:+this.wind.toFixed(3),windDir:{...this.windDir},wavyness:this.wavyness,timeMs:this.weatherTime(gameTimeMs),lightning:this.lightningFlash};}
}
