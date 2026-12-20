import {expect,test} from 'vitest';
import {MAIN_SCRIPT_SIZE,ScmRuntime} from '../src/engine/ScmRuntime';
const int=(n:number)=>{const a=new Uint8Array(5);a[0]=1;new DataView(a.buffer).setInt32(1,n,true);return [...a];};
const float=(n:number)=>{const a=new Uint8Array(5);a[0]=6;new DataView(a.buffer).setFloat32(1,n,true);return [...a];};
const local=(n:number)=>[3,n&255,n>>8],global=(n:number)=>[2,n&255,n>>8];
const op=(n:number,...args:number[][])=>[n&255,n>>8,...args.flat()];

test('new threads wait until the next pass; existing threads continue in linked-list order',()=>{
 const bytes=new Uint8Array(512),globals=new DataView(bytes.buffer);
 bytes.set([...op(6,local(0),int(9)),...op(0x4f,int(256),int(7),float(1.25),local(0)),0,...op(6,local(0),int(20)),...op(4,global(8),int(100)),...op(1,int(50)),...op(0x4e)],128);
 bytes.set([...op(4,global(12),local(2)),...op(8,global(8),int(10)),...op(0x4e)],256);
 bytes.set([...op(8,global(8),int(1)),...op(0x4e)],384);
 const runtime=new ScmRuntime(bytes),older=runtime.start(384),parent=runtime.start(128);
 expect([older.id,parent.id]).toEqual([95,94]);
 runtime.process(10,16.6667);
 expect(globals.getInt32(8,true)).toBe(101); // parent then the existing older thread
 const child=runtime.active[0];expect(child.id).toBe(93);
 expect(child.thread.ip).toBe(256);expect(child.thread.locals.getInt32(128,true)).toBe(0);
 expect(child.thread.locals.getInt32(0,true)).toBe(7);
 expect(child.thread.locals.getFloat32(4,true)).toBe(1.25);
 expect(child.thread.locals.getInt32(8,true)).toBe(9); // copied before parent changed it
 expect(parent.thread.locals.getInt32(128,true)).toBe(16);
 runtime.process(20,16.6667);
 expect(globals.getInt32(8,true)).toBe(111);expect(globals.getInt32(12,true)).toBe(9);
 expect(runtime.active.map(s=>s.id)).toEqual([94]);
 expect(parent.thread.locals.getInt32(128,true)).toBe(32); // sleeping, but timers run
 runtime.process(60,40);expect(runtime.active).toEqual([]);
 expect(runtime.headName).toBeUndefined();
 const reused=runtime.start(384);expect(reused.id).toBe(94);
 // pActiveScripts' head is the thread started last.
 reused.thread.name='first';const later=runtime.start(384);later.thread.name='strap3';expect(runtime.headName).toBe('strap3');
 runtime.terminateAllWithName('strap3');expect(runtime.headName).toBe('first');reused.thread.name='noname';
 expect(reused.thread.name).toBe('noname');expect(reused.thread.locals.getInt32(0,true)).toBe(0);
 expect(reused.thread.locals.getInt32(128,true)).toBe(0);
});

test('local timers truncate each frame to integer milliseconds and wrap as int32',()=>{
 const bytes=new Uint8Array(160);bytes.set([...op(1,int(1000)),...op(0x4e)],128);
 const runtime=new ScmRuntime(bytes),{thread}=runtime.start(128);
 thread.locals.setInt32(128,2147483640,true);thread.locals.setInt32(132,-5,true);
 runtime.process(10,10.9);
 expect(thread.locals.getInt32(128,true)).toBe(-2147483646);
 expect(thread.locals.getInt32(132,true)).toBe(5);
 runtime.process(20,.9);expect(thread.locals.getInt32(132,true)).toBe(5);
 expect(thread.terminated).toBe(false);
});

test('a streamed script starts a MAIN child with copied arguments',()=>{
 const bytes=new Uint8Array(272),globals=new DataView(bytes.buffer);
 bytes.set([...op(4,global(8),local(0)),...op(0x4e)],256);
 const runtime=new ScmRuntime(bytes);
 const {thread}=runtime.startStreamed(Uint8Array.from([...op(0x4f,int(256),local(0)),0,...op(0x4e)]),-1,[42]);
 runtime.process(0,20);
 expect(thread.terminated).toBe(true);
 expect(runtime.active).toHaveLength(1);
 expect(runtime.active[0].thread).toMatchObject({ip:256,isExternal:false});
 expect(globals.getInt32(8,true)).toBe(0);
 runtime.process(20,20);
 expect(globals.getInt32(8,true)).toBe(42);
 expect(runtime.active).toEqual([]);
});

test('script pool is bounded at 96 and terminated slots are available again',()=>{
 const bytes=new Uint8Array(130);bytes.set(op(0x4e),128);
 const runtime=new ScmRuntime(bytes);
 for(let i=0;i<96;i++)runtime.start(128);
 expect(()=>runtime.start(128)).toThrow('pool exhausted');expect(runtime.active).toHaveLength(96);
 runtime.process(0,0);expect(runtime.active).toHaveLength(0);
 expect(runtime.start(128).id).toBe(95);
});

