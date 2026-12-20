import {describe,expect,test} from 'vitest';
import {ScmThread,type ScmThreadHost,type ScmWorldCommands} from '../src/engine/ScmThread';
import {ScmGameState} from '../src/engine/ScmGameState';
import {AUDIO_LOADED,AUDIO_LOADING,AUDIO_NOT_LOADED,MISSION_AUDIO_COUNT} from '../src/engine/ScmMissionAudio';
import {scmOpcode} from '../src/engine/scmOpcodes';

function instruction(opcode:number,values:number[],floats=false){
 const out:number[]=[opcode&0xff,opcode>>8&0xff];
 for(const value of values){
  const bytes=new Uint8Array(4),view=new DataView(bytes.buffer);
  if(floats){view.setFloat32(0,value,true);out.push(6,...bytes);}
  else {view.setInt32(0,value,true);out.push(1,...bytes);}
 }
 return out;
}
function run(game:ScmGameState,world:Partial<ScmWorldCommands>,...instructions:number[][]){
 const space=new Uint8Array(1024);space.set(instructions.flat(),0);
 const host:ScmThreadHost={startScript(){},game,world:{fade(){},...world} as ScmWorldCommands};
 const thread=new ScmThread(space,0,0,undefined,host);
 try{thread.run(0,32);}catch(error){if(!String(error).includes('watchdog'))throw error;}
 return thread;
}
const op=scmOpcode;

