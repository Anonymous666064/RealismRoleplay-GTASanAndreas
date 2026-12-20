import {expect,test,type Page} from '@playwright/test';
import type {ScmCheckpoint} from '../../src/engine/ScmCheckpoints';
import type {WorldPlane} from '../../src/simulation/WorldPlane';

type Aircraft=ReturnType<WorldPlane['snapshot']>;
const progressKey='web-gta.progress.v1';

async function boardRustler(page:Page){
 await page.addInitScript(key=>{
  if(localStorage.getItem(key))return;
  localStorage.setItem(key,JSON.stringify({version:1,cityUnlocked:3,ownedProperties:[['3411,20245',80000]],
   savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:720},flyingSkill:600,
   flightSchool:{bestScores:Array(10).fill(85),unlocked:12,selected:12,introduced:true,licenceNoticeShown:true},
   flightSchoolStory:{stage:5,hasStoryMarker:true}}));
 },progressKey);
 await page.goto('/?area=verdant-meadows');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g?.state(),m=g?.missionForProfiling();
  return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&Math.abs(s.player.position.x-429)<2&&
   m?.runtime.active.some(({thread}:any)=>thread.name==='DESERT')&&!m.playerOnAMission();
 },undefined,{timeout:30000});
 await page.evaluate(()=>{
  const g=(window as any).__game,x=327.448,y=2530.095,z=g.groundAt(x,-y,19.81);
  if(z===null)throw new Error('The mission marker has no supporting ground.');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,z);
 });
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.cutscene.running);
 await page.keyboard.press('Enter',{delay:150});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const plane=m.vehicles.entity(r.missionLocals.getInt32(125*4,true));
  return plane?.modelId===476&&plane.grounded&&m.playerControl&&!r.game.cutscene.running&&g.state().player.grounded;
 });
 await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const {x,y,z}=m.vehicles.entity(r.missionLocals.getInt32(125*4,true)).body.translation();
  const ground=g.groundAt(x+2.5,z,y+.5);
  if(ground===null)throw new Error('The Rustler has no supporting ground.');
  r.world.setPedCoordinatesNoOffset(1,x+2.5,-z,ground);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,p=g.fleet()?.nearestPlane(true),s=g.state();
  // The staged position can touch the wing. Use the aircraft's actual boarding check.
  return p?.modelId===476&&p.distance()<3.5&&p.enterCheck()===''&&!s.terrainHold;
 });
 await page.keyboard.press('KeyF',{delay:130});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.fleet()?.occupiedPlane?.modelId===476&&g.missionForProfiling().runtime.game.checkpoints.count===1;
 },undefined,{timeout:15000});
}

const flight=(page:Page)=>page.evaluate(()=>{
 const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
 const plane=m.vehicles.entity(r.missionLocals.getInt32(125*4,true));
 const checkpoint=r.game.checkpoints.all[0] as ScmCheckpoint|undefined;
 return {plane:plane?.snapshot() as Aircraft|undefined,checkpoint,control:m.playerControl as boolean,
  time:g.gameTimeMs() as number,visibility:r.globals.getInt32(7497*4,true),timer:r.globals.getInt32(7499*4,true)};
});

// Place the occupied plane before the segment being exercised. The script still owns the radar, checkpoints and rewards.
async function positionRustler(page:Page,x:number,y:number,z:number,heading:number){
 await page.evaluate(({x,y,z,heading})=>{
  const {world,missionLocals}=(window as any).__game.missionForProfiling().runtime,id=missionLocals.getInt32(125*4,true);
  world.freezeVehiclePosition(id,true);
  world.setCarCoordinatesNoOffset(id,x,y,z);
  world.setVehicleHeading(id,heading);
 },{x,y,z,heading});
 await page.waitForFunction(({x,y})=>{
  const s=(window as any).__game.state(),region=s.following?.region;
  return region&&!s.terrainHold&&Math.hypot(region.x-x,region.y-y)<90&&Math.hypot(s.player.position.x-x,s.player.position.z+y)<5;
 },{x,y},{timeout:30000});
}
const releaseRustler=(page:Page,speed:number)=>page.evaluate(speed=>{
 const {world,missionLocals}=(window as any).__game.missionForProfiling().runtime,id=missionLocals.getInt32(125*4,true);
 world.freezeVehiclePosition(id,false);
 world.setVehicleForwardSpeed(id,speed);
},speed);

test('N.O.E. raises the pursuer landing gear when the radar fills',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await boardRustler(page);
 expect((await flight(page)).visibility).toBe(0);
 await positionRustler(page,220,2502.31,145,90);
 await page.waitForFunction(()=>{
  const m=(window as any).__game.missionForProfiling(),{missionLocals,globals}=m.runtime;
  const jet=[126,127].map(i=>m.vehicles.entity(missionLocals.getInt32(i*4,true))).find(p=>p?.modelId===520&&p.gearUp);
  return globals.getInt32(7497*4,true)===100&&jet;
 },undefined,{timeout:30000});
 const pursuit=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),{missionLocals}=m.runtime;
  const jet=[126,127].map(i=>m.vehicles.entity(missionLocals.getInt32(i*4,true))).find(p=>p?.modelId===520&&p.gearUp);
  return {mission:jet?.planePilot?.mission,gearStatus:jet?.gearStatus,wheels:jet?.wheels.map((wheel:any)=>wheel.isEnabled()),failed:m.gaveUp};
 });
 expect(pursuit).toMatchObject({mission:35,gearStatus:1,failed:[]});
 expect(pursuit.wheels.length).toBeGreaterThan(0);
 expect(pursuit.wheels).not.toContain(true);
 expect(errors).toEqual([]);
});

