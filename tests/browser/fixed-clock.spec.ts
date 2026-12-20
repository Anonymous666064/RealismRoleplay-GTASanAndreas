import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
test('touch sessions use the phone catch-up limit and count game time from physics ticks',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.sim.player.grounded&&!g.state().terrainHold;});
 const samples=await page.evaluate(async()=>{
  const g=(window as any).__game,rows=[];
  let last=g.state().tick;
  for(let i=0;i<40;i++){
   await new Promise(requestAnimationFrame);
   const tick=g.state().tick;
   if(tick===last)continue;
   rows.push({tick,steps:tick-last,ms:g.gameTimeMs(),frame:g.gameFrame()});
   last=tick;
   // Include a long foreground frame, like the first view of a busy street.
   if(rows.length===2){
    const end=performance.now()+125;
    while(performance.now()<end) { /* delay one frame */ }
   }
  }
  return rows;
 });
 expect(samples.length).toBeGreaterThan(4);
 expect.soft(Math.max(...samples.map(s=>s.steps))).toBeLessThanOrEqual(4);
 expect(samples.find(s=>s.ms!==Math.floor(s.tick*1000/60))).toBeUndefined();
 expect(samples.find(s=>s.frame!==Math.floor(s.tick/2))).toBeUndefined();
});

test('a WAIT 0 loop advances once per game frame across fast redraws and catch-up steps',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.sim.player.grounded&&!g.state().terrainHold;});
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const request=window.requestAnimationFrame,queue:FrameRequestCallback[]=[];
  window.requestAnimationFrame=callback=>-queue.push(callback);
  g.setFrameLimiter(false);
  try{
   await new Promise<void>(resolve=>request(()=>resolve()));
   let time=performance.now();
   const draw=(elapsed:number)=>{
    time+=elapsed;
    for(const callback of queue.splice(0))callback(time);
   };
   draw(40);
   // An external thread isolates a sequence of zero waits from the story's own globals.
   const wait=[1,0,4,0],thread=r.startStreamed(Uint8Array.from(Array(80).fill(wait).flat())).thread;
   const rows=[];
   const menus=r.game.menus,process=menus.process.bind(menus);
   // Every elapsed game frame must manage the population once, at
   // its own timestamp, even if a redraw contains multiple frames.
   const crowd=g.pedestrians(),fleet=g.fleet();
   const manage=crowd.update,tick=fleet.tickFrame;
   const people:number[]=[],cars:number[]=[];
   crowd.update=function(ms:number,...args:unknown[]){people.push(ms);return manage.call(this,ms,...args);};
   fleet.tickFrame=function(frame:number,ms:number,...args:unknown[]){cars.push(ms);return tick.call(this,frame,ms,...args);};
   let menuPasses=0;
   menus.process=(...args:unknown[])=>{menuPasses++;return process(...args);};
   for(const [hz,count] of [[120,24],[60,12],[30,6],[20,4]]){
    menuPasses=people.length=cars.length=0;
    const start=g.gameFrame(),ip=thread.ip,timer=thread.locals.getInt32(128,true);
    for(let i=0;i<count;i++)draw(1000/hz);
    const expected=Array.from({length:6},(_,i)=>Math.floor((start+i+1)*1000/30));
    rows.push({hz,menuPasses,people:people.slice(),cars:cars.slice(),expected,frames:g.gameFrame()-start,waits:(thread.ip-ip)/wait.length,timer:thread.locals.getInt32(128,true)-timer});
   }
   crowd.update=manage;fleet.tickFrame=tick;
   // A key down and up in one short redraw must reach the next pad read once.
   const canvas=document.querySelector('canvas.world')!;
   for(const type of ['keydown','keyup'])canvas.dispatchEvent(new KeyboardEvent(type,{bubbles:true,code:'KeyS'}));
   const pad=[];
   let frame=g.gameFrame();
   for(let i=0;i<12;i++){
    draw(1000/120);
    if(g.gameFrame()===frame)continue;
    frame=g.gameFrame();pad.push(r.game.pads.pads[0].leftStickY);
   }
   // Use the same virtual press/release pair as the Gas button. Sample it
   // at physics boundaries, including redraws that complete no ticks.
   const path='/src/input/Input.ts',{Input}=await import(/* @vite-ignore */ path);
   const sample=Input.prototype.sampleMissionMouse,begin=g.sim.beginPlayerBreathFrame;
   const pedal:number[]=[];
   let controls:InstanceType<typeof Input>;
   Input.prototype.sampleMissionMouse=function(){controls=this;sample.call(this);};
   try{
    const start=g.state().tick;
    for(let i=0;i<18&&g.state().tick===start;i++)draw(1);
    g.sim.beginPlayerBreathFrame=function(dt:number){
     pedal.push(controls.vehiclePedals().accelerate);
     return begin.call(this,dt);
    };
    for(const frames of [[1,1,48],[50]]){
     controls!.hold('KeyW');
     controls!.releaseAfterFrame('KeyW');
     for(const ms of frames)draw(ms);
    }
   }finally{
    Input.prototype.sampleMissionMouse=sample;
    g.sim.beginPlayerBreathFrame=begin;
   }
   // Mission objects must receive only the time that physics ran, even
   // if the phone discards part of a slow frame or redraws between ticks.
   const stepRopes=m.stepRopes,fx=g.worldFx(),stepFx=fx.step,objects=[];
   let seconds=0,effectSeconds=0;
   fx.step=function(dt:number,...args:unknown[]){effectSeconds+=dt;return stepFx.call(this,dt,...args);};
   m.stepRopes=function(dt:number){seconds+=dt;return stepRopes.call(this,dt);};
   try{
    for(const ms of [100,1,1,15,100]){
     const start=g.state().tick;
     effectSeconds=seconds=0;
     draw(ms);
     objects.push({ms,ticks:g.state().tick-start,seconds,effectSeconds});
    }
   }finally{m.stepRopes=stepRopes;fx.step=stepFx;}
   return {rows,pad,pedal,objects};
  }finally{
   window.requestAnimationFrame=request;
   for(const callback of queue)request(callback);
  }
 });
 console.log('Mission cadence',JSON.stringify(result));
 for(const row of result.objects){
  expect(row.seconds).toBeCloseTo(row.ticks/60,8);
  expect(row.effectSeconds).toBeCloseTo(row.ticks/60,8);
 }
 expect(result.pedal).toEqual([1,0,0,1,0,0]);
 expect(result.pad).toEqual([128,0,0]);
 for(const row of result.rows){
  expect.soft(row.people).toEqual(row.expected);
  expect.soft(row.cars).toEqual(row.expected);
  expect(row.menuPasses).toBe(row.frames);
  expect(row.frames).toBe(6);
  expect(row.waits).toBe(row.frames);
  expect(row.timer).toBe(row.frames*33);
 }
});

