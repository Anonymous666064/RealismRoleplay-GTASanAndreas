import {describe,expect,test} from 'vitest';
import {ScmThread,type ScmThreadHost,type ScmWorldCommands} from '../src/engine/ScmThread';
import {STAT_MISSIONS_PASSED,ScmGameState} from '../src/engine/ScmGameState';
import {CUTSCENE_NONE,TOTAL_SPECIAL_CHARACTERS} from '../src/engine/ScmCutscene';
import {scmOpcode} from '../src/engine/scmOpcodes';

function instruction(opcode:number,operands:readonly (readonly [number,number]|string)[]){
 const out:number[]=[opcode&0xff,opcode>>8&0xff];
 for(const operand of operands){
  if(typeof operand==='string'){out.push(14,operand.length,...[...operand].map(c=>c.charCodeAt(0)));continue;}
  const [type,value]=operand;
  const bytes=new Uint8Array(4),view=new DataView(bytes.buffer);
  if(type===1){view.setInt32(0,value,true);out.push(1,...bytes);}
  else {view.setUint16(0,value,true);out.push(type,bytes[0],bytes[1]);}
 }
 return out;
}
const int=(value:number)=>[1,value] as const;
function run(game:ScmGameState,world:Partial<ScmWorldCommands>,...instructions:number[][]){
 const space=new Uint8Array(2048);space.set(instructions.flat(),0);
 // CLEAR_CUTSCENE's DeleteCutsceneData puts the camera back and gives the player his pad back through the host.
 const host:ScmThreadHost={startScript(){},game,world:{fade(){},playerCameraState:()=>({inVehicle:false,enteringCar:false,exitingCar:false}),setPlayerControl(){},makePlayerSafe(){},...world} as ScmWorldCommands};
 const thread=new ScmThread(space,0,0,undefined,host);
 try{thread.run(0,16);}catch(error){if(!String(error).includes('watchdog'))throw error;}
 return thread;
}
const op=scmOpcode;

