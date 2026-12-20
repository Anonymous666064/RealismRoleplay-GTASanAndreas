import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {ScmMission} from '../src/simulation/ScmMission';
import {readScmHeader,decodeScmInstructions} from '../src/assets/scm';
import type {ScriptedAttractorScan} from '../src/simulation/nativeAttractors';
import type {ScriptedPedOrder} from '../src/simulation/nativeScriptedPedTasks';
const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm')),block=readScmHeader(script).missions[90],sites=decodeScmInstructions(script,block.start,block.end).filter(i=>i.opcode===0x642);
function setup(host:object={}){
 type Ped={health:number;running:boolean;progress:number;orders:ScriptedPedOrder[]};
 const m=new ScmMission(script,{infoLabels:['TEST'],population:[]} as any,{giveScriptPedSequence:(p:Ped,orders:ScriptedPedOrder[],_repeat:boolean,start=0)=>{p.running=start<orders.length;p.progress=p.running?start:-1;p.orders=orders;},giveScriptPedOrder:(p:Ped,order:ScriptedPedOrder)=>{p.running=order.kind!=='decisionMaker';p.progress=-1;p.orders=[order];},clearScriptPedTasks:(p:Ped)=>{p.running=false;p.progress=-1;p.orders=[];},scriptPedSequenceProgress:(p:Ped)=>p.progress,scriptPedHasOrder:(p:Ped)=>p.running,scriptPedHealth:(p:Ped)=>p.health,scriptPedAlive:()=>true,scriptPedPosition:()=>({x:0,y:0,z:0}),scriptPedHeading:()=>0,playerCameraState:()=>({inVehicle:false,enteringCar:false,exitingCar:false}),...host} as any),w=m.runtime.world!,sequence=m.runtime.game.sequences.open();m.runtime.game.sequences.addTaskToActiveSequence({kind:'standStill',time:50000});m.runtime.game.sequences.close(sequence);
 const a:Ped={health:100,running:false,progress:-1,orders:[]},b={...a},ha=m.peds.adopt(a,4,7,{x:0,y:0,z:0},0),hb=m.peds.adopt(b,4,7,{x:0,y:0,z:0},0),attr=w.addAttractor!(0,0,0,0,180,sequence);
 const query=(siteIndex:number,ped:number,attractor=attr,negate=false)=>{const site=sites[siteIndex],code=new Uint8Array(site.end-site.offset+2);code.set(script.subarray(site.offset,site.end));if(negate)code[1]|=0x80;code.set([0x4e,0],site.end-site.offset);const slot=m.runtime.start(0,[],{space:code,mission:true});slot.thread.usesMissionCleanup=false;slot.thread.locals.setInt32(39*4,ped,true);slot.thread.locals.setInt32(289*4,0,true);slot.thread.locals.setInt32(53*4,ped,true);slot.thread.locals.setInt32(205*4,attractor,true);slot.thread.run(1000,100,1);return slot.thread.condition;};
 const arrive=(ped:Ped)=>{ped.progress=2;(m as any).processScriptAttractorActions();};
 return {m,w,a,b,ha,hb,attr,query,sequence,arrive};
}

test('CASINO6’s two registration instructions fill the four native eligibility slots and slot reuse clears them',()=>{
 const scans:number[][]=[];
 const {m,w,attr,sequence}=setup({
  scriptAttractorScanDistance:(_ped:unknown,effect:ScriptedAttractorScan)=>{scans.push([...effect.pedTypes]);return undefined;},
  nominateScriptAttractorPed:()=>undefined,acceptsScriptAttractor:()=>true,
 });
 for(const [start,end] of [[2203257,2203264],[2205593,2205600]]){
  const code=new Uint8Array(end-start+2);code.set(script.subarray(start,end));code.set([0x4e,0],end-start);
  const {thread}=m.runtime.start(0,[],{space:code,mission:true});
  thread.locals.setInt32(205*4,attr,true);thread.run(1000,100,1);
 }
 for(const type of [25,3,4])w.addPedtypeAsAttractorUser!(attr,type);
 m.scanScriptAttractor({});
 expect(scans).toEqual([[24,25,25,3]]);
 w.clearAttractor!(attr);
 const next=w.addAttractor!(0,0,0,0,180,sequence);
 expect(next&0xffff).toBe(attr&0xffff);
 w.addPedtypeAsAttractorUser!(attr,25);
 m.scanScriptAttractor({});
 expect(scans.at(-1)).toEqual([]);
 expect(m.snapshot().skipped).toEqual([]);
});