test('reading the map does not age a street pedestrian or advance population timers',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&!g.state().terrainHold&&g.pedestrians()?.catalog&&g.fleet()&&g.traffic()&&g.police()&&g.driveby();
 });
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),q=g.sim.player.position;
  const ped:any=await new Promise((resolve,reject)=>{
   if(!crowd.spawnParkedDriver('MALE01',{x:q.x+6,y:q.y,z:q.z},0,undefined,undefined,resolve))reject(new Error('Could not spawn a pedestrian'));
  });
  if(!ped)throw new Error('Pedestrian unavailable');
  const request=window.requestAnimationFrame,queue:FrameRequestCallback[]=[];
  window.requestAnimationFrame=callback=>-queue.push(callback);
  g.setFrameLimiter(false);
  try{
   await new Promise<void>(resolve=>request(()=>resolve()));
   let time=performance.now();
   const draw=(elapsed:number)=>{
    time+=elapsed;
    for(const callback of queue.splice(0))callback(time);
   };
   const map=()=>{
    for(const type of ['keydown','keyup'])document.body.dispatchEvent(new KeyboardEvent(type,{code:'KeyM',key:'m',bubbles:true}));
    draw(120);
   };
   draw(40);
   const start=g.gameTimeMs(),before=crowd.clock;
   // A civilian seen on the street has four game seconds of grace
   // when he leaves the view at a moderate distance.
   const grace=ped.neededUntil-before;
   const visible=crowd.onScreen.bind(crowd);
   crowd.onScreen=(p:any)=>p===ped?false:visible(p);
   ped.actor.player.position={x:q.x+35,y:q.y,z:q.z};
   ped.body.setTranslation({x:q.x+35,y:q.y+.9,z:q.z},true);
   map();
   const opened=g.gameTimeMs();
   draw(185000);
   const held=g.gameTimeMs();
   const samples:Record<string,number[]>={},restore:Array<()=>void>=[];
   for(const name of ['pedestrians','traffic','fleet','police','driveby']){
    const system=g[name](),update=system.update;
    restore.push(()=>{system.update=update;});
    samples[name]=[];
    system.update=(ms:number,...args:any[])=>{
     samples[name].push(ms-g.gameTimeMs());
     return update.call(system,ms,...args);
    };
   }
   map();
   draw(40);
   for(const reset of restore)reset();
   const elapsed=g.gameTimeMs()-start;
   const retained=crowd.people.includes(ped),age=(crowd.clock-before)*1000;
   // Check both sides of the actual removal deadline without an AI
   // movement step that could walk the fixture back into view.
   const deadline=Math.round(ped.neededUntil*1000);
   crowd.update(deadline-1,0);
   const beforeDeadline=crowd.people.includes(ped);
   crowd.update(deadline+1,0);
   const expired=!crowd.people.includes(ped);
   return {grace,held:held-opened,elapsed,age,retained,beforeDeadline,expired,samples};
  }finally{
   window.requestAnimationFrame=request;
   for(const callback of queue)request(callback);
  }
 });
 console.log('map clocks',JSON.stringify(result));
 expect(result.held).toBe(0);
 expect(result.elapsed).toBeGreaterThan(0);
 expect(result.elapsed).toBeLessThan(200);
 expect(result.grace).toBeGreaterThan(3.8);
 expect.soft(result.retained).toBe(true);
 expect.soft(result.beforeDeadline).toBe(true);
 expect.soft(result.expired).toBe(true);
 expect.soft(Math.abs(result.age-result.elapsed)).toBeLessThan(2);
 for(const offsets of Object.values(result.samples)){
  expect(offsets.length).toBeGreaterThan(0);
  expect.soft(offsets.every(offset=>offset===0)).toBe(true);
 }
});