describe('the mission audio a script loads and plays',()=>{
 test('a slot the script numbers one is the engine’s first, and an empty slot reads as minus one',()=>{
  const game=new ScmGameState();
  expect(game.missionAudio.slots[0]).toMatchObject({audioEvent:-1,bankId:-1,bankSlotId:-1,loadingStatus:AUDIO_NOT_LOADED});
  const asked:number[][]=[];
  run(game,{loadMissionAudio:(slot,sample)=>{asked.push([slot,sample]);}},instruction(op('LOAD_MISSION_AUDIO'),[1,3045]));
  expect(game.missionAudio.slots[0]).toMatchObject({audioEvent:3045,loadingStatus:AUDIO_LOADING});
  expect(game.missionAudio.slots[1].audioEvent).toBe(-1);
  expect(asked).toEqual([[1,3045]]);
 });

 test('the script waits for the slot, plays it, waits again and clears it',()=>{
  const game=new ScmGameState();const played:number[]=[],cleared:number[]=[];
  const world={playMissionAudio:(slot:number)=>{played.push(slot);},clearMissionAudio:(slot:number)=>{cleared.push(slot);}};
  run(game,world,instruction(op('LOAD_MISSION_AUDIO'),[2,101]));
  expect(run(game,world,instruction(op('HAS_MISSION_AUDIO_LOADED'),[2])).condition).toBe(false);
  // Playing a slot that is not ready does nothing, which an unloaded sample has nothing to do.
  run(game,world,instruction(op('PLAY_MISSION_AUDIO'),[2]));
  expect(played).toEqual([]);
  game.missionAudio.loaded(2,7,3);
  expect(run(game,world,instruction(op('HAS_MISSION_AUDIO_LOADED'),[2])).condition).toBe(true);
  expect(game.missionAudio.slots[1]).toMatchObject({loadingStatus:AUDIO_LOADED,bankId:7,bankSlotId:3});
  run(game,world,instruction(op('PLAY_MISSION_AUDIO'),[2]));
  expect(played).toEqual([2]);
  expect(run(game,world,instruction(op('IS_MISSION_AUDIO_PLAYING'),[])).condition).toBe(true);
  expect(run(game,world,instruction(op('HAS_MISSION_AUDIO_FINISHED'),[2])).condition).toBe(false);
  game.missionAudio.finish(2);
  expect(run(game,world,instruction(op('HAS_MISSION_AUDIO_FINISHED'),[2])).condition).toBe(true);
  expect(run(game,world,instruction(op('IS_MISSION_AUDIO_PLAYING'),[])).condition).toBe(false);
  run(game,world,instruction(op('CLEAR_MISSION_AUDIO'),[2]));
  expect(cleared).toEqual([2]);
  expect(game.missionAudio.slots[1]).toMatchObject({audioEvent:-1,bankId:-1,loadingStatus:AUDIO_NOT_LOADED,playing:false});
 });

 test('the loading question asks about all four slots at once, having no slot operand of its own',()=>{
  const game=new ScmGameState();
  expect(run(game,{},instruction(op('IS_MISSION_AUDIO_LOADING'),[])).condition).toBe(false);
  run(game,{},instruction(op('LOAD_MISSION_AUDIO'),[4,9]));
  expect(run(game,{},instruction(op('IS_MISSION_AUDIO_LOADING'),[])).condition).toBe(true);
  game.missionAudio.loaded(4);
  expect(run(game,{},instruction(op('IS_MISSION_AUDIO_LOADING'),[])).condition).toBe(false);
  expect(game.missionAudio.loadedCount).toBe(1);
 });

 test('a slot outside the four is refused, and so is slot zero',()=>{
  const game=new ScmGameState();
  expect(()=>game.missionAudio.preload(0,1)).toThrow(/range/);
  expect(()=>game.missionAudio.preload(MISSION_AUDIO_COUNT+1,1)).toThrow(/range/);
  game.missionAudio.preload(MISSION_AUDIO_COUNT,1);
  expect(game.missionAudio.slots[MISSION_AUDIO_COUNT-1].audioEvent).toBe(1);
 });

 test('a command naming no slot does nothing and reads as loaded and finished (iOS slot calls)',()=>{
  // HOODS5 clears its speaker's slot (351@) before it has set one: the thread must run on, not give up.
  const game=new ScmGameState();const told:string[]=[];
  const world={loadMissionAudio:()=>{told.push('load');},playMissionAudio:()=>{told.push('play');},clearMissionAudio:()=>{told.push('clear');}};
  game.missionAudio.preload(1,77);
  for(const slot of [0,5,-1]){
   run(game,world,instruction(op('LOAD_MISSION_AUDIO'),[slot,3045]));
   run(game,world,instruction(op('PLAY_MISSION_AUDIO'),[slot]));
   run(game,world,instruction(op('CLEAR_MISSION_AUDIO'),[slot]));
   expect(run(game,world,instruction(op('HAS_MISSION_AUDIO_LOADED'),[slot])).condition).toBe(true);
   expect(run(game,world,instruction(op('HAS_MISSION_AUDIO_FINISHED'),[slot])).condition).toBe(true);
  }
  expect(told).toEqual([]);
  expect(game.missionAudio.slots.map(slot=>slot.audioEvent)).toEqual([77,-1,-1,-1]);
  // The engine takes the operand less one as a byte, so 257 is the first slot again.
  run(game,world,instruction(op('CLEAR_MISSION_AUDIO'),[257]));
  expect(told).toEqual(['clear']);
  expect(game.missionAudio.slots[0].audioEvent).toBe(-1);
 });

 test('a slot follows a point or an entity, and each replaces the other',()=>{
  const game=new ScmGameState();
  // The slot is an integer and the point is three floats.
  const slotBytes=new Uint8Array(4);new DataView(slotBytes.buffer).setInt32(0,1,true);
  run(game,{},[...instruction(op('SET_MISSION_AUDIO_POSITION'),[]),1,...slotBytes,
   ...instruction(0,[10,20,30],true).slice(2)]);
  expect(game.missionAudio.slots[0]).toMatchObject({position:{x:10,y:20,z:30},entity:undefined});
  run(game,{},instruction(op('ATTACH_MISSION_AUDIO_TO_CHAR'),[1,44]));
  expect(game.missionAudio.slots[0]).toMatchObject({entity:{kind:'ped',handle:44},position:undefined});
  run(game,{},instruction(op('ATTACH_MISSION_AUDIO_TO_CAR'),[1,55]));
  expect(game.missionAudio.slots[0].entity).toEqual({kind:'vehicle',handle:55});
  run(game,{},instruction(op('ATTACH_MISSION_AUDIO_TO_OBJECT'),[1,66]));
  expect(game.missionAudio.slots[0].entity).toEqual({kind:'object',handle:66});
 });

 test('the report commands name no slot and record the event where the script asked',()=>{
  const game=new ScmGameState();
  run(game,{},instruction(op('REPORT_MISSION_AUDIO_EVENT_AT_CHAR'),[7,1234]),
   instruction(op('REPORT_MISSION_AUDIO_EVENT_AT_CAR'),[8,1235]),
   instruction(op('REPORT_MISSION_AUDIO_EVENT_AT_OBJECT'),[9,1236]));
  expect(game.missionAudio.reported).toEqual([
   {audioEvent:1234,at:{kind:'ped',handle:7}},
   {audioEvent:1235,at:{kind:'vehicle',handle:8}},
   {audioEvent:1236,at:{kind:'object',handle:9}},
  ]);
  // The position form takes its point first and the event last.
  const game2=new ScmGameState();
  const bytes=[...instruction(op('REPORT_MISSION_AUDIO_EVENT_AT_POSITION'),[1,2,3],true)];
  const event=new Uint8Array(4);new DataView(event.buffer).setInt32(0,99,true);
  bytes.push(1,...event);
  run(game2,{},bytes);
  expect(game2.missionAudio.reported).toEqual([{audioEvent:99,at:{x:1,y:2,z:3}}]);
  expect(game2.missionAudio.slots.every(slot=>slot.audioEvent===-1)).toBe(true);
 });
});

