import {expect,test} from 'vitest';
import {ScmStats} from '../src/engine/ScmGameState';
import {CarEntry} from '../src/simulation/CarEntry';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';

test('total respect combines the native stats, turf share, cash and percentage tagged',()=>{
 const stats=new ScmStats();
 for(const [stat,value] of [[68,500],[224,600],[228,1200],[65,200],[23,400],[66,100]])stats.set(stat,value);
 stats.updateRespect(2_000_000,.6,33,false);
 expect(stats.get(64)).toBe(452.5);
});

test('total respect floors the mission divisor, caps the cash contribution and honors the cheat toggle',()=>{
 const stats=new ScmStats();
 stats.set(224,3);
 stats.updateRespect(20_000_000,.15,0,false);
 expect(stats.get(64)).toBe(1130);
 stats.updateRespect(20_000_000,.15,0,true);
 expect(stats.get(64)).toBe(1000);
 stats.updateRespect(20_000_000,.15,0,false);
 expect(stats.get(64)).toBe(1130);
 stats.set(224,0);
 stats.updateRespect(-100_000,.15,0,false);
 expect(stats.get(64)).toBe(0);
});

test('total respect skips unchanged integer buckets and only reports threshold crossings',()=>{
 const stats=new ScmStats(),updates:{increase:boolean;stat:number;value:number}[]=[];
 stats.onUpdateMessage=(increase,stat,value)=>updates.push({increase,stat,value});
 const update=(raw:number)=>{stats.set(68,raw);stats.updateRespect(0,0,0,false);return stats.get(64);};
 expect(update(500)).toBe(200);
 expect(update(40)).toBe(16);
 expect(update(140)).toBe(56);
 expect(update(142)).toBe(56);
 expect(updates).toEqual([]);
 expect(update(145)).toBe(58);
 expect(update(25)).toBe(10);
 expect(update(4)).toBeCloseTo(1.6);
 expect(update(7)).toBeCloseTo(2.8);
 expect(updates.map(({increase,stat,value})=>[increase,stat,Math.round(value*10)/10])).toEqual([
  [true,64,58],[false,64,10],[false,64,1.6],[true,64,2.8],
 ]);
});

test('recruit capacity reads current total respect rather than raw respect or a cached starting value',()=>{
 const stats=new ScmStats(),crowd=Object.create(WorldPedestrians.prototype) as any;
 crowd.totalRespect=()=>stats.get(64);crowd.scriptGangLimit=99;crowd.cityUnlocked=()=>0;
 stats.set(68,1000);expect(crowd.groupRoom()).toBe(0);
 stats.set(64,10);expect(crowd.groupRoom()).toBe(2);
 stats.set(64,800);expect(crowd.groupRoom()).toBe(7);
 stats.set(64,60);expect(crowd.groupRoom()).toBe(3);
 crowd.scriptGangLimit=1;expect(crowd.groupRoom()).toBe(1);
 crowd.cityUnlocked=()=>2;expect(crowd.groupRoom()).toBe(0);
});

test('making room for mission members uses the current respect capacity and retains mission and dead actors',()=>{
 const stats=new ScmStats(),crowd=Object.create(WorldPedestrians.prototype) as any;
 const street=Array.from({length:5},()=>({follow:true,health:100,mission:false})),mission={follow:true,health:100,mission:true},dead={follow:true,health:0,mission:false};
 crowd.people=[...street,mission,dead];crowd.totalRespect=()=>stats.get(64);crowd.scriptGangLimit=99;
 crowd.leaveGroup=(p:any)=>{p.follow=false;};
 stats.set(64,60);crowd.makeRoomForMissionPeds(1,1);
 expect(street.filter(p=>p.follow)).toHaveLength(1);expect(mission.follow).toBe(true);expect(dead.follow).toBe(true);
 stats.set(64,0);crowd.makeRoomForMissionPeds(0,1);
 expect(street.some(p=>p.follow)).toBe(false);expect(mission.follow).toBe(true);
});

test('lowering the script gang limit releases street followers in slot order across foot and vehicle',()=>{
 const crowd=Object.create(WorldPedestrians.prototype) as any,entry=Object.create(CarEntry.prototype) as any;
 const first={follow:true,health:100,followSlot:0},last={follow:true,health:100,followSlot:3};
 const mission={follow:true,health:100,followSlot:1,mission:true};
 const passenger={follow:true,keep:{slot:2},driveBy:{},groupDriveBy:'threat'};
 crowd.people=[last,mission,first];crowd.playerCarEntry=entry;
 crowd.leaveGroup=(ped:typeof first)=>{ped.follow=false;};
 entry.passengers=[passenger];entry.leaving=[];

 crowd.setScriptGangLimit(258,1);
 expect(crowd.scriptGangLimit).toBe(2);
 expect([first.follow,last.follow,mission.follow,passenger.follow]).toEqual([false,true,true,false]);
 expect(passenger.driveBy).toBeUndefined();
 expect(passenger.groupDriveBy).toBeUndefined();
 expect(entry.passengers).toEqual([passenger]);

 crowd.setScriptGangLimit(0,1);
 expect(last.follow).toBe(false);
 expect(mission.follow).toBe(true);
});