test('a scanner offer gives an ambient pedestrian an action without a script task record',()=>{
 const ped={health:100,running:false,progress:-1,orders:[] as ScriptedPedOrder[]};
 const position={x:1,y:1,z:0};let streamed=true,accepts=false;
 const {m,w,attr,query,arrive}=setup({
  scriptAttractorScanDistance:()=>2,
  nominateScriptAttractorPed:()=>({pedType:25,model:126,position,heading:0,health:100}),
  acceptsScriptAttractor:()=>accepts,
  scriptPedAlive:()=>streamed,
 });
 m.scanScriptAttractor(ped);
 expect(m.peds.handleOf(ped)).toBeUndefined();
 accepts=true;
 m.scanScriptAttractor(ped);
 const handle=m.peds.handleOf(ped)!;
 expect(handle).toBeDefined();
 expect(w.scriptTaskStatus!(handle,-1)).toBe(7);
 expect(query(0,handle)).toBe(false);
 expect(m.usingScriptAttractor(ped)).toBe(true);
 arrive(ped);
 expect(query(0,handle)).toBe(true);
 ped.running=false;ped.orders=[];
 (m as any).processScriptAttractorActions();
 m.scanScriptAttractor(ped);
 expect(m.usingScriptAttractor(ped)).toBe(false);
 expect(ped.running).toBe(false);
 expect(query(0,handle)).toBe(false);
 streamed=false;w.clearAttractor!(attr);
 (m as any).reclaimStreetPedReferences(5500);
 expect(m.peds.handleOf(ped)).toBeUndefined();
});

test('a pedestrian checks the nearer effect before asking which pedestrian it nominates',()=>{
 const ped={health:100,running:false,progress:-1,orders:[] as ScriptedPedOrder[]};
 const requested:number[]=[];
 const {m,w,sequence}=setup({
  scriptAttractorScanDistance:(_ped:unknown,effect:ScriptedAttractorScan,limit:number)=>{
   const distance=10-effect.x;
   if(distance<limit)return distance;
  },
  nominateScriptAttractorPed:(_ped:unknown,effect:ScriptedAttractorScan)=>{requested.push(effect.x);return undefined;},
  acceptsScriptAttractor:()=>true,
 });
 w.addAttractor!(5,0,0,0,180,sequence);
 m.scanScriptAttractor(ped);
 expect(requested).toEqual([5]);
 expect(m.peds.handleOf(ped)).toBeUndefined();
});

test('both original CASINO6 queries read arrived ownership after walking and alignment, without a distance test',()=>{
 const {m,w,a,ha,hb,attr,query,arrive}=setup();expect(sites).toHaveLength(2);
 for(const n of [0,1]){w.taskUseAttractor!(ha,attr);expect(a.orders[1]).toEqual({kind:'slideToCoord',x:0,y:0,z:0,degrees:0,speed:.5});expect(query(n,ha)).toBe(false);a.progress=1;expect(query(n,ha)).toBe(false);arrive(a);expect(query(n,ha)).toBe(true);expect(query(n,hb)).toBe(false);expect(query(n,-1)).toBe(true);expect(query(n,ha,attr,true)).toBe(false);}
 expect(m.snapshot().skipped).toEqual([]);expect(m.snapshot().gaveUp).toEqual([]);
});

test('scripted ownership expires on completion, task replacement and death',()=>{
 const {w,a,b,ha,hb,attr,query,arrive}=setup();w.taskUseAttractor!(ha,attr);
 w.givePedScriptedTask!(hb,{kind:'standStill',time:1000},0x5ba);
 w.taskUseAttractor!(hb,attr);expect(b.orders).toEqual([]);expect(b.running).toBe(false);expect(query(0,-1)).toBe(false);
 expect(a.orders[0].kind).toBe('goToPoint');arrive(a);expect(query(0,ha)).toBe(true);
 w.taskUseAttractor!(hb,attr);expect(b.orders).toEqual([]);expect(query(0,hb)).toBe(false);expect(query(0,ha)).toBe(true);
 a.running=false;expect(query(0,-1)).toBe(false);w.taskUseAttractor!(hb,attr);arrive(b);expect(query(0,hb)).toBe(true);
 w.givePedScriptedTask!(hb,{kind:'standStill',time:1000},0x5ba);expect(query(0,-1)).toBe(false);
 w.taskUseAttractor!(ha,attr);arrive(a);a.health=0;expect(query(0,-1)).toBe(false);a.health=100;w.taskUseAttractor!(ha,attr);arrive(a);expect(query(0,ha)).toBe(true);
 w.clearAttractor!(attr);expect(query(0,ha)).toBe(false);expect(query(0,999999)).toBe(false);
});