test('ADD_ONE_OFF_SOUND reports its script event at its point, and only the latest reports are kept',async()=>{
 const {ScmMissionAudio,REPORTS_KEPT}=await import('../src/engine/ScmMissionAudio');
 const audio=new ScmMissionAudio();
 for(let i=0;i<REPORTS_KEPT+10;i++)audio.report(1000+i,{x:i,y:0,z:0});
 expect(audio.reported).toHaveLength(REPORTS_KEPT);expect(audio.reported[0].audioEvent).toBe(1010);
});

test('the audio service streams a sample in by the next frame and runs a played one out after its length',async()=>{
 const {ScmMissionAudio,AUDIO_LOADING,speechLengthMs,DEFAULT_SAMPLE_MS}=await import('../src/engine/ScmMissionAudio');
 const audio=new ScmMissionAudio();
 audio.preload(2,20015);expect(audio.slots[1].loadingStatus).toBe(AUDIO_LOADING);expect(audio.hasLoaded(2)).toBe(false);
 audio.service(33);expect(audio.hasLoaded(2)).toBe(true);
 // Loaded and not played: nothing plays in the slot, so it is finished (IsMissionAudioSampleFinished).
 expect(audio.hasFinished(2)).toBe(true);
 expect(audio.play(2,1000)).toBe(true);expect(audio.anyPlaying).toBe(true);
 audio.service(600);expect(audio.hasFinished(2)).toBe(false);
 audio.service(400);expect(audio.hasFinished(2)).toBe(true);expect(audio.anyPlaying).toBe(false);
 // A sample played without a length runs the default; an empty slot has nothing playing, so it is finished.
 audio.preload(1,20016);audio.service(0);audio.play(1);audio.service(DEFAULT_SAMPLE_MS-1);expect(audio.hasFinished(1)).toBe(false);
 audio.service(1);expect(audio.hasFinished(1)).toBe(true);
 audio.service(10000);expect(audio.hasFinished(3)).toBe(true);
 // A line's length follows its subtitle, less the HUD tokens.
 expect(speechLengthMs('~w~Hi')).toBe(800);expect(speechLengthMs('')).toBe(DEFAULT_SAMPLE_MS);
 expect(speechLengthMs('x'.repeat(60))).toBe(300+60*66);
});

