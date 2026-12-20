import {describe,expect,test,vi} from 'vitest';
import {WorldDownloadError} from '../src/assets/binary';
import {ScmThread,type ScmThreadHost,type ScmWorldCommands} from '../src/engine/ScmThread';
import {ScmGameState} from '../src/engine/ScmGameState';
import {ScmRuntime} from '../src/engine/ScmRuntime';
import {scmOpcode} from '../src/engine/scmOpcodes';

function join(...commands:Uint8Array[]){
 const bytes=new Uint8Array(commands.reduce((length,command)=>length+command.length,0));
 let at=0;for(const command of commands){bytes.set(command,at);at+=command.length;}
 return bytes;
}
function script(game:ScmGameState,...commands:Uint8Array[]){
 const host:ScmThreadHost={startScript(){},game,world:{fade(){}} as ScmWorldCommands};
 return new ScmThread(join(...commands),0,0,new DataView(new ArrayBuffer(1024*4)),host);
}
function runNext(thread:ScmThread){
 try{thread.run(0,1);}catch(error){if(!String(error).includes('watchdog'))throw error;}
 return thread;
}
function run(bytes:Uint8Array,game:ScmGameState){return runNext(script(game,bytes));}
/** opcode then one short string operand. */
function withName(opcode:number,name:string){
 const bytes=new Uint8Array(2+2+name.length);
 const view=new DataView(bytes.buffer);view.setUint16(0,opcode,true);
 bytes[2]=14;bytes[3]=name.length;
 for(let i=0;i<name.length;i++)bytes[4+i]=name.charCodeAt(i);
 return bytes;
}

