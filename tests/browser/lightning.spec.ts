import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a rainy burst lights the same frame and sends one delayed stereo thunder and pad shake',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.player.grounded&&!s.terrainHold&&s.audio.native?.banks.slots.some(([slot,bank]:number[])=>slot===4&&bank===52);
 });
 await page.evaluate(async()=>{
  const [weatherModule,lightingModule,audioModule]=await Promise.all(['/src/world/nativeWeather.ts','/src/render/WorldLighting.ts','/src/audio/native/NativeWeatherAudio.ts'].map(path=>import(/* @vite-ignore */ path)));
  const w=window as any,g=w.__game,game=g.missionForProfiling().runtime.game;
  const probe=w.lightningProbe={frames:[],shakes:[],stereo:[],state:undefined,burstStart:undefined,burstEnd:undefined} as any;
  const updateWeather=weatherModule.NativeWeather.prototype.update;
  weatherModule.NativeWeather.prototype.update=function(input:any){
   if(this.oldWeather===16&&this.newWeather===16&&!input.noRain)probe.burstStart??=input.frame+3;
   const offset=input.frame-(probe.burstStart??Infinity);
   const roll=offset===0||offset===6?0:offset>0&&offset<6?25:32768;
   updateWeather.call(this,{...input,random:()=>roll/65536});
   if(offset===6)probe.burstEnd={time:input.timeMs,duration:this.lightningDuration};
   probe.state={frame:input.frame,time:input.timeMs,flash:this.lightningFlash,thunder:this.thunder};
  };
  const updateLighting=lightingModule.WorldLighting.prototype.update;
  lightingModule.WorldLighting.prototype.update=function(...args:any[]){
   const sample=this.nativeTimecycle;
   const earlyAmbient=this.nativeObjectAmbient;
   let sky:any,baseAmbient:any;
   this.nativeTimecycle=(...input:any[])=>{
    const value=sample?.(...input);sky=value?.skyColors;baseAmbient=value?.ambient;return value;
   };
   try{updateLighting.apply(this,args);}finally{this.nativeTimecycle=sample;}
   if(!probe.state||!sky)return;
   const fog=g.render().scene.fog.color;
   probe.frames.push({...probe.state,applied:this.lightningFlash,fog:[fog.r,fog.g,fog.b],ambient:this.nativeWorldAmbient,
    objectAmbient:this.nativeObjectAmbient,earlyAmbient,baseAmbient,top:this.nativeSkyTop,bottom:this.nativeSkyBottom,sky});
  };
  const thunder=audioModule.NativeWeatherAudio.prototype.thunder;
  audioModule.NativeWeatherAudio.prototype.thunder=function(){
   thunder.call(this);
   const sounds=this.manager.sounds.filter((sound:any)=>sound.inUse&&sound.entity===this&&sound.slot===4);
   probe.stereo.push({sounds:sounds.map((sound:any)=>({sample:sound.sound,x:sound.currPos.x,volume:sound.volume})),time:probe.state.time});
  };
  const shake=game.pads.startShake;
  game.pads.startShake=function(...args:any[]){probe.shakes.push(args.slice(0,4));return shake.apply(this,args);};
  game.forceWeatherNow(16);
 });
 await page.waitForFunction(()=>(window as any).lightningProbe.stereo.length>0,undefined,{timeout:15000});
 const probe=await page.evaluate(()=>(window as any).lightningProbe);
 const flash=probe.frames.find((frame:any)=>frame.flash);
 expect(flash).toBeDefined();expect(flash.applied).toBe(true);
 expect(flash.fog).toEqual([1,1,1]);expect(flash.ambient).toEqual([1,1,1]);expect(flash.objectAmbient).toEqual([1,1,1]);
 expect(flash.earlyAmbient).toEqual([1,1,1]);
 expect(flash.top).toEqual(flash.sky.top);expect(flash.bottom).toEqual(flash.sky.bottom);
 const clear=probe.frames.find((frame:any)=>frame.frame>=probe.burstStart+6);
 expect(clear.applied).toBe(false);expect(clear.fog).not.toEqual([1,1,1]);expect(clear.ambient).toEqual(clear.baseAmbient);
 expect(clear.earlyAmbient).not.toEqual([1,1,1]);
 expect(probe.burstEnd.duration).toBe(6);
 expect(probe.stereo).toHaveLength(1);
 expect(probe.stereo[0].time-probe.burstEnd.time).toBeGreaterThan(2100);
 expect(probe.stereo[0].time-probe.burstEnd.time).toBeLessThan(2250);
 const rollOff=probe.stereo[0].sounds.filter((sound:any)=>sound.sample===1);
 expect(probe.stereo[0].sounds).toHaveLength(4);expect(rollOff.map((sound:any)=>sound.x)).toEqual([-.906,.906]);
 expect(rollOff.every((sound:any)=>Number.isFinite(sound.volume))).toBe(true);
 expect(probe.shakes.filter((shake:number[])=>shake[1]===340)).toEqual([[0,340,92,0]]);
 expect(errors).toEqual([]);
});
