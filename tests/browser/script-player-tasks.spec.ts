import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** A script's tasks on CJ's own ped: TASK_GO_STRAIGHT_TO_COORD walks him to the mark and TASK_ACHIEVE_HEADING turns
 * him, with GET_SCRIPT_TASK_STATUS following each. */
test('the script walks the player to a point and turns him',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const GO=0x05d3,HEADING=0x05d4;
 const status=(opcode:number)=>page.evaluate((opcode:number)=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(1,opcode),opcode);
 const start=await page.evaluate(()=>{const p=(window as any).__game.state().player.position;return {x:p.x,z:p.z};});
 const target={x:start.x+4,z:start.z};
 // Read in the same evaluate: the next Process makes it TASK_ASSOCIATED, and a frame may run between two evaluates.
 expect(await page.evaluate(({target,opcode})=>{const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(1,{kind:'goStraightToCoord',x:target.x,y:-target.z,z:-100,speed:4,time:-1},opcode);return w.scriptTaskStatus(1,opcode);},{target,opcode:GO})).toBe(0);
 await expect.poll(()=>status(GO),{timeout:30000}).toBe(7);
 const arrived=await page.evaluate(()=>{const p=(window as any).__game.state().player.position;return {x:p.x,z:p.z};});
 expect(Math.hypot(arrived.x-target.x,arrived.z-target.z)).toBeLessThan(.7);
 // Script heading 90 is west: the renderer's yaw of 90 degrees plus half a turn.
 await page.evaluate((opcode:number)=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(1,{kind:'achieveHeading',heading:90},opcode),HEADING);
 await expect.poll(()=>status(HEADING),{timeout:20000}).toBe(7);
 const heading=await page.evaluate(()=>(window as any).__game.state().player.heading);
 const want=Math.PI/2+Math.PI,off=Math.abs(Math.atan2(Math.sin(heading-want),Math.cos(heading-want)));
 expect(off).toBeLessThan(.25);
 // TASK_USE_MOBILE_PHONE: PHONE_IN, then PHONE_TALK looped with the phone in his hand; FALSE puts it away.
 const PHONE=0x0729;
 await page.evaluate((opcode:number)=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(1,{kind:'useMobilePhone',start:true},opcode),PHONE);
 const reaction=()=>page.evaluate(()=>(window as any).__game.state().nativeCharacter?.reaction??null);
 await expect.poll(reaction,{timeout:30000}).toBe('phone:phone_talk');
 await page.evaluate((opcode:number)=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(1,{kind:'useMobilePhone',start:false},opcode),PHONE);
 await expect.poll(reaction,{timeout:30000}).toBe(null);
 expect(errors).toEqual([]);
});

test('CJ can jump and climb on script orders while player controls are disabled',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await endStoryMission(page);
 const jump=0x05bc,climb=0x078f;
 const status=(opcode:number)=>page.evaluate(opcode=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(1,opcode),opcode);
 await page.evaluate(opcode=>{
  const m=(window as any).__game.missionForProfiling();
  m.playerControl=false;
  m.runtime.world.givePedScriptedTask(1,{kind:'jump',state:false},opcode);
 },jump);
 await page.waitForFunction(()=>{const s=(window as any).__game.sim;return s.jumpLaunched&&!s.player.grounded&&s.player.verticalSpeed>0;},undefined,{timeout:12000});
 await expect.poll(()=>status(jump),{timeout:12000}).toBe(7);
 await page.waitForFunction(()=>!!(window as any).__game.sim.climbDurations,undefined,{timeout:30000});
 const before=await page.evaluate(opcode=>{
  const g=(window as any).__game,s=g.sim,R=g.RAPIER,w=g.missionForProfiling().runtime.world;
  const {x,y,z}=s.player.position;
  const wall=s.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x,y+1.5,z+1.2));
  s.world.createCollider(R.ColliderDesc.cuboid(2,1.5,.6),wall);
  w.setCharHeading(1,180);
  w.givePedScriptedTask(1,{kind:'climb',flag:true},opcode);
  return s.climbsFinished;
 },climb);
 await page.waitForFunction(()=>(window as any).__game.sim.climb?.force===true,undefined,{timeout:12000});
 await expect.poll(()=>status(climb),{timeout:12000}).toBe(7);
 expect(await page.evaluate(()=>(window as any).__game.sim.climbsFinished)).toBe(before+1);
 expect(errors).toEqual([]);
});

test('a scripted interaction aligns the player before reporting arrival',async({page},testInfo)=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await endStoryMission(page);
 const fixture=await page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),world=mission.runtime.world;
  const position=world.pedPosition(1),target={...position,x:position.x+.4};
  const sequence=mission.runtime.game.sequences.open();
  mission.runtime.game.sequences.addTaskToActiveSequence({kind:'standStill',time:2000});
  mission.runtime.game.sequences.close(sequence);
  const attractor=world.addAttractor(target.x,target.y,target.z,90,0,sequence);
  world.setCharHeading(1,180);
  world.taskUseAttractor(1,attractor);
  const progress=world.pedSequenceProgress(1);
  const sequences=mission.runtime.game.sequences,replacementAction=sequences.open();
  sequences.addTaskToActiveSequence({kind:'standStill',time:4000});sequences.close(replacementAction);
  world.clearAttractor(attractor);
  const replacement=world.addAttractor(target.x+5,target.y,target.z,0,0,replacementAction);
  return {attractor:replacement,target,progress,arrived:world.pedIsAtScriptedAttractor(1,replacement)};
 });
 expect(fixture.progress).toBe(0);
 expect(fixture.arrived).toBe(false);
 const aligned=await page.waitForFunction(({attractor,target})=>{
  const game=(window as any).__game,world=game.missionForProfiling().runtime.world;
  if(!world.pedIsAtScriptedAttractor(1,attractor))return;
  const p=world.pedPosition(1),heading=game.state().player.heading;
  return {offset:Math.hypot(p.x-target.x,p.y-target.y),headingError:Math.abs(Math.atan2(Math.sin(heading-1.5*Math.PI),Math.cos(heading-1.5*Math.PI))),at:game.gameTimeMs()};
 },fixture,{timeout:10000});
 const arrival=await aligned.jsonValue();
 expect(arrival?.offset).toBeLessThan(.1);
 expect(arrival?.headingError).toBeLessThan(.11);
 await page.screenshot({path:testInfo.outputPath('player-attractor-aligned.png')});
 const action=await page.waitForFunction(({attractor,until})=>{
  const game=(window as any).__game;
  if(game.gameTimeMs()>=until)return {active:game.missionForProfiling().runtime.world.pedIsAtScriptedAttractor(1,attractor)};
 },{attractor:fixture.attractor,until:(arrival?.at??0)+2300});
 expect(await action.jsonValue()).toEqual({active:true});
 await page.evaluate(attractor=>{
  const world=(window as any).__game.missionForProfiling().runtime.world;
  world.clearPedTasks(1);world.clearAttractor(attractor);
 },fixture.attractor);
 expect(errors).toEqual([]);
});