describe('the animation blocks a script holds',()=>{
 test('an interior cleanup cannot cancel the mission’s request before the streaming pass',()=>{
  const game=new ScmGameState();
  run(withName(scmOpcode('REQUEST_ANIMATION'),'GANGS'),game);
  run(withName(scmOpcode('REMOVE_ANIMATION'),'GANGS'),game);
  expect(game.animBlocks.references('GANGS')).toBe(1);
  game.animBlocks.service();
  expect(run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'GANGS'),game).condition).toBe(true);
 });

 test('a requested block is not loaded until a host says so',()=>{
  const game=new ScmGameState();
  run(withName(scmOpcode('REQUEST_ANIMATION'),'RIOT'),game);
  expect(run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'RIOT'),game).condition).toBe(false);
  game.animBlocks.load('RIOT');
  expect(run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'RIOT'),game).condition).toBe(true);
 });

 test('the streamer\'s next pass brings in every block still held, and not one let go',()=>{
  const game=new ScmGameState();
  run(withName(scmOpcode('REQUEST_ANIMATION'),'MISC'),game);
  const owner=script(game,withName(scmOpcode('REQUEST_ANIMATION'),'GANGS'),withName(scmOpcode('REMOVE_ANIMATION'),'GANGS'));
  runNext(owner);runNext(owner);
  game.animBlocks.service();
  expect(run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'MISC'),game).condition).toBe(true);
  expect(game.animBlocks.hasLoaded('GANGS')).toBe(false);
 });

 test('blocks are matched without regard to case',()=>{
  const game=new ScmGameState();
  run(withName(scmOpcode('REQUEST_ANIMATION'),'Riot'),game);
  game.animBlocks.load('riot');
  expect(run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'RIOT'),game).condition).toBe(true);
  expect(game.animBlocks.count).toBe(1);
 });

 test('a thread holds a block once and it goes when the last owner releases it',()=>{
  const game=new ScmGameState();
  const request=withName(scmOpcode('REQUEST_ANIMATION'),'BENCH'),remove=withName(scmOpcode('REMOVE_ANIMATION'),'bench');
  const first=script(game,request,request,remove,remove),second=script(game,request,remove);
  runNext(first);runNext(first);runNext(second);
  game.animBlocks.load('BENCH');
  expect(game.animBlocks.references('BENCH')).toBe(2);
  runNext(first);runNext(first);
  expect(game.animBlocks.references('BENCH')).toBe(1);
  expect(game.animBlocks.hasLoaded('BENCH')).toBe(true);
  runNext(second);
  expect(game.animBlocks.references('BENCH')).toBe(0);
  expect(game.animBlocks.hasLoaded('BENCH')).toBe(false);
 });

 test('removing a block nobody asked for does nothing',()=>{
  const game=new ScmGameState();
  run(withName(scmOpcode('REMOVE_ANIMATION'),'NOTHING'),game);
  expect(game.animBlocks.count).toBe(0);
 });

 test('retiring a script releases its own animation requests through the runtime',()=>{
  const bytes=new Uint8Array(256),request=withName(scmOpcode('REQUEST_ANIMATION'),'GANGS'),stop=Uint8Array.of(0x4e,0);
  bytes.set(join(request,Uint8Array.of(1,0,4,0),stop),0); // WAIT 0
  bytes.set(join(request,Uint8Array.of(1,0,4,100),stop),128); // WAIT 100
  const runtime=new ScmRuntime(bytes),blocks=runtime.game.animBlocks;
  runtime.start(128);runtime.start(0);runtime.process(0,0);
  expect(blocks.references('GANGS')).toBe(2);
  runtime.process(1,1);
  expect(blocks.references('GANGS')).toBe(1);
  expect(blocks.hasLoaded('GANGS')).toBe(true);
  runtime.process(100,99);
  expect(blocks.references('GANGS')).toBe(0);
  expect(blocks.hasLoaded('GANGS')).toBe(false);
 });

 test('requests by two models and two threads share one archive load and keep it until the last release',async()=>{
  const game=new ScmGameState(),blocks=game.animBlocks,mission={},ambient={};
  let resolveLoad!:(ready:boolean)=>void;
  const loader=vi.fn(()=>new Promise<boolean>(resolve=>{resolveLoad=resolve;}));
  const loaded=()=>run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'COLT45'),game).condition;
  const owner=script(game,withName(scmOpcode('REQUEST_ANIMATION'),'COLT45'),withName(scmOpcode('REMOVE_ANIMATION'),'COLT45'));
  blocks.requestModelAnimation(346,'Colt45',loader,mission);
  blocks.requestModelAnimation(346,'COLT45',loader,mission);
  blocks.requestModelAnimation(346,'colt45',loader,ambient);
  blocks.requestModelAnimation(350,'colt45',loader,mission);
  runNext(owner);
  blocks.service();
  expect(loaded()).toBe(false);
  expect(blocks.modelAnimationReady(346)).toBe(false);
  await Promise.resolve();
  expect(loader).toHaveBeenCalledTimes(1);
  resolveLoad(true);
  await vi.waitFor(()=>expect(blocks.modelAnimationReady(350)).toBe(true));
  expect(loaded()).toBe(true);
  runNext(owner);
  blocks.releaseThread(mission);
  expect(loaded()).toBe(true);
  blocks.releaseThread(ambient);
  expect(loaded()).toBe(false);
 });

 test('releasing a model during a load keeps a late result from restoring its animation block',async()=>{
  const blocks=new ScmGameState().animBlocks;
  let finish!:(ready:boolean)=>void;
  blocks.requestModelAnimation(346,'colt45',()=>new Promise(resolve=>{finish=resolve;}));
  await Promise.resolve();
  blocks.releaseModelAnimation(346);
  blocks.requestModelAnimation(346,'colt45',()=>Promise.resolve(false));
  finish(true);
  await new Promise<void>(resolve=>setTimeout(resolve,0));
  expect(blocks.modelAnimationReady(346)).toBe(false);
  expect(blocks.hasLoaded('colt45')).toBe(false);
 });

 test('a blocking load can retry model animations before the suspended game clock advances',async()=>{
  const blocks=new ScmGameState().animBlocks;
  const load=vi.fn<(name:string)=>Promise<boolean>>().mockRejectedValueOnce(new WorldDownloadError('offline')).mockResolvedValue(true);
  blocks.requestModelAnimation(481,'bmx',load);
  blocks.requestModelAnimation(510,'BMX',load);
  await expect(blocks.flushRequested()).rejects.toThrow('Animation download failed');
  expect(load).toHaveBeenCalledTimes(1);
  expect(blocks.modelAnimationReady(481)).toBe(false);
  await blocks.flushRequested();
  expect(load).toHaveBeenCalledTimes(2);
  expect(blocks.modelAnimationReady(481)).toBe(true);
  expect(blocks.modelAnimationReady(510)).toBe(true);
  expect(blocks.flushRequested()).toBeUndefined();
 });
 test('a model releasing a shared animation leaves the explicit script read in flight',async()=>{
  const game=new ScmGameState(),blocks=game.animBlocks,mission={},model={};
  let finish!:(value:boolean)=>void;
  const stream=vi.fn(()=>new Promise<boolean>(resolve=>{finish=resolve;}));
  blocks.stream=stream;
  blocks.request('SHOP',mission);
  blocks.requestModelAnimation(10,'shop',stream,model);
  blocks.releaseThread(model);
  blocks.service(200);
  await Promise.resolve();
  expect(stream).toHaveBeenCalledTimes(1);
  expect(blocks.hasLoaded('shop')).toBe(false);
  const flush=blocks.flushRequested();
  expect(flush).toBeDefined();
  finish(true);
  await flush;
  expect(blocks.hasLoaded('shop')).toBe(true);
  blocks.releaseThread(mission);
  expect(blocks.hasLoaded('shop')).toBe(false);
 });

 test('a late animation cannot unblock a new request for the same name',async()=>{
  const blocks=new ScmGameState().animBlocks,first={},second={};
  let finish!:(value:boolean)=>void;
  blocks.stream=()=>new Promise<boolean>(resolve=>{finish=resolve;});
  blocks.request('FOOD',first);
  const old=blocks.flushRequested();
  await Promise.resolve();
  const finishOld=finish;
  blocks.releaseThread(first);
  blocks.request('food',second);
  finishOld(true);
  await old;
  expect(blocks.hasLoaded('FOOD')).toBe(false);
  finish(true);
  await blocks.flushRequested();
  expect(blocks.hasLoaded('FOOD')).toBe(true);
 });

 test('a failed explicit request holds the script until the retry succeeds',async()=>{
  const game=new ScmGameState(),blocks=game.animBlocks;
  const stream=vi.fn<(name:string)=>Promise<boolean>>().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(true);
  blocks.stream=stream;
  const poll=()=>run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'MISC'),game).condition;
  run(withName(scmOpcode('REQUEST_ANIMATION'),'MISC'),game);
  await expect(blocks.flushRequested()).rejects.toThrow('Animation download failed');
  expect(poll()).toBe(false);
  await blocks.flushRequested();
  expect(stream).toHaveBeenCalledTimes(2);
  expect(poll()).toBe(true);
 });

 test('blocking loads surface a failed decode even when it settled before the flush',async()=>{
  const blocks=new ScmGameState().animBlocks;
  blocks.stream=async()=>{throw new Error('Bad animation header');};
  blocks.request('SHOP',{});
  await new Promise<void>(resolve=>setTimeout(resolve,0));
  await expect(blocks.flushRequested()).rejects.toThrow('Animation download failed: SHOP');
  expect(blocks.scriptReady('SHOP')).toBe(false);
 });

 test('confirmed absence allows the optional script fallback without publishing clips',async()=>{
  const game=new ScmGameState(),blocks=game.animBlocks,owner={};
  blocks.stream=async()=>false;
  blocks.request('ABSENT',owner);
  const poll=()=>run(withName(scmOpcode('HAS_ANIMATION_LOADED'),'ABSENT'),game).condition;
  expect(poll()).toBe(false);
  await blocks.flushRequested();
  expect(poll()).toBe(true);
  expect(blocks.hasLoaded('ABSENT')).toBe(false);
  blocks.requestModelAnimation(1,'absent',blocks.stream,owner);
  expect(poll()).toBe(false);
  await expect(blocks.flushRequested()).rejects.toThrow('Missing model animation');
  blocks.releaseThread(owner);
  expect(poll()).toBe(false);
 });

 test('a held dependency retries after a transient download failure at the streaming cadence',async()=>{
  const blocks=new ScmGameState().animBlocks;
  const load=vi.fn<(name:string)=>Promise<boolean>>().mockRejectedValueOnce(new WorldDownloadError('offline')).mockResolvedValue(true);
  blocks.service(100);
  blocks.requestModelAnimation(346,'colt45',load);
  await new Promise<void>(resolve=>setTimeout(resolve,0));
  blocks.service(2099);
  expect(blocks.modelAnimationReady(346)).toBe(false);
  expect(load).toHaveBeenCalledTimes(1);
  blocks.service(2100);
  await vi.waitFor(()=>expect(blocks.modelAnimationReady(346)).toBe(true));
  expect(load).toHaveBeenCalledTimes(2);
  expect(blocks.hasLoaded('COLT45')).toBe(true);
 });
});
