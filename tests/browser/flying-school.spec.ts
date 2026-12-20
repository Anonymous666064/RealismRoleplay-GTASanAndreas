import {test,expect,type Page} from '@playwright/test';

const airstripSave={
 version:1,cityUnlocked:3,ownedProperties:[['3411,20245',80000]],propertyOffers:[['3411,20245',4]],
 savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:720},
};
async function seedAirstrip(page:Page,save:object){
 await page.addInitScript(data=>{
  const key='web-gta.progress.v1';
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data));
 },save);
}
async function atAirstrip(page:Page){
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,state=g?.state(),mission=g?.missionForProfiling();
  return state?.player.grounded&&state.fadeAlpha===0&&!state.terrainHold&&Math.abs(state.player.position.x-429)<2&&
   mission?.runtime.active.some(({thread}:any)=>thread.name==='PSCH')&&!mission.playerOnAMission();
 },undefined,{timeout:30000});
}
const approachMarker=(page:Page,x:number,y:number,height:number)=>page.evaluate(({x,y,height})=>{
 const g=(window as any).__game,floor=g.groundAt(x,-y,height);
 if(floor===null)throw new Error('The mission marker has no supporting ground.');
 g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
},{x,y,height});
const enterSchool=(page:Page)=>approachMarker(page,415.55,2533.57,20.18);

