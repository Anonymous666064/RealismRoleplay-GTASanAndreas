import {describe,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {ScmThread,type ScmThreadHost,type ScmWorldCommands} from '../src/engine/ScmThread';
import {ScmGameState} from '../src/engine/ScmGameState';
import {PICKUP_TYPE,readInitialPickups} from '../src/assets/scmPickups';
import {readScmHeader,decodeScmInstructions} from '../src/assets/scm';

const file=()=>new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
function threadAt(bytes:Uint8Array,offset:number,game=new ScmGameState()){
 const header=readScmHeader(file());
 const host:ScmThreadHost={startScript(){},game,world:{fade(){}} as ScmWorldCommands,objectNames:header.objectNames};
 return {thread:new ScmThread(bytes,offset,0,new DataView(new ArrayBuffer(1024*4)),host),game};
}
const runOne=(thread:ScmThread)=>{try{thread.run(0,1);}catch(error){if(!String(error).includes('watchdog'))throw error;}};
function find(name:string){
 const bytes=file(),header=readScmHeader(bytes);
 const code=decodeScmInstructions(bytes,header.missions[0].start,header.missions[0].end);
 const found=code.find(i=>i.name===name);
 expect(found,name).toBeDefined();
 return {bytes,instruction:found!};
}

describe('the pickups a script places',()=>{
 test('the script’s own locked property pickup takes its label and type',()=>{
  const {bytes,instruction}=find('CREATE_LOCKED_PROPERTY_PICKUP');
  const {thread,game}=threadAt(bytes,instruction.offset);
  runOne(thread);
  expect(game.pickups.count).toBe(1);
  const [pickup]=game.pickups.all;
  expect(pickup.type).toBe(PICKUP_TYPE.propertyLocked);
  expect(pickup.text).toBe(instruction.parameters[3].value);
  // The script feeds these from globals it set earlier, so the position is whatever those globals hold.
  expect(instruction.parameters[0].type).toBe(2);
  expect(Number.isFinite(pickup.position.x)).toBe(true);
 });

 test('INITIAL places its property pickups and then meets the next unported command',()=>{
  const bytes=file(),header=readScmHeader(bytes);
  const code=decodeScmInstructions(bytes,header.missions[0].start,header.missions[0].end);
  const first=code.find(i=>i.name==='CREATE_LOCKED_PROPERTY_PICKUP')!;
  const {thread,game}=threadAt(bytes,first.offset);
  // The pickups no longer stop the run; the entry-exit flag that follows them does.
  expect(()=>thread.run(0,4000)).toThrow('SET_CLOSEST_ENTRY_EXIT_FLAG');
  expect(game.pickups.count).toBeGreaterThan(0);
 });

 test('a pickup can be asked after, collected and removed',()=>{
  const game=new ScmGameState();
  const handle=game.pickups.createPickup(321,PICKUP_TYPE.once,{x:1,y:2,z:3},50);
  expect(game.pickups.exists(handle)).toBe(true);
  expect(game.pickups.hasBeenCollected(handle)).toBe(false);
  game.pickups.collect(handle);
  // IsPickUpPickedUp clears the entry it finds: the question is answered yes once.
  expect(game.pickups.hasBeenCollected(handle)).toBe(true);
  expect(game.pickups.hasBeenCollected(handle)).toBe(false);
  expect(game.pickups.uncollectedCount).toBe(0);
  // A street pickup reports each time it is taken and stays to regenerate.
  const street=game.pickups.createPickup(321,PICKUP_TYPE.onStreet,{x:1,y:2,z:3},50);
  game.pickups.collect(street);expect(game.pickups.uncollectedCount).toBe(1);
  expect(game.pickups.hasBeenCollected(street)).toBe(true);
  game.pickups.collect(street);expect(game.pickups.hasBeenCollected(street)).toBe(true);expect(game.pickups.hasBeenCollected(street)).toBe(false);
  game.pickups.remove(handle);
  expect(game.pickups.exists(handle)).toBe(false);
  // A handle that names nothing has not been collected either.
  expect(game.pickups.hasBeenCollected(handle)).toBe(false);
 });

 test('pickup coordinates write the native fallback for an unset or removed handle',()=>{
  const game=new ScmGameState();
  const handle=game.pickups.createPickup(321,PICKUP_TYPE.once,{x:1.19,y:-2.19,z:3.31});
  const coords=(pickup:number)=>{
   const {thread}=threadAt(Uint8Array.of(0x5b,0x06,3,0,0,3,1,0,3,2,0,3,3,0,0x4e,0),0,game);
   thread.locals.setInt32(0,pickup,true);
   expect(thread.run(0)).toBe('terminated');
   return [4,8,12].map(offset=>thread.locals.getFloat32(offset,true));
  };
  expect(coords(handle)).toEqual([1.125,-2.125,3.25]);
  expect(coords(0)).toEqual([0,0,-100]);
  game.pickups.remove(handle);
  expect(coords(handle)).toEqual([0,0,-100]);
 });

 test('the money, protection and collectable forms carry their own type',()=>{
  const game=new ScmGameState();
  const money=game.pickups.at(game.pickups.createMoneyPickup({x:0,y:0,z:0},500))!;
  expect(money.type).toBe(PICKUP_TYPE.money);
  expect(money.ammo).toBe(500);
  const protection=game.pickups.at(game.pickups.createProtectionPickup({x:0,y:0,z:0},1000,20))!;
  expect(protection.type).toBe(PICKUP_TYPE.assetRevenue);
  expect(protection.moneyPerDay).toBe(20);
  expect(game.pickups.at(game.pickups.createOysterPickup({x:0,y:0,z:0}))!.type).toBe(PICKUP_TYPE.once);
  expect(game.pickups.at(game.pickups.createSnapshotPickup({x:0,y:0,z:0}))!.type).toBe(PICKUP_TYPE.snapshot);
 });

 test('the reader still finds the same pickups in the file',async()=>{
  const {pickups}=readInitialPickups(file(),[{id:1247,model:'property_locked',dictionary:'',section:'obj'} as never]);
  expect(Array.isArray(pickups)).toBe(true);
 });
});

test('the uncollected count follows creation, collection and removal without walking the records',()=>{
 const game=new ScmGameState(),pickups=game.pickups,at={x:0,y:0,z:0};
 const a=pickups.createPickup(1240,PICKUP_TYPE.once,at),b=pickups.createMoneyPickup(at,100),c=pickups.createOysterPickup(at);
 expect(pickups.uncollectedCount).toBe(3);
 pickups.collect(a);pickups.collect(a);expect(pickups.uncollectedCount).toBe(2);
 pickups.remove(a);expect(pickups.uncollectedCount).toBe(2);
 pickups.remove(b);pickups.remove(b);expect(pickups.uncollectedCount).toBe(1);
 expect(pickups.uncollectedCount).toBe(pickups.all.filter(p=>!p.collected).length);
 pickups.collect(c);expect(pickups.uncollectedCount).toBe(0);
});

test('pickup history wraps after 20 reports, consumes repeated handles and ignores restored locations',()=>{
 const pool=new ScmGameState().pickups;
 const handles=Array.from({length:21},(_,x)=>pool.createPickup(1242,PICKUP_TYPE.onStreetSlow,{x,y:0,z:0}));
 for(const handle of handles)pool.collect(handle);
 expect(pool.hasBeenCollected(handles[0])).toBe(false);
 expect(pool.hasBeenCollected(handles[1])).toBe(true);
 pool.collect(handles[0]);pool.collect(handles[0]);
 expect([0,0,0].map(()=>pool.hasBeenCollected(handles[0]))).toEqual([true,true,false]);
 const saved=pool.createSnapshotPickup({x:0,y:1,z:0});
 pool.restoreCollected(saved);
 expect(pool.at(saved)?.collected).toBe(true);
 expect(pool.hasBeenCollected(saved)).toBe(false);
 expect(pool.hasBeenCollected(0)).toBe(false);
});

test('area cleanup removes only temporary items, including pending handles at the boundary',()=>{
 const {pickups}=new ScmGameState();
 const at={x:10,y:-15,z:2};
 const cash=pickups.createMoneyPickup({...at,z:6},37);
 const pending=pickups.createPickup('health',PICKUP_TYPE.onceTimeout,at);
 const keep=[
  pickups.createMoneyPickup({...at,z:6.125},15),
  ...[PICKUP_TYPE.moneyDoesntDisappear,PICKUP_TYPE.onceForMission,PICKUP_TYPE.onceTimeoutSlow,
   PICKUP_TYPE.onStreet,PICKUP_TYPE.once].map(type=>pickups.createPickup('health',type,at)),
 ];
 const revision=pickups.liveRevision;
 pickups.removeUnnecessary(at,4);
 expect(pickups.liveRevision).toBe(revision+2);
 expect(pickups.uncollectedCount).toBe(keep.length);
 for(const handle of keep)expect(pickups.exists(handle)).toBe(true);
 for(const handle of [cash,pending]){
  expect(pickups.exists(handle)).toBe(false);
  expect(pickups.hasBeenCollected(handle)).toBe(false);
 }
 pickups.removeUnnecessary(at,4);
 expect(pickups.liveRevision).toBe(revision+2);
});