describe('the cutscene a script loads and runs',()=>{
 test('APPEND_TO_NEXT_CUTSCENE adds an object to the next cutscene loaded, lower-cased, and only to it',()=>{
  const game=new ScmGameState();
  run(game,{},instruction(op('APPEND_TO_NEXT_CUTSCENE'),['GFPIZ1','GFPIZ1']),instruction(op('APPEND_TO_NEXT_CUTSCENE'),['GANGRL3','GFRIEND']));
  expect(game.cutscene.objects).toEqual([]);
  run(game,{},instruction(op('LOAD_CUTSCENE'),['D8_ALT']));
  expect(game.cutscene.objects).toEqual([{object:'gfpiz1',anim:'gfpiz1'},{object:'gangrl3',anim:'gfriend'}]);
  expect(game.cutscene.appended).toEqual([]);
  run(game,{},instruction(op('CLEAR_CUTSCENE'),[]));
  run(game,{},instruction(op('LOAD_CUTSCENE'),['D8_ALT']));
  expect(game.cutscene.objects).toEqual([]);
 });
 test('the script’s own loop is load, wait, start, wait, clear',()=>{
  const game=new ScmGameState();const calls:string[]=[];
  const world={loadCutscene:(name:string)=>{calls.push('load '+name);},startCutscene:()=>{calls.push('start');},
   clearCutscene:()=>{calls.push('clear');}};
  run(game,world,instruction(op('LOAD_CUTSCENE'),['INTRO']));
  expect(game.cutscene.name).toBe('INTRO');
  expect(run(game,world,instruction(op('HAS_CUTSCENE_LOADED'),[])).condition).toBe(false);
  // Starting before the data is in does nothing at all.
  run(game,world,instruction(op('START_CUTSCENE'),[]));
  expect(game.cutscene.running).toBe(false);
  game.cutscene.loaded();
  expect(run(game,world,instruction(op('HAS_CUTSCENE_LOADED'),[])).condition).toBe(true);
  run(game,world,instruction(op('START_CUTSCENE'),[]));
  expect(game.cutscene.running).toBe(true);
  expect(run(game,world,instruction(op('HAS_CUTSCENE_FINISHED'),[])).condition).toBe(false);
  game.cutscene.finish();
  expect(run(game,world,instruction(op('HAS_CUTSCENE_FINISHED'),[])).condition).toBe(true);
  run(game,world,instruction(op('CLEAR_CUTSCENE'),[]));
  expect(game.cutscene).toMatchObject({name:undefined,status:CUTSCENE_NONE});
  expect(calls).toEqual(['load INTRO','start','clear']);
 });

 test('a loaded cutscene still counts as loaded once it is running or finished',()=>{
  const game=new ScmGameState();
  run(game,{},instruction(op('LOAD_CUTSCENE'),['A']));
  game.cutscene.loaded();game.cutscene.start();
  expect(run(game,{},instruction(op('HAS_CUTSCENE_LOADED'),[])).condition).toBe(true);
  game.cutscene.finish();
  expect(run(game,{},instruction(op('HAS_CUTSCENE_LOADED'),[])).condition).toBe(true);
 });

 test('INTRO can read a skip after clearing the cutscene, until the next load',()=>{
  const game=new ScmGameState();
  run(game,{},instruction(op('LOAD_CUTSCENE'),['PROLOG1']));
  game.cutscene.loaded();game.cutscene.start();game.cutscene.skip();
  expect(run(game,{},instruction(op('CLEAR_CUTSCENE'),[]),instruction(op('WAS_CUTSCENE_SKIPPED'),[])).condition).toBe(true);
  expect(run(game,{},instruction(op('LOAD_CUTSCENE'),['PROLOG3']),instruction(op('WAS_CUTSCENE_SKIPPED'),[])).condition).toBe(false);
 });

 test('the skip pair sets and clears the thread’s scene-skip label, and naming it skips nothing',()=>{
  const game=new ScmGameState();
  expect(run(game,{},instruction(op('SKIP_CUTSCENE_START_INTERNAL'),[int(0)])).sceneSkipIp).toBeUndefined();
  expect(run(game,{},instruction(op('SKIP_CUTSCENE_START_INTERNAL'),[int(1234)])).sceneSkipIp).toBe(1234);
  expect(game.cutscene.wasSkipped).toBe(false);
  expect(run(game,{},instruction(op('SKIP_CUTSCENE_START_INTERNAL'),[int(1)]),instruction(op('SKIP_CUTSCENE_END'),[])).sceneSkipIp).toBeUndefined();
 });

 test('with the label set, the skip button sends the thread there at once, out of its wait',()=>{
  const game=new ScmGameState();let pressed=false;
  // SKIP_CUTSCENE_START_INTERNAL 64; WAIT 10000 (at 12); … and at 64 a SET_VAR_INT 40 7.
  const space=new Uint8Array(2048);
  space.set([...instruction(op('SKIP_CUTSCENE_START_INTERNAL'),[int(64)]),...instruction(op('WAIT'),[int(10000)])],0);
  space.set(instruction(op('SET_VAR_INT'),[[2,40] as const,int(7)]),64);
  const thread=new ScmThread(space,0,0,undefined,{startScript(){},game,world:{fade(){},isCutsceneSkipButtonBeingPressed:()=>pressed} as ScmWorldCommands});
  thread.run(0,16);
  expect(new DataView(space.buffer).getInt32(40,true)).toBe(0);
  pressed=true;
  try{thread.run(50,4);}catch(error){if(!String(error).match(/watchdog|opcode|Unknown/))throw error;}
  expect(new DataView(space.buffer).getInt32(40,true)).toBe(7);
  expect(thread.sceneSkipIp).toBeUndefined();
 });
});