test('the flying school scores takeoff, restores progress, and scores the unlocked landing lesson',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await seedAirstrip(page,airstripSave);
 await page.goto('/?area=verdant-meadows');
 await atAirstrip(page);
 await enterSchool(page);
 await page.waitForFunction(()=> (window as any).__game.missionForProfiling().runtime.active.some(({thread}:any)=>thread.name==='DESERT5'&&thread.sceneSkipIp!==undefined),undefined,{timeout:30000});
 await page.keyboard.down('Enter');
 try{
  await page.waitForFunction(()=>!(window as any).__game.missionForProfiling().runtime.active.some(({thread}:any)=>thread.name==='DESERT5'&&thread.sceneSkipIp!==undefined));
 }finally{await page.keyboard.up('Enter');}
 await page.waitForFunction(()=>{
  const mission=(window as any).__game.missionForProfiling();
  return mission.playerControl&&!mission.playerOnAMission()&&!mission.runtime.active.some(({thread}:any)=>thread.name==='DESERT5');
 });

 const startSelectedLesson=async()=>{
  await enterSchool(page);
  await page.waitForFunction(()=>!(window as any).__game.missionForProfiling().runtime.game.displayHud);
  await page.keyboard.down('Shift');
  try{
   await page.waitForFunction(()=>{
    const g=(window as any).__game,mission=g.missionForProfiling(),plane=g.fleet()?.occupiedPlane;
    return plane?.modelId===476&&mission.playerControl;
   });
  }finally{await page.keyboard.up('Shift');}
 };
 await startSelectedLesson();

 const progress=()=>page.evaluate(()=>{
  const {scriptSpace:space,game}=(window as any).__game.missionForProfiling().runtime;
  const globals=new DataView(space.buffer,space.byteOffset,space.byteLength);
  return {score:globals.getInt32(1942*4,true),landingScore:globals.getInt32(1943*4,true),unlocked:globals.getInt32(1952*4,true),
   introduced:globals.getInt32(1954*4,true),flyingSkill:game.stats.get(223)};
 });
 const aircraft=()=>page.evaluate(()=>{
  const g=(window as any).__game,mission=g.missionForProfiling(),plane=g.fleet()?.occupiedPlane;
  return {plane:plane?.snapshot(),time:g.gameTimeMs(),control:mission.playerControl,
   scriptAir:plane&&mission.runtime.world.vehicleIsInAirProper(mission.vehicles.handleOf(plane)),
   playerAir:mission.world.playerPed().vehicle?.inAirProper(),
   checkpoint:mission.runtime.game.checkpoints.all[0]?.position};
 });
 const held=new Set<string>();
 const hold=async(key:string,on:boolean)=>{
  if(on===held.has(key))return;
  if(on){await page.keyboard.down(key);held.add(key);}
  else{await page.keyboard.up(key);held.delete(key);}
 };
 const release=async()=>{for(const key of held)await hold(key,false);};
 let previous:{pitch:number;time:number}|undefined;
 const steerPitch=async(q:{w:number;x:number;y:number;z:number},time:number,target:number,damping:number,enabled:boolean)=>{
  const pitch=Math.asin(Math.max(-1,Math.min(1,2*(q.w*q.x-q.y*q.z))));
  const rate=previous?(pitch-previous.pitch)*1000/Math.max(16,time-previous.time):0;
  previous={pitch,time};
  const error=target-pitch-rate*damping;
  await hold('ArrowDown',enabled&&error>.05);
  await hold('ArrowUp',enabled&&error<-.05);
 };
 expect(await aircraft()).toMatchObject({plane:{grounded:true},scriptAir:false,playerAir:false});
 const seen=new Set<number>();
 let retracted=false,gearUp=false;
 await hold('KeyW',true);
 try{
  const deadline=Date.now()+75000;
  while(Date.now()<deadline){
   const sample=await aircraft(),{plane,time,checkpoint}=sample;
   if(!sample.control||!plane?.occupied)break;
   if(!retracted&&plane.position.y>=27){
    expect(sample).toMatchObject({plane:{grounded:false},scriptAir:true,playerAir:true});
    await page.keyboard.press('Digit2');retracted=true;
   }
   gearUp ||= plane.gearUp;
   if(checkpoint)seen.add(checkpoint.x);
   const target=checkpoint??{x:-383.79,y:2502.31,z:147.09};
   const distance=Math.hypot(target.x-plane.position.x,target.y+plane.position.z);
   const desired=Math.atan2(target.z+2-plane.position.y,Math.max(90,distance-130));
   const targetPitch=Math.max(-.34,Math.min(.48,desired+.06));
   await steerPitch(plane.rotation,time,targetPitch,.36,!plane.grounded||plane.airspeed>=24);
   await page.waitForTimeout(130);
  }
 }finally{await release();}
 expect(gearUp).toBe(true);
 expect(seen.size).toBe(3);
 const earned=await progress();
 expect(earned.score).toBeGreaterThanOrEqual(70);
 expect(earned).toMatchObject({unlocked:2,introduced:1,flyingSkill:60});
 await page.reload();await atAirstrip(page);
 expect(await progress()).toEqual(earned);
 await startSelectedLesson();
 expect(await aircraft()).toMatchObject({plane:{gearUp:true,grounded:false},scriptAir:true,playerAir:true});

 previous=undefined;
 let throttle=false,braking=false,seenApproach=false,landed=false;
 try{
  const deadline=Date.now()+65000;
  while(Date.now()<deadline){
   const sample=await aircraft(),{plane,time,checkpoint}=sample;
   if(!sample.control||!plane?.occupied)break;
   seenApproach ||= !!checkpoint;
   const approaching=!seenApproach||!!checkpoint;
   if(plane.grounded){
    expect(sample).toMatchObject({plane:{gearUp:false},scriptAir:false,playerAir:false});
    landed=true;
    braking ||= plane.position.x>289;
   }
   const target=approaching?(checkpoint??{x:-81.36,z:33.3}):{x:95,z:16.7};
   const desired=Math.atan2(target.z+2-plane.position.y,Math.max(75,target.x-plane.position.x-32));
   const lift=approaching?.12:plane.altitude<6&&plane.velocity.y< -4?.15:.01;
   const targetPitch=Math.max(-.29,Math.min(.21,desired+lift));
   await steerPitch(plane.rotation,time,targetPitch,.4,!plane.grounded);
   const approachSpeed=approaching?35:23;
   if(plane.grounded)throttle=!braking&&plane.airspeed<11;
   else if(plane.airspeed<approachSpeed-2)throttle=true;
   else if(plane.airspeed>approachSpeed+2)throttle=false;
   const brakingWithPedal=plane.grounded?(braking?plane.airspeed>3:plane.airspeed>13):!approaching&&plane.airspeed>27;
   await hold('KeyW',throttle);
   await hold('Space',plane.grounded&&braking);
   await hold('KeyS',brakingWithPedal);
   await page.waitForTimeout(130);
  }
 }finally{await release();}
 expect(landed).toBe(true);
 const landing=await progress();
 expect(landing.landingScore).toBeGreaterThanOrEqual(70);
 expect(landing).toMatchObject({score:earned.score,unlocked:4,flyingSkill:120});
 expect(errors).toEqual([]);
});