test('the iOS handler distinguishes -1 wildcard from an invalid ped’s null-pointer comparison',()=>{
 const {w,a,ha,attr,query,arrive}=setup();expect(query(0,-1)).toBe(false);expect(query(0,999999)).toBe(true);expect(query(0,ha)).toBe(false);expect(query(0,-1,-1)).toBe(false);
 w.taskUseAttractor!(ha,attr);arrive(a);expect(query(0,999999)).toBe(false);expect(query(0,-1)).toBe(true);
});

test.each([[0,2203264,2203329],[1,2205600,2205673]])('CASINO6 guard sequence %i reaches the attractor before reporting arrival', (site,start,end)=>{
 const {m,w,a,b,ha,hb,attr,query,sequence,arrive}=setup();
 const code=new Uint8Array(end-start+2);code.set(script.subarray(start,end));code.set([0x4e,0],end-start);
 const slot=m.runtime.start(0,[],{space:code,mission:true}),locals=slot.thread.locals;
 slot.thread.usesMissionCleanup=false;
 for(const [i,value] of [[34,0x10002],[39,ha],[53,ha],[205,attr],[289,0]])locals.setInt32(i*4,value,true);
 const tick=()=>(m as any).processRunners(.02);
 slot.thread.run(1000,100,1);
 expect(a.orders[0]).toMatchObject({kind:'decisionMaker',index:2});
 expect(w.pedSequenceProgress!(ha)).toBe(0);
 expect(query(site,ha)).toBe(false);
 tick();expect(a.orders[0]).toMatchObject({kind:'followNodeRoute',x:expect.closeTo(950.232,2),moveState:6});
 expect(w.pedSequenceProgress!(ha)).toBe(1);
 a.running=false;tick();
 expect(a.orders.map(o=>o.kind)).toEqual(['goToPoint','slideToCoord','standStill']);
 expect(w.pedSequenceProgress!(ha)).toBe(2);
 a.progress=1;expect(query(site,ha)).toBe(false);
 arrive(a);expect(query(site,ha)).toBe(true);
 expect(w.pedSequenceProgress!(ha)).toBe(2);
 if(site===0){
  w.clearAttractor!(attr);tick();expect(a.running).toBe(true);
  expect(query(site,ha)).toBe(false);
  const reused=w.addAttractor!(12,0,0,0,180,sequence);
  expect(reused&0xffff).toBe(attr&0xffff);expect(reused).not.toBe(attr);
  expect(query(site,ha,reused)).toBe(true);
  w.taskUseAttractor!(hb,reused);expect(b.orders).toEqual([]);
  a.running=false;a.progress=-1;tick();expect(query(site,ha,reused)).toBe(false);
  w.taskUseAttractor!(hb,reused);expect(b.orders[0]).toMatchObject({kind:'goToPoint',x:12});
 }else{a.running=false;a.progress=-1;tick();}
 expect(query(site,ha)).toBe(false);
 expect(w.pedSequenceProgress!(ha)).toBe(-1);
 expect(m.snapshot().skipped).toEqual([]);expect(m.snapshot().gaveUp).toEqual([]);
});

test.each([false,true])('a recorded task follows its effect slot after a clear (reallocated: %s)',reallocated=>{
 const {m,w,a,ha,attr,query,sequence,arrive}=setup();
 const orders=m.runtime.game.sequences.open();w.taskUseAttractor!(-1,attr);m.runtime.game.sequences.close(orders);
 w.clearAttractor!(attr);
 const active=reallocated?w.addAttractor!(12,0,0,90,180,sequence):attr;
 w.givePedSequence!(ha,m.runtime.game.sequences.sequenceFor(orders)!.sequence.tasks,false,0x61b);
 expect(a.orders[0]).toMatchObject({kind:'goToPoint',x:reallocated?12:0});
 arrive(a);
 expect(query(0,ha,attr)).toBe(false);
 if(reallocated)expect(query(0,ha,active)).toBe(true);
});

