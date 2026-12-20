// Run from the repository root. Supply a second checkout for alternating paired runs.
import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {benchmark} from './paired-simulation.mjs';

const frames=120000;
async function workloads(root){
 const load=async file=>(await runnerImport(resolve(root,'src/engine/'+file+'.ts'))).module;
 const {ScmRuntime}=await load('ScmRuntime');
 const {ScmCameraFade}=await load('ScmCameraFade');
 const {ScmClock}=await load('ScmClock');
 const {ScmStuckCarCheck}=await load('ScmCarChecks');
 const {NativeHudBigMessages,STYLE_WHITE_MIDDLE_SMALLER}=(await runnerImport(resolve(root,'src/ui/nativeHudBigMessages.ts'))).module;
 const {NativeParachuteTimer}=(await runnerImport(resolve(root,'src/simulation/nativeParachuteTimer.ts'))).module;
 const position={x:0,y:0,z:0};
 const world={vehicleExists:()=>true,vehicleHasDriver:()=>true,vehiclePosition:()=>position,vehicleIsUpsideDownForCheck:()=>true};
 const noop=()=>{};
 return {
  timers(){
   const runtime=new ScmRuntime(new Uint8Array(512),world);
   const globals=new DataView(runtime.scriptSpace.buffer);
   for(let i=0;i<8;i++)runtime.start(0).thread.wakeTime=0x7fffffff;
   runtime.game.upsideDownCars.add(1);
   const hud=runtime.game.onscreenTimer;
   hud.addClock(4,undefined,0);
   for(let i=0;i<frames;i++){
    runtime.process(Math.floor(i*1000/60),1000/60);
    hud.process(globals,1000/60,false,noop);
   }
   return globals.getInt32(4,true)+runtime.missionLocals.getInt32(128,true)+runtime.game.upsideDownCars.cars[0].time;
  },
  vehicles(){
   const cars=new ScmStuckCarCheck();
   position.x=0;
   for(let i=0;i<16;i++)cars.add(i,position,0,2,100);
   let count=0;
   for(let i=0;i<frames;i++){
    position.x=(i%120)*.1;
    cars.process(i*16,world);
    if(cars.isStuck(0))count++;
   }
   return count;
  },
  fades(){
   const fade=new ScmCameraFade();
   let total=0;
   for(let i=0;i<frames;i++){
    if(i%60===0)fade.fade(800,(i/60)%2,i*1000/60);
    fade.process(1/60);
    total+=fade.value+fade.faderScalingFactor;
   }
   return total;
  },
  hud(){
   const hud=new NativeHudBigMessages();
   hud.set(STYLE_WHITE_MIDDLE_SMALLER,'result');
   let visible=0;
   for(let i=0;i<frames;i++)if(hud.draw(1000/30,640,false).whiteMiddleSmaller)visible++;
   return visible;
  },
  aircraft(){
   const timer=new NativeParachuteTimer(),plane={heightOverGround:60};
   let total=0;
   for(let i=0;i<frames;i++){timer.step(1000/30,plane);total+=timer.timer;}
   return total;
  },
  calendar(){
   const clock=new ScmClock();
   let total=0;
   for(let i=0;i<frames;i++){clock.update(Math.floor(i*1000/60));total+=clock.seconds;}
   return total;
  }
 };
}
await benchmark(workloads,frames);