describe('the special characters and the mission reports',()=>{
 test('the script counts its slots from one',()=>{
  const game=new ScmGameState();
  run(game,{},instruction(op('LOAD_SPECIAL_CHARACTER'),[int(1),'CJ']));
  expect(game.specialCharacters.slots[0]).toBe('CJ');
  expect(game.specialCharacters.at(1)).toBe('CJ');
  run(game,{},instruction(op('UNLOAD_SPECIAL_CHARACTER'),[int(1)]));
  expect(game.specialCharacters.count).toBe(0);
  expect(()=>game.specialCharacters.at(0)).toThrow(/range/);
  expect(()=>game.specialCharacters.at(TOTAL_SPECIAL_CHARACTERS+1)).toThrow(/range/);
 });

 test('a name is visible while loading but HAS_SPECIAL_CHARACTER_LOADED waits for the read',async()=>{
  const game=new ScmGameState(),slots=game.specialCharacters;
  let finish!:()=>void;
  const pending=new Promise<void>(resolve=>{finish=resolve;});
  const released:number[]=[];
  slots.stream=(id,name)=>({id,retain:()=>pending,release:()=>released.push(id)});
  const ready=()=>run(game,{},instruction(op('HAS_SPECIAL_CHARACTER_LOADED'),[int(3)])).condition;
  const thread=run(game,{},instruction(op('LOAD_SPECIAL_CHARACTER'),[int(3),'ACTOR']));
  expect(slots.at(3)).toBe('ACTOR');
  expect(ready()).toBe(false);
  finish();
  await game.modelRequests.flushRequested();
  expect(ready()).toBe(true);
  game.modelRequests.releaseThread(thread);
  expect(released).toEqual([292]);
  expect(ready()).toBe(false);
  expect(slots.count).toBe(0);
 });

 test('a late completion for a previous occupant cannot publish a reassigned slot',async()=>{
  const game=new ScmGameState(),slots=game.specialCharacters,thread={};
  const finishes=new Map<string,()=>void>(),released:string[]=[];
  slots.stream=(id,name)=>({id,retain:()=>new Promise<void>(resolve=>finishes.set(name,resolve)),release:()=>released.push(name)});
  slots.load(10,'FIRST',thread);
  const old=game.modelRequests.flushRequested();
  await Promise.resolve();
  slots.load(10,'SECOND',thread);
  finishes.get('FIRST')!();
  await old;
  expect(released).toEqual(['FIRST']);
  expect(slots.at(10)).toBe('SECOND');
  expect(slots.loaded(10)).toBe(false);
  finishes.get('SECOND')!();
  await game.modelRequests.flushRequested();
  expect(slots.loaded(10)).toBe(true);
  slots.unload(10,thread);
  expect(released).toEqual(['FIRST','SECOND']);
  expect(slots.loaded(10)).toBe(false);
 });

 test('the last script using a shared slot releases its model',async()=>{
  const game=new ScmGameState(),slots=game.specialCharacters,a={},b={};
  let reads=0,releases=0;
  slots.stream=id=>({id,retain:async()=>{reads++;},release:()=>{releases++;}});
  slots.load(1,'actor',a);
  slots.load(1,'ACTOR',b);
  await game.modelRequests.flushRequested();
  expect(reads).toBe(1);
  slots.unload(1,a);
  expect(slots.loaded(1)).toBe(true);
  expect(releases).toBe(0);
  game.modelRequests.releaseThread(b);
  expect(releases).toBe(1);
  expect(slots.loaded(1)).toBe(false);
 });

 test('the mission reports are kept',()=>{
  const game=new ScmGameState();
  game.stats.set(176,4);game.stats.set(177,10);
  run(game,{},instruction(op('MISSION_HAS_FINISHED'),[]),
   instruction(op('REGISTER_MISSION_PASSED'),['INTRO1']));
  expect(game.missionFinished).toBe(true);
  expect(game.missionPassedKey).toBe('INTRO1');
  // Passing counts in STAT_MISSIONS_PASSED and keeps the time; an odd job passes the same way, with no name.
  expect(game.stats.get(STAT_MISSIONS_PASSED)).toBe(1);
  expect(game.lastMissionPassedTime).toBe(0);
  expect([game.stats.get(176),game.stats.get(177)]).toEqual([0,14]);
  game.stats.set(176,2);
  run(game,{},instruction(op('REGISTER_ODDJOB_MISSION_PASSED'),[]));
  expect(game.stats.get(STAT_MISSIONS_PASSED)).toBe(2);
  expect(game.missionPassedKey).toBe('INTRO1');
  expect([game.stats.get(176),game.stats.get(177)]).toEqual([0,16]);
 });
});

test('a cutscene holds the car and ped densities at 0 from LOAD_CUTSCENE until CLEAR_CUTSCENE puts them back',()=>{
 const game=new ScmGameState();game.carDensityMultiplier=.5;game.pedDensityMultiplier=.7;
 run(game,{},instruction(op('LOAD_CUTSCENE'),['INTRO1A']));
 expect([game.carDensityMultiplier,game.pedDensityMultiplier]).toEqual([0,0]);
 run(game,{},instruction(op('CLEAR_CUTSCENE'),[]));
 expect([game.carDensityMultiplier,game.pedDensityMultiplier]).toEqual([.5,.7]);
 expect(game.cutscene.status).toBe(CUTSCENE_NONE);
 // DeleteCutsceneData with nothing loaded leaves them as they are.
 game.carDensityMultiplier=0;run(game,{},instruction(op('CLEAR_CUTSCENE'),[]));expect(game.carDensityMultiplier).toBe(0);
});