test('the final skydive graduation survives a reload and its contact marker launches DESERT6',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await seedAirstrip(page,{...airstripSave,flyingSkill:540,
  propertyOffers:undefined, // Older saves stored ownership before the airstrip offer counter was saved.
  flightSchool:{bestScores:[92,100,85,85,85,85,85,85,85,0],unlocked:12,selected:12,introduced:true,licenceNoticeShown:true}});
 await page.goto('/?area=verdant-meadows');await atAirstrip(page);
 await page.waitForFunction(()=>{
  const {active,globals}=(window as any).__game.missionForProfiling().runtime;
  return globals.getInt32(593*4,true)===4&&active.some(({thread}:any)=>thread.name==='DESERT');
 });
 await enterSchool(page);
 await page.waitForFunction(()=>!(window as any).__game.missionForProfiling().runtime.game.displayHud);
 await page.keyboard.down('Shift');
 try{await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.state().player.position.y>200&&g.missionForProfiling().playerControl;
 },undefined,{timeout:30000});}finally{await page.keyboard.up('Shift');}

 const flight=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  return {position:g.state().player.position,control:m.playerControl,
   score:r.globals.getInt32(1951*4,true),passed:r.game.missionPassedKey,
   deployed:r.missionLocals.getInt32(176*4,true)===1};
 });
 const held=new Set<string>();
 const hold=async(key:string,on:boolean)=>{
  if(on===held.has(key))return;
  if(on){await page.keyboard.down(key);held.add(key);}
  else{await page.keyboard.up(key);held.delete(key);}
 };
 let deploy=false;
 try{
  const deadline=Date.now()+90000;
  while(Date.now()<deadline){
   const sample=await flight();if(sample.passed==='DESERT5')break;
   const {position,control}=sample,remaining=position.x-177.28;
   await hold('KeyW',control&&position.y>16.6&&remaining>(deploy?1:45));
   await hold('KeyS',control&&deploy&&position.y>19&&remaining< -3);
   deploy ||= control&&position.y<246;
   await hold('ControlLeft',deploy&&!sample.deployed);
   await hold('Shift',sample.score>=70&&!control);
   await page.waitForTimeout(130);
  }
 }finally{for(const key of held)await hold(key,false);}

 const graduation=()=>page.evaluate(()=>{
  const {globals,game}=(window as any).__game.missionForProfiling().runtime;
  const marker=(address:number)=>{
   const trace=game.radar.traces[game.radar.index(globals.getUint32(address,true))];
   return trace&&{position:trace.position,sprite:trace.sprite,shortRange:trace.shortRange,display:trace.display};
  };
  return {stage:globals.getInt32(593*4,true),completed:globals.getInt32(87*4,true),stat:game.stats.get(331),
   school:marker(592*4),story:marker(581*4),skill:game.stats.get(223),score:globals.getInt32(1951*4,true)};
 });
 expect(await flight()).toMatchObject({passed:'DESERT5'});
 const earned=await graduation();
 expect(earned).toMatchObject({stage:5,completed:1,stat:1,skill:600,
  school:{sprite:36,shortRange:true,display:3},story:{sprite:5,shortRange:false,display:3}});
 expect(earned.score).toBeGreaterThanOrEqual(70);
 await page.waitForFunction(()=>{
  const mission=(window as any).__game.missionForProfiling();
  return mission.playerControl&&!mission.playerOnAMission();
 },undefined,{timeout:15000});
 const startNextMission=async()=>{
  const {position}=earned.story;
  await approachMarker(page,position.x,position.y,position.z+4);
  await page.waitForFunction(()=>{
   const mission=(window as any).__game.missionForProfiling();
   return mission.playerOnAMission()&&mission.runtime.active.some(({thread}:any)=>thread.name==='DESERT6');
  },undefined,{timeout:30000});
 };
 await startNextMission();
 await page.reload();await atAirstrip(page);
 expect(await graduation()).toEqual(earned);
 expect((await flight()).passed).toBeUndefined();
 await startNextMission();
 expect(errors).toEqual([]);
});