const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const pitchOf=({x,y,z,w}:Aircraft['rotation'])=>Math.asin(clamp(2*(w*x-y*z),-1,1));

test('N.O.E. releases its cargo and pays once the Rustler stops on the home runway',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await boardRustler(page);
 const initial=await flight(page),gate=initial.checkpoint?.position;
 expect(initial.checkpoint).toMatchObject({type:3,radius:25});
 expect(initial.timer).toBeGreaterThan(590000);
 expect(gate?.x).toBeCloseTo(-2135.5896);expect(gate?.y).toBeCloseTo(-2488.4541);expect(gate?.z).toBeCloseTo(55.895);
 if(!gate)throw new Error('The cargo checkpoint is missing.');

 const held=new Set<string>();
 const hold=async(key:string,on:boolean)=>{
  if(on===held.has(key))return;
  if(on){await page.keyboard.down(key);held.add(key);}
  else{await page.keyboard.up(key);held.delete(key);}
 };
 const release=async()=>{for(const key of held)await hold(key,false);};
 await positionRustler(page,gate.x,gate.y-62,gate.z+12,0);
 // Give the script time to detect the climb and arm the cargo gate before the plane crosses it.
 await page.waitForFunction(()=>{
  const {missionLocals}=(window as any).__game.missionForProfiling().runtime;
  return missionLocals.getInt32(35*4,true)===2;
 },undefined,{timeout:15000});
 await releaseRustler(page,34);
 await hold('KeyW',true);
 try{
  const until=Date.now()+18000;
  while(Date.now()<until){
   const {plane,checkpoint}=await flight(page);
   if(!plane?.occupied||!checkpoint)break;
   const pitch=pitchOf(plane.rotation),target=clamp((gate.z-plane.position.y)*.018-.04,-.17,.18);
   await hold('ArrowUp',pitch>target+.045);await hold('ArrowDown',pitch<target-.045);
   await page.waitForTimeout(120);
  }
 }finally{await release();}
 expect((await flight(page)).checkpoint).toBeUndefined();
 await page.waitForFunction(()=>{
  const {missionLocals,game}=(window as any).__game.missionForProfiling().runtime;
  const handle=missionLocals.getUint32(132*4,true),trace=game.radar.traces[game.radar.index(handle)];
  return missionLocals.getInt32(34*4,true)>=3&&missionLocals.getInt32(172*4,true)===1&&trace?.position.y>2478&&trace.position.y<2526;
 },undefined,{timeout:15000});

 await positionRustler(page,-37,2502.31,33,270);
 // The long flights ordinarily let the briefing finish before the script prepares the landing conversation.
 await page.waitForFunction(()=>{
  const {missionLocals}=(window as any).__game.missionForProfiling().runtime;
  return missionLocals.getInt32(80*4,true)===4||!!(missionLocals.getInt32(85*4,true)&(1<<4));
 },undefined,{timeout:60000});
 await releaseRustler(page,30);
 let previous:{pitch:number;time:number}|undefined,landed=false;
 try{
  const until=Date.now()+35000;
  while(Date.now()<until){
   const {plane,control,time}=await flight(page);
   if(!plane?.occupied||!control)break;
   landed||=plane.grounded;
   const pitch=pitchOf(plane.rotation),desired=Math.atan2(18.7-plane.position.y,Math.max(65,85-plane.position.x));
   const target=clamp(desired+(plane.altitude<6&&plane.velocity.y<-4?.16:.025),-.19,.19);
   const rate=previous?(pitch-previous.pitch)*1000/Math.max(16,time-previous.time):0;
   previous={pitch,time};
   const error=target-pitch-rate*.4;
   await hold('ArrowDown',!plane.grounded&&error>.05);await hold('ArrowUp',!plane.grounded&&error<-.05);
   await hold('KeyW',!plane.grounded&&plane.airspeed<22);
   await hold('Space',plane.grounded);
   await hold('KeyS',plane.airspeed>(plane.grounded?3:27));
   await page.waitForTimeout(130);
  }
 }finally{await release();}
 expect(landed).toBe(true);
 // The script holds the controls while the final radio conversation plays.
 await page.waitForFunction(()=>{
  const m=(window as any).__game.missionForProfiling();
  return m.runtime.game.missionPassedKey==='DESERT6'&&m.playerControl&&!m.playerOnAMission();
 },undefined,{timeout:30000});
 const outcome=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{globals,game}=m.runtime;
  return {stage:globals.getInt32(593*4,true),money:g.sim.money,ambientPlanes:game.ambientPlanes,militaryZonesDisabled:game.militaryZonesDisabled,
   clockEnabled:game.onscreenTimer.clock.enabled,failed:m.gaveUp,skipped:[...m.skipped.values()].filter((entry:any)=>entry.thread==='DESERT6')};
 });
 expect(outcome).toEqual({stage:6,money:15000,ambientPlanes:true,militaryZonesDisabled:false,clockEnabled:false,failed:[],skipped:[]});
 await page.waitForFunction(key=>{
  const saved=JSON.parse(localStorage.getItem(key)??'null');
  return saved?.flightSchoolStory?.stage===6&&saved.money===15000;
 },progressKey,{timeout:15000});
 expect(errors).toEqual([]);
});
