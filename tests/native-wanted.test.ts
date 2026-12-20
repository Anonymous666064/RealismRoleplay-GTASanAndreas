import {expect,test} from 'vitest';
import {CRIME,NativeWanted,updatePursuitRoster} from '../src/simulation/nativeWanted';
import {WEATHER_REGION,nativeWeatherRegion} from '../src/world/weatherRegion';
const none=()=>0,cops=()=>1;
test('foot pursuit replaces only a strictly farther officer outside the protected one-unit radius',()=>{
 const roster=new Set(['incumbent','far']);
 const distances=new Map([['far',25],['newcomer',9],['tie',9],['incumbent',.75],['closest',.25]]);
 updatePursuitRoster(roster,distances,2,()=>true);
 expect([...roster]).toEqual(['incumbent','closest']);
 updatePursuitRoster(roster,new Map([['closest',.25],['tie',.25],['incumbent',.75]]),1,()=>true);
 expect([...roster]).toEqual(['incumbent']);
});
test('existing pursuers bypass new-admission checks; a missing officer releases a slot',()=>{
 const roster=new Set(['existing','dead']);
 updatePursuitRoster(roster,new Map([['existing',25],['too fast',4],['eligible',9]]),2,cop=>cop==='eligible');
 expect([...roster]).toEqual(['existing','eligible']);
 updatePursuitRoster(roster,new Map([['existing',25],['eligible',9],['equal',25]]),2,()=>true);
 expect([...roster]).toEqual(['existing','eligible']);
});
test('a full pursuit skips the speed gate for a cop that cannot displace anyone',()=>{
 const roster=new Set(['near']),attempts:string[]=[],displaced:string[]=[];
 const speedGate=(cop:string)=>{attempts.push(cop);return cop!=='fast';};
 updatePursuitRoster(roster,new Map([['near',16],['far',25],['fast',9],['close',4]]),1,speedGate,cop=>displaced.push(cop));
 expect(attempts).toEqual(['fast','close']);
 expect(displaced).toEqual(['near']);
 expect([...roster]).toEqual(['close']);
});
test('queued crimes report after 500 ms and add CWanted::ReportCrimeNow chaos',()=>{
 const w=new NativeWanted();w.reportCrime(CRIME.damageCar,'ped1',none);expect(w.chaos).toBe(0);
 w.update(.3,true);expect(w.chaos).toBe(0);w.update(.9,true);expect(w.chaos).toBe(30);expect(w.level).toBe(0);
 w.reportCrime(CRIME.damageCar,'ped1',none);w.update(1.1,true);expect(w.chaos).toBe(30);
 w.reportCrime(CRIME.damageCar,'ped2',none);w.update(1.1,true);expect(w.chaos).toBe(60);expect(w.level).toBe(1);expect(w.maxCopsInPursuit).toBe(1);
});
test('a crime witnessed by police reports at once and sets at least one star; attacks on cops escalate',()=>{
 const w=new NativeWanted();w.reportCrime(CRIME.fireWeapon,'player',cops);expect(w.level).toBe(1);expect(w.chaos).toBe(70);
 const c=new NativeWanted();c.reportCrime(CRIME.damageCopCar,'cop',none);expect(c.level).toBe(2);expect(c.chaos).toBe(200);
 c.reportCrime(CRIME.destroyHeli,'heli',cops);expect(c.chaos).toBe(600);expect(c.level).toBe(3);expect(c.chanceOnRoadBlock).toBe(12);
 const criminal=new NativeWanted();criminal.reportCrime(CRIME.stabPed,'gang',cops,true);expect(criminal.chaos).toBe(70);
 // Unwitnessed, the "police don't really care" divisor leaves 35/3 → 11.
 const quiet=new NativeWanted();quiet.reportCrime(CRIME.stabPed,'gang',none,true);quiet.update(1.1,true);expect(quiet.chaos).toBe(11);
});
test('one star decays at the weather-region rate unless police are nearby or the ride blocks decay',()=>{
 const w=new NativeWanted();w.setWantedLevel(1);
 w.update(1.01,false,{indoors:true});expect(w.chaos).toBe(69);
 w.update(1.01,false,{countryside:true,indoors:true});expect(w.chaos).toBe(67);
 w.update(1.01,true,{countryside:true});expect(w.chaos).toBe(67);
 w.update(1.01,false,{protectedRide:true});expect(w.chaos).toBe(67);
 for(let i=0;i<18;i++)w.update(1.01,false);
 expect(w).toMatchObject({chaos:49,level:0});
});
test('two stars are held in the city, in rural interiors and in protected rides but decay outside in the countryside',()=>{
 const w=new NativeWanted();w.setWantedLevel(2);
 let checks=0;const clear=()=>{checks++;return false;};
 for(const decay of [{},{countryside:true,indoors:true},{countryside:true,protectedRide:true}]){
  for(let i=0;i<12;i++)w.update(1.01,clear,decay);
  expect(w).toMatchObject({chaos:200,level:2});
 }
 expect(checks).toBe(0);
 w.update(1,false,{countryside:true});expect(w.chaos).toBe(200);
 w.update(.01,false,{countryside:true});expect(w.chaos).toBe(198);
 for(let i=0;i<10;i++)w.update(1.01,false,{countryside:true});
 expect(w).toMatchObject({chaos:178,level:1});
});
test('a queued crime still reports when wanted decay is blocked',()=>{
 const w=new NativeWanted();w.setWantedLevel(2);w.registerCrime(CRIME.damageCar,'car');
 w.update(1.01,false);
 expect(w).toMatchObject({chaos:230,level:2});
});
test('the immediate territory check runs after a decay and before queued crimes, but not when decay is blocked',()=>{
 const w=new NativeWanted(),checked:number[]=[];
 w.onPassiveDecay=()=>checked.push(w.chaos);
 w.setWantedLevel(2);w.update(1.01,false);
 w.update(1.01,true,{countryside:true});expect(checked).toEqual([]);
 w.registerCrime(CRIME.damageCar,'car');
 w.update(.6,false,{countryside:true});
 expect(checked).toEqual([198]);expect(w.chaos).toBe(228);
});
test('CWeather::FindWeatherRegion bounds',()=>{
 expect(nativeWeatherRegion(2495,-1687)).toBe(WEATHER_REGION.la);expect(nativeWeatherRegion(-2000,500)).toBe(WEATHER_REGION.sf);expect(nativeWeatherRegion(2000,1500)).toBe(WEATHER_REGION.lv);expect(nativeWeatherRegion(400,2500)).toBe(WEATHER_REGION.desert);expect(nativeWeatherRegion(0,0)).toBe(WEATHER_REGION.default);
});
import {CHEAT_HASHES,NativeCheats as NativeCheatString,nativeKey} from '../src/simulation/nativeCheats';
test('CCheat::AddToCheatString hashes the newest keys first with CKeyGen::GetKey',()=>{
 expect(nativeKey('TAEHEHTPUNRUT')).toBe(CHEAT_HASHES.wantedLevelUp);expect(nativeKey('MAYOSEH')).toBe(CHEAT_HASHES.moneyArmourHealth);
 const cheats=new NativeCheatString();let found:string|undefined;for(const key of 'WASDTURNUPTHEHEAT')found=cheats.add(key)??found;expect(found).toBe('wantedLevelUp');
 expect([...'HESOYA'].map(k=>cheats.add(k)).filter(Boolean)).toEqual([]);expect(cheats.add('M')).toBe('moneyArmourHealth');
});