test('PLAY_MISSION_AUDIO asks the host for the line\'s length with the brief on screen',()=>{
 const game=new ScmGameState();const asked:unknown[]=[];
 game.missionAudio.preload(1,20015);game.missionAudio.service(0);
 game.messages.addMessageJump('INT1_AQ',4000,1,false,0);
 run(game,{missionAudioLengthMs:(sample:number,subtitle:string|undefined)=>{asked.push([sample,subtitle]);return 1500;}},instruction(op('PLAY_MISSION_AUDIO'),[1]));
 expect(asked).toEqual([[20015,'INT1_AQ']]);expect(game.missionAudio.slots[0].remainingMs).toBe(1500);
});

test('a line is sized from the subtitle its frame left up, which the script may print after the PLAY',async()=>{
 const {ScmRuntime}=await import('../src/engine/ScmRuntime');
 const space=new Uint8Array(1024);
 // PLAY_MISSION_AUDIO 1, then WAIT 0 and back round the WAIT.
 const play=instruction(op('PLAY_MISSION_AUDIO'),[1]),wait=instruction(op('WAIT'),[0]),back=instruction(op('GOTO'),[128+play.length]);
 space.set([...play,...wait,...back],128);
 const asked:unknown[]=[];
 const runtime=new ScmRuntime(space,{fade(){},missionAudioLengthMs:(sample:number,subtitle:string|undefined)=>{asked.push([sample,subtitle]);return subtitle==='INT1_AP'?3200:900;}} as unknown as ScmWorldCommands);
 const audio=runtime.game.missionAudio;audio.preload(1,20015);audio.service(0);
 runtime.game.messages.addMessageJump('INT1_AQ',4000,1,false,0);
 runtime.start(128);runtime.process(0,20);
 // The PLAY saw the old subtitle; INT1_AP goes up after it in the same frame.
 expect(asked).toEqual([[20015,'INT1_AQ']]);
 runtime.game.messages.addMessageJump('INT1_AP',4000,1,false,0);
 runtime.process(20,20);
 expect(asked.at(-1)).toEqual([20015,'INT1_AP']);
 expect(audio.slots[0].remainingMs).toBe(3200-20);
 // Sized once: a later subtitle does not stretch it.
 runtime.game.messages.addMessageJump('INT1_EA',4000,1,false,0);runtime.process(40,20);
 expect(audio.slots[0].remainingMs).toBe(3200-40);
});

test('VENDING can ask every frame without resubmitting a pending or ready sample',async()=>{
 const game=new ScmGameState(),audio=game.missionAudio;
 let requests=0,reads=0;
 const world:Partial<ScmWorldCommands>={loadMissionAudio:(slot,sample)=>{
  requests++;
  audio.stream(slot,sample,async()=>{reads++;return true;});
 }};
 const load=()=>run(game,world,instruction(op('LOAD_MISSION_AUDIO'),[4,42600]));
 for(let frame=0;frame<60;frame++)load();
 expect(audio.hasLoaded(4)).toBe(false);
 await Promise.resolve();
 expect(audio.hasLoaded(4)).toBe(true);
 for(let frame=0;frame<60;frame++)load();
 expect(reads).toBe(1);
 expect(requests).toBe(1);
 expect(audio.play(4,100)).toBe(true);
 audio.service(100);load();
 expect(requests).toBe(2);
 audio.clear(4);load();
 expect(requests).toBe(3);
});