test('the opening film preserves the nearby parked car window and parked cars check every fourth frame',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.missionForProfiling()?.runtime.game.cutscene.running&&!!g.fleet()?.catalog;
 });
 const opening=await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet();
  // A teleport reopens the 20-frame window even while a film is running.
  fleet.generateEvenIfClose();
  const process=fleet.processGenerators;
  fleet.filmChecks=0;
  fleet.processGenerators=function(ms:number){this.filmChecks++;return process.call(this,ms);};
  return {start:g.gameFrame(),window:fleet.closeCounter};
 });
 await page.waitForFunction(start=>(window as any).__game.gameFrame()>=start+24,opening.start);
 const film=await page.evaluate(()=>{
  const g=(window as any).__game,game=g.missionForProfiling().runtime.game;
  return {running:game.cutscene.running,processing:game.playerInfo.cutsceneProcessing,window:g.fleet().closeCounter,checks:g.fleet().filmChecks};
 });
 await page.keyboard.press('Space',{delay:150});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.missionForProfiling()?.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 const ticks=await page.evaluate(async()=>{
  const g=(window as any).__game,fleet=g.fleet(),process=fleet.processGenerators,frames:number[]=[];
  fleet.processGenerators=function(ms:number){
   frames.push(g.gameFrame());
   return process.call(this,ms);
  };
  try{
   const start=g.gameFrame();
   while(g.gameFrame()<start+30)await new Promise(requestAnimationFrame);
   return frames;
  }finally{fleet.processGenerators=process;}
 });
 console.log('Generator frames',JSON.stringify({opening,film,ticks}));
 expect(film.running).toBe(true);
 expect(opening.window).toBe(20);
 expect.soft(film.window).toBe(20);
 expect.soft(film.checks).toBe(0);
 expect(ticks.length).toBeGreaterThanOrEqual(7);
 expect(ticks.slice(1).map((f,i)=>f-ticks[i])).toEqual(Array(ticks.length-1).fill(4));
});