test('an approach retains its destination and reads the replacement action at arrival',()=>{
 const {m,w,a,ha,attr,query,arrive}=setup();
 w.taskUseAttractor!(ha,attr);
 w.clearAttractor!(attr);
 const sequences=m.runtime.game.sequences,action=sequences.open();
 sequences.addTaskToActiveSequence({kind:'standStill',time:3000});sequences.close(action);
 const reused=w.addAttractor!(12,0,0,90,180,action);
 expect(query(0,ha,reused)).toBe(false);
 arrive(a);
 expect(a.orders[0]).toMatchObject({kind:'goToPoint',x:0});
 expect(a.orders[2]).toEqual({kind:'standStill',seconds:3});
 expect(w.pedSequenceProgress!(ha)).toBe(2);
 expect(query(0,ha,reused)).toBe(true);
});

test('an effect keeps the sequence slot it resolved when it was created',()=>{
 const {m,w,a,ha,attr,sequence,arrive}=setup();
 w.taskUseAttractor!(ha,attr);
 const sequences=m.runtime.game.sequences;
 sequences.clear(sequence);
 const reused=sequences.open();expect(reused&0xffff).toBe(sequence&0xffff);expect(reused).not.toBe(sequence);
 sequences.addTaskToActiveSequence({kind:'standStill',time:7000});sequences.close(reused);
 arrive(a);
 expect(a.orders[2]).toEqual({kind:'standStill',seconds:7});
});

test('the scripted attractor pool reuses a free slot without accepting an earlier handle',()=>{
 const {w,attr,query,sequence,ha}=setup();
 const add=()=>w.addAttractor!(0,0,0,0,0,sequence);
 expect(attr).toBe(0x20000);
 for(let slot=1;slot<64;slot++)expect(add()).toBe(0x20000+slot);
 expect(add()).toBe(-1);
 w.clearAttractor!(attr);
 const next=add();expect(next).toBe(0x30000);
 w.clearAttractor!(attr);
 w.taskUseAttractor!(ha,attr);
 expect(w.createCharAtAttractor!(4,7,attr,0x5ba)).toBe(-1);
 expect(query(0,999999,attr)).toBe(false);
 expect(query(0,999999,next)).toBe(true);
});

test.each([false,true])('mission retirement releases CASINO6’s effect and preserves ambient effects (interrupted: %s)',interrupted=>{
 const {m,w,a,ha,attr,query,sequence,arrive}=setup();
 const create=script.subarray(2203224,2203257),code=new Uint8Array(create.length+6);
 code.set(create);code.set([1,0,4,0,0x4e,0],create.length);
 const {thread}=m.runtime.start(0,[],{space:code,mission:true});thread.name='casino';
 thread.locals.setInt32(206*4,sequence,true);
 m.runtime.process(1000,20);
 const created=thread.locals.getInt32(205*4,true);
 expect(created).toBe(0x20001);
 w.taskUseAttractor!(ha,created);arrive(a);
 expect(query(0,ha,created)).toBe(true);
 if(interrupted)m.runtime.terminateAllWithName('casino');else m.runtime.process(1020,20);
 expect(query(0,ha,created)).toBe(false);
 expect(query(0,999999,created)).toBe(false);
 expect(query(0,999999,attr)).toBe(true);
 expect(w.addAttractor!(0,0,0,0,0,sequence)).toBe(0x30001);
 expect(m.snapshot().gaveUp).toEqual([]);
});

test('map registration includes the scripted approach before arrival and excludes rejected or released peds',()=>{
 const {w,a,ha,hb,attr,query,arrive}=setup();
 w.taskUseAttractor!(ha,attr);
 expect(w.pedUsesMapAttractor!(ha)).toBe(true);
 expect(query(0,ha)).toBe(false);
 w.taskUseAttractor!(hb,attr);
 expect(w.pedUsesMapAttractor!(hb)).toBe(false);
 arrive(a);
 expect(w.pedUsesMapAttractor!(ha)).toBe(true);
 expect(query(0,ha)).toBe(true);
 a.running=false;
 expect(w.pedUsesMapAttractor!(ha)).toBe(false);
});