test('reusing a line forgets its previous speaker or point unless it is playing',()=>{
 const audio=new ScmGameState().missionAudio,placements:unknown[]=[];
 audio.onPlace=(slot,at)=>placements.push([slot,at]);
 audio.preload(1,43205,true);
 audio.attach(1,'ped',12);
 audio.preload(1,43205);
 expect(audio.slots[0]).toMatchObject({entity:undefined,background:false});
 audio.loaded(1,353,2);
 const point={x:10,y:20,z:30};
 audio.setPosition(1,point);
 audio.preload(1,43205,true);
 audio.preload(1,43205,true);
 expect(audio.slots[0]).toMatchObject({position:undefined,background:false,bankId:353,bankSlotId:2});
 audio.attach(1,'ped',34);
 audio.play(1,100);
 audio.preload(1,43205);
 expect(audio.slots[0].entity).toEqual({kind:'ped',handle:34});
 expect(placements).toEqual([[1,{kind:'ped',handle:12}],[1,undefined],[1,point],[1,undefined],[1,{kind:'ped',handle:34}]]);
});

test('a fresh load and a clear both forget where the previous line played',()=>{
 const audio=new ScmGameState().missionAudio;
 audio.preload(1,43205);audio.attach(1,'ped',12);
 audio.preload(1,20001);
 expect(audio.slots[0].entity).toBeUndefined();
 audio.setPosition(1,{x:2,y:4,z:1});
 audio.clear(1);
 expect(audio.slots[0].position).toBeUndefined();
 // An empty link has no outstanding bank read, but cannot play a sample.
 expect(audio.hasLoaded(1)).toBe(true);
 expect(audio.play(1)).toBe(false);
});

test('a preload cannot replace a line while it is playing',()=>{
 const game=new ScmGameState(),a=game.missionAudio,loads:number[]=[];
 a.preload(1,20000);a.loaded(1);a.play(1,900);
 const load=()=>run(game,{loadMissionAudio:(_,sample)=>{loads.push(sample);}},instruction(op('LOAD_MISSION_AUDIO'),[1,20001]));
 load();
 expect(loads).toEqual([]);
 expect(a.play(1)).toBe(false);
 expect(a.slots[0]).toMatchObject({audioEvent:20000,remainingMs:900,playing:true});
 a.service(900);load();
 expect(loads).toEqual([20001]);
});

test('a cutscene releases background lines, including pending reads, without dropping mission lines or banks',async()=>{
 const a=new ScmGameState().missionAudio,cleared:number[]=[];
 a.preload(1,43205,true);a.loaded(1);a.play(1);
 a.preload(2,43206,true);
 let signal!:AbortSignal;
 a.stream(2,43206,async s=>{signal=s;return true;});
 a.preload(3,1800,true);a.loaded(3);
 a.interruptBackgroundSpeech(slot=>cleared.push(slot));
 await Promise.resolve();
 expect(signal.aborted).toBe(true);
 expect(cleared).toEqual([1,2]);
 for(const slot of [1,2]){
  expect(a.hasLoaded(slot)).toBe(true);
  expect(a.hasFinished(slot)).toBe(true);
  expect(a.play(slot)).toBe(false);
 }
 expect(a.slots[2].audioEvent).toBe(1800);
 a.preload(1,20000);a.loaded(1);
 a.preload(2,1802,true);a.loaded(2);
 a.interruptBackgroundSpeech(slot=>cleared.push(slot));
 expect(cleared).toEqual([1,2]);
 expect(a.play(1)).toBe(true);
});

test('a stalled host cannot indefinitely block a mission or finish a later line',()=>{
 const a=new ScmGameState().missionAudio;
 let stopped=0;
 a.preload(2,20000);a.loaded(2);a.play(2,500);
 a.follow(2,{playing:()=>true,stop:()=>{stopped++;}});
 a.service(1499);
 expect(a.hasFinished(2)).toBe(false);
 expect(a.slots[1].remainingMs).toBe(0);
 a.service(1);
 expect(a.hasFinished(2)).toBe(true);
 expect(stopped).toBe(1);
 a.preload(2,20001);a.loaded(2);a.play(2,600);
 a.service(600);
 expect(a.hasFinished(2)).toBe(true);
 expect(stopped).toBe(1);
});