test.each([true,false])('a cleanup error releases its script slot with an error listener: %s',withListener=>{
 const bytes=new Uint8Array([...op(0x4e),...op(1,int(1000))]);
 const failure=new Error('mission cleanup failed');
 const runtime=new ScmRuntime(bytes,{fade:()=>{},missionCleanUp:()=>{throw failure;}});
 const older=runtime.start(2),mission=runtime.start(0,[],{mission:true});
 runtime.game.alreadyRunningAMissionScript=true;
 const reports:unknown[][]=[];
 if(withListener)runtime.onThreadError=(error,thread)=>{reports.push([error,thread]);};

 if(withListener)runtime.process(0,20);
 else expect(()=>runtime.process(0,20)).toThrow(failure);

 expect(runtime.active.map(slot=>slot.id)).toEqual([older.id]);
 expect(runtime.game.alreadyRunningAMissionScript).toBe(false);
 expect(runtime.missionRunning).toBe(false);
 if(withListener){
  expect(reports).toEqual([[failure,mission.thread]]);
  expect(older.thread.ip).toBe(bytes.length);
 }
 expect(runtime.start(2).id).toBe(mission.id);
});

test('a failed start leaves parent IP and existing active threads intact',()=>{
 const bytes=new Uint8Array(150);bytes.set([...op(0x4f,int(999)),0,...op(0x4e)],128);
 const runtime=new ScmRuntime(bytes),{thread}=runtime.start(128);
 expect(()=>runtime.process(0,0)).toThrow('address out of bounds');
 expect(thread.ip).toBe(128);expect(runtime.active).toHaveLength(1);
 expect(()=>runtime.start(128,Array(35).fill(0))).toThrow('local storage');expect(runtime.active).toHaveLength(1);
});

test('checkpoint reads use live MAIN bytes without walking into the current mission block',()=>{
 const bytes=new Uint8Array(MAIN_SCRIPT_SIZE+10),runtime=new ScmRuntime(bytes);
 const instruction=op(1,int(50));
 bytes.set(instruction,MAIN_SCRIPT_SIZE-instruction.length);
 const [wait]=runtime.readMissionInstructions('MAIN',MAIN_SCRIPT_SIZE-instruction.length,MAIN_SCRIPT_SIZE);
 expect(wait.opcode).toBe(1);
 expect(wait.parameters[0].value).toBe(50);
 expect(()=>runtime.readMissionInstructions('MAIN',MAIN_SCRIPT_SIZE,MAIN_SCRIPT_SIZE+2)).toThrow(/outside MAIN/);
 expect(()=>runtime.readMissionInstructions('MAIN',10,8)).toThrow(/outside MAIN/);
 expect(()=>new ScmRuntime(new Uint8Array(8)).readMissionInstructions('MAIN',0,10)).toThrow(/outside MAIN/);
});

test('only live external pedestrian scripts reserve the handle in local zero',()=>{
 const runtime=new ScmRuntime(new Uint8Array(512)),end=new Uint8Array(op(0x4e));
 const slots=[0,1,2,3,4,5,-1].map((type,i)=>runtime.startStreamed(end,type,[100+i]));
 const owners=()=>slots.map((_,i)=>runtime.hasPedBrain(100+i));
 expect(owners()).toEqual([true,false,true,true,false,true,false]);
 runtime.process(40,16);
 expect(owners().some(Boolean)).toBe(false);
});

test('a retry with the same name and slot does not own the previous cutscene',()=>{
 const runtime=new ScmRuntime(new Uint8Array(512));
 const original=runtime.start(256,[],{base:256,mission:true});
 original.thread.name='INTRO';
 expect(runtime.hasThread(original.thread)).toBe(true);
 expect(runtime.hasNamedThread('INTRO',true)).toBe(true);
 runtime.terminateAllWithName('INTRO');
 const retry=runtime.start(256,[],{base:256,mission:true});
 retry.thread.name='INTRO';
 expect(retry.id).toBe(original.id);
 expect(runtime.hasThread(original.thread)).toBe(false);
 expect(runtime.hasThread(retry.thread)).toBe(true);
 const helper=runtime.start(128);
 helper.thread.name='PSAVE1';
 expect(runtime.hasNamedThread('PSAVE1')).toBe(true);
 expect(runtime.hasNamedThread('PSAVE1',true)).toBe(false);
 expect(runtime.hasNamedThread('INTRO',true)).toBe(true);
});

test('script, sleeping thread, HUD and roof timers use the same whole frame milliseconds',()=>{
 const bytes=new Uint8Array(512),globals=new DataView(bytes.buffer);
 const runtime=new ScmRuntime(bytes,{fade(){},vehicleExists:()=>true,vehicleIsUpsideDownForCheck:()=>true});
 const {thread}=runtime.start(0);
 thread.wakeTime=100;
 const {onscreenTimer,upsideDownCars}=runtime.game;
 upsideDownCars.add(5);
 onscreenTimer.addClock(4,undefined,0);
 // A 13 ms frame becomes 12.999999 ms through CTimer's float timestep.
 runtime.process(13,13);
 onscreenTimer.process(globals,13,false,()=>{});
 expect([runtime.missionLocals.getInt32(128,true),thread.locals.getInt32(132,true),
  globals.getInt32(4,true),upsideDownCars.cars[0].time]).toEqual([12,12,12,12]);
});