test('UpdateWantedLevel counts stars attained and a star evaded; five-star chases keep separate record and last times',()=>{
 const counted:[string,number,number][]=[];
 const values=new Map<number,number>();
 const w=new NativeWanted();w.stats={increment:(s,v)=>{if(v>0)counted.push(['inc',s,v]);},setNewRecord:(s,v)=>values.set(s,Math.max(values.get(s)??0,v)),set:(s,v)=>values.set(s,v)};
 w.setWantedLevel(2);expect(counted).toEqual([['inc',131,2]]);
 w.setWantedLevel(1);w.setWantedLevel(0);expect(counted.at(-1)).toEqual(['inc',132,1]);
 const chase=(elapsed:number)=>{w.setWantedLevel(5);for(let i=0;i<elapsed*60;i++)w.update(1/60,true);w.setWantedLevel(3);w.update(1/60,true);};
 chase(3.5);chase(1.5);
 expect([...values]).toEqual([[51,3],[52,1]]);
});
test('RegisterCrime_Immediately adds the chaos at once, and ClearQdCrimes drops a crime still waiting',()=>{
 const w=new NativeWanted();w.registerCrimeImmediately(CRIME.vehicleDamage,'cop');w.registerCrimeImmediately(CRIME.speeding,'cop');
 expect(w.chaos).toBe(10);
 const q=new NativeWanted();q.registerCrime(CRIME.damagedCop,'cop');q.clearQueuedCrimes();q.update(1.1,true);expect(q.chaos).toBe(0);
});

test('a deferred scanner report keeps the position at the time of the crime',()=>{
 const wanted=new NativeWanted(),p={x:5,y:10,z:1};
 wanted.crimePosition=()=>p;
 let reported;
 wanted.onLevelRaisedByCrime=(_,position)=>{reported=position;};
 wanted.registerCrime(CRIME.destroyVehicle,'car');
 p.x=55;
 wanted.update(1.1,true);
 expect(reported).toEqual({x:5,y:10,z:1});
});

test('the crime multiplier rounds as a float before converting chaos to an integer',()=>{
 const w=new NativeWanted();
 w.multiplier=Math.fround(.01);
 w.reportCrimeNow(CRIME.destroyHeli,false);
 expect(w.chaos).toBe(4);
});