test('CLEAR_CUTSCENE gives the player his pad back, the camera by a jump cut and the widescreen off (SWEET3 after SWEET2B)',()=>{
 const game=new ScmGameState();const calls:string[]=[];
 const world={setPlayerControl:(player:number,on:boolean)=>{calls.push(`control ${player} ${on}`);},makePlayerSafe:(player:number,safe:boolean,radius:number)=>{calls.push(`safe ${player} ${safe} ${radius}`);}};
 run(game,world,instruction(op('SWITCH_WIDESCREEN'),[int(1)]),instruction(op('SET_PLAYER_CONTROL'),[int(0),int(0)]));
 run(game,world,instruction(op('MAKE_PLAYER_SAFE_FOR_CUTSCENE'),[int(0)]),instruction(op('LOAD_CUTSCENE'),['SWEET2B']));
 expect([game.pads.playerSafe[0],game.pads.safeForCutscene[0],game.playerInfo.cutsceneProcessing,game.widescreenOn]).toEqual([true,true,true,true]);
 calls.length=0;
 run(game,world,instruction(op('CLEAR_CUTSCENE'),[]));
 expect([game.pads.playerSafe[0],game.pads.safeForCutscene[0],game.playerInfo.cutsceneProcessing,game.widescreenOn]).toEqual([false,false,false,false]);
 expect([game.playerInfo.canBeDamaged,game.playerInfo.everybodyBackOff]).toEqual([true,false]);
 expect(game.camera.restoreByJumpCut).toBe(true);
 expect(calls).toEqual(['control 0 true','safe 0 false 10000']);
 // With nothing loaded DeleteCutsceneData returns at once: the pad stays as the script left it.
 run(game,world,instruction(op('SET_PLAYER_CONTROL'),[int(0),int(0)]),instruction(op('CLEAR_CUTSCENE'),[]));
 expect(game.pads.playerSafe[0]).toBe(true);
});

test.each([false,true])('a direct Skip poll offers one frame of input, respecting AND, OR and negation with button %s',pressed=>{
 const world={isCutsceneSkipButtonBeingPressed:()=>pressed};
 const wait=instruction(1,[int(10)]);
 const poll=instruction(op('IS_SKIP_CUTSCENE_BUTTON_PRESSED'),[]);
 const direct=run(new ScmGameState(),world,instruction(0xd6,[int(0)]),poll,wait);
 expect(direct.condition).toBe(pressed);
 expect(direct.offersSceneSkip).toBe(true);
 expect(direct.run(1)).toBe('waiting');
 expect(direct.offersSceneSkip).toBe(false);
 for(const and of [true,false])for(const before of [true,false])for(const after of [true,false]){
  const guard=(value:boolean)=>instruction(value?197:198,[]);
  const thread=run(new ScmGameState(),world,instruction(0xd6,[int(and?2:22)]),guard(before),
   instruction(0x8000|op('IS_SKIP_CUTSCENE_BUTTON_PRESSED'),[]),guard(after),wait);
  expect(thread.condition).toBe(and?before&&!pressed&&after:before||!pressed||after);
  expect(thread.offersSceneSkip).toBe(and?before&&after:!before&&!after);
 }
});

test('clearing a loaded scene drops its dialogue and big messages but keeps the brief history',()=>{
 const game=new ScmGameState();
 run(game,{},instruction(op('LOAD_CUTSCENE'),['PROLOG1']));
 game.messages.addMessageJump('LINE1',3000,1,true,0);
 game.messages.addBigMessage2('TITLE',3000,1,true,0);
 run(game,{},instruction(op('CLEAR_CUTSCENE'),[]));
 expect(game.messages.briefs[0]).toBeUndefined();
 expect(game.messages.big[1][0]).toBeUndefined();
 expect(game.messages.previousBriefs[0]?.key).toBe('LINE1');
 game.messages.addMessageJump('NEXT',1000,1,true,0);
 run(game,{},instruction(op('CLEAR_CUTSCENE'),[]));
 expect(game.messages.briefs[0]?.key).toBe('NEXT');
});

test('playback evidence survives same-tick clear, replacement, skip and host fallback',()=>{
 const scene=new ScmGameState().cutscene,events:string[]=[];
 scene.onPlayback=({name,outcome})=>events.push(name+'/'+outcome);
 scene.load('a');scene.loaded();scene.start();scene.finish();scene.finish();scene.clear();
 scene.load('b');scene.loaded();scene.start();scene.skip();scene.clear();
 scene.load('c');scene.load('d');scene.playbackFailed('unavailable');scene.loaded();
 scene.start();scene.playbackFailed('start-failed');scene.finish();scene.clear();
 scene.load('e');scene.loaded();scene.start();scene.clear();
 expect(events).toEqual(['a/finished','b/skipped','c/interrupted','d/unavailable','e/interrupted']);
});
