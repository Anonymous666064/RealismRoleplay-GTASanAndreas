import {test,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {readPopulationCycle,preparePopulationCycle,populationCycleAt,populationTimeSlot,gangCarShare,dominantGang,zonePercentages,copCarShare,populationTargets,newPedTypeOrder,gangToCreateMembersOf} from '../src/assets/populationCycle';
const source=()=>readFile('public/play/world/files/vehicles/popcycle.dat','utf8');
test('all native population rows preserve source order and scheduling identities',async()=>{
 const raw=readPopulationCycle(await source()),prepared=preparePopulationCycle(raw);
 expect(raw).toHaveLength(480);expect(raw.at(-1)).toMatchObject({zoneType:19,weekType:1,timeIndex:11});
 expect(populationCycleAt(prepared,0,2,0)).toMatchObject({maxPeds:3,maxCars:9,groups:[0,0,15,0,0,0,0,0,35,35,15,0,0,0,0,0,0,0]});
 expect(populationCycleAt(prepared,0,2,8)).toMatchObject({maxPeds:20,maxCars:18,timeIndex:4,weekType:0});
 expect(raw.filter(r=>r.groups.reduce((a,b)=>a+b,0)<100)).toHaveLength(15);
 for(let i=0;i<480;i++){const total=raw[i].groups.reduce((a,b)=>a+b,0);expect(prepared[i].groups).toEqual(raw[i].groups.map(v=>total<100?Math.floor(v*100/total):v));expect(prepared[i].groups).not.toBe(raw[i].groups);}
});
test('native weekly boundaries retain Monday daytime weekend and Saturday daytime weekday',()=>{
 expect(populationTimeSlot(1,19)).toEqual({weekType:1,timeIndex:9});expect(populationTimeSlot(1,20)).toEqual({weekType:0,timeIndex:10});
 expect(populationTimeSlot(6,19)).toEqual({weekType:0,timeIndex:9});expect(populationTimeSlot(6,20)).toEqual({weekType:1,timeIndex:10});
 for(const day of [0,7])expect(populationTimeSlot(day,0).weekType).toBe(1);
 expect(populationTimeSlot(5,23)).toEqual({weekType:0,timeIndex:11});
 for(const [day,hour] of [[8,0],[0,24],[0,-1],[1,1.5]])expect(()=>populationTimeSlot(day,hour)).toThrow();
});
test('incomplete, malformed and zero-weight population data cannot become usable tables',async()=>{
 const text=await source(),raw=readPopulationCycle(text);
 expect(()=>readPopulationCycle('1 2 3')).toThrow('24 byte');expect(()=>readPopulationCycle(text+'\n'+Array(24).fill(0).join(' '))).toThrow('Too many');
 expect(()=>readPopulationCycle(text.replace('    3     9','  256     9'))).toThrow('byte');
 const bad=structuredClone(raw);bad[0].groups.fill(0);expect(()=>preparePopulationCycle(bad)).toThrow('zero group');
 const reordered=[...raw];[reordered[0],reordered[1]]=[reordered[1],reordered[0]];expect(()=>preparePopulationCycle(reordered)).toThrow('layout');
 expect(()=>populationCycleAt(raw,20,2,8)).toThrow('zone');
});

import {pickPopulationCarModel} from '../src/assets/populationCycle';
test('pickPopulationCarModel draws a car group by its popcycle percentage and a random eligible model of it',()=>{
 const groups=Array.from({length:34},(_,index)=>({index,models:index===0?[100,101]:index===1?[200]:[]}));
 const row={line:1,zoneType:0,weekType:0 as const,timeIndex:0,maxPeds:5,maxCars:5,dealers:100,gangs:100,cops:100,other:100,groups:[75,25,...Array(16).fill(0)]};
 // The first draw lands in the 75% group (r=0.1), the second model of it (r=0.9).
 const seq=[0.1,0.9];expect(pickPopulationCarModel(row,groups,()=>seq.shift()??0,()=>true)).toBe(101);
 // r=0.8 crosses the first group's 75% into the second.
 const seq2=[0.8,0.3];expect(pickPopulationCarModel(row,groups,()=>seq2.shift()??0,()=>true)).toBe(200);
 // Nothing eligible after sixteen tries; a nonzero roll misses all zero-weight buckets.
 expect(pickPopulationCarModel(row,groups,Math.random,()=>false)).toBeUndefined();
 expect(pickPopulationCarModel({...row,groups:Array(18).fill(0)},groups,()=>.5,()=>true)).toBeUndefined();
});

test('traffic uses inclusive integer buckets without renormalizing truncated weights',()=>{
 const groups=Array.from({length:18},(_,index)=>({index,models:[100+index]}));
 const row={line:1,zoneType:0,weekType:0 as const,timeIndex:0,maxPeds:5,maxCars:5,dealers:0,gangs:0,cops:0,other:100,groups:[0,40,55,...Array(15).fill(0)]};
 expect(pickPopulationCarModel(row,groups,()=>0,()=>true)).toBe(100);
 expect(pickPopulationCarModel(row,groups,()=>.405,()=>true)).toBe(101);
 expect(pickPopulationCarModel(row,groups,()=>.415,()=>true)).toBe(102);
 expect(pickPopulationCarModel(row,groups,()=>.995,()=>true)).toBeUndefined();
});

test('traffic retries sixteen models in only the chosen group',()=>{
 const groups=Array.from({length:18},(_,index)=>({index,models:index===0?[100,101]:[200]}));
 const row={line:1,zoneType:0,weekType:0 as const,timeIndex:0,maxPeds:5,maxCars:5,dealers:0,gangs:0,cops:0,other:100,groups:[50,50,...Array(16).fill(0)]};
 let draws=0;
 const seen:number[]=[];
 expect(pickPopulationCarModel(row,groups,()=>draws++===0?.25:.75,model=>(seen.push(model),model===200))).toBeUndefined();
 expect(draws).toBe(17);
 expect(seen).toEqual(Array(16).fill(101));
});

test('the gang share of the zone cars is the popcycle gang column scaled by the summed gang strength, capped at a half',()=>{
 const row={gangs:80} as any;
 expect(gangCarShare(row,undefined)).toBe(0);
 expect(gangCarShare(row,[0,20,0])).toBeCloseTo(0.16);
 expect(gangCarShare(row,[255,255,0])).toBeCloseTo(0.4);
 expect(gangCarShare({gangs:0} as any,[255])).toBe(0);
 expect(dominantGang([0,30,200,30])).toBe(2);expect(dominantGang([0,0])).toBe(-1);expect(dominantGang(undefined)).toBe(-1);
});

test('zone percentages follow UpdatePercentages: dealer floor, gang cap, the cop rule and its zone overrides',()=>{
 expect(zonePercentages(7,[0,255,0],0)).toEqual({dealers:0.1,gangs:0.5,cops:0.03,other:expect.closeTo(0.37,5)});
 expect(zonePercentages(7,[0,20,0],30)).toEqual({dealers:0.3,gangs:0.2,cops:expect.closeTo(0.1,5),other:expect.closeTo(0.4,5)});
 expect(zonePercentages(0,[5],0).cops).toBeCloseTo(0.05);
 expect(zonePercentages(0,undefined,0).cops).toBe(0.02);
 expect(zonePercentages(4,undefined,0).cops).toBe(0.1);expect(zonePercentages(14,undefined).cops).toBe(0.1);expect(zonePercentages(16,undefined).cops).toBe(0.1);
 expect(zonePercentages(5,undefined).cops).toBe(0.05);
 expect(zonePercentages(8,[0,255]).cops).toBe(0);expect(zonePercentages(17,undefined).cops).toBe(0);
 const row={gangs:80,cops:50} as any;
 expect(copCarShare(row,4,undefined,0)).toBeCloseTo(0.05);
 expect(copCarShare(row,8,undefined,0)).toBe(0);
 expect(gangCarShare(row,[0,255,0],7)).toBeCloseTo(0.4);
});

test('popcycle ped targets follow Update: column times zone fraction, other damped by rain and applied twice',()=>{
 const row={maxPeds:20,dealers:10,gangs:50,cops:20,other:80} as any;
 const zeros=Array(10).fill(0);const t=populationTargets(row,7,zeros,0,0);
 // No gangs: dealers 0.1, gangs 0, cops 0.02, other 0.88.
 expect(t.dealers).toBeCloseTo(20*0.1*0.1);expect(t.gangs).toBe(0);expect(t.cops).toBeCloseTo(20*0.2*0.02);expect(t.other).toBeCloseTo(20*(0.8*(0.88*80/100)));
 const strengths=[0,255,...zeros.slice(2)];const g=populationTargets(row,7,strengths,0,0);
 expect(g.gangs).toBeCloseTo(20*0.5*0.5);
 // Rain damps the other column by 1 - 0.8*sqrt(rain).
 expect(populationTargets(row,7,zeros,0,1).other).toBeCloseTo(20*(0.8*(0.88*80*0.2/100)));
 expect(populationTargets(row,7,zeros,0,0,10).other).toBeCloseTo(10*(0.8*(0.88*80/100)));
});
test('FindNewPedType orders the types by deficit, scaling chances under two by a random fraction, refusing types at -10',()=>{
 const targets={dealers:1,gangs:6,cops:2,other:8};
 expect(newPedTypeOrder(targets,{civilians:2,cops:0,dealers:0,gangs:0},()=>0.5)).toEqual(['gang','civilian','cop','dealer']);
 expect(newPedTypeOrder(targets,{civilians:8,cops:2,dealers:1,gangs:6},()=>0.5)).toEqual([]);
 expect(newPedTypeOrder(targets,{civilians:8,cops:0,dealers:0,gangs:6},()=>0.5,{cops:true})).toEqual(['dealer']);
 // A chance below two is scaled by the random fraction, so zero wipes it and the type drops out.
 expect(newPedTypeOrder(targets,{civilians:7,cops:0,dealers:0,gangs:0},()=>0)).toEqual(['gang','cop']);
 expect(newPedTypeOrder(targets,{civilians:7,cops:0,dealers:0,gangs:0},()=>1)).toEqual(['gang','cop','dealer','civilian']);
});
test('equal population deficits use the native dealer, gang, cop, civilian priority',()=>{
 const living={civilians:0,cops:0,dealers:0,gangs:0};
 expect(newPedTypeOrder({other:4,cops:4,gangs:4,dealers:4},living,()=>.5)).toEqual(['dealer','gang','cop','civilian']);
 expect(newPedTypeOrder({other:4,cops:4,gangs:4,dealers:4},living,()=>.5,{gangs:true,cops:true})).toEqual(['dealer','civilian']);
});
test.each([[1,4],[4,3]])('indoor dealer suppression with deficit %i draws %i times',(dealers,expected)=>{
 let draws=0;
 const order=newPedTypeOrder({other:1,cops:0,gangs:0,dealers},{civilians:0,cops:0,gangs:0,dealers:0},()=>{draws++;return .5;},{dealers:true,cops:true,gangs:true});
 expect(order).toEqual(['civilian']);
 expect(draws).toBe(expected);
});
test('the gang to create members of is the one furthest below its share of the zone strength',()=>{
 expect(gangToCreateMembersOf([255,255,0],[0,0,0],4)).toBe(0);
 expect(gangToCreateMembersOf([255,255,0],[3,0,0],4)).toBe(1);
 expect(gangToCreateMembersOf([100,255,0],[0,0,0],0)).toBe(1);
 expect(gangToCreateMembersOf([0,0],[0,0],4)).toBe(-1);expect(gangToCreateMembersOf(undefined,[],4)).toBe(-1);
});
