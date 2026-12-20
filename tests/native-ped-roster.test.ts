import {expect,test} from 'vitest';
import {ZonePedRoster,GangPedRoster,GangCarRoster,GANG_CAR_GROUP_BASE,pedRace,raceAllowed,TOTAL_LOADED_PEDS,PED_STREAM_INTERVAL_FRAMES,GANG_STREAM_INTERVAL_FRAMES} from '../src/simulation/nativePedRoster';
import {readPopcycleGroups,POPCYCLE_GROUP_NAMES} from '../src/assets/pedGroups';

const groups=[[['w1','w2','w3'],['sw1','sw2'],['vw1']],[['b1','b2'],['b1','b2'],['b1','b2']]];
const weights=(a:number,b:number)=>{const g=Array(18).fill(0);g[0]=a;g[1]=b;return g;};

test('a new zone fills at least four slots from its weighted groups without repeating a model',()=>{
 let seed=1;const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
 const roster=new ZonePedRoster(groups,random);
 roster.update({zoneType:3,city:0,groups:weights(50,50)},1,()=>0);
 expect(roster.loaded.length).toBe(4);expect(new Set(roster.loaded).size).toBe(4);
 for(const name of roster.loaded)expect([...groups[0][0],...groups[1][0]]).toContain(name);
});
test('the city picks the group variant and retains it when no new model is available',()=>{
 const roster=new ZonePedRoster(groups,()=>0.1);
 roster.update({zoneType:3,city:1,groups:weights(100,0)},1,()=>0);
 expect(roster.loaded.every(n=>n.startsWith('sw'))).toBe(true);
 // Both San Fierro workers are resident; nothing else is available for a swap, so the slots stay.
 const before=[...roster.slots];
 roster.update({zoneType:3,city:1,groups:weights(100,0)},PED_STREAM_INTERVAL_FRAMES+2,()=>0);
 expect(roster.slots).toEqual(before);
});
test('timed streaming fills all eight civilian slots before replacing an unused model',()=>{
 const names=Array.from({length:12},(_,i)=>`worker${i}`);
 const roster=new ZonePedRoster([[names]],()=>0);
 const zone={zoneType:3,city:0 as const,groups:[100]},unused=()=>0,inUse=()=>1;
 const interval=PED_STREAM_INTERVAL_FRAMES+2;
 roster.update(zone,1,unused);
 const initial=[...roster.loaded];
 expect(initial).toHaveLength(4);
 roster.update(zone,interval-1,unused);
 expect(roster.loaded).toEqual(initial);
 roster.update(zone,1,unused);
 expect(roster.loaded).toEqual([...initial,names[5]]);
 roster.update(zone,3*interval,inUse);
 expect(roster.loaded).toHaveLength(TOTAL_LOADED_PEDS);
 expect(roster.loaded.slice(0,4)).toEqual(initial);
 const full=[...roster.loaded];
 roster.update(zone,interval,inUse);
 expect(roster.loaded).toEqual(full);
 roster.update(zone,1,name=>name===full[2]?0:1);
 expect(roster.loaded).toEqual(full.map((name,i)=>i===2?names[9]:name));
});
test('civilian streaming uses the native inclusive integer bucket boundary without renormalizing',()=>{
 const roster=new ZonePedRoster([[['first']],[['second']]],()=>.505);
 roster.update({zoneType:0,city:0,groups:weights(50,70)},1,()=>0);
 expect(roster.slots.slice(0,2)).toEqual(['first',undefined]);
 const gap=new ZonePedRoster([[['first']],[['second']]],()=>.995);
 gap.update({zoneType:0,city:0,groups:weights(49,49)},1,()=>0);
 expect(gap.loaded).toEqual([]);
});
test('a timed load that misses all ten draws retries on the next frame in the same batch',()=>{
 const names=['a0','a1','a2','a3','a4','a5'];
 let misses=0;
 const roster=new ZonePedRoster([[names]],()=>misses-- > 0 ? .995 : 0);
 const zone={zoneType:0,city:0 as const,groups:[98]};
 roster.update(zone,1,()=>0);
 expect(roster.loaded).toHaveLength(4);
 misses=10;
 roster.update(zone,PED_STREAM_INTERVAL_FRAMES+3,()=>0);
 expect(roster.slots[4]).toBe('a5');
});
test('street occupation matches the original slot index and never checks the eighth slot',()=>{
 const roster=new ZonePedRoster(groups);
 roster.slots.splice(0,8,'first',undefined,'unused','matched',undefined,undefined,'late','outside');
 const counts:Record<string,number>={first:0,matched:3,late:6,outside:7};
 const references=(name:string)=>counts[name]??0;
 expect(roster.choose(references)).toBe('first');
 counts.first++;
 expect(roster.choose(references)).toBe('matched');
 expect(roster.choose(references,name=>name==='matched')).toBe('late');
 counts.late++;
 expect(roster.choose(references,name=>name==='matched')).toBeUndefined();
});
test('entry doors preserve trailing slots, ignore the exterior mask inside and clear club models outside',()=>{
 const roster=new ZonePedRoster(groups,()=>0);
 roster.update({zoneType:0,city:0,groups:weights(100,0),races:2},1,()=>0);
 const original=[...roster.slots];
 roster.applyDoor('GYM1',false);
 expect(roster.slots).toEqual(original);
 roster.applyDoor('LaStrip',false);
 expect(roster.slots.slice(0,4)).toEqual(['vwfyst1','vbfyst2','vhfyst3',original[3]]);
 const references=(model:string)=>model==='vbfyst2'?1:99;
 expect(roster.choose(references)).toBeUndefined();
 expect(roster.choose(references,undefined,false)).toBe('vbfyst2');
 roster.applyDoor('LaStrip',true);
 expect(roster.slots).toEqual([undefined,undefined,undefined,...original.slice(3)]);
 roster.applyDoor('BAR1',false);
 roster.applyDoor('BAR1',true);
 expect(roster.slots.slice(0,2)).toEqual(['bfyri','ofyst']);
});
test('readPopcycleGroups pairs each popcycle group with its three cities in file order',()=>{
 const text=['A, B # POPCYCLE_GROUP_WORKERS','C # POPCYCLE_GROUP_WORKERS (SF)','D # POPCYCLE_GROUP_WORKERS (VEGAS)',...POPCYCLE_GROUP_NAMES.slice(1).map(n=>`X_${n} # POPCYCLE_GROUP_${n}`),'G1 # Gang 1'].join('\n');
 const parsed=readPopcycleGroups(text);
 expect(parsed.length).toBe(18);expect(parsed[0]).toEqual([['a','b'],['c'],['d']]);expect(parsed[3]).toEqual([['x_farmers'],['x_farmers'],['x_farmers']]);
});
test('gang streaming rotates only once the countdown was already negative, even in batched updates',()=>{
 const gangs=[['ballas1','ballas2','ballas3'],['fam1','fam2','fam3']];
 const roster=new GangPedRoster(gangs);
 expect(roster.resident(1)).toEqual([]);
 roster.update(0b10,1);
 expect(roster.resident(1)).toEqual(['fam1','fam2']);
 roster.update(0b10,1);
 expect(roster.resident(1)).toEqual(['fam2','fam3']);expect(roster.resident(0)).toEqual([]);
 roster.update(0b10,GANG_STREAM_INTERVAL_FRAMES+1);
 expect(roster.resident(1)).toEqual(['fam2','fam3']);
 roster.update(0b11,1);
 expect(roster.resident(1)).toEqual(['fam3','fam1']);expect(roster.resident(0)).toEqual(['ballas3','ballas1']);
 roster.update(0b11,2*(GANG_STREAM_INTERVAL_FRAMES+2));
 expect(roster.resident(1)).toEqual(['fam2','fam3']);
 roster.update(0b01,1);
 expect(roster.resident(1)).toEqual([]);expect(roster.loaded).toBe(1);
});
test('gang occupation scans in either direction from the modulo offset and stops at the first resident',()=>{
 const draws=[6,16,6,0,5,16];
 const roster=new GangPedRoster([['first','second','third']],()=>draws.shift()!/0x8000);
 roster.update(1,2);
 expect(roster.choose(0)).toBe('second');
 expect(roster.choose(0)).toBe('third');
 expect(roster.choose(0)).toBe('third');
 expect(roster.choose(1)).toBeUndefined();
});
test('each active gang keeps one random eligible car model until the zone drops it',()=>{
 const carGroups=Array.from({length:34},(_,i)=>({models:i===GANG_CAR_GROUP_BASE+1?[492,516,412]:i===GANG_CAR_GROUP_BASE?[517,566]:[400]}));
 const roster=new GangCarRoster(carGroups,()=>0.6,id=>id!==516);
 roster.update(0b11);
 expect(roster.model(1)).toBe(412);expect(roster.model(0)).toBe(566);expect(roster.model(2)).toBeUndefined();
 roster.update(0b10);
 expect(roster.model(0)).toBeUndefined();expect(roster.model(1)).toBe(412);
 expect(roster.loaded).toEqual([[1,412]]);
});
test('a ped model\'s race comes from its first two letters and the zone race mask filters streaming and spawns',()=>{
 expect(pedRace('bmybu')).toBe(1);expect(pedRace('wmych')).toBe(2);expect(pedRace('omyst')).toBe(3);expect(pedRace('imylabo')).toBe(3);expect(pedRace('hmyri')).toBe(4);
 expect(pedRace('sbmocd')).toBe(1);expect(pedRace('vwmycd')).toBe(2);expect(pedRace('cwfyfr')).toBe(2);expect(pedRace('dnfolc1')).toBe(0);expect(pedRace('')).toBe(0);
 expect(raceAllowed('bmybu',0b0100)).toBe(false);expect(raceAllowed('omyst',0b0100)).toBe(true);expect(raceAllowed('dnfolc1',0b0100)).toBe(true);expect(raceAllowed('bmybu',undefined)).toBe(true);
 // Chinatown: only oriental models of the workers group stream, even though the group holds every race.
 const chinatown=[[['bmyst','omyst','wmyst','omykara'],['bmyst','omyst','wmyst','omykara'],['bmyst','omyst','wmyst','omykara']]];
 const roster=new ZonePedRoster(chinatown,()=>0.1);
 roster.update({zoneType:3,city:0,groups:[100],races:0b0100},1,()=>0);
 expect(roster.loaded.length).toBe(2);expect(roster.loaded.every(n=>n.startsWith('o'))).toBe(true);
 expect(roster.choose(()=>0)).toBeDefined();
 // The mask changing without a zone type change hides the resident models it no longer admits from spawns.
 roster.update({zoneType:3,city:0,groups:[100],races:0b0001},1,()=>0);
 expect(roster.choose(()=>0)).toBeUndefined();expect(roster.acceptable('omyst')).toBe(false);
});
